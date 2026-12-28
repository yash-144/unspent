# Unspent demo · Stellar Hacks: Full Orbit

[Watch the walkthrough](unspent-demo.mp4) · [English captions](unspent-demo.srt) · [Try it live](https://unspentstellar.vercel.app/)

What happens if a driving school closes after the first of three prepaid lessons? The school earns 2 USDC. At expiry, the open pass sends 4 USDC back to the customer using a refund approved in advance.

The silent 1:58 video uses screen captures from one hosted Stellar Testnet run with disposable wallets. Animated highlights show the actions, and the countdown is accelerated. No real funds were used.

## Replay the demo

Choose **Try the demo**, then **Create offer**. Keep the default three driving lessons at 2 USDC each and the four-minute deadline. The video starts when the customer opens that offer. Switch roles with the **Continue as** buttons or the selector at the top.

| Chapter | View | Action and result |
|---|---|---|
| 0:00 | Customer | Review the offer and choose **Lock 6 USDC**. The school has earned 0 USDC. |
| 0:22 | Business | Choose **Ask for payment for visit 1**. The school gets a link to share. |
| 0:43 | Customer | Choose **Pay 2 USDC now**. One lesson is paid and 4 USDC remain locked. |
| 1:04 | Business | Choose **Close this business**. The school can no longer sign a refund. |
| 1:24 | Customer | Leave the pass open until it expires. The page sends the approved refund. |
| 1:51 | Result | Check that lesson one says **Paid** and the other two say **Refunded**. |

## Verify this run on Stellar Testnet

After installing dependencies, run `node checkout/verify.mjs --demo` from the repository root. It reads the five public receipts below without a wallet. The school closed at 22:02:01 UTC. The pass expired at 22:05:06 UTC, and Stellar recorded the refund 15 seconds later.

- [Offer](https://horizon-testnet.stellar.org/transactions/8a06b024cdf476ad2841d6741459b5817ed426d4586435c9536a77b6a7709888)
- [Purchase](https://horizon-testnet.stellar.org/transactions/3ab16c74c7f6ebc8153f067a07f1d1eebb3c9dd165f500a11f50ff334f8d5fa9)
- [Visit 1 payment](https://horizon-testnet.stellar.org/transactions/88664f5829c82c7216b20a073fcf5a94f5590b3a42264942e9a6d92d36b14617)
- [Business account closure](https://horizon-testnet.stellar.org/transactions/e2844ba5feba464db9041b9dced6676906d3ae51d6d667e93102638bd5ad7650) at 2026-12-28T22:02:01Z
- [4 USDC refund](https://horizon-testnet.stellar.org/transactions/3c226361153fdae8d64db213996aabc4106dc0fc46fce15e91ff8da860a0abd8) at 2026-12-28T22:05:21Z with zero signatures

## Run from source

Use Node.js 22.12 or later. The demo needs internet access to Stellar Testnet.

```sh
git clone https://github.com/yash-144/unspent.git
cd unspent
npm ci
npm run checkout
```

Open [127.0.0.1:4175](http://127.0.0.1:4175/).
