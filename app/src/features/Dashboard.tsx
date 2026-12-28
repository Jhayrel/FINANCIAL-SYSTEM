/**
 * Dashboard: spec 7.2, and what the owner opens the app to find out.
 *
 * ── What changed on 2026-09-15 ────────────────────────────────────────────
 *
 * The owner's words: the system is there to track spending and to help spend
 * better. The Dashboard opened on four tiles and a stack of seven coloured
 * boxes, and could not answer the question asked every morning: how much can
 * I spend today? With no budget set, its spending tile read "₱-13,968.36
 * left" in green.
 *
 * It opens on this month now: what is safe to spend a day, how the budget
 * stands, what is still to pay with a button to record each, and where the
 * money went against last month. Your money sits beside it, with any account
 * below zero said so. The findings moved to the bell in the top bar, which
 * every screen has; the worst three are repeated here.
 *
 * ── Columns that end on one line ──────────────────────────────────────────
 *
 * Zoomed out, the first version was a tall column of three boxes beside a
 * short column of three, so the edges never met and the page read as
 * unfinished. Boxes in shared rows met, and left the shorter of each pair
 * with an empty foot (owner, 22 December 2026: "the needs attention fix the
 * gap. i dont like gaps"). Each column is now a stack of its own, and
 * `components/evenColumns.ts` gives the room left at its foot to the lists
 * and charts in it, so every column ends where the others do.
 *
 * The month's figures are `domain/monthPlan.ts`, the brief Insights reads, so
 * the two screens cannot disagree.
 *
 * ── Every chart opens what it shows ───────────────────────────────────────
 *
 * The owner, 27 September 2026: make the dashboard's charts interactable.
 * Pointing at a month on either chart reads it out, and clicking it opens
 * that month in Insights. A kind of spending, here or in the year's top
 * spending, opens Insights on its own entries for the month or the year. Net worth stays broken into its parts (spec
 * 7.2) and counts every debt, archived ones included: money still owed is owed
 * whether or not the line is still in use.
 */

import { useMemo, useRef, useState, type ReactNode } from "react";

import { Icon } from "../components/Icon";
import { Button, Card, CountChip, Money, ProgressBar, StatusPill } from "../components/primitives";
import { AreaChart, BarChart, FillHeight, RankBars } from "../components/charts";
import { useEvenColumns } from "../components/evenColumns";
import type { Alert as Finding } from "../domain/alerts";
import { totalSavingsBalance, totalWalletBalance } from "../domain/balances";
import { budgetSummary } from "../domain/budget";
import type { MonthBill } from "../domain/budgetView";
import { dueIsFeeAsFee, feeFixesFor, incomeQuality, netWorth, outstandingOf, positionsOf, type Debt, type DebtEffect } from "../domain/debt";
import type { Settlement } from "../domain/settleLine";
import { borrowedMoney, lenderNames } from "../domain/borrowed";
import { Fold } from "../components/Fold";
import { ON_BEHALF } from "../domain/debtWords";
import { getMonth, getYear, MONTH_NAMES_SHORT, monthName } from "../domain/dates";
import { limitLines, limitWords } from "../domain/limitAsk";
import { formatMoney, type Centavos } from "../domain/money";
import { BILLS_ONLY_LABEL, carryOver, carryWords, isOpenBill, lastsWords, monthBrief, nextMonthStart, notHeldWords, yesterdayOf } from "../domain/monthPlan";
import { monthNeeds, needSteps } from "../domain/monthNeeds";
import { safeSummary, safeSummaryWords } from "../domain/safeSummary";
import { setAsideFor } from "../domain/setAside";
import { MonthNeedsView } from "./MonthNeeds";
import { SafeCheck, SafeSummaryView } from "./SafeSummary";
import { kindAllocationWords } from "../domain/monthAllocation";
import { plannedForBudget, viewOf } from "../domain/planner";
import { monthlyTotalsForYear, spendingRanking, totalSpending } from "../domain/totals";
import type { Budgets, IsoDate, ReferenceLists, Transaction, WalletBalance } from "../domain/types";
import type { InsightsAt } from "./Insights";
import { useReportScreen } from "./screenReport";
import { useMediaQuery } from "./useMediaQuery";

type Place = "budget" | "insights" | "debt";

/** "3 days late", "Due today", "Due in 4 days". */
export function whenWords(days: number | undefined): string {
  if (days === undefined) return "No date";
  if (days < 0) return `${-days} ${days === -1 ? "day" : "days"} late`;
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  return `Due in ${days} days`;
}

/** How many of "Still to pay" show before Show all: the overdue and the soonest. */
const DUE_SHOWN = 6;

const shortDay = (iso: IsoDate): string => {
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-PH", { month: "short", day: "numeric" });
};

export function Dashboard({
  transactions,
  reference,
  budgets,
  debts,
  balances,
  lowBalanceThreshold,
  asOf,
  alerts,
  onOpenAlert,
  onRecordBill,
  onRecordDebt,
  onGo,
  onOpenInsights,
  onOpenPlan,
  onNewPlan,
  onNewAllocation,
  onFixFee,
  settlementFor,
  onSettle,
  stopped,
}: {
  transactions: readonly Transaction[];
  /** Bills and subscriptions stopped, for the usual day the set-aside figure keeps (`setAside.ts`). */
  stopped?: readonly { readonly name: string; readonly since: IsoDate }[] | undefined;
  reference: ReferenceLists;
  budgets: Budgets;
  debts: readonly Debt[];
  balances: readonly WalletBalance[];
  lowBalanceThreshold: Centavos;
  asOf: string;
  /** Every finding, worst first: the bell's list. */
  alerts: readonly Finding[];
  onOpenAlert: (finding: Finding) => void;
  /** The Add form with this bill filled in, for checking before saving. */
  onRecordBill: (bill: MonthBill) => void;
  /** The Add form with this debt movement filled in. */
  onRecordDebt: (debtId: string, effect: DebtEffect, amount: Centavos | null) => void;
  /** Clearing what is left on a line in one step (domain/settleLine.ts). */
  settlementFor?: ((debt: Debt) => Settlement | null) | undefined;
  onSettle?: ((debt: Debt) => void) | undefined;
  onGo: (place: Place) => void;
  /** Insights on a month, a year, or a kind of spending's entries. */
  onOpenInsights?: ((at: InsightsAt) => void) | undefined;
  /** A plan on the Planner, opened to record its payment. */
  onOpenPlan?: ((planId: string, pay: boolean) => void) | undefined;
  /** The Planner's form for a new plan. */
  onNewPlan?: (() => void) | undefined;
  /** The Budget screen's form for a new allocation, this month. */
  onNewAllocation?: (() => void) | undefined;
  /** A debt payment into the Add form with its fee counted in the payment (`feeFixesFor`), to check and save. */
  onFixFee?: ((row: Transaction) => void) | undefined;
}) {
  const year = getYear(asOf);
  const month = getMonth(asOf);
  // "Still to pay" shows the soonest few; the rest open in place (owner, 27 October 2026: "what if I have a lot of plan").
  const [allDue, setAllDue] = useState(false);

  // The page beside the 240px sidebar: two columns from about 700px of it, three from about 1300px.
  const two = useMediaQuery("(min-width: 744px)");
  const three = useMediaQuery("(min-width: 1600px)");
  const columns = three ? 3 : two ? 2 : 1;
  // Safe to spend's card is wide enough for the answer and how it is worked out side by side.
  const roomy = useMediaQuery("(min-width: 1156px)");
  const home = useRef<HTMLDivElement | null>(null);
  const fits = useEvenColumns(home);

  const brief = useMemo(
    () => monthBrief({ transactions, reference, budgets, debts, year, month, asOf }),
    [transactions, reference, budgets, debts, year, month, asOf],
  );
  // The month's limits on kinds of spending, the Budget screen's figures, said under each kind's bar.
  const limits = useMemo(
    () => new Map(limitLines(transactions, budgets, debts, year, month).map((l) => [l.kind, l])),
    [transactions, budgets, debts, year, month],
  );
  // "I didn't spend yesterday, should it be 72?" (15 October 2026): what carried over, said where the figure is.
  const yesterday = useMemo(
    () => (brief.safe ? yesterdayOf({ transactions, reference, budgets, debts, year, month, asOf }) : null),
    [brief.safe, transactions, reference, budgets, debts, year, month, asOf],
  );

  // "What happens to the available to spend if the next month sets in??" (25 October 2026): said in the month's last week.
  const next = useMemo(
    () => (brief.safe && brief.safe.monthDaysLeft <= 7 ? nextMonthStart({ transactions, reference, budgets, debts, asOf }, brief.safe) : null),
    [brief.safe, transactions, reference, budgets, debts, asOf],
  );

  const v = useMemo(() => {
    const range = { start: `${year}-01-01`, end: `${year}-12-31` };
    /*
     * The months the two charts draw: the year so far, and six at least while
     * the ledger goes back that far. From the year alone, every January was
     * one dot in an empty box, though the ledger has no such break in it
     * (docs/08, Y1).
     */
    const earliest = transactions.reduce((min, t) => (t.date < min ? t.date : min), `${year}-01-01`).slice(0, 7);
    const span = Array.from({ length: Math.max(month, 6) }, (_, i) => month - Math.max(month, 6) + 1 + i)
      .map((m) => (m >= 1 ? { year, month: m } : { year: year - 1, month: m + 12 }))
      .filter((m) => m.year === year || `${m.year}-${String(m.month).padStart(2, "0")}` >= earliest);
    const years = [...new Set(span.map((m) => m.year))];
    const totals = new Map(years.map((y) => [y, monthlyTotalsForYear(transactions, y)]));
    const budgeted = new Map(years.map((y) => [y, budgetSummary(transactions, budgets, y)]));
    /*
     * Money held or paid for someone else is not borrowing (spec 5.6.1, "On
     * behalf", apart from Debt). It was counted with the credit lines, so
     * PHP 25,000.00 held for a relative read as "Borrowed" beside a cash-in
     * figure it was never part of. It is left out of that line and said on
     * its own.
     */
    const behalf = new Set(debts.filter((d) => d.form === "pass-through").map((d) => d.id));
    const isBehalf = (t: Transaction): boolean => t.type === "Debt" && t.debtId !== undefined && behalf.has(t.debtId);
    /*
     * `incomeQuality` already leaves held money out and counts what was kept
     * as yours; taking the On behalf rows away first dropped the kept money
     * from true income (19 October 2026 audit).
     */
    const quality = incomeQuality(transactions, debts, range);
    const inRevenue = quality.cashIn - quality.trueIncome - quality.openingBalance - quality.selfMoves;
    // Still held at the end: received for them, less what was passed on or kept.
    const heldForOthers = Math.max(
      0,
      transactions
        .filter((t) => isBehalf(t) && t.date >= range.start && t.date <= range.end)
        .reduce((sum, t) => sum + (t.debtEffect === "draw" ? t.amount : t.debtEffect === "repay" || t.debtEffect === "writeoff" ? -t.amount : 0), 0),
    );
    return {
      worth: netWorth(
        totalWalletBalance(transactions, reference.wallets),
        totalSavingsBalance(transactions, reference.savings),
        positionsOf(debts, transactions, asOf),
      ),
      income: quality,
      /** Borrowing filed as revenue: part of cash in. */
      borrowedInRevenue: inRevenue,
      /** Borrowing recorded as debt: beside cash in, not part of it. */
      borrowedAsDebt: quality.borrowed - inRevenue,
      heldForOthers,
      /** What of the accounts is the owner's own, borrowed money followed through every transfer (`borrowed.ts`). */
      // Every row, as the balances beside it count them, so own and borrowed add up to what is shown.
      own: borrowedMoney(transactions, debts, [...reference.wallets, ...reference.savings]),
      annual: totalSpending(transactions, range),
      // Money Send and fees are derived, not listed, and still money spent: the bars and the total beside them agree.
      ranking: spendingRanking(transactions, reference.spendingTypes, range, { includeUnlisted: true }),
      span,
      spendSeries: span.map((m) => totals.get(m.year)?.[m.month - 1]?.total ?? 0),
      revSeries: span.map((m) => totals.get(m.year)?.[m.month - 1]?.revenue ?? 0),
      budgetSeries: span.map((m) => budgeted.get(m.year)?.[m.month - 1]?.budget ?? 0),
    };
  }, [transactions, reference, budgets, debts, year, month, asOf]);

  const t = brief.tracks;
  const noBudget = t.combined.budget <= 0;
  const over = !noBudget && t.combined.remaining < 0;
  const elapsed = (brief.daysInMonth - brief.daysLeft + 1) / brief.daysInMonth;
  const safe = brief.safe;
  const needs = useMemo(() => monthNeeds(brief), [brief]);
  const carried = safe ? carryOver(safe, yesterday) : null;
  const name = monthName(month);
  // The chat's set-aside answer, worked out the same way (`setAside.ts`).
  const aside = useMemo(
    () => (safe ? setAsideFor({ transactions, asOf, stopped: stopped ?? [], debts, spendingTypes: reference.spendingTypes }, safe) : null),
    [safe, transactions, asOf, stopped, debts, reference.spendingTypes],
  );
  const summary = safe ? safeSummary(safe, needs, aside, name, formatMoney) : null;
  // How many parts are kept back: what decides whether the working out has something to stand beside the answer.
  const steps = needs ? needSteps(needs).filter((part) => part.amount > 0).length : 0;
  const previous = monthName(month === 1 ? 12 : month - 1);

  /** Everything still to pay or collect this month, soonest first. */
  /*
   * A payment planned on a line whose own payment is listed here already is
   * that payment: one row, said as planned, never two for the same money
   * (P12, 3 November 2026).
   */
  const duePlanned = new Set(
    onOpenPlan
      ? plannedForBudget((reference.plans ?? []).map((p) => viewOf(p, { transactions, accounts: [], asOf })), year, month, reference, asOf).debtViews.map((v) => v.plan.debtId ?? "")
      : [],
  );
  const dueLines = new Set(brief.debts.map((d) => d.debtId));
  const upcoming = [
    ...brief.debts.map((d) => {
      /*
       * What is due is a fee typed in a payment that paid it (`feeFixesFor`):
       * Record payment here asked for the same money again (owner, 2 December
       * 2026: "nothing is change"). The row says so and opens the payment.
       */
      const line = debts.find((x) => x.id === d.debtId);
      const found = line && onFixFee ? feeFixesFor(line, transactions).filter((f) => !f.followUp) : [];
      const paidIn = found.length > 0 && dueIsFeeAsFee(d.amount, found) ? found[0] : undefined;
      const no = paidIn ? `#${String(paidIn.payment.recordNumber).padStart(4, "0")}` : "";
      return {
        key: `debt-${d.debtId}`,
        name: d.name,
        what: paidIn
          ? `Paid in ${no}, typed as its fee`
          : d.kind === "payable"
            ? `Debt payment${duePlanned.has(d.debtId) ? ", planned" : ""}`
            : "Owed to you",
        amount: d.amount,
        days: d.daysToDue as number | undefined,
        on: d.dueOn as IsoDate | undefined,
        action: paidIn ? `Edit ${no}` : d.kind === "payable" ? "Record payment" : "Record it",
        record: paidIn && onFixFee ? () => onFixFee(paidIn.payment) : () => onRecordDebt(d.debtId, d.kind === "payable" ? "repay" : "collect", d.amount),
      };
    }),
    ...brief.bills.bills.filter(isOpenBill).map((b) => ({
      key: `bill-${b.item}`,
      name: b.item,
      what: b.category === "Bills" ? "Bill" : "Subscription",
      amount: b.amount,
      days: b.daysToDue,
      on: b.dueOn,
      action: "Record payment",
      record: () => onRecordBill(b),
    })),
    /*
     * The Planner's plans due by the month's end, overdue ones too: still to
     * pay this month as much as a bill is (27 October 2026). The same plans
     * the Budget screen and Insights list (`plannedForBudget`); one filed
     * under a bill is that bill, above, so it is not listed twice.
     */
    ...(onOpenPlan
      ? (() => {
          const planned = plannedForBudget(
            (reference.plans ?? []).map((p) => viewOf(p, { transactions, accounts: [], asOf })),
            year,
            month,
            reference,
            asOf,
          );
          return [
            ...planned.spendingViews.map((v) => ({
              key: `plan-${v.plan.id}`,
              name: v.plan.title,
              // A plan not counted in safe to spend is still to pay; said, so the figure above is not read as covering it.
              what: `Planned${v.paid > 0 ? `, ${formatMoney(v.paid)} paid` : ""}${!v.plan.setAside && !v.plan.goalId ? ", not in safe to spend" : ""}`,
              amount: v.left,
              days: v.daysTo as number | undefined,
              on: v.plan.due as IsoDate | undefined,
              action: "Pay",
              record: () => onOpenPlan(v.plan.id, true),
            })),
            // A payment planned on a loan or credit line (P12): a repayment to record, not spending.
            ...planned.debtViews.filter((v) => !dueLines.has(v.plan.debtId ?? "")).map((v) => ({
              key: `plan-${v.plan.id}`,
              name: v.plan.title,
              what: `Planned debt payment${v.paid > 0 ? `, ${formatMoney(v.paid)} paid` : ""}`,
              amount: v.left,
              days: v.daysTo as number | undefined,
              on: v.plan.due as IsoDate | undefined,
              action: "Pay",
              record: () => onOpenPlan(v.plan.id, true),
            })),
            // Money to move into savings or a goal this month (P11): a transfer to make, not a payment.
            ...planned.savingViews.map((v) => ({
              key: `plan-${v.plan.id}`,
              name: v.plan.title,
              what: `To save into ${v.plan.into}${v.paid > 0 ? `, ${formatMoney(v.paid)} moved` : ""}${!v.plan.setAside ? ", not held back" : ""}`,
              amount: v.left,
              days: v.daysTo as number | undefined,
              on: v.plan.due as IsoDate | undefined,
              action: "Move it",
              record: () => onOpenPlan(v.plan.id, true),
            })),
          ];
        })()
      : []),
  ].sort((a, b) => (a.days ?? 99) - (b.days ?? 99));

  const paidBills = brief.bills.bills.filter((b) => b.state === "paid");

  useReportScreen(
    () => ({
      screen: "Dashboard",
      lines: [
        `${name} ${year}, ${brief.daysLeft} days left.`,
        safe
          ? `Safe to spend today ${formatMoney(safe.perDay)} (today's share ${formatMoney(safe.todayShare)}, ${formatMoney(safe.spentToday)} spent today). Safe ${lastsWords(safe, month)} ${formatMoney(safe.safe)}: wallets ${formatMoney(safe.wallets)}, less bills and subscriptions still to pay ${formatMoney(safe.reservedBills)}, debt payments due ${formatMoney(safe.reservedDebt)}${safe.reservedPlans > 0 ? `, plans set aside ${formatMoney(safe.reservedPlans)}` : ""}${(safe.reservedAllocations ?? 0) > 0 ? `, allocations set aside ${formatMoney(safe.reservedAllocations ?? 0)}` : ""}${safe.reservedAhead > 0 ? `, due after ${name} ends ${formatMoney(safe.reservedAhead)}` : ""}. From tomorrow ${formatMoney(safe.perDayAfter)} a day.${safe.beforePlans ? ` ${BILLS_ONLY_LABEL}: ${formatMoney(safe.beforePlans.perDay)} today, ${formatMoney(safe.beforePlans.safe)} until ${name} ends, holding back none of ${notHeldWords(safe, formatMoney)}.` : ""} ${carryWords(safe, yesterday, formatMoney).join(" ")}${next ? ` From ${monthName(next.month)} 1: ${formatMoney(next.perDay)} a day over ${next.days} days, if you keep to today's figure until then and nothing comes in.` : ""}`
          : "",
        // The figures as the card names them, so the chat says "Free until" and "You can save" as the screen does.
        summary ? safeSummaryWords(summary, formatMoney) : "",
        noBudget
          ? `No budget set for ${name}. Spent ${formatMoney(t.combined.spent)}.`
          : `Spent ${formatMoney(t.combined.spent)} of ${formatMoney(t.combined.budget)} budgeted.`,
        ...brief.notes,
        upcoming.length > 0
          ? `Still to pay: ${upcoming.map((u) => `${u.name} ${formatMoney(u.amount)} (${whenWords(u.days).toLowerCase()})`).join(", ")}.`
          : "Nothing left to pay this month.",
        `Net worth ${formatMoney(v.worth.total)}: wallets ${formatMoney(v.worth.wallets)}, savings and reserves ${formatMoney(v.worth.savings)}, you owe ${formatMoney(v.worth.youOwe)}${v.worth.heldForOthers > 0 ? `, held for others ${formatMoney(v.worth.heldForOthers)}` : ""}, owed to you ${formatMoney(v.worth.owedToYou + v.worth.advancedForOthers)}.`,
        alerts.length > 0 ? `Needs attention: ${alerts.slice(0, 5).map((a) => a.title).join("; ")}.` : "Nothing needs attention.",
        brief.kinds.length > 0 ? `Where it went: ${brief.kinds.map((k) => `${k.name} ${formatMoney(k.amount)}`).join(", ")}.` : "",
      ],
    }),
    [brief, v, alerts, name, year, noBudget, yesterday, next],
  );

  /*
   * ── Safe to spend ─────────────────────────────────────────────────────────
   * Redesigned at the owner's word, 21 December 2026: "re design the
   * dashboard ... cleaner and organize ... from tommorow, a day ... it so
   * confusing". One answer, large: what can be spent today, with what it goes
   * on to be under it and a tick when everything due is covered. The other
   * figures are each named plainly and said once (`safeSummary.ts`, the same
   * list Insights shows). How it is worked out is beside the answer where the
   * card is wide enough for both, and one tap away under it where it is not.
   */
  // The working out has a side of the card to itself: the card is wide, and something is kept back.
  const split = roomy && steps > 0;
  const bp = safe?.beforePlans && safe.beforePlans.safe > 0 ? safe.beforePlans : null;
  const today = summary?.lines.find((l) => l.key === "today");
  const spentWords = !safe
    ? ""
    : safe.overToday > 0
      ? `${formatMoney(safe.spentToday)} spent today, ${formatMoney(safe.overToday)} over today's ${formatMoney(safe.todayShare)}.`
      : safe.spentToday > 0
        ? `${formatMoney(safe.spentToday)} of today's ${formatMoney(safe.todayShare)} spent.`
        : safe.safe === 0 && !bp
          ? "Nothing is left after what is still to pay."
          : "";
  const coveredToday = [
    // Paid today on a plan or out of an allocation: held back already, so not out of today's share (14 November, 9 November 2026).
    safe?.plansCoveredToday ? `${formatMoney(safe.plansCoveredToday)} paid today on a plan was held back already.` : "",
    safe?.allocations && safe.allocations.coveredToday > 0
      ? `${formatMoney(safe.allocations.coveredToday)} spent today came out of ${safe.allocations.lines
          .filter((l) => l.coveredToday > 0)
          .map((l) => l.name)
          .join(" and ")}, not today's share.`
      : "",
  ].filter(Boolean);
  const answer = (
    <div className="fms-today">
      <div className="fms-today-main">
        <span className="t-label" style={{ color: "var(--ink-2)" }}>
          You can spend today
        </span>
        <Money value={safe?.perDay ?? 0} size="xl" tone={(safe?.perDay ?? 0) === 0 ? "var(--over)" : undefined} />
        {today && <span className="t-body fms-today-then">{today.hint}</span>}
        {spentWords && (
          <span className="t-caption" style={{ color: safe && safe.overToday > 0 ? "var(--over)" : "var(--ink-3)" }}>
            {spentWords}
          </span>
        )}
        {coveredToday.map((line) => (
          <span key={line} className="t-caption" style={{ color: "var(--ink-3)" }}>
            {line}
          </span>
        ))}
        {summary && <SafeCheck summary={summary} />}
      </div>
      {summary && <SafeSummaryView summary={summary} skipToday hideCheck compact />}
      {/*
        Setting money aside from here, where its effect shows (owner,
        21 December 2026: "add like set for allocation or plan"). Each
        opens the form it already has, on its own screen, so a plan or
        an allocation is made one way only.
      */}
      {(onNewPlan || onNewAllocation) && (
        <div className="fms-safe-acts">
          {summary && !summary.covered && (
            <p className="t-caption">To make room, move a plan to a later day or lower an allocation.</p>
          )}
          <div className="fms-safe-acts-row">
            {onNewPlan && (
              <Button variant="secondary" iconLeft={<Icon name="planner" size={16} />} onClick={onNewPlan}>
                Plan something
              </Button>
            )}
            {onNewAllocation && (
              <Button variant="secondary" iconLeft={<Icon name="budget" size={16} />} onClick={onNewAllocation}>
                Allocate
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
  const working = needs ? (
    <Fold summary="How it is worked out" still={split}>
      {/* Bills only, for plans made ahead of money still to come (owner, 8 December 2026: "I cannot see my actual usable"). Said once, here: on the card it was a third line under today's figure. */}
      {safe?.beforePlans && safe.beforePlans.safe > 0 && (
        <p className="t-caption fms-month-fig-hint">
          {`${BILLS_ONLY_LABEL}: ${formatMoney(safe.beforePlans.perDay)} today, if plans and allocations wait. It leaves ${notHeldWords(safe, formatMoney)} unpaid: ${safe.safe === 0 ? "spending it leaves those for money still to come" : `spending past ${formatMoney(safe.perDay)} a day uses that money`}.`}
        </p>
      )}
      {safe && carried && safe.daysLeft > 1 && safe.overToday === 0 && (
        <p className="t-caption fms-month-fig-hint">
          {`Yesterday's unspent ${formatMoney(yesterday?.unspent ?? 0)} is split over these days. You can use up to ${formatMoney(carried.useToday)} of it today.`}
        </p>
      )}
      <MonthNeedsView needs={needs} name={name} compact />
    </Fold>
  ) : null;
  const afterwards = (
    <>
      {/* Next month, in the month's last week: one line (26 October 2026). */}
      {next && (
        <p className="t-body fms-month-next">
          {`From ${monthName(next.month)} 1: `}
          <strong>{`${formatMoney(next.perDay)} a day`}</strong>
          <span style={{ color: "var(--ink-3)" }}>{next.safe > 0 ? ", after its bills, if you keep to today's figure until then." : " until money comes in."}</span>
        </p>
      )}
      {/* "No budget is set" is the Spending card's to say, beside its button; here it was said twice. */}
      {brief.warnings.some((note) => !(noBudget && /^No budget (?:is|was) set for /.test(note))) && (
        <ul className="fms-month-notes">
          {brief.warnings.filter((note) => !(noBudget && /^No budget (?:is|was) set for /.test(note))).map((note) => (
            <li key={note} className="t-body">
              {note}
            </li>
          ))}
        </ul>
      )}
    </>
  );
  const safeCard = (
    <div className="fms-home-month">
      <Card land="safe" title="Safe to spend" subtitle={`${name} ${year}, ${brief.daysLeft} ${brief.daysLeft === 1 ? "day" : "days"} left`}>
        {split ? (
          <div className="fms-safeside">
            {answer}
            {working}
          </div>
        ) : (
          <>
            {answer}
            {working}
          </>
        )}
        {afterwards}
      </Card>
    </div>
  );

  // Spending this month: its own card, apart from what is safe.
  const spentCard = (
    <div className="fms-home-spent">
      <Card
        land="spent"
        title={`Spending in ${name}`}
        subtitle={noBudget ? "No budget set yet" : `${formatMoney(t.combined.budget)} budgeted`}
        action={
          <Button size="sm" variant={noBudget ? "primary" : "secondary"} onClick={() => onGo("budget")}>
            {noBudget ? "Set a budget" : "Open Budget"}
          </Button>
        }
      >
        <div className="fms-month-half">
          <div className="fms-month-head">
            <Money value={t.combined.spent} size="xl" tone={over ? "var(--over)" : undefined} />
            {!noBudget && (
              <StatusPill status={over ? "over" : "ok"}>{over ? `${formatMoney(-t.combined.remaining)} over` : `${formatMoney(t.combined.remaining)} left`}</StatusPill>
            )}
          </div>
          {!noBudget && <ProgressBar value={t.combined.spent} max={t.combined.budget} pace={elapsed} />}
          <div className="fms-month-lines" data-air>
            <TrackLine label="Spending" spent={t.spending.spent} budget={t.spending.budget} />
            <TrackLine label="Bills and subscriptions" spent={t.billsSubs.spent} budget={t.billsSubs.budget} />
            <Line label="Came in" value={brief.cameIn} tone="var(--flow-revenue-text)" />
            <Line label={brief.kept < 0 ? "More out than in" : "Kept so far"} value={brief.kept} signed />
          </div>
        </div>
      </Card>
    </div>
  );

  // Everything still to pay or collect this month.
  const dueCard = (
    <div className="fms-home-due">
      <Card
        land="bills"
        title="Still to pay this month"
        subtitle={
          brief.bills.bills.length > 0
            ? `${paidBills.length} of ${brief.bills.bills.length} bills paid, ${formatMoney(brief.bills.paid)} so far`
            : "Bills, subscriptions, debt payments and plans"
        }
      >
        {upcoming.length === 0 ? (
          <>
            <p className="t-body" style={{ margin: 0, color: "var(--ink-2)" }}>
              Nothing left to pay in {name}.
              {brief.bills.bills.length === 0 && " Bills and subscriptions show here once one has been paid."}
            </p>
            {/* What was paid, so the box says what it covered rather than standing empty. */}
            {paidBills.length > 0 && (
              <div className="fms-paidlist">
                <div className="t-label" style={{ color: "var(--ink-2)" }}>
                  Paid in {name}
                </div>
                <div className="fms-month-lines" data-air style={{ marginTop: 0 }}>
                  {paidBills.map((b) => (
                    <Line key={b.item} label={b.paidOn ? `${b.item}, ${shortDay(b.paidOn)}` : b.item} value={b.amount} />
                  ))}
                </div>
              </div>
            )}
          </>
        ) : (
          <>
          <ul className="fms-duelist">
            {(allDue ? upcoming : upcoming.slice(0, DUE_SHOWN)).map((u) => (
              <li key={u.key} className="fms-duerow">
                <div className="fms-duerow-text">
                  <span className="t-body-strong fms-truncate">{u.name}</span>
                  <span className="t-caption" style={{ color: u.days !== undefined && u.days < 0 ? "var(--over)" : "var(--ink-3)" }}>
                    {u.what} · {whenWords(u.days)}
                    {u.on ? `, ${shortDay(u.on)}` : ""}
                  </span>
                </div>
                <div className="fms-duerow-end">
                  <Money value={u.amount} size="s" />
                  <Button size="sm" onClick={u.record}>
                    {u.action}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          {upcoming.length > DUE_SHOWN && (
            <button type="button" className="t-caption fms-linkbtn fms-duemore" aria-expanded={allDue} onClick={() => setAllDue((v) => !v)}>
              {allDue
                ? "Show the soonest only"
                : `Show all ${upcoming.length}: ${upcoming.length - DUE_SHOWN} more, ${formatMoney(upcoming.slice(DUE_SHOWN).reduce((s, u) => s + u.amount, 0))}`}
            </button>
          )}
          </>
        )}
        {/*
          What the allocations still hold: set aside like the bills above,
          spent by the entries of their kind (docs/17, A8).
        */}
        {((safe?.allocations && safe.allocations.lines.length > 0) || (safe && safe.habits.length > 0)) && (
        <Fold summary={safe?.allocations && safe.allocations.lines.length > 0 ? `Allocations, ${formatMoney(safe.allocations.lines.filter((l) => !l.twinOf).reduce((s, l) => s + l.held, 0))} set aside` : "What usually comes before the month ends"}>
        {safe?.allocations && safe.allocations.lines.length > 0 && (
          <div className="fms-paidlist">
            <div className="fms-month-lines" data-air style={{ marginTop: 0 }}>
              {safe.allocations.lines
                .filter((l) => !l.twinOf)
                .map((l) => (
                  <Line
                    key={l.line.id}
                    label={
                      l.done
                        ? `${l.name}, done`
                        : l.over > 0
                          ? `${l.name}, ${formatMoney(l.over)} over`
                          : l.week && l.week.left >= 0
                            ? `${l.name}, ${formatMoney(l.week.left)} left this week`
                            : l.days?.today && l.days.today.left >= 0
                              ? `${l.name}, ${formatMoney(l.days.today.left)} left today`
                              : `${l.name}, of ${formatMoney(l.line.amount)}`
                    }
                    value={l.held}
                  />
                ))}
            </div>
          </div>
        )}
        {safe && safe.habits.length > 0 && (
          <p className="t-caption fms-habits">
            Usually before the month ends:{" "}
            {safe.habits
              .map((h) => `${h.name} ${formatMoney(h.amount)} ${h.nextOn <= asOf ? "about now" : `around ${shortDay(h.nextOn)}`}`)
              .join(", ")}
            .
          </p>
        )}
        </Fold>
        )}
      </Card>
    </div>
  );

  // Net worth, its parts, and each account holding something.
  const moneyCard = (
    <div className="fms-home-money">
      <Card land="accounts" title="Your money" subtitle="Net worth and where your money is">
        <Money value={v.worth.total} size="xl" />
        <div className="fms-month-lines" data-air>
          {/*
            Lines that add up to the figure above, each said once, as every
            screen says it (`owedTotals`, 6 October 2026). "Savings" here is
            everything set aside, reserves and goals too, so it says so: the
            sidebar's Savings heading is the savings accounts alone.
          */}
          <Line label="Wallets" value={v.worth.wallets} />
          <Line label="Savings and reserves" value={v.worth.savings} />
          {/* A line at ₱0.00 says nothing: left out until there is something to say (14 December 2026). */}
          {v.worth.owedToYou !== 0 && <Line label="Owed to you" value={v.worth.owedToYou} />}
          {v.worth.advancedForOthers > 0 && <Line label="Paid for others, coming back" value={v.worth.advancedForOthers} />}
          {v.worth.youOwe > 0 && <Line label="You owe" value={-v.worth.youOwe} tone="var(--flow-debt-text)" />}
          {v.worth.heldForOthers > 0 && <Line label="Held for others" value={-v.worth.heldForOthers} />}
        </div>
        {/*
          Their own money, apart from what is borrowed or held for someone,
          followed through transfers and withdrawals. The owner, 7 October
          2026: "knows how much money I have that is not from loan or credit".
        */}
        {(v.own.inHand > 0 || v.own.heldForOthers > 0) && (
          <p className="t-caption fms-ownmoney">
            Your own money: <strong>{formatMoney(v.own.own)}</strong>.{" "}
            {v.own.inHand > 0 ? `${formatMoney(v.own.inHand)} in your accounts is borrowed, from ${lenderNames(new Map([...v.own.byLender].filter(([id]) => debts.find((d) => d.id === id)?.form !== "pass-through")), debts)}. ` : ""}
            {v.own.heldForOthers > 0 ? `${formatMoney(v.own.heldForOthers)} is held for others. ` : ""}
            Spending past your own money spends that.
          </p>
        )}
        {/*
          On behalf: money a person owes back or money held for them, apart
          from Debt. The two buttons are the ways it ends: settled, or
          written off (which counts as spending) or retained (as income).
        */}
        {(() => {
          const open = debts
            .filter((d) => !d.archived && d.form === "pass-through")
            .map((d) => ({ d, owed: outstandingOf(transactions, d.id) }))
            .filter((x) => x.owed !== 0);
          return open.length === 0 ? null : (
            <div className="fms-behalfhome" data-land="behalf">
              <div className="t-label" style={{ color: "var(--ink-2)" }}>
                {ON_BEHALF}
              </div>
              <ul className="fms-moneylist">
                {open.map(({ d, owed }) => {
                  const theirs = d.kind === "payable";
                  return (
                    <li key={d.id} className="fms-moneyrow fms-behalfrow">
                      <span className="t-caption fms-truncate">
                        {d.name}
                        <span style={{ color: "var(--ink-3)" }}>{owed < 0 ? (theirs ? " · you gave extra" : " · gave you extra") : theirs ? " · you hold" : " · owes you"}</span>
                      </span>
                      <span className="fms-moneyrow-end">
                        <Money value={Math.abs(owed) as Centavos} size="s" tone={theirs ? "var(--flow-debt-text)" : undefined} />
                      </span>
                      <span className="fms-behalfrow-actions">
                        {/*
                          Paid past zero (Ana gave PHP 600.00 back on a PHP 599.00
                          bill): passing more on, or writing off a minus, means
                          nothing. One press clears it instead.
                        */}
                        {owed < 0 ? (
                          onSettle && settlementFor?.(d) ? (
                            <button type="button" className="t-micro fms-linkbtn" title={settlementFor(d)!.words} onClick={() => onSettle(d)}>
                              {settlementFor(d)!.action}
                            </button>
                          ) : null
                        ) : (
                          <>
                            <button type="button" className="t-micro fms-linkbtn" onClick={() => onRecordDebt(d.id, theirs ? "repay" : "collect", owed)}>
                              {theirs ? "Given to them" : "Paid you back"}
                            </button>
                            <button type="button" className="t-micro fms-linkbtn" onClick={() => onRecordDebt(d.id, "writeoff", owed)}>
                              {theirs ? "Kept as yours" : "Let it go"}
                            </button>
                          </>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })()}
        {balances.some((w) => w.balance !== 0) && (
          <ul className="fms-moneylist">
            {/* An empty account is listed in the sidebar; here it only pushes the ones holding money apart. */}
            {balances.filter((w) => w.balance !== 0).map((w) => {
              const below = w.balance < 0;
              const low = !below && !w.isSavings && lowBalanceThreshold > 0 && w.balance < lowBalanceThreshold;
              return (
                <li key={w.name} className="fms-moneyrow">
                  <span className="t-caption fms-truncate" style={{ color: w.balance === 0 ? "var(--ink-3)" : "var(--ink)" }}>
                    {w.name}
                  </span>
                  <span className="fms-moneyrow-end">
                    {below && <StatusPill status="over">Below zero</StatusPill>}
                    {low && <StatusPill status="warn">Low</StatusPill>}
                    <Money value={w.balance} size="s" tone={below ? "var(--over)" : w.balance === 0 ? "var(--ink-3)" : undefined} />
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );

  // The most urgent findings, as many as there is room for, and never fewer than three.
  const shownAlerts = Math.min(alerts.length, fits["attn"] ?? 3);
  const attnCard = (
    <div className="fms-home-attn">
      <Card
        land="attention"
        title="Needs attention"
        subtitle={
          alerts.length === 0
            ? "Checked every time the ledger changes"
            : alerts.length > shownAlerts
              ? `The ${shownAlerts} most urgent of ${alerts.length}. See them all under the bell at the top.`
              : "Most urgent first. These are also under the bell at the top."
        }
      >
        {alerts.length === 0 ? (
          <p className="t-body" style={{ margin: 0, color: "var(--ink-2)" }}>
            Nothing right now: no bill late, no account below zero, nothing that looks entered twice.
          </p>
        ) : (
          <ul className="fms-attn" data-fit="3" data-fit-name="attn">
            {alerts.map((a) => (
              <li key={a.id}>
                <button type="button" className="fms-attn-item" onClick={() => onOpenAlert(a)}>
                  <span aria-hidden className="fms-attn-dot" style={{ background: `var(--${a.level})` }} />
                  <span className="fms-attn-text">
                    <span className="t-body-strong">{a.title}</span>
                    <span className="t-caption" style={{ color: "var(--ink-3)" }}>
                      {a.detail}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );

  /*
   * This month's kinds of spending against the month before's. Where there is
   * room, those the month before had and this one has not yet are listed
   * under them, so the comparison is whole and not only its top.
   */
  const leastKinds = Math.min(brief.kinds.length, columns === 1 ? 6 : columns === 2 ? 4 : 3);
  const shownKinds = new Set(brief.allKinds.slice(0, fits["where"] ?? leastKinds).map((k) => k.name));
  const whereCard = (
    <div className="fms-home-where">
      <Card
        land="where"
        title="Where it went"
        subtitle={`${name}'s spending by kind, against ${previous}`}
        action={
          <Button size="sm" onClick={() => onGo("insights")}>
            Open Insights
          </Button>
        }
      >
        {brief.kinds.length === 0 && (
          <p className="t-body" style={{ margin: 0, color: "var(--ink-2)" }}>
            Nothing spent in {name} yet.
          </p>
        )}
        {brief.allKinds.length > 0 && (
          <RankBars
            fit={{ least: leastKinds, name: "where", shown: fits["where"] }}
            rows={brief.allKinds.map((k) => {
              const diff = k.amount - k.lastMonth;
              const limit = limits.get(k.name);
              return {
                name: k.name,
                amount: k.amount,
                hint:
                  k.amount === 0
                    ? `${formatMoney(k.lastMonth)} in ${previous}`
                    : k.lastMonth === 0
                      ? `None in ${previous}`
                      : diff === 0
                        ? `No change from ${previous}`
                        : `${formatMoney(Math.abs(diff))} ${diff > 0 ? "more" : "less"} than ${previous}`,
                limit: limit ? limitWords(limit) : undefined,
                // Its allocation, apart from its limit: one holds money, the other measures (docs/17, A2).
                allocation: kindAllocationWords(safe?.allocations, k.name),
              };
            })}
            {...(onOpenInsights
              ? {
                  onPick: (kind: string) => {
                    // One with nothing yet opens the entries it does have: the month before's.
                    const none = brief.allKinds.some((k) => k.name === kind && k.amount === 0);
                    const at = none ? { year: month === 1 ? year - 1 : year, month: month === 1 ? 12 : month - 1 } : { year, month };
                    onOpenInsights({ period: { kind: "month", ...at }, focus: { name: kind, flow: "out" } });
                  },
                }
              : {})}
          />
        )}
        {(() => {
          // A kind over its limit that is not among the largest above is still said, so no overspend goes unseen here.
          const hidden = [...limits.values()].filter((l) => !shownKinds.has(l.kind) && l.spent > l.limit);
          if (hidden.length === 0) return null;
          return (
            <p className="t-caption" style={{ margin: "var(--space-3) 0 0", color: "var(--over)" }}>
              Also over its limit: {hidden.map((l) => `${l.kind}, ${formatMoney(l.spent - l.limit)} over`).join("; ")}.
            </p>
          );
        })()}
      </Card>
    </div>
  );

  // The year.
  const topCard = (
    <div className="fms-home-top">
      <Card title="Top spending" subtitle={`${year} so far. Select one to see its entries.`} action={<CountChip>{formatMoney(v.annual)}</CountChip>}>
        <RankBars
          fit={{ least: columns === 1 ? 6 : 4, name: "top", shown: fits["top"] }}
          rows={v.ranking}
          total={v.annual}
          {...(onOpenInsights
            ? { onPick: (kind: string) => onOpenInsights({ period: { kind: "year", year }, focus: { name: kind, flow: "out" } }) }
            : {})}
        />
      </Card>
    </div>
  );

  const incomeCard = (
    <div className="fms-home-income">
      <Card title="Income quality" subtitle={`Money received in ${year}, and how much of it is true income`}>
        <div className="fms-incomehead">
          <Money value={v.income.cashIn} size="l" />
          <span className="t-caption" style={{ color: "var(--ink-3)" }}>
            Recorded as revenue
          </span>
        </div>
        {/*
          One bar, the parts of cash in side by side: how much of what
          came in was earned. The lines under it add up to the figure
          above; what was borrowed as debt, or held for someone, is
          beside it and said apart.
        */}
        {v.income.cashIn > 0 && (
          <div className="fms-split" aria-hidden>
            {[
              { value: v.income.trueIncome, colour: "var(--flow-revenue)" },
              { value: v.borrowedInRevenue, colour: "var(--flow-debt)" },
              { value: v.income.openingBalance, colour: "var(--hairline-strong)" },
              { value: v.income.selfMoves, colour: "var(--ink-3)" },
            ]
              .filter((p) => p.value > 0)
              .map((p) => (
                <span key={p.colour} style={{ flexGrow: p.value, background: p.colour }} />
              ))}
          </div>
        )}
        <div className="fms-month-lines" data-air>
          <Line label={<Keyed colour="var(--flow-revenue)">True income</Keyed>} value={v.income.trueIncome} tone="var(--flow-revenue-text)" strong />
          {v.borrowedInRevenue > 0 && (
            <Line label={<Keyed colour="var(--flow-debt)">Borrowed, recorded as revenue</Keyed>} value={v.borrowedInRevenue} tone="var(--flow-debt-text)" />
          )}
          <Line label={<Keyed colour="var(--hairline-strong)">Opening balance</Keyed>} value={v.income.openingBalance} quiet />
          <Line label={<Keyed colour="var(--ink-3)">Moved between your own accounts</Keyed>} value={v.income.selfMoves} quiet />
        </div>
        <div className="fms-month-lines fms-income-beside" data-air>
          <Line
            label="Borrowed on credit and loans"
            value={v.borrowedAsDebt}
            tone={v.borrowedAsDebt > 0 ? "var(--flow-debt-text)" : undefined}
            quiet={v.borrowedAsDebt === 0}
          />
          {v.heldForOthers > 0 && <Line label={`Held ${ON_BEHALF.toLowerCase()} of others`} value={v.heldForOthers} quiet />}
        </div>
        <p className="t-micro" style={{ margin: "var(--space-2) 0 0", color: "var(--ink-3)" }}>
          {v.heldForOthers > 0
            ? "Neither counts as revenue: borrowed money is paid back, and money held for someone belongs to them."
            : "Not counted as revenue: borrowed money is paid back."}
        </p>
      </Card>
    </div>
  );

  const from = v.span[0];
  const spanWords = !from || (from.year === year && from.month === month) ? `${name} ${year}` : `${monthName(from.month)} ${from.year === year ? "" : `${from.year} `}to ${name} ${year}`;
  /** In columns a chart ends one, and is drawn as tall as the room left there, up to a height that still reads as a chart. */
  const plot = (chart: (height: number | undefined) => ReactNode): ReactNode =>
    columns === 1 ? (
      chart(undefined)
    ) : (
      <FillHeight className="fms-plot" grow={380}>
        {chart}
      </FillHeight>
    );
  const revenueChart = (height: number | undefined): ReactNode => (
    <AreaChart
      height={height}
      labels={v.span.map((m) => MONTH_NAMES_SHORT[m.month - 1] ?? "")}
      titles={v.span.map((m) => `${monthName(m.month)} ${m.year}`)}
      series={[
        { name: "Revenue", values: v.revSeries, colour: "var(--flow-revenue)" },
        { name: "Spending", values: v.spendSeries, colour: "var(--flow-spending)" },
      ]}
      note={(i) => {
        const kept = (v.revSeries[i] ?? 0) - (v.spendSeries[i] ?? 0);
        return `${kept < 0 ? "More out than in by" : "Kept"} ${formatMoney(Math.abs(kept))}`;
      }}
      {...(onOpenInsights
        ? {
            onPick: (i: number) => onOpenInsights({ period: { kind: "month", ...(v.span[i] ?? { year, month }) } }),
            pickLabel: (i: number) => `Open ${monthName(v.span[i]?.month ?? month)} in Insights`,
          }
        : {})}
    />
  );
  const budgetChart = (height: number | undefined): ReactNode => (
    <BarChart
      height={height}
      labels={v.span.map((m) => MONTH_NAMES_SHORT[m.month - 1] ?? "")}
      titles={v.span.map((m) => `${monthName(m.month)} ${m.year}`)}
      budget={v.budgetSeries}
      actual={v.spendSeries}
      {...(onOpenInsights
        ? {
            onPick: (i: number) => onOpenInsights({ period: { kind: "month", ...(v.span[i] ?? { year, month }) } }),
            pickLabel: (i: number) => `Open ${monthName(v.span[i]?.month ?? month)} in Insights`,
          }
        : {})}
    />
  );
  const revenueCard = (
    <div className="fms-home-rev">
      <Card title="Revenue and spending" subtitle={`${spanWords}. Select a month to open it.`}>
        {plot(revenueChart)}
      </Card>
    </div>
  );

  const budgetCard = (
    <div className="fms-home-bva">
      <Card title="Budget against spending" subtitle="Red where the month went over. Select a month to open it.">
        {plot(budgetChart)}
      </Card>
    </div>
  );

  /*
   * One column on a phone, two on a tablet or a smaller window, three on a
   * wide one. Each column is its own stack and they end on one line: a list
   * with more to show shows more of it and the chart at the foot is drawn
   * taller, so no card stands empty beside a longer column
   * (`evenColumns.ts`; owner, 22 December 2026).
   */
  return (
    <div ref={home} className={`fms-home fms-home--${columns}`}>
      {columns === 1 && (
        <div className="fms-col" data-column>
          {safeCard}
          {spentCard}
          {dueCard}
          {moneyCard}
          {attnCard}
          {whereCard}
          {topCard}
          {incomeCard}
          {revenueCard}
          {budgetCard}
        </div>
      )}
      {columns === 2 && (
        <>
          {safeCard}
          <div className="fms-col" data-column>
            {spentCard}
            {dueCard}
            {whereCard}
            {revenueCard}
          </div>
          <div className="fms-col" data-column>
            {moneyCard}
            {attnCard}
            {incomeCard}
            {topCard}
            {budgetCard}
          </div>
        </>
      )}
      {columns === 3 && (
        <>
          <div className="fms-col fms-col--wide" data-column>
            {safeCard}
            <div className="fms-cols" data-columns>
              <div className="fms-col" data-column>
                {spentCard}
                {whereCard}
              </div>
              <div className="fms-col" data-column>
                {dueCard}
                {incomeCard}
              </div>
            </div>
            {revenueCard}
          </div>
          <div className="fms-col" data-column>
            {moneyCard}
            {attnCard}
            {topCard}
            {budgetCard}
          </div>
        </>
      )}
    </div>
  );
}

function Line({
  label,
  value,
  tone,
  strong,
  quiet,
  signed,
  total,
}: {
  label: ReactNode;
  value: Centavos;
  tone?: string | undefined;
  strong?: boolean | undefined;
  quiet?: boolean | undefined;
  signed?: boolean | undefined;
  /** The sum of the lines above it, under a rule. */
  total?: boolean | undefined;
}) {
  return (
    <div className={total ? "fms-line fms-line-total" : "fms-line"}>
      <span className={strong ? "t-body-strong" : "t-caption"} style={{ color: quiet ? "var(--ink-3)" : "var(--ink-2)" }}>
        {label}
      </span>
      <Money value={value} size="s" signed={signed} tone={tone ?? (quiet ? "var(--ink-3)" : undefined)} />
    </div>
  );
}

/** A line's label with the colour of its part of the bar above. */
function Keyed({ colour, children }: { colour: string; children: ReactNode }) {
  return (
    <span className="fms-keyed">
      <span aria-hidden style={{ background: colour }} />
      {children}
    </span>
  );
}

function TrackLine({ label, spent, budget }: { label: string; spent: Centavos; budget: Centavos }) {
  return (
    <div className="fms-line">
      <span className="t-caption" style={{ color: "var(--ink-2)" }}>
        {label}
      </span>
      <span className="t-caption" style={{ color: "var(--ink-3)" }}>
        <Money value={spent} size="s" tone={budget > 0 && spent > budget ? "var(--over)" : undefined} />
        {budget > 0 ? ` of ${formatMoney(budget)}` : ""}
      </span>
    </div>
  );
}

