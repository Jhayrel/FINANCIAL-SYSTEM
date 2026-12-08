/**
 * Safe to spend on the first of next month (`nextMonthStart`).
 *
 * The owner, 25 October 2026: "what happens to the available to spend if
 * the next month sets in??". Nothing resets: what is left carries over, less
 * the new month's bills, spread over all its days.
 */
import { describe, expect, it } from "vitest";

import { budgetBeyondMoney, moneyForBudgetWords, monthBrief, nextMonthStart, spendable } from "./monthPlan";
import { asksNextMonth, nextMonthWords } from "./safeAsk";
import type { ReferenceLists, Transaction } from "./types";

const reference: ReferenceLists = {
  wallets: ["Cash"],
  savings: [],
  bills: ["Rent"],
  subscriptions: [],
  revenueCategories: ["Allowance"],
  spendingTypes: [{ name: "Food", remark: "" }],
};

let n = 0;
const row = (over: Partial<Transaction>): Transaction => {
  n += 1;
  const amount = over.amount ?? 0;
  return {
    id: `r${n}`, recordNumber: n, date: "2026-09-01", type: "Spending", fromWallet: "Cash", toWallet: "", category: "Spending",
    item: "Food", description: "", fee: 0, notes: "", status: "Paid", ...over, amount, total: amount + (over.fee ?? 0),
  };
};

const income = row({ date: "2026-09-01", type: "Revenue", fromWallet: "", toWallet: "Cash", category: "Revenue", item: "Allowance", amount: 2000000 });
const rentSep = row({ date: "2026-09-20", category: "Bills", item: "Rent", amount: 300000 });
const rentOct = row({ date: "2026-10-20", category: "Bills", item: "Rent", amount: 300000 });
const food = row({ date: "2026-10-05", amount: 100000 });

const start = (transactions: Transaction[], asOf: string) => {
  const input = { transactions, reference, budgets: {}, debts: [], asOf };
  const now = monthBrief({ ...input, year: Number(asOf.slice(0, 4)), month: Number(asOf.slice(5, 7)) }).safe;
  if (!now) throw new Error("no safe figure this month");
  return { now, next: nextMonthStart(input, now) };
};

/*
 * Since 2 December 2026 today's figure has to last 30 days, to November 23,
 * so November's rent on the 20th is held back already (`reservedAhead`).
 * What carries over is this month's money, after the 7 days left keep to
 * today's figure: ₱13,000.00 less 7 days at ₱333.33.
 */
describe("safe to spend when the next month starts", () => {
  it("carries what is left over, less the new month's bills, over all its days", () => {
    const { now, next } = start([income, rentSep, rentOct, food], "2026-10-25");
    expect(now.reservedAhead).toBe(300000);
    expect(now.free).toBe(1000000);
    expect(now.perDay).toBe(33333);
    expect(next).toMatchObject({ year: 2026, month: 11, first: "2026-11-01", days: 30, keeping: 233331, carried: 1300000 - 233331, reservedBills: 300000, reservedDebt: 0, beyond: 0, safe: 1000000 - 233331 });
    // Rounded down: a day never promises a centavo that is not there.
    expect(next.perDay).toBe(Math.floor((1000000 - 233331) / 30));
  });

  it("counts a bill still unpaid this month here and again next month: two payments", () => {
    const { now, next } = start([income, rentSep, food], "2026-10-25");
    expect(now.reservedBills).toBe(300000);
    // November's, on the 20th, is held too: the money has to last into it.
    expect(now.reservedAhead).toBe(300000);
    expect(now.free).toBe(1000000);
    expect(next.reservedBills).toBe(300000);
    expect(next.safe).toBe(1000000 - 233331);
  });

  it("goes from December to January", () => {
    const dec = [income, row({ date: "2026-12-02", category: "Bills", item: "Rent", amount: 300000 })];
    const { next } = start(dec, "2026-12-28");
    expect(next).toMatchObject({ year: 2027, month: 1, first: "2027-01-01", days: 31 });
  });

  it("never goes below zero, and carries a shortfall rather than hiding it", () => {
    const thin = [row({ date: "2026-09-01", type: "Revenue", fromWallet: "", toWallet: "Cash", category: "Revenue", item: "Allowance", amount: 400000 }), rentSep];
    const { now, next } = start(thin, "2026-10-25");
    expect(now.free).toBe(-500000);
    expect(now.reservedAhead).toBe(300000);
    expect(next.carried).toBe(-200000);
    expect(next.safe).toBe(0);
    expect(next.perDay).toBe(0);
  });
});

describe("asked in the chat", () => {
  it("knows the question, in the owner's words or by the month's name", () => {
    expect(asksNextMonth("what happen to the available to spend if the next month sets in??", "2026-10-25")).toBe(true);
    expect(asksNextMonth("what happens to my safe to spend when november starts?", "2026-10-25")).toBe(true);
    expect(asksNextMonth("how much can I spend today?", "2026-10-25")).toBe(false);
    expect(asksNextMonth("how much did I spend in november 2025?", "2026-10-25")).toBe(false);
    expect(asksNextMonth("safe to spend when january comes?", "2026-12-28")).toBe(true);
  });

  it("says nothing resets, and the figure from the 1st", () => {
    const { next } = start([income, rentSep, rentOct, food], "2026-10-25");
    expect(nextMonthWords(next)).toBe(
      "**From 1 November: ₱255.55 a day** for 30 days, if you keep to today's figure until then and nothing comes in. Nothing resets on the 1st: the ₱10,666.69 left then carries over, less November's bills and subscriptions (₱3,000.00), leaving ₱7,666.69 safe. Today's figure already holds back what falls due in November's first days. Money that comes in before then raises it.",
    );
  });

  it("says when next month's bills take all of it", () => {
    const thin = [row({ date: "2026-09-01", type: "Revenue", fromWallet: "", toWallet: "Cash", category: "Revenue", item: "Allowance", amount: 500000 }), rentSep, rentOct];
    const { next } = start(thin, "2026-10-25");
    expect(nextMonthWords(next)).toContain("**From 1 November: ₱0.00 a day** until money comes in.");
    expect(nextMonthWords(next)).toContain("Nothing resets on the 1st, and nothing is left over now for November's bills and subscriptions (₱3,000.00).");
  });
});

describe("the budget promising more than the money", () => {
  it("is said only when it is more than a day's share (26 October 2026: PHP 14.61 under a PHP 116.80 day)", () => {
    expect(budgetBeyondMoney({ safe: 70085, budgetLeft: 71546, wallets: 70085, todayShare: 11680 })).toBe(0);
    expect(budgetBeyondMoney({ safe: 70085, budgetLeft: 90000, wallets: 70085, todayShare: 11680 })).toBe(19915);
    expect(budgetBeyondMoney({ safe: 0, budgetLeft: 500, wallets: 0, todayShare: 0 })).toBe(500);
    expect(budgetBeyondMoney({ safe: 70085, budgetLeft: null, wallets: 70085, todayShare: 11680 })).toBe(0);
  });

  /*
   * The owner, 27 October 2026: "what if I click in plan safe to spend or
   * not safe to spend off". A plan counted in safe to spend is spending the
   * budget pays: with PHP 10,000.00 in the wallets, a PHP 8,000.00 plan
   * counted and PHP 10,000.00 of budget left, the budget fits the money.
   * It read "PHP 8,000.00 more than your money can cover; lower it".
   */
  it("counts the plans set aside as money the budget can spend, so the switch never moves it", () => {
    const counted = { safe: 200000, budgetLeft: 1000000, wallets: 1000000, todayShare: 0, reservedBills: 0, reservedDebt: 0, reservedPlans: 800000 };
    const notCounted = { ...counted, safe: 1000000, reservedPlans: 0 };
    expect(spendable(counted)).toBe(1000000);
    expect(spendable(notCounted)).toBe(1000000);
    expect(budgetBeyondMoney(counted)).toBe(0);
    expect(budgetBeyondMoney(notCounted)).toBe(0);
    // Plans past what the wallets hold: safe to spend is nothing, the wallets can still pay what is there.
    const short = { safe: 0, budgetLeft: 71546, wallets: 260585, todayShare: 0, reservedBills: 0, reservedDebt: 190500, reservedPlans: 205000 };
    expect(spendable(short)).toBe(70085);
    expect(budgetBeyondMoney(short)).toBe(1461);
    expect(moneyForBudgetWords(short, (c) => `P${(c / 100).toFixed(2)}`)).toBe("the wallets can pay only P700.85 more this month (safe to spend P0.00, plus P2050.00 set aside for plans)");
    expect(moneyForBudgetWords(notCounted, (c) => `P${(c / 100).toFixed(2)}`)).toBe("only P10000.00 is safe to spend");
  });
});

describe("the bell, when next month's bills need more than is left (26 October 2026)", () => {
  it("says by how much, and is silent when the money covers them", async () => {
    const { financeAlerts } = await import("./alerts");
    const thin = [row({ date: "2026-09-01", type: "Revenue", fromWallet: "", toWallet: "Cash", category: "Revenue", item: "Allowance", amount: 700000 }), rentSep, rentOct];
    const { now, next } = start(thin, "2026-10-25");
    const base = { transactions: thin, accounts: [], budgets: {}, debts: [], bills: [], lowBalanceThreshold: 0, asOf: "2026-10-25", safe: now };
    const short = financeAlerts({ ...base, next }).find((a) => a.id.startsWith("next-month-short"));
    expect(short?.title).toBe("November's bills need ₱2,000.00 more than is left");
    expect(short?.detail).toContain("Until money comes in, November starts at ₱0.00 a day.");
    const { now: rich, next: fine } = start([income, rentSep, rentOct, food], "2026-10-25");
    expect(financeAlerts({ ...base, safe: rich, next: fine }).some((a) => a.id.startsWith("next-month-short"))).toBe(false);
  });
});
