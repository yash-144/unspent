import {
  Keypair,
  Operation,
  Asset,
  Networks,
  Claimant,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import { network } from "./ledger.mjs";
export async function friendbot(address) {
  const response = await fetch(
    "https://friendbot.stellar.org/?addr=" + address,
  );
  if (!response.ok) throw Error("Testnet faucet unavailable. Try again later.");
}
// An isolated exercise. The real package proof runs in demo/merchant.mjs.
export async function seed() {
  const customer = Keypair.random(),
    address = customer.publicKey();
  await friendbot(address);
  const account = await network.loadAccount(address);
  const time = Date.parse(
    (await network.ledgers().order("desc").limit(1).call()).records[0]
      .closed_at,
  );
  const early = Claimant.predicateBeforeAbsoluteTime(String(time / 1000 + 20));
  const joint = Keypair.random().publicKey();
  const b = new TransactionBuilder(account, {
    fee: "1000",
    networkPassphrase: Networks.TESTNET,
  });
  for (let i = 0; i < 2; i++)
    b.addOperation(
      Operation.createClaimableBalance({
        asset: Asset.native(),
        amount: "2",
        claimants: [
          new Claimant(joint, early),
          new Claimant(address, Claimant.predicateNot(early)),
        ],
      }),
    );
  const tx = b.setTimeout(90).build();
  tx.sign(customer);
  await network.submitTransaction(tx);
  return customer;
}
