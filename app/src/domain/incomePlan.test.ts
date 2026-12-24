import { describe, expect, it } from "vitest";
import { incomePlanChart, incomePlanWords, readBudgetPay, readIncomeSplit, usualSplit } from "./incomePlan";

describe("a month laid out from a pay to come", () => {
  it("reads a list written as a message", () => {
    const p = readIncomeSplit("If my salary is 30k a month:\n5k groceries\n4k bills\n6k to set aside\nand I want a laptop around 45k");
    expect(p?.income).toBe(3_000_000);
    expect(p?.parts.map((x) => x.amount)).toEqual([500_000, 400_000, 600_000]);
    expect(p?.goals).toEqual([{ label: "Laptop", amount: 4_500_000 }]);
  });

  it("reads a budget request with labels first, and what is to be reached as goals", () => {
    const p = readIncomeSplit(
      [
        "Create a budget for me from the details below.",
        "Monthly salary: ₱30,000",
        "- Household contribution: ₱6,000/month for groceries and electricity.",
        "- Bills and subscriptions: ₱3,000/month.",
        "- Free spending: Ideally ₱2,000/month.",
        "- Bike repair fund: ₱24,000 target.",
        "- iPad fund: around ₱40,000",
      ].join("\n"),
    );
    expect(p).toEqual({
      income: 3_000_000,
      parts: [
        { label: "Household contribution", amount: 600_000 },
        { label: "Bills and subscriptions", amount: 300_000 },
        { label: "Free spending", amount: 200_000 },
      ],
      goals: [
        { label: "Bike repair fund", amount: 2_400_000 },
        { label: "iPad fund", amount: 4_000_000 },
      ],
    });
  });

  it("a table pasted from elsewhere is the plan, and the prose around it is not", () => {
    const text = [
      "Worked for 20s",
      "With a ₱30,000 monthly salary you can support your household and still save.",
      "| Allocation | Amount |",
      "| --- | ---: |",
      "| Household | ₱6,000 |",
      "| **Emergency fund** | **₱9,000** |",
      "| Free spending | ₱5,000 |",
      "| TOTAL | ₱30,000 |",
      "Suppose your camera costs ₱50,000 and you save ₱9,000 for 6 months.",
    ].join("\n");
    expect(readIncomeSplit(text)).toEqual({
      income: 3_000_000,
      parts: [
        { label: "Household", amount: 600_000 },
        { label: "Emergency fund", amount: 900_000 },
        { label: "Free spending", amount: 500_000 },
      ],
      goals: [],
    });
  });

  it("is nothing without a pay to split", () => {
    expect(readIncomeSplit("5k groceries, 3k bills")).toBeNull();
    expect(readIncomeSplit("I spent 2,500 on groceries this month")).toBeNull();
  });
});

/** 24 December 2026: "help me budget a 50k monthly" was answered with one month's allocation, and the split was the model's own. */
describe("a pay to budget, with no parts listed", () => {
  const advice = { items: [{ name: "Food", amount: 300_000 }, { name: "Transport", amount: 100_000 }, { name: "Pets", amount: 50_000 }], wants: ["Pets"], fees: 2_000, interest: 0, billsSubs: 150_000 } as unknown as Parameters<typeof usualSplit>[1];
  it("is read from the pay alone, never from a budget being set or a list of parts", () => {
    expect(readBudgetPay("Can you help me budget a 50k monthly? Show me breakdowns and allocations etc")).toBe(5_000_000);
    expect(readBudgetPay("how do i budget 30k a month")).toBe(3_000_000);
    for (const q of ["set my budget to 50k", "I got paid 50k", "how much is my budget", "budget 50k monthly:\n8k groceries\n5k bills"]) expect(readBudgetPay(q), q).toBeNull();
  });

  it("starts from their usual month, sets a fifth aside first, and never gives out more than the pay", () => {
    const plan = usualSplit(5_000_000, advice);
    expect(plan.parts.map((p) => [p.label, p.amount])).toEqual([["Set aside first", 1_000_000], ["Food", 300_000], ["Transport", 100_000], ["Pets", 50_000], ["Bills and subscriptions", 150_000], ["Fees and interest", 2_000]]);
    const chart = incomePlanChart(plan)!;
    expect(chart.rows.reduce((v, r) => v + r.value, 0)).toBe(5_000_000);
    const tight = usualSplit(650_000, advice);
    expect(tight.parts.reduce((v, p) => v + p.amount, 0)).toBeLessThanOrEqual(650_000);
    expect(tight.parts[0]).toEqual({ label: "Set aside first", amount: 40_000 });
  });

  it("asked for in detail, says each part by the week and what to do on payday", () => {
    const plan = usualSplit(5_000_000, advice);
    expect(incomePlanWords(plan)).not.toContain("On payday");
    const fuller = incomePlanWords(plan, null, undefined, true);
    expect(fuller).toContain("| Part | A month | A week | Share |");
    expect(fuller).toContain("1. Move ₱10,000.00 to savings first, before anything is spent.");
    expect(fuller).toContain("3. Live on ₱4,520.00 for everything else: about ₱150.66 a day.");
  });
});
