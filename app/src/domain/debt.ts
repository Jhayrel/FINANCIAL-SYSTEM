/**
 * Debt: SYSTEM-ANALYSIS / spec rule 5.6.
 *
 * The concept the Excel never had. It booked ₱5,450.00 of borrowing as
 * Revenue and ₱2,688.79 of repayment as a Bill, so reported income was
 * overstated and net worth ignored the liability entirely.
 *
 * Four statements the module rests on (spec 5.6.1):
 *
 *   Event      Wallet   Liability   Income?   Spending?
 *   draw         ▲          ▲         NO         no
 *   charge       no         ▲         no        YES
 *   repay        ▼          ▼         no         NO
 *   interest     ▼          flat      no        YES
 *   writeoff     no         ▼        yes¹        no
 *
 * `charge` was added on 2026-09-17 (spec 5.6.1). Most lenders do not take
 * interest out of the wallet: they add a fee, a tax or interest to what is
 * owed, and the next payment clears it. Maya Credit adds a service fee and
 * documentary stamp tax to every draw, so ₱2,500.00 borrowed on July 29 was
 * ₱2,688.79 owed and paid on August 3. A charge is spending on the day it is
 * added, and the payment that clears it is not spending a second time.
 *
 * ¹ booked as Debt/writeoff, never Revenue, so it cannot contaminate the
 *   income trend.
 *
 * Mirror image for money lent out: lend (wallet ▼, asset ▲) and
 * collect (wallet ▲, asset ▼). Neither is spending or income.
 */

import {
  addDays,
  addMonths,
  daysBetween,
  daysInMonth,
  formatMedium,
  getDay,
  getMonth,
  getYear,
  makeDate,
  today,
} from "./dates";
import { formatMoney as fmt, type Centavos } from "./money";
import type { DebtEffect, IsoDate, Transaction } from "./types";
import { loanSchedule, type CounterpartyKind, type DebtForm } from "./debtForms";
import type { LimitCounts, LimitStep } from "./creditLimit";
import type { Draft } from "./entry";

/** Re-exported so debt consumers import from one place. */
export type { DebtEffect } from "./types";

// ── Entity ─────────────────────────────────────────────────────────────────

export type DebtKind = "payable" | "receivable";
export type DebtStatus = "open" | "settled" | "written_off";
export type InterestType = "none" | "flat" | "monthly_pct";

export interface Debt {
  readonly id: string;
  readonly name: string;
  readonly kind: DebtKind;
  readonly counterparty: string;
  readonly openedDate: IsoDate;
  readonly dueDate?: IsoDate | undefined;
  /**
   * The day of the month a payment falls due, 1 to 31. Without it a credit
   * line is expected a month after its last payment, the way bills are. A day
   * past the end of a short month means that month's last day.
   */
  readonly dueDay?: number | undefined;
  /**
   * The day of the month the lender closes the bill, 1 to 31: what is owed
   * then is the bill, and what is borrowed after it goes on the next one.
   * Every lender sets its own and some let the owner choose, so there is no
   * default (owner, 27 September 2026: "Maya credit my personal billing date
   * is 6 of the months. every bank is different"). Without a due day, the
   * next payment is taken to be due by the next billing day.
   */
  readonly billingDay?: number | undefined;
  /**
   * A bill due a number of days after it closes, rather than on a day of
   * the month: Maya Credit's bill closes on the 6th and "Due date is 15
   * days after your billing cutoff date" (owner's screen, 16 November
   * 2026), the 21st. Set to 6th and 6th, it was taken as due a month later.
   * Any lender: used with `billingDay`, and before `dueDay` when both are set.
   */
  readonly dueAfterDays?: number | undefined;
  /** Wallet the money moves through. */
  readonly wallet: string;
  readonly interestType: InterestType;
  /** Basis points. 3.5%/month → 350. */
  readonly interestRate: number;
  /**
   * A credit line's limit, or a term loan's original principal. One field
   * because both answer "how big is this arrangement".
   */
  readonly creditLimit?: Centavos | undefined;
  /**
   * A credit line's limit over time, oldest first; `creditLimit` is the
   * latest. Lenders raise a limit as it is used well (owner, 2026-09-27).
   * See `domain/creditLimit.ts`.
   */
  readonly limits?: readonly LimitStep[] | undefined;
  /** What the lender counts against the limit (`countsOf`). Absent, or the `owed` of older lines: only what was borrowed. */
  readonly limitCounts?: LimitCounts | "owed" | undefined;
  /**
   * What kind of arrangement it is. See `domain/debtForms.ts`. Absent on rows
   * written before the distinction existed, which are all credit lines.
   */
  readonly form?: DebtForm | undefined;
  /** Whether the other side is an institution or a person. */
  readonly counterpartyType?: CounterpartyKind | undefined;
  /** Term loans only: how many monthly payments the schedule has. */
  readonly termMonths?: number | undefined;
  readonly notes: string;
  readonly archived: boolean;
}

/** Everything about a debt's current state. Derived, never stored. */
export interface DebtPosition {
  readonly debt: Debt;
  readonly drawn: Centavos;
  /** Fees, taxes and interest the lender added to what is owed: spending, and owed. */
  readonly charged: Centavos;
  readonly repaid: Centavos;
  /** Interest and fees paid out of a wallet, inside a payment or on their own. */
  readonly interestPaid: Centavos;
  readonly writtenOff: Centavos;
  /** drawn + charged − repaid − writtenOff. Interest paid from a wallet is excluded: it is expense. */
  readonly outstanding: Centavos;
  readonly status: DebtStatus;
  readonly utilisation?: number | undefined;
  /** Negative when overdue. */
  readonly daysToDue?: number | undefined;
  readonly transactionCount: number;
  /** Repayment rows so far. A term loan's schedule counts instalments from this. */
  readonly repaymentCount: number;
}

/**
 * A stable id from the name.
 *
 * Transactions reference a debt by `debtId`, so this must be derived the same
 * way everywhere: a second scheme would orphan every row filed under the
 * first.
 */
export function makeDebtId(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "debt";
}

// ── Classification ─────────────────────────────────────────────────────────

/** Effects that increase what is owed (or owed to you). */
const INCREASING: ReadonlySet<DebtEffect> = new Set(["draw", "lend"]);
/** Effects that decrease it. */
const DECREASING: ReadonlySet<DebtEffect> = new Set(["repay", "collect"]);
/** Effects that are genuine expense, not principal movement. */
const EXPENSE: ReadonlySet<DebtEffect> = new Set(["interest", "fee", "charge"]);

/**
 * What one row does to what is owed, signed.
 *
 * The one place the rule lives. The Debt screen's history, the statements and
 * the due date each kept their own copy of it, and a new effect would have
 * had to be taught to every one of them.
 */
export function owedChange(t: Pick<Transaction, "debtEffect" | "amount">): Centavos {
  switch (t.debtEffect) {
    case "draw":
    case "lend":
    case "charge":
      return t.amount;
    case "repay":
    case "collect":
    case "writeoff":
      return -t.amount;
    default:
      return 0;
  }
}

export const isDebtRow = (t: Transaction): boolean => t.type === "Debt";

/** Debt interest and fees ARE spending. Principal movement is not. */
export const isDebtExpense = (t: Transaction): boolean =>
  t.type === "Debt" && t.debtEffect !== undefined && EXPENSE.has(t.debtEffect);

/** Rows belonging to one debt. */
export function rowsFor(
  transactions: readonly Transaction[],
  debtId: string,
): Transaction[] {
  return transactions
    .filter((t) => t.debtId === debtId)
    .sort((a, b) => a.date.localeCompare(b.date));
}

// ── Position, rule 5.6.2 ──────────────────────────────────────────────────

/**
 * Outstanding balance.
 *
 *   outstanding = Σ draw + Σ charge − Σ repay − Σ writeoff
 *
 * Interest paid out of a wallet is deliberately excluded. Paying ₱2,688.79
 * against a ₱2,500.00 draw reduces principal by ₱2,500.00 and books ₱188.79 as
 * interest expense: the liability falls by the principal only.
 *
 * A charge the lender added to the balance is included, because it is owed.
 * It is what the lender's own app shows as the outstanding balance, and what
 * the next payment has to clear.
 */
export function outstandingOf(
  transactions: readonly Transaction[],
  debtId: string,
): Centavos {
  let total = 0;
  for (const t of transactions) {
    if (t.debtId !== debtId) continue;
    total += owedChange(t);
  }
  return total;
}

export function positionOf(
  debt: Debt,
  transactions: readonly Transaction[],
  asOf: IsoDate = today(),
): DebtPosition {
  let drawn = 0;
  let charged = 0;
  let repaid = 0;
  let interestPaid = 0;
  let writtenOff = 0;
  let count = 0;
  let repaymentCount = 0;

  for (const t of transactions) {
    if (t.debtId !== debt.id || t.debtEffect === undefined) continue;
    count++;

    if (INCREASING.has(t.debtEffect)) drawn += t.amount;
    else if (t.debtEffect === "charge") charged += t.amount;
    else if (DECREASING.has(t.debtEffect)) {
      repaid += t.amount;
      repaymentCount++;
    }
    else if (t.debtEffect === "writeoff") writtenOff += t.amount;
    else if (EXPENSE.has(t.debtEffect)) interestPaid += t.amount;
  }

  const outstanding = drawn + charged - repaid - writtenOff;

  // Rule D4: auto-closes at zero, reopens on a new draw.
  const status: DebtStatus =
    writtenOff > 0 && outstanding <= 0
      ? "written_off"
      : outstanding <= 0
        ? "settled"
        : "open";

  return {
    debt,
    drawn,
    charged,
    repaid,
    interestPaid,
    writtenOff,
    outstanding,
    status,
    utilisation:
      debt.creditLimit && debt.creditLimit > 0
        ? outstanding / debt.creditLimit
        : undefined,
    daysToDue: debt.dueDate ? daysBetween(asOf, debt.dueDate) : undefined,
    transactionCount: count,
    repaymentCount,
  };
}

export function positionsOf(
  debts: readonly Debt[],
  transactions: readonly Transaction[],
  asOf: IsoDate = today(),
): DebtPosition[] {
  return debts
    .map((d) => positionOf(d, transactions, asOf))
    .sort((a, b) => b.outstanding - a.outstanding);
}

/** Total you owe. Rule D8: shown even at zero, so the concept stays visible. */
export function totalPayables(positions: readonly DebtPosition[]): Centavos {
  return positions
    .filter((p) => p.debt.kind === "payable")
    .reduce((a, p) => a + Math.max(0, p.outstanding), 0);
}

/** Total owed to you. */
export function totalReceivables(positions: readonly DebtPosition[]): Centavos {
  return positions
    .filter((p) => p.debt.kind === "receivable")
    .reduce((a, p) => a + Math.max(0, p.outstanding), 0);
}

/**
 * What is owed, each way, in one place.
 *
 * ── Why one function ──────────────────────────────────────────────────────
 *
 * "You owe" was worked out four ways (the system audit of 6 October 2026):
 * the Dashboard and the sidebar's net worth line counted money held for
 * someone (On behalf, spec 5.6.1) as owed, the Debt screen, the sidebar's
 * list and the owed chart did not, and the Settings panel left archived
 * lines out and let a line below zero pull the total down. The day money is
 * held for a relative, "You owe" read PHP 26,000.00 on one screen and PHP
 * 1,000.00 on the next. Every screen now reads these four figures.
 *
 * Each line is counted at zero or more: a line paid past what was owed (the
 * father's PHP 600.00 back for PHP 599.00) is owed by nobody, and the
 * integrity check reports it rather than any total hiding it. Archived lines
 * count: money still owed is owed whether or not the line is in use.
 */
export interface Owed {
  /** Borrowed by the owner: banks, credit lines, loans from people. */
  readonly youOwe: Centavos;
  /** Lent by the owner. */
  readonly owedToYou: Centavos;
  /** On behalf: someone's money the owner holds, theirs to be released. */
  readonly heldForOthers: Centavos;
  /** On behalf: money the owner put up for someone, to come back. */
  readonly advancedForOthers: Centavos;
}

export function owedTotals(positions: readonly DebtPosition[]): Owed {
  let youOwe = 0;
  let owedToYou = 0;
  let heldForOthers = 0;
  let advancedForOthers = 0;
  for (const p of positions) {
    const amount = Math.max(0, p.outstanding);
    const behalf = p.debt.form === "pass-through";
    if (p.debt.kind === "payable") {
      if (behalf) heldForOthers += amount;
      else youOwe += amount;
    } else if (behalf) advancedForOthers += amount;
    else owedToYou += amount;
  }
  return { youOwe, owedToYou, heldForOthers, advancedForOthers };
}

// ── Net worth, rule 5.6.3 ─────────────────────────────────────────────────

export interface NetWorth extends Owed {
  readonly wallets: Centavos;
  readonly savings: Centavos;
  /** owedToYou + advancedForOthers */
  readonly receivables: Centavos;
  /** youOwe + heldForOthers */
  readonly payables: Centavos;
  /** wallets + savings + receivables − payables */
  readonly total: Centavos;
}

/**
 * The figure the Excel never had.
 *
 * Its TOTAL FUNDS tile showed ₱7,670.03 while ₱2,762.06 of that was borrowed
 *, an overstatement of more than half.
 */
export function netWorth(
  walletTotal: Centavos,
  savingsTotal: Centavos,
  positions: readonly DebtPosition[],
): NetWorth {
  const owed = owedTotals(positions);
  const receivables = owed.owedToYou + owed.advancedForOthers;
  const payables = owed.youOwe + owed.heldForOthers;

  return {
    ...owed,
    wallets: walletTotal,
    savings: savingsTotal,
    receivables,
    payables,
    total: walletTotal + savingsTotal + receivables - payables,
  };
}

// ── True income, rule 5.6.4 ───────────────────────────────────────────────

export interface IncomeQuality {
  /** Everything booked as Revenue. */
  readonly cashIn: Centavos;
  /** Cash in, less borrowing and self-moves. */
  readonly trueIncome: Centavos;
  readonly borrowed: Centavos;
  readonly openingBalance: Centavos;
  readonly selfMoves: Centavos;
}

/**
 * Split reported revenue into real income and everything masquerading as it.
 *
 * Shown as both figures on Insights: `Income` and `Cash in (incl. borrowing)`
 *, so the difference is visible rather than hidden.
 */
export function incomeQuality(
  transactions: readonly Transaction[],
  debts: readonly Debt[],
  range?: { start: IsoDate; end: IsoDate },
): IncomeQuality {
  const inRange = (t: Transaction): boolean =>
    !range || (t.date >= range.start && t.date <= range.end);

  /**
   * Whether each debt has been migrated.
   *
   * This matters because a Revenue row named after a debt means different
   * things before and after. Before, it is unconverted borrowing. After, the
   * borrowing lives in Debt/draw rows and anything still filed as Revenue
   * under that name is what the migration deliberately kept, record #411's
   * ₱0.85 reward, which is genuinely earned. Counting it as borrowing in both
   * passes double-counts it.
   */
  const migrated = new Set(
    transactions
      .filter((t) => t.type === "Debt" && t.debtId !== undefined)
      .map((t) => t.debtId as string),
  );
  const unmigratedNames = new Set(
    debts.filter((d) => !migrated.has(d.id)).map((d) => d.name.trim().toLowerCase()),
  );

  const passThrough = new Set(debts.filter((d) => d.form === "pass-through").map((d) => d.id));
  let cashIn = 0;
  let borrowedInRevenue = 0;
  let borrowedAsDebt = 0;
  let openingBalance = 0;
  let selfMoves = 0;

  for (const t of transactions) {
    if (!inRange(t)) continue;

    if (t.type === "Debt") {
      /*
       * Money received for someone is held, not borrowed; kept as yours, it
       * is income, as incomeOf counts it. The chat's income answer called
       * PHP 25,000.00 held for a relative borrowing (13 October 2026 audit).
       */
      if (t.debtId !== undefined && passThrough.has(t.debtId)) {
        if (t.debtEffect === "writeoff" && t.category === "Revenue") cashIn += t.total;
        continue;
      }
      if (t.debtEffect === "draw") borrowedAsDebt += t.amount;
      continue;
    }

    if (t.type !== "Revenue") continue;
    cashIn += t.total;

    const item = t.item.trim().toLowerCase();
    /*
     * An opening balance by its category as well as its old item name. The
     * owner renamed the item on 4 October 2026, and from then on PHP 953.89
     * of balances carried in counted as true income, above the year's
     * received figure (backup of 7 October 2026). The category is the rule
     * every other income figure uses (`totals.ts`); the item name stays, so
     * no figure on the historical ledger moves.
     */
    if (unmigratedNames.has(item)) borrowedInRevenue += t.total;
    else if (t.category === "Opening" || item === "transfer of balance") openingBalance += t.total;
    else if (item === "cash on hand") selfMoves += t.total;
  }

  return {
    cashIn,
    borrowed: borrowedInRevenue + borrowedAsDebt,
    openingBalance,
    selfMoves,
    // Only what is *inside* cashIn gets subtracted from it.
    trueIncome: cashIn - borrowedInRevenue - openingBalance - selfMoves,
  };
}

// ── Repayment split, rule D2 ──────────────────────────────────────────────

export interface RepaymentSplit {
  readonly principal: Centavos;
  readonly interest: Centavos;
}

/**
 * Split a payment into principal and interest.
 *
 * A repayment may not exceed what is outstanding; the excess is interest.
 * Shown to the user before saving, never applied silently.
 *
 * ── Interest the owner states ─────────────────────────────────────────────
 *
 * The excess rule only finds interest in a payment larger than the balance.
 * The common case is the other one: PHP 1,000.00 borrowed, a bill for
 * PHP 1,000.00 of which PHP 120.00 is interest, and PHP 1,000.00 paid. Nothing
 * in the ledger can tell that PHP 120.00 of it was interest, and no rate can be
 * assumed, because every lender works it out its own way. So the owner says
 * how much, from the bill or the lender's app, and `statedInterest` carries
 * it: that much is interest, and the rest pays the balance down.
 *
 * The rest is still held to what is owed. Stating PHP 120.00 of a PHP 1,500.00
 * payment against PHP 1,000.00 owed leaves PHP 1,380.00 for a PHP 1,000.00
 * balance, and the PHP 380.00 over it is interest too, as rule D2 says, with
 * the screen saying so before anything is saved.
 */
export function splitRepayment(
  payment: Centavos,
  outstanding: Centavos,
  statedInterest?: Centavos | null,
): RepaymentSplit {
  const stated = Math.min(Math.max(0, statedInterest ?? 0), Math.max(0, payment));
  const principal = Math.max(0, Math.min(payment - stated, Math.max(0, outstanding)));
  return { principal, interest: payment - principal };
}

/**
 * A payment of exactly what is owed with interest stated too: the interest was
 * probably on top of it, not inside it.
 *
 * ── The case this is for, 26 September 2026 ──────────────────────────────
 *
 * PHP 5,000.00 owed on a credit line. The owner paid it off, and the lender
 * wanted PHP 500.00 more for it. The card filled PHP 5,000.00 (what was due)
 * and PHP 500.00 went into "Interest included", which by rule D2 means the
 * PHP 5,000.00 held the interest: PHP 4,500.00 off the balance, and PHP 500.00
 * still owed on a debt the owner had just cleared. "I credit and when I paid
 * I need to pay extra to pay my credit": the extra is on top.
 *
 * The rule is not changed: stated interest is inside the payment, and that is
 * right for the common case of paying part of a bill. This only notices the
 * one shape where "on top" is far likelier, and the form offers the total as
 * a one-tap correction rather than applying it.
 */
export function interestOnTop(
  amount: Centavos | null,
  outstanding: Centavos,
  interest: Centavos | null | undefined,
): Centavos | null {
  if (amount === null || !interest || interest <= 0 || outstanding <= 0) return null;
  return amount === outstanding ? amount + interest : null;
}

/**
 * The lender's fees still inside what is owed.
 *
 * Charges added since the balance was last cleared, less what payments have
 * covered since, fees first: a lender takes its fees out of a payment before
 * it touches what was borrowed. Maya Credit on 27 September 2026 held
 * PHP 4,000.00 borrowed and PHP 302.06 of fees added with the two borrowings,
 * so PHP 302.06 of the PHP 4,302.06 owed was fees.
 */
export function unpaidCharges(transactions: readonly Transaction[], debtId: string, before?: IsoDate): Centavos {
  const rows = transactions
    .filter((t) => t.debtId === debtId && (before === undefined || t.date <= before))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.recordNumber - b.recordNumber));
  let owed = 0;
  let fees = 0;
  for (const t of rows) {
    if (t.debtEffect === "charge") fees += t.amount;
    else if (t.debtEffect === "repay" || t.debtEffect === "writeoff") fees = Math.max(0, fees - t.amount);
    owed += owedChange(t);
    if (owed <= 0) fees = 0;
  }
  return Math.max(0, Math.min(fees, owed));
}

/**
 * What is owed on a line, in the two parts the owner thinks of it in: what
 * was borrowed, and the interest and fees the lender added to it. The owner,
 * 27 September 2026, of a PHP 4,302.06 Maya Credit payment the assistant
 * would not break down: "that should be 4000 and others".
 */
export interface OwedParts {
  readonly owed: Centavos;
  /** Interest and fees the lender added, still inside what is owed. */
  readonly fees: Centavos;
  readonly borrowed: Centavos;
}

export function owedParts(transactions: readonly Transaction[], debtId: string, asOf?: IsoDate): OwedParts {
  const rows = asOf === undefined ? transactions : transactions.filter((t) => t.date <= asOf);
  const owed = Math.max(0, outstandingOf(rows, debtId));
  const fees = Math.min(owed, unpaidCharges(rows, debtId, asOf));
  return { owed, fees, borrowed: owed - fees };
}

/** What a payment of `amount` covers, the lender's interest and fees first, and what is left owed. */
export function paymentCovers(amount: Centavos, parts: OwedParts): { readonly fees: Centavos; readonly borrowed: Centavos; readonly left: Centavos } {
  const fees = Math.min(Math.max(0, amount), parts.fees);
  const borrowed = Math.min(Math.max(0, amount - fees), parts.borrowed);
  return { fees, borrowed, left: Math.max(0, parts.owed - fees - borrowed) };
}

/**
 * Interest stated on a payment that is really the lender's fees, already
 * owed.
 *
 * ── The case this is for, 27 September 2026 ──────────────────────────────
 *
 * PHP 4,302.06 owed on Maya Credit: PHP 4,000.00 borrowed and PHP 302.06 of
 * fees the lender added when it was borrowed, each already saved as a
 * charge. The owner paid PHP 4,302.06 and entered PHP 4,000.00 with
 * PHP 302.06 as "Interest included". The fees were counted a second time,
 * as interest, only PHP 3,697.94 came off the balance, and the Debt screen
 * said PHP 604.12 was still owed on a line the owner had just cleared: "why
 * I still have 600+ its confusing".
 *
 * Rule 5.6.2 is unchanged: interest stated on a payment is inside it and is
 * spending. This only catches stated interest that the fees already owed
 * account for, which can never be new interest, and returns the payment put
 * right: the whole of it off the balance, and the amount the owner meant
 * when the two they typed make up what was owed.
 */
export function feesAsInterest(
  amount: Centavos | null,
  outstanding: Centavos,
  interest: Centavos | null | undefined,
  unpaid: Centavos,
): { readonly amount: Centavos; readonly exact: boolean } | null {
  if (amount === null || !interest || interest <= 0 || unpaid <= 0 || interest > unpaid) return null;
  const typedApart = amount + interest === outstanding;
  return { amount: typedApart ? outstanding : amount, exact: typedApart || interest === unpaid };
}

/**
 * A payment typed the owner's way: what came off what was borrowed as the
 * amount, and the interest and fees as interest.
 *
 * ── The owner's words, 27 September 2026 ─────────────────────────────────
 *
 * Maya Credit owed PHP 4,302.06: PHP 4,000.00 borrowed and PHP 302.06 of
 * interest and fees Maya added when it was borrowed, already saved as
 * charges. "That should be 4000 only in the amount and the interest is
 * 302.06 ... it should know what is interest." Read as interest inside the
 * PHP 4,000.00, only PHP 3,697.94 came off and PHP 604.12 looked owed.
 *
 * When the interest stated is the interest and fees already in what is owed,
 * it is not new interest and it is not inside the amount: the payment is the
 * two together, one movement that clears both, and the interest and fees
 * stay counted once, as the charges they already are. Returned as the draft
 * to save: the whole payment as the amount, no interest. When the amount
 * alone already covers what is owed, the interest was inside it. Any other
 * payment comes back as it went in, so interest billed on top of what is owed
 * (never added as a charge) is read as it always was, rule 5.6.2.
 */
export function withFeesPaid(draft: Draft, transactions: readonly Transaction[]): Draft {
  if (draft.flow !== "Debt" || draft.debtEffect !== "repay" || !draft.debtId) return draft;
  const stated = draft.interest ?? 0;
  const amount = draft.amount ?? 0;
  if (stated <= 0 || amount < 0) return draft;
  const others = draft.id ? transactions.filter((t) => t.id !== draft.id) : transactions;
  const owed = outstandingOf(others, draft.debtId);
  const unpaid = unpaidCharges(others, draft.debtId, draft.date || undefined);
  if (unpaid <= 0 || stated > unpaid) return draft;
  // Nothing beside it: a payment of the interest and fees alone, when they are all that is left.
  if (amount === 0 && unpaid < owed) return draft;
  return { ...draft, amount: amount + stated <= owed ? amount + stated : amount, interest: null };
}

/**
 * "Paid 1000, 50 of it was interest" on a line whose interest and fees are
 * already in what is owed: ₱950.00 and ₱50.00. Beside a full ₱1,000.00 the
 * card made it one payment of ₱1,050.00, more than ever left the wallet (1
 * January 2027). `inside` is what the sentence said; on any other line the
 * interest is inside the amount already (`splitRepayment`).
 */
export function withInterestInside(draft: Draft, inside: boolean, transactions: readonly Transaction[]): Draft {
  const stated = draft.interest ?? 0;
  const amount = draft.amount ?? 0;
  if (!inside || draft.flow !== "Debt" || draft.debtEffect !== "repay" || !draft.debtId || stated <= 0 || amount <= stated) return draft;
  const unpaid = unpaidCharges(transactions, draft.debtId, draft.date || undefined);
  return unpaid > 0 && stated <= unpaid ? { ...draft, amount: amount - stated } : draft;
}

/**
 * A payment of what a line owes, shown the owner's way before it is saved:
 * what was borrowed as the amount and the interest and fees as interest
 * (PHP 4,000.00 + PHP 302.06 for PHP 4,302.06). Only a payment of the whole
 * of it, or with no amount yet, and only when interest and fees are in what
 * is owed; `withFeesPaid` makes it one payment again when it is saved.
 */
export function asAmountAndFees(draft: Draft, transactions: readonly Transaction[]): Draft {
  if (draft.flow !== "Debt" || draft.debtEffect !== "repay" || !draft.debtId || (draft.interest ?? 0) > 0) return draft;
  const parts = owedParts(transactions, draft.debtId, draft.date || undefined);
  if (parts.fees <= 0 || (draft.amount !== null && draft.amount !== parts.owed)) return draft;
  /*
   * Only interest and fees are left, with nothing borrowed under them: there
   * are no two parts, and an amount of ₱0.00 could not be saved ("paid 480
   * to Bank Loan" made a card that refused itself, 23 December 2026 sweep).
   */
  if (parts.borrowed <= 0) return { ...draft, amount: parts.owed };
  return { ...draft, amount: parts.borrowed, interest: parts.fees };
}

/** A payment whose interest was the lender's fees already owed, found in the ledger. */
export interface FeesCountedTwice {
  /** The payment, saved as what came off the balance. */
  readonly payment: Transaction;
  /** The interest saved with it, which was the fees. */
  readonly interest: Transaction;
  /** What the owner paid in all: the payment and its interest. */
  readonly paid: Centavos;
  /** What the Debt screen went on to say was still owed. */
  readonly leftShown: Centavos;
  /** A later payment of exactly that figure, which paid a balance that was never owed. */
  readonly followUp?: Transaction | undefined;
}

/**
 * Payments already saved with the lender's fees counted again as interest
 * (`feesAsInterest`), for the Debt screen to report. Nothing is changed: the
 * owner opens the rows and corrects them.
 */
export function feesCountedTwice(transactions: readonly Transaction[], debtId: string): FeesCountedTwice[] {
  const rows = transactions
    .filter((t) => t.debtId === debtId)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.recordNumber - b.recordNumber));
  const found: FeesCountedTwice[] = [];
  rows.forEach((payment, i) => {
    if (payment.debtEffect !== "repay") return;
    const interest = interestOf(payment, transactions);
    if (!interest || interest.amount <= 0) return;
    const prior = rows.slice(0, i).filter((t) => t.id !== interest.id);
    const owed = outstandingOf(prior, debtId);
    const unpaid = unpaidCharges(prior, debtId);
    const paid = payment.amount + interest.amount;
    if (!feesAsInterest(paid, owed, interest.amount, unpaid)?.exact) return;
    const leftShown = owed - payment.amount;
    const followUp = rows
      .slice(i + 1)
      .find((t) => t.debtEffect === "repay" && t.id !== payment.id && t.amount === leftShown && Math.abs(daysBetween(payment.date, t.date)) <= 7);
    found.push({ payment, interest, paid, leftShown, followUp });
  });
  return found;
}

/**
 * The lender's interest and fees typed as the fee for sending a payment.
 *
 * ── The case this is for, 2 December 2026 ────────────────────────────────
 *
 * A line owed what was borrowed plus the interest and fees the lender added
 * when it was borrowed, each already saved as a charge. The owner paid the
 * whole of it and typed the payment as a round amount with the rest in Fee.
 * A fee on a payment is the charge for sending it (rule 5.6.2 leaves it out
 * of what is owed), so only the round amount came off, the rest still looked
 * owed on a line just paid off, and the fee counted as spending a second
 * time: "look why theres owe but I allready paid etc fix this fix the debt".
 *
 * The same mistake as `feesAsInterest`, in the other box. Only when the two
 * together are exactly what was owed and the fee is no more than the fees
 * the lender added: a real charge for sending would leave that much owed,
 * and nobody pays a whole balance short by exactly their transfer fee.
 * Nothing is changed for the owner: the form and the card offer the fix,
 * and the Debt screen reports a saved one.
 */
export function lenderFeeAsFee(amount: Centavos | null, fee: Centavos, owed: Centavos, unpaid: Centavos): boolean {
  return amount !== null && amount > 0 && fee > 0 && unpaid > 0 && fee <= unpaid && amount + fee === owed;
}

/** What a payment whose fee was the lender's fees really was: the whole of what was owed, in its two parts. */
export interface FeeWasOwed {
  /** What was owed before it, which the amount and the fee make up. */
  readonly total: Centavos;
  /** The fee as typed. */
  readonly fee: Centavos;
  /** The payment the owner's way (`asAmountAndFees`): what was borrowed, and the interest and fees added. */
  readonly borrowed: Centavos;
  readonly fees: Centavos;
}

/** A payment being typed whose fee is the lender's fees already owed (`lenderFeeAsFee`), or null. */
export function feeWasOwed(draft: Draft, transactions: readonly Transaction[]): FeeWasOwed | null {
  if (draft.flow !== "Debt" || draft.debtEffect !== "repay" || !draft.debtId || (draft.interest ?? 0) > 0) return null;
  const edited = draft.id ? transactions.find((t) => t.id === draft.id) : undefined;
  const part = edited ? partOf(edited, transactions) : undefined;
  const others = draft.id ? transactions.filter((t) => t.id !== draft.id && t.id !== part?.id) : transactions;
  const asOf = draft.date || undefined;
  const rows = asOf ? others.filter((t) => t.date <= asOf) : others;
  const owed = outstandingOf(rows, draft.debtId);
  const unpaid = Math.min(owed, unpaidCharges(rows, draft.debtId, asOf));
  if (!lenderFeeAsFee(draft.amount, draft.fee, owed, unpaid)) return null;
  return { total: owed, fee: draft.fee, borrowed: owed - unpaid, fees: unpaid };
}

/** The payment put right: no fee, and the whole of what was owed in its two parts, saved as one (`withFeesPaid`). */
export function withFeeCounted(draft: Draft, found: FeeWasOwed): Draft {
  return { ...draft, amount: found.borrowed, interest: found.fees, fee: 0 };
}

/**
 * One figure read twice from a sentence: "paid (the line) (an amount) with
 * (a figure) fee" put the figure in both the interest and fees and the Fee
 * (owner's words of 2 December 2026, read on the device). Saved so, it left
 * the wallet twice. It is kept once, as one or the other:
 *
 *   the lender's fees, when they cover it and it is what they come to, or
 *   with the amount clears what is owed (`feesAsInterest`'s test): the Fee
 *   is cleared;
 *
 *   otherwise the charge for sending it ("from gcash with 15 fee"): the
 *   interest is cleared.
 */
export function feeReadTwice(draft: Draft, transactions: readonly Transaction[]): Draft {
  if (draft.flow !== "Debt" || draft.debtEffect !== "repay" || !draft.debtId || draft.fee <= 0 || draft.interest !== draft.fee) return draft;
  const asOf = draft.date || undefined;
  const rows = asOf ? transactions.filter((t) => t.date <= asOf) : transactions;
  const owed = outstandingOf(rows, draft.debtId);
  const unpaid = Math.min(owed, unpaidCharges(rows, draft.debtId, asOf));
  const lenders = unpaid >= draft.fee && ((draft.amount ?? 0) + draft.fee === owed || draft.fee === unpaid);
  return lenders ? { ...draft, fee: 0 } : { ...draft, interest: null };
}

/** A saved payment whose fee was the lender's fees (`lenderFeeAsFee`). */
export interface FeeLeftOwed {
  readonly payment: Transaction;
  /** What the Debt screen went on to say was still owed: the fee. */
  readonly leftShown: Centavos;
  /** What was owed before it, all of it paid. */
  readonly paid: Centavos;
  /** A later payment of exactly that figure, which paid a balance that was never owed. */
  readonly followUp?: Transaction | undefined;
}

/**
 * Payments already saved with the lender's fees typed as the fee for sending
 * them, for the Debt screen to report. Nothing is changed: the owner opens
 * the row and saves it again with the fee counted in the payment.
 */
export function feesLeftOwed(transactions: readonly Transaction[], debtId: string): FeeLeftOwed[] {
  const rows = transactions
    .filter((t) => t.debtId === debtId)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.recordNumber - b.recordNumber));
  const found: FeeLeftOwed[] = [];
  rows.forEach((payment, i) => {
    if (payment.debtEffect !== "repay" || payment.fee <= 0) return;
    const interest = interestOf(payment, transactions);
    if (interest && interest.amount > 0) return;
    const prior = rows.slice(0, i).filter((t) => t.id !== interest?.id);
    const owed = outstandingOf(prior, debtId);
    const unpaid = Math.min(owed, unpaidCharges(prior, debtId));
    if (!lenderFeeAsFee(payment.amount, payment.fee, owed, unpaid)) return;
    const leftShown = payment.fee;
    const followUp = rows
      .slice(i + 1)
      .find((t) => t.debtEffect === "repay" && t.amount === leftShown && Math.abs(daysBetween(payment.date, t.date)) <= 7);
    found.push({ payment, leftShown, paid: owed, followUp });
  });
  return found;
}

/**
 * `feesLeftOwed` for a debt the owner owes. None for a line kept on someone's
 * behalf or a debt owed to the owner: their payments are not the owner's to
 * a lender.
 */
export function feeFixesFor(debt: Debt, transactions: readonly Transaction[]): FeeLeftOwed[] {
  if (debt.kind !== "payable" || (debt.form ?? "credit-line") === "pass-through") return [];
  return feesLeftOwed(transactions, debt.id);
}

/**
 * Whether all of a payment due is a fee that only looks owed (`feeFixesFor`),
 * so a reminder of it would ask for money already paid. The owner, 2 December
 * 2026, with the Dashboard and the bell still saying the fee was to pay:
 * "nothing is change".
 */
export function dueIsFeeAsFee(amountDue: Centavos, found: readonly FeeLeftOwed[]): boolean {
  const shown = found.reduce((s, f) => s + (f.followUp ? 0 : f.leftShown), 0);
  return amountDue > 0 && shown > 0 && amountDue <= shown;
}

/** The record number as the app writes it, "#0042". */
function recordNo(row: Transaction): string {
  return `#${String(row.recordNumber).padStart(4, "0")}`;
}

/**
 * What to say about one payment found by `feeFixesFor`, in the same words on
 * the Dashboard, under the bell and on the Debt screen.
 */
export function feeFixWords(debt: Debt, found: FeeLeftOwed): { readonly title: string; readonly detail: string; readonly button: string } {
  const no = recordNo(found.payment);
  const lender = debt.counterparty || debt.name;
  const sum = `With the ${fmt(found.payment.amount)} it is exactly the ${fmt(found.paid)} you owed: ${lender}'s interest and fees, counted when they were added.`;
  const open = `Edit ${no} opens it with the fee counted in the payment. Check it and press Save: ${debt.name} then owes nothing for it.`;
  return {
    title: `${debt.name}: ${fmt(found.leftShown)} looks owed, but you paid it`,
    detail: found.followUp
      ? `${no} has it as the fee for sending the payment, so it did not come off, and ${recordNo(found.followUp)} paid ${fmt(found.followUp.amount)} on it again. ${sum} If ${recordNo(found.followUp)} did not really happen, bin it first. ${open}`
      : `${no} has it as the fee for sending the payment, so it did not come off, and it counts as spending a second time. ${sum} ${open}`,
    button: `Edit ${no}`,
  };
}

// ── One movement, two rows ────────────────────────────────────────────────

/**
 * The part a movement can carry, and the id suffix its row is given.
 *
 * A payment can have interest inside it (`interest`), and a borrowing can
 * have fees added on top of it (`charge`). Either way the owner made one
 * movement and the ledger holds two rows, so the second names the first in
 * `partOf`, and everything that shows the movement puts them back together.
 */
const PART_OF: Partial<Record<DebtEffect, { readonly part: DebtEffect; readonly suffix: string }>> = {
  repay: { part: "interest", suffix: "-interest" },
  draw: { part: "charge", suffix: "-charge" },
};

/** Whether `row` is the part saved with `parent`: its interest, or its fees. */
export function isPartOf(row: Transaction, parent: Transaction): boolean {
  const link = parent.debtEffect ? PART_OF[parent.debtEffect] : undefined;
  if (!link || row.id === parent.id || row.debtEffect !== link.part) return false;
  return row.partOf === parent.id || row.id === `${parent.id}${link.suffix}`;
}

/** The row saved as part of this movement, if there is one. */
export function partOf(parent: Transaction, transactions: readonly Transaction[]): Transaction | undefined {
  if (!parent.debtEffect || !PART_OF[parent.debtEffect]) return undefined;
  return transactions.find((t) => isPartOf(t, parent));
}

/** The movement a part belongs to: the payment an interest row came with, the borrowing a charge did. */
export function parentOf(row: Transaction, transactions: readonly Transaction[]): Transaction | undefined {
  if (row.debtEffect !== "interest" && row.debtEffect !== "charge") return undefined;
  const suffix = row.debtEffect === "interest" ? "-interest" : "-charge";
  /*
   * Its own link first, then the id it was saved under: a link naming no row
   * left the 1 September payment as two lines, "Interest only" and "Paid"
   * (19 October 2026 audit).
   */
  for (const id of [row.partOf, row.id.endsWith(suffix) ? row.id.slice(0, -suffix.length) : undefined]) {
    if (!id) continue;
    const parent = transactions.find((t) => t.id === id);
    if (parent && isPartOf(row, parent)) return parent;
  }
  return undefined;
}

/** Whether `row` is the interest split off the payment `payment`. */
export function isInterestOf(row: Transaction, payment: Transaction): boolean {
  return payment.debtEffect === "repay" && isPartOf(row, payment);
}

/** The interest row saved with this payment, if some of it was interest. */
export function interestOf(
  payment: Transaction,
  transactions: readonly Transaction[],
): Transaction | undefined {
  return payment.debtEffect === "repay" ? partOf(payment, transactions) : undefined;
}

/** The payment an interest row was split off, if it was. */
export function paymentOf(
  row: Transaction,
  transactions: readonly Transaction[],
): Transaction | undefined {
  return row.debtEffect === "interest" ? parentOf(row, transactions) : undefined;
}

/**
 * A debt movement as the owner made it: a payment with the interest inside
 * it, or a borrowing with the fees added on top of it.
 */
export interface DebtMovement {
  readonly row: Transaction;
  /** The interest or the fees saved with it. */
  readonly part?: Transaction | undefined;
  /** The whole movement: what was paid, or what was added to what is owed. */
  readonly total: Centavos;
}

/**
 * Rows with each movement's part folded into it.
 *
 * The Debt history listed "Interest ₱188.79" and "Paid back ₱2,500.00" as two
 * unrelated lines, when they were one ₱2,688.79 payment, and nothing on screen
 * said the two belonged together. Order is kept; a part whose movement is not
 * in `rows` stays a line of its own.
 */
export function movementsOf(rows: readonly Transaction[]): DebtMovement[] {
  const folded = new Set<string>();
  const byParent = new Map<string, Transaction>();
  for (const row of rows) {
    const parent = parentOf(row, rows);
    if (parent) {
      byParent.set(parent.id, row);
      folded.add(row.id);
    }
  }
  return rows
    .filter((row) => !folded.has(row.id))
    .map((row) => {
      const part = byParent.get(row.id);
      return { row, part, total: row.total + (part?.total ?? 0) };
    });
}

// ── Validation, rules D1, D3 ──────────────────────────────────────────────

export interface DebtValidation {
  readonly ok: boolean;
  /** Blocks the save. */
  readonly errors: readonly string[];
  /** Proceed-able. */
  readonly warnings: readonly string[];
}

export function validateDebtTransaction(
  draft: Pick<Transaction, "type" | "amount" | "debtId" | "debtEffect">,
  debt: Debt | undefined,
  outstanding: Centavos,
): DebtValidation {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (draft.type === "Debt") {
    // Rule D1: reject the save outright.
    if (!draft.debtId) errors.push("Pick which debt this belongs to.");
    if (!draft.debtEffect) errors.push("Pick what this does: draw, repay, interest or write-off.");
    if (draft.amount <= 0) errors.push("Amount must be more than ₱0.00.");
  }

  if (debt && draft.debtEffect === "repay" && draft.amount > outstanding) {
    const split = splitRepayment(draft.amount, outstanding);
    warnings.push(
      `Only ${fmt(split.principal)} is principal. The remaining ${fmt(split.interest)} will be recorded as interest.`,
    );
  }

  // Rule D3: warn, but allow the override.
  if (debt?.creditLimit && draft.debtEffect === "draw") {
    const available = debt.creditLimit - outstanding;
    if (draft.amount > available) {
      warnings.push(
        `This exceeds the ${fmt(debt.creditLimit)} limit on ${debt.name} by ${fmt(draft.amount - available)}.`,
      );
    }
  }

  return { ok: errors.length === 0, errors, warnings };
}

// ── Due dates, rule D6 ────────────────────────────────────────────────────

export interface DebtAlert {
  readonly position: DebtPosition;
  readonly severity: "warn" | "over";
  readonly message: string;
}

/** Debts due within 7 days, or already overdue. */
export function debtAlerts(
  positions: readonly DebtPosition[],
  asOf: IsoDate = today(),
): DebtAlert[] {
  const out: DebtAlert[] = [];

  for (const p of positions) {
    if (p.status !== "open" || !p.debt.dueDate) continue;
    const days = daysBetween(asOf, p.debt.dueDate);

    if (days < 0) {
      out.push({
        position: p,
        severity: "over",
        message: `${p.debt.name} is ${Math.abs(days)} day${Math.abs(days) === 1 ? "" : "s"} overdue, ${fmt(p.outstanding)} outstanding.`,
      });
    } else if (days <= 7) {
      out.push({
        position: p,
        severity: "warn",
        message: `${p.debt.name} is due in ${days} day${days === 1 ? "" : "s"}, ${fmt(p.outstanding)} outstanding.`,
      });
    }
  }

  return out;
}

// ── Which way the money moves, by direction ─────────────────────────────────

const PAYABLE_EFFECTS: readonly DebtEffect[] = ["draw", "charge", "repay", "interest", "writeoff"];
const RECEIVABLE_EFFECTS: readonly DebtEffect[] = ["lend", "collect", "writeoff"];

/**
 * The effects a debt can take.
 *
 * The form offered draw, repay, interest and write-off for every debt, so
 * money lent to a friend could be recorded as a "draw": the wallet went up
 * (a draw lands money in an account) and so did what they owed you, and the
 * same PHP 500 was counted twice. Money owed to you is lent and collected.
 * Interest on it would be income, not spending, so it is not offered.
 */
export function effectsFor(kind: DebtKind): readonly DebtEffect[] {
  return kind === "payable" ? PAYABLE_EFFECTS : RECEIVABLE_EFFECTS;
}

/**
 * The effects offered as choices, which is fewer than the ones allowed.
 *
 * "Interest only" was a payment that was all interest, and a payment says
 * that itself now ("Interest included"), so a new entry is offered Borrowed,
 * Charge added, Paid and Waived. A saved interest row being corrected still
 * shows its own effect, or the form would open with nothing chosen.
 */
export function choicesFor(
  kind: DebtKind,
  current?: DebtEffect | undefined,
  form?: DebtForm | undefined,
): readonly DebtEffect[] {
  if (kind === "receivable") return RECEIVABLE_EFFECTS;
  // Money held for someone takes no charges: nobody is lending it.
  const base: DebtEffect[] = form === "pass-through" ? ["draw", "repay", "writeoff"] : ["draw", "charge", "repay", "writeoff"];
  return current && !base.includes(current) && PAYABLE_EFFECTS.includes(current) ? [...base, current] : base;
}

const sameText = (a: string): string => a.trim().toLowerCase();

/**
 * The debt a spending row's item names, if any.
 *
 * The Excel filed the Maya Credit bill under Bills, and that habit carries
 * over: the money leaves the wallet, counts as spending, and what is owed
 * never comes down. The item naming the debt is the tell. A name shorter
 * than six letters is only matched exactly, so "Joy" does not catch "Joyride".
 */
export function debtNamedBy(debts: readonly Debt[], item: string): Debt | undefined {
  const said = sameText(item);
  if (!said) return undefined;
  // An exact name is never ambiguous, whatever else the row reads like.
  const exact = debts.find((d) => sameText(d.name) === said);
  if (exact) return exact;

  /**
   * Two debts owed to the same person: "Tita loan" and "Tita loan 2".
   *
   * The loose match returned whichever came first, so a payment on the second
   * was offered against the first and the balance of a debt nobody was paying
   * came down. Two loose matches and no exact one means the row has to say
   * which, so nothing is offered and the form asks.
   */
  const loose = debts.filter((d) => {
    const name = sameText(d.name);
    return name.length >= 6 && said.includes(name);
  });
  return loose.length === 1 ? loose[0] : undefined;
}

/**
 * An account renamed in Settings, carried into the debts that move through it.
 *
 * The rows are renamed by `renameAccount`. A debt names its account too, and
 * left on the old name, "Record payment" filled in a wallet that no longer
 * existed: the payment saved against a name with no account behind it, and
 * that name's balance went negative on no screen at all.
 */
export function renameDebtAccount(debts: readonly Debt[], from: string, to: string): Debt[] {
  return debts.map((d) =>
    d.wallet === from || d.counterparty === from
      ? {
          ...d,
          wallet: d.wallet === from ? to : d.wallet,
          counterparty: d.counterparty === from ? to : d.counterparty,
        }
      : d,
  );
}

/** Spending rows that name a debt: payments or loans filed as spending. */
export function paymentsFiledAsSpending(
  debts: readonly Debt[],
  transactions: readonly Transaction[],
): { readonly debt: Debt; readonly row: Transaction }[] {
  const out: { debt: Debt; row: Transaction }[] = [];
  if (debts.length === 0) return out;
  for (const row of transactions) {
    if (row.type !== "Spending") continue;
    const debt = debtNamedBy(debts, row.item);
    if (debt) out.push({ debt, row });
  }
  return out;
}

// ── When the next payment falls due ────────────────────────────────────────

export type DueBasis = "due-day" | "billing" | "schedule" | "last-payment" | "borrowed" | "none";

export interface DebtDue {
  readonly position: DebtPosition;
  /** The next payment date. Undefined when nothing is owed or there is no rhythm to go by. */
  readonly nextDue?: IsoDate | undefined;
  /** Negative when late. */
  readonly daysToDue?: number | undefined;
  /** How the date was worked out, so the screen can say "going by the last payment". */
  readonly basis: DueBasis;
  /** A loan's instalment; otherwise everything outstanding. Never more than is owed. */
  readonly amountDue: Centavos;
  /**
   * The last payment as it was made: `amount` is all of it, interest
   * included, and `interest` is the part of it that was interest. The card
   * said "Last payment PHP 2,500.00" for a PHP 2,688.79 payment.
   */
  readonly lastPayment?:
    | { readonly date: IsoDate; readonly amount: Centavos; readonly interest: Centavos }
    | undefined;
  /** When the balance now owed began: the first movement after it was last at zero. */
  readonly since?: IsoDate | undefined;
  /**
   * The bill, on a line with a billing day: the last billing day, what was
   * owed on it and is not yet paid, and the next billing day.
   */
  readonly bill?: { readonly last?: IsoDate | undefined; readonly billed: Centavos; readonly next: IsoDate } | undefined;
}

/**
 * A payment this close before a due day is taken as paying that due day.
 * Paying Maya Credit on the 30th for a bill due on the 3rd is on time, and
 * without this the 3rd would be reported late.
 */
const PAID_AHEAD_DAYS = 20;
/** A balance begun this close to a due day is first due the month after. */
const FIRST_DUE_DAYS = 14;

function onDay(year: number, month: number, day: number): IsoDate {
  return makeDate(year, month, Math.min(Math.max(1, day), daysInMonth(year, month)));
}

function monthAfter(date: IsoDate, day: number): IsoDate {
  const index = getYear(date) * 12 + getMonth(date); // the month after, zero-based
  return onDay(Math.floor(index / 12), (index % 12) + 1, day);
}

/** The first date after `from` that falls on `day` of its month. */
function nextOnDay(from: IsoDate, day: number): IsoDate {
  const same = onDay(getYear(from), getMonth(from), day);
  return same > from ? same : monthAfter(from, day);
}

/**
 * When money borrowed on `date` from a line with a billing day falls due:
 * it goes on the bill that closes on or after that day, due on the due day
 * after it. Null for a line with no billing day. "Can I borrow before my
 * salary, my loan is paid on the 6th" (19 October 2026).
 */
export function dueIfBorrowedOn(debt: Debt, date: IsoDate): IsoDate | null {
  const billing = debt.billingDay;
  if (billing === undefined || billing < 1 || billing > 31) return null;
  const thisBill = onDay(getYear(date), getMonth(date), billing);
  const bill = thisBill >= date ? thisBill : monthAfter(date, billing);
  return dueAfterBill(debt, bill);
}

/**
 * When a bill that closes on `bill` must be paid, for any lender, as its own
 * terms say: so many days after it closes, or the first due day after it.
 * With no due date of its own, or a due day that is the closing day, it is
 * due the day it closes.
 *
 * Everything borrowed, charged and paid between one closing and the next
 * adds up to one bill on the closing day (owner, 17 November 2026:
 * "Everything credit or loan in the span of ... November it will be paid in
 * billing date"). The owner's Maya statement reads the same way: coverage 7
 * October to 6 November, the borrowing, its fees and the repayment inside
 * it, a total due of what was left, payable 15 days after it closed.
 *
 * Two readings this replaced, both of which moved the same money a month on:
 *   - No due date set: due on the closing day before the bill closed, and
 *     a month later once it had.
 *   - The due day on the closing day (Maya Credit set to the 6th for both):
 *     due on the 6th of the month after, 50 days from a borrowing whose
 *     lender wanted it in 35. Read as the owner says it, due on the billing
 *     date, it can only be early, never late.
 */
export function dueAfterBill(debt: Debt, bill: IsoDate): IsoDate {
  const after = debt.dueAfterDays;
  if (after !== undefined && after >= 1 && after <= 60) return addDays(bill, after);
  const day = debt.dueDay && debt.dueDay >= 1 && debt.dueDay <= 31 ? debt.dueDay : undefined;
  return day !== undefined && day !== debt.billingDay ? nextOnDay(bill, day) : bill;
}

/**
 * When the next payment on a debt is due, and how much.
 *
 * ── Why this replaced the fixed due date ─────────────────────────────────
 *
 * Rule D6 only knew `dueDate`, one date that nothing in the app could set,
 * so no debt was ever reported due. The Debt screen did project a date, a
 * month after the last repayment, and printed it without judging it: Maya
 * Credit read "next due September 3, 2026" on September 15 with nothing
 * saying that was twelve days ago.
 *
 * In order:
 *
 *   1. A loan with a schedule: its next instalment.
 *   2. A due day: the first one after the last payment, skipping one a
 *      payment was made for in the twenty days before it.
 *   3. A credit line: a month after the last payment, or after the balance
 *      began if nothing has been paid since.
 *   4. Money borrowed from or lent to a person, with no due day: none. A
 *      handshake has no schedule, and inventing one would nag.
 */
export function debtDue(
  position: DebtPosition,
  transactions: readonly Transaction[],
  asOf: IsoDate,
): DebtDue {
  const { debt } = position;
  const paying: DebtEffect = debt.kind === "payable" ? "repay" : "collect";

  let balance = 0;
  let since: IsoDate | undefined;
  let lastPayment: { date: IsoDate; amount: Centavos; interest: Centavos } | undefined;
  const rows = rowsFor(transactions, debt.id);
  for (const t of rows) {
    if (t.debtEffect === undefined) continue;
    const before = balance;
    balance += owedChange(t);
    if (before <= 0 && balance > 0) since = t.date;
    if (t.debtEffect === paying) {
      const interest = interestOf(t, rows)?.amount ?? 0;
      lastPayment = { date: t.date, amount: t.amount + interest, interest };
    }
  }

  const none: DebtDue = { position, basis: "none", amountDue: 0, lastPayment, since };
  if (position.status !== "open" || position.outstanding <= 0) return none;

  const withDate = (nextDue: IsoDate, basis: DueBasis, amountDue: Centavos): DebtDue => ({
    position,
    nextDue,
    daysToDue: daysBetween(asOf, nextDue),
    basis,
    amountDue: Math.min(amountDue, position.outstanding),
    lastPayment,
    since,
  });

  const form = debt.form ?? "credit-line";
  if (form === "term-loan") {
    const schedule = loanSchedule(position, asOf);
    // The last one is whatever is left: an equal share rounded down would leave a centavo owed for good.
    if (schedule?.nextDue) return withDate(schedule.nextDue, "schedule", schedule.remaining === 1 ? position.outstanding : schedule.monthlyPayment);
  }

  // A payment made for this balance, rather than for one already cleared.
  const paidSince = lastPayment && (!since || lastPayment.date >= since) ? lastPayment : undefined;
  const anchor = paidSince?.date ?? since;
  if (!anchor) return none;

  /*
   * A billing day: the bill is what was owed when it closed, less what has
   * been paid since, due when `dueAfterBill` says. Borrowed after it, it
   * goes on the next bill. Before a bill closes, what is owed is due when
   * that bill will be.
   */
  const billing = debt.billingDay;
  if (billing !== undefined && billing >= 1 && billing <= 31) {
    const thisMonth = onDay(getYear(asOf), getMonth(asOf), billing);
    const lastBill = thisMonth <= asOf ? thisMonth : onDay(getYear(addMonths(asOf, -1)), getMonth(addMonths(asOf, -1)), billing);
    const nextBill = nextOnDay(asOf, billing);
    let owedAtBill = 0;
    let paidAfter = 0;
    for (const t of rows) {
      if (t.date <= lastBill) owedAtBill += owedChange(t);
      else if (t.debtEffect === paying || t.debtEffect === "writeoff") paidAfter += t.amount;
    }
    const billed = Math.max(0, owedAtBill - paidAfter);
    const bill = { last: lastBill, billed, next: nextBill };
    /*
     * The bill before stays due until it is paid: on its due day it is due
     * today, and late after. With the due day on the billing day, the new
     * bill took it in and the date moved a month on, so an unpaid bill was
     * never due or late (19 October 2026 audit).
     */
    /*
     * The oldest bill still unpaid, up to two years back, so a late one stays
     * late: with three, a bill five months late read as two months late (1
     * January 2027 sweep, on days ahead). One not due yet counts too: with a long time to pay (45 days
     * after it closes) it is still open when the next bill closes, and
     * folding it into that bill moved its date a month on.
     */
    const oldest = since === undefined ? 3 : Math.min(24, Math.max(3, Math.ceil(daysBetween(since, lastBill) / 30)));
    for (let back = oldest; back >= 1; back -= 1) {
      const closed = addMonths(lastBill, -back);
      const prevBill = onDay(getYear(closed), getMonth(closed), billing);
      const prevDue = dueAfterBill(debt, prevBill);
      let owedPrev = 0;
      let paidPrev = 0;
      for (const t of rows) {
        if (t.date <= prevBill) owedPrev += owedChange(t);
        else if (t.date <= asOf && (t.debtEffect === paying || t.debtEffect === "writeoff")) paidPrev += t.amount;
      }
      const unpaidPrev = Math.max(0, owedPrev - paidPrev);
      if (unpaidPrev > 0) return { ...withDate(prevDue, "billing", unpaidPrev), bill: { last: prevBill, billed: unpaidPrev, next: lastBill } };
    }
    // The bill that closed and is not paid yet; otherwise what is owed now, on the bill still to close.
    if (billed > 0) return { ...withDate(dueAfterBill(debt, lastBill), "billing", billed), bill };
    return { ...withDate(dueAfterBill(debt, nextBill), "billing", position.outstanding), bill };
  }

  const day = debt.dueDay ?? (debt.dueDate ? getDay(debt.dueDate) : undefined);
  if (day !== undefined && day >= 1 && day <= 31) {
    let next = nextOnDay(anchor, day);
    const gap = daysBetween(anchor, next);
    // Paid within the twenty days before it: that due day is covered. Begun
    // within the fortnight before it: the balance is first due the month after.
    if (paidSince ? gap <= PAID_AHEAD_DAYS : gap < FIRST_DUE_DAYS) {
      next = monthAfter(next, day);
    }
    return withDate(next, "due-day", position.outstanding);
  }

  /*
   * On behalf has no schedule either: money held for someone was given a due
   * date a month on, reserved in safe to spend and flagged as due (19 October
   * 2026 audit).
   */
  if (form === "informal" || form === "pass-through") return none;
  return withDate(addMonths(anchor, 1), paidSince ? "last-payment" : "borrowed", position.outstanding);
}

/** Payments late or due within `days`, soonest first. */
export function duesWithin(dues: readonly DebtDue[], days = 7): DebtDue[] {
  return dues
    .filter((d) => d.daysToDue !== undefined && d.daysToDue <= days)
    .sort((a, b) => (a.daysToDue ?? 0) - (b.daysToDue ?? 0));
}

/**
 * The bill a movement on this day goes on: the first day the bill closes on
 * or after it. Borrowed on the day it closes, it is on that bill, the same
 * cut `debtDue` makes.
 */
export function billClosingFor(date: IsoDate, billingDay: number): IsoDate {
  const same = onDay(getYear(date), getMonth(date), billingDay);
  return same >= date ? same : monthAfter(date, billingDay);
}

/**
 * Which bill a payment is for, on a line with a billing day: ", for the bill
 * that closed September 6, 2026", or the one still to close. Empty on a line
 * without one.
 */
export function billWords(due: DebtDue): string {
  if (!due.bill) return "";
  return due.bill.billed > 0 && due.bill.last
    ? `, for the bill that closed ${formatMedium(due.bill.last)}`
    : `, for the bill that closes ${formatMedium(due.bill.next)}`;
}

/** "going by the last payment", for a date that was worked out rather than set. */
export function basisWords(basis: DueBasis): string {
  switch (basis) {
    case "last-payment":
      return "a month after the last payment";
    case "borrowed":
      return "a month after it was borrowed";
    case "schedule":
      return "the loan's schedule";
    case "due-day":
      return "the day its payment is due";
    case "billing":
      return "the day its bill closes";
    default:
      return "";
  }
}

// ── How fast it is moving ──────────────────────────────────────────────────

export interface DebtPace {
  /** Borrowed, or lent, in the last 30 days. */
  readonly added30: Centavos;
  /** Paid down, or collected, in the last 30 days. */
  readonly paid30: Centavos;
  /** Charges the lender added in the last 30 days. */
  readonly charged30: Centavos;
  /** A month's payments, averaged over the last three months. 0 when none. */
  readonly monthlyPayment: Centavos;
  /** Months to clear at that rate, or null when nothing is being paid. */
  readonly monthsToClear: number | null;
}

/**
 * Whether a debt is shrinking, and how long it has left at this rate.
 *
 * Not a forecast: a statement about the last three months, said as one.
 */
export function debtPace(
  position: DebtPosition,
  transactions: readonly Transaction[],
  asOf: IsoDate,
): DebtPace {
  const month = addDays(asOf, -30);
  const quarter = addDays(asOf, -90);
  let added30 = 0;
  let paid30 = 0;
  let charged30 = 0;
  let paid90 = 0;
  for (const t of rowsFor(transactions, position.debt.id)) {
    if (t.date > asOf || t.debtEffect === undefined) continue;
    if (INCREASING.has(t.debtEffect) && t.date > month) added30 += t.amount;
    if (t.debtEffect === "charge" && t.date > month) charged30 += t.amount;
    if (DECREASING.has(t.debtEffect)) {
      if (t.date > month) paid30 += t.amount;
      if (t.date > quarter) paid90 += t.amount;
    }
  }
  const monthlyPayment = Math.round(paid90 / 3);
  return {
    added30,
    paid30,
    charged30,
    monthlyPayment,
    monthsToClear:
      monthlyPayment > 0 && position.outstanding > 0
        ? Math.ceil(position.outstanding / monthlyPayment)
        : null,
  };
}

/** Next due date for a monthly debt with no explicit date set. */
export function projectNextDue(
  position: DebtPosition,
  transactions: readonly Transaction[],
): IsoDate | undefined {
  if (position.debt.dueDate) return position.debt.dueDate;

  const repayments = rowsFor(transactions, position.debt.id).filter(
    (t) => t.debtEffect === "repay",
  );
  const last = repayments.at(-1);
  return last ? addMonths(last.date, 1) : undefined;
}

/**
 * A debt saved into the list: in its place when it is already there (an
 * archived person reopened by being named again), at the end when it is new.
 * Appending a reopened one listed it twice under one id.
 */
export function withDebt(credits: readonly Debt[], debt: Debt): Debt[] {
  return credits.some((c) => c.id === debt.id) ? credits.map((c) => (c.id === debt.id ? debt : c)) : [...credits, debt];
}
