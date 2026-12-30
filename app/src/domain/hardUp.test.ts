import { describe, expect, it } from "vitest";
import { hardUpWords, readHardUp, type HardUpData } from "./hardUp";
import { formatMoney } from "./money";

const TODAY = "2026-08-20";

describe("out of money", () => {
  it.each([
    ["I dont have money left, what should I do?", null],
    ["im broke what do i do", null],
    ["I have no money, how will I last until August 25?", "2026-08-25"],
    ["how do I survive until my next allowance?", null],
    ["ubos na pera ko, anong gagawin ko", null],
    ["wala na akong pera paano ako aabot hanggang friday", "2026-08-21"],
  ] as const)("%s", (text, until) => expect(readHardUp(text, TODAY)).toEqual({ until }));

  it.each([
    "I dont have money for shoes, should I buy it?",
    "I have no money, can I afford 500 for dinner?",
    "should I loan, I have no money left",
    "how long will my money last",
    "how do I make a budget",
    "I dont have money in my chart, why?",
    "what if I have no money left?",
    "how can I make it shorter",
    "I have no money left",
  ])("leaves alone: %s", (text) => expect(readHardUp(text, TODAY)).toBeNull());

  const d: HardUpData = {
    asOf: TODAY,
    wallets: 90_000,
    savings: 40_000,
    held: 0,
    due: [
      { name: "Water", amount: 30_000, on: "2026-08-24" },
      { name: "Home Wifi", amount: 80_000, on: "2026-09-02" },
    ],
    needsDay: 15_000,
    needs: ["Food"],
    wants: [{ name: "Drinks", amount: 60_000 }],
    comes: { what: "Side Work", amount: 500_000, on: "2026-08-28", said: false },
    gone: null,
    loose: null,
    owedToYou: [{ name: "Dan", amount: 20_000 }],
  };

  it("says how long it lasts against when money comes, and counts only what is due before that", () => {
    const words = hardUpWords({ until: null }, d, formatMoney);
    expect(words).toContain("It has to last 8 days, until August 28, 2026, when Side Work usually comes.");
    expect(words).toContain("With only food, about \u20b1150.00 a day and nothing due paid, it covers 6 days, to about August 25, 2026");
    expect(words).toContain("Due before then: \u20b1300.00.**");
    expect(words).not.toContain("Home Wifi");
    expect(words).toContain("Dan \u20b1200.00");
    expect(hardUpWords({ until: "2026-08-22" }, d, formatMoney)).toContain("It does with only food, about \u20b1150.00 a day: \u20b1300.00, which leaves \u20b1600.00.");
    expect(hardUpWords({ until: "2026-08-25" }, d, formatMoney)).toContain("\u20b1750.00 in all, but not the \u20b1300.00 due as well: that is \u20b1150.00 short.");
  });

  it("says that nothing is sure when nothing is, and by how much what is due goes past the wallets", () => {
    const words = hardUpWords({ until: null }, { ...d, comes: null, gone: "salary", loose: { what: "Allowance", usual: 250_000, came: 5, of: 6 } }, formatMoney);
    expect(words).toContain("You said the salary is not coming, so it is not counted on here.");
    expect(words).toContain("Allowance came in 5 of the last 6 months, usually \u20b12,500.00 in a month, on no fixed day: a chance, not a plan.");
    expect(words).toContain("\u20b11,100.00, \u20b1200.00 more than you hold");
  });
});
