# Unspent · Prepaid services

A customer buys three driving lessons, finishes one and finds the school has closed. The instructor earned one payment. Can the customer get the other two back without anyone at the school answering a message?

Unspent separates a package into individually funded services on Stellar. Both parties approve payment for each service before an agreed deadline. From that deadline onward the unused amounts go back to the customer, through [a refund approved before the purchase](checkout.md#the-automatic-refund). **The deadline controls the refund** unless both sides agree to [end the pass early](checkout.md#end-a-pass-early). A business closing does not accelerate it, and leaving the business open does not extend it.

## What the demo proves

The localhost React and Mantine guide starts an automated run on Stellar Testnet. The roles use disposable accounts. Signing happens in the test harness. One click initiates the scenario, including recovery. No personal wallet, real payment or actual appointment is involved.

| Step | What happens | Evidence to check |
| --- | --- | --- |
| Fund | The customer commits 6 test XLM in three independent balances of 2 each. | Three balance IDs share a recovery deadline. The provider has earned zero. |
| Deliver one service | The provider’s solo attempt fails. The fixture then supplies both signatures. The joint account claims one balance and pays the provider in the same transaction. | Provider balance increases by 2. Two unused balances remain. |
| Find the rest | The merchant process exits. A separate recovery process starts with the disposable customer key. It discovers the remaining balances from public Stellar data. | No stored balance IDs, provider key, app database or previous receipts are required for discovery. |
| Recover | After ledger time reaches the cutoff, the customer signs and pays the recovery transaction fee. | The customer receives 4 gross minus that fee. The provider keeps 2. The two claimed entries can no longer be redeemed. |

The independent process demonstrates a separate way to find and claim funds. The guide still depends on the local runner to start the demo and report progress. Killing the entire runner is not a supported recovery procedure. There is no consumer wallet integration in this demonstration.

### Why use Stellar?

A private ledger can track visits while the operator remains available. Here the money and time conditions are recorded on a network the customer can query directly. [Claimable balances](https://developers.stellar.org/docs/build/guides/transactions/claimable-balances) encode the two time windows. [Multisignature authorization](https://developers.stellar.org/docs/learn/fundamentals/transactions/signatures-multisig) requires the two participants to act together during the service window.

The network can verify signatures, timing and whether an entry has already been claimed. It cannot observe attendance, evaluate service quality or identify a business closure. Wallets must verify the merchant, amount and full operation list before signing. An online balance with a familiar amount alone does not establish its origin.

## Where the model fits

One unit represents an agreed service at a fixed price. These are illustrative uses of the same payment rule.

| Package | One payable unit | What the parties confirm |
| --- | --- | --- |
| Driving lessons | A completed lesson | Both are ready to start the lesson. |
| Physiotherapy or dental visits | An attended appointment | Both are ready to start. The offer only ever says “Appointments”, because the ledger is public. |
| Salon visits | One treatment | Both are ready to start the treatment. Extras require a separate agreement. |
| Tutoring | One lesson | The tutor and payer agree that the lesson can start. |

The person paying may differ from the person receiving a service. In the proposed product the named payer controls approval and recovery. No health notes, student names, appointment details or dispute evidence belong on the public ledger. Addresses, amounts and transaction relationships are public.

Existing approaches include [CaseTrust prepayment protection](https://www.case.org.sg/casetrust/prepayment-protection/) and [retail escrow pilots described by the Hong Kong Monetary Authority](https://www.hkma.gov.hk/media/eng/doc/key-information/press-release/2023/20231030e3a1.pdf#page=14). The specific capability worth testing is whether customers can recover the unspent part of a package using their own signing access when the original service is unavailable.

## Proposed product contract

These are requirements for a wallet-backed pilot. The local demo automates the participants’ decisions.

1. **Offer.** The provider defines one unit of service, quantity, price, payout account and absolute deadline. The provider acknowledges that unused amounts become reclaimable even if the provider is still open. Keep that agreement available to both parties.
2. **Purchase.** Show the total commitment, fees, reserve requirement, recovery time and signing accounts. Give the customer an independent recovery tool and instructions before signing. Never request a wallet secret in the app. If either party changes the terms, require a new review.
3. **Delivery.** At check-in before starting, the provider signs a short-lived request for one unused unit. The payer reviews and co-signs the identical transaction. Reject a different recipient, extra operations, changed price, expired terms or a consumed balance. Confirm the recipient’s payment on the ledger before increasing the paid count.
4. **Decline or expiry.** A declined request moves no funds. A pending request cannot extend the cutoff. Before expiry either party can block payment by withholding a signature. Wait for a confirmed payment before providing service. After payment, a customer bears non-delivery risk for that visit. No dispute process is included.
5. **Exit.** After expiry, a separate client discovers eligible balances, shows the exact selected entries and fees, and asks the customer to sign. Confirm the resulting credit and recheck the remaining entries. Losing access to the customer key can prevent recovery.

### Financial invariants

- For the demo, **6 funded = paid to provider + still outstanding + gross recovered**. A pending request changes none of these totals. Recoverable balances are a subset of outstanding balances.
- The final split is 2 paid, 0 outstanding and 4 recovered before fees. Net wallet credit equals gross recovery minus the actual fee. Never count setup funding as a customer benefit.
- A completed payment cannot be refunded through the unused balance path. Do not label absence of an entry as a completed payment without its receipt.
- [Stellar reserves](https://developers.stellar.org/docs/learn/fundamentals/lumens) can temporarily reduce spendable funds in addition to the package price. Joint account setup and fees also cost XLM. Verify available balance and reserve sponsorship before offering a real checkout.
- The guide above uses test XLM. Checkout prices packages in Circle’s test USDC, so a real version would hold a dollar amount and not a price that moves. Both have no cash value here. Protecting a quantity of tokens does not guarantee its exchange value.

See [provider evidence and the pilot protocol](merchant-validation.md).

## Decisions before a pilot

| Uncertainty | Proposed test | Decision rule |
| --- | --- | --- |
| Why would a provider give up upfront cash? | Ask three providers to review their actual payout timing, reserve costs and withheld-approval risk. | If none will trial a small pack under these terms, revisit the economics before expanding. |
| Why would a customer prepay instead of paying per visit? | Compare a real provider’s package and single-visit terms with five recent buyers. | If none prefers committing funds, revisit the offer. Do not assume discounts. |
| Does the customer understand the wait? | Ask five first-time testers to explain the remaining amount, recovery deadline, signer and fee after one service. | Target four complete unaided explanations. Rework any copy that implies instant recovery on closure. |
| Can the customer leave independently? | Stop the primary service. Give a tester the separate client and their own existing signing access in a fresh environment with unrelated balances present. | Require correct discovery, explicit selection and successful settlement without platform data or unrelated claims. |

These are proposed checks. There are no pilot results or adoption claims here.

## Scope boundary

Keep the demo to the fixed package, one release, independent discovery, recovery and verifiable receipts. A public pilot still needs wallet custody and key-loss planning, service dispute handling, secure recovery distribution, eligibility checks for mixed accounts, provider economics, asset selection and jurisdiction-specific review. Mainnet, fiat refunds, insurance, booking calendars, subscriptions, provider discovery and automatic closure detection are outside this build.

See [Interface and interaction specification](interface.md) for screen states, copy and verification. See [Engineering specification](engineering.md) for the run commands, implementation and trust boundaries.
