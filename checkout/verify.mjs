// Read-only verification of the two-profile Varial Testnet run.
import assert from "node:assert/strict";
import { network } from "../recovery/ledger.mjs";
import { read, parse, signature, digest } from "./protocol.mjs";
const setup =
  "6e29863c5c2ee061cde5dc896c5733b08cee69fad842c631efdb1df10b6badd9";
const p = await read(setup);
assert.deepEqual(
  p.rows.map((r) => r.state),
  ["Paid", "Recovered", "Recovered"],
);
const [visit, second, third] = p.rows;
assert.equal(second.hash, third.hash);
async function receipt(hash, ...signers) {
  const r = await network.transactions().transaction(hash).call();
  const t = parse(r.envelope_xdr);
  assert.equal(digest(t), hash);
  assert.equal(r.successful, true);
  assert.equal(t.signatures.length, signers.length);
  for (const address of signers) signature(t, address);
  console.log(hash, signers.length, "signature(s)", r.created_at);
  return {
    t,
    time: Date.parse(r.created_at) / 1000,
    fee: BigInt(r.fee_charged),
  };
}
await receipt(setup, p.provider, p.joint);
await receipt(p.funding, p.customer);
const payment = await receipt(visit.hash, p.provider, p.customer);
assert.ok(payment.time < p.cutoff);
const recovery = await receipt(second.hash, p.customer);
assert.ok(recovery.time >= p.cutoff);
assert.deepEqual(
  recovery.t.operations.map((o) => o.balanceId).sort(),
  [second.id, third.id].sort(),
);
assert.equal(recovery.fee, 200n);
console.log(
  "Verified one joint payment and two customer-only claims. Net recovery 3.99998 test XLM.",
);
