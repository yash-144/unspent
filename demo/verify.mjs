// Independent read-only verification of a recorded run of the scripted demo.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { Claimant, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
import { h } from "./net.mjs";
import { currency, stroops, unit } from "./terms.mjs";
const events = readFileSync(
  new URL("../docs/run.ndjson", import.meta.url),
  "utf8",
)
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line));
const run = Object.assign({}, ...events);
async function load(field) {
  const receipt = await h.transactions().transaction(run[field]).call();
  assert(receipt.successful);
  const tx = TransactionBuilder.fromXDR(receipt.envelope_xdr, Networks.TESTNET);
  assert.equal(tx.hash().toString("hex"), run[field]);
  console.log(field, receipt.created_at, receipt.hash);
  return { tx, receipt };
}
const setup = await load("setup");
const [customer, merchant, joint] = setup.tx.operations.map(
  (op) => op.destination,
);
const [first, last] = setup.tx.operations.slice(3, 5);
assert.equal(first.source, joint);
assert.equal(last.source, joint);
assert.equal(first.signer.ed25519PublicKey, customer);
assert.equal(last.signer.ed25519PublicKey, merchant);
assert.equal(first.signer.weight, 1);
assert.equal(last.signer.weight, 1);
assert.deepEqual(
  [last.masterWeight, last.lowThreshold, last.medThreshold, last.highThreshold],
  [0, 2, 2, 2],
);
const funding = await load("funding");
assert.equal(funding.tx.operations.length, 3);
const balances = funding.tx.operations.map((op, i) => {
  assert.equal(op.type, "createClaimableBalance");
  assert.equal(op.asset.toString(), currency);
  assert.equal(op.source, customer);
  assert.equal(stroops(op.amount), stroops(unit));
  assert.deepEqual(
    op.claimants.map((c) => c.destination),
    [joint, customer],
  );
  const before = Claimant.predicateBeforeAbsoluteTime(String(run.cutoff));
  assert.deepEqual(
    op.claimants.map((c) => c.predicate.toXDR("hex")),
    [before, Claimant.predicateNot(before)].map((p) => p.toXDR("hex")),
  );
  return funding.tx.getClaimableBalanceId(i);
});
const release = await load("release");
const [claim, pay] = release.tx.operations;
assert.equal(release.tx.operations.length, 2);
assert.equal(claim.balanceId, balances[0]);
assert.equal(claim.source, joint);
assert.equal(pay.type, "payment");
assert.equal(pay.destination, merchant);
assert.equal(pay.source, joint);
assert.equal(pay.asset.toString(), currency);
assert.equal(stroops(pay.amount), stroops(unit));
const refund = await load("recovery");
assert.equal(refund.tx.source, customer);
assert(Date.parse(release.receipt.created_at) < run.cutoff * 1000);
assert(Date.parse(refund.receipt.created_at) >= run.cutoff * 1000);
assert.deepEqual(
  refund.tx.operations
    .map((op) => {
      assert.equal(op.type, "claimClaimableBalance");
      assert.equal(op.source ?? refund.tx.source, customer);
      return op.balanceId;
    })
    .sort(),
  balances.slice(1).sort(),
);
assert.equal(2n * stroops(unit), stroops(run.net.toFixed(7)));
console.log(
  "PASS • all three funded balances accounted for. Net recovery:",
  run.net,
  "USDC",
);
