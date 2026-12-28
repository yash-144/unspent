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
          <svg width="46" height="29" viewBox="0 0 48 29.94" aria-hidden="true">
            <path
              d="M31.63 16.21C30.57 14.94 28.53 12.55 27.04 11.91C24.89 10.99 19.73 12.97 17.53 13.77C17.02 13.96 15.73 14.51 15.28 14.57C14.98 14.62 14.73 14.58 14.49 14.39C14.08 14.05 13.54 11.86 13.35 11.23C12.99 10.02 12.63 8.8 12.28 7.59C12.14 7.11 11.81 6.14 11.78 5.68C11.76 5.28 11.85 4.95 12.14 4.65C12.81 3.95 18.09 1.76 19.27 1.34C23.13 -0.03 27.18 -0.64 31.09 0.93C33.34 1.83 35.24 3.31 36.89 5.06C39.91 8.27 42.5 12.75 44.61 16.62C45.61 18.46 46.66 20.34 47.31 22.34C47.83 23.93 48.22 25.94 47.86 27.6C47.68 28.42 47.3 29.24 46.53 29.66C45.13 30.42 43.24 29.49 42.06 28.69C39.37 26.86 37.58 24.02 35.68 21.44C34.37 19.67 33.04 17.9 31.63 16.21ZM4.5 17.95C3.15 17.99 1.23 17.78 0.39 16.57C-0.08 15.87 -0.07 15.05 0.15 14.26C1.02 11.17 4.69 8.74 7.32 7.22C7.74 6.98 9.05 6.16 9.44 6.13C9.77 6.1 9.97 6.22 10.15 6.49C10.28 6.67 12.62 14.3 12.67 14.7C12.7 14.99 12.66 15.26 12.49 15.5C12.2 15.91 11.49 16.13 11.03 16.31C8.94 17.15 6.77 17.88 4.5 17.95Z"
              fill="currentColor"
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
