import { describe, expect, it } from "vitest";
import { asksMonthNeeds, asksWhereIncomingGoes, leftOutIn, monthNeeds, needSteps, needsWords, saysAnswerWasWrong, whereIncomingGoes } from "./monthNeeds";
import { formatMoney } from "./money";
import type { MonthBrief } from "./monthPlan";

// Invented figures only. Wallets 3,000.00; 15 days left in the month, 30 to hold.
const brief = {
  bills: {
    bills: [
      { item: "Power", category: "Bills", state: "due", amount: 40000, dueOn: "2026-05-20" },
      { item: "Music", category: "Subscriptions", state: "soon", amount: 10000, dueOn: "2026-05-18" },
      { item: "Water", category: "Bills", state: "paid", amount: 20000 },
    ],
  },
  debts: [
    { debtId: "d1", name: "Card", kind: "payable", amount: 50000, dueOn: "2026-05-25", daysToDue: 9, basis: "set" },
    { debtId: "d2", name: "Friend", kind: "receivable", amount: 99900, dueOn: "2026-05-22", daysToDue: 6, basis: "set" },
  ],
  safe: {
    wallets: 300000,
    reservedBills: 50000,
    reservedDebt: 50000,
    reservedAllocations: 30000,
    allocations: { lines: [{ name: "Fuel", held: 30000 }], coveredToday: 0 },
    reservedPlans: 20000,
    plansDue: [{ id: "p1", title: "Shoes", left: 20000, due: "2026-05-28" }],
    reservedAhead: 200000,
    ahead: [
      { kind: "bill", name: "Power", amount: 40000, dueOn: "2026-06-05" },
      { kind: "debt", name: "Card", amount: 160000, dueOn: "2026-06-10" },
    ],
    lastsUntil: "2026-06-14",
    daysLeft: 30,
    monthDaysLeft: 15,
    spentToday: 0,
  },
} as unknown as MonthBrief;

describe("what the month needs", () => {
  const needs = monthNeeds(brief)!;

  it("splits bills from subscriptions and counts only debts owed", () => {
    expect(needs.parts.map((p) => [p.key, p.amount])).toEqual([
      ["bills", 40000],
      ["subscriptions", 10000],
      ["debt", 50000],
      ["allocations", 30000],
      ["plans", 20000],
      ["ahead", 200000],
    ]);
    expect(needs.monthNeed).toBe(150000);
  });

  it("ends on safe to spend, and the debt step on bills only", () => {
    const steps = needSteps(needs);
    // 3,000 less 1,500 this month is 1,500 over 15 days; less 2,000 early next month is short.
    expect(steps[2]!.left).toBe(200000);
    expect(steps[2]!.today).toBe(Math.floor(200000 / 15));
    expect(steps[5]!.left).toBe(-50000);
    expect(steps[5]!.today).toBe(0);
  });

  it("leaves a part out when asked, and says so", () => {
    const out = leftOutIn("how much can I spend this month without allocations and no plans");
    expect([...out].sort()).toEqual(["allocations", "plans"]);
    const words = needsWords(needs, formatMoney, out, "May");
    expect(words).toContain("May still needs ₱1,000.00");
    expect(words).toContain("Left out, as asked: allocations ₱300.00, plans ₱200.00");
    expect(asksMonthNeeds("how much do I need to cover this month?")).toBe(true);
    expect(asksMonthNeeds("how much did I spend this month?")).toBe(false);
  });
});

describe("money coming in", () => {
  const needs = monthNeeds(brief)!;

  it("reads the sum and the day, the same figure said twice being one", () => {
    // 2026-05-16 is a Saturday.
    expect(asksWhereIncomingGoes("i expect a 5000 allowance on sunday, where will the 5000 go?", "2026-05-16")).toEqual({ amount: 500000, on: "2026-05-17" });
    expect(asksWhereIncomingGoes("i spent 5000 on sunday", "2026-05-16")).toBeNull();
  });

  it("pays what the wallets cannot, in order, and says what is free", () => {
    const inc = whereIncomingGoes(needs, 100000, "2026-05-17");
    // The wallets pay this month and 1,500 of early next month; 500 of the card is left for it.
    expect(inc.pays).toMatchObject([{ part: "ahead", name: "Card", amount: 50000, partly: false, rest: true }]);
    expect(inc.free).toBe(50000);
    expect(inc.days).toBe(29);
    const short = whereIncomingGoes(needs, 20000, "2026-05-17");
    expect(short.stillShort).toBe(30000);
    expect(short.free).toBe(0);
  });

  it("knows a complaint about the answer from a new entry", () => {
    expect(saysAnswerWasWrong("wrong you forget some parts")).toBe(true);
    expect(saysAnswerWasWrong("that's not right")).toBe(true);
    expect(saysAnswerWasWrong("you missed the debt")).toBe(true);
    expect(saysAnswerWasWrong("wrong wallet 50")).toBe(false);
    expect(saysAnswerWasWrong("lunch 120")).toBe(false);
  });
});
