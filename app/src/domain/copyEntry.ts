/**
 * "Same as #0045 but today", "duplicate #0045", "repeat the last entry",
 * "same as yesterday": a saved entry made again as a new card, to check and
 * add. 22 December 2026 sweep: each went to the model, which cannot copy a
 * row it was not given.
 *
 * Only the kind, the accounts, the words and the amount are carried. The
 * day is today unless one is said. A debt movement is not copied: a second
 * payment has its own split of interest, which its own card asks.
 */
import { dayFromWords } from "./dayWords";
import type { Draft } from "./entry";
import { transactionToDraft } from "./entry";
import { parseAmount, type Centavos } from "./money";
import { newestFirst } from "./ledgerList";
import type { IsoDate, Transaction } from "./types";

export interface CopyAsk {
  /** A record number, the newest entry, or every entry of a day. */
  readonly of: { readonly record: number } | "last" | { readonly day: IsoDate } | { readonly named: string };
  readonly date: IsoDate;
  readonly amount: Centavos | null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const back = (asOf: IsoDate, days: number): IsoDate => {
  const at = new Date(`${asOf}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() - days);
  return at.toISOString().slice(0, 10);
};

function dayFor(text: string, asOf: IsoDate): IsoDate | null {
  if (/\btoday\b|\bnow\b/i.test(text)) return asOf;
  if (/\byesterday\b/i.test(text)) return back(asOf, 1);
  const m = /\b(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})\b/i.exec(text);
  if (m?.[1] && m[2]) return `${asOf.slice(0, 4)}-${String(MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  return dayFromWords(text, asOf);
}

const POLITE = String.raw`^\s*(?:please\s+|pls\s+|can\s+you\s+|could\s+you\s+)?`;
const WHICH = String.raw`(?:(?:entry\s+|record\s+)?#?\s*(\d{1,5})|(?:my\s+|the\s+)?(?:last|latest|previous)(?:\s+(?:entry|one|transaction))?)`;
const COPY = new RegExp(
  `${POLITE}(?:(?:add|log|record|enter|make|put)\\s+)?(?:(?:the\\s+)?same\\s+(?:as|entry\\s+as)|another\\s+(?:one\\s+|entry\\s+)?(?:like|same\\s+as)|duplicate|copy|repeat|re-?enter|clone|(?:add|log|record|enter)(?=\\s+(?:entry\\s+)?#\\s*\\d{1,5}\\s+again))\\s+${WHICH}\\b(.*)$`,
  "i",
);
const DAY_AGAIN = new RegExp(`${POLITE}(?:(?:add|log|record|enter)\\s+)?(?:the\\s+)?same\\s+(?:entries\\s+|expenses\\s+|things?\\s+)?(?:as|like)\\s+(yesterday|last\\s+\\w+day)\\s*(?:please|pls|again|po)?\\s*[.!]*\\s*$`, "i");

/** "Add the last repair entry again", "redo the entry of repair": the newest one of that kind, or that says so. It asked how much it was (24 December 2026 replay). */
const NAMED_AGAIN = new RegExp(
  `${POLITE}(?:(?:add|log|record|enter|make|do|put)\\s+(?:my\\s+|the\\s+)?(?:last|latest|previous)\\s+([a-z][a-z ]{2,24}?)\\s+(?:entry|one|transaction|purchase)\\s+(?:again|once\\s+more)|(?:redo|repeat|duplicate|copy|re-?enter)\\s+(?:my\\s+|the\\s+)?(?:(?:last|latest|previous)\\s+)?(?:([a-z][a-z ]{2,24}?)\\s+(?:entry|transaction|purchase)|(?:entry|transaction)\\s+(?:of|for|on)\\s+(?:my\\s+|the\\s+)?([a-z][a-z ]{2,24}?)))\\s*(?:please|pls|today|now|again|po)?\\s*[.!]*\\s*$`,
  "i",
);

export function readCopyAsk(said: string, asOf: IsoDate): CopyAsk | null {
  const t = said.trim();
  if (!t || t.split(/\s+/).length > 14 || /\?\s*$/.test(t) || /\n/.test(t)) return null;
  const day = DAY_AGAIN.exec(t);
  if (day?.[1]) {
    const on = /yesterday/i.test(day[1]) ? back(asOf, 1) : dayFromWords(day[1], asOf);
    return on ? { of: { day: on }, date: asOf, amount: null } : null;
  }
  const by = NAMED_AGAIN.exec(t);
  const named = (by?.[1] ?? by?.[2] ?? by?.[3] ?? "").trim().toLowerCase();
  if (named && !/^(?:(?:my|the)\s+)?(?:last|latest|previous|same|whole|this|that|new|other|my|the)$/.test(named)) return { of: { named }, date: asOf, amount: null };
  const m = COPY.exec(t);
  if (!m) return null;
  // A bare number is a record only with "#" or "entry" beside it: "same as 45" may be an amount.
  if (m[1] && !new RegExp(`(?:#\\s*|\\b(?:entry|record)\\s+#?\\s*)${m[1]}\\b`, "i").test(t)) return null;
  const tail = m[2] ?? "";
  const words = tail.replace(/\b(?:but|and|again|please|pls|po|dated|date|on|for|with|it|to|as|a|new|entry|one|instead|today|now|yesterday|amount|pesos?|php|at|worth)\b/gi, " ");
  const date = dayFor(tail, asOf);
  const figure = /(?:₱|php\s*)?(\d[\d,]*(?:\.\d{1,2})?)/i.exec(words.replace(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?\s+\d{1,2}\b/gi, " "));
  const amount = figure?.[1] ? parseAmount(figure[1]) : null;
  const left = words
    .replace(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?\s+\d{1,2}\b|\b(?:last\s+)?(?:sun|mon|tues|wednes|thurs|fri|satur)day\b/gi, " ")
    .replace(figure?.[0] ?? " ", " ")
    .replace(/[^a-z]+/gi, "");
  // Something else is being changed as well: the model's, never half done.
  if (left) return null;
  return { of: m[1] ? { record: Number(m[1]) } : "last", date: date ?? asOf, amount: amount && amount > 0 ? amount : null };
}

export interface Copied {
  readonly drafts: readonly { readonly draft: Draft; readonly from: Transaction }[];
  /** What could not be copied, and why. */
  readonly refused?: string | undefined;
}

/** The newest saved entry of that kind, or else the newest one whose words say it. */
function newestNamed(named: string, sorted: readonly Transaction[]): Transaction[] {
  const word = named.replace(/s$/, "");
  const kind = sorted.find((t) => t.item.toLowerCase().replace(/s$/, "") === word) ?? sorted.find((t) => ` ${t.item.toLowerCase()} ${t.description.toLowerCase()} `.replace(/[^a-z0-9]+/g, " ").includes(` ${word}`));
  return kind ? [kind] : [];
}

export function copiesFor(ask: CopyAsk, transactions: readonly Transaction[]): Copied {
  const name = (t: Transaction): string => `#${String(t.recordNumber).padStart(4, "0")}`;
  const sorted = [...transactions].filter((t) => !t.partOf).sort((a, b) => b.recordNumber - a.recordNumber);
  const of = ask.of;
  const rows = of === "last" ? sorted.slice(0, 1) : "named" in of ? newestNamed(of.named, sorted) : "record" in of ? sorted.filter((t) => t.recordNumber === of.record) : sorted.filter((t) => t.date === of.day).sort((a, b) => -newestFirst(a, b));
  if (rows.length === 0) {
    return {
      drafts: [],
      refused: of === "last" ? "There is no entry to copy yet." : "named" in of ? `No saved entry says ${of.named}, so there is nothing to make again. Say the new one in words, like "${of.named} 500 cash".` : "record" in of ? `No entry is numbered #${String(of.record).padStart(4, "0")}, so there is nothing to copy.` : "Nothing is recorded on that day, so there is nothing to copy.",
    };
  }
  const plain = rows.filter((t) => t.type !== "Debt" && t.category !== "Opening");
  if (plain.length === 0) return { drafts: [], refused: `${rows.map(name).join(", ")} moves a debt or a starting balance, so it is not copied: say the new one in words, like "borrowed 500 from Dan into cash", and its own card asks what it needs.` };
  if (plain.length > 6) return { drafts: [], refused: `That day has ${plain.length} entries, too many to copy at once. Name the ones to repeat by number, like "same as ${name(plain[0]!)} but today".` };
  return {
    drafts: plain.map((from) => {
      const { id: _id, coversTo: _covers, ...draft } = transactionToDraft(from);
      return { from, draft: { ...draft, date: ask.date, ...(ask.amount !== null ? { amount: ask.amount } : {}) } };
    }),
  };
}
