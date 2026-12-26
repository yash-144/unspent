import React from "react";
import {
  Accordion,
  Alert,
  Anchor,
  Button,
  Group,
  Stack,
  Text,
} from "@mantine/core";
import { Facts, Receipt, ink } from "../src/ui.jsx";
import { short, xlm } from "../recovery/ledger.mjs";
import { needed } from "./actions.mjs";
import { Share } from "./share.jsx";
import {
  approveEnding,
  approveRequest,
  deposit,
  isEnding,
  next,
  parse,
  proposer,
  refundable,
  total,
} from "./protocol.mjs";

const time = (t) => new Date(t * 1000).toUTCString().slice(5, 25) + " UTC";
const two = (n) => String(n).padStart(2, "0");
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
export function clockText(s) {
  const days = Math.floor(s / 86400),
    hours = Math.floor((s % 86400) / 3600),
    minutes = Math.floor((s % 3600) / 60);
  if (days) return plural(days, "day") + " " + plural(hours, "hour");
  if (hours) return `${hours}:${two(minutes)}:${two(s % 60)}`;
  return `${minutes}:${two(s % 60)}`;
}
const count = (p, state) =>
  p.rows?.filter((r) => r.state === state).length ?? 0;
const worth = (p, ...states) =>
  short(p.price * states.reduce((n, s) => n + BigInt(count(p, s)), 0n)) +
  " XLM";

export function punches(p) {
  return Array.from({ length: p?.visits ?? 3 }, (_, i) => {
    const state = p?.rows?.[i].state;
    if (state === "Paid") return { label: "Paid", mark: "paid" };
    if (state === "Recovered" || state === "Refunded")
      return { label: "Returned", mark: "back" };
    if (state === "Reserved")
      return { label: p.now >= p.cutoff ? "Yours" : "Not used" };
    return { label: state ?? "Visit " + (i + 1) };
  });
}
function headline(p, role) {
  const held = count(p, "Reserved"),
    expired = p.now >= p.cutoff;
  if (p.externalTicket)
    return [
      "This offer can’t be used",
      "The customer used it outside Unspent, so it no longer works here. No money was locked.",
    ];
  if (!p.rows) {
    if (p.now >= p.closes)
      return [
        "Nobody bought this offer",
        p.merged && p.reclaimed
          ? "The business got its deposit and its 1 XLM back, minus small network fees."
          : "It’s too late to buy it. The business can take back its deposit and its 1 XLM, minus small network fees.",
      ];
    if (role === "provider")
      return [
        "Send this to your customer",
        `They open the link and lock ${short(total(p))} XLM. You’ll see it here when they do.`,
      ];
    return [
      "Check the offer",
      `${short(total(p))} XLM covers ${plural(p.visits, "visit")}. You pay for one at a time. The business can’t take any of it without you.`,
    ];
  }
  if (count(p, "Refunded"))
    return [
      "You both agreed to stop",
      `${worth(p, "Refunded")} went back to the customer. The business kept ${worth(p, "Paid")} for visits already paid.`,
    ];
  if (!held)
    return [
      "All done",
      `The business got ${worth(p, "Paid")}. The customer took back ${worth(p, "Recovered")}, minus a small network fee.`,
    ];
  if (role === "provider")
    return expired
      ? [
          "The end date has passed",
          "The money for unused visits now belongs to the customer. You can take back your deposit.",
        ]
      : [
          worth(p, "Paid") + " earned",
          `${worth(p, "Reserved")} is locked and waiting. When your customer comes, ask for one payment before you start.`,
        ];
  return expired
    ? [
        worth(p, "Reserved") + " to take back",
        "The end date has passed. This money is yours. You don’t need the business to do anything.",
      ]
    : [
        worth(p, "Reserved") + " unspent",
        "The business can’t take this without you. After the end date, you can take back what’s left.",
      ];
}
// Someone can return in a fresh tab long after the deadline. Offer a wallet
// connection for as long as either side still has something to collect.
const unfinished = (p) =>
  !p.merged ||
  count(p, "Reserved") > 0 ||
  (!p.rows && !p.reclaimed && !p.externalTicket);
export function Offer(props) {
  const { p, role, seconds, onConnect, address } = props;
  const [title, detail] = headline(p, role);
  const open = p.now < p.cutoff;
  return (
    <>
      <div aria-live="polite">
        <h1>{title}</h1>
        <Text size="lg" className="quiet">
          {detail}
        </Text>
      </div>
      <Facts
        rows={[
          ["Paid to the business", worth(p, "Paid")],
          count(p, "Recovered") + count(p, "Refunded")
            ? ["Returned to the customer", worth(p, "Recovered", "Refunded")]
            : ["Money left", worth(p, "Reserved")],
          open && !p.merged
            ? [
                "Time until the end date",
                seconds ? clockText(seconds) : "A few seconds",
              ]
            : ["End date", time(p.cutoff)],
        ]}
      />
      <Stack>
        {!p.rows && p.cutoff - p.now > 7 * 86400 && (
          <Alert color="orange" title="This offer could disappear">
            Stellar clears its test network a few times a year. A long offer
            like this could be cleared too. It’s only test money.
          </Alert>
        )}
        {p.version === 1 && (
          <Alert>
            This is an old offer. You can look at it, but not use it.
          </Alert>
        )}
        {!address && p.version >= 2 && unfinished(p) && (
          <Button size="lg" color={ink} onClick={onConnect}>
            Connect Varial
          </Button>
        )}
        {address && !role && (
          <Alert color="orange" title="This isn’t your pass">
            You can look, but not change anything. If it should be yours, switch
            wallets.
          </Alert>
        )}
        {p.version >= 2 && <NextStep {...props} />}
        <Details p={p} />
      </Stack>
    </>
  );
}
function NextStep(props) {
  const { p, role, act, blocked, lab, onSwitch, link } = props,
    incoming = props.raw && read(props.raw);
  if (p.rows && !p.merged && incoming && isEnding(incoming))
    return <Agree {...props} t={incoming} />;
  if (p.externalTicket || (!p.rows && p.now >= p.closes))
    return <Returns {...props} />;
  if (!p.rows) {
    if (role === "provider")
      return (
        <>
          <Share value={link} label="Offer link" />
          {lab && (
            <Button size="lg" color={ink} onClick={() => onSwitch("customer")}>
              Continue as customer
            </Button>
          )}
        </>
      );
    return (
      role === "customer" && (
        <>
          <Alert color="grape" title="Before you lock your money">
            Open Addresses and dates below, and ask the business if that address
            is theirs. You’ll pay for each visit just before it starts. Once you
            pay for a visit, you can’t get that money back here, even if the
            visit is bad.
          </Alert>
          <Button size="lg" color={ink} disabled={blocked} onClick={act.lock}>
            Lock {short(total(p))} XLM
          </Button>
          <Text size="sm" className="quiet">
            You need {short(needed(p))} XLM in your wallet.{" "}
            {short(2n * BigInt(p.visits) * p.reserve)} XLM of that is held by
            the network, and you get it back later. Pay by {time(p.closes)}.
          </Text>
        </>
      )
    );
  }
  if (p.merged && p.now < p.cutoff) return <Returns {...props} />;
  if (p.now >= p.cutoff)
    return (
      <>
        {role === "customer" && p.rows.some((r) => r.state === "Reserved") && (
          <Button
            size="lg"
            color={ink}
            component="a"
            href={"./recovery/" + (lab ? "#demo" : "")}
          >
            Get my money back
          </Button>
        )}
        <Returns {...props} />
        {p.spent && <Propose {...props} />}
      </>
    );
  return (
    <>
      {role === "provider" && !props.proposal && <Collect {...props} />}
      {role === "customer" && !props.proposal && <Approve {...props} />}
      <Propose {...props} />
    </>
  );
}
const name = { provider: "business", customer: "customer" };
// Either side can offer to end the pass. It takes both signatures.
function Propose({ p, role, act, blocked, proposal, lab, onSwitch }) {
  if (p.version < 4 || !role || p.merged) return null;
  const other = role === "provider" ? "customer" : "provider",
    back = short(p.price * BigInt(refundable(p).length)) + " XLM",
    refund = refundable(p).length > 0;
  // With nothing to refund, ending early only helps the provider.
  if (!refund && role !== "provider") return null;
  if (proposal)
    return (
      <>
        <Alert color="orange" title={`Waiting for the ${name[other]}`}>
          Send them this link. Nothing happens until they agree. If another
          visit is paid first, you’ll need a new link.
        </Alert>
        <Share value={proposal.url} label="Link to agree" />
        {lab && (
          <Button
            size="lg"
            color={ink}
            onClick={() => onSwitch(other, proposal.url)}
          >
            Continue as {name[other]}
          </Button>
        )}
      </>
    );
  return (
    <Stack gap={4} className="ending">
      <Text fw={700}>
        {refund
          ? "Want to stop early?"
          : p.spent
            ? "You still need your deposit"
            : "Every visit is paid"}
      </Text>
      <Text size="sm" className="quiet">
        {!refund
          ? "You get your deposit back as soon as the customer agrees."
          : role === "customer"
            ? `If the business agrees, you get ${back} back now.`
            : `If the customer agrees, they get ${back} back and you get your deposit, both now.`}
      </Text>
      <Button
        variant="subtle"
        px={0}
        justify="start"
        disabled={blocked}
        onClick={act.propose}
      >
        {!refund
          ? "Ask for my deposit back"
          : role === "customer"
            ? `Ask for ${back} back`
            : `Offer to refund ${back}`}
      </Button>
    </Stack>
  );
}
function Agree({ p, t, role, address, act, blocked, onDecline }) {
  let from, problem;
  try {
    from = proposer(p, t);
    approveEnding(p, t, address);
  } catch (e) {
    problem = e.message;
  }
  const count = refundable(p).length,
    back = short(p.price * BigInt(count)) + " XLM";
  if (!role) return null;
  if (problem)
    return (
      <>
        <Alert
          title={
            from === role
              ? "Waiting for the other person"
              : "This link no longer works"
          }
        >
          {from === role
            ? "You already agreed. Now the other person needs to open this link and agree."
            : problem}
        </Alert>
        <Button size="lg" variant="light" onClick={onDecline}>
          Back to the pass
        </Button>
      </>
    );
  return (
    <>
      <Alert
        color="grape"
        title={
          !count
            ? "The business wants its deposit back"
            : from === "customer"
              ? `The customer wants ${back} back`
              : `The business wants to refund ${back}`
        }
      >
        {count
          ? `This is the money for ${plural(count, "unused visit")}. ${
              role === "provider"
                ? "You get your deposit back too. You keep the money for visits already paid."
                : "The business gets its deposit back too, and keeps the money for visits you already paid for."
            } You can’t undo this.`
          : "You’ve paid for every visit, so this costs you nothing. The pass will be closed."}
      </Alert>
      <Button size="lg" color={ink} disabled={blocked} onClick={act.agree}>
        {count > 0
          ? `Agree and refund ${back}`
          : "Agree and return the deposit"}
      </Button>
      <Button size="lg" variant="light" onClick={onDecline}>
        Keep the pass
      </Button>
    </>
  );
}
function Collect({ p, act, blocked, request, lab, onSwitch }) {
  const index = p.rows.findIndex((r) => r.state === "Reserved"),
    waiting = request && p.rows.some((r) => r.id === request.id);
  if (index < 0) return null;
  if (waiting)
    return (
      <>
        <Alert color="orange" title="Don’t start yet">
          Send this link to your customer. Start the visit when you see Paid on
          this screen.
        </Alert>
        <Share value={request.url} label="Payment link" />
        {lab && (
          <Button
            size="lg"
            color={ink}
            onClick={() => onSwitch("customer", request.url)}
          >
            Continue as customer
          </Button>
        )}
      </>
    );
  return (
    <>
      <Button
        size="lg"
        color={ink}
        disabled={blocked}
        onClick={() => act.request(p.rows[index].id)}
      >
        Ask for payment for visit {index + 1}
      </Button>
      <Text size="sm" className="quiet">
        Do this when your customer is with you. If they don’t come, you don’t
        get paid for that visit.
      </Text>
    </>
  );
}
function read(raw) {
  try {
    return parse(raw);
  } catch {
    return null;
  }
}
// A request that would be refused on signing must not show a pay button.
function payable(p, id, t) {
  if (p.version < 4) return true;
  try {
    approveRequest(p, id, t, next(p), p.now);
    return true;
  } catch {
    return false;
  }
}
function Approve({ p, act, blocked, raw, lab, onSwitch, onDecline }) {
  const t = raw && read(raw),
    id = t?.operations[0].balanceId,
    settled = p.rows.findIndex((r) => r.id === id),
    index =
      settled >= 0 && p.rows[settled].state === "Reserved" && payable(p, id, t)
        ? settled
        : -1;
  if (index >= 0)
    return (
      <>
        <Alert
          color="grape"
          title={"Ready to start visit " + (index + 1) + "?"}
        >
          {short(p.price)} XLM goes to the business now. You can’t get it back
          here, even if the visit is bad. The rest of your money stays locked.
        </Alert>
        <Button
          size="lg"
          color={ink}
          disabled={blocked}
          onClick={() => act.approve(id)}
        >
          Pay {short(p.price)} XLM now
        </Button>
        <Button size="lg" variant="light" onClick={onDecline}>
          Not yet
        </Button>
        <Text size="sm" className="quiet">
          If you choose Not yet, nothing is paid. The link still works until the
          end date{" "}
          {p.version < 4
            ? "or the business’s next transaction"
            : "or until you pay for another visit"}
          .
        </Text>
      </>
    );
  return (
    <>
      {settled >= 0 && p.rows[settled].state === "Paid" ? (
        <Alert color="teal" title={"Visit " + (settled + 1) + " paid"}>
          {short(p.price)} XLM went to the business. They can see it on their
          screen. <Receipt hash={p.rows[settled].hash} />
        </Alert>
      ) : (
        raw && (
          <Alert>
            This payment link no longer works. Ask the business to send a new
            one.
          </Alert>
        )
      )}
      {p.rows.some((r) => r.state === "Reserved") && (
        <Text className="quiet">
          At your next visit, the business will send you a payment link. If you
          never hear from them, come back after the end date and take your
          money.
        </Text>
      )}
      {lab && (
        <Button size="lg" variant="light" onClick={() => onSwitch("provider")}>
          Continue as business
        </Button>
      )}
    </>
  );
}
function Returns({ p, role, act, blocked }) {
  const unsold = !p.rows && !p.externalTicket,
    ready = p.now >= p.cutoff && p.ledger > p.maxLedger;
  // Both exits pay the provider, so nobody else needs to be asked.
  if (role !== "provider") return null;
  return (
    <>
      {p.merged ? (
        <Alert color="teal" title="Deposit returned">
          {xlm(p.returned)} XLM went back to the business.{" "}
          <Receipt hash={p.merged} />
        </Alert>
      ) : p.spent ? (
        <Alert color="orange" title="Your deposit didn’t come back">
          We could only try once, and it failed. The customer’s money is safe.
          You can still get your deposit if the customer agrees.
        </Alert>
      ) : ready ? (
        <Button
          size="lg"
          color={ink}
          variant={unsold && !p.reclaimed ? "outline" : "filled"}
          disabled={blocked}
          onClick={act.close}
        >
          Take back my deposit
        </Button>
      ) : (
        <Text className="quiet">
          Your {deposit(p.version)} XLM deposit comes back after the end date.
        </Text>
      )}
      {p.reclaimed ? (
        <Alert color="teal" title="Your 1 XLM is free">
          You can use it again. <Receipt hash={p.reclaimed} />
        </Alert>
      ) : (
        unsold && (
          <Button size="lg" color={ink} disabled={blocked} onClick={act.ticket}>
            Take back my 1 XLM
          </Button>
        )
      )}
    </>
  );
}
function Details({ p }) {
  return (
    <Accordion variant="contained" multiple>
      <Accordion.Item value="receipts">
        <Accordion.Control>Receipts</Accordion.Control>
        <Accordion.Panel>
          <Stack gap="xs">
            <Line label="Offer created" hash={p.setup} />
            {p.funding && (
              <Line label={short(total(p)) + "  XLM locked"} hash={p.funding} />
            )}
            {p.rows?.map((r, i) => (
              <Line
                key={r.id}
                label={`Visit ${i + 1} · ${punches(p)[i].label}`}
                hash={r.hash}
              />
            ))}
            {p.externalTicket && (
              <Line
                label="Offer used outside Unspent"
                hash={p.externalTicket}
              />
            )}
            {p.reclaimed && <Line label="1 XLM released" hash={p.reclaimed} />}
            {p.spent && (
              <Line label="Deposit return that failed" hash={p.spent} />
            )}
            {p.merged && <Line label="Deposit returned" hash={p.merged} />}
          </Stack>
        </Accordion.Panel>
      </Accordion.Item>
      <Accordion.Item value="terms">
        <Accordion.Control>Addresses and dates</Accordion.Control>
        <Accordion.Panel>
          <Stack gap="xs">
            {["provider", "customer", "joint"].map((k) => (
              <div key={k}>
                <Text size="sm" fw={700}>
                  {
                    {
                      provider: "Business",
                      customer: "Customer",
                      joint: "Shared account for this pass",
                    }[k]
                  }
                </Text>
                <Text size="sm" className="wrap">
                  {p[k]}
                </Text>
              </div>
            ))}
            {!p.rows && <Text size="sm">Pay by {time(p.closes)}</Text>}
            <Text size="sm">End date {time(p.cutoff)}</Text>
            <Text size="sm">
              Last checked {time(p.now)}, Stellar ledger {p.ledger}
            </Text>
          </Stack>
        </Accordion.Panel>
      </Accordion.Item>
      {p.rows && (
        <Accordion.Item value="ids">
          <Accordion.Control>Money IDs</Accordion.Control>
          <Accordion.Panel>
            <Text size="sm" mb="xs">
              The money for each visit has its own ID on Stellar. The{" "}
              <Anchor size="sm" href="./recovery/">
                money back page
              </Anchor>{" "}
              finds the same IDs, even if this page is down.
            </Text>
            {p.rows.map((r, i) => (
              <Text key={r.id} size="xs" className="wrap" mb="xs">
                {i + 1} · {r.id}
              </Text>
            ))}
          </Accordion.Panel>
        </Accordion.Item>
      )}
    </Accordion>
  );
}
function Line({ label, hash }) {
  return (
    <Group justify="space-between">
      <Text size="sm">{label}</Text>
      {hash && <Receipt hash={hash} />}
    </Group>
  );
}
