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
  {
    label: "Driving",
    service: 0,
    visits: 10,
    price: 400000000n,
    story:
      "Lock the price of ten lessons today. Each time you go, you pay for one. If you stop, or the school closes, the money you didn’t use comes back by itself after the end date.",
  },
  {
    label: "Clinic",
    service: 3,
    visits: 8,
    price: 600000000n,
    story:
      "Lock the price of eight appointments today. Each time you go, you pay for one. If you stop, or the clinic closes, the money you didn’t use comes back by itself after the end date.",
  },
  {
    label: "Salon",
    service: 1,
    visits: 6,
    price: 250000000n,
    story:
      "Lock the price of six treatments today. Each time you go, you pay for one. If you stop, or the salon closes, the money you didn’t use comes back by itself after the end date.",
  },
  {
    label: "Tutoring",
    service: 2,
    visits: 12,
    price: 300000000n,
    story:
      "Lock the price of twelve sessions today. Each time you go, you pay for one. If you stop, or the tutor disappears, the money you didn’t use comes back by itself after the end date.",
  },
];
export function Welcome({ busy, onPractice, onConnect, onPreview }) {
  const [chosen, setChosen] = useState("Driving"),
    situation = situations.find((s) => s.label === chosen);
  useEffect(() => onPreview(situation), [chosen]);
  return (
    <>
      <h1>
        Buy the package. <br />
        Pay per visit.
      </h1>
      <Text size="lg" className="quiet" aria-live="polite">
        {situation.story}
      </Text>
      <SegmentedControl
        mt="lg"
        aria-label="Example package"
        radius="xl"
        fullWidth
        value={chosen}
        onChange={setChosen}
        data={situations.map((s) => s.label)}
      />
      <Stack mt="lg">
        <Button size="lg" color={ink} disabled={!!busy} onClick={onPractice}>
          Try the demo
        </Button>
        <Text size="sm" className="quiet">
          No wallet needed. You play both the business and the customer, with
          test money. You can even shut the business down halfway and see what
          happens to the refund. The demo wallets are deleted when you close
          this tab.
        </Text>
        <Divider label="Have a Varial test wallet?" />
        <Button
          size="lg"
          variant="outline"
          disabled={!!busy}
          onClick={onConnect}
        >
          Connect Varial
        </Button>
        <Anchor href="./recovery/">Get money back from a pass</Anchor>
      </Stack>
    </>
  );
}
export function Story() {
  return (
    <section className="story" aria-label="How Unspent works">
      <h2>How it works</h2>
      <ol className="steps">
        <li>
          <h3>1. Lock the full price</h3>
          <p>
            Prices are in USDC, a digital dollar. Your money is split into one
            part for each visit. The business can see it, but can’t take it
            without you.
          </p>
        </li>
        <li>
          <h3>2. Pay for one visit when you go</h3>
          <p>
            The business asks, and you say yes. Only that visit is paid. The
            rest stays locked.
          </p>
        </li>
        <li>
          <h3>3. The rest comes back by itself</h3>
          <p>
            Your refund is approved before you pay, and it goes to your wallet
            after the end date. If that ever fails, you can take it back
            yourself a day later. Want to stop sooner? You can, if the business
            agrees.
          </p>
        </li>
      </ol>
      <div className="answers">
        <section>
          <h3>Why not just pay each time?</h3>
          <p>
            If the price is the same, do that. Use Unspent when the package is
            cheaper, but you don’t want to hand over all the money on day one.
          </p>
        </section>
        <section>
          <h3>What does the business get?</h3>
          <p>
            It can see the money is there before the first visit, and it’s paid
            before each one starts. It doesn’t get all the cash on day one. If
            it needs that cash, this isn’t a good fit.
          </p>
        </section>
        <section>
          <h3>Who sends the refund?</h3>
          <p>
            Nobody has to sign it, so anyone can send it. Our script looks for
            refunds that are due day and night, and opening the pass after the
            end date sends it too. The business has a reason to do it, because
            its deposit can only come back after your refund is sent. If the
            business closes its wallet, your refund still works.
          </p>
        </section>
        <section>
          <h3>What can’t Unspent do?</h3>
          <p>
            It can’t check if a visit was good. It can’t refund a visit you
            already paid for. This is a hackathon prototype, and it only uses
            test money.
          </p>
        </section>
      </div>
    </section>
  );
}
// Typed as text, so something like 1e3 is refused and never read as 13.
// Whole cents only, so the price fits the offer's public memo exactly.
export function toStroops(text) {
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
      ? "Paste the full address. It starts with G and has 56 characters."
      : customer === address
        ? "Use a different wallet for the customer."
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
            { label: "I’m the business", value: "provider" },
            { label: "I’m the customer", value: "customer" },
          ]}
        />
      )}
      <h1>{provider ? "Create an offer" : "Ask for an offer"}</h1>
      <Text size="lg" className="quiet">
        {provider
          ? "Choose a price and how many visits. Your customer locks the full price. You get paid for one visit each time they come."
          : lab
            ? "The business makes the offer first. Switch to the business to make one."
            : "Send this address to the business. They’ll send you a link to your offer."}
      </Text>
      {!provider ? (
        <Stack mt="xl">
          {lab ? (
            <Button size="lg" color={ink} onClick={() => onRole("provider")}>
              Continue as business
            </Button>
          ) : (
            <Share value={address} label="Wallet address" />
          )}
        </Stack>
      ) : (
        <Stack mt="xl">
          <Select
            label="Service"
            description="Anyone can see this on Stellar. Clinics should choose Appointments."
            data={services.map((label, i) => ({ label, value: String(i) }))}
            value={service}
            onChange={setService}
            allowDeselect={false}
          />
          <TextInput
            label="Customer’s wallet address"
            description={lab ? "This is the demo customer." : undefined}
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
              clampBehavior="none"
              value={visits}
              onChange={setVisits}
              error={badVisits && `1 to ${limits.visits}`}
            />
            <TextInput
              label="Price per visit"
              rightSection="USDC"
              rightSectionWidth={62}
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value.trim())}
              error={badPrice && "0.10 to 9999.99 USDC"}
            />
          </Group>
          <Select
            label="End date"
            data={[
              { label: "Pick a number of days", value: "days" },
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
                  ? "Pick minutes to watch the refund arrive by itself."
                  : "After this, the money that’s left goes back to the customer."
              }
              min={1}
              max={limits.days}
              clampBehavior="none"
              value={days}
              onChange={setDays}
              error={badDays && `1 to ${limits.days} days`}
            />
          )}
          {ready && (
            <Facts
              rows={[
                ["Customer locks", short(total({ price, visits })) + " USDC"],
                ["Customer must pay within", span(closing(0, duration))],
                ...(until === "days"
                  ? [["End date", day(Date.now() + duration * 1000)]]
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
            Create offer
          </Button>
          {offers.length > 0 && (
            <Stack gap="xs">
              <Text fw={700}>Your offers</Text>
              {offers.map((o) => (
                <Anchor key={o.hash} href={"#" + o.hash}>
                  {o.visits
                    ? `${services[o.service]} · ${o.visits} × ${short(o.price)} ${o.unit ?? "XLM"} · ${day(o.opens)}`
                    : "Offer " + o.hash.slice(0, 8)}
                </Anchor>
              ))}
            </Stack>
          )}
          <Accordion variant="contained">
            <Accordion.Item value="costs">
              <Accordion.Control>What it costs you</Accordion.Control>
              <Accordion.Panel>
                <Facts
                  rows={[
                    ["Deposit you get back", deposit + " XLM"],
                    ["Held while your wallet accepts USDC", "0.5 XLM"],
                    ["Fee today, at most", "0.0009 XLM"],
                    ["Later fees, from your deposit", "under 0.02 XLM"],
                  ]}
                />
                <Text size="sm">
                  You get the deposit back by itself after the last visit or the
                  end date. If nobody buys, you get it back when the offer
                  closes. If money is left at the end, your customer’s refund is
                  sent first, then your deposit.
                </Text>
              </Accordion.Panel>
            </Accordion.Item>
          </Accordion>
        </Stack>
      )}
    </>
  );
}
