// Offer formats 5 to 7. The refund is authorized before the customer pays.
//
// One joint account issues every transaction of a pass, so all of them are
// known in advance and can be authorized by hash when the offer is made:
//
//   offer ─┬─ purchase ── visit 1 ── … ── settlement ── deposit return
//          └─ release (nobody bought)
//
// The joint account always carries exactly one authorized settlement. It
// returns every unused visit to the customer. Each visit replaces it with one
// that is a visit smaller. After the end date anyone can send it, with no
// signature.
//
// Since format 6 prices are in USDC, and the pass returns the deposit in a transaction of its
// own, which only becomes valid once the settlement has been tried. So the
// refund needs nothing from the business, not even an open wallet. Format 5 is
// priced in XLM and does both in one transaction.
//
// Format 7 fixes two faults in the purchase. Stellar refused it for about ten
// seconds around maxLedger, and one that failed kept the deposit locked in. It
// also lets the business take its own deposit back when the automatic return
// was wasted.
import {
  hash as sha256,
  Claimant,
  Operation,
  StrKey,
} from "@stellar/stellar-sdk";
import { network, usdc, xlm } from "../recovery/ledger.mjs";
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
  receives,
  services,
  settled,
  signature,
} from "./core.mjs";
export * from "./core.mjs";

export const version = 7;
// Eight reserves while the offer is open. Buying frees one, which each step
// borrows to accept USDC. The rest covers every fee many times over.
export const deposit = "4.10";
// Every offer sends one stroop here, so anyone can find the passes that are
// due without a database. The address is a hash, so nobody holds its key.
export const registry = StrKey.encodeEd25519PublicKey(
  sha256("Unspent registry"),
);
const last = 1000n;
// Older passes have no automatic refund. Everything else on them still works,
// under the rules they were made with.
export const older = (p) => p.version < 5;
// Since format 6 the deposit no longer travels with the refund. A draft has no
// version yet and becomes the newest one.
const separate = (p) => !(p.version < 6);
// Fixes to the purchase, and a way for the business to reclaim its deposit.
const guarded = (p) => !(p.version < 7);
// Joint sequences are fixed in advance. The account is created before
// maxLedger, so it starts below the first of them. Stellar refuses a number
// equal to ledger << 32 during that ledger, so format 7 starts one higher.
const start = (p) => (BigInt(p.maxLedger) << 32n) + (guarded(p) ? 1n : 0n);
export const unit = (p) => (separate(p) ? "USDC" : "XLM");
export const assetOf = (p) => (separate(p) ? usdc : native);
export const depositOf = (p) =>
  older(p)
    ? legacy.deposit(p.version)
    : ({ 5: "3.51", 6: "3.60" }[p.version] ?? deposit);
// Offers can be signed for this many ledgers, about five seconds each.
export const patience = (p) => (separate(p) ? 24 : 12);
// If the automatic refund cannot run, the customer can claim alone from here.
export const fallback = (p) =>
  older(p) ? p.cutoff : p.cutoff + (p.cutoff - p.closes <= 60 ? 60 : 86400);

const authorize = (t, weight = 2) =>
  Operation.setOptions({ signer: { preAuthTx: t.hash(), weight } });
const merge = (p) =>
  Operation.accountMerge({ source: p.joint, destination: p.provider });

// The joint account accepts USDC only inside a transaction that uses it. If it
// always did, a stranger could send it a coin, and an account that holds USDC
// can never be closed, so the deposit would be stuck.
const accepting = (p, ops) =>
  separate(p)
    ? [
        Operation.changeTrust({ source: p.joint, asset: usdc }),
        ...ops,
        Operation.changeTrust({ source: p.joint, asset: usdc, limit: "0" }),
      ]
    : ops;
// Takes these visits out of the joint account's reach and pays them to one
// person.
const pay = (p, ids, destination) =>
  ids.length
    ? accepting(p, [
        ...ids.map((id) => claim(p.joint, id)),
        Operation.payment({
          source: p.joint,
          destination,
          asset: assetOf(p),
          amount: xlm(p.price * BigInt(ids.length)),
        }),
      ])
    : [];

// Buying removes this authorization, so an offer is either bought or released.
// It has a number of its own, because a purchase that fails uses its number.
export function release(p) {
  return build({
    source: p.joint,
    sequence: start(p) + (guarded(p) ? 1n : 0n),
    minSequence: 1n,
    from: p.closes,
    minLedger: p.maxLedger + 1,
    ops: [Operation.accountMerge({ destination: p.provider })],
  });
}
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
          asset: assetOf(p),
          amount: xlm(p.price),
          claimants,
        }),
      ),
      authorize(release(p), 0),
      ...(separate(p) ? [authorize(depositReturn(p))] : []),
    ],
  });
}
export function balances(p) {
  const t = purchase(p);
  return Array.from({ length: p.visits }, (_, i) => t.getClaimableBalanceId(i));
}
// Its sequence number follows the settlement's, so the deposit cannot leave
// before the refund was sent. A settlement that fails uses its number too, and
// the customer then claims alone without needing this account.
export function depositReturn(p) {
  return build({
    source: p.joint,
    sequence: start(p) + last + 1n,
    minLedger: p.maxLedger + 1,
    ops: [merge(p)],
  });
}
// Anyone can waste the automatic return while the business has no wallet. This
// one also needs the business's signature, so only the business can use it. It
// waits for the settlement, so it cannot get ahead of the refund either.
export function reclaim(p) {
  return build({
    source: p.joint,
    sequence: start(p) + last + 2n,
    minSequence: start(p) + last,
    minLedger: p.maxLedger + 1,
    extraSigner: p.provider,
    ops: [merge(p)],
  });
}
// Settles a pass after its first `used` visits. With every visit used there
// is nothing to refund, so the deposit is free at once.
export function settlement(p, used) {
  const ids = balances(p).slice(used);
  return build({
    source: p.joint,
    sequence: start(p) + last,
    minSequence: start(p),
    from: used < p.visits ? p.cutoff : 0,
    minLedger: p.maxLedger + 1,
    ops: [
      ...pay(p, ids, p.customer),
      ...(ids.length && separate(p) ? [] : [merge(p)]),
    ],
  });
}
export function offer(draft, sequence) {
  const p = { version, ...draft };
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
    "Choose 1 to 20 visits at 0.10 to 9999.99 each.",
  );
  const signer = (signer) => Operation.setOptions({ source: joint, signer }),
    authorized = (t) => signer({ preAuthTx: t.hash(), weight: 2 });
  return build({
    source: provider,
    sequence,
    until: closes,
    maxLedger: p.maxLedger,
    memo: `U${p.version}/${service}/${cutoff}/${p.visits}/${xlm(p.price).slice(0, -5)}`,
    ops: [
      Operation.createAccount({
        destination: joint,
        startingBalance: depositOf(p),
      }),
      signer({ ed25519PublicKey: customer, weight: 1 }),
      signer({ ed25519PublicKey: provider, weight: 1 }),
      authorized(purchase(p)),
      authorized(release(p)),
      authorized(settlement(p, 0)),
      ...(guarded(p) ? [authorized(reclaim(p))] : []),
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
      // The business is paid in USDC, so its wallet has to accept it.
      ...(separate(p) ? [Operation.changeTrust({ asset: usdc })] : []),
    ],
  });
}
// Rebuilds the offer from its public terms. Only an exact match is accepted.
export function terms(t) {
  const [prefix, service, cutoff, visits, price] = String(t.memo.value).split(
    "/",
  );
  check(
    /^U[567]$/.test(prefix) && /^\d{1,4}\.\d\d$/.test(price),
    "Offer terms do not match.",
  );
  const p = {
    version: Number(prefix[1]),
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
      ...pay(p, [balances(p)[index]], p.provider),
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
    ops: [...pay(p, ids, p.customer), merge(p)],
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
const claimedAlone = (p) => inState(p, "Recovered").length > 0;
// The customer's wallet can't take the money, or part of it was already
// claimed, so the settlement can only fail.
export const futile = (p) => !!p.blocked || claimedAlone(p);

// The authorized transaction that can run right now, if there is one. It
// carries its own approval, so whoever sends it signs nothing.
export function due(p) {
  if (p.version < 2 || p.merged || p.lost || p.ledger <= p.maxLedger)
    return null;
  // On an older pass only the deposit returns by itself.
  if (older(p))
    return p.now >= p.cutoff && !p.spent ? legacy.mergeReserve(p) : null;
  if (!p.rows) {
    if (p.now < p.closes) return null;
    if (!p.released && !p.spent) return p.away ? null : release(p);
    // The release was wasted. With no visits to refund the settlement can only
    // fail, and that opens the way for the business to reclaim its deposit.
    return !p.spent && p.now >= p.cutoff ? settlement(p, 0) : null;
  }
  if (p.reclaimable) return null;
  if (p.spent) return separate(p) && !p.away ? depositReturn(p) : null;
  if (used(p) === p.visits) return p.away ? null : settlement(p, p.visits);
  if (p.now < p.cutoff) return null;
  // In format 6 a futile settlement still frees the deposit, and it costs the
  // customer nothing once they can claim alone.
  if (futile(p) && !(separate(p) && p.now >= fallback(p))) return null;
  return settlement(p, used(p));
}
// Whether the transaction that is due is expected to fail.
export const doomed = (p) =>
  !older(p) &&
  digest(due(p)) === digest(settlement(p, used(p))) &&
  (!p.rows || futile(p));
// The refund can't arrive by itself, so the customer claims it alone.
export const byHand = (p) =>
  p.now >= p.cutoff &&
  unused(p).length > 0 &&
  (older(p) || !!p.merged || !!p.spent || futile(p));
// The deposit missed its automatic return, so it takes both people to free it.
export const stranded = (p) =>
  !!p.rows &&
  !p.merged &&
  p.now >= p.cutoff &&
  (!!p.lost || (!separate(p) && (!!p.spent || futile(p))));
// Returns the names of the authorized transactions that were already used up.
// Each works once, even when it fails. Anything unexpected is refused.
export function verifyJoint(p, account, paid) {
  const bought = paid != null,
    authorized = {
      ...(!bought && { purchase: purchase(p), release: release(p) }),
      settlement: settlement(p, paid ?? 0),
      ...(bought && separate(p) && { depositReturn: depositReturn(p) }),
      ...(guarded(p) && { reclaim: reclaim(p) }),
    };
  const live = account.signers.filter((s) => s.weight > 0),
    has = (key, weight) =>
      live.some((s) => s.key === key && s.weight === weight),
    names = Object.keys(authorized),
    gone = names.filter(
      (name) => !has(StrKey.encodePreAuthTx(authorized[name].hash()), 2),
    ),
    needs = (name, ...earlier) =>
      !gone.includes(name) || earlier.some((e) => gone.includes(e));
  check(
    account.id === p.joint &&
      live.length === 2 + names.length - gone.length &&
      [p.customer, p.provider].every((key) => has(key, 1)) &&
      // Their sequence numbers only allow this order.
      (bought || needs("settlement", "purchase", "release")) &&
      needs("depositReturn", "settlement") &&
      needs("reclaim", "settlement") &&
      ["low_threshold", "med_threshold", "high_threshold"].every(
        (k) => account.thresholds[k] === 2,
      ),
    "This pass was changed outside Unspent, so we can’t show it safely.",
  );
  return gone;
}
// Names what a transaction of the joint account did to one visit.
function outcome(p, index, t) {
  const same = (other) => digest(t) === digest(other),
    ids = claimed(t);
  if (
    same(settlement(p, p.visits - ids.length)) ||
    same(ending(p, ids, t.sequence))
  )
    return "Refunded";
  return BigInt(t.sequence) < start(p) + last &&
    same(visit(p, index, t.sequence))
    ? "Paid"
    : "Needs review";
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
// What the used-up authorizations mean for the pass.
export function usedUp(p, gone, bought) {
  const has = (name) => gone.includes(name),
    // Before format 7 a failed purchase used the number the release needs.
    released = has("release") || (!guarded(p) && has("purchase")),
    wasted = !bought || !separate(p) || has("depositReturn");
  return {
    failed: !bought && has("purchase"),
    released,
    spent: has("settlement"),
    // Only the business's own signature is missing.
    reclaimable: guarded(p) && has("settlement") && wasted && !has("reclaim"),
    // Nothing is left to use, so both people have to sign.
    lost: guarded(p)
      ? has("reclaim")
      : bought
        ? has("settlement") && wasted
        : released,
  };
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
  const settledAs = bought && digest(settlement(p, used(result)));
  result.automatic = txs.some((t) => digest(t) === settledAs);
  if (closed) {
    result.merged = digest(closed);
    result.returned = await deposited(p, result.merged);
    return result;
  }
  const account = await network.loadAccount(p.joint),
    gone = verifyJoint(p, account, bought ? used(result) : undefined);
  result.sequence = account.sequence;
  Object.assign(result, usedUp(p, gone, !!bought));
  return Object.assign(result, await obstacles(result));
}
// A closed wallet, or one that stopped accepting USDC, makes a payment fail.
// Look before anything is sent, because each authorization works only once.
async function obstacles(p) {
  if (!p.rows && p.now < p.closes) return {};
  // The customer only has to be able to receive once the refund can run.
  const left = p.now >= p.cutoff ? unused(p).length : 0,
    owed = p.price * BigInt(left),
    [business, customer] = await Promise.all([
      exists(p.provider),
      !owed || receives(p.customer, assetOf(p), owed),
    ]);
  return {
    away: !business,
    blocked:
      !customer || (!separate(p) && !!p.rows && p.now >= p.cutoff && !business),
  };
}
export async function read(hash) {
  check(
    /^[0-9a-f]{64}$/.test(hash),
    "This link isn’t complete. Copy it again.",
  );
  const r = await network.transactions().transaction(hash).call(),
    t = parse(r.envelope_xdr);
  check(r.successful && digest(t) === hash);
  if (!/^U[567]\//.test(String(t.memo.value))) return legacy.read(r, t);
  const p = terms(t),
    created = Date.parse(r.created_at) / 1000;
  check(
    p.cutoff <= created + limits.days * 86400 && p.closes <= created + 86400,
    "Offer exceeds the maximum Testnet window.",
  );
  check(
    p.maxLedger > r.ledger_attr && p.maxLedger <= r.ledger_attr + patience(p),
    "Unexpected setup window.",
  );
  return readPass(p);
}
