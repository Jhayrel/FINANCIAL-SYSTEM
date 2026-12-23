/**
 * Insights: spec 7.6. Any month, any year, any run of days, read out.
 *
 * ── One period, and everything follows it ─────────────────────────────────
 *
 * The owner, 27 September 2026: "I can't even use range properly if I want
 * to see data of the year", the other charts and parts should work with the
 * range too, "like if I want to navigate 2024 March".
 *
 * The screen was built around one month. A year meant tapping a first day,
 * stepping twelve months and tapping a last one, and only the panel beside
 * the calendar followed the pick. So the top of the screen chooses a period
 * one of three ways: a month (any year, from the year steps and the month
 * strip), a whole year, or a range of any two dates with the usual ones a
 * tap away. Every part below reads that window (`domain/insightWindow.ts`).
 *
 * Inside the period a pick narrows it further, the way a day on the calendar
 * always has: a day or a run of days on a month's calendar, or a point on
 * the chart that stands in the calendar's place for a year or a range. Every
 * figure, list and chart under it then reads the pick, and a link beside the
 * title goes back to the whole period.
 *
 * ── The frame ───────────────────────────────────────────────────────────────
 *
 * One frame that holds still, as before: the calendar or the chart on the
 * left, and on the right what the pick holds in four tabs (where it went,
 * where it came from, every entry, and what is still ahead). A kind of
 * spending or a source of income opens its own entries when clicked.
 *
 * Under it, for a month: the month in brief, the month's spending against its
 * budget pace, what is safe to spend, and the bills. For a year or a range:
 * budget against spending month by month, and the bills paid. The AI sits on
 * top of these figures, never instead of them.
 */

import { RefText } from "../components/EntryRefs";
import { MonthNeedsView } from "./MonthNeeds";
import { SafeSummaryView } from "./SafeSummary";
import { safeSummary } from "../domain/safeSummary";
import { setAsideFor } from "../domain/setAside";
import { monthNeeds } from "../domain/monthNeeds";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";

import {
  Button,
  Card,
  EmptyState,
  Money,
  ProgressBar,
  SegmentedControl,
  StatusPill,
} from "../components/primitives";
import { PeriodPicker } from "../components/PeriodPicker";
import { AiAnswerView } from "../components/AiAnswer";
import { AreaChart, BarChart, FillHeight, RankBars } from "../components/charts";
import { useEvenColumns } from "../components/evenColumns";
import { useAi } from "./useAi";
import { useMediaQuery } from "./useMediaQuery";
import { useReportScreen } from "./screenReport";
import { calendarDays, heatOf } from "../domain/dayColour";
import type { AiAnswer } from "../data/aiClient";
import type { AppSettings } from "../domain/settings";
import { aiSurfaceOn } from "../domain/aiSurface";
import type { MonthBill } from "../domain/budgetView";
import type { Debt } from "../domain/debt";
import { positionsOf } from "../domain/debt";
import { healthWords, moneyHealth } from "../domain/health";
import type { Necessity } from "../domain/types";
import {
  addDays,
  dayOfWeek,
  daysBetween,
  daysInMonth,
  firstOfMonth,
  formatMedium,
  getMonth,
  getYear,
  lastOfMonth,
  makeDate,
  MONTH_NAMES_SHORT,
  monthName,
} from "../domain/dates";
import { rangeOf, rangeReport, type DayRange } from "../domain/dayRange";
import {
  billsPaidIn,
  budgetByMonth,
  bucketFor,
  incomeBySource,
  kindsAgainst,
  monthFor,
  NO_PICK,
  periodWords,
  presetRanges,
  pressDay,
  pressRange,
  previousWords,
  samePick,
  switchPeriod,
  trendOf,
  windowOf,
  windowWords,
  wholeMonths,
  type DayPick,
  type Period,
  type PeriodPlaces,
} from "../domain/insightWindow";
import { kindOf } from "../domain/kinds";
import { formatMoney, type Centavos } from "../domain/money";
import { NO_DATE, plannedByDay, plannedForBudget, viewOf } from "../domain/planner";
import { PlannedInMonth } from "./PlannedInMonth";
import { BILLS_ONLY_LABEL, isOpenBill, lastsWords, monthBrief, onDayWords } from "../domain/monthPlan";
import { kindAllocationWords, monthAllocations } from "../domain/monthAllocation";
import { costOf, incomeOf } from "../domain/totals";
import type { Budgets, IsoDate, ReferenceLists, Transaction } from "../domain/types";
import { pickableYears } from "../domain/year";
import { whenWords } from "./Dashboard";
import { Investigate } from "./Investigate";
import type { Draft } from "../domain/entry";

const DAY_INITIALS = ["S", "M", "T", "W", "T", "F", "S"];

type Mode = "day" | "range";
type PanelTab = "where" | "came" | "entries" | "ahead";

/** Where Insights opens: another screen can send it to a month, a year or a pick. */
export interface InsightsAt {
  readonly period: Period;
  readonly picked?: DayRange | undefined;
  /** A kind of spending or a source of income, opened on its entries. */
  readonly focus?: { readonly name: string; readonly flow: "out" | "in" } | undefined;
}

const shortDay = (iso: IsoDate | undefined): string => {
  if (!iso) return "";
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-PH", { month: "short", day: "numeric" });
};

/** "₱850", "₱1.2k": a figure that fits inside a calendar day. Display only. */
function compactPeso(c: Centavos): string {
  const pesos = Math.round(c / 100);
  if (pesos >= 1_000_000) return `₱${(pesos / 1_000_000).toFixed(1)}M`;
  if (pesos >= 1_000) return `₱${(pesos / 1_000).toFixed(1)}k`;
  return `₱${pesos}`;
}

/** Direction of money in its own colour, rule D3: a transfer stays grey. */
const TONE: Record<Transaction["type"], string> = {
  Revenue: "var(--flow-revenue-text)",
  Spending: "var(--flow-spending-text)",
  Transfer: "var(--ink-3)",
  Debt: "var(--flow-debt-text)",
};

const BUCKET_WORD = { day: "day", week: "week", month: "month" } as const;

/**
 * What an entry was, in the owner's own words, under its kind.
 *
 * 3 October 2026, the owner: "show also description ... so I know I dont
 * need to click it and redirected to add". Only Correct opened it, which
 * meant leaving Insights for the Add form to read one line. Three lines at
 * most; a longer one opens whole where it is, with a tap.
 */
const LONG_WORDS = 120;

function EntryWords({ row }: { row: Transaction }) {
  const [whole, setWhole] = useState(false);
  const words = row.description.trim();
  // Already the title when the entry has no item.
  if (!words || !row.item.trim()) return null;
  if (words.length <= LONG_WORDS) return <span className="t-caption fms-ical-row-desc">{words}</span>;
  return (
    <button
      type="button"
      className="t-caption fms-ical-row-desc fms-ical-row-desc--long"
      aria-expanded={whole}
      aria-label={whole ? `${words}. Tap to show less.` : `${words}. Tap to show it whole.`}
      onClick={() => setWhole((w) => !w)}
    >
      {words}
    </button>
  );
}

export function Insights({
  transactions,
  reference,
  budgets,
  debts,
  asOf,
  settings,
  initial,
  onRecordBill,
  onOpenBudget,
  onEditRow,
  onEditRowAs,
  onAdd,
  onBin,
  onOpenPlan,
  onOpenPlanner,
}: {
  transactions: readonly Transaction[];
  reference: ReferenceLists;
  budgets: Budgets;
  debts: readonly Debt[];
  asOf: string;
  settings: AppSettings;
  /** Where to open, when another screen sent the owner here. */
  initial?: InsightsAt | undefined;
  /** Opens the Add form with a bill filled in. */
  onRecordBill?: ((bill: MonthBill) => void) | undefined;
  /** The Budget screen, where the two tracks are set. */
  onOpenBudget?: (() => void) | undefined;
  /** A saved row into the Add form, to correct it. */
  onEditRow?: ((row: Transaction) => void) | undefined;
  /** The Add form opened on a saved entry with a change already filled in. */
  onEditRowAs?: ((row: Transaction, as: Transaction) => void) | undefined;
  /** The Add form with an entry filled in, to check and save. */
  onAdd?: ((draft: Draft) => void) | undefined;
  /** A row to the bin. */
  onBin?: ((id: string) => void) | undefined;
  /** A plan on the Planner, opened, or opened to record its payment. */
  onOpenPlan?: ((planId: string, pay: boolean) => void) | undefined;
  /** The Planner, where the month's plans are kept. */
  onOpenPlanner?: (() => void) | undefined;
}) {
  const nowYear = getYear(asOf);
  const nowMonth = getMonth(asOf);
  const wide = useMediaQuery("(min-width: 1024px)");
  /*
   * The cards under the calendar stand in columns that end on one line
   * (evenColumns.ts). The first pair waits for more room than the others: one
   * side of it is a table of four columns.
   */
  const two = useMediaQuery("(min-width: 1160px), (min-width: 900px) and (max-width: 1023px)");
  const beside = useMediaQuery("(min-width: 1280px)");
  const page = useRef<HTMLDivElement>(null);
  useEvenColumns(page);

  const [period, setPeriodOnly] = useState<Period>(initial?.period ?? { kind: "month", year: nowYear, month: nowMonth });
  const [{ picked, anchor }, setPick] = useState<DayPick>({ picked: initial?.picked ?? null, anchor: null });
  const [mode, setMode] = useState<Mode>("day");
  /** Where Month and Range were last, so going back to one goes back there (`switchPeriod`). */
  const places = useRef<PeriodPlaces>({
    month: period.kind === "month" ? period : { year: nowYear, month: nowMonth },
    range: period.kind === "range" ? windowOf(period) : null,
  });
  /** A kind of spending or a source of income, whose entries the panel is showing. */
  const [focus, setFocus] = useState<{ name: string; flow: "out" | "in" } | null>(initial?.focus ?? null);
  const [tab, setTab] = useState<PanelTab>(initial?.focus ? "entries" : "where");

  /**
   * Sent here for a kind's entries, the panel that lists them is brought into
   * view. On a phone it sits under the chart, a screen or more down.
   */
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (initial?.focus) panelRef.current?.scrollIntoView({ block: "start" });
    // Only on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /*
   * A chart's "Read Saturday, October 3" or "Show only March" changes the
   * panel, and on a phone the panel is a screen or more above the chart: the
   * tap did its work out of sight and looked like nothing (3 October 2026,
   * "in phone like there's nothing happening"). So the panel is brought into
   * view once it has changed, unless its top is already on screen.
   */
  const showPanel = (): void => {
    requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (!panel) return;
      const top = panel.getBoundingClientRect().top;
      if (top >= 76 && top < window.innerHeight * 0.6) return;
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      panel.scrollIntoView({ block: "start", behavior: still ? "auto" : "smooth" });
    });
  };

  const movePeriod = (p: Period): void => {
    if (p.kind === "month") places.current = { ...places.current, month: { year: p.year, month: p.month } };
    setPeriodOnly(p);
  };

  /** A new period starts whole: no pick, no half-made range, no kind picked. */
  const setPeriod = (p: Period): void => {
    movePeriod(p);
    setPick(NO_PICK);
    setFocus(null);
  };

  /** Two dates the owner chose, kept for the next time Range is pressed. */
  const setRange = (range: DayRange): void => {
    places.current = { ...places.current, range };
    setPeriod({ kind: "range", ...range });
  };

  const years = useMemo(() => pickableYears(transactions, Object.keys(budgets), asOf), [transactions, budgets, asOf]);

  // ── The window ───────────────────────────────────────────────────────────

  /** The whole period: the calendar's month, the chart's axis. */
  const frame = useMemo(() => windowOf(period), [period]);
  /**
   * What the period means before anything is picked: all of it, or up to
   * today when it is still going, so "a day" averages over the days that have
   * happened and August so far goes against the same days of July.
   */
  const soFar: DayRange =
    period.kind !== "range" && frame.start <= asOf && asOf < frame.end ? { start: frame.start, end: asOf } : frame;
  const sel = picked ?? soFar;
  const multi = sel.start !== sel.end;
  const selKey = `${sel.start}|${sel.end}`;

  // The month on the calendar and in the brief: the period's, or the pick's for a year or range.
  const year = period.kind === "month" ? period.year : getYear(sel.start);
  const month = period.kind === "month" ? period.month : getMonth(sel.start);
  const isThisMonth = year === nowYear && month === nowMonth;
  const name = monthName(month);

  /**
   * The written summary follows the period, not the clock. Looking at March
   * and reading a description of August would be wrong in a way that is very
   * hard to spot, because every figure in it would be real.
   */
  const viewing = period.kind === "month" ? (isThisMonth ? asOf : makeDate(year, month, 1)) : sel.end > asOf ? asOf : sel.end;
  const ai = useAi({ settings, transactions, budgets, reference, feature: "insightSummary", asOf: viewing });

  const report = useMemo(
    () => rangeReport({ transactions, reference, debts, range: sel, asOf }),
    // The range is its two ends; a new object with the same ends is the same range.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [transactions, reference, debts, selKey, asOf],
  );
  // A date range is one entry however many of its days are in the pick (12 October 2026 audit).
  const entryCount = useMemo(() => new Set(report.rows.map((t) => t.coveredBy ?? t.id)).size, [report.rows]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const kinds = useMemo(() => kindsAgainst(transactions, debts, sel), [transactions, debts, selKey]);
  /*
   * A kind whose spending on these days is a share of an entry over a date
   * range says so, rather than "PHP 0.01 more than the day before" between
   * two shares of one entry (owner, 12 October 2026).
   */
  const spreadKinds = useMemo(() => {
    const out = new Map<string, string>();
    for (const t of transactions) {
      if (!t.coveredBy || t.date < sel.start || t.date > sel.end) continue;
      const parts = transactions.filter((p) => p.coveredBy === t.coveredBy);
      const first = parts.reduce((m, p) => (p.date < m ? p.date : m), t.date);
      const last = parts.reduce((m, p) => (p.date > m ? p.date : m), t.date);
      const whole = parts.reduce((a, p) => a + p.total, 0);
      out.set(kindOf(t, debts), `#${String(t.recordNumber).padStart(4, "0")}, ${formatMoney(whole)} spread over ${formatMedium(first)} to ${formatMedium(last)}, about ${formatMoney(Math.round(whole / parts.length))} a day`);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transactions, debts, selKey]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const income = useMemo(() => incomeBySource(transactions, sel), [transactions, selKey]);
  const before = previousWords(sel);

  const brief = useMemo(
    () => monthBrief({ transactions, reference, budgets, debts, year, month, asOf }),
    [transactions, reference, budgets, debts, year, month, asOf],
  );
  const now = useMemo(
    () => (isThisMonth ? brief : monthBrief({ transactions, reference, budgets, debts, year: nowYear, month: nowMonth, asOf })),
    [isThisMonth, brief, transactions, reference, budgets, debts, nowYear, nowMonth, asOf],
  );

  /*
   * The month's allocations (docs/17, A8): the running month's are the
   * Dashboard's own; another month's are worked out the same way, so a month
   * that ended says what was used, not used and over.
   */
  const ymOnScreen = `${year}-${String(month).padStart(2, "0")}`;
  const allocations = useMemo(
    () => brief.safe?.allocations ?? monthAllocations(reference.allocations, transactions, ymOnScreen, asOf),
    [brief, reference.allocations, transactions, ymOnScreen, asOf],
  );
  // A pick of exactly one whole month (or the month so far) has its allocations beside each kind.
  const pickMonth = sel.start.slice(0, 7) === sel.end.slice(0, 7) && sel.start.endsWith("-01") ? sel.start.slice(0, 7) : null;
  const pickAllocations = useMemo(
    () => (pickMonth === null ? null : pickMonth === ymOnScreen ? allocations : monthAllocations(reference.allocations, transactions, pickMonth, asOf)),
    [pickMonth, ymOnScreen, allocations, reference.allocations, transactions, asOf],
  );

  const monthStart = firstOfMonth(year, month);

  /** Each day's spending and income on the calendar's month, by the app's own definitions. */
  const days = useMemo(() => {
    // The same count the chat answers "why is 18 red?" from (`dayColour.ts`).
    const { spent, came } = calendarDays(transactions, monthStart);
    // The Planner's open plans on the days still to come: marked, with what is left of each (docs/16-PLANNER.md, P6).
    const planned = plannedByDay(
      (reference.plans ?? []).map((p) => viewOf(p, { transactions, accounts: [], asOf })),
      asOf,
    );
    return { spent, came, planned };
  }, [transactions, monthStart, reference.plans, asOf]);

  /** Months of the shown year with anything in them, for the month strip. */
  const activeMonths = useMemo(() => {
    const y = period.kind === "month" ? period.year : nowYear;
    const out = new Set<number>();
    for (const t of transactions) if (getYear(t.date) === y) out.add(getMonth(t.date));
    return out;
  }, [transactions, period, nowYear]);

  /** The chart that stands in the calendar's place for a year or a range. */
  const trend = useMemo(() => (period.kind === "month" ? [] : trendOf(transactions, frame)), [transactions, frame, period.kind]);
  const bucket = bucketFor(frame);
  /**
   * The lines stop at today. A month still ahead is not a month of nothing,
   * and drawing it at zero made the income line fall off a cliff in September.
   */
  const started = trend.filter((p) => p.start <= asOf).length;

  /** How the money is doing, over the last three months and a year: not the period's. */
  const healthLines = useMemo(() => {
    const necessity: Record<string, Necessity> = {};
    for (const type of settings.spendingTypes) if (type.necessity) necessity[type.name] = type.necessity;
    return healthWords(
      moneyHealth({
        transactions,
        accounts: settings.accounts,
        debts,
        // Every line, archived ones too: money still owed is owed (`owedTotals`).
        positions: positionsOf(debts, transactions, asOf),
        necessity,
        asOf,
      }),
    );
  }, [transactions, settings.accounts, settings.spendingTypes, debts, asOf]);

  /** Budget against spending, a month at a time, over the window. */
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const budgetMonths = useMemo(() => budgetByMonth(transactions, budgets, sel), [transactions, budgets, selKey]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const billsPaid = useMemo(() => billsPaidIn(transactions, sel), [transactions, selKey]);

  /** The month's spending day by day, added up, against a straight line to its budget. */
  const burn = useMemo(() => {
    if (period.kind !== "month") return null;
    const points = trendOf(transactions, frame, "day");
    const last = asOf < frame.start ? -1 : points.findIndex((p) => p.start === asOf);
    const upTo = last === -1 && asOf >= frame.end ? points.length - 1 : last;
    let running = 0;
    const spent: Centavos[] = [];
    for (let i = 0; i <= upTo; i += 1) {
      running += points[i]?.spent ?? 0;
      spent.push(running);
    }
    const budget = brief.tracks.combined.budget;
    const pace = points.map((_, i) => Math.round((budget * (i + 1)) / points.length));
    return { points, spent, pace, budget };
  }, [period.kind, transactions, frame, asOf, brief.tracks.combined.budget]);

  const t = brief.tracks;
  /*
   * The Planner's open plans for this month, as the Budget screen shows them
   * (`plannedForBudget`, one figure for both screens), and the open ones with
   * no date yet. A month that is over has none: what was paid is in its
   * spending (owner, 2 November 2026: "Add the planner too in insight").
   */
  const plannedHere = useMemo(
    () =>
      brief.phase === "past"
        ? null
        : plannedForBudget(
            (reference.plans ?? []).map((p) => viewOf(p, { transactions, accounts: [], asOf })),
            year,
            month,
            reference,
            asOf,
          ),
    [brief.phase, reference, transactions, year, month, asOf],
  );
  const undatedHere = useMemo(
    () =>
      brief.phase === "past"
        ? []
        : (reference.plans ?? [])
            .filter((p) => p.status === "open" && p.due === NO_DATE)
            .map((p) => viewOf(p, { transactions, accounts: [], asOf }))
            .filter((v) => v.left > 0),
    [brief.phase, reference.plans, transactions, asOf],
  );
  const safe = brief.safe;
  const needs = useMemo(() => monthNeeds(brief), [brief]);
  // Safe to spend in one list, the Dashboard's, with what can be set aside (owner, 18 to 20 December 2026).
  const summary = useMemo(() => {
    if (!safe) return null;
    const aside = setAsideFor({ transactions, asOf, stopped: settings.stopped ?? [], debts, spendingTypes: reference.spendingTypes }, safe);
    return safeSummary(safe, needs, aside, name, formatMoney);
  }, [safe, needs, transactions, asOf, settings.stopped, debts, reference.spendingTypes, name]);
  const nowSafe = now.safe;
  const maxDay = Math.max(1, ...days.spent.values());
  const open = brief.bills.bills.filter(isOpenBill);
  const paid = brief.bills.bills.filter((b) => b.state === "paid");
  const missed = brief.bills.bills.filter((b) => b.state === "missed" || b.state === "expected");

  /**
   * For one past day on a month's calendar: what the month had spent by the
   * end of it. "Heaviest day" for one day is that day again.
   */
  const monthToDay =
    !multi && period.kind === "month" && sel.start.startsWith(monthStart.slice(0, 7))
      ? [...days.spent].reduce((sum, [date, amount]) => (date <= sel.start ? sum + amount : sum), 0)
      : null;
  const pace = isThisMonth ? (brief.daysInMonth - brief.daysLeft + 1) / brief.daysInMonth : undefined;

  /** Always six weeks, so the calendar is one height whichever month it shows. */
  const cells = useMemo(() => {
    const lead = dayOfWeek(monthStart);
    const count = daysInMonth(year, month);
    // Whole weeks and no more: a sixth row with nothing in it was an empty band over the legend (22 December 2026).
    return Array.from({ length: Math.ceil((lead + count) / 7) * 7 }, (_, i) => {
      const day = i - lead + 1;
      return day >= 1 && day <= count ? makeDate(year, month, day) : null;
    });
  }, [monthStart, year, month]);

  /** Arrow keys move between days, a week at a time up and down. */
  const moveFocus = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    const step = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 } as Record<string, number>)[e.key];
    const from = (e.target as HTMLElement).dataset.date;
    if (!step || !from) return;
    const next = e.currentTarget.querySelector<HTMLButtonElement>(`[data-date="${addDays(from, step)}"]`);
    if (!next) return;
    e.preventDefault();
    next.focus();
  };

  // ── The panel ────────────────────────────────────────────────────────────

  /** A row belongs to the kind or source picked, by the same filing as the lists. */
  const inFocus = (row: Transaction): boolean => {
    if (!focus) return true;
    if (focus.flow === "out") return costOf(row) > 0 && kindOf(row, debts) === focus.name;
    return incomeOf(row) > 0 && (row.item.trim() || "Unnamed") === focus.name;
  };
  const shownRows = focus ? report.rows.filter(inFocus) : report.rows;

  const panelTabs = [
    { id: "where" as const, label: "Where it went", count: 0, enabled: kinds.length > 0 },
    { id: "came" as const, label: "Came from", count: 0, enabled: income.length > 0 },
    { id: "entries" as const, label: "Entries", count: new Set(shownRows.map((t) => t.coveredBy ?? t.id)).size, enabled: report.rows.length > 0 },
    { id: "ahead" as const, label: "Still ahead", count: report.expected.length, enabled: report.futureDays > 0 },
  ];
  const shownTab = panelTabs.find((x) => x.id === tab && x.enabled)?.id ?? panelTabs.find((x) => x.enabled)?.id ?? null;

  const kindsTotal = kinds.reduce((sum, k) => sum + k.amount, 0);
  const incomeTotal = income.reduce((sum, k) => sum + k.amount, 0);

  /** The pick's entries a day at a time, with what each day spent. */
  const dayGroups = useMemo(() => {
    const out: { date: IsoDate; rows: Transaction[]; spent: Centavos }[] = [];
    for (const row of shownRows) {
      let group = out[out.length - 1];
      if (!group || group.date !== row.date) {
        group = { date: row.date, rows: [], spent: 0 };
        out.push(group);
      }
      group.rows.push(row);
      group.spent += costOf(row);
    }
    return out;
  }, [shownRows]);

  const pickFocus = (name: string, flow: "out" | "in"): void => {
    if (focus && focus.name === name && focus.flow === flow) {
      setFocus(null);
      return;
    }
    setFocus({ name, flow });
    setTab("entries");
  };

  // ── Picking ──────────────────────────────────────────────────────────────

  const unpick = (): void => setPick(NO_PICK);

  /** Escape lets go of the pick, from the calendar or the chart. */
  const onEscape = (e: React.KeyboardEvent): void => {
    if (e.key === "Escape" && picked) unpick();
  };

  /** A quick pick on the calendar, which turns to a month it reaches into. */
  const choose = (range: DayRange): void => {
    setPick((was) => pressRange(was, range));
    if (!samePick(picked, range)) movePeriod({ kind: "month", ...monthFor(range, { year, month }, asOf) });
  };

  /** A point on the chart, or its busiest or quietest: everything narrows to it, or lets it go. */
  const choosePoint = (range: DayRange): void => {
    setPick((was) => pressRange(was, range));
    if (!samePick(picked, range)) showPanel();
  };

  const switchKind = (kind: Period["kind"]): void => {
    if (kind !== period.kind) setPeriod(switchPeriod(kind, period, picked, places.current, asOf));
  };

  const monday = addDays(asOf, -((dayOfWeek(asOf) + 6) % 7));
  const quick: { label: string; range: DayRange }[] = [
    { label: "Today", range: { start: asOf, end: asOf } },
    { label: "This week", range: { start: monday, end: asOf } },
    { label: "Last 7 days", range: { start: addDays(asOf, -6), end: asOf } },
    { label: "Next 7 days", range: { start: addDays(asOf, 1), end: addDays(asOf, 7) } },
  ];

  const presets = useMemo(() => presetRanges(asOf), [asOf]);

  // What the pick is, in time.
  const when = (() => {
    if (!multi) {
      const d = daysBetween(asOf, sel.start);
      if (d === 0) return "Today";
      if (d === -1) return "Yesterday";
      if (d === 1) return "Tomorrow";
      return d < 0 ? `${-d} days ago` : `In ${d} days`;
    }
    // A range that ends today is not "all past": today is still being spent.
    if (report.futureDays === 0) return sel.end === asOf ? `${report.days} days, up to today` : `${report.days} days, all past`;
    if (report.pastDays === 0) return `${report.days} days, all still ahead`;
    return `${report.days} days: ${report.pastDays} so far, ${report.futureDays} still ahead`;
  })();

  // The days of the pick still ahead in this month, which the daily figure covers.
  const nowEnd = lastOfMonth(nowYear, nowMonth);
  const aheadFrom = sel.start > asOf ? sel.start : addDays(asOf, 1);
  const aheadTo = sel.end < nowEnd ? sel.end : nowEnd;
  const aheadThisMonth = aheadTo >= aheadFrom ? daysBetween(aheadFrom, aheadTo) + 1 : 0;

  const phaseWords =
    brief.phase === "current"
      ? `${brief.daysLeft} ${brief.daysLeft === 1 ? "day" : "days"} left`
      : brief.phase === "past"
        ? "The month is over"
        : "Not started yet";

  const selWords = windowWords(sel);
  /** The month a pick on the year's or a range's chart is of, whole or the part of it the range holds: it opens on the calendar. */
  const pickedMonth =
    picked && period.kind !== "month" && (bucket === "month" || wholeMonths(picked)) && picked.start.slice(0, 7) === picked.end.slice(0, 7)
      ? { year: getYear(picked.start), month: getMonth(picked.start) }
      : null;

  // The chart's busiest and quietest points, among those that have started.
  const trendPast = trend.filter((p) => p.start <= asOf);
  const busiest = trendPast.reduce<(typeof trend)[number] | null>((b, p) => (!b || p.spent > b.spent ? p : b), null);
  const quietest = trendPast.reduce<(typeof trend)[number] | null>((b, p) => (!b || p.spent < b.spent ? p : b), null);
  const trendAverage = trendPast.length > 0 ? Math.floor(trendPast.reduce((s, p) => s + p.spent, 0) / trendPast.length) : 0;

  const budgetTotal = budgetMonths.reduce((s, m) => s + m.budget, 0);
  const budgetSpent = budgetMonths.reduce((s, m) => s + m.spent, 0);
  const monthsOver = budgetMonths.filter((m) => m.budget > 0 && m.spent > m.budget).length;

  // ── The written summary for a year or a range ────────────────────────────

  const [periodAnswer, setPeriodAnswer] = useState<{ key: string; answer: AiAnswer } | null>(null);
  const [asking, setAsking] = useState(false);

  const reportLines = [
    `Looking at ${periodWords(period)}${picked ? `, narrowed to ${selWords}` : ""} (${when.toLowerCase()}).`,
    `Went out ${formatMoney(report.spent)}, came in ${formatMoney(report.cameIn)}, ${entryCount} ${entryCount === 1 ? "entry" : "entries"}.`,
    kinds.length > 0
      ? `Where it went, against ${before}: ${kinds.map((k) => `${k.name} ${formatMoney(k.amount)} (${formatMoney(k.before)} before)`).join(", ")}.`
      : "",
    income.length > 0 ? `Where it came from: ${income.map((k) => `${k.name} ${formatMoney(k.amount)}`).join(", ")}.` : "",
    budgetMonths.length > 1 || period.kind !== "month"
      ? `Budget against spending: ${budgetMonths
          .map((m) => `${MONTH_NAMES_SHORT[m.month - 1]} ${m.year} ${formatMoney(m.spent)} of ${formatMoney(m.budget)}`)
          .join(", ")}.`
      : "",
    report.futureDays > 0
      ? `Expected on the ${report.futureDays} days still ahead: ${
          report.expected.length > 0
            ? report.expected.map((e) => `${e.name} ${formatMoney(e.amount)} from ${e.on}`).join(", ")
            : "nothing"
        }.`
      : "",
  ].filter(Boolean);

  useReportScreen(
    () => ({
      screen: "Insights",
      lines: [
        ...reportLines,
        ...(period.kind === "month" ? [`${name} ${year}: ${phaseWords.toLowerCase()}.`, ...brief.notes] : []),
        safe && period.kind === "month"
          ? `Safe to spend today ${formatMoney(safe.perDay)}; ${formatMoney(safe.safe)} ${lastsWords(safe, brief.month)}, wallets less what is still to pay; ${formatMoney(safe.perDayAfter)} a day from tomorrow.`
          : "",
        ...healthLines,
        period.kind === "month" && days.spent.size > 0
          ? `The calendar shades each day red by what went out on it, redder for more. Reddest: ${[...days.spent]
              .sort((a, b) => b[1] - a[1])
              .slice(0, 5)
              .map(([date, spent]) => `${formatMedium(date)} ${formatMoney(spent)}`)
              .join(", ")}.`
          : "",
      ],
      range: { from: sel.start, to: sel.end },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [period, selKey, when, report, kinds, income, budgetMonths, brief, safe, healthLines, name, year, phaseWords, days],
  );

  const describePeriod = async (): Promise<void> => {
    setAsking(true);
    try {
      const answer = await ai.ask("chat", {
        question: [
          `Describe my money over ${selWords} (${sel.start} to ${sel.end}) in three or four sentences:`,
          `what came in, what went out, where most of it went, and what changed against ${before}.`,
          "Every figure below is already worked out and correct. Use only these; do not add anything up.",
        ].join(" "),
        screen: reportLines.join(String.fromCharCode(10)),
      });
      setPeriodAnswer({ key: selKey, answer });
    } finally {
      setAsking(false);
    }
  };

  // ── The period bar ───────────────────────────────────────────────────────

  const periodBar = (
    <div className="fms-iperiod">
      <SegmentedControl
        options={[
          { id: "month", label: "Month" },
          { id: "year", label: "Year" },
          { id: "range", label: "Range" },
        ]}
        value={period.kind}
        onChange={switchKind}
        label="Look at a month, a year or a range"
      />
      <div className="fms-iperiod-pick">
        {period.kind === "month" && (
          <PeriodPicker
            year={period.year}
            month={period.month}
            years={years}
            active={activeMonths}
            onChange={(y, m) => {
              movePeriod({ kind: "month", year: y, month: m });
              setFocus(null);
              // A range waiting for its last day keeps its first across the move.
              if (!anchor) unpick();
            }}
            today={{ year: nowYear, month: nowMonth }}
          />
        )}
        {period.kind === "year" && (
          <div className="fms-period-months fms-iperiod-years" role="radiogroup" aria-label="Year">
            {years.map((y) => (
              <button
                key={y}
                type="button"
                role="radio"
                aria-checked={y === period.year}
                className={["fms-period-month", y === period.year && "is-on"].filter(Boolean).join(" ")}
                onClick={() => setPeriod({ kind: "year", year: y })}
              >
                <span className="t-caption">{y}</span>
                {y === nowYear && <span aria-hidden className="fms-period-dot" />}
              </button>
            ))}
          </div>
        )}
        {period.kind === "range" && (
          <div className="fms-irange">
            <div className="fms-irange-dates">
              <label className="fms-irange-field">
                <span className="t-label">From</span>
                <input
                  type="date"
                  className="t-body fms-control"
                  value={period.start}
                  onChange={(e) => e.target.value && setRange(rangeOf(e.target.value, period.end))}
                />
              </label>
              <label className="fms-irange-field">
                <span className="t-label">To</span>
                <input
                  type="date"
                  className="t-body fms-control"
                  value={period.end}
                  onChange={(e) => e.target.value && setRange(rangeOf(period.start, e.target.value))}
                />
              </label>
            </div>
            <div className="fms-ical-quick fms-irange-presets" role="group" aria-label="Ranges">
              {presets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="t-caption fms-ical-pick"
                  aria-pressed={period.start === p.range.start && period.end === p.range.end}
                  onClick={() => setRange(p.range)}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );

  // ── The left of the frame: the calendar, or the chart ───────────────────

  const oneDay = picked !== null && !multi;
  const calendar = (
    <div className="fms-ical-cal" onKeyDown={onEscape}>
      <div className="fms-ical-head">
        <div className="fms-ical-title">
          <h2 className="t-display-m">
            {name} {year}
          </h2>
          <span className="t-caption fms-ical-sub">
            {mode === "day"
              ? oneDay
                ? "Pick it again to unselect it"
                : "Pick a day to read it"
              : anchor
                ? "Now pick the last day, in any month"
                : picked
                  ? "Pick a day to start another range"
                  : "Pick the first day of the range"}
          </span>
        </div>
        <SegmentedControl
          options={[
            { id: "day", label: "One day" },
            { id: "range", label: "A range" },
          ]}
          value={mode}
          onChange={(m) => {
            setMode(m);
            // One day already picked is the range's first.
            setPick((was) => ({ picked: was.picked, anchor: m === "range" && oneDay && was.picked ? was.picked.start : null }));
          }}
          label="How days are picked"
        />
      </div>

      <div className="fms-ical-quick" role="group" aria-label="Quick picks">
        {/* What is shown with nothing picked, so it is also the way back to it. */}
        <button type="button" className="t-caption fms-ical-pick" aria-pressed={picked === null} onClick={unpick}>
          {isThisMonth ? "Month so far" : "Whole month"}
        </button>
        {quick.map((q) => (
          <button
            key={q.label}
            type="button"
            className="t-caption fms-ical-pick"
            aria-pressed={samePick(picked, q.range)}
            onClick={() => choose(q.range)}
          >
            {q.label}
          </button>
        ))}
      </div>

      <div className="fms-ical-grid" style={{ "--weeks": cells.length / 7 } as CSSProperties} onKeyDown={moveFocus}>
        {DAY_INITIALS.map((d, i) => (
          <div key={`dow${i}`} aria-hidden className="t-micro fms-ical-dow">
            {d}
          </div>
        ))}
        {cells.map((date, i) => {
          if (!date) return <span key={`blank${i}`} aria-hidden className="fms-ical-blank" />;
          const spent = days.spent.get(date) ?? 0;
          const came = days.came.get(date) ?? 0;
          const ahead = date > asOf;
          const planned = date >= asOf ? (days.planned.get(date) ?? 0) : 0;
          const heat = ahead ? 0 : heatOf(spent, maxDay);
          const inPick = picked !== null && date >= sel.start && date <= sel.end;
          const edge = inPick && (date === sel.start || date === sel.end);
          const className = [
            "fms-ical-day",
            inPick && "is-in",
            edge && "is-edge",
            ahead && "is-ahead",
            date === asOf && "is-today",
            anchor === date && "is-anchor",
          ]
            .filter(Boolean)
            .join(" ");
          return (
            <button
              key={date}
              type="button"
              data-date={date}
              data-heat={heat}
              className={className}
              aria-pressed={inPick}
              aria-label={`${formatMedium(date)}: ${spent > 0 ? `spent ${formatMoney(spent)}` : "nothing spent"}${
                came > 0 ? `, ${formatMoney(came)} came in` : ""
              }${planned > 0 ? `, ${formatMoney(planned)} planned` : ""}${ahead ? ", still ahead" : ""}`}
              onClick={(e) => {
                const extend = e.shiftKey;
                setPick((was) => pressDay(was, date, mode === "range", extend));
              }}
            >
              <span className="fms-ical-num">{Number(date.slice(8))}</span>
              {came > 0 && <span aria-hidden className="fms-ical-in" />}
              {planned > 0 && <span aria-hidden className="fms-ical-plan" />}
              {spent > 0 ? <span className="fms-ical-amt">{compactPeso(spent)}</span> : planned > 0 && <span className="fms-ical-amt is-planned">{compactPeso(planned)}</span>}
            </button>
          );
        })}
      </div>

      <div aria-hidden className="t-micro fms-ical-legend">
        <span>
          Less
          <span className="fms-ical-scale">
            <i data-heat="0" />
            <i data-heat="1" />
            <i data-heat="2" />
            <i data-heat="3" />
            <i data-heat="4" />
          </span>
          More spent
        </span>
        <span>
          <span className="fms-ical-dot" /> Money came in
        </span>
        {days.planned.size > 0 && (
          <span>
            <span className="fms-ical-planmark" /> Planned
          </span>
        )}
        <span>
          <span className="fms-ical-ring" /> Today
        </span>
      </div>
    </div>
  );

  const pointAt = trend.findIndex((p) => samePick(picked, p));
  const pickedPoint = pointAt < 0 ? null : pointAt;
  const trendChart = (height: number | undefined): ReactNode => (
    <AreaChart
      key={`${frame.start}|${frame.end}`}
      labels={trend.map((p) => p.label)}
      titles={trend.map((p) => p.title)}
      series={[
        { name: "Went out", values: trend.slice(0, started).map((p) => p.spent), colour: "var(--flow-spending)" },
        { name: "Came in", values: trend.slice(0, started).map((p) => p.cameIn), colour: "var(--flow-revenue)" },
      ]}
      hidden={bucket === "month" ? [] : ["Came in"]}
      height={height}
      note={(i) => {
        const p = trend[i];
        if (!p) return null;
        const kept = p.cameIn - p.spent;
        return p.start > asOf ? "Still ahead" : `${kept < 0 ? "More out than in by" : "Kept"} ${formatMoney(Math.abs(kept))}`;
      }}
      onPick={(i) => {
        const p = trend[i];
        if (p) choosePoint({ start: p.start, end: p.end });
      }}
      picked={pickedPoint}
      pickLabel={(i) => `${i === pickedPoint ? "Unselect" : "Show only"} ${trend[i]?.title ?? ""}`}
    />
  );

  const chart = (
    <div className="fms-ical-cal fms-ical-chart" onKeyDown={onEscape}>
      <div className="fms-ical-head">
        <div className="fms-ical-title">
          <h2 className="t-display-m">{periodWords(period)}</h2>
          <span className="t-caption fms-ical-sub">
            {pickedPoint !== null
              ? `${trend[pickedPoint]!.title} is selected. ${wide ? "Click" : "Tap"} it again to unselect it.`
              : `By ${BUCKET_WORD[bucket]}. ${wide ? "Point at one to read it, click to narrow everything to it." : "Tap one to read it."}`}
          </span>
        </div>
      </div>
      {/*
        Keyed by the period, so a new one starts with its own series shown:
        by month both lines are on, by day or week the income line starts
        off, because one allowance day would flatten every day of spending.
      */}
      {wide ? <FillHeight className="fms-ical-chartbox">{trendChart}</FillHeight> : <div className="fms-ical-chartbox">{trendChart(undefined)}</div>}
      {busiest && trendPast.length > 1 && (
        <div className="fms-ical-stats">
          <div>
            <span className="t-label">Busiest {BUCKET_WORD[bucket]}</span>
            <button type="button" className="fms-linkbtn" aria-pressed={samePick(picked, busiest)} onClick={() => choosePoint({ start: busiest.start, end: busiest.end })}>
              {busiest.title}
            </button>
            <Money value={busiest.spent} size="s" tone="var(--flow-spending-text)" />
          </div>
          {quietest && (
            <div>
              <span className="t-label">Quietest</span>
              <button type="button" className="fms-linkbtn" aria-pressed={samePick(picked, quietest)} onClick={() => choosePoint({ start: quietest.start, end: quietest.end })}>
                {quietest.title}
              </button>
              <Money value={quietest.spent} size="s" />
            </div>
          )}
          <div>
            <span className="t-label">On average</span>
            <span className="t-caption" style={{ color: "var(--ink-3)" }}>
              a {BUCKET_WORD[bucket]}
            </span>
            <Money value={trendAverage} size="s" />
          </div>
        </div>
      )}
    </div>
  );

  // ── The right of the frame: what the pick holds ─────────────────────────

  const panel = (
    <div className="fms-ical-panel" ref={panelRef}>
      <div className="fms-ical-panelhead">
        <div className="fms-ical-title">
          <h2 className="t-display-m">{selWords}</h2>
          <span className="t-caption fms-ical-sub">
            {picked ? when : `${when}. Pick ${period.kind === "month" ? "a day or a range" : "a point on the chart"} to narrow it.`}
          </span>
        </div>
        <div className="fms-ical-headlinks">
          {/*
            A month picked on the year's chart opens as the Dashboard opens it:
            its calendar, its day and range picks and its brief. Here it only
            narrowed the panel, and the owner found the month's view only by
            going through the Dashboard (20 October 2026).
          */}
          {pickedMonth && (
            <Button size="sm" onClick={() => setPeriod({ kind: "month", ...pickedMonth })}>
              Open {monthName(pickedMonth.month)} {pickedMonth.year}
            </Button>
          )}
          {picked && (
            <Button size="sm" onClick={unpick}>
              Unselect
            </Button>
          )}
        </div>
      </div>

      <div className="fms-ical-figs">
        <IFig
          label="Went out"
          value={report.spent}
          tone="var(--flow-spending-text)"
          hint={
            report.pastDays > 1
              ? `${formatMoney(report.perDay)} a day`
              : report.pastDays === 1
                ? multi
                  ? "Over one day so far"
                  : "That day"
                : "Nothing yet"
          }
        />
        <IFig
          label="Came in"
          value={report.cameIn}
          tone="var(--flow-revenue-text)"
          hint={`${entryCount} ${entryCount === 1 ? "entry" : "entries"}`}
        />
        {report.futureDays > 0 ? (
          <IFig
            label="Expected ahead"
            value={report.expectedTotal}
            hint={`${report.futureDays} ${report.futureDays === 1 ? "day" : "days"} to come`}
          />
        ) : monthToDay !== null ? (
          <IFig label="Month to that day" value={monthToDay} hint={`Since ${name} 1`} />
        ) : multi ? (
          <IFig
            label={report.cameIn - report.spent < 0 ? "More out than in" : "Kept"}
            value={report.cameIn - report.spent}
            signed
            hint={report.biggest ? `Heaviest day ${shortDay(report.biggest.date)}` : "No spending"}
          />
        ) : (
          <IFig label="Heaviest day" value={report.biggest?.amount ?? 0} hint={report.biggest ? shortDay(report.biggest.date) : "No spending"} />
        )}
      </div>

      <div className="fms-ical-tabs" role="tablist" aria-label="What the pick holds">
        {panelTabs.map((x) => (
          <button
            key={x.id}
            type="button"
            role="tab"
            aria-selected={shownTab === x.id}
            disabled={!x.enabled}
            className="t-caption fms-ical-tab"
            onClick={() => setTab(x.id)}
          >
            {x.label}
            {x.count > 0 && <span className="fms-ical-count">{x.count}</span>}
          </button>
        ))}
      </div>

      {/* Keyed by the pick and the tab, so every list opens at its top. */}
      <div key={`${selKey}-${shownTab ?? "none"}-${focus?.name ?? ""}`} className="fms-ical-body" role="tabpanel" aria-live="polite">
        {shownTab === null && (
          <p className="t-body fms-ical-empty">
            Nothing was recorded {multi ? "on these days" : "that day"}, and nothing is expected on {multi ? "them" : "it"}.
          </p>
        )}

        {shownTab === "where" && (
          <>
            <p className="t-micro fms-ical-lead">Compared with {before}. Select one to see its entries.</p>
            <RankBars
              rows={kinds.map((k) => ({
                name: k.name,
                amount: k.amount,
                hint: spreadKinds.has(k.name)
                  ? `${spreadKinds.get(k.name)}${k.before > 0 && Math.abs(k.amount - k.before) >= 100 ? `; ${formatMoney(Math.abs(k.amount - k.before))} ${k.amount > k.before ? "more" : "less"} than ${before}` : ""}`
                  : k.before === 0
                    ? `None in ${before}`
                    : k.amount === k.before
                      ? `No change from ${before}`
                      : `${formatMoney(Math.abs(k.amount - k.before))} ${k.amount > k.before ? "more" : "less"} than ${before}`,
                allocation: kindAllocationWords(pickAllocations, k.name),
              }))}
              total={kindsTotal}
              onPick={(n) => pickFocus(n, "out")}
              active={focus?.flow === "out" ? focus.name : null}
            />
            <div className="fms-ical-total">
              <span className="t-caption">All of it</span>
              <Money value={kindsTotal} size="s" />
            </div>
          </>
        )}

        {shownTab === "came" && (
          <>
            <p className="t-micro fms-ical-lead">Starting balances left out. Select one to see its entries.</p>
            <RankBars
              rows={income}
              flow="revenue"
              total={incomeTotal}
              onPick={(n) => pickFocus(n, "in")}
              active={focus?.flow === "in" ? focus.name : null}
            />
            <div className="fms-ical-total">
              <span className="t-caption">All of it</span>
              <Money value={incomeTotal} size="s" />
            </div>
          </>
        )}

        {shownTab === "entries" && (
          <>
            {focus && (
              <div className="fms-ical-focus">
                <span className="t-caption">
                  Only <strong>{focus.name}</strong>, {formatMoney(shownRows.reduce((s, r) => s + (focus.flow === "out" ? costOf(r) : incomeOf(r)), 0))}
                </span>
                <button type="button" className="t-caption fms-linkbtn" onClick={() => setFocus(null)}>
                  Show every entry
                </button>
              </div>
            )}
            {shownRows.length === 0 ? (
              <p className="t-caption" style={{ margin: 0, color: "var(--ink-3)" }}>
                No {focus ? focus.name : ""} entries {multi ? "on these days" : "that day"}.
              </p>
            ) : (
              <ul className="fms-ical-rows">
                {dayGroups.map((g) => (
                  <li key={g.date}>
                    {multi && (
                      <div className="t-micro fms-ical-daygroup">
                        <span>{formatMedium(g.date)}</span>
                        {g.spent > 0 && <span>{formatMoney(g.spent)} out</span>}
                      </div>
                    )}
                    <ul className="fms-ical-rows">
                      {g.rows.map((row) => (
                        <li key={row.id} className="fms-ical-row">
                          <div className="fms-ical-row-text">
                            <span className="t-body fms-truncate">{row.item || row.description || row.type}</span>
                            <EntryWords row={row} />
                            <span className="t-micro fms-truncate" style={{ color: "var(--ink-3)" }}>
                              <RefText text={`#${String(row.recordNumber).padStart(4, "0")}`} /> · {row.type}
                              {row.fromWallet ? ` · from ${row.fromWallet}` : ""}
                              {row.toWallet ? ` · to ${row.toWallet}` : ""}
                            </span>
                          </div>
                          <div className="fms-ical-row-end">
                            <Money value={row.total} size="s" tone={TONE[row.type]} />
                            {onEditRow && (
                              <button type="button" className="t-caption fms-linkbtn" onClick={() => onEditRow(row)}>
                                Edit
                              </button>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}

        {shownTab === "ahead" && (
          <>
            {report.expected.length === 0 ? (
              <p className="t-caption" style={{ margin: 0, color: "var(--ink-3)" }}>
                No bill, debt payment, plan or usual spending falls on {multi ? "these days" : "that day"}.
              </p>
            ) : (
              <ul className="fms-ical-rows">
                {report.expected.map((e) => (
                  <li key={`${e.kind}-${e.name}`} className="fms-ical-row">
                    <div className="fms-ical-row-text">
                      <span className="t-body fms-truncate">{e.name}</span>
                      <span className="t-micro" style={{ color: "var(--ink-3)" }}>
                        {e.kind === "bill"
                          ? e.category === "Subscriptions"
                            ? "Subscription"
                            : "Bill"
                          : e.kind === "debt"
                            ? "Debt payment"
                            : e.kind === "plan"
                              ? "Planned"
                              : "Usual spending, about"}
                        {" · "}
                        {e.times > 1 ? `${e.times} times from ${shortDay(e.on)}` : shortDay(e.on)}
                      </span>
                    </div>
                    <div className="fms-ical-row-end">
                      <Money value={e.amount} size="s" tone="var(--ink-2)" />
                      {e.kind === "plan" && e.planId && onOpenPlan && (
                        <button type="button" className="t-caption fms-linkbtn" onClick={() => onOpenPlan(e.planId ?? "", true)}>
                          Pay now
                        </button>
                      )}
                      {e.kind === "bill" && onRecordBill && (
                        <button
                          type="button"
                          className="t-caption fms-linkbtn"
                          onClick={() =>
                            onRecordBill({
                              item: e.name,
                              category: e.category ?? "Bills",
                              state: "due",
                              amount: Math.round(e.amount / e.times),
                            })
                          }
                        >
                          Pay now
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {aheadThisMonth > 0 && nowSafe && (
              <p className="t-caption fms-ical-note">
                {nowSafe.perDayAfter > 0
                  ? `At ${formatMoney(nowSafe.perDayAfter)} a day safe from tomorrow, ${
                      aheadThisMonth === 1 ? "that day allows" : `those ${aheadThisMonth} days this month allow`
                    } ${formatMoney(nowSafe.perDayAfter * aheadThisMonth)}.`
                  : `Nothing is safe to spend on ${aheadThisMonth === 1 ? "that day" : "those days"}: the wallets are needed for what is still due.`}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );

  // ── The cards under the frame ────────────────────────────────────────────

  const health = (
    <Card title="Financial health" subtitle="The last three months, and debt compared with a year of income">
      {healthLines.length === 0 ? (
        <EmptyState message="Not enough recorded yet to say." />
      ) : (
        <ul className="fms-month-notes fms-month-notes--plain" data-air>
          {healthLines.map((line) => (
            <li key={line} className="t-body">
              {line}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );

  const aiOn = aiSurfaceOn(settings.ai, "insightSummary");
  const shownPeriodAnswer = periodAnswer && periodAnswer.key === selKey ? periodAnswer.answer : null;
  const sentence = !aiOn ? null : period.kind === "month" && !picked ? (
    <Card title={`${name} in a sentence`} subtitle={ai.disabled ? "Written on this device" : "Ask the model to describe the month"}>
      {ai.answer ? (
        <AiAnswerView answer={ai.answer} />
      ) : (
        <p className="t-body" style={{ margin: 0, color: "var(--ink-3)" }}>
          Nothing asked yet. The figures here are already correct; this only puts them into words.
        </p>
      )}
      <div className="fms-addrow" style={{ marginTop: "var(--space-3)" }}>
        <Button variant="primary" loading={ai.loading} onClick={() => void ai.run("summary")}>
          {ai.answer ? "Ask again" : "Describe this month"}
        </Button>
        <Button onClick={() => void ai.run("patterns")}>Look for a pattern</Button>
      </div>
    </Card>
  ) : (
    <Card title={`${selWords} in a sentence`} subtitle={ai.disabled ? "Written on this device" : "Ask the model to describe it"}>
      {shownPeriodAnswer ? (
        <AiAnswerView answer={shownPeriodAnswer} />
      ) : (
        <p className="t-body" style={{ margin: 0, color: "var(--ink-3)" }}>
          Nothing asked yet. The figures here are already correct; this only puts them into words.
        </p>
      )}
      <div className="fms-addrow" style={{ marginTop: "var(--space-3)" }}>
        <Button variant="primary" loading={asking} onClick={() => void describePeriod()}>
          {shownPeriodAnswer ? "Ask again" : "Describe it"}
        </Button>
      </div>
    </Card>
  );

  const healthAndWords = (
    <>
      {health}
      {sentence}
    </>
  );

  /*
   * What the month needs, first: every part safe to spend keeps back, each
   * with what is left after it, and a tick to leave one out (owner, 17
   * December 2026: "a real insight like how much money I need to cover this
   * month ... with allocation, without allocation").
   */
  const shortCard = summary && (
    <Card title="Safe to spend, in short" subtitle="What the wallets allow, after everything due, and what you can save without going under a usual day.">
      <SafeSummaryView summary={summary} />
    </Card>
  );
  const needsCard = needs && (
    <Card title={`What ${name} needs`} subtitle="Your wallets, less each part still to pay. Untick a part to see the figure without it.">
      <MonthNeedsView needs={needs} name={name} />
    </Card>
  );

  /*
   * The Planner first, under the calendar, with its own button: below the
   * month in brief it was a screen's height down and not seen (owner, 2
   * November 2026: "I cannot see the planner in insight and budgeting").
   */
  const plannerCard = plannedHere && (
    <Card
      title={`Planner: ${name}`}
      subtitle="Not paid or moved yet, against what the budget has left"
      action={
        onOpenPlanner ? (
          <Button size="sm" onClick={onOpenPlanner}>
            Open the Planner
          </Button>
        ) : undefined
      }
    >
      <PlannedInMonth
        planned={plannedHere}
        undated={undatedHere}
        name={name}
        noPlan={t.combined.budget === 0}
        spendingLeft={t.spending.remaining}
        billsLeft={t.billsSubs.remaining}
        room={null}
        asOf={asOf}
        where="elsewhere"
      />
    </Card>
  );

  // ── The month in brief ──
  const briefCard = (
    <Card
      title={`${name} ${year} in brief`}
      subtitle={phaseWords}
      action={
        onOpenBudget ? (
          <Button size="sm" onClick={onOpenBudget}>
            Open Budget
          </Button>
        ) : undefined
      }
    >
      <div className="fms-brief">
        <div className="fms-brief-words">
          {brief.notes.length === 0 ? (
            <p className="t-body" style={{ margin: 0, color: "var(--ink-2)" }}>
              Nothing recorded for {name} yet.
            </p>
          ) : (
            <ul className="fms-month-notes">
              {/* "No budget is set" is said by the two badges and the Budgeted figure beside it. */}
              {brief.notes.filter((note) => !(t.combined.budget <= 0 && /^No budget (?:is|was) set for /.test(note))).map((note) => (
                <li key={note} className="t-body">
                  {note}
                </li>
              ))}
            </ul>
          )}
          <div className="fms-brief-tracks">
            <Track label="Spending" spent={t.spending.spent} budget={t.spending.budget} pace={pace} />
            <Track label="Bills and subscriptions" spent={t.billsSubs.spent} budget={t.billsSubs.budget} pace={pace} />
          </div>
        </div>
        {/* Six figures, each with a line under it, in three columns or two: always whole rows. */}
        <div className="fms-brief-figs">
          <Fig label="Came in" value={brief.cameIn} tone="var(--flow-revenue-text)" hint="Income, not starting balances" />
          <Fig label="Went out" value={brief.wentOut} tone="var(--flow-spending-text)" hint="Everything the budget counts" />
          <Fig
            label={brief.kept < 0 ? "More out than in" : "Kept"}
            value={brief.kept}
            signed
            hint={brief.cameIn <= 0 ? "No income" : brief.kept < 0 ? `${Math.round((-brief.kept / brief.cameIn) * 100)}% more went out than came in` : `${Math.round((brief.kept / brief.cameIn) * 100)}% of what came in`}
          />
          <Fig
            label="Budgeted"
            value={t.combined.budget}
            hint={
              t.combined.budget <= 0
                ? "No budget set"
                : t.combined.remaining < 0
                  ? `${formatMoney(-t.combined.remaining)} over`
                  : `${formatMoney(t.combined.remaining)} left`
            }
          />
          <Fig label="Wallets" value={brief.wallets} hint={brief.phase === "past" ? "At the end of the month" : "Today"} />
          <Fig label="Savings and reserves" value={brief.savings} hint={brief.phase === "past" ? "At the end of the month" : "Today"} />
        </div>
      </div>
    </Card>
  );

  const burnChart = (height: number | undefined): ReactNode =>
    burn && (
      <AreaChart
        key={monthStart}
        height={height}
        labels={burn.points.map((p) => p.label)}
        titles={burn.points.map((p) => p.title)}
        series={[
          { name: "Spent so far", values: burn.spent, colour: "var(--flow-spending)" },
          ...(burn.budget > 0 ? [{ name: "Budget pace", values: burn.pace, colour: "var(--ink-3)", guide: true }] : []),
        ]}
        note={(i) => {
          const spent = burn.spent[i];
          if (spent === undefined) return "Still ahead";
          const day = burn.points[i]?.spent ?? 0;
          const gap = burn.budget > 0 ? (burn.pace[i] ?? 0) - spent : null;
          return `${formatMoney(day)} that day${
            gap === null ? "" : gap >= 0 ? `, ${formatMoney(gap)} under the pace` : `, ${formatMoney(-gap)} over the pace`
          }`;
        }}
        onPick={(i) => {
          const p = burn.points[i];
          if (!p) return;
          setPick({ picked: { start: p.start, end: p.end }, anchor: null });
          showPanel();
        }}
        pickLabel={(i) => `Read ${burn.points[i]?.title ?? "that day"}`}
      />
    );
  const burnCard = burn && (
    <Card
      title={`Spending through ${name}`}
      subtitle={
        burn.budget > 0
          ? "Running total by day, against an even pace to the budget"
          : "Running total by day. Set a budget to compare it with a pace."
      }
    >
      {two ? (
        <FillHeight className="fms-plot fms-plot--low" grow={320}>
          {burnChart}
        </FillHeight>
      ) : (
        burnChart(undefined)
      )}
    </Card>
  );

  const linesCard = safe ? (
    /*
     * Line by line: the figure itself is in "Safe to spend, in short"
     * above, so it is not said a second time here (owner, 21 December
     * 2026: "cleaner ... and sync").
     */
    <Card title="Safe to spend, line by line" subtitle="Each amount the wallets keep back, in order, and what is left">
      <div className="fms-month-lines" data-air>
        <Row label="In your wallets" value={safe.wallets} />
        {open.map((b) => (
          <Row
            key={`bill-${b.item}`}
            label={b.daysToDue === undefined ? b.item : `${b.item}, ${whenWords(b.daysToDue).toLowerCase()}`}
            value={-b.amount}
            quiet
          />
        ))}
        {brief.debts
          .filter((d) => d.kind === "payable")
          .map((d) => (
            <Row key={`debt-${d.debtId}`} label={`${d.name}, ${whenWords(d.daysToDue).toLowerCase()}`} value={-d.amount} quiet />
          ))}
        {/* Plans and allocations set aside: without them the lines did not add up to the figure under them. */}
        {safe.plansDue
          .filter((p) => p.left > 0)
          .map((p) => (
            <Row key={`plan-${p.id}`} label={`${p.title}, planned`} value={-p.left} quiet />
          ))}
        {(safe.allocations?.lines ?? [])
          .filter((l) => l.held > 0)
          .map((l) => (
            <Row key={`alloc-${l.line.id}`} label={`${l.name}, allocated`} value={-l.held} quiet />
          ))}
        {/* Next month's first days, which the money has to last into (owner, 2 December 2026). */}
        {safe.ahead.map((a, i) => (
          <Row
            key={`ahead-${a.kind}-${a.name}-${i}`}
            label={a.kind === "allocation" ? `${a.name}, allocated to ${onDayWords(a.dueOn)}` : a.kind === "plan" ? `${a.name}, planned ${onDayWords(a.dueOn)}` : `${a.name}, ${onDayWords(a.dueOn)}`}
            value={-a.amount}
            quiet
          />
        ))}
        <Row label={`Safe to spend ${lastsWords(safe, brief.month)}`} value={safe.safe} strong />
        {safe.daysLeft > 1 && <Row label={`Then a day, ${lastsWords(safe, brief.month)}`} value={safe.perDayAfter} quiet />}
        {/* Nothing held back for plans or allocations, for plans made ahead of money still to come (8 December 2026). */}
        {safe.beforePlans && <Row label={`${BILLS_ONLY_LABEL}, today`} value={safe.beforePlans.perDay} quiet />}
        {safe.budgetLeft !== null && <Row label="Left in the spending budget" value={safe.budgetLeft} quiet />}
      </div>
      {safe.habits.length > 0 && (
        <div style={{ marginTop: "var(--space-4)" }}>
          <div className="t-label" style={{ color: "var(--ink-2)", marginBottom: "var(--space-2)" }}>
            Usually spent before the month ends
          </div>
          <div className="fms-month-lines" data-air>
            {safe.habits.map((h) => (
              <Row
                key={h.name}
                label={`${h.name}, ${h.nextOn <= asOf ? "about now" : `around ${shortDay(h.nextOn)}`}`}
                value={h.amount}
                quiet
              />
            ))}
          </div>
        </div>
      )}
    </Card>
  ) : (
    <Card
      title={brief.phase === "past" ? "How it ended" : "Planned"}
      subtitle={brief.phase === "past" ? `${name} against its budget` : `${name} has not started`}
    >
      <div className="fms-month-lines" data-air>
        <Row label="Budgeted" value={t.combined.budget} />
        <Row label={brief.phase === "past" ? "Spent" : "Spent so far"} value={t.combined.spent} />
        {t.combined.budget > 0 && (
          <Row
            label={t.combined.remaining < 0 ? "Over the budget by" : "Left unspent"}
            value={Math.abs(t.combined.remaining)}
            strong
            tone={t.combined.remaining < 0 ? "var(--over)" : undefined}
          />
        )}
        <Row label={brief.kept < 0 ? "More out than in" : "Kept"} value={brief.kept} signed strong />
      </div>
      {/* How the month's allocations went: used, not used, over (docs/17, A7). */}
      {allocations.lines.some((l) => !l.twinOf) && (
        <div className="fms-month-lines" data-air style={{ marginTop: "var(--space-4)" }}>
          <Row label={brief.phase === "past" ? "Allocated" : "Allocated for the month"} value={allocations.allocated} />
          {allocations.lines
            .filter((l) => !l.twinOf)
            .map((l) => (
              <Row
                key={l.line.id}
                label={l.over > 0 ? `${l.name}, over by` : brief.phase === "past" ? `${l.name}, not used` : `${l.name}, of ${formatMoney(l.line.amount)}`}
                value={l.over > 0 ? l.over : Math.max(0, l.left)}
                quiet
                tone={l.over > 0 ? "var(--over)" : undefined}
              />
            ))}
        </div>
      )}
    </Card>
  );

  const billsCard = (
    <Card
      title="Bills and subscriptions"
      subtitle={
        brief.bills.bills.length === 0
          ? `None expected in ${name}`
          : `${paid.length} of ${brief.bills.bills.length} paid, ${formatMoney(brief.bills.paid)}${
              brief.bills.stillExpected > 0 ? `, and ${formatMoney(brief.bills.stillExpected)} still to come` : ""
            }`
      }
    >
      {brief.bills.bills.length === 0 ? (
        <EmptyState message="No bill has been paid in the two months before this one, so there is nothing to expect yet." />
      ) : (
        <div className="fms-billgroups">
          {open.length > 0 && (
            <section>
              <div className="t-label" style={{ color: "var(--ink-2)", marginBottom: "var(--space-2)" }}>
                Still to pay
              </div>
              <ul className="fms-duelist" data-air>
                {open.map((b) => (
                  <li key={b.item} className="fms-duerow">
                    <div className="fms-duerow-text">
                      <span className="t-body-strong fms-truncate">{b.item}</span>
                      <span className="t-caption" style={{ color: b.state === "late" ? "var(--over)" : "var(--ink-3)" }}>
                        {whenWords(b.daysToDue)}
                        {b.dueOn ? `, ${shortDay(b.dueOn)}` : ""}
                      </span>
                    </div>
                    <div className="fms-duerow-end">
                      <Money value={b.amount} size="s" />
                      {onRecordBill && (
                        <Button size="sm" onClick={() => onRecordBill(b)}>
                          Record
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {paid.length > 0 && (
            <section>
              <div className="t-label" style={{ color: "var(--ink-2)", marginBottom: "var(--space-2)" }}>
                Paid
              </div>
              <div className="fms-month-lines" data-air>
                {paid.map((b) => (
                  // A payment with no date on it is named alone, not "Water," with nothing after the comma.
                  <Row key={b.item} label={b.paidOn ? `${b.item}, ${shortDay(b.paidOn)}` : b.item} value={b.amount} />
                ))}
              </div>
            </section>
          )}
          {missed.length > 0 && (
            <section>
              <div className="t-label" style={{ color: "var(--ink-2)", marginBottom: "var(--space-2)" }}>
                {brief.phase === "past" ? "Not paid in the month" : "Expected"}
              </div>
              <div className="fms-month-lines" data-air>
                {missed.map((b) => (
                  <Row key={b.item} label={b.item} value={b.amount} quiet />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
      {brief.bills.neverPaid.length > 0 && (
        <p className="t-micro" style={{ margin: "var(--space-3) 0 0", color: "var(--ink-3)" }}>
          Never paid, so not expected: {brief.bills.neverPaid.join(", ")}.
        </p>
      )}
    </Card>
  );

  /*
   * One under the other on a phone, in the order they are read. With room for
   * two columns each is its own stack: what the money has to do on one side,
   * the figures behind it on the other, and the chart takes the height its
   * neighbour needs, so no card stands half empty beside a longer one (owner,
   * 22 December 2026: "i dont like gaps make eveyhting adaptive").
   */
  const monthCards =
    beside && shortCard && needsCard ? (
      <>
        <div className="fms-cols fms-cols--table" data-columns>
          <div className="fms-col" data-column>
            {shortCard}
            {plannerCard}
            {billsCard}
            {burnCard}
          </div>
          <div className="fms-col" data-column>
            {needsCard}
            {linesCard}
          </div>
        </div>
        {briefCard}
        {healthAndWords}
      </>
    ) : (
      <>
        {shortCard}
        {needsCard}
        {plannerCard}
        {briefCard}
        {two ? (
          <>
            <div className="fms-cols" data-columns>
              <div className="fms-col" data-column>
                {burnCard}
                {billsCard}
              </div>
              <div className="fms-col" data-column>
                {linesCard}
                {health}
              </div>
            </div>
            {sentence}
          </>
        ) : (
          <>
            {burnCard}
            {linesCard}
            {billsCard}
            {healthAndWords}
          </>
        )}
      </>
    );

  const budgetChart = (height: number | undefined): ReactNode => (
    <BarChart
      height={height}
      labels={budgetMonths.map((m) => (getYear(sel.start) === getYear(sel.end) ? MONTH_NAMES_SHORT[m.month - 1]! : `${MONTH_NAMES_SHORT[m.month - 1]} ${String(m.year).slice(2)}`))}
      titles={budgetMonths.map((m) => `${monthName(m.month)} ${m.year}`)}
      budget={budgetMonths.map((m) => m.budget)}
      actual={budgetMonths.map((m) => m.spent)}
      onPick={(i) => {
        const m = budgetMonths[i];
        if (!m) return;
        setPeriod({ kind: "month", year: m.year, month: m.month });
        showPanel();
      }}
      pickLabel={(i) => `Open ${monthName(budgetMonths[i]?.month ?? 1)} ${budgetMonths[i]?.year ?? ""} on the calendar`}
    />
  );
  const budgetCard = (
    <Card
      title="Budget against spending"
      subtitle={
        budgetMonths.length === 1
          ? `${monthName(budgetMonths[0]!.month)} ${budgetMonths[0]!.year}, the whole month's budget`
          : `Each month ${selWords} touches, its whole budget`
      }
      action={
        onOpenBudget ? (
          <Button size="sm" onClick={onOpenBudget}>
            Open Budget
          </Button>
        ) : undefined
      }
    >
      <div className="fms-spanfigs">
        <Fig label="Budgeted" value={budgetTotal} hint={budgetTotal > 0 ? `${budgetMonths.length} ${budgetMonths.length === 1 ? "month" : "months"}` : "No budget set"} />
        <Fig label="Spent" value={budgetSpent} tone="var(--flow-spending-text)" hint="What the budget counts" />
        <Fig
          label={budgetSpent > budgetTotal && budgetTotal > 0 ? "Over by" : "Left"}
          value={Math.abs(budgetTotal - budgetSpent)}
          tone={budgetSpent > budgetTotal && budgetTotal > 0 ? "var(--over)" : undefined}
          hint={monthsOver > 0 ? `${monthsOver} ${monthsOver === 1 ? "month" : "months"} over` : budgetTotal > 0 ? "No month over" : ""}
        />
      </div>
      {two ? (
        <FillHeight className="fms-plot" grow={300}>
          {budgetChart}
        </FillHeight>
      ) : (
        budgetChart(undefined)
      )}
    </Card>
  );
  const paidCard = (
    <Card
      title="Bills and subscriptions paid"
      subtitle={
        billsPaid.length === 0
          ? `None in ${selWords}`
          : `${formatMoney(billsPaid.reduce((s, b) => s + b.total, 0))} in ${billsPaid.reduce((s, b) => s + b.times, 0)} payments`
      }
    >
      {billsPaid.length === 0 ? (
        <EmptyState message="No bill or subscription was paid in this stretch. Pick a longer one above." />
      ) : (
        <div className="fms-month-lines" data-air>
          {billsPaid.map((b) => (
            <Row
              key={`${b.category}-${b.item}`}
              label={
                <>
                  {b.item}
                  <span style={{ color: "var(--ink-3)" }}>
                    {" "}
                    · {b.category === "Subscriptions" ? "Subscription" : "Bill"}, {b.times === 1 ? `paid ${shortDay(b.last)}` : `${b.times} times, last ${shortDay(b.last)}`}
                  </span>
                </>
              }
              value={b.total}
            />
          ))}
        </div>
      )}
    </Card>
  );
  const spanCards = two ? (
    <div className="fms-cols" data-columns>
      <div className="fms-col" data-column>
        {budgetCard}
        {health}
      </div>
      <div className="fms-col" data-column>
        {paidCard}
        {sentence}
      </div>
    </div>
  ) : (
    <>
      {budgetCard}
      {paidCard}
      {healthAndWords}
    </>
  );

  return (
    <div ref={page} className="fms-dash">
      {periodBar}

      <section className="fms-ical" aria-label={`${periodWords(period)}, and what the pick holds`}>
        {period.kind === "month" ? calendar : chart}
        {panel}
      </section>

      {period.kind === "month" ? monthCards : spanCards}

      {/*
        Where a difference went (owner, 2026-09-17): an account holds a
        different amount than the ledger says, and this finds the entries
        that explain it. Here, with typed figures and pasted history; in the
        chat, with screenshots.
      */}
      {onAdd && onEditRow && onBin && (
        <Investigate
          transactions={transactions}
          reference={reference}
          accounts={settings.accounts}
          asOf={asOf}
          onAdd={onAdd}
          onEditRow={onEditRow}
          onEditRowAs={onEditRowAs}
          onBin={onBin}
          {...(ai.disabled
            ? {}
            : {
                onAsk: async (finding: string) => {
                  /*
                   * The finding goes in the question, not in the context: it
                   * is already worked out, and the model is being asked to
                   * read it rather than to recompute it from the ledger.
                   */
                  const answer = await ai.ask("chat", {
                    question: [
                      "An account does not match my ledger. The app has already worked this out and every figure in it is correct:",
                      finding,
                      "",
                      "In three sentences at most: which of these is most likely, given what I usually do, and what should I check first? Do not add anything up, and do not repeat the figures back to me.",
                    ].join(String.fromCharCode(10)),
                  });
                  return answer.text;
                },
              })}
        />
      )}

      <p className="t-caption" style={{ color: "var(--ink-3)", textAlign: "center", margin: 0 }}>
        Figures as of {formatMedium(asOf)}
      </p>
    </div>
  );
}

/** A figure at the top of the calendar's panel. */
function IFig({
  label,
  value,
  tone,
  hint,
  signed,
}: {
  label: string;
  value: Centavos;
  tone?: string | undefined;
  hint?: string | undefined;
  signed?: boolean | undefined;
}) {
  return (
    <div className="fms-ical-fig">
      <span className="t-label">{label}</span>
      <Money value={value} size="l" tone={tone} signed={signed} />
      {hint && <span className="t-caption">{hint}</span>}
    </div>
  );
}

function Fig({
  label,
  value,
  tone,
  signed,
  hint,
}: {
  label: string;
  value: Centavos;
  tone?: string | undefined;
  signed?: boolean | undefined;
  hint?: string | undefined;
}) {
  return (
    <div className="fms-budgetstat">
      <span className="t-label" style={{ color: "var(--ink-2)" }}>
        {label}
      </span>
      <Money value={value} size="m" signed={signed} tone={tone} />
      {hint && (
        <span className="t-caption" style={{ color: "var(--ink-3)" }}>
          {hint}
        </span>
      )}
    </div>
  );
}

function Row({
  label,
  value,
  strong,
  quiet,
  signed,
  tone,
}: {
  label: ReactNode;
  value: Centavos;
  strong?: boolean | undefined;
  quiet?: boolean | undefined;
  signed?: boolean | undefined;
  tone?: string | undefined;
}) {
  return (
    <div className="fms-line">
      <span className={strong ? "t-body-strong" : "t-caption"} style={{ color: quiet ? "var(--ink-3)" : "var(--ink-2)" }}>
        {label}
      </span>
      <Money value={value} size="s" signed={signed} tone={tone ?? (quiet ? "var(--ink-3)" : undefined)} />
    </div>
  );
}

function Track({ label, spent, budget, pace }: { label: string; spent: Centavos; budget: Centavos; pace?: number | undefined }) {
  const over = budget > 0 && spent > budget;
  return (
    <div className="fms-brief-track">
      <div className="fms-rankhead">
        <span className="t-body-strong fms-rankname">{label}</span>
        <StatusPill status={budget <= 0 ? "none" : over ? "over" : "ok"}>
          {budget <= 0 ? "No budget" : over ? `${formatMoney(spent - budget)} over` : `${formatMoney(budget - spent)} left`}
        </StatusPill>
      </div>
      {budget > 0 && <ProgressBar value={spent} max={budget} {...(pace !== undefined ? { pace } : {})} />}
      <span className="t-caption" style={{ color: "var(--ink-3)" }}>
        {formatMoney(spent)} spent{budget > 0 ? ` of ${formatMoney(budget)}` : ""}
      </span>
    </div>
  );
}
