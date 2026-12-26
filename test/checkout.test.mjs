import { test } from "node:test";
import assert from "node:assert/strict";
import {
  Keypair,
  TransactionBuilder,
  Operation,
  Asset,
  StrKey,
  Networks,
  Memo,
} from "@stellar/stellar-sdk";
import { stroops } from "../demo/terms.mjs";
import { readFileSync } from "node:fs";
import { services } from "../checkout/protocol.mjs";
import { pack, unpack } from "../checkout/link.mjs";
import {
  mergeReserve,
  reclaimTicket,
  offer,
  terms,
  parse,
  fund,
  visit,
  approveRequest,
  attach,
  verifyJoint,
  signature,
  settled,
  approveEnding,
  endPass,
  isEnding,
  proposer,
  refundable,
  deposit,
  issuer,
  closing,
  limits,
  total,
  digest,
} from "../checkout/protocol.mjs";
const c = Keypair.random(),
  m = Keypair.random(),
  j = Keypair.random(),
  cutoff = 1800000000;
const p = terms(
  parse(
    offer(
      {
        provider: m.publicKey(),
        customer: c.publicKey(),
        joint: j.publicKey(),
        service: 1,
        maxLedger: 6457350,
        visits: 3,
        price: 20000000n,
        cutoff,
        closes: cutoff - 60,
      },
      "100",
    ).toXDR(),
  ),
);
const f = fund(p, "20"),
  id = f.getClaimableBalanceId(1);
test("one-use offer ticket binds all three visits and the funding deadline", () => {
  assert.equal(f.operations[0].balanceId, p.ticket);
  assert.equal(fund(p, "21").operations[0].balanceId, p.ticket);
  assert.equal(f.timeBounds.maxTime, String(cutoff - 60));
  assert.equal(
    new Set([1, 2, 3].map((n) => f.getClaimableBalanceId(n))).size,
    3,
  );
  const bad = TransactionBuilder.cloneFrom(offer(p, "100"))
    .addOperation(Operation.bumpSequence({ bumpTo: "200" }))
    .build();
  assert.throws(() => terms(bad));
  assert.throws(() => offer({ ...p, customer: p.provider }, "100"));
});
test("reject additional live signers or weaker thresholds", () => {
  const a = {
    id: p.joint,
    signers: [p.customer, p.provider].map((key) => ({ key, weight: 1 })),
    thresholds: { low_threshold: 2, med_threshold: 2, high_threshold: 2 },
  };
  assert.throws(() => verifyJoint(p, a));
  a.signers.push({
    key: StrKey.encodePreAuthTx(mergeReserve(p).hash()),
    weight: 2,
  });
  verifyJoint(p, a);
  assert.throws(() => verifyJoint({ ...p, cutoff: cutoff - 1 }, a));
  a.thresholds.med_threshold = 1;
  assert.throws(() => verifyJoint(p, a));
  a.thresholds.med_threshold = 2;
  a.signers.push({ key: p.joint, weight: 1 });
  assert.throws(() => verifyJoint(p, a));
});
test("both independent signatures survive a wallet returning only its own", () => {
  const t = visit(p, id, "101");
  t.sign(m);
  approveRequest(p, id, t, "101", cutoff - 1);
  const other = visit(p, id, "101");
  other.sign(c);
  attach(t, other, p.customer);
  signature(t, p.provider);
  signature(t, p.customer);
});
test("reject a different balance, elapsed window, replay, changed recipient and appended operation", () => {
  const t = visit(p, id, "101");
  t.sign(m);
  for (const args of [
    [f.getClaimableBalanceId(2), t, "101", 1],
    [id, t, "101", cutoff],
    [id, t, "102", 1],
  ])
    assert.throws(() => approveRequest(p, ...args));
  const pay = Operation.payment({
    destination: p.customer,
    asset: Asset.native(),
    amount: "2",
    source: p.joint,
  });
  for (const clearOperations of [true, false]) {
    const builder = TransactionBuilder.cloneFrom(visit(p, id, "101"), {
      clearOperations,
    });
    if (clearOperations)
      builder.addOperation(
        Operation.claimClaimableBalance({ balanceId: id, source: p.joint }),
      );
    const bad = builder.addOperation(pay).build();
    bad.sign(m);
    assert.throws(() => approveRequest(p, id, bad, "101", 1));
  }
});

test("reserve return is time locked, targets only the provider and cannot consume a visit", () => {
  const tx = parse(mergeReserve(p).toXDR());
  assert.equal(tx.operations.length, 1);
  assert.equal(tx.operations[0].type, "accountMerge");
  assert.equal(tx.operations[0].destination, p.provider);
  assert.equal(tx.source, p.joint);
  assert.equal(Number(tx.timeBounds.minTime), cutoff);
  assert.ok(tx.ledgerBounds.minLedger > p.maxLedger);
  assert.equal(BigInt(tx.sequence), BigInt(p.maxLedger) << 32n);
  assert.equal(String(tx.minAccountSequence), "1");
  const back = reclaimTicket(p, "98");
  assert.equal(back.operations[0].balanceId, p.ticket);
  assert.equal(back.source, p.provider);
  assert.equal(Number(back.timeBounds.minTime), cutoff - 60);
});

test("a sponsored fee does not hide the transaction it wraps", () => {
  const inner = reclaimTicket(p, "98");
  inner.sign(m);
  const outer = TransactionBuilder.buildFeeBumpTransaction(
    Keypair.random(),
    "2000",
    inner,
    Networks.TESTNET,
  );
  const plain = settled({ envelope_xdr: inner.toXDR() });
  const wrapped = settled({ envelope_xdr: outer.toXDR() });
  assert.equal(digest(plain), digest(inner));
  assert.equal(digest(wrapped), digest(inner));
  assert.equal(wrapped.operations[0].balanceId, p.ticket);
});

const custom = (change = {}) =>
  offer(
    {
      ...p,
      version: undefined,
      visits: 10,
      price: 405000000n,
      closes: cutoff - 86400,
      ...change,
    },
    "100",
  );
test("price, visits and both deadlines survive the public memo", () => {
  for (const [visits, price] of [
    [1, limits.minPrice],
    [10, 405000000n],
    [limits.visits, limits.maxPrice],
  ]) {
    const t = custom({ visits, price, service: 2, cutoff: 9999999999 });
    assert.ok(Buffer.from(t.memo.value).length <= 28);
    const read = terms(parse(t.toXDR()));
    assert.equal(read.visits, visits);
    assert.equal(read.price, price);
    assert.equal(read.closes, cutoff - 86400);
    const funding = fund(read, "20");
    assert.equal(funding.operations.length, visits + 1);
    assert.equal(
      funding.operations.slice(1).reduce((n, o) => n + stroops(o.amount), 0n),
      total(read),
    );
  }
});
test("reject terms outside the published limits", () => {
  for (const change of [
    { visits: 0 },
    { visits: 21 },
    { visits: 2.5 },
    { price: 0n },
    { price: limits.minPrice - 100000n },
    { price: limits.maxPrice + 100000n },
    { price: 20000001n },
    { closes: cutoff - 59 },
  ])
    assert.throws(
      () => custom(change),
      undefined,
      JSON.stringify(Object.keys(change)),
    );
});
test("reject a request at another price and misspelled terms", () => {
  const q = terms(parse(custom().toXDR())),
    first = fund(q, "20").getClaimableBalanceId(1);
  const dearer = visit({ ...q, price: 415000000n }, first, "101");
  dearer.sign(m);
  assert.throws(() => approveRequest(q, first, dearer, "101", 1));
  const rewrite = (memo) =>
    TransactionBuilder.cloneFrom(parse(custom().toXDR()))
      .addMemo(Memo.text(memo))
      .build();
  // Only one spelling of the same terms is accepted.
  for (const memo of [
    `U4/1/${cutoff}/10/40.5`,
    `U4/1/${cutoff}/010/40.50`,
    `U4/1/${cutoff}/10/040.50`,
    `U4/1/${cutoff + 1}/10/40.50`,
    `U4/1/${cutoff}/21/40.50`,
    `U4/1/${cutoff}`,
    `U5/1/${cutoff}/10/40.50`,
  ])
    assert.throws(() => terms(rewrite(memo)), undefined, memo);
});
test("long offers stop taking money within a day, short tests a minute early", () => {
  assert.equal(closing(1000, 240), 1180);
  assert.equal(closing(1000, 86400), 1000 + 43200);
  assert.equal(closing(1000, 30 * 86400), 1000 + 86400);
});

test("a check-in depends on its own pass, never on the provider's other work", () => {
  const read = terms(parse(custom().toXDR()));
  assert.equal(read.version, 4);
  assert.equal(issuer(read), read.joint);
  const first = fund(read, "20").getClaimableBalanceId(1),
    request = visit(read, first, "101");
  assert.equal(request.source, read.joint);
  // Both signatures are still required and the payee is still the provider.
  assert.equal(request.operations[1].destination, read.provider);
  assert.throws(() => approveRequest(read, first, request, "101", 1));
});
test("the deposit covers every fee and the return survives every visit", () => {
  const read = terms(
    parse(custom({ visits: limits.visits, price: limits.minPrice }).toXDR()),
  );
  const spare = stroops(deposit() + "0000") - 25000000n;
  assert.ok(spare >= BigInt(limits.visits) * 2000n + 1000n);
  // Joint sequences start at creation ledger << 32, before maxLedger.
  const start = BigInt(read.maxLedger - 1) << 32n,
    merge = mergeReserve(read);
  assert.ok(start + BigInt(limits.visits) < BigInt(merge.sequence));
  assert.equal(String(merge.minAccountSequence), "1");
});
test("offers made in earlier formats keep their original check-ins", () => {
  const old = terms(parse(custom({ version: 3 }).toXDR()));
  assert.equal(old.version, 3);
  assert.equal(deposit(3), "2.501");
  assert.equal(issuer(old), old.provider);
  assert.equal(visit(old, p.ticket, "9").source, old.provider);
});

// Ten visits at 40.50 XLM with the first already paid.
function used(change = {}) {
  const q = terms(parse(custom().toXDR())),
    f = fund(q, "20");
  return {
    ...q,
    now: 1,
    sequence: "100",
    rows: Array.from({ length: 10 }, (_, i) => ({
      id: f.getClaimableBalanceId(i + 1),
      state: i ? "Reserved" : "Paid",
    })),
    ...change,
  };
}
test("an early ending refunds every unpaid visit and nothing else", () => {
  const q = used(),
    ids = refundable(q),
    t = parse(endPass(q, ids, "101").toXDR());
  assert.equal(ids.length, 9);
  assert.ok(isEnding(t));
  assert.equal(isEnding(visit(q, ids[0], "101")), false);
  const pay = t.operations.find((o) => o.type === "payment");
  assert.equal(pay.destination, q.customer);
  assert.equal(stroops(pay.amount), 9n * 405000000n);
  assert.equal(t.operations.at(-1).destination, q.provider);
  assert.ok(t.operations.every((o) => o.source === q.joint));
  assert.equal(Number(t.timeBounds.maxTime), q.cutoff - 1);
});
test("only the other side can agree, and only to the current terms", () => {
  const q = used(),
    ids = refundable(q),
    make = (p = q, list = ids, seq = "101") => {
      const t = endPass(p, list, seq);
      t.sign(m);
      return t;
    };
  assert.equal(proposer(q, make()), "provider");
  approveEnding(q, make(), q.customer);
  assert.throws(() => approveEnding(q, make(), q.provider), /other person/);
  // A visit left out, a payee swapped, a payment since, or an ended pass.
  assert.throws(() => approveEnding(q, make(q, ids.slice(1)), q.customer));
  assert.throws(() => approveEnding(q, make(q, []), q.customer));
  assert.throws(() =>
    approveEnding(q, make({ ...q, customer: q.provider }), q.customer),
  );
  assert.throws(() =>
    approveEnding({ ...q, sequence: "101" }, make(), q.customer),
  );
  assert.throws(() => approveEnding({ ...q, merged: "x" }, make(), q.customer));
  const forged = endPass(q, ids, "101");
  forged.sign(Keypair.random());
  assert.throws(() => approveEnding(q, forged, q.customer), /signature/);
  // After the deadline the customer claims alone. Only the deposit is left.
  assert.deepEqual(refundable(used({ now: q.cutoff })), []);
  assert.throws(() => endPass({ ...q, version: 3 }, ids, "101"));
});
test("signed links survive being re-encoded by other apps", () => {
  const hash = "a".repeat(64),
    t = visit(p, id, "101");
  t.sign(m);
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
