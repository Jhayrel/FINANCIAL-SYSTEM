/**
 * Talk that goes on about one kind of spending: a list of the biggest, then
 * "the second one, show it by month", "why was the highest month like that?",
 * "take out the biggest entry, what is left?", "now the same for last year".
 *
 * Each stands on the one before it, so each needs the kind and the year in
 * focus. Sent as five questions they were read as five searches: "No entry
 * mentions second" (the owner's test, 28 December 2026).
 */

import { MONTH_NAMES } from "./dates";
import { formatMoney, type Centavos } from "./money";
import { costOf } from "./totals";
import type { Transaction } from "./types";

export type KindStep =
  | { readonly step: "nth"; readonly nth: number; readonly how: "month" | "entries" | "total" }
  | { readonly step: "why"; readonly end: "highest" | "lowest" }
  | { readonly step: "without" }
  | { readonly step: "same"; readonly year: number };

const ORDINAL = ["first", "second", "third", "fourth", "fifth"];

export function readKindStep(text: string, thisYear: number): KindStep | null {
  const t = text.trim();
  if (t.length > 110 || t.includes("\n")) return null;
  const nth = /\b(?:the\s+)?(first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th|top)\s+(?:one|kind|item|on\s+the\s+list)\b/i.exec(t);
  if (nth) {
    const at = nth[1]!.toLowerCase() === "top" ? 0 : /^\d/.test(nth[1]!) ? Number(nth[1]![0]) - 1 : ORDINAL.indexOf(nth[1]!.toLowerCase());
    if (/\b(?:by|per|each|every)\s+month\b|\bmonth\s+by\s+month\b|\bmonthly\b|\bchart\b|\bgraph\b|\btrend\b/i.test(t)) return { step: "nth", nth: at, how: "month" };
    if (/\b(?:entries|transactions|list|records?|what\s+(?:did|was|were))\b/i.test(t)) return { step: "nth", nth: at, how: "entries" };
    return /\b(?:how\s+much|total|tell\s+me|about|show|explain|open)\b/i.test(t) ? { step: "nth", nth: at, how: "total" } : null;
  }
  const why = /\b(?:why|what\s+(?:happened|made|caused)|how\s+come)\b[^?.!]{0,30}\b(highest|biggest|largest|top|peak|dearest|most\s+expensive|lowest|smallest|cheapest)\s+(?:month|bar|one)\b/i.exec(t) ?? /^(?:and\s+|how\s+about\s+|what\s+about\s+)?(?:the\s+)?(highest|biggest|largest|lowest|smallest)\s+(?:month|bar|one)\b[^?.!]{0,6}\bwhy\b/i.exec(t);
  if (why) return { step: "why", end: /lowest|smallest|cheapest/i.test(why[1]!) ? "lowest" : "highest" };
  if (/\b(?:take\s+(?:out|away|off)|remove|without|exclude|leave\s+out|minus|less)\s+(?:the\s+|that\s+|its\s+)?(?:biggest|largest|highest|top|most\s+expensive|dearest)\s+(?:entry|one|purchase|transaction|item)?\b/i.test(t) && !/\b(?:delete|for\s+good|permanently)\b/i.test(t)) return { step: "without" };
  const same = /\b(?:the\s+same|same\s+thing|do\s+(?:that|it|this))\b[^?.!]{0,16}\b(?:for|in|with|on)\s+(last\s+year|this\s+year|20\d{2})\b/i.exec(t);
  if (same) return { step: "same", year: /last/i.test(same[1]!) ? thisYear - 1 : /this/i.test(same[1]!) ? thisYear : Number(same[1]) };
  return null;
}

/** The kinds in the order an answer or a chart gave them. */
export function rankedIn(said: string, kinds: readonly string[]): string[] {
  const low = said.toLowerCase();
  return kinds
    .map((k) => ({ k, at: low.search(new RegExp(`(?<![a-z])${k.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z])`)) }))
    .filter((x) => x.at >= 0)
    .sort((a, b) => a.at - b.at)
    .map((x) => x.k);
}

const no = (t: Transaction): string => `#${String(t.recordNumber).padStart(4, "0")}`;
const about = (t: Transaction): string => `${no(t)}${t.description ? ` ${t.description}` : ""}, ${formatMoney(costOf(t))} on ${MONTH_NAMES[Number(t.date.slice(5, 7)) - 1]} ${Number(t.date.slice(8, 10))}`;
const mineOf = (rows: readonly Transaction[], item: string, year: number): Transaction[] => rows.filter((t) => (item === "" || t.item === item) && t.date.startsWith(String(year)) && costOf(t) > 0);
const sum = (rows: readonly Transaction[]): Centavos => rows.reduce((s, t) => s + costOf(t), 0);

function monthsOf(rows: readonly Transaction[]): { readonly m: string; readonly total: Centavos; readonly rows: Transaction[] }[] {
  const by = new Map<string, Transaction[]>();
  for (const t of rows) by.set(t.date.slice(0, 7), [...(by.get(t.date.slice(0, 7)) ?? []), t]);
  return [...by].map(([m, list]) => ({ m, total: sum(list), rows: list })).sort((a, b) => b.total - a.total || a.m.localeCompare(b.m));
}
const named = (m: string): string => `${MONTH_NAMES[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;

/** The kind by name; blank is all of their spending. */
const called = (item: string): string => item || "spending";

/** Why the highest (or lowest) month of a kind was so: the entries that made it, against its other months. */
export function whyMonthWords(item: string, year: number, end: "highest" | "lowest", rows: readonly Transaction[]): string {
  const months = monthsOf(mineOf(rows, item, year));
  if (months.length === 0) return `There is no ${called(item)} in ${year}, so no month stands out.`;
  const it = end === "highest" ? months[0]! : months[months.length - 1]!;
  const rest = months.filter((m) => m !== it);
  const list = [...it.rows].sort((a, b) => costOf(b) - costOf(a));
  const big = list[0]!;
  const share = Math.round((costOf(big) * 100) / it.total);
  const others = rest.length > 0 ? Math.round(rest.reduce((s, m) => s + m.total, 0) / rest.length) : 0;
  const head =
    list.length === 1
      ? `**${named(it.m)} is one entry**: ${about(big)}.`
      : share >= 50 && end === "highest"
        ? `**${named(it.m)} was ${end} because of one entry**: ${about(big)}, ${share}% of that month's ${formatMoney(it.total)}.`
        : `**${named(it.m)} was ${end} at ${formatMoney(it.total)}, from ${list.length} entries**, not one large one.`;
  const less = it.total - costOf(big);
  return [
    head,
    list.length > 1 ? list.slice(0, 4).map((t) => `- ${about(t)}`).join("\n") + (list.length > 4 ? `\n- And ${list.length - 4} more, ${formatMoney(sum(list.slice(4)))}` : "") : "",
    rest.length > 0 ? `The other ${rest.length === 1 ? "month" : `${rest.length} months`} with ${called(item)} came to ${formatMoney(others)} on average.${share >= 50 && list.length > 1 && end === "highest" ? ` Without that entry, ${named(it.m)} would be ${formatMoney(less)}.` : ""}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** A kind's year with its biggest entry left out. Nothing is deleted. */
export function withoutBiggestWords(item: string, year: number, rows: readonly Transaction[]): string {
  const mine = mineOf(rows, item, year);
  if (mine.length === 0) return `**There is no ${called(item)} in ${year}**, so there is nothing to take out.`;
  const big = [...mine].sort((a, b) => costOf(b) - costOf(a))[0]!;
  const [all, left] = [sum(mine), sum(mine) - costOf(big)];
  const months = monthsOf(mine.filter((t) => t !== big));
  return [
    `**${formatMoney(left)} of ${called(item)} is left in ${year}** without its biggest entry, ${about(big)}. With it, ${formatMoney(all)}. Nothing is deleted.`,
    `| ${item || "Spending"}, ${year} | Amount | Entries |\n|---|---:|---:|\n| All of it | ${formatMoney(all)} | ${mine.length} |\n| The biggest entry | ${formatMoney(costOf(big))} | 1 |\n| What is left | ${formatMoney(left)} | ${mine.length - 1} |`,
    months[0] ? `Then the highest month is ${named(months[0].m)}, ${formatMoney(months[0].total)}.` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}
