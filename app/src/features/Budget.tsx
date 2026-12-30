/**
 * Budget: spec 7.7, and what a budget is for during a month.
 *
 * ── What changed on 2026-09-15 ────────────────────────────────────────────
 *
 * The screen was the BUDGETING sheet: a grid of twelve months of two numbers,
 * a summary table where every month so far was a red row, and the forecast
 * and cash flow under it. It answered "was I over in March" and nothing a
 * person asks while a month is still running.
 *
 * It opens on a month now, with the year as one table under it. A budget is
 * set in the planner beside the month and starts from the ledger. Each card
 * answers one question with the figure every other card uses, and the screen
 * links out: a bill still to pay opens the Add form filled in, a kind of
 * spending opens its rows.
 *
 * ── Any year ──────────────────────────────────────────────────────────────
 *
 * The year and month are one picker, and every year with rows or a budget is
 * on it, plus next year (docs/08, rule Y3).
 *
 * ── Two levels ────────────────────────────────────────────────────────────
 *
 * The two tracks stay the budget: rule 3.6 judges them and the Dashboard
 * reports them. A kind of spending can also have a limit of its own inside
 * the spending track. Bills need none, being followed one by one.
 *
 * ── When a month's budget can change ──────────────────────────────────────
 *
 * A running or future month changes freely and every change is kept. For
 * five days after a month ends it still takes changes, marked as late. After
 * that it is closed: its budget stays as planned, and a correction needs a
 * reason. `domain/budgetLock.ts` holds the rules and the real cases they
 * answer (docs/08, rule Y4).
 *
 * ── On a phone ────────────────────────────────────────────────────────────
 *
 * A phone shows all of it: the month, the planner, limits for kinds of
 * spending and the year's tables, one card under another.
 *
 * Rule 3.6 is untouched: `budgetView.test.ts` asserts the month view carries
 * it exactly.
 */

import { raiseQuestion, raisesFromSave, raiseWords } from "../domain/budgetRaise";
import { AllocationsCard } from "./Allocations";
import { monthAllocations, type AllocationChange } from "../domain/monthAllocation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import {
  Alert,
  Button,
  Card,
  EmptyState,
  Money,
  ProgressBar,
  StatusPill,
  type Status,
} from "../components/primitives";
import { useEvenColumns } from "../components/evenColumns";
import { Fold } from "../components/Fold";
import { AmountInput, Select, TextInput } from "../components/forms";
import { BarChart } from "../components/charts";
import { useConfirm } from "../components/Confirm";
import { PeriodPicker } from "../components/PeriodPicker";
import { budgetForYear, budgetSummary, budgetYearTotals, type MonthBudgetRow } from "../domain/budget";
import { removedBudgets } from "../domain/binItems";
import {
  describeRevision,
  monthHistory,
  monthLock,
  monthMarks,
  revisionSummary,
  saveLimit,
  saveTracks,
  undoLast,
  type MonthLock,
  type SaveOutcome,
} from "../domain/budgetLock";
import {
  categoryLimits,
  categoryLines,
  kindLine,
  monthBills,
  monthPlanView,
  phaseOf,
  planSuggestions,
  type BillState,
  type CategoryLine,
  type MonthBill,
  type MonthPhase,
  type PlanScope,
  type PlanSuggestions,
} from "../domain/budgetView";
import type { Debt } from "../domain/debt";
import { limitable } from "../domain/kinds";
import { cashFlow } from "../domain/forecast";
import type { MonthOutlook } from "../domain/outlook";
import { daysInMonth, getMonth, getYear, MONTH_NAMES } from "../domain/dates";
import { PACE_FROM_DAY } from "../domain/alerts";
import { budgetFromIncome, checkSplit, incomeBudget, mostParts, overWords, WORTH_ADDING, type IncomeBudget } from "../domain/incomeBudget";
import { budgetLimitWords, monthBrief, spendable } from "../domain/monthPlan";
import { NO_DATE, plannedForBudget, viewOf, type PlannedMonth } from "../domain/planner";
import { formatMoney, type Centavos } from "../domain/money";
import type {
  BudgetRevision,
  BudgetTrack,
  BudgetYear,
  Budgets,
  ReferenceLists,
  Transaction,
} from "../domain/types";
import { pickableYears } from "../domain/year";
import { Outlook } from "./Outlook";
import { SafeSummaryView } from "./SafeSummary";
import { safeSummary } from "../domain/safeSummary";
import { setAsideFor } from "../domain/setAside";
import { monthNeeds } from "../domain/monthNeeds";
import { PlannedInMonth } from "./PlannedInMonth";
import { useReportScreen } from "./screenReport";
import { useMediaQuery } from "./useMediaQuery";

const TRACKS = [
  { id: "spending", label: "Spending" },
  { id: "billsSubs", label: "Bills & subs" },
] as const;

/** Enough to see the shape of a month without a wall of small amounts. */
const TOP_CATEGORIES = 8;
/** Beside a shorter column: this many kinds at least, and more while there is room. */
const LEAST_CATEGORIES = 5;

/** A difference worth a look: at least ₱500.00 above the usual, and half as much again. */
const NOTABLE = 50000;

const NO_STOPPED: readonly { readonly name: string; readonly since: string }[] = [];

/** A sentence under a control, saying what a save did or why it did not. */
interface Note {
  readonly text: string;
  readonly over: boolean;
}

/** "October", "October and November", "October, November and December". */
const listWords = (xs: readonly string[]): string =>
  xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;

const monthLabel = (m: number): string => MONTH_NAMES[m - 1] ?? "";

const pct = (ratio: number): string => `${Math.round(ratio * 100)}%`;

const shortDay = (iso: string | undefined): string => {
  if (!iso) return "";
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-PH", { month: "short", day: "numeric" });
};

const changedAt = (at: string): string => {
  const d = new Date(at);
  return Number.isNaN(d.getTime())
    ? at
    : d.toLocaleString("en-PH", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
};

/** "August", or "January to August", for months left alone. */
const spanOf = (months: readonly number[]): string => {
  const first = months[0] ?? 1;
  const last = months[months.length - 1] ?? first;
  return first === last ? monthLabel(first) : `${monthLabel(first)} to ${monthLabel(last)}`;
};

const statusOf = (t: BudgetTrack): Status =>
  t.status === "NO BUDGET SET" ? "none" : t.status === "OVER THE BUDGET" ? "over" : "ok";

function statusWord(t: BudgetTrack, phase: MonthPhase): string {
  if (t.status === "NO BUDGET SET") return "No budget";
  if (t.status === "OVER THE BUDGET") return "Over";
  return phase === "future" ? "Planned" : "Within";
}

export function Budget({
  transactions,
  budgets,
  debts,
  reference,
  asOf,
  onReplaceYear,
  onRecordBill,
  onShowRows,
  onOpenPlanner,
  stopped = NO_STOPPED,
  ai,
  onAllocation,
  allocationFocus,
  onAllocationFocusDone,
  openAt,
  balanceOf,
  onOpenBin,
}: {
  transactions: readonly Transaction[];
  budgets: Budgets;
  debts: readonly Debt[];
  /** Bills and subscriptions stopped in Settings: the forecast leaves them out. */
  stopped?: readonly { readonly name: string; readonly since: string }[] | undefined;
  /** The model, when AI is on and may explain the forecast. */
  ai?: { readonly provider?: string; readonly model?: string } | undefined;
  reference: ReferenceLists;
  asOf: string;
  /** A year's plan, written once, with a sentence for each change it holds. */
  onReplaceYear: (year: number, next: BudgetYear, changes?: readonly string[]) => void;
  /** Opens the Add form with this bill filled in, for checking before saving. */
  onRecordBill?: ((bill: MonthBill) => void) | undefined;
  /** Opens the Database searched for these words. */
  onShowRows?: ((query: string) => void) | undefined;
  /** The Planner, where the month's plans are kept. */
  onOpenPlanner?: (() => void) | undefined;
  /** An allocation added, changed, removed, put back or copied (docs/17-ALLOCATIONS.md): why it was refused, or null. */
  onAllocation?: ((change: AllocationChange) => string | null) | undefined;
  /** What a wallet holds, for what to withdraw into it. */
  balanceOf?: ((wallet: string) => Centavos) | undefined;
  /** Set by the Dashboard's Allocate: this month, with its form open. */
  allocationFocus?: number | undefined;
  /** That form has closed: back to the Dashboard. */
  onAllocationFocusDone?: (() => void) | undefined;
  /** The month another screen or the chat opened it at ("2026-08"); this month when nothing did. */
  openAt?: { readonly month: string; readonly at: number } | undefined;
  /** The Bin, at what was removed from here. */
  onOpenBin: () => void;
}) {
  const asOfYear = getYear(asOf);
  const asOfMonth = getMonth(asOf);

  const [year, setYear] = useState(openAt ? Number(openAt.month.slice(0, 4)) : asOfYear);
  const [month, setMonth] = useState(openAt ? Number(openAt.month.slice(5, 7)) : asOfMonth);
  const [note, setNote] = useState<Note | null>(null);
  const [limitNote, setLimitNote] = useState<Note | null>(null);
  const [limitFor, setLimitFor] = useState<string | null>(null);
  const [allCategories, setAllCategories] = useState(false);
  const plannerRef = useRef<HTMLElement>(null);
  const { confirm: confirmPage, dialog: pageDialog } = useConfirm();

  const years = useMemo(
    () => pickableYears(transactions, Object.keys(budgets), asOf),
    [transactions, budgets, asOf],
  );

  /** How many months of the year have happened: all of a past year, none of a future one. */
  const monthsSoFar = year < asOfYear ? 12 : year > asOfYear ? 0 : asOfMonth;

  const y = useMemo(() => {
    const rows = budgetSummary(transactions, budgets, year);
    return {
      rows,
      totals: budgetYearTotals(rows),
      plan: budgetForYear(budgets, year),
      flow: cashFlow(transactions, year),
    };
  }, [transactions, budgets, year]);

  /** Months with anything recorded or budgeted: the picker shows the rest quieter. */
  const active = useMemo(
    () => new Set(y.rows.filter((r) => r.spent > 0 || r.budget > 0).map((r) => r.month)),
    [y.rows],
  );

  const stored = budgets[String(year)];
  const limits = useMemo(() => categoryLimits(stored, month), [stored, month]);
  const lock = monthLock(year, month, asOf);
  const marks = monthMarks(stored, month);
  const history = useMemo(() => monthHistory(stored, month), [stored, month]);

  const m = useMemo(
    () => ({
      view: monthPlanView(transactions, budgets, year, month, asOf),
      lines: categoryLines(transactions, year, month, 6, limits, debts),
      bills: monthBills(transactions, reference, year, month, asOf),
      suggestions: planSuggestions(transactions, reference, budgets, year, month, asOf),
    }),
    [transactions, budgets, reference, year, month, asOf, limits, debts],
  );

  const { view, lines, bills, suggestions } = m;
  const previous = suggestions.previous;
  const a = view.assessment;
  /*
   * The Planner's open plans this month's budget will have to carry
   * (`plannedForBudget`, the same figure Insights and the Dashboard read).
   * A month that is over has none: what was paid is in its spending.
   */
  const planned = useMemo(
    () =>
      view.phase === "past"
        ? null
        : plannedForBudget(
            (reference.plans ?? []).map((p) => viewOf(p, { transactions, accounts: [], asOf })),
            year,
            month,
            reference,
            asOf,
          ),
    [view.phase, reference, transactions, year, month, asOf],
  );
  /*
   * Open plans with no date yet: in no month's figure until they have one,
   * named under the plans so they are not forgotten (owner, 27 October 2026:
   * "be accurate because some with no date").
   */
  const undated = useMemo(
    () =>
      view.phase === "past"
        ? []
        : (reference.plans ?? [])
            .filter((p) => p.status === "open" && p.due === NO_DATE)
            .map((p) => viewOf(p, { transactions, accounts: [], asOf }))
            .filter((v) => v.left > 0),
    [view.phase, reference.plans, transactions, asOf],
  );
  /** The month's plans still to pay, by kind, for the limits (`CategoryRow`). */
  const plannedByKind = useMemo(() => {
    const out = new Map<string, Centavos>();
    for (const v of planned?.spendingViews ?? []) {
      const kind = v.plan.item.trim();
      if (kind) out.set(kind, (out.get(kind) ?? 0) + v.left);
    }
    return out;
  }, [planned]);
  /*
   * The budget moved by the money that came in (owner, 12 October 2026):
   * only for the month that is running, where safe to spend is known.
   */
  const incomeView = useMemo(() => {
    if (year !== getYear(asOf) || month !== getMonth(asOf)) return null;
    const brief = monthBrief({ transactions, reference, budgets, debts, year, month, asOf });
    return incomeBudget({ transactions, reference, plan: y.plan, year, month, safe: brief.safe ? brief.safe.safe : null, spendable: brief.safe ? spendable(brief.safe) : null, plans: brief.safe?.reservedPlans, spent: a.spending.spent, asOf });
  }, [transactions, reference, budgets, debts, year, month, asOf, y.plan, a.spending.spent]);
  /*
   * The month's allocations: for the month that is running, the same figures
   * safe to spend holds (plans inside counted once); any other month, against
   * the ledger as it stands (docs/17-ALLOCATIONS.md).
   */
  const allocations = useMemo(() => {
    const ym = `${year}-${String(month).padStart(2, "0")}`;
    if (year === getYear(asOf) && month === getMonth(asOf) && (reference.allocations ?? []).length > 0) {
      const held = monthBrief({ transactions, reference, budgets, debts, year, month, asOf }).safe?.allocations;
      if (held) return held;
    }
    return monthAllocations(reference.allocations, transactions, ym, asOf);
  }, [transactions, reference, budgets, debts, year, month, asOf]);
  /*
   * Safe to spend and what can be saved, the Dashboard's figures with what
   * each one is, for the month that is running (owner, 21 December 2026:
   * "add it to insights and maybe Budgeting too and also add more details").
   * Beside them, what the spending budget allows a day, so the two are read
   * together.
   */
  const safeView = useMemo(() => {
    if (year !== getYear(asOf) || month !== getMonth(asOf)) return null;
    const brief = monthBrief({ transactions, reference, budgets, debts, year, month, asOf });
    const safe = brief.safe;
    if (!safe) return null;
    const aside = setAsideFor({ transactions, asOf, stopped, debts, spendingTypes: reference.spendingTypes }, safe);
    return { safe, summary: safeSummary(safe, monthNeeds(brief), aside, monthLabel(month), formatMoney) };
  }, [transactions, reference, budgets, debts, year, month, asOf, stopped]);
  /** What the month has spent on a kind and what it usually takes, for the form that sets money aside for it. */
  const aboutKind = useCallback((kind: string) => kindLine(transactions, year, month, kind, limits, debts), [transactions, year, month, limits, debts]);
  const saveFromIncome = (value: { spending: Centavos; billsSubs: Centavos }, reason: string): boolean =>
    commitAsking(saveTracks(y.plan, year, month, value, "month", asOf, now(), reason), `Saved. ${name}'s budget now has ${formatMoney(value.spending)} for spending and ${formatMoney(value.billsSubs)} for bills and subscriptions, and the reason is kept with it.`);
  const name = monthLabel(month);
  const noPlan = a.combined.budget === 0;
  const pace = view.phase === "current" ? view.elapsed : undefined;
  const spentByKind = lines.reduce((s, l) => s + l.spent, 0);
  const limitsTotal = [...limits.values()].reduce((s, v) => s + v, 0);
  const limitsOpen = lock.state !== "closed";
  /*
   * A closed month's limit is still corrected, with a reason, as its budget
   * is (rules B5 and B7). Every limit control was hidden once a month
   * closed (7 October 2026 limits audit).
   */
  const limitsClosed = lock.state === "closed";
  /*
   * The kinds shown: the top eight, and every kind with a limit wherever it
   * ranks. A limit set on a kind with nothing spent yet sorted last and
   * vanished behind "Show all" the moment it was saved, and one over its
   * limit could sit there unseen (7 October 2026 limits audit).
   */
  const kept = (l: (typeof lines)[number]): boolean => l.limit !== null || l.name === limitFor;
  /*
   * Two stacks side by side end on one line (`evenColumns.ts`): where the
   * month's cards on the left are taller, more kinds are shown on the right
   * before anything is left empty. It stood 500px empty under eight kinds
   * with five more behind a button (23 December 2026 sweep).
   */
  const sideBySide = useMediaQuery("(min-width: 1280px)");
  const page = useRef<HTMLDivElement>(null);
  const fits = useEvenColumns(page);
  const fill = sideBySide && !allCategories;
  const shown = allCategories || fill ? lines : lines.filter((l, i) => i < TOP_CATEGORIES || kept(l));
  const more = allCategories
    ? lines.length > (sideBySide ? LEAST_CATEGORIES : TOP_CATEGORIES)
    : fill
      ? (fits["kinds"] ?? 0) < lines.length
      : lines.length > TOP_CATEGORIES;
  const overLimit = lines.filter((l) => l.limit !== null && l.spent > l.limit);

  const unnamedBills = view.phase === "future" ? 0 : a.billsSubs.spent - bills.paid;

  const usual = suggestions.usualIncome;
  const unusualIncome =
    usual !== null && usual > 0 && view.revenue >= usual * 3 && view.revenue - usual >= 5_000_000;

  const planSpending = y.plan.spending.reduce((s, v) => s + v, 0);
  const planBills = y.plan.billsSubs.reduce((s, v) => s + v, 0);

  // Bills and subscriptions are budgeted by their own track: a limit on "Subscriptions" counted nothing, ever.
  const addable = reference.spendingTypes
    .map((s) => s.name)
    .filter((n) => n.trim() && limitable(n) && !shown.some((l) => l.name === n));

  const pick = (nextYear: number, nextMonth: number): void => {
    setYear(nextYear);
    setMonth(nextMonth);
    setNote(null);
    setLimitNote(null);
    setLimitFor(null);
  };

  // Asked for a month while this screen is already up: from the chat, over it.
  const openedAt = useRef(openAt?.at);
  useEffect(() => {
    if (!openAt || openAt.at === openedAt.current) return;
    openedAt.current = openAt.at;
    setYear(Number(openAt.month.slice(0, 4)));
    setMonth(Number(openAt.month.slice(5, 7)));
    setNote(null);
    setLimitNote(null);
    setLimitFor(null);
  }, [openAt]);

  // The card opens its figures when asked from elsewhere on the screen; it puts the cursor in the first one itself.
  const [plannerOpenAt, setPlannerOpenAt] = useState(0);
  const focusPlanner = (): void => {
    const el = plannerRef.current;
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "start" });
    setPlannerOpenAt(Date.now());
  };

  /**
   * Write what a save produced, or say why it was refused.
   *
   * Every change goes to the trail as its own sentence, and months a save
   * reached but left alone because they are over are named, never skipped
   * in silence (budgetLock B6).
   */
  const commit = (outcome: SaveOutcome, done: string, show: (n: Note) => void): boolean => {
    if (outcome.refused) {
      show({ text: outcome.refused, over: true });
      return false;
    }
    const left =
      outcome.skipped.length > 0
        ? ` ${spanOf(outcome.skipped)} ${outcome.skipped.length === 1 ? "is" : "are"} already over and ${
            outcome.skipped.length === 1 ? "was" : "were"
          } left as planned.`
        : "";
    if (outcome.written.length === 0) {
      show({ text: `Nothing changed: those are already the figures.${left}`, over: false });
      return true;
    }
    onReplaceYear(
      year,
      outcome.plan,
      outcome.revisions.map((r, i) => revisionSummary(year, outcome.written[i] ?? month, r)),
    );
    show({ text: `${done}${left}`, over: false });
    return true;
  };

  const now = (): string => new Date().toISOString();

  /**
   * Whether what a save took off is in the Bin after it, said only when it
   * is: a month that is over keeps what it was planned with, and a limit on
   * a kind no longer on the list has nothing to come back to.
   */
  const inTheBin = (outcome: SaveOutcome, at: string): boolean =>
    !outcome.refused && removedBudgets({ ...budgets, [String(year)]: outcome.plan }, { reference, asOf }, transactions).some((c) => c.at === at);

  /*
   * A raise made when the month's budget is nearly or already spent is asked
   * about first, and said once kept (`budgetRaise.ts`; owner, 21 December
   * 2026: "should know if I am cheating budget ... But be careful because
   * sometimes i really need to adjust"). Asked, never refused: the owner
   * decides, and lowering a budget is never asked about.
   */
  const commitAsking = (outcome: SaveOutcome, done: string): boolean => {
    if (outcome.refused || outcome.written.length === 0) return commit(outcome, done, setNote);
    const added = raisesFromSave({ before: y.plan, after: outcome.plan, year, month, transactions });
    if (added.length === 0) return commit(outcome, done, setNote);
    // What the wallets can still pay, so a raise is weighed on the money and not on what came in.
    const q = raiseQuestion(added[0]!, month, formatMoney, incomeView ? Math.max(0, incomeView.most - incomeView.spent) : null);
    void confirmPage({ title: q.title, body: q.body, confirmLabel: "Raise it", cancelLabel: q.keep, tone: "normal" }).then((ok) => {
      if (ok) commit(outcome, `${done} ${raiseWords(added, month, formatMoney).join(" ")}`, setNote);
      else setNote({ text: `Nothing changed. ${name} keeps the budget it had.`, over: false });
    });
    return true;
  };

  // One tap saved a whole month's budget; it asks first (owner, 8 December 2026: "add validation, like I accidentally click it").
  const usePrevious = async (): Promise<void> => {
    if (!previous) return;
    const ok = await confirmPage({
      title: `Use ${previousName}'s budget for ${name} ${year}?`,
      body: `${formatMoney(previous.spending)} for spending and ${formatMoney(previous.billsSubs)} for bills and subscriptions, ${formatMoney(previous.spending + previous.billsSubs)} in all. Undo the last change takes it off again.`,
      confirmLabel: "Use it",
      tone: "normal",
    });
    if (!ok) return;
    commit(
      saveTracks(y.plan, year, month, { spending: previous.spending, billsSubs: previous.billsSubs }, "month", asOf, now()),
      `Saved. ${name} uses the same budget as ${monthLabel(previous.month)}.`,
      setNote,
    );
  };

  const savePlan = (
    value: { spending: Centavos; billsSubs: Centavos },
    scope: PlanScope,
    reason: string,
  ): boolean => {
    const total = formatMoney(value.spending + value.billsSubs);
    const at = now();
    const outcome = saveTracks(y.plan, year, month, value, scope, asOf, at, reason);
    const done =
      lock.state === "closed"
        ? `Edited. ${name} ${year} is now ${total}, and the reason is kept with it.`
        : scope === "month"
          ? `Saved. ${name} is set to ${total}.`
          : scope === "rest"
            ? `Saved. ${name} through December are set to ${total} each.`
            : `Saved. Every month of ${year} still ahead is set to ${total}.`;
    return commitAsking(outcome, value.spending + value.billsSubs <= 0 && inTheBin(outcome, at) ? `${done} The budget it had is in the bin.` : done);
  };

  /**
   * A month ahead set to its usual month, from the forecast. The month may be
   * in next year, so its own year's plan is the one written.
   */
  const useOutlook = (o: MonthOutlook): Note => {
    const outcome = saveTracks(
      budgetForYear(budgets, o.year),
      o.year,
      o.month,
      { spending: o.spending, billsSubs: o.billsSubs },
      "month",
      asOf,
      now(),
    );
    if (outcome.refused) return { text: outcome.refused, over: true };
    if (outcome.written.length === 0) return { text: "Nothing changed: those are already the figures.", over: false };
    onReplaceYear(
      o.year,
      outcome.plan,
      outcome.revisions.map((r, i) => revisionSummary(o.year, outcome.written[i] ?? o.month, r)),
    );
    return {
      text: `Saved. ${o.name} is set to ${formatMoney(o.total)}: ${formatMoney(o.spending)} for spending and ${formatMoney(o.billsSubs)} for bills and subscriptions.`,
      over: false,
    };
  };

  const undo = (): void => {
    const outcome = undoLast(y.plan, year, month, asOf, now());
    // Every month the change was undone in, and any that kept it, by name.
    const names = (ms: readonly number[]): string => listWords(ms.map((m) => monthLabel(m)));
    const kept = outcome.skipped.length > 0 ? ` ${names(outcome.skipped)} ${outcome.skipped.length === 1 ? "keeps" : "keep"} it: ${outcome.skipped.length === 1 ? "that month is" : "those months are"} over or changed again since.` : "";
    commit(
      outcome,
      outcome.written.length > 1 ? `Undone in ${names(outcome.written)}.${kept}` : `Undone. ${name} is back to what it was before the last change.${kept}`,
      setNote,
    );
  };

  const saveLimitFor = (kind: string, value: Centavos, scope: PlanScope, reason = ""): void => {
    const months =
      scope === "month" ? `in ${name}` : scope === "rest" ? `from ${name} to December` : `in every month of ${year} still ahead`;
    const at = now();
    const outcome = saveLimit(y.plan, year, month, kind, value, scope, asOf, at, reason);
    const ok = commit(
      outcome,
      reason
        ? value > 0
          ? `Edited. ${kind} is limited to ${formatMoney(value)} in ${name}, and the reason is kept with it.`
          : `Edited. The ${kind} limit is removed from ${name}, and the reason is kept with it.`
        : value > 0
          ? `Saved. ${kind} is limited to ${formatMoney(value)} a month ${months}.`
          : `Removed the limit on ${kind} ${months}.${inTheBin(outcome, at) ? " It is in the bin, where you can restore it." : ""}`,
      setLimitNote,
    );
    if (ok) setLimitFor(null);
  };

  const previousName = previous
    ? previous.year === year
      ? monthLabel(previous.month)
      : `last ${monthLabel(previous.month)}`
    : "";

  const lastChange = history[0];

  useReportScreen(
    () => ({
      screen: "Budget",
      lines: [
        `Looking at ${name} ${year}: ${
          view.phase === "current" ? `${view.daysLeft} days left` : view.phase === "past" ? "the month is over" : "not started"
        }. Its budget is ${
          lock.state === "open" ? "open to changes" : lock.state === "grace" ? `in its grace days, changeable until ${lock.editableUntil ?? "soon"}` : "closed"
        }.`,
        a.combined.budget === 0
          ? `No budget set for ${name} ${year}. Spent ${formatMoney(a.combined.spent)}.`
          : `Budget ${formatMoney(a.combined.budget)}: spending ${formatMoney(a.spending.spent)} of ${formatMoney(a.spending.budget)}, bills and subscriptions ${formatMoney(a.billsSubs.spent)} of ${formatMoney(a.billsSubs.budget)}.`,
        previous ? `${monthLabel(previous.month)} ${previous.year} was budgeted at ${formatMoney(previous.spending + previous.billsSubs)}; the planner can copy it in one tap.` : "",
        lines.length > 0
          ? `Spending by kind: ${lines
              // The top six, and every kind with a limit: a limit ranked seventh was never mentioned.
              .filter((l, i) => i < 6 || l.limit !== null)
              .map((l) => `${l.name} ${formatMoney(l.spent)}${l.limit !== null ? ` of a ${formatMoney(l.limit)} limit, ${l.spent > l.limit ? `${formatMoney(l.spent - l.limit)} over` : `${formatMoney(l.limit - l.spent)} left`}` : ""}`)
              .join(", ")}.`
          : "",
        bills.bills.length > 0 ? `Bills: ${bills.bills.map((b) => `${b.item} ${formatMoney(b.amount)} ${b.state}`).join(", ")}.` : "",
        lastChange ? `Last budget change: ${describeRevision(lastChange)}.` : "",
      ],
    }),
    [name, year, view, lock, a, previous, lines, bills, lastChange],
  );

  return (
    <div className="fms-budgetpage" ref={page}>
      {pageDialog}
      <div className="fms-budgetpicker">
        <PeriodPicker
          year={year}
          month={month}
          years={years}
          onChange={pick}
          active={active}
          today={{ year: asOfYear, month: asOfMonth }}
        />
      </div>

      {/*
        Two columns on a computer, each a stack that ends on the same line:
        the month, what is set aside and the bills on the left; setting the
        budget, your money and where it went on the right. As rows shared
        across both columns, the right one stopped a screen above the left
        (owner, 21 December 2026, on a computer: "I hate gaps"). On a phone
        and a tablet the wrappers step aside and the cards keep their order
        (styles/layout.css, .fms-budgetmain).
      */}
      <div className="fms-budgetmain" data-column={sideBySide ? "" : undefined}>
        {/* ── The month ────────────────────────────────────────────────────── */}
        <div className="fms-budgettop">
          <Card
            land="month"
            title={`${name} ${year}`}
            subtitle={
              view.phase === "current"
                ? `${view.daysLeft} ${view.daysLeft === 1 ? "day" : "days"} left in the month`
                : view.phase === "future"
                  ? "Not started yet"
                  : lock.state === "grace"
                    ? `Ended. Its budget can change until ${shortDay(lock.editableUntil)}`
                    : "The month is over and its budget is closed"
            }
            action={
              <span className="fms-marks">
                {marks.corrected && <StatusPill status="warn">Corrected</StatusPill>}
                {marks.late && !marks.corrected && <StatusPill status="info">Set late</StatusPill>}
                <StatusPill status={statusOf(a.combined)}>{statusWord(a.combined, view.phase)}</StatusPill>
              </span>
            }
          >
            {noPlan ? (
              <div className="fms-budgetempty">
                <p className="t-body" style={{ margin: 0, color: "var(--ink-2)" }}>
                  {lock.state === "closed"
                    ? `No budget was set for ${name} ${year}, and the month is closed.`
                    : `No budget for ${name} ${year} yet.`}{" "}
                  {a.combined.spent > 0
                    ? `${formatMoney(a.combined.spent)} went out with nothing to measure it against.`
                    : lock.state === "closed"
                      ? ""
                      : "Set one and this shows what is left, and what that is a day."}
                </p>
                {lock.state === "closed" ? (
                  <Button onClick={focusPlanner}>Edit it, with a reason</Button>
                ) : previous ? (
                  <Button variant="primary" onClick={() => void usePrevious()}>
                    Use {previousName}'s budget, {formatMoney(previous.spending + previous.billsSubs)}
                  </Button>
                ) : (
                  <Button variant="primary" onClick={focusPlanner}>
                    Set the budget
                  </Button>
                )}
              </div>
            ) : (
              <div className="fms-budgethero">
                <div className="fms-budgethero-figure">
                  <span className="t-label" style={{ color: "var(--ink-2)" }}>
                    {a.combined.remaining < 0
                      ? "Over the budget by"
                      : view.phase === "past"
                        ? "Left unspent"
                        : "Left of the budget"}
                  </span>
                  <Money
                    value={Math.abs(a.combined.remaining)}
                    size="xl"
                    tone={a.combined.remaining < 0 ? "var(--over)" : undefined}
                  />
                  <span className="t-caption" style={{ color: "var(--ink-3)" }}>
                    {formatMoney(a.combined.spent)} spent of {formatMoney(a.combined.budget)}
                  </span>
                  {/* The headline is the whole plan, bills included; the day's figure is the spending part's (6 October 2026 audit). */}
                  {view.phase !== "past" && view.perDay > 0 && a.spending.remaining > 0 && (
                    <span className="t-caption fms-budgethero-day">
                      <strong>{formatMoney(view.perDay)}</strong> a day for spending until the month ends
                    </span>
                  )}
                </div>
                <div className="fms-budgettracks">
                  {TRACKS.map((t) => (
                    <TrackRow key={t.id} label={t.label} track={a[t.id]} pace={pace} />
                  ))}
                </div>
              </div>
            )}

            {/* The change only; why it was made is in Changes to the budget below (owner, 27 October 2026: "fix ui more cleaner"). */}
            {lastChange && !noPlan && (
              <p className="t-micro fms-budgetnote">
                Last changed {changedAt(lastChange.at)}: {describeRevision({ ...lastChange, reason: undefined }).replace(/^Changed from /, "from ")}
              </p>
            )}

            {/* Always there, so the Planner is found from the Budget even in a month with nothing planned yet. */}
            {planned && (
              <PlannedInMonth planned={planned} undated={undated} name={name} noPlan={noPlan} spendingLeft={a.spending.remaining} billsLeft={a.billsSubs.remaining} room={incomeView ? incomeView.room : null} asOf={asOf} onOpenPlanner={onOpenPlanner} />
            )}

            {/*
              The bell's test, on the spending track, from day 7: "October ends
              near PHP 43,661.02" came from a repair and the bills read as a
              daily rate, beside wallets that held PHP 1,991.46, and it showed
              from the 1st (19 October 2026 audit).
            */}
            {(() => {
              if (view.phase !== "current" || a.spending.budget <= 0 || a.spending.remaining < 0 || view.daysLeft <= 0) return null;
              const day = Math.round(view.elapsed * daysInMonth(year, month));
              if (day < PACE_FROM_DAY) return null;
              const soFar = Math.floor(a.spending.spent / day);
              if (soFar <= view.perDay) return null;
              return (
                <div style={{ marginTop: "var(--space-4)" }}>
                  <Alert status="warn" title="Spending faster than the budget allows">
                    {formatMoney(soFar)} a day so far. Spend {formatMoney(view.perDay)} a day or less for the {view.daysLeft}{" "}
                    {view.daysLeft === 1 ? "day" : "days"} left to stay within the spending budget.
                  </Alert>
                </div>
              );
            })()}

            <div className="fms-budgetincome">
              <Stat label="Came in" hint="Income">
                <Money value={view.revenue} size="m" tone="var(--flow-revenue-text)" />
              </Stat>
              <Stat label="Went out" hint="All the budget counts">
                <Money value={a.combined.spent} size="m" tone="var(--flow-spending-text)" />
              </Stat>
              <Stat
                label="Kept"
                hint={view.keptRate === null ? "No income this month" : view.keptRate < 0 ? `${pct(-view.keptRate)} more went out than came in` : `${pct(view.keptRate)} of what came in`}
              >
                <Money value={view.kept} size="m" signed />
              </Stat>
              {view.planShareOfIncome !== null && (
                <Stat
                  label="Budget against income"
                  hint={
                    view.planShareOfIncome > 1
                      ? "The budget is more than what came in"
                      : "Of income, budgeted"
                  }
                >
                  <span className="t-num-m" style={{ color: "var(--ink)" }}>
                    {pct(view.planShareOfIncome)}
                  </span>
                </Stat>
              )}
            </div>

            {unusualIncome && usual !== null && (
              <p className="t-caption fms-budgetnote">
                {formatMoney(view.revenue)} came in, against a usual month of {formatMoney(usual)}. If
                some of it was money you already had, add it as a starting balance instead, so it
                stops counting as income here and on the Dashboard.
              </p>
            )}
          </Card>
        {/* Safe to spend, in short: the Dashboard's figures, said in full, in the month's own cell. */}
        {safeView && (
          <Card land="safe" title="Safe to spend, in short" subtitle="What the wallets allow, after everything due, and what you can save without going under a usual day.">
            <SafeSummaryView summary={safeView.summary} />
            {safeView.safe.budgetLeft !== null && (
              <p className="t-caption" style={{ color: safeView.safe.limitedBy === "budget" || (safeView.safe.budgetPerDay ?? 0) === 0 ? "var(--ink)" : "var(--ink-3)", margin: 0 }}>
                {budgetLimitWords(safeView.safe, formatMoney)}
              </p>
            )}
          </Card>
        )}
        </div>

        {/* ── The detail ─────────────────────────────────────────────────── */}
        {onAllocation && (
          <div className="fms-budgetcell fms-budgetcell--alloc">
              <AllocationsCard
                month={allocations}
                lines={reference.allocations ?? []}
                reference={reference}
                spendingBudget={a.spending.budget}
                balanceOf={balanceOf ?? (() => 0)}
                asOf={asOf}
                transactions={transactions}
                safe={safeView?.safe.safe}
                aboutKind={aboutKind}
                onChange={onAllocation}
                startNew={allocationFocus}
                onStartedDone={onAllocationFocusDone}
                onOpenBin={onOpenBin}
              />
          </div>
        )}
        <div className="fms-budgetcell fms-budgetcell--bills">
          <Card
            land="bills"
            title="Bills and subscriptions"
            subtitle={
              a.billsSubs.budget > 0
                ? `${formatMoney(a.billsSubs.spent)} of the ${formatMoney(a.billsSubs.budget)} budgeted`
                : `${formatMoney(a.billsSubs.spent)} so far, with nothing budgeted`
            }
            action={
              bills.bills.length > 0 ? (
                <span className="t-micro fms-badge fms-badge--count">
                  {bills.bills.filter((b) => b.state === "paid").length} of {bills.bills.length} paid
                </span>
              ) : undefined
            }
          >
            {bills.bills.length === 0 ? (
              <EmptyState
                message={
                  bills.neverPaid.length > 0
                    ? "No bill has been paid in the two months before, so there is nothing to expect yet."
                    : "No bills or subscriptions yet. Add them in Settings, under Categories."
                }
              />
            ) : (
              <>
                <ul className="fms-budgetbills" data-air>
                  {bills.bills.map((b) => (
                    <BillRow
                      key={b.item}
                      bill={b}
                      month={name}
                      onRecord={onRecordBill ? () => onRecordBill(b) : undefined}
                    />
                  ))}
                </ul>
                <div className="t-caption fms-budgetfoot">
                  <span>
                    Paid <Money value={bills.paid} size="s" />
                  </span>
                  {view.phase !== "past" && (
                    <span>
                      Still expected <Money value={bills.stillExpected} size="s" tone="var(--ink-2)" />
                    </span>
                  )}
                  <span>
                    {name} <Money value={bills.total} size="s" />
                  </span>
                </div>
              </>
            )}
            {unnamedBills > 0 && (
              <p className="t-caption fms-budgetnote">
                Another {formatMoney(unnamedBills)} was filed under Bills or Subscriptions with no item, so
                it counts toward the track without a name here.
              </p>
            )}
            {bills.neverPaid.length > 0 && (
              <p className="t-caption fms-budgetnote">
                Never paid, so not expected: {bills.neverPaid.join(", ")}.
              </p>
            )}
          </Card>
        </div>
      </div>

      <div className="fms-budgetside" data-column={sideBySide ? "" : undefined}>
        {/* ── Setting the budget: a desk task ──────────────────────────────── */}
        {/* On a phone too: setting this month's budget is not a desk task. */}
        {
          <aside ref={plannerRef} className="fms-budgetrail" aria-label={`Set the budget for ${name}`}>
            <Planner
              key={`${year}-${month}-${suggestions.current.spending}-${suggestions.current.billsSubs}`}
              year={year}
              month={month}
              suggestions={suggestions}
              limitsTotal={limitsTotal}
              lock={lock}
              history={history}
              note={note}
              onSave={savePlan}
              onUndo={undo}
              spent={{ spending: a.spending.spent, billsSubs: a.billsSubs.spent }}
              most={incomeView ? incomeView.most : null}
              planned={planned}
              openAt={plannerOpenAt}
              earlierAhead={year > asOfYear || (year === asOfYear && month > asOfMonth)}
            />
            {incomeView && lock.state !== "closed" && (incomeView.budget > 0 || incomeView.cameIn > 0) && (
              <IncomeSplitCard key={`${year}-${month}-${incomeView.cameIn}-${incomeView.budget}`} view={incomeView} monthName={name} onSave={saveFromIncome} />
            )}
          </aside>
        }
        <div className="fms-budgetcell fms-budgetcell--cats">
          <Card
            land="where"
            title="Where it went"
            subtitle={
              spentByKind > 0
                ? `${formatMoney(spentByKind)} across ${lines.filter((l) => l.spent > 0).length} kinds of spending`
                : `Spending in ${name}, by kind`
            }
          >
            {limits.size > 0 ? (
                <div className="fms-limitsum">
                  <div className="fms-planner-sumrow">
                    <span className="t-label" style={{ color: "var(--ink-2)" }}>
                      Limits on {limits.size} {limits.size === 1 ? "kind" : "kinds"}
                    </span>
                    <span className="t-caption" style={{ color: "var(--ink-2)" }}>
                      <Money value={limitsTotal} size="s" />
                      {a.spending.budget > 0 && (
                        <>
                          {" "}
                          of <Money value={a.spending.budget} size="s" tone="var(--ink-3)" />
                        </>
                      )}
                    </span>
                  </div>
                  {a.spending.budget > 0 && <ProgressBar value={limitsTotal} max={a.spending.budget} height={6} />}
                  {overLimit.length > 0 && (
                    <p className="t-caption fms-note-over" role="status">
                      {listWords(overLimit.map((l) => `${l.name} is ${formatMoney(l.spent - (l.limit ?? 0))} over its limit`))}.
                    </p>
                  )}
                  <p className="t-caption fms-planner-note">
                    {a.spending.budget === 0
                      ? "No spending budget for the month yet, so the limits stand on their own."
                      : limitsTotal > a.spending.budget
                        ? `The limits add up to ${formatMoney(limitsTotal - a.spending.budget)} more than the spending budget.`
                        : `${formatMoney(a.spending.budget - limitsTotal)} of the spending budget is for everything without a limit.`}
                    {limitsClosed ? ` ${name} is closed: a limit can still be edited, with a reason, which is kept with it.` : ""}
                  </p>
                </div>
              ) : lock.state !== "closed" ? (
                <p className="t-caption fms-planner-note fms-limitintro">Limits sit inside the spending budget.</p>
              ) : null}

            {limitNote && (
              <p
                className={limitNote.over ? "t-caption fms-note-over" : "t-caption"}
                role="status"
                style={{ margin: "0 0 var(--space-3)", ...(limitNote.over ? {} : { color: "var(--ink-2)" }) }}
              >
                {limitNote.text}
              </p>
            )}

            {lines.length === 0 ? (
              <EmptyState
                message={view.phase === "future" ? `${name} has not started.` : `Nothing spent in ${name}.`}
              />
            ) : (
              <>
                <ol className="fms-budgetcats" data-air data-fit={fill ? LEAST_CATEGORIES : undefined} data-fit-name={fill ? "kinds" : undefined}>
                  {shown.map((l) => (
                    <CategoryRow
                      key={l.name}
                      line={l}
                      keep={kept(l)}
                      planned={plannedByKind.get(l.name) ?? 0}
                      onShow={onShowRows}
                      onLimit={
                        limitable(l.name) && (limitsOpen || (limitsClosed && l.limit !== null))
                          ? () => setLimitFor(limitFor === l.name ? null : l.name)
                          : undefined
                      }
                      limitWord={limitsClosed ? "Edit limit, with a reason" : undefined}
                      editor={
                        limitFor === l.name && (limitsOpen || limitsClosed) ? (
                          <LimitEditor
                            kind={l.name}
                            year={year}
                            month={month}
                            onlyThisMonth={lock.state !== "open"}
                            earlierAhead={year > asOfYear || (year === asOfYear && month > asOfMonth)}
                            reasonNeeded={limitsClosed}
                            current={l.limit}
                            months={stored?.categories?.[l.name] ?? []}
                            usual={l.usual}
                            onSave={(value, scope, reason) => saveLimitFor(l.name, value, scope, reason)}
                            onCancel={() => setLimitFor(null)}
                          />
                        ) : null
                      }
                    />
                  ))}
                </ol>
                {more && (
                  <div style={{ marginTop: "var(--space-4)" }}>
                    <Button size="sm" onClick={() => setAllCategories((x) => !x)}>
                      {!allCategories ? `Show all ${lines.length}` : sideBySide ? "Show fewer" : `Show the top ${TOP_CATEGORIES}`}
                    </Button>
                  </div>
                )}
              </>
            )}

            {limitsOpen && addable.length > 0 && (
              <div className="fms-limitadd">
                <span className="t-caption" style={{ color: "var(--ink-3)" }}>
                  Limit another kind
                </span>
                <span className="fms-grow">
                  <Select
                    value=""
                    onChange={(v) => setLimitFor(v)}
                    options={addable}
                    placeholder="Pick a kind of spending"
                  />
                </span>
              </div>
            )}

            {limitsOpen && limitFor !== null && !lines.some((l) => l.name === limitFor) && (
              <LimitEditor
                kind={limitFor}
                year={year}
                month={month}
                onlyThisMonth={lock.state !== "open"}
                earlierAhead={year > asOfYear || (year === asOfYear && month > asOfMonth)}
                reasonNeeded={false}
                current={null}
                months={stored?.categories?.[limitFor] ?? []}
                usual={null}
                onSave={(value, scope) => saveLimitFor(limitFor, value, scope)}
                onCancel={() => setLimitFor(null)}
              />
            )}
          </Card>
        </div>
      </div>

      {/* ── The year ─────────────────────────────────────────────────────── */}
      <div className="fms-budgetrest">
        {/* The whole year, on a phone too. */}
        {
          <>
            <Card
              title={`Budget for ${year}`}
              subtitle={
                // With no budget anywhere in the year, nothing is "over": it said "₱X over" in red with nothing set (21 December 2026).
                y.totals.budget <= 0
                  ? `No budget set for ${year} yet, ${formatMoney(y.totals.spent)} spent`
                  : `Budgeted ${formatMoney(y.totals.budget)}, spent ${formatMoney(y.totals.spent)}, ${
                      y.totals.remaining >= 0 ? `${formatMoney(y.totals.remaining)} left` : `${formatMoney(-y.totals.remaining)} over`
                    }`
              }
              action={
                <Button size="sm" onClick={focusPlanner}>
                  {lock.state === "closed" ? `Look at ${name}` : `Change ${name}`}
                </Button>
              }
              padded={false}
            >
              <div className="fms-rtable-wrap">
                <table className="fms-rtable">
                  <thead>
                    <tr>
                      <th className="t-th">Month</th>
                      {TRACKS.map((t) => (
                        <th key={t.id} className="t-th fms-rnum">
                          {t.label}
                        </th>
                      ))}
                      <th className="t-th fms-rnum">Spent</th>
                      <th className="t-th fms-rnum">Left</th>
                      <th className="t-th">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {y.rows.map((r, i) => (
                      <tr key={r.month} className={r.month === month ? "fms-budgetplan-on" : undefined}>
                        <td className="t-body-strong fms-rhead">
                          <button
                            type="button"
                            className="fms-monthlink"
                            aria-pressed={r.month === month}
                            onClick={() => pick(year, r.month)}
                          >
                            {r.monthName}
                          </button>
                        </td>
                        {TRACKS.map((t) => {
                          const value = y.plan[t.id][i] ?? 0;
                          return (
                            <td key={t.id} className="fms-rnum" data-label={t.label}>
                              <Money value={value} size="s" tone={value === 0 ? "var(--ink-3)" : undefined} />
                            </td>
                          );
                        })}
                        <td className="fms-rnum" data-label="Spent">
                          <Money value={r.spent} size="s" tone={r.spent === 0 ? "var(--ink-3)" : undefined} />
                        </td>
                        <td className="fms-rnum" data-label="Left">
                          {r.budget === 0 ? (
                            <span className="t-caption" style={{ color: "var(--ink-3)" }}>
                              No budget
                            </span>
                          ) : (
                            <Money value={r.remaining} size="s" />
                          )}
                        </td>
                        <td data-label="Status">
                          <RowStatus
                            row={r}
                            phase={phaseOf(year, r.month, asOf)}
                            closed={monthLock(year, r.month, asOf).state === "closed"}
                            corrected={monthMarks(stored, r.month).corrected}
                          />
                        </td>
                      </tr>
                    ))}
                    <tr className="fms-rtotal">
                      <td className="t-body-strong fms-rhead">Total</td>
                      <td className="fms-rnum" data-label="Spending">
                        <Money value={planSpending} />
                      </td>
                      <td className="fms-rnum" data-label="Bills & subs">
                        <Money value={planBills} />
                      </td>
                      <td className="fms-rnum" data-label="Spent">
                        <Money value={y.totals.spent} />
                      </td>
                      <td className="fms-rnum" data-label="Left">
                        {y.totals.budget <= 0 ? (
                          <span className="t-caption" style={{ color: "var(--ink-3)" }}>
                            No budget
                          </span>
                        ) : (
                          <Money value={y.totals.remaining} />
                        )}
                      </td>
                      {/* Labelled, though empty: on a phone an unlabelled cell is the row's action and took the Total line's right half. */}
                      <td data-label="" />
                    </tr>
                  </tbody>
                </table>
              </div>
            </Card>

            {year >= asOfYear && (
              <Outlook
                transactions={transactions}
                budgets={budgets}
                asOf={asOf}
                debts={debts}
                stopped={stopped}
                ai={ai}
                onUse={useOutlook}
              />
            )}

            {monthsSoFar > 0 && (
              <>
                <div className="fms-budgetcharts">
                  <Card title="Budget against spending" subtitle="Red where a month went over">
                    <BarChart
                      labels={MONTH_NAMES.slice(0, monthsSoFar).map((n) => n.slice(0, 3))}
                      budget={y.rows.slice(0, monthsSoFar).map((r) => r.budget)}
                      actual={y.rows.slice(0, monthsSoFar).map((r) => r.spent)}
                    />
                  </Card>

                </div>

                <Card
                  title="Net cash flow"
                  subtitle="What came in against what went out, and how much was kept"
                  padded={false}
                >
                  <div className="fms-rtable-wrap">
                    <table className="fms-rtable">
                      <thead>
                        <tr>
                          <th className="t-th">Month</th>
                          <th className="t-th fms-rnum">Revenue</th>
                          <th className="t-th fms-rnum">Expense</th>
                          <th className="t-th fms-rnum">Transfers</th>
                          <th className="t-th fms-rnum">Net</th>
                          <th className="t-th fms-rnum">Kept</th>
                        </tr>
                      </thead>
                      <tbody>
                        {y.flow.slice(0, monthsSoFar).map((r) => (
                          <tr key={r.month}>
                            <td className="t-body fms-rhead">{monthLabel(r.month)}</td>
                            <td className="fms-rnum" data-label="Revenue">
                              <Money value={r.revenue} size="s" tone="var(--flow-revenue-text)" />
                            </td>
                            <td className="fms-rnum" data-label="Expense">
                              <Money value={r.expense} size="s" tone="var(--flow-spending-text)" />
                            </td>
                            <td className="fms-rnum" data-label="Transfers">
                              <Money value={r.transfer} size="s" tone="var(--ink-3)" />
                            </td>
                            <td className="fms-rnum" data-label="Net">
                              <Money value={r.net} size="s" signed />
                            </td>
                            <td className="fms-rnum t-caption" data-label="Kept" style={{ color: "var(--ink-2)" }}>
                              {r.revenue > 0 ? pct(r.net / r.revenue) : "No income"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </>
            )}
          </>
        }
      </div>
    </div>
  );
}

// ── Choosing months ────────────────────────────────────────────────────────

/**
 * Which months a save reaches. A month that has ended takes changes only on
 * its own, so for one the choice is not offered at all.
 */
function ScopeChoice({
  year,
  month,
  value,
  onChange,
  label,
  earlierAhead,
}: {
  year: number;
  month: number;
  value: PlanScope;
  onChange: (scope: PlanScope) => void;
  label: string;
  /** A month before this one is still to come, so "All" reaches more than "to Dec". */
  earlierAhead: boolean;
}) {
  const options = scopeOptions(year, month, earlierAhead);
  // One reach only: said, not offered as a choice of one.
  if (options.length === 1) {
    return <p className="t-caption fms-planner-note">For {monthLabel(month)} {year} only.</p>;
  }
  return (
    <div className="fms-segmented fms-scope" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          className={`fms-seg ${value === o.id ? "t-body-strong" : "t-body"}`}
          onClick={() => onChange(o.id)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * The reaches worth offering. Months already over are never written by a
 * wider save, so "All 2026" pressed in December set December alone, the same
 * as "Dec only" beside it (owner, 21 December 2026). Each choice here reaches
 * months the others do not.
 */
export function scopeOptions(year: number, month: number, earlierAhead: boolean): { id: PlanScope; label: string }[] {
  const short = monthLabel(month).slice(0, 3);
  return [
    { id: "month", label: `${short} only` },
    ...(month < 12 ? [{ id: "rest" as const, label: `${short} to Dec` }] : []),
    ...(earlierAhead ? [{ id: "year" as const, label: `All ${year}` }] : []),
  ];
}

// ── The planner ────────────────────────────────────────────────────────────

/**
 * Setting a month's budget, and its record.
 *
 * It starts from what the month already has, or else the month before's
 * budget, or else the ledger's own figures, and says which. A month in its
 * grace days says until when; a closed month shows what was planned and
 * offers a correction, which needs a reason. Every change is listed under it,
 * and the last one can be undone while the month still takes changes.
 */
function Planner({
  year,
  month,
  suggestions: s,
  limitsTotal,
  lock,
  history,
  note,
  onSave,
  onUndo,
  spent,
  most = null,
  planned = null,
  openAt = 0,
  earlierAhead = false,
}: {
  year: number;
  month: number;
  suggestions: PlanSuggestions;
  limitsTotal: Centavos;
  lock: MonthLock;
  history: readonly BudgetRevision[];
  note: Note | null;
  onSave: (value: { spending: Centavos; billsSubs: Centavos }, scope: PlanScope, reason: string) => boolean;
  onUndo: () => void;
  /** What the month has already spent on each track, so a budget below it says so while it is typed. */
  spent: { spending: Centavos; billsSubs: Centavos };
  /** The most the spending budget can be with the money held now; null for a month that is not running. */
  most?: Centavos | null | undefined;
  /** The Planner's plans still to pay in the month, by part (`plannedForBudget`). */
  planned?: PlannedMonth | null | undefined;
  /** Set when another part of the screen asks for the figures: the card opens them. */
  openAt?: number;
  /** A month before this one in its year is still to come. */
  earlierAhead?: boolean;
}) {
  const name = monthLabel(month);
  const hasPlan = s.current.spending + s.current.billsSubs > 0;
  const closed = lock.state === "closed";
  const source = s.previous
    ? `${s.previous.year === year ? monthLabel(s.previous.month) : `last ${monthLabel(s.previous.month)}`}'s budget`
    : "your ledger";
  const start = hasPlan
    ? s.current
    : s.previous
      ? { spending: s.previous.spending, billsSubs: s.previous.billsSubs }
      : { spending: s.spendingUsual ?? 0, billsSubs: s.bills.total };

  const [bills, setBills] = useState<Centavos | null>(start.billsSubs);
  const [spending, setSpending] = useState<Centavos | null>(start.spending);
  const [scope, setScope] = useState<PlanScope>("month");
  const [correcting, setCorrecting] = useState(false);
  const [reason, setReason] = useState("");
  const [allChanges, setAllChanges] = useState(false);
  const { confirm, dialog } = useConfirm();
  /*
   * The budget worked out from the month's income (owner, 12 October 2026:
   * "Nov 1 budget is 5000 then I earn 10k, then I can adjust like income
   * based"). Income less savings less bills is the spending budget, held to
   * what the money keeps now for the month that is running.
   */
  const [fromIncome, setFromIncome] = useState(false);
  const [income, setIncome] = useState<Centavos | null>(s.expectedIncome);
  const [keepSave, setKeepSave] = useState<Centavos | null>(null);
  const [incomeReason, setIncomeReason] = useState<{ spending: Centavos; text: string } | null>(null);
  const worked = budgetFromIncome({ income: income ?? 0, keep: keepSave ?? 0, bills: bills ?? 0, most });

  const editable = !closed || correcting;
  /*
   * A month with its budget set shows the budget, with one button to change
   * it: the whole editor sat open under every visit, with a dead "No change
   * to save" at its foot (owner, 21 December 2026: "Is this supposed to look
   * like this always?"). A month with nothing set opens on the figures.
   */
  const [editing, setEditing] = useState(!hasPlan);
  const editorRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (openAt === 0) return;
    if (closed) setCorrecting(true);
    else setEditing(true);
  }, [openAt, closed]);
  const showEditor = editable && (editing || closed);
  useEffect(() => {
    if (openAt === 0 || !showEditor) return;
    editorRef.current?.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
  }, [openAt, showEditor]);
  const stopEditing = (): void => {
    setBills(start.billsSubs);
    setSpending(start.spending);
    setScope("month");
    setFromIncome(false);
    setProblem("");
    setEditing(false);
  };
  const scopes = scopeOptions(year, month, earlierAhead);
  const manyMonths = lock.state === "open" && scopes.length > 1;

  const total = (bills ?? 0) + (spending ?? 0);
  const changed = (bills ?? 0) !== s.current.billsSubs || (spending ?? 0) !== s.current.spending;
  const keep = s.expectedIncome === null ? null : s.expectedIncome - total;
  const incomeWords =
    s.expectedIncome === null
      ? ""
      : s.expectedFrom === "month"
        ? `the ${formatMoney(s.expectedIncome)} that came in this month`
        : `your usual ${formatMoney(s.expectedIncome)} income`;

  const billNames =
    s.bills.bills
      .slice(0, 4)
      .map((b) => `${b.item} ${formatMoney(b.amount)}`)
      .join(", ") + (s.bills.bills.length > 4 ? `, and ${s.bills.bills.length - 4} more` : "");

  /*
   * Checked before it is saved (owner, 27 October 2026: "Add validation to
   * some buttons"): a closed month's edit needs its reason, a budget of
   * nothing or one above the money coming in is asked about first, and with
   * nothing changed there is nothing to press.
   */
  const [problem, setProblem] = useState("");
  const reachNow: PlanScope = manyMonths ? scope : "month";
  const nothingToSave = hasPlan && !changed && reachNow === "month" && !closed;
  const save = async (): Promise<void> => {
    const value = { spending: spending ?? 0, billsSubs: bills ?? 0 };
    const reach = reachNow;
    setProblem("");
    if (closed && !reason.trim()) {
      setProblem(`Give a reason for changing ${name}'s budget. It is saved with the edit, so any change to a past month is explained.`);
      return;
    }
    if (value.spending + value.billsSubs <= 0) {
      const ok = await confirm({
        title: `Set ${name}'s budget to ₱0.00?`,
        body: `With no budget, everything spent shows as over budget and the month has nothing to compare against. ${
          hasPlan && lock.state === "open" ? "The budget it has goes to the bin, where you can restore it." : "To remove a change, use Undo the last change instead."
        }`,
        confirmLabel: "Set it to ₱0.00",
        tone: "danger",
      });
      if (!ok) return;
    } else if (keep !== null && keep < 0) {
      const ok = await confirm({
        title: `Budget ${formatMoney(total)}, more than comes in?`,
        body: `It is ${formatMoney(-keep)} more than ${incomeWords}. Kept, the month is planned to spend money it does not have: it would come from what carries over or from savings. Lower it to ${formatMoney(s.expectedIncome ?? 0)} or less to keep within it.`,
        confirmLabel: "Save it anyway",
        tone: "normal",
      });
      if (!ok) return;
    }
    if (reach !== "month") {
      const ok = await confirm({
        title:
          reach === "rest"
            ? `Set ${name} through December to ${formatMoney(total)} each?`
            : `Set every month of ${year} still ahead to ${formatMoney(total)}?`,
        body: `Each of those months gets ${formatMoney(value.spending)} for spending and ${formatMoney(
          value.billsSubs,
        )} for bills and subscriptions, replacing what it had. Months already over stay as they were planned, and limits for kinds of spending are kept.`,
        confirmLabel: "Set the budget",
        tone: "normal",
      });
      if (!ok) return;
    }
    onSave(value, reach, closed ? reason : incomeReason && incomeReason.spending === value.spending ? incomeReason.text : "");
  };

  const subtitle = closed
    ? `${name} ${year} is closed.`
    : hasPlan
      ? `${name} ${year} is budgeted at ${formatMoney(s.current.spending + s.current.billsSubs)}.`
      : `Nothing saved for ${name} ${year} yet. Filled in from ${source}, and saved only when you press Save.`;

  return (
    <Card title="Set the budget" subtitle={subtitle}>
      {dialog}
      <div className="fms-planner">
        {lock.state === "grace" && (
          <div className="fms-notebox fms-lockbanner t-caption">
            {name} has ended. Its budget can still be set or changed until {shortDay(lock.editableUntil)},
            marked as changed after the month ended. After that the month closes.
          </div>
        )}

        {closed && (
          <div className="fms-notebox fms-lockbanner t-caption">
            <span>
              Its budget stays as it was planned, so the month is judged against the plan it had rather
              than one set afterwards.
            </span>
            {!correcting && (
              <button type="button" className="t-caption fms-linkbtn" onClick={() => setCorrecting(true)}>
                The budget was wrong: edit it
              </button>
            )}
          </div>
        )}

        {!showEditor ? (
          <div className="fms-lockfigures">
            <div className="fms-planner-sumrow">
              <span className="t-caption" style={{ color: "var(--ink-2)" }}>
                Bills and subscriptions
              </span>
              <Money value={s.current.billsSubs} size="s" />
            </div>
            <div className="fms-planner-sumrow">
              <span className="t-caption" style={{ color: "var(--ink-2)" }}>
                Spending
              </span>
              <Money value={s.current.spending} size="s" />
            </div>
            <div className="fms-planner-sumrow">
              <span className="t-label" style={{ color: "var(--ink-2)" }}>
                Budget for the month
              </span>
              <Money value={s.current.spending + s.current.billsSubs} size="l" />
            </div>
            {!closed && keep !== null && (
              <p className="t-caption" style={{ margin: 0, color: keep >= 0 ? "var(--ink-2)" : "var(--over)" }}>
                {keep >= 0 ? `Leaves ${formatMoney(keep)} of ${incomeWords}.` : `${formatMoney(-keep)} more than ${incomeWords}.`}
              </p>
            )}
            {!closed && most !== null && s.current.spending > most && (
              <p className="t-caption fms-note-over" style={{ margin: 0 }}>
                Spending is set {formatMoney(s.current.spending - most)} above what your money can cover this month ({formatMoney(most)}).
              </p>
            )}
            {!closed && (
              <Button onClick={() => setEditing(true)} fullWidth>
                Change the budget
              </Button>
            )}
          </div>
        ) : (
          <div ref={editorRef} style={{ display: "contents" }}>
            <div className="fms-planner-field fms-fromincome">
              <Button size="sm" onClick={() => setFromIncome(!fromIncome)} aria-expanded={fromIncome}>
                {fromIncome ? "Set the amounts myself" : "Work it out from income"}
              </Button>
              {fromIncome && (
                <>
                  <span className="t-label" style={{ color: "var(--ink-2)" }}>
                    Income for {name}
                  </span>
                  <AmountInput value={income} onChange={setIncome} ariaLabel={`Income for ${name}`} />
                  <p className="t-caption fms-planner-note">
                    {s.expectedIncome === null ? "What you expect to come in this month." : `Filled with ${incomeWords}. Change it to what you expect.`}
                  </p>
                  <span className="t-label" style={{ color: "var(--ink-2)" }}>
                    Keep for savings
                  </span>
                  <AmountInput value={keepSave} onChange={setKeepSave} ariaLabel="Keep for savings" />
                  {(income ?? 0) > 0 && (
                    <div className="fms-planner-chips">
                      {[10, 20, 30].map((p) => (
                        <Button key={p} size="sm" onClick={() => setKeepSave(Math.floor(((income ?? 0) * p) / 100))}>
                          {p}%, {formatMoney(Math.floor(((income ?? 0) * p) / 100))}
                        </Button>
                      ))}
                    </div>
                  )}
                  {worked.ok ? (
                    <p className="t-caption" style={{ margin: 0, color: "var(--ink-2)" }}>
                      {formatMoney(income ?? 0)} income, less {formatMoney(keepSave ?? 0)} for savings and {formatMoney(bills ?? 0)} for bills, leaves{" "}
                      {formatMoney(worked.uncapped)} to spend.
                      {worked.capped ? ` Your money keeps ${formatMoney(worked.spending)} at most this month, so spending is held to that; the rest is income still to come in.` : ""}
                    </p>
                  ) : (
                    worked.errors.map((e) => (
                      <p key={e} className="t-caption" style={{ margin: 0, color: "var(--over)" }}>
                        {e}
                      </p>
                    ))
                  )}
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={!worked.ok || !editable}
                    onClick={() => {
                      setSpending(worked.spending);
                      setIncomeReason({ spending: worked.spending, text: worked.reason });
                    }}
                  >
                    Use {formatMoney(worked.spending)} for spending
                  </Button>
                </>
              )}
            </div>

            <div className="fms-planner-field">
              <span className="t-label" style={{ color: "var(--ink-2)" }}>
                Bills and subscriptions
              </span>
              <AmountInput value={bills} onChange={setBills} ariaLabel={`${name} bills and subscriptions budget`} />
              {s.bills.bills.length > 0 ? (
                <>
                  <div className="fms-suggests">
                    <Suggestion label={`${name}'s bills`} value={s.bills.total} onPick={() => setBills(s.bills.total)} hint={`${billNames}.`} />
                    {planned && planned.billsSubs > 0 && (
                      <Suggestion label="With plans" value={s.bills.total + planned.billsSubs} onPick={() => setBills(s.bills.total + planned.billsSubs)} />
                    )}
                  </div>
                </>
              ) : (
                <p className="t-caption fms-planner-note">No bills paid in the two months before to go by.</p>
              )}
            </div>

            <div className="fms-planner-field">
              <span className="t-label" style={{ color: "var(--ink-2)" }}>
                Spending
              </span>
              <AmountInput value={spending} onChange={setSpending} ariaLabel={`${name} spending budget`} />
              {(s.spendingLastMonth !== null || s.spendingUsual !== null || (s.spendingKeepFifth ?? 0) > 0) && (
                <div className="fms-suggests">
                  {/*
                    What the money can cover, first, and every other figure
                    marked when it is more than that: "Last month", "Usual"
                    and "Keep 20%" were each two or three times what was left
                    to spend, with nothing to say so (21 December 2026).
                  */}
                  {most !== null && most > 0 && <Suggestion label="What your money covers" value={most} onPick={() => setSpending(most)} />}
                  {s.spendingLastMonth !== null && <Suggestion label="Last month" value={s.spendingLastMonth} over={most} onPick={() => setSpending(s.spendingLastMonth)} />}
                  {s.spendingUsual !== null && <Suggestion label="Usual" value={s.spendingUsual} over={most} onPick={() => setSpending(s.spendingUsual)} />}
                  {s.spendingKeepFifth !== null && s.spendingKeepFifth > 0 && (
                    <Suggestion label="Keep 20% of income" value={s.spendingKeepFifth} over={most} onPick={() => setSpending(s.spendingKeepFifth)} />
                  )}
                  {/* The usual month with what the Planner has for this one on top (27 October 2026). */}
                  {planned && planned.spending > 0 && s.spendingUsual !== null && (
                    <Suggestion label="Usual + plans" value={s.spendingUsual + planned.spending} over={most} onPick={() => setSpending((s.spendingUsual ?? 0) + planned.spending)} />
                  )}
                </div>
              )}
              {planned && planned.spending > 0 && (
                <p className="t-caption fms-planner-note">
                  Planned in {name}: {planned.spendingViews.map((v) => `${v.plan.title} ${formatMoney(v.left)}`).join(", ")}.
                </p>
              )}
              {/* Said only when there is something to say: the line on what spending covers was read past every time (owner, 17 November 2026: "too much text"). */}
              {limitsTotal > 0 && (
                <p className="t-caption fms-planner-note">
                  Limits for kinds of spending inside it come to {formatMoney(limitsTotal)}
                  {(spending ?? 0) < limitsTotal ? ", more than this" : ""}.
                </p>
              )}
            </div>

            {/*
              A budget below what the month has already spent.

              The owner asked what happens when a budget is set after the
              spending is already high. It saves, and every screen then reads
              the month as over with nothing safe to spend. That is right, and
              it should not come as a surprise after pressing Save, so it is
              said here while the figure is typed.
            */}
            {most !== null && (spending ?? 0) > most && (
              <p className="t-caption fms-planner-note fms-note-over" role="status">
                {formatMoney((spending ?? 0) - most)} more than your money can cover this month. It saves, and the month reads as over until more comes in.
              </p>
            )}
            {[
              { label: "spending", planned: spending, done: spent.spending },
              { label: "bills and subscriptions", planned: bills, done: spent.billsSubs },
            ]
              .filter((t) => t.planned !== null && t.planned > 0 && t.done > t.planned)
              .map((t) => (
                <p key={t.label} className="t-caption fms-planner-note fms-note-over" role="status">
                  {formatMoney(t.done)} already spent on {t.label}: {formatMoney(t.done - (t.planned ?? 0))} over this figure.
                </p>
              ))}

            <div className="fms-planner-sum">
              <div className="fms-planner-sumrow">
                <span className="t-label" style={{ color: "var(--ink-2)" }}>
                  {hasPlan && !changed ? "Budget for the month" : "New budget for the month"}
                </span>
                <Money value={total} size="l" />
              </div>
              {keep === null ? (
                <p className="t-caption fms-planner-note">No income before {name} to compare it with.</p>
              ) : keep >= 0 ? (
                <p className="t-caption" style={{ margin: 0, color: "var(--ink-2)" }}>
                  Leaves {formatMoney(keep)} of {incomeWords}.
                </p>
              ) : (
                <p className="t-caption" style={{ margin: 0, color: "var(--over)" }}>
                  {formatMoney(-keep)} more than {incomeWords}.
                </p>
              )}
            </div>

            {closed ? (
              <div className="fms-planner-field">
                <span className="t-label" style={{ color: "var(--ink-2)" }}>
                  Why it needs changing
                </span>
                <TextInput
                  value={reason}
                  onChange={setReason}
                  placeholder="For example: forgot to set it, or the rent went up"
                  ariaLabel="Why the budget needs changing"
                />
                <p className="t-caption fms-planner-note">
                  Kept with the edit, under this card and in Activity.
                </p>
              </div>
            ) : manyMonths ? (
              <div className="fms-planner-scope">
                <span className="t-label" style={{ color: "var(--ink-2)" }}>
                  Save it to
                </span>
                <ScopeChoice
                  year={year}
                  month={month}
                  value={scope}
                  onChange={setScope}
                  label="Which months the budget is saved to"
                  earlierAhead={earlierAhead}
                />
              </div>
            ) : null}

            <div className="fms-limitedit-actions">
              {problem && (
                <p className="t-caption" role="alert" style={{ margin: 0, color: "var(--over)" }}>
                  {problem}
                </p>
              )}
              {nothingToSave ? (
                <p className="t-caption fms-planner-note">Change a figure above to save it.</p>
              ) : (
                <Button variant="primary" fullWidth onClick={() => void save()}>
                  {closed ? "Save the edit" : hasPlan ? "Save changes" : "Save budget"}
                </Button>
              )}
              {!closed && hasPlan && (
                <Button variant="ghost" fullWidth onClick={stopEditing}>
                  {nothingToSave ? "Close" : "Cancel"}
                </Button>
              )}
              {closed && (
                <Button
                  variant="ghost"
                  onClick={() => {
                    setCorrecting(false);
                    setReason("");
                  }}
                >
                  Cancel
                </Button>
              )}
            </div>
          </div>
        )}

        {note && (
          <p
            className={note.over ? "t-caption fms-note-over" : "t-caption"}
            role="status"
            style={{ margin: 0, ...(note.over ? {} : { color: "var(--ink-2)" }) }}
          >
            {note.text}
          </p>
        )}

        {history.length > 0 && (
          <div>
            <div className="fms-planner-foot">
              <span className="t-label" style={{ color: "var(--ink-2)" }}>
                Changes to {name}'s budget
              </span>
              {!closed && (
                <button
                  type="button"
                  className="t-caption fms-linkbtn"
                  onClick={() =>
                    void (async () => {
                      // What is undone, said before it is (the change itself is the newest in the list below).
                      const last = history[0];
                      const ok = await confirm({
                        title: `Undo the last change to ${name}'s budget?`,
                        body: last ? `${describeRevision(last)}, on ${changedAt(last.at)}. Undoing it puts back what was there before; the undo is kept in this list and in Activity.` : "It puts back what was there before.",
                        confirmLabel: "Undo it",
                        tone: "normal",
                      });
                      if (ok) onUndo();
                    })()
                  }
                >
                  Undo the last change
                </button>
              )}
            </div>
            <ol className="fms-history">
              {(allChanges ? history : history.slice(0, 4)).map((r, i) => (
                <li key={`${r.at}-${i}`}>
                  <span className="t-micro fms-history-when">{changedAt(r.at)}</span>
                  <span className="t-caption" style={{ color: "var(--ink-2)" }}>
                    {describeRevision(r)}
                  </span>
                </li>
              ))}
            </ol>
            {history.length > 4 && (
              <button type="button" className="t-caption fms-linkbtn" onClick={() => setAllChanges((x) => !x)}>
                {allChanges ? "Show the last four" : `Show all ${history.length} changes`}
              </button>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

// ── Limits ─────────────────────────────────────────────────────────────────

/** A limit for one kind of spending, and which months it applies to. */
function LimitEditor({
  kind,
  year,
  month,
  onlyThisMonth,
  reasonNeeded,
  current,
  months,
  usual,
  onSave,
  onCancel,
  earlierAhead = false,
}: {
  kind: string;
  year: number;
  month: number;
  /** A month that has ended takes a limit only for itself. */
  onlyThisMonth: boolean;
  /** A month before this one in its year is still to come. */
  earlierAhead?: boolean;
  /** A closed month: the edit is a correction, kept with why (rules B5 and B7). */
  reasonNeeded: boolean;
  current: Centavos | null;
  /** The kind's limit in each month of the year, January first. */
  months: readonly Centavos[];
  usual: Centavos | null;
  onSave: (value: Centavos, scope: PlanScope, reason: string) => void;
  onCancel: () => void;
}) {
  // Starts at the limit it has, or its usual month in whole hundreds of pesos.
  const [value, setValue] = useState<Centavos | null>(
    current ?? (usual !== null && usual > 0 ? Math.round(usual / 10000) * 10000 : null),
  );
  /*
   * A new limit is usually meant to last, so it starts on the rest of the
   * year. One already set starts on the months it really covers: an
   * October-only limit reopened on "Oct to Dec", and saving or removing it
   * then wrote November and December too (7 October 2026 limits audit).
   */
  const ahead = months.slice(month);
  const lastsAhead = current !== null && ahead.length > 0 && ahead.every((v) => v === current);
  const [scope, setScope] = useState<PlanScope>(
    onlyThisMonth || month >= 12 ? "month" : current === null || lastsAhead ? "rest" : "month",
  );
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  // The warning shown once before a save that replaces another month's own limit; a second press goes ahead.
  const [warned, setWarned] = useState<string | null>(null);
  const reach: PlanScope = onlyThisMonth ? "month" : scope;

  /** Later months the save would change that hold a limit of their own, by name. */
  const replaces = (next: Centavos): string | null => {
    if (reach === "month") return null;
    const hit = months
      .map((v, i) => ({ m: i + 1, v }))
      .filter(({ m, v }) => m > month && v > 0 && v !== next && v !== current);
    if (hit.length === 0) return null;
    const named = listWords(hit.map(({ m, v }) => `${monthLabel(m)}'s ${formatMoney(v)}`));
    return next > 0
      ? `${named} ${hit.length === 1 ? "limit" : "limits"} will be replaced. Press Save limit again to go ahead.`
      : `${named} ${hit.length === 1 ? "limit" : "limits"} will be removed too. Press Remove again to go ahead.`;
  };

  const { confirm, dialog } = useConfirm();
  const attempt = async (next: Centavos): Promise<void> => {
    if (reasonNeeded && !reason.trim()) {
      setProblem("Say why it needs changing: the reason is kept with the edit.");
      return;
    }
    const warning = replaces(next);
    if (warning && warned !== warning) {
      setWarned(warning);
      setProblem(null);
      return;
    }
    // Remove sat beside Save limit and took the limit off on one tap: it asks first (owner, 8 December 2026).
    if (next === 0 && !warning) {
      const ok = await confirm({
        title: `Take the ${kind} limit off?`,
        body: `${kind} has no limit ${reach === "month" ? `in ${monthLabel(month)}` : `from ${monthLabel(month)} on`}, so its spending is no longer checked against one. What was spent is not changed. ${
          onlyThisMonth ? "Set a limit puts one back." : "The limit goes to the bin, where you can restore it."
        }`,
        confirmLabel: "Take it off",
        tone: "danger",
      });
      if (!ok) return;
    }
    onSave(next, reach, reasonNeeded ? reason.trim() : "");
  };

  // Only Remove takes a limit off: junk, a minus sign or an empty box removed it (7 October 2026 limits audit).
  const save = (): void => {
    if (value === null || value <= 0) {
      setProblem(current !== null ? "Type an amount above zero, or press Remove to take the limit off." : "Type an amount above zero.");
      return;
    }
    void attempt(value);
  };

  return (
    <div className="fms-limitedit">
      {dialog}
      <span className="t-label" style={{ color: "var(--ink-2)" }}>
        {kind}: limit a month
      </span>
      <AmountInput
        value={value}
        onChange={(v) => {
          setValue(v);
          setProblem(null);
          setWarned(null);
        }}
        ariaLabel={`${kind} limit a month`}
      />
      {onlyThisMonth ? (
        <p className="t-caption fms-planner-note">
          {reasonNeeded ? `${monthLabel(month)} is closed` : `${monthLabel(month)} has ended`}, so this is for {monthLabel(month)} only.
        </p>
      ) : (
        <ScopeChoice
          year={year}
          month={month}
          value={scope}
          onChange={(next) => {
            setScope(next);
            setWarned(null);
          }}
          label={`Which months the ${kind} limit is for`}
          earlierAhead={earlierAhead}
        />
      )}
      {reasonNeeded && (
        <div className="fms-planner-field">
          <span className="t-label" style={{ color: "var(--ink-2)" }}>
            Why it needs changing
          </span>
          <TextInput
            value={reason}
            onChange={(v) => {
              setReason(v);
              setProblem(null);
            }}
            placeholder="For example: set by mistake"
            ariaLabel={`Why the ${kind} limit needs changing`}
          />
        </div>
      )}
      {(problem ?? warned) && (
        <p className={problem ? "t-caption fms-note-over" : "t-caption"} role="status" style={problem ? undefined : { color: "var(--ink-2)" }}>
          {problem ?? warned}
        </p>
      )}
      <div className="fms-limitedit-actions">
        <Button size="sm" variant="primary" onClick={save}>
          Save limit
        </Button>
        {current !== null && (
          <Button size="sm" tone="danger" onClick={() => void attempt(0)}>
            Remove
          </Button>
        )}
        <Button size="sm" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

// ── Parts ──────────────────────────────────────────────────────────────────

/** One track: what went out, the budget, a bar with today's pace on it, and the verdict. */

function TrackRow({ label, track, pace }: { label: string; track: BudgetTrack; pace?: number | undefined }) {
  const none = track.status === "NO BUDGET SET";
  const over = track.status === "OVER THE BUDGET";
  return (
    <div className="fms-budgettrack">
      <div className="fms-rankhead">
        <span className="t-body-strong fms-rankname">{label}</span>
        <span className="t-caption fms-budgettrack-figs">
          <Money value={track.spent} size="s" />
          <span>of</span>
          <Money value={track.budget} size="s" tone="var(--ink-3)" />
        </span>
      </div>
      <ProgressBar value={track.spent} max={track.budget} {...(pace !== undefined ? { pace } : {})} />
      {/* Over or unset is said with a pill; within is the card's own pill already, so the line only says what is left. */}
      <div className="t-caption fms-budgettrack-foot">
        {(none || over) && <StatusPill status={statusOf(track)}>{none ? "No budget" : "Over"}</StatusPill>}
        <span style={over ? { color: "var(--over)" } : undefined}>
          {none
            ? "Nothing budgeted for this track"
            : over
              ? `${formatMoney(-track.remaining)} over`
              : `${formatMoney(track.remaining)} left`}
        </span>
      </div>
    </div>
  );
}

/**
 * A kind of spending: what it came to, and either its limit or its usual month.
 */
function CategoryRow({
  line,
  keep = false,
  planned = 0,
  onShow,
  onLimit,
  limitWord,
  editor,
}: {
  line: CategoryLine;
  /** Shown however little room its column has: it has a limit, or one is being set (`evenColumns.ts`). */
  keep?: boolean;
  /** Plans still to pay in this kind this month (Planner), counted against its limit before they are paid. */
  planned?: Centavos;
  onShow?: ((query: string) => void) | undefined;
  onLimit?: (() => void) | undefined;
  /** The words on the limit button, when not the usual ones. */
  limitWord?: string | undefined;
  editor: ReactNode;
}) {
  const above = line.usual === null ? 0 : line.spent - line.usual;
  const notable =
    line.limit === null && line.usual !== null && above >= NOTABLE && (line.usual === 0 || above >= line.usual / 2);
  const over = line.limit !== null && line.spent > line.limit;

  const usualWords =
    line.usual === null ? "First month on record" : line.usual === 0 ? "Usually nothing" : `Usually ${formatMoney(line.usual)}`;

  return (
    <li className="fms-budgetcat" data-keep={keep ? "" : undefined}>
      <div className="fms-budgetcat-head">
        {onShow && line.spent > 0 ? (
          <button
            type="button"
            className="t-body fms-linkish"
            onClick={() => onShow(line.name)}
            title={`Show the ${line.name} rows in the Database`}
          >
            {line.name}
          </button>
        ) : (
          <span className="t-body">{line.name}</span>
        )}
        <span className="fms-budgetcat-figure">
          <Money value={line.spent} size="s" tone={over ? "var(--over)" : undefined} />
          {line.limit !== null && (
            <span className="t-caption" style={{ color: "var(--ink-3)" }}>
              of {formatMoney(line.limit)}
            </span>
          )}
        </span>
      </div>

      {line.limit !== null ? (
        <ProgressBar value={line.spent} max={line.limit} height={6} />
      ) : (
        <div className="fms-budgetcat-bar" aria-hidden>
          <span style={{ width: `${Math.max(2, Math.round(line.share * 100))}%` }} />
        </div>
      )}

      <div className="t-caption fms-budgetcat-foot">
        <span>
          {line.limit === null
            ? usualWords
            : over
              ? `${formatMoney(line.spent - line.limit)} over the limit`
              : `${formatMoney(line.limit - line.spent)} left of the limit`}
          {/*
            Plans in this kind still to pay this month, against the limit: a
            ₱1,500.00 groceries plan in Food was not counted until it was paid,
            and the limit read as having room it did not (27 October 2026).
          */}
          {line.limit !== null && planned > 0 && (
            <span style={{ display: "block", color: line.spent + planned > line.limit ? "var(--over)" : "var(--ink-3)" }}>
              {formatMoney(planned)} more planned:{" "}
              {line.spent + planned > line.limit
                ? `${formatMoney(line.spent + planned - line.limit)} over the limit once paid`
                : `${formatMoney(line.limit - line.spent - planned)} left once paid`}
            </span>
          )}
        </span>
        <span className="fms-budgetcat-actions">
          {notable && <span className="t-micro fms-budgetcat-flag">{formatMoney(above)} more than usual</span>}
          {onLimit && (
            <button type="button" className="t-caption fms-linkbtn" onClick={onLimit}>
              {limitWord ?? (line.limit !== null ? "Change limit" : "Set a limit")}
            </button>
          )}
        </span>
      </div>

      {editor}
    </li>
  );
}

const BILL_PILL: Record<BillState, readonly [Status, string]> = {
  paid: ["ok", "Paid"],
  late: ["over", "Late"],
  soon: ["warn", "Soon"],
  due: ["none", "Due"],
  expected: ["none", "Expected"],
  missed: ["none", "Not paid"],
};

function BillRow({
  bill,
  month,
  onRecord,
}: {
  bill: MonthBill;
  month: string;
  onRecord?: (() => void) | undefined;
}) {
  let when: string;
  switch (bill.state) {
    case "paid":
      when = `Paid in ${month}`;
      break;
    case "missed":
      when = `Not paid in ${month}`;
      break;
    case "expected":
      when = "Expected at the last amount paid";
      break;
    case "late": {
      const days = -(bill.daysToDue ?? 0);
      when = `${days} ${days === 1 ? "day" : "days"} late, going by last month`;
      break;
    }
    default:
      when =
        bill.daysToDue === undefined
          ? "Due this month"
          : bill.daysToDue === 0
            ? "Due today"
            : `Due in ${bill.daysToDue} ${bill.daysToDue === 1 ? "day" : "days"}`;
  }

  const [status, word] = BILL_PILL[bill.state];
  const open = bill.state !== "paid" && bill.state !== "missed";

  return (
    <li className="fms-budgetbill">
      <div className="fms-budgetbill-text">
        <span className="t-body fms-truncate">{bill.item}</span>
        <span className="t-caption" style={{ color: bill.state === "late" ? "var(--over)" : "var(--ink-3)" }}>
          {bill.category === "Bills" ? "Bill" : "Subscription"} · {when}
        </span>
      </div>
      <div className="fms-budgetbill-figure">
        <Money value={bill.amount} size="s" tone={bill.state === "paid" ? undefined : "var(--ink-3)"} />
        {open && onRecord ? (
          <Button size="sm" onClick={onRecord}>
            Record payment
          </Button>
        ) : (
          <StatusPill status={status}>{word}</StatusPill>
        )}
      </div>
    </li>
  );
}

function RowStatus({
  row,
  phase,
  closed,
  corrected,
}: {
  row: MonthBudgetRow;
  phase: MonthPhase;
  closed: boolean;
  corrected: boolean;
}) {
  const verdict =
    row.budget === 0 ? (
      <StatusPill status="none">No budget</StatusPill>
    ) : phase === "future" && row.spent === 0 ? (
      <StatusPill status="info">Planned</StatusPill>
    ) : row.status === "OVER THE BUDGET" ? (
      <StatusPill status="over">Over</StatusPill>
    ) : (
      <StatusPill status="ok">Within</StatusPill>
    );
  return (
    <span className="fms-marks" style={{ justifyContent: "flex-start" }}>
      {verdict}
      {corrected ? (
        <span className="t-micro" style={{ color: "var(--ink-3)" }}>
          corrected
        </span>
      ) : closed ? (
        <span className="t-micro" style={{ color: "var(--ink-3)" }}>
          closed
        </span>
      ) : null}
    </span>
  );
}

function Stat({ label, hint, children }: { label: string; hint: string; children: ReactNode }) {
  return (
    <div className="fms-budgetstat">
      <span className="t-label" style={{ color: "var(--ink-2)" }}>
        {label}
      </span>
      {children}
      <span className="t-caption" style={{ color: "var(--ink-3)" }}>
        {hint}
      </span>
    </div>
  );
}

/**
 * A figure to fill in with one tap: what it is above, the figure under it,
 * every one the same size in an even grid (owner, 17 November 2026: "make it
 * align"). Labelled with both, so a screen reader says what it fills.
 */
function Suggestion({ label, value, onPick, hint, over = null }: { label: string; value: Centavos; onPick: () => void; hint?: string; over?: Centavos | null }) {
  // More than the money can cover this month: still offered, and said on the figure itself.
  const tooMuch = over !== null && value > over;
  return (
    <Button size="sm" onClick={onPick} ariaLabel={`${label}, ${formatMoney(value)}${tooMuch ? ", more than your money covers" : ""}`} {...(hint ? { title: hint } : {})}>
      <span className="fms-suggest-label">{label}</span>
      <Money value={value} size="s" />
      {tooMuch && <span className="fms-suggest-over">More than you have</span>}
    </Button>
  );
}

/**
 * The budget against the money, and the money that came in since it was set
 * (`domain/incomeBudget.ts`). Four figures, one sentence, one button; the
 * split appears only when there is new money to split, and says nothing is
 * wrong until something is typed (owner, 13 October 2026: "this is kind of
 * confusing").
 */
function IncomeSplitCard({
  view,
  monthName,
  onSave,
}: {
  view: IncomeBudget;
  monthName: string;
  onSave: (value: { spending: Centavos; billsSubs: Centavos }, reason: string) => boolean;
}) {
  const suggested = Math.min(view.room, view.cameIn);
  /*
   * A tap that changes the month's budget asks first, saying from what to
   * what: "Lower it to" changed October's budget on a stray tap and only the
   * activity trail said so (owner, 27 October 2026: "Add validation to button
   * like I accidentally click this").
   */
  const { confirm, dialog } = useConfirm();
  const ask = async (value: { spending: Centavos; billsSubs: Centavos }, reason: string, title: string): Promise<void> => {
    const ok = await confirm({
      title,
      body: `${monthName}'s spending budget goes from ${formatMoney(view.budget)} to ${formatMoney(value.spending)}${value.billsSubs !== view.billsBudget ? `, and bills and subscriptions from ${formatMoney(view.billsBudget)} to ${formatMoney(value.billsSubs)}` : ""}. Undo the last change puts it back.`,
      confirmLabel: "Change the budget",
      tone: "normal",
    });
    if (ok) onSave(value, reason);
  };
  const [splitting, setSplitting] = useState(false);
  const [toSpending, setToSpending] = useState<Centavos | null>(suggested > 0 ? suggested : null);
  const [toBills, setToBills] = useState<Centavos | null>(null);
  const [keepAside, setKeepAside] = useState<Centavos | null>(null);
  const split = { toSpending: toSpending ?? 0, toBills: toBills ?? 0, keepAside: keepAside ?? 0 };
  const check = checkSplit(view, split);
  const typed = toSpending !== null || toBills !== null || keepAside !== null;
  const sinceShort = view.setOn ? `since ${shortDay(view.setOn)}` : `during ${monthName}`;
  // Each part only as far as the wallets cover it, so the column adds up with nothing made up to balance it (`mostParts`).
  const parts = mostParts(view);
  return (
    <section className="fms-section" aria-label="Budget and your money" data-land="room">
      {dialog}
      <header className="fms-section-head">
        <div className="fms-section-titles">
          <h2 className="t-display-m" style={{ margin: 0 }}>
            Budget and your money
          </h2>
        </div>
      </header>
      <div className="fms-section-body fms-incomesplit">
      {/*
        A sum that adds up on the screen: spent, what the wallets still hold
        for allocations and plans, and safe to spend make the most the
        budget can be. Without the allocations line, safe to spend and spent
        sat over a total they do not make, and the AI repeated the gap
        (owner, 17 November 2026: "too much text ... make it align").
      */}
      <dl className="fms-rowfacts fms-moneysum">
        <div>
          <dt>Spent this month</dt>
          <dd><Money value={view.spent} size="s" /></dd>
        </div>
        {parts.held > 0 && (
          <div>
            <dt>Held for allocations</dt>
            <dd><Money value={parts.held} size="s" signed /></dd>
          </div>
        )}
        {parts.plans > 0 && (
          <div>
            <dt>Set aside for plans</dt>
            <dd><Money value={parts.plans} size="s" signed /></dd>
          </div>
        )}
        <div>
          <dt>Safe to spend now</dt>
          <dd><Money value={parts.safe} size="s" signed /></dd>
        </div>
        {parts.kept > 0 && (
          <div>
            <dt>Kept for savings</dt>
            <dd><Money value={-parts.kept} size="s" signed /></dd>
          </div>
        )}
        <div className="fms-moneysum-total">
          <dt>The most your budget can be</dt>
          <dd><Money value={view.most} size="s" /></dd>
        </div>
        <div>
          <dt>Your spending budget</dt>
          <dd><Money value={view.budget} size="s" tone={view.over > 0 ? "var(--over)" : undefined} /></dd>
        </div>
      </dl>
      {parts.plansShort > 0 && (
        <p className="t-caption" style={{ color: "var(--ink-2)", margin: 0 }}>
          {parts.plans > 0
            ? `${formatMoney(parts.plansShort)} of the ${formatMoney(view.plans)} for plans is not in your wallets yet: after the bills and what is due, only ${formatMoney(parts.plans)} of it is covered.`
            : `The ${formatMoney(view.plans)} for plans is not in your wallets yet: the bills and what is due take everything they hold.`}
        </p>
      )}
      {/*
        Red only when the income still to come does not cover it: "more than
        your money can cover" in red, then "the budget holds, no need to lower
        it" under it, said two opposite things (14 December 2026).
      */}
      <p className="t-caption" role="status" style={{ color: view.over > 0 ? (view.toCome && view.toCome.toCome >= view.over ? "var(--warn)" : "var(--over)") : "var(--ink-2)", margin: 0 }}>
        {view.over > 0
          ? view.toCome && view.toCome.toCome >= view.over
            ? `${formatMoney(view.over)} more than your wallets hold now, for income still to come.`
            : `${formatMoney(view.over)} more than your money can cover.`
          : view.room > 0
            ? `Fits your money, with ${formatMoney(view.room)} of room to raise it.`
            : "Fits your money."}
      </p>
      {view.over > 0 && (
        <>
          {/*
            The 1st of the month, before the income has come: "Lower it to
            PHP 0.00" (owner's data, 1 November 2026). The usual month's
            income still to come is said beside it, and lowering stays a
            choice, not the first one offered.
          */}
          {((view.toCome && view.toCome.toCome > 0) || view.most <= 0) && (
            <p className="t-caption" style={{ color: "var(--ink-2)", margin: 0 }}>
              {overWords(view.over, view.most, view.toCome ?? null).replace(/^The spending budget is .*? can cover(?:\. |: )/, "").replace(/^./, (c) => c.toUpperCase())}
            </p>
          )}
          {/* A budget of nothing is no budget: the button waits until there is money for it to match (1 January 2027, read ahead). */}
          {view.most > 0 && (
            <Button
              variant={view.toCome && view.toCome.toCome >= view.over ? "secondary" : "primary"}
              onClick={() =>
                void ask(
                  { spending: view.most, billsSubs: view.billsBudget },
                  `Lowered to match your money: ${formatMoney(view.most)} is what is spent plus ${view.plans > 0 ? "what the wallets can still pay this month, plans included" : "what is safe to spend"}`,
                  `Lower ${monthName}'s spending budget to ${formatMoney(view.most)}?`,
                )
              }
            >
              Lower it to {formatMoney(view.most)}
            </Button>
          )}
        </>
      )}
      {/* What came in, as figures; where from, one tap away and whole (into savings: never offered to the budget, owner, 27 October 2026). */}
      {(view.cameIn > 0 || view.intoSavings > 0) && (
        <dl className="fms-rowfacts">
          {view.cameIn > 0 && (
            <div>
              <dt>Came in {sinceShort}</dt>
              <dd><Money value={view.cameIn} size="s" /></dd>
            </div>
          )}
          {view.toSavings > 0 && (
            <div>
              <dt>Moved to savings {sinceShort}</dt>
              <dd><Money value={view.toSavings} size="s" /></dd>
            </div>
          )}
          {view.intoSavings > 0 && (
            <div>
              <dt>Into savings, kept out</dt>
              <dd><Money value={view.intoSavings} size="s" /></dd>
            </div>
          )}
        </dl>
      )}
      {(view.sources.length > 0 || view.savingsSources.length > 0) && (
        <Fold summary="Where it came from" closed>
          <ul className="fms-moneysum-list">
            {[...view.sources.map((x) => ({ ...x, into: "" })), ...view.savingsSources.map((x) => ({ ...x, into: "savings" }))].map((x, i) => (
              <li key={`${x.date}-${x.name}-${i}`}>
                <span className="t-caption">
                  {x.name}
                  <span style={{ color: "var(--ink-3)" }}>{`, ${shortDay(x.date)}${x.into ? ", into savings" : ""}`}</span>
                </span>
                <Money value={x.amount} size="s" />
              </li>
            ))}
          </ul>
          <p className="t-caption fms-planner-note">Savings never count in the budget.</p>
        </Fold>
      )}
      {view.cameIn > 0 && view.cameIn < WORTH_ADDING && (
        <p className="t-caption fms-planner-note">Too little to change the budget for: it is in safe to spend already.</p>
      )}
      {/*
        The budget above the money already: the income is counted in it, and
        nothing can be added. "Add this money to the budget" was offered under
        "Your budget is ₱10,003.97 more than the money you hold now can cover",
        and read as if the savings could be added (owner, 3 November 2026: "I
        want the bank to be savings, do not touch only if needed").
      */}
      {view.cameIn >= WORTH_ADDING && view.room <= 0 && (
        <p className="t-caption fms-planner-note">Counted already: the budget is above what the wallets can pay, so there is nothing to add.</p>
      )}
      {view.cameIn >= WORTH_ADDING && view.room > 0 && (
        <>
          {!splitting ? (
            <Button onClick={() => setSplitting(true)}>Add up to {formatMoney(Math.min(view.room, view.cameIn))} to the budget</Button>
          ) : (
            <>
              <div className="fms-planner-field">
                <span className="t-label" style={{ color: "var(--ink-2)" }}>
                  Add to the spending budget
                </span>
                <AmountInput value={toSpending} onChange={setToSpending} ariaLabel="Add to the spending budget" />
              </div>
              <div className="fms-planner-field">
                <span className="t-label" style={{ color: "var(--ink-2)" }}>
                  Add to bills and subscriptions
                </span>
                <AmountInput value={toBills} onChange={setToBills} ariaLabel="Add to the bills and subscriptions budget" />
              </div>
              <div className="fms-planner-field">
                <span className="t-label" style={{ color: "var(--ink-2)" }}>
                  Keep for savings, not to spend
                </span>
                <AmountInput value={keepAside} onChange={setKeepAside} ariaLabel="Keep for savings, not to spend" />
              </div>
              {typed &&
                (check.errors.length > 0 ? check.errors : check.notes).map((line) => (
                  <p key={line} className="t-caption" style={{ color: check.errors.length > 0 ? "var(--over)" : "var(--ink-2)", margin: 0 }}>
                    {line}
                  </p>
                ))}
              <Button variant="primary" disabled={!check.ok} onClick={() => void ask(check.value, check.reason, `Split the money into ${monthName}'s budget?`)}>
                {check.ok ? `Save: spending budget ${formatMoney(check.value.spending)}` : "Type how to split it"}
              </Button>
            </>
          )}
        </>
      )}
      </div>
    </section>
  );
}
