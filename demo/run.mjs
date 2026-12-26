import { fork } from "node:child_process";
import { key } from "./net.mjs";

function worker(file, customer, report) {
  return new Promise((resolve, reject) => {
    const child = fork(new URL(file, import.meta.url), [], {
      silent: true,
      timeout: 150000,
    });
    child.on("message", report);
    child.stdout.resume();
    child.stderr.resume();
    child.on("error", reject);
    child.on("exit", (code) =>
      code === 0
        ? resolve()
        : reject(
            new Error(
              file +
                " stopped. Check Testnet availability, faucet limits and expiry.",
            ),
          ),
    );
    child.stdin.on("error", reject);
    child.stdin.end(customer.secret());
  });
}
export async function run(report) {
  const customer = key();
  await worker("merchant.mjs", customer, report);
  report({ stage: "offline", exited: true });
  await worker("recover.mjs", customer, report);
}
