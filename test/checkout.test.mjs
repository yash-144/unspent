import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  Asset,
  Claimant,
  Keypair,
  Memo,
  Operation,
  StrKey,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import { stroops } from "../demo/terms.mjs";
import { pack, unpack } from "../checkout/link.mjs";
import {
  approveEnding,
  approveRequest,
  balances,
  closing,
  deposit,
  digest,
  due,
  ending,
  fallback,
  isEnding,
  limits,
  offer,
  parse,
  proposer,
  purchase,
  refundable,
  registry,
  release,
  services,
  settlement,
  stranded,
  terms,
  total,
  verifyJoint,
  visit,
} from "../checkout/protocol.mjs";

const customer = Keypair.random(),
  provider = Keypair.random(),
  joint = Keypair.random(),
  cutoff = 1800000000,
  maxLedger = 6457350,
  first = (BigInt(maxLedger) << 32n) + 1n;
const make = (change = {}) =>
  offer(
    {
      provider: provider.publicKey(),
      customer: customer.publicKey(),
      joint: joint.publicKey(),
      service: 1,
      visits: 4,
      price: 405000000n,
      cutoff,
      closes: cutoff - 86400,
      maxLedger,
      ...change,
    },
    "100",
  );
const p = terms(parse(make().toXDR()));
// The same pass after some visits, as read() would return it.
function pass(paid, change = {}) {
  return {
    ...p,
    now: cutoff - 1000,
    ledger: maxLedger + 100,
    sequence: String(first - 1n + BigInt(paid)),
    rows: balances(p).map((id, i) => ({
      id,
      state: i < paid ? "Paid" : "Reserved",
    })),
    ...change,
  };
}
const nextOf = (q) => String(BigInt(q.sequence) + 1n);
const authorized = (t) =>
  t.operations
    .filter((o) => o.signer?.preAuthTx)
    .map((o) => [
      Buffer.from(o.signer.preAuthTx).toString("hex"),
      o.signer.weight,
    ]);

test("the offer authorizes the purchase, the release and the full refund", () => {
  assert.deepEqual(authorized(make()), [
    [digest(purchase(p)), 2],
    [digest(release(p)), 2],
    [digest(settlement(p, 0)), 2],
  ]);
  const last = make().operations.at(-1);
  assert.equal(last.destination, registry);
  assert.ok(StrKey.isValidEd25519PublicKey(registry));
});
test("the customer funds each visit and pays no network fee", () => {
  const t = purchase(p),
    made = t.operations.filter((o) => o.type === "createClaimableBalance");
  assert.equal(t.source, p.joint);
  assert.equal(made.length, p.visits);
  assert.ok(made.every((o) => o.source === p.customer));
  assert.equal(
    made.reduce((n, o) => n + stroops(o.amount), 0n),
    total(p),
  );
  // An offer is either bought or released, never both.
  assert.equal(t.sequence, release(p).sequence);
  assert.equal(Number(t.timeBounds.maxTime), p.closes);
  assert.equal(Number(release(p).timeBounds.minTime), p.closes);
  assert.deepEqual(authorized(t), [[digest(release(p)), 0]]);
});
test("a refund pays only the customer, and the deposit rides with it", () => {
  for (let used = 0; used < p.visits; used++) {
    const t = parse(settlement(p, used).toXDR()),
      left = p.visits - used;
    assert.deepEqual(
      t.operations.map((o) => o.type),
      [...Array(left).fill("claimClaimableBalance"), "payment", "accountMerge"],
    );
    const pay = t.operations.at(-2);
    assert.equal(pay.destination, p.customer);
    assert.equal(stroops(pay.amount), BigInt(left) * p.price);
    assert.equal(t.operations.at(-1).destination, p.provider);
    assert.equal(Number(t.timeBounds.minTime), p.cutoff);
    assert.equal(Number(t.timeBounds.maxTime), 0);
    // It cannot run before the purchase, whatever the clock says.
    assert.equal(BigInt(t.minAccountSequence), first - 1n);
  }
  const done = settlement(p, p.visits);
  assert.deepEqual(
    done.operations.map((o) => o.type),
    ["accountMerge"],
  );
  assert.equal(Number(done.timeBounds.minTime), 0);
});
test("each visit pays once and swaps the refund for a smaller one", () => {
  for (let i = 0; i < p.visits; i++) {
    const t = visit(p, i, String(first + BigInt(i)));
    assert.equal(t.operations[0].balanceId, balances(p)[i]);
    assert.equal(t.operations[1].destination, p.provider);
    assert.equal(stroops(t.operations[1].amount), p.price);
    assert.deepEqual(authorized(t), [
      [digest(settlement(p, i)), 0],
      [digest(settlement(p, i + 1)), 2],
    ]);
    // No payment can still land once the refund may run.
    assert.ok(
      Number(t.timeBounds.maxTime) <
        Number(settlement(p, 0).timeBounds.minTime),
    );
  }
  assert.throws(() => visit(p, 0, String(first - 1n)));
  assert.throws(() => visit(p, 0, String(first + 999n)));
});
test("a payment request is valid only for the next visit, right now", () => {
  const q = pass(1),
    ask = (index = 1, of = q, sequence = nextOf(q)) => {
      const t = visit(of, index, sequence);
      t.sign(provider);
      return t;
    };
  approveRequest(q, ask());
  for (const [why, against, t] of [
    ["skips a visit", q, ask(2)],
    ["repeats a paid visit", q, ask(0)],
    ["another price", q, ask(1, { ...q, price: 415000000n })],
    ["another payee", q, ask(1, { ...q, provider: q.customer })],
    ["an old sequence", q, ask(1, q, String(first))],
    ["already paid", pass(2), ask()],
    ["after the end date", pass(1, { now: cutoff }), ask()],
    ["unsigned", q, visit(q, 1, nextOf(q))],
  ])
    assert.throws(() => approveRequest(against, t), undefined, why);
  const extra = TransactionBuilder.cloneFrom(visit(q, 1, nextOf(q)))
    .addOperation(
      Operation.payment({
        destination: p.provider,
        asset: Asset.native(),
        amount: "1",
        source: p.joint,
      }),
    )
    .build();
  extra.sign(provider);
  assert.throws(() => approveRequest(q, extra));
  const forged = visit(q, 1, nextOf(q));
  forged.sign(Keypair.random());
  assert.throws(() => approveRequest(q, forged), /signature/);
});
test("nothing is sent before its time, and nothing that would fail", () => {
  const is = (q, t) => assert.equal(due(q) && digest(due(q)), t && digest(t));
  const open = { ...pass(0), rows: undefined };
  is({ ...open, now: p.closes - 1 }, null);
  is({ ...open, now: p.closes }, release(p));
  is(pass(1), null);
  is(pass(1, { now: cutoff }), settlement(p, 1));
  // Every visit used, so the deposit does not wait for the end date.
  is(pass(4), settlement(p, 4));
  is(pass(4, { ledger: maxLedger }), null);
  is(pass(1, { now: cutoff, merged: "x" }), null);
  is(pass(1, { now: cutoff, spent: true }), null);
  const alone = pass(1, { now: cutoff });
  alone.rows[2].state = "Recovered";
  is(alone, null);
  assert.ok(stranded(alone));
  assert.equal(stranded(pass(1, { now: cutoff })), false);
  // A closed wallet would make it fail, so the customer claims alone instead.
  const closed = pass(1, { now: cutoff, blocked: true });
  is(closed, null);
  assert.ok(stranded(closed));
});
test("the joint account must carry exactly the expected authority", () => {
  const account = (...authorizations) => ({
    id: p.joint,
    signers: [
      ...[p.customer, p.provider].map((key) => ({ key, weight: 1 })),
      { key: p.joint, weight: 0 },
      ...authorizations.map((t) => ({
        key: StrKey.encodePreAuthTx(t.hash()),
        weight: 2,
      })),
    ],
    thresholds: { low_threshold: 2, med_threshold: 2, high_threshold: 2 },
  });
  assert.equal(
    verifyJoint(p, account(purchase(p), release(p), settlement(p, 0))),
    false,
  );
  assert.equal(verifyJoint(p, account(settlement(p, 1)), 1), false);
  // The settlement ran and failed. The two people still hold the account.
  assert.equal(verifyJoint(p, account(), 1), true);
  assert.throws(() => verifyJoint(p, account(settlement(p, 0)), 1));
  assert.throws(() =>
    verifyJoint(p, account(settlement(p, 1), settlement(p, 0)), 1),
  );
  const weak = account(settlement(p, 1));
  weak.thresholds.med_threshold = 1;
  assert.throws(() => verifyJoint(p, weak, 1));
  const extra = account(settlement(p, 1));
  extra.signers.push({ key: Keypair.random().publicKey(), weight: 1 });
  assert.throws(() => verifyJoint(p, extra, 1));
});
test("the deposit covers every fee at the published maximum", () => {
  const largest = terms(parse(make({ visits: limits.visits }).toXDR())),
    reserve = 5000000n,
    fees = [
      purchase(largest),
      ...Array.from({ length: limits.visits }, (_, i) =>
        visit(largest, i, String(first + BigInt(i))),
      ),
      settlement(largest, 0),
    ].map((t) => BigInt(t.fee));
  // Seven reserves are held until the purchase, then five.
  const spare = stroops(deposit + "00000") - 7n * reserve;
  assert.ok(spare >= fees[0]);
  assert.ok(spare + 2n * reserve >= fees.reduce((a, b) => a + b));
});
test("the customer can claim alone if the automatic refund never ran", () => {
  assert.equal(fallback(p), cutoff + 86400);
  assert.equal(fallback({ cutoff, closes: cutoff - 60 }), cutoff + 60);
  const [jointly, alone] = purchase(p).operations[0].claimants;
  assert.equal(jointly.destination, p.joint);
  assert.equal(alone.destination, p.customer);
  const same = (a, b) => assert.equal(a.toXDR("hex"), b.toXDR("hex"));
  same(jointly.predicate, Claimant.predicateUnconditional());
  same(
    alone.predicate,
    Claimant.predicateNot(
      Claimant.predicateBeforeAbsoluteTime(String(fallback(p))),
    ),
  );
});
test("terms survive the public memo and only one spelling is accepted", () => {
  for (const [visits, price] of [
    [1, limits.minPrice],
    [10, 405000000n],
    [limits.visits, limits.maxPrice],
  ]) {
    const t = make({ visits, price, cutoff: 9999999999 });
    assert.ok(Buffer.from(t.memo.value).length <= 28);
    const read = terms(parse(t.toXDR()));
    assert.equal(read.visits, visits);
    assert.equal(read.price, price);
  }
  const rewrite = (memo) =>
    TransactionBuilder.cloneFrom(make()).addMemo(Memo.text(memo)).build();
  for (const memo of [
    `U5/1/${cutoff}/4/40.5`,
    `U5/1/${cutoff}/04/40.50`,
    `U5/1/${cutoff}/4/040.50`,
    `U5/1/${cutoff + 1}/4/40.50`,
    `U5/1/${cutoff}/21/40.50`,
    `U5/1/${cutoff}`,
    `U6/1/${cutoff}/4/40.50`,
  ])
    assert.throws(() => terms(rewrite(memo)), undefined, memo);
  const padded = TransactionBuilder.cloneFrom(make())
    .addOperation(Operation.bumpSequence({ bumpTo: "200" }))
    .build();
  assert.throws(() => terms(padded));
});
test("terms outside the published limits are refused", () => {
  for (const change of [
    { visits: 0 },
    { visits: 21 },
    { visits: 2.5 },
    { price: 0n },
    { price: limits.minPrice - 100000n },
    { price: limits.maxPrice + 100000n },
    { price: 20000001n },
    { closes: cutoff - 59 },
    { customer: provider.publicKey() },
    { service: 99 },
  ])
    assert.throws(() => make(change), undefined, Object.keys(change)[0]);
  assert.equal(closing(1000, 240), 1180);
  assert.equal(closing(1000, 86400), 1000 + 43200);
  assert.equal(closing(1000, 30 * 86400), 1000 + 86400);
});
test("ending early takes the other person's consent to the current terms", () => {
  const q = pass(1),
    propose = (of = q, ids = refundable(q), sequence = nextOf(q)) => {
      const t = ending(of, ids, sequence);
      t.sign(provider);
      return t;
    };
  assert.equal(refundable(q).length, 3);
  assert.ok(isEnding(propose()));
  assert.equal(isEnding(visit(q, 1, nextOf(q))), false);
  assert.equal(proposer(q, propose()), "provider");
  approveEnding(q, propose(), q.customer);
  assert.throws(() => approveEnding(q, propose(), q.provider), /other person/);
  assert.throws(() =>
    approveEnding(q, propose(q, refundable(q).slice(1)), q.customer),
  );
  assert.throws(() =>
    approveEnding(q, propose({ ...q, customer: q.provider }), q.customer),
  );
  assert.throws(() => approveEnding(pass(2), propose(), q.customer), /old/);
  assert.throws(() =>
    approveEnding({ ...q, merged: "x" }, propose(), q.customer),
  );
  assert.deepEqual(refundable(pass(1, { now: cutoff })), []);
});
test("signed links survive being re-encoded by other apps", () => {
  const hash = "a".repeat(64),
    t = visit(p, 0, String(first));
  t.sign(provider);
  const xdr = t.toXDR(),
    link = hash + "~" + pack(xdr);
  assert.match(link, /^[\w~-]+$/);
  for (const text of [
    link,
    "#" + link,
    encodeURIComponent(link),
    encodeURIComponent(encodeURIComponent(link)),
    link.replace("~", "%7E"),
    // Links shared before this change carried plain base64.
    hash + "~" + xdr,
    hash + "~" + encodeURIComponent(xdr),
    hash + "~" + xdr.replaceAll("+", " "),
  ])
    assert.deepEqual(unpack(text), { hash, raw: xdr }, text.slice(60, 80));
  assert.deepEqual(unpack("#" + hash), { hash });
  assert.equal(unpack("%E0%A4%A").hash, "%E0%A4%A");
});
test("service names stay in step with their artwork and name no treatment", () => {
  const list = readFileSync("src/ui.jsx", "utf8").match(
    /export const examples = \[([\s\S]*?)\n\];/,
  )[1];
  const drawn = [...list.matchAll(/\["([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(drawn, services);
  // Offers already on the ledger depend on these positions.
  assert.deepEqual(services.slice(0, 3), [
    "Driving lessons",
    "Salon visits",
    "Tutoring sessions",
  ]);
  assert.doesNotMatch(services.join(), /physio|dent|therap|clinic|medic/i);
});
