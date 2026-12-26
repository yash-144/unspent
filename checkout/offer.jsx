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
      return { label: state, mark: "back" };
    if (state === "Reserved")
      return { label: p.now >= p.cutoff ? "Claimable" : "Reserved" };
    return { label: state ?? "Visit " + (i + 1) };
  });
}
function headline(p, role) {
  const held = count(p, "Reserved"),
    expired = p.now >= p.cutoff;
  if (p.externalTicket)
    return [
      "This offer can’t be used",
      "Its one-use ticket was claimed outside checkout, so nobody can fund it here. No visit money was locked.",
    ];
  if (!p.rows) {
    if (p.now >= p.closes)
      return [
        "This offer expired",
        p.merged && p.reclaimed
          ? "It was never funded. The provider has taken back the deposit and the ticket reserve, less network fees."
          : "It was never funded. The provider can take back the deposit and the ticket reserve, less network fees.",
      ];
    if (role === "provider")
      return [
        "Send the offer",
        `Your customer opens this link and locks ${short(total(p))} XLM. This page updates when the payment confirms.`,
      ];
    return [
      "Review the offer",
      `Lock ${short(total(p))} XLM for ${plural(p.visits, "visit")}. The provider is paid for one visit at a time, only when you both sign.`,
    ];
  }
  if (count(p, "Refunded"))
    return [
      "This pass ended early",
      `Both sides agreed. ${worth(p, "Refunded")} returned to the customer and the provider kept ${worth(p, "Paid")} for visits already paid.`,
    ];
  if (!held)
    return [
      "Every visit is settled",
      `${worth(p, "Paid")} went to the provider and ${worth(p, "Recovered")} returned to the customer, before the network fee.`,
    ];
  if (role === "provider")
    return expired
      ? [
          "The window has closed",
          "Unpaid visits now belong to the customer. You can close the joint account and take back your deposit.",
        ]
      : [
          worth(p, "Paid") + " earned",
          `${worth(p, "Reserved")} is funded for the remaining visits. Collect each one at check-in, before you start.`,
        ];
  return expired
    ? [
        worth(p, "Reserved") + " to take back",
        "The deadline passed. You can claim the unused visits alone, without the provider or this page.",
      ]
    : [
        worth(p, "Reserved") + " unspent",
        "Each visit needs both signatures until the deadline. After that, only you can claim what is left.",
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
          ["Paid to provider", worth(p, "Paid")],
          count(p, "Recovered") + count(p, "Refunded")
            ? ["Back with the customer", worth(p, "Recovered", "Refunded")]
            : ["Unused balance held on Stellar", worth(p, "Reserved")],
          open && !p.merged
            ? [
                "Recovery opens in",
                seconds ? clockText(seconds) : "Waiting for the next ledger",
              ]
            : [open ? "Deadline was" : "Recovery opened", time(p.cutoff)],
        ]}
      />
      <Stack>
        {!p.rows && p.cutoff - p.now > 7 * 86400 && (
          <Alert color="orange" title="Testnet can be reset">
            Stellar wipes Testnet a few times a year. This offer and its
            balances would disappear with it. Only test tokens are at stake.
          </Alert>
        )}
        {p.version === 1 && <Alert>Archived offer · read only</Alert>}
        {!address && p.version >= 2 && unfinished(p) && (
          <Button size="lg" color={ink} onClick={onConnect}>
            Connect Varial
          </Button>
        )}
        {address && !role && (
          <Alert color="orange" title="Different wallet">
            The connected wallet is neither side of this offer. You can read it
            but not sign.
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
          <Alert color="grape" title="Before you lock funds">
            Check the provider’s address with them in person. You pay each visit
            at check-in, before it happens. Unspent can’t reverse a paid visit,
            even if the service falls through.
          </Alert>
          <Button size="lg" color={ink} disabled={blocked} onClick={act.lock}>
            Lock {short(total(p))} XLM
          </Button>
          <Text size="sm" className="quiet">
            Your wallet needs {short(needed(p))} XLM available.{" "}
            {short(2n * BigInt(p.visits) * p.reserve)} XLM of that is a
            temporary network reserve, released as visits are paid or recovered.
            Fund this offer before {time(p.closes)}.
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
            href={"./recovery/" + (lab ? "#practice" : "")}
          >
            Recover unused visits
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
        <Alert color="orange" title={`Waiting for the ${other}`}>
          Nothing has moved. Send this link to the {other}. The pass ends when
          they sign, and this page updates. Paying another visit cancels the
          proposal.
        </Alert>
        <Share value={proposal.url} label="Signed ending link" />
        {lab && (
          <Button
            size="lg"
            color={ink}
            onClick={() => onSwitch(other, proposal.url)}
          >
            Continue as {other}
          </Button>
        )}
      </>
    );
  return (
    <Stack gap={4} className="ending">
      <Text fw={700}>
        {refund
          ? "Need to stop early?"
          : p.spent
            ? "Release the deposit together"
            : "All visits paid"}
      </Text>
      <Text size="sm" className="quiet">
        {refund
          ? `If you both agree, ${back} goes back to the customer and the deposit returns to the provider now.`
          : "If the customer agrees, your deposit comes back right away."}
      </Text>
      <Button
        variant="subtle"
        px={0}
        justify="start"
        disabled={blocked}
        onClick={act.propose}
      >
        {refund ? `Propose refunding ${back}` : "Ask to return the deposit"}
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
              ? "Waiting for the other side"
              : "Can’t end it with this link"
          }
        >
          {from === role
            ? "You signed this proposal. The other side has to open the link and agree."
            : problem}
        </Alert>
        <Button size="lg" variant="light" onClick={onDecline}>
          Back to the pass
        </Button>
      </>
    );
  return (
    <>
      <Alert color="grape" title={`The ${from} wants to end this pass`}>
        {count > 0 &&
          `${back} for ${plural(count, "unused visit")} returns to the customer. `}
        The deposit returns to the provider. This happens at once and can’t be
        undone. Visits already paid stay paid.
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
          Send this link to your customer and wait until the visit shows as Paid
          on this screen.
        </Alert>
        <Share value={request.url} label="Signed visit link" />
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
        Request check-in {index + 1}
      </Button>
      <Text size="sm" className="quiet">
        Meet your customer first. A request isn’t a payment, and a funded pass
        doesn’t guarantee they will show up.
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
          Paying sends {short(p.price)} XLM to the provider now. You can’t take
          this visit back here, even if the service falls through. Your other
          visits stay yours.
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
          Leave unpaid
        </Button>
        <Text size="sm" className="quiet">
          Leaving it unpaid only closes this screen. The link works until the
          deadline{" "}
          {p.version < 4
            ? "or the provider’s next transaction"
            : "or until another visit on this pass is paid"}
          .
        </Text>
      </>
    );
  return (
    <>
      {settled >= 0 && p.rows[settled].state === "Paid" ? (
        <Alert color="teal" title={"Visit " + (settled + 1) + " paid"}>
          {short(p.price)} XLM reached the provider, who can see it on their own
          screen. <Receipt hash={p.rows[settled].hash} />
        </Alert>
      ) : (
        raw && (
          <Alert>
            This request can’t be used any more. Ask your provider for a new
            link.
          </Alert>
        )
      )}
      {p.rows.some((r) => r.state === "Reserved") && (
        <Text className="quiet">
          At your next visit, open the link your provider sends. If they never
          do, come back when recovery opens.
        </Text>
      )}
      {lab && (
        <Button size="lg" variant="light" onClick={() => onSwitch("provider")}>
          Continue as provider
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
        <Alert color="teal" title="Account closed">
          {xlm(p.returned)} XLM returned to the provider.{" "}
          <Receipt hash={p.merged} />
        </Alert>
      ) : p.spent ? (
        <Alert color="orange" title="The deposit return failed once">
          Its one-time authorization is used up. The customer’s money is not
          affected. You can still get the deposit back if the customer agrees.
        </Alert>
      ) : ready ? (
        <Button
          size="lg"
          color={ink}
          variant={unsold && !p.reclaimed ? "outline" : "filled"}
          disabled={blocked}
          onClick={act.close}
        >
          Return provider reserve
        </Button>
      ) : (
        <Text className="quiet">
          Your {deposit(p.version)} XLM deposit can be returned once recovery
          opens.
        </Text>
      )}
      {p.reclaimed ? (
        <Alert color="teal" title="Unused ticket returned">
          1 XLM is out of reserve. <Receipt hash={p.reclaimed} />
        </Alert>
      ) : (
        unsold && (
          <Button size="lg" color={ink} disabled={blocked} onClick={act.ticket}>
            Reclaim unused ticket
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
        <Accordion.Control>Receipts on Stellar</Accordion.Control>
        <Accordion.Panel>
          <Stack gap="xs">
            <Line label="Provider setup" hash={p.setup} />
            {p.funding && (
              <Line label={short(total(p)) + " XLM funded"} hash={p.funding} />
            )}
            {p.rows?.map((r, i) => (
              <Line
                key={r.id}
                label={`Visit ${i + 1} · ${r.state}`}
                hash={r.hash}
              />
            ))}
            {p.externalTicket && (
              <Line label="Ticket used elsewhere" hash={p.externalTicket} />
            )}
            {p.reclaimed && (
              <Line label="Unused ticket returned" hash={p.reclaimed} />
            )}
            {p.spent && <Line label="Deposit return failed" hash={p.spent} />}
            {p.merged && <Line label="Joint account closed" hash={p.merged} />}
          </Stack>
        </Accordion.Panel>
      </Accordion.Item>
      <Accordion.Item value="terms">
        <Accordion.Control>Addresses and deadline</Accordion.Control>
        <Accordion.Panel>
          <Stack gap="xs">
            {["provider", "customer", "joint"].map((k) => (
              <div key={k}>
                <Text size="sm" fw={700}>
                  {
                    {
                      provider: "Provider",
                      customer: "Customer",
                      joint: "Joint account",
                    }[k]
                  }
                </Text>
                <Text size="sm" className="wrap">
                  {p[k]}
                </Text>
              </div>
            ))}
            {!p.rows && <Text size="sm">Funding closes {time(p.closes)}</Text>}
            <Text size="sm">Recovery opens {time(p.cutoff)}</Text>
            <Text size="sm">
              Last checked at ledger {p.ledger}, {time(p.now)}
            </Text>
          </Stack>
        </Accordion.Panel>
      </Accordion.Item>
      {p.rows && (
        <Accordion.Item value="ids">
          <Accordion.Control>Balance IDs for recovery</Accordion.Control>
          <Accordion.Panel>
            <Text size="sm" mb="xs">
              Save these. The{" "}
              <Anchor size="sm" href="./recovery/">
                recovery page
              </Anchor>{" "}
              lists the same IDs from Stellar without using this checkout.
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
