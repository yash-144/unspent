// Gets a wallet ready to pay in USDC. These build transactions and sign nothing.
import { Asset, Operation } from "@stellar/stellar-sdk";
import {
  accepts,
  network,
  short,
  spendable,
  usdc,
  xlm,
} from "../recovery/ledger.mjs";
import { stroops } from "../demo/terms.mjs";
import { build, check, clock, next } from "./core.mjs";

// Swaps test XLM for Circle's test USDC on Stellar's own exchange, so nobody
// needs a separate faucet. Works on any wallet with enough test XLM.
export async function swapFor(address, amount) {
  const { records } = await network
    .strictReceivePaths([Asset.native()], usdc, xlm(amount))
    .call();
  const quote = records.find((r) => r.source_asset_type === "native");
  check(
    quote,
    "Nobody is selling test USDC right now. Get some from Circle’s faucet at faucet.circle.com.",
  );
  // The rate may move a little before this is signed.
  const most = (stroops(quote.source_amount) * 105n) / 100n + 1n;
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
    ops: [
      ...(accept ? [Operation.changeTrust({ asset: usdc })] : []),
      Operation.pathPaymentStrictReceive({
        sendAsset: Asset.native(),
        sendMax: xlm(most),
        destination: address,
        destAsset: usdc,
        destAmount: xlm(amount),
        path: quote.path.map((a) => new Asset(a.asset_code, a.asset_issuer)),
      }),
    ],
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
