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
    "The network reserve changed. Not supported yet.",
  );
  check(
    spendable(account, reserve) >= cost,
    `This wallet needs ${short(cost)} XLM available to create an offer.`,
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
    "Offer already funded or expired.",
  );
  check(p.reserve === quotedReserve, "The network reserve changed. Refresh.");
  check(
    spendable(account, p.reserve) >= needed(p),
    `This wallet needs ${short(needed(p))} XLM available to lock this pass.`,
  );
  return sign(fund(p, next(account)), address);
}
async function openVisit(hash, id) {
  const p = await read(hash);
  check(
    p.version >= 2 &&
      p.now < p.cutoff &&
      p.rows?.some((r) => r.id === id && r.state === "Reserved"),
    "Visit unavailable.",
  );
  return { p, account: await network.loadAccount(issuer(p)) };
}
export async function requestVisit(hash, id, address) {
  const { p, account } = await openVisit(hash, id);
  check(p.provider === address, "Only the provider can request a visit.");
  check(
    spendable(account, p.reserve) >= 2000n,
    p.version < 4
      ? "Provider needs spendable XLM for the fee."
      : "The joint account can no longer cover the check-in fee.",
  );
  return (await sign(visit(p, id, next(account)), address)).toXDR();
}
export async function approveVisit(hash, id, xdr, address) {
  const { p, account } = await openVisit(hash, id);
  check(p.customer === address, "Only the customer can approve a visit.");
  const t = parse(xdr);
  approveRequest(p, id, t, next(account), p.now);
  return sign(t, address);
}
// Either side proposes an ending. Nothing moves until the other side signs.
async function openEnding(hash) {
  const p = await read(hash);
  check(p.rows && !p.merged, "This pass has already ended.");
  return p;
}
export async function proposeEnding(hash, address) {
  const p = await openEnding(hash);
  check(
    [p.provider, p.customer].includes(address),
    "Only the two sides of this pass can end it.",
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
    "Ticket unavailable. Refresh and check the receipts.",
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
    "Refresh after expiry.",
  );
  // A missing destination would consume the authorization.
  await network.loadAccount(p.provider);
  return mergeReserve(p);
}
