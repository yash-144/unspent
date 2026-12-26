// Live Testnet checks for the one-use ticket. Every account is disposable.
// Run with npm run test:ticket. Takes about three minutes.
import assert from "node:assert/strict";
import { Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
import { fund as friendbot } from "../demo/net.mjs";
import { network, spendable } from "../recovery/ledger.mjs";
import {
  offer,
  read,
  clock,
  next,
  digest,
  parse,
  fund,
  reclaimTicket,
  mergeReserve,
} from "../checkout/protocol.mjs";

const keys = () => Keypair.random();
const provider = keys(),
  customer = keys(),
  stranger = keys();
const load = (k) => network.loadAccount(k.publicKey());
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const codes = (e) => e.response?.data?.extras?.result_codes;

async function until(time) {
  while ((await clock()).now < time) await wait(3000);
}
async function submit(label, t, ...signers) {
  t.sign(...signers);
  const r = await network.submitTransaction(t);
  assert.ok(r.successful);
  console.log("ok      ", label, r.hash);
  return r;
}
async function rejected(label, t, code, ...signers) {
  t.sign(...signers);
  await assert.rejects(network.submitTransaction(t), (e) => {
    const c = codes(e);
    assert.ok(
      c && [c.transaction, ...(c.operations ?? [])].includes(code),
      label + " " + JSON.stringify(c ?? e.message),
    );
    return true;
  });
  console.log("rejected", label, code);
}
async function setup() {
  const { now, ledger } = await clock();
  const joint = keys();
  const t = offer(
    {
      provider: provider.publicKey(),
      customer: customer.publicKey(),
      joint: joint.publicKey(),
      service: 0,
      visits: 3,
      price: 20000000n,
      cutoff: now + 100,
      closes: now + 40,
      maxLedger: ledger + 12,
    },
    next(await load(provider)),
  );
  const { hash } = await submit("offer setup", t, provider, joint);
  return hash;
}
// Another account pays the fee, as wallets that sponsor fees do.
const sponsored = (inner, ...signers) => {
  inner.sign(...signers);
  return TransactionBuilder.buildFeeBumpTransaction(
    stranger,
    "2000",
    inner,
    Networks.TESTNET,
  );
};
// Signs the same claim as reclaimTicket from any account, without its time bounds.
async function claim(who, ticket) {
  const p = { provider: who.publicKey(), closes: 1, ticket };
  return reclaimTicket(p, next(await load(who)));
}

for (const k of [provider, customer, stranger]) await friendbot(k);
const unused = await setup(),
  misused = await setup();
const a = await read(unused),
  b = await read(misused);

// Before funding closes only the customer satisfies the ticket's conditions.
await rejected(
  "stranger claims ticket early",
  await claim(stranger, a.ticket),
  "op_cannot_claim",
  stranger,
);
await rejected(
  "provider claims ticket early",
  await claim(provider, a.ticket),
  "op_cannot_claim",
  provider,
);

// The customer burns the ticket outside checkout, with a sponsored fee.
await submit(
  "customer burns ticket outside checkout",
  sponsored(await claim(customer, b.ticket), customer),
  stranger,
);
const burned = await read(misused);
assert.ok(burned.externalTicket, "unexpected claim must be reported");
assert.equal(burned.rows, undefined);
assert.equal(burned.reclaimed, undefined);
await rejected(
  "customer funds after burning the ticket",
  fund(b, next(await load(customer))),
  "op_does_not_exist",
  customer,
);

await until(a.closes);
await rejected(
  "stranger claims expired ticket",
  await claim(stranger, a.ticket),
  "op_cannot_claim",
  stranger,
);
await rejected(
  "customer claims expired ticket",
  await claim(customer, a.ticket),
  "op_cannot_claim",
  customer,
);
const back = await submit(
  "provider reclaims expired ticket",
  reclaimTicket(a, next(await load(provider))),
  provider,
);
assert.equal((await read(unused)).reclaimed, back.hash);

// The provider's reserve exit still works after both outcomes.
await until(b.cutoff);
const { reserve } = await clock();
for (const [hash, p, sponsor] of [
  [unused, a, false],
  [misused, b, true],
]) {
  const before = spendable(await load(provider), reserve);
  const merge = mergeReserve(p);
  await submit(
    sponsor ? "reserve return, sponsored fee" : "reserve return",
    sponsor ? sponsored(merge) : merge,
    ...(sponsor ? [stranger] : []),
  );
  const closed = await read(hash);
  assert.equal(closed.merged, digest(mergeReserve(p)));
  // The amount shown to the provider equals the amount that arrived.
  assert.equal(
    spendable(await load(provider), reserve) - before,
    25010000n - closed.mergeFee,
  );
}
assert.ok((await read(misused)).externalTicket);
console.log("PASSED", { unused, misused });
