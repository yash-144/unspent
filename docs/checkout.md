# Two-party checkout on Stellar Testnet

This local prototype uses two browser profiles, a public offer link and a signed request link. The provider and customer never need to copy a private key into Unspent. Use separate, funded, disposable Testnet accounts. Never use a personal account.

## Practice with one browser tab

To try the flow without an extension, run `npm run checkout`, open [checkout](http://127.0.0.1:4175) and choose **Try it with practice wallets**. Friendbot funds two disposable keys, held in that tab's `sessionStorage`. Switch between **Provider** and **Customer** with the control at the top, or with the **Continue as** buttons. The default window is four minutes. **End practice and discard both keys** clears them.

The transactions are real Testnet operations, but one person holds both keys. It demonstrates the transactions, not independent custody. The two-profile flow below keeps the keys apart. The [README](../README.md#how-to-run) lists each practice step.

## Try a visit

Run `npm ci` once. In separate terminals start `npm run checkout` and `npm run recovery`. Checkout also serves recovery at `/recovery/`. The second server shows that recovery runs on its own. Both profiles need access to the same local machine. Open [checkout](http://127.0.0.1:4175) in each. Choose Testnet in Varial before connecting.

1. **Customer** — choose **Connect Varial**, then **I’m the customer**. Copy the **Wallet address** and send it to the provider.
2. **Provider** — connect and keep **I provide the service** selected. Choose a service, paste the address into **Customer Testnet address** and review **What you set aside**. Choose **Sign offer**, then **Copy offer link**. The default window lasts ten minutes from setup. Use three minutes only for a quick test.
3. **Customer** — open the link, choose **Connect Varial** if asked and verify both addresses under **Addresses and deadline** with the provider. Check the cutoff in UTC there. Choose **Lock 6 XLM** and review the wallet request. Funding closes a minute before recovery.
4. **Provider** — the open page rereads Stellar every ten seconds and shows when funding confirms. At the meeting, before providing service, choose **Request check-in 1**, sign and send the signed visit link. Keep the link private. Make one request at a time.
5. **Customer** — open the request and check the visit. Choose **Leave unpaid** if you are not ready. This closes the request locally. The same link can still be reopened. **Pay 2 XLM now** immediately releases this visit. Only unpaid visits remain recoverable. The provider must see this specific visit marked **Paid** and can check its receipt before starting. If the provider fails to deliver after payment, Unspent cannot reverse it.
6. **Customer** — close checkout. After expiry, open [recovery](http://127.0.0.1:4174), choose **Use Varial** with the same wallet and compare the IDs. Select the two remaining balances, choose **Review claim** and then **Review in Varial**. After confirmation, reload the original offer in either profile to see one paid and two recovered visits.
7. **Provider** — after the cutoff, open the saved offer link and choose **Return provider reserve**. This submits the exact transaction authorized at setup. No fresh signature is needed. If no purchase occurred, also choose **Reclaim unused ticket** after funding closes. These are separate actions. Neither happens automatically.

The tab remembers the connected public address, so a reload does not require connecting again. Each signature rechecks the selected wallet.

## Where the money goes

| Stage | Test XLM committed | Maximum network fee |
| --- | --- | --- |
| Provider setup | 2.501 in the joint account, 1 reserved for the two-claimant ticket, 0.0000001 transferred on ticket claim | 0.0005 |
| Customer funding | 6 across three balances plus 3 in temporary reserves at the tested base reserve | 0.0004 |
| Provider visit request | 2 from the selected balance to the provider on approval | 0.0002 |
| Customer recovery | 4 back to the customer for two unused visits | 0.0002 |
| Expired unused ticket | 0.0000001 back to provider and 1 released from reserve | 0.0001 |
| Account closure | 2.501 back to provider before fee | 0.0001 |

Provider setup requires more temporary XLM than the original prototype. The benefit is an independent route to return it. Keep the provider account open. A missing destination can cause an applied transaction to fail and consume its preauthorization. The app checks that the destination exists before broadcasting, which cannot eliminate a race. A closed account returns a 404 lookup, so the app requires the successful merge receipt to confirm closure. Old version 1 offers are read-only here and cannot gain this authorization retroactively.

## How to check the settlement

The offer link contains the hash of a confirmed setup transaction. The memo identifies the version, service and cutoff. The app reconstructs the transaction and checks the current joint account for two independent signers with equal weight and thresholds of two. Version 2 adds one weight-two [pre-authorized transaction](https://developers.stellar.org/docs/learn/fundamentals/transactions/signatures-multisig). It matches only an account merge to the provider after the cutoff. It cannot authorize early claims. The link identifies accounts, without certifying the business behind them.

The setup transaction has an exclusive maximum ledger M. The joint account starts below sequence M × 2³². Provider-sourced visits leave this sequence untouched. The merge uses that fixed target sequence, a minimum account sequence of 1 and minimum ledger M + 1, so the full transaction is known when the account is created. The setup window is twelve ledgers. If wallet review takes too long, check the receipt before creating a fresh offer. See [Stellar preconditions](https://developers.stellar.org/docs/learn/fundamentals/transactions/operations-and-transactions) and [merge constraints](https://developers.stellar.org/docs/learn/fundamentals/transactions/list-of-operations).

The first operation of funding claims a one-stroop ticket. A second funding transaction cannot claim the same ticket. Claiming the ticket elsewhere invalidates the offer. Setup, funding and visit status come from Horizon history. A missing balance alone never counts as a paid visit. If history is unavailable, check the original transaction receipts. A Testnet reset can erase them.

A request carries a provider-signed transaction in the URL fragment. The customer checks its complete transaction hash against a locally constructed payment using the current provider sequence. Approval adds the customer's signature. A provider transaction can invalidate an outstanding request. Ask for a fresh link if that happens. A local decline is neither a permanent revocation nor a shared dispute. The ledger cannot determine attendance.

## Repeat the automated browser test

With both servers running and Google Chrome installed, run `npm run test:checkout`. Allow several minutes for Friendbot and the ledger cutoff. The script runs two isolated mobile-sized browser contexts. The installed Varial SDK exchanges messages with a test double that signs with two disposable keys. No extension credentials are used. The transactions, signatures, fees and receipts are real Testnet operations. Separately run `npm test` for modified terms, signer changes, altered payees, added operations, expiry and replay checks.

## Attack the ticket on Testnet

`npm run test:ticket` creates three disposable accounts and two offers, then submits real transactions. It takes about three minutes and needs no browser. It checks that

- a stranger cannot claim the ticket before or after funding closes
- the provider cannot claim it early and the customer cannot claim it late
- the named provider can reclaim an unsold ticket once funding closes
- a customer who claims the ticket outside checkout can no longer fund the offer, and the provider can still close the joint account
- the amount reported to the provider equals the amount that arrived, including when someone else pays the network fee

This test found a defect on December 27, 2026. A ticket claimed through a [fee-bump transaction](https://developers.stellar.org/docs/build/guides/transactions/fee-bump-transactions) stopped the offer page from loading, which hid the provider's reserve return. The reader now verifies the inner transaction. Recorded run · [ticket claimed outside checkout](https://horizon-testnet.stellar.org/transactions/b439ba60215fcbf8a790d702f31199ef65b6797efbf41b66ca90477e62a27ec2) · [provider reclaim](https://horizon-testnet.stellar.org/transactions/87161dd6f6f01dc1f26c790de123731ee641ccf46f3e80bed7effa8015f8efd3) · [closure with a sponsored fee](https://horizon-testnet.stellar.org/transactions/bac7dc35e69c6c895ccb7190312209c5596d0b50d5f619fe9d3319c299b61c69)

## Varial extension run

The new film uses real Testnet screens from two isolated Varial 5.55.0 browser profiles. Captures are edited and the waiting period is shortened. All checkout tabs were closed before opening recovery. Run `node checkout/verify.mjs` to verify the signatures and transactions independently of the film. Both profiles ran on the same machine.

[Provider setup](https://horizon-testnet.stellar.org/transactions/28ffd1bf1b52f5521c8df4a3ff10ae9397f7df8c2caf546073fe524e6b4fa32d) · [Customer funding](https://horizon-testnet.stellar.org/transactions/5f1d55346350eb45c41aaebf49a847eecfa57ab8d25f96c928fbf77a54317a00) · [Joint check-in](https://horizon-testnet.stellar.org/transactions/c48d6c06ed1e7b2103cf9ecb9b0c5f75d70990b51046c694a5aa61881a136687) · [Customer recovery](https://horizon-testnet.stellar.org/transactions/0a77c9b5c1b21fe0b67b75a96730b60ffdbee8103cde888ea450310c93e659d8) · [Reserve return](https://horizon-testnet.stellar.org/transactions/431dee587e2784086c15651b3ea2884be85af1635b47c71abfbcc015e22ddaa0)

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

The current verifier checks version 2 receipts. The verifier checks the signers, transaction structure, balance IDs, cutoff and recovery fee. Ledger data proves the signatures and results. The browser observations above document which wallet software was used. Both profiles ran on one machine.
