import { describe, expect, it } from "vitest";

import type { BudgetAdvice } from "./budgetAdvice";
import type { IncomeBudget } from "./incomeBudget";
import { formatMoney } from "./money";
import { budgetWhyWords, readRunningBudget, runningBudget, runningBudgetWords, runningSplitWords } from "./runningBudget";
import type { Transaction } from "./types";

/** "Run a revised budget this December and explain why raise" (owner, 22 December 2026). Every figure here is invented. */

const TODAY = "2026-08-22";
let n = 0;
const row = (date: string, item: string, amount: number): Transaction =>
  ({ id: `t${++n}`, recordNumber: n, date, type: "Spending", category: "Spending", item, description: "", amount, fee: 0, total: amount, fromWallet: "Cash", toWallet: "", status: "Paid", remarks: "", notes: "" }) as unknown as Transaction;
const ROWS = [row("2026-08-03", "Food", 200_000), row("2026-08-09", "Repairs", 250_000), row("2026-08-15", "Pets", 50_000), row("2026-07-15", "Food", 900_000)];
const advice = { spending: 930_000, billsSubs: 100_000, items: [{ name: "Food", amount: 600_000, months: 6 }, { name: "Repairs", amount: 80_000, months: 6 }, { name: "Pets", amount: 250_000, months: 6 }] } as unknown as BudgetAdvice;
/** Spent 5,000.00; the usual pace takes 3,000.00 over the 10 days left. */
const at = (budget: number, payable: number, more: Partial<IncomeBudget> = {}) =>
  runningBudget({
    ib: { year: 2026, month: 8, budget, billsBudget: 100_000, spent: 500_000, safe: payable, plans: 0, most: 500_000 + payable, over: Math.max(0, budget - 500_000 - payable), room: 0, cameIn: 0, sources: [], intoSavings: 0, savingsSources: [], toSavings: 0, setOn: null, ...more },
    advice,
    transactions: ROWS,
    wallets: payable + 70_000,
    asOf: TODAY,
    bills: { paid: 30_000, toPay: 70_000 },
  });

describe("whether a message asks for the running budget to be looked at again", () => {
  const kinds = ["Food", "Repairs"];
  it("is known however it is said", () => {
    for (const t of ["run a revised budget this August and explain why raise", "should I raise my budget this month?", "rework my budget", "do I need to increase my budget", "revise the budget for this month", "suggest a budget for this month"])
      expect(readRunningBudget(t, TODAY, kinds), t).not.toBeNull();
    expect(readRunningBudget("should I raise my budget?", TODAY)?.question).toBe(true);
    expect(readRunningBudget("rework my budget", TODAY)?.question).toBe(false);
  });
  it("is not a figure, a kind, another month, or what was done before", () => {
    for (const t of ["raise my budget by 500", "should I raise my food budget?", "suggest a budget for next month", "revise my september budget", "why did I raise my budget?", "how many times did I adjust my budget", "what is my budget", "suggest a budget", "cut my allocations and budget"])
      expect(readRunningBudget(t, TODAY, kinds), t).toBeNull();
  });
  it("leaves the first days of a month to a usual month's plan", () => {
    expect(readRunningBudget("suggest a budget for this month", "2026-08-03")).toBeNull();
    expect(readRunningBudget("should I raise my budget?", "2026-08-03")).not.toBeNull();
  });
});

describe("the verdict", () => {
  it("is never a raise on money that is spoken for", () => {
    const r = at(520_000, 10_000, { toCome: { usual: 900_000, soFar: 400_000, toCome: 500_000 } });
    expect(r).toMatchObject({ verdict: "keep", spending: 520_000, rest: 300_000, free: 10_000, spokenFor: 70_000 });
    const words = runningBudgetWords(r, formatMoney);
    expect(words).toContain("**Do not raise it. Keep August's spending budget at ₱5,200.00.** Your wallets have only ₱100.00 for it until money comes in.");
    expect(words).toContain("A raise changes the budget, not the money. At your usual month's ₱9,300.00 it would say ₱4,300.00 is left to spend, and ₱100.00 is there.");
    expect(words).toContain("- Repairs: ₱2,500.00, usually ₱800.00");
    expect(words).toContain("A usual month still brings about ₱5,000.00 after what has come in. It is not counted here.");
  });

  it("is never raised to what is already spent with nothing free", () => {
    expect(at(400_000, 0).verdict).not.toBe("raise");
    expect(at(400_000, 4_000).verdict).not.toBe("raise");
  });

  it("raises only as far as the days left need and the money goes", () => {
    expect(at(520_000, 900_000)).toMatchObject({ verdict: "raise", spending: 800_000 });
    const tight = at(520_000, 200_000);
    expect(tight).toMatchObject({ verdict: "raise", spending: 700_000 });
    expect(runningBudgetWords(tight, formatMoney)).toContain("The money for it is in your wallets, and that is as far as it goes.");
  });

  it("keeps a budget that covers the days left", () => {
    const r = at(900_000, 900_000);
    expect(r.verdict).toBe("keep");
    expect(runningBudgetWords(r, formatMoney)).toContain("**Keep August's spending budget at ₱9,000.00.** What is left of it covers the 10 days left.");
  });

  it("lowers one that promises more than the money, even with what usually still comes", () => {
    const r = at(900_000, 100_000, { toCome: { usual: 0, soFar: 0, toCome: 50_000 } });
    expect(r).toMatchObject({ verdict: "lower", spending: 600_000 });
    expect(runningBudgetWords(r, formatMoney)).toContain("**Do not raise it: lower August's spending budget to ₱6,000.00, down ₱3,000.00.**");
  });

  it("asks for more on bills only when they need it", () => {
    expect(at(900_000, 900_000).billsSubs).toBe(100_000);
    expect(at(900_000, 900_000, { billsBudget: 60_000 }).billsSubs).toBe(100_000);
  });
});

describe("the same budget kind by kind", () => {
  it("shares the days left as a usual month does, and never more than there is", () => {
    const r = at(520_000, 200_000);
    expect(r.split.reduce((v, x) => v + x.next, 0)).toBeLessThanOrEqual(200_000);
    expect(r.split.reduce((v, x) => v + x.spent, 0)).toBe(500_000);
    expect(runningSplitWords(r, formatMoney)).toContain("| Kind | Spent | For the days left |");
  });
  it("does not share out next to nothing", () => {
    expect(runningSplitWords(at(520_000, 10_000), formatMoney)).toContain("₱100.00 is too little to share out. Keep it for what cannot wait.");
  });
});

describe("why it is that low", () => {
  it("names the kinds past a usual month and the biggest entries", () => {
    const words = budgetWhyWords(at(520_000, 10_000), ROWS, formatMoney);
    expect(words).toContain("**₱5,000.00 of the ₱5,200.00 for spending is used**, so ₱200.00 is left for the 10 days.");
    expect(words).toContain("- Repairs: ₱2,500.00, usually ₱800.00");
    expect(words).toContain("Repairs, ₱2,500.00 on August 9, 2026");
  });
  it("says it when nothing is spent, and when it is passed", () => {
    expect(budgetWhyWords(at(520_000, 10_000, { spent: 0 }), [], formatMoney)).toContain("Nothing is spent in August yet");
    expect(budgetWhyWords(at(400_000, 10_000), ROWS, formatMoney)).toContain("**₱1,000.00 past the ₱4,000.00 for spending**");
    // No budget is not a budget of nothing: it said "₱800.00 past the ₱0.00 for spending".
    expect(budgetWhyWords(at(0, 10_000), ROWS, formatMoney)).toContain("**No spending budget is set for August**");
  });
});
