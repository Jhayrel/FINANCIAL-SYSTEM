/** The same question in other words, and the budget told from safe to spend (28 December 2026). */
import { describe, expect, it } from "vitest";

import { budgetSaysAnswer, readBudgetSays } from "./budgetSays";
import { changeBack, meantAs } from "./meantAs";
import type { SafeToSpend } from "./monthPlan";

const KINDS = ["Food", "Pets", "Camping"];

describe("asked in its plain form", () => {
  it.each([
    ["how much is in my savings", "what are my savings"],
    ["How much savings do I have?", "what are my savings"],
    ["did my spending go down", "compare my spending this month and last month"],
    ["is my spending going up this month?", "compare my spending this month and last month"],
    ["how much did i spend on food vs last month", "compare Food this month and last month"],
    ["did i spend more on pets this month than last month", "compare Pets this month and last month"],
    ["which kinds did i spend the most on this year", "what did i spend the most on this year"],
    ["explain my budget", "what is my budget this month"],
    ["give me 3 tips to save money", "where can i cut back"],
    ["what happens if i spend 500 today", "can i afford 500 today"],
  ])("%s", (said, plain) => expect(meantAs(said, KINDS)).toBe(plain));
  it.each(["how much can i put in my savings", "put 500 in my savings", "how much did my savings earn", "what happens if i spend 500 on camping and 200 on food", "tips to save for a trip", "i spent 500 today", "my spending"])("left as it is: %s", (said) => expect(meantAs(said, KINDS)).toBeNull());
  it("a weekend asked about on a weekday is the one that was, and Christmas is a day", () => {
    expect(meantAs("how much did i spend this weekend", KINDS, "2026-12-28")).toBe("how much did i spend last weekend");
    expect(meantAs("how much did i spend this weekend", KINDS, "2026-12-27")).toBeNull();
    expect(meantAs("what can i do this weekend", KINDS, "2026-12-28")).toBeNull();
    expect(meantAs("what did i spend on christmas", KINDS, "2026-12-28")).toBe("how much did i spend on december 25");
    expect(meantAs("how much will i have left after paying everything", KINDS)).toBe("how much is my shortfall");
    expect(meantAs("am i saving enough", KINDS)).toBe("is what i saved this month good");
    expect(meantAs("what day do i spend the most", KINDS)).toBe("which day of the week do i spend the most");
  });
  it("its plain form is never turned again", () => {
    for (const said of ["what are my savings", "compare my spending this month and last month", "compare Food this month and last month", "where can i cut back", "what is my budget this month", "can i afford 500 today"]) expect(meantAs(said, KINDS)).toBeNull();
  });
});

describe("the budget and safe to spend", () => {
  const safe = { wallets: 200_000, safe: 0 } as SafeToSpend;
  const budget = { spent: 1_200_000, budget: 1_000_000 };
  it("are read as two things", () => {
    expect(readBudgetSays("what's the difference between my budget and safe to spend")).toEqual({ kind: "difference" });
    expect(readBudgetSays("how many days until my budget resets")).toEqual({ kind: "resets" });
    expect(readBudgetSays("what is my budget")).toBeNull();
  });
  it("are told apart, with where each stands", () => {
    const said = budgetSaysAnswer({ kind: "difference" }, { asOf: "2026-12-28", budget, safe });
    expect(said).toMatch(/^\*\*Your budget is a limit you chose\. Safe to spend is money you really have\.\*\*/);
    expect(said).toContain("₱12,000.00 is spent of ₱10,000.00, ₱2,000.00 past it");
    expect(said).toContain("Safe to spend is ₱0.00 now: the ₱2,000.00 in your wallets");
  });
  it("starts over on the first, with nothing carried", () => expect(budgetSaysAnswer({ kind: "resets" }, { asOf: "2026-12-28", budget, safe })).toMatch(/^\*\*In 4 days, on January 1, 2027\.\*\*/));

  it("puts what is told in the form the app knows", () => {
    const told = (said: string) => meantAs(said, [], "2026-12-30", ["Wallet A", "Cash"]);
    expect(told("i will be paid 3000 on friday")).toBe("i will receive 3000 on friday");
    expect(told("my salary 5000 will arrive on friday")).toBe("i will receive my salary 5000 on friday");
    expect(told("my allowance of 2,000 is coming next week")).toBe("i will receive my allowance 2,000 next week");
    expect(told("wallet a balance is 900 but the app says 1000.60")).toBe("Wallet A says 900");
    expect(told("the app says 1000 but my cash is only 900")).toBe("Cash says 900");
    expect(told("the lunch i added yesterday should be 95 not 85")).toBe("change the lunch 85 yesterday to 95");
    expect(told("the lunch i just added should be 95")).toBe("change the lunch to 95");
    expect(told("sorry wrong amount, it was 120")).toBe("it should be 120");
    expect(told("got 200 change back from the 500 i paid for lunch")).toBe("paid 500 for lunch, got 200 change");
    expect(told("dan gave me 400 of the 1000 he owes me wallet a")).toBe("dan paid me back 400 wallet a");
    expect(told("i gave dan 400 of the 1000 i owe him")).toBe("i paid dan back 400");
    expect(told("bought rice 250 cash and still have 100")).toBe("bought rice 250 cash");
    expect(told("food 120 no wait make it 150 cash")).toBe("food 150 cash");
    expect(told("change #12 to 120, no wait make it 150")).toBeNull();
    expect(changeBack("i paid 500 for lunch and got 200 back")).toEqual({ paid: "500", what: "lunch", back: "200" });
    expect(changeBack("i paid 500 for lunch and got 200 back from ana")).toBeNull();
    for (const said of ["the food budget should be 500", "my pets budget should be 500 not 700", "i was paid 3000 on friday", "my salary 5000 arrived", "the hotel is 900 but the app says 1000", "the food should be 500", "lunch 120", "will i be paid 3000 on friday?"]) expect([said, told(said)]).toEqual([said, null]);
  });
});
