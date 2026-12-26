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
  check(
    (await connect()) === address,
    "Varial is using a different wallet. Switch back to the one you started with.",
  );
  const res = await signTransaction(t.toXDR(), {
    address,
    networkPassphrase: Networks.TESTNET,
  });
  check(
    !res.error && res.signedTxXdr,
    "You didn’t approve this in Varial, so nothing was sent.",
  );
  return attach(t, parse(res.signedTxXdr), address);
}
