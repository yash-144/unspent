// Offer format 5. The refund is authorized before the customer pays.
//
// One joint account issues every transaction of a pass, so all of them are
// known in advance and can be authorized by hash when the offer is made:
//
//   offer ─┬─ purchase ── visit 1 ── visit 2 ── … ── settlement
//          └─ release (nobody bought)
//
// The joint account always carries exactly one authorized settlement. It
// returns every unused visit to the customer and the deposit to the business,
// in one transaction. Each visit replaces it with one that is a visit smaller.
// After the end date anyone can send it, with no signature.
import {
  hash as sha256,
  Claimant,
  Operation,
  StrKey,
} from "@stellar/stellar-sdk";
import { network, xlm } from "../recovery/ledger.mjs";
import { stroops } from "../demo/terms.mjs";
import * as legacy from "./legacy.mjs";
import {
  build,
  cent,
  check,
  claim,
  claimed,
  clock,
  consumed,
  digest,
  exists,
  history,
  isRecovery,
  limits,
  native,
  openBalances,
  parse,
  services,
  settled,
  signature,
} from "./core.mjs";
export * from "./core.mjs";

export const version = 5;
// Seven reserves while the offer is open, plus the purchase fee. Buying frees
// two of them, which covers every later fee many times over.
export const deposit = "3.51";
// Every offer sends one stroop here, so anyone can find the passes that are
// due without a database. The address is a hash, so nobody holds its key.
export const registry = StrKey.encodeEd25519PublicKey(
  sha256("Unspent registry"),
);
// Joint sequences are fixed in advance. The account is created before
// maxLedger, so it starts below the first of them.
const start = (p) => BigInt(p.maxLedger) << 32n;
const last = 1000n;
// Older passes have no automatic refund. Everything else on them still works,
// under the rules they were made with.
export const older = (p) => p.version < version;
export const depositOf = (p) =>
  older(p) ? legacy.deposit(p.version) : deposit;
// If the automatic refund cannot run, the customer can claim alone from here.
export const fallback = (p) =>
  older(p) ? p.cutoff : p.cutoff + (p.cutoff - p.closes <= 60 ? 60 : 86400);

const authorize = (t, weight = 2) =>
  Operation.setOptions({ signer: { preAuthTx: t.hash(), weight } });

export function release(p) {
  return build({
    source: p.joint,
    sequence: start(p),
    minSequence: 1n,
    from: p.closes,
    minLedger: p.maxLedger + 1,
    ops: [Operation.accountMerge({ destination: p.provider })],
  });
}
// Same sequence as the release, so an offer is either bought or released.
export function purchase(p) {
  const claimants = [
    new Claimant(p.joint),
    new Claimant(
      p.customer,
      Claimant.predicateNot(
        Claimant.predicateBeforeAbsoluteTime(String(fallback(p))),
      ),
    ),
  ];
  return build({
    source: p.joint,
    sequence: start(p),
    minSequence: 1n,
    until: p.closes,
    ops: [
      ...Array.from({ length: p.visits }, () =>
        Operation.createClaimableBalance({
          source: p.customer,
          asset: native,
          amount: xlm(p.price),
          claimants,
        }),
      ),
      authorize(release(p), 0),
    ],
  });
}
export function balances(p) {
  const t = purchase(p);
  return Array.from({ length: p.visits }, (_, i) => t.getClaimableBalanceId(i));
}
const refund = (p, ids) => [
  ...ids.map((id) => claim(p.joint, id)),
  ...(ids.length
    ? [
        Operation.payment({
          source: p.joint,
          destination: p.customer,
          asset: native,
          amount: xlm(p.price * BigInt(ids.length)),
        }),
      ]
    : []),
  Operation.accountMerge({ source: p.joint, destination: p.provider }),
];
// Settles a pass after its first `used` visits. With every visit used there
// is nothing to refund, so the deposit is free at once.
export function settlement(p, used) {
  return build({
    source: p.joint,
    sequence: start(p) + last,
    minSequence: start(p),
    from: used < p.visits ? p.cutoff : 0,
    minLedger: p.maxLedger + 1,
    ops: refund(p, balances(p).slice(used)),
  });
}
export function offer(p, sequence) {
  const { provider, customer, joint, service, cutoff, closes } = p,
    people = [provider, customer, joint];
  check(
    new Set(people).size === 3 &&
      people.every((a) => StrKey.isValidEd25519PublicKey(a)),
    "The business and the customer need different wallets.",
  );
  check(
    Number.isInteger(service) &&
      services[service] &&
      [cutoff, closes].every(Number.isSafeInteger) &&
      closes > 0 &&
      closes <= cutoff - 60 &&
      Number.isInteger(p.maxLedger) &&
      p.maxLedger > 0 &&
      p.maxLedger < 2147483647,
  );
  check(
    Number.isInteger(p.visits) &&
      p.visits >= 1 &&
      p.visits <= limits.visits &&
      p.price >= limits.minPrice &&
      p.price <= limits.maxPrice &&
      p.price % cent === 0n,
    "Choose 1 to 20 visits at 0.10 to 9999.99 XLM each.",
  );
  const signer = (signer) => Operation.setOptions({ source: joint, signer }),
    authorized = (t) => signer({ preAuthTx: t.hash(), weight: 2 });
  return build({
    source: provider,
    sequence,
    until: closes,
    maxLedger: p.maxLedger,
    memo: `U5/${service}/${cutoff}/${p.visits}/${xlm(p.price).slice(0, -5)}`,
    ops: [
      Operation.createAccount({ destination: joint, startingBalance: deposit }),
      signer({ ed25519PublicKey: customer, weight: 1 }),
      signer({ ed25519PublicKey: provider, weight: 1 }),
      authorized(purchase(p)),
      authorized(release(p)),
      authorized(settlement(p, 0)),
      Operation.setOptions({
        source: joint,
        masterWeight: 0,
        lowThreshold: 2,
        medThreshold: 2,
        highThreshold: 2,
      }),
      Operation.payment({
        destination: registry,
        asset: native,
        amount: "0.0000001",
      }),
    ],
  });
}
// Rebuilds the offer from its public terms. Only an exact match is accepted.
export function terms(t) {
  const [prefix, service, cutoff, visits, price] = String(t.memo.value).split(
    "/",
  );
  check(
    prefix === "U5" && /^\d{1,4}\.\d\d$/.test(price),
    "Offer terms do not match.",
  );
  const p = {
    version,
    service: Number(service),
    cutoff: Number(cutoff),
    visits: Number(visits),
    price: stroops(price + "00000"),
    closes: Number(t.timeBounds?.maxTime),
    maxLedger: t.ledgerBounds?.maxLedger,
    provider: t.source,
    joint: t.operations[0]?.destination,
    customer: t.operations[1]?.signer?.ed25519PublicKey,
  };
  check(
    digest(t) === digest(offer(p, t.sequence)),
    "Offer terms do not match.",
  );
  return p;
}
const inState = (p, state) => (p.rows ?? []).filter((r) => r.state === state);
export const used = (p) => inState(p, "Paid").length;
export const unused = (p) => inState(p, "Reserved").map((r) => r.id);

// Visits are paid in order, so the settlement that replaces the current one
// is always known.
export function visit(p, index, sequence) {
  check(
    BigInt(sequence) > start(p) && BigInt(sequence) < start(p) + last,
    "This pass can’t take more payments.",
  );
  return build({
    source: p.joint,
    sequence,
    until: p.cutoff - 1,
    ops: [
      claim(p.joint, balances(p)[index]),
      Operation.payment({
        source: p.joint,
        destination: p.provider,
        asset: native,
        amount: xlm(p.price),
      }),
      authorize(settlement(p, index), 0),
      authorize(settlement(p, index + 1)),
    ],
  });
}
// The only payment that is valid right now, whatever the format of the pass.
export function nextVisit(p) {
  const [id] = unused(p);
  check(id, "Every visit on this pass is already paid.");
  return older(p)
    ? legacy.visit(p, id, nextOf(p))
    : visit(p, used(p), nextOf(p));
}
export function approveRequest(p, t) {
  check(
    p.rows &&
      p.now < p.cutoff &&
      t.signatures.length === 1 &&
      unused(p).length &&
      digest(t) === digest(nextVisit(p)),
    "This payment link is old or already used.",
  );
  signature(t, p.provider);
}
const nextOf = (p) => String(BigInt(p.sequence) + 1n);

// Both people can end a pass before its end date. The customer gets every
// unused visit back and the business gets the deposit.
export function ending(p, ids, sequence) {
  if (older(p)) return legacy.endPass(p, ids, sequence);
  return build({
    source: p.joint,
    sequence,
    until: ids.length ? p.cutoff - 1 : 0,
    minLedger: p.maxLedger + 1,
    ops: refund(p, ids),
  });
}
// After the end date only a deposit can be left to agree on.
export const refundable = (p) => (p.now < p.cutoff ? unused(p) : []);
export const isEnding = (t) => t.operations.at(-1)?.type === "accountMerge";
// Whoever proposed the ending has signed it. Returns "provider" or "customer".
export function proposer(p, t) {
  check(t.signatures.length === 1, "Expected one signature on this request.");
  for (const role of ["provider", "customer"])
    try {
      signature(t, p[role]);
      return role;
    } catch {}
  throw Error("The signature on this link isn’t right. Ask for a new link.");
}
export function approveEnding(p, t, address) {
  check(
    !p.merged &&
      p.rows &&
      digest(t) === digest(ending(p, refundable(p), nextOf(p))),
    "This link is old, or a visit was paid after it was sent. Ask for a new one.",
  );
  check(
    p[proposer(p, t)] !== address,
    "The other person has to agree to this.",
  );
}
// The authorized transaction that can run right now, if there is one. It
// carries its own approval, so whoever sends it signs nothing.
export function due(p) {
  if (
    p.version < 2 ||
    p.merged ||
    p.spent ||
    p.blocked ||
    p.ledger <= p.maxLedger
  )
    return null;
  // On an older pass only the deposit returns by itself.
  if (older(p)) return p.now >= p.cutoff ? legacy.mergeReserve(p) : null;
  if (!p.rows) return p.now >= p.closes ? release(p) : null;
  const left = unused(p).length;
  if (left && p.now < p.cutoff) return null;
  // Once the customer has claimed alone, the settlement can only fail.
  return used(p) + left === p.visits ? settlement(p, used(p)) : null;
}
// The deposit missed its automatic return, so it takes both people to free it.
export const stranded = (p) =>
  !!p.rows &&
  !p.merged &&
  p.now >= p.cutoff &&
  (p.spent ||
    p.blocked ||
    (!older(p) && p.rows.some((r) => r.state === "Recovered")));
// Returns true when the settlement was already used up by a failed attempt.
export function verifyJoint(p, account, settledVisits) {
  const expected = new Map([
    [p.customer, 1],
    [p.provider, 1],
  ]);
  const preAuth = (t) => StrKey.encodePreAuthTx(t.hash());
  const current = preAuth(settlement(p, settledVisits ?? 0));
  expected.set(current, 2);
  if (settledVisits == null) {
    expected.set(preAuth(purchase(p)), 2);
    expected.set(preAuth(release(p)), 2);
  }
  const live = account.signers.filter((s) => s.weight > 0),
    spent = !live.some((s) => s.key === current);
  check(
    account.id === p.joint &&
      live.length === expected.size - (spent ? 1 : 0) &&
      live.every((s) => expected.get(s.key) === s.weight) &&
      ["low_threshold", "med_threshold", "high_threshold"].every(
        (k) => account.thresholds[k] === 2,
      ),
    "Joint account authority changed.",
  );
  return spent;
}
// Names what a transaction of the joint account did to one visit.
function outcome(p, index, t) {
  const same = (other) => digest(t) === digest(other),
    ids = claimed(t);
  if (isEnding(t))
    return same(settlement(p, p.visits - ids.length)) ||
      same(ending(p, ids, t.sequence))
      ? "Refunded"
      : "Needs review";
  return same(visit(p, index, t.sequence)) ? "Paid" : "Needs review";
}
async function readRows(p, txs) {
  const ids = balances(p),
    open = await openBalances(p);
  return Promise.all(
    ids.map(async (id, i) => {
      const own = txs.find((t) => claimed(t).includes(id));
      if (own) return { id, state: outcome(p, i, own), hash: digest(own) };
      if (open.has(id)) return { id, state: "Reserved" };
      const other = await consumed(id);
      if (!other) return { id, state: "Reserved" };
      return {
        id,
        state: isRecovery(p, other) ? "Recovered" : "Needs review",
        hash: digest(other),
      };
    }),
  );
}
async function deposited(p, h) {
  const { records } = await network
    .effects()
    .forTransaction(h)
    .limit(200)
    .call();
  const credit = records.find(
    (e) => e.type === "account_credited" && e.account === p.provider,
  );
  check(credit, "Missing deposit receipt.");
  return stroops(credit.amount);
}
// Every step of a pass is a transaction of its joint account, so one list of
// confirmed transactions is the whole history.
async function readPass(p) {
  const txs = (await history(p.joint)).map(settled).filter(
    (t) =>
      // Other people can send money here. Only the account's own steps count.
      t.source === p.joint,
  );
  const bought = txs.find((t) => digest(t) === digest(purchase(p))),
    closed = txs.find(isEnding),
    state = await clock(),
    result = { ...p, ...state };
  if (bought) {
    result.rows = await readRows(p, txs);
    result.funding = digest(bought);
  }
  if (closed) {
    const h = digest(closed);
    result.merged = h;
    result.returned = await deposited(p, h);
    result.automatic =
      !!bought &&
      h === digest(settlement(p, p.visits - claimed(closed).length));
    return result;
  }
  const account = await network.loadAccount(p.joint);
  result.sequence = account.sequence;
  result.spent = verifyJoint(p, account, bought ? used(result) : undefined);
  // The refund and the deposit travel together, so a closed wallet on either
  // side stops both. The customer then claims alone.
  if (bought && result.now >= p.cutoff)
    result.blocked = !(
      await Promise.all([p.provider, p.customer].map(exists))
    ).every(Boolean);
  return result;
}
export async function read(hash) {
  check(
    /^[0-9a-f]{64}$/.test(hash),
    "This link isn’t complete. Copy it again.",
  );
  const r = await network.transactions().transaction(hash).call(),
    t = parse(r.envelope_xdr);
  check(r.successful && digest(t) === hash);
  if (!String(t.memo.value).startsWith("U5/")) return legacy.read(r, t);
  const p = terms(t),
    created = Date.parse(r.created_at) / 1000;
  check(
    p.cutoff <= created + limits.days * 86400 && p.closes <= created + 86400,
    "Offer exceeds the maximum Testnet window.",
  );
  check(
    p.maxLedger > r.ledger_attr && p.maxLedger <= r.ledger_attr + 12,
    "Unexpected setup window.",
  );
  return readPass(p);
}
