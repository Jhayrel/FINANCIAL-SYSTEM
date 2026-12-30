/**
 * A month in brief, and what is safe to spend in what is left of it.
 *
 * ── What it is for ─────────────────────────────────────────────────────────
 *
 * The owner's workbook ended its Insights sheet with a block its VBA wrote
 * out: the budget, the balances, the spending against each track, the top
 * categories, the bills paid and still to come, and a daily allocation that
 * closed on one sentence, "After bills (Php 358), spend under Php 65 daily".
 * That sentence is the one that changes what happens today, and nothing in
 * the app said it.
 *
 * This works the same questions out from the ledger, once, for the Dashboard
 * and Insights both, so the two screens cannot give different answers.
 *
 * ── Safe to spend ──────────────────────────────────────────────────────────
 *
 *   free     = what the spending wallets hold
 *              − bills and subscriptions still due this month
 *              − debt payments due before the month ends
 *   safe     = free, never below zero
 *   today    = (safe + what today already spent) ÷ the days left, today
 *              included, less what today already spent
 *   after    = safe ÷ the days after today
 *
 * The owner, 6 October 2026: "5000 money then 1700 alloted for subscription
 * and bills then I have 3,300 safe to spend and the safe to spend today
 * is ... make it accurate based on real things". Safe to spend is the money
 * that is there, less what is already promised to bills, subscriptions and
 * lenders. Until then the spending budget could lower it, so the Dashboard
 * said one figure and the chat, reading the wallets, another (₱297.95 a day
 * against ₱201.13 on 6 October). The budget is a plan, not money: it is
 * still worked out (`budgetLeft`, `budgetPerDay`) and said beside the figure
 * when it is the tighter of the two, but it no longer changes it.
 *
 * Today is a share, not a rate. Spending ₱3,201.00 in the morning used to
 * divide what was left by every day still to come, today included, so the
 * day's figure dropped for the whole month and never said today was spent.
 * Now today's share is set from what the wallets held before today's
 * spending, today's spending comes out of it, and the rest of the month
 * gets the rest.
 *
 * Only spending is put back for today's share. Money that moved today
 * without being spent (income, a transfer to savings, money paid for someone
 * and paid back) changes every day's share alike, as it changes what is
 * there for all of them: on 6 October the father's ₱599.00 out and ₱600.00
 * back moved today's share by under a centavo a day. A bill, subscription or
 * debt payment paid today is not today's spending either: it was set aside
 * already, and paying it leaves the wallets and what is set aside alike.
 *
 * ── It has to last 30 days ─────────────────────────────────────────────────
 *
 * Near a month's end the figure spread everything over the few days left,
 * so on the 28th all the money read as spendable in three days and the 1st
 * started with next month's bills and nothing to pay them (owner, 2 December
 * 2026: "what if you still dont have income ... Fix the logic and improve
 * it"). The money now has to last 30 days from today, today included, or to
 * the month's end when that is later (`lastsUntilFor`). What falls due in
 * those days after the month ends is held back too (`reservedAhead`): next
 * month's bills, debt payments, plans counted in safe to spend and a share
 * of its allocations. Income is counted once it is in the wallets, never
 * before. The window moves on a day at a time, so while nothing comes in
 * each day's figure is a little lower than the one before, instead of a
 * cliff on the 1st.
 *
 * Savings are left out: they are not meant to be spent from. The bills are the
 * Budget screen's own list (`monthBills`) and the debt dates are the Debt
 * screen's (`debtDue`), so what is set aside here is what those screens show.
 * Rounded down, so a daily figure never promises a centavo that is not there.
 */

import { budgetRaises, gentle, trackRaiseWords } from "./budgetRaise";
import { plansCoveredToday, plansSetAside, viewOf } from "./planner";
import { wholeRows } from "./covers";
import { learnPatterns } from "./allocation";
import { totalSavingsBalance, totalWalletBalance } from "./balances";
import { assessMonthFor } from "./budget";
import { monthBills, phaseOf, type MonthBill, type MonthBills, type MonthPhase } from "./budgetView";
import { debtDue, positionsOf, type Debt, type DebtKind, type DueBasis } from "./debt";
import { addDays, daysBetween, daysInMonth, firstOfMonth, getDay, lastOfMonth, monthName } from "./dates";
import { formatMoney as money, type Centavos } from "./money";
import { costByKind } from "./kinds";
import { allocatedIn, lineFor, linesIn, monthAllocations, type MonthAllocations } from "./monthAllocation";
import { incomeToCome } from "./incomeBudget";
import { median } from "./usualIncome";
import { monthTotals, totalsFor } from "./totals";
import type { Budgets, IsoDate, ReferenceLists, Transaction } from "./types";

type Tracks = ReturnType<typeof assessMonthFor>;

export interface KindLine {
  readonly name: string;
  readonly amount: Centavos;
  /** The same kind of spending in the month before. */
  readonly lastMonth: Centavos;
}

export interface DueDebt {
  readonly debtId: string;
  readonly name: string;
  readonly kind: DebtKind;
  readonly amount: Centavos;
  readonly dueOn: IsoDate;
  /** Negative when late. */
  readonly daysToDue: number;
  readonly basis: DueBasis;
}

export interface HabitSpend {
  readonly name: string;
  /** What it usually costs. */
  readonly amount: Centavos;
  /** When it usually comes round next, going by how often it has. Today when that is already past. */
  readonly nextOn: IsoDate;
}

/** Something due after the month ends that today's money has to keep (2 December 2026). */
export interface AheadDue {
  readonly kind: "bill" | "debt" | "plan" | "allocation";
  readonly name: string;
  readonly amount: Centavos;
  /** When it falls due; for an allocation, the last day of the 30 it is held for. */
  readonly dueOn: IsoDate;
}

/** How many days the money has to last, today included (2 December 2026). */
export const LASTS_DAYS = 30;

/** The last day the money has to last to: 30 days from today, today included, or the month's end when that is later. */
export function lastsUntilFor(asOf: IsoDate): IsoDate {
  const end = lastOfMonth(Number(asOf.slice(0, 4)), Number(asOf.slice(5, 7)));
  const far = addDays(asOf, LASTS_DAYS - 1);
  return far > end ? far : end;
}

export interface SafeToSpend {
  /** The days the money has to last, today included: 30, or the month's days left when more (`lastsUntil`). */
  readonly daysLeft: number;
  /** The days left in the month, today included. */
  readonly monthDaysLeft: number;
  /** The last of those days. */
  readonly lastsUntil: IsoDate;
  /** What falls due after the month ends and by `lastsUntil`: next month's first days. 0 with none. */
  readonly reservedAhead: Centavos;
  /** Those, due order. */
  readonly ahead: readonly AheadDue[];
  /** What of `safe` is this month's: its share of the days, for the budget to be measured against. */
  readonly untilMonthEnd: Centavos;
  readonly wallets: Centavos;
  readonly reservedBills: Centavos;
  readonly reservedDebt: Centavos;
  /**
   * What is left of the Planner's plans counted in safe to spend this month:
   * open, "Count it in safe to spend" on, due this month or overdue, not
   * saved in a goal (docs/16-PLANNER.md, P5). 0 with none.
   */
  readonly reservedPlans: Centavos;
  /** Those plans, due order, each with what is left of it. */
  readonly plansDue: readonly { readonly id: string; readonly title: string; readonly left: Centavos; readonly due: IsoDate }[];
  /**
   * What the month's allocations still hold (docs/17-ALLOCATIONS.md, A5): a
   * plan of the same kind held inside one, never twice. Absent with none.
   */
  readonly reservedAllocations?: Centavos;
  /** The month's allocations, each with what it holds; absent with none. */
  readonly allocations?: MonthAllocations;
  /** Wallets less everything still due. Negative when they cannot cover it. */
  readonly free: Centavos;
  /** What is left of the spending budget, or null with none set. Negative when over. */
  readonly budgetLeft: Centavos | null;
  /** What the spending budget leaves a day, the Budget screen's figure. Null with none set; 0 when over. */
  readonly budgetPerDay: Centavos | null;
  /** Wallets less what is still due, next month's first days included, never below zero: safe to spend until `lastsUntil`. */
  readonly safe: Centavos;
  /** Safe to spend today: today's share less what today already spent, never below zero. */
  readonly perDay: Centavos;
  /** Today's share, set from what the wallets held before today's spending. */
  readonly todayShare: Centavos;
  /** Spent today out of the spending wallets, bills and subscriptions apart (they are set aside already). */
  readonly spentToday: Centavos;
  /** What plans that were set aside covered of today's spending, already left out of `spentToday`. */
  readonly plansCoveredToday?: Centavos | undefined;
  /** How far today's spending went past today's share. 0 when it did not. */
  readonly overToday: Centavos;
  /** A day from tomorrow: what is safe over the days after today. 0 on the month's last day. */
  readonly perDayAfter: Centavos;
  /**
   * Which is tighter. The wallets set the figure; "budget" says the spending
   * budget leaves less than they do, so it is said beside it.
   */
  readonly limitedBy: "wallets" | "budget";
  /** Spending that usually comes round before the month ends. Shown, not set aside. */
  readonly habits: readonly HabitSpend[];
  /**
   * Safe to spend as if no plan and no allocation were held back: the money
   * the wallets hold now, less only the bills, debt payments and next
   * month's first days. For plans made ahead of money still to come (owner,
   * 8 December 2026: "I plan to buy groceries this month but I haven't
   * received the money ... I cannot see my actual usable"). Shown beside
   * safe to spend, never instead of it. Absent when nothing is held back,
   * and when the bills alone take everything, since it would be 0 too.
   */
  readonly beforePlans?: BeforePlans | undefined;
}

/**
 * `SafeToSpend.beforePlans`, with its day figures: what the wallets hold
 * after this month's bills and debt payments alone, over the days left in
 * the month. Plans and allocations are not held, nor is anything due among
 * next month's first days (`ahead`), so a plan or allocation paid today is
 * spending today here. The owner, 15 December 2026: "where the daily safe to
 * spend that doesn't include plans or etc like before?" It still held next
 * month's dues, so it vanished whenever those took everything.
 */
export interface BeforePlans {
  /** Plans held back in safe to spend, this month's and next month's first days', not held here. */
  readonly plans: Centavos;
  /** Allocations, the same way. */
  readonly allocations: Centavos;
  /** Bills and debt payments among next month's first days, not held here. */
  readonly ahead: Centavos;
  /** The three together: what safe to spend holds that this does not. */
  readonly held: Centavos;
  /** Wallets less this month's bills and debt payments still to pay. */
  readonly safe: Centavos;
  readonly perDay: Centavos;
  readonly perDayAfter: Centavos;
}

export interface MonthBrief {
  readonly year: number;
  readonly month: number;
  readonly phase: MonthPhase;
  readonly daysInMonth: number;
  /** Today included. 0 for a month that is over, every day for one ahead. */
  readonly daysLeft: number;
  /** Rule 3.6's two tracks and their sum, exactly as the Budget screen judges them. */
  readonly tracks: Tracks;
  readonly cameIn: Centavos;
  readonly wentOut: Centavos;
  /** What came in less what went out. */
  readonly kept: Centavos;
  /** At the end of a month that is over; today for this month and any ahead. */
  readonly wallets: Centavos;
  readonly savings: Centavos;
  /** The largest kinds of spending, with the month before beside each. */
  readonly kinds: readonly KindLine[];
  /** Every kind this month, largest first, then those the month before had and this one has not yet, at zero. */
  readonly allKinds: readonly KindLine[];
  readonly bills: MonthBills;
  /** This month only: debt payments late, or due before it ends. */
  readonly debts: readonly DueDebt[];
  /** This month only. */
  readonly safe: SafeToSpend | null;
  /** Plain sentences, each a figure and what it is measured against. */
  readonly notes: readonly string[];
  /**
   * Of those, the ones that need doing something about: over a budget, past
   * today's share, more due than held. The Dashboard shows only these, since
   * its lines already say the rest (6 October 2026: "make it clean").
   */
  readonly warnings: readonly string[];
}

const TOP_KINDS = 6;
const HABITS = 3;

/**
 * What the spending wallets can still pay this month: safe to spend with the
 * plans counted in it added back, so the wallets less the bills and debt
 * payments still due.
 *
 * A plan counted in safe to spend is still spending the budget has to carry,
 * so a budget is measured against this, never against safe to spend alone.
 * Against safe to spend, a PHP 8,000.00 plan counted read as "the budget is
 * PHP 8,000.00 more than your money can cover; lower it", and the Budget
 * screen said "Raise it" for the same plan two lines up (owner, 27 October
 * 2026: "what if I click in plan safe to spend or not safe to spend off").
 * Counting a plan or not moves safe to spend, never this.
 */
export function spendable(safe: { readonly safe: Centavos; readonly wallets?: Centavos; readonly reservedBills?: Centavos; readonly reservedDebt?: Centavos; readonly reservedPlans?: Centavos; readonly reservedAllocations?: Centavos | undefined; readonly reservedAhead?: Centavos | undefined }): Centavos {
  // Allocations are spending the budget carries too, added back like the plans (A5).
  if (safe.wallets === undefined || safe.reservedBills === undefined || safe.reservedDebt === undefined || (!safe.reservedPlans && !safe.reservedAllocations)) return Math.max(0, safe.safe);
  // What falls due after the month ends is not the budget's, but the money has to keep it (2 December 2026).
  return Math.max(0, safe.wallets - safe.reservedBills - safe.reservedDebt - (safe.reservedAhead ?? 0));
}

/**
 * How much more the spending budget promises than the money can pay, or 0
 * (`spendable`: safe to spend, plus the plans counted in it).
 *
 * Said only when it is more than a day's share: "it promises ₱14.61 more
 * than your money" under a ₱116.80 day was a warning about nothing, and the
 * owner called the card too messy (26 October 2026). The Dashboard, the
 * bell and the chat all ask here, so they agree.
 */
export function budgetBeyondMoney(safe: {
  readonly safe: Centavos;
  readonly budgetLeft: Centavos | null;
  readonly wallets: Centavos;
  readonly todayShare?: Centavos | undefined;
  readonly reservedBills?: Centavos;
  readonly reservedDebt?: Centavos;
  readonly reservedPlans?: Centavos;
  readonly reservedAllocations?: Centavos | undefined;
  readonly reservedAhead?: Centavos | undefined;
}): Centavos {
  if (safe.budgetLeft === null || safe.budgetLeft <= 0 || safe.wallets < 0) return 0;
  const beyond = safe.budgetLeft - spendable(safe);
  return beyond > (safe.todayShare ?? 0) ? beyond : 0;
}

/** "Only PHP 0.00 is safe to spend", with the plans counted in it said when there are any. */
export function moneyForBudgetWords(safe: { readonly safe: Centavos; readonly wallets?: Centavos; readonly reservedBills?: Centavos; readonly reservedDebt?: Centavos; readonly reservedPlans?: Centavos; readonly reservedAllocations?: Centavos | undefined; readonly reservedAhead?: Centavos | undefined }, money: (c: Centavos) => string): string {
  const aside = [
    ...(safe.reservedPlans ? [`${money(safe.reservedPlans)} set aside for plans`] : []),
    ...(safe.reservedAllocations ? [`${money(safe.reservedAllocations)} in allocations`] : []),
  ].join(" and ");
  const keeping = safe.reservedAhead ? `, keeping ${money(safe.reservedAhead)} for what falls due after it` : "";
  return aside && spendable(safe) !== Math.max(0, safe.safe)
    ? `the wallets can pay only ${money(spendable(safe))} more this month${keeping} (safe to spend ${money(Math.max(0, safe.safe))}, plus ${aside})`
    : `only ${money(Math.max(0, safe.safe))} is safe to spend`;
}

/**
 * How far this month's plans and allocations are past what the wallets hold
 * after this month's bills and debt payments, when those are covered: 0 when
 * the bills themselves are short, or nothing is past. In date order, as the
 * Planner counts it, so next month's first days are not taken first.
 */
export function shortOnlyBy(safe: Pick<SafeToSpend, "wallets" | "reservedBills" | "reservedDebt" | "reservedPlans" | "free" | "reservedAhead"> & { readonly reservedAllocations?: Centavos | undefined }): Centavos {
  const afterBills = safe.wallets - safe.reservedBills - safe.reservedDebt;
  const held = safe.reservedPlans + (safe.reservedAllocations ?? 0);
  if (afterBills < 0 || held <= 0) return 0;
  return Math.max(0, held - afterBills);
}

/**
 * The bills are covered and only the plans or allocations are short, said as
 * that, with what falls due after the month waiting too (owner, 8 December
 * 2026: "fix the logic"). It said "The ₱3,100.00 of bills and subscriptions
 * and plans set aside still due this month is ₱500.00 more than your wallets
 * hold", which read as the bills being short. Invented figures.
 */
export function plansShortWords(safe: Pick<SafeToSpend, "wallets" | "reservedBills" | "reservedDebt" | "reservedPlans" | "free" | "reservedAhead" | "lastsUntil"> & { readonly reservedAllocations?: Centavos | undefined }, money: (c: Centavos) => string): string {
  const held = safe.reservedPlans + (safe.reservedAllocations ?? 0);
  const noun = beforePlansLabel({ plans: safe.reservedPlans, allocations: safe.reservedAllocations ?? 0 }).replace(/^Before /, "");
  const left = safe.wallets - safe.reservedBills - safe.reservedDebt;
  /*
   * Said in the order the money goes: the bills first, what is left, how far
   * short the plans are. "The ₱X held for ... is ₱Y more than is left after
   * them, so part of it waits ..." was read twice and still not understood
   * (owner, 14 December 2026: "the calculation sometimes are so confusing").
   */
  const after = safe.reservedAhead > 0 ? ` That, and the ${money(safe.reservedAhead)} due by ${onDayWords(safe.lastsUntil)}, wait for money still to come.` : " That part waits for money still to come.";
  return `After this month's bills, ${money(left)} is left: ${money(shortOnlyBy(safe))} short of the ${money(held)} for ${noun}.${after}`;
}

/**
 * How much of what is held back the wallets do not hold yet: everything
 * still due, less the wallets, or 0. On the Dashboard it is the line that
 * makes the column add up to the safe to spend under it: wallets less a
 * larger amount still due showed ₱0.00 with nothing between them (owner,
 * 13 December 2026).
 */
export function notCoveredYet(safe: Pick<SafeToSpend, "free">): Centavos {
  return safe.free < 0 ? -safe.free : 0;
}

/**
 * The shortfall, said as one sentence under the Dashboard's column, in place
 * of a "+" line that made the column add up and was read as money from
 * nowhere (owner, 14 December 2026: "Not covered yet ... Where this come
 * from?"). "" when the wallets hold everything due.
 */
export function shortfallWords(safe: Pick<SafeToSpend, "free" | "reservedAhead" | "lastsUntil">, money: (c: Centavos) => string): string {
  const short = notCoveredYet(safe);
  if (short <= 0) return "";
  const by = safe.reservedAhead > 0 && safe.lastsUntil ? `by ${onDayWords(safe.lastsUntil)}` : "this month";
  return `Your wallets are ${money(short)} short of everything due ${by}. That part waits for money still to come.`;
}

/** What falls due after the month, by name, largest first: "Maya Credit and 3 more". */
export function aheadNames(safe: Pick<SafeToSpend, "ahead">): string {
  const names = [...safe.ahead].sort((a, b) => b.amount - a.amount).map((a) => a.name);
  const unique = [...new Set(names)];
  if (unique.length === 0) return "";
  if (unique.length <= 2) return unique.join(" and ");
  return `${unique[0]} and ${unique.length - 1} more`;
}

/** "Before plans and allocations", naming only what is held back. */
export function beforePlansLabel(before: Pick<BeforePlans, "plans" | "allocations">): string {
  const plans = before.plans > 0;
  const allocations = before.allocations > 0;
  return plans && allocations ? "Before plans and allocations" : allocations ? "Before allocations" : "Before plans";
}

/** The day figure that holds back only this month's bills (`SafeToSpend.beforePlans`), named the same on every screen and in the chat. */
export const BILLS_ONLY_LABEL = "Bills only";

/**
 * What `beforePlans` does not hold, in words: "the ₱650.00 in allocations
 * and the ₱4,500.00 due by January 9". Invented figures.
 */
export function notHeldWords(safe: Pick<SafeToSpend, "lastsUntil"> & { readonly beforePlans?: BeforePlans | undefined }, money: (c: Centavos) => string): string {
  const bp = safe.beforePlans;
  if (!bp) return "";
  const parts: string[] = [];
  if (bp.plans > 0) parts.push(`the ${money(bp.plans)} for plans`);
  if (bp.allocations > 0) parts.push(`the ${money(bp.allocations)} in allocations`);
  if (bp.ahead > 0) parts.push(`the ${money(bp.ahead)} due by ${onDayWords(safe.lastsUntil)}`);
  return parts.length <= 1 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/** A bill still to pay this month: late, due soon, or due. */
export const isOpenBill = (b: MonthBill): boolean =>
  b.state === "late" || b.state === "soon" || b.state === "due";

/** "December 29". */
/**
 * What the spending budget says beside safe to spend, one sentence the
 * Dashboard, the Budget screen and the chat share. Empty with no budget.
 *
 * 21 December 2026, the owner's phone: with nothing safe and ₱250.00 of
 * budget left it said "has less left than this, ₱250.00: spend ₱0.00 a day".
 * The budget had more left, not less. Its day figure was ₱0.00 because the
 * allocations still held all of it, so that is what is said now.
 */
export function budgetLimitWords(
  safe: Pick<SafeToSpend, "budgetLeft" | "budgetPerDay" | "limitedBy" | "safe">,
  money: (c: Centavos) => string,
): string {
  if (safe.budgetLeft === null) return "";
  if (safe.budgetLeft <= 0) return "The spending budget is used up. Anything more this month goes over the budget, even if the money is there.";
  const perDay = safe.budgetPerDay ?? 0;
  if (perDay === 0) return `The spending budget has ${money(safe.budgetLeft)} left, and the allocations still hold all of it: spending outside them goes over the budget.`;
  if (safe.limitedBy === "budget" && safe.safe > 0) return `The spending budget allows less than the wallets do: ${money(perDay)} a day keeps within its ${money(safe.budgetLeft)} left.`;
  return `The spending budget allows ${money(perDay)} a day for the days left, so the wallets are what limit you, not the budget.`;
}

export function onDayWords(d: IsoDate): string {
  return `${monthName(Number(d.slice(5, 7)))} ${Number(d.slice(8, 10))}`;
}

const isMonthEnd = (d: IsoDate): boolean => lastOfMonth(Number(d.slice(0, 4)), Number(d.slice(5, 7))) === d;

/**
 * How long safe to spend lasts, in words: "until November ends", or "until
 * December 29" when the 30 days reach past the month (2 December 2026).
 * `monthOf`: the month the figure is for, so a window that ends on another
 * month's last day still names the day.
 */
export function lastsWords(safe: { readonly lastsUntil?: IsoDate | null | undefined }, monthOf?: number): string {
  const d = safe.lastsUntil;
  if (!d) return "until the month ends";
  return isMonthEnd(d) && (monthOf === undefined || Number(d.slice(5, 7)) === monthOf) ? `until ${monthName(Number(d.slice(5, 7)))} ends` : `until ${onDayWords(d)}`;
}

/** What a day's figure is spread over: "the 30 days to December 29", or "the 9 days left" when the month's end is the later. */
export function spreadWords(safe: { readonly daysLeft: number; readonly lastsUntil?: IsoDate | undefined; readonly monthDaysLeft?: number | undefined }): string {
  const n = safe.daysLeft;
  if (safe.lastsUntil && safe.monthDaysLeft !== undefined && n > safe.monthDaysLeft) return `the ${n} days to ${onDayWords(safe.lastsUntil)}`;
  return `the ${n} ${n === 1 ? "day" : "days"} left`;
}

/** The Dashboard's label for what falls due after the month: "Due 1 to 27 December". Null with none. */
export function aheadLabel(safe: Pick<SafeToSpend, "reservedAhead" | "lastsUntil">, asOf: IsoDate): string | null {
  if (!(safe.reservedAhead > 0)) return null;
  const from = addDays(lastOfMonth(Number(asOf.slice(0, 4)), Number(asOf.slice(5, 7))), 1);
  const to = safe.lastsUntil;
  if (to < from) return null;
  const day = (d: IsoDate): number => Number(d.slice(8, 10));
  const mon = (d: IsoDate): string => monthName(Number(d.slice(5, 7)));
  if (from === to) return `Due ${day(from)} ${mon(from)}`;
  if (from.slice(0, 7) === to.slice(0, 7)) return `Due ${day(from)} to ${day(to)} ${mon(to)}`;
  return `Due ${day(from)} ${mon(from)} to ${day(to)} ${mon(to)}`;
}

/**
 * What falls due after the month, each with its day: "Internet ₱1,200.00 on
 * December 3, Groceries ₱2,000.00 to December 27". No brackets of its own,
 * since it is said inside them.
 */
export function aheadWords(safe: Pick<SafeToSpend, "ahead">, money: (c: Centavos) => string): string {
  return safe.ahead.map((a) => `${a.name} ${money(a.amount)} ${a.kind === "allocation" ? "to" : "on"} ${onDayWords(a.dueOn)}`).join(", ");
}

/** Today's figure and the rate after it, as `dayFigures` works them out. */
export interface DayFigures {
  /** An even share of what is safe plus what today already spent, over the days left. */
  readonly todayShare: Centavos;
  /** What is left of today's share, never more than is safe for the month. */
  readonly perDay: Centavos;
  /** How far today's spending went past its share. 0 when it did not. */
  readonly overToday: Centavos;
  /** A day from tomorrow, as if the rest of today's share is spent. 0 on the last day. */
  readonly perDayAfter: Centavos;
}

/**
 * Today's figure and the rate from tomorrow, from what is safe and what
 * today already spent.
 *
 * One rule for every place that says a day's figure: the Dashboard, the
 * chat's safe answer, a what if, a plan and an affordability answer. Four
 * of those had their own division (6 October 2026 audit): "what can I
 * afford" said PHP 77.32 a day beside the Dashboard's PHP 80.42.
 */
export function dayFigures(safe: Centavos, spentToday: Centavos, daysLeft: number): DayFigures {
  const amount = Math.max(0, safe);
  const todayShare = daysLeft > 0 ? Math.floor((amount + spentToday) / daysLeft) : 0;
  const leftToday = todayShare - spentToday;
  const after = daysLeft - 1;
  return {
    todayShare,
    // Never more than is safe for the whole month, whatever today's share says.
    perDay: Math.min(amount, Math.max(0, leftToday)),
    overToday: Math.max(0, -leftToday),
    /*
     * As if the rest of today's share is spent: the same rate as today's
     * when today kept to it (never a centavo more, as rounding could give),
     * and what is left spread over the days after when today went past it.
     */
    perDayAfter: after <= 0 ? 0 : leftToday >= 0 ? Math.min(todayShare, Math.floor((amount - leftToday) / after)) : Math.floor(amount / after),
  };
}

/**
 * The next seven days, today included, at the day figures: today's figure
 * and the rate from tomorrow. Never past the days the money has to last
 * (`lastsUntil`), which already hold what falls due in them. "Safe for this week" had no figure, and
 * the model, told never to multiply, invented one or left it out (6 October
 * 2026 back-read).
 */
export function weekAhead(safe: Pick<SafeToSpend, "perDay" | "perDayAfter" | "daysLeft">): { readonly days: number; readonly amount: Centavos } {
  const days = Math.min(7, Math.max(0, safe.daysLeft));
  return { days, amount: days === 0 ? 0 : safe.perDay + safe.perDayAfter * (days - 1) };
}

/**
 * Tomorrow's figure if nothing more is spent today. Money not spent is never
 * lost: each day's figure is worked out again from what is safe then, over
 * the days left, so a day with less spent raises every day after it. The
 * owner, 12 October 2026: "what happens if I didn't spend today or yesterday,
 * what will happen to the safe to spend tomorrow or next week".
 */
export function ifNothingMoreToday(safe: Pick<SafeToSpend, "safe" | "daysLeft">): Centavos {
  const after = safe.daysLeft - 1;
  return after > 0 ? Math.floor(Math.max(0, safe.safe) / after) : 0;
}

/** Yesterday's share and what became of it, as the Dashboard showed it at the end of yesterday. */
export interface Yesterday {
  readonly date: IsoDate;
  readonly share: Centavos;
  readonly spent: Centavos;
  /** Share less spent: above 0 carried over, below 0 went past it. */
  readonly unspent: Centavos;
}

/**
 * Yesterday's figure, worked out again from the entries up to yesterday.
 * Null only when yesterday had no figure.
 *
 * The owner, 15 October 2026: "I didn't spend yesterday, should it be 72?",
 * expecting yesterday's ₱36 on top of today's. The model said "today's
 * allowance is unchanged". Both views are true of one pool of money, so both
 * are worked out here and said: what carried over, and what using it today
 * would leave for the days after (`carryOver`).
 */
export function yesterdayOf(input: Parameters<typeof monthBrief>[0]): Yesterday | null {
  const { asOf } = input;
  const date = addDays(asOf, -1);
  /*
   * Across a month's end too: the money has to last 30 days either side of
   * the 1st (2 December 2026), so the 31st's figure and the 1st's are the
   * same pool of money and what the 31st left carries over.
   */
  const then = monthBrief({ ...input, transactions: input.transactions.filter((t) => t.date <= date), year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)), asOf: date }).safe;
  return then ? { date, share: then.todayShare, spent: then.spentToday, unspent: then.todayShare - then.spentToday } : null;
}

/** What yesterday's unspent share does today, and the two ways to use it. */
export interface CarryOver {
  /** Today's figure had yesterday spent all of its share: the difference is what carried over to today. */
  readonly todayHadItGone: Centavos;
  /** Today's figure with all of yesterday's unspent share on it. */
  readonly useToday: Centavos;
  /** A day from tomorrow after that. */
  readonly afterUse: Centavos;
  /** A day from tomorrow if nothing more is spent today. */
  readonly nothingMore: Centavos;
}

export function carryOver(safe: SafeToSpend, yesterday: Yesterday | null): CarryOver | null {
  if (!yesterday || yesterday.unspent <= 0 || safe.daysLeft < 1) return null;
  const useToday = Math.min(safe.safe, safe.perDay + yesterday.unspent);
  const after = safe.daysLeft - 1;
  return {
    // Today's share, which is set before today's spending: perDay is 0 once today went past it (19 October 2026).
    todayHadItGone: dayFigures(Math.max(0, safe.safe - yesterday.unspent), safe.spentToday, safe.daysLeft).todayShare,
    useToday,
    afterUse: after > 0 ? Math.floor(Math.max(0, safe.safe - useToday) / after) : 0,
    nothingMore: ifNothingMoreToday(safe),
  };
}

/** The carry-over in sentences, the same on the Dashboard, in the chat and to the model. */
export function carryWords(safe: SafeToSpend, yesterday: Yesterday | null, money: (c: Centavos) => string): string[] {
  if (!yesterday || safe.daysLeft < 1) return [];
  if (yesterday.unspent < 0) {
    return [
      `Yesterday went ${money(-yesterday.unspent)} past its share of ${money(yesterday.share)}. That is taken from every day left, a little each, not all from today.`,
    ];
  }
  const c = carryOver(safe, yesterday);
  if (!c) return [`Yesterday spent all of its ${money(yesterday.share)} share, so nothing carried over.`];
  const out = [
    `Yesterday's share was ${money(yesterday.share)} and ${money(yesterday.spent)} of it was spent, so ${money(yesterday.unspent)} carried over. It is not added to today alone: it stays in what is safe and is spread over ${spreadWords(safe)}, so today's share is ${money(safe.todayShare)} instead of ${money(c.todayHadItGone)}.`,
  ];
  if (safe.daysLeft > 1 && safe.overToday > 0) {
    out.push(`Today already went ${money(safe.overToday)} past its share, so what carried over now goes to the days after: ${money(safe.perDayAfter)} a day from tomorrow.`);
  } else if (safe.daysLeft > 1) {
    out.push(`To use all of it today instead: up to ${money(c.useToday)} today, then ${money(c.afterUse)} a day for the ${safe.daysLeft - 1} ${safe.daysLeft === 2 ? "day" : "days"} after.`);
    if (c.nothingMore > safe.perDayAfter) out.push(`Spend nothing more today and it carries over again: ${money(c.nothingMore)} a day from tomorrow.`);
  }
  return out;
}

/**
 * What is safe over a run of days this month, `from` to `to` inclusive, cut
 * to today and the month's end. `keeping`: each day before and during it
 * keeps to its figure. `saving`: nothing more is spent until it starts, so
 * everything unspent before then is spread from its first day.
 */
export function safeOverDays(
  safe: Pick<SafeToSpend, "safe" | "perDay" | "perDayAfter" | "daysLeft">,
  asOf: IsoDate,
  from: IsoDate,
  to: IsoDate,
): { readonly from: IsoDate; readonly to: IsoDate; readonly days: number; readonly keeping: Centavos; readonly saving: Centavos } | null {
  const monthEnd = addDays(asOf, Math.max(0, safe.daysLeft - 1));
  const start = from < asOf ? asOf : from;
  const end = to > monthEnd ? monthEnd : to;
  if (start > end || safe.daysLeft <= 0) return null;
  const days = daysBetween(start, end) + 1;
  const offset = daysBetween(asOf, start);
  const pool = Math.max(0, safe.safe);
  const keeping = Math.min(pool, offset === 0 ? safe.perDay + safe.perDayAfter * (days - 1) : safe.perDayAfter * days);
  const leftThen = safe.daysLeft - offset;
  const saving = Math.min(pool, leftThen > 0 ? Math.floor(pool / leftThen) * days : 0);
  // A run that starts today has no days before it to save across: today's share is already set, so saving is keeping (12 October 2026 audit, B4).
  return { from: start, to: end, days, keeping, saving: offset === 0 ? keeping : end === monthEnd ? pool : saving };
}

/** The month's safe figures as they would be after `spend` more goes out of the spending wallets today. */
export interface SafeAfter extends DayFigures {
  /** Safe until the month ends, after it. Never below 0. */
  readonly safe: Centavos;
  /** How much of `spend` is more than was safe. 0 when it fits. */
  readonly short: Centavos;
  /** Whether it fits what is left of today's figure. */
  readonly fitsToday: boolean;
}

/**
 * What a purchase today leaves: worked out here so no answer has to
 * subtract. A purchase within today's figure leaves tomorrow's rate as it
 * was; one past it spreads what is left over the days after.
 */
export function safeAfter(safe: Pick<SafeToSpend, "safe" | "spentToday" | "daysLeft" | "perDay">, spend: Centavos): SafeAfter {
  const left = safe.safe - spend;
  return {
    ...dayFigures(Math.max(0, left), safe.spentToday + spend, safe.daysLeft),
    safe: Math.max(0, left),
    short: Math.max(0, -left),
    fitsToday: spend <= safe.perDay,
  };
}

/**
 * What falls due after the month ends and by `lastsUntil`, which today's
 * money has to keep (2 December 2026).
 *
 * - Bills and subscriptions of each month the days reach, not yet paid
 *   there, on the day they come round. One still unpaid from before is due
 *   again on its day of that month: it is monthly, so this month's is held
 *   this month and the next one there.
 * - Debt payments falling due in those days (`debtsAhead`).
 * - Plans counted in safe to spend, due in those days, less what a bill
 *   there already holds for them.
 * - Allocations of those months: a "day" pace holds its days that fall in
 *   the window; any other its share of the month, by days. A plan inside one
 *   is held once, as this month's are (A5).
 */
function dueAhead(input: {
  readonly transactions: readonly Transaction[];
  readonly reference: ReferenceLists;
  readonly asOf: IsoDate;
  readonly monthEnd: IsoDate;
  readonly lastsUntil: IsoDate;
  readonly debtsAhead: readonly DueDebt[];
  readonly spendingWallets: ReadonlySet<string>;
}): AheadDue[] {
  const { transactions, reference, asOf, monthEnd, lastsUntil, debtsAhead, spendingWallets } = input;
  const out: AheadDue[] = [];
  if (lastsUntil <= monthEnd) return out;
  const views = (reference.plans ?? []).map((p) => viewOf(p, { transactions, accounts: [], asOf }));
  for (let from = addDays(monthEnd, 1); from <= lastsUntil; ) {
    const y = Number(from.slice(0, 4));
    const m = Number(from.slice(5, 7));
    const ym = from.slice(0, 7);
    const monthLast = lastOfMonth(y, m);
    const last = monthLast < lastsUntil ? monthLast : lastsUntil;
    const onDay = (d: IsoDate | undefined): IsoDate => {
      if (!d) return from;
      if (d >= from) return d;
      return `${ym}-${String(Math.min(Number(d.slice(8, 10)), daysInMonth(y, m))).padStart(2, "0")}`;
    };

    const billHeld = new Map<string, Centavos>();
    for (const b of monthBills(transactions, reference, y, m, asOf).bills) {
      if (b.state === "paid") continue;
      const dueOn = onDay(b.dueOn);
      if (dueOn > last || b.amount <= 0) continue;
      out.push({ kind: "bill", name: b.item, amount: b.amount, dueOn });
      const key = b.item.trim().toLowerCase();
      billHeld.set(key, (billHeld.get(key) ?? 0) + b.amount);
    }

    for (const d of debtsAhead) {
      if (d.dueOn >= from && d.dueOn <= last) out.push({ kind: "debt", name: d.name, amount: d.amount, dueOn: d.dueOn });
    }

    const plans = views.filter(
      (v) => v.plan.setAside && !v.plan.goalId && v.plan.due >= from && v.plan.due <= last && v.left > 0 && v.state !== "paid" && v.state !== "skipped" && v.state !== "removed",
    );
    const allocations =
      linesIn(reference.allocations, ym).length > 0
        ? monthAllocations(reference.allocations, transactions, ym, from, plans.map((v) => ({ id: v.plan.id, title: v.plan.title, item: v.plan.item, notes: v.plan.notes, left: v.left, counts: true })), spendingWallets)
        : null;
    for (const v of plans) {
      if (allocations?.plansInside.has(v.plan.id)) continue;
      // A plan for a bill holds only what the bill does not, so it is never held twice.
      const key = v.plan.item.trim().toLowerCase();
      const inBills = billHeld.get(key) ?? 0;
      if (inBills > 0) billHeld.set(key, Math.max(0, inBills - v.left));
      const left = Math.max(0, v.left - inBills);
      if (left > 0) out.push({ kind: "plan", name: v.plan.title, amount: left, dueOn: v.plan.due });
    }

    if (allocations) {
      const days = daysBetween(from, last) + 1;
      const dim = daysInMonth(y, m);
      for (const s of allocations.lines) {
        if (s.twinOf) continue;
        const inside = s.plansInside.reduce((t, p) => t + p.left, 0);
        let share = 0;
        if (!s.done) {
          const left = Math.max(0, s.left);
          if (s.line.per === "day" && s.line.each) {
            const count = (s.days?.dates ?? []).filter((d) => d <= last).length;
            share = Math.min(left, s.line.each * count);
          } else {
            share = Math.floor((left * days) / dim);
          }
        }
        const amount = Math.max(share, inside);
        if (amount > 0) out.push({ kind: "allocation", name: s.name, amount, dueOn: last });
      }
    }
    from = addDays(monthLast, 1);
  }
  return out.sort((a, b) => a.dueOn.localeCompare(b.dueOn));
}

export function monthBrief(input: {
  readonly transactions: readonly Transaction[];
  readonly reference: ReferenceLists;
  readonly budgets: Budgets;
  readonly debts: readonly Debt[];
  readonly year: number;
  readonly month: number;
  readonly asOf: IsoDate;
}): MonthBrief {
  const { transactions, reference, budgets, debts, year, month, asOf } = input;

  const phase = phaseOf(year, month, asOf);
  const inMonth = daysInMonth(year, month);
  const start = firstOfMonth(year, month);
  const end = lastOfMonth(year, month);
  const daysLeft = phase === "past" ? 0 : phase === "future" ? inMonth : inMonth - getDay(asOf) + 1;

  const tracks = assessMonthFor(transactions, budgets, year, month);
  const cameIn = monthTotals(transactions, year, month).revenue;
  const wentOut = tracks.combined.spent;

  // A month that is over, as it ended. This month and later, as net worth counts
  // it: an entry dated later in the month is already in the wallets there, and
  // leaving it out here put two different wallet totals on one screen.
  const held = phase === "past" ? transactions.filter((t) => t.date <= end) : transactions;
  const wallets = totalWalletBalance(held, reference.wallets);
  const savings = totalSavingsBalance(held, reference.savings);

  /*
   * Where it went, the same way Insights says it.
   *
   * This read `spendingAttribution`, the spending track's split, under a
   * heading that says where the money went. Bills, subscriptions and what a
   * lender charged are not in that split, so the Dashboard was short by
   * PHP 1,641.00 in most of the owner's months, and in a month whose biggest
   * outgoing is a bill it left the biggest thing off the list. Insights had
   * already been put right on its own; `domain/kinds.ts` is now the one
   * answer both screens read (`agreement.test.ts`).
   */
  const back = year * 12 + (month - 1) - 1;
  const prevYear = Math.floor(back / 12);
  const prevMonth = (back % 12) + 1;
  const inThis = transactions.filter((t) => t.date >= start && t.date <= end);
  const inPrevious = transactions.filter(
    (t) => t.date >= firstOfMonth(prevYear, prevMonth) && t.date <= lastOfMonth(prevYear, prevMonth),
  );
  const before = new Map(costByKind(inPrevious, debts).map((k) => [k.name, k.amount]));
  const everyKind = costByKind(inThis, debts).map(({ name, amount }) => ({ name, amount, lastMonth: before.get(name) ?? 0 }));
  const kinds = everyKind.slice(0, TOP_KINDS);
  const has = new Set(everyKind.map((k) => k.name));
  const allKinds: KindLine[] = [
    ...everyKind,
    ...[...before].filter(([kind, amount]) => amount > 0 && !has.has(kind)).map(([kind, amount]) => ({ name: kind, amount: 0 as Centavos, lastMonth: amount })),
  ];

  const bills = monthBills(transactions, reference, year, month, asOf);

  const due: DueDebt[] = [];
  // Debt payments due after the month ends, within the 30 days the money has to last (2 December 2026).
  const lastsUntil = lastsUntilFor(asOf);
  const debtsAhead: DueDebt[] = [];
  if (phase === "current") {
    for (const p of positionsOf(debts.filter((d) => !d.archived), transactions, asOf)) {
      const d = debtDue(p, transactions, asOf);
      if (d.nextDue === undefined || d.daysToDue === undefined) continue;
      if (d.nextDue > end) {
        if (d.nextDue <= lastsUntil && p.debt.kind === "payable" && d.amountDue > 0) {
          debtsAhead.push({ debtId: p.debt.id, name: p.debt.name, kind: p.debt.kind, amount: d.amountDue, dueOn: d.nextDue, daysToDue: d.daysToDue, basis: d.basis });
        }
        continue;
      }
      due.push({
        debtId: p.debt.id,
        name: p.debt.name,
        kind: p.debt.kind,
        amount: d.amountDue,
        dueOn: d.nextDue,
        daysToDue: d.daysToDue,
        basis: d.basis,
      });
    }
    due.sort((a, b) => a.daysToDue - b.daysToDue);
  }

  let safe: SafeToSpend | null = null;
  if (phase === "current") {
    const reservedBills = bills.bills.filter(isOpenBill).reduce((s, b) => s + b.amount, 0);
    const reservedDebt = due.filter((d) => d.kind === "payable").reduce((s, d) => s + d.amount, 0);
    // Plans the owner chose to count, as bills still to pay are (docs/16-PLANNER.md, P5).
    const planned = plansSetAside((reference.plans ?? []).map((p) => viewOf(p, { transactions, accounts: [], asOf })));
    /*
     * Allocations: what is left of each, held like a bill (docs/17-ALLOCATIONS.md,
     * A5). A plan of the same kind is held inside its allocation, once.
     */
    const spendingWallets = new Set(reference.wallets);
    const allocations =
      (reference.allocations ?? []).length > 0
        ? monthAllocations(reference.allocations, transactions, `${year}-${String(month).padStart(2, "0")}`, asOf, planned.views.map((v) => ({ id: v.plan.id, title: v.plan.title, item: v.plan.item, notes: v.plan.notes, left: v.left, counts: v.counts })), spendingWallets)
        : null;
    const plansOut = allocations ? planned.views.filter((v) => !allocations.plansInside.has(v.plan.id)) : planned.views;
    /*
     * A plan for a bill is held like any other, less what the bills still to
     * pay already hold for that bill, so it is never held twice. A plan for a
     * bill used to be held nowhere: "Electric Bill", planned for the month and
     * not among the bills still to pay, was in no figure, and skipping it
     * changed nothing (owner, 15 November 2026: "I skip in planner and the
     * equation in dashboard haven't changed").
     */
    const billHeld = new Map(bills.bills.filter(isOpenBill).map((b) => [b.item.trim().toLowerCase(), b.amount]));
    const heldFor = (v: (typeof plansOut)[number]): Centavos => {
      const key = v.plan.item.trim().toLowerCase();
      const inBills = billHeld.get(key) ?? 0;
      if (inBills <= 0) return v.left;
      billHeld.set(key, Math.max(0, inBills - v.left));
      return Math.max(0, v.left - inBills);
    };
    const plansDue = plansOut.map((v) => ({ id: v.plan.id, title: v.plan.title, left: heldFor(v), due: v.plan.due })).filter((d) => d.left > 0);
    const reservedPlans = plansDue.reduce((s, d) => s + d.left, 0);
    const reservedAllocations = allocations?.held ?? 0;
    // Next month's first days, which today's money has to keep until money comes in (2 December 2026).
    const ahead = dueAhead({ transactions, reference, asOf, monthEnd: end, lastsUntil, debtsAhead, spendingWallets });
    const reservedAhead = ahead.reduce((s, a) => s + a.amount, 0);
    const free = wallets - reservedBills - reservedDebt - reservedPlans - reservedAllocations - reservedAhead;
    const windowDays = daysBetween(asOf, lastsUntil) + 1;
    const budgetLeft = tracks.spending.budget > 0 ? tracks.spending.remaining : null;
    /*
     * The budget's day figure is after the allocations too: they are part of
     * the spending budget, already spoken for. Gas bought out of the gas
     * allocation leaves the budget and the allocation alike, so the day
     * figure does not move (owner, 8 November 2026: "would it affect my daily
     * budget?"). Going past an allocation lowers it, as it should.
     */
    const budgetFree = budgetLeft === null ? null : budgetLeft - reservedAllocations;
    const amount = Math.max(0, free);
    // The budget is this month's, so it is measured against this month's share of the 30 days.
    const untilMonthEnd = Math.floor((amount * daysLeft) / windowDays);
    const limitedBy = budgetFree !== null && budgetFree < untilMonthEnd ? "budget" : "wallets";
    const budgetPerDay = budgetFree === null ? null : daysLeft > 0 ? Math.floor(Math.max(0, budgetFree) / daysLeft) : 0;

    /*
     * What today already took out of the spending wallets, bills and
     * subscriptions apart: a bill paid today leaves the wallets and the
     * bills still due alike, so it changes nothing here. A transfer between
     * two of the owner's own accounts counts only its fee; money sent away
     * counts whole (`totalsFor`).
     */
    // What left the wallets today: a date range left them whole on its first day, never a share a day (`wholeRows`).
    const today = totalsFor(wholeRows(transactions).filter((t) => t.date === asOf && spendingWallets.has(t.fromWallet)));
    // What an allocation covered today was set aside already, as a bill paid today is: it does not use today's share (A5).
    // And what a plan set aside covered today, the same way: it was held back until it was paid (`plansCoveredToday`).
    const allocLines = linesIn(reference.allocations, `${year}-${String(month).padStart(2, "0")}`);
    const plansCovered = plansCoveredToday(reference.plans ?? [], transactions, asOf, spendingWallets, (t) => lineFor(t, allocLines) !== null);
    const spentToday = Math.max(0, today.spending + today.fees - (allocations?.coveredToday ?? 0) - plansCovered);
    const day = dayFigures(amount, spentToday, windowDays);

    /*
     * "About now" is for a kind that is due about now. One not bought for
     * more than twice its usual gap is not on its way, and on 1 January
     * (read ahead) every line said "about now", several at an average one
     * large buy had set. Its price is the middle of its recent entries.
     */
    const habits = learnPatterns(transactions, asOf)
      .filter((p) => p.isRecurring && p.daysSinceLast <= Math.max(3, Math.round(p.averageGapDays * 2)))
      .map((p) => {
        const next = addDays(p.lastDate, Math.max(1, Math.round(p.averageGapDays)));
        const recent = transactions.filter((t) => t.type === "Spending" && t.item === p.name && t.date <= asOf && t.date >= addDays(asOf, -90)).map((t) => t.total);
        return { name: p.name, amount: recent.length >= 3 ? median(recent) : p.averageAmount, nextOn: next < asOf ? asOf : next };
      })
      .filter((h) => h.nextOn <= end)
      .sort((a, b) => a.nextOn.localeCompare(b.nextOn) || b.amount - a.amount)
      .slice(0, HABITS);

    safe = {
      daysLeft: windowDays,
      monthDaysLeft: daysLeft,
      lastsUntil,
      reservedAhead,
      ahead,
      untilMonthEnd,
      wallets,
      reservedBills,
      reservedDebt,
      reservedPlans,
      plansDue,
      ...(allocations && allocations.lines.length > 0 ? { reservedAllocations, allocations } : {}),
      free,
      budgetLeft,
      budgetPerDay,
      safe: amount,
      ...day,
      spentToday,
      ...(plansCovered > 0 ? { plansCoveredToday: plansCovered } : {}),
      limitedBy,
      habits,
      ...(() => {
        const aheadOf = (kind: AheadDue["kind"]) => ahead.filter((a) => a.kind === kind).reduce((s, a) => s + a.amount, 0);
        const plans = reservedPlans + aheadOf("plan");
        const allocs = reservedAllocations + aheadOf("allocation");
        const aheadDues = reservedAhead - aheadOf("plan") - aheadOf("allocation");
        const held = plans + allocs + aheadDues;
        if (held <= 0) return {};
        const before = free + held;
        // Nothing to say when this month's bills alone take everything: it would be 0 too, beside a warning that says why.
        if (before <= 0) return {};
        // Over the month's days, not the 30-day window: nothing of next month is held here.
        const d = dayFigures(before, spentToday + plansCovered + (allocations?.coveredToday ?? 0), daysLeft);
        return { beforePlans: { plans, allocations: allocs, ahead: aheadDues, held, safe: before, perDay: d.perDay, perDayAfter: d.perDayAfter } };
      })(),
    };
  }

  return {
    year,
    month,
    phase,
    daysInMonth: inMonth,
    daysLeft,
    tracks,
    cameIn,
    wentOut,
    kept: cameIn - wentOut,
    wallets,
    savings,
    kinds,
    allKinds,
    bills,
    debts: due,
    safe,
    ...(() => {
      const warnings: string[] = [];
      const come = phase === "current" ? incomeToCome(transactions, reference.wallets, year, month, asOf) : null;
      const notes = notesFor(phase, month, tracks, cameIn, wentOut, safe, warnings, come);
      /*
       * A budget raised once it was nearly or already spent (`budgetRaise.ts`,
       * owner 21 December 2026), so every screen and the assistant read the
       * month against the budget it had as well. A raise that reads as an
       * adjustment (to a usual month, or moved from the other budget) is a
       * note; one that only made room needs looking at.
       */
      if (phase !== "future") {
        for (const t of budgetRaises({ plan: budgets[String(year)], year, month, transactions })) {
          const line = trackRaiseWords(t, month, money, phase === "past");
          notes.push(line);
          if (!t.raises.every(gentle)) warnings.push(line);
        }
      }
      return { notes, warnings };
    })(),
  };
}

function notesFor(
  phase: MonthPhase,
  month: number,
  tracks: Tracks,
  cameIn: Centavos,
  wentOut: Centavos,
  safe: SafeToSpend | null,
  /** Filled with the notes that need doing something about, as they are written. */
  warnings: string[] = [],
  /** The usual month's income still to come, this month only (`incomeToCome`). */
  come: { readonly usual: Centavos; readonly soFar: Centavos; readonly toCome: Centavos } | null = null,
): string[] {
  const out: string[] = [];
  const warn = (line: string): void => {
    out.push(line);
    warnings.push(line);
  };
  const name = monthName(month);
  const over = phase === "past";

  if (phase !== "future") {
    if (tracks.combined.budget <= 0) {
      warn(`No budget ${over ? "was" : "is"} set for ${name}.`);
    } else {
      const lines = [
        ["Spending", tracks.spending],
        ["Bills and subscriptions", tracks.billsSubs],
      ] as const;
      for (const [label, t] of lines) {
        if (t.budget <= 0) out.push(`${label} ${over ? "had" : "has"} no budget.`);
        else if (t.remaining < 0) warn(`${label} ${over ? "went" : "is"} ${money(-t.remaining)} over its budget.`);
        else out.push(`${label} ${over ? "stayed" : "is"} within its budget, ${money(t.remaining)} ${over ? "to spare" : "left"}.`);
      }
    }
  }

  if (safe) {
    /*
     * Everything still due, plans set aside included, named as what it is.
     * With only plans due it said "The ₱0.00 of bills and subscriptions
     * still due this month is ₱1,499.15 more than your wallets hold"
     * (27 October 2026).
     */
    const reserved = safe.reservedBills + safe.reservedDebt + safe.reservedPlans + (safe.reservedAllocations ?? 0);
    // Worded as before when no plan is set aside, so every figure without plans reads exactly as it did.
    const owed =
      safe.reservedDebt > 0
        ? safe.reservedBills > 0
          ? "bills, subscriptions and debt payments"
          : "debt payments"
        : safe.reservedBills > 0 || (safe.reservedPlans === 0 && !safe.reservedAllocations)
          ? "bills and subscriptions"
          : "";
    const plansWords = safe.reservedPlans > 0 ? (owed ? `${owed.replace(" and debt payments", ", debt payments")} and plans set aside` : "plans set aside") : owed;
    // Allocations named last, after everything else still due (A8).
    const what = (safe.reservedAllocations ?? 0) > 0 ? (plansWords ? `${plansWords.replace(/ and (plans set aside|bills and subscriptions|debt payments)$/, ", $1")} and allocations` : "allocations") : plansWords;
    // Allocations are not paid: with them the money is "still to pay or set aside" (owner's backup, 9 November 2026).
    const still = (safe.reservedAllocations ?? 0) > 0 ? (plansWords ? "still to pay or set aside" : "set aside") : "still to pay";
    const stillDue = (safe.reservedAllocations ?? 0) > 0 ? (plansWords ? "still due or set aside" : "set aside") : "still due";

    // Next month's first days, held back too (2 December 2026).
    const ahead = safe.reservedAhead ?? 0;
    const until = lastsWords(safe, month);
    const thisMonthFree = safe.free + ahead;

    if (safe.wallets < 0) {
      // Said as what it is. "The ₱0.00 of bills still due is more than your wallets hold" was true and meant nothing.
      warn(`Your wallets are ${money(-safe.wallets)} below zero, so nothing is safe to spend until that is put right.`);
    } else if (thisMonthFree < 0 && shortOnlyBy(safe) > 0) {
      /*
       * Only the plans or allocations are short: the bills and next month's
       * first days are covered. It said "The ₱3,100.00 of bills and
       * subscriptions and plans set aside still due this month is ₱500.00
       * more than your wallets hold", which read as the bills being short and
       * left next month's first days out of a figure safe to spend counts
       * (owner, 8 December 2026: "fix the logic"). Invented figures above.
       */
      warn(plansShortWords(safe, money));
    } else if (thisMonthFree < 0) {
      warn(`The ${money(reserved)} of ${what} ${stillDue} this month is ${money(-thisMonthFree)} more than your wallets hold.`);
    } else if (safe.free < 0) {
      warn(
        `Your wallets cover what is ${stillDue} this month, but not the ${money(ahead)} that falls due after it, by ${safe.lastsUntil ? onDayWords(safe.lastsUntil) : "the 30th day"}: that is ${money(-safe.free)} more than they hold, so nothing is safe to spend until money comes in.`,
      );
    } else {
      const afterIt = ahead > 0 ? ` and the ${money(ahead)} that falls due after it` : "";
      out.push(
        reserved > 0
          ? `Your wallets hold ${money(safe.wallets)}. Less the ${money(reserved)} of ${what} ${still}${afterIt}, ${money(safe.safe)} is safe to spend ${until}.`
          : ahead > 0
            ? `Your wallets hold ${money(safe.wallets)} and nothing more is due this month. Less the ${money(ahead)} that falls due after it, ${money(safe.safe)} is safe to spend ${until}.`
            : `Your wallets hold ${money(safe.wallets)} and nothing is still due, so all of it is safe to spend ${until}.`,
      );
      if (safe.monthDaysLeft !== undefined && safe.daysLeft > safe.monthDaysLeft) {
        const m = safe.monthDaysLeft;
        out.push(
          `It has to last ${safe.daysLeft} days, not only the ${m} ${m === 1 ? "day" : "days"} left in ${name}: money still to come is counted once it is in your wallets. The ${safe.daysLeft} days move on a day at a time, so while nothing comes in, spending each day's figure leaves the next a little lower.`,
        );
      }
      if (safe.overToday > 0) {
        warn(`Today's share was ${money(safe.todayShare)} and ${money(safe.spentToday)} went out today, ${money(safe.overToday)} past it.`);
      }
      // Unspent money carries over, said where the figure is (12 October 2026 audit, B4).
      if (phase === "current" && safe.daysLeft > 1) {
        const carried = ifNothingMoreToday({ safe: safe.safe, daysLeft: safe.daysLeft });
        if (carried > safe.perDayAfter) out.push(`Unspent money carries over: spend nothing more today and from tomorrow it is ${money(carried)} a day, not ${money(safe.perDayAfter)}.`);
      }
    }

    if (safe.budgetLeft !== null && budgetBeyondMoney(safe) > 0) {
      /*
       * The plan promises more than the money: what is left of the spending
       * budget is more than is safe to spend. Said on the Dashboard, in the
       * chat's safe answer and to the model alike (owner, 13 October 2026:
       * "make sure the system and ai all parts will know about this").
       */
      /*
       * Unless the usual month's income still to come covers it: on the 1st,
       * with nothing in yet, every screen said to lower the budget to PHP
       * 0.00 (owner's data, 1 November 2026). The rule (the money held now)
       * is kept and said; the income still to come is said beside it.
       */
      const beyond = budgetBeyondMoney(safe);
      if (come && come.toCome > 0 && beyond <= come.toCome) {
        out.push(
          `The spending budget has ${money(safe.budgetLeft)} left, but ${moneyForBudgetWords(safe, money)}: ${money(beyond)} more than the money held now. Your usual month brings about ${money(come.usual)} into your wallets and ${money(come.soFar)} has come in so far, so if the rest comes as usual the budget holds. Until it does, spend only what is safe.`,
        );
      } else {
        warn(
          `The spending budget has ${money(safe.budgetLeft)} left, but ${moneyForBudgetWords(safe, money)}. The budget is ${money(beyond)} more than your money can cover${come && come.toCome > 0 ? `, ${money(beyond - come.toCome)} more even if about ${money(come.toCome)} comes in as usual` : ""}; lower it on the Budget screen.`,
        );
      }
    }
    // Only when the budget is what binds: with the wallets binding there is nothing to warn of.
    if (safe.budgetLeft !== null && (safe.budgetLeft <= 0 || (safe.budgetPerDay ?? 0) === 0 || (safe.limitedBy === "budget" && safe.safe > 0))) {
      warn(budgetLimitWords(safe, money));
    }
  }

  if (phase !== "future" && (cameIn > 0 || wentOut > 0)) {
    const kept = cameIn - wentOut;
    const so = phase === "current" ? "So far, " : "";
    out.push(
      kept >= 0
        ? `${so}${phase === "current" ? "you have kept" : "You kept"} ${money(kept)} of the ${money(cameIn)} that came in.`
        : `${so}${money(-kept)} more went out than came in.`,
    );
  }

  return out;
}

/**
 * What safe to spend starts at on the first of next month, from the money
 * there now.
 *
 * The owner, 25 October 2026: "what happens to the available to spend if
 * the next month sets in??". Nothing resets and nothing is lost: what is not
 * spent this month is still in the wallets on the 1st. That day the figure
 * is worked out again, the same way, over the new month's days and less the
 * new month's bills, subscriptions and debt payments, which this month's
 * figure did not hold back. So it usually starts lower a day than it ends,
 * until money comes in.
 *
 * From this month's `free` (the wallets less what is still due this month,
 * negative when they cannot cover it, so a shortfall carries), as if each
 * day until then keeps to today's figure and nothing comes in (2 December
 * 2026: today's figure already holds back next month's first days, so
 * saying "as if nothing more is spent" overstated what the 1st starts at).
 * A debt payment already late is this month's, so only payments falling due
 * on or after the 1st count. The new month's figure has to last 30 days
 * too, so what falls due after it ends is held back as well (`beyond`).
 */
export interface NextMonthStart {
  readonly year: number;
  readonly month: number;
  readonly first: IsoDate;
  readonly days: number;
  /** What carries over: the wallets less what is still due this month, and less `keeping`. */
  readonly carried: Centavos;
  /** What the days left this month spend if each keeps to today's figure. */
  readonly keeping: Centavos;
  readonly reservedBills: Centavos;
  readonly reservedDebt: Centavos;
  /** The month's plans counted in safe to spend (docs/16-PLANNER.md, P5). */
  readonly reservedPlans: Centavos;
  /** The month's allocations, whole: nothing is spent of them yet (docs/17-ALLOCATIONS.md, A5). */
  readonly reservedAllocations: Centavos;
  /** What falls due after that month ends, within the 30 days its figure has to last. */
  readonly beyond: Centavos;
  /** Never below zero. */
  readonly safe: Centavos;
  /** A day, over the days its figure has to last (`days`). */
  readonly perDay: Centavos;
}

export function nextMonthStart(
  input: {
    readonly transactions: readonly Transaction[];
    readonly reference: ReferenceLists;
    readonly budgets: Budgets;
    readonly debts: readonly Debt[];
    readonly asOf: IsoDate;
  },
  now: Pick<SafeToSpend, "free" | "safe" | "perDay" | "perDayAfter"> & { readonly reservedAhead?: Centavos | undefined; readonly monthDaysLeft?: number | undefined },
): NextMonthStart {
  const at = Number(input.asOf.slice(0, 4)) * 12 + Number(input.asOf.slice(5, 7));
  const year = Math.floor(at / 12);
  const month = (at % 12) + 1;
  const first = firstOfMonth(year, month);
  const days = daysBetween(first, lastsUntilFor(first)) + 1;
  const left = now.monthDaysLeft ?? 0;
  const keeping = left > 0 ? Math.min(Math.max(0, now.safe), now.perDay + now.perDayAfter * (left - 1)) : 0;
  // This month's money only: next month's first days are worked out below, as that month holds them.
  const carried = now.free + (now.reservedAhead ?? 0) - keeping;
  const brief = monthBrief({ ...input, year, month, asOf: first });
  const reservedBills = brief.bills.bills.filter(isOpenBill).reduce((s, b) => s + b.amount, 0);
  const reservedDebt = brief.debts.filter((d) => d.kind === "payable" && d.dueOn >= first).reduce((s, d) => s + d.amount, 0);
  // Next month's plans that count, what is left of each (docs/16-PLANNER.md, P5).
  const nextPlans = (input.reference.plans ?? [])
    .map((p) => viewOf(p, { transactions: input.transactions, accounts: [], asOf: input.asOf }))
    .filter((v) => v.plan.setAside && !v.plan.goalId && v.plan.due.slice(0, 7) === first.slice(0, 7) && v.left > 0 && v.state !== "paid" && v.state !== "skipped" && v.state !== "removed");
  // Next month's allocations, as they will hold on its 1st; a plan of the same kind inside one, once (A5).
  const nextAllocations =
    allocatedIn(input.reference.allocations, first.slice(0, 7)) > 0
      ? monthAllocations(input.reference.allocations, input.transactions, first.slice(0, 7), first, nextPlans.map((v) => ({ id: v.plan.id, title: v.plan.title, item: v.plan.item, notes: v.plan.notes, left: v.left, counts: true })))
      : null;
  const reservedPlans = nextPlans.filter((v) => !nextAllocations?.plansInside.has(v.plan.id)).reduce((s, v) => s + v.left, 0);
  const reservedAllocations = nextAllocations?.held ?? 0;
  const beyond = brief.safe?.reservedAhead ?? 0;
  const safe = Math.max(0, carried - reservedBills - reservedDebt - reservedPlans - reservedAllocations - beyond);
  return { year, month, first, days, carried, keeping, reservedBills, reservedDebt, reservedPlans, reservedAllocations, beyond, safe, perDay: Math.floor(safe / days) };
}
