export const unit = "2.0000000";
export const units = 3;
export const horizon = "https://horizon-testnet.stellar.org";
export function stroops(s) {
  if (!/^\d+\.\d{7}$/.test(s)) throw Error("Expected a seven-place amount");
  return BigInt(s.replace(".", ""));
}
export function recoveryTime(row, customer) {
  if (
    row.asset !== "native" ||
    row.amount !== unit ||
    row.claimants.length !== 2
  )
    return null;
  const mine = row.claimants.find((c) => c.destination === customer);
  const joint = row.claimants.find((c) => c.destination !== customer);
  const after = mine?.predicate?.not?.abs_before;
  if (
    !after ||
    joint?.predicate?.abs_before !== after ||
    !Number.isFinite(Date.parse(after))
  )
    return null;
  return Date.parse(after);
}
