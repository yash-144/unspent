import { signTransaction } from "@stellar/varial-sdk";
import { Networks } from "@stellar/stellar-sdk";
import { check, attach, parse } from "./protocol.mjs";
import { connect } from "../recovery/varial.mjs";
import { practiceKey } from "../recovery/practice.mjs";
export { connect };
export async function sign(t, address) {
  const key = practiceKey(address);
  if (key) {
    t.sign(key);
    return t;
  }
  check((await connect()) === address, "Select the original wallet in Varial.");
  const res = await signTransaction(t.toXDR(), {
    address,
    networkPassphrase: Networks.TESTNET,
  });
  check(
    !res.error && res.signedTxXdr,
    "Wallet approval cancelled or unavailable.",
  );
  return attach(t, parse(res.signedTxXdr), address);
}
