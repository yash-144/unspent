# Two-party checkout on Stellar Testnet

This local prototype uses two browser profiles, a public offer link and a signed request link. The provider and customer never need to copy a private key into Unspent. Use separate, funded, disposable Testnet accounts. Never use a personal account.

## Try a visit

Run `npm ci` once. In separate terminals start `npm run checkout` and `npm run recovery`. Both profiles need access to the same local machine. Open [checkout](http://127.0.0.1:4175) in each. Choose Testnet in Varial before connecting.

1. **Customer** — choose **Connect Varial** and send the public wallet address to the provider.
2. **Provider** — connect, select a service, paste the customer address and review the costs. Choose **Sign offer**. After the page reloads, reconnect and copy the offer link. The default window lasts ten minutes from setup. Use three minutes only for a quick test.
3. **Customer** — open the link, connect and verify both addresses with the provider. Check the cutoff in UTC. Choose **Lock 6 XLM** and review the wallet request. Funding closes a minute before recovery.
4. **Provider** — refresh the ledger after funding. After delivering a visit choose **Request visit 1**, sign and send the signed visit link. Keep the link private. Make one request at a time.
5. **Customer** — open the request, reconnect and check the visit. Declining closes the request locally. The same link can still be reopened. Approving signs the specific claim and payment. Check the receipt on both sides after refresh.
6. **Customer** — close checkout. After expiry, open [recovery](http://127.0.0.1:4174), choose **Use Varial** with the same wallet and compare the IDs. Select the two remaining balances and review the claim. After confirmation, reload the original offer in either profile to see one paid and two recovered visits.

## Where the money goes

| Stage | Test XLM committed | Maximum network fee |
| --- | --- | --- |
| Provider setup | 2 in the joint account indefinitely, 0.5 reserved for the ticket, 0.0000001 transferred on ticket claim | 0.0004 |
| Customer funding | 6 across three balances plus 3 in temporary reserves at the tested base reserve | 0.0004 |
| Provider visit request | 2 from the selected balance to the provider on approval | 0.0002 |
| Customer recovery | 4 back to the customer for two unused visits | 0.0002 |

The provider pays setup costs even if the customer never funds. There is no joint account cleanup or ticket cancellation flow. The same setup is uneconomical for small real purchases. The amounts here demonstrate ledger behavior only.

## How to check the settlement

The offer link contains the hash of a confirmed setup transaction. The memo identifies the version, service and cutoff. The app reconstructs the transaction and checks the current joint account for two independent signers with equal weight and thresholds of two. The link identifies accounts, without certifying the business behind them.

The first operation of funding claims a one-stroop ticket. A second funding transaction cannot claim the same ticket. Claiming the ticket elsewhere invalidates the offer. Setup, funding and visit status come from Horizon history. A missing balance alone never counts as a paid visit. If history is unavailable, check the original transaction receipts. A Testnet reset can erase them.

A request carries a provider-signed transaction in the URL fragment. The customer checks its complete transaction hash against a locally constructed payment using the current provider sequence. Approval adds the customer's signature. A provider transaction can invalidate an outstanding request. Ask for a fresh link if that happens. A local decline is neither a permanent revocation nor a shared dispute. The ledger cannot determine attendance.

## Repeat the automated browser test

With both servers running and Google Chrome installed, run `npm run test:checkout`. Allow several minutes for Friendbot and the ledger cutoff. The script runs two isolated mobile-sized browser contexts. The installed Varial SDK exchanges messages with a test double that signs with two disposable keys. No extension credentials are used. The transactions, signatures, fees and receipts are real Testnet operations. Separately run `npm test` for modified terms, signer changes, altered payees, added operations, expiry and replay checks.

## Automated run with simulated extension prompts

The two mobile-sized contexts recorded the following Testnet transactions. These links can expire with Testnet history.

| Step | Public evidence |
| --- | --- |
| Create the two-signature account and ticket | [Provider setup](https://horizon-testnet.stellar.org/transactions/5487e5cede22fc9853f7faf93a7b58157a918db00b3c18ebec1d134078e0ef03) |
| Consume the ticket and reserve three visits | [Customer funding](https://horizon-testnet.stellar.org/transactions/0116d83ab06ed612de823db4af08929e1eca4414f9f4a66b8c4e1ca6f3785523) |
| Decline locally, reopen and approve the first visit | [Joint payment of 2 XLM](https://horizon-testnet.stellar.org/transactions/5c6dacb1b8a50bcd1a88c00956238a822e01cab28f3d0f5f4f6942c65fc73ac0) |
| Recover the two remaining visits after expiry | [Customer claim of 3.99998 XLM after fees](https://horizon-testnet.stellar.org/transactions/19efb4a7351fd55f4698529913fcb05d94db93f76e4ac3ac58bdbbdd58f07ae5) |

Both pages rejected a simulated wrong-network response. The actual Varial 5.55.0 extension opened from checkout and cancellation returned control to the app. The separate run below used the extension itself.

## Varial extension run

Two isolated Chrome for Testing profiles used Varial 5.55.0 with newly created wallets set to Test Net. Each account received disposable funds from Friendbot. The extension displayed the transaction prompts. The app never received either wallet's secret key.

1. The provider signed [setup](https://horizon-testnet.stellar.org/transactions/6e29863c5c2ee061cde5dc896c5733b08cee69fad842c631efdb1df10b6badd9) and shared the offer.
2. The customer signed [funding](https://horizon-testnet.stellar.org/transactions/99c7033433edf8fcba9ed2366fa44c05a214526c73a5417d5b1e42084f0dde73) in the second profile.
3. The provider requested one visit. The customer approved [the same transaction](https://horizon-testnet.stellar.org/transactions/af7170fd41cd5d51fcaa7820d3a80617ac59b19541f650da30008346c895a2d1). Both profiles showed the paid visit.
4. All checkout tabs closed. The customer connected to the standalone recovery page. It found the two remaining balances locked until 18:31:20 UTC on December 26, 2026.
5. The customer cancelled the first Varial confirmation at eligibility. Refresh showed both balances available. A second review and signature produced the [customer-only recovery](https://horizon-testnet.stellar.org/transactions/f8c7b16465dc0530f822cb3f5d88d81900ccd0fb1f43225047753c1be531ff8e) at 18:31:55 UTC. The customer received 3.99998 test XLM after a 0.00002 XLM fee.
6. Refresh found no remaining claims. Reopening the original offer in the provider profile showed one paid visit and two recovered visits.

Run `node checkout/verify.mjs` after installation to check the four Testnet transactions without connecting a wallet. The verifier checks the signers, transaction structure, balance IDs, cutoff and recovery fee. Ledger data proves the signatures and results. The browser observations above document which wallet software was used. Both profiles ran on one machine.
