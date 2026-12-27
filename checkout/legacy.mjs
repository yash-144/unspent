// Offer formats 1 to 4. New offers use protocol.mjs. These stay so that every
// recorded pass can still be opened and checked against its own rules.
import { Claimant as C, Operation as O, StrKey } from "@stellar/stellar-sdk";
import { network, xlm } from "../recovery/ledger.mjs";
import { stroops } from "../demo/terms.mjs";
import * as core from "./core.mjs";
import {
  cent,
  check,
  claimed,
  clock,
  consumed,
  digest,
  exists,
  isRecovery,
  limits,
  native,
  openBalances,
  services,
  settled,
} from "./core.mjs";

// Offers before version 3 were always three visits of 2 XLM.
const classic = { visits: 3, price: 20000000n };
// Format 4 check-ins are issued by the joint account, which pays their fees.
// The deposit covers its 2.5 XLM reserve plus every fee at the limit.
const latest = 4;
export const deposit = (version = latest) =>
  ({ 1: "2", 2: "2.501", 3: "2.501" })[version] ?? "2.505";
// The account whose next sequence number a check-in uses. With the joint
// account, a provider's other customers and payments cannot void a request.
export const issuer = (p) => (p.version < 4 ? p.provider : p.joint);
const build = (source, sequence, until, ops, memo, maxLedger) =>
  core.build({ source, sequence, until, ops, memo, maxLedger });
// The account is created before maxLedger, so its initial sequence is
// below this fixed target. The merge can execute only in a later ledger.
export function mergeReserve({ joint, provider, cutoff, maxLedger }) {
  check(Number.isInteger(maxLedger) && maxLedger > 0 && maxLedger < 2147483647);
  return core.build({
    source: joint,
    sequence: BigInt(maxLedger) << 32n,
    minSequence: 1n,
    from: cutoff,
    minLedger: maxLedger + 1,
    ops: [O.accountMerge({ destination: provider })],
  });
}
export function reclaimTicket(p, seq) {
  return core.build({
    source: p.provider,
    sequence: seq,
    from: p.closes,
    ops: [O.claimClaimableBalance({ balanceId: p.ticket })],
  });
}
export function offer(p, seq) {
  const { provider, customer, joint, service, cutoff, maxLedger } = p;
  const version = p.version ?? latest,
    modern = version !== 1;
  const before = C.predicateBeforeAbsoluteTime(String(p.closes));
  check(
    new Set([provider, customer, joint]).size === 3 &&
      [provider, customer, joint].every((a) =>
        StrKey.isValidEd25519PublicKey(a),
      ),
    "The business and the customer need different wallets.",
  );
  check(
    Number.isInteger(service) &&
      services[service] &&
      Number.isSafeInteger(cutoff) &&
      cutoff > 120 &&
      Number.isSafeInteger(p.closes) &&
      p.closes > 0 &&
      p.closes <= cutoff - 60,
  );
  if (version >= 3)
    check(
      Number.isInteger(p.visits) &&
        p.visits >= 1 &&
        p.visits <= limits.visits &&
        p.price >= limits.minPrice &&
        p.price <= limits.maxPrice &&
        p.price % cent === 0n,
      "Choose 1 to 20 visits at 0.10 to 9999.99 each.",
    );
  else
    check(
      p.visits === classic.visits &&
        p.price === classic.price &&
        p.closes === cutoff - 60,
    );
  return build(
    provider,
    seq,
    p.closes,
    [
      O.createAccount({
        destination: joint,
        startingBalance: deposit(version),
      }),
      O.setOptions({
        source: joint,
        signer: { ed25519PublicKey: customer, weight: 1 },
      }),
      ...(modern
        ? [
            O.setOptions({
              source: joint,
              signer: { preAuthTx: mergeReserve(p).hash(), weight: 2 },
            }),
          ]
        : []),
      O.setOptions({
        source: joint,
        signer: { ed25519PublicKey: provider, weight: 1 },
        masterWeight: 0,
        lowThreshold: 2,
        medThreshold: 2,
        highThreshold: 2,
      }),
      O.createClaimableBalance({
        asset: native,
        amount: "0.0000001",
        claimants: modern
          ? [new C(customer, before), new C(provider, C.predicateNot(before))]
          : [new C(customer)],
      }),
    ],
    version >= 3
      ? `U${version}/${service}/${cutoff}/${p.visits}/${xlm(p.price).slice(0, -5)}`
      : `Unspent${version}/${service}/${cutoff}`,
    modern ? maxLedger : undefined,
  );
}
export function terms(t) {
  const [prefix, service, cutoff, visits, price] = String(t.memo.value).split(
    "/",
  );
  const version = { Unspent1: 1, Unspent2: 2, U3: 3, U4: 4 }[prefix];
  check(
    version && (version < 3 || /^\d{1,4}\.\d\d$/.test(price)),
    "Offer terms do not match.",
  );
  const index = version === 1 ? 3 : 4;
  const p = {
    version,
    ...(version >= 3
      ? { visits: Number(visits), price: stroops(price + "00000") }
      : classic),
    closes: Number(t.timeBounds?.maxTime),
    maxLedger: t.ledgerBounds?.maxLedger,
    provider: t.source,
    customer: t.operations[index]?.claimants?.[0]?.destination,
    joint: t.operations[0]?.destination,
    service: Number(service),
    cutoff: Number(cutoff),
    ticket: t.getClaimableBalanceId(index),
  };
  check(
    digest(t) === digest(offer(p, t.sequence)),
    "Offer terms do not match.",
  );
  return p;
}
export function verifyJoint(p, a) {
  const live = a.signers.filter((s) => s.weight > 0);
  check(
    a.id === p.joint &&
      live.length === (p.version === 1 || p.spent ? 2 : 3) &&
      (p.version === 1 ||
        p.spent ||
        live.some(
          (s) =>
            s.weight === 2 &&
            s.key === StrKey.encodePreAuthTx(mergeReserve(p).hash()),
        )) &&
      [p.customer, p.provider].every((k) =>
        live.some((s) => s.key === k && s.weight === 1),
      ) &&
      ["low_threshold", "med_threshold", "high_threshold"].every(
        (k) => a.thresholds[k] === 2,
      ),
    "This pass was changed outside Unspent, so we can’t show it safely.",
  );
}
export function fund(p, seq) {
  const early = C.predicateBeforeAbsoluteTime(String(p.cutoff));
  return build(p.customer, seq, p.closes, [
    O.claimClaimableBalance({ balanceId: p.ticket }),
    ...Array.from({ length: p.visits }, () =>
      O.createClaimableBalance({
        asset: native,
        amount: xlm(p.price),
        claimants: [
          new C(p.joint, early),
          new C(p.customer, C.predicateNot(early)),
        ],
      }),
    ),
  ]);
}
export function visit(p, id, seq) {
  return build(issuer(p), seq, p.cutoff - 1, [
    O.claimClaimableBalance({ source: p.joint, balanceId: id }),
    O.payment({
      source: p.joint,
      destination: p.provider,
      amount: xlm(p.price),
      asset: native,
    }),
  ]);
}
// Both people can end a pass before its deadline. In one transaction the
// customer gets every listed unpaid visit back and the provider gets the
// deposit. With no visits left it only returns the deposit.
export function endPass(p, ids, seq) {
  check(p.version >= 4, "This offer was made before early endings.");
  return build(p.joint, seq, ids.length ? p.cutoff - 1 : 0, [
    ...ids.map((balanceId) =>
      O.claimClaimableBalance({ source: p.joint, balanceId }),
    ),
    ...(ids.length
      ? [
          O.payment({
            source: p.joint,
            destination: p.customer,
            amount: xlm(p.price * BigInt(ids.length)),
            asset: native,
          }),
        ]
      : []),
    O.accountMerge({ source: p.joint, destination: p.provider }),
  ]);
}
// Reads the transaction that closed the joint account, however it was closed.
async function closure(p, h) {
  let r;
  try {
    r = await network.transactions().transaction(h).call();
  } catch (e) {
    if (e.response?.status === 404) return null;
    throw e;
  }
  if (digest(settled(r)) !== h) return null;
  // The setup authorization works once, even when it fails.
  if (!r.successful) return { spent: h };
  // Read what arrived. Fees depend on the check-ins and on who paid them.
  const { records } = await network
    .effects()
    .forTransaction(h)
    .limit(200)
    .call();
  const credit = records.find(
    (e) => e.type === "account_credited" && e.account === p.provider,
  );
  check(credit, "Missing reserve receipt.");
  return { merged: h, returned: stroops(credit.amount) };
}
export const endedBy = (p, t) =>
  p.version >= 4 && digest(t) === digest(endPass(p, claimed(t), t.sequence));
// With every visit already paid, an early ending claims no balance. Look for
// it among the joint account's own transactions.
async function findEnding(p) {
  const { records } = await network
    .transactions()
    .forAccount(p.joint)
    .order("desc")
    .limit(200)
    .call();
  const r = records.find((r) => r.successful && endedBy(p, settled(r)));
  return r && digest(settled(r));
}
async function readJoint(p) {
  let account;
  try {
    account = await network.loadAccount(p.joint);
    verifyJoint(p, account);
    p.sequence = account.sequence;
    return;
  } catch (e) {
    // Only a missing or changed account can mean closure. Report outages as is.
    const status = e.response?.status;
    if (p.version < 2 || (e.response && status !== 404)) throw e;
    let closed = await closure(p, digest(mergeReserve(p)));
    if (closed?.spent && account) {
      // The return ran once and failed, for example because the provider had
      // closed their account. Both people still control the joint account.
      verifyJoint({ ...p, spent: true }, account);
      p.sequence = account.sequence;
    } else if (!closed?.merged && p.version >= 4) {
      const ending = await findEnding(p);
      closed = ending && (await closure(p, ending));
    }
    if (!closed) throw e;
    Object.assign(p, closed);
  }
}
export async function read(r, t) {
  const p = terms(t);
  const created = Date.parse(r.created_at) / 1000;
  check(
    p.cutoff <= created + (p.version < 3 ? 600 : limits.days * 86400) &&
      p.closes <= created + 86400,
    "Offer exceeds the maximum Testnet window.",
  );
  if (p.version >= 2) {
    check(
      p.maxLedger > r.ledger_attr && p.maxLedger <= r.ledger_attr + 12,
      "Unexpected cleanup window.",
    );
  }
  await readJoint(p);
  // Before format 4 a visit used the provider's own next sequence number.
  if (p.version < 4 && !p.merged && (await exists(p.provider)))
    p.sequence = (await network.loadAccount(p.provider)).sequence;
  const funding = await consumed(p.ticket);
  if (
    funding &&
    p.version >= 2 &&
    digest(funding) === digest(reclaimTicket(p, funding.sequence))
  )
    return { ...p, reclaimed: digest(funding), ...(await clock()) };
  if (!funding) return { ...p, ...(await clock()) };
  // An out-of-band ticket claim must not hide the provider's exit.
  if (digest(funding) !== digest(fund(p, funding.sequence)))
    return { ...p, externalTicket: digest(funding), ...(await clock()) };
  // An ID missing from this list still needs its claim transaction. A missing
  // balance alone never counts as paid or recovered.
  const open = await openBalances(p);
  const rows = await Promise.all(
    Array.from({ length: p.visits }, async (_, i) => {
      const id = funding.getClaimableBalanceId(i + 1),
        tx = open.has(id) ? null : await consumed(id);
      if (!tx) return { id, state: "Reserved" };
      const paid = digest(tx) === digest(visit(p, id, tx.sequence));
      return {
        id,
        state: paid
          ? "Paid"
          : isRecovery(p, tx)
            ? "Recovered"
            : endedBy(p, tx)
              ? "Refunded"
              : "Needs review",
        hash: digest(tx),
      };
    }),
  );
  return { ...p, ...(await clock()), rows, funding: digest(funding) };
}
