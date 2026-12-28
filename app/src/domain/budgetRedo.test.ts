import { describe, expect, it } from "vitest";

import type { BudgetAdvice } from "./budgetAdvice";
import { fromIncomeWords, nothingToPlanWith, overAlreadyWords } from "./budgetRedo";
import { formatMoney } from "./money";
import type { RunningBudget } from "./runningBudget";

/** "Redo my budget based on my income" with the month's money gone (28 December 2026). Every figure here is invented. */

const running = { year: 2026, month: 8, was: { spending: 800_000, billsSubs: 100_000 }, spent: 950_000, wallets: 40_000, spokenFor: 40_000, free: 0 } as unknown as RunningBudget;
const advice = {
  year: 2026,
  month: 9,
  name: "September 2026",
  read: ["2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08"],
  items: [],
  sometimes: [],
  spending: 1_200_000,
  billsSubs: 150_000,
  total: 1_350_000,
  typicalIncome: 1_500_000,
  debtDue: 250_000,
  planned: [{ name: "Camping", amount: 300_000, months: 0 }],
  oneOffs: [],
  fit: { income: 1_500_000, keep: 0, spending: 1_100_000, fits: false, short: 0, cuts: [{ name: "Drinks", from: 200_000, to: 100_000 }] },
} as unknown as BudgetAdvice;

const amounts = (text: string): number[] => [...text.matchAll(/^\| (?!Kind|Worked|---|Drinks)[^|]+\| (\u2212?)₱([\d,.]+) \|$/gm)].map((m) => (m[1] ? -1 : 1) * Math.round(Number(m[2]!.replace(/,/g, "")) * 100));

describe("a budget worked from income", () => {
  it("leaves a month with no money left as it is, and says why", () => {
    expect(nothingToPlanWith(running)).toBe(true);
    expect(nothingToPlanWith({ ...running, free: 200_000 })).toBe(false);
    expect(overAlreadyWords(running, formatMoney)).toBe(
      "August stays at ₱8,000.00: ₱9,500.00 is spent, ₱1,500.00 past it, and the ₱400.00 in your wallets is all for bills and debt still to pay. Raising it to what is already spent would add no money and only hide that it went over.",
    );
  });

  it("shows a table that adds up to nothing left out", () => {
    const words = fromIncomeWords({ advice, said: false, running, money: formatMoney });
    expect(words.startsWith("**September 2026, from your income: ₱11,000.00 for spending and ₱1,500.00 for bills and subscriptions.**")).toBe(true);
    const [income, debt, bills, spending, left] = amounts(words);
    expect(income! + debt! + bills! + spending!).toBe(left);
    expect(words).toContain("Of the spending, ₱3,000.00 is for Camping, already planned. That leaves ₱8,000.00 for day to day, about ₱266.00 a day.");
    expect(words).toContain("| Drinks | ₱2,000.00 | ₱1,000.00 |");
    expect(words).toContain("not a promise");
  });

  it("says the income was theirs when they said it, and never calls it a usual month", () => {
    const words = fromIncomeWords({ advice, said: true, money: formatMoney });
    expect(words).toContain("| Income you said | ₱15,000.00 |");
    expect(words).not.toContain("not a promise");
    expect(words).not.toContain("August stays");
  });
});
