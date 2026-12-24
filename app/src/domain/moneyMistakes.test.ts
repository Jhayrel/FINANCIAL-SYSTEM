import { describe, expect, it } from "vitest";

import { formatMoney } from "./money";
import { mistakesChartAsk, mistakesIn, mistakesWords, readMistakesAsk } from "./moneyMistakes";
import { DEBTS, ROWS, TODAY } from "./smallLedger.testkit";
import type { Budgets } from "./types";

/** 24 December 2026: "Show me all bad things that happened this year, all bad financial decisions" drew needs against wants and named none of them. */
const YEAR = { from: "2026-01-01", to: TODAY, name: "2026" };
const months = (june: number, july: number, august: number): number[] => [0, 0, 0, 0, 0, june, july, august, 0, 0, 0, 0];
const BUDGETS = { "2026": { spending: months(20_000, 50_000, 100_000), billsSubs: months(100_000, 120_000, 50_000) } } as unknown as Budgets;

describe("what went wrong with the money", () => {
  it("is asked in many ways, for this year when no time is named", () => {
    for (const q of ["Show me all bad things that happened this year, all bad financial decisions", "what mistakes did i make with my money", "what were my worst financial decisions"]) expect(readMistakesAsk(q, TODAY), q).toMatchObject({ from: "2026-01-01", to: TODAY });
    expect(readMistakesAsk("what were my worst money mistakes in july", TODAY)).toMatchObject({ from: "2026-07-01", to: "2026-07-31" });
  });

  it("is not a question about the records, the app, or anything else", () => {
    for (const q of ["are there mistakes in my records", "find mistakes in my entries", "how much did I spend this month", "//what mistakes", "lunch 120 cash"]) expect(readMistakesAsk(q, TODAY), q).toBeNull();
  });

  it("names each month past its budget with the figures, and they add up", () => {
    const m = mistakesIn(YEAR, { transactions: ROWS, budgets: BUDGETS, debts: DEBTS, wants: ["Self Care"] });
    // June 1,299.00 of 1,200.00 and July 2,010.00 of 1,700.00; August 890.00 stayed inside 1,500.00.
    expect(m.over.map((b) => [b.name, b.spent - b.budget])).toEqual([["June 2026", 9_900], ["July 2026", 31_000]]);
    expect(m.overBy).toBe(40_900);
    const words = mistakesWords(m, formatMoney);
    expect(words).toContain(`**2 of 3 months in 2026 with a budget went past it, ${formatMoney(40_900)} over in all.**`);
    expect(words).toContain(`| July 2026 | ${formatMoney(170_000)} | ${formatMoney(201_000)} | ${formatMoney(31_000)} |`);
    expect(mistakesChartAsk(YEAR)).toBe("spending against my budget by month 2026");
  });

  it("one month is said as one month, not as a table of one", () => {
    const m = mistakesIn({ from: "2026-07-01", to: "2026-07-31", name: "July 2026" }, { transactions: ROWS, budgets: BUDGETS, debts: DEBTS, wants: [] });
    const words = mistakesWords(m, formatMoney);
    expect(words).toContain(`**July 2026 went past its budget by ${formatMoney(31_000)}: ${formatMoney(201_000)} spent of ${formatMoney(170_000)}.**`);
    expect(words).not.toContain("| Month |");
  });

  it("says so when nothing stands out, and when no budget was ever set", () => {
    const quiet = mistakesIn({ from: "2026-08-01", to: TODAY, name: "August 2026" }, { transactions: ROWS, budgets: BUDGETS, debts: DEBTS, wants: [] });
    expect(mistakesWords(quiet, formatMoney)).toContain("nothing in the entries in August 2026 stands out as a bad decision");
    expect(mistakesWords(mistakesIn(YEAR, { transactions: ROWS, budgets: {}, debts: DEBTS, wants: [] }), formatMoney)).toContain("No budget was set in 2026");
  });
});

it("reads money wasted as a mistake asked about, never time wasted (24 December 2026)", () => {
  for (const q of ["what's the biggest waste of money I had", "what did I waste money on", "how much did I waste this month", "where am I wasting money"]) expect(readMistakesAsk(q, TODAY), q).not.toBeNull();
  for (const q of ["did I waste my time", "what a waste", "don't waste my time"]) expect(readMistakesAsk(q, TODAY), q).toBeNull();
});
