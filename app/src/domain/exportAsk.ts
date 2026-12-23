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
import { formatMoney } from "./money";
import type { SheetRequest, StatementSheet } from "./statementSheet";
import { spanIn } from "./periodIn";
import type { Debt } from "./debt";
import { canFilter, filterChoices } from "./statementFilter";
import { belongsIn, type StatementType } from "./statements";
import { WHOLE_TRAIL, type TrailDetail, type TrailFilter } from "./trailFilter";
import type { IsoDate, ReferenceLists, Transaction } from "./types";
import { cashWallet } from "./withdrawal";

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

/** A month named in the sentence, as 1 to 12. */
function monthIn(text: string): number | null {
  const lower = text.toLowerCase();
  for (const [i, name] of MONTHS.entries()) {
    // "Maya" and "Maya Bank" are accounts, not May (12 October 2026 audit, A16).
    const word = name === "may" ? "\\bmay\\b(?!\\s*bank)(?!\\s+(?:i|you|we|be|have)\\b)" : `\\b${name.slice(0, 3)}[a-z]*\\b`;
    if (new RegExp(word, "i").test(lower)) return i + 1;
  }
  return null;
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
  if (first.length < 4 || first === bare || /^(?:transactions?|money|payments?|online|other|random|bank|interest)$/i.test(first)) return false;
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
 * lender or a wallet becomes that statement, cut to it.
 */
export function withCut(ask: ExportAsk, transactions: readonly Transaction[], reference: ReferenceLists, debts: readonly Debt[]): ExportAsk {
  if (ask.kind !== "statement") return ask;
  const text = ask.said;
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
  const n = sheet.lines.length;
  if (n === 0) return "no entries in this period";
  const lower = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);
  const parts = [
    ...(sheet.broughtForward ? [`brought forward ${formatMoney(sheet.broughtForward)}`] : []),
    ...(sheet.headings.moneyIn ? [`${lower(sheet.headings.moneyIn)} ${formatMoney(sheet.totalIn)}`] : []),
    ...(sheet.headings.moneyOut ? [`${lower(sheet.headings.moneyOut)} ${formatMoney(sheet.totalOut)}`] : []),
    // A level (what is held, what is owed) ends somewhere; a running total is the total above.
    ...(sheet.broughtForward !== null ? [`${lower(sheet.headings.balance)} ${formatMoney(sheet.closing)} at the end`] : []),
  ];
  return `${n.toLocaleString("en-US")} ${n === 1 ? "entry" : "entries"}: ${parts.join(", ")}`;
}

/** "Wallet statement for Maya"; a cut one says its part: "Bills and subscriptions, Subscriptions only". */
function sheetName(sheet: StatementSheet): string {
  if (!sheet.subject) return sheet.title;
  return sheet.type === "wallet" || sheet.type === "debt" ? `${sheet.title} for ${sheet.subject}` : `${sheet.title}, ${sheet.subject}`;
}

/** The period, said to the day, and "(today)" when it ends today. */
function spanOf(sheet: StatementSheet): string {
  return `${sheet.period}${sheet.fitted?.endsToday ? " (today)" : ""}`;
}

/**
 * The reply when a statement is offered: which one, the exact days, and what
 * is in it. "Can you be specific?" (the owner, 4 October 2026).
 */
export function statementWords(sheet: StatementSheet, format: "pdf" | "csv" = "pdf"): string {
  const name = sheetName(sheet);
  const starts = sheet.fitted?.startsLater ? ` Nothing is recorded before ${formatMedium(sheet.from)}, so it starts there.` : "";
  return `${name}, ${spanOf(sheet)}, as ${format === "csv" ? "a spreadsheet" : "a PDF"}. ${holds(sheet).replace(/^./, (c) => c.toUpperCase())}.${starts}`;
}

/** The offered statement, with the days it was fitted to kept, so the file made later is the one described. */
export function withSheet(ask: ExportAsk, sheet: StatementSheet): ExportAsk {
  const n = sheet.lines.length;
  const summary = `${spanOf(sheet)} · ${n.toLocaleString("en-US")} ${n === 1 ? "entry" : "entries"}`;
  const fitted = sheet.fitted && (sheet.fitted.startsLater || sheet.fitted.endsToday);
  return { ...ask, ...(fitted ? { fromDate: sheet.from, toDate: sheet.to } : {}), summary };
}

/**
 * A statement's figures, for a question about it: the period, the totals,
 * each year, and the largest movements each way. The app adds them up; the
 * model says what it thinks of them.
 */
export function statementBrief(sheet: StatementSheet, forTheOwner = false): string {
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
    ...sheet.notes,
  ]
    .filter(Boolean)
    .join("\n");
}

export function readExportAsk(said: string, asOf: IsoDate): ExportAsk | null {
  const text = said.trim();
  if (!text || !EXPORTING.test(text)) return null;
  if (asksAboutAFile(text)) return null;
  if (!FILE_WORDS.test(text) && !FILE_OBJECT.test(text)) return null;

  // "Save 500 on food" is an entry, not an export: a figure with a verb of
  // spending beside it is never a request for a file. Without a figure, "a
  // pdf of my gastos" is a file (4 November 2026).
  const figure = /\d/.test(text.replace(/\b20\d{2}\b/g, "").replace(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?\b/gi, ""));
  if (figure && /\b(paid|spent|bought|bayad|gastos|received|natanggap)\b/i.test(text)) return null;

  // "The activity log as pdf": the record of what happened, with whatever filters it names (`activityAsk.ts`).
  const trail = readActivityAsk(text, asOf);
  if (trail?.made) {
    return { kind: "activity", year: yearIn(text) ?? getYear(asOf), ...(trail.from && trail.to ? { fromDate: trail.from, toDate: trail.to } : {}), trail: trailFilterOf(trail), format: trail.file ?? "pdf", said: text };
  }
  if (/\b(?:activity|activities|audit\s*trail|trail|history of (?:changes|edits)|what happened|logs?|changelog)\b/i.test(text) && !/\b(?:statement|expenses?|spending|income|revenue|bills?)\b/i.test(text)) {
    const days = relativeIn(text, asOf) ?? (monthIn(text) !== null ? monthDays(monthIn(text)!, yearIn(text) ?? getYear(asOf)) : null);
    return { kind: "activity", year: yearIn(text) ?? getYear(asOf), ...(days ? { fromDate: days.from, toDate: days.to } : {}), format: "pdf", said: text };
  }

  const year = yearIn(text) ?? getYear(asOf);
  const month = monthIn(text);
  const type = typeIn(text);

  if (BACKUP.test(text) && !CSV.test(text)) {
    return { kind: "backup", year, said: text };
  }

  /*
   * A range of months, across years if it says so. "january 2026 to june
   * 2026" made a statement for January alone: the first month named was
   * taken as the whole period (28 September 2026).
   */
  const span = spanIn(text, asOf);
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

  // The plans with no period said: every month something is planned in (`planSheetForAsk`).
  if (type === "plans" && month === null) return { kind: "statement", type, year, format: AS_SPREADSHEET.test(text) ? "csv" : "pdf", said: text };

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

/** "Last month", "this month", "this year", "last year", "this week", "last week", "today", "yesterday": the days, or null. */
function relativeIn(text: string, asOf: IsoDate): { readonly from: IsoDate; readonly to: IsoDate } | null {
  if (!/\b(?:this|last|past|previous|nakaraang|ngayong)\s+(?:week|month|year|linggo|buwan|taon)\b|\b(?:today|yesterday|ytd|so far this year)\b/i.test(text)) return null;
  const w = windowOf(
    text
      .replace(/\bnakaraang\s+buwan\b/gi, "last month")
      .replace(/\bngayong\s+buwan\b/gi, "this month")
      .replace(/\bnakaraang\s+taon\b/gi, "last year")
      .replace(/\bngayong\s+taon\b/gi, "this year"),
    asOf,
  );
  return w.from < "1000" ? null : { from: w.from, to: w.to };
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

const KIND_WORDS: Partial<Record<StatementType, string>> = { account: "account", revenue: "revenue", expense: "expense", bills: "bills", transfers: "transfers", savings: "savings", debt: "debt" };

/**
 * A short reply to a statement's card: "as a spreadsheet", "only june",
 * "expenses only". The same statement with that part changed; null when any
 * word is about something else. "As a spreadsheet" under July's statement
 * offered the whole system instead (23 December 2026 sweep).
 */
export function amendFile(ask: ExportAsk, said: string, asOf: IsoDate): ExportAsk | null {
  const text = said.trim().replace(/[\s.!]+$/, "");
  if (ask.kind !== "statement" || !text || /\?$|\n/.test(text) || text.split(/\s+/).length > 9) return null;
  const now = ask.format ?? "pdf";
  if (asksForFileOnly(text)) {
    const format = AS_SPREADSHEET.test(text) ? "csv" : "pdf";
    return format === now ? null : { ...ask, format };
  }
  const plain = ` ${text.toLowerCase().replace(/[^a-z0-9\s-]/g, " ")} `;
  const month = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
  const when = new RegExp(`\\b(?:${month}|(?:this|last|past|previous|the\\s+whole|whole)\\s+(?:\\d{1,2}\\s+)?(?:months?|years?|weeks?)|20\\d{2}|\\d{1,2}|to|until|till|and|through|-)\\b`, "g");
  const rest = plain.replace(when, " ").replace(/\b(?:ok(?:ay)?|no|only|just|make|it|that|the|for|in|from|of|be|should|instead|please|pls|po|lang|change|statement|not|actually|with|show|then|but|a|as)\b/g, " ").replace(/-/g, " ").trim();
  const type = rest ? typeIn(rest) : null;
  if (rest && (!type || rest.replace(/s$/, "").split(/\s+/).length > 1 || !KIND_WORDS[type])) return null;
  if (!rest && !new RegExp(when.source).test(plain)) return null;
  const said1 = new RegExp(`\\b(?:${month}|month|months|year|week|weeks|20\\d{2})\\b`).test(plain);
  if (!said1) return type && type !== ask.type ? { ...ask, type } : null;
  const read = readExportAsk(`${KIND_WORDS[type ?? ask.type ?? "account"] ?? "account"} statement ${text} as ${now === "csv" ? "csv" : "pdf"}`, asOf);
  if (read?.kind !== "statement") return null;
  return { ...read, type: type ?? ask.type ?? read.type ?? "account", format: now, ...(ask.only && !type ? { only: ask.only } : {}), ...(ask.wallet ? { wallet: ask.wallet } : {}) };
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
