import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  MantineProvider,
  Button,
  Group,
  Text,
  SegmentedControl,
  Loader,
  Anchor,
  Modal,
  Stack,
  Alert,
  Divider,
} from "@mantine/core";
import {
  IconArrowUpRight,
  IconRosetteDiscountCheck,
  IconLock,
} from "@tabler/icons-react";
import "@mantine/core/styles.css";
import { Facts, Header, Pass, ink, theme, txLink } from "./ui.jsx";

const services = ["Driving", "Salon", "Tutoring"];
function punches(s) {
  return [0, 1, 2].map((i) => {
    if (i === 0 && s.release) return { label: "Paid", mark: "paid" };
    if (i > 0 && s.recovery) return { label: "Returned", mark: "back" };
    if (s.stage === "eligible") return { label: "Claimable" };
    return { label: s.funding ? "Locked" : "Visit " + (i + 1) };
  });
}
function App() {
  const [s, update] = useState({ stage: "idle" }),
    [service, select] = useState("Driving"),
    [modal, toggle] = useState(false),
    [error, fail] = useState(false);
  useEffect(() => {
    let alive = true,
      timer;
    async function poll() {
      try {
        const r = await fetch("/state");
        if (!r.ok) throw Error();
        const data = await r.json();
        if (alive) {
          update(data);
          fail(false);
        }
      } catch {
        if (alive) fail(true);
      }
      if (alive) timer = setTimeout(poll, 600);
    }
    poll();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, []);
  async function start() {
    try {
      const r = await fetch("/start", {
        method: "POST",
        headers: { "X-Unspent": "testnet" },
      });
      if (!r.ok && r.status !== 409) throw Error();
      update(await r.json());
    } catch {
      fail(true);
    }
  }
  const views = {
    idle: [
      "What if they close?",
      "You prepay for three visits. The business closes after one. Watch how you can recover the other two on Stellar.",
    ],
    setup: [
      "Setting up",
      "Creating disposable customer and merchant accounts on Stellar Testnet. No wallet connection or real money is needed.",
    ],
    funding: [
      "Set aside 6 USDC",
      "Funding three separate balances. Each visit requires both signatures before the agreed deadline.",
    ],
    checking: [
      "Can they take it all?",
      "Testing a payment with the merchant signature alone. Stellar should reject this attempt.",
    ],
    paying: [
      "Merchant blocked",
      "Stellar rejected the one-sided payment. Now both demo accounts sign for one completed visit.",
    ],
    paid: [
      "One visit paid",
      "The merchant received 2 USDC. The remaining funds are still on Stellar.",
    ],
    offline: [
      "Merchant offline",
      "The merchant process has exited. A separate program is looking for unused funds with just the customer key.",
    ],
    waiting: [
      "4 USDC remaining",
      "The merchant process exited. A fresh customer process found two balances on Stellar. Recovery opens at expiry, even if the business stays closed.",
    ],
    eligible: [
      "Claiming 4 USDC",
      "The ledger reached the deadline. The customer signs alone and pays the network fee.",
    ],
    done: [
      "Funds recovered",
      "The customer reclaimed both unused visits. The merchant kept payment for the one completed visit.",
    ],
    failed: [
      "Run interrupted",
      "Check the terminal and Testnet availability before retrying. A new run creates fresh disposable accounts.",
    ],
  };
  const [title, detail] = views[s.stage];
  const idle = s.stage === "idle",
    done = s.stage === "done",
    running = !idle && !done && s.stage !== "failed";
  const links = [
    ["Setup", s.setup],
    ["Funding", s.funding],
    ["Merchant payment", s.release],
    ["Customer recovery", s.recovery],
  ].filter((x) => x[1]);
  const facts = done
    ? [
        ["Paid to merchant", "2 USDC"],
        ["Back in your wallet", s.net + " USDC"],
        ["Network fee for recovery", s.fee + " XLM"],
      ]
    : [
        ["Package price", "6 USDC"],
        ["Paid to merchant", s.release ? "2 USDC" : s.funding ? "0 USDC" : "—"],
        [
          s.seconds != null ? "Ledger time left" : "Recovery opens",
          s.seconds != null
            ? s.seconds + " seconds"
            : s.cutoff
              ? new Date(s.cutoff * 1000).toISOString().slice(11, 19) + " UTC"
              : "45s after setup",
        ],
      ];
  return (
    <>
      <Header />
      <main>
        <Pass service={services.indexOf(service)} punches={punches(s)} />
        <section>
          {idle ? (
            <SegmentedControl
              aria-label="Example service"
              data={services}
              value={service}
              onChange={select}
              radius="xl"
            />
          ) : (
            <Group gap="xs">
              {running ? (
                <Loader size="sm" color="grape" />
              ) : done ? (
                <IconRosetteDiscountCheck />
              ) : null}
              <Text fw={600}>
                {s.exited
                  ? "Merchant offline · Recovery tool"
                  : "Testnet demonstration"}
              </Text>
            </Group>
          )}
          <div aria-live="polite">
            <h1>{title}</h1>
            <Text size="lg" c="#705970">
              {detail}
            </Text>
          </div>
          <Facts rows={facts} />
          {error ? (
            <Alert color="red">
              Connection lost. Waiting for the local server.
            </Alert>
          ) : running ? (
            <Group gap="xs">
              <IconLock size={18} />
              <Text fw={600}>
                {s.exited
                  ? "Customer key only"
                  : s.blocked
                    ? "Two signatures required"
                    : "Scripted demo accounts"}
              </Text>
            </Group>
          ) : (
            <Button fullWidth color={ink} size="lg" radius="md" onClick={start}>
              {idle ? "Run the shutdown test" : "Run again"}
            </Button>
          )}
          <Group justify="space-between" mt="md">
            <Text size="sm" c="#705970">
              {idle
                ? "Automated signers · Test tokens only"
                : s.blocked
                  ? "Merchant-only attempt rejected"
                  : "Public ledger verification"}
            </Text>
            {links.length > 0 && (
              <Button
                variant="subtle"
                color="grape"
                onClick={() => toggle(true)}
                rightSection={<IconArrowUpRight size={16} />}
              >
                View proof
              </Button>
            )}
          </Group>
        </section>
      </main>
      <footer>
        <Text size="sm">
          Local demonstration · Example services share the same payment rules.
        </Text>
      </footer>
      <Modal
        opened={modal}
        onClose={() => toggle(false)}
        title="Stellar Testnet receipts"
        closeButtonProps={{ "aria-label": "Close" }}
        centered
        size="lg"
      >
        <Stack>
          {links.map(([label, hash]) => (
            <div key={label}>
              <Text fw={600}>{label}</Text>
              <Anchor
                style={{ overflowWrap: "anywhere" }}
                target="_blank"
                rel="noreferrer"
                href={txLink(hash)}
              >
                {hash}
              </Anchor>
            </div>
          ))}
          <Divider />
          <Text size="sm">
            The local runner simulates both signers. The recovery worker
            receives only the disposable customer key. Fees for setup and use
            are paid separately.
          </Text>
        </Stack>
      </Modal>
    </>
  );
}
createRoot(document.getElementById("root")).render(
  <MantineProvider theme={theme}>
    <App />
  </MantineProvider>,
);
