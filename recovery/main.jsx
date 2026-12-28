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
  short,
  sums,
  money,
  lessFee,
  offline,
  validateSigned,
  reconcile,
} from "./ledger.mjs";
import { seed } from "./fixture.mjs";
import { practice } from "./practice.mjs";
import { connect } from "./varial.mjs";
import { Header, ink, theme, txLink } from "../src/ui.jsx";
import "./style.css";

// Checkout on the same origin can hand over its demo customer.
const shared = location.hash === "#demo" ? practice() : null;

const fmt = (t) =>
  new Date(t).toISOString().slice(0, 19).replace("T", " ") + " UTC";
const brief = (a) => a.slice(0, 8) + "…" + a.slice(-8);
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
          ? "We can’t find this wallet or payment. Refresh and try again."
          : offline(e) ||
              e?.message?.slice(0, 200) ||
              "That didn’t go through. Check your internet and your wallet.",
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
    if (
      money(intent.gross) !== money(review.gross) ||
      intent.cap !== review.cap
    )
      throw Error("The amount changed. Check it again.");
    let xdr;
    if (demo) {
      if (demo.publicKey() !== address) throw Error("Wrong demo account.");
      intent.unsigned.sign(demo);
      xdr = intent.unsigned.toXDR();
    } else {
      if ((await connect()) !== address)
        throw Error(
          "Varial is using a different wallet. Switch back to this one.",
        );
      const response = await signTransaction(intent.unsigned.toXDR(), {
        address,
        networkPassphrase: Networks.TESTNET,
      });
      if (response.error || !response.signedTxXdr)
        throw Error("You didn’t approve this in Varial, so nothing was sent.");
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
    work("Looking for your money", () => scan(key.publicKey()));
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
          <Title order={1}>Get your money back</Title>
          <Text size="lg">
            Money you didn’t use comes back to your wallet by itself after the
            end date. If it hasn’t, take it back here. You don’t need the
            business for this.
          </Text>
        </div>
        <Stack gap="lg">
          {!snapshot && !demo && !pending && !busy && (
            <Paper p="lg" withBorder>
              <Stack>
                <TextInput
                  label="Your wallet address"
                  description="It starts with G. Never paste a secret key."
                  placeholder="G…"
                  value={address}
                  onChange={(e) => {
                    const value = e.currentTarget.value.trim();
                    if (!value || value.startsWith("G")) setAddress(value);
                  }}
                />
                <Stack gap="sm">
                  <Button
                    disabled={!address || !!busy}
                    onClick={() =>
                      work("Looking for your money", () => scan(address))
                    }
                  >
                    Find my money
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
                    Connect Varial
                  </Button>
                </Stack>
                <Divider label="or try the demo" />
                <Text size="sm">
                  We’ll make a demo wallet with two payments of 2 USDC. You can
                  take them back after about 20 seconds. The wallet is deleted
                  when you reload this page.
                </Text>
                <Button
                  color={ink}
                  onClick={() =>
                    work("Making your demo wallet", async () => {
                      const k = await seed();
                      setDemo(k);
                      setAddress(k.publicKey());
                      await scan(k.publicKey());
                    })
                  }
                >
                  Create a demo wallet
                </Button>
              </Stack>
            </Paper>
          )}
          {(snapshot || demo || pending) && (
            <Group justify="space-between">
              <div>
                <Text fw={700}>
                  {demo ? "Demo wallet" : "Wallet"} · {brief(address)}
                </Text>
                {snapshot && (
                  <Text size="sm">Last checked {fmt(snapshot.time)}</Text>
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
                          "The money didn’t move. Check the list below, then try again.",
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
            <Alert
              color="teal"
              title={"You got " + money(receipt.net) + " back"}
            >
              The network fee was {short(receipt.fee)} XLM ·{" "}
              <Anchor
                href={txLink(receipt.hash)}
                target="_blank"
                rel="noreferrer"
              >
                See the receipt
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
            <Alert color="orange" title="This may still work">
              <Anchor
                href={txLink(pending.hash)}
                target="_blank"
                rel="noreferrer"
              >
                See it on Stellar
              </Anchor>{" "}
              or refresh to check again.
            </Alert>
          )}
          {problem && (
            <Alert color="red" title="That didn’t work">
              {problem}
            </Alert>
          )}
          {busy && <Text role="status">{busy}…</Text>}
          {snapshot && (
            <>
              {entries.length === 0 ? (
                <Paper p="lg" withBorder>
                  There’s no money to take back for this wallet right now.
                </Paper>
              ) : (
                <Text size="sm">
                  Choose what to take back, up to {maxClaims} at a time. Only
                  choose payments you know, because anyone can send one that
                  looks like this.
                </Text>
              )}
              {ripe.length > 1 && (
                <Button
                  variant="light"
                  disabled={!!busy}
                  onClick={() => pick(ripe.map((r) => r.id))}
                >
                  Choose all {ripe.length}
                </Button>
              )}
              {entries.map((r) => {
                const available = snapshot.time >= r.cutoff,
                  checked = picked.includes(r.id);
                return (
                  <Paper key={r.id} p="lg" withBorder>
                    <Group justify="space-between">
                      <Checkbox
                        label={money(sums([r]))}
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
                        {available ? "Ready" : "Locked"}
                      </Badge>
                    </Group>
                    <Text mt="sm" size="sm">
                      {r.automatic
                        ? "Comes back by itself. If it hasn’t, you can take it from "
                        : "End date "}
                      {fmt(r.cutoff)}
                    </Text>
                    <Text className="wrap" size="xs" c="dimmed">
                      Shared account · {r.joint}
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
                <Text>
                  {snapshot.skipped} other payments not shown, because they
                  don’t come from an Unspent pass.
                </Text>
              )}
              {entries.length > 0 && (
                <Button
                  size="lg"
                  color={ink}
                  disabled={!!busy || !picked.length || !!pending}
                  onClick={() =>
                    work("Checking", async () =>
                      setReview(await prepare(address, selected)),
                    )
                  }
                >
                  Take it back
                </Button>
              )}
              <Text size="sm">
                Still locked? Come back after the date shown and refresh.{" "}
                {demo
                  ? "Starting over deletes this demo wallet."
                  : "You’ll need the same wallet in Varial."}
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
              Start over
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
        title="Take this money back?"
        closeButtonProps={{ "aria-label": "Close" }}
      >
        {review && (
          <Stack>
            <Text className="wrap" size="sm">
              To {address}
            </Text>
            {selected.map((r) => (
              <Text key={r.id} size="xs" className="wrap">
                {money(sums([r]))} · {r.id}
              </Text>
            ))}
            <Divider />
            <Text>
              Total: {money(review.gross)}
              <br />
              Network fee, at most: {short(review.cap)} XLM
            </Text>
            <Text fw={700}>
              You get at least {money(lessFee(review.gross, review.cap))}
            </Text>
            <Button
              size="md"
              color={ink}
              loading={!!busy}
              onClick={() => work("Sending", sign)}
            >
              {demo ? "Take it back" : "Approve in Varial"}
            </Button>
          </Stack>
        )}
      </Modal>
    </MantineProvider>
  );
}
createRoot(document.getElementById("root")).render(<App />);
