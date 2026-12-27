// Lets someone trying the demo shut the business down, to see that the refund
// does not depend on it. Everything the business owns moves to a new wallet
// whose key is thrown away, and its account is deleted from Stellar.
import { Keypair, Operation } from "@stellar/stellar-sdk";
import { accepts, holds, network, usdc, xlm } from "../recovery/ledger.mjs";
import { build, clock, next } from "./core.mjs";

export async function closeAccount(address) {
  const account = await network.loadAccount(address),
    { now } = await clock(),
    elsewhere = Keypair.random(),
    destination = elsewhere.publicKey(),
    earned = holds(account, usdc);
  const t = build({
    source: address,
    sequence: next(account),
    until: now + 120,
    ops: [
      Operation.createAccount({ destination, startingBalance: "2" }),
      Operation.changeTrust({ source: destination, asset: usdc }),
      ...(earned > 0n
        ? [
            Operation.payment({
              destination,
              asset: usdc,
              amount: xlm(earned),
            }),
          ]
        : []),
      ...(accepts(account, usdc)
        ? [Operation.changeTrust({ asset: usdc, limit: "0" })]
        : []),
      Operation.accountMerge({ destination }),
    ],
  });
  t.sign(elsewhere);
  return t;
}
