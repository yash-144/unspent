// Reads one offer from Stellar and keeps it current while its window is open.
import { useCallback, useEffect, useRef, useState } from "react";
import { read } from "./protocol.mjs";

const every = 10000;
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
  const live =
    !!p && !p.merged && (p.now < p.cutoff || p.ledger <= p.maxLedger);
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
      if (document.visibilityState === "visible") refresh().catch(() => {});
    }, every);
    return () => clearInterval(poll);
  }, [live, paused, refresh]);
  // Display estimate only. Eligibility always uses p.now from a closed ledger.
  const seconds = p ? Math.max(0, Math.ceil(p.cutoff - p.now - elapsed)) : 0;
  return { p, refresh, seconds };
}
