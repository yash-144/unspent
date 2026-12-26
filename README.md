# Unspent

**Protect what you haven’t used.**

You pay upfront for ten driving lessons, eight physiotherapy sessions or a course of salon visits. After the first one, the business closes. Who gives you the rest back?

Unspent lets customers fund services individually inside one prepaid package. The provider sets the price, the number of visits and the deadline. At check-in, both parties approve one payment. The provider waits for confirmation before starting. A paid visit cannot be reclaimed if the service falls through. After the agreed deadline, the customer can reclaim unused amounts without the provider's signature. Before it, both sides can agree to end the package early and refund what is unused.

**[Try it live](https://unspentstellar.vercel.app)** · no wallet or installation needed · choose **Try it with practice wallets**

[Watch the demo](https://raw.githubusercontent.com/yash-144/unspent/main/media/unspent.mp4) · [Video file](media/unspent.mp4) · [Captions](media/unspent.srt) · [Testnet evidence](#verify-the-recorded-run) · [Implementation plan](docs/delivery.md)

The 71-second film walks through practice mode, then repeats the flow with two real Varial wallets. It is an edited, silent sequence of screen captures.

![Unspent checkout, offering practice wallets or a Varial connection](media/cover.png)

**Try two-party checkout.** Run `npm run checkout` after installation and choose **Try it with practice wallets**. No extension is needed ([steps below](#how-to-run)). The [two-profile walkthrough and receipts](docs/checkout.md) cover the provider offer, customer funding, signed visit request and independent recovery. The automated browser test uses the real SDK and disposable Testnet signers with simulated extension prompts. A separate run passed with two real Varial 5.55.0 extension wallets on Testnet. **[Real two-wallet evidence](docs/checkout.md#varial-extension-run)** · Check every recorded receipt with `node checkout/verify.mjs`.

**Try recovery on its own.** Run `npm run recovery` after installation. It runs without checkout or the booking demo. Open [the recovery page](http://127.0.0.1:4174) and create a practice wallet. You can reclaim one balance at a time. [Instructions and receipts](docs/recovery.md)

**Why offer this to instructors?** The instructor can see that the block is funded and confirm payment before teaching. The learner retains a way to recover unpaid visits after expiry. [Four provider comparisons and a pilot plan](docs/merchant-validation.md) explain the tradeoffs. No commercial adoption is claimed.

## How to run

Use **Node.js 22.12+** with npm (tested locally with Node 26.13.1). Internet access is required for the public Stellar Testnet Horizon service and Friendbot. The practice checkout and automated guide need no environment variables, API keys, wallet installation or real funds. The Varial flow requires two funded Testnet profiles.

Clone and install once.

```sh
git clone https://github.com/yash-144/unspent.git
cd unspent
npm ci
```

The hosted copy at [unspentstellar.vercel.app](https://unspentstellar.vercel.app) runs the same checkout and [recovery page](https://unspentstellar.vercel.app/recovery/) on Stellar Testnet. To run it yourself, start here.

### 1. Practice checkout, no wallet needed

```sh
npm run checkout
```

Open [127.0.0.1:4175](http://127.0.0.1:4175). This one command also serves the recovery page at `/recovery/`.

1. Choose **Try it with practice wallets**. Friendbot funds two disposable accounts, a provider and a customer.
2. As the provider, choose **Sign offer**. The customer address is filled in. The default is three visits at 2 XLM, with recovery after four minutes. Set your own visits and price first if you like, and the amounts below change to match.
3. Choose **Continue as customer**, then **Lock 6 XLM**.
4. Choose **Continue as provider**, **Request check-in 1**, **Continue as customer** and **Pay 2 XLM now**.
5. Stay on the customer side until the countdown ends and the page reads **4 XLM to take back**. Choose **Recover unused visits**, tick both balances, then choose **Review claim** and **Sign with practice wallet**.
6. Choose **Back to your pass**, switch the practice side to **Provider** and choose **Return provider reserve**.

The transactions are real Stellar Testnet transactions. The two keys are held in that tab's `sessionStorage`, so one person controls both sides. This demonstrates the transactions, not independent custody. The [Varial run](docs/checkout.md#varial-extension-run) used separately held keys.

### 2. Scripted shutdown guide

Start it with one command.

```sh
npm run demo
```

Open [127.0.0.1:4173](http://127.0.0.1:4173), select an example and choose **Run the shutdown test**. Allow about one to two minutes. The example changes the service label only. Keep the local runner open. Click **View proof** to inspect receipts. Stop with Ctrl+C after recovery.

The local guide runs a live automated exercise. It creates disposable identities, simulates the signatures of the parties, and submits real transactions to Stellar Testnet. Test XLM has no monetary value. One run is shared across local tabs. Never enter personal credentials.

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

1. A fresh customer funds three [claimable balances](https://developers.stellar.org/docs/build/guides/transactions/claimable-balances) of 2 test XLM each. The demo uses a 45-second cutoff measured from a reference ledger.
2. Stellar rejects a provider-only attempt. Both scripted signers then authorize one atomic claim and payment. The provider receives 2 XLM.
3. The package worker **exits**. The runner starts a separate process with just the disposable customer key as input. It queries Stellar to discover the other two balances and their deadline.
4. Once the ledger reaches the cutoff, the new process signs for the customer alone, recovers 4 XLM before fees and checks the customer's balance change.

Closure does not unlock funds. The agreed deadline does. The demo automates submission of the claim, while Stellar itself requires an explicit transaction. The public ledger keeps the conditions even if the provider stops responding.

## Verify the recorded run

The film shows the default three-visit package and an earlier homepage. It combines screen captures of two Testnet runs, one with practice wallets and one with [two Varial wallets](docs/checkout.md#varial-extension-run), with waiting time shortened. Run `node checkout/verify.mjs` to check 18 receipts from both, an earlier Varial run and an offer nobody bought. The table below covers the separate automated shutdown guide. Unspent uses Stellar's native operations and [multisignature accounts](https://developers.stellar.org/docs/learn/fundamentals/transactions/signatures-multisig). There is no custom contract ID.

| UTC | Operation | Horizon transaction |
|---|---|---|
| 13:50:40 | Set up two required signers | [61776d01…](https://horizon-testnet.stellar.org/transactions/61776d015a8c93f275518966f86af6b64344910ec9abb5d421918c6b30a5ff3c) |
| 13:50:45 | Fund three balances | [0be85349…](https://horizon-testnet.stellar.org/transactions/0be853493e1580e7fcf510d146fb3060c3e56662e54b882efc283051b1be69a6) |
| 13:50:50 | Both signers release one visit | [15b87d6c…](https://horizon-testnet.stellar.org/transactions/15b87d6ceeaee64b43e6a2261d406275d468fb15714dd17c686ae42128c514bf) |
| 13:51:30 | Customer recovers two unused visits | [3f405793…](https://horizon-testnet.stellar.org/transactions/3f4057930799e55c775fc51a8c1273ec5ca3cfa1ae54de277b643a67e97a4b41) |

The customer received **3.99998 XLM** after a 0.00002 XLM recovery fee. The separate demo fee account covers earlier transaction fees. Account setup and ledger reserves also require XLM. The initial authorization rejection can occur before ledger inclusion. The [worker](demo/merchant.mjs) checks the rejection code in each fresh run.

| Command | What it checks |
|---|---|
| `npm test` | Offline signer, offer, payment, deadline, reserve and recovery tests |
| `node checkout/verify.mjs` | Read-only verification of 18 receipts from the film, the earlier Varial run and an unused offer |
| `npm run test:practice` | Walks the practice checkout as a visitor. Requires Chrome and `npm run checkout`. About five minutes. |
| `npm run test:ending` | Live Testnet check of refunds both sides agree to, and of a deposit return that failed. About three minutes. |
| `npm run test:customers` | Live Testnet check of three customers with open requests at once. About three minutes. |
| `npm run test:package` | Live Testnet checks of a 30-day package and a 20-visit package. About two minutes. |
| `npm run test:ticket` | Live Testnet [attack tests on the one-use ticket](docs/checkout.md#attack-the-ticket-on-testnet) |
| `npm run test:checkout` | Two disposable signers with simulated extension messages. Requires Chrome and the [two local servers](docs/checkout.md) |
| `npm run build` | Build the React guide |
| `node demo/verify.mjs` | Read-only replay check of signer thresholds, predicates, balance IDs, ledger times, recipient and net recovery against [public run data](docs/run.ndjson) |
| `node demo/check.mjs` | Fresh headless Testnet run with new accounts and hashes. Look for PASS. |

If Friendbot rate-limits requests, wait before a fresh run or use the read-only check. Network delays can consume the short demo window. A Testnet reset or history pruning can remove old receipts. Generate fresh evidence with the headless run in that case. Do not treat a connection failure as a zero balance.

## Who this is for

Anyone prepaying a provider for a series of visits. The same offer covers driving schools, physiotherapy and dental clinics, salons, tutors, music teachers, personal training and home services. Each of these would need its own commercial validation. The service type is written to a public ledger, so clinics use the neutral **Appointments** label and never name a treatment. A documented example of the underlying risk is the [reported loss of more than S$3.97 million after fitness and yoga closures in Singapore](https://www.asiaone.com/singapore/true-fitness-closures-nearly-1600-complaints-4m-prepayment-losses). This evidence establishes the problem. Merchant willingness to accept delayed payment remains untested.

## Boundaries and next steps

This is a hackathon prototype on Stellar Testnet. Packages are priced in test XLM only. Stellar [resets Testnet](https://developers.stellar.org/docs/networks) a few times a year, so a package with a long deadline can be wiped before it ends. An unsold offer keeps the provider’s 2.505 XLM deposit locked until its deadline. In practice checkout, one person holds both keys in one tab. In the original shutdown demo, the runner holds the disposable customer key and stays online. Both roles are simulated on one machine. The scripted recovery worker expects exactly two matching balances in one page on an isolated account. The separate browser tool supports manual selection. The two-wallet test used isolated browser profiles on one machine. Disputes, independent verification of service delivery, fiat settlement and real-world deployment are outside this build. Either party can withhold approval. A customer still needs signing access, a fee balance and network access.

[Product](docs/product.md) · [Mantine UX specification](docs/interface.md) · [System design and trust boundaries](docs/engineering.md) · [Phased delivery and test gates](docs/delivery.md) · [MIT license](LICENSE)

Built for [Stellar Hacks · Full Orbit](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail).
