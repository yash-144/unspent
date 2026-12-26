// Builds, signs and submits each checkout step. Every step rereads the ledger
// and rechecks eligibility, so a stale screen cannot authorize a transaction.
import { Keypair } from "@stellar/stellar-sdk";
import { network, spendable } from "../recovery/ledger.mjs";
import { sign } from "./wallet.mjs";
import {
  approveRequest,
  check,
  clock,
  fund,
  mergeReserve,
  next,
  offer,
  parse,
  read,
  reclaimTicket,
  visit,
} from "./protocol.mjs";

export async function createOffer({ address, customer, service, duration }) {
  const account = await network.loadAccount(address),
    { now, reserve, ledger } = await clock();
  check(
    reserve === 5000000n && spendable(account, reserve) >= 35015001n,
    "Check the base reserve and available XLM.",
  );
  const joint = Keypair.random();
  const t = offer(
    {
      customer,
      provider: address,
      joint: joint.publicKey(),
      service,
      cutoff: now + duration,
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
    p.version === 2 &&
      !p.reclaimed &&
      !p.externalTicket &&
      !p.rows &&
      p.customer === address &&
      p.now < p.cutoff - 60,
    "Offer already funded or expired.",
  );
  check(
    p.reserve === quotedReserve &&
      spendable(account, p.reserve) >= 60004000n + 6n * p.reserve,
    "Check reserve and spendable XLM.",
  );
  return sign(fund(p, next(account)), address);
}
async function openVisit(hash, id) {
  const p = await read(hash);
  check(
    p.version === 2 &&
      p.now < p.cutoff &&
      p.rows?.some((r) => r.id === id && r.state === "Reserved"),
    "Visit unavailable.",
  );
  return { p, account: await network.loadAccount(p.provider) };
}
export async function requestVisit(hash, id, address) {
  const { p, account } = await openVisit(hash, id);
  check(p.provider === address, "Only the provider can request a visit.");
  check(
    spendable(account, p.reserve) >= 2000n,
    "Provider needs spendable XLM for the fee.",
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
export async function returnTicket(hash, address) {
  const p = await read(hash);
  check(
    p.version === 2 &&
      p.provider === address &&
      !p.rows &&
      !p.reclaimed &&
      !p.externalTicket &&
      p.now >= p.cutoff - 60,
    "Ticket unavailable. Refresh and check the receipts.",
  );
  const account = await network.loadAccount(p.provider);
  return sign(reclaimTicket(p, next(account)), address);
}
// Authorized at setup, so nobody signs again.
export async function returnReserve(hash) {
  const p = await read(hash);
  check(
    p.version === 2 && !p.merged && p.now >= p.cutoff && p.ledger > p.maxLedger,
    "Refresh after expiry.",
  );
  // A missing destination would consume the authorization.
  await network.loadAccount(p.provider);
  return mergeReserve(p);
}
