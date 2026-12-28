# Recover from the browser

The recovery page runs separately from the booking demo. It reads the public Stellar Testnet ledger directly. You can stop the original runner before opening it.

After `npm ci`, run `npm run recovery` and open [127.0.0.1:4174](http://127.0.0.1:4174). For just the static files, run `npm run build:recovery` and serve `dist-recovery/` over HTTP. No environment variables are needed.

`npm run checkout` also serves this page at `/recovery/` on port 4175. Refunds normally arrive [by themselves](checkout.md#the-automatic-refund). This page is the way out if one did not. The customer can use it one day after the end date, or one minute after it for a quick test. Running `npm run recovery` alone needs no checkout server.

## Try two claims

1. Choose **Create a demo wallet**. Friendbot funds a disposable account. The page creates two balances worth 2 test USDC each, after swapping a little test XLM for it. This exercise starts at recovery and skips the visit and checkout.
2. Keep this tab open. Resetting or reloading discards the temporary signing key. Once the displayed cutoff passes, choose **Refresh**. Availability follows the last closed ledger.
3. Select one balance, choose **Take it back**, inspect the fee limit and sign with the demo wallet. Verify the receipt. One balance should remain.
4. Repeat with the second balance. Refresh again to check that both have cleared.

A phone-size browser test returned 2 test USDC per claim. The network fee is paid in XLM. Inspect the [first receipt](https://horizon-testnet.stellar.org/transactions/fcd3cfee95badc84120df587384506627a7afe905d1c0b726f109059268164f2) and [second receipt](https://horizon-testnet.stellar.org/transactions/48c537c377306577d1d14df4b11a41be84dd3e6a4efa314e3667b7b1677c9117). Testnet resets can remove historical data.

## Inspect an existing account

Enter a public G address and choose **Find my money**. Never enter a secret key. To sign, use Varial on Testnet with that same account and enough spendable XLM for fees. The [two-wallet Testnet run](checkout.md#varial-extension-run) verified cancellation and customer-only recovery in Varial 5.55.0.

The page looks for native XLM or Circle’s test USDC that the scanned address can claim alone after a date, shared with one other account. Other applications may use this pattern. The match does not establish the provider or prove a service was delivered. Check balance IDs before choosing up to 20 entries. If the wallet has removed USDC since the purchase, the same transaction adds it back before claiming. The fee is always paid in XLM.

The page checks the transaction and signature before sending. If confirmation is interrupted, stay in the tab and choose **Refresh**. The page looks up the original hash and blocks another claim while the result is uncertain. This check lives in memory. After leaving the page, check the public transaction history before retrying.
