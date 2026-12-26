import { test } from "node:test";
import assert from "node:assert/strict";
import {
  Keypair,
  TransactionBuilder,
  Operation,
  Asset,
  StrKey,
  Networks,
} from "@stellar/stellar-sdk";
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
        cutoff,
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
