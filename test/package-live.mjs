// Live Testnet checks for custom packages. Every account is disposable.
// Run with npm run test:package. Takes about two minutes.
import assert from "node:assert/strict";
import { Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { fund as friendbot } from "../demo/net.mjs";
import { network, prepare, discover, submit } from "../recovery/ledger.mjs";
import {
  clock,
  closing,
  fund,
  issuer,
  next,
  offer,
  read,
  total,
  visit,
} from "../checkout/protocol.mjs";

const provider = Keypair.random(),
  learner = Keypair.random(),
  other = Keypair.random();
const load = (k) => network.loadAccount(k.publicKey());
const nextVisit = async (p) => next(await network.loadAccount(issuer(p)));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function send(label, t, ...signers) {
  t.sign(...signers);
  const r = await network.submitTransaction(t);
  assert.ok(r.successful);
  console.log("ok      ", label, r.hash);
  return r.hash;
}
async function rejected(label, t, code, ...signers) {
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
async function sell(label, customer, { visits, price, duration }) {
  const { now, ledger } = await clock(),
    joint = Keypair.random();
  const hash = await send(
    label + " offer",
    offer(
      {
        provider: provider.publicKey(),
        customer: customer.publicKey(),
        joint: joint.publicKey(),
        service: 0,
        visits,
        price,
        cutoff: now + duration,
        closes: closing(now, duration),
        maxLedger: ledger + 12,
      },
      next(await load(provider)),
    ),
    provider,
    joint,
  );
  const p = await read(hash);
  assert.equal(p.version, 4);
  assert.equal(p.visits, visits);
  assert.equal(p.price, price);
  await send(label + " funding", fund(p, next(await load(customer))), customer);
  const funded = await read(hash);
  assert.equal(funded.rows.length, visits);
  assert.ok(funded.rows.every((r) => r.state === "Reserved"));
  return { hash, p: funded };
}
const pay = async (label, p, i, customer) =>
  send(label, visit(p, p.rows[i].id, await nextVisit(p)), provider, customer);
const states = async (hash) => (await read(hash)).rows.map((r) => r.state);

await Promise.all([provider, learner, other].map(friendbot));

// Ten lessons at 40.50 XLM with a month to use them.
const month = await sell("30-day", learner, {
  visits: 10,
  price: 405000000n,
  duration: 30 * 86400,
});
assert.equal(total(month.p), 4050000000n);
await pay("30-day lesson 1", month.p, 0, learner);
assert.deepEqual(await states(month.hash), [
  "Paid",
  ...Array(9).fill("Reserved"),
]);
const early = new TransactionBuilder(await load(learner), {
  fee: "1000",
  networkPassphrase: "Test SDF Network ; September 2015",
})
  .addOperation(
    Operation.claimClaimableBalance({ balanceId: month.p.rows[1].id }),
  )
  .setTimeout(60)
  .build();
await rejected(
  "customer recovers a month early",
  early,
  "op_cannot_claim",
  learner,
);
await rejected(
  "provider collects alone",
  visit(month.p, month.p.rows[1].id, await nextVisit(month.p)),
  "tx_bad_auth",
  provider,
);

// The largest package. The customer takes back every unused visit at once.
const large = await sell("20-visit", other, {
  visits: 20,
  price: 1000000n,
  duration: 100,
});
await pay("20-visit visit 1", large.p, 0, other);
while ((await clock()).now < large.p.cutoff) await wait(3000);
const found = await discover(other.publicKey());
assert.equal(found.entries.length, 19);
const intent = await prepare(other.publicKey(), found.entries);
intent.unsigned.sign(other);
const back = await submit(intent, intent.unsigned.toXDR());
assert.equal(back.net, 19n * 1000000n - 1900n);
console.log("ok       19 visits recovered together", back.hash);
assert.deepEqual(await states(large.hash), [
  "Paid",
  ...Array(19).fill("Recovered"),
]);
console.log("PASSED", { month: month.hash, large: large.hash });
