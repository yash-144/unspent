import { run } from "./run.mjs";
import assert from "node:assert/strict";
const result = {};
await run((event) => {
  Object.assign(result, event);
  console.log(JSON.stringify(event));
});
assert(result.exited && result.blocked && result.stage === "done");
console.log("PASS");
