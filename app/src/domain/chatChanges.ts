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
import { checkDraft, debtWalletDirection, notEditable, transactionToDraft } from "./entry";
import type { Debt } from "./debt";
import { formatMedium } from "./dates";
import { formatMoney, type Centavos } from "./money";
import { findRows } from "./recall";
import type { IsoDate, ReferenceLists, Transaction, TransactionCategory } from "./types";

export interface EntryChange {
  readonly amount?: Centavos | undefined;
  /**
   * A wallet swapped: `from` limits it to the side that held that wallet.
   * `where`: said as where the money went ("change #3964 to extra cash"),
   * which for a transfer is its destination.
   */
  readonly wallet?: { readonly from?: string | undefined; readonly to: string; readonly where?: true | undefined } | undefined;
  readonly date?: IsoDate | undefined;
  readonly item?: string | undefined;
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

const VERB = /\b(change|edit|update|correct|fix|move|switch|set|make|palitan|baguhin|ilipat|itama)\b/i;
const EXISTING =
  /(#\s*\d{1,5}|\b(entry|entries|record|row|rows|transaction|transactions|payment|payments|all|every|last|latest|yesterday|today|the \w+ on|my \w+ (payment|bill|subscription))\b)/i;

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function dayWord(text: string, asOf: IsoDate): { day: IsoDate; match: string } | null {
  const iso = /\b(20\d{2}-\d{2}-\d{2})\b/.exec(text);
  if (iso?.[1]) return { day: iso[1], match: iso[0] };
  const named = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})\b/i.exec(text);
  if (named?.[1] && named[2]) {
    const month = MONTHS.indexOf(named[1].slice(0, 3).toLowerCase()) + 1;
    return { day: `${asOf.slice(0, 4)}-${String(month).padStart(2, "0")}-${named[2].padStart(2, "0")}`, match: named[0] };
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

export function readEditAsk(text: string, reference: ReferenceLists, asOf: IsoDate): EditAsk | null {
  const accounts = [...reference.wallets, ...reference.savings];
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
  if (!VERB.test(text) && !SHOULD_BE.test(text) && !putRight) return null;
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

  if (!change.wallet && /\b(move|switch|ilipat)\b/i.test(text)) {
    const onto = new RegExp(String.raw`\b(?:to|into|sa)\s+(.+?)(?=$|[,.]|\s+(?:instead|and|on|for|this|last)\b)`, "i").exec(rest);
    const to = onto?.[1] ? nameIn(onto[1], accounts) : "";
    if (onto && to) {
      change.wallet = { to };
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
  const dateTo = /\b(?:date\b.*?\bto|\bto)\s+((?:20\d{2}-\d{2}-\d{2})|(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2})|yesterday|today)\b/i.exec(rest);
  if (dateTo?.[1] && /\bdate\b/i.test(text)) {
    const day = dayWord(dateTo[1], asOf);
    if (day) {
      change.date = day.day;
      rest = rest.replace(dateTo[0], " ");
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

  const target = rest
    .replace(VERB, " ")
    .replace(/\b(the|my|please|entry|entries|record|row|rows|transaction|transactions|wallet|amount|date|of|it|all|every|them|those|that|this one)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  // "move 500 from gcash to maya" names new money, not a saved entry. "Was gcash, not cash" is always a saved one.
  if (change.wallet && !putRight && !EXISTING.test(text) && /\d/.test(target) && !/#/.test(target)) return null;

  /*
   * A change that names no entry at all ("change the description to chips
   * and soda", "edit that to 150") is about the one just talked about. It
   * searched the ledger for nothing and answered "No saved entry matches
   * that" (21 December 2026 sweep). The chat resolves "that", or asks which.
   */
  const all = /\b(all|every|each)\b/i.test(text);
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
  if (change.wallet) {
    const side = walletSide(row, change.wallet.from, change.wallet.where === true);
    if (!side) return { reason: `It does not move money through ${change.wallet.from ?? "a wallet"}.` };
    after = { ...after, [side]: change.wallet.to };
  }
  if (change.date) after = { ...after, date: change.date };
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
    after.amount === row.amount &&
    after.fromWallet === row.fromWallet &&
    after.toWallet === row.toWallet &&
    after.date === row.date &&
    after.item === row.item &&
    after.description === row.description
  ) {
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
  let pool: readonly Transaction[] = transactions;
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
  if (ask.change.wallet?.from) pool = pool.filter((t) => t.fromWallet === ask.change.wallet?.from || t.toWallet === ask.change.wallet?.from);
  // "on aug 28" as a date the finder reads, rather than the words "aug" and "28".
  const named = /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}\b/i.exec(phrase);
  if (named) {
    const day = dayWord(named[0], asOf);
    if (day) phrase = phrase.replace(named[0], ` ${day.day} `).replace(/\bon\b/gi, " ");
  }

  const wantsLatest = /\b(last|latest|most recent|newest)\b/i.test(phrase);
  const found = wantsLatest
    ? [...pool].sort((a, b) => b.recordNumber - a.recordNumber).slice(0, 1)
    : findRows(phrase.replace(/\b(last|latest)\b/gi, " "), pool, asOf, ask.all ? 200 : 5).map((c) => c.row);
  const chosen = ask.all ? found : found.slice(0, 1);

  const rows: ChangedRow[] = [];
  const refused: { row: Transaction; reason: string }[] = [];
  for (const row of chosen) {
    const result = changeRow(row, ask.change, transactions, reference, debts);
    if ("reason" in result) refused.push({ row, reason: result.reason });
    else rows.push({ before: row, after: result });
  }
  return { rows, refused };
}

/** What a change does to one row, in words: "₱1,100.00 to ₱1,200.00". */
export function changeWords({ before, after }: ChangedRow): string {
  const parts: string[] = [];
  if (before.amount !== after.amount) parts.push(`${formatMoney(before.amount)} to ${formatMoney(after.amount)}`);
  // "You forgot the 16 fee" made a card that named the row and not the change (20 October 2026).
  if (before.fee !== after.fee) parts.push(`fee ${formatMoney(before.fee)} to ${formatMoney(after.fee)}, ${formatMoney(after.amount + after.fee)} in all`);
  // A total put right on its own (Needs review, `reviewFixes.ts`).
  else if (before.total !== after.total && before.amount === after.amount) parts.push(`total ${formatMoney(before.total)} to ${formatMoney(after.total)}`);
  if (before.fromWallet !== after.fromWallet) parts.push(`from ${before.fromWallet || "no wallet"} to ${after.fromWallet || "no wallet"}`);
  if (before.toWallet !== after.toWallet) parts.push(`into ${after.toWallet || "no wallet"} instead of ${before.toWallet || "no wallet"}`);
  if (before.date !== after.date) parts.push(`dated ${formatMedium(after.date)} instead of ${formatMedium(before.date)}`);
  if (before.item !== after.item) parts.push(after.item ? `${before.item || "no item"} to ${after.item}` : `${before.item} taken off`);
  if (before.description !== after.description) parts.push(`described as "${after.description}"`);
  return parts.join(", ");
}
