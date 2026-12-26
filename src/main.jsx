import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  MantineProvider,
  Button,
  Badge,
  Group,
  Text,
  Title,
  SegmentedControl,
  Loader,
  Anchor,
  Modal,
  Stack,
  Alert,
  Divider,
  ThemeIcon,
} from "@mantine/core";
import {
  IconArrowUpRight,
  IconRosetteDiscountCheck,
  IconCheck,
  IconReceiptRefund,
  IconLock,
  IconCar,
  IconScissors,
  IconBook,
} from "@tabler/icons-react";
import "@mantine/core/styles.css";
import "./style.css";

const services = {
  Driving: ["Driving lessons", IconCar],
  Salon: ["Salon visits", IconScissors],
  Tutoring: ["Tutoring sessions", IconBook],
};
function Pass({ service, s }) {
  const [name, Icon] = services[service];
  return (
    <div className="paper">
      <div className="ticket">
        <Group justify="space-between" p="lg">
          <b>Unspent pass</b>
          <Icon size={26} />
        </Group>
        <svg viewBox="0 0 370 155" className="wave" aria-hidden="true">
          {Array.from({ length: 72 }, (_, i) => {
            const u = i / 71,
              x = 10 + u * 350,
              y = 75 + 44 * Math.sin(u * 6.283);
            return (
              <ellipse
                key={i}
                cx={x}
                cy={y}
                rx="81"
                ry="39"
                transform={
                  "rotate(" + (-48 + 186 * u) + " " + x + " " + y + ")"
                }
                stroke="currentColor"
                strokeWidth="1.5"
                fill="none"
              />
            );
          })}
        </svg>
        <div className="info">
          <Title order={2}>{name}</Title>
          <Text fw={500}>3 visits at 2 XLM each</Text>
        </div>
        <div className="punches">
          {[0, 1, 2].map((i) => {
            const paid = i === 0 && s.release,
              back = i > 0 && s.recovery;
            return (
              <div key={i}>
                <ThemeIcon
                  size={46}
                  radius="xl"
                  variant={paid ? "filled" : "outline"}
                  color="#351337"
                >
                  {paid ? <IconCheck /> : back ? <IconReceiptRefund /> : i + 1}
                </ThemeIcon>
                <Text mt={5} size="sm" fw={600}>
                  {paid
                    ? "Paid"
                    : back
                      ? "Returned"
                      : s.stage === "eligible"
                        ? "Claimable"
                        : s.funding
                          ? "Locked"
                          : "Visit " + (i + 1)}
                </Text>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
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
      "Set aside 6 XLM",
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
      "The merchant received 2 XLM. The remaining funds are still on Stellar.",
    ],
    offline: [
      "Merchant offline",
      "The merchant process has exited. A separate program is looking for unused funds with just the customer key.",
    ],
    waiting: [
      "4 XLM remaining",
      "The merchant process exited. A fresh customer process found two balances on Stellar. Recovery opens at expiry, even if the business stays closed.",
    ],
    eligible: [
      "Claiming 4 XLM",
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
        ["Paid to merchant", "2 XLM"],
        ["Network fee for recovery", s.fee + " XLM"],
        ["Back in your wallet", s.net + " XLM"],
      ]
    : [
        ["Package price", "6 XLM"],
        ["Paid to merchant", s.release ? "2 XLM" : s.funding ? "0 XLM" : "—"],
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
      <header>
        <Group justify="space-between">
          <Group gap="xs">
            <svg width="34" height="32" viewBox="0 0 36 34" aria-hidden="true">
              <path
                d="M4 3v13a14 14 0 0028 0V3M13 3v13a5 5 0 0010 0V3"
                fill="none"
                stroke="currentColor"
                strokeWidth="5.5"
              />
            </svg>
            <b className="brand">Unspent</b>
          </Group>
          <Badge variant="light" color="grape" size="lg" tt="none">
            Stellar Testnet
          </Badge>
        </Group>
      </header>
      <main>
        <Pass s={s} service={service} />
        <section>
          {idle ? (
            <SegmentedControl
              aria-label="Example service"
              data={Object.keys(services)}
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
          <Stack my={20} gap={0}>
            {facts.map(([a, b]) => (
              <Group className="fact" key={a} justify="space-between">
                <Text>{a}</Text>
                <b>{b}</b>
              </Group>
            ))}
          </Stack>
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
            <Button
              fullWidth
              color="#351337"
              size="lg"
              radius="md"
              onClick={start}
            >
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
                href={
                  "https://horizon-testnet.stellar.org/transactions/" + hash
                }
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
  <MantineProvider
    theme={{
      fontFamily: "Avenir Next, system-ui, sans-serif",
      primaryColor: "grape",
    }}
  >
    <App />
  </MantineProvider>,
);
