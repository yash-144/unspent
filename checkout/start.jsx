import React, { useState } from "react";
import {
  Accordion,
  Anchor,
  Button,
  Divider,
  SegmentedControl,
  Select,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { StrKey } from "@stellar/stellar-sdk";
import { Facts, ink } from "../src/ui.jsx";
import { services } from "./protocol.mjs";
import { Share } from "./share.jsx";

export function Welcome({ busy, onPractice, onConnect }) {
  return (
    <>
      <h1>Prepay for three. Keep what you don’t use.</h1>
      <Text size="lg" className="quiet">
        The provider collects one visit at a time, and only when you both sign.
        After the deadline you take back the rest yourself, even if the business
        has closed.
      </Text>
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
export function Start({ address, busy, last, lab, role, onRole, onCreate }) {
  const [service, setService] = useState("0"),
    [customer, setCustomer] = useState(
      lab ? lab.keys.customer.publicKey() : "",
    ),
    [duration, setDuration] = useState(lab ? "240" : "600");
  const invalid =
    customer && !StrKey.isValidEd25519PublicKey(customer)
      ? "Paste the full public address. It starts with G."
      : customer === address
        ? "The customer needs a different wallet."
        : null;
  const provider = role === "provider";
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
      <h1>{provider ? "Offer three visits" : "Ask for an offer"}</h1>
      <Text size="lg" className="quiet">
        {provider
          ? "Your customer funds all three up front. You collect 2 XLM at each check-in, before you start."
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
          <Select
            label="Time until recovery opens"
            data={[
              { label: "10 minutes", value: "600" },
              { label: "4 minutes", value: "240" },
              { label: "3 minutes · quick test", value: "180" },
            ]}
            value={duration}
            onChange={setDuration}
            allowDeselect={false}
          />
          <Button
            size="lg"
            color={ink}
            disabled={!!busy || !customer || !!invalid}
            onClick={() =>
              onCreate({
                customer,
                service: Number(service),
                duration: Number(duration),
              })
            }
          >
            Sign offer
          </Button>
          {last && <Anchor href={"#" + last}>Open my last offer</Anchor>}
          <Accordion variant="contained">
            <Accordion.Item value="costs">
              <Accordion.Control>What you set aside</Accordion.Control>
              <Accordion.Panel>
                <Facts
                  rows={[
                    ["Joint account deposit", "2.501 XLM"],
                    ["Ticket reserve", "1 XLM"],
                    ["Setup fee, at most", "0.0005 XLM"],
                    ["Each check-in, at most", "0.0002 XLM"],
                  ]}
                />
                <Text size="sm">
                  The deposit comes back after expiry, less a network fee. The
                  ticket reserve is released when the customer funds the pass,
                  or when you reclaim an unsold offer.
                </Text>
              </Accordion.Panel>
            </Accordion.Item>
          </Accordion>
        </Stack>
      )}
    </>
  );
}
