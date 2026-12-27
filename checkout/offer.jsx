import React, { useEffect, useState } from "react";
import {
  Accordion,
  Alert,
  Anchor,
  Button,
  Group,
  Stack,
  Text,
} from "@mantine/core";
import { Facts, Receipt, accountLink, ink } from "../src/ui.jsx";
import { short, xlm } from "../recovery/ledger.mjs";
import { held, missing } from "./actions.mjs";
import { Share } from "./share.jsx";
import {
  approveEnding,
  approveRequest,
  byHand,
  claimed,
  depositOf,
  due,
  fallback,
  futile,
  isEnding,
  older,
  parse,
  proposer,
  refundable,
  settlement,
  digest,
  stranded,
  unit,
  unused,
  used,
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
// What this many visits cost, in the currency of the pass.
const amount = (p, visits) => short(p.price * BigInt(visits)) + " " + unit(p);
const worth = (p, ...states) =>
  amount(
    p,
    states.reduce((n, s) => n + count(p, s), 0),
  );

export function punches(p) {
  return Array.from({ length: p?.visits ?? 3 }, (_, i) => {
    const state = p?.rows?.[i].state;
    if (state === "Paid") return { label: "Paid", mark: "paid" };
    if (state === "Recovered" || state === "Refunded")
      return { label: "Returned", mark: "back" };
    if (state === "Reserved")
      return { label: p.now >= p.cutoff ? "Going back" : "Not used" };
    return { label: state ?? "Visit " + (i + 1) };
  });
}
// The business deleted its wallet while the customer still had visits left.
const gone = (p) =>
  p.away && unit(p) === "USDC" && p.now < p.cutoff && unused(p).length > 0;
function headline(p, role) {
  if (p.externalTicket)
    return [
      "This offer can’t be used",
      "The customer used it outside Unspent, so it no longer works here. No money was locked.",
    ];
  const back = worth(p, "Reserved", "Refunded", "Recovered");
  if (!p.rows) {
    if (p.failed && !p.merged)
      return [
        "The payment didn’t go through",
        "Stellar refused it, so no money was locked. This offer can’t be used again. The business can make a new one.",
      ];
    if (p.now >= p.closes)
      return [
        "Nobody bought this offer",
        p.merged
          ? "The business got its deposit back, minus a small network fee."
          : p.reclaimable
            ? "It’s too late to buy it. The business can take its deposit back here."
            : "It’s too late to buy it. The business gets its deposit back by itself.",
      ];
    if (role === "provider" && !older(p))
      return [
        "Send this to your customer",
        `They open the link and lock ${amount(p, p.visits)}. You’ll see it here when they do.`,
      ];
    if (older(p))
      return [
        "Ask for a new offer",
        "This one was made before automatic refunds, so it can’t be bought any more. No money was locked.",
      ];
    return [
      "Check the offer",
      `${amount(p, p.visits)} covers ${plural(p.visits, "visit")}. You pay for one at a time. After the end date, what you didn’t use comes back by itself.`,
    ];
  }
  if (used(p) === p.visits)
    return [
      "All done",
      `Every visit was used. The business got ${worth(p, "Paid")}.`,
    ];
  if (count(p, "Refunded"))
    return p.automatic
      ? [
          role === "customer" ? `You got ${back} back` : `${back} went back`,
          `The end date passed, so the money for ${plural(count(p, "Refunded"), "unused visit")} went to the customer by itself. ${p.away ? "The business had already closed its wallet, and that changed nothing." : "Nobody had to sign or ask."}`,
        ]
      : [
          "You both agreed to stop",
          `${back} went back to the customer. The business kept ${worth(p, "Paid")} for visits already paid.`,
        ];
  if (!count(p, "Reserved"))
    return [
      "All done",
      `The business got ${worth(p, "Paid")}. The customer took back ${worth(p, "Recovered")}${unit(p) === "XLM" ? ", minus a small network fee" : ""}.`,
    ];
  if (p.now >= p.cutoff && older(p))
    return role === "provider"
      ? [
          "The end date has passed",
          "The money for unused visits now belongs to the customer. Your deposit comes back by itself.",
        ]
      : [
          `${back} to take back`,
          "The end date has passed. This money is yours. You don’t need the business to do anything.",
        ];
  if (p.now >= p.cutoff)
    return byHand(p)
      ? [
          `${back} still belongs to the customer`,
          unit(p) === "XLM"
            ? "The automatic refund couldn’t be sent, because one of the wallets was closed. The money is safe, and the customer can take it back alone."
            : "The automatic refund couldn’t reach the customer’s wallet. The money is safe, and the customer can still take it back alone.",
        ]
      : [
          `${back} is going back`,
          "The end date has passed. This refund was approved before the pass was bought, so nobody has to sign.",
        ];
  if (gone(p))
    return role === "provider"
      ? [
          "This business is closed",
          `Its wallet is gone from Stellar, so it can’t sign or send anything. The customer’s ${back} doesn’t depend on it.`,
        ]
      : [
          worth(p, "Reserved") + " unspent",
          "The business has closed its wallet, so you can’t use more visits here. You don’t have to do anything. After the end date, your money comes back by itself.",
        ];
  return role === "provider"
    ? [
        worth(p, "Paid") + " earned",
        `${worth(p, "Reserved")} is locked and waiting. When your customer comes, ask for one payment before you start.`,
      ]
    : [
        worth(p, "Reserved") + " unspent",
        older(p)
          ? "The business can’t take this without you. After the end date, come back here and take what’s left."
          : "The business can’t take this without you. After the end date, what’s left comes back to you by itself.",
      ];
}
const ticket = (p) => p.ticket && !p.reclaimed && !p.externalTicket;
// Someone can return in a fresh tab at any time. Offer a wallet connection for
// as long as either side still has something to do or collect.
const unfinished = (p) =>
  p.version >= 2 &&
  (!p.merged || unused(p).length > 0 || (!p.rows && ticket(p)));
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
            This pass is from the first version. You can look at it, but not use
            it.
          </Alert>
        )}
        {!address && unfinished(p) && (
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
  const { p, role, lab, onSwitch, link } = props,
    incoming = props.raw && read(props.raw);
  if (p.rows && !p.merged && incoming && isEnding(incoming))
    return <Agree {...props} t={incoming} />;
  if (
    (p.merged && !unused(p).length) ||
    (!p.rows && (p.failed || p.now >= p.closes)) ||
    used(p) === p.visits
  )
    return (
      <>
        <Deposit {...props} />
        {p.version === 4 && p.rows && !due(p) && <Propose {...props} />}
      </>
    );
  if (!p.rows) {
    if (role === "provider" && !older(p))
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
      role === "customer" &&
      !older(p) && (
        <>
          <Alert color="grape" title="Before you lock your money">
            Open Addresses and dates below, and ask the business if that address
            is theirs. You’ll pay for each visit just before it starts. Once you
            pay for a visit, you can’t get that money back here, even if the
            visit is bad.
          </Alert>
          <Lock {...props} />
        </>
      )
    );
  }
  if (p.now >= p.cutoff)
    return (
      <>
        {byHand(p) && role === "customer" && <Fallback {...props} />}
        <Deposit {...props} />
        {stranded(p) && <Propose {...props} />}
      </>
    );
  if (gone(p))
    return (
      lab &&
      role === "provider" && (
        <Button size="lg" color={ink} onClick={() => onSwitch("customer")}>
          Continue as customer
        </Button>
      )
    );
  return (
    <>
      {role === "provider" && !props.proposal && <Collect {...props} />}
      {role === "customer" && !props.proposal && <Approve {...props} />}
      <Propose {...props} />
      <Deposit {...props} />
      {lab && role === "provider" && unit(p) === "USDC" && (
        <Shutdown {...props} />
      )}
    </>
  );
}
function Shutdown({ act, blocked }) {
  return (
    <Stack gap={4} className="ending">
      <Text fw={700}>What if this business shuts down?</Text>
      <Text size="sm" className="quiet">
        Try it. This deletes the demo business’s wallet from Stellar for good.
        Then switch to the customer and watch the refund.
      </Text>
      <Button
        variant="subtle"
        color="red"
        px={0}
        justify="start"
        disabled={blocked}
        onClick={act.close}
      >
        Close this business
      </Button>
    </Stack>
  );
}
// Checks the wallet first, so nobody is asked to sign something that fails.
function Lock({ p, act, blocked, address }) {
  const [lacks, setLacks] = useState(null);
  useEffect(() => {
    let current = true;
    missing(p, address)
      .then((found) => current && setLacks(found))
      // Signing checks again and explains what is wrong.
      .catch(() => current && setLacks({ usdc: 0n, xlm: 0n }));
    return () => (current = false);
  }, [p, address]);
  return (
    <>
      {lacks?.usdc > 0n ? (
        <>
          <Text>
            Your wallet needs {short(lacks.usdc)} more USDC. You can swap some
            of your test XLM for it here. It’s Circle’s test USDC, and it isn’t
            worth anything.
          </Text>
          <Button
            size="lg"
            color={ink}
            // Swapping needs XLM too, so it would only make a shortage worse.
            disabled={blocked || lacks.xlm > 0n}
            onClick={() => act.usdc(lacks.usdc)}
          >
            Get {short(lacks.usdc)} test USDC
          </Button>
        </>
      ) : (
        <Button
          size="lg"
          color={ink}
          disabled={blocked || !lacks || lacks.xlm > 0n}
          onClick={act.lock}
        >
          Lock {amount(p, p.visits)}
        </Button>
      )}
      {lacks?.xlm > 0n && (
        <Alert color="orange" title="You need a little more XLM">
          Your wallet is short of {short(lacks.xlm)} XLM. Add some test XLM,
          then refresh.
        </Alert>
      )}
      <Text size="sm" className="quiet">
        Stellar also holds {short(held(p))} XLM from your wallet while your
        money is locked. You get it back as visits are paid or refunded. There’s
        no fee for you. Pay by {time(p.closes)}.
      </Text>
    </>
  );
}
// The way out when the automatic refund could not run.
function Fallback({ p, lab, act, blocked }) {
  if (p.now < fallback(p))
    return (
      <>
        {p.blocked && unit(p) === "USDC" && !p.spent && (
          <>
            <Text>
              Your wallet doesn’t accept USDC right now. Turn it back on, and
              your refund will be sent.
            </Text>
            <Button
              size="lg"
              color={ink}
              disabled={blocked}
              onClick={act.accept}
            >
              Accept USDC again
            </Button>
          </>
        )}
        <Text className="quiet">
          You can take it back yourself from {time(fallback(p))}.
        </Text>
      </>
    );
  return (
    <Button
      size="lg"
      color={ink}
      component="a"
      href={"./recovery/" + (lab ? "#demo" : "")}
    >
      Get my money back
    </Button>
  );
}
const name = { provider: "business", customer: "customer" };
// Either side can offer to end the pass. It takes both signatures.
function Propose({ p, role, act, blocked, proposal, lab, onSwitch }) {
  if (!role || p.merged || p.version < 4 || p.ledger <= p.maxLedger)
    return null;
  const other = role === "provider" ? "customer" : "provider",
    back = amount(p, refundable(p).length),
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
        {refund ? "Want to stop early?" : "You still need your deposit"}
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
    back = amount(p, count);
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
function Collect({ act, blocked, request, lab, onSwitch, p }) {
  if (request)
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
      <Button size="lg" color={ink} disabled={blocked} onClick={act.request}>
        Ask for payment for visit {used(p) + 1}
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
function payable(p, t) {
  try {
    approveRequest(p, t);
    return true;
  } catch {
    return false;
  }
}
function Approve({ p, act, blocked, raw, lab, onSwitch, onDecline }) {
  const t = raw && read(raw),
    asked = t ? p.rows.findIndex((r) => r.id === claimed(t)[0]) : -1;
  if (t && payable(p, t))
    return (
      <>
        <Alert
          color="grape"
          title={"Ready to start visit " + (asked + 1) + "?"}
        >
          {amount(p, 1)} goes to the business now. You can’t get it back here,
          even if the visit is bad. The rest of your money stays locked.
        </Alert>
        <Button size="lg" color={ink} disabled={blocked} onClick={act.approve}>
          Pay {amount(p, 1)} now
        </Button>
        <Button size="lg" variant="light" onClick={onDecline}>
          Not yet
        </Button>
        <Text size="sm" className="quiet">
          If you choose Not yet, nothing is paid. The link still works until the
          end date or until you pay for another visit.
        </Text>
      </>
    );
  return (
    <>
      {asked >= 0 && p.rows[asked].state === "Paid" ? (
        <Alert color="teal" title={"Visit " + (asked + 1) + " paid"}>
          {amount(p, 1)} went to the business. They can see it on their screen.{" "}
          <Receipt hash={p.rows[asked].hash} />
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
          never hear from them, you don’t have to do anything. What’s left comes
          back to this wallet after the end date.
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
// The deposit can only come back once the customer's refund was sent, so the
// business has a reason to send it.
function Deposit({ p, role, act, blocked }) {
  if (due(p))
    return (
      <Button size="lg" color={ink} disabled={blocked} onClick={act.settle}>
        {older(p)
          ? "Return the deposit now"
          : unused(p).length && !futile(p)
            ? "Send the refund now"
            : "Send it now"}
      </Button>
    );
  if (role !== "provider") return null;
  if (!p.rows && ticket(p) && p.now >= p.closes)
    return (
      <Button size="lg" color={ink} disabled={blocked} onClick={act.ticket}>
        Take back my 1 XLM
      </Button>
    );
  if (p.merged)
    return (
      <Alert color="teal" title="Deposit returned">
        {xlm(p.returned)} XLM went back to the business.{" "}
        <Receipt hash={p.merged} />
      </Alert>
    );
  if (p.away)
    return (
      <Alert color="orange" title="Your deposit is waiting">
        This wallet was closed. Add test XLM to open it again, then come back
        here for your deposit.
      </Alert>
    );
  if (p.reclaimable)
    return (
      <>
        <Text>
          Your deposit couldn’t come back by itself. You can take it back now,
          and nobody else has to agree.
        </Text>
        <Button size="lg" color={ink} disabled={blocked} onClick={act.reclaim}>
          Take back my deposit
        </Button>
      </>
    );
  if (!p.rows && p.lost)
    return (
      <Alert color="orange" title="Your deposit didn’t come back">
        This offer was made with an older version, where a failed payment kept
        the deposit locked. New offers don’t have this problem.
      </Alert>
    );
  if (stranded(p))
    return (
      <Alert color="orange" title="Your deposit didn’t come back">
        It couldn’t be sent to your wallet.{" "}
        {p.version >= 4 && "You can still get it if the customer agrees."}
      </Alert>
    );
  return (
    <Text size="sm" className="quiet">
      {older(p)
        ? `Your ${depositOf(p)} XLM deposit comes back by itself after the end date.`
        : !p.rows && p.now < p.closes
          ? `Your ${depositOf(p)} XLM deposit comes back by itself after ${time(p.closes)}.`
          : used(p) === p.visits || !p.rows
            ? `Your ${depositOf(p)} XLM deposit comes back by itself in about a minute.`
            : `Your ${depositOf(p)} XLM deposit comes back by itself after the end date, once your customer’s refund is sent.`}
    </Text>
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
              <Line label={amount(p, p.visits) + " locked"} hash={p.funding} />
            )}
            {p.rows?.map((r, i) => (
              <Line
                key={r.id}
                label={`Visit ${i + 1} · ${punches(p)[i].label}`}
                hash={r.hash}
              />
            ))}
            {p.reclaimed && <Line label="1 XLM released" hash={p.reclaimed} />}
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
      {!older(p) && unused(p).length > 0 && !byHand(p) && (
        <Accordion.Item value="approved">
          <Accordion.Control>The refund already approved</Accordion.Control>
          <Accordion.Panel>
            <Text size="sm">
              Stellar already holds permission for this transaction. From{" "}
              {time(p.cutoff)} it returns {worth(p, "Reserved")} to the
              customer. Anyone can send it, and the business can’t change it
              alone. The business’s deposit can’t come back before it.
            </Text>
            <Text size="xs" className="wrap" my="xs">
              {digest(settlement(p, used(p)))}
            </Text>
            <Anchor
              size="sm"
              target="_blank"
              rel="noreferrer"
              href={accountLink(p.joint)}
            >
              See the permission on Stellar ↗
            </Anchor>
          </Accordion.Panel>
        </Accordion.Item>
      )}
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
