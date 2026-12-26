// Remembers a transaction whose outcome is unknown, so a reload cannot hide
// it. New steps wait until Stellar has either confirmed or dropped it.
import { network } from "../recovery/ledger.mjs";
import { clock } from "./core.mjs";

const slot = "unspent-pending";
// Stellar drops an unconfirmed transaction within a few ledgers. After that a
// retry is safe. Every step of a pass uses the joint account's next sequence
// number, so two versions of a step can never both succeed.
const patience = 90000;

export function pending() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(slot));
    return /^[0-9a-f]{64}$/.test(saved?.hash) ? saved : null;
  } catch {
    return null;
  }
}
export function hold(hash) {
  sessionStorage.setItem(slot, JSON.stringify({ hash, sent: Date.now() }));
}
export const clear = () => sessionStorage.removeItem(slot);

// Returns "confirmed", "dropped" or "waiting".
export async function settle({ hash, sent }) {
  try {
    const r = await network.transactions().transaction(hash).call();
    return r.successful ? "confirmed" : "dropped";
  } catch (e) {
    if (e.response?.status !== 404) throw e;
    // Only trust a missing transaction while Stellar itself is answering.
    await clock();
    return Date.now() - sent > patience ? "dropped" : "waiting";
  }
}
