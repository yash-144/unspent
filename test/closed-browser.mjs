// The business closes its wallet, so the automatic refund cannot run. The page
// must lead the customer to their money. Needs Chrome and a checkout server.
import { Operation } from "@stellar/stellar-sdk";
import playwright from "playwright-core";
import { send } from "../demo/net.mjs";
import { people, sell } from "./live.mjs";

const base = process.env.BASE || "http://127.0.0.1:4175/";
const [provider, customer, heir] = await people(3),
  pass = await sell("closed wallet", provider, customer, 2, 100);
await send("business closes its wallet", provider, [
  Operation.accountMerge({ destination: heir.publicKey() }),
]);
const browser = await playwright.chromium.launch({
  channel: "chrome",
  headless: true,
});
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 850 } });
  p.setDefaultTimeout(240000);
  await p.goto(base);
  await p.evaluate(
    (saved) => sessionStorage.setItem("unspent-practice", saved),
    JSON.stringify({
      provider: provider.secret(),
      customer: customer.secret(),
      role: "customer",
      offer: pass.hash,
    }),
  );
  await p.goto(base + "?closed#" + pass.hash);
  await p
    .getByRole("heading", { name: "3 XLM still belongs to the customer" })
    .waitFor();
  await p.getByText("You can take it back yourself from").waitFor();
  await p.getByRole("link", { name: "Get my money back" }).click();
  await p.getByRole("button", { name: "Choose all 2" }).click();
  await p.getByRole("button", { name: "Take it back", exact: true }).click();
  await p
    .getByRole("dialog")
    .getByRole("button", { name: "Take it back" })
    .click();
  await p.getByText("You got 2.99998 XLM back").waitFor();
  console.log("PASSED", pass.hash);
} finally {
  await browser.close();
}
