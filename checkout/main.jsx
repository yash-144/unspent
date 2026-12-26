import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  MantineProvider,
  Button,
  Stack,
  Paper,
  Group,
  Badge,
  Alert,
  Text,
  Title,
  TextInput,
  Select,
  Anchor,
  CopyButton,
  Divider,
} from "@mantine/core";
import "@mantine/core/styles.css";
import "../recovery/style.css";
import "./style.css";
import { Keypair } from "@stellar/stellar-sdk";
import { connect, sign } from "./wallet.mjs";
import {
  services,
  mergeReserve,
  reclaimTicket,
  offer,
  read,
  clock,
  check,
  approveRequest,
  parse,
  digest,
  visit,
  fund,
  next,
} from "./protocol.mjs";
import { network, spendable, xlm } from "../recovery/ledger.mjs";
import { horizon } from "../demo/terms.mjs";
window.addEventListener("hashchange", () => location.reload());
const [hash, raw] = location.hash.slice(1).split("~"),
  url = location.href.split("#")[0],
  link = (h) => url + "#" + h;
const receipt = (h) => (
  <Anchor
    target="_blank"
    rel="noreferrer"
    href={horizon + "/transactions/" + h}
  >
    Receipt ↗
  </Anchor>
);
function Share({ value, label }) {
  return (
    <Stack gap="xs">
      <TextInput
        label={label}
        readOnly
        value={value}
        onClick={(e) => e.target.select()}
      />
      <CopyButton value={value}>
        {({ copied, copy }) => (
          <Button variant="light" onClick={copy}>
            {copied ? "Copied" : "Copy " + label.toLowerCase()}
          </Button>
        )}
      </CopyButton>
    </Stack>
  );
}
function App() {
  const [address, A] = useState(""),
    [p, P] = useState(null),
    [busy, B] = useState(""),
    [error, E] = useState(""),
    [customer, C] = useState(""),
    [service, S] = useState("0"),
    [request, R] = useState(""),
    [notice, N] = useState(""),
    [duration, D] = useState("600"),
    [pending, H] = useState("");
  const provider = address && address === p?.provider,
    buyer = address && address === p?.customer;
  async function work(label, fn) {
    if (busy) return;
    B(label);
    E("");
    N("");
    try {
      await fn();
    } catch (e) {
      E(
        e.response?.data?.extras?.result_codes?.transaction ||
          e.message ||
          "Check Testnet and refresh.",
      );
    } finally {
      B("");
    }
  }
  async function refresh() {
    const fresh = await read(hash);
    P(fresh);
    if (fresh.rows) R("");
    return fresh;
  }
  useEffect(() => {
    if (hash) work("Reading Stellar", refresh);
  }, []);
  async function send(t) {
    const h = digest(t);
    H(h);
    if (!hash) localStorage.setItem("last-offer-" + address, h);
    const result = await network.submitTransaction(t);
    check(
      result.successful && result.hash === h,
      "Check the transaction receipt.",
    );
    H("");
    if (!hash) location.replace(link(h));
    else {
      await refresh();
      N("Confirmed on Stellar.");
    }
  }
  async function create() {
    const account = await network.loadAccount(address),
      { now, reserve, ledger } = await clock();
    check(
      reserve === 5000000n && spendable(account, reserve) >= 35015001n,
      "Check the base reserve and available XLM.",
    );
    const joint = Keypair.random();
    const t = offer(
      {
        customer,
        maxLedger: ledger + 12,
        provider: address,
        joint: joint.publicKey(),
        service: Number(service),
        cutoff: now + Number(duration),
      },
      next(account),
    );
    t.sign(joint);
    await send(await sign(t, address));
  }
  async function cleanup(ticket) {
    const fresh = await refresh();
    check(fresh.version === 2);
    const account = await network.loadAccount(fresh.provider);
    if (ticket) {
      check(
        !fresh.rows &&
          !fresh.reclaimed &&
          !fresh.externalTicket &&
          fresh.now >= fresh.cutoff - 60 &&
          provider,
      );
      await send(await sign(reclaimTicket(fresh, next(account)), address));
    } else {
      check(
        !fresh.merged &&
          fresh.now >= fresh.cutoff &&
          fresh.ledger > fresh.maxLedger,
        "Refresh after expiry.",
      );
      await send(mergeReserve(fresh));
    }
  }
  async function lock() {
    const a = await network.loadAccount(address),
      fresh = await refresh();
    check(
      fresh.version === 2 &&
        !fresh.reclaimed &&
        !fresh.externalTicket &&
        !fresh.rows &&
        fresh.customer === address &&
        fresh.now < fresh.cutoff - 60,
      "Offer already funded or expired.",
    );
    check(
      fresh.reserve === p.reserve &&
        spendable(a, fresh.reserve) >= 60004000n + 6n * fresh.reserve,
      "Check reserve and spendable XLM.",
    );
    await send(await sign(fund(fresh, next(a)), address));
  }
  async function release(id) {
    const fresh = await refresh(),
      a = await network.loadAccount(fresh.provider);
    check(
      fresh.version === 2 &&
        fresh.now < fresh.cutoff &&
        fresh.rows.some((r) => r.id === id && r.state === "Reserved"),
      "Visit unavailable.",
    );
    if (provider) {
      check(
        spendable(a, fresh.reserve) >= 2000n,
        "Provider needs spendable XLM for the fee.",
      );
      const t = await sign(visit(fresh, id, next(a)), address);
      R(link(hash) + "~" + t.toXDR());
      return;
    }
    check(buyer && raw);
    const t = parse(raw);
    approveRequest(fresh, id, t, next(a), fresh.now);
    await send(await sign(t, address));
  }
  let requested = "";
  if (raw && p?.rows) {
    try {
      requested = parse(raw).operations[0].balanceId;
    } catch {}
  }
  const btn = (text, fn, disabled = false) => (
    <Button
      size="md"
      color="#351337"
      disabled={!!busy || disabled}
      onClick={() => work(text, fn)}
    >
      {text}
    </Button>
  );
  const last = address && localStorage.getItem("last-offer-" + address);
  return (
    <MantineProvider
      theme={{
        primaryColor: "grape",
        defaultRadius: "md",
        fontFamily: "Avenir Next,system-ui,sans-serif",
      }}
    >
      <main>
        <Stack gap="lg">
          <Group justify="space-between">
            <a className="logo" href={url}>
              Unspent
            </a>
            <Badge color="grape" variant="light">
              Stellar Testnet
            </Badge>
          </Group>
          <section className="ticket">
            <Text fw={700}>{p ? services[p.service] : "Shared checkout"}</Text>
            <Title order={1}>
              {p?.rows
                ? "Your visit pass"
                : hash
                  ? "Review the offer"
                  : "Three visits. Two signatures."}
            </Title>
            <Text>3 × 2 XLM · Claim unused visits yourself after expiry.</Text>
          </section>
          {address ? (
            <Share value={address} label="Wallet address" />
          ) : (
            btn("Connect Varial", async () => A(await connect()))
          )}
          {busy && <Alert>{busy}…</Alert>}
          {error && <Alert color="red">{error}</Alert>}
          {notice && <Alert color="teal">{notice}</Alert>}
          {pending && (
            <Alert color="orange">
              Check confirmation and reload before retrying. {receipt(pending)}
            </Alert>
          )}
          {!hash && address && (
            <Paper withBorder p="lg">
              <Stack>
                <Title order={2}>Create a provider offer</Title>
                <Text size="sm">
                  Customers can send their wallet address above to the provider
                  and wait for an offer link.
                </Text>
                <Select
                  label="Service"
                  data={services.map((label, i) => ({
                    label,
                    value: String(i),
                  }))}
                  value={service}
                  onChange={S}
                  allowDeselect={false}
                />
                <TextInput
                  label="Customer Testnet address"
                  placeholder="G…"
                  value={customer}
                  onChange={(e) => C(e.target.value.trim())}
                />
                <Select
                  label="Time from creation"
                  data={[
                    { label: "10 minutes", value: "600" },
                    { label: "3 minutes · quick test", value: "180" },
                  ]}
                  value={duration}
                  onChange={D}
                  allowDeselect={false}
                />
                <Text>
                  Set aside 2.501 XLM for the joint account and 1 XLM in ticket
                  reserves. The ticket transfers 0.0000001 XLM. Return the
                  account balance after expiry, less its fee. Reclaim an unused
                  ticket separately. Save the offer link. Setup fee limit 0.0005
                  XLM, each check-in up to 0.0002 XLM.
                </Text>
                {btn("Sign offer", create, !customer || !!pending)}
                {last && <Anchor href={link(last)}>Check last offer</Anchor>}
              </Stack>
            </Paper>
          )}
          {hash && btn("Refresh ledger", refresh)}
          {p && (
            <>
              <Paper p="lg" withBorder>
                <Stack>
                  <Text fw={700}>
                    Verify the provider address with the business
                  </Text>
                  <Text size="sm" className="wrap">
                    {p.provider}
                  </Text>
                  <Text size="sm" className="wrap">
                    Customer · {p.customer}
                  </Text>
                  <Divider />
                  <Text>
                    Recovery opens {new Date(p.cutoff * 1000).toUTCString()}
                  </Text>
                  <Text size="sm">
                    Ledger time {new Date(p.now * 1000).toUTCString()}
                  </Text>
                  <Group justify="space-between">
                    Provider setup {receipt(hash)}
                  </Group>
                  {p.version === 1 && <Alert>Archived offer · read only</Alert>}
                  {provider && p.version === 2 && !p.rows && (
                    <Share value={link(hash)} label="Offer link" />
                  )}
                  {address && !buyer && !provider && (
                    <Alert color="orange">
                      This wallet is outside the offer.
                    </Alert>
                  )}
                  {p.externalTicket ? (
                    <Alert color="orange">
                      Ticket used outside checkout. Funding is disabled.{" "}
                      {receipt(p.externalTicket)}
                    </Alert>
                  ) : !p.rows ? (
                    <>
                      <Text>
                        Pay one visit at check-in before service. A paid visit
                        cannot be recovered here, even if service fails. Lock 6
                        XLM. Keep {xlm(6n * p.reserve)} XLM in reserve until the
                        balances are claimed. Fee limit 0.0004 XLM. Funding
                        closes one minute before recovery.
                      </Text>
                      {p.now >= p.cutoff - 60 ? (
                        <Alert color="orange">Funding closed</Alert>
                      ) : (
                        buyer &&
                        p.version === 2 &&
                        btn("Lock 6 XLM", lock, !!pending)
                      )}
                    </>
                  ) : (
                    <Group justify="space-between">
                      6 XLM funded {receipt(p.funding)}
                    </Group>
                  )}
                </Stack>
              </Paper>
              {p.version === 2 && provider && p.rows && (
                <Alert color="grape" title="Collect at check-in">
                  Meet first. Wait for the paid receipt for this visit on your
                  own screen before starting. An unpaid request guarantees no
                  revenue.
                </Alert>
              )}
              {p.version === 2 && (p.now >= p.cutoff - 60 || p.merged) && (
                <Paper withBorder p="lg">
                  <Stack>
                    <Title order={3}>Provider reserves</Title>
                    {p.reclaimed ? (
                      <Group>
                        Unused ticket returned {receipt(p.reclaimed)}
                      </Group>
                    ) : (
                      !p.rows &&
                      !p.externalTicket &&
                      provider &&
                      btn(
                        "Reclaim unused ticket",
                        () => cleanup(true),
                        !!pending,
                      )
                    )}
                    {p.merged ? (
                      <Group>
                        Account closed · {xlm(25010000n - p.mergeFee)} XLM after
                        fees from the original deposit {receipt(p.merged)}
                      </Group>
                    ) : p.now >= p.cutoff && p.ledger > p.maxLedger ? (
                      <>
                        <Text>
                          Return the joint account balance to the provider. This
                          cannot touch the customer's unpaid visits. Fee limit
                          0.0001 XLM.
                        </Text>
                        {btn(
                          "Return provider reserve",
                          () => cleanup(false),
                          !!pending,
                        )}
                      </>
                    ) : (
                      <Text>
                        Refresh after expiry to return the joint account
                        balance.
                      </Text>
                    )}
                  </Stack>
                </Paper>
              )}
              {p.rows?.map(({ id, state, hash: h }, i) => (
                <Paper key={id} withBorder p="lg">
                  <Stack>
                    <Group justify="space-between">
                      <Text fw={700}>Visit {i + 1} · 2 XLM</Text>
                      <Badge color={state === "Reserved" ? "grape" : "teal"}>
                        {state}
                      </Badge>
                      {h && receipt(h)}
                    </Group>
                    <Text className="wrap" size="xs">
                      {id}
                    </Text>
                    {state === "Paid" && p.version === 2 && (
                      <Text fw={700} c="teal">
                        Visit {i + 1} paid · 2 XLM received at check-in
                      </Text>
                    )}
                    {p.version === 2 &&
                      state === "Reserved" &&
                      p.now < p.cutoff &&
                      (provider
                        ? btn("Request check-in " + (i + 1), () => release(id))
                        : buyer &&
                          id === requested && (
                            <>
                              <Text>
                                Are you with the provider and ready to start
                                visit {i + 1}? Paying now releases 2 XLM
                                immediately. This visit cannot be reclaimed here
                                even if service fails.
                              </Text>
                              {btn(
                                "Pay 2 XLM now",
                                () => release(id),
                                !!pending,
                              )}
                              <Button
                                variant="light"
                                onClick={() => location.replace(link(hash))}
                              >
                                Leave unpaid
                              </Button>
                            </>
                          ))}
                  </Stack>
                </Paper>
              ))}
              {request && (
                <>
                  <Alert color="orange">
                    Wait for payment. Do not start yet. Refresh the ledger after
                    approval.
                  </Alert>
                  <Share value={request} label="Signed visit link" />
                </>
              )}
              {raw &&
                p.rows &&
                !p.rows.some(
                  (r) => r.id === requested && r.state === "Reserved",
                ) && <Alert>Request unavailable or already settled.</Alert>}
              <Text size="sm">
                Share one request at a time. Declining closes this view and
                leaves the balance reserved. The signed link can still be
                reopened until expiry or a provider transaction changes its
                sequence.
              </Text>
              <Anchor href="http://127.0.0.1:4174" target="_blank">
                Open standalone recovery ↗
              </Anchor>
              <Text size="sm">
                Start npm run recovery separately. Use the same customer wallet
                after expiry.
              </Text>
            </>
          )}
        </Stack>
      </main>
    </MantineProvider>
  );
}
createRoot(document.getElementById("root")).render(<App />);
