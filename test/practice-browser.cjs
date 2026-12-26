// Clicks through the public flow with practice wallets, exactly as a visitor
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
// PACKAGE=10x40.5x30 sells ten visits at 40.5 XLM over 30 days. The run then
// stops after one payment, because its deadline is a month away.
const [visits, price, days] = (process.env.PACKAGE || "3x2")
  .split("x")
  .map(Number);
const xlm = (n) => String(n * price) + " XLM";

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
  const title = (text) =>
    p.getByRole("heading", { level: 1, name: text }).waitFor();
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
    await title("Protect what you haven’t used.");
    await stage("welcome");
    await click("Try it with practice wallets");
    await title("Create an offer");
    if (process.env.SERVICE) {
      await p.getByRole("combobox", { name: "Service" }).click();
      await p.getByRole("option", { name: process.env.SERVICE }).click();
    }
    if (days) {
      await p.getByLabel("Visits").fill(String(visits));
      await p.getByLabel("Price per visit").fill(String(price));
      await p
        .getByRole("combobox", { name: "Time until recovery opens" })
        .click();
      await p.getByText("Choose days", { exact: true }).click();
      await p.getByLabel("Days", { exact: true }).fill(String(days));
      await p.getByText(xlm(visits), { exact: true }).waitFor();
    }
    await stage("create");
    await click("Sign offer");
    await title("Send the offer");
    await stage("offer");
    await click("Continue as customer");
    await title("Review the offer");
    await stage("review");
    await click("Lock " + xlm(visits));
    await title(xlm(visits) + " unspent");
    await stage("funded");
    // Practice keys and the active side survive a reload.
    await p.reload();
    await title(xlm(visits) + " unspent");
    await click("Continue as provider");
    await click("Request check-in 1");
    await p.getByLabel("Signed visit link").waitFor();
    await stage("requested");
    await click("Continue as customer");
    await button("Pay " + xlm(1) + " now").waitFor();
    await stage("approve");
    await click("Leave unpaid");
    await title(xlm(visits) + " unspent");
    await p.goBack();
    await click("Pay " + xlm(1) + " now");
    await title(xlm(visits - 1) + " unspent");
    await p.getByText("Visit 1 paid").waitFor();
    await stage("paid");
    const offer = p.url().split("~")[0];
    const end = process.env.END;
    if (end) {
      const other = end === "customer" ? "provider" : "customer";
      const side = (name) =>
        p
          .getByLabel("Practice side")
          .getByText(name === "provider" ? "Provider" : "Customer")
          .click();
      await side(end);
      await click("Propose refunding " + xlm(visits - 1));
      await p.getByLabel("Signed ending link").waitFor();
      await stage("proposed");
      await click("Continue as " + other);
      await button("Agree and refund " + xlm(visits - 1)).waitFor();
      await stage("agree");
      await click("Keep the pass");
      await title(
        other === "provider"
          ? xlm(1) + " earned"
          : xlm(visits - 1) + " unspent",
      );
      await p.goBack();
      await click("Agree and refund " + xlm(visits - 1));
      await title("This pass ended early");
      await side("provider");
      await p.getByText("Account closed", { exact: true }).waitFor();
      await stage("ended");
      assert.deepEqual(crashes, []);
      console.log("PASSED", offer);
      return;
    }
    if (days) {
      await p.getByText(/^(\d+ days? \d+ hours?|\d+:\d\d:\d\d)$/).waitFor();
      // The provider can find this offer again from the home page.
      await p.getByText("Provider", { exact: true }).first().click();
      await p.goto(base);
      await p.getByText("Your offers in this browser").waitFor();
      await stage("offers");
      await p.locator(`a[href="#${offer.split("#")[1]}"]`).click();
      await title(xlm(1) + " earned");
      assert.deepEqual(crashes, []);
      console.log("PASSED", offer);
      return;
    }
    // The open page notices the deadline without a manual refresh.
    await p
      .getByRole("heading", { level: 1, name: "4 XLM to take back" })
      .waitFor({ timeout: 330000 });
    await stage("expired");
    await p.getByRole("link", { name: "Recover unused visits" }).click();
    await p.getByRole("checkbox").first().waitFor();
    assert.equal(await p.getByRole("checkbox").count(), 2);
    for (const box of await p.getByRole("checkbox").all()) await box.check();
    await click("Review claim");
    await button("Sign with practice wallet").waitFor();
    await stage("recover");
    await click("Sign with practice wallet");
    await p.getByText("Received 3.9999800 XLM").waitFor();
    await stage("received");
    await p.getByRole("link", { name: "Back to your pass" }).click();
    await title("Every visit is settled");
    assert.equal(p.url(), offer);
    await p.getByText("Provider", { exact: true }).first().click();
    await click("Return provider reserve");
    await p.getByText("Account closed", { exact: true }).waitFor();
    await stage("closed");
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
