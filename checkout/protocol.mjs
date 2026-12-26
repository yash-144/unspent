import {
  Account,
  Asset,
  Claimant as C,
  Keypair,
  Memo,
  Networks,
  Operation as O,
  StrKey,
  TransactionBuilder as B,
} from "@stellar/stellar-sdk";
import { network } from "../recovery/ledger.mjs";
import { unit } from "../demo/terms.mjs";
export const services = [
  "Driving lessons",
  "Salon visits",
  "Tutoring sessions",
];
const native = Asset.native(),
  fee = "1000",
  net = Networks.TESTNET;
export const parse = (x) => B.fromXDR(x, net),
  digest = (t) => t.hash().toString("hex");
export function check(ok, message = "Unexpected transaction. Nothing signed.") {
  if (!ok) throw Error(message);
}
function build(source, seq, end, ops, memo) {
  const b = new B(new Account(source, String(BigInt(seq) - 1n)), {
    fee,
    networkPassphrase: net,
    timebounds: { minTime: 0, maxTime: end },
  });
  if (memo) b.addMemo(Memo.text(memo));
  for (const op of ops) b.addOperation(op);
  return b.build();
}
export function offer({ provider, customer, joint, service, cutoff }, seq) {
  check(
    new Set([provider, customer, joint]).size === 3 &&
      [provider, customer, joint].every((a) =>
        StrKey.isValidEd25519PublicKey(a),
      ),
    "Choose distinct Testnet accounts.",
  );
  check(
    Number.isInteger(service) &&
      services[service] &&
      Number.isSafeInteger(cutoff) &&
      cutoff > 120,
  );
  return build(
    provider,
    seq,
    cutoff - 60,
    [
      O.createAccount({ destination: joint, startingBalance: "2" }),
      O.setOptions({
        source: joint,
        signer: { ed25519PublicKey: customer, weight: 1 },
      }),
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
        claimants: [new C(customer)],
      }),
    ],
    `Unspent1/${service}/${cutoff}`,
  );
}
export function terms(t) {
  const [, service, cutoff] = String(t.memo.value).split("/");
  const p = {
    provider: t.source,
    customer: t.operations[3]?.claimants?.[0]?.destination,
    joint: t.operations[0]?.destination,
    service: Number(service),
    cutoff: Number(cutoff),
    ticket: t.getClaimableBalanceId(3),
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
      live.length === 2 &&
      [p.customer, p.provider].every((k) =>
        live.some((s) => s.key === k && s.weight === 1),
      ) &&
      ["low_threshold", "med_threshold", "high_threshold"].every(
        (k) => a.thresholds[k] === 2,
      ),
    "Joint account authority changed.",
  );
}
export function fund(p, seq) {
  const early = C.predicateBeforeAbsoluteTime(String(p.cutoff));
  return build(p.customer, seq, p.cutoff - 60, [
    O.claimClaimableBalance({ balanceId: p.ticket }),
    ...[0, 1, 2].map(() =>
      O.createClaimableBalance({
        asset: native,
        amount: unit,
        claimants: [
          new C(p.joint, early),
          new C(p.customer, C.predicateNot(early)),
        ],
      }),
    ),
  ]);
}
export function visit(p, id, seq) {
  return build(p.provider, seq, p.cutoff - 1, [
    O.claimClaimableBalance({ source: p.joint, balanceId: id }),
    O.payment({
      source: p.joint,
      destination: p.provider,
      amount: unit,
      asset: native,
    }),
  ]);
}
export function signature(t, address) {
  const k = Keypair.fromPublicKey(address);
  const sig = t.signatures.find(
    (s) =>
      s.hint().equals(k.signatureHint()) && k.verify(t.hash(), s.signature()),
  );
  check(sig, "Missing or invalid wallet signature.");
  return sig;
}
export function approveRequest(p, id, t, seq, now) {
  check(
    now < p.cutoff &&
      t.signatures.length === 1 &&
      digest(t) === digest(visit(p, id, seq)),
    "Request expired, changed or already used.",
  );
  signature(t, p.provider);
}
export function attach(t, signed, address) {
  check(digest(t) === digest(signed), "Wallet changed the transaction.");
  t.addDecoratedSignature(signature(signed, address));
  return t;
}
export const next = (a) => String(BigInt(a.sequence) + 1n);
export async function clock() {
  const {
    records: [r],
  } = await network.ledgers().order("desc").limit(1).call();
  return {
    now: Date.parse(r.closed_at) / 1000,
    reserve: BigInt(r.base_reserve_in_stroops),
  };
}
async function consumed(id) {
  const { records } = await network
    .transactions()
    .forClaimableBalance(id)
    .limit(10)
    .call();
  for (const r of records) {
    const t = parse(r.envelope_xdr);
    if (
      r.successful &&
      t.operations.some(
        (o) => o.type === "claimClaimableBalance" && o.balanceId === id,
      )
    )
      return t;
  }
  try {
    await network.claimableBalances().claimableBalance(id).call();
    return null;
  } catch (e) {
    if (e.response?.status === 404)
      throw Error("Balance unavailable. Check receipts before continuing.");
    throw e;
  }
}
export async function read(hash) {
  check(/^[0-9a-f]{64}$/.test(hash), "Invalid offer link.");
  const r = await network.transactions().transaction(hash).call(),
    t = parse(r.envelope_xdr);
  check(r.successful && digest(t) === hash);
  const p = terms(t);
  check(
    p.cutoff <= Date.parse(r.created_at) / 1000 + 600,
    "Offer exceeds the maximum Testnet window.",
  );
  verifyJoint(p, await network.loadAccount(p.joint));
  const funding = await consumed(p.ticket);
  if (!funding) return { ...p, ...(await clock()) };
  check(
    digest(funding) === digest(fund(p, funding.sequence)),
    "Offer ticket spent outside checkout.",
  );
  const rows = await Promise.all(
    [1, 2, 3].map(async (n) => {
      const id = funding.getClaimableBalanceId(n),
        tx = await consumed(id);
      if (!tx) return { id, state: "Reserved" };
      const paid = digest(tx) === digest(visit(p, id, tx.sequence));
      const recovered =
        tx.source === p.customer &&
        tx.operations.every(
          (o) => o.type === "claimClaimableBalance" && !o.source,
        );
      return {
        id,
        state: paid ? "Paid" : recovered ? "Recovered" : "Needs review",
        hash: digest(tx),
      };
    }),
  );
  return { ...p, ...(await clock()), rows, funding: digest(funding) };
}
