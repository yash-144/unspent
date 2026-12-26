// Builds, signs and submits each checkout step. Every step rereads the ledger
// and rechecks eligibility, so a stale screen cannot authorize a transaction.
import { Keypair } from "@stellar/stellar-sdk";
import { network, short, spendable } from "../recovery/ledger.mjs";
import { stroops } from "../demo/terms.mjs";
import { openRegistry } from "./registry.mjs";
import { sign } from "./wallet.mjs";
import { reclaimTicket } from "./legacy.mjs";
import {
  approveEnding,
  approveRequest,
  check,
  clock,
  closing,
  deposit,
  ending,
  next,
  nextVisit,
  offer,
  older,
  parse,
  purchase,
  read,
  refundable,
  total,
  unused,
} from "./protocol.mjs";

// What the customer must have free to buy, in stroops. The deposit pays the
// network fees, so this is the price and the reserves that come back.
export const needed = (p) => total(p) + 2n * BigInt(p.visits) * p.reserve;

export async function createOffer({
  address,
  customer,
  service,
  duration,
  visits,
  price,
}) {
  await openRegistry();
  const account = await network.loadAccount(address),
    { now, reserve, ledger } = await clock();
  // The deposit, the registry stroop and the fee.
  const cost = stroops(deposit + "00000") + 1n + 8000n;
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
async function open(hash) {
  const p = await read(hash);
  check(
    p.version >= 2,
    "This pass is from the first version. You can only look at it.",
  );
  return p;
}
export async function buy(hash, address, quotedReserve) {
  const account = await network.loadAccount(address),
    p = await open(hash);
  check(
    !p.merged && !p.rows && p.customer === address && p.now < p.closes,
    "This offer was already bought, or it’s too late to buy it.",
  );
  check(
    !older(p),
    "This offer was made before automatic refunds. Ask the business for a new one.",
  );
  check(
    p.reserve === quotedReserve,
    "The amount you need has changed. Refresh and check it again.",
  );
  check(
    spendable(account, p.reserve) >= needed(p),
    `You need ${short(needed(p))} XLM in this wallet to buy this package.`,
  );
  return sign(purchase(p), address);
}
async function openVisit(hash) {
  const p = await open(hash);
  check(
    p.now < p.cutoff && unused(p).length > 0,
    "Every visit is paid, or the end date has passed.",
  );
  return p;
}
export async function requestVisit(hash, address) {
  const p = await openVisit(hash);
  check(p.provider === address, "Only the business can ask for a payment.");
  return (await sign(nextVisit(p), address)).toXDR();
}
export async function approveVisit(hash, xdr, address) {
  const p = await openVisit(hash),
    t = parse(xdr);
  check(p.customer === address, "Only the customer can pay for a visit.");
  approveRequest(p, t);
  return sign(t, address);
}
// Either side proposes an ending. Nothing moves until the other side signs.
async function openEnding(hash) {
  const p = await open(hash);
  check(p.rows && !p.merged, "This pass is already closed.");
  check(
    p.ledger > p.maxLedger,
    "This offer is less than a minute old. Try again in a moment.",
  );
  return p;
}
export async function proposeEnding(hash, address) {
  const p = await openEnding(hash);
  check(
    [p.provider, p.customer].includes(address),
    "Only the business and the customer can close this pass.",
  );
  const t = ending(p, refundable(p), next(p));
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
// Before format 5 an unsold offer also held 1 XLM for a one-use ticket.
export async function returnTicket(hash, address) {
  const p = await open(hash);
  check(
    p.ticket &&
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
