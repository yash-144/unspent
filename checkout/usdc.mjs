// Gets a wallet ready to pay in USDC. These build transactions and sign nothing.
import { Operation } from "@stellar/stellar-sdk";
import {
  accepts,
  network,
  short,
  spendable,
  swap,
  usdc,
} from "../recovery/ledger.mjs";
import { build, check, clock, next } from "./core.mjs";

// Swaps test XLM for Circle's test USDC on Stellar's own exchange, so nobody
// needs a separate faucet. Works on any wallet with enough test XLM.
export async function swapFor(address, amount) {
  const { most, op } = await swap(address, amount);
  const account = await network.loadAccount(address),
    { now, reserve } = await clock(),
    accept = !accepts(account, usdc);
  check(
    spendable(account, reserve) >= most + (accept ? reserve : 0n) + 2000n,
    `You need about ${short(most)} test XLM in this wallet to get this much test USDC.`,
  );
  return build({
    source: address,
    sequence: next(account),
    until: now + 120,
    ops: [...(accept ? [Operation.changeTrust({ asset: usdc })] : []), op],
  });
}
// For a wallet that removed USDC after paying with it.
export async function openLine(address) {
  const account = await network.loadAccount(address),
    { now } = await clock();
  return build({
    source: address,
    sequence: next(account),
    until: now + 120,
    ops: [Operation.changeTrust({ asset: usdc })],
  });
}
