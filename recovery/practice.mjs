// Disposable Testnet keys for people without a wallet extension. They live in
// this tab's session storage, so closing the tab discards them. Never put a
// real key here. Only Friendbot-funded accounts created below are supported.
import { Keypair } from "@stellar/stellar-sdk";
import { friendbot } from "./fixture.mjs";

const slot = "unspent-practice";
export const roles = ["provider", "customer"];

export function practice() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(slot));
    const keys = Object.fromEntries(
      roles.map((role) => [role, Keypair.fromSecret(saved[role])]),
    );
    return {
      keys,
      role: roles.includes(saved.role) ? saved.role : "provider",
      offer: /^[0-9a-f]{64}$/.test(saved.offer) ? saved.offer : null,
    };
  } catch {
    return null;
  }
}
function save({ keys, role, offer }) {
  const secrets = roles.map((r) => [r, keys[r].secret()]);
  sessionStorage.setItem(
    slot,
    JSON.stringify({ ...Object.fromEntries(secrets), role, offer }),
  );
}
export async function startPractice() {
  const keys = { provider: Keypair.random(), customer: Keypair.random() };
  await Promise.all(roles.map((role) => friendbot(keys[role].publicKey())));
  save({ keys, role: "provider", offer: null });
}
// Records the active role or the latest offer hash.
export function updatePractice(change) {
  const current = practice();
  if (current) save({ ...current, ...change });
}
export function endPractice() {
  sessionStorage.removeItem(slot);
}
export function practiceKey(address) {
  const current = practice();
  return Object.values(current?.keys ?? {}).find(
    (key) => key.publicKey() === address,
  );
}
