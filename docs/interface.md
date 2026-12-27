# Unspent · Interface specification

**User question** · “I paid for three services and used one. Where are the other two payments, and when can I get them back?”

The local React guide runs a real automated Stellar Testnet scenario. The visitor starts the run and inspects its evidence. The fixture handles both signing roles. This document maps the [runner](../demo/run.mjs) to the guide and specifies behavior for implementation and QA. Section 4 covers the [checkout](checkout.md) and [recovery](recovery.md) journeys.

## 1. Hierarchy

1. **Network and mode.** Keep “Stellar Testnet” visible. The opening disclosure reads “Automated signers · Test tokens only”. No wallet prompts, personal data or secret input.
2. **One package.** Show three numbered positions worth 2 XLM each. The example selector changes the title and illustration for **Driving**, **Salon** or **Tutoring**. This local display preference does not change the ledger terms or identify the provider. It can reset on refresh.
3. **Current decision or status.** Start with “What if they close?” and **Run the shutdown test**. During the run, explain the current operation without asking for approvals that the script already provides. **Run again** initiates a fresh scenario.
4. **Independent recovery.** Name the dependency that stopped. “The provider process has exited. A separate process is searching Stellar for unused balances.” Public Stellar access and the local guide remain available.
5. **Evidence.** **View proof** opens the receipts dialog with setup, funding, merchant payment and customer recovery links as each becomes available. Give the merchant-only rejection a separate label. An authorization rejection may have no published failure receipt. See the [test code](../demo/merchant.mjs).

## 2. Run contract and suggested copy

The [local server](../demo/server.mjs) serves the guide at `http://127.0.0.1:4173`. Read `GET /state` on mount. A deliberate start sends `POST /start` from the same origin with `x-unspent: testnet`. A 202 accepts a run. A 409 means one is already running. Attach to that run rather than starting another. Never trigger a start on page load, focus or automatic reconnect.

The server accumulates state. Read the latest snapshot and use the fields already present. Polling may miss an intermediate stage. Preserve confirmed receipts when later stages fail. Starting a new run resets all prior amounts, links and identities.

| Stage | Customer-facing status | Data and guard |
| --- | --- | --- |
| `idle` | “3 services × 2 test XLM” | Quote the proposed amount only. Nothing is locked. |
| `setup` | “Creating disposable Testnet accounts…” | Account creation may still be pending. Never show a private key. |
| `funding` | “Setting aside 6 test XLM…” | The setup hash and absolute cutoff are available. Await the funding receipt. |
| `checking` | “6 XLM locked. Can the provider collect alone?” | Funding is confirmed. All three positions are locked. |
| `paying` | “Provider-only request blocked. Both parties are signing for one service.” | Show the rejection only when `blocked` is true. The service payment is pending. |
| `paid` | “2 XLM paid to the provider. 4 XLM remain locked.” | The release hash and verified provider balance support the first paid mark. |
| `offline` | “Provider process stopped. Looking up unused balances…” | `exited` confirms process exit. Avoid claiming a network or platform shutdown. |
| `waiting` | “2 unused balances found. Recovery opens at {time}.” | Use `found`, `cutoff` and the latest ledger-derived `seconds`. Time may advance in steps. |
| `eligible` | “4 XLM available. The customer process is claiming them.” | Eligibility and submission are distinct from settlement. |
| `done` | “4 XLM recovered before fees. {net} XLM returned to the customer after a {fee} XLM fee.” | Read `net`, `fee` and `recovery` from the result. Mark one service paid and two recovered. |
| `failed` | “The demo stopped before all checks passed. Review the receipts below or start a new run.” | Preserve confirmed results. Omit the receipts instruction when none exist. A new run creates new identities. |

The [funding process](../demo/merchant.mjs) sets the demo deadline 45 seconds after a ledger close. Setup and settlement also take time. Display the actual cutoff from the run, with local date, time, zone and UTC available. The waiting period may be shorter. An estimated countdown never authorizes recovery. Only the [customer process](../demo/recover.mjs) checks ledger time and submits the claim.

### Failures and recovery

- **State unavailable.** “Can’t reach the local guide. Check that the demo server is running, then retry.” Retain the last confirmed snapshot with a stale label. A failed read does not establish a failed payment. Retry the read only.
- **Start response lost.** Recheck current state before offering another attempt. Prevent duplicate starts across repeated clicks. A page refresh attaches to the existing in-memory run while the server remains available.
- **Testnet or faucet failure.** “Check the local terminal and Testnet availability. Try a fresh run later.” Avoid guessing the cause from a generic failure. Never ask for real XLM.
- **Unexpected discovery result.** The fixture requires exactly two matching entries with a common deadline on a fresh account. An assertion failure stops the test. A production wallet must handle mixed accounts and ask for explicit selection.
- **Receipt inaccessible.** Keep the full hash selectable if copying fails or the network link is unavailable. Public Testnet history may reset. Never convert a missing record to zero.

## 3. Mantine v9 implementation map

The [dependency manifest](../package.json) pins React, Mantine Core and Mantine Hooks. The [guide](../src/main.jsx) uses MantineProvider with the grape palette, Avenir Next and system fallbacks. The [shared components](../src/ui.jsx) and [stylesheet](../src/ui.css) are used by the guide, checkout and recovery pages. The stylesheet owns the ticket shape, decorative wave, punch positions and grid. Below 821 CSS pixels the columns stack and the illustration shrinks.

| Responsibility | Component choice | Interaction detail |
| --- | --- | --- |
| Layout and type | `MantineProvider`, `Stack`, `Group`, `Title`, `Text` | Centralize theme tokens. Keep one visible main heading. Let groups wrap. |
| Package | `SegmentedControl`, `Badge`, `ThemeIcon`, `Text` | Label the service selector. Keep the three marks in place. Pair every icon with visible status text. |
| Start and busy | `Button`, `Loader`, `Group` | Show progress text in place of the start action once running. |
| Progress | Native polite live region, `Text`, `Group` | Announce stage changes. Keep repeated countdown updates outside the live region. |
| Receipts | [Modal](https://mantine.dev/core/modal/), `Stack`, `Divider`, `Anchor` | Preserve the whole selectable hash and let it wrap. A future [CopyButton](https://mantine.dev/core/copy-button/) should name which transaction it copies. |
| Failure | [Alert](https://mantine.dev/core/alert/), `Button` | Reserve the default alert role for new blocking errors. Use a persistent polite status region for routine changes. |
| Future signed review | [Modal](https://mantine.dev/core/modal/), `Checkbox`, `Button` | Review amount, account, fee, deadline and action before opening the wallet. Restore focus on dismissal. |

### Mobile, motion and accessibility

- At wide widths place the package and amounts beside the status and evidence. On phones stack them in reading order. Keep the amount, outcome and next action near the top. Never make the user swipe a carousel to see whether funds remain locked.
- Test at 320 and 390 CSS pixels, desktop width, 200% zoom and with large text. Allow labels, timestamps and hashes to wrap. Use tabular digits and preserve fee precision. Aim for 44 px touch targets and visible keyboard focus.
- Pair every color with a status word. Aim for 4.5:1 normal text contrast and 3:1 for large text, meaningful graphics and controls. Keep transaction links reachable by keyboard.
- Apply a single 160–220 ms opacity or checkmark transition **after** confirmation. No spinning money totals or animations that imply funds moved before a receipt. Honor [useReducedMotion](https://mantine.dev/hooks/use-reduced-motion/) and CSS reduced-motion preferences.
- Mount a polite status region before the first update. Announce meaningful changes once. Keep timestamps and countdown ticks out of the announcement stream. Let people hide countdown updates while keeping the deadline visible.

## 4. Wallet-backed journeys

These are built in [checkout](checkout.md) and [recovery](recovery.md), with Varial or disposable demo keys. In demo mode one person holds both keys.

**Provider** · Review a fixed offer, confirm the payout account and share the terms. At check-in before starting, sign one request bound to its balance ID and deadline. Show **Don’t start yet** until the visit reads **Paid**. A declined or expired request does not pay the provider.

**Customer** · Review the full commitment, fee, reserve, recovery time and independent exit instructions. **Lock 6 USDC** opens wallet approval. For a subsequent request, ask **“Ready to start visit 1?”**, using the visit’s number. Offer **Pay 2 USDC now** and **Not yet**. A rejection leaves funds locked. A transaction timeout requires reconciliation before retry.

**Independent client** · Discover entries with the customer’s own wallet and public network data. Verify terms and show the exact positions, gross amount, fee and net. **Take it back** precedes a separate confirmation. Show **There’s no money to take back for this wallet right now** when nothing matches. Never infer a refund from absence.

## 5. Acceptance checks

1. A clean start shows test assets, automation and all three units before any live action. Double-click and two-tab tests produce only one active run.
2. Reload during settlement. Skip an intermediate response. The correct amounts and prior receipts remain visible.
3. Advance the device clock. The UI never declares recovery until the runner confirms eligibility and settlement.
4. Interrupt state reads and restore them. A retry fetches the current run without duplicating payments. Test failure both before and after a confirmed release.
5. Compare all displayed hashes with Testnet. Verify one paid position, two recovered, provider earnings of 2 and customer net plus fee of 4. Repeat with a fresh run and verify no old links remain.
6. Walk all controls by keyboard and screen reader. Check focus, legibility, state announcements, reduced motion and the mobile layouts above. Record pass or failure against a specific build.

These checks specify release targets. Product limits and validation questions are in [Product](product.md).
