import { describe, expect, it } from "vitest";

import { budgetBreakdownWords, readBudgetBreakdown } from "./budgetBreakdown";
import { formatMoney } from "./money";
import { monthBrief } from "./monthPlan";
import { DEBTS, LISTS, ROWS, TODAY } from "./smallLedger.testkit";
import type { Budgets } from "./types";

/** 24 December 2026: "Show me my budget this month and where all it goes" was answered with half of the budget and no chart. */
const at = (n: number): number[] => Array.from({ length: 12 }, (_, i) => (i === 7 ? n : 0));
const BUDGETS = { "2026": { spending: at(100_000), billsSubs: at(20_000) } } as unknown as Budgets;
const brief = monthBrief({ transactions: ROWS, reference: LISTS, budgets: BUDGETS, debts: DEBTS, year: 2026, month: 8, asOf: TODAY });

describe("a month's budget laid out", () => {
  it("is the budget and where it goes, for the month named or this one", () => {
    expect(readBudgetBreakdown("Show me my budget this month and where all it goes and the breakdown", TODAY)).toEqual({ year: 2026, month: 8 });
    expect(readBudgetBreakdown("show me my budget breakdown for july", TODAY)).toEqual({ year: 2026, month: 7 });
    expect(readBudgetBreakdown("where does my budget go this month", TODAY)).toEqual({ year: 2026, month: 8 });
    for (const q of ["set my budget to 5000", "how much is my budget", "break down my food this month", "food 120 cash"]) expect(readBudgetBreakdown(q, TODAY, ["Food"]), q).toBeNull();
  });

  it("shows both halves, what is left, and every kind when no chart stands beside it", () => {
    const words = budgetBreakdownWords(brief, TODAY, formatMoney);
    // Spending 730.00 of 1,000.00, bills 160.00 of 200.00.
    expect(words).toContain(`| Spending | ${formatMoney(100_000)} | ${formatMoney(73_000)} | ${formatMoney(27_000)} |`);
    expect(words).toContain(`| Bills and subscriptions | ${formatMoney(20_000)} | ${formatMoney(16_000)} | ${formatMoney(4_000)} |`);
    for (const [name, sum] of [["Repairs", 61_000], ["Water", 16_000], ["Food", 12_000]] as const) expect(words).toContain(`| ${name} | ${formatMoney(sum)} |`);
    const drawn = budgetBreakdownWords(brief, TODAY, formatMoney, true);
    expect(drawn).not.toContain(`| Repairs | ${formatMoney(61_000)} |`);
  });

  it("past the budget, what is left is a figure below zero, so its column stays a column of figures", () => {
    const tight = monthBrief({ transactions: ROWS, reference: LISTS, budgets: { "2026": { spending: at(70_000), billsSubs: at(20_000) } } as unknown as Budgets, debts: DEBTS, year: 2026, month: 8, asOf: TODAY });
    expect(budgetBreakdownWords(tight, TODAY, formatMoney)).toContain(`| Spending | ${formatMoney(70_000)} | ${formatMoney(73_000)} | ${formatMoney(-3_000)} |`);
  });

  it("never calls a real amount 0%", () => {
    const small = monthBrief({ transactions: [...ROWS, { ...ROWS.find((t) => t.item === "Food" && t.date.startsWith("2026-08"))!, id: "tiny", recordNumber: 900, item: "Pets", amount: 100, total: 100 }], reference: LISTS, budgets: BUDGETS, debts: DEBTS, year: 2026, month: 8, asOf: TODAY });
    expect(budgetBreakdownWords(small, TODAY, formatMoney)).toContain(`| Pets | ${formatMoney(100)} | under 1% |`);
  });
});
