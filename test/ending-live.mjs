// Live Testnet checks for ending a pass early. Every account is disposable.
// Run with npm run test:ending. Takes about two minutes.
import assert from "node:assert/strict";
import { Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { fund as friendbot, send as pay } from "../demo/net.mjs";
import { network, spendable } from "../recovery/ledger.mjs";
import {
  approveEnding,
  clock,
  closing,
  endPass,
  fund,
  mergeReserve,
  next,
  offer,
  parse,
  read,
  refundable,
  visit,
} from "../checkout/protocol.mjs";

const load = (k) => network.loadAccount(k.publicKey());
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const free = async (k) => spendable(await load(k), (await clock()).reserve);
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
    const c = e.response?.data?.extras?.result_codes;
    assert.ok(
      c && [c.transaction, ...(c.operations ?? [])].includes(code),
      label + " " + JSON.stringify(c ?? e.message),
    );
    return true;
  });
  console.log("rejected", label, code);
}
async function sell(name, visits, duration) {
  const provider = Keypair.random(),
    customer = Keypair.random(),
    joint = Keypair.random();
  await Promise.all([provider, customer].map(friendbot));
  const { now, ledger } = await clock();
  const { hash } = await submit(
    name + " offer",
    offer(
      {
        provider: provider.publicKey(),
        customer: customer.publicKey(),
        joint: joint.publicKey(),
        service: 0,
        visits,
        price: 15000000n,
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
  await submit(
    name + " funding",
    fund(p, next(await load(customer))),
    customer,
  );
  return { name, hash, provider, customer, p: await read(hash) };
}
async function checkIn(pass, i) {
  const p = await read(pass.hash);
  await submit(
    pass.name + " check-in",
    visit(p, p.rows[i].id, next(p)),
    pass.provider,
    pass.customer,
  );
}
async function propose(pass, key) {
  const p = await read(pass.hash),
    t = endPass(p, refundable(p), next(p));
  t.sign(key);
  return t.toXDR();
}
async function agree(pass, xdr, key) {
  const t = parse(xdr);
  approveEnding(await read(pass.hash), t, key.publicKey());
  return submit(pass.name + " ended by agreement", t, key);
}
const states = async (pass) => (await read(pass.hash)).rows.map((r) => r.state);
const month = 30 * 86400;

async function refund() {
  const pass = await sell("refund", 5, month);
  await checkIn(pass, 0);
  // A proposal made before a payment cannot be used after it.
  const early = await propose(pass, pass.customer);
  await checkIn(pass, 1);
  await assert.rejects(agree(pass, early, pass.provider), /overtaken/);
  const p = await read(pass.hash),
    make = () => endPass(p, refundable(p), next(p));
  await rejected("customer ends alone", make(), "tx_bad_auth", pass.customer);
  await rejected("provider ends alone", make(), "tx_bad_auth", pass.provider);
  const xdr = await propose(pass, pass.customer),
    before = [await free(pass.customer), await free(pass.provider)];
  const { hash } = await agree(pass, xdr, pass.provider);
  const ended = await read(pass.hash);
  assert.equal(ended.merged, hash);
  assert.deepEqual(await states(pass), [
    "Paid",
    "Paid",
    "Refunded",
    "Refunded",
    "Refunded",
  ]);
  // Three visits plus the reserves they had locked, with no fee.
  assert.equal(
    (await free(pass.customer)) - before[0],
    3n * 15000000n + 6n * p.reserve,
  );
  assert.equal((await free(pass.provider)) - before[1], ended.returned);
  console.log("returned", ended.returned, "stroops of the deposit");
  return pass.hash;
}
async function allPaid() {
  const pass = await sell("all paid", 1, month);
  await checkIn(pass, 0);
  await agree(pass, await propose(pass, pass.provider), pass.customer);
  const ended = await read(pass.hash);
  assert.ok(ended.merged && ended.returned);
  assert.deepEqual(await states(pass), ["Paid"]);
  return pass.hash;
}
// A provider closes their account, then anyone broadcasts the deposit return.
// It fails and cannot run again. The pass must stay readable, the customer
// must still recover, and both people must still be able to free the deposit.
async function stuck() {
  const pass = await sell("closed provider", 2, 100),
    heir = Keypair.random();
  await friendbot(heir);
  await pay("provider closes their account", pass.provider, [
    Operation.accountMerge({ destination: heir.publicKey() }),
  ]);
  while ((await clock()).now < pass.p.cutoff) await wait(3000);
  await rejected("deposit return", mergeReserve(pass.p), "op_no_account");
  const p = await read(pass.hash);
  assert.ok(p.spent && !p.merged);
  assert.deepEqual(await states(pass), ["Reserved", "Reserved"]);
  const claim = new TransactionBuilder(await load(pass.customer), {
    fee: "1000",
    networkPassphrase: "Test SDF Network ; September 2015",
  }).setTimeout(60);
  for (const { id } of p.rows)
    claim.addOperation(Operation.claimClaimableBalance({ balanceId: id }));
  await submit("closed provider recovery", claim.build(), pass.customer);
  await pay("provider account restored", heir, [
    Operation.createAccount({
      destination: pass.provider.publicKey(),
      startingBalance: "5",
    }),
  ]);
  await agree(pass, await propose(pass, pass.provider), pass.customer);
  assert.ok((await read(pass.hash)).merged);
  assert.deepEqual(await states(pass), ["Recovered", "Recovered"]);
  return pass.hash;
}
console.log("PASSED", await Promise.all([refund(), allPaid(), stuck()]));
