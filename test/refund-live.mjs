// Live Testnet checks for the automatic refund. Run with npm run test:refund.
// Name one or more scenarios to run only those.
import assert from "node:assert/strict";
import { Keypair, Operation } from "@stellar/stellar-sdk";
import { send as pay } from "../demo/net.mjs";
import { discover, prepare, submit as recover } from "../recovery/ledger.mjs";
import * as legacy from "../checkout/legacy.mjs";
import { sweep } from "../checkout/keeper.mjs";
import { sendDue } from "../checkout/refund.mjs";
import {
  approveEnding,
  clock,
  due,
  ending,
  fallback,
  next,
  parse,
  purchase,
  read,
  refundable,
  release,
  settlement,
  stranded,
  visit,
} from "../checkout/protocol.mjs";
import {
  approve,
  checkIn,
  free,
  load,
  month,
  people,
  propose,
  rejected,
  request,
  sell,
  states,
  submit,
  until,
} from "./live.mjs";

// The keeper settles this one. Neither person signs anything after the visit.
async function automatic() {
  const [provider, customer] = await people(2),
    pass = await sell("automatic", provider, customer, 3, 100);
  // There is only one possible purchase. Sending it again changes nothing.
  assert.equal(
    await submit("same purchase again", purchase(pass.p), customer),
    pass.p.funding,
  );
  await until(({ ledger }) => ledger > pass.p.maxLedger);
  await rejected(
    "refund before the end",
    settlement(pass.p, 0),
    "tx_too_early",
  );
  await checkIn(pass);
  const p = await read(pass.hash);
  await rejected("one alone", visit(p, 1, next(p)), "tx_bad_auth", provider);
  const before = [await free(customer), await free(provider)];
  await until(({ now }) => now >= p.cutoff + 1);
  // The replaced settlement would refund the visit already paid.
  await rejected("replaced refund", settlement(p, 0), "tx_bad_auth");
  assert.ok((await sweep()).includes(pass.hash));
  const done = await read(pass.hash);
  assert.deepEqual(await states(pass), ["Paid", "Refunded", "Refunded"]);
  assert.ok(done.automatic);
  // Two visits plus the four reserves they had locked, with no fee at all.
  assert.equal(
    (await free(customer)) - before[0],
    2n * p.price + 4n * p.reserve,
  );
  assert.equal((await free(provider)) - before[1], done.returned);
  assert.equal(due(done), null);
  return pass.hash;
}
async function unsold() {
  const [provider, customer] = await people(2),
    pass = await propose("unsold", provider, customer, 2, 100);
  await rejected("early release", release(pass.p), "tx_too_early");
  const { ledger } = await until(({ now }) => now > pass.p.closes);
  await rejected("late purchase", purchase(pass.p), "tx_too_late", customer);
  if (ledger <= pass.p.maxLedger)
    await until((c) => c.ledger > pass.p.maxLedger);
  const p = await read(pass.hash);
  assert.ok(p.now < p.cutoff, "the deposit must not wait for the end date");
  await sendDue(p);
  const done = await read(pass.hash);
  assert.ok(done.merged && !done.rows);
  return pass.hash;
}
// With every visit paid the deposit is free at once, a month early.
async function allPaid() {
  const [provider, customer] = await people(2),
    pass = await sell("all paid", provider, customer, 2, month);
  await checkIn(pass);
  assert.equal(due(await read(pass.hash)), null);
  await checkIn(pass);
  await until(({ ledger }) => ledger > pass.p.maxLedger);
  await sendDue(await read(pass.hash));
  assert.deepEqual(await states(pass), ["Paid", "Paid"]);
  return pass.hash;
}
async function agreed() {
  const [provider, customer] = await people(2),
    pass = await sell("agreed", provider, customer, 5, month);
  const offerTo = async (key) => {
    const p = await read(pass.hash),
      t = ending(p, refundable(p), next(p));
    t.sign(key);
    return t.toXDR();
  };
  await until(({ ledger }) => ledger > pass.p.maxLedger);
  const early = await offerTo(customer);
  await checkIn(pass);
  // A proposal made before a payment cannot be used after it.
  const stale = await read(pass.hash);
  assert.throws(
    () => approveEnding(stale, parse(early), pass.p.provider),
    /old/,
  );
  await rejected("stale proposal", parse(early), "tx_bad_seq", provider);
  const t = parse(await offerTo(customer));
  approveEnding(stale, t, pass.p.provider);
  await submit("ended by agreement", t, provider);
  const done = await read(pass.hash);
  assert.deepEqual(await states(pass), ["Paid", ...Array(4).fill("Refunded")]);
  assert.ok(done.merged && !done.automatic);
  return pass.hash;
}
// One provider, three customers and unrelated activity. No link is voided.
async function several() {
  const [provider, ...customers] = await people(4),
    passes = [];
  for (const [i, c] of customers.entries())
    passes.push(await sell("customer " + (i + 1), provider, c, 4, month));
  const open = [];
  for (const pass of passes) open.push(await request(pass));
  await pay("unrelated provider payment", provider, [
    Operation.bumpSequence({ bumpTo: "0" }),
  ]);
  for (const i of [2, 1, 0]) await approve(passes[i], open[i]);
  await assert.rejects(approve(passes[0], open[0]), /already used/);
  return passes.map((p) => p.hash);
}
// The provider closes their account and someone still broadcasts the refund.
// It fails and cannot run again. The customer must still recover alone, and
// both people must still be able to free the deposit.
async function closedProvider() {
  const [provider, customer, heir] = await people(3),
    pass = await sell("closed provider", provider, customer, 2, 100);
  await pay("provider closes their account", provider, [
    Operation.accountMerge({ destination: heir.publicKey() }),
  ]);
  await until(
    ({ now, ledger }) => now > pass.p.cutoff && ledger > pass.p.maxLedger,
  );
  // Found before anyone sends it, so the page can offer the way out.
  const found = await read(pass.hash);
  assert.ok(found.blocked && stranded(found) && !due(found));
  await assert.rejects(sendDue(found));
  await rejected("forced refund", settlement(pass.p, 0), "op_no_account");
  const p = await read(pass.hash);
  assert.ok(p.spent && stranded(p) && !due(p));
  await until(({ now }) => now > fallback(p));
  // Only the independent recovery code from here.
  const { entries } = await discover(customer.publicKey());
  assert.equal(entries.length, 2);
  const intent = await prepare(customer.publicKey(), entries);
  intent.unsigned.sign(customer);
  await recover(intent, intent.unsigned.toXDR());
  assert.deepEqual(await states(pass), ["Recovered", "Recovered"]);
  await pay("provider account restored", heir, [
    Operation.createAccount({
      destination: provider.publicKey(),
      startingBalance: "5",
    }),
  ]);
  const q = await read(pass.hash),
    t = ending(q, [], next(q));
  t.sign(provider);
  approveEnding(q, t, q.customer);
  await submit("deposit freed by agreement", t, customer);
  assert.ok((await read(pass.hash)).merged);
  return pass.hash;
}
// Twenty visits, nineteen refunded in one transaction.
async function largest() {
  const [provider, customer] = await people(2),
    pass = await sell("largest", provider, customer, 20, 100);
  await checkIn(pass);
  const before = await free(customer);
  await until(
    ({ now, ledger }) => now > pass.p.cutoff && ledger > pass.p.maxLedger,
  );
  const p = await read(pass.hash);
  await sendDue(p).catch(async (e) => {
    // The keeper in this run may have sent it first.
    if (!(await read(pass.hash)).merged) throw e;
  });
  assert.equal(
    (await free(customer)) - before,
    19n * (p.price + 2n * p.reserve),
  );
  assert.equal((await states(pass)).filter((s) => s === "Refunded").length, 19);
  return pass.hash;
}
// A pass in the previous format can still be used to the end. Its deposit
// returns by itself, and the customer claims the rest.
async function older() {
  const [provider, customer] = await people(2),
    joint = Keypair.random(),
    { now, ledger } = await clock();
  const hash = await submit(
    "older offer",
    legacy.offer(
      {
        provider: provider.publicKey(),
        customer: customer.publicKey(),
        joint: joint.publicKey(),
        service: 0,
        visits: 3,
        price: 15000000n,
        cutoff: now + 100,
        closes: now + 40,
        maxLedger: ledger + 5,
      },
      next(await load(provider)),
    ),
    provider,
    joint,
  );
  const pass = { name: "older", hash, provider, customer },
    offered = await read(hash);
  await submit(
    "older purchase",
    legacy.fund(offered, next(await load(customer))),
    customer,
  );
  await checkIn(pass);
  await checkIn(pass);
  const p = await read(hash);
  assert.equal(due(p), null);
  await until((c) => c.now > p.cutoff && c.ledger > p.maxLedger);
  await sendDue(await read(hash));
  const { entries } = await discover(customer.publicKey());
  assert.equal(entries.length, 1);
  const intent = await prepare(customer.publicKey(), entries);
  intent.unsigned.sign(customer);
  await recover(intent, intent.unsigned.toXDR());
  assert.deepEqual(await states(pass), ["Paid", "Paid", "Recovered"]);
  assert.ok((await read(hash)).merged);
  return hash;
}
const runs = {
  older,
  automatic,
  unsold,
  allPaid,
  agreed,
  several,
  closedProvider,
  largest,
};
const chosen = process.argv.slice(2);
const entries = Object.entries(runs).filter(
  ([name]) => !chosen.length || chosen.includes(name),
);
const hashes = await Promise.all(entries.map(([, run]) => run()));
console.log(
  "PASSED",
  Object.fromEntries(entries.map(([name], i) => [name, hashes[i]])),
);
