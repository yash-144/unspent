# Would an instructor offer Unspent?

**Finding.** UK driving instructors already have ways to sell prepaid lessons and receive payment one lesson at a time. There is no direct evidence yet that an instructor would switch to Unspent. No provider interviews, commitments or commercial transactions are claimed here.

Start with independent instructors who already accept payment at the start of each lesson and sell multi-lesson blocks. They have a useful comparison for both sides of the offer. The evidence below concerns driving lessons in the UK. It does not establish demand in other countries or service categories.

## What providers publish

| Source | Observed practice | Implication for Unspent |
| --- | --- | --- |
| [1st Gear Driving School, Watford](https://1stgeards.co.uk/driving-lesson-prices.html) | Accepts cash or transfer at lesson start. Advertises £72 for two hours and £340 for ten hours prepaid, subject to terms. | Five ordinary two-hour purchases at that rate total £360. The £20 difference gives a buyer a reason to prepay. Ask whether the instructor would keep a package price if the money arrived one lesson at a time. Unspent promises no discount. |
| [Instruct Me instructor FAQ](https://instructme.co.uk/driving-instructor-jobs) and [instructor terms](https://instructme.co.uk/legal/terms-and-conditions/instructor) | Students purchase packages. Instructors see package size and collect a code at the start of a lesson. The platform releases payment per verified completed lesson and handles disputes. | Customer check-in and per-lesson payouts have precedent. This is a close alternative. Its code checks attendance through the platform. Signing a payment on Stellar cannot establish attendance or quality. |
| [EzLicence UK instructor page](https://www.ezlicence.co.uk/instruct), [instructor terms](https://www.ezlicence.co.uk/terms-and-conditions-instructors) and [payment policy, clauses 16–21](https://support.ezlicence.co.uk/hc/en-gb/articles/23488271883545-EzLicence-Payment-Policy) | EzLicence reports more than 400 instructors earning on its platform. It provides learner acquisition, booking administration, automatic payment validation at scheduled lesson end, late cancellation rules and periodic payouts. | The count is vendor-reported. Participation in that bundle does not tell us whether instructors want a standalone wallet flow. Missing no-show protection and learner referrals may matter more to them than settlement speed. |
| [Wells Driver Training terms](https://www.wellsdrivertraining.co.uk/termsandconditions) | Requires advance payment for blocks and excludes partial refunds for unused hours under its published terms. | A business that relies on upfront cash or unused balances would give up those benefits. Treat this as a potential reason to reject the offer. |

## What the product has to earn

**For an instructor**, the testable benefit is seeing that a learner has funded the series before accepting the next booking. At the meeting, the instructor can ask the learner to release just that lesson and wait for a confirmed payment before teaching. If approval fails, pause the lesson. This leaves travel costs, last-minute cancellations and missed appointments exposed. A funded series does not guarantee attendance or future revenue.

**For a learner**, unused lessons can be recovered at the agreed deadline even if the school disappears. Paying at check-in shifts the risk of a failed lesson to the learner for the amount just released. Recovery covers only balances still unused. If the same price and availability are available per visit, paying as they go could be the better choice. Ask which package benefit would justify locking funds.

**For a judge**, the specific capability to examine is whether the learner can recover unspent value without cooperation from the booking operator. The [Testnet walkthrough](checkout.md) can establish the transaction behavior. It cannot show willingness to switch, time saved or a profitable business.

## Proposed pilot decision

Follow the [product validation plan](product.md#decisions-before-a-pilot). These are suggested early decision rules, not results or a representative market survey.

1. **Establish the baseline.** Ask three independent providers who set their own terms to describe their last block sale, payout dates, cancellation policy and last disputed payment. Ask five recent buyers how they chose a block or single visit. Record actual past behavior before showing the product.
2. **Compare equivalent offers.** Use each provider's own rates and dates to compare single payments, their existing block and a funded block released one lesson at a time. Ask what price and availability each option would carry. Disclose the wallet, public ledger, fees, reserve requirements, recovery deadline and lack of automatic dispute handling. Keep the Testnet demonstration separate from real prices.
3. **Rehearse both failures.** In a disposable Testnet exercise, have the customer decline before the lesson. Ask the instructor what they do next and who bears the lost slot. Then have the provider disappear after one payment. Ask the buyer to explain the recoverable amount, when they can claim, who signs and who pays the fee. Record whether they can recover unaided.
4. **Request a concrete next step.** Count a trial commitment only if the provider names the package, agrees to the disclosed timing and schedules a no-money Testnet trial. Record requested changes separately. A compliment or willingness to take a call does not count. Track attendance and completed trials separately from commitments.
5. **Decide.** If none of three providers agrees to a trial or none of five buyers chooses the funded block, revisit the offer. If fewer than four of five buyers explain recovery correctly without prompting, revise the flow. A positive result justifies further testing. It does not establish paid demand.

For each conversation, keep a private, consented record of the date, anonymous participant ID, current payment practice, choice, main objection, conditions, observed task outcome and next step. Publish only consented aggregates with denominators. Keep private records, contact details and wallet credentials out of the repository.

## Pilot on Testnet

**Status on December 27, 2026.** Six providers have been emailed one question each, two driving schools and four clinics. The clinics are two physiotherapy practices, a chiropractor and a skin clinic. No replies yet, no scheduled trials. A seventh email bounced and is not counted. No buyers have been contacted. The pilot began with driving schools only and was widened the same day, because the same offer applies to any prepaid course of visits.

| | Definition |
| --- | --- |
| Who | UK driving schools and clinics that publish their own terms, sell prepaid blocks and also take payment per visit. Chosen to include some that refund unused visits and some that do not. Then five people who bought a prepaid package in the past year. |
| What | A 25-minute call. First ten minutes on their last block sale, payout dates, cancellations and last dispute, before any demo. Then a practice package on Testnet with no money involved. |
| Rehearsals | The customer declines at check-in. The provider disappears after one paid visit. |
| Ask at the end | Would you schedule a no-money trial with one real customer? If so, on what date and with which package? |
| Counts as evidence | A dated reply from the business, or a trial with a named package and an agreed date. |
| Does not count | Interest from friends, compliments, page views, published prices, messages without a reply. |
| Stop rule | If none of the six providers schedules a trial, stop adding features and revisit the offer. |
| Records | Private and consented. Only totals with denominators are published here. |

| Outcome so far | Count |
| --- | --- |
| Providers contacted | 6 |
| Providers who replied | 0 of 6 |
| Trials scheduled | 0 of 6 |
| Buyers interviewed | 0 of 5 planned |

The desk research behind the shortlist found public prices for both payment styles at several UK schools, with differences between single and block rates of £1 to £4 an hour. That is what an instructor gives up to be paid early. It gives the first pilot question a number. Would you keep the block price if the block were visibly funded but paid one lesson at a time?
