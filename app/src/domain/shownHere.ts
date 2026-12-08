/**
 * "Can you show me here", straight after an answer about entries.
 *
 * The owner, 4 December 2026: the model said two Maya Credit entries on
 * November 21 looked saved twice, "Can you show me here" was answered with
 * safe to spend, and the note said "ai can show everything I want". On 30
 * November: "fix this it hard to find entries". The entries an answer names
 * are put on a list to open, edit or bin, the same list a search makes.
 *
 * Read from the answer, never guessed: the record numbers it gives, or else
 * a day it names with an amount said in the same sentence. Nothing is
 * changed by showing them.
 */
import type { Candidate } from "./recall";
import type { IsoDate, Transaction } from "./types";

const ASKS =
  /^(?:(?:ok(?:ay)?|so|then|pls|please|can\s+you|could\s+you|would\s+you|pwede)\s+)*(?:show|list|display|give|pakita)(?:\s+(?:it|them|those|these))?(?:\s+(?:to\s+)?me)?(?:\s+(?:here|them|those|these|it|that|this|the\s+(?:entries|entry|rows|records|ones|duplicates|transactions)|(?:those|these|the)\s+(?:entries|rows|records|ones|duplicates|transactions)))?(?:\s+(?:here|please|pls|in\s+(?:the\s+)?chat))*\s*[?.!]*$|^(?:where\s+are\s+(?:they|those|these|the\s+entries)|which\s+(?:ones|entries)(?:\s+are\s+(?:they|those))?)\s*[?.!]*$/i;

/** A short ask to see what the last answer was about. */
export function asksToShowHere(said: string): boolean {
  const t = said.trim();
  if (!t || t.split(/\s+/).length > 9) return false;
  if (/\b(?:chart|graph|pie|bar|bars|trend|table)\b/i.test(t)) return false;
  return ASKS.test(t);
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

function daysIn(sentence: string, asOf: IsoDate): IsoDate[] {
  const out: IsoDate[] = [];
  for (const m of sentence.matchAll(/\b(20\d{2})-(\d{2})-(\d{2})\b/g)) out.push(`${m[1]}-${m[2]}-${m[3]}`);
  const named = new RegExp(String.raw`\b(${MONTHS.join("|")}|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(20\d{2}))?\b`, "gi");
  for (const m of sentence.matchAll(named)) {
    const month = MONTHS.findIndex((n) => n.startsWith((m[1] ?? "").toLowerCase().slice(0, 3))) + 1;
    const day = Number(m[2]);
    if (month < 1 || day < 1 || day > 31) continue;
    const year = m[3] ? Number(m[3]) : Number(asOf.slice(0, 4)) - (`${asOf.slice(0, 4)}-${String(month).padStart(2, "0")}` > asOf.slice(0, 7) ? 1 : 0);
    out.push(`${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`);
  }
  return out;
}

function amountsIn(sentence: string): number[] {
  const out: number[] = [];
  for (const m of sentence.matchAll(/(?:₱|php\s*)(\d{1,3}(?:,\d{3})*|\d+)(?:\.(\d{1,2}))?/gi)) {
    const whole = Number((m[1] ?? "").replace(/,/g, ""));
    const cents = m[2] ? Number(m[2].padEnd(2, "0")) : 0;
    if (Number.isFinite(whole)) out.push(whole * 100 + cents);
  }
  return out;
}

/** The entries an answer names, as a list to show. Empty when it names none clearly. */
export function rowsNamedIn(answer: string, transactions: readonly Transaction[], asOf: IsoDate): Candidate[] {
  const text = answer.replace(/\*\*|__/g, "");
  const live = transactions.filter((t) => !t.partOf);
  const numbers = [...new Set([...text.matchAll(/#\s?(\d{1,5})\b/g)].map((m) => Number(m[1])))];
  if (numbers.length > 0) {
    const rows = numbers.map((n) => live.find((t) => t.recordNumber === n)).filter((t): t is Transaction => t !== undefined);
    return rows.slice(0, 20).map((row) => ({ row, score: 100, why: ["Named in the answer above."] }));
  }
  const found = new Map<string, Candidate>();
  for (const sentence of text.split(/(?<=[.!?])\s+|\n+/)) {
    const days = daysIn(sentence, asOf);
    const amounts = amountsIn(sentence);
    if (days.length === 0 || amounts.length === 0) continue;
    for (const row of live) {
      if (!days.includes(row.date)) continue;
      if (!amounts.includes(row.amount) && !amounts.includes(row.total)) continue;
      found.set(row.id, { row, score: 90, why: ["The day and amount in the answer above."] });
    }
  }
  return [...found.values()].sort((a, b) => a.row.recordNumber - b.row.recordNumber).slice(0, 20);
}
