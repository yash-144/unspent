# Unspent

[![Checks](https://github.com/yash-144/unspent/actions/workflows/checks.yml/badge.svg)](https://github.com/yash-144/unspent/actions/workflows/checks.yml)
[![Refunds](https://github.com/yash-144/unspent/actions/workflows/refunds.yml/badge.svg)](https://github.com/yash-144/unspent/actions/workflows/refunds.yml)

**Buy the package. Pay per visit.**

You prepay for three driving lessons. After the first one, the school closes. Who gives you the rest back?

With Unspent, you set aside the full price on Stellar. At each visit, the business requests payment for one lesson and you approve it. When the pass expires, the unused balance returns to you automatically. The refund was approved at checkout, so it works even if the business has deleted its wallet.

Prices are in USDC, using [Circle’s test USDC on Stellar](https://developers.circle.com/stablecoins/usdc-contract-addresses).

**[Try it live](https://unspentstellar.vercel.app)** · no wallet or installation needed · choose **Try the demo**, then try to break it with **Close this business**

**[Watch the demo · 1 min 58 sec](media/unspent-demo.mp4?raw=true)** · [MP4](media/unspent-demo.mp4) · [English captions](media/unspent-demo.srt) · [Chapters and receipts](media/unspent-full-orbit.md) · [Implementation plan](docs/delivery.md)

Follow one pass from both sides. The customer locks **6 USDC**, the school requests **2 USDC** for lesson one, and the customer approves. When the school closes, the remaining **4 USDC** return at expiry. The silent video shows one Stellar Testnet run with the wait shortened.

[![Watch the Unspent demo. What if the driving school closes after one of three prepaid lessons?](media/unspent-demo.jpg)](media/unspent-demo.mp4?raw=true)

## The refund is approved before the purchase

Most escrow waits for somebody to act when things go wrong. Here the Stellar account that holds a package always carries exactly one approved refund. It returns every unused visit to the customer.

```text
offer ─┬─ purchase ── visit 1 ── visit 2 ── … ── refund ── deposit return
       └─ release, if nobody buys
```

- **Each visit replaces the refund.** Paying for a visit removes the approved refund and approves one that is a visit smaller, in the same transaction. There is never a moment without one.
- **Nobody has to ask for it.** After the end date it needs no signature. [A small script](checkout/keeper.mjs) that holds no keys, no database and no money sends whatever is due. Any open pass page sends it too, and so can a stranger. GitHub is set to run the script four times an hour, but [its run history](https://github.com/yash-144/unspent/actions/workflows/refunds.yml) shows whether it really has.
- **It needs nothing from the business.** On Testnet a business [deleted its account](https://horizon-testnet.stellar.org/transactions/e2844ba5feba464db9041b9dced6676906d3ae51d6d667e93102638bd5ad7650) in the middle of a pass. After the end date [the customer’s USDC arrived anyway](https://horizon-testnet.stellar.org/transactions/3c226361153fdae8d64db213996aabc4106dc0fc46fce15e91ff8da860a0abd8), with zero signatures.
- **The business has a reason to send it.** Its deposit comes back in a second approved transaction, which Stellar refuses until the refund has been sent.
- **It works from day one.** The transactions are fixed when the offer is made, so the approval is on the ledger before the customer locks any money.
- **There is a way out if it fails.** If the customer’s own wallet can’t take USDC on the day, or nobody sends the refund, the customer claims alone a day after the end date from a [separate page](docs/recovery.md).

It uses only native Stellar operations: claimable balances, pre-authorized transactions and sequence preconditions. There is no custom contract to trust. [How it works, and how it was attacked](docs/checkout.md#the-automatic-refund)

Check it yourself without a wallet. `node checkout/verify.mjs` rebuilds a recorded refund from the public offer, and confirms that it ran with zero signatures.

**Try two-party checkout.** Run `npm run checkout` after installation and choose **Try the demo**. No extension is needed ([steps below](#how-to-run)). The [two-profile walkthrough and receipts](docs/checkout.md) cover the offer, the purchase, a signed visit request and the refund. The automated browser test uses the real SDK and disposable Testnet signers with simulated extension prompts. A separate run passed with two real Varial 5.55.0 extension wallets on Testnet, including an automatic refund that needed no prompt. It used USDC prices and the current offer format. **[Real two-wallet evidence](docs/checkout.md#varial-extension-run)** · Check every recorded receipt with `node checkout/verify.mjs`.

**Try recovery on its own.** Run `npm run recovery` after installation. It runs without checkout or the booking demo. Open [the recovery page](http://127.0.0.1:4174) and create a demo wallet. You can reclaim one balance at a time. [Instructions and receipts](docs/recovery.md)

**Why offer this to instructors?** The instructor can see that the block is funded and confirm payment before teaching. The learner gets unpaid visits back after the end date. [Four provider comparisons and a pilot plan](docs/merchant-validation.md) explain the tradeoffs. No commercial adoption is claimed.

## How to run

Use **Node.js 22.12+** with npm (tested locally with Node 26.13.1). Internet access is required for the public Stellar Testnet Horizon service and Friendbot. The demo mode and automated guide need no environment variables, API keys, wallet installation or real funds. The Varial flow requires two funded Testnet profiles.

Clone and install once.

```sh
git clone https://github.com/yash-144/unspent.git
cd unspent
npm ci
```

The hosted copy at [unspentstellar.vercel.app](https://unspentstellar.vercel.app) runs the same checkout and [recovery page](https://unspentstellar.vercel.app/recovery/) on Stellar Testnet. To run it yourself, start here.

### 1. Demo mode, no wallet needed

```sh
npm run checkout
```

Open [127.0.0.1:4175](http://127.0.0.1:4175). This one command also serves the recovery page at `/recovery/`.

To follow the video, first choose **Try the demo**. Friendbot funds two disposable accounts. The customer swaps some test XLM for test USDC on Stellar’s exchange. As the business, choose **Create offer** with the default three driving lessons at 2 USDC each and a four-minute deadline.

| Video | View | What to do |
|---|---|---|
| 0:00 | Customer | Choose **Continue as customer**, review the offer and select **Lock 6 USDC**. |
| 0:22 | Business | Choose **Continue as business**, then **Ask for payment for visit 1**. The school has earned nothing yet. |
| 0:43 | Customer | Choose **Continue as customer**, then **Pay 2 USDC now**. Check that 4 USDC remain. |
| 1:04 | Business | Switch to **Business** and choose **Close this business** before the pass expires. This deletes the demo business’s Stellar account. |
| 1:24 | Customer | Choose **Continue as customer** and leave the pass open. The video speeds up the countdown. |
| 1:51 | Result | Look for **You got 4 USDC back** and the two refunded visits. |

To see the normal deposit return, repeat the steps and leave the business open. After the refund, switch to **Business** to check its deposit.

The transactions are real Stellar Testnet transactions. The two keys are held in that tab's `sessionStorage`, so one person controls both sides. This demonstrates the transactions, not independent custody. The [Varial run](docs/checkout.md#varial-extension-run) used separately held keys.

### 2. Scripted shutdown guide

Start it with one command.

```sh
npm run demo
```

Open [127.0.0.1:4173](http://127.0.0.1:4173), select an example and choose **Run the shutdown test**. Allow about one to two minutes. The example changes the service label only. Keep the local runner open. Click **View proof** to inspect receipts. Stop with Ctrl+C after recovery.

The local guide runs a live automated exercise. It creates disposable identities, simulates the signatures of the parties, and submits real transactions to Stellar Testnet. Test USDC and test XLM have no monetary value. One run is shared across local tabs. Never enter personal credentials.

### 3. Two Varial wallets

With two funded Varial 5.55.0 profiles set to Testnet, follow the [two-profile walkthrough](docs/checkout.md#try-a-visit). Each profile holds its own key.

### 4. Host the static build

`npm run build:checkout` writes checkout and recovery to `dist-checkout/`. The files use relative paths and have no server code, so any static host works, including one that serves them from a subpath. [vercel.json](vercel.json) holds the settings for Vercel. Import the repository and deploy without changing anything. The hosted copy is built this way from `main`.

```sh
npm run build:checkout
npx vite preview --outDir dist-checkout --port 4180
```

### 5. Recovery on its own

```sh
npm run recovery
```

Open [127.0.0.1:4174](http://127.0.0.1:4174). This serves only the recovery page, so it works with checkout and the guide stopped. [Instructions](docs/recovery.md)

## The automated shutdown test

1. A fresh customer funds three [claimable balances](https://developers.stellar.org/docs/build/guides/transactions/claimable-balances) of 2 test USDC each, after swapping a little test XLM for it. The demo uses a 45-second cutoff measured from a reference ledger.
2. Stellar rejects a provider-only attempt. Both scripted signers then authorize one atomic claim and payment. The provider receives 2 USDC.
3. The package worker **exits**. The runner starts a separate process with just the disposable customer key as input. It queries Stellar to discover the other two balances and their deadline.
4. Once the ledger reaches the cutoff, the new process signs for the customer alone, recovers all 4 USDC and checks the customer's balance change.

Closure does not unlock funds. The agreed deadline does. The demo automates submission of the claim, while Stellar itself requires an explicit transaction. The public ledger keeps the conditions even if the provider stops responding.

## Verify the recorded run

Run `node checkout/verify.mjs --demo` to check the [five transactions in the video](media/unspent-full-orbit.md#verify-this-run-on-stellar-testnet). This read-only check needs internet access and no wallet. It verifies the 2 USDC payment, the school’s account closure before expiry and the unsigned 4 USDC refund to the customer after expiry.

Run `node checkout/verify.mjs` to check all receipts, including those from the [run with two Varial wallets](docs/checkout.md#varial-extension-run).

### Separate scripted shutdown guide

The table below covers one run of the scripted demo from `npm run demo`, on December 28, 2026. Unspent uses Stellar's native operations and [multisignature accounts](https://developers.stellar.org/docs/learn/fundamentals/transactions/signatures-multisig). There is no custom contract ID.

| UTC | Operation | Horizon transaction |
|---|---|---|
| 23:04:46 | Set up two required signers and swap for 6 USDC | [888e2515…](https://horizon-testnet.stellar.org/transactions/888e25155a91826e9ada0022c79e04e8d6cf49d97dd53f507109a6188348fe22) |
| 23:04:51 | Fund three balances | [faf9f788…](https://horizon-testnet.stellar.org/transactions/faf9f7886e86628f0d2e6043a550daf247b4626c62132aac1c27ae514d28ab11) |
| 23:04:56 | Both signers release one visit | [261cd8dc…](https://horizon-testnet.stellar.org/transactions/261cd8dc8cf32fe7d6bc2427f199864b06b1170206a9c07811daec8e44980bc8) |
| 23:05:36 | Customer recovers two unused visits | [86eb9170…](https://horizon-testnet.stellar.org/transactions/86eb91707b7d22c614f303667eef3716af10fe42d0c923f2bfc8a04b43577163) |

The customer received **4 USDC**, the full unused amount. The 0.00002 XLM recovery fee is paid separately. The separate demo fee account covers earlier transaction fees. Account setup and ledger reserves also require XLM. The initial authorization rejection can occur before ledger inclusion. The [worker](demo/merchant.mjs) checks the rejection code in each fresh run.

## Checks

| Command | What it checks |
|---|---|
| `npm test` | 53 offline tests of offers, payments, refunds, signers, deadlines and fees |
| `npm run lint` | ESLint and Prettier. [GitHub runs this, the tests, an audit and both builds](.github/workflows/checks.yml) on every push. |
| `node checkout/verify.mjs --demo` | Check the five receipts from the driving school video |
| `node checkout/verify.mjs` | Read-only verification of all 60 receipts, including the five from the video |
| `npm run test:practice` | Walks the demo mode as a visitor. Requires Chrome and `npm run checkout`. About five minutes. |
| `npm run test:refund` | Seventeen live Testnet scenarios, including attacks on the refund and the deposit. About four minutes. |
| `node test/closed-browser.mjs` | A business closes its wallet, a customer’s wallet stops accepting USDC, and an older pass meets a closed wallet. A payment fails, and a deposit’s way back is wasted on purpose. The page gets each person their money. Requires Chrome and `npm run checkout`. |
| `node test/older-browser.mjs` | Finishes a pass from before automatic refunds in the page. Same requirements. |
| `npm run keeper` | Sends every refund that is due, for passes nobody has open. [Its GitHub schedule](.github/workflows/refunds.yml) |
| `npm run test:checkout` | Two disposable signers with simulated extension messages. Requires Chrome and the [two local servers](docs/checkout.md) |
| `npm run build` | Build the React guide |
| `node demo/verify.mjs` | Read-only replay check of signer thresholds, predicates, balance IDs, ledger times, recipient and net recovery against [public run data](docs/run.ndjson) |
| `node demo/check.mjs` | Fresh headless Testnet run with new accounts and hashes. Look for PASS. |

If Friendbot rate-limits requests, wait before a fresh run or use the read-only check. Network delays can consume the short demo window. A Testnet reset or history pruning can remove old receipts. Generate fresh evidence with the headless run in that case. Do not treat a connection failure as a zero balance.

## Who this is for

Anyone prepaying a provider for a series of visits. The same offer covers driving schools, physiotherapy and dental clinics, salons, tutors, music teachers, personal training and home services. Each of these would need its own commercial validation. The service type is written to a public ledger, so clinics use the neutral **Appointments** label and never name a treatment. A documented example of the underlying risk is the [reported loss of more than S$3.97 million after fitness and yoga closures in Singapore](https://www.asiaone.com/singapore/true-fitness-closures-nearly-1600-complaints-4m-prepayment-losses). This evidence establishes the problem. Merchant willingness to accept delayed payment remains untested.

## Boundaries and next steps

This is a hackathon prototype on Stellar Testnet. Packages are priced in Circle’s test USDC, which has no value. The deposit, fees and network reserves are in test XLM, so both people still need a little XLM. Circle can freeze USDC in any wallet, and Unspent can’t prevent that. Stellar [resets Testnet](https://developers.stellar.org/docs/networks) a few times a year, so a package with a long deadline can be wiped before it ends. Automatic means that nobody has to approve the refund. Something still has to send it. If nobody opens the pass and the script doesn’t run, the refund waits, and the customer can claim alone a day after the end date. In demo mode, one person holds both keys in one tab. In the original shutdown demo, the runner holds the disposable customer key and stays online. Both roles are simulated on one machine. The scripted recovery worker expects exactly two matching balances in one page on an isolated account. The separate browser tool supports manual selection. The two-wallet test used isolated browser profiles on one machine. Disputes, independent verification of service delivery, fiat settlement and real-world deployment are outside this build. Either party can withhold approval. A customer still needs signing access, a fee balance and network access.

[Product](docs/product.md) · [Mantine UX specification](docs/interface.md) · [System design and trust boundaries](docs/engineering.md) · [Phased delivery and test gates](docs/delivery.md) · [MIT license](LICENSE)

Built for [Stellar Hacks · Full Orbit](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail).
