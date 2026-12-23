import { describe, expect, it } from "vitest";
import { formatMoney } from "./money";
import { monthsAhead, readMonthsAhead, splitAhead, type AheadInput, type AheadNames, type MonthsAhead } from "./monthsAhead";
import { aheadChart, aheadNext, aheadTable, aheadWords, aheadWorked, keepsItsLine } from "./monthsAheadSaid";
import type { Transaction } from "./types";

/*
 * Six full months, February to July 2026, all invented: 10,000.00 in, 5,000.00
 * of food, 2,000.00 of transport and a 1,000.00 internet bill, with one repair
 * of 6,000.00 in May. So a usual month takes 8,000.00 and an average one
 * 9,000.00, and August has been paid and received already.
 */
const TODAY = "2026-08-20";
const row = (date: string, category: Transaction["category"], item: string, amount: number): Transaction =>
  ({
    id: `${date}-${item}`,
    recordNumber: 1,
    date,
    category,
    type: category === "Revenue" ? "Revenue" : "Spending",
    item,
    description: "",
    notes: "",
    fromWallet: category === "Revenue" ? "" : "Wallet A",
    toWallet: category === "Revenue" ? "Wallet A" : "",
    amount,
    fee: 0,
    total: amount,
    status: category === "Revenue" ? "Received" : "Paid",
  }) as Transaction;
const ROWS: readonly Transaction[] = [
  ...["2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07"].flatMap((m) => [
    row(`${m}-01`, "Revenue", "Salary", 1_000_000),
    row(`${m}-03`, "Bills", "Home Internet", 100_000),
    row(`${m}-05`, "Spending", "Food", 500_000),
    row(`${m}-09`, "Spending", "Transport", 200_000),
  ]),
  row("2026-05-14", "Spending", "Repairs", 600_000),
  row("2026-08-01", "Revenue", "Salary", 1_000_000),
  row("2026-08-03", "Bills", "Home Internet", 100_000),
];
const NAMES: AheadNames = { things: ["Home Internet", "Disney", "Food", "Transport", "Repairs"], others: ["Wallet A", "Savings Bank", "Ana"] };
const read = (text: string, before: readonly string[] = []) => readMonthsAhead(text, TODAY, NAMES, before);
/** No days left to pay for, so the wallets now are where the months ahead start. */
const input = (over: Partial<AheadInput> = {}): AheadInput => ({
  transactions: ROWS,
  budgets: {},
  debts: [],
  asOf: TODAY,
  safe: { wallets: 500_000, reservedBills: 0, reservedDebt: 0, reservedPlans: 0, spentToday: 0, monthDaysLeft: 0 },
  savings: 2_000_000,
  ...over,
});
const work = (text: string, over: Partial<AheadInput> = {}, before: readonly string[] = []): MonthsAhead => {
  const ask = read(text, before);
  const r = ask ? monthsAhead(ask, input(over)) : null;
  if (!r) throw new Error(`not read: ${text}`);
  return r;
};
const ends = (r: MonthsAhead): number[] => r.months.map((m) => m.end);

describe("what is asked of the months ahead", () => {
  it("reads the many ways it is said", () => {
    for (const said of [
      "how will next year look",
      "where will I be by december next year",
      "how much will I have by june",
      "what happens to my money if I keep spending like this",
      "if I have 50k salary per month give me a breakdown how will that scenario play",
      "in 6 months how much can I save",
      "what if I save 2000 a month",
      "what if I stop disney, how much would I have by end of year",
      "will I run out of money",
      "what would my life look like on 40k a month",
      "show me my finances for the next 12 months",
      "how will next month look if I earn 30k",
    ])
      expect(read(said), said).not.toBeNull();
  });

  it("leaves what has an answer of its own, and what is only told", () => {
    for (const said of [
      "how much did I save in 6 months",
      "what is my budget next month",
      "what bills are due next month",
      "I will earn 30k a month",
      "add 500 food",
      "how much will I have in Wallet A by june",
      "can I afford a 20k laptop next month",
      "forecast the next 6 months",
      "//how will next year look",
      "how much does Ana owe me next month",
    ])
      expect(read(said), said).toBeNull();
  });

  it("reads the months named, and a pay said with no time as a month's", () => {
    expect(read("how will next year look")?.reach).toMatchObject({ first: 2027 * 12, last: 2027 * 12 + 11 });
    expect(read("how much will I have by december")?.reach.last).toBe(2026 * 12 + 11);
    expect(read("how will next month look if I earn 30k")?.changes).toEqual([{ kind: "income", rate: { amount: 3_000_000, per: "month" }, more: false }]);
  });

  it("carries on from the question before", () => {
    const first = "if I have 50k salary per month how will that play";
    expect(read("how about 40k", [first])?.changes).toEqual([{ kind: "income", rate: { amount: 4_000_000, per: "month" }, more: false }]);
    expect(read("what if I also save 2k a month", [first])?.changes).toHaveLength(2);
    expect(read("month by month", ["how will next year look"])?.monthly).toBe(true);
    expect(read("why", ["how will next year look"])?.monthly).toBe(true);
    expect(read("thanks", ["how will next year look"])).toBeNull();
    expect(read("how much did I spend today", ["how will next year look"])).toBeNull();
  });

  it("is cut from the other thing asked in the same message", () => {
    expect(splitAhead("I want a full breakdown of my budget next month also make a visualization how will next year look", TODAY, NAMES)).toEqual([
      "I want a full breakdown of my budget next month",
      "make a visualization how will next year look",
    ]);
    expect(splitAhead("what bills are due next month and how will next year look", TODAY, NAMES)).toEqual(["what bills are due next month", "how will next year look"]);
    expect(splitAhead("how will next year look and what if I save 2000 a month", TODAY, NAMES)).toBeNull();
    expect(splitAhead("add 500 food and 200 transport", TODAY, NAMES)).toBeNull();
  });
});

describe("the months ahead, added up", () => {
  it("goes by what the months really were, one-off buys included, and says what usual months would leave", () => {
    const r = work("how much will I have by december");
    expect(r.each).toEqual({ cameIn: 1_000_000, wentOut: 900_000, count: 6 });
    expect(ends(r)).toEqual([600_000, 700_000, 800_000, 900_000]);
    expect(r.months.map((m) => m.lean)).toEqual([700_000, 900_000, 1_100_000, 1_300_000]);
    expect(aheadWords(r, formatMoney)).toContain("end December 2026 with about ₱9,000.00");
    expect(aheadWords(r, formatMoney)).toContain("Your last 6 full months averaged ₱10,000.00 in and ₱9,000.00 out");
    expect(aheadWords(r, formatMoney)).toContain("**Without one-off buys:** December 2026 ends with about ₱13,000.00.");
  });

  it("starts from the wallets less what is still due and the days left", () => {
    const r = work("how much will I have by december", { safe: { wallets: 500_000, reservedBills: 50_000, reservedDebt: 30_000, reservedPlans: 20_000, spentToday: 0, monthDaysLeft: 0 } });
    expect(r.opening.end).toBe(400_000);
    expect(ends(r)[0]).toBe(500_000);
  });

  it("holds each kind of change beside things as they are", () => {
    const last = (text: string, before: readonly string[] = []) => ends(work(text, {}, before)).at(-1);
    expect(last("if I earn 20k a month how much would I have by december")).toBe(500_000 + 4 * 1_100_000);
    expect(last("if I earn 2k more a month how much would I have by december")).toBe(500_000 + 4 * 300_000);
    expect(last("if I spend 10% less how much would I have by december")).toBe(500_000 + 4 * 180_000);
    expect(last("if I stop my home internet how much would I have by december")).toBe(500_000 + 4 * 200_000);
    expect(last("if I cut my food in half how much would I have by december")).toBe(500_000 + 4 * 350_000);
    expect(last("if I live on 100 a day how much would I have by december")).toBe(500_000 + 4 * 900_000 - (30 + 31 + 30 + 31) * 10_000);
    expect(last("how much will I have by december if I buy a 3k phone in october")).toBe(600_000);
    const phone = work("how much will I have by december if I buy a 3k phone in october");
    expect(ends(phone)).toEqual([600_000, 400_000, 500_000, 600_000]);
    expect(phone.months.map((m) => m.before.end)).toEqual([600_000, 700_000, 800_000, 900_000]);
  });

  it("counts what is saved, and says when the wallets cannot carry it", () => {
    const small = work("what if I save 500 a month until december");
    expect(small.saved).toBe(200_000);
    expect(aheadWords(small, formatMoney)).toContain("makes ₱2,000.00 by the end of December 2026, ₱22,000.00 with what your savings hold now.");
    expect(aheadWords(small, formatMoney)).toContain("can carry it");
    const much = work("what if I save 3000 a month until december");
    expect(aheadWords(much, formatMoney)).toContain("cannot carry it: they would run out in November 2026");
  });

  it("finds the month the money runs out, past the months asked about", () => {
    const poor = ROWS.map((t) => (t.item === "Salary" ? { ...t, amount: 850_000, total: 850_000 } : t));
    const r = work("when will I run out of money", { transactions: poor });
    // 500 less every month, from 5,000: the eleventh month from September.
    expect(r.runsOut.now).toBe(2026 * 12 + 8 + 10);
    expect(aheadWords(r, formatMoney)).toContain("runs out in July 2027");
    expect(aheadWords(work("will I run out of money"), formatMoney)).toContain("does not run out");
  });

  it("counts the Planner's plans and never hides them", () => {
    const r = work("how much will I have by december", { plansIn: (_y, m) => (m === 11 ? [{ name: "New helmet", amount: 150_000 }] : []) });
    expect(ends(r)).toEqual([600_000, 700_000, 650_000, 750_000]);
    expect(aheadWords(r, formatMoney)).toContain("New helmet ₱1,500.00 in November 2026");
  });

  it("uses a usual month when too few are kept, and nothing when there are none", () => {
    const r = work("how much will I have by december", { transactions: ROWS.filter((t) => t.date >= "2026-06-01") });
    expect(r.each).toEqual({ cameIn: 1_000_000, wentOut: 800_000, count: 0 });
    expect(aheadWords(r, formatMoney)).toContain("A usual month brings in ₱10,000.00 and takes ₱8,000.00");
    const ask = read("how will next year look");
    expect(ask && monthsAhead(ask, input({ transactions: [] }))).toBeNull();
  });

  it("says wallets below zero are entries that are wrong, before anything else", () => {
    const r = work("how will next year look", { safe: { ...input().safe, wallets: -300_000 } });
    expect(aheadWords(r, formatMoney)).toMatch(/^Your spending wallets already stand at −₱3,000\.00 on your entries/);
  });
});

describe("the months ahead, said and drawn", () => {
  it("sets a change beside things as they are in a table, and a one-time buy in none", () => {
    const table = aheadTable(work("if I earn 20k a month how much would I have by december"), formatMoney);
    expect(aheadWords(work("if I earn 20k a month how much would I have by december"), formatMoney)).toContain("| Comes in | ₱10,000.00 | ₱20,000.00 |");
    expect(table).toContain("Left at the end");
    expect(aheadWords(work("how much will I have by december if I buy a 3k phone in october"), formatMoney, { drawn: true })).not.toContain("| Comes in |");
  });

  it("draws what is left at each month's end, with the other way it could go dashed", () => {
    const plain = aheadChart(work("how will next year look"), formatMoney, "how will next year look");
    expect(plain).toMatchObject({ kind: "line", measure: "projection", title: "Left at the end of each month, 2027", against: { name: "Without one-off buys" } });
    expect(plain?.rows).toHaveLength(12);
    const changed = aheadChart(work("if I earn 20k a month how will next year look"), formatMoney, "x");
    expect(changed?.against).toMatchObject({ name: "As things are", now: "On ₱20,000.00 a month" });
    expect(changed?.rows[0]?.moved).toEqual([2_000_000, 900_000]);
    expect(changed?.rows[0]?.previous).toBe(1_000_000);
  });

  it("stays small enough to be kept with the chat, at its longest", () => {
    const r = work("if I earn 20k a month how will the next 2 years look");
    const chart = aheadChart(r, formatMoney, "if I earn 20k a month how will the next 2 years look");
    expect(r.months).toHaveLength(24);
    expect(JSON.stringify(chart).length).toBeLessThan(4000);
  });

  it("turns to bars, and says why when a shape would show nothing", () => {
    const chart = aheadChart(work("how will next year look"), formatMoney, "x");
    if (!chart) throw new Error("no chart");
    expect(keepsItsLine(chart, "bars")).toBeNull();
    expect(keepsItsLine(chart, "pie")?.says).toEqual({ label: "January 2027 as a pie", words: "Pie chart of the forecast for January 2027" });
    const under = { ...chart, rows: chart.rows.map((r, i) => (i === 3 ? { ...r, value: -100 } : r)) };
    expect(keepsItsLine(under, "bars")?.words).toContain("below zero");
  });

  it("hands the model the same figures, and no two for one thing", () => {
    const r = work("how will next year look");
    const worked = aheadWorked(r, formatMoney, true);
    for (const m of r.months) expect(worked).toContain(formatMoney(m.end));
    expect(worked).toContain("An average month");
    expect(aheadNext(r).map((n) => n.label)).toEqual(["Month by month", "If I spend 10% less"]);
  });
});
