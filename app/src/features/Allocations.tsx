/**
 * Allocations on the Budget screen (docs/17-ALLOCATIONS.md, A8): money set
 * aside for a kind of spending this month, each line with what is spent,
 * what is left and this week's share; Add, Edit, Remove and Put back; a month
 * copied from the one before; and what to withdraw into a wallet.
 *
 * Every change goes through App's one path (`handleAllocation`), which checks
 * it again and keeps it in Activity, so this screen and the chat agree.
 */
import { Fold } from "../components/Fold";
import { useEffect, useMemo, useRef, useState } from "react";

import { AmountInput, Field, showFirstProblem, TextInput } from "../components/forms";
import { Alert, Button, Card, EmptyState, Money, ProgressBar, SegmentedControl } from "../components/primitives";
import { Select } from "../components/Select";
import { Sheet } from "../components/Sheet";
import { useConfirm } from "../components/Confirm";
import { allocationDraft } from "../domain/allocationDraft";
import type { CategoryLine } from "../domain/budgetView";
import { formatMedium } from "../domain/dates";
import { formatMoney, type Centavos } from "../domain/money";
import {
  allocatableKinds,
  amountOf,
  copyPlan,
  leftOutWords,
  daysWords,
  fromFor,
  inputOfLine,
  lineName,
  monthAfter,
  monthBefore,
  monthWords,
  paceWords,
  removedIn,
  scheduled,
  scheduledDates,
  spanWords,
  walletNeeds,
  WEEK_ORDER,
  type AllocationChange,
  type AllocationInput,
  type AllocationLine,
  type AllocationStatus,
  type MonthAllocations,
} from "../domain/monthAllocation";
import { WEEKDAY_NAMES } from "../domain/dates";
import type { IsoDate, ReferenceLists, Transaction } from "../domain/types";
import { useMediaQuery } from "./useMediaQuery";

/** "Gas", "Gas and Gym", "Gas, Gym and Parking". */
const listWords = (xs: readonly string[]): string =>
  xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;

/** "Nov 15": a day of this month, short, for a line that has to fit a phone. */
const dayShort = (iso: string): string => {
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-PH", { month: "short", day: "numeric" });
};

export function AllocationsCard({
  month,
  lines,
  reference,
  spendingBudget,
  balanceOf,
  asOf,
  transactions,
  safe,
  aboutKind,
  onChange,
  startNew,
  onStartedDone,
}: {
  /** The month on screen, worked out against the ledger. */
  month: MonthAllocations;
  /** Every allocation, every month, removed ones too. */
  lines: readonly AllocationLine[];
  reference: ReferenceLists;
  /** The month's spending budget, 0 with none. */
  spendingBudget: Centavos;
  balanceOf: (wallet: string) => Centavos;
  /** Today: a weekday line made now counts from it. */
  asOf: IsoDate;
  /** The ledger, for what a kind has spent already and what a change does (`allocationDraft`). */
  transactions: readonly Transaction[];
  /** Safe to spend now, for the month that is running. */
  safe?: Centavos | undefined;
  /** A kind's own line on this screen: spent so far and the usual (`kindLine`). */
  aboutKind?: ((kind: string) => CategoryLine | null) | undefined;
  /** App's one path for a change; why it was refused, or null. */
  onChange: (change: AllocationChange) => string | null;
  /** When it changes, the form for a new allocation opens: the Dashboard's Allocate (21 December 2026). */
  startNew?: number | undefined;
  /** The form `startNew` opened has closed, saved or not: back to the screen that asked. */
  onStartedDone?: (() => void) | undefined;
}) {
  const ym = month.month;
  const name = monthWords(ym);
  const [editing, setEditing] = useState<AllocationLine | "new" | null>(null);
  const [refused, setRefused] = useState("");
  const { confirm, dialog } = useConfirm();
  const removed = removedIn(lines, ym);
  const before = monthBefore(ym);
  const canAdd = month.phase !== "past";
  const started = useRef(false);
  useEffect(() => {
    if (startNew && canAdd) {
      setEditing("new");
      started.current = true;
    }
    // Once per press.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startNew]);
  // One reading of what Copy does, shared with the chat's card: the number on the button is the number it can copy.
  const plan = useMemo(() => (canAdd ? copyPlan(lines, before, ym, reference) : null), [canAdd, lines, before, ym, reference]);
  const toCopy = plan ? [...plan.copy, ...plan.alike.map((a) => a.line)] : [];
  const needs = month.phase === "running" ? walletNeeds(month, balanceOf).filter((n) => n.short > 0) : [];

  const run = (change: AllocationChange): void => {
    setRefused(onChange(change) ?? "");
  };

  const remove = async (s: AllocationStatus): Promise<void> => {
    // A repeating line removed in a later month stops from this month: the months before keep it (A12).
    const stops = Boolean(s.line.repeat && s.line.month < ym);
    const kept = "It is kept under Removed here and in the Bin, to put back. Entries are not changed.";
    const ok = await confirm({
      title: stops ? `Stop the ${s.name} allocation from ${name}?` : `Remove the ${s.name} allocation?`,
      body: [
        month.phase === "running" ? `It stops holding ${formatMoney(s.held)} now, so safe to spend rises by that.` : "",
        stops ? `${monthWords(s.line.month)} to ${monthWords(monthBefore(ym))} keep it, with what was spent.` : "",
        kept,
        month.phase === "running" && !stops ? "To keep it on the list with what was spent and only free what is left, press Done instead." : "",
      ]
        .filter(Boolean)
        .join(" "),
      confirmLabel: stops ? "Stop it" : "Remove",
      tone: "danger",
    });
    if (ok) run({ kind: "remove", id: s.line.id, month: ym });
  };

  const done = async (s: AllocationStatus): Promise<void> => {
    const ok = await confirm({
      title: `Done with ${s.name} for ${name}?`,
      body: `It stops holding the ${formatMoney(Math.max(0, s.left))} it has left, so safe to spend rises by that today. What was spent stays counted against it, and ${s.line.kind} spent after today is ordinary spending.${s.line.repeat ? ` Next month it holds again as usual.` : ""} Hold it again undoes this.`,
      confirmLabel: "Done for the month",
    });
    if (ok) run({ kind: "done", id: s.line.id, month: ym });
  };

  /*
   * Copy, Put back and Hold again each set money aside on one tap, so safe to
   * spend fell with nothing said first (owner, 8 December 2026: "add
   * validation, like I accidentally click it"). Each now asks, saying what is
   * held and what it does to safe to spend.
   */
  const heldWords = (what: string): string =>
    month.phase === "running" ? `${what} from today, so safe to spend falls by that.` : `${what} from the 1st of ${name}.`;

  /*
   * Lines new to the month are asked about together; a line that may be one
   * the month has under another name ("Gym" and "Workout", both Self Care) is
   * asked about on its own, never guessed (owner, 13 December 2026). Lines the
   * month has already, or that were removed from it, are never copied.
   */
  const copy = async (): Promise<void> => {
    if (!plan) return;
    const notCopied = plan.leftOut.map((x) => leftOutWords(x, ym));
    const picked: string[] = [];
    if (plan.copy.length > 0) {
      const total = plan.copy.reduce((sum, l) => sum + l.amount, 0);
      const ok = await confirm({
        title: `Copy ${plan.copy.length === 1 ? "1 allocation" : `${plan.copy.length} allocations`} from ${monthWords(before)} into ${name}?`,
        body: [
          `In ${monthWords(before)}: ${listWords(plan.copy.map((l) => `${lineName(l)} ${formatMoney(l.amount)}`))}, ${formatMoney(total)} in all. ${heldWords("They set money aside")} Remove takes any of them off again.`,
          notCopied.length > 0 ? `Not copied: ${notCopied.join("; ")}.` : "",
          plan.alike.length > 0 ? `${listWords(plan.alike.map((a) => `${lineName(a.line)} may be the same as ${lineName(a.like)}`))}: you are asked about ${plan.alike.length === 1 ? "it" : "each"} next.` : "",
        ]
          .filter(Boolean)
          .join(" "),
        confirmLabel: "Copy them",
        tone: "normal",
      });
      if (!ok) return;
      picked.push(...plan.copy.map((l) => l.id));
    }
    for (const a of plan.alike) {
      const ok = await confirm({
        title: `Copy ${lineName(a.line)} as well?`,
        body: `${lineName(a.line)} (${a.line.kind}, ${formatMoney(a.line.amount)}) may be the same as ${lineName(a.like)}, which ${name} has for ${a.like.kind} already. If they are the same, leave it out: copying it sets ${formatMoney(a.line.amount)} more aside for the same thing.${plan.copy.length === 0 && notCopied.length > 0 ? ` Not copied: ${notCopied.join("; ")}.` : ""}`,
        confirmLabel: "Copy it too",
        cancelLabel: "Leave it out",
        tone: "normal",
      });
      if (ok) picked.push(a.line.id);
    }
    if (picked.length > 0) run({ kind: "copy", from: before, to: ym, only: picked });
  };

  const restore = async (l: AllocationLine): Promise<void> => {
    const ok = await confirm({
      title: `Put back the ${lineName(l)} allocation, ${formatMoney(l.amount)}?`,
      body: `${heldWords("It sets money aside again")} Remove takes it off again.`,
      confirmLabel: "Put it back",
      tone: "normal",
    });
    if (ok) run({ kind: "restore", id: l.id, month: ym });
  };

  const hold = async (s: AllocationStatus): Promise<void> => {
    const ok = await confirm({
      title: `Hold ${s.name} again for ${name}?`,
      body: `It holds the ${formatMoney(Math.max(0, s.left))} it has left again, so safe to spend falls by that today. Done frees it again.`,
      confirmLabel: "Hold it again",
      tone: "normal",
    });
    if (ok) run({ kind: "undone", id: s.line.id, month: ym });
  };

  const subtitle =
    month.lines.length === 0
      ? month.phase === "past"
        ? `Nothing was allocated in ${name}.`
        : "Money set aside for a kind of spending this month"
      : month.phase === "running"
        ? `${formatMoney(month.held)} set aside of ${formatMoney(month.allocated)} allocated`
        : month.phase === "past"
          ? `${formatMoney(month.spent)} spent of ${formatMoney(month.allocated)} allocated${month.unused > 0 ? `, ${formatMoney(month.unused)} not used` : ""}`
          : `${formatMoney(month.allocated)} allocated, held from the 1st`;

  return (
    <Card
      title="Allocations"
      subtitle={subtitle}
      action={
        // While the month has none, the empty state's own button is the one way in: one green button, not two (owner, 9 November 2026).
        canAdd && month.lines.length > 0 ? (
          <Button size="sm" variant="primary" onClick={() => setEditing("new")}>
            Add
          </Button>
        ) : undefined
      }
    >
      <div className="fms-alloc">
        {month.lines.length > 0 && (
          <div className="fms-alloc-sum">
            <ProgressBar value={month.spent} max={month.allocated} height={6} label="of the allocations spent" />
            <p className="t-caption fms-planner-note">
              {spendingBudget > 0
                ? month.allocated > spendingBudget
                  ? `The allocations add up to ${formatMoney(month.allocated - spendingBudget)} more than the ${formatMoney(spendingBudget)} spending budget.`
                  : `${formatMoney(spendingBudget - month.allocated)} of the ${formatMoney(spendingBudget)} spending budget is for everything else.`
                : "No spending budget for the month, so the allocations stand on their own."}
              {month.over > 0 ? ` ${formatMoney(month.over)} went past its allocation, out of money that was free.` : ""}
            </p>
          </div>
        )}

        {needs.map((n) => (
          <Alert key={n.wallet} status="info" title={`Withdraw ${formatMoney(n.short)} into ${n.wallet}`}>
            Its allocations still hold {formatMoney(n.needs)} and {n.wallet} has {formatMoney(Math.max(0, n.holds))}.
          </Alert>
        ))}

        {refused && (
          <p className="t-caption fms-note-over" role="alert">
            {refused}
          </p>
        )}

        {month.lines.length === 0 ? (
          <EmptyState
            message={
              month.phase === "past"
                ? `${name} has no allocations. They are made for the month that is running or one ahead.`
                : `No allocations for ${name}. Add one for gas, parking or the gym: that money is set aside, and safe to spend is what is left.`
            }
            action={
              canAdd ? (
                <span className="fms-alloc-emptyacts">
                  <Button variant="primary" onClick={() => setEditing("new")}>
                    Add an allocation
                  </Button>
                  {toCopy.length > 0 && <Button onClick={() => void copy()}>Copy {monthWords(before)}</Button>}
                </span>
              ) : undefined
            }
          />
        ) : (
          <ol className="fms-alloc-list">
            {month.lines.map((s) => (
              <AllocationRow
                key={s.line.id}
                status={s}
                phase={month.phase}
                ym={ym}
                onEdit={() => setEditing(s.line)}
                onRemove={() => void remove(s)}
                onDone={() => void done(s)}
                onHold={() => void hold(s)}
              />
            ))}
          </ol>
        )}

        {month.lines.length > 0 && toCopy.length > 0 && (
          <Button size="sm" onClick={() => void copy()}>
            {/* Only one that may be there already: named, so the button says what it is. */}
            {plan && plan.copy.length === 0 && plan.alike.length === 1 ? `Copy ${lineName(plan.alike[0]!.line)} from ${monthWords(before)}` : `Copy ${toCopy.length} from ${monthWords(before)}`}
          </Button>
        )}

        {removed.length > 0 && (
          <div className="fms-alloc-removed">
            {/* One tap away on a phone; the list is for putting one back (owner, 13 December 2026: "hide unneeded parts"). */}
            <Fold summary={`Removed (${removed.length})`}>
            <ul className="fms-alloc-removedlist">
              {removed.map((l) => (
                <li key={l.id} className="fms-alloc-removedrow">
                  <span className="t-caption" style={{ color: "var(--ink-2)" }}>
                    {lineName(l)}, {formatMoney(l.amount)}
                    {l.removedOn ? `, removed ${formatMedium(l.removedOn)}` : l.stoppedFrom ? `, stopped from ${monthWords(l.stoppedFrom)}` : ""}
                  </span>
                  <button type="button" className="t-caption fms-linkbtn" onClick={() => void restore(l)} aria-label={`Put back the ${lineName(l)} allocation`}>
                    Put back
                  </button>
                </li>
              ))}
            </ul>
            </Fold>
          </div>
        )}
      </div>

      {editing && (
        <AllocationSheet
          ym={ym}
          asOf={asOf}
          line={editing === "new" ? null : editing}
          lines={lines}
          phase={month.phase}
          reference={reference}
          transactions={transactions}
          safe={safe}
          aboutKind={aboutKind}
          onClose={() => {
            setEditing(null);
            if (started.current) {
              started.current = false;
              onStartedDone?.();
            }
          }}
          onSave={(input) => {
            const why = onChange(editing === "new" ? { kind: "add", month: ym, input } : { kind: "edit", id: editing.id, input, month: ym });
            if (!why) setRefused("");
            return why;
          }}
        />
      )}
      {dialog}
    </Card>
  );
}

function AllocationRow({
  status: s,
  phase,
  ym,
  onEdit,
  onRemove,
  onDone,
  onHold,
}: {
  status: AllocationStatus;
  phase: MonthAllocations["phase"];
  ym: string;
  onEdit: () => void;
  onRemove: () => void;
  onDone: () => void;
  onHold: () => void;
}) {
  const pace = paceWords(s.line);
  const what = [
    s.line.name.trim() && s.line.name.trim() !== s.line.kind ? `${s.line.kind}${s.line.words ? `, entries that say ${s.line.words}` : ""}` : s.line.words ? `Entries that say ${s.line.words}` : "",
    pace,
    s.line.repeat ? spanWords(s.line) : "",
    s.line.wallet ? `from ${s.line.wallet}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  /*
   * The same allocation twice (two phones adding it offline): said, never
   * removed by itself. It holds and counts nothing until one is removed.
   */
  if (s.twinOf) {
    return (
      <li className="fms-alloc-row">
        <div className="fms-alloc-head">
          <span className="t-body fms-alloc-name">{s.name}</span>
          <span className="t-micro" style={{ color: "var(--warn)" }}>
            twice
          </span>
        </div>
        <div className="fms-alloc-foot">
          <span className="t-caption fms-note-over" role="status">
            The same as {s.twinOf} above, {formatMoney(s.line.amount)}. Only the first counts; remove one.
          </span>
          <span className="fms-alloc-acts">
            <button type="button" className="t-caption fms-linkbtn fms-linkbtn--danger" onClick={onRemove} aria-label={`Remove this second ${s.name} allocation`}>
              Remove
            </button>
          </span>
        </div>
      </li>
    );
  }
  return (
    <li className="fms-alloc-row">
      <div className="fms-alloc-head">
        <span className="t-body fms-alloc-name">{s.name}</span>
        <span className="fms-alloc-figure">
          {s.over > 0 ? (
            <>
              <Money value={s.over} size="s" tone="var(--over)" />
              <span className="t-micro" style={{ color: "var(--over)" }}>
                over
              </span>
            </>
          ) : (
            <>
              <Money value={Math.max(0, s.left)} size="s" />
              <span className="t-micro" style={{ color: "var(--ink-3)" }}>
                {phase === "past" ? "not used" : "left"}
              </span>
            </>
          )}
        </span>
      </div>
      {what && (
        <span className="t-micro fms-alloc-meta" style={{ color: "var(--ink-3)" }}>
          {what}
        </span>
      )}
      <ProgressBar value={s.spent} max={s.line.amount} height={6} label={`of ${s.name} spent`} />
      {s.week && (
        <span className={s.week.left < 0 ? "t-caption fms-note-over" : "t-caption"} style={s.week.left < 0 ? undefined : { color: "var(--ink-2)" }}>
          {/* One short line: "Week 3, November 15, 2026 to November 21, 2026: ..." wrapped to three on a phone (owner, 17 November 2026). */}
          This week, {dayShort(s.week.from)} to {dayShort(s.week.to)}:{" "}
          {s.week.left < 0 ? `${formatMoney(-s.week.left)} past its ${formatMoney(s.week.share)}` : `${formatMoney(s.week.left)} left of ${formatMoney(s.week.share)}`}
        </span>
      )}
      {s.days && (
        <span className={s.days.today && s.days.today.left < 0 ? "t-caption fms-note-over" : "t-caption"} style={s.days.today && s.days.today.left < 0 ? undefined : { color: "var(--ink-2)" }}>
          {s.days.today
            ? `Today, ${daysWords(s.line.days ?? [])}: ${formatMoney(s.days.today.spent)} of ${formatMoney(s.days.today.share)}${s.days.today.left < 0 ? `, ${formatMoney(-s.days.today.left)} past it` : `, ${formatMoney(s.days.today.left)} left today`}`
            : s.days.next
              ? `Next: ${formatMedium(s.days.next)}, ${s.days.toCome} ${s.days.toCome === 1 ? "day" : "days"} to come`
              : `No ${daysWords(s.line.days ?? [])} left in ${monthWords(ym)}`}
          {s.line.from && s.line.month === ym ? `. Counts from ${formatMedium(s.line.from)}, the day it was made.` : ""}
        </span>
      )}
      {s.done && (
        <span className="t-caption" style={{ color: "var(--ink-2)" }}>
          Done on {formatMedium(s.done)}{s.left > 0 ? `: the ${formatMoney(s.left)} it had left is free, in safe to spend.` : "."}
        </span>
      )}
      {s.plansInside.length > 0 && (
        <span className="t-caption" style={{ color: "var(--ink-2)" }}>
          Held once with the plan{s.plansInside.length === 1 ? "" : "s"} {s.plansInside.map((p) => `"${p.title}"`).join(", ")}: {formatMoney(s.held)} set aside, the larger of the two.
        </span>
      )}
      {/*
        The figure and the two actions share a line: a row of buttons of its
        own under every allocation doubled each line's height (owner, 9
        November 2026: "fix the ui of the buttons").
      */}
      <div className="fms-alloc-foot">
        <span className="t-caption" style={{ color: "var(--ink-2)" }}>
          {formatMoney(s.spent)} spent of {formatMoney(s.line.amount)}
          {s.timesUsed !== null && s.line.times ? `, ${s.timesUsed} of ${s.line.times} ${s.line.per === "day" ? "days" : "times"}` : ""}
        </span>
        {/* Quiet links, as "Set a limit" is on the card below it: one family on Budget, on the phone and the computer. */}
        <span className="fms-alloc-acts">
          {phase === "running" &&
            (s.done ? (
              <button type="button" className="t-caption fms-linkbtn" onClick={onHold} aria-label={`Hold the ${s.name} allocation again for ${monthWords(ym)}`}>
                Hold it again
              </button>
            ) : (
              s.left > 0 && (
                <button type="button" className="t-caption fms-linkbtn" onClick={onDone} aria-label={`Done with the ${s.name} allocation for ${monthWords(ym)}: free what it has left`}>
                  Done
                </button>
              )
            ))}
          <button type="button" className="t-caption fms-linkbtn" onClick={onEdit} aria-label={`Edit the ${s.name} allocation`}>
            Edit
          </button>
          <button type="button" className="t-caption fms-linkbtn fms-linkbtn--danger" onClick={onRemove} aria-label={`Remove the ${s.name} allocation`}>
            Remove
          </button>
        </span>
      </div>
    </li>
  );
}

type Shape = "month" | "week" | "time" | "day";
type Span = "once" | "every" | "until";

/** The months a repeating line can end with: the next twelve after it starts. */
function monthsAfter(ym: string, count: number): string[] {
  const out: string[] = [];
  for (let m = monthAfter(ym), i = 0; i < count; i += 1, m = monthAfter(m)) out.push(m);
  return out;
}

/** What the month has spent on the kind picked, and what it usually takes: the figures an amount is chosen by. */
function kindSays(kind: string, about: CategoryLine | null, ym: string, phase: MonthAllocations["phase"]): string {
  if (!kind) return "Bills and subscriptions are held already, so they are not here.";
  const usual = about?.usual ? ` Usually ${formatMoney(about.usual)} a month.` : "";
  if (phase !== "running") return about?.usual ? `${kind} is usually ${formatMoney(about.usual)} a month.` : `Every ${kind} entry in ${monthWords(ym)} counts against it by itself.`;
  return `${about && about.spent > 0 ? `${formatMoney(about.spent)} spent on ${kind} so far this month.` : `Nothing spent on ${kind} this month yet.`}${usual}`;
}

/**
 * The form, one screen tall on a computer: what is needed in three lines, each
 * a choice with what it asks for beside it, and the rest under More details,
 * as on the Add form and the Planner's (owner, 22 December 2026: "if it can
 * fit perfectly like no need to scroll"). What it would do is said above the
 * buttons as it is typed (`allocationDraft`).
 */
function AllocationSheet({
  ym,
  asOf,
  line,
  lines,
  phase,
  reference,
  transactions,
  safe,
  aboutKind,
  onClose,
  onSave,
}: {
  ym: string;
  asOf: IsoDate;
  line: AllocationLine | null;
  lines: readonly AllocationLine[];
  phase: MonthAllocations["phase"];
  reference: ReferenceLists;
  transactions: readonly Transaction[];
  safe?: Centavos | undefined;
  aboutKind?: ((kind: string) => CategoryLine | null) | undefined;
  onClose: () => void;
  onSave: (input: AllocationInput) => string | null;
}) {
  const start = line ? inputOfLine(line) : null;
  const kinds = useMemo(() => allocatableKinds(reference), [reference]);
  const [kind, setKind] = useState(start?.kind ?? "");
  const [words, setWords] = useState(start?.words ?? "");
  const [label, setLabel] = useState(start?.name ?? "");
  const [shape, setShape] = useState<Shape>(start?.per ?? "month");
  const [amount, setAmount] = useState<Centavos | null>(start && !start.per ? start.amount : null);
  const [each, setEach] = useState<Centavos | null>(start?.each ?? null);
  const [times, setTimes] = useState(String(start?.per === "day" ? 4 : (start?.times ?? (start?.per === "time" ? 8 : 4))));
  const [days, setDays] = useState<readonly number[]>(start?.days ?? []);
  const [span, setSpan] = useState<Span>(start?.repeat ? (start.until ? "until" : "every") : "once");
  const ends = useMemo(() => monthsAfter(ym, 12), [ym]);
  const [until, setUntil] = useState(start?.until ?? ends[2] ?? ends[0] ?? ym);
  const [wallet, setWallet] = useState(start?.wallet ?? "");
  const [tried, setTried] = useState(false);
  // Refused by the save itself, after this form said it could be saved: another device got there first.
  const [refused, setRefused] = useState("");
  const [moreOpen, setMoreOpen] = useState(Boolean(start && (start.words || start.name || start.wallet)));
  const form = useRef<HTMLDivElement>(null);
  const dialog = useMediaQuery("(min-width: 640px)");
  const NOT_SAID = "Not said";
  const accounts = [...reference.wallets, ...reference.savings];

  const count = Number(times);
  const input: AllocationInput = {
    name: label,
    kind,
    words,
    amount: shape === "month" ? amount : null,
    ...(shape === "month" ? {} : shape === "day" ? { each, per: "day" as const, days } : { each, times: Number.isInteger(count) ? count : null, per: shape }),
    ...(span === "once" ? {} : { repeat: true, ...(span === "until" ? { until } : {}) }),
    wallet,
  };
  /*
   * A weekday line counts from the day it is made, in the month that is
   * running; edited, from where it counted before. The same rule the save
   * uses (`fromFor`), so the figure here is the figure saved.
   */
  const from = shape === "day" ? (line ? (line.per === "day" && line.month === ym ? line.from : undefined) : fromFor(input, ym, asOf)) : undefined;
  const said = scheduled(input, ym, from);
  const total = amountOf(said);
  const dates = shape === "day" ? scheduledDates(ym, days, from) : [];

  const change = line ? ({ kind: "edit", id: line.id, input, month: ym } as const) : ({ kind: "add", month: ym, input } as const);
  const draft = allocationDraft(change, ym, { lines, reference, transactions, asOf, safe });
  const about = useMemo(() => (kind ? (aboutKind?.(kind) ?? null) : null), [kind, aboutKind]);

  // What is missing, on its own field once Save was pressed; anything else that stops it is said above the buttons.
  const needsKind = tried && !kind ? "Pick a kind." : undefined;
  const needsDays = tried && shape === "day" && days.length === 0 ? "Pick at least one day." : undefined;
  const needsAmount = tried && (shape === "month" ? amount : each) === null ? "Put in how much." : undefined;
  const needsTimes = tried && (shape === "week" || shape === "time") && !(Number.isInteger(count) && count > 0) ? "1 to 31." : undefined;
  const stopped = refused || (tried && draft.why && !needsKind && !needsDays && !needsAmount && !needsTimes ? draft.why : "");

  const save = (): void => {
    setTried(true);
    if (draft.why) {
      showFirstProblem(form.current);
      return;
    }
    const why = onSave(input);
    if (why) setRefused(why);
    else onClose();
  };
  /** Anything changed answers what the save refused. */
  const edit =
    <T,>(set: (v: T) => void) =>
    (v: T): void => {
      setRefused("");
      set(v);
    };
  const toggleDay = (d: number): void => edit<readonly number[]>(setDays)(days.includes(d) ? days.filter((x) => x !== d) : [...days, d]);

  const repeatingFromBefore = Boolean(line?.repeat && line.month < ym);
  const moreSummary = [words.trim() ? `Only entries that say ${words.trim()}` : "Every entry of the kind", label.trim() ? `called ${label.trim()}` : "", wallet ? `paid from ${wallet}` : ""].filter(Boolean).join(", ");

  return (
    <Sheet
      form
      title={line ? `Edit the ${lineName(line)} allocation` : `Allocate for ${monthWords(ym)}`}
      subtitle={
        repeatingFromBefore
          ? `It repeats from ${monthWords(line!.month)}. A change here applies from ${monthWords(ym)} on; the months before keep what they had.`
          : "Money set aside for one kind of spending. Its entries count against it by themselves."
      }
      onClose={onClose}
      dialog={dialog}
      note={
        stopped ? (
          <p className="t-caption fms-note-over" role="alert" style={{ margin: 0 }}>
            {stopped}
          </p>
        ) : draft.why === null && total !== null ? (
          <p className="t-caption fms-draftsays" role="status">
            <strong>{`${formatMoney(total)} for ${monthWords(ym)}.`}</strong>{" "}
            {shape === "day" ? `${dates.length} ${dates.length === 1 ? "day" : "days"}, ${daysWords(days)}${from ? ` from ${formatMedium(from)}` : ""}: ${dates.map((d) => Number(d.slice(8, 10))).join(", ")}. ` : ""}
            <span className={draft.over ? "fms-note-warn" : undefined}>{draft.says}</span>
          </p>
        ) : undefined
      }
      actions={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={save}>
            {line ? "Save changes" : "Add allocation"}
          </Button>
        </>
      }
    >
      <div ref={form} className="fms-sheetform">
        <Field label="Kind of spending" required htmlFor="alloc-kind" error={needsKind}>
          <Select id="alloc-kind" value={kind} onChange={edit(setKind)} options={kinds} placeholder="Pick a kind" ariaLabel="Kind of spending" searchable />
        </Field>
        <p className="t-caption fms-sheetform-say" role="status">
          {kindSays(kind, about, ym, phase)}
        </p>

        <Field label="How much">
          <SegmentedControl
            label="How much"
            options={[
              { id: "month", label: "A month" },
              { id: "week", label: "A week" },
              { id: "time", label: "A time" },
              { id: "day", label: "Set days" },
            ]}
            value={shape}
            onChange={edit((next: Shape) => {
              setShape(next);
              if (next === "time" && times === "4") setTimes("8");
              if (next === "week" && times === "8") setTimes("4");
            })}
          />
        </Field>
        {shape === "month" ? (
          <Field label={`For all of ${monthWords(ym)}`} required htmlFor="alloc-amount" error={needsAmount}>
            <AmountInput id="alloc-amount" value={amount} onChange={edit(setAmount)} ariaLabel="Amount for the month" />
          </Field>
        ) : shape === "day" ? (
          <Field label="Each day" required htmlFor="alloc-each" error={needsAmount}>
            <AmountInput id="alloc-each" value={each} onChange={edit(setEach)} ariaLabel="Amount each day" />
          </Field>
        ) : (
          <div className="fms-alloc-pair">
            <Field label={shape === "week" ? "Each week" : "Each time"} required htmlFor="alloc-each" error={needsAmount}>
              <AmountInput id="alloc-each" value={each} onChange={edit(setEach)} ariaLabel={shape === "week" ? "Amount a week" : "Amount each time"} />
            </Field>
            <Field label={shape === "week" ? "Weeks" : "Times"} required htmlFor="alloc-times" error={needsTimes}>
              <input
                id="alloc-times"
                className="t-body fms-input"
                inputMode="numeric"
                pattern="[0-9]*"
                value={times}
                onChange={(e) => edit(setTimes)(e.target.value.replace(/[^0-9]/g, "").slice(0, 2))}
                aria-label={shape === "week" ? "How many weeks" : "How many times"}
              />
            </Field>
          </div>
        )}
        {shape === "day" && (
          <Field
            label="On these days"
            required
            whole
            error={needsDays ?? (days.length > 0 && dates.length === 0 ? `None of those days is left in ${monthWords(ym)}.` : undefined)}
            help="Only these days of the week count, the gym on Tuesday and Thursday. The amount follows how many of them the month has."
          >
            <div className="fms-weekdays" role="group" aria-label="Days of the week">
              {WEEK_ORDER.map((d) => (
                <button key={d} type="button" aria-pressed={days.includes(d)} className={days.includes(d) ? "t-caption fms-pill fms-pill--on" : "t-caption fms-pill"} onClick={() => toggleDay(d)} aria-label={WEEKDAY_NAMES[d]}>
                  {WEEKDAY_NAMES[d]!.slice(0, 3)}
                </button>
              ))}
            </div>
          </Field>
        )}

        <Field label="How long">
          <SegmentedControl
            label="How long"
            options={[
              { id: "once", label: "This month" },
              { id: "every", label: "Every month" },
              { id: "until", label: "Until a month" },
            ]}
            value={span}
            onChange={edit(setSpan)}
          />
        </Field>
        {span === "until" ? (
          <Field label="Last month" htmlFor="alloc-until">
            <Select id="alloc-until" value={monthWords(until)} onChange={(v) => edit(setUntil)(ends.find((m) => monthWords(m) === v) ?? until)} options={ends.map(monthWords)} ariaLabel="Last month" />
          </Field>
        ) : (
          <p className="t-caption fms-sheetform-say">
            {span === "once" ? `${monthWords(ym)} only. The next month starts with none, unless you copy it.` : "Until you stop it. What one month leaves unused is free money in the next."}
          </p>
        )}

        <button type="button" className="fms-more" aria-expanded={moreOpen} onClick={() => setMoreOpen((o) => !o)}>
          <span className="t-body-strong">More details</span>
          <span className="t-caption fms-more-sum fms-truncate">{moreSummary}</span>
        </button>
        {moreOpen && (
          <>
            <Field label="Only entries that say" optional help="For one part of a kind: gym, for Self Care entries about the gym. Commas between words." htmlFor="alloc-words">
              <TextInput id="alloc-words" value={words} onChange={edit(setWords)} placeholder="Every entry of the kind" maxLength={80} />
            </Field>
            <Field label="Name" optional htmlFor="alloc-name" help="What it is called here and in the chat.">
              <TextInput id="alloc-name" value={label} onChange={edit(setLabel)} placeholder={kind || "The kind's name"} maxLength={40} />
            </Field>
            <Field label="Paid from" optional htmlFor="alloc-wallet">
              <Select id="alloc-wallet" value={wallet || NOT_SAID} onChange={(v) => edit(setWallet)(v === NOT_SAID ? "" : v)} options={[NOT_SAID, ...accounts]} ariaLabel="Paid from" />
            </Field>
            <p className="t-caption fms-sheetform-say">For what to withdraw into it. Entries count whichever wallet paid them.</p>
          </>
        )}
      </div>
    </Sheet>
  );
}
