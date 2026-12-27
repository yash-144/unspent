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
import { usdc } from "../recovery/ledger.mjs";
import { stroops } from "../demo/terms.mjs";
import { recorded } from "./recorded.mjs";
import { pack, unpack } from "../checkout/link.mjs";
import {
  approveEnding,
  approveRequest,
  balances,
  byHand,
  claimed,
  closing,
  deposit,
  depositReturn,
  digest,
  doomed,
  due,
  ending,
  fallback,
  isEnding,
  limits,
  offer,
  parse,
  proposer,
  purchase,
  reclaim,
  refundable,
  registry,
  release,
  services,
  settlement,
  stranded,
  terms,
  total,
  usedUp,
  verifyJoint,
  visit,
} from "../checkout/protocol.mjs";

const customer = Keypair.random(),
  provider = Keypair.random(),
  joint = Keypair.random(),
  cutoff = 1800000000,
  maxLedger = 6457350,
  first = (BigInt(maxLedger) << 32n) + 2n;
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

test("the offer authorizes the refund and lets the business receive USDC", () => {
  const t = make();
  assert.deepEqual(authorized(t), [
    [digest(purchase(p)), 2],
    [digest(release(p)), 2],
    [digest(settlement(p, 0)), 2],
    [digest(reclaim(p)), 2],
  ]);
  assert.ok(t.memo.value.toString().startsWith("U7/"));
  const [listed, line] = t.operations.slice(-2);
  assert.equal(listed.destination, registry);
  assert.ok(line.line.equals(usdc));
  // No source, so it is the business that opens it.
  assert.equal(line.source, undefined);
});
test("the customer locks USDC, and buying authorizes the deposit's way back", () => {
  const t = purchase(p),
    made = t.operations.filter((o) => o.type === "createClaimableBalance");
  assert.equal(made.length, p.visits);
  assert.ok(made.every((o) => o.source === p.customer && o.asset.equals(usdc)));
  assert.equal(
    made.reduce((n, o) => n + stroops(o.amount), 0n),
    total(p),
  );
  // A purchase that fails uses its number, and must leave the release usable.
  assert.equal(BigInt(release(p).sequence), BigInt(t.sequence) + 1n);
  assert.deepEqual(authorized(t), [
    [digest(release(p)), 0],
    [digest(depositReturn(p)), 2],
  ]);
});
test("a refund mentions nobody but the customer", () => {
  for (let used = 0; used < p.visits; used++) {
    const t = parse(settlement(p, used).toXDR()),
      left = p.visits - used;
    assert.deepEqual(
      t.operations.map((o) => o.type),
      [
        "changeTrust",
        ...Array(left).fill("claimClaimableBalance"),
        "payment",
        "changeTrust",
      ],
    );
    const pay = t.operations.at(-2);
    assert.equal(pay.destination, p.customer);
    assert.ok(pay.asset.equals(usdc));
    assert.equal(stroops(pay.amount), BigInt(left) * p.price);
    assert.ok(t.operations.every((o) => o.source === p.joint));
    assert.equal(Number(t.timeBounds.minTime), p.cutoff);
    assert.equal(Number(t.timeBounds.maxTime), 0);
    assert.equal(BigInt(t.minAccountSequence), first - 1n);
  }
  const done = settlement(p, p.visits);
  assert.deepEqual(
    done.operations.map((o) => o.type),
    ["accountMerge"],
  );
  assert.equal(Number(done.timeBounds.minTime), 0);
});
test("the deposit can only leave after the refund was sent", () => {
  const t = depositReturn(p);
  assert.deepEqual(
    t.operations.map((o) => [o.type, o.destination]),
    [["accountMerge", p.provider]],
  );
  // The business's own way out waits for the refund too, and needs its key.
  const own = reclaim(p);
  assert.equal(
    BigInt(own.minAccountSequence),
    BigInt(settlement(p, 0).sequence),
  );
  assert.equal(own.extraSigners.length, 1);
  assert.equal(own.operations[0].destination, p.provider);
  // With no minimum, Stellar accepts only the very next sequence number.
  assert.equal(t.minAccountSequence, undefined);
  for (let used = 0; used <= p.visits; used++)
    assert.equal(BigInt(t.sequence), BigInt(settlement(p, used).sequence) + 1n);
});
test("the joint account accepts USDC only inside a transaction", () => {
  for (const t of [
    settlement(p, 1),
    visit(p, 1, String(first + 1n)),
    ending(p, balances(p), String(first)),
  ]) {
    const limits = t.operations
      .filter((o) => o.type === "changeTrust")
      .map((o) => [o.source, o.line.equals(usdc), stroops(o.limit) > 0n]);
    assert.deepEqual(limits, [
      [p.joint, true, true],
      [p.joint, true, false],
    ]);
  }
});
test("each visit pays once and swaps the refund for a smaller one", () => {
  for (let i = 0; i < p.visits; i++) {
    const t = visit(p, i, String(first + BigInt(i)));
    assert.deepEqual(claimed(t), [balances(p)[i]]);
    const paid = t.operations.filter((o) => o.type === "payment");
    assert.equal(paid.length, 1);
    assert.equal(paid[0].destination, p.provider);
    assert.ok(paid[0].asset.equals(usdc));
    assert.equal(stroops(paid[0].amount), p.price);
    assert.deepEqual(authorized(t), [
      [digest(settlement(p, i)), 0],
      [digest(settlement(p, i + 1)), 2],
    ]);
    assert.ok(Number(t.timeBounds.maxTime) < p.cutoff);
  }
  assert.throws(() => visit(p, 0, String(first - 1n)));
  assert.throws(() => visit(p, 0, String(first + 999n)));
});
test("what is due never depends on the business until the refund is out", () => {
  const is = (q, t) => assert.equal(due(q) && digest(due(q)), t && digest(t));
  const open = { ...pass(0), rows: undefined };
  is({ ...open, now: p.closes - 1 }, null);
  is({ ...open, now: p.closes }, release(p));
  is({ ...open, now: p.closes, away: true }, null);
  is(pass(1), null);
  is(pass(1, { now: cutoff }), settlement(p, 1));
  is(pass(1, { now: cutoff, away: true }), settlement(p, 1));
  is(pass(1, { now: cutoff, spent: true }), depositReturn(p));
  is(pass(1, { now: cutoff, spent: true, away: true }), null);
  is(pass(1, { now: cutoff, spent: true, lost: true }), null);
  is(pass(1, { now: cutoff, merged: "x" }), null);
  is(pass(4), settlement(p, 4));
  is(pass(4, { away: true }), null);
  is(pass(4, { ledger: maxLedger }), null);
});
test("a failed purchase or a wasted release never traps the deposit", () => {
  const is = (q, t) => assert.equal(due(q) && digest(due(q)), t && digest(t)),
    open = (now, gone) => ({
      ...pass(0, { now }),
      rows: undefined,
      ...usedUp(p, gone, false),
    });
  assert.ok(open(p.closes, ["purchase"]).failed);
  is(open(p.closes - 1, ["purchase"]), null);
  is(open(p.closes, ["purchase"]), release(p));
  // The settlement refunds nothing here. It fails, and that lets the business
  // reclaim the deposit.
  is(open(p.closes, ["release"]), null);
  is(open(cutoff, ["release"]), settlement(p, 0));
  assert.ok(doomed(open(cutoff, ["release"])));
  assert.equal(doomed(open(p.closes, ["purchase"])), false);
  const wasted = open(cutoff, ["release", "settlement"]);
  is(wasted, null);
  assert.ok(wasted.reclaimable && !wasted.lost);
  const bought = {
    ...pass(1, { now: cutoff }),
    ...usedUp(p, ["settlement", "depositReturn"], true),
  };
  is(bought, null);
  assert.ok(bought.reclaimable && !stranded(bought));
  // Format 6 could not recover from either.
  const old = { ...p, version: 6 };
  assert.ok(usedUp(old, ["purchase"], false).lost);
  assert.ok(usedUp(old, ["settlement", "depositReturn"], true).lost);
});
test("the purchase never uses a number Stellar refuses", () => {
  assert.notEqual(BigInt(purchase(p).sequence) % (1n << 32n), 0n);
});
test("offers recorded in older formats still rebuild exactly", () => {
  for (const [version, xdr] of Object.entries(recorded))
    assert.equal(terms(parse(xdr)).version, Number(version));
});
test("a wallet that can't take the refund gets time before it is tried", () => {
  const blocked = (now, change) => pass(1, { now, blocked: true, ...change }),
    is = (q, t) => assert.equal(due(q) && digest(due(q)), t && digest(t));
  is(blocked(cutoff), null);
  assert.ok(byHand(blocked(cutoff)));
  assert.equal(stranded(blocked(cutoff)), false);
  // From here the customer can claim alone, so trying costs them nothing and
  // frees the deposit without their signature.
  is(blocked(fallback(p)), settlement(p, 1));
  const failed = blocked(fallback(p), { spent: true });
  is(failed, depositReturn(p));
  assert.ok(byHand(failed));
  assert.ok(byHand(blocked(fallback(p), { merged: "x" })));
  const alone = pass(1, { now: fallback(p) });
  for (const r of alone.rows.slice(1)) r.state = "Recovered";
  is(alone, settlement(p, 1));
  assert.equal(byHand(alone), false);
  assert.equal(byHand(pass(1, { now: cutoff })), false);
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
  const back = depositReturn(p),
    own = reclaim(p),
    gone = (...args) => verifyJoint(p, ...args);
  assert.deepEqual(
    gone(account(purchase(p), release(p), settlement(p, 0), own)),
    [],
  );
  assert.deepEqual(gone(account(release(p), settlement(p, 0), own)), [
    "purchase",
  ]);
  assert.deepEqual(gone(account(purchase(p), settlement(p, 0), own)), [
    "release",
  ]);
  assert.throws(() => gone(account(purchase(p), release(p), own)));
  assert.deepEqual(gone(account(settlement(p, 1), back, own), 1), []);
  assert.deepEqual(gone(account(back, own), 1), ["settlement"]);
  assert.deepEqual(gone(account(own), 1), ["settlement", "depositReturn"]);
  assert.equal(gone(account(), 1).length, 3);
  // The deposit can never be the first to go.
  assert.throws(() => verifyJoint(p, account(settlement(p, 1), own), 1));
  assert.throws(() => verifyJoint(p, account(settlement(p, 0), back, own), 1));
  assert.throws(() =>
    verifyJoint(p, account(settlement(p, 1), settlement(p, 0), back, own), 1),
  );
  const weak = account(settlement(p, 1), back, own);
  weak.thresholds.med_threshold = 1;
  assert.throws(() => verifyJoint(p, weak, 1));
  const extra = account(settlement(p, 1), back, own);
  extra.signers.push({ key: Keypair.random().publicKey(), weight: 1 });
  assert.throws(() => verifyJoint(p, extra, 1));
});
test("the deposit covers every fee and the reserve each step borrows", () => {
  const largest = terms(parse(make({ visits: limits.visits }).toXDR())),
    reserve = 5000000n,
    held = stroops(deposit + "00000"),
    fees = [
      purchase(largest),
      ...Array.from({ length: limits.visits }, (_, i) =>
        visit(largest, i, String(first + BigInt(i))),
      ),
      settlement(largest, 0),
      depositReturn(largest),
    ].reduce((sum, t) => sum + BigInt(t.fee), 0n);
  // Two for the account and one for each of its six signers.
  assert.ok(held >= 8n * reserve + BigInt(purchase(largest).fee));
  // Five signers once it is bought, and USDC for the length of a transaction.
  assert.ok(held >= 8n * reserve + fees);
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
    `U7/1/${cutoff}/4/40.5`,
    `U7/1/${cutoff}/04/40.50`,
    `U7/1/${cutoff}/4/040.50`,
    `U7/1/${cutoff + 1}/4/40.50`,
    `U7/1/${cutoff}/21/40.50`,
    `U7/1/${cutoff}`,
    `U8/1/${cutoff}/4/40.50`,
    `U4/1/${cutoff}/4/40.50`,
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
