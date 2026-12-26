import { h, key, id, fund, send, create } from "./net.mjs";
import {
  Keypair,
  Asset,
  Operation as O,
  Claimant as C,
  TransactionBuilder,
  Networks,
} from "@stellar/stellar-sdk";
import { unit, units } from "./terms.mjs";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

// Single-use fixture. Both roles sign locally. No private material goes to the browser.
const customer = Keypair.fromSecret(readFileSync(0, "utf8"));
const fee = key(),
  merchant = key(),
  joint = key();
const emit = (stage, fields = {}) => process.send({ stage, ...fields });
emit("setup", {
  customer: id(customer),
  merchant: id(merchant),
  worker: process.pid,
});
await fund(fee);
const setup = await send(
  "setup",
  fee,
  [
    ...[customer, merchant, joint].map((k) => create(k, "100")),
    O.setOptions({
      source: id(joint),
      signer: { ed25519PublicKey: id(customer), weight: 1 },
    }),
    O.setOptions({
      source: id(joint),
      signer: { ed25519PublicKey: id(merchant), weight: 1 },
      masterWeight: 0,
      lowThreshold: 2,
      medThreshold: 2,
      highThreshold: 2,
    }),
  ],
  [joint],
);
const ledger = (await h.ledgers().order("desc").limit(1).call()).records[0];
const cutoff = Date.parse(ledger.closed_at) / 1000 + 45;
const before = C.predicateBeforeAbsoluteTime(String(cutoff));
emit("funding", { setup, cutoff });
const builder = new TransactionBuilder(await h.loadAccount(id(fee)), {
  networkPassphrase: Networks.TESTNET,
  fee: "1000",
});
for (let i = 0; i < units; i++)
  builder.addOperation(
    O.createClaimableBalance({
      source: id(customer),
      asset: Asset.native(),
      amount: unit,
      claimants: [
        new C(id(joint), before),
        new C(id(customer), C.predicateNot(before)),
      ],
    }),
  );
const tx = builder.setTimeout(30).build();
tx.sign(fee, customer);
const funding = await h.submitTransaction(tx);
emit("checking", { funding: funding.hash });
const ops = [
  O.claimClaimableBalance({
    source: id(joint),
    balanceId: tx.getClaimableBalanceId(0),
  }),
  O.payment({
    source: id(joint),
    destination: id(merchant),
    asset: Asset.native(),
    amount: unit,
  }),
];
await send("merchant only", fee, ops, [merchant], "op_bad_auth");
emit("paying", { blocked: true });
const release = await send("both sign", fee, ops, [merchant, customer]);
const earned = (await h.loadAccount(id(merchant))).balances.find(
  (x) => x.asset_type === "native",
);
assert.equal(earned.balance, "102.0000000");
emit("paid", { release });
process.disconnect();
