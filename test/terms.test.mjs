import test from "node:test";
import assert from "node:assert/strict";
import { currency, stroops, recoveryTime } from "../demo/terms.mjs";
const cutoff = "2026-12-26T12:00:00Z";
const row = {
  amount: "2.0000000",
  asset: currency,
  claimants: [
    { destination: "joint", predicate: { abs_before: cutoff } },
    { destination: "c", predicate: { not: { abs_before: cutoff } } },
  ],
};
test("customer has the later claim regardless of ordering", () => {
  assert.equal(recoveryTime(row, "c"), Date.parse(cutoff));
  assert.equal(
    recoveryTime({ ...row, claimants: row.claimants.toReversed() }, "c"),
    Date.parse(cutoff),
  );
  assert.equal(recoveryTime(row, "joint"), null);
});
test("exclude other accounts, wrong assets, values and asymmetric cutoffs", () => {
  assert.equal(recoveryTime(row, "someone"), null);
  for (const patch of [
    { asset: "FAKE" },
    { asset: "native" },
    { amount: "1.0000000" },
    { claimants: [] },
    {
      claimants: [
        row.claimants[1],
        { destination: "j", predicate: { abs_before: "2030-01-01" } },
      ],
    },
  ])
    assert.equal(recoveryTime({ ...row, ...patch }, "c"), null);
});
test("fees use exact integer units", () => {
  assert.equal(stroops("4.0000000") - 200n, stroops("3.9999800"));
  assert.throws(() => stroops("2.001"));
});
