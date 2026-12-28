// Read-only verification of the recorded runs on Stellar Testnet.
import assert from "node:assert/strict";
import { network, usdc } from "../recovery/ledger.mjs";
import { mergeReserve, reclaimTicket } from "./legacy.mjs";
import {
  depositReturn,
  digest,
  parse,
  purchase,
  read,
  release,
  settlement,
  signature,
} from "./protocol.mjs";
// The ledger proves which keys signed. That separate Varial wallets held them,
// and that one tab held both demo keys, comes from docs/checkout.md.
const runs = {
  "Archived XLM demo with manual recovery":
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
  for (const signer of signers)
    signature(t, typeof signer === "function" ? signer(t) : signer);
  console.log(hash, signers.length, "signature(s)", r.created_at);
  return {
    t,
    time: Date.parse(r.created_at) / 1000,
    fee: BigInt(r.fee_charged),
  };
}
// Verify the walkthrough independently of older Testnet history.
async function verifyDemo() {
  console.log("Unspent demo · three driving lessons");
  const offer =
    "8a06b024cdf476ad2841d6741459b5817ed426d4586435c9536a77b6a7709888";
  const p = await read(offer);
  assert.deepEqual(
    p.rows.map((r) => r.state),
    ["Paid", "Refunded", "Refunded"],
  );
  assert.equal(p.funding, digest(purchase(p)));
  assert.equal(p.rows[1].hash, p.rows[2].hash);
  assert.equal(p.rows[1].hash, digest(settlement(p, 1)));
  await receipt(offer, p.provider, p.joint);
  await receipt(p.funding, p.customer);
  const lesson = await receipt(p.rows[0].hash, p.provider, p.customer);
  const closure = await receipt(
    "e2844ba5feba464db9041b9dced6676906d3ae51d6d667e93102638bd5ad7650",
    p.provider,
    // The temporary destination also signs to accept the school's USDC.
    (t) => t.operations[0].destination,
  );
  assert.equal(closure.t.source, p.provider);
  assert.equal(closure.t.operations[0].type, "createAccount");
  assert.equal(closure.t.operations.at(-1).type, "accountMerge");
  assert.equal(
    closure.t.operations.at(-1).destination,
    closure.t.operations[0].destination,
  );
  assert.ok(lesson.time <= closure.time && closure.time < p.cutoff);
  const refund = await receipt(p.rows[1].hash);
  assert.ok(refund.time >= p.cutoff);
  for (const [tx, destination, amount] of [
    [lesson.t, p.provider, 2],
    [refund.t, p.customer, 4],
  ]) {
    assert.ok(
      tx.operations.some(
        (op) =>
          op.type === "payment" &&
          op.destination === destination &&
          op.asset.equals(usdc) &&
          Number(op.amount) === amount,
      ),
    );
  }
  console.log(
    "Verified 2 USDC paid and 4 USDC refunded after closure with zero new signatures.",
  );
}
await verifyDemo();
if (process.argv.includes("--demo")) process.exit(0);

async function verifyClosure(pack) {
  assert.ok(pack.version >= 2);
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
// The refund is rebuilt from the public offer alone. It must be the one that
// ran, and it must have needed no signature.
async function verifyAutomatic(label, setup) {
  console.log("\n" + label);
  const p = await read(setup);
  assert.deepEqual(
    p.rows.map((r) => r.state),
    ["Paid", "Refunded", "Refunded"],
  );
  assert.equal(p.funding, digest(purchase(p)));
  const { hash } = p.rows[1];
  assert.equal(hash, digest(settlement(p, 1)));
  await receipt(setup, p.provider, p.joint);
  await receipt(p.funding, p.customer);
  await receipt(p.rows[0].hash, p.provider, p.customer);
  const refund = await receipt(hash);
  assert.ok(refund.time >= p.cutoff);
  const payment = refund.t.operations.find((o) => o.type === "payment");
  assert.equal(payment.destination, p.customer);
  if (p.version < 6) assert.equal(p.merged, hash);
  else {
    // The deposit has a transaction of its own, and it cannot go first.
    assert.ok(payment.asset.equals(usdc));
    assert.equal(p.merged, digest(depositReturn(p)));
    assert.ok((await receipt(p.merged)).time >= refund.time);
  }
  console.log("Two visits refunded by a transaction nobody signed.");
}
await verifyAutomatic(
  "Automatic refund in USDC, current format, two Varial wallets",
  "b75799b302d35e36ccec31c6d4dab6717901a6aa897e7fbc385eb625da9d05cc",
);
await verifyAutomatic(
  "Automatic refund in USDC, format 6, two Varial wallets",
  "751cd16bcb27a214f9dc2640f1e73d0569133b96dee5629a72988cf982b95974",
);
await verifyAutomatic(
  "Automatic refund in XLM, sent by the keeper",
  "ff6569b341e797a415acb37a3e6f9bc8717c01ff18e0785e607ef298da717398",
);
await verifyAutomatic(
  "Automatic refund in XLM, two Varial wallets",
  "ebe4a8f8f65f7b8f2fffe17217046bc3ffdd7c32238dff438f32390f3e75bfee",
);
// Format 6, in USDC. The business deleted its account before the end date, so
// this refund could not have depended on it.
console.log("\nRefund in USDC after the business closed its wallet");
const closed =
  "dd649687e669cd1efcd80cfec8ef6e8e20e194537192504c60cec3355d982e38";
const gone = await read(closed);
await receipt(closed, gone.provider, gone.joint);
await receipt(gone.funding, gone.customer);
const removal = await receipt(
  "c54dfd3c69518512a621f3950d0a4a6c4e60ea428d360b2495ecbab214c34938",
  gone.provider,
);
assert.equal(removal.t.source, gone.provider);
assert.equal(removal.t.operations.at(-1).type, "accountMerge");
const [first] = gone.rows;
assert.ok(gone.rows.every((r) => r.hash === first.hash));
assert.equal(first.hash, digest(settlement(gone, 0)));
const refunded = await receipt(first.hash);
assert.ok(removal.time < refunded.time && refunded.time >= gone.cutoff);
const paid = refunded.t.operations.at(-2);
assert.equal(paid.destination, gone.customer);
assert.ok(paid.asset.equals(usdc));
assert.equal(gone.merged, digest(depositReturn(gone)));
assert.ok((await receipt(gone.merged)).time > refunded.time);

async function verifyAgreed(label, setup) {
  console.log("\n" + label);
  const p = await read(setup);
  await receipt(setup, p.provider, p.joint);
  await receipt(p.funding, p.customer);
  await receipt(p.rows[0].hash, p.provider, p.customer);
  const both = await receipt(p.merged, p.provider, p.customer);
  assert.ok(both.time < p.cutoff);
  assert.equal(p.rows.filter((r) => r.state === "Refunded").length, 9);
}
await verifyAgreed(
  "Agreed ending in USDC, current format, two Varial wallets",
  "da907f7321abca3f3a7809e79d5ac4f9862d064c37f460cd492786fd69b03d8f",
);
await verifyAgreed(
  "Agreed ending in USDC, format 6, two Varial wallets",
  "af72ee838eebe50e662c8b2eeeaa61b7d5c240f8f0ecd12657ababfd9ea92796",
);
await verifyAgreed(
  "Agreed ending in XLM, two Varial wallets",
  "7e615ed893d2e01db146a07c21d1a45f328a8c4283b742b083ca9394a082fe28",
);
console.log("\nUnsold offer, released before its end date");
const early =
  "6d524f2a5cb7ed63eb281c67b86d194db905256e69371959c4cf48c88cfb4e9b";
const unsold = await read(early);
await receipt(early, unsold.provider, unsold.joint);
assert.equal(unsold.merged, digest(release(unsold)));
assert.ok((await receipt(unsold.merged)).time < unsold.cutoff);

console.log("\nOlder offer that nobody bought");
const unused =
  "d030c8c369c60a13cc28148a70735415be54d133541d496cc8e2fd4b8f8732da";
const expired = await read(unused);
await receipt(unused, expired.provider, expired.joint);
const ticket = await receipt(expired.reclaimed, expired.provider);
assert.equal(
  digest(reclaimTicket(expired, ticket.t.sequence)),
  expired.reclaimed,
);
assert.ok(ticket.time >= expired.closes);
await verifyClosure(expired);
console.log(
  "Provider recovered 2.50099 test XLM and the unused ticket.\n\nPASSED. All 60 receipts match.",
);
