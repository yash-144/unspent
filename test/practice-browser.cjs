// Clicks through the public flow with practice wallets, exactly as a visitor
// would. No extension, keys or simulated wallet messages are involved.
// BASE can point at a hosted copy. SHOTS saves a screenshot of each stage,
// rendered at WIDTH CSS pixels and SCALE device pixels per CSS pixel.
const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict");
const base = process.env.BASE || "http://127.0.0.1:4175/",
  shots = process.env.SHOTS,
  width = Number(process.env.WIDTH || 390);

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
    await title("Prepay for three. Keep what you don’t use.");
    await stage("welcome");
    await click("Try it with practice wallets");
    await title("Offer three visits");
    await stage("create");
    await click("Sign offer");
    await title("Send the offer");
    await stage("offer");
    await click("Continue as customer");
    await title("Review the offer");
    await stage("review");
    await click("Lock 6 XLM");
    await title("6 XLM unspent");
    await stage("funded");
    // Practice keys and the active side survive a reload.
    await p.reload();
    await title("6 XLM unspent");
    await click("Continue as provider");
    await click("Request check-in 1");
    await p.getByLabel("Signed visit link").waitFor();
    await stage("requested");
    await click("Continue as customer");
    await button("Pay 2 XLM now").waitFor();
    await stage("approve");
    await click("Leave unpaid");
    await title("6 XLM unspent");
    await p.goBack();
    await click("Pay 2 XLM now");
    await title("4 XLM unspent");
    await p.getByText("Visit 1 paid").waitFor();
    await stage("paid");
    const offer = p.url().split("~")[0];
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
