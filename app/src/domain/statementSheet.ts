/**
 * A statement as a sheet: money in, money out, and a running balance.
 *
 * `buildStatement` decides which rows are on a statement. This decides what
 * each row says in the three money columns, and what the balance was before
 * the first of them, so the screen and the PDF print the same figures.
 *
 * ── The owner's layout ────────────────────────────────────────────────────
 *
 * The Excel's ACCOUNT STATEMENT, sent on 26 September 2026: Date,
 * Description, Type, Wallet from, Wallet to, Income, Expense, Balance. A
 * transfer between two wallets showed only its fee as expense, money sent out
 * showed all of it, and the balance column was everything held across every
 * wallet. This reproduces that balance to the centavo.
 *
 * ── What changed from the Excel, and why ─────────────────────────────────
 *
 * 1. Opening rows are not listed. The Excel opened a year with five "Transfer
 *    of balance" rows booked as income. Rule Y1 says an opening balance is
 *    where the year started, not money that came in, so here it is one line,
 *    "Balance brought forward", and the first real row's balance is exactly
 *    the balance the Excel printed beside it.
 * 2. On the account and wallet statements the columns are Money in and Money
 *    out, not Income and Expense. Borrowed money arriving in a wallet is money
 *    in, and calling it income is the mistake the debt module exists to stop.
 *    The revenue and expense sheets keep Income and Expense, because there the
 *    words are exact.
 */

import { isClearing } from "./settleLine";
import { coverWords } from "./covers";
import { canFilter, filterName, matchesFilter } from "./statementFilter";
import { customContext, customHeadings, customName, customParts, customReader, endsOnNet, EVERYTHING, lensOf, type Counted, type CustomPick } from "./customStatement";
import { kindOf as nameOfKind } from "./kinds";
import { formatMoney, type Centavos } from "./money";
import { allWalletBalances } from "./balances";
import { addDays, MONTH_NAMES } from "./dates";
import { describeRange } from "./dayRange";
import { owedChange, type Debt, type DebtEffect } from "./debt";
import { debtNamesApart } from "./debtForms";
import { effectLabel } from "./debtWords";
import { costOf, incomeOf } from "./totals";
import { cashWallet, feeInside, isWithdrawal } from "./withdrawal";
import {
  belongsIn,
  buildStatementBetween,
  rangeOf,
  STATEMENT_LABEL,
  type StatementScope,
  type StatementType,
} from "./statements";
import type { Budgets, IsoDate, ReferenceLists, Transaction } from "./types";
import { statementBudget, type SheetBudget } from "./statementBudget";

export interface SheetLine {
  readonly id: string;
  readonly recordNumber: number;
  readonly date: IsoDate;
  readonly description: string;
  /** The Type column: Revenue, Spending, Bill, Transfer, Borrowed, Repaid... */
  readonly kind: string;
  readonly fromWallet: string;
  readonly toWallet: string;
  readonly moneyIn: Centavos;
  readonly moneyOut: Centavos;
  /** Null on a sheet with no running column. */
  readonly balance: Centavos | null;
  /**
   * What moved and what it cost, when the columns cannot say it: "Withdrew
   * PHP 1,000.00, fee PHP 18.00". Empty when the columns already do.
   */
  readonly detail: string;
  /** The last day of a date range, shown under the date. Absent on a one-day entry. */
  readonly coversTo?: IsoDate;
}

export interface StatementSheet {
  readonly type: StatementType;
  /** "Account statement". */
  readonly title: string;
  /** The wallet or debt a statement follows; empty otherwise. */
  readonly subject: string;
  /** "January to September 2026". */
  readonly period: string;
  readonly from: IsoDate;
  readonly to: IsoDate;
  readonly headings: { readonly moneyIn: string; readonly moneyOut: string; readonly balance: string };
  /** What the running column stood at before the first row. Null where it starts from nothing. */
  readonly broughtForward: Centavos | null;
  readonly lines: readonly SheetLine[];
  readonly totalIn: Centavos;
  readonly totalOut: Centavos;
  /** The running column after the last row. */
  readonly closing: Centavos;
  /** The running column is one side less the other, so where it ended is worth saying beside the totals. */
  readonly net?: boolean | undefined;
  /** Custom statements: what was chosen. */
  readonly custom?: CustomPick | undefined;
  /** Said under the totals, when a figure needs a sentence to be read right. */
  readonly notes: readonly string[];
  /** How the period was fitted to what is recorded, when today was given (`fitPeriod`). */
  readonly fitted?: FittedPeriod | undefined;
  /** The budget for the months it covers, on the statements a budget belongs in (`statementBudget.ts`). */
  readonly budget?: SheetBudget | null | undefined;
}

export interface SheetRequest {
  readonly type: StatementType;
  /** The first month's year. */
  readonly year: number;
  readonly fromMonth: number;
  readonly toMonth: number;
  /** The last month's year, when the statement runs across years. Defaults to `year`. */
  readonly toYear?: number | undefined;
  /** Wallet statements. */
  readonly wallet?: string | undefined;
  /** Debt statements. */
  readonly debtId?: string | undefined;
  /** Part of the statement only, from its Show picker (`statementFilter.ts`). */
  readonly only?: string | undefined;
  /** Custom statements: what goes in, and from which accounts and debts (`customStatement.ts`). */
  readonly custom?: CustomPick | undefined;
  /**
   * Days rather than whole months: "september 1 to 19". When both are set
   * they are the period, and the months above only name its first year.
   */
  readonly fromDate?: IsoDate | undefined;
  readonly toDate?: IsoDate | undefined;
  /**
   * Today. Given, the period is fitted to what is recorded (`fitPeriod`): it
   * starts no earlier than the month of the first entry it covers, and a
   * period running into this month ends today.
   */
  readonly asOf?: IsoDate | undefined;
}

export interface FittedPeriod {
  readonly from: IsoDate;
  readonly to: IsoDate;
  /** Started later than asked: nothing it covers is recorded before `from`. */
  readonly startsLater: boolean;
  /** Ended today rather than at the end of the month asked for. */
  readonly endsToday: boolean;
}

/**
 * The days a statement really covers.
 *
 * The owner, 4 October 2026, of "Give me account statement all 2022 to
 * today": the PDF said "January 2022 to October 2026" and opened with a
 * balance brought forward on Jan 1, 2022, while the first entry was May 1,
 * 2022, and October had four days in it. "Can you be specific? Like look it
 * say January like make sure its align." So a statement starts at the month
 * of the first entry it covers when that is later than asked, ends today
 * when the period runs past it, and says both days.
 */
export function fitPeriod(
  transactions: readonly Transaction[],
  type: StatementType,
  from: IsoDate,
  to: IsoDate,
  reference: ReferenceLists,
  asOf: IsoDate,
  debtId?: string,
  scope: StatementScope = {},
): FittedPeriod {
  const first = buildStatementBetween(transactions, type, "0001-01-01", to, reference, debtId, scope).rows[0]?.transaction.date;
  const monthOfFirst = first ? `${first.slice(0, 7)}-01` : null;
  const startsLater = monthOfFirst !== null && monthOfFirst > from && monthOfFirst <= to;
  const start = startsLater && monthOfFirst ? monthOfFirst : from;
  /*
   * Today, unless something it covers is dated later in the period: every
   * other figure counts an entry dated later this month, and a statement
   * that dropped it closed at a balance no screen showed (6 October 2026
   * audit). Then it ends on the last such entry.
   */
  const runsPast = start <= asOf && to > asOf;
  const ahead = runsPast
    ? buildStatementBetween(transactions, type, addDays(asOf, 1), to, reference, debtId, scope).rows.reduce<IsoDate | null>(
        (last, r) => (last === null || r.transaction.date > last ? r.transaction.date : last),
        null,
      )
    : null;
  const endsToday = runsPast && ahead === null;
  return { from: start, to: endsToday ? asOf : (ahead ?? to), startsLater, endsToday };
}

type Mode = "held" | "income" | "cost" | "bills" | "transfers" | "owed" | "chosen";

/** What a statement's figures are, for a screen that colours them by the direction of the money (rule D3). */
export type SheetMode = Exclude<Mode, "chosen"> | "plans";
export function sheetMode(type: StatementType, custom: CustomPick = EVERYTHING): SheetMode {
  if (type === "plans") return "plans";
  if (type !== "custom") return MODE[type];
  const lens = lensOf(custom);
  if (lens === "moved") return "transfers";
  if (lens === "owed" || lens === "debts") return "owed";
  return "held";
}

const MODE: Record<Exclude<StatementType, "custom">, Exclude<Mode, "chosen">> = {
  account: "held",
  wallet: "held",
  savings: "held",
  revenue: "income",
  expense: "cost",
  bills: "bills",
  transfers: "transfers",
  debt: "owed",
  borrowed: "owed",
  credit: "owed",
  lent: "owed",
  onbehalf: "owed",
  // Never built here: `planSheet.ts` lays the plans out. Listed so every type has a mode.
  plans: "cost",
};

/*
 * ── The Type column, named for what each row is ─────────────────────────
 *
 * The owner, 27 September 2026, on three statements: "it say barrowed to my
 * on behalf like thats wrong ... use proper naming like transaction fee,
 * credit etc.. revenue". Every debt movement read Borrowed, Repaid, Lent or
 * Collected whatever the debt was, so money held for a relative read as
 * borrowing, a fee between two of the owner's own accounts read as a
 * Transfer, and money sent to someone else read as a Transfer too. Each row
 * is now named by what it is, in the words the rest of the app uses:
 *
 *   Transfer          between your own accounts
 *   Transaction Fee   the fee on one, where only the fee moved money
 *   Money Send        money that left your accounts (`transfers.ts`)
 *   Credit ...        a credit line: drawn, payment, fees added, interest
 *   Loan ...          a bank loan: received, payment, fees added, interest
 *   ... (on behalf)   Received for them, Given to them, Kept as yours, Paid for them, Paid you back, Let it go
 */

/** Debt movements on a credit line, a bank loan, and a loan between people. */
const DEBT_WORDS: Record<"credit" | "loan" | "personal" | "owedToYou", Record<DebtEffect, string>> = {
  credit: {
    draw: "Credit drawn",
    repay: "Credit payment",
    charge: "Credit fees added",
    interest: "Credit interest",
    fee: "Credit fee",
    writeoff: "Credit waived",
    lend: "Lent",
    collect: "Paid back to you",
  },
  loan: {
    draw: "Loan received",
    repay: "Loan payment",
    charge: "Loan fees added",
    interest: "Loan interest",
    fee: "Loan fee",
    writeoff: "Loan waived",
    lend: "Lent",
    collect: "Paid back to you",
  },
  personal: {
    draw: "Borrowed",
    repay: "Repaid",
    charge: "Charge added",
    interest: "Interest",
    fee: "Fee",
    writeoff: "Waived",
    lend: "Lent",
    collect: "Paid back to you",
  },
  owedToYou: {
    draw: "Borrowed",
    repay: "Repaid",
    charge: "Charge added",
    interest: "Interest",
    fee: "Fee",
    writeoff: "Given up",
    lend: "Lent",
    collect: "Paid back to you",
  },
};

/** A debt movement's name, by the debt it moved. */
function debtKind(effect: DebtEffect | undefined, debt: Debt | undefined): string {
  if (!effect) return "Debt";
  if (!debt) return DEBT_WORDS.personal[effect];
  // A debt saved before it had a form is a credit line, as it is everywhere else (`debt.form ?? "credit-line"`).
  const form = debt.form ?? "credit-line";
  if (form === "pass-through") return `${effectLabel(effect, debt)} (on behalf)`;
  if (debt.kind === "receivable") return DEBT_WORDS.owedToYou[effect];
  if (form === "term-loan") return DEBT_WORDS.loan[effect];
  if (form === "credit-line" && debt.counterpartyType !== "person") return DEBT_WORDS.credit[effect];
  return DEBT_WORDS.personal[effect];
}

/**
 * The Type column.
 *
 * `onlyFee` is for a transfer between the owner's own accounts on a sheet
 * that shows only what it cost: the expense sheet, or the account statement,
 * where both ends are counted and the fee is all that left.
 */
export function kindOf(t: Transaction, debts: readonly Debt[] = [], onlyFee = false): string {
  if (t.category === "Opening") return "Opening balance";
  if (t.type === "Debt") return isClearing(t) ? "Cleared, no money moved" : debtKind(t.debtEffect, debts.find((d) => d.id === t.debtId));
  if (t.type === "Transfer") {
    if (!t.toWallet.trim()) return "Money Send";
    return onlyFee || (t.amount === 0 && t.fee > 0) ? "Transaction Fee" : "Transfer";
  }
  if (t.type === "Spending") {
    if (t.category === "Bills") return "Bill";
    if (t.category === "Subscriptions") return "Subscription";
    return "Spending";
  }
  return t.type;
}

/**
 * "January to September 2026", "September 2026" for one month, and
 * "June 2024 to May 2026" across years.
 */
export function periodLabel(year: number, fromMonth: number, toMonth: number, toYear: number = year): string {
  const { from, to } = rangeOf({ year, month: fromMonth }, { year: toYear, month: toMonth });
  const [fy, fm] = [Number(from.slice(0, 4)), Number(from.slice(5, 7))];
  const [ty, tm] = [Number(to.slice(0, 4)), Number(to.slice(5, 7))];
  if (fy !== ty) return `${MONTH_NAMES[fm - 1]} ${fy} to ${MONTH_NAMES[tm - 1]} ${ty}`;
  return fm === tm ? `${MONTH_NAMES[fm - 1]} ${fy}` : `${MONTH_NAMES[fm - 1]} to ${MONTH_NAMES[tm - 1]} ${fy}`;
}

const isOpening = (t: Transaction): boolean => t.category === "Opening";


export function buildSheet(
  transactions: readonly Transaction[],
  request: SheetRequest,
  reference: ReferenceLists,
  debts: readonly Debt[] = [],
  /** With them, the budget for the months it covers (owner, 9 November 2026). */
  budgets?: Budgets,
): StatementSheet {
  const { type, year, fromMonth, toMonth } = request;
  const toYear = request.toYear ?? year;
  const only = canFilter(type) && request.only ? request.only : undefined;
  const custom = type === "custom" ? (request.custom ?? EVERYTHING) : undefined;
  const scope: StatementScope = { wallet: request.wallet, debts, only, custom };
  const byDays = request.fromDate && request.toDate ? { from: request.fromDate, to: request.toDate } : null;
  const asked = byDays ?? rangeOf({ year, month: fromMonth }, { year: toYear, month: toMonth });
  const fitted = request.asOf ? fitPeriod(transactions, type, asked.from, asked.to, reference, request.asOf, request.debtId, scope) : null;
  const range = fitted ?? asked;
  // Said to the day whenever it is not whole months as asked: "May 1, 2022 to October 4, 2026".
  const toTheDay = byDays !== null || fitted?.startsLater === true || fitted?.endsToday === true;
  const statement = buildStatementBetween(transactions, type, range.from, range.to, reference, request.debtId, scope);
  const ctx = customContext(reference, debts);
  const lens = custom ? lensOf(custom) : null;
  const mode: Mode = type === "custom" ? (lens === "held" || lens === "owed" ? lens : "chosen") : MODE[type];
  const read = custom ? customReader(custom, ctx) : null;
  const savings = new Set(reference.savings);

  // Which wallets the held column adds up.
  const counts = (wallet: string): boolean => {
    if (!wallet) return false;
    if (type === "wallet") return wallet === request.wallet;
    if (custom) return custom.accounts.length === 0 || custom.accounts.includes(wallet);
    // One savings account picked: what that account held.
    if (type === "savings") return only?.startsWith("wallet:") ? wallet === only.slice(7) : savings.has(wallet);
    return true;
  };
  const heldChange = (t: Transaction): Centavos => {
    let sum = 0;
    for (const [wallet, delta] of allWalletBalances([t])) if (counts(wallet)) sum += delta;
    return sum;
  };

  const debtName = new Map(debts.map((d) => [d.id, d.name]));
  const inScope = (t: Transaction): boolean =>
    custom
      ? t.debtId !== undefined && custom.debts.includes(t.debtId)
      : type === "debt"
      ? request.debtId
        ? t.debtId === request.debtId
        : t.debtId !== undefined
      : belongsIn(t, type, savings, scope) && matchesFilter(t, only, cashWallet(reference.wallets), debts);

  // Where the running column stood when the period began: every row before
  // it, and the opening rows on its first day, which say where it started.
  // An opening row later on (a statement running across a New Year) is a
  // line of its own, on the day it happened, so the months before it keep
  // the balances they had.
  const foldedIn = (t: Transaction): boolean => isOpening(t) && t.date === statement.from;
  let broughtForward: Centavos | null = null;
  if (mode === "held" || mode === "owed") {
    let start = 0;
    for (const t of transactions) {
      const before = t.date < statement.from;
      if (!before && !foldedIn(t)) continue;
      if (mode === "held") start += heldChange(t);
      else if (inScope(t)) start += owedChange(t);
    }
    broughtForward = start;
  }

  let running = broughtForward ?? 0;
  let totalIn = 0;
  let totalOut = 0;
  let interest = 0;
  let sentOut = 0;
  let sentCount = 0;
  const cash = cashWallet(reference.wallets);
  const withdrawn = { cash: 0, fees: 0, count: 0 };
  const folded: { readonly date: IsoDate; readonly amount: Centavos; readonly cash: Centavos; readonly fee: Centavos }[] = [];
  const lines: SheetLine[] = [];

  const counted: { readonly t: Transaction; readonly c: Counted }[] = [];
  for (const { transaction: t } of statement.rows) {
    if ((mode === "held" || mode === "owed") && foldedIn(t)) continue;

    let moneyIn = 0;
    let moneyOut = 0;
    const c = mode === "chosen" ? (read?.(t) ?? null) : null;
    switch (mode) {
      case "held": {
        const d = heldChange(t);
        if (d > 0) moneyIn = d;
        else if (d < 0) moneyOut = -d;
        running += d;
        break;
      }
      case "income":
        moneyIn = incomeOf(t);
        running += moneyIn;
        break;
      case "cost":
      case "bills":
        moneyOut = costOf(t);
        running += moneyOut;
        break;
      case "transfers":
        // What moved, and its fee. Money sent to someone else is spending in
        // full (`transfers.ts`), and is said apart under the table rather
        // than added to the fees as if it were one.
        moneyIn = t.amount;
        moneyOut = t.fee;
        running += moneyOut;
        if (!t.toWallet.trim()) {
          sentOut += t.amount;
          sentCount += 1;
        }
        break;
      case "owed": {
        const d = owedChange(t);
        if (d > 0) moneyIn = d;
        else if (d < 0) moneyOut = -d;
        else if (t.debtEffect === "interest" || t.debtEffect === "fee") {
          // Paid from a wallet, never part of what is owed: shown, not subtracted.
          moneyOut = t.total;
          interest += t.total;
        }
        running += d;
        break;
      }
      case "chosen":
        if (!c) continue;
        moneyIn = c.in;
        moneyOut = c.out;
        running += c.run;
        if (lens === "debts" && owedChange(t) === 0) interest += moneyOut;
        counted.push({ t, c });
        break;
    }
    totalIn += moneyIn;
    totalOut += moneyOut;

    const onlyFee =
      c?.onlyFee ??
      (t.type === "Transfer" && !!t.toWallet.trim() && (mode === "cost" || (mode === "held" && moneyIn === 0 && moneyOut > 0 && moneyOut === t.fee)));
    let kind = kindOf(t, debts, onlyFee);
    const owner = debtName.get(t.debtId ?? "");
    const named = (mode === "owed" && type !== "debt" && custom?.debts.length !== 1) || (mode === "chosen" && custom?.debts.length !== 1) ? owner : undefined;
    let text = t.description.trim() || t.item.trim() || owner || kind;
    // Several kinds can be on one custom statement, so its Type column names the kind: Food, not Spending. Where the description says it already, it says what it is.
    if (mode === "chosen" && (t.type === "Spending" || t.type === "Revenue")) {
      const own = onlyFee ? "Transaction Fee" : nameOfKind(t, debts);
      if (own && own.toLowerCase() !== text.toLowerCase()) kind = own;
    }
    // On a sheet of money held, a lender's fee or a waiver moves what is owed and no money: said, since its columns are blank.
    if ((mode === "held" || lens === "flow") && t.type === "Debt" && moneyIn === 0 && moneyOut === 0 && owedChange(t) !== 0) {
      const d = owedChange(t);
      const whose = debts.find((x) => x.id === t.debtId)?.kind === "receivable" ? "what is owed to you" : "what you owe";
      text = `${text} (${formatMoney(Math.abs(d))} ${d > 0 ? "added to" : "taken off"} ${whose})`;
    }
    /*
     * What moved and what it cost, said beside the row. The owner, 4
     * October 2026, under an account statement whose withdrawals showed
     * blank columns: "in withdrawal add how muc i spent like transactions
     * fee, how much i withdraw". Between two of their own accounts the
     * money is still theirs, so on a sheet of everything held only the fee
     * is money out; the cash taken out and the fee are said in words.
     */
    const out = t.type === "Transfer" && !t.toWallet.trim();
    const withdrawal = isWithdrawal(t, cash);
    const inside = feeInside(t, cash);
    let detail = "";
    if (c?.onlyFee) {
      // There for its fee: what it was charged on, which the column does not count.
      if (t.amount > 0) detail = `Fee on ${formatMoney(t.amount)} ${t.type === "Debt" ? "paid" : t.type !== "Transfer" ? "spent" : out ? "sent" : withdrawal ? "withdrawn" : "moved"}`;
    } else if (lens === "moved") {
      // What moved and its fee are the columns.
    } else if (c?.noFee) {
      detail = `${t.type === "Transfer" ? `${out ? "Sent" : withdrawal ? "Withdrew" : "Moved"} ${formatMoney(t.amount)}, fee` : "Fee"} of ${formatMoney(t.fee)} not counted`;
    } else if (t.type === "Transfer" && !isOpening(t) && mode !== "transfers") {
      const verb = out ? "Sent" : withdrawal ? "Withdrew" : "Moved";
      detail = `${verb} ${formatMoney(t.amount)}, ${t.fee > 0 ? `fee ${formatMoney(t.fee)}` : "no fee"}`;
      if (mode === "cost" && !out) detail = `Fee on ${formatMoney(t.amount)} ${withdrawal ? "withdrawn" : "moved"}`;
    } else if (t.fee > 0 && t.amount > 0 && t.type !== "Transfer" && mode !== "transfers") {
      detail = `${formatMoney(t.amount)} plus a fee of ${formatMoney(t.fee)}`;
    }
    if (inside) {
      detail = `${detail ? detail.replace(/, no fee$/, "") : `${formatMoney(t.amount)}`}, fee not saved`;
      folded.push({ date: t.date, amount: t.amount, cash: inside.cash, fee: inside.fee });
    }
    if (withdrawal && !inside) {
      withdrawn.cash += t.amount;
      withdrawn.fees += t.fee;
      withdrawn.count += 1;
    } else if (inside) {
      withdrawn.cash += inside.cash;
      withdrawn.count += 1;
    }

    // Income saved with its wallet on the other side still arrived in it, as its balance counts it.
    const arrived = t.type === "Revenue" && !t.toWallet.trim() && !!t.fromWallet.trim();
    lines.push({
      id: t.id,
      recordNumber: t.recordNumber,
      date: t.date,
      description: named && named !== text ? `${named}: ${text}` : text,
      kind,
      fromWallet: arrived ? "" : t.fromWallet,
      toWallet: arrived ? t.fromWallet : t.toWallet,
      moneyIn,
      moneyOut,
      balance: running,
      // A date range says its days on the statement too (`covers.ts`).
      detail: (() => {
        // Part of a range that runs outside the period: what this period holds of it (`statements.ts`).
        const whole = t.coversTo || t.id ? transactions.find((o) => o.id === t.id) : undefined;
        const part = whole && whole.total !== t.total ? `${formatMoney(t.total)} of ${formatMoney(whole.total)} over ${coverWords(whole)}; the rest is in the next or last period` : "";
        const days = t.coversTo && t.coversTo > t.date ? `Covers ${coverWords(t)}` : "";
        return [detail, part || days].filter(Boolean).join("; ");
      })(),
      ...(t.coversTo && t.coversTo > t.date ? { coversTo: t.coversTo } : {}),
    });
  }

  const notes: string[] = [];
  const parts = custom ? customParts(counted, custom, ctx) : "";
  if (parts) notes.push(parts);
  if (sentOut > 0) {
    notes.push(
      `Money Send: ${formatMoney(sentOut)} (${sentCount}), spending in full, not only the fee.`,
    );
  }
  // Cash taken out, on the sheets that show money held or moved.
  if (withdrawn.count > 0 && (mode === "held" || mode === "transfers")) {
    notes.push(
      `Cash withdrawn: ${formatMoney(withdrawn.cash)} (${withdrawn.count}), fees ${formatMoney(withdrawn.fees)}.${type === "account" ? " A transfer counts only its fee." : ""}`,
    );
  }
  if (folded.length > 0 && mode !== "income" && mode !== "owed") {
    const day = (d: IsoDate): string => `${MONTH_NAMES[Number(d.slice(5, 7)) - 1]?.slice(0, 3) ?? ""} ${Number(d.slice(8, 10))}${statement.from.slice(0, 4) !== statement.to.slice(0, 4) ? `, ${d.slice(0, 4)}` : ""}`;
    // Short, the owner's word (4 October 2026: "I dont like to have so very long text explanation").
    notes.push(
      `No fee saved on ${folded.length} ${folded.length === 1 ? "withdrawal" : "withdrawals"} (${folded.map((f) => day(f.date)).join(", ")}). Edit ${folded.length === 1 ? "it" : "each"}: cash in Amount, the rest in Fee.`,
    );
  }
  if (interest > 0 && (mode === "owed" || (custom && endsOnNet(custom)))) {
    notes.push(
      `Interest and fees paid: ${formatMoney(interest)}, not part of what is owed.`,
    );
  }

  const owedWords = (): { moneyIn: string; moneyOut: string; balance: string } => {
    const debt = type === "debt" ? debts.find((d) => d.id === request.debtId) : undefined;
    if (type === "lent" || debt?.kind === "receivable") return { moneyIn: "Lent", moneyOut: "Collected", balance: "Owed to you" };
    if (type === "onbehalf") return { moneyIn: "Added", moneyOut: "Settled", balance: "Outstanding" };
    return { moneyIn: "Borrowed", moneyOut: "Paid", balance: "You owe" };
  };

  const headings = custom
    ? customHeadings(custom, ctx)
    : mode === "held"
      ? { moneyIn: "Money in", moneyOut: "Money out", balance: type === "savings" ? "Savings" : "Balance" }
      : mode === "income"
        ? { moneyIn: "Income", moneyOut: "", balance: "Total so far" }
        : mode === "cost" || mode === "bills"
          ? { moneyIn: "", moneyOut: "Expense", balance: "Total so far" }
          : mode === "transfers"
            ? { moneyIn: "Moved", moneyOut: "Fees", balance: "Fees so far" }
            : owedWords();

  const subject = custom
    ? customName(custom, ctx)
    : type === "wallet"
      ? (request.wallet ?? "")
      : type === "debt"
        ? (debtNamesApart(debts).get(request.debtId ?? "") ?? "")
        : only
          ? filterName(only, debts)
          : "";

  return {
    type,
    title: STATEMENT_LABEL[type],
    subject,
    period: toTheDay ? describeRange({ start: range.from, end: range.to }) : periodLabel(year, fromMonth, toMonth, toYear),
    from: statement.from,
    to: statement.to,
    headings,
    broughtForward,
    lines,
    totalIn,
    totalOut,
    closing: running,
    notes,
    ...(custom ? { custom, net: endsOnNet(custom) } : {}),
    ...(fitted ? { fitted } : {}),
    ...(budgets ? { budget: statementBudget(type, transactions, budgets, statement.from, statement.to, reference.allocations ?? [], request.asOf ?? statement.to) } : {}),
  };
}
