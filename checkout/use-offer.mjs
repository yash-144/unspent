// Reads one offer from Stellar and keeps it current while its window is open.
import { useCallback, useEffect, useRef, useState } from "react";
import { network } from "../recovery/ledger.mjs";
import { older, read, unused } from "./protocol.mjs";

const every = 10000;
// Reading a whole pass takes about six requests, and Stellar's public server
// limits them per hour. Every step moves the joint account's sequence number,
// so one request shows whether there is anything new to read.
const fullEvery = 60000;
async function unchanged(p, elapsed) {
  const now = p.now + elapsed / 1000,
    passed = (t) => p.now < t && now >= t;
  if (
    older(p) ||
    !p.sequence ||
    elapsed >= fullEvery ||
    p.now >= p.cutoff ||
    p.ledger <= p.maxLedger ||
    passed(p.closes) ||
    passed(p.cutoff)
  )
    return false;
  try {
    return (await network.loadAccount(p.joint)).sequence === p.sequence;
  } catch (e) {
    // The account is gone once a pass is closed.
    if (e.response?.status === 404) return false;
    throw e;
  }
}
export function useOffer(hash, paused) {
  const [p, setP] = useState(null),
    [elapsed, setElapsed] = useState(0),
    latest = useRef(0),
    readAt = useRef(0);
  const refresh = useCallback(async () => {
    const turn = ++latest.current;
    const fresh = await read(hash);
    // A slow background read must not replace a newer result.
    if (turn === latest.current) {
      readAt.current = Date.now();
      setElapsed(0);
      setP(fresh);
    }
    return fresh;
  }, [hash]);
  const live = !!p && p.version >= 2 && (!p.merged || unused(p).length > 0);
  useEffect(() => {
    if (!live) return;
    const tick = setInterval(
      () => setElapsed(Math.floor((Date.now() - readAt.current) / 1000)),
      1000,
    );
    return () => clearInterval(tick);
  }, [live]);
  useEffect(() => {
    if (!live || paused) return;
    // Background failures keep the last verified state. The Refresh button
    // reports errors, and each action rereads the ledger before signing.
    const poll = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      unchanged(p, Date.now() - readAt.current)
        .then((same) => same || refresh())
        .catch(() => {});
    }, every);
    return () => clearInterval(poll);
  }, [p, live, paused, refresh]);
  // Display estimate only. Eligibility always uses p.now from a closed ledger.
  const seconds = p ? Math.max(0, Math.ceil(p.cutoff - p.now - elapsed)) : 0;
  return { p, refresh, seconds };
}
