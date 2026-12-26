import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  MantineProvider,
  Text,
  Title,
  Stack,
  Group,
  Badge,
  TextInput,
  Button,
  Checkbox,
  Paper,
  Alert,
  Anchor,
  Divider,
  Modal,
} from "@mantine/core";
import "@mantine/core/styles.css";
import {
  IconArrowBackUp,
  IconWallet,
  IconRefresh,
  IconExternalLink,
} from "@tabler/icons-react";
import { signTransaction } from "@stellar/varial-sdk";
import { Networks } from "@stellar/stellar-sdk";
import {
  discover,
  maxClaims,
  prepare,
  submit,
  xlm,
  validateSigned,
  reconcile,
} from "./ledger.mjs";
import { seed } from "./fixture.mjs";
import { practice } from "./practice.mjs";
import { connect } from "./varial.mjs";
import { Header, ink, theme, txLink } from "../src/ui.jsx";
import "./style.css";

// Checkout on the same origin can hand over its practice customer.
const shared = location.hash === "#practice" ? practice() : null;

const fmt = (t) =>
  new Date(t).toISOString().slice(0, 19).replace("T", " ") + " UTC";
const short = (a) => a.slice(0, 8) + "…" + a.slice(-8);
function App() {
  const [address, setAddress] = useState(""),
    [snapshot, setSnapshot] = useState(null),
    [demo, setDemo] = useState(null);
  const [picked, pick] = useState([]),
    [busy, setBusy] = useState(""),
    [problem, setProblem] = useState(""),
    [review, setReview] = useState(null),
    [receipt, setReceipt] = useState(null),
    [pending, setPending] = useState("");
  const entries = snapshot?.entries ?? [],
    selected = entries.filter((e) => picked.includes(e.id)),
    ripe = entries.filter((e) => snapshot.time >= e.cutoff).slice(0, maxClaims);
  async function work(label, fn) {
    if (busy) return;
    setBusy(label);
    setProblem("");
    try {
      await fn();
    } catch (e) {
      setReview(null);
      setProblem(
        e?.response?.status === 404
          ? "An account or balance is unavailable. Scan again."
          : e?.message?.slice(0, 200) ||
              "Could not complete this request. Check your network and wallet.",
      );
    } finally {
      setBusy("");
    }
  }
  async function scan(a) {
    setSnapshot(null);
    pick([]);
    setReview(null);
    const data = await discover(a);
    setSnapshot(data);
  }
  async function sign() {
    const intent = await prepare(address, selected);
    if (intent.gross !== review.gross || intent.cap !== review.cap)
      throw Error("Quote changed. Review again.");
    let xdr;
    if (demo) {
      if (demo.publicKey() !== address) throw Error("Wrong demo account.");
      intent.unsigned.sign(demo);
      xdr = intent.unsigned.toXDR();
    } else {
      if ((await connect()) !== address)
        throw Error("Select the same address in Varial.");
      const response = await signTransaction(intent.unsigned.toXDR(), {
        address,
        networkPassphrase: Networks.TESTNET,
      });
      if (response.error || !response.signedTxXdr)
        throw Error("Wallet approval cancelled or unavailable.");
      xdr = response.signedTxXdr;
    }
    validateSigned(intent, xdr);
    setReceipt(null);
    setPending(intent);
    const result = await submit(intent, xdr);
    setReceipt(result);
    setPending("");
    setReview(null);
    await scan(address);
  }
  useEffect(() => {
    if (!shared) return;
    const key = shared.keys.customer;
    setDemo(key);
    setAddress(key.publicKey());
    work("Scanning Stellar", () => scan(key.publicKey()));
  }, []);
  const reset = () => {
    history.replaceState(null, "", location.pathname);
    setAddress("");
    setSnapshot(null);
    setDemo(null);
    pick([]);
    setReceipt(null);
    setProblem("");
    setPending("");
  };
  return (
    <MantineProvider theme={theme}>
      <Header />
      <main>
        <div className="head">
          <Title order={1}>Recover unused funds</Title>
          <Text size="lg">
            Find balances on Stellar without the merchant or an Unspent login.
            You can claim only after the ledger reaches the deadline.
          </Text>
        </div>
        <Stack gap="lg">
          {!snapshot && !demo && !pending && !busy && (
            <Paper p="lg" withBorder>
              <Stack>
                <TextInput
                  label="Public Testnet account"
                  description="Only public G addresses. Never paste a secret key."
                  placeholder="G…"
                  value={address}
                  onChange={(e) => {
                    const value = e.currentTarget.value.trim();
                    if (!value || value.startsWith("G")) setAddress(value);
                  }}
                />
                <Group grow>
                  <Button
                    disabled={!address || !!busy}
                    onClick={() => work("Scanning", () => scan(address))}
                  >
                    Find balances
                  </Button>
                  <Button
                    variant="outline"
                    leftSection={<IconWallet size={17} />}
                    disabled={!!busy}
                    onClick={() =>
                      work("Connecting", async () => {
                        const a = await connect();
                        setAddress(a);
                        await scan(a);
                      })
                    }
                  >
                    Use Varial
                  </Button>
                </Group>
                <Divider label="or try a separate test" />
                <Text size="sm">
                  Create two sample balances using Friendbot. This disposable
                  wallet stays in this tab until reset or reload. No merchant
                  process is involved.
                </Text>
                <Button
                  color={ink}
                  onClick={() =>
                    work("Funding two test balances", async () => {
                      const k = await seed();
                      setDemo(k);
                      setAddress(k.publicKey());
                      await scan(k.publicKey());
                    })
                  }
                >
                  Create practice wallet
                </Button>
              </Stack>
            </Paper>
          )}
          {(snapshot || demo || pending) && (
            <Group justify="space-between">
              <div>
                <Text fw={700}>
                  {demo ? "Practice wallet" : "Public account"} ·{" "}
                  {short(address)}
                </Text>
                {snapshot && (
                  <Text size="sm">
                    Ledger {snapshot.sequence} · {fmt(snapshot.time)}
                  </Text>
                )}
              </div>
              <Button
                variant="light"
                leftSection={<IconRefresh size={16} />}
                disabled={!!busy}
                onClick={() =>
                  work("Refreshing", async () => {
                    if (pending) {
                      const confirmed = await reconcile(pending);
                      setReceipt(confirmed);
                      setPending("");
                      if (!confirmed)
                        setProblem(
                          "No successful claim was found. Review the latest balances before retrying.",
                        );
                    }
                    await scan(address);
                  })
                }
              >
                Refresh
              </Button>
            </Group>
          )}
          {receipt && (
            <Alert color="teal" title={"Received " + xlm(receipt.net) + " XLM"}>
              Network fee {xlm(receipt.fee)} XLM ·{" "}
              <Anchor
                href={txLink(receipt.hash)}
                target="_blank"
                rel="noreferrer"
              >
                Verify receipt
              </Anchor>
              {shared?.offer && (
                <>
                  {" · "}
                  <Anchor href={"../#" + shared.offer}>
                    Back to your pass
                  </Anchor>
                </>
              )}
            </Alert>
          )}
          {pending && !busy && (
            <Alert color="orange" title="Outcome unconfirmed">
              <Anchor
                href={txLink(pending.hash)}
                target="_blank"
                rel="noreferrer"
              >
                Check the transaction
              </Anchor>{" "}
              or choose Refresh to check its status.
            </Alert>
          )}
          {problem && (
            <Alert color="red" title="Check before continuing">
              {problem}
            </Alert>
          )}
          {busy && <Text role="status">{busy}…</Text>}
          {snapshot && (
            <>
              {entries.length === 0 ? (
                <Paper p="lg" withBorder>
                  No matching XLM balances at this ledger.
                </Paper>
              ) : (
                <Text size="sm">
                  Check each ID against your own records. Anyone can create a
                  similar balance. Select up to {maxClaims}.
                </Text>
              )}
              {ripe.length > 1 && (
                <Button
                  variant="light"
                  disabled={!!busy}
                  onClick={() => pick(ripe.map((r) => r.id))}
                >
                  Select {ripe.length} available
                </Button>
              )}
              {entries.map((r) => {
                const available = snapshot.time >= r.cutoff,
                  checked = picked.includes(r.id);
                return (
                  <Paper key={r.id} p="lg" withBorder>
                    <Group justify="space-between">
                      <Checkbox
                        label={r.amount + " XLM"}
                        checked={checked}
                        disabled={
                          !!busy ||
                          !available ||
                          (!checked && picked.length >= maxClaims)
                        }
                        onChange={() =>
                          pick(
                            checked
                              ? picked.filter((x) => x !== r.id)
                              : [...picked, r.id],
                          )
                        }
                      />
                      <Badge
                        color={available ? "teal" : "grape"}
                        variant="light"
                        tt="none"
                      >
                        {available ? "Available" : "Locked"}
                      </Badge>
                    </Group>
                    <Text mt="sm" size="sm">
                      Recovery from {fmt(r.cutoff)}
                    </Text>
                    <Text className="wrap" size="xs" c="dimmed">
                      Other claimant · {r.joint}
                    </Text>
                    <Anchor
                      className="wrap"
                      size="xs"
                      target="_blank"
                      rel="noreferrer"
                      href={
                        "https://horizon-testnet.stellar.org/claimable_balances/" +
                        r.id
                      }
                    >
                      {r.id} <IconExternalLink size={12} />
                    </Anchor>
                  </Paper>
                );
              })}
              {snapshot.skipped > 0 && (
                <Text>{snapshot.skipped} unsupported entries excluded.</Text>
              )}
              {entries.length > 0 && (
                <Button
                  size="lg"
                  color={ink}
                  disabled={!!busy || !picked.length || !!pending}
                  onClick={() =>
                    work("Checking eligibility", async () =>
                      setReview(await prepare(address, selected)),
                    )
                  }
                >
                  Review claim
                </Button>
              )}
              <Text size="sm">
                Refresh after the cutoff. The public network must be reachable.{" "}
                {demo
                  ? "Reset clears this temporary wallet."
                  : "Signing requires the matching Testnet wallet in Varial."}
              </Text>
            </>
          )}
          {address && (
            <Button
              variant="subtle"
              disabled={!!busy}
              leftSection={<IconArrowBackUp size={17} />}
              onClick={reset}
            >
              Reset and clear account
            </Button>
          )}
        </Stack>
      </main>
      <Modal
        centered
        opened={!!review}
        onClose={() => {
          if (!busy) setReview(null);
        }}
        title="Confirm Testnet claim"
        closeButtonProps={{ "aria-label": "Close" }}
      >
        {review && (
          <Stack>
            <Text className="wrap" size="sm">
              Credit to {address}
            </Text>
            {selected.map((r) => (
              <Text key={r.id} size="xs" className="wrap">
                {r.amount} XLM · {r.id}
              </Text>
            ))}
            <Divider />
            <Text>
              Gross amount · {xlm(review.gross)} XLM
              <br />
              Maximum fee · {xlm(review.cap)} XLM
            </Text>
            <Text fw={700}>
              Receive at least {xlm(review.gross - review.cap)} XLM
            </Text>
            <Button
              size="md"
              color={ink}
              loading={!!busy}
              onClick={() => work("Signing and submitting", sign)}
            >
              {demo ? "Sign with practice wallet" : "Review in Varial"}
            </Button>
          </Stack>
        )}
      </Modal>
    </MantineProvider>
  );
}
createRoot(document.getElementById("root")).render(<App />);
