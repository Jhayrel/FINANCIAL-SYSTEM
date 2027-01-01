/**
 * Changing saved entries from the chat.
 *
 * The owner, 2026-09-17: the assistant should be able to add, move, delete,
 * edit and change things everywhere in the app except Settings. Adding,
 * binning and restoring already worked. This is editing and moving:
 *
 *   "change the treat yesterday to 1200"            the amount
 *   "move my spotify from gcash to maya"            the wallet
 *   "move all grab rides this month to cash"        the wallet, on every one
 *   "change the date of #0440 to aug 27"            the date
 *   "change the unknown on aug 28 to food"          the item
 *
 * Nothing is changed here. This finds the rows, works out what each would
 * become, checks the result the way the form checks a correction, and hands
 * back a before and an after for the owner to apply or throw away.
 */

import { partOf } from "./debt";
import { checkDraft, debtWalletDirection, notEditable, transactionToDraft, type Draft } from "./entry";
import type { Debt } from "./debt";
import { formatMedium } from "./dates";
import { dayOfMonth } from "./dayWords";
import { formatMoney, type Centavos } from "./money";
import { namesWindow, windowOf } from "./charts";
import { newestFirst, readLedgerSet, recordNumbersIn, rowsIn, saysNewest } from "./ledgerList";
import { findRows, newestRows } from "./recall";
import type { IsoDate, ReferenceLists, Transaction, TransactionCategory } from "./types";

export interface EntryChange {
  readonly amount?: Centavos | undefined;
  /** What was paid on top of the amount. "Change the fee of #0940 to 15" made the ₱249.00 itself ₱15.00 (23 December 2026 sweep). */
  readonly fee?: Centavos | undefined;
  /**
   * A wallet swapped: `from` limits it to the side that held that wallet.
   * `where`: said as where the money went ("change #3964 to extra cash"),
   * which for a transfer is its destination.
   */
  readonly wallet?: { readonly from?: string | undefined; readonly to: string; readonly where?: true | undefined } | undefined;
  readonly date?: IsoDate | undefined;
  readonly item?: string | undefined;
  /**
   * "Make #0045 a transfer to Savings Bank": spending that was really a
   * move to an own account. It was read as a change of the wallet it was
   * paid from (22 December 2026 sweep), which is another thing entirely.
   */
  readonly transferTo?: string | undefined;
  /** "change the description to Buy food": the words, as typed. */
  readonly description?: string | undefined;
}

export interface EditAsk {
  /** What the rows are, in the owner's words, with the change taken out. */
  readonly target: string;
  /** "all", "every": every matching row rather than the one meant. */
  readonly all: boolean;
  readonly change: EntryChange;
}

export interface ChangedRow {
  readonly before: Transaction;
  readonly after: Transaction;
}

export interface EditPlan {
  readonly rows: readonly ChangedRow[];
  /** Rows that matched but could not take the change, and why. */
  readonly refused: readonly { readonly row: Transaction; readonly reason: string }[];
}

const VERB = /\b(change|edit|rename|relabel|update|correct|fix|move|switch|set|make|palitan|baguhin|ilipat|itama)\b/i;
const EXISTING =
  /(#\s*\d{1,5}|\b(entry|entries|record|row|rows|transaction|transactions|payment|payments|all|every|last|latest|yesterday|today|the \w+ on|my \w+ (payment|bill|subscription))\b)/i;

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function dayWord(text: string, asOf: IsoDate): { day: IsoDate; match: string } | null {
  const iso = /\b(20\d{2}-\d{2}-\d{2})\b/.exec(text);
  if (iso?.[1]) return { day: iso[1], match: iso[0] };
  const named = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})\b(?:,?\s+(20\d{2})\b)?/i.exec(text);
  if (named?.[1] && named[2]) {
    // The year an entry would take it as: "december 14" said in January is last month's.
    const day = dayOfMonth(MONTHS.indexOf(named[1].slice(0, 3).toLowerCase()) + 1, Number(named[2]), named[3], asOf);
    if (day) return { day, match: named[0] };
  }
  const shift = (days: number): IsoDate => {
    const at = new Date(`${asOf}T00:00:00Z`);
    at.setUTCDate(at.getUTCDate() + days);
    return at.toISOString().slice(0, 10);
  };
  if (/\byesterday\b/i.test(text)) return { day: shift(-1), match: "yesterday" };
  if (/\btoday\b/i.test(text)) return { day: asOf, match: "today" };
  return null;
}

const money = (raw: string): Centavos | null => {
  const [pesos = "", cents = ""] = raw.replace(/[₱,\s]/g, "").replace(/^php/i, "").split(".");
  if (!/^\d+$/.test(pesos)) return null;
  return Number(pesos) * 100 + Number((cents + "00").slice(0, 2));
};

function nameIn(text: string, names: readonly string[]): string {
  const flat = ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
  for (const name of [...names].sort((a, b) => b.length - a.length)) {
    const needle = name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (needle && flat.includes(` ${needle} `)) return name;
  }
  return "";
}

/**
 * Read a request to change saved entries, or return null.
 *
 * A sentence that describes new money moving is not an edit: "move 500 from
 * gcash to maya" is a transfer to record, and it names a figure and two
 * wallets and nothing already saved. An edit names something already there:
 * a record number, "all", "last", "yesterday", "the grab ride on aug 3".
 */
/** "#3948 should be 0.27": a record named and what it should be, with no verb (19 October 2026). */
const SHOULD_BE = /#\s*\d{1,5}\b[^.?!]{0,40}\b(?:should|must)\s+(?:be|have\s+been)\b/i;

/**
 * "The travel on nov 8 was gcash not cash": a saved row put right with no
 * verb, by saying what it was and what it is not. It became a new entry
 * that asked "How much was it?" (9 November 2026 sweep). Both must be the
 * owner's own accounts.
 */
const WAS_NOT =
  /\b(?:was|were|is|should\s+(?:be|have\s+been))\s+(?:paid\s+|sent\s+|taken\s+)?(?:with\s+|from\s+|on\s+|using\s+|in\s+|sa\s+|thru\s+|through\s+)?(?:my\s+|the\s+)?([a-z][a-z ()]{1,28}?)\s*,?\s+(?:not|hindi|instead\s+of|rather\s+than)\s+(?:with\s+|from\s+|on\s+|in\s+|sa\s+)?(?:my\s+|the\s+)?([a-z][a-z ()]{1,28}?)(?=$|[,.!?]|\s)/i;

/**
 * A word that is one of the owner's items, or plainly the same word:
 * "transportation" is their Transport, "groceries" is not their Grocery
 * unless it starts with it. Five letters at least, so "car" is never Cards.
 */
function itemNamed(said: string, items: readonly string[]): string {
  const exact = nameIn(said, items);
  if (exact) return exact;
  const words = said.toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 5);
  const hits = items.filter((name) => {
    const n = name.toLowerCase().trim();
    return /^[a-z]{5,}$/.test(n) && words.some((w) => w.startsWith(n) || n.startsWith(w));
  });
  return hits.length === 1 ? (hits[0] ?? "") : "";
}

/**
 * "Actually that was from Wallet B", "it should be transport not food", "that
 * was yesterday", "it was 150 not 120": the entry just talked about, put
 * right in a sentence that points at it and names no verb. Each of these
 * failed on 21 December 2026: two went to the model, one started a new
 * entry that asked "How much was it?". A pointing word opens the sentence,
 * and what follows must be one of the owner's own names, a day or a figure,
 * so a remark like "that was expensive" is never read as a change.
 */
const POINTED_FIX =
  /^\s*(?:(?:actually|oh|oops|sorry|wait|no)\b[\s,.!]*)*(?:that|it|this)(?:\s+one|\s+entry)?\s*(?:'s|\s+(?:was|is|should\s+(?:be|have\s+been)|must\s+be))\s+(?:actually\s+)?(?:paid\s+|sent\s+|taken\s+|dated\s+)?(?:(from|with|on|using|in|via|thru|through|sa)\s+)?(?:my\s+|the\s+|a\s+|an\s+|for\s+|under\s+)?(.+?)(?:\s*,?\s+(?:not|instead\s+of|rather\s+than|hindi)\s+(.+?))?\s*[.!]*\s*$/i;

function pointedFix(text: string, reference: ReferenceLists, asOf: IsoDate): EditAsk | null {
  const m = POINTED_FIX.exec(text);
  const said = m?.[2]?.trim();
  if (!m || !said) return null;
  // "It was gcash not maya credit": a credit line or a loan is a debt, put right on its own card, not a wallet swap.
  if (m[3] && /\b(?:credit|loan|card|later|paylater)\b/i.test(m[3])) return null;
  const accounts = [...reference.wallets, ...reference.savings];
  const account = nameIn(said, accounts);
  if (account && nameIn(said.replace(new RegExp(account.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), " "), accounts) === "") {
    // Only the account, nothing else beside it: "from wallet b", "wallet b".
    if (said.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() === account.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()) {
      return { target: "that", all: false, change: { wallet: { to: account } } };
    }
  }
  if (m[1]) return null;
  const day = dayWord(said, asOf);
  if (day && said.trim().toLowerCase() === day.match.toLowerCase()) return { target: "that", all: false, change: { date: day.day } };
  const figure = /^(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)(?:\s*(?:pesos?|php))?$/i.exec(said);
  if (figure?.[1]) {
    const value = money(figure[1]);
    return value !== null && value > 0 ? { target: "that", all: false, change: { amount: value } } : null;
  }
  const items = [...reference.spendingTypes.map((t) => t.name), ...reference.bills, ...reference.subscriptions, ...reference.revenueCategories];
  // One or two words only: "transportation", "a bill", never a sentence about it.
  if (said.split(/\s+/).length > 3) return null;
  /*
   * An item needs a sign that it is a correction: "should be", a "not ...",
   * or "actually", "oops". "That was fun" is a remark about the day, and
   * reading it as moving the entry to Fun is the keyword trap the owner
   * named (21 December 2026).
   */
  const correcting = /^\s*(?:actually|oops|sorry|wait|no)\b|\b(?:should|must)\s+(?:be|have\s+been)\b|\b(?:not|instead\s+of|rather\s+than|hindi)\s+\S/i.test(text);
  const item = correcting ? itemNamed(said, items) : "";
  return item ? { target: "that", all: false, change: { item } } : null;
}

const FEE = String.raw`(?:(?:transaction|transfer|withdrawal|service|bank)\s+)?fees?`;
const FEE_FIGURE = String.raw`(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)(?:\s*(?:pesos?|php))?`;
const NO_FEE = new RegExp(String.raw`\b(?:remove|delete|take\s+(?:off|out|away)|drop|clear|erase)\s+(?:the\s+|its\s+|that\s+)?${FEE}\b|\b(?:has|had|have|with|should\s+have|there\s+(?:was|is))\s+no\s+${FEE}\b|^\s*no\s+${FEE}\s+(?:on|for|in)\b`, "i");
const FEE_TO = new RegExp(String.raw`\b${FEE}\b([^\d]{0,40}?)(?:#\s*\d{1,6}\s*)?\s*\b(?:to|is|was|should\s+(?:be|have\s+been)|must\s+be|as|=|:)\s+${FEE_FIGURE}`, "i");
const FEE_ADDED = new RegExp(String.raw`\b(?:add|put|include|attach|has|had|have|with|plus)\s+(?:an?\s+|the\s+)?(?:${FEE_FIGURE}\s+${FEE}|${FEE}\s+of\s+${FEE_FIGURE})\b`, "i");

/**
 * The fee of an entry already saved, by its number or as the last one: what
 * it becomes, and the words that say which entry. Null when no saved entry
 * is named, so "transfer 500 to Wallet B with a 15 fee" stays a new one.
 */
function feeEdit(text: string): { readonly fee: Centavos; readonly rest: string } | null {
  if (!new RegExp(String.raw`\b${FEE}\b`, "i").test(text) || !(/#\s*\d{1,6}\b/.test(text) || (saysNewest(text) && /\b(?:entry|entries|record|transaction|one|transfer|withdrawal|payment)\b/i.test(text)))) return null;
  const none = NO_FEE.exec(text);
  if (none) return { fee: 0, rest: text.replace(none[0], " ") };
  const number = /#\s*\d{1,6}\b/.exec(text)?.[0] ?? "";
  // The record's own digits are never the fee.
  const plain = number ? text.replace(number, " ") : text;
  const m = FEE_TO.exec(plain) ?? FEE_ADDED.exec(plain);
  const fee = m ? money(m.slice(1).filter((g) => g !== undefined && /^\d/.test(g))[0] ?? "") : null;
  return m && fee !== null ? { fee, rest: `${number} ${plain.replace(m[0], ` ${/^[^\d]*$/.test(m[1] ?? "") ? (m[1] ?? "") : ""} `)}` } : null;
}

/** "Delete the note on #0952", "clear the description of my last entry": its words taken off, the entry kept. */
const NO_WORDS = /^\s*(?:(?:please|pls|can\s+you|could\s+you)\s+)*(?:remove|delete|take\s+(?:off|out|away)|clear|erase|drop)\s+(?:the\s+|its\s+|that\s+)?(?:descriptions?|desc|notes?|comments?)\s+(?:of|on|from|for|in)\s+(?:the\s+|my\s+)?(.{2,60}?)\s*(?:please|pls)?\s*[.!]*$/i;

const SAVED_ONE = String.raw`(?:(?:it|this|that)(?:\s+(?:one|entry|transaction))?|(?:entry\s+|record\s+|transaction\s+)?#\s*\d{1,6}|(?:the|my)\s+(?:last|latest)\s+(?:[a-z][a-z ]{1,24}\s+)?(?:entry|transaction|one))`;
const POLITELY = String.raw`(?:(?:please|pls|can\s+you|could\s+you|no|ok(?:ay)?|actually|so|and|then)\b[\s,]*)*`;
const FILED = new RegExp(String.raw`^\s*${POLITELY}(?:put|file|tag|label|mark|book|move|(?:re-?)?categori[sz]e|(?:re-?)?classify)\s+(${SAVED_ONE})\s+(under|as|in|into|to|on|onto|with)\s+(?:my\s+|the\s+)?(.{2,40}?)(?:\s+(?:category|kind|account|wallet|instead|please|pls))*\s*[.!]*\s*$`, "i");
const IS_A = new RegExp(String.raw`^\s*${POLITELY}(${SAVED_ONE})\s+(?:belongs?\s+(?:to|in|under)|(?:is|was)\s+(?:under|actually|really)|should\s+(?:be|go)\s+(?:under|in|into))\s+(?:my\s+|the\s+)?(.{2,40}?)(?:\s+(?:category|kind|instead|please|pls))*\s*[.!]*\s*$`, "i");
const NUMBER_IS = /^\s*(?:entry\s+|record\s+)?(#\s*\d{1,6})\s+(?:is|was)\s+(?:my\s+|the\s+)?(.{2,40}?)\s*[.!]*\s*$/i;

/**
 * "Put it under Transport", "file #0045 as Food", "#0045 belongs to Food",
 * "put it on Cash": the same change as "move it to Transport", said another
 * way. "Put it under transport" with an entry just shown was asked "How much
 * was it?" (23 December 2026 sweep). Only a name on their own lists counts.
 */
function asMoved(text: string, reference: ReferenceLists): string {
  const kinds = [...reference.spendingTypes.map((t) => t.name), ...reference.bills, ...reference.subscriptions, ...reference.revenueCategories];
  const accounts = [...reference.wallets, ...reference.savings];
  const oneOf = (said: string, list: readonly string[]): string => list.find((n) => n.trim().toLowerCase() === said.trim().toLowerCase()) ?? "";
  const filed = FILED.exec(text);
  if (filed?.[1] && filed[3]) {
    // On an account it is the account; in one, it may be money to put there.
    const to = /^on(?:to)?$/i.test(filed[2] ?? "") ? oneOf(filed[3], accounts) : oneOf(filed[3], kinds);
    if (to) return `move ${filed[1]} to ${to}`;
  }
  const is = IS_A.exec(text) ?? NUMBER_IS.exec(text);
  const kind = is?.[2] ? oneOf(is[2], kinds) : "";
  return is?.[1] && kind ? `move ${is[1]} to ${kind}` : text;
}

/** The one place cash is held, when there is exactly one: where a withdrawal goes. */
const cashOf = (reference: ReferenceLists): string => {
  const named = reference.wallets.filter((w) => /^(?:cash|wallet|pocket)$/i.test(w.trim()));
  return named.length === 1 ? (named[0] ?? "") : "";
};

const SAVED_WORDS = /#\s*\d|\b(?:last|latest|newest|recent|entry|entries|record|transaction|yesterday|earlier)\b/i;
const NOT_THIS_BUT = /^(.*?)[\s,.;:]*\b(?:it'?s|it\s+is|that'?s|it\s+was|it\s+should)\s+not\s+(?:an?\s+|the\s+|my\s+)?([a-z][a-z ]{1,24}?)[\s,.;]+(?:(?:but|it'?s|it\s+is|it\s+was|it\s+should\s+be|should\s+be|that'?s)\s+)+(?:an?\s+|the\s+|my\s+)?([a-z][a-z ]{1,24}?)\s*[.!]*$/i;
const THIS_NOT_THAT = /^(?:the\s+|that\s+|my\s+)?(?:₱|php\s*)?(\d[\d,]*(?:\.\d{1,2})?)\s*\+?\s*(?:pesos?\s+)?((?:[a-z]+\s+){0,3}?)(?:is|was|should\s+be|should\s+have\s+been)\s+(?:an?\s+|the\s+|my\s+)?([a-z][a-z ]{1,24}?)\s*,?\s+(?:and\s+)?not\s+(?:an?\s+|the\s+|my\s+)?([a-z][a-z ]{1,24}?)\s*[.!]*$/i;
const WITHDRAWN = /^(?:cash\s+)?(?:withdrawal|withdraw|withdrawn|cash\s*-?\s*out)$/i;

/**
 * A saved entry put right in the words people use for it, as the plain
 * change it asks for:
 *
 *   "replace the last entry to cashback"               change the last entry to cashback
 *   "fix the last entry, its not food its transport"   change the last entry to transport
 *   "the 1400 is a withdrawal not food"                change the 1400 food to a transfer to Cash
 *
 * The first two asked how much it was and the third became a new Food entry
 * (24 December 2026 replay of the owner's own messages). A withdrawal is a
 * transfer into cash, never a kind of spending.
 */
export function asPlainEdit(said: string, reference: ReferenceLists): string {
  const text = said.trim().replace(/[’]/g, "'").replace(/\s+/g, " ");
  if (!text || text.length > 200 || /\?\s*$/.test(text)) return said;
  const cash = cashOf(reference);
  const into = (what: string): string => (WITHDRAWN.test(what.trim()) && cash ? `a transfer to ${cash}` : what.trim());
  const replaced = /^((?:(?:please|pls|can\s+you|could\s+you|no|ok(?:ay)?|actually)\b[\s,]*)*)replace\s+(.{3,60}?)\s+(?:to|with|by|into)\s+(.{2,60}?)\s*[.!]*$/i.exec(text);
  if (replaced?.[2] && replaced[3] && SAVED_WORDS.test(replaced[2])) return `change ${replaced[2]} to ${into(replaced[3])}`;
  const was = NOT_THIS_BUT.exec(text);
  if (was?.[3]) {
    const which = (was[1] ?? "").replace(/^\s*(?:(?:please|pls|can\s+you|could\s+you|no|ok(?:ay)?|actually|fix|edit|change|update|correct)\b[\s,]*)+/i, "").replace(/[\s,.;:]+$/, "").trim();
    if (!which || SAVED_WORDS.test(which) || /^(?:it|that|this)$/i.test(which)) return `change ${which && !/^(?:it|that|this)$/i.test(which) ? which : "that entry"} to ${into(was[3])}`;
  }
  const is = THIS_NOT_THAT.exec(text);
  if (is?.[1] && is[3] && is[4]) return `change the ${is[1]} ${is[4].trim()} entry to ${into(is[3])}`;
  const drawn = /^(.*\b(?:change|make|turn|set|convert|mark)\b.*?)\s+(?:to|into|as)\s+(?:an?\s+)?((?:cash\s+)?(?:withdrawal|withdraw|cash\s*-?\s*out))\s*[.!]*$/i.exec(text);
  if (drawn?.[1] && cash && SAVED_WORDS.test(drawn[1])) return `${drawn[1]} to a transfer to ${cash}`;
  return said;
}

/** "Fix the entry, its not subscription": what it is not, with nothing said of what it is. Null when it says that too. */
export function notWhatItIs(said: string): string | null {
  const text = said.trim().replace(/[’]/g, "'").replace(/\s+/g, " ").replace(/[\s,.!]*\b(?:please|pls|fix\s+(?:it|this|that))\s*[.!]*$/i, "");
  if (NOT_THIS_BUT.test(text)) return null;
  const m = /^(?:(?:please|pls|can\s+you|no)\b[\s,]*)*(?:fix|edit|change|correct|update)\s+(?:the|that|this|my)\s+(?:(?:last|latest)\s+)?(?:[a-z]+\s+){0,2}?(?:entry|record|transaction|one)[\s,.;:]+(?:it'?s|it\s+is|that'?s|it\s+was)\s+not\s+(?:an?\s+|the\s+|my\s+)?([a-z][a-z ]{1,24}?)\s*[.!]*$/i.exec(text);
  return m?.[1]?.trim() ?? null;
}

/**
 * "Change the date of my last entry to next year": a day that has not come,
 * for a row that is money already moved. Said why, rather than left with no
 * answer.
 */
export function futureDateAsked(said: string, asOf: IsoDate): boolean {
  if (said.length > 160 || /\n|\?\s*$/.test(said) || /\b(?:plans?|planner|bills?|budget|allocations?|limits?|due|reminder)\b/i.test(said)) return false;
  if (!/^\s*(?:(?:please|pls|can\s+you|ok(?:ay)?|now|and)[\s,]+)*(?:change|set|move|edit|make|put|update)\b/i.test(said) || !/#\s*\d|\b(?:date|entry|entries|record|transaction)\b/i.test(said)) return false;
  if (/\b(?:to|into|on)\s+(?:next\s+(?:year|month|week)|tomorrow|bukas)\b/i.test(said)) return true;
  const at = /\bto\s+(?:the\s+)?(?:(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+)?(?:(\d{1,2})(?:st|nd|rd|th)?,?\s+)?(20\d{2})\b/i.exec(said);
  if (!at?.[3]) return false;
  const month = at[1] ? "janfebmaraprmayjunjulaugsepoctnovdec".indexOf(at[1].toLowerCase()) / 3 + 1 : 1;
  return `${at[3]}-${String(month).padStart(2, "0")}-${String(at[2] ?? "01").padStart(2, "0")}` > asOf;
}

/** "... and the wallet to Wallet A", "... and set their wallet to Wallet A", "... and move them to Wallet A": a second change on the same rows. */
export const AND_WALLET =
  /[\s,;]+(?:and\s+then|and|then|also)\s+(?:also\s+)?(?:(?:(?:set|change|put|make|switch|move)\s+)?(?:the\s+|their\s+|its\s+)?(?:wallet|account)s?\s+(?:to|as|into|from|on)|(?:set|put|switch|move)\s+(?:them|it|those|these|all(?:\s+of\s+them)?)\s+(?:to|into|on|in))\s+(?:my\s+|the\s+)?([a-z][a-z ()]{1,40}?)\s*[.!]*\s*$/i;

export function readEditAsk(said: string, reference: ReferenceLists, asOf: IsoDate): EditAsk | null {
  /*
   * "Change all gas in december to repairs and the wallet to Wallet A" changed
   * the kind and dropped the wallet without a word, and "move all gas ... and
   * set the wallet to ..." asked how much to transfer (1 January 2027 sweep).
   */
  const second = AND_WALLET.exec(said);
  const secondTo = second?.[1] ? nameIn(second[1], [...reference.wallets, ...reference.savings]) : "";
  if (second && secondTo) {
    const first = readEditAsk(said.slice(0, second.index), reference, asOf);
    if (first && !first.change.wallet && first.change.transferTo === undefined) return { ...first, change: { ...first.change, wallet: { to: secondTo } } };
  }
  const text = asMoved(asPlainEdit(said, reference), reference);
  const accounts = [...reference.wallets, ...reference.savings];
  const bared = NO_WORDS.exec(text)?.[1];
  if (bared && (/#\s*\d{1,6}\b/.test(bared) || /\b(?:entry|record|transaction|one)\b/i.test(bared) || /^(?:it|that|this)$/i.test(bared))) {
    const which = /#\s*\d{1,6}\b/.exec(bared)?.[0] ?? bared.replace(/\b(?:entry|record|transaction|one|it|that|this)\b/gi, " ").replace(/\s+/g, " ").trim();
    return { target: which || "that", all: false, change: { description: "" } };
  }
  const fee = feeEdit(text);
  if (fee) {
    const which = /#\s*\d{1,6}\b/.exec(fee.rest)?.[0] ?? fee.rest.replace(VERB, " ").replace(/\b(?:the|my|a|an|on|of|for|in|from|to|has|had|have|with|please|entry|record|transaction|one|it|should|be|been|was|is|added?|put|include)\b/gi, " ").replace(/\s+/g, " ").trim();
    return { target: which || "that", all: false, change: { fee: fee.fee } };
  }
  const pointed = pointedFix(text, reference, asOf);
  if (pointed) return pointed;
  const wasNot = WAS_NOT.exec(text);
  // "not maya credit" is a credit line, not the wallet Maya.
  const notPair = wasNot !== null && !/^\s*(?:credit|loan|card|later|paylater)\b/i.test(text.slice(wasNot.index + wasNot[0].length)) && nameIn(wasNot[1] ?? "", accounts) !== "" && nameIn(wasNot[2] ?? "", accounts) !== "" && nameIn(wasNot[1] ?? "", accounts) !== nameIn(wasNot[2] ?? "", accounts);
  /*
   * "Travel nov 8 should be gcash": one account, said as what a saved row
   * should be, with the row named by a day or a record number.
   */
  const shouldBe = /\bshould\s+(?:be|have\s+been)\s+(?:paid\s+)?(?:with\s+|from\s+|on\s+|using\s+|in\s+|sa\s+)?(?:my\s+|the\s+)?([a-z][a-z ()]{1,28}?)(?=$|[,.!?]|\s+(?:not|instead|account|wallet)\b)/i.exec(text);
  const shouldTo = shouldBe && (dayWord(text, asOf) || /#\s*\d{1,5}\b/.test(text)) ? nameIn(shouldBe[1] ?? "", accounts) : "";
  const putRight = notPair || shouldTo !== "";
  // "Move everything from Cash to Wallet A" is the money in it, a transfer to make, never every saved entry.
  if (/\b(?:everything|all\s+(?:of\s+)?(?:my\s+|the\s+)?(?:money|cash|balance)|lahat)\b/i.test(text) && /\b(?:from|galing)\b/i.test(text) && !/\b(?:entry|entries|records?|transactions?|rows?)\b/i.test(text)) return null;
  if (!VERB.test(text) && !SHOULD_BE.test(text) && !putRight) return null;
  // "Rename Food to Meals" is a kind's own name, Settings' to change: only an entry's words are read here.
  if (/\b(?:rename|relabel)\b/i.test(text) && !/\b(?:description|desc|note)\b|#\s*\d/i.test(text)) return null;
  const renamed = /\b(?:rename|relabel)\s+(?:entry\s+)?#\s*(\d{1,5})\s+(?:to|as|into)\s+(.{1,160}?)\s*$/i.exec(text);
  if (renamed?.[1] && renamed[2]) return { target: `#${Number(renamed[1])}`, all: false, change: { description: renamed[2].replace(/^["'“”]+|["'“”.]+$/g, "").trim() } };
  const toTransfer = /\b(?:a\s+|an\s+)?(?:transfer|moved?|sent)\s+(?:to|into)\s+(?:my\s+|the\s+)?(.+?)\s*[.!]*\s*$/i.exec(text);
  if (toTransfer?.[1] && /\b(?:make|change|turn|set|mark|convert|should\s+(?:be|have\s+been))\b/i.test(text)) {
    const into = nameIn(toTransfer[1], accounts);
    const target = text.slice(0, toTransfer.index).replace(VERB, " ").replace(/\b(?:the|my|please|entry|record|into|to|as|it|should|be|have|been|turn|mark|convert)\b/gi, " ").replace(/\s+/g, " ").trim();
    if (into) return { target: target || "that", all: false, change: { transferTo: into } };
  }
  const items = [...reference.spendingTypes.map((t) => t.name), ...reference.bills, ...reference.subscriptions, ...reference.revenueCategories];

  let rest = ` ${text} `;
  const change: { -readonly [K in keyof EntryChange]: EntryChange[K] } = {};

  /*
   * The description, before anything else reads the words after "to": in
   * "change the description to Buy food" they are the new description, and
   * the item reader below took "food" out of them and changed the item.
   */
  // "description of #0532 to Buy food": the entry named in the middle is what to find.
  const describedAs = /\b(?:description|desc|note)\b(?:\s+(?:of|for|on)\s+(.{1,60}?))?\s*(?:to|as|into|:|should be)\s+(.{1,160}?)\s*$/i.exec(text);
  if (describedAs?.[2]) {
    change.description = describedAs[2].replace(/^["'“”]+|["'“”.]+$/g, "").trim();
    rest = ` ${text.slice(0, describedAs.index)} ${describedAs[1] ?? ""} `;
  }

  // A wallet: "from gcash to maya", or "to maya" after move or switch.
  const fromTo = new RegExp(String.raw`\bfrom\s+(.+?)\s+(?:to|into|in)\s+(.+?)(?=$|[,.]|\s+(?:instead|and|on|for|this|last)\b)`, "i").exec(rest);
  if (fromTo?.[1] && fromTo[2]) {
    const from = nameIn(fromTo[1], accounts);
    const to = nameIn(fromTo[2], accounts);
    if (to) {
      change.wallet = { from: from || undefined, to };
      rest = rest.replace(fromTo[0], " ");
    }
  }
  /*
   * A correction that says what the row is now, as well as what it should
   * be: "paid with my Gcash and not with cash the way it is currently
   * saved".
   *
   * The owner wrote exactly that on 20 September 2026 and five food rows
   * from one day came back, each with a button that changes a saved
   * record. The sentence had already said which one: the one on Cash.
   * `planEdit` narrows by the wallet a row is on today, so all this had to
   * do was read it.
   */
  if (!change.wallet && notPair && wasNot) {
    change.wallet = { from: nameIn(wasNot[2] ?? "", accounts), to: nameIn(wasNot[1] ?? "", accounts) };
    rest = rest.replace(wasNot[0], " ");
  } else if (!change.wallet && shouldTo && shouldBe) {
    change.wallet = { to: shouldTo };
    rest = rest.replace(shouldBe[0], " ");
  }
  if (!change.wallet) {
    const nowOn = /\b(?:not|instead of|rather than|and not|hindi)\s+(?:with\s+|from\s+|using\s+|sa\s+)?([a-z][a-z ()]{1,28}?)(?=$|[,.]|\s+(?:the|way|it|and|but|account|wallet)\b)/i.exec(rest);
    const movedTo = /\b(?:paid|pay|charged|billed|used|spent|was|should be)\s+(?:with|from|using|sa|on)\s+(?:my\s+|the\s+|our\s+)?([a-z][a-z ()]{1,28}?)(?=$|[,.]|\s+(?:account|wallet|and|but|not|instead|rather)\b)/i.exec(rest);

    const from = nowOn?.[1] ? nameIn(nowOn[1], accounts) : "";
    const to = movedTo?.[1] ? nameIn(movedTo[1], accounts) : "";

    // Both named and different: the row moves, and the one it is on now is
    // what tells the search which row is meant.
    if (from && to && from !== to) {
      change.wallet = { from, to };
      if (nowOn) rest = rest.replace(nowOn[0], " ");
      if (movedTo) rest = rest.replace(movedTo[0], " ");
    }
  }

  // "Change all Wallet B food to Cash", "change the last one to Cash": saved entries, so the account is where they move to.
  // "Change yesterday's lunch to Wallet A instead of Cash": the day says it is a saved one, and "instead of" which account it is on (28 December 2026).
  const insteadOf = /\s+(?:instead\s+of|rather\s+than|not)\s+(?:my\s+|the\s+)?([a-z][a-z0-9 ()]{1,28}?)\s*[.!]*\s*$/i.exec(rest);
  const wasOn = insteadOf?.[1] ? nameIn(insteadOf[1], accounts) : "";
  if (!change.wallet && (/\b(move|switch|ilipat)\b/i.test(text) || /\b(?:change|update|edit)\b.*\b(?:all|every|last|latest)\b/i.test(text) || (/\b(?:change|update|edit|set|put)\b/i.test(text) && (wasOn !== "" || /\b(?:yesterday|today|kahapon|kanina)\b/i.test(text))))) {
    if (insteadOf && wasOn) rest = rest.replace(insteadOf[0], " ");
    const onto = new RegExp(String.raw`\b(?:to|into|sa)\s+(.+?)(?=$|[,.]|\s+(?:instead|and|on|for|this|last)\b)`, "i").exec(rest);
    const to = onto?.[1] ? nameIn(onto[1], accounts) : "";
    if (onto && to && to !== wasOn) {
      change.wallet = wasOn ? { from: wasOn, to } : { to };
      rest = rest.replace(onto[0], " ");
    }
  }

  /*
   * A record named and an account after "to": "change #3964 to extra cash".
   * It went to the budget reader and came back a PHP 3,964.00 budget (3
   * November 2026). For a transfer it is where the money went; for anything
   * else, the account it moved through.
   */
  if (!change.wallet && /#\s*\d{1,5}\b/.test(text)) {
    const onto = new RegExp(String.raw`\b(?:to|into|sa)\s+(?:my\s+|the\s+)?(.+?)(?=$|[,.]|\s+(?:instead|and|on|for|this|last)\b)`, "i").exec(rest);
    const to = onto?.[1] ? nameIn(onto[1], accounts) : "";
    if (onto && to && nameIn(onto[1] ?? "", items) === "") {
      change.wallet = { to, where: true };
      rest = rest.replace(onto[0], " ");
    }
  }

  // A date: "the date ... to aug 27", "to yesterday".
  // What stands between names the entry: "the date of my last food entry to august 12" lost it, and asked "Which entry?".
  const dateTo = /\b(?:date\b(?:.*?)\bto|date(?:\s+(?:is|was|as|should\s+be|:|=))?|\bto)\s+((?:20\d{2}-\d{2}-\d{2})|(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2})|yesterday|today)\b/i.exec(rest);
  // "Move the water bill to aug 5": a kind of theirs moved to a day gone is a saved entry's date. A day ahead is a plan's.
  const movesKind = /\b(?:move|ilipat)\b/i.test(text) && !/\bplans?\b/i.test(text) && !/\d\s+(?:from|to)\b/i.test(text) && dateTo !== null && nameIn(rest.slice(0, dateTo.index), items) !== "";
  if (dateTo?.[1] && (/\bdate\b/i.test(text) || movesKind)) {
    const day = dayWord(dateTo[1], asOf);
    // "Move the water bill to dec 5" in August is the one ahead, a plan's, never last December's entry. In January it is weeks gone.
    const gone = day !== null && day.day <= asOf && (`${asOf.slice(0, 4)}${day.day.slice(4)}` <= asOf || Date.parse(asOf) - Date.parse(day.day) <= 62 * 86_400_000);
    if (day && (/\bdate\b/i.test(text) || gone)) {
      change.date = day.day;
      const between = /^date\b(.*)\bto\s+/i.exec(dateTo[0])?.[1] ?? "";
      rest = rest.replace(dateTo[0], ` ${between} `);
    }
  }

  // An amount: "to 1,200", "should be 1200", "make it 1200", "1200 instead".
  const amountTo =
    // "edit #3948 amount 0.27", "edit the last entry with 1000 not 1050" (19 October 2026).
    /\b(?:to|should be|must be|make it|it was|was actually|instead of \S+ it'?s|amount(?:\s+(?:to|of|is|=|:))?|with)\s+((?:₱|php\s*)?\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|(?:₱|php\s*)?\d+(?:\.\d{1,2})?)\b(?!\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b)/i.exec(rest) ??
    /\b((?:₱|php\s*)?\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|(?:₱|php\s*)?\d+(?:\.\d{1,2})?)\s+instead\b/i.exec(rest);
  if (amountTo?.[1]) {
    const value = money(amountTo[1]);
    if (value !== null && value > 0) {
      change.amount = value;
      rest = rest.replace(amountTo[0], " ");
    }
  }

  // An item: "to food", a name from their own lists.
  if (!change.wallet && change.amount === undefined && !change.date && !change.description) {
    const itemTo = /\b(?:to|as|into)\s+(.+?)(?=$|[,.])/i.exec(rest);
    const item = itemTo?.[1] ? nameIn(itemTo[1], items) : "";
    if (itemTo && item) {
      change.item = item;
      rest = rest.replace(itemTo[0], " ");
    }
  }

  /*
   * "edit that entry that was december 14", "make it yesterday": the entry
   * just talked about, and the day it should have. With no "date ... to" it
   * read no change and loaded the entry into the form, where nothing had
   * changed (owner, 17 December 2026: "make this work"). Pointed at by
   * "that entry", "this one", "the last entry" or "it", so "edit the gas on
   * december 14" still finds the gas of that day. The latest entry is the
   * one meant; one already on that day is said to read that way.
   */
  if (!change.wallet && change.amount === undefined && !change.date && !change.item && !change.description) {
    const pointed = /\b(?:that|this|the\s+last|my\s+last|the\s+latest)\s+(?:entry|one|record|transaction|row)\b|\b(?:edit|change|make|set|move)\s+(?:it|that|this)\b/i.test(text);
    // "make #0049 yesterday": the chat put the number in for "that", and the day follows it directly.
    const dated = /(?:\b(?:was|is|it|that|this|should\s+be|should\s+have\s+been|to|dated|date|on|for|into|as)|^\s*(?:make|change|set|move|edit)\s+#\s*\d{1,5})\s+(?:on\s+|dated\s+)?((?:20\d{2}-\d{2}-\d{2})|(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2})|(?:\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*)|yesterday|today)\b/i.exec(text);
    const day = dated?.[1] ? dayWord(dated[1].replace(/^(\d{1,2})\s+([a-z]+)$/i, "$2 $1"), asOf) : null;
    // "The last entry" is the newest in the ledger; "that entry" and "it" are the one the chat just showed (`target: "that"`, resolved by the chat).
    if (pointed && day) return { target: /\b(?:last|latest)\b/i.test(text) ? "latest" : "that", all: false, change: { date: day.day } };
    // "#0049 that was august 14": the chat puts the number in for "that entry" when it just saved one.
    const named = /#\s*(\d{1,5})\b/.exec(text);
    if (named?.[1] && day) return { target: `#${Number(named[1])}`, all: false, change: { date: day.day } };
  }
  if (!change.wallet && change.amount === undefined && !change.date && !change.item && !change.description) return null;

  // "Wallet B" keeps its own word: with "wallet" taken out, "all Wallet B food" searched for "B food" and matched every food.
  const kept = accounts.find((a) => /\bwallet\b/i.test(a) && nameIn(rest, [a]) !== "");
  const strip = (words: string): string =>
    words
      .replace(VERB, " ")
      .replace(/\b(?:category|kind|type|item|price|cost|day|account|source|description|desc)\s+(?=of\b|for\b|on\b)/gi, " ")
      .replace(/\b(the|my|please|entry|entries|record|row|rows|transaction|transactions|wallet|amount|date|of|it|all|every|them|those|that|this one)\b/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
  const target = kept
    ? `${kept} ${strip(rest.replace(new RegExp(kept.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+"), "i"), " "))}`.trim()
    : strip(rest);

  // "move 500 from gcash to maya" names new money, not a saved entry. "Was gcash, not cash" is always a saved one.
  if (change.wallet && !putRight && !EXISTING.test(text) && /\d/.test(target) && !/#/.test(target)) return null;

  /*
   * A change that names no entry at all ("change the description to chips
   * and soda", "edit that to 150") is about the one just talked about. It
   * searched the ledger for nothing and answered "No saved entry matches
   * that" (21 December 2026 sweep). The chat resolves "that", or asks which.
   */
  // "Gas entries in december" are all of them: one was changed, the newest. "The last 3 entries" and "the gas entry" keep their count.
  // "#0045 is wrong and the date ...": the number says which one, and the words around it are no part of its name.
  const numbered = [...new Set([...text.matchAll(/#\s*(\d{1,6})\b/g)].map((m) => m[1]!))];
  if (numbered.length === 1 && target.replace(/#\s*\d+/g, " ").replace(/\b(?:is|was|wrong|mali|incorrect|and|also|but|then|it|its|be|should|,)\b|[^a-z0-9]+/gi, "") === "") return { target: `#${numbered[0]}`, all: false, change };
  const all = /\b(all|every|each)\b/i.test(text) || (change.item !== undefined && /\b(?:entries|records|transactions)\b/i.test(text) && !/\b(?:last|latest|newest|recent|first|one|two|three|\d+)\s+(?:\w+\s+)?(?:entries|records|transactions)\b|\b(?:one|any)\s+of\b|#\s*\d/i.test(text));
  if (!target && !all) return { target: "that", all, change };
  return { target, all, change };
}

/** Which side of a row a wallet sits on, for the flow it is. */
function walletSide(row: Transaction, from: string | undefined, where = false): "fromWallet" | "toWallet" | null {
  // "Change #3964 to extra cash": a transfer's "to" is where it went.
  if (!from && where && row.type === "Transfer") return "toWallet";
  if (from) {
    if (row.fromWallet === from) return "fromWallet";
    if (row.toWallet === from) return "toWallet";
    return null;
  }
  if (row.type === "Revenue") return "toWallet";
  if (row.type === "Debt") return debtWalletDirection(row.debtEffect) === "in" ? "toWallet" : row.fromWallet ? "fromWallet" : null;
  return "fromWallet";
}

/** One row with the change applied, or why it cannot take it. */
export function changeRow(
  row: Transaction,
  change: EntryChange,
  transactions: readonly Transaction[],
  reference: ReferenceLists,
  debts: readonly Debt[],
): Transaction | { readonly reason: string } {
  const locked = notEditable(row);
  if (locked) return { reason: locked };
  let after: Transaction = row;

  if (change.amount !== undefined) {
    if (partOf(row, transactions)) {
      return { reason: "It was saved with its interest or fees linked, so change its amount in the form, where both parts show." };
    }
    after = { ...after, amount: change.amount, total: change.amount + after.fee };
  }
  if (change.fee !== undefined && change.fee !== after.fee) {
    // A fee leaves with the money it was paid on: nothing carries one that came in, or that moved no account.
    if (row.type === "Revenue" || (row.type === "Debt" && debtWalletDirection(row.debtEffect) !== "out")) return { reason: "Only money that went out carries a fee. Save the fee as spending of its own." };
    if (partOf(row, transactions)) return { reason: "It was saved with its interest or fees linked, so change its fee in the form, where both parts show." };
    after = {
      ...after,
      fee: change.fee,
      total: after.amount + change.fee,
      // As the Add form files it: a transfer between own accounts is spending only by its fee. One with a fee and no item is in no total.
      ...(after.type === "Transfer" && after.toWallet.trim() ? (change.fee > 0 ? { category: "Spending" as const, item: "Transaction Fee" } : { category: "" as const, item: "" }) : {}),
    };
  }
  if (change.transferTo) {
    if (row.type === "Transfer") after = { ...after, toWallet: change.transferTo };
    else if (row.type !== "Spending") return { reason: "Only spending can be turned into a transfer here. Open it in the form to change its kind." };
    else {
      if (!row.fromWallet.trim()) return { reason: "It names no wallet it was paid from, so there is nothing to transfer from. Open it in the form." };
      if (row.fromWallet === change.transferTo) return { reason: `It was paid from ${row.fromWallet} itself, so a withdrawal needs the account the money came out of. Open it in the form and pick that one.` };
      // Filed as the Add form files a transfer: its kind is worked out, never picked.
      after = { ...after, type: "Transfer", toWallet: change.transferTo, category: after.fee > 0 ? "Spending" : "", item: after.fee > 0 ? "Transaction Fee" : "", ...(after.description.trim() ? {} : { description: row.item }) };
    }
  }
  if (change.wallet) {
    const side = walletSide(row, change.wallet.from, change.wallet.where === true);
    if (!side && (row.fromWallet === change.wallet.to || row.toWallet === change.wallet.to)) return { reason: `It is on ${change.wallet.to} already, not ${change.wallet.from ?? "another wallet"}.` };
    if (!side) return { reason: `It does not move money through ${change.wallet.from ?? "a wallet"}.` };
    after = { ...after, [side]: change.wallet.to };
  }
  if (change.date) {
    // One that covers several days has a last day too, which a single date cannot say.
    if (row.coversTo && change.date !== row.date) return { reason: `It covers ${formatMedium(row.date)} to ${formatMedium(row.coversTo)}, so choose its days in the form.` };
    after = { ...after, date: change.date };
  }
  if (change.item) {
    if (row.type !== "Spending" && row.type !== "Revenue") return { reason: "Only spending and income carry an item." };
    const category: TransactionCategory =
      row.type === "Revenue"
        ? "Revenue"
        : reference.bills.includes(change.item)
          ? "Bills"
          : reference.subscriptions.includes(change.item)
            ? "Subscriptions"
            : "Spending";
    after = { ...after, item: change.item, category };
  }
  if (change.description !== undefined) after = { ...after, description: change.description };

  if (
    after.type === row.type &&
    after.amount === row.amount &&
    after.fee === row.fee &&
    after.fromWallet === row.fromWallet &&
    after.toWallet === row.toWallet &&
    after.date === row.date &&
    after.item === row.item &&
    after.description === row.description
  ) {
    if (change.fee !== undefined) return { reason: row.fee > 0 ? `Its fee is ${formatMoney(row.fee)} already.` : "It has no fee to take off." };
    if (change.description === "") return { reason: "It has no description to take off." };
    return { reason: "It already reads that way." };
  }

  // Checked the way the form checks a correction.
  const others = transactions.filter((t) => t.id !== row.id);
  const check = checkDraft(transactionToDraft(after), others, reference, debts, after.date);
  if (!check.ok) return { reason: check.errors.map((e) => e.message).join(" ") };
  return after;
}

/** The rows a request means, with each one's change worked out. */
export function planEdit(
  ask: EditAsk,
  transactions: readonly Transaction[],
  reference: ReferenceLists,
  debts: readonly Debt[],
  asOf: IsoDate,
): EditPlan {
  /*
   * Every entry of a set said in full: "all july transport", "all Wallet B
   * food". July was read as a word to match and dropped, so all fifteen
   * transport entries of the year were on the card (22 December 2026 sweep).
   */
  if (ask.all && !saysNewest(ask.target)) {
    const set = readLedgerSet(ask.target, reference, asOf);
    if (set && Object.values(set).some((v) => v !== undefined)) {
      const from = ask.change.wallet?.from;
      return changed(rowsIn(set, transactions).filter((t) => !from || t.fromWallet === from || t.toWallet === from).sort(newestFirst), ask, transactions, reference, debts);
    }
  }
  // "#0045 and #0046": every one named. Only the first was changed, and nothing said so.
  const numbers = recordNumbersIn(ask.target);
  if (numbers.length > 1) return changed(numbers.flatMap((n) => transactions.filter((t) => t.recordNumber === n)), ask, transactions, reference, debts);
  let pool: readonly Transaction[] = transactions;
  if (ask.all && namesWindow(ask.target)) {
    const w = windowOf(ask.target, asOf);
    pool = transactions.filter((t) => t.date >= w.from && t.date <= w.to);
  }
  // "this month", "last month": a window, not a word to match.
  const month = /\b(this|last)\s+month\b/i.exec(ask.target);
  let phrase = ask.target;
  if (month?.[1]) {
    const at = new Date(`${asOf.slice(0, 7)}-01T00:00:00Z`);
    if (month[1].toLowerCase() === "last") at.setUTCMonth(at.getUTCMonth() - 1);
    const key = at.toISOString().slice(0, 7);
    pool = transactions.filter((t) => t.date.startsWith(key));
    phrase = phrase.replace(month[0], " ");
  }
  const newestSaid = saysNewest(phrase);
  // "The last one should be from Wallet B, not cash" is about the last entry, whichever wallet it is on: said so, never the last one that happens to be on Cash.
  const describes = /[a-z]{3,}/i.test(phrase.replace(/\b(?:last|latest|newest|recent|most|the|one|ones|should|be|have|been|was|is|not|entry|entries)\b/gi, " "));
  if (ask.change.wallet?.from && (!newestSaid || describes)) pool = pool.filter((t) => t.fromWallet === ask.change.wallet?.from || t.toWallet === ask.change.wallet?.from);
  // "on aug 28" as a date the finder reads, rather than the words "aug" and "28".
  const named = /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}\b/i.exec(phrase);
  if (named) {
    const day = dayWord(named[0], asOf);
    if (day) phrase = phrase.replace(named[0], ` ${day.day} `).replace(/\bon\b/gi, " ");
  }

  const newest = newestSaid ? newestRows(phrase, phrase.replace(/\b(?:ones?|should|be|have|been)\b/gi, " "), pool, asOf) : null;
  const found = newest ? newest.map((c) => c.row) : findRows(phrase, pool, asOf, ask.all ? 200 : 5).map((c) => c.row);
  return changed(ask.all || newest ? found : found.slice(0, 1), ask, transactions, reference, debts);
}

/** Each row with the change worked out, or why it cannot take it. */
function changed(chosen: readonly Transaction[], ask: EditAsk, transactions: readonly Transaction[], reference: ReferenceLists, debts: readonly Debt[]): EditPlan {
  const rows: ChangedRow[] = [];
  const refused: { row: Transaction; reason: string }[] = [];
  for (const row of chosen) {
    const result = changeRow(row, ask.change, transactions, reference, debts);
    if ("reason" in result) refused.push({ row, reason: result.reason });
    else rows.push({ before: row, after: result });
  }
  return { rows, refused };
}

/**
 * A card that changes saved entries, put right by a short reply: "actually
 * 160 and from Wallet B", "yesterday", "cash instead". Every entry on it
 * takes what was said, on top of what the card already changes. "And from
 * Wallet B" asked what a new entry was for (23 December 2026 sweep).
 */
export function amendChanges(
  plan: EditPlan,
  fix: (draft: Draft) => Draft | null,
  transactions: readonly Transaction[],
  reference: ReferenceLists,
  debts: readonly Debt[],
): EditPlan | null {
  const rows: ChangedRow[] = [];
  const refused: { row: Transaction; reason: string }[] = [];
  for (const { before, after } of plan.rows) {
    const next = fix(transactionToDraft(after));
    if (!next) return null;
    const turned = before.type !== after.type;
    const wallet = next.fromWallet !== before.fromWallet ? { to: next.fromWallet } : !turned && next.toWallet !== before.toWallet ? { to: next.toWallet, where: true as const } : undefined;
    const result = changeRow(
      before,
      {
        ...(next.amount !== null && next.amount !== before.amount ? { amount: next.amount } : {}),
        ...((next.fee || 0) !== before.fee ? { fee: next.fee || 0 } : {}),
        ...(next.date !== before.date ? { date: next.date } : {}),
        ...(!turned && next.item !== before.item ? { item: next.item } : {}),
        ...(next.description !== before.description ? { description: next.description } : {}),
        ...(wallet ? { wallet } : {}),
        ...(turned ? { transferTo: next.toWallet } : {}),
      },
      transactions,
      reference,
      debts,
    );
    if ("reason" in result) refused.push({ row: before, reason: result.reason });
    else rows.push({ before, after: result });
  }
  return { rows, refused };
}

/**
 * A card's change put on the row as it is now, or null when the row is gone.
 *
 * A card carries the whole entry as it was when it was drawn. Two open cards
 * on one entry ("rename #0046 ... and change it to 140") each held the old
 * values of the other's field, so pressing the second put the first one back
 * (22 December 2026 sweep). Only the fields the card changes are written.
 */
export function onRowNow({ before, after }: ChangedRow, now: Transaction | undefined): ChangedRow | null {
  if (!now) return null;
  const was = before as unknown as Record<string, unknown>;
  const next = after as unknown as Record<string, unknown>;
  const merged = { ...now } as Record<string, unknown>;
  const fields = Object.keys({ ...was, ...next }).filter((k) => JSON.stringify(was[k]) !== JSON.stringify(next[k]));
  for (const k of fields) merged[k] = next[k];
  const row = merged as unknown as Transaction;
  // The total follows the amount and the fee, whichever of them the row has now.
  const sums = fields.includes("amount") || fields.includes("fee") ? { ...row, total: row.amount + row.fee } : row;
  return { before: now, after: sums };
}

/**
 * "My last food entry" is the last one saved. One dated back is saved later
 * than it is dated, so the last by day is another: both are named, or the
 * change goes on an entry they did not mean (23 December 2026 sweep).
 */
export function otherLastWords(said: string, row: Transaction, transactions: readonly Transaction[], asOf: IsoDate): string {
  if (!saysNewest(said) || /#\s*\d/.test(said)) return "";
  const alike = transactions.filter((t) => t.type === row.type && t.item === row.item && t.date <= asOf);
  const byDay = [...alike].sort(newestFirst)[0];
  if (!byDay || byDay.id === row.id || byDay.date === row.date) return "";
  const no = (t: Transaction): string => `#${String(t.recordNumber).padStart(4, "0")}`;
  return ` ${no(row)} is the last one you saved, dated ${formatMedium(row.date)}. By day the last is ${no(byDay)}, on ${formatMedium(byDay.date)}: say its number to change that one.`;
}

/** What a change does to one row, in words: "₱1,100.00 to ₱1,200.00". */
export function changeWords({ before, after }: ChangedRow): string {
  const parts: string[] = [];
  if (before.type !== after.type) parts.push(`${before.type} to ${after.type}${after.type === "Transfer" ? `, so it stops counting as spending${after.fee > 0 ? " except its fee" : ""}` : ""}`);
  if (before.amount !== after.amount) parts.push(`${formatMoney(before.amount)} to ${formatMoney(after.amount)}`);
  // "You forgot the 16 fee" made a card that named the row and not the change (20 October 2026).
  if (before.fee !== after.fee) parts.push(`fee ${formatMoney(before.fee)} to ${formatMoney(after.fee)}, ${formatMoney(after.amount + after.fee)} in all`);
  // A total put right on its own (Needs review, `reviewFixes.ts`).
  else if (before.total !== after.total && before.amount === after.amount) parts.push(`total ${formatMoney(before.total)} to ${formatMoney(after.total)}`);
  if (before.fromWallet !== after.fromWallet) parts.push(`from ${before.fromWallet || "no wallet"} to ${after.fromWallet || "no wallet"}`);
  if (before.toWallet !== after.toWallet) parts.push(before.toWallet ? `into ${after.toWallet || "no wallet"} instead of ${before.toWallet}` : `into ${after.toWallet}`);
  if (before.date !== after.date) parts.push(`dated ${formatMedium(after.date)} instead of ${formatMedium(before.date)}`);
  // A transfer's item only says whether it carries a fee, which is said above.
  if (before.item !== after.item && before.type === after.type && !(after.type === "Transfer" && before.fee !== after.fee)) parts.push(after.item ? `${before.item || "no item"} to ${after.item}` : `${before.item} taken off`);
  if (before.description !== after.description) parts.push(after.description.trim() ? `described as "${after.description}"` : `"${before.description}" taken off`);
  return parts.join(", ");
}
