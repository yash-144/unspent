import { test } from "node:test";
import assert from "node:assert/strict";
import {
  Account,
  Keypair,
  Operation,
  Networks,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import {
  classify,
  lessFee,
  money,
  offline,
  reconcile,
  pages,
  prepare,
  validateSigned,
  spendable,
  usdc,
  xlm,
} from "../recovery/ledger.mjs";
const k = Keypair.random(),
  a = k.publicKey(),
  j = Keypair.random();
const cutoff = "2026-12-29T12:00:00Z",
  id = "00000000" + "af".repeat(32);
const row = {
  asset: "native",
  amount: "3.0000000",
  id,
  claimants: [
    { destination: j.publicKey(), predicate: { abs_before: cutoff } },
    { destination: a, predicate: { not: { abs_before: cutoff } } },
  ],
};
const item = classify(row, a);
const dollars = { ...row, asset: usdc.toString(), id: id.replace(/af$/, "b0") };
function server(offset = 0, lines = []) {
  const ledger = {
    closed_at: new Date(Date.parse(cutoff) + offset).toISOString(),
    sequence: 1,
    base_reserve_in_stroops: 5000000,
  };
  return {
    ledgers() {
      return this;
    },
    order() {
      return this;
    },
    limit() {
      return this;
    },
    call: async () => ({ records: [ledger] }),
    claimableBalances() {
      return this;
    },
    claimableBalance: (wanted) => ({
      call: async () => (wanted === dollars.id ? dollars : row),
    }),
    loadAccount: async () =>
      Object.assign(new Account(a, "1"), {
        balances: [
          {
            asset_type: "native",
            balance: "10.0000000",
            selling_liabilities: "0.0000000",
          },
          ...lines,
        ],
        num_sponsoring: 1,
        num_sponsored: 0,
        subentry_count: 1,
      }),
  };
}
test("read all pages, deduplicate and reject looping cursors", async () => {
  const page = Array.from({ length: 200 }, (_, id) => ({
    id,
    paging_token: String(id),
  }));
  assert.equal(
    (await pages(async (c) => (c ? [page[199], { id: 200 }] : page))).length,
    201,
  );
  await assert.rejects(
    pages(async () => page),
    /Incomplete/,
  );
});
test("only symmetrical timed entries in XLM or Circle's USDC qualify", () => {
  assert.equal(item.amount, "3.0000000");
  assert.equal(item.unit, "XLM");
  assert.equal(classify(dollars, a).unit, "USDC");
  for (const asset of [`USDC:${a}`, "toString", undefined])
    assert.equal(classify({ ...row, asset }, a), null);
  assert.equal(classify(row, j.publicKey()), null);
  assert.equal(classify({ ...row, asset: "other" }, a), null);
  const edited = structuredClone(row);
  edited.claimants[1].predicate.not.and = [];
  assert.equal(classify(edited, a), null);
});
test("a balance the joint account can always claim keeps the customer's date", () => {
  const joint = (predicate) =>
    classify(
      {
        ...row,
        claimants: [
          { destination: j.publicKey(), predicate },
          row.claimants[1],
        ],
      },
      a,
    );
  assert.equal(joint({ unconditional: true }).cutoff, Date.parse(cutoff));
  for (const other of [
    { unconditional: false },
    { unconditional: true, abs_before: cutoff },
    { not: { unconditional: true } },
    {},
  ])
    assert.equal(joint(other), null);
});
test("T-1 rejected, T and T+1 allowed, stale and duplicate records rejected", async () => {
  await assert.rejects(prepare(a, [item], server(-1000)), /too early/);
  for (const offset of [0, 1000])
    assert.deepEqual((await prepare(a, [item], server(offset))).gross, [
      { unit: "XLM", amount: 30000000n },
    ]);
  await assert.rejects(prepare(a, [item, item], server()), /distinct/);
  await assert.rejects(
    prepare(a, [{ ...item, amount: "2" }], server()),
    /changed/,
  );
});
test("a USDC claim arrives in full and turns USDC back on if needed", async () => {
  const both = [item, classify(dollars, a)],
    types = (intent) => intent.unsigned.operations.map((o) => o.type),
    claims = ["claimClaimableBalance", "claimClaimableBalance"];
  const without = await prepare(a, both, server());
  assert.deepEqual(types(without), ["changeTrust", ...claims]);
  assert.equal(without.cap, 3000n);
  assert.equal(money(without.gross), "3 XLM and 3 USDC");
  // Only the XLM pays the fee.
  assert.equal(
    money(lessFee(without.gross, without.cap)),
    "2.9997 XLM and 3 USDC",
  );
  const line = { asset_code: usdc.code, asset_issuer: usdc.issuer },
    ready = await prepare(a, both, server(0, [line]));
  assert.deepEqual(types(ready), claims);
});
test("a signed transaction must match the reviewed intent and customer", async () => {
  const intent = await prepare(a, [item], server());
  const copy = TransactionBuilder.fromXDR(
    intent.unsigned.toXDR(),
    Networks.TESTNET,
  );
  copy.sign(j);
  assert.throws(() => validateSigned(intent, copy.toXDR()));
  const wrong = new TransactionBuilder(new Account(a, "1"), {
    networkPassphrase: Networks.TESTNET,
    fee: "1000",
  })
    .addOperation(Operation.manageData({ name: "x", value: "y" }))
    .setTimeout(60)
    .build();
  wrong.sign(k);
  assert.throws(() => validateSigned(intent, wrong.toXDR()));
  intent.unsigned.sign(k);
  assert.equal(
    validateSigned(intent, intent.unsigned.toXDR()).operations[0].balanceId,
    id,
  );
});
test("fee check includes sponsorship reserves and liabilities", async () => {
  const acct = await server().loadAccount();
  acct.balances[0].selling_liabilities = "1.0000000";
  assert.equal(xlm(spendable(acct, 5000000n)), "7.0000000");
  const poor = server();
  poor.loadAccount = async () => ({ ...acct, num_sponsoring: 20 });
  await assert.rejects(prepare(a, [item], poor), /more XLM/);
});

test("uncertain claim stays locked until receipt or ledger expiry", async () => {
  const intent = {
    hash: "abc",
    gross: [{ unit: "XLM", amount: 10000n }],
    cap: 1000n,
    unsigned: { timeBounds: { maxTime: Date.parse(cutoff) / 1000 } },
  };
  let time = Date.parse(cutoff),
    result;
  const server = {
    ledgers: () => ({
      order: () => ({
        limit: () => ({
          call: async () => ({
            records: [
              {
                closed_at: new Date(time).toISOString(),
                base_reserve_in_stroops: "5000000",
              },
            ],
          }),
        }),
      }),
    }),
    transactions: () => ({
      transaction: (hash) => ({
        call: async () => {
          assert.equal(hash, intent.hash);
          if (!result) throw { response: { status: 404 } };
          return result;
        },
      }),
    }),
  };
  await assert.rejects(reconcile(intent, server), /awaiting/);
  time += 5000;
  assert.equal(await reconcile(intent, server), null);
  result = { hash: "abc", successful: true, fee_charged: "100" };
  assert.deepEqual((await reconcile(intent, server)).net, [
    { unit: "XLM", amount: 9900n },
  ]);
  result.hash = "other";
  await assert.rejects(reconcile(intent, server), /receipt/);
});

test("a busy or unreachable server is explained, and other errors are not", () => {
  assert.match(offline({ response: { status: 429 } }), /busy/);
  assert.match(offline(new TypeError("Failed to fetch")), /reach Stellar/);
  assert.equal(offline({ response: { status: 404 } }), undefined);
  assert.equal(offline(Error("Select 1 to 20")), undefined);
});
