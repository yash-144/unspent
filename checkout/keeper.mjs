// Sends refunds that are due, for passes nobody has open. It holds no keys,
// no database and no money. Offers are found through the public registry, and
// each refund was authorized when its offer was made. Anyone can run it, and
// .github/workflows/refunds.yml sets a schedule for it on GitHub.
//
//   npm run keeper
import { pathToFileURL } from "node:url";
import { clock, exists } from "./core.mjs";
import { settleAll } from "./refund.mjs";
import { offers } from "./registry.mjs";

const atOnce = 8;
export async function sweep(log = console.log) {
  const [known, { now }] = await Promise.all([offers(), clock()]),
    // Nothing can be due while an offer is still open for buying.
    waiting = known.filter((o) => now >= o.closes),
    sent = [];
  async function visit({ hash, joint }) {
    try {
      // A pass is closed once its joint account is gone.
      if (!(await exists(joint))) return;
      const settled = await settleAll(hash);
      if (!settled.length) return;
      sent.push(hash);
      log("settled", hash, "with", ...settled);
    } catch (e) {
      // One broken pass must not hold up the others.
      log("skipped", hash, e.message);
    }
  }
  await Promise.all(
    Array.from({ length: atOnce }, async () => {
      while (waiting.length) await visit(waiting.shift());
    }),
  );
  log(`${known.length} offers checked, ${sent.length} settled`);
  return sent;
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href)
  await sweep();
