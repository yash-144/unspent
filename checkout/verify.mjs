// Read-only verification of the recorded runs on Stellar Testnet.
import assert from "node:assert/strict";
import { network } from "../recovery/ledger.mjs";
import {
  mergeReserve,
  reclaimTicket,
  read,
  parse,
  signature,
  digest,
} from "./protocol.mjs";
// The ledger proves which keys signed. That separate Varial wallets held them,
// and that one tab held both practice keys, comes from docs/checkout.md.
const runs = {
  "Practice wallets, shown in the film":
    "aa55bccc24158b429af9787dfeaeba156bcb8ebdcf0b7cb7cb42eace06e25902",
  "Two Varial wallets, recovery with the checkout server stopped":
    "af072c00fdc9adcd536be67af0da4f56f9aaea6260fd0e9b174aef6712667d83",
  "Two Varial wallets, earlier checkout design":
    "28ffd1bf1b52f5521c8df4a3ff10ae9397f7df8c2caf546073fe524e6b4fa32d",
};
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
async function verifyClosure(pack) {
  assert.equal(pack.version, 2);
  assert.equal(pack.merged, digest(mergeReserve(pack)));
  const closed = await receipt(pack.merged);
  assert.ok(closed.time >= pack.cutoff);
  assert.equal(closed.t.operations[0].destination, pack.provider);
  assert.equal(closed.fee, 100n);
  const effects = await network.effects().forTransaction(pack.merged).call();
  assert.ok(
    effects.records.some(
      (e) =>
        e.type === "account_credited" &&
        e.account === pack.provider &&
        e.amount === "2.5009900",
    ),
  );
}
async function verifyPass(label, setup) {
  console.log("\n" + label);
  const p = await read(setup);
  assert.deepEqual(
    p.rows.map((r) => r.state),
    ["Paid", "Recovered", "Recovered"],
  );
  const [visit, second, third] = p.rows;
  assert.equal(second.hash, third.hash);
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
  await verifyClosure(p);
  console.log(
    "One joint payment, two customer-only claims. Net recovery 3.99998 test XLM. Provider deposit returned.",
  );
}
for (const [label, setup] of Object.entries(runs))
  await verifyPass(label, setup);
console.log("\nOffer that nobody bought");
const unused =
  "d030c8c369c60a13cc28148a70735415be54d133541d496cc8e2fd4b8f8732da";
const expired = await read(unused);
await receipt(unused, expired.provider, expired.joint);
const ticket = await receipt(expired.reclaimed, expired.provider);
assert.equal(
  digest(reclaimTicket(expired, ticket.t.sequence)),
  expired.reclaimed,
);
assert.ok(ticket.time >= expired.cutoff - 60);
await verifyClosure(expired);
console.log(
  "Provider recovered 2.50099 test XLM and the unused ticket.\n\nPASSED. All 18 receipts match.",
);
