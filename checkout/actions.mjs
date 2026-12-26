// Builds, signs and submits each checkout step. Every step rereads the ledger
// and rechecks eligibility, so a stale screen cannot authorize a transaction.
import { Keypair } from "@stellar/stellar-sdk";
import { network, short, spendable } from "../recovery/ledger.mjs";
import { stroops } from "../demo/terms.mjs";
import { sign } from "./wallet.mjs";
import {
  approveEnding,
  approveRequest,
  check,
  clock,
  closing,
  deposit,
  endPass,
  fund,
  issuer,
  mergeReserve,
  next,
  offer,
  parse,
  read,
  reclaimTicket,
  refundable,
  total,
  visit,
} from "./protocol.mjs";

// What the customer must have free to lock funds, in stroops.
export const needed = (p) =>
  total(p) + 1000n * BigInt(p.visits + 1) + 2n * BigInt(p.visits) * p.reserve;

export async function createOffer({
  address,
  customer,
  service,
  duration,
  visits,
  price,
}) {
  const account = await network.loadAccount(address),
    { now, reserve, ledger } = await clock();
  // Deposit, two reserves for the ticket, the ticket itself and the fee.
  const cost = stroops(deposit() + "0000") + 2n * reserve + 1n + 5000n;
  check(
    reserve === 5000000n,
    "Stellar’s network rules changed, so we can’t make new offers yet.",
  );
  check(
    spendable(account, reserve) >= cost,
    `You need ${short(cost)} XLM in this wallet to make an offer.`,
  );
  const joint = Keypair.random();
  const t = offer(
    {
      customer,
      provider: address,
      joint: joint.publicKey(),
      service,
      visits,
      price,
      cutoff: now + duration,
      closes: closing(now, duration),
      maxLedger: ledger + 12,
    },
    next(account),
  );
  t.sign(joint);
  return sign(t, address);
}
export async function lockFunds(hash, address, quotedReserve) {
  const account = await network.loadAccount(address),
    p = await read(hash);
  check(
    p.version >= 2 &&
      !p.reclaimed &&
      !p.externalTicket &&
      !p.rows &&
      p.customer === address &&
      p.now < p.closes,
    "This offer was already bought, or it’s too late to buy it.",
  );
  check(
    p.reserve === quotedReserve,
    "The amount you need has changed. Refresh and check it again.",
  );
  check(
    spendable(account, p.reserve) >= needed(p),
    `You need ${short(needed(p))} XLM in this wallet to buy this package.`,
  );
  return sign(fund(p, next(account)), address);
}
async function openVisit(hash, id) {
  const p = await read(hash);
  check(
    p.version >= 2 &&
      p.now < p.cutoff &&
      p.rows?.some((r) => r.id === id && r.state === "Reserved"),
    "This visit was already paid, or the end date has passed.",
  );
  return { p, account: await network.loadAccount(issuer(p)) };
}
export async function requestVisit(hash, id, address) {
  const { p, account } = await openVisit(hash, id);
  check(p.provider === address, "Only the business can ask for a payment.");
  check(
    spendable(account, p.reserve) >= 2000n,
    p.version < 4
      ? "The business needs a little XLM in its wallet for the fee."
      : "The deposit is too low to pay the network fee.",
  );
  return (await sign(visit(p, id, next(account)), address)).toXDR();
}
export async function approveVisit(hash, id, xdr, address) {
  const { p, account } = await openVisit(hash, id);
  check(p.customer === address, "Only the customer can pay for a visit.");
  const t = parse(xdr);
  approveRequest(p, id, t, next(account), p.now);
  return sign(t, address);
}
// Either side proposes an ending. Nothing moves until the other side signs.
async function openEnding(hash) {
  const p = await read(hash);
  check(p.rows && !p.merged, "This pass is already closed.");
  return p;
}
export async function proposeEnding(hash, address) {
  const p = await openEnding(hash);
  check(
    [p.provider, p.customer].includes(address),
    "Only the business and the customer can close this pass.",
  );
  const t = endPass(p, refundable(p), next(p));
  return { xdr: (await sign(t, address)).toXDR(), sequence: p.sequence };
}
export async function agreeEnding(hash, xdr, address) {
  const p = await openEnding(hash),
    t = parse(xdr);
  approveEnding(p, t, address);
  // The provider must still exist to receive the deposit.
  await network.loadAccount(p.provider);
  return sign(t, address);
}
export async function returnTicket(hash, address) {
  const p = await read(hash);
  check(
    p.version >= 2 &&
      p.provider === address &&
      !p.rows &&
      !p.reclaimed &&
      !p.externalTicket &&
      p.now >= p.closes,
    "There’s nothing to take back yet. Refresh and check again.",
  );
  const account = await network.loadAccount(p.provider);
  return sign(reclaimTicket(p, next(account)), address);
}
// Authorized at setup, so nobody signs again.
export async function returnReserve(hash) {
  const p = await read(hash);
  check(
    p.version >= 2 &&
      !p.merged &&
      !p.spent &&
      p.now >= p.cutoff &&
      p.ledger > p.maxLedger,
    "It’s too early. Wait for the end date, then refresh.",
  );
  // A missing destination would consume the authorization.
  await network.loadAccount(p.provider);
  return mergeReserve(p);
}
