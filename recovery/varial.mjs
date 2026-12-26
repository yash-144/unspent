import {
  getNetworkDetails,
  isConnected,
  requestAccess,
} from "@stellar/varial-sdk";
import { Networks } from "@stellar/stellar-sdk";

// Asks Varial for the selected Testnet address. Without the extension an
// access request never settles, so check that it answers first.
export async function connect() {
  if (!(await isConnected()).isConnected)
    throw Error(
      "Varial isn’t responding in this browser. Install or enable the extension, then reload. You can also use a practice wallet instead.",
    );
  const result = await requestAccess();
  if (result.error || !result.address)
    throw Error("Allow this page in Varial.");
  if ((await getNetworkDetails()).networkPassphrase !== Networks.TESTNET)
    throw Error("Switch Varial to Stellar Testnet first.");
  return result.address;
}
