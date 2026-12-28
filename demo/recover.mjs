import {
  Horizon,
  Keypair,
  Networks,
  TransactionBuilder,
  Operation,
} from "@stellar/stellar-sdk";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { currency, recoveryTime, horizon, stroops, unit } from "./terms.mjs";

// This process receives only a disposable key. Reload everything else from Stellar.
const customer = Keypair.fromSecret(readFileSync(0, "utf8"));
const address = customer.publicKey();
const server = new Horizon.Server(horizon);
const rows = (
  await server.claimableBalances().claimant(address).limit(200).call()
).records;
assert.equal(rows.length, 2, "Expected two entries on this fresh demo account");
const deadlines = rows.map((r) => recoveryTime(r, address));
assert(deadlines.every(Number.isFinite) && deadlines[0] === deadlines[1]);
const until = deadlines[0];
const clock = async () =>
  Date.parse(
    (await server.ledgers().order("desc").limit(1).call()).records[0].closed_at,
  );
let now = await clock();
while (now < until) {
  process.send({
    stage: "waiting",
    found: rows.length,
    seconds: Math.ceil((until - now) / 1000),
  });
  await new Promise((resolve) => setTimeout(resolve, 2400));
  now = await clock();
}
process.send({ stage: "eligible", found: rows.length, seconds: 0 });
const a = await server.loadAccount(address);
const amount = (a) =>
  stroops(
    a.balances.find((x) => x.asset_code + ":" + x.asset_issuer === currency)
      .balance,
  );
const b = new TransactionBuilder(a, {
  networkPassphrase: Networks.TESTNET,
  fee: "1000",
});
for (const row of rows)
  b.addOperation(Operation.claimClaimableBalance({ balanceId: row.id }));
const tx = b.setTimeout(120).build();
tx.sign(customer);
const result = await server.submitTransaction(tx);
const delta = amount(await server.loadAccount(address)) - amount(a);
// The network fee is in XLM, so all of the USDC comes back.
assert.equal(delta, 2n * stroops(unit));
assert.equal(
  (await server.claimableBalances().claimant(address).call()).records.length,
  0,
);
process.send({
  stage: "done",
  recovery: result.hash,
  net: Number(delta) / 1e7,
  fee: Number(result.fee_charged) / 1e7,
});
process.disconnect();
