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
