/**
 * The entries an answer names, found in its words, so each can be opened.
 *
 * The owner, 22 December 2026: "when I ask for showing entry or a entry
 * number or any entry i want it to have ui that is clickable too". The words
 * are left exactly as they were written, by the app or the model: this only
 * says which part of them is an entry's number.
 *
 * A number is a link only when it reads as a record: "#0045", "#3899",
 * "entry 45". "#1 expense" is a ranking, so one or two digits need the word
 * beside them, and "#3,948 entries" is a count.
 */

import { formatLong, formatMedium } from "./dates";
import type { Transaction } from "./types";

export type RefPart = { readonly text: string } | { readonly text: string; readonly record: number };

const REF = /#(\d{3,6})(?![\d,]*\d|\.\d)|\b((?:entry|record)\s+(?:no\.?\s*|number\s+)?#?)(\d{1,6})\b(?![,.]\d|\s*(?:pesos?|entries|records|days?|times|months?)\b)/gi;

/** The words, cut where an entry is named. One part and no record when none is. */
/**
 * Two rows under one number, as a purchase on credit and the fee on it are:
 * the purchase. Null when they are two different entries, so a number never
 * opens the wrong one. "#0064" in an answer could not be pressed at all
 * (owner's screenshot, 28 December 2026).
 */
export function mainOfPair(a: Transaction, b: Transaction): Transaction | null {
  const one = a.date === b.date && a.type === b.type && (a.debtId ? a.debtId === b.debtId : a.item === b.item);
  return one ? (b.total > a.total ? b : a) : null;
}

export function refParts(text: string): RefPart[] {
  const out: RefPart[] = [];
  let at = 0;
  for (const m of text.matchAll(REF)) {
    const start = m.index;
    if (start > at) out.push({ text: text.slice(at, start) });
    out.push({ text: m[0], record: Number(m[1] ?? m[3]) });
    at = start + m[0].length;
  }
  if (at < text.length || out.length === 0) out.push({ text: text.slice(at) });
  return out;
}

/**
 * The entries an answer is about, in the order it names them.
 *
 * "Your last food entry is #0046, for PHP 120.00", then "Delete that": the
 * answer's own subject is what "that" is, and it was searched for in the
 * whole ledger instead (22 December 2026). When its opening names one entry
 * the rest are only compared with it, so that one is the subject. An answer
 * that gives no number but one entry's exact amount and day names it too.
 */
/** An answer's first sentence, its bold marks aside. */
export const openingOf = (text: string): string => text.replace(/\*/g, "").trim().split(/\n|(?<=[a-z)\d][.!?])\s+(?=[A-Z])/)[0] ?? "";

export function entriesTold(text: string, transactions: readonly Transaction[]): Transaction[] {
  const named = (part: string): Transaction[] => {
    const numbers = [...new Set(refParts(part).flatMap((p) => ("record" in p ? [p.record] : [])))];
    return numbers.flatMap((n) => transactions.filter((t) => t.recordNumber === n));
  };
  const all = named(text);
  if (all.length > 1) {
    const opening = named(openingOf(text));
    return opening.length === 1 ? opening : all;
  }
  if (all.length === 1) return all;
  const amounts = new Set([...text.matchAll(/(?:₱|PHP\s?)([\d,]+\.\d{2})\b/g)].map((m) => Number((m[1] ?? "").replace(/[,.]/g, ""))));
  if (amounts.size === 0) return [];
  const plain = text.replace(/\*/g, "");
  const hits = transactions.filter((t) => amounts.has(t.total) && [formatMedium(t.date), formatLong(t.date), formatMedium(t.date).replace(/^([A-Z][a-z]{2})[a-z]*/, "$1")].some((d) => plain.includes(d)));
  return hits.length === 1 ? hits : [];
}

/**
 * A line that is one entry and nothing else, as `entryLine` writes it:
 * "#0045 · Aug 2, 2026 · Water · ₱150.00". It is drawn as the entry's row.
 * Anything more than that is a sentence, and a sentence keeps its words.
 */
const LINE = /^#(\d{4,6}) · [A-Z][a-z]{2} \d{1,2}, \d{4} · .*?(?:₱|PHP )([\d,]+\.\d{2})$/;

export function entryOnLine(line: string): { readonly record: number; readonly saidTotal: number } | null {
  const m = LINE.exec(line.trim());
  if (!m?.[1] || !m[2]) return null;
  const [pesos, centavos] = m[2].replace(/,/g, "").split(".");
  return { record: Number(m[1]), saidTotal: Number(pesos) * 100 + Number(centavos) };
}

const JOINS = String.raw`(?:for|from|on|in|at|to|via|with|using|of|the|an?|and|spent|paid|bought|worth|dated|(?:date|day|when|wallet|account|entry|record|amount|total|cost|price|category|kind|type|item|what|description)(?=\s*:)|(?:entry|record)(?=\s+(?:no\.?\s*)?#))`;
const DAY = String.raw`(?:20\d{2}-\d{2}-\d{2}|(?:[A-Z][a-z]+day,?\s+)?(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\.?\s+\d{1,2}(?:,?\s+20\d{2})?)`;
const FIGURE = String.raw`[+\u2212-]?\s?(?:\u20b1|PHP\s?)[\d,]+(?:\.\d{2})?`;

/** The one entry a line names by number, or null when it names none or more than one. */
export function entryNamed(line: string): number | null {
  const refs = refParts(line).flatMap((p) => ("record" in p ? [p.record] : []));
  return refs.length === 1 ? (refs[0] ?? null) : null;
}

export interface PartsOfLine {
  /** What is said past what the entry's row shows. */
  readonly rest: string;
  readonly numbered: boolean;
  readonly priced: boolean;
  readonly dated: boolean;
  /** The figure said is the entry's fee, not its total. */
  readonly fee: boolean;
}

/** A line about an entry with everything its row shows taken off the front: number, amount, day, names. Null when it names another entry. */
export function partsOfLine(line: string, row: Transaction): PartsOfLine | null {
  const known = [row.description, row.item, row.fromWallet, row.toWallet, row.category, row.type, row.type === "Transfer" ? "Transaction Fee" : ""]
    .map((n) => n.trim())
    .filter((n) => n.length > 1)
    .sort((a, b) => b.length - a.length)
    .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const next = new RegExp(String.raw`^[\s:;,.()|\u00b7"-]*(?:${JOINS}[\s:]+)*(#\d{3,6}\b|${FIGURE}|${DAY}${known.length > 0 ? `|(?:${known.join("|")})(?![A-Za-z0-9])` : ""})`, "i");
  let left = line.replace(/\*\*/g, "").trim();
  let [numbered, priced, dated, fee] = [false, false, false, false];
  for (let m = next.exec(left); m; m = next.exec(left)) {
    const part = m[1] ?? "";
    if (/^#/.test(part)) {
      if (numbered || Number(part.slice(1)) !== row.recordNumber) return null;
      numbered = true;
    } else if (/\u20b1|PHP/i.test(part)) {
      const [pesos, centavos = "00"] = part.replace(/[^\d.]/g, "").split(".");
      const value = Number(pesos) * 100 + Number(centavos);
      // Another figure is something said about it: "₱200.00 more than usual".
      if (priced || (value !== row.total && value !== row.amount && (row.fee === 0 || value !== row.fee))) break;
      priced = true;
      fee = value !== row.total && value !== row.amount;
    } else if (new RegExp(`^${DAY}$`, "i").test(part)) {
      if (dated) break;
      dated = true;
    } else if (/^\s+(?:is|was|are|were|has|had|took|went|cost|costs)\b/i.test(left.slice(m[0].length))) {
      // "Food is ₱50.00 above its usual month" is about Food, not the entry's own name again.
      break;
    }
    left = left.slice(m[0].length);
  }
  const rest = left.replace(/^[\s:;,.()|\u00b7"-]+/, "").replace(/^(?:(?:and|which|that)\s+)?(?:is|was)\s+/i, "").trim();
  return { rest: /[a-z]{3}/i.test(rest) ? rest.charAt(0).toUpperCase() + rest.slice(1) : "", numbered, priced, dated, fee };
}

/**
 * What a line says about an entry past what its row already shows: "part of
 * the spending that put December over" of "#0045: ₱330.00 for Food from
 * Cash on December 26, 2026, part of the ...". Empty when it says no more.
 * Null when the line is a sentence with an entry in it, not an entry with
 * something said of it: its number and its own amount have to come first, or
 * its number alone when the line gives no amount.
 */
export function saidOfEntry(line: string, row: Transaction): string | null {
  const p = partsOfLine(line, row);
  if (!p?.numbered || (!p.priced && /\u20b1|PHP\s?\d/i.test(line))) return null;
  return p.rest;
}
