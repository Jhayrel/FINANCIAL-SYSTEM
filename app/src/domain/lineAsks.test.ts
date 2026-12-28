import { describe, expect, it } from "vitest";
import { lineAsks } from "./lineAsks";

const ACCOUNTS = ["Cash", "Gcash", "Bank"];
const lines = (...l: string[]): string[] | null => lineAsks(l.join("\n"), ACCOUNTS);

describe("a list of requests, one to a line", () => {
  it("is sent a line at a time, in order", () => {
    const list = [
      "Set aside 900 for pets this month.",
      "Allocate 40 a day for bus, weekdays only.",
      "How much is left in my pets allocation?",
      "Plan to buy a tent for 2500 next month.",
      "Skip my tent plan.",
      "I already paid for the tent, mark the plan done.",
      "Remove the bus allocation.",
    ];
    expect(lines(...list)).toEqual(list);
  });

  it("takes money told among them as a request of its own", () => {
    const list = ["How much do I owe in total?", "I borrowed 1000 from Pay Later to Cash.", "My friend owes me 300, I paid their lunch.", "Mom paid me back the 1000.", "I am holding 2000 for Ben.", "What is my net worth if I paid all my debts today?"];
    expect(lines(...list)).toEqual(list);
  });

  it("two questions, and numbers or dashes before them", () => {
    expect(lines("1. How much is left?", "2. What is due this week?")).toEqual(["How much is left?", "What is due this week?"]);
    expect(lines("- what did I spend on water?", "- and on pets?", "- which was more?")).toHaveLength(3);
  });

  it("leaves whole what is one message", () => {
    // What a question stands on, told under it.
    expect(lines("Can you help me budget my January", "I dont expect a salary and i only get 4k allowance")).toBeNull();
    expect(lines("Can you help me budget my January?", "I received 4000 from mom", "I paid 500 for water")).toBeNull();
    // A card or a table copied back.
    expect(lines("This is what you gave me", "November 2026", "Now", "New", "Spending", "₱0.00", "₱9,000.00", "Total", "₱9,000.00")).toBeNull();
    expect(lines("New entry", "clear", "Record number", "0123", "Type", "Spending")).toBeNull();
    // Entries, one to a line, have a reader of their own.
    expect(lines("lunch 120 cash", "bus 40 cash", "water 25 gcash")).toBeNull();
    expect(lines("Water 300", "Netflix 149", "Total 449")).toBeNull();
    // Notes to be left alone.
    expect(lineAsks("// how is it?\n// why?", ACCOUNTS)).toBeNull();
    expect(lineAsks("how much did I spend today?", ACCOUNTS)).toBeNull();
  });

  it("one long paragraph of questions is those questions", () => {
    const said =
      "Okay, I need the full picture before I decide. First, compare my income this month and last month and show it as a chart. Then compare my spending last week with the week before, item by item. Is today higher or lower than a usual day for me? Now the gym: how many sessions have I used? Can I afford that without touching my savings?";
    const out = lineAsks(said, ACCOUNTS)!;
    expect(out).toHaveLength(5);
    expect(out[0]).toBe("compare my income this month and last month and show it as a chart.");
    expect(out[2]).toBe("Is today higher or lower than a usual day for me?");
  });

  it("a story in sentences is not", () => {
    const story =
      "Last month I borrowed 2500 from Pay Later and it went into my Bank wallet. They added a charge of 20 on top of what I owe. Today I paid back 1000 from Bank, and of that 188 was interest. Record the payment properly. Then tell me what I still owe on it, please.";
    expect(lineAsks(story, ACCOUNTS)).toBeNull();
  });
});

it("splits a long paragraph whose first sentence only opens it, its last an order with a condition", () => {
  const said = "Okay, I want to see everything before I choose. First, compare my income this month with May. Is today higher than a usual day for me? How much of my gas allocation is used, and how much more does it need to last until the end of the month if I drive twice a week? Can I afford that without touching my savings? Finally, if the increase is safe, prepare the change for me, but do not save it yet.";
  const asks = lineAsks(said, ["Cash"]);
  expect(asks).toHaveLength(5);
  expect(asks?.[0]).toMatch(/^compare my income/);
  expect(asks?.[4]).toMatch(/^if the increase is safe/);
});
