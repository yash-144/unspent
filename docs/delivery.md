# Release plan and engineering gates

Start with the [product contract](product.md), [interaction spec](interface.md) and [engineering design](engineering.md). The shutdown demo and standalone recovery exercise run on Testnet. Each proposed commit below represents an independently testable behavior. Combine dependent changes when splitting would leave a broken revision. Keep tests with the behavior they protect.

## Phase 0 · Submission baseline

Ship one automated package on Testnet. A local guide runs disposable signing roles. Select driving, salon or tutoring to change the example. Verify the one-sided attempt, joint payment, merchant exit, fresh discovery and recovery receipts. No personal wallet is involved. A captioned video and read-only receipt verifier are fallback evidence if the faucet is unavailable.

## Phase 1 · Customer-controlled recovery

**In progress.** The [standalone browser build](recovery.md) passed a two-claim mobile practice run. The [Varial run](checkout.md#varial-extension-run) recovered a partially used package after checkout closed. A separate physical device remains untested.

1. Extract a typed, paginated Horizon reader and classify claim predicates. Unit-test both sides of T, unknown trees, duplicates, unrelated assets and malformed pages.
2. Ship a standalone recovery bundle with separate build and version. Show public IDs, exact gross value, network, signing role and estimated fee. Require manual selection before building an envelope.
3. Add a Testnet wallet adapter and check the signed envelope against the reviewed intent. Handle refusal, expiration, wrong network, stale sequence and insufficient spendable XLM.

**Exit test.** On a clean device with the original app and backend stopped, discover a partially used pack from the customer's public address, sign from their wallet, recover it, and prove a second attempt cannot pay again. No prior local database or platform login.

## Phase 2 · Two-party checkout and service delivery

**In progress.** The [checkout browser test](checkout.md) verified two disposable signers, a declined and reopened request, confirmed payment and recovery after expiry. Stellar rejected a competing approval and duplicate funding. The separate two-profile Varial 5.55.0 run passed from offer to customer-only recovery. Shared dispute status remains open.

1. Implement a provider offer with stable terms, provider identity and a shared link. Reject modified terms and expired quotes before funding.
2. Implement the customer's cost review including reserve, deadline and network fees. Create the joint account, verify its signer set, submit funding once and reconcile after reload.
3. Add provider requests and explicit customer confirmation. Bind signatures to one balance, one provider, one amount and one expiry. Test rejection and competing approvals.
4. Reconcile receipts and disputed status across two browser profiles. Never infer a visit from a missing balance alone.

**Exit test.** Two separately controlled Testnet wallets complete one visit. Attempts to add a payment, change the payee, or replay the approval fail. The independent exit from Phase 1 still works.

## Phase 3 · Provider pilot and reliability

1. Validate discounted commitment versus pay-per-visit with customers and test delayed cash flow with providers. Keep a consented, anonymized decision log. Record refusals too.
2. Add a durable request store, idempotent submission and a reconciliation job only after the two-profile flow is sound. Test timeouts, duplicates, resets and out-of-order results.
3. Verify screen reader output, reduced motion, zoom, small screens and slow connections. Resolve missed confirmations, no-shows and unavailable signers with the pilot before setting policy.

**Exit test.** Publish measured outcomes and outstanding objections. Do not describe merchant adoption or production suitability without evidence.

## Phase 4 · Production decision

Separate authorization and review for any real asset. Require custody and compliance review, currency and issuer risk analysis, key recovery, account reserve lifecycle, transaction policy audit, abuse controls, support, access controls, privacy retention, incident response, rollback rehearsal and independent recovery distribution. Keep Testnet as default. A UI rollback cannot reverse a confirmed transaction.

## Contribution rules

Use the real author, timestamps and test evidence. Describe user-visible behavior and why it changed. Keep formatting scoped. Do not split one change to inflate the count or commit generated dependencies. Run npm test and npm run build on clean installs. Run node demo/check.mjs when the settlement path changes. Refresh the video and proof together if a demo claim changes. Keep disposable secrets out of traces, screenshots and Git history.
