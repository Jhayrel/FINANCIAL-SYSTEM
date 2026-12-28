/** "How much is my short fall?" (28 December 2026). Invented figures. */
import { describe, expect, it } from "vitest";

import type { SafeToSpend } from "./monthPlan";
import { readShortfall, shortfallAnswer } from "./shortfallAsk";

describe("asking for the shortfall", () => {
  it.each([
    ["How much is my short fall?", "all"],
    ["what is my shortfall until january", "all"],
    ["how short am i", "all"],
    ["am i short this month", "month"],
    ["what's my budget shortfall", "budget"],
    ["magkano kulang ko", "all"],
    ["am I short for the bills", "all"],
  ])("%s", (said, of) => expect(readShortfall(said)).toEqual({ of }));
  it.each(["give me a short answer", "keep it short", "am i short for the camping trip", "what was my shortfall last month", "why am i short", "am i short of 500 for shoes", "short for water 50", "if i buy it am i short"])("not %s", (said) => expect(readShortfall(said)).toBeNull());
});

const safe = (over: Partial<SafeToSpend>): SafeToSpend =>
  ({ wallets: 200_000, free: -300_000, reservedAhead: 450_000, lastsUntil: "2027-01-26", ahead: [{ kind: "debt", name: "Pay Later", amount: 300_000, dueOn: "2027-01-06" }, { kind: "bill", name: "Water", amount: 150_000, dueOn: "2027-01-10" }], ...over }) as SafeToSpend;

describe("the shortfall, said", () => {
  const budget = { spent: 1_200_000, budget: 1_000_000 };
  it("opens with the wallets against what is due, and says the budget apart", () => {
    const said = shortfallAnswer({ of: "all" }, { safe: safe({}), budget, asOf: "2026-12-28" });
    expect(said).toMatch(/^\*\*Your wallets are ₱3,000\.00 short\*\* of everything due by January 26\./);
    expect(said).toContain("In your wallets: ₱2,000.00");
    expect(said).toContain("Still kept for December: ₱500.00");
    expect(said).toContain("| Pay Later | January 6, 2027 | ₱3,000.00 |");
    expect(said).toContain("December itself is covered, with ₱1,500.00 free");
    expect(said).toContain("Spending is ₱2,000.00 past December's budget");
    expect(said).not.toContain("5,000.00");
  });
  it("says there is none when the wallets cover it", () => {
    expect(shortfallAnswer({ of: "all" }, { safe: safe({ free: 10_000, reservedAhead: 0, ahead: [] }), budget: null, asOf: "2026-12-28" })).toMatch(/^\*\*You are not short\.\*\* Your wallets cover everything due this month, with ₱100\.00 over\./);
  });
  it("keeps to this month, or to the budget, when they said so", () => {
    expect(shortfallAnswer({ of: "month" }, { safe: safe({}), budget, asOf: "2026-12-28" })).toMatch(/^\*\*You are not short this month\.\*\* .*short, by \*\*₱3,000\.00\*\*/);
    expect(shortfallAnswer({ of: "budget" }, { safe: safe({}), budget, asOf: "2026-12-28" })).toMatch(/^\*\*December's budget is ₱2,000\.00 short\.\*\*[\s\S]*different gap: ₱3,000\.00/);
  });
});
