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
      "We can’t find Varial in this browser. Install it or turn it on, then reload this page. Or try the demo instead.",
    );
  const result = await requestAccess();
  if (result.error || !result.address)
    throw Error("Open Varial and allow this page.");
  if ((await getNetworkDetails()).networkPassphrase !== Networks.TESTNET)
    throw Error("Switch Varial to Test Net, then try again.");
  return result.address;
}
