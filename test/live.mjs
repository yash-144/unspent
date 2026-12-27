// Shared by the live Testnet checks. Every account here is disposable.
import assert from "node:assert/strict";
import { Keypair } from "@stellar/stellar-sdk";
import { fund as friendbot } from "../demo/net.mjs";
import { holds, network, spendable, usdc } from "../recovery/ledger.mjs";
import { swapFor } from "../checkout/usdc.mjs";
import { openRegistry } from "../checkout/registry.mjs";
import {
  approveRequest,
  clock,
  closing,
  next,
  nextVisit,
  offer,
  parse,
  purchase,
  read,
  unit,
} from "../checkout/protocol.mjs";

export const month = 30 * 86400;
export const load = (k) => network.loadAccount(k.publicKey());
export const free = async (k) =>
  spendable(await load(k), (await clock()).reserve);
export const states = async (pass) =>
  (await read(pass.hash)).rows.map((r) => r.state);
export async function people(n) {
  const keys = Array.from({ length: n }, () => Keypair.random());
  await Promise.all(keys.map(friendbot));
  return keys;
}
export const dollars = async (k) => holds(await load(k), usdc);
// Swaps test XLM for Circle's test USDC, exactly as the page does.
export async function fundUsdc(k, amount = 1000000000n) {
  const t = await swapFor(k.publicKey(), amount);
  t.sign(k);
  assert.ok((await network.submitTransaction(t)).successful);
}
export async function until(ready) {
  for (;;) {
    const c = await clock();
    if (ready(c)) return c;
    await new Promise((r) => setTimeout(r, 2000));
  }
}
export async function submit(label, t, ...signers) {
  t.sign(...signers);
  const r = await network.submitTransaction(t);
  assert.ok(r.successful);
  console.log("ok      ", label, r.hash);
  return r.hash;
}
export async function rejected(label, t, code, ...signers) {
  t.sign(...signers);
  await assert.rejects(network.submitTransaction(t), (e) => {
    const c = e.response?.data?.extras?.result_codes;
    assert.ok(
      c && [c.transaction, ...(c.operations ?? [])].includes(code),
      label + " " + JSON.stringify(c ?? e.message),
    );
    return true;
  });
  console.log("rejected", label, code);
}
export async function propose(
  name,
  provider,
  customer,
  visits,
  duration,
  version,
  window = 5,
) {
  await openRegistry();
  const { now, ledger } = await clock(),
    joint = Keypair.random();
  const t = offer(
    {
      ...(version && { version }),
      provider: provider.publicKey(),
      customer: customer.publicKey(),
      joint: joint.publicKey(),
      service: 0,
      visits,
      price: 15000000n,
      cutoff: now + duration,
      closes: closing(now, duration),
      // Offers allow more ledgers. Fewer keeps these checks short.
      maxLedger: ledger + window,
    },
    next(await load(provider)),
  );
  const hash = await submit(name + " offer", t, provider, joint);
  return { name, hash, provider, customer, p: await read(hash) };
}
export async function sell(...args) {
  const pass = await propose(...args);
  if (unit(pass.p) === "USDC") await fundUsdc(pass.customer);
  await submit(pass.name + " purchase", purchase(pass.p), pass.customer);
  return { ...pass, p: await read(pass.hash) };
}
// The provider signs first. The result is what the payment link carries.
export async function request(pass) {
  const p = await read(pass.hash),
    t = nextVisit(p);
  t.sign(pass.provider);
  return t.toXDR();
}
export async function approve(pass, xdr) {
  const t = parse(xdr);
  approveRequest(await read(pass.hash), t);
  return submit(pass.name + " visit", t, pass.customer);
}
export const checkIn = async (pass) => approve(pass, await request(pass));
