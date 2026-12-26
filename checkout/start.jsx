import React, { useEffect, useState } from "react";
import {
  Accordion,
  Anchor,
  Button,
  Divider,
  Group,
  NumberInput,
  SegmentedControl,
  Select,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { StrKey } from "@stellar/stellar-sdk";
import { Facts, ink } from "../src/ui.jsx";
import { closing, deposit, limits, services, total } from "./protocol.mjs";
import { short } from "../recovery/ledger.mjs";
import { Share } from "./share.jsx";

// Everyday packages to preview. Each uses the same offer and the same rules.
const situations = [
  { label: "Driving", service: 0, visits: 10, price: 400000000n },
  { label: "Clinic", service: 3, visits: 8, price: 600000000n },
  { label: "Salon", service: 1, visits: 6, price: 250000000n },
  { label: "Tutoring", service: 2, visits: 12, price: 300000000n },
];
export function Welcome({ busy, onPractice, onConnect, onPreview }) {
  const [chosen, setChosen] = useState("Driving");
  useEffect(
    () => onPreview(situations.find((s) => s.label === chosen)),
    [chosen],
  );
  return (
    <>
      <h1>Protect what you haven’t used.</h1>
      <Text size="lg" className="quiet">
        Pay upfront for a package. Release one payment at each visit. Take back
        the unused balance yourself after the agreed deadline, even if the
        business has closed.
      </Text>
      <Stack mt="lg" gap="xs">
        <Text size="sm" fw={700} id="situation">
          One payment mechanism, any prepaid service
        </Text>
        <SegmentedControl
          aria-labelledby="situation"
          radius="xl"
          fullWidth
          value={chosen}
          onChange={setChosen}
          data={situations.map((s) => s.label)}
        />
      </Stack>
      <Stack mt="xl">
        <Button size="lg" color={ink} disabled={!!busy} onClick={onPractice}>
          Try it with practice wallets
        </Button>
        <Text size="sm" className="quiet">
          Play both sides on Stellar Testnet. Real transactions, test tokens, no
          extension. The two disposable keys stay in this tab and disappear when
          you close it.
        </Text>
        <Divider label="or use your own Testnet wallet" />
        <Button
          size="lg"
          variant="outline"
          disabled={!!busy}
          onClick={onConnect}
        >
          Connect Varial
        </Button>
        <Anchor href="./recovery/">Recover unused visits from a pass</Anchor>
      </Stack>
    </>
  );
}
// Whole cents only, so the price fits the offer's public memo exactly.
function toStroops(text) {
  const m = /^(\d{1,4})(?:\.(\d{1,2}))?$/.exec(String(text));
  return m ? BigInt(m[1] + (m[2] ?? "").padEnd(2, "0")) * 100000n : 0n;
}
const span = (s) =>
  s >= 7200 ? Math.round(s / 3600) + " hours" : Math.round(s / 60) + " minutes";
const day = (ms) =>
  new Date(ms).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
export function Start({
  address,
  busy,
  offers,
  lab,
  role,
  onRole,
  onCreate,
  onPreview,
}) {
  const [service, setService] = useState("0"),
    [customer, setCustomer] = useState(
      lab ? lab.keys.customer.publicKey() : "",
    ),
    [until, setUntil] = useState(lab ? "240" : "days"),
    [days, setDays] = useState(30),
    [visits, setVisits] = useState(3),
    [amount, setAmount] = useState("2");
  const invalid =
    customer && !StrKey.isValidEd25519PublicKey(customer)
      ? "Paste the full public address. It starts with G."
      : customer === address
        ? "The customer needs a different wallet."
        : null;
  const provider = role === "provider",
    duration = until === "days" ? days * 86400 : Number(until),
    price = toStroops(amount),
    badVisits = !(
      Number.isInteger(visits) &&
      visits >= 1 &&
      visits <= limits.visits
    ),
    badPrice = !(price >= limits.minPrice && price <= limits.maxPrice),
    badDays =
      until === "days" &&
      !(Number.isInteger(days) && days >= 1 && days <= limits.days),
    ready = !badVisits && !badPrice && !badDays;
  useEffect(() => {
    if (ready) onPreview({ service: Number(service), visits, price });
  }, [ready, service, visits, price]);
  return (
    <>
      {!lab && (
        <SegmentedControl
          aria-label="Your side"
          radius="xl"
          value={role}
          onChange={onRole}
          data={[
            { label: "I provide the service", value: "provider" },
            { label: "I’m the customer", value: "customer" },
          ]}
        />
      )}
      <h1>{provider ? "Create an offer" : "Ask for an offer"}</h1>
      <Text size="lg" className="quiet">
        {provider
          ? "Your customer funds every visit up front. You collect one at each check-in, before you start."
          : lab
            ? "The provider creates the offer first. Switch to the provider side to make one."
            : "Send your wallet address to the provider. They will reply with an offer link to open here."}
      </Text>
      {!provider ? (
        <Stack mt="xl">
          {lab ? (
            <Button size="lg" color={ink} onClick={() => onRole("provider")}>
              Continue as provider
            </Button>
          ) : (
            <Share value={address} label="Wallet address" />
          )}
        </Stack>
      ) : (
        <Stack mt="xl">
          <Select
            label="Service"
            description="Visible on Stellar’s public ledger. Clinics should choose Appointments."
            data={services.map((label, i) => ({ label, value: String(i) }))}
            value={service}
            onChange={setService}
            allowDeselect={false}
          />
          <TextInput
            label="Customer Testnet address"
            description={
              lab ? "Filled in with your practice customer." : undefined
            }
            placeholder="G…"
            value={customer}
            error={invalid}
            readOnly={!!lab}
            onChange={(e) => setCustomer(e.target.value.trim())}
          />
          <Group grow align="start">
            <NumberInput
              label="Visits"
              min={1}
              max={limits.visits}
              allowDecimal={false}
              value={visits}
              onChange={setVisits}
              error={badVisits && `1 to ${limits.visits}`}
            />
            <NumberInput
              label="Price per visit"
              suffix=" XLM"
              min={0.1}
              max={9999.99}
              decimalScale={2}
              allowNegative={false}
              value={amount}
              onChange={(v) => setAmount(String(v))}
              error={badPrice && "0.10 to 9999.99 XLM"}
            />
          </Group>
          <Select
            label="Time until recovery opens"
            data={[
              { label: "Choose days", value: "days" },
              { label: "10 minutes", value: "600" },
              { label: "4 minutes", value: "240" },
              { label: "3 minutes · quick test", value: "180" },
            ]}
            value={until}
            onChange={setUntil}
            allowDeselect={false}
          />
          {until === "days" && (
            <NumberInput
              label="Days"
              description={
                lab
                  ? "Practice keys disappear with this tab. Pick minutes instead to try recovery."
                  : "The customer can take back unpaid visits after this."
              }
              min={1}
              max={limits.days}
              allowDecimal={false}
              value={days}
              onChange={setDays}
              error={badDays && `1 to ${limits.days} days`}
            />
          )}
          {ready && (
            <Facts
              rows={[
                ["Customer locks", short(total({ price, visits })) + " XLM"],
                ["Offer open for", span(closing(0, duration))],
                ...(until === "days"
                  ? [["Recovery opens", day(Date.now() + duration * 1000)]]
                  : []),
              ]}
            />
          )}
          <Button
            size="lg"
            color={ink}
            disabled={!!busy || !customer || !!invalid || !ready}
            onClick={() =>
              onCreate({
                customer,
                service: Number(service),
                duration,
                visits,
                price,
              })
            }
          >
            Sign offer
          </Button>
          {offers.length > 0 && (
            <Stack gap="xs">
              <Text fw={700}>Your offers in this browser</Text>
              {offers.map((o) => (
                <Anchor key={o.hash} href={"#" + o.hash}>
                  {o.visits
                    ? `${services[o.service]} · ${o.visits} × ${short(o.price)} XLM · ${day(o.opens)}`
                    : "Offer " + o.hash.slice(0, 8)}
                </Anchor>
              ))}
            </Stack>
          )}
          <Accordion variant="contained">
            <Accordion.Item value="costs">
              <Accordion.Control>What you set aside</Accordion.Control>
              <Accordion.Panel>
                <Facts
                  rows={[
                    ["Joint account deposit", deposit() + " XLM"],
                    ["Ticket reserve", "1 XLM"],
                    ["Setup fee, at most", "0.0005 XLM"],
                    ["Each check-in, from the deposit", "up to 0.0002 XLM"],
                  ]}
                />
                <Text size="sm">
                  You can take the deposit back once recovery opens, even if
                  nobody buys, less network fees. With a long deadline it stays
                  locked until then. The ticket reserve is released when the
                  customer funds the pass, or when you reclaim an unsold offer.
                </Text>
              </Accordion.Panel>
            </Accordion.Item>
          </Accordion>
        </Stack>
      )}
    </>
  );
}
