import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Alert,
  Button,
  Group,
  Loader,
  MantineProvider,
  SegmentedControl,
  Stack,
  Text,
} from "@mantine/core";
import { IconRefresh } from "@tabler/icons-react";
import "@mantine/core/styles.css";
import { Header, Pass, Receipt, theme } from "../src/ui.jsx";
import "./style.css";
import { network, offline, short } from "../recovery/ledger.mjs";
import { forget, remember, remembered } from "./history.mjs";
import {
  endPractice,
  practice,
  startPractice,
  updatePractice,
} from "../recovery/practice.mjs";
import { connect } from "./wallet.mjs";
import { check, digest, due, total, unit } from "./protocol.mjs";
import * as steps from "./actions.mjs";
import { settleAll } from "./refund.mjs";
import * as unconfirmed from "./pending.mjs";
import { pack, unpack } from "./link.mjs";
import { useOffer } from "./use-offer.mjs";
import { Start, Story, Welcome } from "./start.jsx";
import { Offer, punches } from "./offer.jsx";

window.addEventListener("hashchange", () => location.reload());
const { hash, raw } = unpack(location.hash),
  home = location.href.split("#")[0],
  offerLink = home + "#" + hash;
// Remembers the public address in this tab. Signing rechecks the live wallet.
const walletSlot = "unspent-wallet";
// Enough for most packages someone would try, in stroops.
const demoUsdc = 5000000000n;

const refusals = {
  tx_bad_seq:
    "Something else happened on this pass first. Refresh and try again.",
  tx_too_late:
    "It’s too late for this step. Refresh to see where the pass is now.",
  tx_too_early: "It’s too early for this step. Wait a moment, then refresh.",
  tx_insufficient_balance:
    "This wallet doesn’t have enough XLM. Add some test XLM and try again.",
};
function explain(e) {
  const code = e.response?.data?.extras?.result_codes?.transaction;
  if (code)
    return (
      refusals[code] ??
      `Stellar refused this step, so no money moved. Refresh and try again. (${code})`
    );
  if (offline(e)) return offline(e);
  if (e.response?.status === 404)
    return "We can’t find this offer or wallet on Stellar. Check that you copied the full link. Old offers are also removed when the test network is cleared.";
  return (
    e.message || "We can’t reach Stellar. Check your internet and try again."
  );
}
function App() {
  const [lab, setLab] = useState(practice),
    [side, setSide] = useState("provider"),
    [wallet, setWallet] = useState(
      () => sessionStorage.getItem(walletSlot) ?? "",
    ),
    [busy, setBusy] = useState(""),
    [error, setError] = useState(""),
    [request, setRequest] = useState(null),
    [proposal, setProposal] = useState(null),
    [draft, setDraft] = useState(null),
    [pending, setPending] = useState(unconfirmed.pending);
  const attempted = useRef(false);
  const { p, refresh, seconds } = useOffer(hash, !!busy);
  const address = lab ? lab.keys[lab.role].publicKey() : wallet;
  const role =
    p && address
      ? { [p.provider]: "provider", [p.customer]: "customer" }[address]
      : undefined;

  async function work(label, fn) {
    if (busy) return;
    setBusy(label);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy("");
    }
  }
  function track(hash) {
    if (hash) unconfirmed.hold(hash);
    else unconfirmed.clear();
    setPending(unconfirmed.pending());
  }
  // An unconfirmed submission blocks new ones until its outcome is known.
  async function reload() {
    if (pending) {
      const outcome = await unconfirmed.settle(pending);
      if (outcome !== "waiting") track(null);
      if (outcome === "dropped")
        setError("Your last step didn’t go through. You can try it again.");
    }
    return hash && refresh();
  }
  useEffect(() => {
    if (hash || pending)
      work(hash ? "Opening your pass" : "Checking your last step", reload);
  }, []);
  const settleNow = () =>
    work("Sending what’s due", async () => {
      await settleAll(hash);
      await refresh();
    });
  // Whoever has the pass open sends the refund. It needs no wallet, so this
  // also works for someone who is only looking. One try, then a button.
  useEffect(() => {
    if (!p || busy || attempted.current || !due(p)) return;
    attempted.current = true;
    settleNow();
  }, [p, busy]);

  async function send(t) {
    const h = digest(t);
    track(h);
    try {
      const result = await network.submitTransaction(t);
      check(
        result.successful && result.hash === h,
        "Check the transaction receipt.",
      );
    } catch (e) {
      // Result codes mean Stellar answered. Anything else may still settle.
      if (e.response?.data?.extras?.result_codes) track(null);
      throw e;
    }
    track(null);
    return h;
  }
  const step = (label, build) => () =>
    work(label, async () => {
      try {
        await send(await build());
      } catch (e) {
        // A refused step can still change what is possible next.
        await refresh().catch(() => {});
        throw e;
      }
      await refresh();
    });
  const create = (terms) =>
    work("Creating your offer", async () => {
      const t = await steps.createOffer({
        address,
        quick: !!lab,
        ...terms,
      });
      const h = digest(t);
      // Saved first so an unconfirmed offer can still be found and checked.
      remember(address, { hash: h, unit: unit(terms), ...terms });
      try {
        await send(t);
      } catch (e) {
        if (e.response?.data?.extras?.result_codes) forget(address, h);
        throw e;
      }
      updatePractice({ offer: h });
      location.hash = h;
    });
  const act = {
    lock: step(p ? `Locking ${short(total(p))} ${unit(p)}` : "", () =>
      steps.buy(hash, address, p.reserve),
    ),
    usdc: (amount) =>
      step("Getting test USDC", () => steps.getUsdc(address, amount))(),
    accept: step("Adding USDC to your wallet", () => steps.acceptUsdc(address)),
    close: step("Closing the business", () => steps.closeBusiness(address)),
    approve: step("Paying the business", () =>
      steps.approveVisit(hash, raw, address),
    ),
    settle: settleNow,
    reclaim: step("Returning your deposit", () =>
      steps.reclaimDeposit(hash, address),
    ),
    ticket: step("Releasing your 1 XLM", () =>
      steps.returnTicket(hash, address),
    ),
    request: () =>
      work("Preparing the payment link", async () => {
        const xdr = await steps.requestVisit(hash, address);
        setRequest({ sequence: p.sequence, url: offerLink + "~" + pack(xdr) });
      }),
    propose: () =>
      work("Preparing the link", async () => {
        const { xdr, sequence } = await steps.proposeEnding(hash, address);
        setProposal({ sequence, url: offerLink + "~" + pack(xdr) });
      }),
    agree: step("Closing the pass", () =>
      steps.agreeEnding(hash, raw, address),
    ),
  };
  function switchTo(next, url) {
    updatePractice({ role: next });
    if (url && url !== location.href) location.href = url;
    else setLab(practice());
  }
  // Any payment on this pass overtakes an open link, so drop it and let the
  // person who made it see the result.
  const current = (link) =>
    link && !p?.merged && p?.sequence === link.sequence ? link : null;
  // Before an offer exists, the pass previews an example or the draft terms.
  const shown = p ?? (hash ? null : draft);
  const offers = address && !hash ? remembered(address) : [];

  return (
    <>
      <Header href={home} />
      {lab && (
        <aside className="practice">
          <Group justify="space-between">
            <Group gap="sm">
              <Text fw={700}>Demo: you’re the</Text>
              <SegmentedControl
                aria-label="Demo side"
                radius="xl"
                value={lab.role}
                disabled={!!busy}
                onChange={(next) => switchTo(next)}
                data={[
                  { label: "Business", value: "provider" },
                  { label: "Customer", value: "customer" },
                ]}
              />
            </Group>
          </Group>
        </aside>
      )}
      <main className={address || hash ? "active" : undefined}>
        {(p || !hash) && (
          <Pass
            service={shown?.service ?? 0}
            punches={punches(shown)}
            price={shown ? short(shown.price) : undefined}
            unit={shown ? unit(shown) : undefined}
          />
        )}
        <section>
          {hash ? (
            p && (
              <Offer
                {...{ p, role, seconds, address, act, lab, raw }}
                p={{ ...p, setup: hash }}
                link={offerLink}
                request={current(request)}
                proposal={current(proposal)}
                blocked={!!busy || !!pending}
                onSwitch={switchTo}
                onConnect={() => work("Connecting", pick)}
                onDecline={() => (location.hash = hash)}
              />
            )
          ) : address ? (
            <Start
              key={address}
              {...{ address, busy, offers, lab }}
              role={lab ? lab.role : side}
              onRole={lab ? switchTo : setSide}
              onCreate={create}
              onPreview={setDraft}
            />
          ) : (
            <Welcome
              onPreview={setDraft}
              busy={busy}
              onConnect={() => work("Connecting", pick)}
              onPractice={() =>
                work("Setting up the demo", async () => {
                  await startPractice();
                  // The offer page has a button for this too, so the demo can
                  // start even when the swap fails.
                  const buyer = practice().keys.customer.publicKey();
                  await steps
                    .getUsdc(buyer, demoUsdc)
                    .then(send)
                    .catch(() => {});
                  setLab(practice());
                })
              }
            />
          )}
          <Stack mt="md" role="status">
            {busy && (
              <Group gap="xs">
                <Loader size="sm" />
                <Text fw={600}>{busy}…</Text>
              </Group>
            )}
            {pending && !busy && (
              <Alert color="orange" title="This may still work">
                We’re waiting for Stellar. Refresh this page before you try
                again. <Receipt hash={pending.hash}>See it on Stellar</Receipt>
              </Alert>
            )}
          </Stack>
          {error && (
            <Alert mt="md" color="red" title="That didn’t work">
              {error}
            </Alert>
          )}
          {(hash || pending) && (
            <Button
              mt="md"
              variant="subtle"
              leftSection={<IconRefresh size={16} />}
              disabled={!!busy}
              onClick={() => work("Refreshing", reload)}
            >
              Refresh
            </Button>
          )}
        </section>
      </main>
      {!hash && !address && <Story />}
      <footer>
        <Text size="sm">
          Hackathon prototype. Test money only. Don’t use your own wallet or
          real money.
        </Text>
        {lab && (
          <Button
            variant="subtle"
            size="compact-md"
            px={0}
            disabled={!!busy}
            onClick={() => {
              endPractice();
              location.href = home;
            }}
          >
            Leave the demo
          </Button>
        )}
      </footer>
    </>
  );
  async function pick() {
    const picked = await connect();
    sessionStorage.setItem(walletSlot, picked);
    setWallet(picked);
  }
}
createRoot(document.getElementById("root")).render(
  <MantineProvider theme={theme}>
    <App />
  </MantineProvider>,
);
