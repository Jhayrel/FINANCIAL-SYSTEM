/**
 * A month as it would be had one kind of spending not happened.
 *
 * "Delete everything I spent on Drinks in November, then tell me what November
 * looks like. Actually don't delete it, just imagine it." (the owner's test,
 * 28 December 2026): it listed the entries to delete, told them how to, and
 * then forecast next year's November. Nothing is deleted here, and the month
 * is the one they named.
 */

import { MONTH_NAMES } from "./dates";
import { formatMoney, type Centavos } from "./money";
import { costOf, incomeOf } from "./totals";
import type { IsoDate, Transaction } from "./types";

export interface WithoutAsk {
  readonly item: string;
  readonly year: number;
  /** 1 to 12, or null for the whole year. */
  readonly month: number | null;
}

const escaped = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const IMAGINED = /\b(?:imagine|pretend|suppose|what\s+if|as\s+if|hypothetical(?:ly)?|(?:don'?t|do\s+not|dont|never)\s+(?:actually\s+|really\s+)?(?:delete|remove|touch)\s+(?:it|them|anything))\b/i;
const GONE = /\b(?:delete|remove|take\s+(?:out|away)|without|exclud\w*|skip(?:ped)?|cut\s+out|never\s+(?:bought|spent|had|paid|got)|(?:had\s*n[o']?t|hadn'?t|did\s*n[o']?t|didn'?t|did\s+not|had\s+not)\s+(?:buy|bought|spen[dt]|pay|paid|have|had|get|got)|no)\b/i;

export function readWithoutKind(text: string, asOf: IsoDate, kinds: readonly string[]): WithoutAsk | null {
  if (!IMAGINED.test(text) || !GONE.test(text)) return null;
  const item = [...kinds].sort((a, b) => b.length - a.length).find((k) => k.length > 2 && new RegExp(`\\b${escaped(k)}\\b`, "i").test(text));
  if (!item) return null;
  const [y, m] = [Number(asOf.slice(0, 4)), Number(asOf.slice(5, 7))];
  const at = MONTH_NAMES.findIndex((n, i) => new RegExp(i === 4 ? String.raw`\b(?:in|last|of|for)\s+may\b` : `\\b${n}\\b`, "i").test(text));
  const said = /\b(20\d{2})\b/.exec(text)?.[1];
  if (at >= 0) return { item, year: said ? Number(said) : at + 1 > m ? y - 1 : y, month: at + 1 };
  if (/\blast\s+month\b/i.test(text)) return m === 1 ? { item, year: y - 1, month: 12 } : { item, year: y, month: m - 1 };
  if (/\bthis\s+month\b/i.test(text)) return { item, year: y, month: m };
  if (/\blast\s+year\b/i.test(text)) return { item, year: y - 1, month: null };
  return said || /\bthis\s+year\b/i.test(text) ? { item, year: said ? Number(said) : y, month: null } : null;
}

const sum = (rows: readonly Transaction[], of: (t: Transaction) => Centavos): Centavos => rows.reduce((s, t) => s + of(t), 0);
const minus = (c: Centavos): string => (c < 0 ? `\u2212${formatMoney(-c)}` : formatMoney(c));
const number = (t: Transaction): string => `#${String(t.recordNumber).padStart(4, "0")}`;

export function withoutKindWords(ask: WithoutAsk, rows: readonly Transaction[]): string {
  const key = ask.month === null ? String(ask.year) : `${ask.year}-${String(ask.month).padStart(2, "0")}`;
  const name = ask.month === null ? String(ask.year) : `${MONTH_NAMES[ask.month - 1]} ${ask.year}`;
  const all = rows.filter((t) => t.date.startsWith(key));
  const gone = all.filter((t) => t.item === ask.item && costOf(t) > 0);
  const [spent, came, less] = [sum(all, costOf), sum(all, incomeOf), sum(gone, costOf)];
  if (less === 0) return `**Nothing was spent on ${ask.item} in ${name}**, so it would look the same: ${formatMoney(spent)} spent. Nothing is deleted.`;
  const left = new Map<string, Centavos>();
  for (const t of all) if (costOf(t) > 0 && t.item !== ask.item) left.set(t.item || t.type, (left.get(t.item || t.type) ?? 0) + costOf(t));
  const top = [...left].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const biggest = [...gone].sort((a, b) => costOf(b) - costOf(a)).slice(0, 3);
  return [
    `**Without ${ask.item}, ${name} would be ${formatMoney(spent - less)} spent, not ${formatMoney(spent)}**: ${formatMoney(less)} less. Nothing is deleted: this only imagines it.`,
    [`| | As it was | Without ${ask.item} |`, "|---|---:|---:|", `| Income | ${formatMoney(came)} | ${formatMoney(came)} |`, `| Spent | ${formatMoney(spent)} | ${formatMoney(spent - less)} |`, `| Left | ${minus(came - spent)} | ${minus(came - spent + less)} |`].join("\n"),
    top.length > 0 ? `Then the most went to ${top.map(([k, v]) => `${k} ${formatMoney(v)}`).join(", ")}.` : "",
    `What is taken out: ${gone.length} ${ask.item} ${gone.length === 1 ? "entry" : "entries"}, the largest ${biggest.map((t) => `${number(t)} ${formatMoney(costOf(t))}`).join(", ")}.`,
  ]
    .filter(Boolean)
    .join("\n\n");
}
