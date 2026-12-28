import { describe, expect, it } from "vitest";
import { readBudgetTalk, raisedWords, startedWith, startedWords, talkedBudget } from "./budgetTalk";
import type { BudgetRevision, BudgetYear, MonthlyAmounts } from "./types";

const at = "2026-10-15" as const;
const kind = (said: string): string | null => readBudgetTalk(said, at)?.kind ?? null;

describe("the budget talked about", () => {
  it.each([
    ["am I still within the budget I started this month with?", "started"],
    ["did I raise my budget this month, when and by how much?", "raised"],
    ["if I raise my budget does safe to spend go up?", "safeMoves"],
    ["what is the most my budget can be this month?", "most"],
    ["undo my last budget change", "undo"],
    ["make my November budget the same as this month", "asNow"],
    ["set my budget to exactly what I have spent", "asSpent"],
    ["lower my bills budget by 200 and add it to spending", "shift"],
  ])("%s", (said, is) => expect(kind(said)).toBe(is));

  it.each(["food 90 cash", "how much is left of my budget?", "set my food limit to 500", "what did I spend this month?", "undo that"])("leaves the rest: %s", (said) => expect(kind(said)).toBeNull());
});

/** October at 9,000.00 of spending, raised from 7,000.00 on the 10th; bills 1,000.00 all along. */
const october = (n: number): MonthlyAmounts => [0, 0, 0, 0, 0, 0, 0, 0, 0, n, 0, 0] as unknown as MonthlyAmounts;
const raised: BudgetRevision = { at: "2026-10-10T04:00:00.000Z", what: "tracks", spending: 900_000, billsSubs: 100_000, wasSpending: 700_000, wasBillsSubs: 100_000 } as unknown as BudgetRevision;
const budgets = { "2026": { spending: october(900_000), billsSubs: october(100_000), revisions: { "10": [raised] } } as unknown as BudgetYear };

describe("what the budget was, and putting it back", () => {
  it("holds the month to the budget it started with", () => {
    expect(startedWith(budgets, "2026-10")).toMatchObject({ spending: 700_000, billsSubs: 100_000, changed: true });
    expect(startedWords(budgets, "2026-10", 850_000)).toContain("₱8,000.00");
    expect(startedWords(budgets, "2026-10", 850_000)).toContain("₱500.00");
    expect(startedWords({}, "2026-10", 0)).toContain("No budget was ever set");
  });
  it("says when it was raised and by how much", () => {
    expect(raisedWords(budgets, "2026-10")).toContain("₱2,000.00");
  });
  it("makes the card asked for, and never changes anything itself", () => {
    expect(talkedBudget({ kind: "undo" }, budgets, at, 0)).toMatchObject({ ask: { kind: "tracks", month: 10, spending: 700_000, billsSubs: 100_000 } });
    expect(talkedBudget({ kind: "asNow" }, budgets, at, 0)).toMatchObject({ ask: { month: 11, spending: 900_000, billsSubs: 100_000 } });
    expect(talkedBudget({ kind: "asSpent" }, budgets, at, 654_300)).toMatchObject({ ask: { month: 10, spending: 654_300, billsSubs: 100_000 } });
    expect(talkedBudget({ kind: "undo" }, {}, at, 0)).toContain("nothing to undo");
  });
  it("moves no more than a track has", () => {
    const shift = readBudgetTalk("lower my bills budget by 200 and add it to spending", at)!;
    expect(talkedBudget(shift, budgets, at, 0)).toMatchObject({ ask: { spending: 920_000, billsSubs: 80_000 } });
    expect(talkedBudget(readBudgetTalk("lower my bills budget by 2000 and add it to spending", at)!, budgets, at, 0)).toEqual(expect.any(String));
  });
});
