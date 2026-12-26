import React, { useEffect, useState } from "react";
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
import { network, short } from "../recovery/ledger.mjs";
import { forget, remember, remembered } from "./history.mjs";
import {
  endPractice,
  practice,
  startPractice,
  updatePractice,
} from "../recovery/practice.mjs";
import { connect } from "./wallet.mjs";
import { check, digest, total } from "./protocol.mjs";
import * as steps from "./actions.mjs";
import { pack, unpack } from "./link.mjs";
import { useOffer } from "./use-offer.mjs";
import { Start, Welcome } from "./start.jsx";
import { Offer, punches } from "./offer.jsx";

window.addEventListener("hashchange", () => location.reload());
const { hash, raw } = unpack(location.hash),
  home = location.href.split("#")[0],
  offerLink = home + "#" + hash;
// Remembers the public address in this tab. Signing rechecks the live wallet.
const walletSlot = "unspent-wallet";

function explain(e) {
  const code = e.response?.data?.extras?.result_codes?.transaction;
  if (code)
    return `Stellar rejected the transaction (${code}). Refresh to see the current state before trying again.`;
  if (e.response?.status === 404)
    return "Stellar has no record of this offer or account. Check the link. Testnet resets can also remove older offers.";
  return e.message || "Couldn’t reach Stellar Testnet. Try again shortly.";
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
    [pending, setPending] = useState("");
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
  // An unconfirmed submission blocks new ones until its outcome is known.
  async function reload() {
    if (pending) {
      try {
        await network.transactions().transaction(pending).call();
        setPending("");
      } catch (e) {
        if (e.response?.status !== 404) throw e;
      }
    }
    return refresh();
  }
  useEffect(() => {
    if (hash) work("Reading the offer from Stellar", refresh);
  }, []);

  async function send(t) {
    const h = digest(t);
    setPending(h);
    try {
      const result = await network.submitTransaction(t);
      check(
        result.successful && result.hash === h,
        "Check the transaction receipt.",
      );
    } catch (e) {
      // Result codes mean Stellar answered. Anything else may still settle.
      if (e.response?.data?.extras?.result_codes) setPending("");
      throw e;
    }
    setPending("");
    return h;
  }
  const step = (label, build) => () =>
    work(label, async () => {
      await send(await build());
      await refresh();
    });
  const create = (terms) =>
    work("Creating the offer", async () => {
      const t = await steps.createOffer({ address, ...terms });
      const h = digest(t);
      // Saved first so an unconfirmed offer can still be found and checked.
      remember(address, { hash: h, ...terms });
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
    lock: step(p ? `Locking ${short(total(p))} XLM` : "", () =>
      steps.lockFunds(hash, address, p.reserve),
    ),
    approve: (id) =>
      step("Paying the provider", () =>
        steps.approveVisit(hash, id, raw, address),
      )(),
    close: step("Closing the joint account", () => steps.returnReserve(hash)),
    ticket: step("Reclaiming the ticket", () =>
      steps.returnTicket(hash, address),
    ),
    request: (id) =>
      work("Signing the request", async () => {
        const xdr = await steps.requestVisit(hash, id, address);
        setRequest({ id, url: offerLink + "~" + pack(xdr) });
      }),
    propose: () =>
      work("Signing the proposal", async () => {
        const { xdr, sequence } = await steps.proposeEnding(hash, address);
        setProposal({ sequence, url: offerLink + "~" + pack(xdr) });
      }),
    agree: step("Ending the pass", () => steps.agreeEnding(hash, raw, address)),
  };
  function switchTo(next, url) {
    updatePractice({ role: next });
    if (url && url !== location.href) location.href = url;
    else setLab(practice());
  }
  // Drop a request once its visit settles so the provider sees the result.
  const open =
    request && p?.rows?.find((r) => r.id === request.id)?.state === "Reserved"
      ? request
      : null;
  // Any payment on this pass overtakes an earlier proposal to end it.
  const proposed =
    proposal && !p?.merged && p?.sequence === proposal.sequence
      ? proposal
      : null;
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
              <Text fw={700}>Practice · you are the</Text>
              <SegmentedControl
                aria-label="Practice side"
                radius="xl"
                value={lab.role}
                disabled={!!busy}
                onChange={(next) => switchTo(next)}
                data={[
                  { label: "Provider", value: "provider" },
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
          />
        )}
        <section>
          {hash ? (
            p && (
              <Offer
                {...{ p, role, seconds, address, act, lab, raw }}
                p={{ ...p, setup: hash }}
                link={offerLink}
                request={open}
                proposal={proposed}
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
                work("Funding two practice wallets", async () => {
                  await startPractice();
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
              <Alert color="orange" title="Outcome unconfirmed">
                This transaction may still settle. Refresh before trying again.{" "}
                <Receipt hash={pending}>Check it on Stellar</Receipt>
              </Alert>
            )}
          </Stack>
          {error && (
            <Alert mt="md" color="red" title="Check before continuing">
              {error}
            </Alert>
          )}
          {hash && (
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
      <footer>
        <Text size="sm">
          Hackathon prototype on Stellar Testnet · Never use a personal wallet
          or real funds.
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
            End practice and discard both keys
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
