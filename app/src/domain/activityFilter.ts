/**
 * The Activity screen's period and search, which the list and its PDF both
 * follow (owner, 27 October 2026: "the pdf in activity add filter").
 *
 * Days are the device's own calendar days, as the list's day headings are.
 */

import type { ActivityEvent } from "./activity";
import { describeRange } from "./dayRange";
import { MONTH_NAMES } from "./dates";

/**
 * A fixed span, one calendar month as "m:2026-11" (owner, 13 December 2026: a
 * PDF of a month), or any days as "d:2026-12-01..2026-12-15" (22 December
 * 2026: "like adding filter to export"), either end left open when blank.
 */
export type Period =
  | "all"
  | "today"
  | "yesterday"
  | "thisWeek"
  | "lastWeek"
  | "week"
  | "month"
  | "lastMonth"
  | "year"
  | "lastYear"
  | `m:${string}`
  | `d:${string}..${string}`;

/** Any days, both included; a blank end is open. */
export const daysPeriod = (from: string, to: string): Period => (from || to ? `d:${from}..${to}` : "all");

/** The two ends of a "d:" period, blank where it is open; null for any other. */
export function chosenDays(period: Period): { readonly from: string; readonly to: string } | null {
  if (!period.startsWith("d:")) return null;
  const [from = "", to = ""] = period.slice(2).split("..");
  // Picked the wrong way round: the same days, first day first.
  return from && to && from > to ? { from: to, to: from } : { from, to };
}

/** Each calendar month the trail has events in, newest first, to pick from. */
export function monthPeriods(events: readonly Pick<ActivityEvent, "at">[]): { readonly id: Period; readonly label: string; readonly phrase: string }[] {
  const months = [...new Set(events.map((e) => localDay(e.at).slice(0, 7)).filter((m) => m.length === 7))].sort().reverse();
  return months.map((m) => {
    const label = `${MONTH_NAMES[Number(m.slice(5, 7)) - 1] ?? ""} ${m.slice(0, 4)}`;
    return { id: `m:${m}` as Period, label, phrase: `in ${label}` };
  });
}

/** The words for a period, picked from the fixed list or a month. */
export function periodWords(period: Period, events: readonly Pick<ActivityEvent, "at">[] = []): { readonly label: string; readonly phrase: string } {
  const found = [...PERIODS, ...monthPeriods(events)].find((p) => p.id === period);
  if (found) return found;
  const days = chosenDays(period);
  if (days) {
    if (!days.from || !days.to) {
      const label = days.from ? `Since ${describeRange({ start: days.from, end: days.from })}` : `Up to ${describeRange({ start: days.to, end: days.to })}`;
      return { label, phrase: label.replace(/^./, (c) => c.toLowerCase()) };
    }
    const label = describeRange({ start: days.from, end: days.to });
    return { label, phrase: days.from === days.to ? `on ${label}` : `from ${label}` };
  }
  const m = period.startsWith("m:") ? period.slice(2) : "";
  const label = m ? `${MONTH_NAMES[Number(m.slice(5, 7)) - 1] ?? ""} ${m.slice(0, 4)}` : "";
  return { label, phrase: label ? `in ${label}` : "" };
}

export const PERIODS: readonly { readonly id: Period; readonly label: string; readonly phrase: string }[] = [
  { id: "all", label: "Any time", phrase: "" },
  { id: "today", label: "Today", phrase: "today" },
  { id: "yesterday", label: "Yesterday", phrase: "yesterday" },
  { id: "thisWeek", label: "This week", phrase: "this week" },
  { id: "lastWeek", label: "Last week", phrase: "last week" },
  { id: "week", label: "The last 7 days", phrase: "in the last 7 days" },
  { id: "month", label: "This month", phrase: "this month" },
  { id: "lastMonth", label: "Last month", phrase: "last month" },
  { id: "year", label: "This year", phrase: "this year" },
  { id: "lastYear", label: "Last year", phrase: "last year" },
];

/** The device's calendar day of a moment, YYYY-MM-DD. */
export function localDay(at: string | Date): string {
  const d = typeof at === "string" ? new Date(at) : at;
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** The first and last day a period covers, both included, blank where it is open; null for any time. */
export function periodDays(period: Period, now: Date): { readonly from: string; readonly to: string } | null {
  const today = localDay(now);
  const y = now.getFullYear();
  const m = now.getMonth();
  const day = (d: Date): string => localDay(d);
  // Monday first, the week the chat, the charts and the AI count (26 October 2026).
  const monday = now.getDate() - ((now.getDay() + 6) % 7);
  const chosen = chosenDays(period);
  if (chosen) return chosen.from || chosen.to ? chosen : null;
  if (period.startsWith("m:")) {
    const m = period.slice(2);
    const last = new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0).getDate();
    return { from: `${m}-01`, to: `${m}-${String(last).padStart(2, "0")}` };
  }
  switch (period) {
    case "all":
      return null;
    case "today":
      return { from: today, to: today };
    case "yesterday": {
      const was = day(new Date(y, m, now.getDate() - 1));
      return { from: was, to: was };
    }
    case "thisWeek":
      return { from: day(new Date(y, m, monday)), to: today };
    case "lastWeek":
      return { from: day(new Date(y, m, monday - 7)), to: day(new Date(y, m, monday - 1)) };
    case "week":
      return { from: day(new Date(y, m, now.getDate() - 6)), to: today };
    case "month":
      return { from: day(new Date(y, m, 1)), to: today };
    case "lastMonth":
      return { from: day(new Date(y, m - 1, 1)), to: day(new Date(y, m, 0)) };
    case "year":
      return { from: `${y}-01-01`, to: today };
    case "lastYear":
      return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` };
    default:
      return null;
  }
}

/** The choice that opens the two dates, in every list of days. */
const CHOOSE = "choose";

/** The days to pick from: the fixed ones, every month with changes in it, and any days at all. */
export function dayOptions(period: Period, events: readonly Pick<ActivityEvent, "at">[]): { readonly id: string; readonly label: string }[] {
  const listed: { id: string; label: string }[] = [...PERIODS, ...monthPeriods(events)].map((p) => ({ id: p.id, label: p.label }));
  const on = listed.some((p) => p.id === period) ? [] : [{ id: period, label: periodWords(period, events).label }];
  // A whole month picked day by day reads as that month: said once.
  const rest = listed.slice(1).filter((p) => !on.some((o) => o.label === p.label));
  return [...listed.slice(0, 1), ...on, ...rest, { id: CHOOSE, label: "Choose the days" }];
}

/** What picking one of `dayOptions` sets: any days start from the ones already showing. */
export function periodPicked(id: string, was: Period, now: Date): Period {
  if (id !== CHOOSE) return id as Period;
  const span = periodDays(was, now);
  const today = localDay(now);
  return daysPeriod(span?.from || today, span?.to || today);
}

export function inPeriod(e: Pick<ActivityEvent, "at">, period: Period, now: Date): boolean {
  const span = periodDays(period, now);
  if (!span) return true;
  const d = localDay(e.at);
  return (!span.from || d >= span.from) && (!span.to || d <= span.to);
}

/**
 * Words, an amount or a record number: "tuition", "#3933", "3933", "9337".
 * Every word must be found somewhere in the event: its line, what it was
 * before and after, the model that proposed it.
 */
export function matchesSearch(e: ActivityEvent, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const number = /^#?0*(\d+)$/.exec(q);
  if (number && e.recordNumber !== undefined && String(e.recordNumber) === number[1]) return true;
  // Pesos and centavos split in whole centavos: no float on money (CLAUDE.md section 4).
  const amount =
    e.amount !== undefined
      ? `${Math.trunc(e.amount / 100)}.${String(Math.abs(e.amount) % 100).padStart(2, "0")} ${Math.trunc((e.amount + (e.amount >= 0 ? 50 : -50)) / 100)}`
      : "";
  const text = [e.summary, e.before ?? "", e.after ?? "", e.model ?? "", e.recordNumber !== undefined ? `#${String(e.recordNumber).padStart(4, "0")}` : "", amount].join(" ").toLowerCase().replace(/,/g, "");
  // "#42" and "#0042" are the same record, written the way the app writes it.
  const norm = (w: string): string => {
    const n = /^#0*(\d+)$/.exec(w);
    return n ? `#${(n[1] ?? "").padStart(4, "0")}` : w;
  };
  return q
    .replace(/,/g, "")
    .split(/\s+/)
    .every((w) => text.includes(norm(w)));
}
