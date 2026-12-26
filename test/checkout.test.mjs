import { test } from "node:test";
import assert from "node:assert/strict";
import {
  Keypair,
  TransactionBuilder,
  Operation,
  Asset,
} from "@stellar/stellar-sdk";
import {
  offer,
  terms,
  parse,
  fund,
  visit,
  approveRequest,
  attach,
  verifyJoint,
  signature,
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
  verifyJoint(p, a);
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
