/**
 * Finance alerts.
 *
 * Ported from `GenerateFinanceAlerts` in Module6, with one change of approach.
 *
 * ── Why this is not a direct port ─────────────────────────────────────────
 *
 * The VBA works backwards. `GetBurnRate`, `GetShortfall`, `GetDailyBudget` and
 * `GetAvailableSpending` all read the same cell, `INSIGHTS!B26`, and pull
 * numbers back out of the sentence that was written into it:
 *
 *     searchPos = InStr(1, fullText, "Burn Rate:", vbTextCompare)
 *     numStr = Mid(fullText, numStart + 3, 20)
 *
 * The figures were computed, rendered to prose, then parsed out of the prose.
 * Rewording the sentence breaks the alert; a missing "Php" returns zero and the
 * alert quietly says everything is fine. Every one of those functions is
 * wrapped in `On Error Resume Next`, so a failure looks like a zero.
 *
 * Here the alerts read the ledger. Nothing is parsed, so nothing can be lost in
 * the round trip, and the wording is free to change.
 *
 * ── What is deliberately absent ───────────────────────────────────────────
 *
 * No alert invents advice. Each one states a figure the owner can check and
 * says what it is measured against. "You are spending too much" is not an
 * alert, it is an opinion; "PHP 8,791.37 spent of a PHP 7,700.00 budget with
 * 3 days left" is a fact they can act on.
 */

import { allocationAlerts, monthAllocations, monthOfDay, type AllocationLine } from "./monthAllocation";
import { allWalletBalances, walletBalance, walletDelta } from "./balances";
import { assessMonthFor } from "./budget";
import { overdue, STOPPED_AFTER_DAYS, upcoming, type BillStatus } from "./bills";
import { archivedStillOwing, debtClosing, whoOf } from "./connected";
import { basisWords, billWords, debtDue, debtNamedBy, dueIsFeeAsFee, feeFixesFor, feeFixWords, paymentsFiledAsSpending, positionsOf, type Debt } from "./debt";
import { creditRoom, limitCountsHint, limitHintWords, roomWords } from "./creditLimit";
import { addDays, daysBetween, daysLeftInMonth, firstOfMonth, formatMedium, getMonth, getYear, lastOfMonth, monthName } from "./dates";
import { categoryLimits } from "./budgetView";
import { limitKindOf, spendingTrackByKind } from "./kinds";
import { borrowedMoney, lenderNames } from "./borrowed";
import { isNeedRow } from "./spendNote";
import { budgetBeyondMoney, moneyForBudgetWords, type NextMonthStart } from "./monthPlan";
import { unusualRows, slipsInKind, wrongYears } from "./unusual";
import { wholeRows } from "./covers";
import { incomeSinceSet } from "./incomeBudget";
import { actionableIssues, checkIntegrity, KEPT_NOTE } from "./integrity";
import { monthTotals } from "./totals";
import { overdueGoals } from "./goalClose";
import { patternFindings, type Finding } from "./patterns";
import { incomeToCome } from "./incomeBudget";
import type { Account } from "./accounts";
import { byWhen, coverage, isSave, likelyPayments, misfiledSaving, smallRest, viewOf, whenOf, type Plan, type PlanView } from "./planner";
import type { Centavos } from "./money";
import type { Budgets, IsoDate, SpendingType, Transaction } from "./types";

export type AlertLevel = "over" | "warn" | "info";

/** Which part of the app a finding belongs to, so it can link there. */
export type AlertArea =
  | "budget"
  | "wallet"
  | "bills"
  | "debt"
  | "goals"
  /** How the money moved, rather than what it came to. */
  | "pattern"
  | "review"
  /** The Planner: a plan due, overdue, short, or paid without being linked (docs/16-PLANNER.md). */
  | "planner"
  /** Accounts and lists, fixed in Settings. */
  | "settings";

export interface Alert {
  readonly id: string;
  readonly level: AlertLevel;
  readonly area: AlertArea;
  readonly title: string;
  /** One line. The figure and what it is measured against. */
  readonly detail: string;
  /** Sorted on this, highest first. */
  readonly weight: number;
  /** How much money it is about, when more of it is worse: a cleared one comes back only once this has grown (`bellTarget.ts`). */
  readonly size?: Centavos | undefined;
  /** Words to search the Database for, when the finding is about particular rows. */
  readonly query?: string | undefined;
  /**
   * A debt payment to open in the Add form with its fee counted in the
   * payment (`feeFixesFor`): the finding is put right there, by the owner.
   */
  readonly feeFixId?: string | undefined;
  /** The button's words when they are not the area's, "Edit #0042". */
  readonly actionLabel?: string | undefined;
  /**
   * The bills a due-date finding is about, so the bell opens the form filled
   * in for the one bill, or the Dashboard's list for several. "Record it"
   * opened an empty form (owner, 13 December 2026: "a notification that
   * lead to database only", pointing nowhere).
   */
  readonly bills?: readonly { readonly item: string; readonly category: "Bills" | "Subscriptions"; readonly amount: Centavos }[] | undefined;
  /**
   * A wallet to top up: the bell opens the Add form as a transfer into it,
   * never saved. "Cash is running low" opened the Database searching
   * "Cash 2026-12", which the owner could not connect to the warning
   * (15 December 2026: "it redirect me to this section like it doesnt even
   * relate"). The warning says to top it up, so its button does that.
   */
  readonly topUp?: string | undefined;
  /**
   * Entries the owner can keep as they are from where the notice opens:
   * "If each is real" had only a sentence to type in the chat (owner,
   * 15 December 2026: "what if the entry is real"). Every row but the first.
   */
  readonly keepIds?: readonly string[] | undefined;
  /**
   * A rename that stopped part way: rows still under the old name of an
   * account. The bell's button moves them to its name, as the rename would
   * have; nothing else changes.
   */
  readonly finishRename?: { readonly from: string; readonly to: string } | undefined;
  /** An archived debt line or person with money still on it: the bell's button opens it again. */
  readonly reopenDebt?: string | undefined;
}

/** A figure as the Database search reads an exact amount ("p120.00"), worked in whole centavos. */
export function amountTerm(value: Centavos): string {
  const whole = Math.trunc(Math.abs(value) / 100);
  return `p${whole}.${String(Math.abs(value) % 100).padStart(2, "0")}`;
}

/** The Database search for one wallet's entries in the month of `asOf`, not every entry it ever had. */
export function walletMonthQuery(wallet: string, asOf: IsoDate): string {
  return `${/\s/.test(wallet.trim()) ? `"${wallet.trim()}"` : wallet.trim()} ${asOf.slice(0, 7)}`;
}

/**
 * The entries a pattern is about, as a Database search, so the bell opens
 * them. Insights does not list patterns, and "A long gap ended" opened it
 * with nothing to point at (owner, 17 November 2026: "I cannot find what or
 * where it is"). The search matches an entry's item, wallet and date.
 */
export function patternQuery(finding: { readonly id: string; readonly detail: string; readonly on?: IsoDate | undefined }): string | undefined {
  const id = finding.id;
  /*
   * The entry that ended the gap, by its kind and day: the kind alone opened
   * every School entry there ever was (13 December 2026).
   */
  if (id.startsWith("streak-")) {
    const kind = id.slice("streak-".length);
    return kind ? (finding.on ? `${kind} ${finding.on}` : kind) : undefined;
  }
  if (id.startsWith("zeroes-")) return id.slice("zeroes-".length) || undefined;
  const on = /^velocity-(\d{4}-\d{2}-\d{2})$/.exec(id)?.[1];
  if (on) return on;
  if (id === "migration") return /\bwhile\s+(.+?)\s+rose by\b/.exec(finding.detail)?.[1]?.trim() || undefined;
  return undefined;
}

/**
 * Plain headings. The detail carries the figures, so the title only has to
 * say which kind of thing this is.
 */
const PATTERN_TITLE: Record<Finding["kind"], string> = {
  velocity: "Money left quickly after it arrived",
  migration: "Spending shifted rather than dropped",
  repetition: "This has happened before",
  streak: "A long gap ended",
  uncategorised: "Rows with no category",
};

export interface AlertInput {
  readonly transactions: readonly Transaction[];
  readonly accounts: readonly Account[];
  readonly budgets: Budgets;
  readonly debts: readonly Debt[];
  readonly bills: readonly BillStatus[];
  readonly lowBalanceThreshold: Centavos;
  readonly asOf: IsoDate;
  /** The kinds of spending, with the owner's needs and wants marked. */
  readonly spendingTypes?: readonly Pick<SpendingType, "name" | "necessity">[] | undefined;
  /** This month's safe to spend and what is left of the spending budget (`monthBrief`), for the budget against the money. */
  readonly safe?:
    | {
        readonly safe: Centavos;
        readonly budgetLeft: Centavos | null;
        readonly wallets: Centavos;
        readonly todayShare?: Centavos | undefined;
        /** What is still due, so the budget is measured against the money with the plans counted in safe to spend added back (`spendable`). */
        readonly reservedBills?: Centavos;
        readonly reservedDebt?: Centavos;
        readonly reservedPlans?: Centavos;
        readonly reservedAllocations?: Centavos | undefined;
        readonly reservedAhead?: Centavos | undefined;
      }
    | null
    | undefined;
  /** What next month starts at, in this month's last week (`nextMonthStart`). */
  readonly next?: NextMonthStart | null | undefined;
  /** The Planner's plans, and what the wallets hold after the bills and debt payments, before any plan. */
  readonly plans?: readonly Plan[] | undefined;
  readonly freeBeforePlans?: Centavos | null | undefined;
  /** The allocations (docs/17-ALLOCATIONS.md): over one, past a week's share, the first-week copy offer. */
  readonly allocations?: readonly AllocationLine[] | undefined;
}

/** Pace of spending so far this month, per day. */
export function burnRate(
  transactions: readonly Transaction[],
  asOf: IsoDate,
): Centavos {
  const year = getYear(asOf);
  const month = getMonth(asOf);
  const dayOfMonth = Number(asOf.slice(8, 10));
  if (dayOfMonth <= 0) return 0;
  /*
   * So far means up to today, and a day's figure is rounded down as every
   * other one is: an entry dated later in the month counted here, and the
   * rate rounded up, so the prompt carried PHP 1,759.51 beside Insights'
   * PHP 1,759.50 (6 October 2026 audit).
   */
  const sofar = transactions.filter((t) => t.date <= asOf);
  return Math.floor(monthTotals(sofar, year, month).total / dayOfMonth);
}

/** Days left in the month, including today. The one count, from `dates.ts`. */
export const daysLeft = daysLeftInMonth;

/**
 * Before this many days a month's average a day is a handful of entries,
 * and one repair or trip decides it. The pace alert waits, and the model is
 * told the average is too early to read (6 October 2026: "No, that budget
 * will not work at your current pace" on the fifth, after a PHP 1,534.00
 * repair).
 */
export const PACE_FROM_DAY = 7;

/**
 * What is left of the budget, spread over the days remaining.
 *
 * Null when no budget is set for the month: a daily figure derived from no
 * budget is a number with nothing behind it.
 */
export function dailyAllowance(
  transactions: readonly Transaction[],
  budgets: Budgets,
  asOf: IsoDate,
): Centavos | null {
  const assessment = assessMonthFor(transactions, budgets, getYear(asOf), getMonth(asOf));
  if (assessment.combined.budget <= 0) return null;
  const left = daysLeft(asOf);
  if (left === 0) return 0;
  const r = assessment.combined.remaining;
  // Rounded down, never a centavo more than is left, as the screens do; over, rounded towards zero.
  return r < 0 ? Math.ceil(r / left) : Math.floor(r / left);
}

/**
 * Every finding, worst first.
 *
 * Reporting only. Nothing here changes a row, and nothing auto-corrects, which
 * is the same rule the integrity checks follow (CLAUDE.md §4).
 */
export function financeAlerts(input: AlertInput): Alert[] {
  const { transactions, accounts, budgets, debts, bills, lowBalanceThreshold, asOf } = input;
  const out: Alert[] = [];
  /** Wallets kept low or empty on purpose: nothing about them nags, the zero count included (19 October 2026 audit). */
  const restingWallets = new Set<string>();
  /*
   * The ledger as saved, for every check about entries themselves: one record
   * number, one entry; a date typed wrong; the same bill twice. The rows given
   * here may be spread over the days a date range covers, and three days of
   * one trip are not three entries (owner's backup, 12 October 2026: the bell
   * called #3933 a duplicate saved by two devices and offered to bin it).
   */
  const ledger = wholeRows(transactions);

  const year = getYear(asOf);
  const month = getMonth(asOf);
  const assessment = assessMonthFor(transactions, budgets, year, month);
  const left = daysLeft(asOf);

  // ── Budget ───────────────────────────────────────────────────────────────
  if (assessment.combined.budget > 0) {
    const over = -assessment.combined.remaining;
    if (over > 0) {
      out.push({
        id: "budget-over",
        level: "over",
        area: "budget",
        title: "Over budget this month",
        detail: `${money(assessment.combined.spent)} spent of ${money(assessment.combined.budget)}, over by ${money(over)}, with ${left} day${left === 1 ? "" : "s"} left.`,
        weight: 100 + fraction(over, assessment.combined.budget),
        size: over,
      });
    } else {
      /*
       * The spending budget against spending, when the month has one. On 3
       * October 2026 this said "₱4,964.95 left over 29 days is ₱171.21 a
       * day" beside the Dashboard's "₱3,264.95 left of the spending budget,
       * ₱112.58 a day": the first counted the ₱1,700.00 for bills, which is
       * not money to spend on anything else. Without a spending budget it is
       * the whole budget, as before.
       */
      const ownTrack = assessment.spending.budget > 0;
      const remaining = ownTrack ? assessment.spending.remaining : assessment.combined.remaining;
      /*
       * The spending budget can be over while the whole budget is not, when
       * bills came in under theirs. The bell said "PHP 416.05 left" beside the
       * Dashboard's "PHP 416.05 over" (12 October 2026 audit).
       */
      if (ownTrack && remaining < 0) {
        out.push({
          id: "spending-over",
          level: "over",
          area: "budget",
          title: "Spending is over its budget",
          detail: `${money(assessment.spending.spent)} spent of the ${money(assessment.spending.budget)} spending budget, over by ${money(-remaining)}, with ${left} day${left === 1 ? "" : "s"} left. Bills and subscriptions still have room, which is why the whole budget is not over.`,
          weight: 90 + fraction(-remaining, assessment.spending.budget),
          size: -remaining,
        });
      }
      const perDay = ownTrack ? (left > 0 ? Math.floor(Math.max(0, remaining) / left) : 0) : dailyAllowance(transactions, budgets, asOf);
      const dayOfMonth = Number(asOf.slice(8, 10));
      const rate = ownTrack ? (dayOfMonth > 0 ? Math.floor(assessment.spending.spent / dayOfMonth) : 0) : burnRate(transactions, asOf);
      // Only worth saying when the current pace would actually break it, and once there is a pace to read.
      if (remaining >= 0 && perDay !== null && rate > perDay && left > 0 && dayOfMonth >= PACE_FROM_DAY) {
        out.push({
          id: "budget-pace",
          level: "warn",
          area: "budget",
          title: "Spending faster than the budget allows",
          detail: `${money(rate)} a day so far. ${money(remaining)} ${ownTrack ? "of the spending budget " : ""}left over ${left} day${left === 1 ? "" : "s"} is ${money(perDay)} a day.`,
          weight: 70,
        });
      }
    }
  }

  // ── The budget against the money ─────────────────────────────────────────
  {
    const sf = input.safe;
    const beyond = sf ? budgetBeyondMoney(sf) : 0;
    if (sf && sf.budgetLeft !== null && beyond > 0) {
      /*
       * Early in a month the usual income may not have come yet: on November
       * 1 this warned to lower the budget the owner had set from their usual
       * month the week before. Said as what it counts on, not as a fault,
       * while the usual month still covers it (`incomeToCome`).
       */
      const come = incomeToCome(input.transactions, accounts.filter((a) => a.kind === "spending" && !a.archived).map((a) => a.name), Number(asOf.slice(0, 4)), Number(asOf.slice(5, 7)), asOf);
      const counts = come.toCome > 0 && beyond <= come.toCome;
      out.push({
        id: "budget-beyond-money",
        level: counts ? "info" : "warn",
        area: "budget",
        title: counts ? `The spending budget counts on income still to come` : `The spending budget is ${money(beyond)} more than your money can cover`,
        detail: counts
          ? `${money(sf.budgetLeft)} is left of it, but ${moneyForBudgetWords(sf, money)}. Your usual month brings about ${money(come.usual)} into your wallets and ${money(come.soFar)} has come in so far: if the rest comes as usual, it holds. If it will not, lower it on the Budget screen.`
          : `${money(sf.budgetLeft)} is left of it, but ${moneyForBudgetWords(sf, money)}.${come.toCome > 0 ? ` Even with about ${money(come.toCome)} more coming as usual, it is ${money(beyond - come.toCome)} short.` : ""} Lower it on the Budget screen, under Budget and your money.`,
        weight: counts ? 40 : 72,
      });
    }
  }

  // ── Next month's bills against what is left ──────────────────────────────
  /*
   * The Dashboard says what next month starts at; the bell says so when its
   * bills need more than is left, so it is seen before the 1st, not on it
   * (26 October 2026: "make sure all parts of the system are connected").
   */
  {
    const n = input.next;
    const due = n ? n.reservedBills + n.reservedDebt + n.reservedPlans + (n.reservedAllocations ?? 0) + (n.beyond ?? 0) : 0;
    if (n && due > 0 && n.safe === 0) {
      const short = due - Math.max(0, n.carried);
      const name = monthName(n.month);
      out.push({
        id: `next-month-short-${n.first}`,
        level: "warn",
        area: "budget",
        title: `${name}'s bills need ${money(short)} more than is left`,
        detail: `On 1 ${name} its bills, subscriptions${n.reservedDebt > 0 ? " and debt payments" : ""} come to ${money(due)}, and ${money(Math.max(0, n.carried))} is left for them if today's figure is kept to until then. Until money comes in, ${name} starts at ${money(0)} a day.`,
        weight: 50,
        size: short,
      });
    }
  }

  // ── Money that came in after the budget was set ─────────────────────────
  /*
   * "Nov 1 budget is 5000, then I earn 10k, then I can adjust" (owner, 12
   * October 2026). Said once it has come in, so the budget can follow it:
   * the Budget screen splits it into spending, bills or savings, checked
   * against the money (`incomeBudget.ts`). Never changed without the owner.
   */
  {
    // Into a spending wallet only: bank interest into savings is savings growing, not money for the budget (27 October 2026).
    const spendingWallets = input.accounts.filter((a) => a.kind === "spending" && !a.archived).map((a) => a.name);
    const since = incomeSinceSet(transactions, budgets[String(year)], year, month, spendingWallets);
    if (since.setOn && since.amount >= 10000) {
      out.push({
        id: `income-since-budget-${year}-${month}-${since.amount}`,
        level: "info",
        area: "budget",
        title: `${money(since.amount)} came in since you set the ${monthName(month)} budget`,
        detail: `On the Budget screen, Budget and your money puts it into spending, bills or savings, and checks that the budget is never more than your money can cover. Or say "add the money that came in to my budget" in the chat.`,
        weight: 36,
      });
    }
  }

  // ── A kind of spending past or near its limit ───────────────────────────
  /*
   * Nothing outside the Budget screen ever said a kind was past its limit:
   * not the bell, not the Dashboard, not the AI, which reads these. Food at
   * PHP 4,691.00 of a PHP 3,000.00 limit went unmentioned everywhere (7
   * October 2026 limits audit). Same figures as the Budget screen
   * (`kinds.ts`, `spendingTrackByKind`). A need is said as calmly as a want.
   */
  {
    const limits = categoryLimits(budgets[String(year)], month);
    if (limits.size > 0) {
      const spent = spendingTrackByKind(transactions, { start: firstOfMonth(year, month), end: lastOfMonth(year, month) }, debts);
      for (const [kind, limit] of limits) {
        const used = spent.get(kind) ?? 0;
        if (used > limit) {
          out.push({
            id: `limit-over-${kind.toLowerCase()}`,
            level: "warn",
            area: "budget",
            title: `${kind} is past its limit`,
            detail: `${money(used)} of the ${money(limit)} limit for ${monthName(month)}: ${money(used - limit)} over${left > 0 ? `, with ${left} day${left === 1 ? "" : "s"} left` : ""}.`,
            weight: 68,
            size: used - limit,
            query: `${kind} ${year}-${String(month).padStart(2, "0")}`,
          });
        } else if (used * 10 >= limit * 9 && left > 0) {
          const room = limit - used;
          out.push({
            id: `limit-near-${kind.toLowerCase()}`,
            level: "info",
            area: "budget",
            title: room === 0 ? `${kind} has reached its limit` : `${kind} is near its limit`,
            detail:
              room === 0
                ? `The whole ${money(limit)} limit is spent, with ${left} day${left === 1 ? "" : "s"} left in ${monthName(month)}.`
                : `${money(used)} of the ${money(limit)} limit: ${money(room)} left for ${left} day${left === 1 ? "" : "s"}, ${money(Math.floor(room / left))} a day.`,
            weight: 42,
            query: `${kind} ${year}-${String(month).padStart(2, "0")}`,
          });
        }
      }
    }
  }

  // ── Borrowed money, and money held for someone ───────────────────────────
  /*
   * The owner, 7 October 2026: "knows how much money I have that is not
   * from loan or credit, then it warns me, like you're using that money from
   * credit and you spend it to treat". Followed through every transfer and
   * withdrawal (`borrowed.ts`): what is borrowed in the accounts now, and
   * what of this month's spending it paid for, wants named first.
   */
  if (debts.length > 0) {
    /*
     * The accounts the Dashboard counts (open ones, goals and reserves
     * included) and every row, as the balances count them, so the bell and
     * the Dashboard give one figure (7 October 2026 engine review).
     */
    const names = accounts.filter((a) => !a.archived).map((a) => a.name);
    const b = borrowedMoney(transactions, debts, names);
    const start = firstOfMonth(year, month);
    const used = new Map<string, Centavos>();
    let wantTotal = 0;
    let needTotal = 0;
    // The accounts the wants were paid from: own money can run out in one and not another.
    const paidFrom = new Set<string>();
    const lenders = new Map<string, Centavos>();
    for (const t of transactions) {
      if (t.date < start || t.date > asOf) continue;
      const use = b.spent.get(t.id);
      if (!use) continue;
      const kind = limitKindOf(t) ?? (t.item.trim() || "Other");
      if (isNeedRow(t, limitKindOf(t), input.spendingTypes)) needTotal += use.amount;
      else {
        wantTotal += use.amount;
        used.set(kind, (used.get(kind) ?? 0) + use.amount);
        if (t.fromWallet.trim()) paidFrom.add(t.fromWallet.trim());
      }
      for (const [id, v] of use.from) lenders.set(id, (lenders.get(id) ?? 0) + v);
    }
    /*
     * Money held for someone spent on a want is theirs spent on the owner's
     * want: the save note said so, the bell did not (12 October 2026 audit, B5).
     */
    let heldWants = 0;
    const heldFor = new Map<string, Centavos>();
    const heldKinds = new Map<string, Centavos>();
    for (const t of transactions) {
      if (t.date < start || t.date > asOf) continue;
      const use = b.spentHeld.get(t.id);
      if (!use || isNeedRow(t, limitKindOf(t), input.spendingTypes)) continue;
      heldWants += use.amount;
      const kind = limitKindOf(t) ?? (t.item.trim() || "Other");
      heldKinds.set(kind, (heldKinds.get(kind) ?? 0) + use.amount);
      for (const [id, v] of use.from) heldFor.set(id, (heldFor.get(id) ?? 0) + v);
    }
    if (heldWants > 0) {
      const people = [...heldFor.keys()].map((id) => debts.find((d) => d.id === id)).map((d) => d?.counterparty.trim() || d?.name || "someone");
      out.push({
        id: `held-wants-${year}-${month}`,
        level: "warn",
        area: "debt",
        title: `${money(heldWants)} held for ${[...new Set(people)].join(" and ")} went to wants this month`,
        detail: `${[...heldKinds].sort((x, y) => y[1] - x[1]).slice(0, 3).map(([k, v]) => `${k} ${money(v)}`).join(", ")}. That money is theirs; your own had run out when it was spent.`,
        weight: 67,
      });
    }
    if (wantTotal > 0) {
      const list = [...used].sort((x, y) => y[1] - x[1]).slice(0, 3).map(([k, v]) => `${k} ${money(v)}`);
      out.push({
        id: `borrowed-wants-${year}-${month}`,
        level: "warn",
        area: "debt",
        title: `${money(wantTotal)} of borrowed money went to wants this month`,
        detail: `${list.join(", ")}, from ${lenderNames(lenders, debts)}: your own money in ${[...paidFrom].join(" and ") || "those accounts"} had run out.${needTotal > 0 ? ` ${money(needTotal)} more went to needs.` : ""}${b.inHand > 0 ? ` ${money(b.inHand)} borrowed is still in your accounts.` : ""}`,
        weight: 66,
        size: wantTotal,
      });
    } else if (needTotal > 0) {
      out.push({
        id: `borrowed-needs-${year}-${month}`,
        level: "info",
        area: "debt",
        title: `${money(needTotal)} of borrowed money paid for needs this month`,
        detail: `From ${lenderNames(lenders, debts)}, once your own money had run out.`,
        weight: 34,
        size: needTotal,
      });
    }
    // Said in the finding above already when borrowed money went to wants: one finding about it, not two.
    if (b.inHand > 0 && wantTotal === 0) {
      const whose = new Map([...b.byLender].filter(([id]) => debts.find((d) => d.id === id)?.form !== "pass-through"));
      out.push({
        id: "borrowed-in-hand",
        level: "info",
        area: "debt",
        title: `${money(b.inHand)} of your money is borrowed`,
        detail: `From ${lenderNames(whose, debts)}, in ${[...b.byAccount].map(([a, v]) => `${a} ${money(v)}`).join(", ")}. Your own money is ${money(b.own)}; spending past it spends what you borrowed.`,
        weight: 32,
        size: b.inHand,
      });
    }
    if (b.heldForOthers > 0) {
      const whose = new Map([...b.byLender].filter(([id]) => debts.find((d) => d.id === id)?.form === "pass-through"));
      out.push({
        id: "held-in-hand",
        level: "info",
        area: "debt",
        // Named by the person, as the save note names them, not by the line ("Tita Joan", not "Tita Joan's money").
        title: `${money(b.heldForOthers)} in your accounts is held for ${[...new Set([...whose.keys()].map((id) => debts.find((d) => d.id === id)).map((d) => d?.counterparty.trim() || d?.name || "someone"))].join(" and ") || lenderNames(whose, debts)}`,
        detail: `It is not yours to spend. Your own money is ${money(b.own)}.`,
        weight: 33,
        size: b.heldForOthers,
      });
    }
  }

  // ── Wallets running low ──────────────────────────────────────────────────
  /*
   * By how the wallet is used, not by its balance alone. "Gcash is empty"
   * led the bell every time, though the owner keeps Gcash empty on purpose
   * as a backup (13 October 2026): "remind me once in a while, not every
   * single time". Now:
   *   below zero        always, red: something saved from it is missing
   *                     what came in first, or an amount is off;
   *   just ran low      once, for three days from the day it went under;
   *   low and in use    while money still leaves it (in the last 7 days);
   *   resting           nothing at all: low or empty, and nothing has left
   *                     it since it went under.
   */
  if (lowBalanceThreshold > 0) {
    const DAY = 86_400_000;
    const ago = (iso: IsoDate): number => Math.round((Date.parse(`${asOf}T00:00:00Z`) - Date.parse(`${iso}T00:00:00Z`)) / DAY);
    for (const account of accounts) {
      if (account.archived || account.kind !== "spending") continue;
      const balance = walletBalance(transactions, account.name);
      if (balance >= lowBalanceThreshold) continue;
      restingWallets.add(account.name);

      // Walk its rows in order: the day it last went under the warning, and the last day money left it.
      const isIt = (w: string): boolean => w === account.name;
      const rows = transactions
        .filter((t) => t.date <= asOf && (t.fromWallet === account.name || t.toWallet === account.name))
        .sort((x, y) => x.date.localeCompare(y.date) || x.recordNumber - y.recordNumber);
      let running = 0;
      let wentUnder: IsoDate | null = null;
      let lastOut: IsoDate | null = null;
      for (const t of rows) {
        const before = running;
        const delta = walletDelta(t, isIt);
        running += delta;
        if (before >= lowBalanceThreshold && running < lowBalanceThreshold) wentUnder = t.date;
        if (delta < 0) lastOut = t.date;
      }
      const usedSince = lastOut !== null && wentUnder !== null && lastOut >= wentUnder && ago(lastOut) <= 7;
      const justNow = wentUnder !== null && ago(wentUnder) <= 3;

      if (balance < 0) {
        out.push({
          id: `low-${account.id}`,
          level: "over",
          area: "wallet",
          title: `${account.name} is below zero`,
          detail: `−${money(-balance)}. A wallet cannot hold less than nothing: something saved from it is missing the money that came in first, or an amount is off.`,
          weight: 90,
          query: walletMonthQuery(account.name, asOf),
        });
        continue;
      }
      if (!usedSince && !justNow) continue;
      restingWallets.delete(account.name);
      out.push({
        id: `low-${account.id}`,
        level: usedSince ? "warn" : "info",
        area: "wallet",
        title: balance === 0 ? `${account.name} is empty` : `${account.name} is running low`,
        detail: usedSince
          ? `${money(balance)} left, below your ${money(lowBalanceThreshold)} minimum, and it was last used on ${formatMedium(lastOut!)}. Top it up before the next payment from it.`
          : `${money(balance)} left since ${formatMedium(wentUnder!)}. If you keep it low on purpose, this warning clears on its own.`,
        weight: usedSince ? 55 : 25,
        topUp: account.name,
        actionLabel: `Top up ${account.name}`,
      });
    }
  }

  // ── Bills ────────────────────────────────────────────────────────────────
  /*
   * Past due, told apart from long gone. Netflix, last paid in January 2025,
   * was "past due" in September 2026 beside a Google Drive payment a month
   * late: one needs paying and the other was cancelled long ago. A bill
   * unpaid for three months is asked about rather than called late.
   */
  const lapsed = (b: BillStatus): boolean => b.lastPaid !== undefined && daysBetween(b.lastPaid, asOf) > STOPPED_AFTER_DAYS;
  const late = overdue(bills).filter((b) => !lapsed(b));
  if (late.length > 0) {
    out.push({
      id: "bills-overdue",
      level: "over",
      area: "bills",
      title: `${late.length} bill${late.length === 1 ? "" : "s"} past due`,
      detail: `${late.map((b) => b.item).join(", ")}. Predicted due before today and not yet paid. Stopped paying one? Press Stop beside it in Settings, under Categories, and it is no longer expected.`,
      weight: 85,
    });
  }
  const gone = overdue(bills).filter(lapsed);
  if (gone.length > 0) {
    out.push({
      id: "bills-lapsed",
      level: "warn",
      area: "bills",
      title: `${gone.length === 1 ? `${gone[0]!.item} may have` : `${gone.length} bills may have`} stopped`,
      detail: `${gone.map((b) => `${b.item}, last paid ${formatMedium(b.lastPaid!)}`).join("; ")}. If you no longer pay ${gone.length === 1 ? "it" : "them"}, press Stop in Settings, under Categories, and ${gone.length === 1 ? "it is" : "they are"} no longer expected.`,
      weight: 50,
    });
  }

  /**
   * Due today and due tomorrow, split out and weighted above everything.
   *
   * This is the VBA's own priority order, and it was right: `msgDueToday`
   * and `msgDueTomorrow` outranked the budget line, the balance line and
   * the shortfall warning, because they are the only ones with a deadline
   * you can still act on. Folding them into one "due within a week" line
   * at the bottom of the list buried the one thing that was actually due.
   *
   * The amount comes too. The VBA listed names only, which meant reaching
   * for the phone to find out what it would cost.
   */
  const dated = (b: BillStatus): number => b.daysToDue ?? Number.POSITIVE_INFINITY;

  const dueToday = bills.filter((b) => !b.paidThisMonth && dated(b) === 0);
  if (dueToday.length > 0) {
    out.push({
      id: "bills-today",
      level: "warn",
      area: "bills",
      title: `Due today: ${dueToday.map((b) => b.item).join(", ")}`,
      detail: `${money(sumOf(dueToday))} expected, going by what each cost last time.`,
      weight: 88,
      bills: dueToday.map(billOf),
    });
  }

  const dueTomorrow = bills.filter((b) => !b.paidThisMonth && dated(b) === 1);
  if (dueTomorrow.length > 0) {
    out.push({
      id: "bills-tomorrow",
      level: "info",
      area: "bills",
      title: `Due tomorrow: ${dueTomorrow.map((b) => b.item).join(", ")}`,
      detail: `${money(sumOf(dueTomorrow))} expected, going by what each cost last time.`,
      weight: 75,
      bills: dueTomorrow.map(billOf),
    });
  }

  // The rest of the week, which is information rather than a deadline.
  const soon = upcoming(bills, 7).filter((b) => dated(b) > 1);
  if (soon.length > 0) {
    /*
     * Each one with its day and amount, called what it is: "1 more bill due
     * this week" gave no day, said "more" with nothing before it and called a
     * subscription a bill (19 October 2026 audit).
     */
    const more = dueToday.length > 0 || dueTomorrow.length > 0 ? "more " : "";
    const kind = soon.every((b) => b.category === "Subscriptions") ? "subscription" : soon.every((b) => b.category === "Bills") ? "bill" : "bill or subscription";
    out.push({
      id: "bills-soon",
      level: "info",
      area: "bills",
      title: soon.length === 1 ? `${soon[0]!.item} is due ${soon[0]!.nextDue ? formatMedium(soon[0]!.nextDue) : "this week"}` : `${soon.length} ${more}${kind === "bill or subscription" ? "bills and subscriptions" : `${kind}s`} due this week`,
      detail: `${soon.map((b) => `${b.item} ${money(b.lastAmount)}${b.nextDue ? ` on ${formatMedium(b.nextDue)}` : ""}`).join(", ")}${soon.length > 1 ? `: ${money(sumOf(soon))} in total` : ""}, going by what ${soon.length === 1 ? "it" : "each"} cost last time.`,
      weight: 40,
      bills: soon.map(billOf),
    });
  }

  /**
   * Patterns, which is the part a total cannot say.
   *
   * Everything above this point reports a number that is already on screen
   * somewhere. These report how the numbers got there, which is the only
   * kind of finding that can change the next decision rather than describe
   * the last one. See `domain/patterns.ts`.
   */
  for (const finding of patternFindings({
    transactions,
    asOf,
    wallets: accounts.filter((a) => a.kind === "spending" && !a.archived).map((a) => a.name),
  })) {
    /*
     * The bell is for now: money that left quickly a month ago led "What
     * needs attention?" on 13 October 2026, above what was due that week.
     * Insights keeps the history.
     */
    const on = /^velocity-(\d{4}-\d{2}-\d{2})$/.exec(finding.id)?.[1];
    if (on && daysBetween(on, asOf) > 14) continue;
    if (finding.id.startsWith("zeroes-") && restingWallets.has(finding.id.slice("zeroes-".length))) continue;
    const query = patternQuery(finding);
    out.push({
      id: finding.id,
      level: finding.weight >= 80 ? "warn" : "info",
      area: "pattern",
      title: PATTERN_TITLE[finding.kind],
      detail: finding.detail,
      weight: finding.weight,
      ...(query ? { query } : {}),
    });
  }

  // ── Debt ─────────────────────────────────────────────────────────────────
  /**
   * A payment late or due within the week, on the date the Debt screen shows.
   *
   * This read only a fixed `dueDate` that nothing in the app could set, so no
   * debt was ever reported due: on 2026-09-15 Maya Credit had gone twelve
   * days past the date its own card printed, and the list said nothing.
   * `debtDue` works the date out the way the card does.
   */
  /*
   * Archived with money still on it: archived before that was checked, or a
   * payment on it moved to the bin or edited since. It is off the Debt
   * screen while net worth still counts it, so it is said here, and its due
   * date with it (29 December 2026).
   */
  const shut = archivedStillOwing(debts, transactions);
  for (const { debt: d } of shut) {
    const why = debtClosing(d, transactions);
    if (why.ok) continue;
    out.push({
      id: `archived-owed-${d.id}`,
      level: "warn",
      area: "debt",
      title: `${whoOf(d)} is archived with money still on it`,
      detail: `${why.reason} Archived, it is off the Debt screen while net worth still counts it. Open it again to finish it.`,
      weight: 71,
      reopenDebt: d.id,
      actionLabel: "Open it again",
    });
  }
  const live = debts.filter((d) => !d.archived || shut.some((x) => x.debt.id === d.id));
  /*
   * A payment with the lender's fees typed in Fee: what is left looks owed
   * and due, and was paid. Said here, where the Dashboard and the bell look,
   * and the reminder below is left out when that is all that is due. The
   * owner, 2 December 2026, with the fee still "to pay" on the Dashboard:
   * "nothing is change".
   */
  for (const d of live) {
    for (const found of feeFixesFor(d, transactions)) {
      const words = feeFixWords(d, found);
      out.push({ id: `feeowed-${found.payment.id}`, level: "warn", area: "debt", title: words.title, detail: words.detail, weight: 92, feeFixId: found.payment.id, actionLabel: words.button });
    }
  }
  for (const p of positionsOf(live, transactions, asOf)) {
    const due = debtDue(p, transactions, asOf);
    if (due.nextDue === undefined || due.daysToDue === undefined || due.daysToDue > 7) continue;
    if (dueIsFeeAsFee(due.amountDue, feeFixesFor(p.debt, transactions))) continue;
    const late = due.daysToDue < 0;
    const days = Math.abs(due.daysToDue);
    const owed = p.debt.kind === "payable";
    const worked = due.basis === "last-payment" || due.basis === "borrowed" ? `, ${basisWords(due.basis)}` : "";
    out.push({
      id: `debt-${p.debt.id}`,
      level: late ? "over" : "warn",
      area: "debt",
      title: late
        ? `${p.debt.name} ${owed ? "payment" : "repayment to you"} is ${days} day${days === 1 ? "" : "s"} late`
        : days === 0
          ? `${p.debt.name} is due today`
          : `${p.debt.name} is due in ${days} day${days === 1 ? "" : "s"}`,
      detail: `Due ${formatMedium(due.nextDue)}${worked}${billWords(due)}. ${money(due.amountDue)} ${owed ? "to pay" : "to collect"}${
        due.amountDue < p.outstanding ? `, of ${money(p.outstanding)} outstanding` : ""
      }.`,
      weight: late ? 95 : 65,
    });
  }

  /**
   * A bill about to close, on a line with a billing day and a separate day
   * the payment is due: what is owed now goes on it, and anything borrowed
   * after it waits for the next one. Only a nudge; nothing is late yet.
   * Without a separate payment day, closing is the due date, and the alert
   * above already says so.
   */
  for (const p of positionsOf(live, transactions, asOf)) {
    if (p.debt.kind !== "payable" || p.outstanding <= 0 || !p.debt.dueDay) continue;
    const due = debtDue(p, transactions, asOf);
    if (!due.bill) continue;
    const days = daysBetween(asOf, due.bill.next);
    if (days < 0 || days > 3) continue;
    const onIt = p.outstanding - due.bill.billed;
    if (onIt <= 0) continue;
    out.push({
      id: `bill-${p.debt.id}-${due.bill.next}`,
      level: "info",
      area: "debt",
      title:
        days === 0
          ? `${p.debt.name}'s bill closes today`
          : `${p.debt.name}'s bill closes in ${days} day${days === 1 ? "" : "s"}`,
      detail: `${money(onIt)} borrowed since the last bill goes on the bill of ${formatMedium(due.bill.next)}. Anything borrowed after it goes on the next one.`,
      weight: 30,
    });
  }

  /**
   * A credit line at or near its limit, with the payment that frees it.
   *
   * The owner, 27 September 2026: the assistant and the notifications should
   * say "you reach your credit limit and the deadline is nearing". Only lines
   * whose lender sets a limit (`creditLimit.ts`); the due date comes from the
   * same `debtDue` the card uses, so the two never disagree.
   */
  for (const p of positionsOf(live, transactions, asOf)) {
    const room = creditRoom(p.debt, transactions, asOf);
    if (!room || room.state === "ok") continue;
    const due = debtDue(p, transactions, asOf);
    const when =
      due.nextDue && due.daysToDue !== undefined && p.outstanding > 0
        ? ` ${money(due.amountDue || p.outstanding)} is due ${formatMedium(due.nextDue)}, ${
            due.daysToDue < 0
              ? `${Math.abs(due.daysToDue)} day${due.daysToDue === -1 ? "" : "s"} late`
              : due.daysToDue === 0
                ? "today"
                : `in ${due.daysToDue} day${due.daysToDue === 1 ? "" : "s"}`
          }.`
        : "";
    const soon = due.daysToDue !== undefined && due.daysToDue <= 7;
    /*
     * Past the limit only by the fees, when the lender has since let a
     * borrowing through: the setting, not the line, is most likely wrong.
     * Said as that, with where to change it, never changed here (Maya
     * Credit, "past its limit" in red from 28 November 2026, after Maya had
     * let the owner borrow that day).
     */
    const hint = limitCountsHint(p.debt, transactions, asOf);
    if (hint && (hint.byBorrowed.state === "ok" || hint.byBorrowed.state === "near")) {
      const lender = p.debt.counterparty.trim() || p.debt.name;
      out.push({
        id: `limit-counts-${p.debt.id}`,
        level: "warn",
        area: "debt",
        title: `${p.debt.name}'s limit may count only what was borrowed`,
        detail: `${limitHintWords(hint, lender, p.debt.name)}${when}`,
        weight: soon ? 80 : 66,
      });
      continue;
    }
    out.push({
      id: `limit-${p.debt.id}`,
      level: room.state === "over" ? "over" : room.state === "reached" || soon ? "warn" : "info",
      area: "debt",
      title:
        room.state === "over"
          ? `${p.debt.name} is past its limit${soon ? " and a payment is due" : ""}`
          : room.state === "reached"
            ? `${p.debt.name} has reached its limit${soon ? " and a payment is due" : ""}`
            : `${p.debt.name} is close to its limit`,
      detail: `${roomWords(room)}.${when}`,
      weight: room.state === "over" ? 90 : room.state === "reached" ? (soon ? 85 : 70) : 45,
    });
  }

  /**
   * A line that came back more than it went out: collected more than was
   * lent, or paid more than was borrowed. Every total counts it as nothing
   * owed, so it showed as -PHP 1.00 in two places and PHP 0.00 in two
   * others, and nothing said why (6 October 2026 audit, Father's line).
   * Reported, never put right: the row that is off is the owner's to find.
   */
  for (const p of positionsOf(debts, transactions, asOf)) {
    if (p.outstanding >= 0) continue;
    const back = p.debt.kind === "receivable" ? "collected than was lent" : "paid than was owed";
    /*
     * Money paid or held for someone, past zero (PHP 600.00 back on a PHP
     * 599.00 bill): said as the extra, with the one step that clears it,
     * which moves no money (settleLine.ts). A loan keeps its own words.
     */
    const who = p.debt.counterparty.trim() || p.debt.name;
    const behalf = p.debt.form === "pass-through";
    out.push({
      id: `debt-below-zero-${p.debt.id}`,
      level: "info",
      area: "debt",
      title: behalf
        ? p.debt.kind === "receivable"
          ? `${who} gave you ${money(-p.outstanding)} extra`
          : `You gave ${who} ${money(-p.outstanding)} extra`
        : `${p.debt.name} is ${money(-p.outstanding)} below nothing`,
      detail: behalf
        ? `It is already ${p.debt.kind === "receivable" ? "in" : "out of"} your wallet. If that is right, press "Clear the ${money(-p.outstanding)} extra" beside ${who} on Home, or say "clear ${who}" in the chat: it moves no money. If an amount is off, edit that entry instead.`
        : `${money(-p.outstanding)} more was ${back}, so every total counts this line as settled. Open its rows: an amount may be off, or a row may belong to another line.`,
      weight: 35,
      query: p.debt.name,
    });
  }

  /**
   * Payments to a debt filed as spending, in the last three months.
   *
   * The money left the wallet and counted as spending, and what is owed
   * never came down, so the debt reads higher than it is and the month's
   * spending higher than it was. See `paymentsFiledAsSpending`.
   */
  const misfiled = new Map<string, { name: string; rows: Transaction[] }>();
  for (const { debt, row } of paymentsFiledAsSpending(live, transactions)) {
    if (row.date > asOf || daysBetween(row.date, asOf) > 90) continue;
    const entry = misfiled.get(debt.id) ?? { name: debt.name, rows: [] };
    entry.rows.push(row);
    misfiled.set(debt.id, entry);
  }
  for (const [id, { name, rows }] of misfiled) {
    out.push({
      id: `misfiled-${id}`,
      level: "warn",
      area: "debt",
      title: `${rows.length} payment${rows.length === 1 ? "" : "s"} to ${name} filed as spending`,
      detail: `${money(rows.reduce((s, r) => s + r.total, 0))} went to ${name} as spending, so what is owed has not come down by it. Open ${rows.length === 1 ? "it" : "them"} and change the type to Debt.`,
      weight: 58,
      query: name,
    });
  }

  // ── Goals past their deadline ────────────────────────────────────────────
  const goals = accounts.filter((a) => a.kind === "goal");
  for (const { goal, balance } of overdueGoals(goals, transactions, asOf)) {
    out.push({
      id: `goal-${goal.id}`,
      level: "warn",
      area: "goals",
      title: `${goal.name} is past its deadline`,
      detail: `${money(balance)} still set aside. Close it to move the money back, or extend the deadline.`,
      weight: 50,
    });
  }

  /**
   * Borrowing saved as income: the mistake that put PHP 5,450.00 of Maya
   * Credit into the income line for eight months. Amounts under PHP 50.00 are
   * left out, because the migration deliberately kept record #411's PHP 0.85
   * reward as revenue under the same name.
   */
  const asIncome = new Map<string, { name: string; rows: Transaction[] }>();
  const owedLines = live.filter((d) => d.kind === "payable");
  for (const row of transactions) {
    if (row.type !== "Revenue" || row.total < BORROWING_FLOOR) continue;
    if (row.date > asOf || daysBetween(row.date, asOf) > 90) continue;
    const debt = debtNamedBy(owedLines, row.item);
    if (!debt) continue;
    const entry = asIncome.get(debt.id) ?? { name: debt.name, rows: [] };
    entry.rows.push(row);
    asIncome.set(debt.id, entry);
  }
  for (const [id, { name, rows }] of asIncome) {
    out.push({
      id: `borrowed-income-${id}`,
      level: "warn",
      area: "debt",
      title: `${rows.length} ${name} ${rows.length === 1 ? "row" : "rows"} saved as income`,
      detail: `${money(rows.reduce((s, r) => s + r.total, 0))} from ${name} counts as income, but borrowed money is not income: it overstates what came in, and what you owe never went up by it. Open ${rows.length === 1 ? "it" : "them"} and change the type to Debt, with Draw.`,
      weight: 60,
      query: name,
    });
  }

  // ── An account below zero ────────────────────────────────────────────────
  /**
   * More has left it than was ever put in, which money cannot do. A row is
   * missing, or was filed against the wrong account. On 2026-09-15 a reserve
   * read −PHP 2,400.00 and nothing said so. A spending wallet is left to the
   * low balance warning when that is switched on, so it is not said twice.
   */
  for (const account of accounts) {
    if (account.archived) continue;
    if (account.kind === "spending" && lowBalanceThreshold > 0) continue;
    const balance = walletBalance(transactions, account.name);
    if (balance >= 0) continue;
    out.push({
      id: `negative-${account.id}`,
      level: "over",
      area: "review",
      title: `${account.name} is below zero`,
      detail: `−${money(balance)}. More has left it than was ever put in, so a row is missing or filed against the wrong account.`,
      weight: 92,
      query: account.name,
    });
  }

  // ── Two accounts under one name ──────────────────────────────────────────
  /**
   * Settings listed "Cash" twice on 2026-09-15. Balances are kept by name, so
   * two accounts with one name share one balance and every list shows it
   * twice; two that differ only in spelling or capitals split one account's
   * rows between them, so neither balance is the whole account.
   */
  const byName = new Map<string, Account[]>();
  for (const account of accounts) {
    if (account.archived) continue;
    const key = account.name.trim().toLowerCase();
    byName.set(key, [...(byName.get(key) ?? []), account]);
  }
  for (const same of byName.values()) {
    const first = same[0];
    if (same.length < 2 || !first) continue;
    const exact = same.every((a) => a.name.trim() === first.name.trim());
    out.push({
      id: `same-name-${first.id}`,
      level: "warn",
      area: "settings",
      title: exact
        ? `${same.length} accounts are called ${first.name.trim()}`
        : `${same.map((a) => `"${a.name.trim()}"`).join(" and ")} look like one account`,
      detail: exact
        ? `Balances are kept by name, so they share one balance of ${money(walletBalance(transactions, first.name))} and lists show it twice. Deactivate the extra one in Settings.`
        : "Rows are split between them by spelling, so neither balance is the whole account. Rename one to match the other in Settings and its rows move with it.",
      weight: 57,
    });
  }

  // ── Money under a name that is not an account ────────────────────────────
  /**
   * A row that names a wallet no active account has puts its money in no
   * balance, total or net worth: a typo in a wallet name, or an account
   * deactivated while it still held money.
   */
  if (accounts.length > 0) {
    const active = new Set(accounts.filter((a) => !a.archived).map((a) => a.name.trim()));
    for (const [name, balance] of allWalletBalances(transactions)) {
      if (balance === 0 || active.has(name.trim())) continue;
      const sign = balance < 0 ? "−" : "";
      const deactivated = accounts.some((a) => a.archived && a.name.trim() === name.trim());
      const renamedTo = deactivated
        ? undefined
        : accounts.find((a) => !a.archived && (a.formerNames ?? []).some((n) => n.trim() === name.trim()));
      if (renamedTo) {
        out.push({
          id: `stray-${name}`,
          level: "warn",
          area: "review",
          title: `${sign}${money(balance)} is still under "${name}", the old name of ${renamedTo.name}`,
          detail: `The rename to ${renamedTo.name} stopped before every entry was moved, so this money is in no balance. Finish the rename to move them; nothing else changes.`,
          weight: 70,
          query: name,
          finishRename: { from: name, to: renamedTo.name },
          actionLabel: "Finish the rename",
        });
        continue;
      }
      out.push({
        id: `stray-${name}`,
        level: "warn",
        area: deactivated ? "settings" : "review",
        title: deactivated
          ? `${name} is deactivated but holds ${sign}${money(balance)}`
          : `${sign}${money(balance)} sits under "${name}", which is not one of your accounts`,
        detail: deactivated
          ? "While it is deactivated that money is left out of your wallets and net worth. Move it to an active account, or reactivate it in Settings."
          : "A row names a wallet no account has, so this money is in no balance and no total. Open the rows and pick the right account.",
        weight: 70,
        ...(deactivated ? {} : { query: name }),
      });
    }
  }

  // ── Dated far ahead ──────────────────────────────────────────────────────
  /**
   * An entry dated more than a month after today: usually a year typed wrong.
   * It sits in a month that has not happened, so every figure for now leaves
   * it out, and nothing on the screens for now shows it.
   */
  const farAhead = ledger
    .filter((t) => daysBetween(asOf, t.date) > 31)
    .sort((a, b) => b.date.localeCompare(a.date));
  const furthest = farAhead[0];
  if (furthest) {
    const number = `#${String(furthest.recordNumber).padStart(4, "0")}`;
    out.push({
      id: "far-ahead",
      level: "warn",
      area: "review",
      title: `${farAhead.length} ${farAhead.length === 1 ? "entry is" : "entries are"} dated more than a month ahead`,
      detail: `The furthest is ${formatMedium(furthest.date)}, record ${number}. A year typed wrong files money into a month that has not happened, and every figure for now leaves it out.`,
      weight: 64,
      query: number,
    });
  }

  // ── Extra zeros ──────────────────────────────────────────────────────────
  // One the owner looked at and kept as it is stays quiet, here and below.
  const kept = (t: Transaction): boolean => (t.notes ?? "").includes(KEPT_NOTE);
  for (const found of unusualRows(ledger, asOf)) {
    if (kept(found.row)) continue;
    /*
     * Money held or paid for someone else is theirs, not a figure of the
     * owner's own to measure against: an aunt's PHP 25,000.00 for a funeral
     * read as ten times the owner's largest borrowing (27 September 2026).
     */
    if (found.row.debtId && debts.find((d) => d.id === found.row.debtId)?.form === "pass-through") continue;
    const number = `#${String(found.row.recordNumber).padStart(4, "0")}`;
    out.push({
      id: `unusual-${found.row.id}`,
      level: "warn",
      area: "review",
      title: `${money(found.row.total)} is far more than usual`,
      detail: `Record ${number}, ${found.row.type === "Revenue" ? "income" : found.row.type.toLowerCase()} on ${formatMedium(found.row.date)}, is ${found.times} times the largest before it (${money(found.largest)}). If a zero slipped in, it is moving every total.`,
      weight: 80,
      query: number,
    });
  }

  /*
   * Against its own kind: a zero too many in a meal is small beside a rent,
   * so the rule above never saw it.
   */
  const asked = new Set(out.map((a) => a.id));
  for (const slip of slipsInKind(ledger, asOf).slice(-3)) {
    if (kept(slip.row) || asked.has(`unusual-${slip.row.id}`)) continue;
    const number = `#${String(slip.row.recordNumber).padStart(4, "0")}`;
    const item = slip.row.item.trim();
    out.push({
      id: `slip-${slip.row.id}`,
      level: "warn",
      area: "review",
      title: `${money(slip.row.total)} is far more than ${item} usually takes`,
      detail: `Record ${number}, on ${formatMedium(slip.row.date)}, is ${slip.times} times the largest ${item} before it (${money(slip.largest)}). ${slip.tenth !== null ? `If a zero slipped in, it was ${money(slip.tenth)}.` : "If it is right, leave it."}`,
      weight: 70,
      query: number,
    });
  }

  // ── A year typed wrong, behind us ────────────────────────────────────────
  for (const off of wrongYears(ledger, asOf).slice(-3)) {
    if (kept(off.row)) continue;
    const number = `#${String(off.row.recordNumber).padStart(4, "0")}`;
    out.push({
      id: `wrong-year-${off.row.id}`,
      level: "warn",
      area: "review",
      title: `${number} is dated far before the entries saved beside it`,
      detail: `It says ${formatMedium(off.row.date)}, and they are from about ${formatMedium(off.beside)}. A year typed wrong files it in a month that is over, where the figures for now leave it out.`,
      weight: 64,
      query: number,
    });
  }

  // ── The same bill twice in a month ───────────────────────────────────────
  /**
   * Same item, same amount, same month: usually one payment entered twice.
   * Different amounts are left alone, since prepaid loads and top-ups
   * really do come round more than once.
   */
  const repeats = new Map<string, Transaction[]>();
  for (const t of ledger) {
    if (t.type !== "Spending" || (t.category !== "Bills" && t.category !== "Subscriptions")) continue;
    if (!t.item.trim() || getYear(t.date) !== year || getMonth(t.date) !== month) continue;
    const key = `${t.item.trim().toLowerCase()}|${t.total}`;
    repeats.set(key, [...(repeats.get(key) ?? []), t]);
  }
  for (const rows of repeats.values()) {
    const first = rows[0];
    if (rows.length < 2 || !first) continue;
    out.push({
      id: `twice-${first.id}`,
      level: "warn",
      area: "bills",
      title: `${first.item.trim()} paid ${rows.length === 2 ? "twice" : `${rows.length} times`} in ${monthName(month)}`,
      detail: `${money(first.total)} on ${rows.map((r) => formatMedium(r.date)).join(" and ")}. If one is the same payment entered again, move it to the bin.`,
      weight: 52,
      // The payments themselves, not every payment of that bill there ever was.
      query: `${first.item.trim()} ${amountTerm(first.total)} ${first.date.slice(0, 7)}`,
    });
  }

  // ── The same entry saved more than once on one day ───────────────────────
  /**
   * On 2026-09-15 the Maya Credit history showed three PHP 2,000.00 draws on
   * September 5, and nothing anywhere asked about them. Same day, same kind,
   * same amount, same thing: most often one entry saved again. Everyday
   * spending under PHP 500.00 is left out, since two PHP 150.00 meals on one
   * day are ordinary, and bills are the month check's above. Reported, never
   * removed.
   */
  for (const rows of savedTwice(transactions, asOf)) {
    const first = rows[0];
    if (!first) continue;
    const what = first.item.trim() || debts.find((d) => d.id === first.debtId)?.name || first.type;
    const numbers = rows.map((r) => `#${String(r.recordNumber).padStart(4, "0")}`);
    const last = numbers[numbers.length - 1] ?? "";
    out.push({
      id: `repeat-${first.id}`,
      level: "warn",
      area: "review",
      title: `${what}, ${money(first.total)}, saved ${rows.length === 2 ? "twice" : `${rows.length} times`} on ${formatMedium(first.date)}`,
      detail: `Records ${numbers.join(", ")} are the same kind, amount and item on the same day. ${sameWhy(rows)} If one was saved again by mistake, move it to the bin. If each is real, press Both are real (or say "keep ${last} as it is" in the chat) and this stops being said.`,
      keepIds: rows.slice(1).map((r) => r.id),
      weight: 62,
      // Both rows, by their day and figure: a record number alone showed one of the two.
      query: `${first.date} ${amountTerm(first.total)}`,
    });
  }

  // ── Two entries with one record number ───────────────────────────────────
  /**
   * The phone and the laptop each give a new entry the next number after the
   * highest they have seen. Saved on both in the moment before either hears
   * of the other, or while one is offline, two entries take the same number,
   * and "#0519" stops naming one entry. Reported with both, never renumbered:
   * which one keeps the number is the owner's call. A split repayment's
   * interest row shares its payment's number by design and is left out.
   */
  const byNumber = new Map<number, Transaction[]>();
  for (const t of ledger) {
    /*
     * A movement's part shares its number by design: a payment's interest,
     * and a borrowing's fees. The fees were left in, and every Maya Credit
     * borrowing with fees read as two devices saving at once (27 September
     * 2026, records #3821 and #3822).
     */
    if (t.partOf || t.id.endsWith("-interest") || t.id.endsWith("-charge")) continue;
    byNumber.set(t.recordNumber, [...(byNumber.get(t.recordNumber) ?? []), t]);
  }
  for (const [number, rows] of byNumber) {
    if (rows.length < 2) continue;
    const label = `#${String(number).padStart(4, "0")}`;
    out.push({
      id: `shared-number-${number}`,
      level: "warn",
      area: "review",
      title: `${rows.length} entries share record ${label}`,
      detail: `${rows
        .map((r) => `${formatMedium(r.date)}, ${r.item.trim() || r.type}, ${money(r.total)}`)
        .join("; ")}. Usually two devices saved at the same moment. If one is the same entry saved again, move it to the bin; if both are real, they can keep the number.`,
      weight: 60,
      query: label,
    });
  }

  // ── Rows the ledger cannot make sense of ─────────────────────────────────
  const issues = actionableIssues(checkIntegrity(ledger, { wallets: accounts.filter((a) => !a.archived).map((a) => a.name), asOf }));
  if (issues.length > 0) {
    const rows = new Set(issues.flatMap((i) => i.recordNumbers));
    out.push({
      id: "needs-review",
      level: "warn",
      area: "review",
      title: `${rows.size} row${rows.size === 1 ? "" : "s"} need review`,
      /*
       * Every kind of problem, each with how many and its first row: only the
       * first message was shown, so a wallet closing a day below zero went
       * unsaid (19 October 2026 audit).
       */
      detail: `${[...issues.reduce((m, i) => m.set(i.code, [...(m.get(i.code) ?? []), i]), new Map<string, typeof issues>()).values()]
        .map((group) => {
          const first = group[0]!;
          const nums = [...new Set(group.flatMap((i) => i.recordNumbers))];
          return `${first.message.replace(/\.$/, "")}${nums.length > 0 ? ` (${nums.length === 1 ? `#${String(nums[0]).padStart(4, "0")}` : `${nums.length} rows, first #${String(Math.min(...nums)).padStart(4, "0")}`})` : ""}`;
        })
        .join("; ")}. Open Needs review: each row says what it means, and Keep as it is clears it without moving any money when your balances are already right.`,
      weight: 55,
    });
  }

  out.push(...planAlerts(input.plans ?? [], transactions, accounts, asOf, input.freeBeforePlans ?? null));
  // Allocations, said in the bell once each (docs/17-ALLOCATIONS.md, A7).
  if ((input.allocations ?? []).length > 0) {
    const month = monthAllocations(input.allocations, transactions, monthOfDay(asOf), asOf);
    for (const a of allocationAlerts(month, input.allocations, asOf, transactions)) {
      out.push({ id: a.id, level: a.level === "warning" ? "warn" : "info", area: "budget", title: a.title, detail: a.detail, weight: a.level === "warning" ? 62 : 28 });
    }
  }
  return out.sort((a, b) => b.weight - a.weight);
}

/** PHP 500.00: under this, the same spending twice in a day is an ordinary day. */
const REPEAT_FLOOR: Centavos = 50_000;

/**
 * Entries that look saved more than once on one day, in the 60 days to
 * `asOf`: same day, kind, amount, item and debt movement. Each group has two
 * or more rows.
 *
 * An entry kept as it is (`KEPT_NOTE`) is left out. "If each is real, leave
 * them" left the warning up for good: two card purchases of the same amount on one
 * day, which only the owner's card statement can settle, stayed on the
 * Dashboard with nothing to press (owner, 4 December 2026: "can you verify
 * it and fix problems"). Saying "keep #N as it is" marks one real, and the
 * pair is no longer a pair.
 */
export function savedTwice(
  transactions: readonly Transaction[],
  asOf: IsoDate,
  /** The smallest spending worth asking about. The bell keeps to large ones; asked outright, the chat looks lower. */
  floor: Centavos = REPEAT_FLOOR,
): Transaction[][] {
  const sameDay = new Map<string, Transaction[]>();
  const since = addDays(asOf, -60);
  for (const t of transactions) {
    if (t.date > asOf || t.date <= since || t.category === "Opening") continue;
    /*
     * A borrowing's fees and a payment's interest are parts of it, and follow
     * it: two card purchases of the same amount on one day were said twice,
     * once for the purchases and once for their fees, so one question took
     * two of the Dashboard's three places (2 December 2026). A charge saved
     * on its own is still checked.
     */
    if (t.partOf || /-(?:interest|charge)$/.test(t.id)) continue;
    if ((t.notes ?? "").includes(KEPT_NOTE)) continue;
    if (t.type === "Spending" && (t.category === "Bills" || t.category === "Subscriptions")) continue;
    // Small income repeats too: centavo interest and cashback credits arrive in identical amounts (backup of 7 October 2026).
    if ((t.type === "Spending" && t.total < floor) || (t.type === "Revenue" && t.total < REPEAT_FLOOR)) continue;
    const key = [t.date, t.type, t.total, t.item.trim().toLowerCase(), t.debtId ?? "", t.debtEffect ?? ""].join("|");
    sameDay.set(key, [...(sameDay.get(key) ?? []), t]);
  }
  /*
   * Only the entries nothing shows apart. Two alike that the ledger itself
   * proves were two (`apartWhy`) are not asked about: the owner's two Maya
   * Credit purchases of one day stayed in the bell though the first was
   * saved twelve hours before the second happened (owner, 17 December 2026:
   * "they are legit ... make the system smart to analyze"). The rest are
   * grouped by which of them could be the same entry.
   */
  return [...sameDay.values()].flatMap((rows) => (rows.length < 2 ? [] : notApart(rows)));
}

/** Rows that could be one entry saved twice: joined when nothing shows a pair apart. Groups of two or more. */
function notApart(rows: readonly Transaction[]): Transaction[][] {
  const group = rows.map((_, i) => i);
  const root = (i: number): number => (group[i] === i ? i : (group[i] = root(group[i]!)));
  for (let i = 0; i < rows.length; i += 1) {
    for (let j = i + 1; j < rows.length; j += 1) {
      if (apartWhy(rows[i]!, rows[j]!) === null) group[root(j)] = root(i);
    }
  }
  const by = new Map<number, Transaction[]>();
  rows.forEach((r, i) => by.set(root(i), [...(by.get(root(i)) ?? []), r]));
  return [...by.values()].filter((g) => g.length >= 2);
}

/** Minutes, the time a ledger row is close enough to be the same moment. */
const SAME_MOMENT_MINUTES = 10;
/** Manila, where every date in the ledger is: UTC+8 all year. */
const MANILA_MS = 8 * 3_600_000;

/** "at 12:36", "at 9:05 pm" in an entry's notes or description: when it happened, as minutes after midnight. */
export function statedMinutes(t: Pick<Transaction, "notes" | "description">): number | null {
  const m = /\bat\s+(\d{1,2}):(\d{2})\s*(am|pm|a\.m\.|p\.m\.)?/i.exec(`${t.notes ?? ""} ${t.description ?? ""}`);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]);
  const half = m[3]?.toLowerCase().replace(/\./g, "");
  if (half === "pm" && h < 12) h += 12;
  if (half === "am" && h === 12) h = 0;
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/** When an entry was saved, from its id ("t-1795193102179-1"), or null for an id that does not say. */
export function savedAtMs(t: Pick<Transaction, "id">): number | null {
  const m = /^t-(\d{12,14})-/.exec(t.id);
  return m ? Number(m[1]) : null;
}

/** "12:45 am". */
const clockWords = (minutes: number): string => {
  const h = Math.floor(minutes / 60);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(minutes % 60).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
};

const no4 = (t: Transaction): string => `#${String(t.recordNumber).padStart(4, "0")}`;

/**
 * What shows two entries alike on one day were two, in words, or null when
 * nothing does and either could be the other saved again:
 *   different accounts       the money moved in different places;
 *   times far apart          each note says when, and the times differ;
 *   saved before it happened one was saved before the time the other says,
 *                            so it cannot be a second copy of it.
 * A description worded differently proves nothing: the same purchase is
 * often typed once by hand and once from a screenshot.
 */
export function apartWhy(a: Transaction, b: Transaction): string | null {
  if (a.fromWallet !== b.fromWallet || a.toWallet !== b.toWallet) return `${no4(a)} and ${no4(b)} moved money in different accounts.`;
  const ta = statedMinutes(a);
  const tb = statedMinutes(b);
  if (ta !== null && tb !== null) {
    return Math.abs(ta - tb) >= SAME_MOMENT_MINUTES ? `${no4(a)} says ${clockWords(ta)} and ${no4(b)} says ${clockWords(tb)}.` : null;
  }
  for (const [x, y, ty] of [[a, b, tb], [b, a, ta]] as const) {
    const saved = savedAtMs(x);
    if (saved === null || ty === null) continue;
    const happened = Date.parse(`${y.date}T00:00:00Z`) - MANILA_MS + ty * 60_000;
    if (saved < happened - SAME_MOMENT_MINUTES * 60_000) {
      const savedOn = new Date(saved + MANILA_MS).toISOString();
      const savedMinutes = Number(savedOn.slice(11, 13)) * 60 + Number(savedOn.slice(14, 16));
      const day = savedOn.slice(0, 10) === y.date ? "" : ` on ${formatMedium(savedOn.slice(0, 10) as IsoDate)}`;
      return `${no4(x)} was saved at ${clockWords(savedMinutes)}${day}, before ${no4(y)} happened at ${clockWords(ty)}.`;
    }
  }
  return null;
}

/** Why entries alike on one day look like one saved again, when the ledger says more than that they match. */
export function sameWhy(rows: readonly Transaction[]): string {
  const times = rows.map(statedMinutes);
  if (times.every((m) => m !== null) && new Set(times).size === 1) return `Both say ${clockWords(times[0]!)}, so one is most likely the same entry saved again.`;
  const saved = rows.map(savedAtMs).filter((m): m is number => m !== null);
  if (saved.length === rows.length) {
    const gap = Math.round((Math.max(...saved) - Math.min(...saved)) / 60_000);
    if (gap < 60) return `They were saved ${gap <= 1 ? "a minute" : `${gap} minutes`} apart, which is how one entry saved twice usually looks.`;
  }
  return "Nothing in them says when each happened, so the app cannot tell.";
}
/** PHP 50.00: under this, income under a debt's name is a reward, not borrowing. */
const BORROWING_FLOOR: Centavos = 5_000;

/** The worst level present, or null when there is nothing to say. */
export function worstLevel(alerts: readonly Pick<Alert, "level">[]): AlertLevel | null {
  if (alerts.some((a) => a.level === "over")) return "over";
  if (alerts.some((a) => a.level === "warn")) return "warn";
  if (alerts.length > 0) return "info";
  return null;
}

/** What a set of predicted bills is expected to cost, using each one's last. */
const billOf = (b: BillStatus): { item: string; category: "Bills" | "Subscriptions"; amount: Centavos } => ({ item: b.item, category: b.category, amount: b.lastAmount });

const sumOf = (bills: readonly BillStatus[]): Centavos =>
  bills.reduce((total, b) => total + (b.lastAmount || b.averageAmount), 0);

const money = (c: Centavos): string =>
  `₱${(Math.abs(c) / 100).toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

/** 0 to 20, so a bigger overrun sorts above a smaller one. */
const fraction = (part: Centavos, whole: Centavos): number =>
  whole <= 0 ? 0 : Math.min(20, Math.round((part / whole) * 20));

/**
 * The Planner in the bell (docs/16-PLANNER.md, P4.1, P4.4, P4.9, P4.17): a
 * plan overdue, due within three days with whether the money is there, a
 * payment added by hand that looks like a plan's, and a goal that will not
 * get there at the pace it needs. Each says what to do; none does it.
 */
/** More plans late, or due within three days, than this are one finding, not one each. */
const MANY_PLANS = 3;

export function planAlerts(plans: readonly Plan[], transactions: readonly Transaction[], accounts: readonly Account[], asOf: IsoDate, freeBeforePlans: Centavos | null): Alert[] {
  const out: Alert[] = [];
  const views = plans.map((p) => viewOf(p, { transactions, accounts, asOf }));
  const short = freeBeforePlans === null ? new Map<string, Centavos>() : coverage(views, freeBeforePlans);
  /*
   * Many plans late, or due in the same few days, are one finding each kind,
   * not one each: ten overdue plans filled the bell and pushed every other
   * finding off the Dashboard's three (owner, 27 October 2026: "what if I
   * have a lot of plan").
   */
  const late = views.filter((v) => v.state === "overdue");
  const soon = views.filter((v) => (v.state === "today" || v.state === "soon" || v.state === "partly") && v.daysTo <= 3);
  const names = (list: readonly PlanView[]): string =>
    `${list.slice(0, 3).map((v) => `${v.plan.title.length > 40 ? `${v.plan.title.slice(0, 38).trim()}...` : v.plan.title} ${money(v.left)}`).join(", ")}${list.length > 3 ? `, and ${list.length - 3} more` : ""}`;
  const gapOf = (list: readonly PlanView[]): Centavos => list.reduce((s, v) => s + (short.get(v.plan.id) ?? 0), 0);
  if (late.length > MANY_PLANS) {
    const gap = gapOf(late);
    out.push({
      id: `plan-overdue-${late.length}`,
      level: "over",
      area: "planner",
      title: `${late.length} plans are overdue, ${money(late.reduce((s, v) => s + v.left, 0))}`,
      detail: `${names(late)}. Pay each, move its day, or skip it in the Planner.${gap > 0 ? ` The wallets are ${money(gap)} short for them after the bills.` : ""}`,
      weight: 92,
    });
  }
  if (soon.length > MANY_PLANS) {
    const gap = gapOf(soon);
    out.push({
      id: `plan-due-many-${soon.map((v) => v.plan.id).sort().join("-").slice(0, 120)}`,
      level: gap > 0 ? "warn" : "info",
      area: "planner",
      title: `${soon.length} plans are due in the next 3 days, ${money(soon.reduce((s, v) => s + v.left, 0))}`,
      detail: `${names(soon)}.${gap > 0 ? ` The wallets are ${money(gap)} short for them after the bills and the plans before them: pay part, move a date, or pay from savings.` : " Record each in the Planner when it is paid."}`,
      weight: gap > 0 ? 80 : 55,
    });
  }
  for (const v of views) {
    const p = v.plan;
    /*
     * Named as money moved into an account, but saved as spending: "Save
     * into Maya Bank" came back a plan to spend after a change by words, so
     * it showed Pay and counted in the month's spending (owner's phone, 3
     * November 2026). Said, never changed by itself: one Edit on the
     * Planner makes it a plan to save.
     */
    /*
     * "Maya Bank" was matched to the first account of that name, Maya Bank
     * (Drone), when the plan's notes said Personal savings (3 November 2026):
     * `misfiledSaving` reads the whole name from its words, or from the
     * money moved for it, and says when it cannot tell.
     */
    const misfiled = v.state !== "paid" && v.state !== "skipped" && v.state !== "removed" ? misfiledSaving(p, accounts.filter((a) => !a.archived).map((a) => a.name), transactions, plans) : null;
    if (misfiled) {
      const no = (n: number): string => `#${String(n).padStart(4, "0")}`;
      const where = misfiled.into ?? misfiled.options.join(" or ");
      out.push({
        id: `plan-kind-${p.id}`,
        level: "warn",
        area: "planner",
        title: misfiled.fits ? `${no(misfiled.fits.recordNumber)} looks like the money for ${p.title}, but the plan is set as spending` : `${p.title} is set as spending`,
        detail: `Its words say the money goes into ${where}, but it is saved as a plan to spend, so it shows Pay${misfiled.fits ? ` and does not see ${no(misfiled.fits.recordNumber)}, ${money(misfiled.fits.amount)} moved into ${misfiled.into} on ${formatMedium(misfiled.fits.date)}` : ` and counts as ${money(v.left)} of the month's planned spending`}. ${
          misfiled.into
            ? `Open it on the Planner and press "Make it a saving${misfiled.fits ? ` and count ${no(misfiled.fits.recordNumber)}` : ""}". Nothing changes until you do.`
            : `Open it on the Planner, press Edit, and pick To save or move and the account it goes into.`
        }`,
        weight: misfiled.fits ? 78 : 70,
      });
    }
    if (v.state === "overdue") {
      if (late.length > MANY_PLANS) continue;
      out.push({
        id: `plan-overdue-${p.id}`,
        level: "over",
        area: "planner",
        title: `${p.title} was due ${whenOf(p).replace(/^Sometime in /, "in ")}`,
        detail: isSave(p)
          ? `${money(v.left)} not moved into ${p.into} yet, ${-v.daysTo} ${v.daysTo === -1 ? "day" : "days"} late. Move it, move the date, or skip it in the Planner.`
          : smallRest(p, v.paid, v.left)
            ? `${money(v.paid)} of ${money(p.amount)} paid, ${money(v.left)} remaining, ${-v.daysTo} ${v.daysTo === -1 ? "day" : "days"} overdue. If the final cost was lower, open it in the Planner and mark it as paid in full. Otherwise, pay the remaining amount, change the date, or skip it.`
            : `${money(v.left)} not paid yet, ${-v.daysTo} ${v.daysTo === -1 ? "day" : "days"} late. Pay it, move the date, or skip it in the Planner.${short.get(p.id) ? ` The wallets are ${money(short.get(p.id) ?? 0)} short for it after the bills.` : ""}`,
        weight: 92,
      });
      continue;
    }
    if ((v.state === "today" || v.state === "soon" || v.state === "partly") && v.daysTo <= 3 && soon.length <= MANY_PLANS) {
      const gap = short.get(p.id) ?? 0;
      out.push({
        id: `plan-due-${p.id}-${p.due}`,
        level: gap > 0 ? "warn" : "info",
        area: "planner",
        title: `${p.title} is due ${v.daysTo === 0 ? "today" : v.daysTo === 1 ? "tomorrow" : `in ${v.daysTo} days`}`,
        detail: isSave(p)
          ? `${money(v.left)} to move into ${p.into} ${byWhen(p)}. ${gap > 0 ? `The wallets are ${money(gap)} short for it after the bills and the plans before it: move part, or move the date.` : v.counts ? "Held back already: the money is there to move." : "Record the move in the Planner when it is done."}`
          : `${money(v.left)} ${byWhen(p)}. ${gap > 0 ? `The wallets are ${money(gap)} short for it after the bills and the plans before it: pay part, move the date, or pay it from savings.` : p.setAside && !p.goalId ? "Set aside already: the money is there." : "Record it in the Planner when it is paid."}`,
        weight: gap > 0 ? 80 : 55,
      });
    }
    // A payment added by hand that looks like this one: same kind or words, the same amount.
    if (v.state !== "paid" && v.state !== "skipped" && v.state !== "removed") {
      const match = likelyPayments(p, transactions, plans).find((t) => (isSave(p) ? t.amount : t.total) === v.left && t.date >= p.createdOn);
      if (match) {
        out.push({
          id: `plan-link-${p.id}-${match.id}`,
          level: "info",
          area: "planner",
          title: isSave(p) ? `Is #${String(match.recordNumber).padStart(4, "0")} the money for ${p.title}?` : `Is #${String(match.recordNumber).padStart(4, "0")} the ${p.title} payment?`,
          detail: isSave(p)
            ? `${money(match.amount)} into ${match.toWallet} on ${formatMedium(match.date)}: the amount the plan moves. Link it in the Planner so the plan shows as done and nothing is entered twice.`
            : `${match.item}, ${money(match.total)} on ${formatMedium(match.date)}: the same kind and amount as the plan. Link it in the Planner so the plan shows as paid and nothing is entered twice.`,
          weight: 60,
        });
      }
    }
    if (v.goal && !v.goal.missing && v.goal.perMonth > 0 && v.daysTo > 0 && v.daysTo <= 92) {
      out.push({
        id: `plan-goal-${p.id}`,
        level: "info",
        area: "planner",
        title: `${v.goal.name} needs ${money(v.goal.perMonth)} a month for ${p.title}`,
        detail: `It holds ${money(v.goal.holds)} of the ${money(v.left)} to pay ${byWhen(p)}.`,
        weight: 40,
      });
    }
  }
  return out;
}
