// Sends the transaction that is due on a pass. No wallet is involved.
import { network } from "../recovery/ledger.mjs";
import { check, digest, due, older } from "./protocol.mjs";
import { exists } from "./registry.mjs";

export async function sendDue(p) {
  const t = due(p);
  check(t, "Nothing is due on this pass yet.");
  // The authorization works once, even when it fails. Never spend it while
  // an account it pays is missing. Older ones pay only the business.
  const paid = older(p) ? [p.provider] : [p.provider, p.customer];
  check(
    (await Promise.all(paid.map(exists))).every(Boolean),
    "One of the two wallets was closed, so this can’t be sent automatically.",
  );
  const result = await network.submitTransaction(t);
  check(result.successful && result.hash === digest(t));
  return result.hash;
}
