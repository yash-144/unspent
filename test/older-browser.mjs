// Finishes a pass from the previous offer format in the page, with disposable
// keys. Needs Chrome and a checkout server. BASE can point at another copy.
import assert from "node:assert/strict";
import { Keypair } from "@stellar/stellar-sdk";
import playwright from "playwright-core";
import * as legacy from "../checkout/legacy.mjs";
import { clock, next, read } from "../checkout/protocol.mjs";
import { load, people, submit } from "./live.mjs";

const base = process.env.BASE || "http://127.0.0.1:4175/";
const [provider, customer] = await people(2),
  joint = Keypair.random(),
  { now, ledger } = await clock();
const hash = await submit(
  "older offer",
  legacy.offer(
    {
      provider: provider.publicKey(),
      customer: customer.publicKey(),
      joint: joint.publicKey(),
      service: 1,
      visits: 3,
      price: 20000000n,
      cutoff: now + 120,
      closes: now + 60,
      maxLedger: ledger + 5,
    },
    next(await load(provider)),
  ),
  provider,
  joint,
);
await submit(
  "older purchase",
  legacy.fund(await read(hash), next(await load(customer))),
  customer,
);
const browser = await playwright.chromium.launch({
  channel: "chrome",
  headless: true,
});
try {
  const context = await browser.newContext({
      viewport: { width: 390, height: 850 },
    }),
    p = await context.newPage(),
    crashes = [];
  p.setDefaultTimeout(45000);
  p.on("pageerror", (e) => crashes.push(e.message));
  await p.goto(base);
  await p.evaluate(
    (saved) => sessionStorage.setItem("unspent-practice", saved),
    JSON.stringify({
      provider: provider.secret(),
      customer: customer.secret(),
      role: "provider",
      offer: hash,
    }),
  );
  const click = (name) => p.getByRole("button", { name, exact: true }).click(),
    title = (name, timeout) =>
      p.getByRole("heading", { level: 1, name }).waitFor({ timeout });
  await p.goto(base + "?older#" + hash);
  await title("0 XLM earned");
  await click("Ask for payment for visit 1");
  await click("Continue as customer");
  await click("Pay 2 XLM now");
  await title("4 XLM unspent");
  await p.getByText("come back here and take what’s left").waitFor();
  await title("4 XLM to take back", 200000);
  await p.getByRole("link", { name: "Get my money back" }).waitFor();
  await p.getByText("Business", { exact: true }).first().click();
  await p.getByText("Deposit returned", { exact: true }).first().waitFor();
  assert.ok((await read(hash)).merged);
  await p.getByText("Customer", { exact: true }).first().click();
  await p.getByRole("link", { name: "Get my money back" }).click();
  await p.getByRole("button", { name: "Choose all 2" }).click();
  await click("Take it back");
  await p
    .getByRole("dialog")
    .getByRole("button", { name: "Take it back" })
    .click();
  await p.getByText("You got 3.99998 XLM back").waitFor();
  await p.getByRole("link", { name: "Back to your pass" }).click();
  await title("All done");
  assert.deepEqual(crashes, []);
  console.log("PASSED", hash);
} finally {
  await browser.close();
}
