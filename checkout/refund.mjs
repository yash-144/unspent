// Sends the transactions that are due on a pass. No wallet is involved.
import { network } from "../recovery/ledger.mjs";
import {
  check,
  digest,
  due,
  exists,
  futile,
  older,
  read,
} from "./protocol.mjs";

export async function sendDue(p) {
  const t = due(p);
  check(t, "Nothing is due on this pass yet.");
  // The authorization works once, even when it fails. Never spend it while
  // the business it pays is missing. Newer formats look before this is due.
  check(
    !older(p) || (await exists(p.provider)),
    "The business’s wallet was closed, so the deposit can’t be returned.",
  );
  const h = digest(t);
  try {
    const result = await network.submitTransaction(t);
    check(result.successful && result.hash === h);
  } catch (e) {
    // The customer claims this money alone. Trying the refund once more only
    // clears the way for the business's deposit.
    const code = e.response?.data?.extras?.result_codes?.transaction;
    if (!(code === "tx_failed" && p.rows && futile(p))) throw e;
  }
  return h;
}
// The refund goes first and the deposit second, so there can be two to send.
export async function settleAll(hash) {
  const sent = [];
  let p = await read(hash);
  while (due(p) && sent.length < 2) {
    sent.push(await sendDue(p));
    p = await read(hash);
  }
  return sent;
}
