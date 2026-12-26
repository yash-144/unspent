import { createServer } from "node:http";
import { readFile, readdir } from "node:fs/promises";
import { run } from "./run.mjs";
const host = "127.0.0.1:4173";
const files = new Map([["/", "index.html"]]);
for (const file of await readdir("dist/assets"))
  files.set("/assets/" + file, "assets/" + file);
const types = {
  html: "text/html",
  js: "text/javascript",
  css: "text/css",
  svg: "image/svg+xml",
};
let state = { stage: "idle" },
  busy = false;
createServer(async (req, res) => {
  const reply = (code, data) => {
    res.writeHead(code, { "Content-Type": "application/json" });
    res.end(JSON.stringify(data));
  };
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Frame-Options", "DENY");
  if (req.headers.host !== host) return reply(403, {});
  if (req.method === "GET" && req.url === "/state") return reply(200, state);
  if (req.method === "POST" && req.url === "/start") {
    if (
      req.headers.origin !== "http://" + host ||
      req.headers["x-unspent"] !== "testnet"
    )
      return reply(403, {});
    if (busy) return reply(409, state);
    busy = true;
    state = { stage: "setup" };
    run((event) => {
      Object.assign(state, event);
      console.log(JSON.stringify(event));
    })
      .catch((err) => {
        state.stage = "failed";
        console.error(err.message);
      })
      .finally(() => {
        busy = false;
      });
    return reply(202, state);
  }
  const file = files.get(req.url);
  if (!file || req.method !== "GET") return reply(404, {});
  try {
    const bytes = await readFile("dist/" + file);
    res.writeHead(200, {
      "Content-Type":
        types[file.split(".").pop()] || "application/octet-stream",
    });
    res.end(bytes);
  } catch {
    reply(500, {});
  }
}).listen(4173, "127.0.0.1", () => console.log("Unspent • http://" + host));
