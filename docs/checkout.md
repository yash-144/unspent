# Two-party checkout on Stellar Testnet

This local prototype uses two browser profiles, a public offer link and a signed request link. The provider and customer never need to copy a private key into Unspent. Use separate, funded, disposable Testnet accounts. Never use a personal account.

## Demo mode in one browser tab

[Watch the 1:58 demo](../media/unspent-demo.mp4) or [follow the chapter guide and check its five receipts](../media/unspent-full-orbit.md). The school closes after one paid visit. When the pass expires, the customer gets 4 USDC back.

To try the flow without an extension, run `npm run checkout`, open [checkout](http://127.0.0.1:4175) and choose **Try the demo**. Friendbot funds two disposable keys, held in that tab's `sessionStorage`. Switch between **Business** and **Customer** with the control at the top, or with the **Continue as** buttons. The default window is four minutes. **Leave the demo** clears them.

The transactions are real Testnet operations, but one person holds both keys. It demonstrates the transactions, not independent custody. The two-profile flow below keeps the keys apart. The [README](../README.md#how-to-run) lists each demo step.

## Try a visit

Run `npm ci` once. In separate terminals start `npm run checkout` and `npm run recovery`. Checkout also serves recovery at `/recovery/`. The second server shows that recovery runs on its own. Both profiles need access to the same local machine. Open [checkout](http://127.0.0.1:4175) in each. Choose Testnet in Varial before connecting.

1. **Customer** — choose **Connect Varial**, then **I’m the customer**. Copy the **Wallet address** and send it to the provider.
2. **Provider** — connect and keep **I’m the business** selected. Choose a service, paste the address into **Customer’s wallet address** and review **What it costs you**. Choose **Create offer**, then **Copy offer link**. Set the visits, price and time until recovery opens. The default is 30 days. Choose ten minutes to follow this walkthrough to the end.
3. **Customer** — open the link, choose **Connect Varial** if asked and verify both addresses under **Addresses and dates** with the provider. Check the cutoff in UTC there. If the wallet has no test USDC, choose **Get 6 test USDC** first. It swaps test XLM on Stellar’s own exchange. Then choose **Lock 6 USDC** and review the wallet request. The button shows your package total. The page states when the offer closes.
4. **Provider** — the open page rereads Stellar every ten seconds and shows when funding confirms. At the meeting, before providing service, choose **Ask for payment for visit 1**, sign and send the signed visit link. Keep the link private. Make one request at a time.
5. **Customer** — open the request and check the visit. Choose **Not yet** if you are not ready. This closes the request locally. The same link can still be reopened. **Pay 2 USDC now** immediately releases this visit. Only unpaid visits remain recoverable. The provider must see this specific visit marked **Paid** and can check its receipt before starting. If the provider fails to deliver after payment, Unspent cannot reverse it.
6. **Either side** — leave the pass open past the end date, or run `npm run keeper`. The unused visits go back to the customer, then the deposit goes back to the provider. Nobody signs either transaction. To test the fallback instead, close every pass page. One minute after the end date of a quick test, or a day after a longer one, open [recovery](http://127.0.0.1:4174) with the customer's wallet and choose **Take it back**.

The tab remembers the connected public address, so a reload does not require connecting again. Each signature rechecks the selected wallet.

## Package terms

The provider chooses these when creating an offer.

| Term | Range |
| --- | --- |
| Visits | 1 to 20 |
| Price per visit | 0.10 to 9999.99 test USDC |
| End date after | 1 to 180 days, or 3, 4 or 10 minutes for a quick test |
| Offer open for funding | Up to 24 hours, or half the deadline if that is shorter. Quick tests close a minute before recovery. |

The offer transaction records them in its public memo. `U7/0/1801000000/10/40.50` means format 7, driving lessons, the deadline in Unix time, ten visits at 40.50 USDC. The page rebuilds the entire offer from those terms and compares hashes, so a changed price, count or date is rejected before anyone signs. The ledger then holds one balance per visit, each with that price and deadline.

- USDC is [Circle’s test token](https://developers.circle.com/stablecoins/usdc-contract-addresses), issued by `GBBD47IF…LLFLA5`. The page checks the issuer, so another token called USDC is refused.
- The customer also needs 1 XLM of network reserve per visit. A ten-visit pass at 40.50 USDC needs 405 USDC and 10 XLM, and the XLM comes back as visits are paid or refunded. The customer pays no network fee, because the deposit covers it.
- Making an offer also sets the provider’s wallet to accept USDC, which reserves 0.5 XLM.
- An unsold offer returns the deposit as soon as it closes, at most a day after it was made. A pass with every visit paid returns it at once.
- The browser that created an offer lists it on the home page. Only public terms are stored. Clearing site data removes the list, so save the link too.
- Stellar resets Testnet two to four times a year. A long package can disappear with it.

## The automatic refund

Every transaction of a pass is issued by its joint account. The sequence numbers are fixed in advance, so the exact purchase, release and refund are known when the offer is made. The offer adds their hashes to the account as [pre-authorized transactions](https://developers.stellar.org/docs/learn/fundamentals/transactions/signatures-multisig).

| Transaction | When it can run | Who signs | What it does |
| --- | --- | --- | --- |
| Offer | Now | Provider and the joint key, which is then disabled | Creates the joint account and authorizes the purchase, the release and the full refund |
| Purchase | Until the offer closes | Customer | Creates one balance per visit, cancels the release and authorizes the deposit return |
| Release | After the offer closes, if nobody bought | Nobody | Returns the deposit |
| Visit | Before the end date | Provider and customer | Pays one visit, cancels the current refund and authorizes a smaller one |
| Refund | From the end date | Nobody | Returns unused visits to the customer. Nothing in it involves the provider |
| Deposit return | After the refund was sent, or at once when every visit is paid | Nobody | Returns the deposit to the provider |
| Deposit reclaim | Only if the automatic deposit return was used up without paying | Provider | Returns the deposit to the provider |
| Early ending | Before the end date | Provider and customer | Both, sooner, in one transaction |

**Why it can be known in advance.** A balance ID depends on the account, sequence number and position of the operation that creates it. The purchase is issued by the joint account at a fixed sequence, so all the IDs exist on paper before the customer pays. The joint account is created before ledger M, so it starts at or below sequence M × 2³². The purchase uses the number after that, which we call N. It is one higher because Stellar refuses a number equal to ledger × 2³² while that ledger is open. The release uses N + 1. Buying removes its authorization, so only one of them can ever take effect, and a purchase that fails leaves the release working. Visits use the numbers after N. The refund uses N + 1000 with a [minimum sequence precondition](https://developers.stellar.org/docs/learn/fundamentals/transactions/operations-and-transactions), so it runs from wherever the pass stopped, and never before the purchase.

**What it cannot do.** Its amounts and destinations are fixed by its hash. Changing any byte makes it a different transaction that nothing authorized. Visits stop one second before the refund can start.

**Refund first, deposit second.** The deposit return uses N + 1001 and has no minimum sequence, so Stellar accepts it only straight after N + 1000, which belongs to the refund. The provider can’t get the deposit out first, and a provider who has deleted their account holds up nothing but their own deposit. If they open the account again, the deposit still arrives by itself.

**Nobody can trap the deposit.** While the provider has no account, a stranger can send the deposit return so that it fails and is used up. A third authorization covers that. It uses N + 1002, becomes valid only after the refund was tried, and [requires the provider’s signature](https://developers.stellar.org/docs/learn/fundamentals/transactions/operations-and-transactions) as an extra signer. So a stranger can’t waste it, and the provider needs nobody’s help. The page shows them a **Take back my deposit** button. The same path works for an offer nobody bought.

**USDC only passes through.** An account can’t be closed while it holds a token. If the joint account were open to USDC all the time, a stranger could send it 0.0000001 USDC and lock the deposit in. So every step opens the account to USDC, uses it and closes it again inside one transaction. Between transactions Stellar refuses any USDC sent there.

**Who sends it.** Any open pass page, without a wallet. [The keeper](../checkout/keeper.mjs) covers passes nobody has open. Each offer sends one stroop to a [registry address](../checkout/registry.mjs) derived from a hash, so nobody holds its key, and the keeper reads the offers from there. GitHub is set to run it four times an hour. [The run history](https://github.com/yash-144/unspent/actions/workflows/refunds.yml) shows which runs the schedule started and which were started by hand. GitHub can delay or skip runs, so treat it as a convenience. If it never runs, nothing is lost. Anyone can still send the refund, and the customer can claim alone a day after the end date.

**What happens if it fails.** A pre-authorized transaction works once, even when it fails. The refund can only fail if the customer’s own wallet can’t take it, because it was closed or stopped accepting USDC. The page and the keeper check that first and wait, and the page offers the customer a button to accept USDC again. If a stranger sends it anyway, or a day passes, the customer claims alone. The failed attempt has used its sequence number, so the deposit return becomes valid. The provider never needs the customer’s signature for it.

### Attacks tried on Testnet

`npm run test:refund` runs seventeen scenarios in about four minutes, with real transactions and disposable accounts.

- Stellar refused the refund before the end date, a visit signed by only the provider, and a purchase after the offer closed.
- After a visit was paid, the earlier refund for the full amount was refused.
- The deposit return was refused while the refund had not been sent.
- **A provider deleted their account before the end date and the refund still arrived, on time and unsigned.** Later they opened the account again and the deposit followed · [offer](https://horizon-testnet.stellar.org/transactions/dd649687e669cd1efcd80cfec8ef6e8e20e194537192504c60cec3355d982e38) · [account deleted](https://horizon-testnet.stellar.org/transactions/c54dfd3c69518512a621f3950d0a4a6c4e60ea428d360b2495ecbab214c34938) · [refund](https://horizon-testnet.stellar.org/transactions/1f98148d2d9a61d40ba847cc61acfd6d174c2e7d5f4ade78c875e1eb0d1be4f6) · [deposit](https://horizon-testnet.stellar.org/transactions/f46737f17ae80caeab0a2489400f904eeced93153b15ca064c3370004fd0f170)
- A stranger’s USDC payment to the joint account was refused.
- A customer without USDC sent the purchase anyway and it failed on the ledger. The offer closed and the deposit [came back by itself](https://horizon-testnet.stellar.org/transactions/67ec55f61ea0757319c45ed398517d3c9444bcee9d556c0dc7dfe5c14c6f0875).
- Four customers bought in the four ledgers around M, where format 6 failed. All four purchases went through.
- A provider deleted their account, and a stranger sent the deposit return so that it failed. The stranger could not use the provider’s way out. The provider [could, alone](https://horizon-testnet.stellar.org/transactions/84f3388fc48134a38a9efb45c0a479f26e60b23d71c4e8b955b6834a83433adc). The same worked for [an offer nobody bought](https://horizon-testnet.stellar.org/transactions/f1f6741cd8e0c250d962f80d9146e4a35327d84df1e0de3be70a1232f4c7e408).
- A customer’s wallet stopped accepting USDC. The refund waited and went out once it was turned back on.
- A customer claimed alone, from a wallet that had removed USDC. The deposit [came back without their signature](https://horizon-testnet.stellar.org/transactions/3822ace69595ec80c75c74b70915fed6204910c0f709e73cbbeeeaa9f015ee5d).
- A pass was settled by the keeper with no signature. The customer received exactly two visits in USDC and their reserves, with no fee · [offer](https://horizon-testnet.stellar.org/transactions/0a1f744eb027fb801208119e1c3b1e70015ad7c20fabcb8832607c41a6e9d242) · [purchase](https://horizon-testnet.stellar.org/transactions/79c79b59bbca0267bdea509354289019cd53e1ca4cb9307d88890470279b1d90) · [visit](https://horizon-testnet.stellar.org/transactions/c3513f2becc1154f51e8b9434d62c2301e18deeadd1706fd641641bbb39bb09e) · [refund](https://horizon-testnet.stellar.org/transactions/3a3acdea511d72a050b98c7f656596f7fe1a9a0916cf856e43bbc444581d8c71)
- An earlier sweep, in format 5, found a pass that a test had crashed and abandoned, and [refunded it too](https://horizon-testnet.stellar.org/transactions/d4f45b3c312abe88da9d52a528ad6773212e0fcfaa7f581a043da59a97f19539).
- Nineteen unused visits were refunded in one transaction · [refund](https://horizon-testnet.stellar.org/transactions/7460f1fa89f0011e852b378ef189e752289cc90999ced828c127bd39157c3a05)
- Three customers held a request each while the provider made another payment. All three links still worked, in reverse order.

These runs used end dates under two minutes. Two passes with a full day to run were started on December 27, 2026, with one visit paid on each and their keys thrown away. Both end at 07:15:50 UTC on December 28, and only the schedule or a visitor can send their refunds. Open them to see what happened · [business still there](https://unspentstellar.vercel.app/#c2f857fb2bbca0bdec8cd710c735ab4ce336e1f6151d23d646a4a83c4aecfeed) · [business deleted](https://unspentstellar.vercel.app/#34591b7cc5d131bbe7ad3ddf65c95da88d0235e10611a421d2aa954c9d2aa295). A refund after a month or more has not been observed.

## Where the money goes

Amounts below are for the default package of three visits at 2 USDC.

| Stage | What moves | Paid by |
| --- | --- | --- |
| Offer | 4.10 XLM deposit in the joint account, 0.0000001 XLM to the registry, up to 0.001 XLM in fees | Provider |
| Purchase | 6 USDC across three balances, plus 3 XLM in temporary reserves | Customer |
| Visit | 2 USDC from the next balance to the provider | Customer |
| Refund | 4 USDC back to the customer, with their reserves | |
| Deposit | 4.10 XLM back to the provider, less the fees of the whole pass, under 0.02 | |

The deposit is higher than in earlier formats because each authorization reserves 0.5 XLM while it waits. All of it comes back.

## How to check the settlement

The offer link contains the hash of a confirmed transaction. The page rebuilds that whole transaction from its public memo and compares hashes. It then checks that the joint account has exactly the two people as signers with equal weight, thresholds of two, the ways the deposit can return, and the one refund that matches the visits paid so far. The link identifies accounts, without certifying the business behind them.

The state of a pass is the list of confirmed transactions its joint account issued. A missing balance alone never counts as a paid visit. A Testnet reset can erase the history.

A request carries a provider-signed transaction in the URL fragment, written so that apps which re-encode links do not break it. The customer compares it with the only valid next visit, built locally, and approval adds the customer's signature. Visits are paid in order. The joint account belongs to one pass and neither side can use it alone, so a provider’s other customers leave the request valid. Paying one visit voids any other open request on the same pass. A local decline is neither a permanent revocation nor a shared dispute. The ledger cannot determine attendance.

If Stellar does not answer after a step is sent, the page remembers the transaction across a reload and holds new steps until it is confirmed or dropped.

## Repeat the automated browser test

With both servers running and Google Chrome installed, run `npm run test:checkout`. Allow five minutes. The customer starts with no USDC and swaps for it on the page. The test then closes every pass page, so nobody sends the refund and the customer has to use the fallback. The provider’s page afterwards returns the deposit without asking the customer. The script runs two isolated mobile-sized browser contexts. The installed Varial SDK exchanges messages with a test double that signs with two disposable keys. No extension credentials are used. The transactions, signatures, fees and receipts are real Testnet operations. Separately run `npm test` for modified terms, signer changes, altered payees, added operations, expiry and replay checks.

## End a pass early

Either side can choose **Ask for … back** or **Offer to refund …** on an open pass, sign and send the link. The other side opens it and chooses **Agree and refund …** or **Keep the pass**. Nothing moves until the second signature.

The agreement is one transaction. It claims every unpaid visit, pays that total to the customer and returns the remaining deposit to the provider by closing the joint account. If any part fails, none of it happens. Visits already paid stay paid. Paying another visit first cancels the proposal, because both use the joint account's next sequence number. If every visit is already paid, the deposit returns without asking anyone.

This needs both people. If the provider has disappeared, the refund still arrives after the end date. A new offer cannot be ended for its first two minutes, or one minute in the demo.

`npm run test:refund` checks this on Testnet, including a proposal that a later payment made void · [offer ended by agreement](https://horizon-testnet.stellar.org/transactions/452abb85e647c08e51099ba3b7f9b405ea61b9a024bbe09574471371bb03e9bc)

## Earlier offer formats

Format 6 was the first in USDC and was used on December 27, 2026 UTC. A review found two faults in its purchase. Stellar refused it for about ten seconds around ledger M, and a purchase that failed on the ledger left the deposit locked until both people signed. Format 7 fixes both. Format 6 passes work in full, and the two one-day passes above are among them. [Recorded offers](../test/recorded.mjs) in formats 5 and 6 are rebuilt exactly in the offline tests.

Format 5 had the first automatic refund and was used for a few hours on December 26 and 27, 2026 UTC. It is priced in XLM, and the refund and the deposit are one transaction. That was its weakness. If either wallet was closed, the refund could not be sent and the customer had to claim alone a day later. Format 5 passes still work in full under their own rules, and [test/format5.test.mjs](../test/format5.test.mjs) keeps them unchanged.

Formats 1 to 4 came before that. Passes from formats 2 to 4 can still be used to the end. Visits are paid as before, and format 4 passes can end early by agreement. They have no automatic refund, because that has to be approved when the offer is made. After the end date the customer takes back what is left on the [recovery page](recovery.md), and any open pass page returns the provider's deposit of about 2.5 XLM. An old offer nobody bought can no longer be bought, and the provider can take back both the deposit and the 1 XLM it held. Format 1 is read-only. [Their rules](../checkout/legacy.mjs) are kept so that recorded receipts can still be verified, including the runs below. `node test/older-browser.mjs` finishes one in the page, and `npm run test:refund older` does the same without a browser.

## Varial extension run

On December 27, 2026 UTC the current format ran with two Varial 5.55.0 wallets, each in its own browser profile with its own key. A person created and unlocked both. A script drove the pages and approved the Testnet prompts. Both profiles ran on one machine, against a local copy of the published build.

1. The provider signed an offer of three visits at 2 USDC and the customer signed the purchase.
2. The customer cancelled the first payment in Varial and the visit stayed unpaid. They approved it on the second attempt.
3. Nobody touched that pass again. After the end date the open page sent the refund and then the deposit, with no Varial prompt and no signature. The customer got 4 USDC and the provider 4.09983 XLM of the 4.10 XLM deposit.
4. On a second pass of ten visits at 40.50 USDC, one was paid. The provider then offered to refund the rest and the customer agreed, both in Varial. 364.5 USDC went back.

Automatic refund · [offer](https://horizon-testnet.stellar.org/transactions/b75799b302d35e36ccec31c6d4dab6717901a6aa897e7fbc385eb625da9d05cc) · [purchase](https://horizon-testnet.stellar.org/transactions/3414a0dd7e362cef40d4af75181780b4e78c3333bd2d3a817066775f619ba3c1) · [visit](https://horizon-testnet.stellar.org/transactions/d12312b303353b8139833cdf2c5cd423a7996cb155ce894709a53b695b0c30d4) · [refund nobody signed](https://horizon-testnet.stellar.org/transactions/23527495b32f0f292576b28a39137a49e955cc3169e82c7c0e6c5531ce5cb749) · [deposit nobody signed](https://horizon-testnet.stellar.org/transactions/0611de9e83cedcd01c2d225169b8f8f19d07b8b89a1c6306f19a2bab91c60f8c)

Agreed ending · [offer](https://horizon-testnet.stellar.org/transactions/da907f7321abca3f3a7809e79d5ac4f9862d064c37f460cd492786fd69b03d8f) · [purchase](https://horizon-testnet.stellar.org/transactions/f93f5e574f227676a02af0e34e399cdf4c30ec06a84a25164eed6660b337c215) · [visit](https://horizon-testnet.stellar.org/transactions/b46ce0817d1eff71d066816f2da5f468896e8d4225d6bf7e74d672825ae11aaf) · [refund both signed](https://horizon-testnet.stellar.org/transactions/f93bb36193ff2d4505fbd91483620360e553bccc1f940aa083636e2ed8a1c55d)

### Format 6, the first in USDC

On December 27, 2026 UTC format 6 ran with two Varial 5.55.0 wallets, each in its own browser profile with its own key. A person created and unlocked both. A script drove the pages and approved the Testnet prompts. Both profiles ran on one machine, against a local copy of the published build.

1. The provider signed an offer of three visits. The same signature set their wallet to accept USDC.
2. The customer's wallet had never held USDC. They swapped test XLM for 6 USDC on the page, then signed the purchase.
3. The customer cancelled the first payment in Varial and the visit stayed unpaid. They approved it on the second attempt.
4. Nobody touched that pass again. After the end date the open page sent the refund and then the deposit, with no Varial prompt and no signature. The customer got 4 USDC and the provider 3.59983 XLM of the deposit.
5. On a second pass of ten visits at 40.50 USDC, one was paid. The provider then offered to refund the rest and the customer agreed, both in Varial. 364.5 USDC went back.

Automatic refund · [offer](https://horizon-testnet.stellar.org/transactions/751cd16bcb27a214f9dc2640f1e73d0569133b96dee5629a72988cf982b95974) · [purchase](https://horizon-testnet.stellar.org/transactions/866410854c7c642788a16c9380c1f5de7185400d293dd6eb9680ea42c82495d1) · [visit](https://horizon-testnet.stellar.org/transactions/cb8a14af79b45c21c9b5d66b8a30692b478d563f4d396aceea008c35e2b63038) · [refund nobody signed](https://horizon-testnet.stellar.org/transactions/fac93feaa5383190aa0a857561e9bd4538a884440672012e07f817a497655289) · [deposit nobody signed](https://horizon-testnet.stellar.org/transactions/2eac8065a733216c209bb1581dc4ea083feac2db1aa10e11eb65d98f78e1d20c)

Agreed ending · [offer](https://horizon-testnet.stellar.org/transactions/af72ee838eebe50e662c8b2eeeaa61b7d5c240f8f0ecd12657ababfd9ea92796) · [purchase](https://horizon-testnet.stellar.org/transactions/ae8804e4c77c798e9d840a0851568eaced24875b60a979bf1f35f2095b80abb8) · [visit](https://horizon-testnet.stellar.org/transactions/d39052f135d45f55c997118e6cf970261d06e41711375cd08bd09b116b548b4c) · [refund both signed](https://horizon-testnet.stellar.org/transactions/08076bff0602b23bded41d2e9d5089cc29040e20943c2661363c69854e71ac19)

### Previous format, priced in XLM

On December 26, 2026 UTC format 5 ran with two Varial 5.55.0 wallets, each in its own browser profile with its own key. A person created and unlocked both. A script drove the pages and approved the Testnet prompts. Both profiles ran on one machine, against a local copy of the published build.

1. The provider signed an offer of three visits and the customer signed the purchase.
2. The customer cancelled the first payment in Varial and the visit stayed unpaid. They approved it on the second attempt.
3. Nobody touched that pass again. After the end date the open page sent the refund, with no Varial prompt and no signature. The customer got 4 XLM and the provider 3.50988 XLM of the deposit.
4. On a second pass of ten visits at 40.50 XLM, one was paid. The provider then offered to refund the rest and the customer agreed, both in Varial. 364.5 XLM went back.

Automatic refund · [offer](https://horizon-testnet.stellar.org/transactions/ebe4a8f8f65f7b8f2fffe17217046bc3ffdd7c32238dff438f32390f3e75bfee) · [purchase](https://horizon-testnet.stellar.org/transactions/6b953221f3f90c329f35cb8f13f34f3da9a78d63bbff2b9953b36f861357eb7c) · [visit](https://horizon-testnet.stellar.org/transactions/cf0b6b31ee6bbae4c562c60ba9bb3720e3d057282dfcbb0134ad3543eba507e1) · [refund nobody signed](https://horizon-testnet.stellar.org/transactions/222aaf5d7e76b5a873343ec3bc4350cb1279adc3e85fdca1b07c34762c3b873c)

Agreed ending · [offer](https://horizon-testnet.stellar.org/transactions/7e615ed893d2e01db146a07c21d1a45f328a8c4283b742b083ca9394a082fe28) · [purchase](https://horizon-testnet.stellar.org/transactions/718097513b845d3e732d8ae5073d3ef6aac3f066fe1b3ae038d1b086c78b53f2) · [visit](https://horizon-testnet.stellar.org/transactions/958e799bd1d48e2e28cb4faca61b3677674428d770affc0fc47d2db1a620acf1) · [refund both signed](https://horizon-testnet.stellar.org/transactions/0e60846dc536f30e8a75e61cab9310673456a15ca674bf565bca64d534b71997)

### Earlier run, with recovery by hand

On December 26, 2026 UTC an earlier checkout, using offer format 2, ran with two Varial 5.55.0 wallets, each in its own browser profile with its own key. A person created both wallets. A script then drove the pages and approved the Testnet prompts. Both profiles ran on one machine.

1. The provider signed the offer and the customer locked 6 XLM.
2. The customer opened the check-in request and pressed cancel in Varial. The visit stayed unpaid. They approved it on the second attempt.
3. Every checkout tab was closed and the checkout server was stopped. A request to it failed before and after recovery.
4. The customer opened the standalone recovery page on another port, waited for the deadline and claimed both remaining visits alone. 3.99998 XLM came back.
5. The provider reopened the offer in a new tab and returned 2.50099 XLM of the deposit.

[Provider setup](https://horizon-testnet.stellar.org/transactions/af072c00fdc9adcd536be67af0da4f56f9aaea6260fd0e9b174aef6712667d83) · [Customer funding](https://horizon-testnet.stellar.org/transactions/3e90b1d1cd6ada1daab895da98383490e75da0eb04a1fa1c8301a7f3f8ecba42) · [Joint check-in](https://horizon-testnet.stellar.org/transactions/67ba02f2744632c80d8c90b35bca712709aced760baffdd6fc9e2174e8605293) · [Customer recovery](https://horizon-testnet.stellar.org/transactions/bbbda73c7be1af229e2a3762ef22a174f704c88dfcedfe01e11269ce067901a2) · [Reserve return](https://horizon-testnet.stellar.org/transactions/2aa868c068b70be0072e0cf326e9aedb4b99b0b532c5c1ad3246f057907ea069)

Step 5 exposed a defect. After the deadline, a provider who had closed their tab was not offered a wallet connection, so the return button never appeared. The page has offered it since. The provider's receipt above was made with the fix.

The [archived XLM film](../media/unspent.mp4) also shows a [demo run](#demo-mode-in-one-browser-tab), where one tab held both keys.

[Provider setup](https://horizon-testnet.stellar.org/transactions/aa55bccc24158b429af9787dfeaeba156bcb8ebdcf0b7cb7cb42eace06e25902) · [Customer funding](https://horizon-testnet.stellar.org/transactions/be8dbaf899087f7fe69acfdddb4400f39a469b2b0f5e2f69b5059249cc326b6d) · [Joint check-in](https://horizon-testnet.stellar.org/transactions/629d948fba140d90df6daa6a52c969d069fc794ab0ea25211ec56e67d249ad52) · [Customer recovery](https://horizon-testnet.stellar.org/transactions/f570242862394cafe999dedd0617ae72920da04c700adaa56f1eb265ae364a8d) · [Reserve return](https://horizon-testnet.stellar.org/transactions/d2e89a0fc9a1b4d3abf6bb458279e7ea7e87142f791c4ffd8c7ab1171b393735)

An [earlier Varial run](https://horizon-testnet.stellar.org/transactions/28ffd1bf1b52f5521c8df4a3ff10ae9397f7df8c2caf546073fe524e6b4fa32d) used the previous design. `node checkout/verify.mjs` checks the signatures and results of all of these. The ledger shows which keys signed, not which software held them.

A separate, never-purchased offer shows [setup](https://horizon-testnet.stellar.org/transactions/d030c8c369c60a13cc28148a70735415be54d133541d496cc8e2fd4b8f8732da), [provider ticket reclaim](https://horizon-testnet.stellar.org/transactions/9b84061528b9d53ed22f42e53e3de1890598c3862ab21470a653a2afd069b14b) and [closure](https://horizon-testnet.stellar.org/transactions/0cacbf2699607995b258531a46a60bdd5f7f0ac361f7ae3d3e800c91101476e5). The provider spent 0.00007 test XLM in fees across those operations. No customer signature was needed.

## Archived version 1 evidence

These earlier runs used approval after delivery. Only new offers support check-in and account closure.

### Automated run with simulated extension prompts

The two mobile-sized contexts recorded the following Testnet transactions. These links can expire with Testnet history.

| Step | Public evidence |
| --- | --- |
| Create the two-signature account and ticket | [Provider setup](https://horizon-testnet.stellar.org/transactions/5487e5cede22fc9853f7faf93a7b58157a918db00b3c18ebec1d134078e0ef03) |
| Consume the ticket and reserve three visits | [Customer funding](https://horizon-testnet.stellar.org/transactions/0116d83ab06ed612de823db4af08929e1eca4414f9f4a66b8c4e1ca6f3785523) |
| Decline locally, reopen and approve the first visit | [Joint payment of 2 XLM](https://horizon-testnet.stellar.org/transactions/5c6dacb1b8a50bcd1a88c00956238a822e01cab28f3d0f5f4f6942c65fc73ac0) |
| Recover the two remaining visits after expiry | [Customer claim of 3.99998 XLM after fees](https://horizon-testnet.stellar.org/transactions/19efb4a7351fd55f4698529913fcb05d94db93f76e4ac3ac58bdbbdd58f07ae5) |

Both pages rejected a simulated wrong-network response. The actual Varial 5.55.0 extension opened from checkout and cancellation returned control to the app. The separate run below used the extension itself.

### Original Varial extension run

Two isolated Chrome for Testing profiles used Varial 5.55.0 with newly created wallets set to Test Net. Each account received disposable funds from Friendbot. The extension displayed the transaction prompts. The app never received either wallet's secret key.

1. The provider signed [setup](https://horizon-testnet.stellar.org/transactions/6e29863c5c2ee061cde5dc896c5733b08cee69fad842c631efdb1df10b6badd9) and shared the offer.
2. The customer signed [funding](https://horizon-testnet.stellar.org/transactions/99c7033433edf8fcba9ed2366fa44c05a214526c73a5417d5b1e42084f0dde73) in the second profile.
3. The provider requested one visit. The customer approved [the same transaction](https://horizon-testnet.stellar.org/transactions/af7170fd41cd5d51fcaa7820d3a80617ac59b19541f650da30008346c895a2d1). Both profiles showed the paid visit.
4. All checkout tabs closed. The customer connected to the standalone recovery page. It found the two remaining balances locked until 18:31:20 UTC on December 26, 2026.
5. The customer cancelled the first Varial confirmation at eligibility. Refresh showed both balances available. A second review and signature produced the [customer-only recovery](https://horizon-testnet.stellar.org/transactions/f8c7b16465dc0530f822cb3f5d88d81900ccd0fb1f43225047753c1be531ff8e) at 18:31:55 UTC. The customer received 3.99998 test XLM after a 0.00002 XLM fee.
6. Refresh found no remaining claims. Reopening the original offer in the provider profile showed one paid visit and two recovered visits.

The current verifier checks version 2 receipts. It checks the signers, transaction structure, balance IDs, cutoff and recovery fee. Ledger data proves the signatures and results. The browser observations above document which wallet software was used. Both profiles ran on one machine.
