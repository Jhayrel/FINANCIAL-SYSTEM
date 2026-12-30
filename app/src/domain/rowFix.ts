/**
 * A saved entry put right in one sentence, whatever it gets wrong: "edit
 * entry 46: amount 130, wallet b, yesterday", "#0046 was yesterday", "the
 * food on aug 4 was 130 not 120".
 *
 * The 22 December 2026 sweep: the first found no entry, the second went to
 * the model, and "#0046 is actually 130, from wallet b, and for lunch" came
 * back as a new entry of ₱46.00. One field at a time was all the edit reader
 * knew. Every word has to be understood here, or it leaves the message to
 * the readers after it: a change half read is a wrong entry.
 */
import type { EntryChange } from "./chatChanges";
import { dayFromWords } from "./dayWords";
import { newestFirst, PERIOD_WORDS, readLedgerSet, recordNumbersIn, rowsIn, setWords } from "./ledgerList";
import { formatMoney, type Centavos } from "./money";
import { readMoney } from "./proposal";
import type { IsoDate, ReferenceLists, Transaction } from "./types";

export interface RowFix {
  readonly rows: readonly Transaction[];
  readonly change: EntryChange;
  /** Said when no entry of that kind has the amount it was said to have; the rows are the ones there are. */
  readonly missing?: string;
}

const FIG = String.raw`(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)(?:\s*(?:pesos?|php)\b)?`;
const QUESTION = /\?\s*$|^\s*(?:what|which|why|how|when|where|who|did|does|do|is|are|was|were|if|should|would|show|list|find|open|delete|remove|restore|swap|chart|draw|tell|give|explain|check|review)\b/i;
const FILLER =
  /\b(?:edit|change|make|set|update|fix|correct|move|put|mark|it|its|is|was|were|are|be|been|have|has|should|must|actually|really|only|just|to|into|as|from|with|on|in|at|by|via|using|through|paid|pay|spent|and|also|then|but|the|a|an|my|amount|price|cost|total|value|date|dated|day|wallet|account|categor(?:y|ies)|kind|item|type|under|filed|entry|record|transaction|number|no|please|pls|now|sorry|oops|oh|wait|for|of|po)\b/gi;
const esc = (w: string): string => w.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");

/** "Yesterday", "today", "aug 3", "3 aug", "2026-08-03". A month and day still to come this year is last year's. */
function plainDay(text: string, asOf: IsoDate): IsoDate | null {
  if (/\b(?:yesterday|kahapon)\b/i.test(text)) {
    const at = new Date(`${asOf}T00:00:00Z`);
    at.setUTCDate(at.getUTCDate() - 1);
    return at.toISOString().slice(0, 10);
  }
  if (/\b(?:today|ngayon)\b/i.test(text)) return asOf;
  const iso = /\b20\d{2}-\d{2}-\d{2}\b/.exec(text);
  if (iso) return iso[0];
  const MONTH = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*";
  const a = new RegExp(`\\b${MONTH}\\.?\\s+(\\d{1,2})\\b`, "i").exec(text);
  const b = a ? null : new RegExp(`\\b(\\d{1,2})\\s+${MONTH}\\b`, "i").exec(text);
  const name = (a?.[1] ?? b?.[2] ?? "").toLowerCase();
  const d = Number(a?.[2] ?? b?.[1] ?? 0);
  const m = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(name) + 1;
  if (m === 0 || d < 1) return null;
  const said = /\b(20\d{2})\b/.exec(text)?.[1];
  const make = (y: number): IsoDate | null => (d <= new Date(Date.UTC(y, m, 0)).getUTCDate() ? `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` : null);
  const here = make(said ? Number(said) : Number(asOf.slice(0, 4)));
  return here && !said && here > asOf ? make(Number(asOf.slice(0, 4)) - 1) : here;
}

/** The fields a sentence gives, or null when any word of it is not one. */
function fieldsIn(said: string, reference: ReferenceLists, asOf: IsoDate): EntryChange | null {
  let rest = ` ${said} `;
  const change: { -readonly [K in keyof EntryChange]: EntryChange[K] } = {};
  const accounts = [...reference.wallets, ...reference.savings];
  const kinds = [...reference.spendingTypes.map((t) => t.name), ...reference.bills, ...reference.subscriptions, ...reference.revenueCategories];
  const names = [...accounts, ...kinds].filter((n) => n.trim().length > 1).sort((a, b) => b.length - a.length);
  // What it is not: said to be sure, and not a value to give it.
  rest = rest.replace(new RegExp(String.raw`,?\s*\b(?:and\s+)?(?:not|instead\s+of|rather\s+than|hindi)\s+(?:from\s+|on\s+|with\s+)?(?:${FIG}|${names.map(esc).join("|") || "\\b\\B"}|today|yesterday)(?![a-z0-9])`, "gi"), " ");
  // "Change the description of #0045 to gas for Dan": the number is out by now, and "of to gas for Dan" was made its description (30 December 2026).
  rest = rest.replace(/\b(description|notes?)\s+(?:of|for|on)\s+(?=(?:to|as|is)\b|:)/i, "$1 ");
  const told = /\b(?:described\s+as|description\s*(?:is|to|as|:)?|notes?\s*(?:is|to|as|:)|(?:named|called|saying))\s+["“']?(.{2,120}?)["”']?\s*[.!]*\s*$/i.exec(rest);
  // "Change the description of #0045" says no description: it made one that read "of" (23 December 2026 sweep).
  if (told?.[1] && /^(?:of|for|on|in|from|to|as|is)$/i.test(told[1].trim())) return null;
  if (told?.[1]) {
    change.description = told[1].trim();
    rest = rest.slice(0, told.index);
  }
  const named = (list: readonly string[]): string | undefined => {
    for (const n of [...list].filter((x) => x.trim().length > 1).sort((a, b) => b.length - a.length)) {
      const re = new RegExp(`(?<![a-z0-9])${esc(n)}(?![a-z0-9])`, "i");
      if (re.test(rest)) {
        rest = rest.replace(re, " ");
        return n;
      }
    }
    return undefined;
  };
  const account = named(accounts);
  if (account && named(accounts)) return null;
  if (account) change.wallet = { to: account, where: true };
  const day = dayFromWords(rest, asOf) ?? plainDay(rest, asOf);
  if (day) {
    change.date = day;
    rest = rest.replace(PERIOD_WORDS, " ").replace(/\b(?:yesterday|kahapon|today|ngayon)\b/gi, " ");
  }
  const item = named(kinds);
  if (item && named(kinds)) return null;
  if (item) change.item = item;
  const figures = [...rest.matchAll(new RegExp(String.raw`(?<![\d.,#])${FIG}(?![\d%]|\s*(?:st|nd|rd|th)\b)`, "gi"))];
  if (figures.length > 1) return null;
  if (figures[0]?.[1]) {
    const v: Centavos | null = readMoney(figures[0][1]);
    if (!v || v <= 0) return null;
    change.amount = v;
    rest = rest.replace(figures[0][0], " ");
  }
  // "And for lunch" at the end is what it was for.
  const purpose = change.description === undefined ? /\bfor\s+([a-z][a-z' ]{2,40}?)\s*[.!]*\s*$/i.exec(rest) : null;
  if (purpose?.[1] && purpose[1].replace(FILLER, " ").trim()) {
    change.description = purpose[1].trim();
    rest = rest.slice(0, purpose.index);
  }
  if (rest.replace(FILLER, " ").replace(/[^a-z0-9ñ]+/gi, " ").trim()) return null;
  return Object.keys(change).length > 0 ? change : null;
}

export function readRowFix(said: string, transactions: readonly Transaction[], reference: ReferenceLists, asOf: IsoDate): RowFix | null {
  const t = said.trim();
  if (!t || t.length > 200 || /\n/.test(t) || QUESTION.test(t)) return null;

  const numbers = recordNumbersIn(t.replace(/(\bentry\s+#?\d{1,6})\s*[:,-]/i, "$1. "));
  if (numbers.length > 0) {
    // "Add for Dan to #0045": said after what it says already. It was read as PHP 45.00 of new spending (30 December 2026).
    const more = /^\s*(?:please\s+|pls\s+)?(?:add|put|append|write)\s+(["\u201c'])?(.{2,80}?)["\u201d']?\s+(?:to|in|on)\s+(?:the\s+)?(?:(description|notes?|details)\s+(?:of|for|on|in)\s+)?(?:the\s+)?(?:entry|record|number)?\s*#?\s*\d{1,6}(?:'s)?\s*(description|notes?|details)?\s*[.!]*$/i.exec(t);
    if (more?.[2] && numbers.length === 1 && !/\d/.test(more[2]) && (more[1] || more[3] || more[4] || /^for\s/i.test(more[2]))) {
      const rows = transactions.filter((x) => x.recordNumber === numbers[0]);
      if (rows.length === 1) return { rows, change: { description: [rows[0]!.description.trim(), more[2].trim()].filter(Boolean).join(" ") } };
    }
    const without = t.replace(/#\s*\d{1,6}/g, " ").replace(/\b(?:entr(?:y|ies)|records?|transactions?)\s+(?:nos?\.?\s*|numbers?\s+)?\d{1,6}(?:\s*(?:,|and|&)\s*\d{1,6}\b(?!\s*(?:pesos?|php)))*/gi, " ");
    const change = fieldsIn(without, reference, asOf);
    if (!change) return null;
    const rows = numbers.flatMap((n) => transactions.filter((x) => x.recordNumber === n));
    return rows.length === numbers.length ? { rows, change } : null;
  }

  // "The food on aug 4 was 130 not 120": found by what it was, and by what it says now.
  const put = new RegExp(String.raw`^(?:(?:actually|oops|sorry|wait|no|oh)\b[\s,.!]*)*(?:the\s+|my\s+)?(.{2,60}?)\s+(?:was|is|were|should\s+(?:be|have\s+been)|cost)\s+(?:only\s+|actually\s+|really\s+)?${FIG}\s*,?\s*(?:and\s+)?(?:not|instead\s+of|rather\s+than|hindi)\s+${FIG}\s*[.!]*$`, "i").exec(t);
  if (!put?.[1] || /^(?:it|that|this)\b/i.test(put[1])) return null;
  // "My cash is actually 150 not 190" is what the wallet holds, never an entry of 190 (30 December 2026 sweep).
  const subject = put[1].toLowerCase().replace(/\b(?:my|the|actual|real|current|balance|wallet|account|total|in|on|of|money)\b/g, " ").replace(/\s+/g, " ").trim();
  if (/\bis\b/i.test(t) && (subject === "" || [...reference.wallets, ...reference.savings].some((w) => w.toLowerCase() === subject))) return null;
  const now = readMoney(put[2] ?? "");
  const was = readMoney(put[3] ?? "");
  const set = readLedgerSet(put[1], reference, asOf);
  if (!now || !was || now === was || !set || Object.values(set).every((v) => v === undefined)) return null;
  const rows = rowsIn(set, transactions).filter((x) => x.amount === was || x.total === was);
  if (rows.length > 0) return { rows, change: { amount: now } };
  // Named by its day or month: a saved entry is meant, so the figure is what does not fit, never a new entry.
  if (!set.from || set.from === asOf) return null;
  const near = rowsIn(set, transactions).sort(newestFirst);
  const which = setWords(set, false);
  return { rows: near, change: { amount: now }, missing: near.length === 0 ? `There is no ${which} saved.` : `No ${which} is ${formatMoney(was)}. ${near.length === 1 ? "This is the one there is." : `There are ${near.length}.`}` };
}
