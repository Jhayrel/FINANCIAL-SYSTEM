/**
 * "Export my data", said to the assistant.
 *
 * The owner, 20 September 2026: the assistant should do every part, export
 * included. It could add, correct, bin, restore and investigate, and it could
 * not hand over a file: for that the owner had to know that a backup lives on
 * Settings, a CSV of everything lives beside it, and a statement for one month
 * lives on a third screen.
 *
 * Asking for it in words is the point of the assistant, so this reads the
 * sentence into which file is wanted, and `AskPanel` offers the button that
 * writes it. Nothing here downloads anything: the reading and the doing stay
 * apart, as everywhere else.
 *
 * ── What it deliberately does not do ──────────────────────────────────────
 *
 * It never sends a file anywhere. An export lands on the owner's own device
 * through the browser's own download, the same way the buttons on Settings
 * and Statements do it, because this file is the whole financial history and
 * the only safe destination for it is the machine it was asked for on.
 */

import { readActivityAsk, trailFilterOf } from "./activityAsk";
import { daysPeriod } from "./activityFilter";
import { windowOf } from "./charts";
import { formatMedium, getMonth, getYear, monthName } from "./dates";
import { describeRange } from "./dayRange";
import { PERIOD_WORDS } from "./ledgerList";
import { formatMoney } from "./money";
import type { SheetRequest, StatementSheet } from "./statementSheet";
import { aheadIn, partIn, plainPeriod, spanIn } from "./periodIn";
import type { Debt } from "./debt";
import { editsBetween } from "./nearly";
import { amendPick, asStatement, COMMON, namesNothing, readChoice, samePick, wordsOf, type ChoiceLists } from "./customAsk";
import { pickFrom } from "./customFrom";
import { customContext, EVERYTHING as EVERY_ROW, type CustomPick } from "./customStatement";
import { budgetFigures, sheetFigures, type SheetFigure } from "./sheetFigures";
import { hasBudget, type SheetBudget } from "./statementBudget";
import { canFilter, filterChoices } from "./statementFilter";
import type { StatementPlace } from "./statementPeriod";
import { belongsIn, STATEMENT_LABEL, type StatementType } from "./statements";
import { WHOLE_TRAIL, type TrailDetail, type TrailFilter } from "./trailFilter";
import type { IsoDate, ReferenceLists, Transaction } from "./types";
import { cashWallet } from "./withdrawal";
import { tellsMoneyMoved } from "./toldMoney";

export type ExportKind =
  /** Everything, as the JSON file a restore reads back. */
  | "backup"
  /** Everything, as a spreadsheet. */
  | "csv"
  /** One period, as a statement. */
  | "statement"
  /** The record of what happened (Activity), as the PDF that screen makes. */
  | "activity";

export interface ExportAsk {
  readonly kind: ExportKind;
  /** Statements only: which sheet. */
  readonly type?: StatementType;
  readonly year: number;
  /** Statements only, 1 to 12. */
  readonly fromMonth?: number;
  readonly toMonth?: number;
  /**
   * Statements only: the year the last month is in, when it is not `year`.
   * "january 2025 to june 2026" runs across two.
   */
  readonly toYear?: number;
  /**
   * Statements only. A PDF laid out as the owner's Excel printed one, unless
   * a spreadsheet was asked for by name.
   */
  readonly format?: "pdf" | "csv";
  /**
   * Statements only: the first and last day, when the period is not whole
   * months. "september 1 to 19" was made as September so far (28 September
   * 2026).
   */
  readonly fromDate?: IsoDate;
  readonly toDate?: IsoDate;
  /** What was asked for, in words, for the reply. */
  readonly said: string;
  /** What the statement holds, worked out when it was offered: "May 1, 2022 to October 4, 2026 · 3,885 entries". */
  readonly summary?: string;
  /** Statements only: part of it, as the Show picker cuts it ("cat:Subscriptions", "kind:Spotify"). */
  readonly only?: string;
  /** Wallet statements only: the wallet. */
  readonly wallet?: string;
  /** A custom statement: exactly what goes in it (`customStatement.ts`). */
  readonly custom?: CustomPick;
  /** What it is of, as its sheet says it: "Food from Cash". */
  readonly subject?: string;
  /** What the total is made of, when it is several things: "Withdrawals ₱144.00 (8), Transfers ₱120.00 (8)." */
  readonly parts?: string;
  /** What it ends on, for the card: the same figures the Statements screen has over its rows. */
  readonly figures?: readonly SheetFigure[];
  /** The budget alone, or the entries without it; both when neither is said, as Export on Statements offers them. */
  readonly part?: "statement" | "budget";
  /** The days asked for are not whole months, which is all the Statements screen can show. */
  readonly byDays?: boolean;
  /** One sentence for the reply, when part of what was asked cannot be followed ("paypal" is nobody's): said once, never kept. */
  readonly aside?: string;
  /**
   * The activity trail only: which changes, with the days written out, so a
   * card pressed tomorrow still makes the file it described. Cards kept from
   * before 22 December 2026 have only `fromDate` and `toDate` (`trailOf`).
   */
  readonly trail?: TrailFilter;
  readonly detail?: TrailDetail;
}

/** The changes an activity file holds, an older card's days included. */
export const trailOf = (ask: ExportAsk): TrailFilter => ask.trail ?? { ...WHOLE_TRAIL, period: daysPeriod(ask.fromDate ?? "", ask.toDate ?? "") };

/** Asking for a file at all. Without one of these, nothing here applies. */
// A statement is always a file here, so asking for one is asking for a file.
const EXPORTING = /\b(export|exports|exported|download|save|backup|back\s?up|csv|spreadsheet|excel|copy|file|pdf|print|document|statement|statements)\b/i;

/** Every year there is, however it is said. */
const ALL_TIME = /\ball[\s-]?time\b|\ball\s+(?:the\s+)?years\b|\bevery\s+year\b|\bsince\s+(?:the\s+)?(?:start|beginning|my\s+first\s+entry|i\s+(?:started|began))\b|\bfrom\s+the\s+(?:start|beginning)(?!\s+of)\b|\bever(?!\s*y)\b|\ball\s+(?:of\s+)?my\s+(?!(?:recorded\s+)?(?:spending|expenses?|entries|income|revenue|transactions?|money|gastos)\b)(?:[a-z][\w'-]*\s+){1,3}(?:spending|expenses?|entries|purchases)\b/i;
/** Words that mean the whole thing rather than a period. */
const EVERYTHING = /\b(everything|all|whole|entire|full|complete|lahat)\b/i;

const BACKUP = /\b(backup|back\s?up|restore|json)\b/i;
const CSV = /\b(csv|spreadsheet|excel|sheet)\b/i;
/** A statement comes out as a PDF unless one of these asks for a spreadsheet. "Sheet" alone does not: "expense sheet" is a statement's name. */
const AS_SPREADSHEET = /\b(csv|spreadsheet|excel)\b/i;

const STATEMENTS: Readonly<Record<string, StatementType>> = {
  account: "account",
  statement: "account",
  revenue: "revenue",
  income: "revenue",
  expense: "expense",
  spending: "expense",
  bills: "bills",
  bill: "bills",
  subscriptions: "bills",
  subscription: "bills",
  transfers: "transfers",
  transfer: "transfers",
  savings: "savings",
  borrowed: "borrowed",
  utang: "borrowed",
  lent: "lent",
  credit: "credit",
  /*
   * "my loan statement", "debt statement": what the owner borrowed. A
   * statement of every debt with none picked added money lent out and money
   * held for someone under "You owe", a figure no screen showed (6 October
   * 2026 audit). A statement of one named line still covers that line.
   */
  debt: "borrowed",
  debts: "borrowed",
  loan: "borrowed",
  loans: "borrowed",
  // The Planner as a statement (27 October 2026). "Plan" alone is left out: "my budget plan" is a budget.
  plans: "plans",
  planner: "plans",
  planned: "plans",
  // Said in Tagalog, and the everyday words (4 November 2026: "gawa ka ng pdf ng gastos ko last month" was not a file).
  gastos: "expense",
  gastusin: "expense",
  kita: "revenue",
  kinita: "revenue",
  sahod: "revenue",
  earnings: "revenue",
  ipon: "savings",
  bayarin: "bills",
};

const MONTHS = [
  "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december",
];

const BUWAN = ["enero", "pebrero", "marso", "abril", "mayo", "hunyo", "hulyo", "agosto", "setyembre", "oktubre", "nobyembre", "disyembre"];
/** Whether a word is a month: its name, its short one, or its name with a slip in it. "Market" is not March, nor "separate" September. */
function monthOf(word: string): number | null {
  const at = Math.max(BUWAN.indexOf(word), MONTHS.findIndex((name) => word === name || word === name.slice(0, 3) || (name === "september" && word === "sept")));
  if (at >= 0) return at + 1;
  const near = word.length < 5 ? -1 : MONTHS.findIndex((name) => name.length >= 5 && name.startsWith(word.slice(0, 2)) && editsBetween(word, name, 2) <= (name.length >= 7 ? 2 : 1));
  return near >= 0 ? near + 1 : null;
}

/** A month named in the sentence, as 1 to 12. */
function monthIn(text: string): number | null {
  // "Maya" and "Maya Bank" are accounts, not May (12 October 2026 audit, A16).
  const lower = text.toLowerCase().replace(/\bmay\b(?=\s*bank|\s+(?:i|you|we|be|have)\b)/g, " ");
  const found = (lower.match(/[a-z]+/g) ?? []).map(monthOf).filter((m): m is number => m !== null);
  return found.length > 0 ? Math.min(...found) : null;
}

/**
 * Read a sentence into the file it is asking for.
 *
 * The order matters: "export my september spending as csv" names a month and
 * a sheet, so it is a statement rather than the whole system, and the CSV is
 * how a statement comes out anyway. Only a request with no period in it, or
 * one that says everything, asks for the whole ledger.
 */
/** Words that ask for a file whatever else is said. */
const FILE_WORDS = /\b(export|exports|exported|download|backup|back\s?up|csv|spreadsheet|excel|pdf|statement|statements)\b/i;
/**
 * "save", "copy", "print", "file" and "document" ask for a file only with
 * something to put in it.
 *
 * 28 September 2026: "which 2 items should I cut first and how much would I
 * save?" was offered the whole system as a spreadsheet, and never answered.
 * Saving money is not saving a file.
 */
const FILE_OBJECT =
  /\b(save|copy|print|file|document)\b[^.?!]{0,30}\b(data|ledger|entries|transactions|records|history|file|files|csv|pdf|spreadsheet|excel|sheet|statement|backup|everything|all of it|chat|conversation)\b|\b(save|copy|print)\s+(?:it|this|that|them)\s+as\b|\bprint\b[^.?!]{0,30}\b(?:bills?|subscriptions?|expenses?|spending|income|revenue|savings|transfers?|plans|debts?|loans?|gastos)\b/i;

/**
 * A question about a statement or file already made, not a request for one.
 *
 * The owner, 4 October 2026, straight after an account statement: "What do
 * you think about that statement?" was offered a new statement for 2026.
 * Pointing back at one ("that statement", "my statement", "the PDF") and
 * asking about it (what, why, is it right, explain, check) is a question,
 * answered from that statement's figures. Asking for it again (give, send,
 * make, export, download, need) is still a file.
 */
const POINTS_BACK = /\b(?:that|this|the|my|your|last|latest|the last|my last)\s+(?:statement|statements|pdf|file|report|export)\b/i;
const ASKS_ABOUT =
  /\?\s*$|^\s*(?:what|what's|whats|why|how|is|are|was|does|did|do you|can you (?:explain|check|review|summari[sz]e|analy[sz]e|read)|could you (?:explain|check|review)|explain|check|review|summari[sz]e|analy[sz]e|tell me|thoughts|any thoughts|opinion)\b|\b(?:what do you think|your (?:opinion|thoughts|take|view)|anything (?:wrong|off|unusual|strange))\b/i;
const WANTS_A_FILE = /\b(?:give|make|export|download|send|save|generate|create|print|need|want|get me|prepare|produce|redo|again|gawa|gawin)\b/i;

export function asksAboutAFile(said: string): boolean {
  const text = said.trim();
  return POINTS_BACK.test(text) && ASKS_ABOUT.test(text) && !WANTS_A_FILE.test(text);
}

/** "Print the gifts I bought this year": a file of what the owner's own lists know, which the words alone do not say. */
export function printNamed(said: string, asOf: IsoDate, lists: ChoiceLists): ExportAsk | null {
  if (!/^\s*(?:(?:please|pls|plz|now|kindly|can\s+you|could\s+you)\s+)*print\b/i.test(said) || namesNothing(readChoice(said, lists).pick)) return null;
  const ask = readExportAsk(`${said} statement`, asOf);
  return ask ? { ...ask, said } : null;
}

/** "Statement only", "just the entries": the rows without the budget. */
const ENTRIES_ALONE = /\b(?:the\s+)?(?:statement|entries)\s+(?:only|alone)\b|\b(?:only|just)\s+the\s+(?:statement|entries)\b/;
/** "With the statement too", "and the entries": the rows beside the budget. */
const ENTRIES_TOO = /\b(?:with|and|plus|including|include|add|also)\s+(?:the\s+|my\s+)?(?:statement|entries)(?:\s+(?:too|also|as\s+well))?\b|\b(?:the\s+)?(?:statement|entries)\s+(?:too|also|as\s+well)\b/;
const WITHOUT = String.raw`without|no|not|except|excluding|minus|remove|drop|skip|hide|leave\s+out|take\s+(?:out|off)`;
const NAMES_BUDGET = String.raw`(?:(?:monthly|spending|yearly)\s+)?(?:budgets?|allocations?)`;
/** The words about the budget in a statement: "without the budget", "with my budget", "budget only". */
const ABOUT_BUDGET = new RegExp(
  String.raw`\b(?:(?:${WITHOUT}|with|and|plus|including|include|add|also|only|just)\s+)?(?:the\s+|my\s+|any\s+|a\s+)?${NAMES_BUDGET}(?:\s+(?:only|alone|too|also|part|included))?\b|${ENTRIES_ALONE.source}|${ENTRIES_TOO.source}`,
  "gi",
);
/**
 * Which part of the file: "export my budget for july" is the budget alone,
 * "statement without the budget" the entries alone, "with my budget" both,
 * which is also what is made when nothing is said (owner, 10 November 2026:
 * "allow in statement to export budget only and statement only and combine").
 */
function budgetPart(said: string): "statement" | "budget" | "both" | null {
  const budget = new RegExp(String.raw`\b${NAMES_BUDGET}\b`, "i");
  if (!budget.test(said)) return new RegExp(ENTRIES_ALONE.source, "i").test(said) ? "statement" : null;
  if (new RegExp(String.raw`\b(?:${WITHOUT})\s+(?:the\s+|my\s+|any\s+|a\s+)?${NAMES_BUDGET}\b`, "i").test(said)) return "statement";
  if (new RegExp(String.raw`(?:\b(?:with|and|plus|including|include|also|add)|&|\+)\s+(?:the\s+|my\s+|a\s+)?${NAMES_BUDGET}\b|\b${NAMES_BUDGET}\s+(?:too|also|included|and|plus|with|&|\+)\b`, "i").test(said) && !/\bonly\b/i.test(said)) return "both";
  return "budget";
}

/** The sheet a statement request asks for, fitted to what is recorded by `asOf`. */
export function sheetRequestOf(ask: ExportAsk, asOf: IsoDate): SheetRequest {
  return {
    type: ask.type ?? "account",
    year: ask.year,
    fromMonth: ask.fromMonth ?? 1,
    toMonth: ask.toMonth ?? 12,
    toYear: ask.toYear ?? ask.year,
    fromDate: ask.fromDate,
    toDate: ask.toDate,
    asOf,
    ...(ask.only ? { only: ask.only } : {}),
    ...(ask.wallet ? { wallet: ask.wallet } : {}),
    ...(ask.custom ? { custom: ask.custom } : {}),
  };
}

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A name said as words: "spotify", "globe home wifi", "transaction fees". */
const says = (text: string, name: string): boolean =>
  name.trim().length >= 3 && new RegExp(`(?<![\\w-])${escape(name.trim())}s?(?![\\w-])`, "i").test(text);

/**
 * A name said the short way: "Maya Bank" for "Maya Bank (Personal savings)",
 * "dito" for "Dito Prepaid" when no other name starts with that word
 * (12 October 2026 audit, A16).
 */
const namedIn = (text: string, name: string, all: readonly string[]): boolean => {
  if (says(text, name)) return true;
  const bare = name.replace(/\s*\([^)]*\)\s*$/, "").trim();
  if (bare !== name && says(text, bare) && all.filter((n) => n.replace(/\s*\([^)]*\)\s*$/, "").trim().toLowerCase() === bare.toLowerCase()).length === 1) return true;
  const first = bare.split(/\s+/)[0] ?? "";
  // A word every sentence about money uses never names a kind on its own: "my transactions as pdf" was cut to Transaction Fee (4 November 2026).
  if (first.length < 4 || first === bare || COMMON.test(first)) return false;
  const sharing = all.filter((n) => (n.split(/\s+/)[0] ?? "").toLowerCase() === first.toLowerCase());
  return sharing.length === 1 && says(text, first);
};

/** Words that name a statement, never a part of one: "revenue statement" is not the kind called Revenue. */
const SHEET_WORD = /^(?:account|statement|revenue|income|expense|spending|bills?|subscriptions?|transfers?|savings|borrowed|utang|lent|credit|debts?|loans?|opening)$/i;

/**
 * The part of a statement the words name, as the Show picker on Statements
 * cuts it. The owner, 12 October 2026: "bills only, subscription only or a
 * specific only like specific subscription or bills", and the same for
 * transfers and the rest. Asked in chat, it is the same cut:
 * "subscriptions only statement", "Spotify statement this year", "cash
 * withdrawals in September", "statement of what I owe Maya Credit".
 *
 * A statement named only by its period ("statement for October") stays the
 * account statement. One that names a bill, a kind of spending or income, a
 * lender or a wallet becomes that statement, cut to it. One that names more
 * than any of them can show ("Food in cash only in may", 23 December 2026) is
 * a custom statement of exactly that (`customAsk.ts`).
 */
export function withCut(ask: ExportAsk, transactions: readonly Transaction[], reference: ReferenceLists, debts: readonly Debt[]): ExportAsk {
  // A budget is for the whole month, never for one part of what was spent.
  if ((ask.kind !== "statement" && ask.kind !== "csv") || ask.type === "plans" || ask.part === "budget") return ask;
  const lists: ChoiceLists = { transactions, reference, debts };
  const { pick, everything, aside } = readChoice(ask.said, lists);
  if (ask.kind === "csv") {
    // "Export my food as csv" is that part of the ledger; "export everything" is every sheet of it.
    if (everything || namesNothing(pick)) return ask;
    return { kind: "statement", year: ask.year, fromMonth: 1, toMonth: 12, format: AS_SPREADSHEET.test(ask.said) ? "csv" : "pdf", said: ask.said, ...asStatement(pick, lists), ...(aside ? { aside } : {}) };
  }
  // "Export everything, including my debts": all of it, the debts an example. A PDF is one statement, so that one stays.
  if (everything && ask.type !== "account" && !/\b(?:pdf|statements?)\b/i.test(ask.said)) return { kind: "csv", year: ask.year, said: ask.said };
  const found = onOneSheet(ask, transactions, reference, debts);
  // "All my food as pdf" is all of the food this year, as "my food" is; every year only when that is said.
  const now = found.year === 2000 && !everything && !namesNothing(pick) && !ALL_TIME.test(ask.said) ? { ...found, year: found.toYear ?? found.year, fromMonth: 1, toMonth: 12 } : found;
  const said = aside ? { ...now, aside } : now;
  if (namesNothing(pick)) return /\bcustom(?:i[sz]e[ds]?)?\b/i.test(ask.said) && now.type === "account" ? { ...said, type: "custom", custom: EVERY_ROW } : said;
  // Every fee there was, not only those with a line of their own: the expense sheet has a delivery's fee under Food.
  const have = now.only === "kind:Transaction Fee" ? null : (pickFrom(now.type ?? "account", now, transactions, customContext(reference, debts)) ?? EVERY_ROW);
  return have && samePick(have, pick) ? said : { ...withoutCut(said), ...asStatement(pick, lists) };
}

/** A request with what it was cut to taken off, for another to be put on. */
function withoutCut(ask: ExportAsk): ExportAsk {
  const { type: _type, only: _only, wallet: _wallet, custom: _custom, ...rest } = ask;
  return rest;
}

/** The statement asked for, cut once: the one that holds what was named. */
function onOneSheet(ask: ExportAsk, transactions: readonly Transaction[], reference: ReferenceLists, debts: readonly Debt[]): ExportAsk {
  const text = wordsOf(ask.said);
  const savings = new Set(reference.savings);
  const cash = cashWallet(reference.wallets);
  const type = ask.type ?? "account";

  const cutIn = (sheet: StatementType): string | null => {
    if (!canFilter(sheet)) return null;
    const rows = transactions.filter((t) => belongsIn(t, sheet, savings, { debts }));
    const { labelOf } = filterChoices(sheet, rows, savings, cash, debts);
    const keys = [...labelOf.keys()].filter(Boolean);
    // The shapes of a transfer, before any wallet: "cash withdrawals" is not the Cash wallet.
    if (sheet === "transfers") {
      if (keys.includes("withdrawals") && /\b(?:withdr[ae]w\w*|atm|cash ?out)\b/i.test(text)) return "withdrawals";
      if (keys.includes("out") && /\b(?:sent (?:out|away)|money send|sent to (?:someone|others|people|other people))\b/i.test(text)) return "out";
      if (keys.includes("between") && /\bbetween (?:my|your|our) (?:own )?(?:accounts|wallets)\b/i.test(text)) return "between";
    }
    if (sheet === "bills") {
      const bill = /\bbills?\b/i.test(text);
      const sub = /\bsubscriptions?\b/i.test(text);
      const kindNames = keys.filter((k) => k.startsWith("kind:")).map((k) => k.slice(5));
      const pick = keys.filter((k) => k.startsWith("kind:")).find((k) => namedIn(text, k.slice(5), kindNames) && !SHEET_WORD.test(k.slice(5)));
      if (pick) return pick;
      if (sub && !bill && keys.includes("cat:Subscriptions")) return "cat:Subscriptions";
      if (bill && !sub && keys.includes("cat:Bills")) return "cat:Bills";
      return null;
    }
    const nameOf = (k: string): string =>
      k.startsWith("debt:") ? (debts.find((d) => d.id === k.slice(5))?.name ?? "") : k.slice(k.indexOf(":") + 1);
    const rank = (k: string): number => (k.startsWith("kind:") ? 0 : k.startsWith("debt:") ? 1 : 2);
    const said = keys
      .filter((k) => !k.startsWith("cat:"))
      .filter((k) => !SHEET_WORD.test(nameOf(k)) && namedIn(text, nameOf(k), keys.map(nameOf)))
      .sort((a, b) => nameOf(b).length - nameOf(a).length || rank(a) - rank(b));
    return said[0] ?? null;
  };

  if (type !== "account") {
    const only = cutIn(type);
    return only ? { ...ask, only } : ask;
  }
  // "Cash withdrawals in September": the transfers, cut to that shape, before the Cash wallet is read into it.
  const shape = cutIn("transfers");
  if (shape === "withdrawals" || shape === "out" || shape === "between") return { ...ask, type: "transfers", only: shape };
  /*
   * "Statement for maya": the Maya wallet, named in full, before a debt that
   * only shares its first word ("Maya Credit"). It was made as everything
   * borrowed (4 November 2026). Naming the debt still makes the debt's.
   */
  const accountsNamed = [...reference.wallets, ...reference.savings];
  const walletSaid = [...accountsNamed].sort((a, b) => b.length - a.length).find((w) => namedIn(text, w, accountsNamed));
  const debtSaid = debts.some((d) => says(text, d.name)) || /\b(?:credit|loan|utang|debt|owe|borrow\w*|lent)\b/i.test(text);
  if (walletSaid && !debtSaid) return { ...ask, type: "wallet", wallet: walletSaid };
  // "Spotify statement": the statement that holds what was named.
  for (const sheet of ["bills", "expense", "revenue", "borrowed", "lent", "onbehalf"] as const) {
    const only = cutIn(sheet);
    if (only?.startsWith("kind:") || only?.startsWith("debt:")) return { ...ask, type: sheet, only };
  }
  // "Maya statement": that wallet, with its balance after each row.
  const accounts = [...reference.wallets, ...reference.savings];
  const wallet = [...accounts].sort((a, b) => b.length - a.length).find((w) => namedIn(text, w, accounts));
  return wallet ? { ...ask, type: "wallet", wallet } : ask;
}

/** "3,885 entries: money in ₱2,297,460.93, money out ₱2,284,625.34, balance ₱12,835.59 at the end". */
function holds(sheet: StatementSheet): string {
  if (sheet.lines.length === 0) return "no entries in this period";
  // A level (what is held, what is owed) ends somewhere; a running total is the total above.
  const parts = sheetFigures(sheet)
    .filter((f) => !(f.of === "start" && f.value === 0) && !(f.of === "end" && sheet.type === "plans"))
    .map((f) => `${lower(f.label)} ${formatMoney(f.value)}${f.of === "end" && sheet.broughtForward !== null ? " at the end" : ""}`);
  return `${entriesOf(sheet)}: ${parts.join(", ")}`;
}

const lower = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);
const entriesOf = (sheet: StatementSheet): string => {
  const n = sheet.lines.length;
  return `${n.toLocaleString("en-US")} ${sheet.type === "plans" ? (n === 1 ? "plan" : "plans") : n === 1 ? "entry" : "entries"}`;
};

/** The budget of the months it covers, when it has one to give. */
const budgetOf = (sheet: StatementSheet): SheetBudget | null => (sheet.budget && sheet.budget.months.length > 0 ? sheet.budget : null);

/** "Budgeted ₱15,000.00, spent ₱11,291.37, left ₱3,708.63", or that none was set. */
function budgetWords(budget: SheetBudget): string {
  const figures = budgetFigures(budget);
  const set = figures.some((f) => f.of === "start" && f.value > 0);
  return set ? figures.map((f) => `${lower(f.label)} ${formatMoney(f.value)}`).join(", ") : `no budget was set, and ${formatMoney(figures.find((f) => f.label === "Spent")?.value ?? 0)} was spent`;
}

/** "Wallet statement for Maya"; a cut one says its part: "Bills and subscriptions, Subscriptions only". */
function nameOf(type: StatementType, title: string, subject: string): string {
  if (!subject) return title;
  if (type === "custom") return `${title}: ${subject}`;
  return type === "wallet" || type === "debt" ? `${title} for ${subject}` : `${title}, ${subject}`;
}
const sheetName = (sheet: StatementSheet): string => nameOf(sheet.type, sheet.title, sheet.subject);

/** The period, said to the day, and "(today)" when it ends today. */
function spanOf(sheet: StatementSheet): string {
  return `${sheet.period}${sheet.fitted?.endsToday ? " (today)" : ""}`;
}

/** Which statement, for which days, and as what. */
function offerLine(sheet: StatementSheet, format: "pdf" | "csv", part?: "statement" | "budget"): string {
  const as = format === "csv" ? "a spreadsheet" : "a PDF";
  if (part === "budget" && budgetOf(sheet)) return `Your ${sheet.type === "bills" ? "budget for bills and subscriptions" : "budget"}, ${spanOf(sheet)}, as ${as}.`;
  return `${sheetName(sheet)}, ${spanOf(sheet)}${part === "statement" && budgetOf(sheet) ? ", without the budget" : ""}, as ${as}.`;
}
const startsWords = (sheet: StatementSheet): string => (sheet.fitted?.startsLater ? ` Nothing is recorded before ${formatMedium(sheet.from)}, so it starts there.` : "");

/**
 * The statement offered, in words: which one, the exact days, and what is in
 * it. "Can you be specific?" (the owner, 4 October 2026).
 */
export function statementWords(sheet: StatementSheet, format: "pdf" | "csv" = "pdf", part?: "statement" | "budget"): string {
  const budget = part === "budget" ? budgetOf(sheet) : null;
  return `${offerLine(sheet, format, part)} ${(budget ? budgetWords(budget) : holds(sheet)).replace(/^./, (c) => c.toUpperCase())}.${startsWords(sheet)}`;
}

/** The same over its card, which has the figures in a column under it: only what the card does not say. */
export function statementReply(sheet: StatementSheet, format: "pdf" | "csv" = "pdf", part?: "statement" | "budget"): string {
  const none = part === "budget" && budgetOf(sheet) ? "" : sheet.lines.length === 0 ? " No entries in this period." : "";
  return `${offerLine(sheet, format, part)}${none}${startsWords(sheet)}`;
}

/**
 * What to say when nothing is in it: the same in every account, or in other
 * months. Counted first, so it never sends the owner to another empty one.
 */
export function emptyHint(ask: ExportAsk, asOf: IsoDate, count: (ask: ExportAsk) => number): string {
  if (ask.custom && ask.custom.accounts.length > 0) {
    const n = count({ ...ask, custom: { ...ask.custom, accounts: [] } });
    if (n > 0) return ` Every account together has ${n.toLocaleString("en-US")}: say "all accounts".`;
  }
  const { fromDate: _from, toDate: _to, byDays: _byDays, ...rest } = ask;
  const n = count({ ...rest, year: 2000, fromMonth: 1, toYear: getYear(asOf), toMonth: getMonth(asOf) });
  return n > 0 ? ` There ${n === 1 ? "is 1" : `are ${n.toLocaleString("en-US")}`} in other months: say "all time".` : "";
}

/** Which file it is, for the trail and the chat's own record of the card: "Custom statement: Food from Cash, May 2026, 17 entries". */
export function fileTitle(ask: ExportAsk): string {
  if (ask.kind !== "statement" || !ask.summary) return ask.said;
  const type = ask.type ?? "account";
  return `${ask.part === "budget" ? "Budget" : nameOf(type, STATEMENT_LABEL[type], ask.subject ?? "")}, ${ask.summary.replace(" \u00b7 ", ", ")}`;
}

/** What it ends on, in words: "expense \u20b13,710.00". Empty when it was kept from before figures were. */
export const fileFigures = (ask: ExportAsk): string => (ask.figures ?? []).map((f) => `${lower(f.label)} ${formatMoney(f.value)}`).join(", ");

/** Where Statements opens to show this one; null when it is of days that are not whole months, which that screen does not have. */
export function statementPlace(ask: ExportAsk): StatementPlace | null {
  if (ask.kind !== "statement" || ask.byDays) return null;
  const type = ask.type ?? "account";
  return {
    type,
    ...(ask.wallet ? { wallet: ask.wallet } : {}),
    ...(ask.only ? { only: ask.only } : {}),
    ...(ask.custom && !namesNothing(ask.custom) ? { custom: ask.custom } : {}),
    // Plans with no months said are every month there is a plan in, as the screen opens them.
    ...(type === "plans" && ask.fromMonth === undefined ? {} : { span: { year: ask.year, from: ask.fromMonth ?? 1, toYear: ask.toYear ?? ask.year, to: ask.toMonth ?? 12 } }),
    ...(ask.part ? { part: ask.part } : {}),
  };
}

/** A custom statement with nothing said to go in it yet: a question, not a file. */
export const asksWhatGoesIn = (ask: ExportAsk): boolean => ask.kind === "statement" && ask.type === "custom" && (!ask.custom || namesNothing(ask.custom));

/** The offered statement, with the days it was fitted to kept, so the file made later is the one described. */
export function withSheet(ask: ExportAsk, sheet: StatementSheet): ExportAsk {
  const budget = budgetOf(sheet);
  const alone = ask.part === "budget" && budget !== null;
  const months = budget?.months.length ?? 0;
  const held = alone ? `${months} ${months === 1 ? "month" : "months"}` : `${entriesOf(sheet)}${budget && ask.part !== "statement" ? " and the budget" : ""}`;
  const summary = `${spanOf(sheet)} · ${held}`;
  const fitted = sheet.fitted && (sheet.fitted.startsLater || sheet.fitted.endsToday);
  const { aside: _aside, subject: _subject, parts: _parts, figures: _figures, ...rest } = ask;
  return {
    ...rest,
    ...(ask.byDays || ask.fromDate ? { byDays: true } : {}),
    ...(fitted ? { fromDate: sheet.from, toDate: sheet.to } : {}),
    summary,
    figures: alone && budget ? budgetFigures(budget) : sheetFigures(sheet).filter((f) => !(f.of === "start" && f.value === 0)),
    ...(sheet.subject && !alone ? { subject: sheet.subject } : {}),
    ...(sheet.custom && sheet.lines.length > 1 && sheet.notes[0] ? { parts: sheet.notes[0] } : {}),
  };
}

/**
 * A statement's figures, for a question about it: the period, the totals,
 * each year, and the largest movements each way. The app adds them up; the
 * model says what it thinks of them.
 */
export function statementBrief(sheet: StatementSheet, forTheOwner = false, part?: "statement" | "budget"): string {
  const years = new Map<string, { into: number; out: number; count: number }>();
  for (const l of sheet.lines) {
    const y = l.date.slice(0, 4);
    const at = years.get(y) ?? { into: 0, out: 0, count: 0 };
    at.into += l.moneyIn;
    at.out += l.moneyOut;
    at.count += 1;
    years.set(y, at);
  }
  const top = (pick: (l: StatementSheet["lines"][number]) => number): string =>
    [...sheet.lines]
      .filter((l) => pick(l) > 0)
      .sort((a, b) => pick(b) - pick(a))
      .slice(0, 3)
      .map((l) => `${formatMoney(pick(l))} on ${formatMedium(l.date)}, ${l.description || l.kind} (#${String(l.recordNumber).padStart(4, "0")})`)
      .join("; ");
  const budgeted = part === "statement" ? null : budgetOf(sheet);
  const largestIn = sheet.headings.moneyIn ? top((l) => l.moneyIn) : "";
  const largestOut = sheet.headings.moneyOut ? top((l) => l.moneyOut) : "";
  return [
    `${forTheOwner ? "Your" : "The statement they mean:"} ${forTheOwner ? sheetName(sheet).charAt(0).toLowerCase() + sheetName(sheet).slice(1) : sheetName(sheet)}, ${spanOf(sheet)}.`,
    `${holds(sheet).replace(/^./, (c) => c.toUpperCase())}.`,
    sheet.fitted?.startsLater ? `Nothing is recorded before ${formatMedium(sheet.from)}, so it starts there.` : "",
    years.size > 1
      ? `By year: ${[...years.entries()]
          .map(([y, v]) => `${y}, ${v.count.toLocaleString("en-US")} entries${sheet.headings.moneyIn ? `, ${formatMoney(v.into)} ${sheet.headings.moneyIn.toLowerCase()}` : ""}${sheet.headings.moneyOut ? `, ${formatMoney(v.out)} ${sheet.headings.moneyOut.toLowerCase()}` : ""}`)
          .join("; ")}.`
      : "",
    largestIn ? `Largest ${sheet.headings.moneyIn.toLowerCase()}: ${largestIn}.` : "",
    largestOut ? `Largest ${sheet.headings.moneyOut.toLowerCase()}: ${largestOut}.` : "",
    budgeted ? `${part === "budget" ? "The file is the budget alone" : "The budget is in it too"}: ${budgetWords(budgeted)}.` : "",
    ...(budgeted && budgeted.months.length > 1
      ? budgeted.months.slice(-12).map((m) => `${m.label}: ${m.parts.filter((p) => p.kind === "spending" || p.kind === "bills").map((p) => `${p.label.toLowerCase()} ${formatMoney(p.spent)}${p.budget > 0 ? ` of ${formatMoney(p.budget)}` : ", no budget set"}`).join("; ")}.`)
      : []),
    ...sheet.notes,
  ]
    .filter(Boolean)
    .join("\n");
}

export function readExportAsk(said: string, asOf: IsoDate): ExportAsk | null {
  const ask = readFile(said, asOf);
  const part = ask && (ask.kind === "statement" || ask.kind === "csv") && ask.type !== "plans" ? budgetPart(said) : null;
  if (!ask || !part || part === "both") return ask;
  if (part === "statement") return ask.kind === "statement" ? { ...ask, part } : ask;
  // The budget is on three statements; on its own it is everything's.
  const whole = { kind: "statement" as const, year: ask.year, fromMonth: ask.fromMonth ?? 1, toMonth: ask.toMonth ?? 12, format: AS_SPREADSHEET.test(said) ? ("csv" as const) : ("pdf" as const), said: ask.said };
  return { ...whole, ...(ask.kind === "statement" ? ask : {}), type: ask.type && hasBudget(ask.type) ? ask.type : "account", part };
}

function readFile(said: string, asOf: IsoDate): ExportAsk | null {
  const text = said.trim();
  if (!text || !EXPORTING.test(text)) return null;
  if (asksAboutAFile(text)) return null;
  if (!FILE_WORDS.test(text) && !FILE_OBJECT.test(text)) return null;

  // "Save 500 on food" is an entry, not an export: a figure with a verb of
  // spending beside it is never a request for a file. Without a figure, "a
  // pdf of my gastos" is a file (4 November 2026).
  const figure = /\d/.test(text.replace(/\b20\d{2}\b/g, "").replace(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?\b/gi, ""));
  if (figure && /\b(paid|spent|bought|bayad|gastos|received|natanggap)\b/i.test(text)) return null;
  if (tellsMoneyMoved(text)) return null;

  // "The activity log as pdf": the record of what happened, with whatever filters it names (`activityAsk.ts`).
  const trail = readActivityAsk(text, asOf);
  if (trail?.made) {
    return { kind: "activity", year: yearIn(text) ?? getYear(asOf), ...(trail.from && trail.to ? { fromDate: trail.from, toDate: trail.to } : {}), trail: trailFilterOf(trail), format: trail.file ?? "pdf", said: text };
  }
  if (/\b(?:activity|activities|audit\s*trail|trail|history of (?:changes|edits)|what happened|logs?|changelog)\b/i.test(text) && !/\b(?:statement|expenses?|spending|income|revenue|bills?)\b/i.test(text)) {
    const days = relativeIn(text, asOf) ?? (monthIn(text) !== null ? monthDays(monthIn(text)!, yearIn(text) ?? getYear(asOf)) : null);
    return { kind: "activity", year: yearIn(text) ?? getYear(asOf), ...(days ? { fromDate: days.from, toDate: days.to } : {}), format: "pdf", said: text };
  }

  const month = monthIn(text);
  const type = typeIn(text);
  if (type === "plans") {
    // Its own way of reading months, for plans are ahead. None said: every month something is planned in (`planSheetForAsk`).
    const due = aheadIn(text, asOf);
    const format = AS_SPREADSHEET.test(text) ? "csv" : "pdf";
    return due ? { kind: "statement", type, ...monthsOf(due), format, said: text } : { kind: "statement", type, year: getYear(asOf), format, said: text };
  }
  // A month that has not begun is last year's, as in every answer: a statement is of what is recorded.
  const year = yearIn(text) ?? getYear(asOf) - (month !== null && month > getMonth(asOf) ? 1 : 0);

  if (BACKUP.test(text) && !CSV.test(text)) {
    return { kind: "backup", year, said: text };
  }

  /*
   * A range of months, across years if it says so. "january 2026 to june
   * 2026" made a statement for January alone: the first month named was
   * taken as the whole period (28 September 2026).
   */
  const span = spanIn(text, asOf) ?? partIn(text, asOf);
  if (span && (month !== null || type !== null || /\b20\d{2}\b/.test(text))) {
    const lastOf = (iso: string): string => new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)), 0)).toISOString().slice(0, 10);
    // Up to today counts as whole months, said "so far": the statement runs to the end of this one.
    const wholeMonths = span.from.endsWith("-01") && (span.to === lastOf(span.to) || span.to === asOf);
    return {
      kind: "statement",
      type: type ?? "account",
      year: Number(span.from.slice(0, 4)),
      fromMonth: Number(span.from.slice(5, 7)),
      toMonth: Number(span.to.slice(5, 7)),
      toYear: Number(span.to.slice(0, 4)),
      ...(wholeMonths ? {} : { fromDate: span.from, toDate: span.to > asOf ? asOf : span.to }),
      format: AS_SPREADSHEET.test(text) ? "csv" : "pdf",
      said: text,
    };
  }

  /*
   * "Last month", "this month", "this year", "this week": the period said in
   * words. "Export my expenses last month as pdf" was the whole system as a
   * spreadsheet, and "a pdf of my spending this month" was the year
   * (4 November 2026).
   */
  const relative = month === null ? relativeIn(text, asOf) : null;
  if (relative) {
    const lastOf = (iso: string): string => new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)), 0)).toISOString().slice(0, 10);
    const wholeMonths = relative.from.endsWith("-01") && (relative.to === lastOf(relative.to) || relative.to >= asOf);
    return {
      kind: "statement",
      type: type ?? "account",
      year: Number(relative.from.slice(0, 4)),
      fromMonth: Number(relative.from.slice(5, 7)),
      toMonth: Number(relative.to.slice(5, 7)),
      toYear: Number(relative.to.slice(0, 4)),
      ...(wholeMonths ? {} : { fromDate: relative.from, toDate: relative.to > asOf ? asOf : relative.to }),
      format: AS_SPREADSHEET.test(text) ? "csv" : "pdf",
      said: text,
    };
  }

  // "All my food ever", "since I started": everything on record, whichever statement it is.
  if (month === null && !/\b20\d{2}\b/.test(text) && ALL_TIME.test(text)) {
    return { kind: "statement", type: type ?? "account", year: 2000, fromMonth: 1, toMonth: getMonth(asOf), toYear: getYear(asOf), format: AS_SPREADSHEET.test(text) ? "csv" : "pdf", said: text };
  }

  // A named month or a named sheet makes it a statement for that period.
  if (month !== null || type !== null) {
    const from = month ?? 1;
    const to = month ?? 12;
    return {
      kind: "statement",
      type: type ?? "account",
      year,
      fromMonth: from,
      toMonth: to,
      format: AS_SPREADSHEET.test(text) ? "csv" : "pdf",
      said: text,
    };
  }

  /*
   * A PDF said, and nothing else: the account statement, this year so far,
   * or every entry when it says all. "Send me my transactions as pdf" was
   * the whole system as a spreadsheet (4 November 2026).
   */
  if (/\bpdf\b/i.test(text) && !AS_SPREADSHEET.test(text)) {
    return EVERYTHING.test(text)
      ? { kind: "statement", type: "account", year: 2000, fromMonth: 1, toMonth: getMonth(asOf), toYear: getYear(asOf), format: "pdf", said: text }
      : { kind: "statement", type: "account", year, fromMonth: 1, toMonth: 12, format: "pdf", said: text };
  }

  if (CSV.test(text) || EVERYTHING.test(text)) return { kind: "csv", year, said: text };

  // "Export my data", with nothing else said: the spreadsheet, because it is
  // the one a person can open and read.
  return { kind: "csv", year, said: text };
}

/** "Last month", "the last three months", "this year", "last week", "q2", "yesterday", "since monday": the days, or null. */
function relativeIn(said: string, asOf: IsoDate): { readonly from: IsoDate; readonly to: IsoDate } | null {
  const text = plainPeriod(said);
  const named =
    /\b(?:this|last|previous)\s+(?:weekend|week|month|quarter|year)\b|\b(?:last|past|previous|recent)\s+\d{1,3}\s+(?:days?|weeks?|months?|years?)\b|\bq[1-4]\b|\b(?:past\s+week|today|yesterday|ytd|so far this year)\b|\b(?:sun|mon|tues|wednes|thurs|fri|satur)day\b|\b(?:days?|weeks?)\s+ago\b|\bthe\s+\d{1,2}(?:st|nd|rd|th)\b/i;
  if (!named.test(text)) return null;
  const w = windowOf(text, asOf);
  return w.from < "1000" ? null : { from: w.from, to: w.to };
}

/** Days as a request holds them: as months when they are whole ones, and the days themselves when not. */
function monthsOf(span: { readonly from: IsoDate; readonly to: IsoDate }): Pick<ExportAsk, "year" | "fromMonth" | "toMonth" | "toYear" | "fromDate" | "toDate"> {
  const [y, m] = [Number(span.to.slice(0, 4)), Number(span.to.slice(5, 7))];
  const whole = span.from.endsWith("-01") && span.to === monthDays(m, y).to;
  return { year: Number(span.from.slice(0, 4)), fromMonth: Number(span.from.slice(5, 7)), toMonth: m, toYear: y, ...(whole ? {} : { fromDate: span.from, toDate: span.to }) };
}

/** A named month's first and last day. */
function monthDays(month: number, year: number): { readonly from: IsoDate; readonly to: IsoDate } {
  const mm = String(month).padStart(2, "0");
  return { from: `${year}-${mm}-01`, to: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10) };
}

/** A file named, or one of the ways of asking for one that says nothing else. */
const FILE_SAID = /\b(?:pdfs?|pa-?pdf|csv|spread\s?sheets?|excel|xlsx?|google\s+sheets?|export|download|print|file|document|statement|(?:a|the)\s+copy|save\s+(?:it|that|this|them|those))\b/i;
/** Everything that may stand around it and still name nothing: "can I have it in excel please". */
const FILE_FILLER =
  /\b(?:ok(?:ay)?|yes|yeah|yep|sure|pls|plz|please|po|can|could|would|will|may|you|i|i'd|we|me|us|it|that|this|them|those|these|one|now|then|and|also|too|again|make|turn|convert|export(?:ed)?|save|download|print(?:ed|able)?|send|give|put|get|have|want|need|wanna|like|to|as|in|into|on|for|of|from|a|an|the|my|its|files?|version|copy|format|form|document|instead|rather|so|just|only|let|let's|same|thing|above|here|na|naman|lang|nga|ng|yan|iyan|ito|yung|pa|pa-?pdf|pdfs?|csv|spread\s?sheets?|excel|xlsx?|google|sheets?|statement|what|about|how)\b/gi;

/**
 * "pdf", "I want pdf", "can I have it in excel", "export that", "save it as
 * csv", "pa-pdf": a file of something already said, naming nothing itself.
 *
 * By what is left once the asking is taken out, never by one order of words:
 * "I want pdf" and "can I have it as a spreadsheet" were not in the list of
 * orders this knew, and were offered the year's statement and safe to spend
 * (owner's phone, 22 December 2026).
 */
export const asksForFileOnly = (said: string): boolean =>
  said.trim().split(/\s+/).length <= 10 && FILE_SAID.test(said) && said.replace(/[^\w'\s-]/g, " ").replace(FILE_FILLER, " ").replace(/-/g, " ").trim() === "";

/** The same file in the format those words name, or null when they name no other. */
export function inFormat(ask: ExportAsk, said: string): ExportAsk | null {
  if (!asksForFileOnly(said)) return null;
  const was = ask.format ?? "pdf";
  const format = AS_SPREADSHEET.test(said) ? "csv" : /\bpdfs?\b/i.test(said) ? "pdf" : was;
  return format === was ? null : { ...ask, format };
}

/**
 * A file of the answer just given. "Can you give me a break down of expenses
 * ... last month", then "pdf", was offered the whole system as a spreadsheet;
 * so was "show me revenue last month", then "export that" (4 November 2026).
 * The question before is the subject and the period; this message only says
 * it should be a file, and which kind.
 */
export function fileOfAnswer(said: string, previous: string | undefined, asOf: IsoDate): ExportAsk | null {
  const text = said.trim();
  if (!previous || !asksForFileOnly(text)) return null;
  const format = AS_SPREADSHEET.test(text) ? "csv" : "pdf";
  const ask = readExportAsk(`${previous.replace(/[?.!]+\s*$/, "")} as ${format}`, asOf);
  return ask?.kind === "statement" ? { ...ask, format, said: `${previous} (${text})` } : null;
}

const WHAT_ABOUT = /^\s*(?:(?:and|or|so|ok(?:ay)?)[\s,]+)*(?:(?:what|how)\s+about|paano(?:\s+(?:naman|kung))?)\s+(?:if\s+)?/i;
const ASKS_FOR_IT = new RegExp(String.raw`${WHAT_ABOUT.source}|^\s*(?:(?:and|or|so|ok(?:ay)?|pls|please)[\s,]+)*(?:(?:can|could|will|would)\s+(?:you|i|we)|pwede|puwede|and|or)\b`, "i");

/** "Open budget" is a screen, not a file of the budget. */
const ELSEWHERE = /^\s*(?:(?:please|pls|ok(?:ay)?|now|then)[\s,]+)*(?:open|go\s+(?:back\s+)?to|take\s+me|bring\s+me|switch\s+to|back\s+to|punta(?:\s+sa)?)\b/i;
/** Nothing but when: "june?", "last month?". */
const ONLY_WHEN = (text: string): boolean =>
  text.replace(new RegExp(PERIOD_WORDS.source, "gi"), " ").replace(/\b(?:in|for|from|to|the|of|and|only|just|instead|lang)\b/gi, " ").trim() === "";

/** Words that say a file already made is to be made again another way: "only food", "for june too", "as a spreadsheet". */
export const changesAFile = (said: string): boolean =>
  /\b(?:only|just|instead|too|also|add|include|without|except|exclude|remove|take\s+out|leave\s+out|same|again|version|statement|pdf|csv|excel|spread\s?sheet|make\s+it|change\s+it|lang)\b|^\s*(?:and|now|then|for|from|with|or|(?:what|how)\s+about)\b/i.test(said);

/** "It", "that one", "the same", "too": the file already there, and not another. */
const THE_SAME_ONE = /\b(?:only|just|instead|too|also|add|include|without|except|exclude|remove|same|again|version|it|this|that|these|those|lang|din|rin)\b/i;

/**
 * Why a short reply cannot change the plans' statement, or null. "Only food"
 * under it asked how much the food was.
 */
export function cannotCut(ask: ExportAsk, said: string, lists: ChoiceLists): string | null {
  if (ask.kind !== "statement" || ask.type !== "plans" || !changesAFile(said) || !amendPick(EVERY_ROW, said, lists)?.named) return null;
  return `The plans' statement holds every plan due in its months, so it is not cut by kind or account. Its months can change: say "next month" or "for january".`;
}

/** Days that have not come, which only plans have: "next month", "the coming 2 weeks", "tomorrow". */
const AHEAD_WORDS = /\b(?:next|coming|following|susunod\s+na)\s+(?:[a-z\d]+\s+)?(?:days?|weeks?|weekend|months?|years?|linggo|buwan|taon)\b|\b(?:tomorrow|bukas)\b/gi;

const NO_LISTS: ChoiceLists = { transactions: [], reference: { wallets: [], savings: [], bills: [], subscriptions: [], revenueCategories: [], spendingTypes: [] }, debts: [] };

/**
 * A short reply to a statement's card: "as a spreadsheet", "only june", "from
 * cash", "without food", "add transport". The same statement with that part
 * changed and the rest as it was; null when any word is about something else.
 * "As a spreadsheet" under July's statement offered the whole system instead,
 * and "only food" asked how much it was (23 December 2026).
 */
export function amendFile(ask: ExportAsk, said: string, asOf: IsoDate, lists: ChoiceLists = NO_LISTS): ExportAsk | null {
  // "What about june?", "can you make it only food?" ask for the change; any other question is a question.
  const text = said.trim().replace(/[\s.!?]+$/, "").replace(WHAT_ABOUT, "");
  const asked = /\?\s*$/.test(said) && !ASKS_FOR_IT.test(said) && !ONLY_WHEN(text);
  if (ask.kind !== "statement" || !text || asked || ELSEWHERE.test(text) || /\n/.test(text) || text.split(/\s+/).length > 14) return null;
  const now = ask.format ?? "pdf";
  const format = AS_SPREADSHEET.test(text) ? "csv" : /\bpa?-?pdf\b/i.test(text) ? "pdf" : now;
  const type = ask.type ?? "account";
  const part = type === "plans" ? null : (budgetPart(text) ?? (ask.part === "budget" && new RegExp(ENTRIES_TOO.source, "i").test(text) ? "both" : null));
  // The days a card was fitted to belong to what it held. Another choice, or other months, are fitted again.
  const { fromDate, toDate, byDays, summary: _summary, subject: _subject, parts: _parts, figures: _figures, part: had, ...kept } = ask;
  const days = byDays && fromDate && toDate ? { fromDate, toDate, byDays } : {};
  if (!part && asksForFileOnly(text)) return format === now ? null : { ...kept, ...(had ? { part: had } : {}), ...days, format };
  const rest = part ? text.replace(ABOUT_BUDGET, " ") : text;
  const have = ask.custom ?? pickFrom(type, ask, lists.transactions, customContext(lists.reference, lists.debts)) ?? EVERY_ROW;
  // "Next month" is a period for plans alone: an entry is never dated ahead of a statement.
  const plain = type === "plans" ? rest.replace(AHEAD_WORDS, "january") : rest;
  const change = amendPick(have, plain, lists);
  // The plans are not entries: only their months can change.
  if (!change || (type === "plans" && change.named)) return null;

  const period = new RegExp(PERIOD_WORDS.source, "i").test(plain) || ALL_TIME.test(rest) ? readFile(`${type === "plans" ? "plans" : "account"} statement ${rest} as ${format}`, asOf) : null;
  if (!period && !change.named && !part && format === now) return null;
  // "Print my july statement" under the gifts: a statement and its months, and nothing of this one, is another statement.
  const cut = type !== "account" && type !== "plans";
  if (cut && period && !change.named && !part && /\bstatements?\b/i.test(text) && !THE_SAME_ONE.test(text.replace(new RegExp(PERIOD_WORDS.source, "gi"), " "))) return null;
  // Each reply is kept beside the first words; a long run of them keeps the first and the last.
  const chain = `${ask.said} (${text})`;
  const base: ExportAsk = { ...kept, format, said: chain.length <= 240 ? chain : `${ask.said.slice(0, 120).trim()} (${text})` };
  const chosen = change.named ? { ...withoutCut(base), ...asStatement(change.pick, lists) } : base;
  // "Only food" under the budget is asking for the food, which a budget alone does not show.
  const holds = part ?? (had === "budget" && change.named ? undefined : had);
  // A budget belongs to the whole month: asked for beside one kind, it is everything's.
  const made: ExportAsk = holds === "budget" ? { ...chosen, ...(chosen.type && hasBudget(chosen.type) ? {} : { type: "account" }), part: holds } : holds === "statement" ? { ...chosen, part: holds } : chosen;
  if (!period) return { ...made, ...days };
  const months = { year: period.year, fromMonth: period.fromMonth ?? 1, toMonth: period.toMonth ?? 12, toYear: period.toYear ?? period.year };
  if (period.fromDate && period.toDate) return { ...made, ...months, fromDate: period.fromDate, toDate: period.toDate };
  // "June too" beside May is both. Beside the whole year, which has June, it is one of June as well.
  // "And for august" is the same one for August; "and august", "august too" are both.
  const instead = /^\s*(?:(?:and|ok(?:ay)?|now|then|so)\s+)+for\b/i.test(text) && !/\b(?:too|also|as\s+well|both|rin|din)\b/i.test(text);
  if (!change.adds || change.named || byDays || instead) return { ...made, ...months };
  const at = (y: number, m: number): number => y * 12 + m - 1;
  const from = at(ask.year, ask.fromMonth ?? 1);
  const to = at(ask.toYear ?? ask.year, ask.toMonth ?? 12);
  const first = Math.min(from, at(months.year, months.fromMonth));
  const last = Math.max(to, at(months.toYear, months.toMonth));
  if (first === from && last === to) return { ...made, ...months };
  return { ...made, year: Math.floor(first / 12), fromMonth: (first % 12) + 1, toYear: Math.floor(last / 12), toMonth: (last % 12) + 1 };
}

function yearIn(text: string): number | null {
  const match = /\b(20\d{2})\b/.exec(text);
  return match ? Number(match[1]) : null;
}

function typeIn(text: string): StatementType | null {
  const lower = text.toLowerCase();
  for (const [word, type] of Object.entries(STATEMENTS)) {
    // "statement" on its own means the account sheet; a named kind wins.
    // "expenses", "transfers", "savings": the plural is the same sheet (4 November 2026).
    if (word !== "statement" && new RegExp(`\\b${word}(?:e?s)?\\b`, "i").test(lower)) return type;
  }
  return /\bstatement\b/i.test(lower) ? "account" : null;
}

/** What the file will be, in one sentence, for the reply. */
export function exportWords(ask: ExportAsk, asOf: IsoDate): string {
  if (ask.kind === "backup") {
    return "A backup of everything: every entry, the bin, the budgets, the settings and the record of what happened. It restores this system exactly as it is now.";
  }
  if (ask.kind === "csv") {
    return "The whole system as a spreadsheet: every entry, the bin, the budgets and the lists, each on its own sheet.";
  }
  if (ask.kind === "activity") {
    return `The activity trail${ask.fromDate && ask.toDate ? `, ${describeRange({ start: ask.fromDate, end: ask.toDate })}` : ", every change kept"}, as a PDF: each change with when, who and the amount, the same file the Activity screen saves.`;
  }

  const SHEET: Partial<Record<StatementType, string>> = {
    revenue: "what came in",
    expense: "what went out",
    bills: "every bill and subscription paid",
    transfers: "every transfer, with what each cost",
    savings: "everything touching a savings account",
    debt: "every debt movement, with a running balance",
    custom: "exactly what was chosen",
    borrowed: "every loan and credit line you owe, with the total owed",
    credit: "the credit lines, with the total owed",
    lent: "money you lent, with what is still owed to you",
    plans: "every plan due in it, what is paid and what is still to pay",
  };
  const sheet = SHEET[ask.type ?? "account"] ?? "every entry in the period, with the balance after each";

  if (ask.fromDate && ask.toDate) {
    return `A statement for ${describeRange({ start: ask.fromDate, end: ask.toDate })}: ${sheet}, as ${ask.format === "csv" ? "a spreadsheet" : "a PDF"}.`;
  }

  const toYear = ask.toYear ?? ask.year;
  const whole = ask.fromMonth === 1 && ask.toMonth === 12 && toYear === ask.year;
  const period =
    ask.fromMonth === ask.toMonth && ask.fromMonth !== undefined && toYear === ask.year
      ? `${monthName(ask.fromMonth)} ${ask.year}`
      : whole || ask.fromMonth === undefined || ask.toMonth === undefined
        ? `${ask.year}`
        : `${monthName(ask.fromMonth)} ${ask.year} to ${monthName(ask.toMonth)} ${toYear}`;

  const now = getYear(asOf) === toYear && (ask.toMonth ?? 12) === getMonth(asOf) ? ", so far" : "";

  return `A statement for ${period}${now}: ${sheet}, as ${ask.format === "csv" ? "a spreadsheet" : "a PDF"}.`;
}
