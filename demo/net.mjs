import {
  Keypair,
  Networks,
  TransactionBuilder,
  Horizon,
  Operation as O,
} from "@stellar/stellar-sdk";
import assert from "node:assert/strict";
export const h = new Horizon.Server("https://horizon-testnet.stellar.org");
export const id = (k) => k.publicKey(),
  key = () => Keypair.random();
export async function fund(k) {
  const r = await fetch("https://friendbot.stellar.org/?addr=" + id(k));
  if (!r.ok) throw Error((await r.text()).slice(0, 300));
}
export const create = (k, startingBalance = "10") =>
  O.createAccount({ destination: id(k), startingBalance });
export async function send(label, k, ops, others = [], expected, memo) {
  const b = new TransactionBuilder(await h.loadAccount(id(k)), {
    networkPassphrase: Networks.TESTNET,
    fee: "1000",
  });
  ops.forEach((op) => b.addOperation(op));
  if (memo) b.addMemo(memo);
  const tx = b.setTimeout(120).build();
  tx.sign(k, ...others);
  const hash = tx.hash().toString("hex");
  let result;
  try {
    result = await h.submitTransaction(tx, { skipMemoRequiredCheck: true });
  } catch (e) {
    const codes = e.response?.data?.extras?.result_codes;
    console.log(label, hash, codes || e.message);
    if (!expected || !codes?.operations?.includes(expected))
      throw Error("unexpected failure");
    return hash;
  }
  console.log(label, result.hash, result.ledger);
  assert(!expected);
  return hash;
}
