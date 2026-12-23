/**
 * Statements: spec rule 5.10, ported from VBA Module5.
 *
 * Views over the same ledger. Four are the Excel's; the rest are new. The
 * Debt statement came first and is the most useful of them: a running
 * outstanding column is the only way to see how a balance actually moved.
 *
 * ── The ones added on 26 September 2026 ────────────────────────────────────
 *
 * The owner asked for "more option in the statement like credit or loan, all
 * borrowed". So a statement can now be one wallet, the bills and
 * subscriptions, the transfers, everything borrowed, only the credit lines,
 * everything lent, or what was handled on someone's behalf. Each is a filter
 * here and a running column in `statementSheet.ts`.
 *
 * ── Income and spending mean what they mean everywhere else ──────────────
 *
 * The revenue and expense sheets used their own filters, and both disagreed
 * with the rest of the app. The revenue sheet listed opening balances as
 * income (rule Y1 says they are not). The expense sheet listed a transfer
 * between two of the owner's own wallets at its whole amount when only its
 * fee is a cost, so a PHP 15.00 fee on a PHP 9,000.00 withdrawal was PHP
 * 9,015.00 of "expense". They now use `incomeOf` and `costOf`, the one
 * definition each, so a sheet's total is the total every other screen shows.
 */

import { budgetCsvRows, type SheetBudget } from "./statementBudget";
import type { Centavos } from "./money";
import { csvCell, csvPesos } from "./csvCell";
import { firstOfMonth, lastOfMonth } from "./dates";
import { owedChange, type Debt } from "./debt";
import { costOf, incomeOf } from "./totals";
import { walletDelta } from "./balances";
import type { IsoDate, ReferenceLists, Transaction } from "./types";
import { canFilter, matchesFilter } from "./statementFilter";
import { customContext, customHeadings, customReader, customRows, EVERYTHING, startsFrom, type CustomHeadings, type CustomPick } from "./customStatement";
import { spreadCovered, wholeRows } from "./covers";
import { cashWallet } from "./withdrawal";

export type StatementType =
  | "account"
  /** What the owner chooses, from the accounts and debts they choose (`customStatement.ts`). */
  | "custom"
  | "wallet"
  | "revenue"
  | "expense"
  | "bills"
  | "transfers"
  | "savings"
  | "debt"
  | "borrowed"
  | "credit"
  | "lent"
  | "onbehalf"
  /** The Planner's plans: not entries, laid out as a statement (`planSheet.ts`). */
  | "plans";

/** In the order a picker offers them: money first, then what is owed. */
export const STATEMENT_TYPES: readonly StatementType[] = [
  "account",
  "custom",
  "wallet",
  "revenue",
  "expense",
  "bills",
  "transfers",
  "savings",
  "debt",
  "borrowed",
  "credit",
  "lent",
  "onbehalf",
  "plans",
];

export const STATEMENT_LABEL: Record<StatementType, string> = {
  account: "Account statement",
  custom: "Custom statement",
  wallet: "Wallet statement",
  revenue: "Revenue sheet",
  expense: "Expense sheet",
  bills: "Bills and subscriptions",
  transfers: "Transfers",
  savings: "Savings sheet",
  debt: "Debt statement",
  borrowed: "Everything borrowed",
  credit: "Credit cards and lines",
  lent: "Everything lent",
  onbehalf: "On behalf",
  plans: "Plans",
};

export const STATEMENT_HINT: Record<StatementType, string> = {
  account: "Everything in the period, with what you held after each row",
  custom: "Only what you choose: what goes in, and from which accounts",
  wallet: "One wallet, with its balance after each row",
  revenue: "Income only: not opening balances, not borrowing",
  expense: "What counts as spending, including transfer fees and debt interest",
  bills: "Every bill and subscription paid",
  transfers: "Money moved between wallets or sent out, with what each cost",
  savings: "Anything touching a savings account, with what savings held",
  debt: "One debt, with what is owed after each row",
  borrowed: "Every loan and credit line you owe, with the total owed",
  credit: "Credit cards and credit lines only, with the total owed",
  lent: "Money you lent, with what is still owed to you",
  onbehalf: "Money paid or held for someone else",
  plans: "What you planned, what is paid and what is still to pay, by the day it is due",
};

/** A statement that follows one wallet or one debt needs it named. */
export const needsWallet = (type: StatementType): boolean => type === "wallet";
export const needsDebt = (type: StatementType): boolean => type === "debt";

/** Which debts a debt statement covers. Absent `form` is a credit line: rows written before forms existed. */
export function debtInScope(debt: Debt, type: StatementType): boolean {
  const form = debt.form ?? "credit-line";
  switch (type) {
    case "borrowed":
      return debt.kind === "payable" && form !== "pass-through";
    case "credit":
      return debt.kind === "payable" && form === "credit-line";
    case "lent":
      return debt.kind === "receivable" && form !== "pass-through";
    case "onbehalf":
      return form === "pass-through";
    default:
      return false;
  }
}

export interface StatementScope {
  /** Wallet statements: the wallet. */
  readonly wallet?: string | undefined;
  /** The debts the settings hold, for the statements that cover several. */
  readonly debts?: readonly Debt[] | undefined;
  /** Part of the statement only: "cat:Bills", "kind:Spotify" (`statementFilter.ts`). */
  readonly only?: string | undefined;
  /** Custom statements: what was chosen (`customStatement.ts`). */
  readonly custom?: CustomPick | undefined;
}

/**
 * Whether a row belongs in a statement.
 *
 * The expense filter is the interesting one: it is what `costOf` counts, so
 * transfer fees and debt interest are in and repaid principal, which is
 * balance-sheet movement rather than cost, is not.
 */
export function belongsIn(
  t: Transaction,
  type: StatementType,
  savingsWallets: ReadonlySet<string>,
  scope: StatementScope = {},
): boolean {
  switch (type) {
    case "account":
      return true;

    case "wallet":
      return !!scope.wallet && (t.fromWallet === scope.wallet || t.toWallet === scope.wallet);

    case "revenue":
      // Retained on someone's behalf is income, and is on this statement.
      return incomeOf(t) > 0;

    case "expense":
      // Written off on someone's behalf is spending, and is on this statement.
      return costOf(t) > 0;

    case "bills":
      return t.type === "Spending" && (t.category === "Bills" || t.category === "Subscriptions");

    case "transfers":
      return t.type === "Transfer" && t.category !== "Opening";

    case "savings":
      return savingsWallets.has(t.fromWallet) || savingsWallets.has(t.toWallet);

    case "debt":
      return t.debtId !== undefined;

    case "borrowed":
    case "credit":
    case "lent":
    case "onbehalf": {
      if (t.debtId === undefined) return false;
      const debt = scope.debts?.find((d) => d.id === t.debtId);
      return !!debt && debtInScope(debt, type);
    }

    // Plans are not entries: their sheet is built from the Planner (`planSheet.ts`). A custom statement chooses row by row (`customReader`).
    case "plans":
    case "custom":
      return false;
  }
}

export interface StatementRow {
  readonly transaction: Transaction;
  /** Running outstanding, on the debt statement; the running column of a custom one. */
  readonly runningBalance?: Centavos | undefined;
  /** What a custom statement counts of the row, which can be only its fee. */
  readonly counted?: { readonly in: Centavos; readonly out: Centavos } | undefined;
}

export interface Statement {
  readonly type: StatementType;
  readonly rows: readonly StatementRow[];
  readonly from: IsoDate;
  readonly to: IsoDate;
  readonly totalIn: Centavos;
  readonly totalOut: Centavos;
  readonly net: Centavos;
  /** What the columns of a custom statement are called, for its spreadsheet. */
  readonly headings?: CustomHeadings | undefined;
}

/**
 * Build a statement for a month range.
 *
 * `fromMonth` and `toMonth` are 1-12 and inclusive, matching the Excel's
 * two dropdowns rather than a free date picker.
 */
export function buildStatement(
  transactions: readonly Transaction[],
  type: StatementType,
  year: number,
  fromMonth: number,
  toMonth: number,
  reference: ReferenceLists,
  debtId?: string,
  scope: StatementScope = {},
): Statement {
  const lo = Math.min(fromMonth, toMonth);
  const hi = Math.max(fromMonth, toMonth);
  /*
   * The last day of the last month, not the first of it. A statement for
   * January said "1 January to 1 January" while holding the whole month,
   * and one for January to August said it ended on 1 August with three
   * more weeks of rows under it.
   */
  return buildStatementBetween(transactions, type, firstOfMonth(year, lo), lastOfMonth(year, hi), reference, debtId, scope);
}

/**
 * A month in a year, for a statement that runs across years.
 *
 * The owner, 26 September 2026: "allow year too like what if january 2025 to
 * december 2026 or june 2024 to may 2026". A statement was one year's months;
 * it is now any first month to any last month. Given the wrong way round, the
 * two ends are swapped rather than giving an empty statement.
 */
export interface MonthOfYear {
  readonly year: number;
  readonly month: number;
}

export function rangeOf(from: MonthOfYear, to: MonthOfYear): { from: IsoDate; to: IsoDate } {
  const key = (m: MonthOfYear): number => m.year * 12 + m.month;
  const [a, b] = key(from) <= key(to) ? [from, to] : [to, from];
  return { from: firstOfMonth(a.year, a.month), to: lastOfMonth(b.year, b.month) };
}

const byDay = (a: Transaction, b: Transaction): number => (a.date === b.date ? a.recordNumber - b.recordNumber : a.date.localeCompare(b.date));

/** The chosen rows, each with what it counts, by the one reader every part shares (`customStatement.ts`). */
function customBetween(transactions: readonly Transaction[], from: IsoDate, to: IsoDate, reference: ReferenceLists, scope: StatementScope): Statement {
  const pick = scope.custom ?? EVERYTHING;
  const ctx = customContext(reference, scope.debts ?? []);
  const read = customReader(pick, ctx);
  const chosen = customRows(transactions, pick, from, to)
    .flatMap((t) => {
      const c = read(t);
      return c ? [{ t, c }] : [];
    })
    .sort((a, b) => byDay(a.t, b.t));
  let running = startsFrom(pick) ? transactions.reduce((sum, t) => (t.date < from ? sum + (read(t)?.run ?? 0) : sum), 0) : 0;
  let totalIn = 0;
  let totalOut = 0;
  const rows: StatementRow[] = chosen.map(({ t, c }) => {
    running += c.run;
    totalIn += c.in;
    totalOut += c.out;
    return { transaction: t, runningBalance: running, counted: { in: c.in, out: c.out } };
  });
  return { type: "custom", rows, from, to, totalIn, totalOut, net: totalIn - totalOut, headings: customHeadings(pick, ctx) };
}

export function buildStatementBetween(
  transactions: readonly Transaction[],
  type: StatementType,
  from: IsoDate,
  to: IsoDate,
  reference: ReferenceLists,
  debtId?: string,
  scope: StatementScope = {},
): Statement {
  if (type === "custom") return customBetween(transactions, from, to, reference, scope);
  const savings = new Set(reference.savings);
  const cash = cashWallet(reference.wallets);
  const only = canFilter(type) ? scope.only : undefined;

  /*
   * A spending sheet counts a date range by the days inside its period, as
   * Budget and Insights do: a trip from 30 September to 2 October is two days
   * of September and two of October. Sheets of money held (account, wallet,
   * savings, transfers, debts) keep it whole, on the day the money left.
   */
  const source =
    (type === "expense" || type === "bills") && transactions.some((t) => t.coversTo && t.coversTo > t.date)
      ? wholeRows(spreadCovered(transactions).filter((t) => t.date >= from && t.date <= to))
      : transactions;
  const inPeriod = source
    .filter((t) => {
      if (t.date < from || t.date > to) return false;
      if (type === "debt" && debtId && t.debtId !== debtId) return false;
      return belongsIn(t, type, savings, scope) && matchesFilter(t, only, cash, scope.debts);
    })
    .sort(byDay);

  /**
   * The debt statement's running column starts from the balance carried into
   * the period, not from zero: otherwise a mid-year statement would look
   * like the debt began there.
   */
  let running = 0;
  if (type === "debt" && debtId) {
    for (const t of transactions) {
      if (t.debtId !== debtId || t.date >= from) continue;
      running += owedChange(t);
    }
  }

  const rows: StatementRow[] = inPeriod.map((t) => {
    if (type !== "debt") return { transaction: t };

    running += owedChange(t);
    return { transaction: t, runningBalance: running };
  });

  let totalIn = 0;
  let totalOut = 0;
  /*
   * In and out are money through a wallet. A write-off, a charge and a
   * "Cleared" row move none: counted as out, "kept as yours" read as money
   * out on the revenue statement and every On behalf net was off by what
   * was written off (13 October 2026). On the revenue and expense statements
   * the figure is what counts there: income in, spending out.
   */
  for (const { transaction: t } of rows) {
    if (type === "revenue") {
      totalIn += incomeOf(t);
      continue;
    }
    if (type === "expense") {
      totalOut += costOf(t);
      continue;
    }
    // One wallet: exactly what the balance does, a transfer into it is money in.
    if (type === "wallet" && scope.wallet) {
      const delta = walletDelta(t, (w) => w === scope.wallet);
      if (delta > 0) totalIn += delta;
      else totalOut -= delta;
      continue;
    }
    const noMoney = t.type === "Debt" && !t.fromWallet && !t.toWallet;
    if (noMoney) continue;
    if (t.type === "Revenue" || t.debtEffect === "draw" || t.debtEffect === "collect") {
      totalIn += t.total;
    } else {
      totalOut += t.total;
    }
  }

  return { type, rows, from, to, totalIn, totalOut, net: totalIn - totalOut };
}

// ── Export ─────────────────────────────────────────────────────────────────

// Quoting, the formula guard and plain decimals are `csvCell.ts`'s.
const pesos = (c: Centavos): string => csvPesos(c);

/**
 * CSV of a statement.
 *
 * Money is written as a plain decimal with no symbol or separators, so it
 * re-imports into a spreadsheet as a number rather than as text.
 */
export function statementToCsv(statement: Statement, budget?: SheetBudget | null): string {
  const custom = statement.headings;
  const columns: readonly { readonly name: string; readonly of: (r: StatementRow) => Centavos }[] = custom
    ? [
        ...(custom.moneyIn ? [{ name: custom.moneyIn, of: (r: StatementRow) => r.counted?.in ?? 0 }] : []),
        ...(custom.moneyOut ? [{ name: custom.moneyOut, of: (r: StatementRow) => r.counted?.out ?? 0 }] : []),
        { name: custom.balance, of: (r: StatementRow) => r.runningBalance ?? 0 },
      ]
    : [];
  const header = [
    "Record",
    "Date",
    "Covers to",
    "Type",
    "From wallet",
    "To wallet",
    "Category",
    "Item",
    "Description",
    "Amount",
    "Fee",
    "Total",
    "Notes",
    "Status",
    ...(statement.type === "debt" ? ["Outstanding"] : []),
    // What each row counts for: the fee alone on a statement of fees, never the whole transfer.
    ...(custom ? columns.map((c) => c.name) : []),
  ];

  const lines = [header.map(csvCell).join(",")];

  for (const r of statement.rows) {
    const { transaction: t, runningBalance } = r;
    lines.push(
      [
        String(t.recordNumber).padStart(4, "0"),
        t.date,
        // A date range's last day, as the whole-system spreadsheet writes it (`csv.ts`).
        t.coversTo && t.coversTo > t.date ? t.coversTo : "",
        t.debtEffect ? `Debt / ${t.debtEffect}` : t.type,
        t.fromWallet,
        t.toWallet,
        t.category,
        t.item,
        t.description,
        pesos(t.amount),
        pesos(t.fee),
        pesos(t.total),
        t.notes,
        t.status,
        ...(statement.type === "debt" ? [pesos(runningBalance ?? 0)] : []),
        ...columns.map((c) => pesos(c.of(r))),
      ]
        .map(csvCell)
        .join(","),
    );
  }

  // The budget for the months it covers, under the entries (`statementBudget.ts`).
  if (budget) for (const row of budgetCsvRows(budget, pesos)) lines.push(row.map(csvCell).join(","));

  return lines.join("\n");
}

/** The budget for the months a statement covers, alone, for "budget only" (`statementBudget.ts`). */
export function budgetToCsv(budget: SheetBudget): string {
  // From its column names: the blank line and the "Budget" heading set it apart only under the entries.
  return budgetCsvRows(budget, pesos)
    .slice(2)
    .map((row) => row.map(csvCell).join(","))
    .join("\n");
}

/** Filename for a downloaded statement. */
export function statementFilename(statement: Statement, extension: "csv" | "pdf" = "csv", subject = ""): string {
  const name = [STATEMENT_LABEL[statement.type], subject]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${name}-${statement.from.slice(0, 7)}-to-${statement.to.slice(0, 7)}.${extension}`;
}
