// Live Testnet checks for the automatic refund. Run with npm run test:refund.
// Name one or more scenarios to run only those.
import assert from "node:assert/strict";
import { Keypair, Operation } from "@stellar/stellar-sdk";
import { send as pay } from "../demo/net.mjs";
import {
  discover,
  prepare,
  submit as recover,
  usdc,
  xlm,
} from "../recovery/ledger.mjs";
import * as legacy from "../checkout/legacy.mjs";
import { sweep } from "../checkout/keeper.mjs";
import { sendDue, settleAll } from "../checkout/refund.mjs";
import { openLine } from "../checkout/usdc.mjs";
import {
  approveEnding,
  build,
  byHand,
  clock,
  depositReturn,
  digest,
  due,
  ending,
  fallback,
  next,
  parse,
  purchase,
  read,
  reclaim,
  refundable,
  release,
  settlement,
  stranded,
  visit,
} from "../checkout/protocol.mjs";
import {
  approve,
  checkIn,
  dollars,
  free,
  fundUsdc,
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
  const before = await Promise.all([customer, provider].map(free)),
    paid = await dollars(customer);
  await until(({ now }) => now >= p.cutoff + 1);
  // The deposit cannot leave first.
  await rejected("deposit first", depositReturn(p), "tx_bad_seq");
  // The replaced settlement would refund the visit already paid.
  await rejected("replaced refund", settlement(p, 0), "tx_bad_auth");
  assert.ok((await sweep()).includes(pass.hash));
  const done = await read(pass.hash);
  assert.deepEqual(await states(pass), ["Paid", "Refunded", "Refunded"]);
  assert.ok(done.automatic);
  // Two visits and the four reserves they had locked, with no fee at all.
  assert.equal((await dollars(customer)) - paid, 2n * p.price);
  assert.equal((await free(customer)) - before[0], 4n * p.reserve);
  assert.equal(await dollars(provider), p.price);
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
const usdcLine = (limit) => Operation.changeTrust({ asset: usdc, limit });
// The business closes its wallet for good. The refund must arrive anyway, on
// time and with nobody signing. The deposit waits for the business to return.
async function closedProvider() {
  const [provider, customer, heir] = await people(3),
    pass = await sell("closed provider", provider, customer, 2, 100);
  await pay("provider closes their account", provider, [
    usdcLine("0"),
    Operation.accountMerge({ destination: heir.publicKey() }),
  ]);
  const paid = await dollars(customer);
  await until(
    ({ now, ledger }) => now > pass.p.cutoff && ledger > pass.p.maxLedger,
  );
  const [refund] = await settleAll(pass.hash);
  assert.equal(refund, digest(settlement(pass.p, 0)));
  const p = await read(pass.hash);
  assert.ok(p.automatic && p.away && !p.merged && !due(p) && !byHand(p));
  assert.deepEqual(await states(pass), ["Refunded", "Refunded"]);
  assert.equal((await dollars(customer)) - paid, 2n * p.price);
  await pay("provider account restored", heir, [
    Operation.createAccount({
      destination: provider.publicKey(),
      startingBalance: "5",
    }),
  ]);
  // Another run of the keeper may have sent it first.
  await settleAll(pass.hash);
  assert.ok((await read(pass.hash)).merged);
  return pass.hash;
}
// The customer stopped accepting USDC. The refund waits instead of being
// wasted, and goes out once they turn it back on.
async function wontReceive() {
  const [provider, customer] = await people(2),
    pass = await sell("won't receive", provider, customer, 2, 100),
    rest = await dollars(customer);
  await pay("customer removes USDC", customer, [
    Operation.payment({
      destination: provider.publicKey(),
      asset: usdc,
      amount: xlm(rest),
    }),
    usdcLine("0"),
  ]);
  await until(
    ({ now, ledger }) => now > pass.p.cutoff && ledger > pass.p.maxLedger,
  );
  const p = await read(pass.hash);
  assert.ok(p.blocked && byHand(p) && !due(p) && !stranded(p));
  await submit(
    "customer accepts USDC again",
    await openLine(customer.publicKey()),
    customer,
  );
  await settleAll(pass.hash);
  assert.ok((await read(pass.hash)).automatic);
  assert.equal(await dollars(customer), 2n * p.price);
  return pass.hash;
}
// Nobody sent the refund, so the customer claims alone, with only the
// independent recovery code and a wallet that removed USDC. The deposit must
// still come back without their help.
async function alone() {
  const [provider, customer] = await people(2),
    pass = await sell("alone", provider, customer, 2, 100),
    rest = await dollars(customer);
  await pay("customer empties and removes USDC", customer, [
    Operation.payment({
      destination: provider.publicKey(),
      asset: usdc,
      amount: xlm(rest),
    }),
    usdcLine("0"),
  ]);
  await until(({ now }) => now > fallback(pass.p));
  const { entries } = await discover(customer.publicKey());
  assert.equal(entries.length, 2);
  const intent = await prepare(customer.publicKey(), entries);
  intent.unsigned.sign(customer);
  await recover(intent, intent.unsigned.toXDR());
  assert.equal(await dollars(customer), 2n * pass.p.price);
  assert.deepEqual(await states(pass), ["Recovered", "Recovered"]);
  await settleAll(pass.hash);
  const done = await read(pass.hash);
  assert.ok(done.merged && !done.automatic);
  assert.deepEqual(await states(pass), ["Recovered", "Recovered"]);
  return pass.hash;
}
const leave = (heir) => [
  usdcLine("0"),
  Operation.accountMerge({ destination: heir.publicKey() }),
];
const comeBack = (provider, heir) =>
  pay("provider account restored", heir, [
    Operation.createAccount({
      destination: provider.publicKey(),
      startingBalance: "5",
    }),
  ]);
// Only the business can use its own way out, and it needs nobody else.
async function takeBack(pass) {
  const p = await read(pass.hash);
  assert.ok(p.reclaimable && !due(p) && !stranded(p));
  await rejected("stranger reclaims the deposit", reclaim(p), "tx_bad_auth");
  await submit("business reclaims its deposit", reclaim(p), pass.provider);
  assert.ok((await read(pass.hash)).merged);
}
// The business is gone when a stranger sends the deposit return, so it fails.
async function wastedReturn() {
  const [provider, customer, heir] = await people(3),
    pass = await sell("wasted return", provider, customer, 2, 100);
  await pay("provider closes their account", provider, leave(heir));
  await until(
    ({ now, ledger }) => now > pass.p.cutoff && ledger > pass.p.maxLedger,
  );
  await rejected("reclaim before the refund", reclaim(pass.p), "tx_bad_seq");
  await settleAll(pass.hash);
  await rejected("wasted return", depositReturn(pass.p), "op_no_account");
  await comeBack(provider, heir);
  await takeBack(pass);
  assert.deepEqual(await states(pass), ["Refunded", "Refunded"]);
  return pass.hash;
}
// The same trick on an offer nobody bought.
async function wastedRelease() {
  const [provider, customer, heir] = await people(3),
    pass = await propose("wasted release", provider, customer, 2, 120);
  await pay("provider closes their account", provider, leave(heir));
  await until(
    ({ now, ledger }) => now > pass.p.closes && ledger > pass.p.maxLedger,
  );
  await rejected("wasted release", release(pass.p), "op_no_account");
  await comeBack(provider, heir);
  await until(({ now }) => now > pass.p.cutoff);
  await settleAll(pass.hash);
  await takeBack(pass);
  return pass.hash;
}
// A customer without USDC sends the purchase anyway. It fails on the ledger.
async function failedPurchase() {
  const [provider, customer] = await people(2),
    pass = await propose("failed purchase", provider, customer, 2, 100);
  await rejected("unpaid purchase", purchase(pass.p), "op_no_trust", customer);
  const p = await read(pass.hash);
  assert.ok(p.failed && !p.rows && !p.lost);
  await until(({ now, ledger }) => now > p.closes && ledger > pass.p.maxLedger);
  await settleAll(pass.hash);
  assert.ok((await read(pass.hash)).merged);
  return pass.hash;
}
// Format 6 was refused in the ledger its offer was built around. Buy just
// before, during and after it.
async function everyLedger() {
  const [provider, ...customers] = await people(5),
    passes = [];
  for (const c of customers) {
    const pass = await propose("ledger", provider, c, 1, 240, undefined, 14);
    await fundUsdc(c, 100000000n);
    passes.push(pass);
  }
  await Promise.all(
    passes.map(async (pass, i) => {
      const wanted = pass.p.maxLedger - 2 + i;
      await until(({ ledger }) => ledger >= wanted);
      await submit(
        `bought after ledger M${i - 2 < 0 ? i - 2 : "+" + (i - 2)}`,
        purchase(pass.p),
        pass.customer,
      );
      assert.deepEqual(await states(pass), ["Reserved"]);
    }),
  );
  return passes.map((p) => p.hash);
}
// Format 6 passes keep their own rules to the end.
async function format6() {
  const [provider, customer] = await people(2),
    pass = await sell("format 6", provider, customer, 3, 100, 6);
  await checkIn(pass);
  await until(
    ({ now, ledger }) => now > pass.p.cutoff && ledger > pass.p.maxLedger,
  );
  await settleAll(pass.hash);
  const done = await read(pass.hash);
  assert.ok(done.automatic && done.merged === digest(depositReturn(done)));
  assert.deepEqual(await states(pass), ["Paid", "Refunded", "Refunded"]);
  return pass.hash;
}
// Twenty visits, nineteen refunded in one transaction.
async function largest() {
  const [provider, customer] = await people(2),
    pass = await sell("largest", provider, customer, 20, 100);
  await checkIn(pass);
  // A coin left in the joint account would stop it from ever being closed.
  await rejected(
    "stranger sends USDC to the joint account",
    build({
      source: customer.publicKey(),
      sequence: next(await load(customer)),
      ops: [
        Operation.payment({
          destination: pass.p.joint,
          asset: usdc,
          amount: "0.0000001",
        }),
      ],
    }),
    "op_no_trust",
    customer,
  );
  const before = await dollars(customer);
  await until(
    ({ now, ledger }) => now > pass.p.cutoff && ledger > pass.p.maxLedger,
  );
  await settleAll(pass.hash).catch(async (e) => {
    // The keeper in this run may have sent it first.
    if (!(await read(pass.hash)).merged) throw e;
  });
  assert.equal((await dollars(customer)) - before, 19n * pass.p.price);
  assert.equal((await states(pass)).filter((s) => s === "Refunded").length, 19);
  return pass.hash;
}
// Format 5 was priced in XLM and paid the refund and deposit together.
async function format5() {
  const [provider, customer] = await people(2),
    pass = await sell("format 5", provider, customer, 3, 100, 5);
  await checkIn(pass);
  const before = await free(customer);
  await until(
    ({ now, ledger }) => now > pass.p.cutoff && ledger > pass.p.maxLedger,
  );
  await settleAll(pass.hash).catch(async (e) => {
    if (!(await read(pass.hash)).merged) throw e;
  });
  const done = await read(pass.hash);
  assert.ok(done.automatic && done.merged === digest(settlement(done, 1)));
  assert.deepEqual(await states(pass), ["Paid", "Refunded", "Refunded"]);
  assert.equal(
    (await free(customer)) - before,
    2n * done.price + 4n * done.reserve,
  );
  return pass.hash;
}
// A pass from before automatic refunds can still be used to the end. Its deposit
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
  wontReceive,
  alone,
  largest,
  wastedReturn,
  wastedRelease,
  failedPurchase,
  everyLedger,
  format5,
  format6,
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
