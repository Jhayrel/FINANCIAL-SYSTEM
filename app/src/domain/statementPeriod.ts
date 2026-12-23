/**
 * The months a statement covers, in one list to pick from.
 *
 * ── Why ────────────────────────────────────────────────────────────────────
 *
 * The screen asked for the first month, its year, the last month and its
 * year, four pickers for what is nearly always "this month" or "this year so
 * far", and beside the rest of the controls they left two rows of the
 * statement in view (owner, 22 December 2026: "the ui breaks in statemet.
 * also make it cleaner"). The usual ones are named here, and any other
 * stretch is still there, month by month.
 *
 * Only months the ledger has are ever offered (owner, 27 September 2026:
 * "show onlt the available date, like match it with the database").
 */

import type { CustomPick } from "./customStatement";
import { MONTH_NAMES } from "./dates";
import { periodLabel } from "./statementSheet";
import type { StatementType } from "./statements";
import type { IsoDate } from "./types";

/** The first and the last month, each in its own year. */
export interface MonthSpan {
  readonly year: number;
  readonly from: number;
  readonly toYear: number;
  readonly to: number;
}

/** The months with something in them, by year. */
export type MonthsKept = ReadonlyMap<number, ReadonlySet<number>>;

export interface PeriodChoice {
  readonly id: string;
  readonly label: string;
  readonly span: MonthSpan;
}

/** The choice that opens the four pickers. */
export const CHOOSE_MONTHS = "choose";

export const spanId = (s: MonthSpan): string => `${s.year}-${s.from}-${s.toYear}-${s.to}`;

const oneMonth = (year: number, month: number): MonthSpan => ({ year, from: month, toYear: year, to: month });

const nameOf = (month: number): string => MONTH_NAMES[month - 1] ?? "";

/** The year's months that have something in them, first to last. */
export const monthsIn = (kept: MonthsKept, year: number): readonly number[] => [...(kept.get(year) ?? [])].sort((a, b) => a - b);

/** A year, as far as it goes; null for a year with nothing in it. */
export function yearSpan(kept: MonthsKept, year: number): MonthSpan | null {
  const months = monthsIn(kept, year);
  const [from, to] = [months[0], months[months.length - 1]];
  return from === undefined || to === undefined ? null : { year, from, toYear: year, to };
}

/**
 * This month, the one before it and the one after, each year, and all of it:
 * those that have something in them, and each stretch once. In January "this
 * month" and "this year so far" are the same days, so one of them is said.
 */
export function periodChoices(kept: MonthsKept, asOf: IsoDate): PeriodChoice[] {
  const year = Number(asOf.slice(0, 4));
  const month = Number(asOf.slice(5, 7));
  const out: PeriodChoice[] = [];
  const add = (label: string, span: MonthSpan | null): void => {
    if (span && !out.some((c) => c.id === spanId(span))) out.push({ id: spanId(span), label, span });
  };
  const near = (step: number): { y: number; m: number } => {
    const at = year * 12 + (month - 1) + step;
    return { y: Math.floor(at / 12), m: (at % 12) + 1 };
  };
  for (const [step, words] of [[0, "This month"], [-1, "Last month"], [1, "Next month"]] as const) {
    const { y, m } = near(step);
    if (kept.get(y)?.has(m)) add(`${words}, ${nameOf(m)}`, oneMonth(y, m));
  }
  const years = [...kept.keys()].filter((y) => (kept.get(y)?.size ?? 0) > 0).sort((a, b) => b - a);
  for (const y of years) add(y === year ? `This year, ${y}` : String(y), yearSpan(kept, y));
  const newest = years[0];
  const oldest = years[years.length - 1];
  if (newest !== undefined && oldest !== undefined && newest !== oldest) {
    const [first, last] = [yearSpan(kept, oldest), yearSpan(kept, newest)];
    if (first && last) add(`Everything, ${oldest} to ${newest}`, { year: oldest, from: first.from, toYear: newest, to: last.to });
  }
  return out;
}

/**
 * Every month there is, one at a time, under its year and the newest first
 * ("Food in cash only in may", 23 December 2026: one press, not a first month
 * and a last one). A month the list has already, such as this one, is not
 * said twice.
 */
export function eachMonth(kept: MonthsKept, listed: readonly PeriodChoice[]): (PeriodChoice & { readonly group: string })[] {
  const have = new Set(listed.map((c) => c.id));
  return [...kept.keys()]
    .sort((a, b) => b - a)
    .flatMap((y) => [...monthsIn(kept, y)].reverse().map((m) => ({ id: spanId(oneMonth(y, m)), label: `${nameOf(m)} ${y}`, span: oneMonth(y, m), group: `Months of ${y}` })))
    .filter((c) => !have.has(c.id));
}

/** A stretch asked for elsewhere, cut to the months there are; null when it has none of them. */
export function spanWithin(span: MonthSpan, kept: MonthsKept): MonthSpan | null {
  const at = (y: number, m: number): number => y * 12 + m - 1;
  const inside = [...kept.entries()]
    .flatMap(([y, months]) => [...months].map((m) => at(y, m)))
    .filter((n) => n >= at(span.year, span.from) && n <= at(span.toYear, span.to))
    .sort((a, b) => a - b);
  const [first, last] = [inside[0], inside[inside.length - 1]];
  return first === undefined || last === undefined ? null : { year: Math.floor(first / 12), from: (first % 12) + 1, toYear: Math.floor(last / 12), to: (last % 12) + 1 };
}

/**
 * One statement on the Statements screen, for a link that opens it there: the
 * card the chat offers a file on (23 December 2026). What is left out opens as
 * it does from the menu.
 */
export interface StatementPlace {
  readonly type: StatementType;
  readonly wallet?: string | undefined;
  readonly debtId?: string | undefined;
  readonly only?: string | undefined;
  /** A custom statement's choice; left out, the last one made on the screen. */
  readonly custom?: CustomPick | undefined;
  readonly span?: MonthSpan | undefined;
  /** What its file holds; "budget" also opens on the budget. */
  readonly part?: "statement" | "budget" | undefined;
}

/** A stretch in words: its own name in the list, or its months. */
export const spanWords = (span: MonthSpan, choices: readonly PeriodChoice[]): string => choices.find((c) => c.id === spanId(span))?.label ?? periodLabel(span.year, span.from, span.to, span.toYear);

const nearest = (months: readonly number[], want: number, otherwise: number): number =>
  months.includes(want) ? want : (months.find((m) => m >= want) ?? months[months.length - 1] ?? otherwise);

/** Another first year: the same month of it, or the nearest it has, and the end follows when it would fall before. */
export function withFirstYear(span: MonthSpan, year: number, kept: MonthsKept): MonthSpan {
  const from = nearest(monthsIn(kept, year), span.from, 1);
  return span.toYear < year || (span.toYear === year && span.to < from) ? { year, from, toYear: year, to: yearSpan(kept, year)?.to ?? 12 } : { ...span, year, from };
}

/** Another first month, and an end that would fall before it goes with it. */
export function withFirstMonth(span: MonthSpan, from: number, kept: MonthsKept): MonthSpan {
  return span.toYear === span.year && span.to < from ? { ...span, from, to: nearest(monthsIn(kept, span.toYear), from, from) } : { ...span, from };
}

/** The last months that can be picked: never before the start. */
export const lastMonths = (span: MonthSpan, kept: MonthsKept): readonly number[] => monthsIn(kept, span.toYear).filter((m) => span.toYear > span.year || m >= span.from);

/** Another last year: the same month of it, or the last it has. */
export function withLastYear(span: MonthSpan, toYear: number, kept: MonthsKept): MonthSpan {
  const allowed = lastMonths({ ...span, toYear }, kept);
  return { ...span, toYear, to: allowed.includes(span.to) ? span.to : (allowed[allowed.length - 1] ?? 12) };
}
