# Unspent engineering specification

Unspent tests whether a customer can recover unused prepaid services without asking the provider or the original application for permission. A driving school might sell three lessons, a salon three visits or a tutor three classes. The ledger handles the same three units in each case. It has no information about the service delivered.

**Scope** — Phase 0 is a local, scripted proof with disposable accounts and Circle’s test USDC on Stellar Testnet. Later prototypes are documented in the [standalone recovery](recovery.md) and [two-party checkout](checkout.md) guides. Those guides describe which proposed features have shipped. Do not use real money, production keys or personal wallet credentials in the demo.

## Code layout

| Path | Contents |
|---|---|
| [checkout/protocol.mjs](../checkout/protocol.mjs) | Offer formats 5 to 7: visits, the automatic refund and its verification |
| [checkout/core.mjs](../checkout/core.mjs) | Limits, transaction building and ledger reads shared by every format |
| [checkout/legacy.mjs](../checkout/legacy.mjs) | Offer formats 1 to 4, kept so recorded passes can be checked |
| [checkout/actions.mjs](../checkout/actions.mjs) | Rereads the ledger, rechecks eligibility and signs each step |
| [refund.mjs](../checkout/refund.mjs), [keeper.mjs](../checkout/keeper.mjs), [registry.mjs](../checkout/registry.mjs) | Sends refunds that are due, without keys |
| [checkout/usdc.mjs](../checkout/usdc.mjs) | Swaps test XLM for Circle’s test USDC |
| [checkout/closure.mjs](../checkout/closure.mjs) | Deletes the demo business, to test the refund |
| [checkout/pending.mjs](../checkout/pending.mjs) | Steps whose outcome is not known yet |
| [checkout/use-offer.mjs](../checkout/use-offer.mjs) | Offer polling and countdown |
| [start.jsx](../checkout/start.jsx), [offer.jsx](../checkout/offer.jsx), [share.jsx](../checkout/share.jsx) | Checkout screens |
| [src/ui.jsx](../src/ui.jsx), [src/ui.css](../src/ui.css) | Header, pass and theme shared by the guide, checkout and recovery |
| [recovery/practice.mjs](../recovery/practice.mjs) | Disposable demo keys held in the tab |

## Phase 0 · Local proof

Use Node.js 22.12 or later. From the repository root, install the locked dependencies and start the local guide.

```sh
npm ci
npm run demo
```

The demo command runs Vite's production build and starts [demo/server.mjs](../demo/server.mjs) at [the local guide](http://127.0.0.1:4173). React and Mantine present the guide. The [Node runner](../demo/run.mjs) coordinates disposable signing and Stellar access. An internet connection is required for Friendbot and the public Testnet Horizon service.

```text
React guide ── local Node runner
                     │
                     ├── package worker ── create accounts, fund pack, redeem one unit
                     │                     worker exits
                     │
                     └── recovery child ── discover balances, check ledger time, claim
                                            │
                                            └── public Stellar Testnet
```

1. **Fund.** The runner generates a new customer key. The [package worker](../demo/merchant.mjs) creates the remaining Testnet identities. The customer swaps test XLM for 6 test USDC on Stellar’s exchange, then commits it in three separate balances of 2 USDC each. The demo sets the cutoff to 45 seconds after the reference ledger's close, so part of that window elapses during funding.
2. **Deliver one unit.** The script first checks that a provider-only attempt fails with `op_bad_auth`. It then signs as both customer and provider. One balance is consumed, paying the provider 2 USDC. That leaves 4 USDC in two balances.
3. **End the provider process.** The package worker exits before recovery. The local runner remains active to coordinate the exercise.
4. **Discover independently.** A fresh [recovery process](../demo/recover.mjs) receives only the disposable customer's key as private input over standard input. It derives the public account and discovers balances and deadlines through Horizon. It needs no provider credential, booking record, package database or balance IDs from the first worker. This fixture expects exactly two matching entries on a fresh account and checks a single page.
5. **Recover.** Once ledger time reaches the cutoff, the customer signs a fresh claim transaction and pays the fee. The customer's USDC balance must rise by exactly 4. The fee is paid in XLM, so it takes nothing from the refund.

This validates a process boundary and a ledger condition. The judge controls both simulated parties on one machine. The runner can access the disposable customer identity. This exercise cannot establish independent wallet custody, operational resilience of a hosted service, verified attendance or real merchant participation. A business closure has no on-chain effect. Eligibility starts at the agreed cutoff, and recovery requires a submitted claim.

### Local guide interface

The loopback server handles a single run at a time. Its in-memory status is shared between browser tabs. Keep the runner alive until the recovery check finishes. Stopping the server mid-run can discard the only copy of a disposable key.

| Endpoint | Phase 0 behavior |
|---|---|
| `POST /start` | A same-origin request with `X-Unspent: testnet` starts the run. Returns 202 or 409 if already busy. An invalid host, origin or header receives 403. |
| `GET /state` | Returns the current stage and accumulated public fields. Depending on progress, these include public account IDs, transaction hashes, cutoff, seconds remaining, exit status, fee and net amount. |

Normal stages are `idle → setup → funding → checking → paying → paid → offline → waiting → eligible → done`. Polling may skip short stages. The offline marker indicates the package worker exited. The guide and public Stellar network remain available. A run can enter `failed` if a worker exits unsuccessfully. Inspect the local console and Testnet availability before rerunning with fresh identities.

## Settlement design

### Accounts and authority

The table describes the scripted proof. [Version 2 checkout](checkout.md) also authorizes a single time-locked account merge. Only the two human signers can release a visit together.

| Actor | Responsibility |
|---|---|
| Customer C | Funds the package, approves individual redemptions and can recover unused balances after expiry. |
| Provider P | Co-signs each redemption and receives the unit price. |
| Joint account J | Holds signing authority for early claims. C and P each have weight 1, the master key has weight 0, and the low, medium and high thresholds are all 2. |
| Setup and fee account | Funds the disposable accounts and can pay fees during the guided exercise. Its signature alone cannot release a session. Recovery must succeed without it. |

Use distinct keys for C and P. Before funding, a production client would need to verify the effective signer set, thresholds and disabled master key of J from ledger state. The joint account must have no other path to reach the threshold. Where an operation's source differs from the transaction source, its authorization requirements apply in addition to transaction authorization. See [Stellar signatures and multisig](https://developers.stellar.org/docs/learn/fundamentals/transactions/signatures-multisig).

### One unit, two mutually exclusive claim windows

For each unit create one USDC [claimable balance](https://developers.stellar.org/docs/build/guides/transactions/claimable-balances). Let T be a fixed absolute Unix timestamp in seconds agreed before purchase. Express an amount of 2 USDC as 20,000,000 units of 0.0000001.

| Ledger close time | Eligible account | Operations |
|---|---|---|
| Before T | J | Claim the selected unit into J, then pay exactly 2 USDC from J to P in the same transaction. |
| At or after T | C | Claim one or more remaining units directly into C. No signature from P or J is needed. |

The two predicates are `beforeAbsoluteTime(T)` and its logical negation. Neither is a timer that sends money automatically. Stellar evaluates the condition when applying a transaction. A request signed before expiry can fail if it reaches a ledger too late. Show the signed cutoff and latest ledger timestamp in the UI.

[Atomic transaction execution](https://developers.stellar.org/docs/learn/fundamentals/transactions/operations-and-transactions) ensures that a failed payment in the joint claim transaction also rolls back that claim. A consumed balance cannot be claimed again. Fees can still apply to failed transactions. Joint authorization alone does not enforce the commercial terms. Both signers must verify the exact amount, provider, balance ID and operation sequence before signing. They could otherwise authorize a different payout together.

Track the accounting invariant in integer stroops. Exclude fees and minimum-balance reserves.

```text
funded principal = still outstanding + paid to provider + reclaimed by customer
      60,000,000 =                 0 +        20,000,000 +             40,000,000
```

### Capacity and costs

[Stellar minimum balances](https://developers.stellar.org/docs/learn/fundamentals/lumens) depend on the current base reserve. Three unsponsored two-claimant entries raise the creator's minimum balance by six base reserves while all three are outstanding. A fresh joint account with two extra signers needs four base reserves, including its account minimum. At a base reserve of 0.5 XLM these requirements are 3 XLM and 2 XLM respectively, separate from the package price and fees. Query the current ledger value when estimating capacity. Paying a transaction fee for someone does not sponsor their reserves.

A consumed claim releases the corresponding reserve obligation. J's account minimum remains committed until separately cleaned up. A real product must plan for setup cost, account cleanup, unclaimed balances, lost keys, price volatility and long-lived recovery access. The accelerated Testnet interval is a demonstration setting.

## Proposed product architecture

```text
Customer client + customer wallet         Provider client + provider wallet
                   │                                      │
                   └──────── offer and request service ───┘
                                      │
                             public ledger reader
                                      │
                               Stellar network
                                      │
Independent recovery client ───────────┘
        + customer wallet
```

- **Customer client** reviews the package terms, displays reserve and fee requirements, approves delivery one unit at a time and distinguishes a pending request from a completed payment.
- **Provider client** creates an offer, requests payment at check-in before starting, co-signs the exact proposal and sees confirmed receipts. Never count a customer click as earnings.
- **Coordinator** builds narrowly defined envelopes, relays signatures, serializes requests for each balance and reconciles ledger outcomes. It has no signing weight on J. Its database supports the experience, while the ledger determines who can claim.
- **Ledger reader** verifies account configuration, claimants, predicates, transaction outcomes and actual payments. Record the observed ledger number with each read.
- **Recovery client** ships separately as a downloadable tool or independently hosted client. It reads public Stellar data directly and uses the customer's own signer. It must work with the application server stopped, fresh local storage and no provider API. A user whose only signer is hosted by the failed application would still be stranded.

### Proposed interfaces

These are logical contracts for implementation. They are not existing HTTP routes.

| Call | Required inputs | Output and guard |
|---|---|---|
| `prepareOffer` | Customer, provider, unit price, count, cutoff | Exact funding terms, verified J configuration, estimated reserves and fees. Reject stale or unsupported terms. |
| `submitFunding` | Offer version, signed envelope, request key | One confirmed hash and one ID per funded unit. Reconcile the original hash before retrying. |
| `readPackage` | Public funding reference | Confirmed unit states, ledger time, pending requests and any gaps in history. |
| `requestRelease` | Provider identity, open unit ID | Short-lived provider-signed proposal containing the joint claim and matched payment. Permit only one active proposal per unit. |
| `approveRelease` | Request ID, reviewed hash, customer signature | Submitted hash followed by a confirmed receipt or precise failure. Reject changed terms or an expired request. |
| `discoverBalances` | Customer public account, network | Independent list of eligible, future and unsupported entries from the public ledger. |
| `claimSelected` | Reviewed IDs and customer signature | Confirmed gross amount, fee, net amount and remaining entries. No account with platform authority participates. |

### Proposed data model

| Record | Fields and constraints |
|---|---|
| Offer | `offer_id`, `version`, public provider account, display label, positive unit count, native price in stroops, UTC cutoff. Freeze accepted terms. |
| Package | Network, funding hash, customer, provider, J, offer version, cutoff, confirmation ledger. Unique by network and funding hash. |
| Unit | Network, balance ID, funding operation index, package, amount, confirmation ledger, last known outcome. Unique by network and balance ID. |
| Release request | Request ID, balance ID, envelope hash, sequence, expiry, status and idempotency key. Allow one active request per unit. Expire partial envelopes promptly. |
| Receipt | Network, transaction hash, operation index, ledger, gross amount, fee payer, fee charged, outcome and verification time. Keep confirmations distinct from submission attempts. |

Store amounts as integers and serialize them as decimal strings where necessary. Preserve UTC seconds and display localized times. A request can be declined or expire without consuming the balance. For each unit the ledger permits one terminal outcome, redemption or recovery. Record an unknown outcome if history is missing. Absence from the outstanding balances list alone cannot identify where the funds went.

### Recovery discovery

Use [Horizon claimable balance queries](https://developers.stellar.org/docs/data/apis/horizon/api-reference/list-all-claimable-balances) filtered by the customer's public address. Follow pagination, deduplicate IDs and validate the native asset, amount and both complementary conditions. Group by joint account and deadline as a visual hint. Unsolicited balances can imitate that shape. Do not infer the provider's identity from an amount or automatically claim every result. Unknown formats need explicit review. The customer must see exactly which balances will be claimed.

Read the latest ledger time, account sequence, fee budget and selected entries again before signing. If another transaction consumed an entry, refresh and request a new review. Keep the recovery instructions and public transaction links downloadable before the original app disappears.

## Proposed error handling and security

| Condition | Required behavior |
|---|---|
| Insufficient spendable XLM | Show principal, reserve increase and fee separately. Abort before signing. The demo must never request real funds. |
| Missing signature or altered proposal | Reject without signing. Display which approval or term needs attention. |
| Deadline reached during review | Close the release request. Re-read ledger eligibility and offer recovery when applicable. |
| Submission timeout or stale sequence | Resolve the existing transaction hash and outstanding balance first. Rebuild only when a second payment is ruled out. |
| Duplicate click or competing claim | Deduplicate the intent, reload the ledger and show the already confirmed outcome. |
| Provider unavailable | Preserve the deadline and independent recovery path. Early recovery is unavailable under these rules. |
| API outage, rate limit or Testnet reset | Distinguish an unavailable service from an empty account. Back off, retain public receipts and offer a fresh demo if the network reset. |
| Customer loses signing access | Explain the limitation. There is no platform override in this design. |

Wallet policy should allow only the expected network, source accounts, operation list, destinations, fee cap, memo policy and time bounds. Require a new review if any bytes change. Never expose an arbitrary signing endpoint. Bind the local demo to loopback, validate request origin and isolate each run. Separate irreversible signing actions from status reads.

Public account relationships, amounts and timing are visible on the ledger. Keep names, visit details and contact information out of memos and on-chain data. Exclude secrets, raw signed envelopes, authorization headers and private customer metadata from logs, URLs, analytics and stored receipts. A public receipt confirms a ledger action. It cannot establish that a lesson took place.

## Proposed release gates and operations

| Gate | Acceptance criteria |
|---|---|
| Unit tests | Exact stroop conversions, cutoff at T−1, T and T+1, malformed claimants, unexpected signers, altered payment recipient, reserve shortfall, duplicate IDs and unsupported records. |
| Integration tests | Three funded units. Reject provider-only and customer-only early release, early customer recovery, late joint release and double claims. Verify one successful joint redemption and two independent recoveries. |
| Outage rehearsal | Stop the application, discard its state, open the independent client on a fresh profile, discover eligible entries, pay customer fees and verify the accounting invariant. |
| UX and reliability | Keyboard approval, cancellation without charge, duplicate clicks, stale request, ambiguous timeout and a clear recovery path after reload. Show the network on all money screens. |
| CI | [Checks](../.github/workflows/checks.yml) run on Node 22.12 and 24 for every push: lint, offline tests, a dependency audit and both builds. [Testnet](../.github/workflows/testnet.yml) runs the live tests when started by hand. [Refunds](../.github/workflows/refunds.yml) sends due refunds when GitHub’s schedule starts it, or by hand. |

Use [Testnet and Friendbot](https://developers.stellar.org/docs/networks) sparingly. Fund one setup identity per run, then provision the other identities from it. Testnet can reset and erase public history. Preserve sanitized run records with hashes, ledger numbers, expected outcomes and reproducible commands. Never substitute fixture data for a failed live run without a visible label.

### Milestones after Phase 0

1. **Independent signing.** Verify separate customer and provider wallets can inspect and authorize the exact multi-source transaction. Prove recovery from a separate distribution before adding more product features.
2. **Provider pilot.** Test willingness to give up upfront working capital, when participants will confirm delivery, how disputes or no-shows should be handled and whether a fixed wait until expiry is acceptable. Do not promise automatic business-closure reimbursement.
3. **Operational hardening.** Add recovery pagination, duplicate submission handling, reserve budgeting, key-loss planning, monitoring and independent review of signing policy.
4. **Separate deployment decision.** Any use of real value requires evaluation of applicable payment and consumer-protection rules, asset risk, merchant terms, accessibility and security. This document authorizes no production deployment.
