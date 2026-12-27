/* global axe */
// Clicks through the public flow in demo mode, exactly as a visitor
// would. No extension, keys or simulated wallet messages are involved.
// BASE can point at a hosted copy. SHOTS saves a screenshot of each stage,
// rendered at WIDTH CSS pixels and SCALE device pixels per CSS pixel.
const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict");
const base = process.env.BASE || "http://127.0.0.1:4175/",
  shots = process.env.SHOTS,
  width = Number(process.env.WIDTH || 390);
// SERVICE=Appointments picks another service.
// END=customer or END=provider ends the pass by agreement after one payment.
// SHUTDOWN=1 deletes the demo business after one payment. The refund must still
// arrive without it.
// PACKAGE=10x40.5x30 sells ten visits at 40.5 USDC over 30 days. The run then
// stops after one payment, because its deadline is a month away.
const [visits, price, days] = (process.env.PACKAGE || "3x2")
  .split("x")
  .map(Number);
const cost = (n) => String(n * price) + " USDC";

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const p = await browser.newPage({
    viewport: { width, height: 850 },
    deviceScaleFactor: Number(process.env.SCALE || 1),
  });
  p.setDefaultTimeout(45000);
  const crashes = [];
  p.on("pageerror", (e) => crashes.push(e.message));
  const button = (name) => p.getByRole("button", { name, exact: true });
  const click = (name) => button(name).click();
  const title = (text, timeout) =>
    p.getByRole("heading", { level: 1, name: text }).waitFor({ timeout });
  let n = 0;
  async function stage(label) {
    const wide = await p.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    );
    assert.equal(wide, false, label + " overflows sideways");
    if (process.env.AXE) {
      await p.addScriptTag({ path: process.env.AXE });
      const { violations } = await p.evaluate(() => axe.run());
      for (const v of violations)
        for (const { target, any } of v.nodes)
          console.log("  axe", v.id, target.join(" "), any[0]?.message ?? "");
    }
    if (shots)
      await p.screenshot({
        path: `${shots}/${width}-${String(++n).padStart(2, "0")}-${label}.png`,
        fullPage: true,
      });
    console.log("ok", label);
  }
  try {
    await p.goto(base);
    await title("Buy the package. Pay per visit.");
    await stage("welcome");
    await click("Try the demo");
    await title("Create an offer");
    if (process.env.SERVICE) {
      await p.getByRole("combobox", { name: "Service" }).click();
      await p.getByRole("option", { name: process.env.SERVICE }).click();
    }
    if (days) {
      await p.getByLabel("Visits").fill(String(visits));
      await p.getByLabel("Price per visit").fill(String(price));
      await p.getByRole("combobox", { name: "End date" }).click();
      await p.getByText("Pick a number of days", { exact: true }).click();
      await p.getByLabel("Days", { exact: true }).fill(String(days));
      await p.getByText(cost(visits), { exact: true }).waitFor();
    }
    await stage("create");
    await click("Create offer");
    await title("Send this to your customer");
    await stage("offer");
    await click("Continue as customer");
    await title("Check the offer");
    await stage("review");
    await click("Lock " + cost(visits));
    await title(cost(visits) + " unspent");
    await stage("funded");
    // Demo keys and the active side survive a reload.
    await p.reload();
    await title(cost(visits) + " unspent");
    await click("Continue as business");
    await click("Ask for payment for visit 1");
    await p.getByLabel("Payment link").waitFor();
    await stage("requested");
    await click("Continue as customer");
    await button("Pay " + cost(1) + " now").waitFor();
    await stage("approve");
    await click("Not yet");
    await title(cost(visits) + " unspent");
    await p.goBack();
    await click("Pay " + cost(1) + " now");
    await title(cost(visits - 1) + " unspent");
    await p.getByText("Visit 1 paid").waitFor();
    await stage("paid");
    const offer = p.url().split("~")[0];
    const end = process.env.END;
    if (end) {
      const other = end === "customer" ? "provider" : "customer";
      const side = (name) =>
        p
          .getByLabel("Demo side")
          .getByText(name === "provider" ? "Business" : "Customer")
          .click();
      await side(end);
      await click(
        end === "customer"
          ? "Ask for " + cost(visits - 1) + " back"
          : "Offer to refund " + cost(visits - 1),
      );
      await p.getByLabel("Link to agree").waitFor();
      await stage("proposed");
      await click("Continue as " + (other === "provider" ? "business" : other));
      await button("Agree and refund " + cost(visits - 1)).waitFor();
      await stage("agree");
      await click("Keep the pass");
      await title(
        other === "provider"
          ? cost(1) + " earned"
          : cost(visits - 1) + " unspent",
      );
      await p.goBack();
      await click("Agree and refund " + cost(visits - 1));
      await title("You both agreed to stop");
      await side("provider");
      await p.getByText("Deposit returned", { exact: true }).first().waitFor();
      await stage("ended");
      assert.deepEqual(crashes, []);
      console.log("PASSED", offer);
      return;
    }
    if (days) {
      await p.getByText(/^(\d+ days? \d+ hours?|\d+:\d\d:\d\d)$/).waitFor();
      // The provider can find this offer again from the home page.
      await p.getByText("Business", { exact: true }).first().click();
      await p.goto(base);
      await p.getByText("Your offers").waitFor();
      await stage("offers");
      await p.locator(`a[href="#${offer.split("#")[1]}"]`).click();
      await title(cost(1) + " earned");
      assert.deepEqual(crashes, []);
      console.log("PASSED", offer);
      return;
    }
    if (process.env.SHUTDOWN) {
      await p
        .getByLabel("Demo side")
        .getByText("Business", { exact: true })
        .click();
      await click("Close this business");
      await title("This business is closed");
      assert.equal(await button("Ask for payment for visit 2").count(), 0);
      await stage("shut");
      await click("Continue as customer");
      await p.getByText("The business has closed its wallet").waitFor();
      await stage("left");
      await title("You got 4 USDC back", 330000);
      await p
        .getByText("already closed its wallet, and that changed")
        .waitFor();
      await stage("refunded-anyway");
      assert.deepEqual(crashes, []);
      console.log("PASSED", offer);
      return;
    }
    // Nobody clicks anything from here. The open page sends the refund.
    await p.getByText("The refund already approved").click();
    await p.getByText("Anyone can send it").waitFor();
    await stage("approved");
    await p
      .getByRole("heading", { level: 1, name: "You got 4 USDC back" })
      .waitFor({ timeout: 330000 });
    await stage("refunded");
    await p.getByText("Business", { exact: true }).first().click();
    await p.getByText("Deposit returned", { exact: true }).first().waitFor();
    await title("4 USDC went back");
    await stage("closed");
    // Nothing is left for the independent page to find.
    await p.getByText("Money IDs").click();
    await p.getByRole("link", { name: "money back page" }).waitFor();
    assert.deepEqual(crashes, []);
    console.log("PASSED", offer);
  } catch (e) {
    if (shots) await p.screenshot({ path: shots + "/failure.png" });
    console.log((await p.locator("body").innerText()).slice(0, 1500), crashes);
    throw e;
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
