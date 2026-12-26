// Offer formats 1 to 4, which can still be opened and verified.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  Keypair,
  TransactionBuilder,
  Operation,
  StrKey,
  Networks,
} from "@stellar/stellar-sdk";
import { stroops } from "../demo/terms.mjs";
import {
  deposit,
  endedBy,
  endPass,
  fund,
  issuer,
  mergeReserve,
  offer,
  reclaimTicket,
  terms,
  verifyJoint,
  visit,
} from "../checkout/legacy.mjs";
import {
  attach,
  digest,
  limits,
  parse,
  settled,
  signature,
  total,
} from "../checkout/core.mjs";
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
  const other = visit(p, id, "101");
  other.sign(c);
  attach(t, other, p.customer);
  signature(t, p.provider);
  signature(t, p.customer);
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

test("a check-in depends on its own pass, never on the provider's other work", () => {
  const read = terms(parse(custom().toXDR()));
  assert.equal(read.version, 4);
  assert.equal(issuer(read), read.joint);
  const first = fund(read, "20").getClaimableBalanceId(1),
    request = visit(read, first, "101");
  assert.equal(request.source, read.joint);
  // Both signatures are still required and the payee is still the provider.
  assert.equal(request.operations[1].destination, read.provider);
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

test("an agreed ending of an old pass is still recognized", () => {
  const q = terms(parse(custom().toXDR())),
    f = fund(q, "20"),
    ids = [2, 3].map((n) => f.getClaimableBalanceId(n));
  assert.ok(endedBy(q, endPass(q, ids, "101")));
  assert.equal(endedBy(q, visit(q, ids[0], "101")), false);
  assert.throws(() => endPass({ ...q, version: 3 }, ids, "101"));
});
