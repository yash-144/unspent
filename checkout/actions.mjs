// Builds, signs and submits each checkout step. Every step rereads the ledger
// and rechecks eligibility, so a stale screen cannot authorize a transaction.
import { Keypair } from "@stellar/stellar-sdk";
import {
  accepts,
  holds,
  network,
  short,
  spendable,
  usdc,
} from "../recovery/ledger.mjs";
import { stroops } from "../demo/terms.mjs";
import { closeAccount } from "./closure.mjs";
import { openRegistry } from "./registry.mjs";
import { openLine, swapFor } from "./usdc.mjs";
import { sign } from "./wallet.mjs";
import { reclaimTicket } from "./legacy.mjs";
import {
  approveEnding,
  approveRequest,
  assetOf,
  check,
  clock,
  closing,
  deposit,
  ending,
  exists,
  next,
  nextVisit,
  offer,
  older,
  parse,
  patience,
  purchase,
  read,
  reclaim,
  receives,
  refundable,
  total,
  unit,
  unused,
  version,
} from "./protocol.mjs";

// The network holds this much of the customer's XLM while the money is locked.
// It comes back. The deposit pays every fee.
export const held = (p) => 2n * BigInt(p.visits) * p.reserve;
// What the customer's wallet still lacks to buy, in stroops.
export async function missing(p, address) {
  const account = await network.loadAccount(address),
    lacks = (need, has) => (need > has ? need - has : 0n);
  return unit(p) === "XLM"
    ? {
        xlm: lacks(total(p) + held(p), spendable(account, p.reserve)),
        usdc: 0n,
      }
    : {
        xlm: lacks(held(p), spendable(account, p.reserve)),
        usdc: lacks(total(p), holds(account, usdc)),
      };
}
export const getUsdc = async (address, amount) =>
  sign(await swapFor(address, amount), address);
export const acceptUsdc = async (address) =>
  sign(await openLine(address), address);

// Only offered in the demo.
export const closeBusiness = async (address) =>
  sign(await closeAccount(address), address);

export async function createOffer({
  address,
  customer,
  service,
  duration,
  visits,
  price,
  quick,
}) {
  check(
    await exists(address),
    "This wallet isn’t on Stellar. Add test XLM to it first. If you closed the demo business, leave the demo and start again.",
  );
  await openRegistry();
  const account = await network.loadAccount(address),
    { now, reserve, ledger } = await clock();
  // The deposit, the registry stroop, the fee and room to accept USDC.
  const cost =
    stroops(deposit + "00000") +
    1n +
    10000n +
    (accepts(account, usdc) ? 0n : reserve);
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
      // A person needs time to read what a wallet shows. The demo signs at once,
      // and a shorter window lets it refund early sooner.
      maxLedger: ledger + (quick ? 12 : patience({ version })),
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
  const p = await open(hash);
  check(
    !p.merged &&
      !p.rows &&
      !p.failed &&
      p.customer === address &&
      p.now < p.closes,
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
  const lacks = await missing(p, address);
  check(
    !lacks.usdc && !lacks.xlm,
    lacks.usdc
      ? `This wallet needs ${short(lacks.usdc)} more USDC to buy this package.`
      : `This wallet needs ${short(lacks.xlm)} more XLM to buy this package.`,
  );
  return sign(purchase(p), address);
}
async function openVisit(hash) {
  const p = await open(hash);
  check(
    p.now < p.cutoff && unused(p).length > 0,
    "Every visit is paid, or the end date has passed.",
  );
  check(
    await receives(p.provider, assetOf(p), p.price),
    `The business’s wallet can’t receive ${unit(p)} right now. Nothing was paid.`,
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
    "This offer is too new to close. Try again in a minute or two.",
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
  const owed = p.price * BigInt(refundable(p).length);
  check(
    !owed || (await receives(p.customer, assetOf(p), owed)),
    `The customer’s wallet can’t receive ${unit(p)} right now.`,
  );
  // The provider must still exist to receive the deposit.
  await network.loadAccount(p.provider);
  return sign(t, address);
}
// The automatic return was wasted, so the business signs for its own deposit.
export async function reclaimDeposit(hash, address) {
  const p = await open(hash);
  check(
    p.reclaimable && p.provider === address,
    "There’s no deposit to take back right now. Refresh and check again.",
  );
  return sign(reclaim(p), address);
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
