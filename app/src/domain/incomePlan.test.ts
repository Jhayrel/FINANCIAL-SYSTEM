import { describe, expect, it } from "vitest";
import { readIncomeSplit } from "./incomePlan";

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
