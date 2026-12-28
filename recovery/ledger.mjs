import {
  Asset,
  Horizon,
  Networks,
  Operation,
  TransactionBuilder,
  StrKey,
  Keypair,
} from "@stellar/stellar-sdk";
import { currency, horizon, stroops } from "../demo/terms.mjs";

export const network = new Horizon.Server(horizon);
// Circle's test USDC. Offers have been priced in it since format 6.
export const usdc = new Asset(...currency.split(":"));
const units = { native: "XLM", [usdc.toString()]: "USDC" };
// Explains a request that never got an answer, or was turned away because this
// connection made too many. Returns undefined for any other error.
export function offline(e) {
  if ([502, 503, 504].includes(e?.response?.status))
    return "Stellar took too long to answer. Wait a minute, then refresh to see if it went through.";
  if (e?.response?.status === 429)
    return "Stellar’s test server is busy. Wait a minute, then try again.";
  if (
    !e?.response &&
    /failed to fetch|network ?error|load failed/i.test(e?.message)
  )
    return "We can’t reach Stellar right now. Check your internet, wait a minute and try again.";
}
// Prices a swap of test XLM for test USDC on Stellar's own exchange. Returns the
// most XLM it can cost, and the operation that makes it.
export async function swap(address, amount) {
  const { records } = await network
    .strictReceivePaths([Asset.native()], usdc, xlm(amount))
    .call();
  const quote = records.find((r) => r.source_asset_type === "native");
  if (!quote)
    throw Error(
      "Nobody is selling test USDC right now. Get some from Circle’s faucet at faucet.circle.com.",
    );
  // The rate may move a little before this is signed.
  const most = (stroops(quote.source_amount) * 105n) / 100n + 1n;
  const op = Operation.pathPaymentStrictReceive({
    source: address,
    sendAsset: Asset.native(),
    sendMax: xlm(most),
    destination: address,
    destAsset: usdc,
    destAmount: xlm(amount),
    path: quote.path.map((a) => new Asset(a.asset_code, a.asset_issuer)),
  });
  return { most, op };
}
export const feeCap = 1000n;
export const maxClaims = 20;
// For people. Drops trailing zeros but never rounds.
export const short = (n) => xlm(n).replace(/\.?0+$/, "");
export function xlm(n) {
  const value = BigInt(n);
  return (
    String(value / 10000000n) + "." + String(value % 10000000n).padStart(7, "0")
  );
}
export function classify(row, customer) {
  if (
    !Object.hasOwn(units, row?.asset) ||
    !/^00000000[a-f0-9]{64}$/.test(row.id) ||
    !/^\d+\.\d{7}$/.test(row.amount) ||
    stroops(row.amount) <= 0n ||
    !Array.isArray(row.claimants) ||
    row.claimants.length !== 2
  )
    return null;
  const mine = row.claimants.find((c) => c?.destination === customer);
  const joint = row.claimants.find((c) => c?.destination !== customer);
  if (!StrKey.isValidEd25519PublicKey(joint?.destination ?? "")) return null;
  const late = mine?.predicate?.not,
    early = joint.predicate;
  if (!late?.abs_before || Object.keys(mine.predicate).length !== 1)
    return null;
  // Since offer format 5 the joint account can claim at any time, because the
  // automatic refund runs through it. Before that it lost access at the cutoff.
  const always = early?.unconditional === true;
  if (
    always
      ? Object.keys(early).length !== 1
      : early?.abs_before !== late.abs_before
  )
    return null;
  const cutoff = Date.parse(late.abs_before);
  if (!Number.isFinite(cutoff) || cutoff % 1000 !== 0) return null;
  for (const p of always ? [late] : [early, late]) {
    if (
      Object.keys(p).some(
        (k) => !["abs_before", "abs_before_epoch"].includes(k),
      )
    )
      return null;
    if (
      p.abs_before_epoch != null &&
      Number(p.abs_before_epoch) !== cutoff / 1000
    )
      return null;
  }
  return {
    id: row.id,
    amount: row.amount,
    unit: units[row.asset],
    joint: joint.destination,
    cutoff,
    automatic: always,
  };
}
export async function pages(read) {
  const rows = new Map(),
    seen = new Set();
  let cursor;
  for (;;) {
    const records = await read(cursor);
    for (const row of records) rows.set(row.id, row);
    if (records.length < 200) return [...rows.values()];
    cursor = records.at(-1).paging_token;
    if (!cursor || seen.has(cursor))
      throw Error("Incomplete balance history. Refresh and try again.");
    seen.add(cursor);
  }
}
async function latest(server) {
  const {
    records: [ledger],
  } = await server.ledgers().order("desc").limit(1).call();
  const time = Date.parse(ledger.closed_at);
  if (!Number.isFinite(time)) throw Error("Ledger clock unavailable.");
  return {
    time,
    sequence: ledger.sequence,
    reserve: BigInt(ledger.base_reserve_in_stroops),
  };
}
export async function discover(address, server = network) {
  if (!StrKey.isValidEd25519PublicKey(address))
    throw Error(
      "That address isn’t right. It starts with G and has 56 characters.",
    );
  const records = await pages(async (cursor) => {
    const q = server
      .claimableBalances()
      .claimant(address)
      .order("asc")
      .limit(200);
    return (await (cursor ? q.cursor(cursor) : q).call()).records;
  });
  const entries = records
    .map((row) => classify(row, address))
    .filter(Boolean)
    .sort((a, b) => a.cutoff - b.cutoff);
  return {
    address,
    entries,
    skipped: records.length - entries.length,
    ...(await latest(server)),
  };
}
export function spendable(account, reserve) {
  const b = account.balances.find((b) => b.asset_type === "native");
  const units =
    2 + account.subentry_count + account.num_sponsoring - account.num_sponsored;
  return (
    stroops(b.balance) -
    stroops(b.selling_liabilities) -
    BigInt(units) * reserve
  );
}
const lineOf = (account, asset) =>
  account.balances.find(
    (b) => b.asset_code === asset.code && b.asset_issuer === asset.issuer,
  );
// What a wallet can still receive and send in an issued asset, in stroops. A
// wallet that never accepted the asset has no line for it.
export const accepts = (account, asset) => !!lineOf(account, asset);
export function room(account, asset) {
  const line = lineOf(account, asset);
  return line?.is_authorized
    ? stroops(line.limit) -
        stroops(line.balance) -
        stroops(line.buying_liabilities)
    : 0n;
}
export function holds(account, asset) {
  const line = lineOf(account, asset);
  return line?.is_authorized
    ? stroops(line.balance) - stroops(line.selling_liabilities)
    : 0n;
}
export function sums(entries) {
  const totals = new Map();
  for (const { unit, amount } of entries)
    totals.set(unit, (totals.get(unit) ?? 0n) + stroops(amount));
  return [...totals].map(([unit, amount]) => ({ unit, amount }));
}
// The fee is always in XLM, so it only reduces an amount in XLM.
export const lessFee = (totals, fee) =>
  totals.map((t) => (t.unit === "XLM" ? { ...t, amount: t.amount - fee } : t));
export const money = (totals) =>
  totals.map(({ unit, amount }) => short(amount) + " " + unit).join(" and ");

export async function prepare(address, selection, server = network) {
  if (
    !StrKey.isValidEd25519PublicKey(address) ||
    !selection.length ||
    selection.length > maxClaims ||
    new Set(selection.map((r) => r.id)).size !== selection.length
  )
    throw Error(`Select 1 to ${maxClaims} distinct balances.`);
  const ledger = await latest(server);
  const current = await Promise.all(
    selection.map(async (old) => {
      const record = await server
        .claimableBalances()
        .claimableBalance(old.id)
        .call();
      const entry = classify(record, address);
      if (
        !entry ||
        ["id", "joint", "cutoff", "amount", "unit"].some(
          (k) => old[k] !== entry[k],
        )
      )
        throw Error("This payment changed. Refresh and choose again.");
      if (entry.cutoff > ledger.time)
        throw Error("It’s too early. Wait for the end date, then refresh.");
      return entry;
    }),
  );
  const account = await server.loadAccount(address);
  const gross = sums(current);
  // Small enough to be lost to the fee. Strangers can send these.
  if (gross.some((g) => g.unit === "XLM" && g.amount <= feeCap * 20n))
    throw Error("That amount is too small to cover the network fee.");
  // Someone may have removed USDC from their wallet since they paid with it.
  const accept =
    gross.some((g) => g.unit === "USDC") && !accepts(account, usdc);
  const cap = feeCap * BigInt(current.length + (accept ? 1 : 0));
  if (spendable(account, ledger.reserve) < cap + (accept ? ledger.reserve : 0n))
    throw Error(
      "You need a little more XLM in this wallet for the network fee.",
    );
  const tx = new TransactionBuilder(account, {
    networkPassphrase: Networks.TESTNET,
    fee: String(feeCap),
    timebounds: { minTime: 0, maxTime: ledger.time / 1000 + 120 },
  });
  if (accept) tx.addOperation(Operation.changeTrust({ asset: usdc }));
  for (const entry of current)
    tx.addOperation(Operation.claimClaimableBalance({ balanceId: entry.id }));
  const unsigned = tx.build();
  return {
    unsigned,
    hash: unsigned.hash().toString("hex"),
    address,
    cap,
    gross,
  };
}
export function validateSigned(intent, xdr) {
  const signed = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
  if (
    signed.hash().toString("hex") !== intent.hash ||
    signed.source !== intent.address ||
    signed.signatures.length !== 1 ||
    !Keypair.fromPublicKey(intent.address).verify(
      signed.hash(),
      signed.signatures[0].signature(),
    )
  )
    throw Error("Transaction changed or unexpected signer. Nothing sent.");
  return signed;
}
export async function submit(intent, xdr, server = network) {
  const signed = validateSigned(intent, xdr);
  const result = await server.submitTransaction(signed);
  return receiptFor(intent, result);
}
export async function reconcile(intent, server = network) {
  const ledger = await latest(server);
  let result;
  try {
    result = await server.transactions().transaction(intent.hash).call();
  } catch (error) {
    if (error.response?.status !== 404) throw error;
    if (ledger.time <= Number(intent.unsigned.timeBounds.maxTime) * 1000)
      throw Error("Still awaiting confirmation. Refresh again in a moment.");
    return null;
  }
  if (result.hash === intent.hash && result.successful === false) return null;
  return receiptFor(intent, result);
}
function receiptFor(intent, result) {
  if (
    result.hash !== intent.hash ||
    !result.successful ||
    BigInt(result.fee_charged) > intent.cap
  )
    throw Error("Check the receipt before retrying.");
  return {
    hash: result.hash,
    fee: BigInt(result.fee_charged),
    net: lessFee(intent.gross, BigInt(result.fee_charged)),
  };
}
