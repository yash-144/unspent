// Shared identity for the guide, checkout and recovery pages.
import React from "react";
import { Anchor, Badge, Group, Text, ThemeIcon, Title } from "@mantine/core";
import {
  IconBarbell,
  IconBook,
  IconCalendar,
  IconCar,
  IconCheck,
  IconHome,
  IconMusic,
  IconReceiptRefund,
  IconScissors,
} from "@tabler/icons-react";
import "./ui.css";

export const ink = "#351337";
export const theme = {
  fontFamily: "Avenir Next, system-ui, sans-serif",
  primaryColor: "grape",
  // Lighter grape and teal shades miss 4.5:1 contrast on the paper background.
  primaryShade: 8,
  defaultRadius: "md",
};
// Same order as the service index recorded in each offer's memo.
export const examples = [
  ["Driving lessons", IconCar],
  ["Salon visits", IconScissors],
  ["Tutoring sessions", IconBook],
  ["Appointments", IconCalendar],
  ["Training sessions", IconBarbell],
  ["Music lessons", IconMusic],
  ["Cleaning visits", IconHome],
];
const horizon = "https://horizon-testnet.stellar.org/";
export const txLink = (hash) => horizon + "transactions/" + hash;
export const accountLink = (address) => horizon + "accounts/" + address;

export function Receipt({ hash, children = "Receipt" }) {
  return (
    <Anchor size="sm" target="_blank" rel="noreferrer" href={txLink(hash)}>
      {children} ↗
    </Anchor>
  );
}
export function Header({ href }) {
  const Brand = href ? "a" : "div";
  return (
    <header className="site-header">
      <Group justify="space-between">
        <Brand className="logo" href={href}>
          <svg width="34" height="32" viewBox="0 0 36 34" aria-hidden="true">
            <path
              d="M4 3v13a14 14 0 0028 0V3M13 3v13a5 5 0 0010 0V3"
              fill="none"
              stroke="currentColor"
              strokeWidth="5.5"
            />
          </svg>
          <b className="brand">Unspent</b>
        </Brand>
        <Badge variant="light" color="grape" size="lg" tt="none">
          Stellar Testnet
        </Badge>
      </Group>
    </header>
  );
}
export function Facts({ rows }) {
  return (
    <dl className="facts">
      {rows.map(([label, value]) => (
        <div className="fact" key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
const rings = Array.from({ length: 72 }, (_, i) => {
  const u = i / 71;
  return {
    x: 10 + u * 350,
    y: 75 + 44 * Math.sin(u * 6.283),
    turn: -48 + 186 * u,
  };
});
// Each punch is { label, mark } where mark is "paid", "back" or undefined.
// Up to three visits show their state in words. Longer passes use a compact
// grid, with the same words available to screen readers.
export function Pass({ service, punches, price = "2", unit = "USDC" }) {
  const [name, Icon] = examples[service],
    dense = punches.length > 3;
  return (
    <div className="paper">
      <div className="ticket">
        <Group justify="space-between" p="lg">
          <b>Protected purchase</b>
          <Icon size={26} aria-hidden="true" />
        </Group>
        <svg viewBox="0 0 370 155" className="wave" aria-hidden="true">
          {rings.map(({ x, y, turn }) => (
            <ellipse
              key={x}
              cx={x}
              cy={y}
              rx="81"
              ry="39"
              transform={`rotate(${turn} ${x} ${y})`}
              stroke="currentColor"
              strokeWidth="1.5"
              fill="none"
            />
          ))}
        </svg>
        <div className="info">
          <Title order={2}>{name}</Title>
          <Text fw={500}>
            {punches.length} {punches.length === 1 ? "visit" : "visits"} at{" "}
            {price} {unit} each
          </Text>
        </div>
        <ol className={dense ? "punches dense" : "punches"}>
          {punches.map(({ label, mark }, i) => (
            <li
              key={i}
              aria-label={dense ? `Visit ${i + 1}, ${label}` : undefined}
            >
              <ThemeIcon
                size={dense ? 34 : 46}
                radius="xl"
                variant={mark === "paid" ? "filled" : "outline"}
                color={ink}
              >
                {mark === "paid" ? (
                  <IconCheck aria-hidden="true" />
                ) : mark === "back" ? (
                  <IconReceiptRefund aria-hidden="true" />
                ) : (
                  i + 1
                )}
              </ThemeIcon>
              {!dense && (
                <Text mt={5} size="sm" fw={600}>
                  {label}
                </Text>
              )}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
