/**
 * "Change the date of my last entry", "edit my last food entry", "the date
 * on #0045 is wrong": which entry, and what about it, with the new value not
 * said yet. The first went to the model and the second was asked "How much
 * was it?" (23 December 2026 sweep). The entry is put up to be edited, what
 * is to change is asked for once, and the reply is read as that.
 */
import { formatMedium } from "./dates";
import { formatMoney } from "./money";
import type { Transaction } from "./types";

export type EditField = "date" | "amount" | "fee" | "account" | "category" | "description";

const FIELDS: readonly (readonly [string, EditField])[] = [
  ["date|day|petsa", "date"],
  ["fees?|transaction\\s+fee|transfer\\s+fee", "fee"],
  ["amount|price|cost|total|figure|value|halaga", "amount"],
  ["wallet|account|source", "account"],
  ["category|kind|type|item", "category"],
  ["description|desc|notes?|name|label|title", "description"],
];
const FIELD = `(${FIELDS.map(([words]) => words).join("|")})`;
const fieldOf = (word: string | undefined): EditField | null => (word ? (FIELDS.find(([words]) => new RegExp(`^(?:${words})$`, "i").test(word.trim()))?.[1] ?? null) : null);

const LEAD = String.raw`^\s*(?:(?:please|pls|ok(?:ay)?|so|and|now|also|oops|wait|actually|(?:can|could|may)\s+(?:you|i)|i\s+(?:want|need|have|would\s+like)\s+to|i'?d\s+like\s+to|let\s+me|is\s+it\s+possible\s+to|paki|help\s+me)\b[\s,]*)*`;
const EDITS = String.raw`(?:edit|change|fix|update|correct|modify|adjust|palitan|baguhin|itama)`;
const NOUN = String.raw`(?:one|entry|record|transaction|row|purchase|payment|expense)`;
// "#0045", "my last entry", "the latest food entry".
const NUMBERED = String.raw`(?:(?:the\s+)?(?:${NOUN}|number)\s+)?#\s*(\d{1,6})`;
const NEWEST = String.raw`(?:the\s+|my\s+)?(?:very\s+)?(?:last|latest|newest|most\s+recent)\s+((?:[a-z][a-z'&-]*\s+){0,3}?)${NOUN}`;
const END = String.raw`(?:\s+(?:please|pls|now|po))?\s*[.!?]*\s*$`;
const WRONG = String.raw`(?:(?:is|was|are|looks?)\s+)?(?:wrong|incorrect|not\s+(?:right|correct)|mali|a\s+mistake)`;

const SHAPES: readonly (readonly [RegExp, "number" | "newest"])[] = [
  [new RegExp(`${LEAD}${EDITS}\\s+(?:(?:the\\s+)?${FIELD}\\s+(?:of|for|on|in|from)\\s+)?${NUMBERED}${END}`, "i"), "number"],
  [new RegExp(`${LEAD}${EDITS}\\s+(?:(?:the\\s+)?${FIELD}\\s+(?:of|for|on|in|from)\\s+)?${NEWEST}${END}`, "i"), "newest"],
  [new RegExp(`${LEAD}(?:the\\s+)?${FIELD}\\s+(?:of|for|on|in)\\s+${NUMBERED}\\s+${WRONG}${END}`, "i"), "number"],
  [new RegExp(`${LEAD}(?:the\\s+)?${FIELD}\\s+(?:of|for|on|in)\\s+${NEWEST}\\s+${WRONG}${END}`, "i"), "newest"],
];

export interface BareEdit {
  /** The record named, or null for the newest one. */
  readonly record: number | null;
  /** The words between "last" and "entry": "food", or "" for the newest of all. */
  readonly about: string;
  readonly field: EditField | null;
}

/** What is to be edited, when nothing says what to. */
export function readBareEdit(text: string): BareEdit | null {
  const t = text.trim().replace(/[’`]/g, "'").replace(/\s+/g, " ");
  if (!t || t.length > 90) return null;
  for (const [shape, by] of SHAPES) {
    const m = shape.exec(t);
    if (!m) continue;
    const field = fieldOf(m[1]);
    if (by === "number") {
      // "Edit #0045" opens it for editing already, with nothing to ask.
      return field === null ? null : { record: Number(m[2]), about: "", field };
    }
    const about = (m[2] ?? "").trim();
    // "Change the last month's entry" and "the last two entries" are a window and a count.
    if (/\b(?:month|week|year|night|day|time|two|three|four|five|few|budget|plan|debt|limit|allocation)(?:'?s)?\b/i.test(about)) return null;
    return { record: null, about, field };
  }
  return null;
}

const ASKED: readonly (readonly [RegExp, "number" | "newest"])[] = (["number", "newest"] as const).map((by) => [
  new RegExp(`${LEAD}(?:what(?:'s|\\s+is|\\s+was|\\s+are)|how\\s+much\\s+(?:is|was)|tell\\s+me|show\\s+me|check)\\s+(?:the\\s+)?${FIELD}\\s+(?:of|for|on|in|from)\\s+${by === "number" ? NUMBERED : NEWEST}\\s*[.!?]*\\s*$`, "i"),
  by,
]);

/** "What is the fee of #0940", "what was the date of my last entry": one thing an entry says. */
export function readFieldAsk(text: string): BareEdit | null {
  const t = text.trim().replace(/[’`]/g, "'").replace(/\s+/g, " ");
  if (!t || t.length > 90) return null;
  for (const [shape, by] of ASKED) {
    const m = shape.exec(t);
    const field = fieldOf(m?.[1]);
    if (!m || !field) continue;
    if (by === "number") return { record: Number(m[2]), about: "", field };
    const about = (m[2] ?? "").trim();
    return /\b(?:month|week|year|budget|plan|debt|limit|allocation)(?:'?s)?\b/i.test(about) ? null : { record: null, about, field };
  }
  return null;
}

/** That one thing, in words. */
export function fieldWords(field: EditField, row: Transaction): string {
  const no = `#${String(row.recordNumber).padStart(4, "0")}`;
  const name = `${no}, ${row.item.trim() || (row.type === "Transfer" ? "a transfer" : row.type)}${field === "amount" ? "" : ` ${formatMoney(row.amount)}`},`;
  switch (field) {
    case "date":
      return `${name} is dated **${formatMedium(row.date)}**${row.coversTo ? ` to **${formatMedium(row.coversTo)}**` : ""}.`;
    case "amount":
      return `${name} is **${formatMoney(row.amount)}**${row.fee > 0 ? `, with a ${formatMoney(row.fee)} fee on top` : ""}, on ${formatMedium(row.date)}.`;
    case "fee":
      return `${name} has ${row.fee > 0 ? `a fee of **${formatMoney(row.fee)}**, so ${formatMoney(row.amount + row.fee)} in all` : "**no fee**"}.`;
    case "account":
      return `${name} ${row.type === "Transfer" ? `went from **${row.fromWallet || "no account"}** to **${row.toWallet || "outside your accounts"}**` : row.fromWallet ? `came out of **${row.fromWallet}**` : row.toWallet ? `went into **${row.toWallet}**` : "names no account"}.`;
    case "category":
      return row.type === "Spending" || row.type === "Revenue" ? `${no}, ${formatMoney(row.amount)} on ${formatMedium(row.date)}, is under **${row.item.trim() || "no category"}**.` : `${name} is a ${row.type === "Transfer" ? "transfer" : "debt entry"}, so it has no category.`;
    default:
      return row.description.trim() ? `${name} says "**${row.description.trim()}**".` : `${name} has no description.`;
  }
}

const OF_IT = String.raw`(?:\s+(?:of|for|on|in)\s+(?:it|this|that|(?:the|this|that)\s+(?:card|one|entry)|(?:the\s+|my\s+)?(?:last|latest)\s+(?:one|entry)))?`;
const ON_CARD: readonly RegExp[] = [
  new RegExp(`${LEAD}${EDITS}\\s+(?:the\\s+|its\\s+|it's\\s+)?${FIELD}${OF_IT}${END}`, "i"),
  new RegExp(`${LEAD}(?:that'?s\\s+(?:the\\s+)?|the\\s+)?(?:wrong|incorrect|mali(?:ng)?)\\s+(?:ang\\s+|yung\\s+)?${FIELD}${OF_IT}${END}`, "i"),
  new RegExp(`${LEAD}(?:the\\s+|its\\s+)?${FIELD}${OF_IT}\\s+${WRONG}${END}`, "i"),
];

/** "Change the date", "wrong amount", "the fee is wrong" under a card: what of it, with nothing said of what it becomes. */
export function readCardField(text: string): EditField | null {
  const t = text.trim().replace(/[’`]/g, "'").replace(/\s+/g, " ");
  if (!t || t.length > 70) return null;
  for (const shape of ON_CARD) {
    const field = fieldOf(shape.exec(t)?.[1]);
    if (field) return field;
  }
  return null;
}

/** "Remove the description", "take off the fee" under a card: what of it is to be blank. */
export function readCardClear(text: string): "fee" | "description" | null {
  const m = new RegExp(`${LEAD}(?:remove|delete|clear|erase|drop|take\\s+(?:off|out|away))\\s+(?:the\\s+|its\\s+)?${FIELD}${OF_IT}${END}`, "i").exec(text.trim());
  const field = fieldOf(m?.[1]);
  return field === "fee" || field === "description" ? field : null;
}

/** What a card or a saved entry says, as the questions below need it. */
export type Said = Pick<Transaction, "date" | "amount" | "fee" | "fromWallet" | "toWallet" | "item" | "description"> & { readonly type: string };

/** What the entry says now of what is to change, and what is wanted back. */
export function editAsks(field: EditField | null, row: Said): string {
  const eg = (words: string): string => `Say it, like ${words}.`;
  switch (field) {
    case "date":
      return `It is dated ${formatMedium(row.date)}. What should the date be? ${eg('"yesterday" or "august 12"')}`;
    case "amount":
      return `It is ${formatMoney(row.amount)} now. What should the amount be? ${eg('"250"')}`;
    case "fee":
      return row.type === "Transfer" || row.type === "Spending"
        ? `${row.fee > 0 ? `Its fee is ${formatMoney(row.fee)} now` : "It has no fee now"}. What should the fee be? ${eg(row.fee > 0 ? '"15", or "no fee"' : '"15"')}`
        : "Only money that went out carries a fee, so this one has none to change.";
    case "account":
      return row.type === "Transfer"
        ? `It goes from ${row.fromWallet || "no account"} to ${row.toWallet || "outside your accounts"}. Which side should change? ${eg('"from Cash" or "to Cash", with your account')}`
        : `It is on ${row.fromWallet || row.toWallet || "no account"} now. Which account should it be? Say its name.`;
    case "category":
      return row.type === "Spending" || row.type === "Revenue" ? `It is under ${row.item || "no category"} now. What should it be? Say the category.` : `It is a ${row.type === "Transfer" ? "transfer" : "debt entry"}, so it has no category to change.`;
    case "description":
      return `${row.description.trim() ? `It says "${row.description.trim()}" now` : "It has no description yet"}. What should it say?`;
    default:
      return 'Press Edit this, or say what changes, like "200" for the amount or "yesterday, from Cash".';
  }
}

/** The new description said back, or null when the reply is something else: a question, or a new entry of its own. */
export function describedReply(said: string): string | null {
  const t = said.trim();
  if (!t || t.length > 160 || /\n|\?\s*$|#\s*\d/.test(t)) return null;
  if (/^\s*(?:show|delete|remove|add|edit|change|chart|how|what|why|when|where|who|which|is|are|can|could|do|does|did|should|undo|open|list|find|cancel|stop|skip)\b/i.test(t)) {
    const named = /^\s*(?:change|edit|set|make)\s+(?:it|that|the\s+(?:description|name|title|note))\s+(?:to|into|as)\s+(.{1,160}?)\s*[.!]*$/i.exec(t);
    return named?.[1] ? named[1].replace(/^["'“”]+|["'“”]+$/g, "").trim() : null;
  }
  // "Lunch 120 cash" is an entry of its own, typed while this one waits.
  if (/\d[\d,.]*/.test(t) && /\b(?:cash|from|with|using|paid|bought|spent)\b/i.test(t)) return null;
  return t
    .replace(/^(?:(?:it\s+(?:should\s+(?:say|be)|is|was)|should\s+(?:say|be)|make\s+it|call\s+it|name\s+it|say)\s+)/i, "")
    .replace(/^["'“”]+|["'“”]+$/g, "")
    .trim() || null;
}

/** The new fee said back, in centavos: "15", "15 pesos", "no fee". Null when it is something else. */
export function feeReply(said: string): number | null {
  const t = said.trim();
  if (/^(?:(?:there\s+(?:is|was)|it\s+(?:has|had)|make\s+it|set\s+it\s+to)\s+)?(?:no\s+fees?|none|zero|0|wala(?:\s+na)?|remove\s+(?:it|the\s+fee)|without(?:\s+a)?\s+fee)\s*[.!]*$/i.test(t)) return 0;
  const m = /^(?:(?:it\s+(?:is|was|should\s+be)|should\s+be|make\s+it|set\s+it\s+to|the\s+fee\s+(?:is|was)|fee)\s+)?(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)(?:\s*(?:pesos?|php))?(?:\s+fees?)?\s*[.!]*$/i.exec(t);
  if (!m?.[1]) return null;
  const [whole = "0", part = ""] = m[1].replace(/,/g, "").split(".");
  return Number(whole) * 100 + Number(part.padEnd(2, "0") || 0);
}
