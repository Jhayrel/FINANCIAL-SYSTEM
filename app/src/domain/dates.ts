/**
 * Dates: plain `YYYY-MM-DD` strings, never Date objects in the domain.
 *
 * A ledger date is a calendar day, not an instant. Using Date here would drag
 * in the local timezone and shift entries across midnight for anyone east or
 * west of UTC. ISO strings compare and sort lexicographically, which is
 * exactly the ordering we want.
 */

import type { IsoDate } from "./types";

export const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;

export const MONTH_NAMES_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;

export const DAY_NAMES_SHORT = ["S", "M", "T", "W", "TH", "F", "S"] as const;

export const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

/** "Tuesday, October 6": a day as a person says it, for the assistant's today, yesterday and tomorrow. */
export function dayInWords(d: IsoDate): string {
  return `${WEEKDAY_NAMES[dayOfWeek(d)] ?? ""}, ${MONTH_NAMES[getMonth(d) - 1] ?? ""} ${getDay(d)}`;
}

const ISO_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: unknown): value is IsoDate {
  return typeof value === "string" && ISO_PATTERN.test(value);
}

const pad = (n: number): string => String(n).padStart(2, "0");

/** Build an ISO date from parts. `month` is 1-12. */
export function makeDate(year: number, month: number, day: number): IsoDate {
  return `${year}-${pad(month)}-${pad(day)}`;
}

export const getYear = (d: IsoDate): number => Number(d.slice(0, 4));
/** 1-12. */
export const getMonth = (d: IsoDate): number => Number(d.slice(5, 7));
export const getDay = (d: IsoDate): number => Number(d.slice(8, 10));

/** Today, in the viewer's local calendar. */
export function today(): IsoDate {
  const now = new Date();
  return makeDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/**
 * The day an instant fell on, in the viewer's local calendar, as `today`
 * counts days. `at.slice(0, 10)` is the UTC day: in Manila anything saved
 * before 08:00 landed on the day before, so the AI dated a budget change a
 * day early beside the Budget screen's local time (6 October 2026 audit).
 * An instant that does not parse keeps its first ten characters.
 */
export function localDay(at: string): IsoDate {
  // A day with no time is that day wherever it is read: as a moment it is midnight in London, the day before in New York.
  if (/^\d{4}-\d{2}-\d{2}$/.test(at)) return at;
  const when = new Date(at);
  if (Number.isNaN(when.getTime())) return at.slice(0, 10);
  return makeDate(when.getFullYear(), when.getMonth() + 1, when.getDate());
}

/** Days in a month. `month` is 1-12. */
export function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

/** Day of week, 0 = Sunday. */
export function dayOfWeek(d: IsoDate): number {
  return new Date(getYear(d), getMonth(d) - 1, getDay(d)).getDay();
}

export function firstOfMonth(year: number, month: number): IsoDate {
  return makeDate(year, month, 1);
}

export function lastOfMonth(year: number, month: number): IsoDate {
  return makeDate(year, month, daysInMonth(year, month));
}

/** Add days, crossing month and year boundaries correctly. */
export function addDays(d: IsoDate, days: number): IsoDate {
  const date = new Date(getYear(d), getMonth(d) - 1, getDay(d) + days);
  return makeDate(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

/**
 * Add months, clamping to the end of the target month.
 * Jan 31 + 1 month -> Feb 28/29, matching the Excel's bill-due prediction.
 */
export function addMonths(d: IsoDate, months: number): IsoDate {
  const y = getYear(d);
  const m = getMonth(d) - 1 + months;
  const targetYear = y + Math.floor(m / 12);
  const targetMonth = ((m % 12) + 12) % 12;
  const day = Math.min(getDay(d), daysInMonth(targetYear, targetMonth + 1));
  return makeDate(targetYear, targetMonth + 1, day);
}

/** Whole days from `a` to `b`. Negative when `b` is earlier. */
export function daysBetween(a: IsoDate, b: IsoDate): number {
  return dayNumber(b) - dayNumber(a);
}

const dayNumbers = new Map<string, number>();

/** A date as a count of days, worked out once per date: a ledger holds a few thousand dates, compared hundreds of thousands of times. */
function dayNumber(d: IsoDate): number {
  const kept = dayNumbers.get(d);
  if (kept !== undefined) return kept;
  const n = Math.round(Date.UTC(getYear(d), getMonth(d) - 1, getDay(d)) / 86_400_000);
  if (dayNumbers.size > 20_000) dayNumbers.clear();
  dayNumbers.set(d, n);
  return n;
}

/** Inclusive on both ends. */
export function isWithin(d: IsoDate, start: IsoDate, end: IsoDate): boolean {
  return d >= start && d <= end;
}

export function isInMonth(d: IsoDate, year: number, month: number): boolean {
  return getYear(d) === year && getMonth(d) === month;
}

/** Days remaining in the month, counting today. Never negative. */
export function daysLeftInMonth(from: IsoDate): number {
  const total = daysInMonth(getYear(from), getMonth(from));
  return Math.max(0, total - getDay(from) + 1);
}

/** Month name from a 1-12 number. */
export function monthName(month: number): string {
  return MONTH_NAMES[month - 1] ?? "";
}

/** 1-12 from a month name, or 0 if unrecognised. Case-insensitive. */
export function monthNumber(name: string): number {
  const idx = MONTH_NAMES.findIndex(
    (m) => m.toLowerCase() === name.trim().toLowerCase(),
  );
  return idx + 1;
}

/** "28 August 2026" */
export function formatLong(d: IsoDate): string {
  return `${getDay(d)} ${monthName(getMonth(d))} ${getYear(d)}`;
}

/** "August 28, 2026" */
export function formatMedium(d: IsoDate): string {
  return `${monthName(getMonth(d))} ${getDay(d)}, ${getYear(d)}`;
}

/** "08/28/2026": matches the Excel's display format. */
export function formatShort(d: IsoDate): string {
  return `${pad(getMonth(d))}/${pad(getDay(d))}/${getYear(d)}`;
}

/** Every date in an inclusive range. */
export function eachDay(start: IsoDate, end: IsoDate): IsoDate[] {
  const out: IsoDate[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
}

/** "9:42 PM, evening": the clock and the part of the day, from a local time. */
export function timeInWords(now: Date): string {
  const h = now.getHours();
  const m = now.getMinutes();
  const clock = `${h % 12 === 0 ? 12 : h % 12}:${pad(m)} ${h < 12 ? "AM" : "PM"}`;
  const part = h < 5 ? "night, after midnight" : h < 12 ? "morning" : h < 13 ? "noon" : h < 18 ? "afternoon" : h < 22 ? "evening" : "night";
  return `${clock}, ${part}`;
}

/**
 * Today, the time, the last seven days and the weeks, as lines for a model.
 *
 * The owner, 26 October 2026: "make the ai etc knows days, time etc". A
 * model given "Today is 2026-10-25" has to work out on its own that "last
 * friday" is the 23rd, and that is where it goes wrong. Every date it needs
 * for a weekday, "two days ago", "this week" or "tonight" is written here.
 */
export function calendarLines(asOf: IsoDate, now?: Date): string[] {
  const week = (d: IsoDate): IsoDate => addDays(d, -((dayOfWeek(d) + 6) % 7));
  const monday = week(asOf);
  const y = getYear(asOf);
  const m = getMonth(asOf);
  const inMonth = daysInMonth(y, m);
  const next = m === 12 ? makeDate(y + 1, 1, 1) : makeDate(y, m + 1, 1);
  const back = [1, 2, 3, 4, 5, 6, 7].map((n) => {
    const d = addDays(asOf, -n);
    return `${dayInWords(d)} (${d}${n === 1 ? ", yesterday" : n === 2 ? ", the day before yesterday" : `, ${n} days ago`})`;
  });
  return [
    `Today is ${dayInWords(asOf)}, ${y} (${asOf})${now ? `, ${timeInWords(now)} by the phone's clock` : ""}. Tomorrow is ${dayInWords(addDays(asOf, 1))} (${addDays(asOf, 1)}).`,
    `The days before it: ${back.join("; ")}.`,
    `A weekday said without a date is the latest one on or before today (Friday is ${addDays(asOf, -((dayOfWeek(asOf) - 5 + 7) % 7))}); last Friday is the latest before today. A week runs Monday to Sunday: this week ${monday} to ${addDays(monday, 6)}, last week ${addDays(monday, -7)} to ${addDays(monday, -1)}, next week ${addDays(monday, 7)} to ${addDays(monday, 13)}.`,
    `${MONTH_NAMES[m - 1] ?? ""} ${y} has ${inMonth} days: today is day ${getDay(asOf)}, with ${inMonth - getDay(asOf) + 1} left counting today. ${MONTH_NAMES[getMonth(next) - 1] ?? ""} ${getYear(next)} starts on ${dayInWords(next)}.`,
  ];
}
