# Recover from the browser

The recovery page runs separately from the booking demo. It reads the public Stellar Testnet ledger directly. You can stop the original runner before opening it.

After `npm ci`, run `npm run recovery` and open [127.0.0.1:4174](http://127.0.0.1:4174). For just the static files, run `npm run build:recovery` and serve `dist-recovery/` over HTTP. No environment variables are needed.

`npm run checkout` also serves this page at `/recovery/` on port 4175. After the deadline, **Recover unused visits** in practice checkout opens it with the practice customer key already loaded. Running `npm run recovery` alone needs no checkout server.

## Try two claims

1. Choose **Create practice wallet**. Friendbot funds a disposable account. The page creates two balances worth 2 test XLM each. This exercise starts at recovery and skips the visit and checkout.
2. Keep this tab open. Resetting or reloading discards the temporary signing key. Once the displayed cutoff passes, choose **Refresh**. Availability follows the last closed ledger.
3. Select one balance, choose **Review claim**, inspect the fee limit and sign with the practice wallet. Verify the receipt. One balance should remain.
4. Repeat with the second balance. Refresh again to check that both have cleared.

A mobile browser test returned 1.99999 test XLM per claim after fees. Inspect the [first receipt](https://horizon-testnet.stellar.org/transactions/8760852b0e959db05b15564b74cf1d52543efb4dcb7f2fab78e4beacf70fec33) and [second receipt](https://horizon-testnet.stellar.org/transactions/78557f29f04517da8e5984eef159cfc5975a5fcefc584cdb958c01b8bbac7bd9). Testnet resets can remove historical data.

## Inspect an existing account

Enter a public G address and choose **Find balances**. Never enter a secret key. To sign, use Varial on Testnet with that same account and enough spendable XLM for fees. The [two-wallet Testnet run](checkout.md#varial-extension-run) verified cancellation and customer-only recovery in Varial 5.55.0.

The page looks for native XLM with two complementary time conditions and the scanned address as the later claimant. Other applications may use this pattern. The match does not establish the provider or prove a service was delivered. Check balance IDs before choosing up to three entries.

The page checks the transaction and signature before sending. If confirmation is interrupted, stay in the tab and choose **Refresh**. The page looks up the original hash and blocks another claim while the result is uncertain. This check lives in memory. After leaving the page, check the public transaction history before retrying.
