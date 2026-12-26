const { chromium } = require("playwright-core"),
  {
    Keypair,
    Networks,
    TransactionBuilder,
    Horizon,
  } = require("@stellar/stellar-sdk"),
  assert = require("node:assert/strict");
const h = new Horizon.Server("https://horizon-testnet.stellar.org"),
  base = "http://127.0.0.1:4175/",
  wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function page(browser, key) {
  const p = await browser.newPage({ viewport: { width: 390, height: 850 } });
  p.setDefaultTimeout(30000);
  p.on("pageerror", (e) => console.log(e.message));
  p.on("response", (r) => {
    if (r.status() >= 400) console.log(r.status(), r.url().slice(0, 115));
  });
  // Only disposable Testnet identities. The real Varial SDK talks to a simulated extension.
  await p.exposeBinding("wallet", ({ frame }, m) => {
    assert.ok(
      ["http://127.0.0.1:4174", "http://127.0.0.1:4175"].includes(
        new URL(frame.url()).origin,
      ),
    );
    if (m.type === "REQUEST_ACCESS") return { publicKey: key.publicKey() };
    if (m.type === "REQUEST_NETWORK_DETAILS")
      return { networkDetails: { networkPassphrase: Networks.TESTNET } };
    if (m.type === "SUBMIT_TRANSACTION") {
      assert.equal(m.networkPassphrase, Networks.TESTNET);
      assert.equal(m.accountToSign, key.publicKey());
      const t = TransactionBuilder.fromXDR(m.transactionXdr, Networks.TESTNET);
      console.log(
        "sign",
        t.operations.map((o) => o.type),
        t.hash().toString("hex"),
      );
      t.sign(key);
      return { signedTransaction: t.toXDR(), signerAddress: key.publicKey() };
    }
    throw Error(m.type);
  });
  await p.addInitScript(() =>
    window.addEventListener("message", async ({ data: m }) => {
      if (m.source === "FREIGHTER_EXTERNAL_MSG_REQUEST")
        window.postMessage(
          {
            source: "FREIGHTER_EXTERNAL_MSG_RESPONSE",
            messagedId: m.messageId,
            ...(await window.wallet(m)),
          },
          location.origin,
        );
    }),
  );
  await p.goto(base);
  return p;
}
const click = (p, name) => p.getByRole("button", { name, exact: true }).click(),
  see = (p, t) => p.getByText(t, { exact: true }).first().waitFor(),
  connect = async (p) => {
    await click(p, "Connect Varial");
    await p.getByLabel("Wallet address").waitFor();
  };
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true }),
    m = Keypair.random(),
    c = Keypair.random();
  let a, b;
  try {
    const { fund, send, create } = await import(
      process.cwd() + "/demo/net.mjs"
    );
    await fund(m);
    await send("customer", m, [create(c, "100")]);
    a = await page(browser, m);
    b = await page(browser, c);
    await connect(a);
    await connect(b);
    await a.getByLabel("Customer Testnet address").fill(c.publicKey());
    await a.getByRole("combobox", { name: "Time from creation" }).click();
    await a.getByText("3 minutes · quick test").click();
    await click(a, "Sign offer");
    await a.waitForURL(/#.{64}/);
    await wait(800);
    await a.waitForLoadState("networkidle");
    await connect(a);
    const offer = await a.getByLabel("Offer link").inputValue();
    console.log(offer);
    await b.goto(offer);
    await wait(800);
    await b.waitForLoadState("networkidle");
    await connect(b);
    await click(b, "Lock 6 XLM");
    await see(b, "Visit 1 · 2 XLM");
    console.log("funded");
    await a.reload();
    await connect(a);
    await click(a, "Request check-in 1");
    const req = await a.getByLabel("Signed visit link").inputValue();
    await b.goto(req);
    await wait(800);
    await b.waitForLoadState("networkidle");
    await connect(b);
    await click(b, "Leave unpaid");
    await wait(800);
    await b.waitForLoadState("networkidle");
    await see(b, "Reserved");
    console.log("declined");
    await b.goto(req);
    await wait(800);
    await b.waitForLoadState("networkidle");
    await connect(b);
    await click(b, "Pay 2 XLM now");
    await see(b, "Paid");
    console.log("paid");
    await b.reload();
    await see(b, "Request unavailable or already settled.");
    await a.reload();
    await see(a, "Paid");
    const {
      read,
      fund: fundPack,
      next,
      visit,
    } = await import("../checkout/protocol.mjs");
    const pack = await read(offer.split("#")[1]);
    assert.deepEqual(
      pack.rows.map((r) => r.state),
      ["Paid", "Reserved", "Reserved"],
    );
    // Competing provider request built at the same sequence as the paid visit.
    const paid = TransactionBuilder.fromXDR(
      req.split("~")[1],
      Networks.TESTNET,
    );
    const competing = visit(pack, pack.rows[1].id, paid.sequence);
    competing.sign(m, c);
    await assert.rejects(
      h.submitTransaction(competing),
      (e) =>
        e.response?.data?.extras?.result_codes?.transaction === "tx_bad_seq",
    );
    console.log("competing approval rejected");
    const extra = fundPack(pack, next(await h.loadAccount(c.publicKey())));
    extra.sign(c);
    await assert.rejects(
      h.submitTransaction(extra),
      (e) =>
        e.response?.data?.extras?.result_codes?.operations?.[0] ===
        "op_does_not_exist",
    );
    console.log("duplicate funding rejected");
    await b.goto("http://127.0.0.1:4174");
    await click(b, "Use Varial");
    await b.getByRole("checkbox").first().waitFor();
    for (
      let i = 0;
      i < 42 && (await b.getByText("Locked", { exact: true }).count());
      i++
    ) {
      await wait(4500);
      await click(b, "Refresh");
      await b.getByRole("checkbox").first().waitFor();
    }
    assert.equal(await b.getByRole("checkbox").count(), 2);
    for (const box of await b.getByRole("checkbox").all()) await box.check();
    await click(b, "Review claim");
    await click(b, "Review in Varial");
    await b.getByText(/Received /).waitFor();
    await b.getByText(/No matching/).waitFor();
    await a.reload();
    await see(a, "Recovered");
    assert.equal(await a.getByText("Recovered", { exact: true }).count(), 2);
    await click(a, "Return provider reserve");
    await a.getByText(/Account closed/).waitFor();
    const closed = await read(offer.split("#")[1]);
    assert.ok(closed.merged);
    console.log("PASSED", closed.merged);
  } finally {
    for (const p of [a, b])
      if (p) console.log((await p.locator("body").innerText()).slice(-850));
    await browser.close();
  }
})();
