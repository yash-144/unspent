// Live Testnet check that one provider can serve several customers at once.
// Every account is disposable. Run with npm run test:customers. About two
// minutes.
import assert from "node:assert/strict";
import { Asset, Keypair, Operation } from "@stellar/stellar-sdk";
import { fund as friendbot, send as pay } from "../demo/net.mjs";
import { network, spendable } from "../recovery/ledger.mjs";
import {
  approveRequest,
  clock,
  closing,
  fund,
  issuer,
  mergeReserve,
  next,
  offer,
  parse,
  read,
  visit,
} from "../checkout/protocol.mjs";

const provider = Keypair.random(),
  customers = [1, 2, 3].map(() => Keypair.random());
const load = (id) => network.loadAccount(id);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function submit(label, t, ...signers) {
  t.sign(...signers);
  const r = await network.submitTransaction(t);
  assert.ok(r.successful);
  console.log("ok      ", label, r.hash);
  return r.hash;
}
async function sell(name, customer, duration) {
  const { now, ledger } = await clock(),
    joint = Keypair.random();
  const hash = await submit(
    name + " offer",
    offer(
      {
        provider: provider.publicKey(),
        customer: customer.publicKey(),
        joint: joint.publicKey(),
        service: 0,
        visits: 4,
        price: 15000000n,
        cutoff: now + duration,
        closes: closing(now, duration),
        maxLedger: ledger + 12,
      },
      next(await load(provider.publicKey())),
    ),
    provider,
    joint,
  );
  const p = await read(hash);
  await submit(
    name + " funding",
    fund(p, next(await load(customer.publicKey()))),
    customer,
  );
  return { name, hash, customer, p: await read(hash) };
}
// The provider signs. The link is what the customer would receive.
async function request(pass, i) {
  const t = visit(pass.p, pass.p.rows[i].id, next(await load(issuer(pass.p))));
  t.sign(provider);
  return { pass, id: pass.p.rows[i].id, xdr: t.toXDR() };
}
async function approve({ pass, id, xdr }) {
  const t = parse(xdr);
  approveRequest(
    pass.p,
    id,
    t,
    next(await load(issuer(pass.p))),
    (await clock()).now,
  );
  return submit(pass.name + " check-in", t, pass.customer);
}

await Promise.all([provider, ...customers].map(friendbot));
const passes = [];
for (const [i, c] of customers.entries())
  passes.push(await sell("customer " + (i + 1), c, 150));

// Three learners hold a request each. Meanwhile the provider pays someone.
const open = await Promise.all(passes.map((pass) => request(pass, 0)));
await pay("unrelated provider payment", provider, [
  Operation.payment({
    destination: customers[0].publicKey(),
    asset: Asset.native(),
    amount: "1",
  }),
]);
// They answer in reverse order and nobody needs a new link.
for (const r of [...open].reverse()) await approve(r);

// On one pass a second open request still cannot be paid by accident.
const [first, second] = [
  await request(passes[0], 1),
  await request(passes[0], 2),
];
await approve(first);
await assert.rejects(approve(second), /already used/);
const forced = parse(second.xdr);
forced.sign(passes[0].customer);
await assert.rejects(
  network.submitTransaction(forced),
  (e) => e.response?.data?.extras?.result_codes?.transaction === "tx_bad_seq",
);
console.log("rejected second request on the same pass tx_bad_seq");

// One signature moves nothing, whichever side it is.
for (const [who, key] of [
  ["provider", provider],
  ["customer", passes[1].customer],
]) {
  const t = visit(
    passes[1].p,
    passes[1].p.rows[1].id,
    next(await load(issuer(passes[1].p))),
  );
  t.sign(key);
  await assert.rejects(
    network.submitTransaction(t),
    (e) =>
      e.response?.data?.extras?.result_codes?.transaction === "tx_bad_auth",
  );
  console.log("rejected", who, "alone tx_bad_auth");
}
const states = async (pass) => (await read(pass.hash)).rows.map((r) => r.state);
assert.deepEqual(await states(passes[0]), [
  "Paid",
  "Paid",
  "Reserved",
  "Reserved",
]);
assert.deepEqual(await states(passes[1]), [
  "Paid",
  ...Array(3).fill("Reserved"),
]);

// The deposit return was authorized at setup and must survive the check-ins.
const busiest = passes[0];
while ((await clock()).now < busiest.p.cutoff) await wait(3000);
const { reserve } = await clock(),
  before = spendable(await load(provider.publicKey()), reserve);
await submit("deposit return after two check-ins", mergeReserve(busiest.p));
const closed = await read(busiest.hash);
assert.ok(closed.merged);
assert.equal(
  spendable(await load(provider.publicKey()), reserve) - before,
  closed.returned,
);
console.log("returned", closed.returned, "stroops");
console.log(
  "PASSED",
  passes.map((pass) => pass.hash),
);
