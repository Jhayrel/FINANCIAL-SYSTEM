import { describe, expect, it } from "vitest";
import { habitCompare, habitCompareChart, habitCompareWords, habitCompareWorked, payGoalWords, readHabitCompare, readPayGoal } from "./habitCompare";
import { formatMoney } from "./money";
import type { Transaction } from "./types";

const row = (date: string, category: "Revenue" | "Spending", item: string, amount: number): Transaction =>
  ({
    id: `${date}-${item}`,
    recordNo: 1,
    date,
    category,
    status: "Saved",
    type: category,
    item,
    description: "",
    fromWallet: category === "Spending" ? "Cash" : "",
    toWallet: category === "Revenue" ? "Cash" : "",
    amount,
    fee: 0,
    total: amount,
  }) as unknown as Transaction;

// Three full months: 10,000 in and 9,000 out each; a month apart before them; and a running month that never counts.
const ROWS = [
  row("2026-01-10", "Revenue", "Salary", 9_900_000),
  ...["2026-05", "2026-06", "2026-07"].flatMap((m) => [
    row(`${m}-01`, "Revenue", "Salary", 1_000_000),
    row(`${m}-05`, "Spending", "Food", 600_000),
    row(`${m}-06`, "Spending", "Transport", 300_000),
  ]),
  row("2026-08-02", "Spending", "Food", 5_000_000),
];
const TODAY = "2026-08-20";
const FIRST = "So even if I earn 40k a month, if I dont have discipline nothing will change? Compare it with if I change";

describe("more pay on the same habits, against a change", () => {
  it("is read from what is asked, and carried by the lines after it", () => {
    expect(readHabitCompare(FIRST)).toEqual({ income: 4_000_000, detail: false });
    expect(readHabitCompare("So show me a detailed analysis", [FIRST])).toEqual({ income: 4_000_000, detail: true });
    expect(readHabitCompare("you didn't show me the calculations, try putting numbers", ["So show me a detailed analysis", FIRST])).toEqual({ income: 4_000_000, detail: true });
    expect(readHabitCompare("what about 25k?", [FIRST])).toEqual({ income: 2_500_000, detail: false });
    expect(readHabitCompare("kung 40k na sahod ko pero walang magbabago, ano mangyayari")).toEqual({ income: 4_000_000, detail: false });
  });

  it("is never read from words alone", () => {
    for (const t of [
      "nothing changed in my budget, why?",
      "i got my salary 40k today",
      "show me the numbers",
      "what if i change my wifi to 1500",
      "if nothing changes will i reach january?",
      "compare june and july",
      "my habits this month",
    ])
      expect(readHabitCompare(t), t).toBeNull();
    // Another subject ends it.
    expect(readHabitCompare("show me my budget in numbers", [FIRST])).toBeNull();
    expect(readHabitCompare("show me a detailed analysis", ["how much did i spend on food today", FIRST])).toBeNull();
  });

  it("works both sides out from the full months kept without a break", () => {
    const h = habitCompare({ income: 4_000_000, detail: true }, ROWS, TODAY)!;
    expect(h.months.map((m) => m.name)).toEqual(["May", "June", "July"]);
    expect([h.from, h.to, h.cameIn, h.wentOut, h.usualOut]).toEqual(["2026-05-01", "2026-07-31", 3_000_000, 2_700_000, 900_000]);
    // Nine tenths of it goes out on the same habits; spending held at today's pesos keeps the rest.
    expect(h.same).toEqual({ out: 3_600_000, kept: 400_000 });
    expect(h.change).toEqual({ out: 900_000, kept: 3_100_000, by: "pesos" });
    const said = habitCompareWords(h, formatMoney);
    expect(said).toContain("| After a year | ₱48,000.00 | ₱372,000.00 |");
    expect(said).toContain("₱27,000.00 ÷ ₱30,000.00 = 90%");
    expect(said).toContain("₱40,000.00 − ₱9,000.00 = ₱31,000.00 kept a month, × 12 = ₱372,000.00 after a year");
    expect(habitCompareWorked(h, formatMoney)).toContain(said);
    expect(habitCompareWords({ ...h, detail: false }, formatMoney)).not.toContain("worked out");
    const chart = habitCompareChart(h, formatMoney)!;
    expect(chart.rows.map((r) => [r.value, r.previous])).toEqual([
      [9_300_000, 1_200_000],
      [18_600_000, 2_400_000],
      [37_200_000, 4_800_000],
    ]);
  });

  it("uses the split set out in the talk, and says how long each thing takes", () => {
    const split = { income: 4_000_000, parts: [{ label: "Household", amount: 1_000_000 }, { label: "Free spending", amount: 500_000 }, { label: "Emergency fund", amount: 500_000 }], goals: [{ label: "Bike", amount: 5_000_000 }] };
    const h = habitCompare({ income: 4_000_000, detail: false }, ROWS, TODAY, split)!;
    expect(h.change).toEqual({ out: 1_500_000, kept: 2_500_000, by: "split" });
    expect(habitCompareWords(h, formatMoney)).toContain("- Bike, ₱50,000.00: 2 months if you change, 13 months on the same habits");
    // A split of another pay is not this one's.
    expect(habitCompare({ income: 5_000_000, detail: false }, ROWS, TODAY, split)!.change.by).toBe("pesos");
  });

  it("no more than all of a pay goes out, and a pay too small for a usual month is said to be", () => {
    const over = [...ROWS, row("2026-07-20", "Spending", "Travel", 2_000_000)];
    const h = habitCompare({ income: 4_000_000, detail: false }, over, TODAY)!;
    expect(h.same).toEqual({ out: 4_000_000, kept: 0 });
    expect(habitCompareWords(h, formatMoney)).toContain("**Nothing would be left on more pay alone.**");
    const small = habitCompare({ income: 800_000, detail: false }, ROWS, TODAY)!;
    expect(small.change.by).toBe("cut");
    expect(habitCompareWords(small, formatMoney)).toContain("₱1,000.00 more than ₱8,000.00");
    expect(habitCompareChart(small, formatMoney)).toBeNull();
  });

  it("says nothing without two full months to read", () => {
    expect(habitCompare({ income: 4_000_000, detail: false }, ROWS.slice(0, 1), TODAY)).toBeNull();
    expect(habitCompare({ income: 4_000_000, detail: false }, [], TODAY)).toBeNull();
  });
});

describe("a thing weighed on a pay to come", () => {
  const ASKED = "Can I afford to buy new camera worth 45k? Like if i started earning 30k per month";

  it("reads the pay and the thing, whichever comes first", () => {
    expect(readPayGoal(ASKED)).toEqual({ income: 3_000_000, label: "camera", price: 4_500_000 });
    expect(readPayGoal("can i buy a 45k laptop if i earn 30k a month")).toEqual({ income: 3_000_000, label: "laptop", price: 4_500_000 });
    expect(readPayGoal("how long will it take to buy a bike that costs 20,000 if my salary is 35k")).toEqual({ income: 3_500_000, label: "bike", price: 2_000_000 });
    expect(readPayGoal("if my income becomes 40,000 monthly when can i get a ps5 for 30000")).toEqual({ income: 4_000_000, label: "ps5", price: 3_000_000 });
    expect(readPayGoal("kung 50k na sahod ko kaya ko ba bilhin ang laptop na 60k")).toEqual({ income: 5_000_000, label: "laptop", price: 6_000_000 });
  });

  it("a follow-up changes only the one it names", () => {
    expect(readPayGoal("what if i earn 40k", [ASKED])).toEqual({ income: 4_000_000, label: "camera", price: 4_500_000 });
    expect(readPayGoal("what about a 60k laptop", [ASKED])).toEqual({ income: 3_000_000, label: "laptop", price: 6_000_000 });
    expect(readPayGoal("what about my budget?", [ASKED])).toBeNull();
    expect(readPayGoal("how much is my balance", [ASKED])).toBeNull();
  });

  it("is nothing for a price today, a rate, or a pay that arrives once", () => {
    for (const t of [
      "can i afford shoes for 2000",
      "can i afford 5k a month rent",
      "if i pay 500 for my wifi can i afford food for 200 a day",
      "if i get my 4000 pay tomorrow can i buy shoes for 2000",
      "can i afford a loan of 5000 per month for a phone worth 60k",
      "add 50k salary and buy phone 20k",
    ])
      expect(readPayGoal(t), t).toBeNull();
  });

  it("says when, both ways, and what stands today", () => {
    const goal = readPayGoal(ASKED)!;
    const h = habitCompare({ income: goal.income, detail: false }, ROWS, TODAY)!;
    const said = payGoalWords(h, goal, 100_000, formatMoney);
    expect(said).toContain("**Yes, on ₱30,000.00 a month: about 3 months after that pay starts");
    expect(said).toContain("| Until ₱45,000.00 | 15 months | 3 months |");
    expect(said).toContain("Today it cannot come from your spending wallets: they hold ₱1,000.00.");
    const small = habitCompare({ income: 800_000, detail: false }, ROWS, TODAY)!;
    expect(payGoalWords(small, { ...goal, income: 800_000 }, 100_000, formatMoney)).toContain("**Not on ₱8,000.00 a month, as you spend now.**");
  });
});
