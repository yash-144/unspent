# Two-party checkout on Stellar Testnet

This local prototype uses two browser profiles, a public offer link and a signed request link. The provider and customer never need to copy a private key into Unspent. Use separate, funded, disposable Testnet accounts. Never use a personal account.

## Practice with one browser tab

To try the flow without an extension, run `npm run checkout`, open [checkout](http://127.0.0.1:4175) and choose **Try it with practice wallets**. Friendbot funds two disposable keys, held in that tab's `sessionStorage`. Switch between **Provider** and **Customer** with the control at the top, or with the **Continue as** buttons. The default window is four minutes. **End practice and discard both keys** clears them.

The transactions are real Testnet operations, but one person holds both keys. It demonstrates the transactions, not independent custody. The two-profile flow below keeps the keys apart. The [README](../README.md#how-to-run) lists each practice step.

## Try a visit

Run `npm ci` once. In separate terminals start `npm run checkout` and `npm run recovery`. Checkout also serves recovery at `/recovery/`. The second server shows that recovery runs on its own. Both profiles need access to the same local machine. Open [checkout](http://127.0.0.1:4175) in each. Choose Testnet in Varial before connecting.

1. **Customer** — choose **Connect Varial**, then **I’m the customer**. Copy the **Wallet address** and send it to the provider.
2. **Provider** — connect and keep **I provide the service** selected. Choose a service, paste the address into **Customer Testnet address** and review **What you set aside**. Choose **Sign offer**, then **Copy offer link**. Set the visits, price and time until recovery opens. The default is 30 days. Choose ten minutes to follow this walkthrough to the end.
3. **Customer** — open the link, choose **Connect Varial** if asked and verify both addresses under **Addresses and deadline** with the provider. Check the cutoff in UTC there. Choose **Lock 6 XLM** and review the wallet request. The button shows your package total. The page states when funding closes.
4. **Provider** — the open page rereads Stellar every ten seconds and shows when funding confirms. At the meeting, before providing service, choose **Request check-in 1**, sign and send the signed visit link. Keep the link private. Make one request at a time.
5. **Customer** — open the request and check the visit. Choose **Leave unpaid** if you are not ready. This closes the request locally. The same link can still be reopened. **Pay 2 XLM now** immediately releases this visit. Only unpaid visits remain recoverable. The provider must see this specific visit marked **Paid** and can check its receipt before starting. If the provider fails to deliver after payment, Unspent cannot reverse it.
6. **Customer** — close checkout. After expiry, open [recovery](http://127.0.0.1:4174), choose **Use Varial** with the same wallet and compare the IDs. Select the two remaining balances, choose **Review claim** and then **Review in Varial**. After confirmation, reload the original offer in either profile to see one paid and two recovered visits.
7. **Provider** — after the cutoff, open the saved offer link and choose **Return provider reserve**. This submits the exact transaction authorized at setup. No fresh signature is needed. If no purchase occurred, also choose **Reclaim unused ticket** after funding closes. These are separate actions. Neither happens automatically.

The tab remembers the connected public address, so a reload does not require connecting again. Each signature rechecks the selected wallet.

## Package terms

The provider chooses these when creating an offer.

| Term | Range |
| --- | --- |
| Visits | 1 to 20 |
| Price per visit | 0.10 to 9999.99 test XLM |
| Recovery opens after | 1 to 180 days, or 3, 4 or 10 minutes for a quick test |
| Offer open for funding | Up to 24 hours, or half the deadline if that is shorter. Quick tests close a minute before recovery. |

The offer transaction records them in its public memo. `U4/0/1801000000/10/40.50` means format 4, driving lessons, the deadline in Unix time, ten visits at 40.50 XLM. The page rebuilds the entire offer from those terms and compares hashes, so a changed price, count or date is rejected before anyone signs. The ledger then holds one balance per visit, each with that price and deadline.

- The customer temporarily needs 1 XLM of network reserve per visit on top of the price. A ten-visit pass at 40.50 XLM needs 415.0011 XLM available and returns 10 XLM of that as visits are paid or recovered.
- An unsold offer releases the provider's ticket reserve once funding closes. The 2.505 XLM deposit stays locked until the deadline, because the ledger only authorized its return after that date.
- The browser that created an offer lists it on the home page. Only public terms are stored. Clearing site data removes the list, so save the link too.
- Stellar resets Testnet two to four times a year. A long package can disappear with it.

`npm run test:package` runs this on Testnet. Recorded run on December 26, 2026 UTC · [30-day offer, ten lessons at 40.50 XLM](https://horizon-testnet.stellar.org/transactions/b61522d55c5e238316e023a31b6a8fa760c2e7a81e2b42007757ee1bc12ed8fa) · [funding](https://horizon-testnet.stellar.org/transactions/90ec3d4bc6e2fe5cfd610af41d24c9a8a1a74bf595f83de8fad9f045f257ea53) · [first lesson paid](https://horizon-testnet.stellar.org/transactions/1d5b0d1a2bdfbab0f7e7a84f2d770bc45a57647bfd3db204de9236e973886bff). Stellar refused an early customer claim and a provider-only claim on that package. A 30-day recovery has not been observed. The same rule was exercised with a [20-visit package](https://horizon-testnet.stellar.org/transactions/102f5274d2990cbcaa29bd2455b51efad67f4b408ddf6985d95554901ac5eb4c) and a 100-second deadline, where the customer recovered all 19 unused visits in one transaction.

## Where the money goes

Amounts below are for the default package of three visits at 2 XLM.


| Stage | Test XLM committed | Maximum network fee |
| --- | --- | --- |
| Provider setup | 2.505 in the joint account, 1 reserved for the two-claimant ticket, 0.0000001 transferred on ticket claim | 0.0005 |
| Customer funding | 6 across three balances plus 3 in temporary reserves at the tested base reserve | 0.0004 |
| Provider visit request | 2 from the selected balance to the provider on approval | 0.0002 |
| Customer recovery | 4 back to the customer for two unused visits | 0.0002 |
| Expired unused ticket | 0.0000001 back to provider and 1 released from reserve | 0.0001 |
| Account closure | 2.505 back to provider, less check-in and closing fees | 0.0001 |

Provider setup requires more temporary XLM than the original prototype. The benefit is an independent route to return it. Keep the provider account open. A missing destination can cause an applied transaction to fail and consume its preauthorization. The app checks that the destination exists before broadcasting, which cannot eliminate a race. A closed account returns a 404 lookup, so the app requires the successful merge receipt to confirm closure. Old version 1 offers are read-only here and cannot gain this authorization retroactively.

## How to check the settlement

The offer link contains the hash of a confirmed setup transaction. The memo identifies the version, service and cutoff. The app reconstructs the transaction and checks the current joint account for two independent signers with equal weight and thresholds of two. Version 2 adds one weight-two [pre-authorized transaction](https://developers.stellar.org/docs/learn/fundamentals/transactions/signatures-multisig). It matches only an account merge to the provider after the cutoff. It cannot authorize early claims. The link identifies accounts, without certifying the business behind them.

The setup transaction has an exclusive maximum ledger M. The joint account starts below sequence M × 2³². Each check-in raises it by one, which can never reach that target. The merge uses that fixed target sequence, a minimum account sequence of 1 and minimum ledger M + 1, so the full transaction is known when the account is created. The setup window is twelve ledgers. If wallet review takes too long, check the receipt before creating a fresh offer. See [Stellar preconditions](https://developers.stellar.org/docs/learn/fundamentals/transactions/operations-and-transactions) and [merge constraints](https://developers.stellar.org/docs/learn/fundamentals/transactions/list-of-operations).

The first operation of funding claims a one-stroop ticket. A second funding transaction cannot claim the same ticket. Claiming the ticket elsewhere invalidates the offer. Setup, funding and visit status come from Horizon history. A missing balance alone never counts as a paid visit. If history is unavailable, check the original transaction receipts. A Testnet reset can erase them.

A request carries a provider-signed transaction in the URL fragment, written so that apps which re-encode links do not break it. The customer checks its complete transaction hash against a locally constructed payment using the joint account’s next sequence number. Approval adds the customer's signature. The joint account belongs to one pass and neither side can use it alone, so a provider’s other customers and payments leave the request valid. Paying one visit voids any other open request on the same pass. A local decline is neither a permanent revocation nor a shared dispute. The ledger cannot determine attendance.

## Repeat the automated browser test

With both servers running and Google Chrome installed, run `npm run test:checkout`. Allow several minutes for Friendbot and the ledger cutoff. The script runs two isolated mobile-sized browser contexts. The installed Varial SDK exchanges messages with a test double that signs with two disposable keys. No extension credentials are used. The transactions, signatures, fees and receipts are real Testnet operations. Separately run `npm test` for modified terms, signer changes, altered payees, added operations, expiry and replay checks.

## End a pass early

Either side can choose **Propose refunding …** on an open pass, sign and send the link. The other side opens it and chooses **Agree and refund …** or **Keep the pass**. Nothing moves until the second signature.

The agreement is one transaction. It claims every unpaid visit, pays that total to the customer and returns the remaining deposit to the provider by closing the joint account. If any part fails, none of it happens. Visits already paid stay paid. Paying another visit first cancels the proposal, because both use the joint account's next sequence number. If every visit is already paid, the provider can ask the customer to release the deposit early in the same way.

This needs both people. If the provider has disappeared, the customer still waits for the deadline and claims alone. Offers in formats 1 to 3 do not support it.

`npm run test:ending` checks this on Testnet. Recorded run · [refund of three visits](https://horizon-testnet.stellar.org/transactions/ca70a05272f94713c75caefb184cac1828ae4750053aafcffa869b31569dd023) · [deposit released after the last visit](https://horizon-testnet.stellar.org/transactions/729152b27b4eb3eeeda898cc3411699f2fb12ab5643f3b8e2d002d4e58e361fe).

The same test covers a failure found in review. If the provider's account no longer exists when the deposit return is broadcast, the return fails and its one-time authorization is spent. The pass page then stopped loading. It now loads, reports the failure and lets both sides [release the deposit together](https://horizon-testnet.stellar.org/transactions/12aa9104d54084922ea1e8952094c3c28092f00c3f894734ac6fdf9cb4c48ea8). The customer's [own recovery](https://horizon-testnet.stellar.org/transactions/241ac9e18735a0f0be45f12424ee5b3456b0284f941431491f4b9d56f0647a30) was never affected.

## Several customers at once

Until December 27, 2026 a check-in used the provider's own sequence number, so any other provider transaction voided it. A provider with two learners would have hit this often. New offers issue check-ins from the pass's joint account, which also pays their fee from the provider's deposit. The deposit rose from 2.501 to 2.505 XLM so it covers 20 check-ins and the return at the fee limit. Offers in earlier formats keep their original behavior.

`npm run test:customers` proves it on Testnet. Three customers held a request each while the provider made [another payment](https://horizon-testnet.stellar.org/transactions/c0177a89b0985284a39ba0963bf7fee2ae3065b8759f72d9e24a130422eecc39). They then approved in reverse order with their original links · [third](https://horizon-testnet.stellar.org/transactions/571d717378ad42bf55de028dab8ad7fc5136ed65078e4a1355f7a5dbb9ea15b3) · [second](https://horizon-testnet.stellar.org/transactions/ac8857e08c68230164690bc78851d658a5c976f53e813fd628716a17f704b004) · [first](https://horizon-testnet.stellar.org/transactions/0a1d6b15490bc0625dc58d944fa2b6945c7fa79b6930cd1c2fab4a93b2c3c803). Stellar refused a check-in signed by only the provider or only the customer, and the deposit return authorized at setup still worked after two check-ins.

## Attack the ticket on Testnet

`npm run test:ticket` creates three disposable accounts and two offers, then submits real transactions. It takes about three minutes and needs no browser. It checks that

- a stranger cannot claim the ticket before or after funding closes
- the provider cannot claim it early and the customer cannot claim it late
- the named provider can reclaim an unsold ticket once funding closes
- a customer who claims the ticket outside checkout can no longer fund the offer, and the provider can still close the joint account
- the amount reported to the provider equals the amount that arrived, including when someone else pays the network fee

This test found a defect on December 27, 2026. A ticket claimed through a [fee-bump transaction](https://developers.stellar.org/docs/build/guides/transactions/fee-bump-transactions) stopped the offer page from loading, which hid the provider's reserve return. The reader now verifies the inner transaction. Recorded run · [ticket claimed outside checkout](https://horizon-testnet.stellar.org/transactions/b439ba60215fcbf8a790d702f31199ef65b6797efbf41b66ca90477e62a27ec2) · [provider reclaim](https://horizon-testnet.stellar.org/transactions/87161dd6f6f01dc1f26c790de123731ee641ccf46f3e80bed7effa8015f8efd3) · [closure with a sponsored fee](https://horizon-testnet.stellar.org/transactions/bac7dc35e69c6c895ccb7190312209c5596d0b50d5f619fe9d3319c299b61c69)

## Varial extension run

On December 26, 2026 UTC the current checkout ran with two Varial 5.55.0 wallets, each in its own browser profile with its own key. A person created both wallets. A script then drove the pages and approved the Testnet prompts. Both profiles ran on one machine.

1. The provider signed the offer and the customer locked 6 XLM.
2. The customer opened the check-in request and pressed cancel in Varial. The visit stayed unpaid. They approved it on the second attempt.
3. Every checkout tab was closed and the checkout server was stopped. A request to it failed before and after recovery.
4. The customer opened the standalone recovery page on another port, waited for the deadline and claimed both remaining visits alone. 3.99998 XLM came back.
5. The provider reopened the offer in a new tab and returned 2.50099 XLM of the deposit.

[Provider setup](https://horizon-testnet.stellar.org/transactions/af072c00fdc9adcd536be67af0da4f56f9aaea6260fd0e9b174aef6712667d83) · [Customer funding](https://horizon-testnet.stellar.org/transactions/3e90b1d1cd6ada1daab895da98383490e75da0eb04a1fa1c8301a7f3f8ecba42) · [Joint check-in](https://horizon-testnet.stellar.org/transactions/67ba02f2744632c80d8c90b35bca712709aced760baffdd6fc9e2174e8605293) · [Customer recovery](https://horizon-testnet.stellar.org/transactions/bbbda73c7be1af229e2a3762ef22a174f704c88dfcedfe01e11269ce067901a2) · [Reserve return](https://horizon-testnet.stellar.org/transactions/2aa868c068b70be0072e0cf326e9aedb4b99b0b532c5c1ad3246f057907ea069)

Step 5 exposed a defect. After the deadline, a provider who had closed their tab was not offered a wallet connection, so the return button never appeared. The page now offers it while either side has something left to collect, and the browser test returns the same way. The provider's receipt above was made with the fix.

The film also shows a [practice run](#practice-with-one-browser-tab), where one tab held both keys.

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
