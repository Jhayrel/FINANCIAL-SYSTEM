/**
 * Allocations: money set aside, for one month, for one kind of spending that
 * happens again and again in it (docs/17-ALLOCATIONS.md).
 *
 * The owner, 4 November 2026, with the notes they kept by hand: "800 - gas
 * for 4 weeks 200 per week", "the goal is to set aside a plan budget like
 * example for gas 1200 and 300 per week". Nothing here is stored but the
 * lines themselves: what was spent against each is worked out from the ledger
 * every time, so an edit, a bin or a restore moves the money at once (A4).
 *
 * Not `allocation.ts`, which is the older daily split of safe to spend (spec
 * rule 5.7) and a different thing.
 *
 * Pure: no React, no storage. Money is integer centavos throughout.
 */
import { spreadCovered } from "./covers";
import { addDays, dayOfWeek, daysInMonth, firstOfMonth, formatMedium, lastOfMonth, monthName, WEEKDAY_NAMES } from "./dates";
import { formatMoney, MAX_MONEY, type Centavos } from "./money";
import { costOf } from "./totals";
import type { IsoDate, ReferenceLists, Transaction } from "./types";

/**
 * How the month's amount is made up, and the pace it is checked against (A6):
 * a week, a time, or set days of the week ("the gym on Tuesday and Thursday
 * only", owner, 9 November 2026).
 */
export type AllocationPace = "week" | "time" | "day";

/** A month a line was marked done in, and the day: it holds nothing more that month (A7). */
export interface AllocationDone {
  readonly month: string;
  readonly on: IsoDate;
}

export interface AllocationLine {
  readonly id: string;
  /** The month it is for: "2026-11". */
  readonly month: string;
  /** What the owner calls it. The kind when not given. */
  readonly name: string;
  /** The kind of spending whose entries count against it (a spending type). */
  readonly kind: string;
  /** Only entries of that kind whose description or notes say one of these, comma between. Empty for every entry of it. */
  readonly words: string;
  /** For the whole month. */
  readonly amount: Centavos;
  /** "₱300.00 a week": each, and how many (A6). Absent for a plain monthly amount. */
  readonly each?: Centavos | undefined;
  readonly times?: number | undefined;
  readonly per?: AllocationPace | undefined;
  /** For a "day" pace: the days of the week, 0 for Sunday to 6 for Saturday. */
  readonly days?: readonly number[] | undefined;
  /**
   * For a "day" pace made after its month began: the first day it counts
   * from. The days before it were never in it, and neither is what was spent
   * on them (A6).
   */
  readonly from?: IsoDate | undefined;
  /** Every month from `month` on, until `until` when set, rather than this month only (A12). */
  readonly repeat?: boolean | undefined;
  /** The last month a repeating line holds: "2027-03". */
  readonly until?: string | undefined;
  /** A repeating line removed from this month on: the months before keep it (A12). */
  readonly stoppedFrom?: string | undefined;
  /** The day it was stopped, for the Bin's list. Absent on a line stopped before 22 December 2026. */
  readonly stoppedOn?: IsoDate | undefined;
  /**
   * A stop moved earlier: the month it was stopped from before. Put back
   * returns to that stop rather than holding in every month again, so a line
   * stopped from December, then from November, comes back for November only.
   */
  readonly laterStop?: string | undefined;
  /** The day that later stop was made, so going back to it does not lose when it was. */
  readonly laterStopOn?: IsoDate | undefined;
  /** The months it was marked done in (A7). */
  readonly done?: readonly AllocationDone[] | undefined;
  /** Where it is paid from, for "need to withdraw" (A11). Empty when not said. */
  readonly wallet: string;
  /** The day it was made. */
  readonly createdOn: IsoDate;
  /**
   * The day it was removed: kept, shown under Removed, and put back with one
   * press, as a skipped plan is (A7; owner, 8 November 2026: "in planner even
   * the skip can see and I can pull it back"). A removed line holds nothing.
   */
  readonly removedOn?: IsoDate | undefined;
}

/** What the form and the chat hand in. */
export interface AllocationInput {
  readonly name?: string | undefined;
  readonly kind: string;
  readonly words?: string | undefined;
  readonly amount: Centavos | null;
  readonly each?: Centavos | null | undefined;
  readonly times?: number | null | undefined;
  readonly per?: AllocationPace | undefined;
  readonly days?: readonly number[] | undefined;
  /** Every month from its month on; with `until`, up to that month. */
  readonly repeat?: boolean | undefined;
  readonly until?: string | undefined;
  readonly wallet?: string | undefined;
}

/**
 * One change to the allocations, from Budget or the chat: the one path every
 * change takes. `month` is the month on screen: a repeating line changed or
 * removed there is changed from that month on, never in the months before.
 */
export type AllocationChange =
  | { readonly kind: "add"; readonly month: string; readonly input: AllocationInput }
  | { readonly kind: "edit"; readonly id: string; readonly input: AllocationInput; readonly month?: string | undefined }
  | { readonly kind: "remove"; readonly id: string; readonly month?: string | undefined }
  | { readonly kind: "restore"; readonly id: string; readonly month?: string | undefined }
  | { readonly kind: "done"; readonly id: string; readonly month: string }
  | { readonly kind: "undone"; readonly id: string; readonly month: string }
  /** `only`: the lines of `from` to copy, by id, from those `copyPlan` offers; without it, the ones it copies on its own. */
  | { readonly kind: "copy"; readonly from: string; readonly to: string; readonly only?: readonly string[] | undefined };

export const MAX_LINES_A_MONTH = 30;
const MAX_AMOUNT: Centavos = MAX_MONEY;

/** "2026-11" from a day. */
export const monthOfDay = (d: IsoDate): string => d.slice(0, 7);

/** "November 2026". */
export function monthWords(ym: string): string {
  return `${monthName(Number(ym.slice(5, 7)))} ${ym.slice(0, 4)}`;
}

/** The month before: "2026-10" for "2026-11", "2025-12" for "2026-01". */
export function monthBefore(ym: string): string {
  const y = Number(ym.slice(0, 4));
  const m = Number(ym.slice(5, 7));
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

/** The month after. */
export function monthAfter(ym: string): string {
  const y = Number(ym.slice(0, 4));
  const m = Number(ym.slice(5, 7));
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

/** Whether a line is for a month: its own, or a later one it repeats into, before it was stopped (A12). */
export function covers(l: Pick<AllocationLine, "month" | "repeat" | "until" | "stoppedFrom">, ym: string): boolean {
  if (l.month === ym) return !(l.stoppedFrom && ym >= l.stoppedFrom);
  if (!l.repeat || ym < l.month) return false;
  if (l.until && ym > l.until) return false;
  return !(l.stoppedFrom && ym >= l.stoppedFrom);
}

/** The lines of one month that hold money, in the order they were made. Removed lines are not among them. */
export function linesIn(lines: readonly AllocationLine[] | undefined, ym: string): AllocationLine[] {
  return (lines ?? []).filter((l) => !l.removedOn && covers(l, ym));
}

/**
 * The lines of one month that were removed, newest removed first: shown under
 * Removed, each to put back. A repeating line stopped from this month is among
 * them; the months before it still have it.
 */
export function removedIn(lines: readonly AllocationLine[] | undefined, ym: string): AllocationLine[] {
  return (lines ?? [])
    .filter((l) => (l.month === ym && l.removedOn) || (!l.removedOn && l.stoppedFrom === ym))
    .sort((a, b) => (b.removedOn ?? b.stoppedFrom ?? "").localeCompare(a.removedOn ?? a.stoppedFrom ?? ""));
}

/** Every removed line, every month: the Bin lists them with the entries (docs/17 A7). */
export function removedLines(lines: readonly AllocationLine[] | undefined): AllocationLine[] {
  return (lines ?? []).filter((l) => l.removedOn || l.stoppedFrom).sort((a, b) => (b.removedOn ?? `${b.stoppedFrom}-01`).localeCompare(a.removedOn ?? `${a.stoppedFrom}-01`));
}

// ── Days of the week (A6) ─────────────────────────────────────────────────

/** The days of the week, Monday first, as the form lists them. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

/** Days of the week cleaned: whole numbers 0 to 6, once each, Monday first. */
export function cleanDays(days: readonly unknown[] | undefined): number[] {
  const set = new Set((days ?? []).filter((d): d is number => typeof d === "number" && Number.isInteger(d) && d >= 0 && d <= 6));
  return WEEK_ORDER.filter((d) => set.has(d));
}

/** "Tuesday and Thursday", "Monday, Wednesday and Friday", "every day". */
export function daysWords(days: readonly number[], short = false): string {
  const clean = cleanDays(days);
  if (clean.length === 7) return "every day";
  const names = clean.map((d) => (short ? WEEKDAY_NAMES[d]!.slice(0, 3) : WEEKDAY_NAMES[d]!));
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** Where a "day" line starts counting in a month: the day it says it counts from, in its own month; else the 1st. */
export function startIn(l: Pick<AllocationLine, "month" | "from">, ym: string): IsoDate {
  const first = `${ym}-01`;
  return l.from && l.month === ym && l.from.slice(0, 7) === ym && l.from > first ? l.from : first;
}

/** The dates in a month on those days of the week, from a day on. */
export function scheduledDates(ym: string, days: readonly number[], from?: IsoDate): IsoDate[] {
  const y = Number(ym.slice(0, 4));
  const m = Number(ym.slice(5, 7));
  const want = new Set(cleanDays(days));
  const out: IsoDate[] = [];
  const last = lastOfMonth(y, m);
  for (let d = from && from.slice(0, 7) === ym ? from : firstOfMonth(y, m); d <= last; d = addDays(d, 1)) {
    if (want.has(dayOfWeek(d))) out.push(d);
  }
  return out;
}

/** How many times a line comes in a month: its days there for a "day" pace, else what was said. */
export function timesIn(l: Pick<AllocationLine, "per" | "days" | "times" | "month" | "from">, ym: string): number | undefined {
  if (l.per === "day") return scheduledDates(ym, l.days ?? [], startIn(l, ym)).length;
  return l.times;
}

/** What a line comes to in a month: its days there times each for a "day" pace, else its amount. */
export function amountIn(l: AllocationLine, ym: string): Centavos {
  if (l.per === "day" && l.each) return l.each * (timesIn(l, ym) ?? 0);
  return l.amount;
}

/** The line as one month sees it: the amount and times of that month. */
function forMonth(l: AllocationLine, ym: string): AllocationLine {
  if (l.per !== "day") return l;
  const times = timesIn(l, ym) ?? 0;
  return { ...l, times, amount: (l.each ?? 0) * times };
}

/** The day a line was marked done in a month, or null. */
export function doneOn(l: Pick<AllocationLine, "done">, ym: string): IsoDate | null {
  return l.done?.find((d) => d.month === ym)?.on ?? null;
}

/** The words a line looks for, lower case. Each matches at the start of a word: "gym" finds "gym" and "gyms", never "agym". */
function wordsOf(line: Pick<AllocationLine, "words">): string[] {
  return line.words
    .split(/[,;]+/)
    .map((w) => w.trim().toLowerCase())
    .filter((w) => w.length > 0);
}

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Whether an entry counts against a line: its kind, and one of its words when it has any (A4). */
export function countsAgainst(t: Pick<Transaction, "item" | "description" | "notes">, line: Pick<AllocationLine, "kind" | "words">): boolean {
  if (t.item.trim().toLowerCase() !== line.kind.trim().toLowerCase()) return false;
  const words = wordsOf(line);
  if (words.length === 0) return true;
  const said = `${t.description} ${t.notes}`.toLowerCase();
  return words.some((w) => new RegExp(`(?<![a-z0-9])${escape(w)}`, "i").test(said));
}

/** A line's kind and words, as one key: two live lines with the same key in a month are the same allocation twice. */
export function lineKey(line: Pick<AllocationLine, "kind" | "words">): string {
  return `${line.kind.trim().toLowerCase()}|${wordsOf(line).join(",")}`;
}

/**
 * The one line an entry counts against (A4): the first made whose words it
 * says, else the line for the whole kind. Never two: Self Care for everything
 * and Gym for "gym" are two envelopes, and a gym entry counted against both
 * took its cost out of both, so spending ₱100.00 at the gym raised safe to
 * spend by ₱100.00 (scenario analysis, 9 November 2026).
 */
export function lineFor<L extends Pick<AllocationLine, "kind" | "words">>(t: Pick<Transaction, "item" | "description" | "notes">, lines: readonly L[]): L | null {
  const ofKind = lines.filter((l) => l.kind.trim().toLowerCase() === t.item.trim().toLowerCase());
  return ofKind.find((l) => wordsOf(l).length > 0 && countsAgainst(t, l)) ?? ofKind.find((l) => wordsOf(l).length === 0) ?? null;
}

/** The name the owner sees: theirs, else the kind with its words. */
export function lineName(line: Pick<AllocationLine, "name" | "kind" | "words">): string {
  if (line.name.trim()) return line.name.trim();
  const words = wordsOf(line);
  return words.length > 0 ? `${line.kind} (${words.join(", ")})` : line.kind;
}

/** The week of the month a day falls in: 1 for the 1st to the 7th ... 5 for the 29th on (A6). */
export function weekOfMonth(d: IsoDate): number {
  return Math.floor((Number(d.slice(8, 10)) - 1) / 7) + 1;
}

/** The days of a week of the month, the pace's last week running to the month's end. */
export function weekDays(ym: string, week: number, weeksInPace: number): { readonly from: IsoDate; readonly to: IsoDate } {
  const y = Number(ym.slice(0, 4));
  const m = Number(ym.slice(5, 7));
  const days = daysInMonth(y, m);
  const fromDay = (week - 1) * 7 + 1;
  // Four weeks of a 30 day month: the fourth runs to the 30th.
  const toDay = week >= weeksInPace ? days : Math.min(days, week * 7);
  const pad = (n: number): string => String(n).padStart(2, "0");
  return { from: `${ym}-${pad(Math.min(fromDay, days))}`, to: `${ym}-${pad(toDay)}` };
}

export interface AllocationWeek {
  /** 1 to the number of weeks in the pace. */
  readonly index: number;
  readonly from: IsoDate;
  readonly to: IsoDate;
  /** This week's share: each. */
  readonly share: Centavos;
  readonly spent: Centavos;
  /** Share less spent; negative when past it. */
  readonly left: Centavos;
}

/** A "day" pace in the running month: its days, the next one, and today's share when today is one. */
export interface AllocationDays {
  /** Every day of the month it is for, from the day it counts from. */
  readonly dates: readonly IsoDate[];
  /** The next of them from today, today included; null when none is left. */
  readonly next: IsoDate | null;
  /** How many are left, today included. */
  readonly toCome: number;
  /** Today is one of its days: today's share, spent and left. */
  readonly today: { readonly share: Centavos; readonly spent: Centavos; readonly left: Centavos } | null;
}

export interface AllocationStatus {
  /** The line as this month sees it: a "day" line's amount and times are this month's. */
  readonly line: AllocationLine;
  readonly name: string;
  /** What counts against it this month. */
  readonly spent: Centavos;
  /** Amount less spent; negative when over. */
  readonly left: Centavos;
  /** How far past it, 0 when not. */
  readonly over: Centavos;
  /** What it holds out of safe to spend: only in the running month, never below zero, plans inside counted once (A5). */
  readonly held: Centavos;
  /** How many entries counted. */
  readonly entries: number;
  /** Counted today, and how much of that the allocation covered (A5: today's share is not used by it). */
  readonly spentToday: Centavos;
  readonly coveredToday: Centavos;
  /** The week running, for a "week" pace in the running month. */
  readonly week: AllocationWeek | null;
  /** For a "time" pace: how many times used of how many. For a "day" pace: how many days had spending. */
  readonly timesUsed: number | null;
  /**
   * Each use counted against it this month, oldest first: an entry over
   * several days is one use, at its whole cost. What "the 5 November session
   * cost more than its share" is read from (`allocationAsk.ts`, `timesWords`).
   */
  readonly uses?: readonly { readonly date: IsoDate; readonly cost: Centavos }[];
  /** For a "day" pace in the running month. */
  readonly days: AllocationDays | null;
  /** The day it was marked done this month: it holds nothing more, and what it had left is free (A7). */
  readonly done: IsoDate | null;
  /** Plans of the same kind this month, held inside this allocation rather than twice (A5). */
  readonly plansInside: readonly { readonly id: string; readonly title: string; readonly left: Centavos }[];
  /**
   * The name of the line made before it with the same kind and words, when
   * this one repeats it: two phones adding Gas offline, or a merge. It holds
   * nothing and counts nothing, and is reported to be removed (A7), never
   * removed by itself.
   */
  readonly twinOf: string | null;
}

/** A plan as the allocations need it: its kind, its title and notes, what is left and whether it counts this month. */
export interface PlanHold {
  readonly id: string;
  readonly title: string;
  readonly item: string;
  readonly notes: string;
  readonly left: Centavos;
  readonly counts: boolean;
}

export interface MonthAllocations {
  readonly month: string;
  /** "running", "past" or "ahead", from the day it is read on. */
  readonly phase: "running" | "past" | "ahead";
  readonly lines: readonly AllocationStatus[];
  readonly allocated: Centavos;
  readonly spent: Centavos;
  /** What every line holds, together: what safe to spend loses (A5). */
  readonly held: Centavos;
  /** Over, together. */
  readonly over: Centavos;
  /** Unused, together: what was left when a past month ended. */
  readonly unused: Centavos;
  /** Covered today, together. */
  readonly coveredToday: Centavos;
  /** The plans held inside allocations, by id: the Planner's hold leaves these out (A5). */
  readonly plansInside: ReadonlySet<string>;
}

/**
 * The month's allocations against the ledger.
 *
 * `rows` are the rows the budget reads (an entry over several days is a row a
 * day), so an allocation agrees with the Budget screen to the centavo.
 */
export function monthAllocations(
  lines: readonly AllocationLine[] | undefined,
  rows: readonly Transaction[],
  ym: string,
  asOf: IsoDate,
  plans: readonly PlanHold[] = [],
  /** The wallets today's share is spent from: only what left them is covered today (A5). All when not given. */
  spendingWallets?: ReadonlySet<string>,
): MonthAllocations {
  // In the order they were made, so "the first made" means the same thing on every device.
  const mine = linesIn(lines, ym).sort((a, b) => a.createdOn.localeCompare(b.createdOn));
  const firstOfKey = new Map<string, AllocationLine>();
  for (const l of mine) if (!firstOfKey.has(lineKey(l))) firstOfKey.set(lineKey(l), l);
  const counting = mine.filter((l) => firstOfKey.get(lineKey(l)) === l);
  const now = monthOfDay(asOf);
  const phase = ym === now ? "running" : ym < now ? "past" : "ahead";
  const y = Number(ym.slice(0, 4));
  const m = Number(ym.slice(5, 7));
  const from = firstOfMonth(y, m);
  const to = lastOfMonth(y, m);
  const inMonth = mine.length === 0 ? [] : rows.filter((t) => t.date >= from && t.date <= to && !(t as Transaction & { deletedAt?: string }).deletedAt && costOf(t) > 0);
  const taken = new Set<string>();
  const byLine = new Map<string, Transaction[]>();
  for (const t of inMonth) {
    const l = lineFor(t, counting);
    if (l) byLine.set(l.id, [...(byLine.get(l.id) ?? []), t]);
  }
  const statuses: AllocationStatus[] = mine.map((line) => {
    const first = firstOfKey.get(lineKey(line))!;
    const view = forMonth(line, ym);
    if (first !== line) {
      return { line: view, name: lineName(line), spent: 0, left: 0, over: 0, held: 0, entries: 0, spentToday: 0, coveredToday: 0, week: null, timesUsed: null, days: null, done: null, plansInside: [], twinOf: lineName(first) };
    }
    /*
     * A "day" line made after the month began counts from that day; a line
     * marked done counts up to the day it was done. Spending outside that
     * is ordinary spending, as it would be with no allocation (A6, A7).
     */
    const start = line.per === "day" ? startIn(line, ym) : null;
    const closed = doneOn(line, ym);
    const counted = (byLine.get(line.id) ?? []).filter((t) => (!start || t.date >= start) && (!closed || t.date <= closed));
    const spent = counted.reduce((s, t) => s + costOf(t), 0);
    const left = view.amount - spent;
    const todays = counted.filter((t) => t.date === asOf).reduce((s, t) => s + costOf(t), 0);
    const before = spent - todays - counted.filter((t) => t.date > asOf).reduce((s, t) => s + costOf(t), 0);
    const fromWallets = spendingWallets ? counted.filter((t) => t.date === asOf && spendingWallets.has(t.fromWallet)).reduce((s, t) => s + costOf(t), 0) : todays;
    const coveredToday = phase === "running" ? Math.min(fromWallets, Math.max(0, view.amount - before)) : 0;
    // Plans of this kind, counted this month, that its words would take in (A5).
    const inside =
      phase === "running"
        ? plans.filter((p) => p.counts && p.left > 0 && !taken.has(p.id) && lineFor({ item: p.item, description: p.title, notes: p.notes }, counting) === line)
        : [];
    for (const p of inside) taken.add(p.id);
    const insideLeft = inside.reduce((s, p) => s + p.left, 0);
    // Done: what it had left is free from that day; a plan inside it still holds on its own.
    const held = phase === "running" ? (closed ? insideLeft : Math.max(Math.max(0, left), insideLeft)) : 0;
    let days: AllocationDays | null = null;
    if (phase === "running" && line.per === "day" && line.each && !closed) {
      const dates = scheduledDates(ym, line.days ?? [], start ?? undefined);
      const coming = dates.filter((d) => d >= asOf);
      const isToday = dates.includes(asOf);
      days = {
        dates,
        next: coming[0] ?? null,
        toCome: coming.length,
        today: isToday ? { share: line.each, spent: todays, left: line.each - todays } : null,
      };
    }
    let week: AllocationWeek | null = null;
    if (phase === "running" && !closed && line.per === "week" && line.each && line.times) {
      const index = Math.min(weekOfMonth(asOf), line.times);
      const days = weekDays(ym, index, line.times);
      const weekSpent = counted.filter((t) => t.date >= days.from && t.date <= days.to).reduce((s, t) => s + costOf(t), 0);
      week = { index, from: days.from, to: days.to, share: line.each, spent: weekSpent, left: line.each - weekSpent };
    }
    const entries = new Set(counted.map((t) => t.coveredBy ?? t.id)).size;
    const useOf = new Map<string, { date: IsoDate; cost: Centavos }>();
    for (const t of counted) {
      const key = t.coveredBy ?? t.id;
      const was = useOf.get(key);
      useOf.set(key, { date: was && was.date < t.date ? was.date : t.date, cost: (was?.cost ?? 0) + costOf(t) });
    }
    const uses = [...useOf.values()].sort((a, b) => a.date.localeCompare(b.date));
    return {
      line: view,
      name: lineName(line),
      spent,
      left,
      over: Math.max(0, -left),
      held,
      entries,
      spentToday: todays,
      coveredToday,
      week,
      timesUsed: line.per === "time" && line.times ? entries : line.per === "day" ? new Set(counted.map((t) => t.date)).size : null,
      uses,
      days,
      done: closed,
      plansInside: inside.map((p) => ({ id: p.id, title: p.title, left: p.left })),
      twinOf: null,
    };
  });
  const sum = (pick: (s: AllocationStatus) => Centavos): Centavos => statuses.reduce((t, s) => t + pick(s), 0);
  return {
    month: ym,
    phase,
    lines: statuses,
    // A repeated line is not money set aside twice.
    allocated: sum((s) => (s.twinOf ? 0 : s.line.amount)),
    spent: sum((s) => s.spent),
    held: sum((s) => s.held),
    over: sum((s) => s.over),
    unused: phase === "past" ? sum((s) => Math.max(0, s.left)) : 0,
    coveredToday: sum((s) => s.coveredToday),
    plansInside: taken,
  };
}

/** What a month's lines come to, before anything is spent. */
export function allocatedIn(lines: readonly AllocationLine[] | undefined, ym: string): Centavos {
  return linesIn(lines, ym).reduce((s, l) => s + amountIn(l, ym), 0);
}

// ── Making and changing ────────────────────────────────────────────────────

/** The month's amount from what was said: each times how many, else the amount. */
export function amountOf(input: Pick<AllocationInput, "amount" | "each" | "times">): Centavos | null {
  if (input.each && input.each > 0 && input.times && input.times > 0) return input.each * input.times;
  return input.amount && input.amount > 0 ? input.amount : null;
}

/**
 * The day a "day" line made now starts counting from: today, when it is for
 * the month that is running and that month began before today; else none,
 * and it counts the whole month.
 */
export function fromFor(input: Pick<AllocationInput, "per">, ym: string, asOf: IsoDate): IsoDate | undefined {
  return input.per === "day" && monthOfDay(asOf) === ym && asOf > `${ym}-01` ? asOf : undefined;
}

/**
 * What was said, with a "day" pace's times worked out from its days: the
 * dates in the month on those days, from the day it starts. The form, the
 * check and the save all read it through here, so they agree.
 */
export function scheduled(input: AllocationInput, ym: string, from: IsoDate | undefined): AllocationInput {
  if (input.per !== "day") return input;
  const days = cleanDays(input.days);
  return { ...input, days, times: scheduledDates(ym, days, from ?? `${ym}-01`).length };
}

/** Bills and subscriptions are held already: never allocated (A4). */
export function isBillKind(kind: string, reference: Pick<ReferenceLists, "bills" | "subscriptions">): boolean {
  const k = kind.trim().toLowerCase();
  return [...reference.bills, ...reference.subscriptions].some((b) => b.trim().toLowerCase() === k) || /^(?:bills?|subscriptions?)$/i.test(kind.trim());
}

/** The kinds an allocation can be on: the spending types, bills and subscriptions apart. */
export function allocatableKinds(reference: Pick<ReferenceLists, "spendingTypes" | "bills" | "subscriptions">): string[] {
  return reference.spendingTypes.map((t) => t.name).filter((n) => n.trim() && !isBillKind(n, reference));
}

/**
 * What stops a line being saved, in words, or null when it can be. `others`
 * are the allocations as they are (the one being changed left out); removed
 * lines do not count.
 */
export function checkAllocation(
  said: AllocationInput,
  ym: string,
  others: readonly AllocationLine[],
  reference: Pick<ReferenceLists, "spendingTypes" | "bills" | "subscriptions" | "wallets" | "savings">,
  /** For a "day" pace: the day it counts from (`fromFor`), when not the 1st. */
  from?: IsoDate,
): string | null {
  const input = scheduled(said, ym, from);
  const kind = input.kind.trim();
  if (!kind) return "Pick the kind of spending it is for.";
  if (isBillKind(kind, reference)) return `${kind} is a bill or subscription. Those are held already as bills still to pay, so they are not allocated.`;
  if (!reference.spendingTypes.some((t) => t.name.trim().toLowerCase() === kind.toLowerCase())) return `${kind} is not one of your kinds of spending. Add it in Settings, Categories first.`;
  if (input.per === "day") {
    if (cleanDays(input.days).length === 0) return "Pick at least one day of the week.";
    if (!input.each || input.each <= 0) return "Say how much each day.";
    if (!input.times) return `None of those days is left in ${monthWords(ym)}. Pick another day, or add it for next month.`;
  }
  const amount = amountOf(input);
  if (amount === null) return "Say how much: an amount for the month, or how much a week and for how many weeks.";
  if (amount > MAX_AMOUNT) return "That amount is too large to be right. Check it.";
  if (input.times !== undefined && input.times !== null && (input.times < 1 || input.times > 31 || !Number.isInteger(input.times))) return "How many times is a whole number from 1 to 31.";
  if (input.wallet && ![...reference.wallets, ...reference.savings].includes(input.wallet)) return `${input.wallet} is not one of your accounts.`;
  if (input.repeat && input.until && input.until < ym) return `The last month, ${monthWords(input.until)}, is before ${monthWords(ym)}.`;
  const live = linesIn(others, ym);
  const key = lineKey({ kind, words: input.words ?? "" });
  const twin = live.find((o) => lineKey(o) === key);
  if (twin) return `${monthWords(ym)} has an allocation for ${lineName(twin)} already. Edit that one.`;
  // Repeating into a month that has its own line for it would hold it twice there.
  if (input.repeat) {
    const later = others.filter((o) => !o.removedOn && lineKey(o) === key && o.month > ym && (!input.until || o.month <= input.until)).sort((a, b) => a.month.localeCompare(b.month))[0];
    if (later) return `${monthWords(later.month)} has its own allocation for ${lineName(later)}. Remove that one first, or make this one end before ${monthWords(later.month)}.`;
  }
  if (live.length >= MAX_LINES_A_MONTH) return `${monthWords(ym)} has ${MAX_LINES_A_MONTH} allocations, the most a month holds.`;
  return null;
}

/** The stop a line carries: from which month, the day it was made, and the later stop it took the place of. */
export function stopOf(l: AllocationLine): Partial<Pick<AllocationLine, "stoppedFrom" | "stoppedOn" | "laterStop" | "laterStopOn">> {
  if (!l.stoppedFrom) return {};
  return {
    stoppedFrom: l.stoppedFrom,
    ...(l.stoppedOn ? { stoppedOn: l.stoppedOn } : {}),
    ...(l.laterStop ? { laterStop: l.laterStop, ...(l.laterStopOn ? { laterStopOn: l.laterStopOn } : {}) } : {}),
  };
}

/** A line with its stop taken back: at the later stop it had before that one, or at none. */
export function withoutStop({ stoppedFrom: _s, stoppedOn: _o, laterStop, laterStopOn, ...line }: AllocationLine): AllocationLine {
  return laterStop ? { ...line, stoppedFrom: laterStop, ...(laterStopOn ? { stoppedOn: laterStopOn } : {}) } : line;
}

/**
 * Why a removed line cannot be put back, or null when it can: one line a kind
 * a month, in every month it would hold again, and a kind an entry can still
 * count against. Restored on a kind since taken off the list, or made a bill,
 * it set money aside that no entry could ever use (22 December 2026).
 */
export function checkRestore(line: AllocationLine, all: readonly AllocationLine[], reference?: Pick<ReferenceLists, "spendingTypes" | "bills" | "subscriptions">): string | null {
  if (reference) {
    if (isBillKind(line.kind, reference)) return `${line.kind} is a bill or subscription now. Those are held already as bills still to pay, so they are not allocated.`;
    if (!reference.spendingTypes.some((t) => t.name.trim().toLowerCase() === line.kind.trim().toLowerCase())) return `${line.kind} is not on your list of spending types any more. Add it in Settings, Categories, then restore this.`;
  }
  /*
   * As it will stand once back. One removed whole keeps the stop it had: read
   * as if it ran on past it, a line that ended in December was refused for the
   * one that took its place in January.
   */
  const back = (({ removedOn, ...kept }): AllocationLine => (removedOn ? kept : withoutStop(kept)))(line);
  const months = [line.stoppedFrom && !line.removedOn ? line.stoppedFrom : line.month];
  // A repeating line put back holds again in every later month it covers: none may have its own line for it.
  const later = back.repeat ? all.filter((o) => o.id !== line.id && !o.removedOn && lineKey(o) === lineKey(line) && o.month > months[0]! && covers(back, o.month)) : [];
  for (const ym of [...months, ...later.map((o) => o.month)]) {
    const twin = linesIn(all, ym).find((o) => o.id !== line.id && lineKey(o) === lineKey(line));
    if (twin) return `${monthWords(ym)} has an allocation for ${lineName(twin)} already. Change that one instead.`;
  }
  if (linesIn(all, months[0]!).length >= MAX_LINES_A_MONTH) return `${monthWords(months[0]!)} has ${MAX_LINES_A_MONTH} allocations, the most a month holds.`;
  return null;
}

/** A new line. Check it with `checkAllocation` first, on `scheduled(input, ym, fromFor(input, ym, asOf))`. */
export function makeAllocation(input: AllocationInput, ym: string, asOf: IsoDate, id: string, from: IsoDate | undefined = fromFor(input, ym, asOf)): AllocationLine {
  const said = scheduled(input, ym, from);
  const amount = amountOf(said) ?? 0;
  const paced = Boolean(said.each && said.each > 0 && said.times && said.times > 0 && said.per);
  const days = said.per === "day" ? cleanDays(said.days) : [];
  return {
    id,
    month: ym,
    name: (said.name ?? "").trim(),
    kind: said.kind.trim(),
    words: (said.words ?? "").trim(),
    amount,
    ...(paced ? { each: said.each as Centavos, times: said.times as number, per: said.per } : {}),
    ...(paced && said.per === "day" ? { days, ...(from ? { from } : {}) } : {}),
    ...(said.repeat ? { repeat: true, ...(said.until && said.until >= ym ? { until: said.until } : {}) } : {}),
    wallet: (said.wallet ?? "").trim(),
    createdOn: asOf,
  };
}

/** A line changed in its own month: what the form says now, the id, month, day made, start day and done kept. */
export function editAllocation(line: AllocationLine, input: AllocationInput): AllocationLine {
  const next = makeAllocation(input, line.month, line.createdOn, line.id, input.per === "day" ? line.from : undefined);
  return { ...next, ...(line.done && line.done.length > 0 ? { done: line.done } : {}), ...stopOf(line) };
}

/** A line as the form shows it, to be changed. */
export function inputOfLine(l: AllocationLine): AllocationInput {
  return {
    name: l.name,
    kind: l.kind,
    words: l.words,
    amount: l.amount,
    each: l.each ?? null,
    times: l.times ?? null,
    ...(l.per ? { per: l.per } : {}),
    ...(l.per === "day" ? { days: cleanDays(l.days) } : {}),
    ...(l.repeat ? { repeat: true, ...(l.until ? { until: l.until } : {}) } : {}),
    wallet: l.wallet,
  };
}

/** Why a line of last month is not copied on its own. */
export type CopyLeftOut =
  /** The month has it already: the same kind and words, or the same kind and name ("Gym" and "gym"). */
  | "here"
  /** It was removed from the month: copying would undo that. Put back is the way. */
  | "removed"
  /** Its kind is a bill now, or is gone from the kinds of spending. */
  | "kind"
  /** The month holds the most allocations it can. */
  | "full";

export interface CopyPlan {
  /** Lines of `from` copied on their own: nothing like them is in `to`. */
  readonly copy: readonly AllocationLine[];
  /**
   * Lines that may be the same as one `to` has under another name: the same
   * kind ("Gym" and "Workout", both Self Care), the same name under another
   * kind, or a word in common. Copied only when the owner says so, one by one.
   */
  readonly alike: readonly { readonly line: AllocationLine; readonly like: AllocationLine }[];
  /** Lines never copied, and why. */
  readonly leftOut: readonly { readonly line: AllocationLine; readonly why: CopyLeftOut; readonly like?: AllocationLine }[];
}

const nameOf = (l: Pick<AllocationLine, "name">): string => l.name.trim().toLowerCase();
const sameKind = (a: Pick<AllocationLine, "kind">, b: Pick<AllocationLine, "kind">): boolean => a.kind.trim().toLowerCase() === b.kind.trim().toLowerCase();
/** The same allocation, whatever the case: kind and words, or kind and a name. */
const sameLine = (a: AllocationLine, b: AllocationLine): boolean => lineKey(a) === lineKey(b) || (sameKind(a, b) && nameOf(a) !== "" && nameOf(a) === nameOf(b));
/** The words a line is known by: its words and its name, each word on its own. */
const termsOf = (l: AllocationLine): string[] => [...wordsOf(l), nameOf(l)].flatMap((w) => w.split(/\s+/)).filter((w) => w.length >= 3);
/** One begins the other: "gym" and "gyms", never "gym" and "agym". */
const shareTerm = (a: AllocationLine, b: AllocationLine): boolean => termsOf(a).some((x) => termsOf(b).some((y) => x.startsWith(y) || y.startsWith(x)));

/**
 * What copying last month into this one does, line by line (A7): which are
 * new, which may be one the month has under another name, and which are
 * never copied. Budget's button, its question and the chat's card all read
 * this, so the number on the button is the number copied.
 *
 * The owner, 13 December 2026: "Last month I added Gym then this month I
 * manually added gym small g or workout ... then I click copy from November
 * ... how will the system know". "gym" is the same line and is left alone;
 * "Workout" under the same kind cannot be told apart from a second envelope,
 * so it is asked, never guessed. A line removed from the month stays removed.
 */
export function copyPlan(
  lines: readonly AllocationLine[] | undefined,
  from: string,
  to: string,
  reference: Pick<ReferenceLists, "spendingTypes" | "bills" | "subscriptions">,
): CopyPlan {
  const there = linesIn(lines, to);
  const gone = removedIn(lines, to);
  const kinds = new Set(allocatableKinds(reference).map((k) => k.trim().toLowerCase()));
  const copy: AllocationLine[] = [];
  const alike: { line: AllocationLine; like: AllocationLine }[] = [];
  const leftOut: { line: AllocationLine; why: CopyLeftOut; like?: AllocationLine }[] = [];
  const seen: AllocationLine[] = [];
  let room = Math.max(0, MAX_LINES_A_MONTH - there.length);
  for (const l of linesIn(lines, from)) {
    // A month's twin is offered once.
    if (seen.some((o) => sameLine(o, l))) continue;
    seen.push(l);
    const here = there.find((t) => sameLine(t, l));
    if (here) {
      leftOut.push({ line: l, why: "here", like: here });
      continue;
    }
    const removed = gone.find((r) => sameLine(r, l));
    if (removed) {
      leftOut.push({ line: l, why: "removed", like: removed });
      continue;
    }
    if (!kinds.has(l.kind.trim().toLowerCase())) {
      leftOut.push({ line: l, why: "kind" });
      continue;
    }
    if (room === 0) {
      leftOut.push({ line: l, why: "full" });
      continue;
    }
    room -= 1;
    const like = there.find((t) => sameKind(t, l)) ?? there.find((t) => (nameOf(t) !== "" && nameOf(t) === nameOf(l)) || shareTerm(t, l));
    if (like) alike.push({ line: l, like });
    else copy.push(l);
  }
  return { copy, alike, leftOut };
}

/** Why a line was left out, in a few words, for the question and the chat. */
export function leftOutWords(x: CopyPlan["leftOut"][number], to: string): string {
  const name = lineName(x.line);
  const month = monthName(Number(to.slice(5, 7)));
  if (x.why === "here") return `${name} is in ${month} already${x.like && lineName(x.like) !== name ? ` as ${lineName(x.like)}` : ""}`;
  if (x.why === "removed") return `${name} stays removed${x.like?.removedOn ? ` (you removed it on ${formatMedium(x.like.removedOn).replace(/,? \d{4}$/, "")})` : ""}; restore it from the bin to have it back`;
  if (x.why === "kind") return `${name}, as ${x.line.kind} is a bill now or not one of your kinds of spending`;
  return `${name}, as ${month} holds ${MAX_LINES_A_MONTH} allocations, the most it can`;
}

/**
 * Last month's lines for this one: amounts and pace, never what was left
 * (A7). `only` picks from what `copyPlan` offers; without it, the lines it
 * copies on its own. A wallet that is no longer an account is left off.
 */
export function copyLines(
  lines: readonly AllocationLine[] | undefined,
  from: string,
  to: string,
  asOf: IsoDate,
  newId: () => string,
  reference: Pick<ReferenceLists, "spendingTypes" | "bills" | "subscriptions" | "wallets" | "savings">,
  only?: readonly string[],
): AllocationLine[] {
  const plan = copyPlan(lines, from, to, reference);
  const offered = new Set([...plan.copy, ...plan.alike.map((a) => a.line)].map((l) => l.id));
  const wanted = new Set(only ?? plan.copy.map((l) => l.id));
  // In the order last month had them.
  const picked = linesIn(lines, from).filter((l) => offered.has(l.id) && wanted.has(l.id));
  const accounts = new Set([...reference.wallets, ...reference.savings]);
  // Made new for that month: its own amount (a "day" line's days there), this month only, nothing done.
  return picked.map((l) => makeAllocation({ ...inputOfLine(l), repeat: false, wallet: accounts.has(l.wallet) ? l.wallet : "" }, to, asOf, newId(), undefined));
}

/** A kind or a wallet renamed in Settings: the lines on it follow (A7). */
export function renameAllocations(lines: readonly AllocationLine[] | undefined, field: "kind" | "wallet", from: string, to: string): AllocationLine[] {
  // Whatever its case, as the entries, the limits and the plans are matched.
  const same = (v: string): boolean => v.trim().toLowerCase() === from.trim().toLowerCase();
  return (lines ?? []).map((l) => (field === "kind" ? (same(l.kind) ? { ...l, kind: to } : l) : same(l.wallet) ? { ...l, wallet: to } : l));
}

/** Whatever came back from storage, as lines: anything malformed is left out rather than crashing a screen. */
export function normaliseAllocations(raw: unknown): AllocationLine[] {
  if (!Array.isArray(raw)) return [];
  const out: AllocationLine[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const l = r as Record<string, unknown>;
    if (typeof l.id !== "string" || typeof l.month !== "string" || !/^\d{4}-\d{2}$/.test(l.month)) continue;
    if (typeof l.kind !== "string" || !l.kind.trim()) continue;
    if (typeof l.amount !== "number" || !Number.isInteger(l.amount) || l.amount <= 0) continue;
    const days = Array.isArray(l.days) ? cleanDays(l.days) : [];
    const paced =
      typeof l.each === "number" &&
      Number.isInteger(l.each) &&
      l.each > 0 &&
      typeof l.times === "number" &&
      Number.isInteger(l.times) &&
      l.times > 0 &&
      (l.per === "week" || l.per === "time" || (l.per === "day" && days.length > 0));
    const ym = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}$/.test(v);
    const day = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
    const done = Array.isArray(l.done)
      ? l.done.flatMap((d) => (d && typeof d === "object" && ym((d as AllocationDone).month) && day((d as AllocationDone).on) ? [{ month: (d as AllocationDone).month, on: (d as AllocationDone).on }] : []))
      : [];
    out.push({
      id: l.id,
      month: l.month,
      name: typeof l.name === "string" ? l.name : "",
      kind: l.kind,
      words: typeof l.words === "string" ? l.words : "",
      amount: l.amount,
      ...(paced ? { each: l.each as number, times: l.times as number, per: l.per as AllocationPace } : {}),
      ...(paced && l.per === "day" ? { days, ...(day(l.from) ? { from: l.from } : {}) } : {}),
      ...(l.repeat === true ? { repeat: true, ...(ym(l.until) && l.until >= l.month ? { until: l.until } : {}) } : {}),
      ...(ym(l.stoppedFrom) && l.stoppedFrom > l.month
        ? {
            stoppedFrom: l.stoppedFrom,
            ...(day(l.stoppedOn) ? { stoppedOn: l.stoppedOn } : {}),
            ...(ym(l.laterStop) && l.laterStop > l.stoppedFrom ? { laterStop: l.laterStop, ...(day(l.laterStopOn) ? { laterStopOn: l.laterStopOn } : {}) } : {}),
          }
        : {}),
      ...(done.length > 0 ? { done } : {}),
      wallet: typeof l.wallet === "string" ? l.wallet : "",
      createdOn: typeof l.createdOn === "string" ? l.createdOn : `${l.month}-01`,
      ...(typeof l.removedOn === "string" && /^\d{4}-\d{2}-\d{2}$/.test(l.removedOn) ? { removedOn: l.removedOn } : {}),
    });
  }
  return out;
}

// ── Need to withdraw (A11) ─────────────────────────────────────────────────

export interface WalletNeed {
  readonly wallet: string;
  /** What the month's allocations paid from it still hold. */
  readonly needs: Centavos;
  readonly holds: Centavos;
  /** What it lacks: needs less holds, 0 when it holds enough. */
  readonly short: Centavos;
}

export function walletNeeds(month: MonthAllocations, balanceOf: (wallet: string) => Centavos): WalletNeed[] {
  const by = new Map<string, Centavos>();
  for (const s of month.lines) if (s.line.wallet && s.held > 0) by.set(s.line.wallet, (by.get(s.line.wallet) ?? 0) + s.held);
  return [...by.entries()].map(([wallet, needs]) => {
    const holds = balanceOf(wallet);
    return { wallet, needs, holds, short: Math.max(0, needs - Math.max(0, holds)) };
  });
}

// ── Words ──────────────────────────────────────────────────────────────────

const php = (c: Centavos): string => formatMoney(c);

/** "₱300.00 a week, 4 weeks", "₱50.00 a time, 8 times" or "₱50.00 each Tuesday and Thursday, 6 days", or "" for a plain monthly amount. */
export function paceWords(line: Pick<AllocationLine, "each" | "times" | "per" | "days">): string {
  if (!line.each || !line.per) return "";
  if (line.per === "day") return `${php(line.each)} each ${daysWords(line.days ?? [])}${line.times !== undefined ? `, ${line.times} ${line.times === 1 ? "day" : "days"}` : ""}`;
  if (!line.times) return "";
  return line.per === "week"
    ? `${php(line.each)} a week, ${line.times} ${line.times === 1 ? "week" : "weeks"}`
    : `${php(line.each)} a time, ${line.times} ${line.times === 1 ? "time" : "times"}`;
}

/** How long a line holds: "November 2026 only", "every month from November 2026", "every month, November 2026 to March 2027", and when it was stopped. */
export function spanWords(l: Pick<AllocationLine, "month" | "repeat" | "until" | "stoppedFrom">): string {
  const end = l.stoppedFrom ? monthBefore(l.stoppedFrom) : l.until;
  if (!l.repeat) return `${monthWords(l.month)} only`;
  if (end && end <= l.month) return `${monthWords(l.month)} only`;
  return end ? `every month, ${monthWords(l.month)} to ${monthWords(end)}` : `every month from ${monthWords(l.month)}`;
}

/** One line in a sentence: "Gas: ₱300.00 spent of ₱1,200.00, ₱900.00 left (week 1: ₱300.00 of ₱300.00)". */
export function statusWords(s: AllocationStatus, phase: MonthAllocations["phase"]): string {
  const head = `${s.name}: ${php(s.spent)} spent of ${php(s.line.amount)}`;
  const tail = s.over > 0 ? `, ${php(s.over)} over` : phase === "past" ? (s.left > 0 ? `, ${php(s.left)} not used` : ", all of it used") : `, ${php(s.left)} left`;
  if (s.done) return `${s.name}: done on ${formatMedium(s.done)}, ${php(s.spent)} spent of ${php(s.line.amount)}${s.left > 0 ? `; the ${php(s.left)} it had left is free` : s.over > 0 ? `, ${php(s.over)} over` : ""}.`;
  const week = s.week ? ` (week ${s.week.index}: ${php(s.week.spent)} of ${php(s.week.share)}${s.week.left < 0 ? `, ${php(-s.week.left)} past it` : ""})` : "";
  const day =
    s.line.per === "day"
      ? ` (${daysWords(s.line.days ?? [])}: ${s.timesUsed ?? 0} of ${s.line.times ?? 0} days had spending${s.days?.today ? `; today ${php(s.days.today.spent)} of ${php(s.days.today.share)}` : s.days?.next ? `; next ${formatMedium(s.days.next)}` : ""})`
      : "";
  const times = s.line.per === "time" && s.timesUsed !== null && s.line.times ? ` (${s.timesUsed} of ${s.line.times} times)` : "";
  const inside = s.plansInside.length > 0 ? ` Held once with the plan${s.plansInside.length === 1 ? "" : "s"} ${s.plansInside.map((p) => `"${p.title}"`).join(", ")}.` : "";
  return `${head}${tail}${week}${day}${times}.${inside}`;
}

/** The month's allocations as the chat and the model are told them. */
export function monthWordsFor(month: MonthAllocations): string {
  if (month.lines.length === 0) return `No allocations for ${monthWords(month.month)}.`;
  const lines = month.lines.map((s) => `- ${statusWords(s, month.phase)}`);
  const total =
    month.phase === "running"
      ? `Allocated ${php(month.allocated)}, spent ${php(month.spent)}; ${php(month.held)} is set aside out of safe to spend.${month.over > 0 ? ` ${php(month.over)} went over, out of money that was free.` : ""}`
      : month.phase === "past"
        ? `Allocated ${php(month.allocated)}, spent ${php(month.spent)}.${month.unused > 0 ? ` ${php(month.unused)} was not used.` : ""}${month.over > 0 ? ` ${php(month.over)} went over.` : ""}`
        : `Allocated ${php(month.allocated)}. Nothing is held until ${monthWords(month.month)} starts.`;
  return [`Allocations for ${monthWords(month.month)}:`, ...lines, total].join("\n");
}

/** What the Add form says under a kind with an allocation, and whether this entry takes it over. */
export function addFormNote(
  month: MonthAllocations,
  kind: string,
  words: { readonly description: string; readonly notes: string },
  cost: Centavos,
): { readonly text: string; readonly over: boolean } | null {
  const line = lineFor({ item: kind, description: words.description, notes: words.notes }, month.lines.filter((x) => !x.twinOf).map((x) => x.line));
  const s = line ? month.lines.find((x) => x.line === line) : undefined;
  if (!s) return null;
  // Marked done: it holds nothing more, so this is ordinary spending (A7).
  if (s.done) return { text: `${s.name} was marked done on ${formatMedium(s.done)}: it holds nothing more, so ${cost > 0 ? `all ${php(cost)} of this` : "this"} comes out of safe to spend. Hold it again on Budget to count it there.`, over: false };
  const left = Math.max(0, s.left);
  const after = left - Math.max(0, cost);
  const week = s.week ? ` (this week ${php(Math.max(0, s.week.left))} of ${php(s.week.share)} left)` : "";
  // Already past it: every peso of this is out of safe to spend, said as this entry's own figure.
  if (s.over > 0) {
    return {
      text:
        cost > 0
          ? `${s.name} is already ${php(s.over)} over its ${php(s.line.amount)} allocation, so all ${php(cost)} of this comes out of safe to spend.`
          : `${s.name} is already ${php(s.over)} over its ${php(s.line.amount)} allocation: more of it comes out of safe to spend.`,
      over: true,
    };
  }
  if (cost > 0 && after < 0) {
    return {
      text: `This takes ${s.name} ${php(-after)} over its ${php(s.line.amount)} allocation: ${left > 0 ? `${php(left)} of this is covered by what is left of it, and ` : ""}${php(-after)} comes out of safe to spend.`,
      over: true,
    };
  }
  return { text: `${s.name} allocation: ${php(Math.max(0, s.left))} of ${php(s.line.amount)} left${week}${cost > 0 ? `, ${php(after)} after this` : ""}.`, over: false };
}

/**
 * The Add form's note for an entry as it will be saved (A8): its rows, spread
 * a day each as the budget reads them, against the month it falls in. The
 * entry being edited is left out of what is already spent, so changing a
 * ₱300.00 gas entry to ₱350.00 is ₱50.00 more, never ₱350.00 more.
 */
export function entryAllocationNote(
  lines: readonly AllocationLine[] | undefined,
  ledger: readonly Transaction[],
  entry: readonly Transaction[],
  editingId: string | null,
  asOf: IsoDate,
): { readonly text: string; readonly over: boolean } | null {
  const main = entry[0];
  if (!main || !lines || lines.length === 0) return null;
  const ym = monthOfDay(main.date);
  const others = editingId ? ledger.filter((t) => t.id !== editingId && t.partOf !== editingId) : ledger;
  const month = monthAllocations(lines, spreadCovered(others), ym, asOf);
  if (month.lines.length === 0 || month.phase === "past") return null;
  const cost = spreadCovered(entry).filter((r) => monthOfDay(r.date) === ym).reduce((sum, r) => sum + Math.max(0, costOf(r)), 0);
  return addFormNote(month, main.item, { description: main.description, notes: main.notes }, cost);
}

/**
 * A kind's allocation in a word, for the lists of where money went (Dashboard,
 * Insights): "₱600.00 left of its ₱1,200.00 allocation", "₱200.00 over its
 * ₱1,200.00 allocation", or, for a month that ended, "₱300.00 of its ₱1,200.00
 * allocation not used". Every live line of the kind together; none, nothing.
 */
export function kindAllocationWords(month: MonthAllocations | null | undefined, kind: string): { readonly text: string; readonly over: boolean } | undefined {
  if (!month) return undefined;
  const mine = month.lines.filter((s) => !s.twinOf && s.line.kind.trim().toLowerCase() === kind.trim().toLowerCase());
  if (mine.length === 0) return undefined;
  const amount = mine.reduce((t, s) => t + s.line.amount, 0);
  const over = mine.reduce((t, s) => t + s.over, 0);
  // A line marked done holds nothing: what it had left is free, not left in it.
  const left = mine.reduce((t, s) => t + (s.done && month.phase !== "past" ? 0 : Math.max(0, s.left)), 0);
  const its = mine.length === 1 ? `its ${php(amount)} allocation` : `its ${mine.length} allocations, ${php(amount)}`;
  if (over > 0) return { text: `${php(over)} over ${its}`, over: true };
  if (month.phase === "past") return { text: left > 0 ? `${php(left)} of ${its} not used` : `All of ${its} used`, over: false };
  return { text: `${php(left)} left of ${its}`, over: false };
}

/** A line said for Activity: "Gas, ₱1,200.00 for November 2026 (₱300.00 a week, 4 weeks), paid from Cash". */
export function lineSummary(l: AllocationLine): string {
  const pace = paceWords(l);
  return `${lineName(l)}, ${php(l.amount)} for ${monthWords(l.month)}${pace ? ` (${pace})` : ""}${l.repeat ? `, ${spanWords(l)}` : ""}${l.wallet ? `, paid from ${l.wallet}` : ""}`;
}

// ── The bell (A7) ──────────────────────────────────────────────────────────

export interface AllocationAlert {
  readonly id: string;
  readonly level: "warning" | "info";
  readonly title: string;
  readonly detail: string;
}

/**
 * Over an allocation, past this week's or today's share, a repeating one in
 * its last month, what last month left unused, and the first-week copy offer.
 * `rows`, when given, are what last month is worked out from.
 */
export function allocationAlerts(month: MonthAllocations, lines: readonly AllocationLine[] | undefined, asOf: IsoDate, rows?: readonly Transaction[]): AllocationAlert[] {
  const out: AllocationAlert[] = [];
  if (month.phase !== "running") return out;
  const lastWeek = Number(asOf.slice(8, 10)) > daysInMonth(Number(asOf.slice(0, 4)), Number(asOf.slice(5, 7))) - 7;
  for (const s of month.lines) {
    if (s.done) continue;
    if (s.twinOf) {
      out.push({
        id: `alloc-twin-${s.line.id}`,
        level: "warning",
        title: `${s.twinOf} is allocated twice in ${monthWords(month.month)}`,
        detail: `Two lines for the same thing, likely added on two devices. The first counts; the second holds nothing until one is removed on Budget, Allocations.`,
      });
      continue;
    }
    if (s.over > 0) {
      out.push({
        id: `alloc-over-${s.line.id}-${s.over}`,
        level: "warning",
        title: `${s.name} is ${php(s.over)} over its allocation`,
        detail: `${php(s.spent)} spent of ${php(s.line.amount)} set aside for ${monthWords(month.month)}. The extra came out of money that was free, so safe to spend is lower by it. Raise the allocation on Budget if this month needs more.`,
      });
    } else if (s.week && s.week.left < 0) {
      out.push({
        id: `alloc-week-${s.line.id}-${s.week.index}`,
        level: "info",
        title: `${s.name} is ${php(-s.week.left)} past this week's share`,
        detail: `${php(s.week.spent)} spent in week ${s.week.index} (${formatMedium(s.week.from)} to ${formatMedium(s.week.to)}) of the ${php(s.week.share)} a week. ${php(Math.max(0, s.left))} is left for the rest of ${monthWords(month.month)}.`,
      });
    } else if (s.days?.today && s.days.today.left < 0) {
      out.push({
        id: `alloc-day-${s.line.id}-${asOf}`,
        level: "info",
        title: `${s.name} is ${php(-s.days.today.left)} past today's share`,
        detail: `${php(s.days.today.spent)} spent today of the ${php(s.days.today.share)} each ${daysWords(s.line.days ?? [])}. ${php(Math.max(0, s.left))} is left for the ${s.days.toCome - 1} ${s.days.toCome - 1 === 1 ? "day" : "days"} after today.`,
      });
    }
    // A repeating line in its last month: said once, in the last week, before it stops holding.
    const end = s.line.stoppedFrom ? monthBefore(s.line.stoppedFrom) : s.line.until;
    if (s.line.repeat && end === month.month && lastWeek) {
      out.push({
        id: `alloc-ends-${s.line.id}-${month.month}`,
        level: "info",
        title: `${s.name} ends with ${monthWords(month.month)}`,
        detail: `It repeats until ${monthWords(month.month)}, so it holds nothing in ${monthWords(monthAfter(month.month))}. To keep it going, edit it on Budget and pick Every month.`,
      });
    }
  }
  /*
   * What last month left unused, in the first week of this one: it was set
   * aside and not spent, so it is free money now, already in safe to spend.
   * Said, never moved: the owner decides whether this month needs more.
   */
  const day = Number(asOf.slice(8, 10));
  if (rows && day <= 7) {
    const last = monthAllocations(lines, rows, monthBefore(month.month), asOf);
    const unused = last.lines.filter((s) => !s.twinOf && s.left > 0);
    if (unused.length > 0) {
      const total = unused.reduce((t, s) => t + s.left, 0);
      out.push({
        id: `alloc-unused-${last.month}-${total}`,
        level: "info",
        title: `${php(total)} of ${monthWords(last.month)}'s allocations was not used`,
        detail: `${unused.map((s) => `${s.name} ${php(s.left)}`).join(", ")}. It was set aside and not spent, so it is free money now, counted in safe to spend. Nothing carries over by itself: to keep it for the same thing, raise this month's allocation on Budget.`,
      });
    }
  }
  // The first week of a month with none, after one that had some: offered, never done.
  const before = linesIn(lines, monthBefore(month.month));
  if (month.lines.length === 0 && before.length > 0 && day <= 7) {
    out.push({
      id: `alloc-copy-${month.month}`,
      level: "info",
      title: `No allocations for ${monthWords(month.month)} yet`,
      detail: `${monthWords(monthBefore(month.month))} had ${before.length} (${before.map(lineName).join(", ")}). Copy them on Budget, Allocations, and change what this month needs.`,
    });
  }
  return out;
}
