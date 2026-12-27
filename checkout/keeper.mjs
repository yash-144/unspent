// Sends refunds that are due, for passes nobody has open. It holds no keys,
// no database and no money. Offers are found through the public registry, and
// each refund was authorized when its offer was made. Anyone can run it.
//
//   npm run keeper
import { pathToFileURL } from "node:url";
import { exists } from "./protocol.mjs";
import { settleAll } from "./refund.mjs";
import { offers } from "./registry.mjs";

export async function sweep(log = console.log) {
  const known = await offers(),
    sent = [];
  for (const { hash, joint } of known) {
    // A pass is closed once its joint account is gone.
    if (!(await exists(joint))) continue;
    try {
      const settled = await settleAll(hash);
      if (!settled.length) continue;
      sent.push(hash);
      log("settled", hash, "with", ...settled);
    } catch (e) {
      // One broken pass must not hold up the others.
      log("skipped", hash, e.message);
    }
  }
  log(`${known.length} offers checked, ${sent.length} settled`);
  return sent;
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href)
  await sweep();
