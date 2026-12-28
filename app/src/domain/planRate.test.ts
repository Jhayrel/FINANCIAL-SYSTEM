/**
 * A plan said as a rate, worked out by the app, and a correction of what the
 * assistant understood. The owner, 4 October 2026: "250 per week then I'll
 * use 200 for gas", answered as PHP 450.00 a week with the model's own
 * arithmetic, then "I said 250 not 450", which became a spending card.
 * Every figure here is invented.
 */
import { describe, expect, it } from "vitest";

import { correctsWhatWasSaid } from "./intent";
import { costsIn, costsWords, figuresIn, periodIn, planWorked, scenarioCosts } from "./planRate";
import type { Budgets, Transaction } from "./types";

const spent = (date: string, amount: number): Transaction => ({
  id: date, recordNumber: 1, date, type: "Spending", fromWallet: "Cash", toWallet: "", category: "Spending",
  item: "Food", description: "", amount, fee: 0, total: amount, notes: "", status: "Paid",
});
const budgets: Budgets = { "2026": { spending: [0, 0, 0, 0, 0, 0, 0, 0, 0, 300000, 0, 0], billsSubs: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] } };
const ledger = [spent("2026-10-01", 151905)];
const ASOF = "2026-10-04";
const ASKED = "What if I just control them in one week i have 2 classes means 250 per week then I'll use 200 for gas and other too? Wouldthat work?";

describe("a correction of what was understood", () => {
  it("is read, said any of the usual ways", () => {
    for (const q of ["I said 250 not 450", "no, I meant 250", "250 not 450", "it's 250 not 450", "sabi ko 250"]) expect(correctsWhatWasSaid(q), q).toBe(true);
  });
  it("is not an entry, a command, or a word put right on a card", () => {
    // The owner's own: each is read by its own rules.
    for (const q of ["I paid 250 for lunch", "lunch 250 not including the drink", "I said delete it now show me more data to delete", "I said discard it", "I mean subscription", "I said all"]) {
      expect(correctsWhatWasSaid(q), q).toBe(false);
    }
  });
});

describe("a plan said as a rate", () => {
  it("finds the period and the money, not the counts", () => {
    expect(periodIn(ASKED)).toBe("week");
    expect(figuresIn(ASKED)).toEqual([25000, 20000]);
    expect(figuresIn("3 days of 1k a day and 250.50 more")).toEqual([100000, 25050]);
  });

  it("sets each figure and their sum beside what is left, in the app's own arithmetic", () => {
    const worked = planWorked(ASKED, { transactions: ledger, budgets, asOf: ASOF });
    // PHP 3,000.00 less PHP 1,519.05 is PHP 1,480.95 over the 28 days left, October the 4th included.
    expect(worked).toContain("What is left of the spending budget, the plan: ₱1,480.95 over the 28 days left, ₱52.89 a day.");
    expect(worked).toContain("The plan's ₱250.00 a week: ₱35.71 a day, ₱250.00 a week, ₱1,000.00 over the 28 days left in the month. Against the plan: it fits what is left of the spending budget, with ₱480.95 to spare.");
    expect(worked).toContain("All together, ₱450.00 a week: ₱64.29 a day, ₱450.00 a week, ₱1,800.00 over the 28 days left in the month. Against the plan: it is ₱319.05 more than what is left of the spending budget.");
  });

  it("takes the period from what was said just before, for a correction", () => {
    const worked = planWorked("I said 250 not 450", { transactions: ledger, budgets, asOf: ASOF, before: [ASKED] });
    expect(worked).toContain("The plan's ₱250.00 a week: ₱35.71 a day");
    // The figure being put right is not part of the plan, and nothing is added to it.
    expect(worked).not.toContain("₱450.00");
    expect(worked).not.toContain("All together");
    expect(planWorked("I said 250 not 450", { transactions: ledger, budgets, asOf: ASOF })).toBe("");
  });
});

/*
 * 6 October 2026 audit: "150 a day, would that work?" was told it fit the
 * spending budget while only PHP 80.42 a day was safe to spend.
 */
describe("a plan against the money", () => {
  it("is set against what is safe first, today counted at what it already spent", () => {
    const worked = planWorked("I'll use 150 a day for food and gas, would that work?", {
      transactions: [],
      budgets: {},
      asOf: "2026-10-06",
      safe: { safe: 201056, spentToday: 321900, perDay: 0, perDayAfter: 8042 },
    });
    expect(worked).toContain("What is safe to spend, the Dashboard's figure and the money: ₱2,010.56 until the month ends; ₱0.00 today, then ₱80.42 a day from tomorrow.");
    // Today at the ₱3,219.00 already spent, then 25 days at ₱150.00: ₱6,969.00 against ₱5,229.56.
    expect(worked).toContain("Against the money: it is ₱1,739.44 more than is safe to spend, counting today at the ₱3,219.00 already spent.");
  });
});

describe("a plan of several costs, each on its own terms", () => {
  it("reads each figure with its own period, and a price paid once", () => {
    expect(costsIn("i want 2 million worth of car then gas is like 4k per week and maintenance it per 3 or 6 months is 40k or 90k what will you say?")).toEqual([
      { low: 200_000_000, high: 200_000_000, per: "once" },
      { low: 400_000, high: 400_000, per: "week" },
      { low: 4_000_000, high: 9_000_000, per: { low: 3, high: 6 } },
    ]);
    expect(costsIn("a bike for 25k and 600 a month for parking")).toEqual([
      { low: 2_500_000, high: 2_500_000, per: "once" },
      { low: 60_000, high: 60_000, per: "month" },
    ]);
    expect(costsIn("a gym at 90 a day and insurance 6000 a year")).toEqual([
      { low: 9_000, high: 9_000, per: "day" },
      { low: 600_000, high: 600_000, per: { low: 12, high: 12 } },
    ]);
  });

  it("leaves one period said for all of them to the plan reader", () => {
    expect(costsIn("food 90, bus 50 and snacks 30 a day, would that work?")).toBeNull();
    expect(costsIn("150 a day, would that work?")).toBeNull();
    expect(costsIn("80 pesos per session and 3x per week")).toBeNull();
    expect(costsIn("can I spend 500 for food and 200 for gas?")).toBeNull();
  });

  it("never adds a price to what is paid each week", () => {
    const costs = costsIn("a car worth 2 million, gas 4k per week, maintenance per 3 or 6 months is 40k or 90k")!;
    const words = costsWords(costs, { income: 2_000_000, spending: 1_500_000, held: 300_000 });
    expect(words).toContain("**No, not on what comes in now.**");
    // 4,000 a week over 365 days is 17,380.95 a month; 40,000 every six months to 90,000 every three.
    expect(words).toContain("| ₱4,000.00 | a week | ₱17,380.95 |");
    expect(words).toContain("| ₱40,000.00 to ₱90,000.00 | every 3 to 6 months | ₱6,666.67 to ₱30,000.00 |");
    expect(words).toContain("| Running it | in all | ₱24,047.62 to ₱47,380.95 |");
    expect(words).toContain("| ₱2,000,000.00 | once | the price |");
    expect(words).toContain("saving all ₱5,000.00 spare each month, the price takes about 33 years");
  });

  it("is a thing thought of, never one paid, planned from pay or set aside", () => {
    expect(scenarioCosts("if i buy a dog for 8k and food is 500 a week, can I?")).toHaveLength(2);
    expect(scenarioCosts("I paid 8000 for the dog and 500 a week for food")).toBeNull();
    expect(scenarioCosts("if I earn 40k a month can I buy a 45k laptop?")).toBeNull();
    expect(scenarioCosts("Allocate 50 a day for bus and 900 a month for pets?")).toBeNull();
  });
});
