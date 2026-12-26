// The public list of offers. It is a Stellar account nobody holds a key for,
// and every offer sends it one stroop.
import { network } from "../recovery/ledger.mjs";
import { friendbot } from "../recovery/fixture.mjs";
import { digest, history, parse, registry, terms } from "./protocol.mjs";

export async function exists(address) {
  try {
    await network.loadAccount(address);
    return true;
  } catch (e) {
    if (e.response?.status === 404) return false;
    throw e;
  }
}
// Test network resets delete every account. Anyone can put this one back.
export async function openRegistry() {
  if (await exists(registry)) return;
  try {
    await friendbot(registry);
  } catch (e) {
    // Someone else may have restored it at the same moment.
    if (!(await exists(registry))) throw e;
  }
}
// Anyone can write to the registry, so ignore whatever is not an offer.
function offered(record) {
  try {
    const t = parse(record.envelope_xdr);
    return { hash: digest(t), ...terms(t) };
  } catch {
    return null;
  }
}
export const offers = async () =>
  (await history(registry, "desc")).map(offered).filter(Boolean);
