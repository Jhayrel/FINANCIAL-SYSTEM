import { describe, expect, it } from "vitest";

import { checkSplit, incomeBudget, incomeBudgetWords, incomeToCome, overWords } from "./incomeBudget";
import type { BudgetYear, Transaction } from "./types";

let n = 0;
const row = (o: Partial<Transaction>): Transaction => {
  n += 1;
  return { id: `i${n}`, recordNumber: n, date: "2026-11-01", type: "Spending", fromWallet: "Cash", toWallet: "", category: "Spending", item: "Food", description: "", amount: 0, fee: 0, total: 0, notes: "", status: "Paid", ...o } as Transaction;
};
const reference = { wallets: ["Cash", "Maya"], savings: ["Savings"], bills: [], subscriptions: [], revenueCategories: ["Salary"], spendingTypes: [] };
const zeros = (): number[] => Array(12).fill(0);
const novemberAt = (spending: number): BudgetYear =>
  ({
    spending: zeros().map((v, i) => (i === 10 ? spending : v)),
    billsSubs: zeros(),
    revisions: { "11": [{ at: "2026-11-01T04:00:00.000Z", what: "tracks", spending, billsSubs: 0, wasSpending: 0, wasBillsSubs: 0, when: "open" }] },
  }) as never;

// The owner's own example: November's budget set at PHP 5,000.00 on the 1st, then PHP 10,000.00 earned.
const before = [
  row({ date: "2026-10-31", type: "Revenue", category: "Revenue", item: "Salary", fromWallet: "", toWallet: "Cash", amount: 600000, total: 600000 }),
  row({ date: "2026-11-03", amount: 100000, total: 100000 }),
];
const salary = row({ date: "2026-11-05", type: "Revenue", category: "Revenue", item: "Salary", fromWallet: "", toWallet: "Maya", amount: 1000000, total: 1000000 });
const of = (rows: Transaction[], safe: number, budget = 500000) =>
  incomeBudget({ transactions: rows, reference: reference as never, plan: novemberAt(budget), year: 2026, month: 11, safe, spent: 100000 })!;

// Owner, 27 October 2026: "I received an interest in my bank and now it's saying to add to the budget".
describe("where the money landed", () => {
  it("counts only money into a spending wallet; interest into savings is savings growing", () => {
    const interest = row({ date: "2026-11-06", type: "Revenue", category: "Revenue", item: "Bank interest", fromWallet: "", toWallet: "Savings", amount: 150, total: 150 });
    const ib = of([...before, salary, interest], 1500000);
    expect(ib.cameIn).toBe(1000000);
    expect(ib.intoSavings).toBe(150);
    expect(ib.savingsSources[0]).toMatchObject({ name: "Bank interest", amount: 150 });
    const onlyInterest = of([...before, interest], 1500000);
    expect(onlyInterest.cameIn).toBe(0);
    expect(incomeBudgetWords(onlyInterest, "November").join(" ")).toMatch(/Went straight into savings .*not money to spend and not for the budget: ₱1\.50 \(Bank interest ₱1\.50\)/);
  });
});

describe("plans counted in safe to spend (owner, 27 October 2026)", () => {
  it("stay in the most the budget can be: counting a plan or not moves safe to spend only", () => {
    const counted = incomeBudget({ transactions: before, reference: reference as never, plan: novemberAt(500000), year: 2026, month: 11, safe: 200000, spendable: 1000000, plans: 800000, spent: 100000 })!;
    const notCounted = incomeBudget({ transactions: before, reference: reference as never, plan: novemberAt(500000), year: 2026, month: 11, safe: 1000000, spendable: 1000000, plans: 0, spent: 100000 })!;
    expect(counted.most).toBe(1100000);
    expect(notCounted.most).toBe(1100000);
    expect(counted.safe).toBe(200000);
    expect(counted.plans).toBe(800000);
    expect(incomeBudgetWords(counted, "November").join(" ")).toMatch(/safe to spend ₱2,000\.00, after ₱8,000\.00 set aside for plans\. The most the spending budget can be with the money held now: ₱11,000\.00 \([^)]*₱8,000\.00 set aside for plans and ₱2,000\.00 safe to spend\)/);
  });
});

describe("the budget moved by the money that came in (owner, 12 October 2026)", () => {
  it("counts only income since the budget was set, and the most the money can keep", () => {
    const ib = of([...before, salary], 1500000);
    expect(ib.cameIn).toBe(1000000);
    expect(ib.sources[0]).toMatchObject({ name: "Salary", amount: 1000000 });
    // Spent PHP 1,000.00 and PHP 15,000.00 is safe: the spending budget can be PHP 16,000.00 at most.
    expect(ib.most).toBe(1600000);
    expect(ib.room).toBe(1100000);
    expect(ib.over).toBe(0);
  });

  it("splits it into spending and savings without counting a peso twice", () => {
    const ib = of([...before, salary], 1500000);
    const fine = checkSplit(ib, { toSpending: 600000, toBills: 0, keepAside: 400000 });
    expect(fine.ok).toBe(true);
    expect(fine.value.spending).toBe(1100000);
    expect(fine.notes.join(" ")).toContain("Move the ₱4,000.00 into a savings account");
    expect(fine.reason).toBe("From income: ₱10,000.00 came in, ₱6,000.00 to spending, ₱4,000.00 kept for savings");

    // The broken budget the owner feared: all of it to spending and some to savings as well.
    const twice = checkSplit(ib, { toSpending: 1000000, toBills: 0, keepAside: 400000 });
    expect(twice.ok).toBe(false);
    expect(twice.errors.join(" ")).toContain("but ₱10,000.00 came in");
    expect(twice.errors.join(" ")).toContain("count the ₱4,000.00 kept for savings twice");
  });

  it("knows savings already moved, and the budget follows the money", () => {
    const moved = row({ date: "2026-11-06", type: "Transfer", category: "Transfer", fromWallet: "Maya", toWallet: "Savings", amount: 400000, total: 400000 });
    // The wallets dropped by PHP 4,000.00, so safe to spend did too.
    const ib = of([...before, salary, moved], 1100000);
    expect(ib.toSavings).toBe(400000);
    expect(ib.most).toBe(1200000);
    expect(checkSplit(ib, { toSpending: 600000, toBills: 0, keepAside: 0 }).ok).toBe(true);
    expect(checkSplit(ib, { toSpending: 800000, toBills: 0, keepAside: 0 }).ok).toBe(false);
  });

  it("never splits more than came in, or nothing at all", () => {
    const ib = of([...before, salary], 1500000);
    expect(checkSplit(ib, { toSpending: 0, toBills: 0, keepAside: 0 }).ok).toBe(false);
    expect(checkSplit(ib, { toSpending: 500000, toBills: 600000, keepAside: 0 }).ok).toBe(false);
    expect(checkSplit(ib, { toSpending: -1, toBills: 0, keepAside: 0 }).ok).toBe(false);
    const bills = checkSplit(ib, { toSpending: 0, toBills: 200000, keepAside: 0 });
    expect(bills.ok).toBe(true);
    expect(bills.value.billsSubs).toBe(200000);
    expect(bills.notes.join(" ")).toContain("₱8,000.00 stays free");
  });

  it("says when a budget already promises more than the money, income or not", () => {
    const ib = of(before, 400000, 2000000);
    expect(ib.cameIn).toBe(0);
    expect(ib.over).toBe(2000000 - 500000);
    expect(incomeBudgetWords(ib, "November").join(" ")).toContain("Lower it to ₱5,000.00");
  });

  it("leaves out income from before the budget was set, borrowing, and moves between own accounts", () => {
    const earlier = row({ date: "2026-10-28", type: "Revenue", category: "Revenue", item: "Salary", fromWallet: "", toWallet: "Cash", amount: 50000, total: 50000 });
    const borrowed = row({ date: "2026-11-07", type: "Debt", debtId: "card", debtEffect: "draw", category: "", item: "", fromWallet: "", toWallet: "Maya", amount: 300000, total: 300000 } as never);
    const own = row({ date: "2026-11-08", type: "Transfer", category: "Transfer", fromWallet: "Savings", toWallet: "Cash", amount: 100000, total: 100000 });
    const opening = row({ date: "2026-11-01", type: "Revenue", category: "Opening", fromWallet: "", toWallet: "Cash", amount: 90000, total: 90000 });
    const ib = of([earlier, borrowed, own, opening, salary], 1500000);
    expect(ib.cameIn).toBe(1000000);
    expect(ib.toSavings).toBe(0);
  });

  it("counts the whole month when no budget was saved for it", () => {
    const ib = incomeBudget({ transactions: [...before, salary], reference: reference as never, plan: undefined, year: 2026, month: 11, safe: 1500000, spent: 100000 })!;
    expect(ib.setOn).toBeNull();
    expect(ib.cameIn).toBe(1000000);
    expect(ib.budget).toBe(0);
  });
});

describe("asked in chat", () => {
  it("knows a budget question about income from other budget talk", async () => {
    const { asksIncomeBudget } = await import("./incomeBudget");
    for (const q of ["I got 10k, adjust my budget", "split my income into my budget", "is my budget still right after this income?", "I earned 10000 how much should I add to my budget", "income based budget please"]) expect([q, asksIncomeBudget(q)]).toEqual([q, true]);
    for (const q of ["set my budget to 5000", "how many times did I change my budget", "I got 500 from Maya", "what is my income this month"]) expect([q, asksIncomeBudget(q)]).toEqual([q, false]);
  });
});

describe("the budget from income (owner, 13 October 2026)", () => {
  it("is what the income leaves after savings and bills, held to the money for a running month", async () => {
    const { budgetFromIncome } = await import("./incomeBudget");
    expect(budgetFromIncome({ income: 1000000, keep: 200000, bills: 170000, most: null })).toMatchObject({ ok: true, spending: 630000, capped: false });
    const held = budgetFromIncome({ income: 1000000, keep: 200000, bills: 170000, most: 500000 });
    expect(held).toMatchObject({ ok: true, spending: 500000, capped: true, uncapped: 630000 });
    expect(held.reason).toContain("spending held to ₱5,000.00");
    expect(budgetFromIncome({ income: 100000, keep: 90000, bills: 20000, most: null }).ok).toBe(false);
    expect(budgetFromIncome({ income: 0, keep: 0, bills: 0, most: null }).ok).toBe(false);
  });

  it("reads the income and the savings out of a sentence", async () => {
    const { readIncomePlan } = await import("./incomeBudget");
    expect(readIncomePlan("base my budget on my 10k income, save 20%")).toEqual({ income: 1000000, keep: { percent: 20 } });
    expect(readIncomePlan("set my budget from my salary of 15000, keep 3000 for savings")).toEqual({ income: 1500000, keep: { amount: 300000 } });
    expect(readIncomePlan("make my november budget income based")).toEqual({ income: null, keep: null });
    // Every way it was said on 28 December 2026.
    for (const t of ["redo my budget base on my income etc", "fix my budget based on what i earn", "make my budget match my income", "recompute my budget using how much I make", "change my budget to fit my income and bills"])
      expect(readIncomePlan(t), t).toEqual({ income: null, keep: null });
    expect(readIncomePlan("base my budget next month on my income, save 10%")).toEqual({ income: null, keep: { percent: 10 } });
    for (const t of ["does my budget match my income", "is my budget based on my income", "what I earn is not in the budget?"]) expect(readIncomePlan(t), t).toBeNull();
    expect(readIncomePlan("plan my budget from income 12,500 and 3k to savings")).toEqual({ income: 1250000, keep: { amount: 300000 } });
    expect(readIncomePlan("set my budget to 5000")).toBeNull();
    expect(readIncomePlan("is my budget still right after this income?")).toBeNull();
  });

  it("knows income saved before the budget change on the same day was already counted", async () => {
    const { incomeSinceSet } = await import("./incomeBudget");
    const plan = { spending: zeros(), billsSubs: zeros(), revisions: { "10": [{ at: "2026-10-12T00:25:21.602Z", what: "tracks", spending: 2600000, billsSubs: 170000, wasSpending: 1500000, wasBillsSubs: 170000, when: "open" }] } } as never;
    const savedBefore = row({ id: "t-1791764228613", date: "2026-10-12", type: "Revenue", category: "Revenue", fromWallet: "", toWallet: "Maya", amount: 140000, total: 140000 });
    const savedAfter = row({ id: "t-1791800000000", date: "2026-10-12", type: "Revenue", category: "Revenue", fromWallet: "", toWallet: "Maya", amount: 50000, total: 50000 });
    const nextDay = row({ date: "2026-10-13", type: "Revenue", category: "Revenue", fromWallet: "", toWallet: "Maya", amount: 1000000, total: 1000000 });
    expect(incomeSinceSet([savedBefore, savedAfter, nextDay], plan, 2026, 10).amount).toBe(1050000);
  });
});

describe("budget moves said in chat (owner, 13 October 2026)", () => {
  it("reads lowering to the money and adding the income", async () => {
    const { readBudgetMove } = await import("./incomeBudget");
    for (const q of ["lower my budget to what my money can keep", "fit my budget to my money", "make my budget fit", "lower the budget to the safe amount", "adjust my budget to my balance"]) expect([q, readBudgetMove(q)]).toEqual([q, { kind: "fit" }]);
    expect(readBudgetMove("lower it", true)).toEqual({ kind: "fit" });
    expect(readBudgetMove("lower it", false)).toBeNull();
    expect(readBudgetMove("add the money that came in to my budget, keep 2000 for savings")).toEqual({ kind: "addIncome", keep: { amount: 200000 }, toBills: false });
    expect(readBudgetMove("put my salary into the budget and save 20%")).toEqual({ kind: "addIncome", keep: { percent: 20 }, toBills: false });
    for (const q of ["set my budget to 5000", "how much is my budget?", "lower my food limit to 2000"]) expect([q, readBudgetMove(q)]).toEqual([q, null]);
  });
});

// The owner's data, 1 November 2026: nothing had come in yet, and the chat said to lower the budget to PHP 0.00.
describe("income still to come at the start of a month", () => {
  const pay = (date: string, amount: number, wallet = "Cash") => row({ date, type: "Revenue", category: "Revenue", item: "Salary", fromWallet: "", toWallet: wallet, amount, total: amount });
  const history = [pay("2026-08-05", 800000), pay("2026-09-05", 1000000), pay("2026-10-05", 900000), pay("2026-10-20", 5000, "Savings")];

  it("is what a usual month brings into the spending wallets, less what came so far", () => {
    expect(incomeToCome(history, ["Cash", "Maya"], 2026, 11, "2026-11-01")).toEqual({ usual: 900000, soFar: 0, toCome: 900000 });
    expect(incomeToCome([...history, pay("2026-11-05", 1000000)], ["Cash", "Maya"], 2026, 11, "2026-11-06")).toEqual({ usual: 900000, soFar: 1000000, toCome: 0 });
  });

  it("does not tell them to lower the budget when the usual income covers it, and still names the floor", () => {
    const words = overWords(300000, 0, { usual: 900000, soFar: 0, toCome: 900000 });
    expect(words).toContain("if the rest comes as usual, the budget holds, so there is no need to lower it yet");
    expect(words).toContain("If it will not come, nothing you hold is free to spend this month.");
    expect(words).not.toContain("₱0.00.");
  });

  it("says how short it still is when even the usual income would not cover it", () => {
    expect(overWords(1200000, 100000, { usual: 900000, soFar: 0, toCome: 900000 })).toContain("it is ₱3,000.00 short: lower it to about ₱10,000.00, or to ₱1,000.00 going by the money held now");
    expect(overWords(300000, 100000, null)).toBe("The spending budget is already ₱3,000.00 more than your money can cover. Lower it to ₱1,000.00 to make it workable.");
    // A budget of nothing is never offered: it waits for money (1 January 2027, read ahead).
    expect(overWords(300000, 0, null)).not.toContain("Lower it");
    expect(overWords(1200000, 0, { usual: 900000, soFar: 0, toCome: 900000 })).toContain("lower it to about ₱9,000.00. Nothing you hold now is free to spend yet.");
  });
});
