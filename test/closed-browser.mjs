// What each person sees when a wallet is closed, stops accepting USDC, or a
// payment fails.
// Needs Chrome and a checkout server. BASE can point at another copy.
import assert from "node:assert/strict";
import { Operation } from "@stellar/stellar-sdk";
import playwright from "playwright-core";
import { send } from "../demo/net.mjs";
import { usdc, xlm } from "../recovery/ledger.mjs";
import { depositReturn, purchase } from "../checkout/protocol.mjs";
import { settleAll } from "../checkout/refund.mjs";
import { dollars, people, propose, rejected, sell, until } from "./live.mjs";

const base = process.env.BASE || "http://127.0.0.1:4175/";
const noUsdc = Operation.changeTrust({ asset: usdc, limit: "0" });
const browser = await playwright.chromium.launch({
  channel: "chrome",
  headless: true,
});
// Opens the pass as its customer, in a context of its own.
async function open({ provider, customer, hash }, role = "customer") {
  const context = await browser.newContext({
      viewport: { width: 390, height: 850 },
    }),
    p = await context.newPage();
  p.setDefaultTimeout(240000);
  await p.goto(base);
  await p.evaluate(
    (saved) => sessionStorage.setItem("unspent-practice", saved),
    JSON.stringify({
      provider: provider.secret(),
      customer: customer.secret(),
      role,
      offer: hash,
    }),
  );
  await p.goto(base + "?closed#" + hash);
  return {
    p,
    title: (name) => p.getByRole("heading", { level: 1, name }).waitFor(),
    click: (name) => p.getByRole("button", { name, exact: true }).click(),
  };
}
// The refund needs nothing from the business, so nothing changes.
async function closedBusiness() {
  const [provider, customer, heir] = await people(3),
    pass = await sell("closed business", provider, customer, 2, 100);
  await send("business closes its wallet", provider, [
    noUsdc,
    Operation.accountMerge({ destination: heir.publicKey() }),
  ]);
  const { p, title } = await open(pass);
  await title("You got 3 USDC back");
  await p.getByText("Business", { exact: true }).first().click();
  await p.getByText("Your deposit is waiting").waitFor();
  return pass.hash;
}
async function removedUsdc() {
  const [provider, customer] = await people(2),
    pass = await sell("removed USDC", provider, customer, 2, 100);
  await send("customer removes USDC", customer, [
    Operation.payment({
      destination: provider.publicKey(),
      asset: usdc,
      amount: xlm(await dollars(customer)),
    }),
    noUsdc,
  ]);
  const { title, click } = await open(pass);
  await title("3 USDC still belongs to the customer");
  await click("Accept USDC again");
  await title("You got 3 USDC back");
  return pass.hash;
}
// A stranger wasted the deposit's automatic return while the business was gone.
// The business takes it back on its own.
async function wastedReturn() {
  const [provider, customer, heir] = await people(3),
    pass = await sell("wasted return", provider, customer, 2, 100);
  await send("business closes its wallet", provider, [
    noUsdc,
    Operation.accountMerge({ destination: heir.publicKey() }),
  ]);
  await until(
    ({ now, ledger }) => now > pass.p.cutoff && ledger > pass.p.maxLedger,
  );
  await settleAll(pass.hash);
  await rejected("wasted return", depositReturn(pass.p), "op_no_account");
  await send("business opens its wallet again", heir, [
    Operation.createAccount({
      destination: provider.publicKey(),
      startingBalance: "5",
    }),
  ]);
  const { p, title, click } = await open(pass, "provider");
  await title("3 USDC went back");
  await click("Take back my deposit");
  await p.getByText("Deposit returned", { exact: true }).first().waitFor();
  return pass.hash;
}
// The customer's payment failed on the ledger. Both people see why, and the
// deposit still comes back.
async function failedPurchase() {
  const [provider, customer] = await people(2),
    pass = await propose("failed purchase", provider, customer, 2, 130);
  await rejected("unpaid purchase", purchase(pass.p), "op_no_trust", customer);
  const { p, title } = await open(pass);
  await title("The payment didn’t go through");
  assert.equal(await p.getByRole("button", { name: /^(Lock|Get)/ }).count(), 0);
  await p.getByText("Business", { exact: true }).first().click();
  await p.getByText("deposit comes back by itself after").waitFor();
  await p.getByText("Deposit returned", { exact: true }).first().waitFor();
  return pass.hash;
}
// Format 5 paid both people at once, so a closed wallet stopped the refund.
async function olderFormat() {
  const [provider, customer, heir] = await people(3),
    pass = await sell("format 5", provider, customer, 2, 100, 5);
  await send("business closes its wallet", provider, [
    Operation.accountMerge({ destination: heir.publicKey() }),
  ]);
  const { p, title, click } = await open(pass);
  await title("3 XLM still belongs to the customer");
  await p.getByText("You can take it back yourself from").waitFor();
  await p.getByRole("link", { name: "Get my money back" }).click();
  await click("Choose all 2");
  await click("Take it back");
  await p
    .getByRole("dialog")
    .getByRole("button", { name: "Take it back" })
    .click();
  await p.getByText("You got 2.99998 XLM back").waitFor();
  return pass.hash;
}
try {
  console.log(
    "PASSED",
    await Promise.all([
      closedBusiness(),
      removedUsdc(),
      wastedReturn(),
      failedPurchase(),
      olderFormat(),
    ]),
  );
} finally {
  await browser.close();
}
