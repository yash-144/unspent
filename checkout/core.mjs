// What every offer format shares: public terms, limits and transaction checks.
import {
  Account,
  Asset,
  Keypair,
  Memo,
  Networks,
  Operation,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import { network, pages, room } from "../recovery/ledger.mjs";

// The position of each name is recorded in offers. Only add to the end.
export const services = [
  "Driving lessons",
  "Salon visits",
  "Tutoring sessions",
  // Neutral on purpose. The memo is public, so clinics never name a treatment.
  "Appointments",
  "Training sessions",
  "Music lessons",
  "Cleaning visits",
];
// Each visit is its own balance, so the count is bounded by the reserve the
// customer can reasonably lock and by one readable refund transaction.
export const limits = {
  visits: 20,
  minPrice: 1000000n,
  maxPrice: 99999900000n,
  days: 180,
};
export const cent = 100000n;
export const native = Asset.native();
const passphrase = Networks.TESTNET;

export const total = (p) => p.price * BigInt(p.visits);
export const next = (account) => String(BigInt(account.sequence) + 1n);
export const parse = (xdr) => TransactionBuilder.fromXDR(xdr, passphrase);
export const digest = (t) => t.hash().toString("hex");
export function check(ok, message = "Unexpected transaction. Nothing signed.") {
  if (!ok) throw Error(message);
}
// How long a new offer can be bought. Short tests keep a one-minute margin.
export function closing(now, duration) {
  const cutoff = now + duration;
  return duration <= 3600
    ? cutoff - 60
    : now + Math.min(86400, Math.floor(duration / 2));
}
export function build({
  source,
  sequence,
  ops,
  memo,
  from = 0,
  until = 0,
  minLedger = 0,
  maxLedger = 0,
  minSequence,
  extraSigner,
}) {
  const b = new TransactionBuilder(
    new Account(source, String(BigInt(sequence) - 1n)),
    {
      fee: "1000",
      networkPassphrase: passphrase,
      timebounds: { minTime: from, maxTime: until },
    },
  );
  if (minLedger || maxLedger) b.setLedgerbounds(minLedger, maxLedger);
  if (minSequence) b.setMinAccountSequence(String(minSequence));
  if (extraSigner) b.setExtraSigners([extraSigner]);
  if (memo) b.addMemo(Memo.text(memo));
  for (const op of ops) b.addOperation(op);
  return b.build();
}
export const claimed = (t) =>
  t.operations
    .filter((o) => o.type === "claimClaimableBalance")
    .map((o) => o.balanceId);
export const claim = (source, balanceId) =>
  Operation.claimClaimableBalance({ source, balanceId });

export function signature(t, address) {
  const k = Keypair.fromPublicKey(address);
  const sig = t.signatures.find(
    (s) =>
      s.hint().equals(k.signatureHint()) && k.verify(t.hash(), s.signature()),
  );
  check(sig, "Missing or invalid wallet signature.");
  return sig;
}
// Keeps only the wallet's signature, never a transaction it may have changed.
export function attach(t, signed, address) {
  check(digest(t) === digest(signed), "Wallet changed the transaction.");
  t.addDecoratedSignature(signature(signed, address));
  return t;
}
export async function exists(address) {
  try {
    await network.loadAccount(address);
    return true;
  } catch (e) {
    if (e.response?.status === 404) return false;
    throw e;
  }
}
// Whether a payment of this size to this wallet would succeed.
export async function receives(address, asset, amount) {
  try {
    const account = await network.loadAccount(address);
    return asset.isNative() || room(account, asset) >= amount;
  } catch (e) {
    if (e.response?.status === 404) return false;
    throw e;
  }
}
export async function clock() {
  const {
    records: [r],
  } = await network.ledgers().order("desc").limit(1).call();
  return {
    ledger: r.sequence,
    now: Date.parse(r.closed_at) / 1000,
    reserve: BigInt(r.base_reserve_in_stroops),
  };
}
// A sponsor can wrap any signed transaction to pay its fee. The operations,
// source and hash we verify belong to the inner transaction.
export function settled(record) {
  const t = parse(record.envelope_xdr);
  return t.innerTransaction ?? t;
}
export function history(address, order = "asc") {
  return pages(async (cursor) => {
    const q = network
      .transactions()
      .forAccount(address)
      .order(order)
      .limit(200);
    return (await (cursor ? q.cursor(cursor) : q).call()).records;
  });
}
// Confirmed Stellar transactions never change, so remember the ones that
// settled a balance. A page left open for days then asks only what is new.
const settledBy = new Map();
export async function consumed(id) {
  if (settledBy.has(id)) return settledBy.get(id);
  const t = await findClaim(id);
  if (t) settledBy.set(id, t);
  return t;
}
async function findClaim(id) {
  const { records } = await network
    .transactions()
    .forClaimableBalance(id)
    .limit(10)
    .call();
  for (const r of records) {
    const t = settled(r);
    if (r.successful && claimed(t).includes(id)) return t;
  }
  try {
    await network.claimableBalances().claimableBalance(id).call();
    return null;
  } catch (e) {
    if (e.response?.status === 404)
      throw Error("Balance unavailable. Check receipts before continuing.");
    throw e;
  }
}
export async function openBalances(p) {
  const { records } = await network
    .claimableBalances()
    .claimant(p.joint)
    .sponsor(p.customer)
    .limit(200)
    .call();
  return new Set(records.map((r) => r.id));
}
// A customer claiming alone, in any combination of balances.
export const isRecovery = (p, t) =>
  t.source === p.customer &&
  t.operations.every(
    (o) =>
      ["claimClaimableBalance", "changeTrust"].includes(o.type) && !o.source,
  );
