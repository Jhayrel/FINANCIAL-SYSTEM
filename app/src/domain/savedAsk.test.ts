/** "What did I save this month?" answered from the ledger (3 November 2026). Invented rows. */
import { describe, expect, it } from "vitest";

import { readSavedAsk, readSavedGood, readSavedMonths, savedAnswer, savedGoodAgain, savedGoodWords, savedMonthsWords } from "./savedAsk";
import type { Transaction } from "./types";

const t = (n: number, date: string, type: string, from: string, to: string, amount: number): Transaction =>
  ({ id: `t${n}`, recordNumber: n, date, type, fromWallet: from, toWallet: to, category: "", item: type === "Revenue" ? "Bank interest" : "", description: "", amount, fee: 0, total: amount, notes: "", status: "" }) as Transaction;
const rows = [
  t(1, "2026-11-03", "Transfer", "Wallet A", "Bank (Savings)", 150_000),
  t(2, "2026-11-03", "Revenue", "", "Bank (Savings)", 296),
  t(3, "2026-10-10", "Transfer", "Wallet A", "Bank (Savings)", 100_000),
  t(4, "2026-10-20", "Transfer", "Bank (Savings)", "Wallet A", 40_000),
  t(5, "2026-11-02", "Revenue", "", "Wallet A", 1_000_000),
];
const wallets = ["Wallet A"];
const savings = ["Bank (Savings)"];

describe("what was saved", () => {
  it("reads the question and its period, and leaves plans and amounts alone", () => {
    expect(readSavedAsk("what did i save this month", "2026-11-03")).toMatchObject({ from: "2026-11-01", to: "2026-11-03" });
    expect(readSavedAsk("how much did I put into savings last month?", "2026-11-03")).toMatchObject({ from: "2026-10-01", to: "2026-10-31" });
    expect(readSavedAsk("magkano naipon ko this year", "2026-11-03")?.from).toBe("2026-01-01");
    expect(readSavedAsk("I am planning to save 1500 from my salary", "2026-11-03")).toBeNull();
    expect(readSavedAsk("how much should i save to buy a phone", "2026-11-03")).toBeNull();
  });

  it("this month: the deposit by account and record, interest apart", () => {
    expect(savedAnswer(readSavedAsk("what did i save this month", "2026-11-03")!, rows, wallets, savings)).toBe(
      "In November 2026 so far you moved ₱1,500.00 into savings: ₱1,500.00 into Bank (Savings) (#0001). Nothing was taken back out. On top of that, ₱2.96 came straight into savings (interest and the like). Counted from November 1, 2026 to November 3, 2026.",
    );
  });

  it("last month: what came back out is taken off", () => {
    expect(savedAnswer(readSavedAsk("what did i save last month", "2026-11-03")!, rows, wallets, savings)).toMatch(/moved ₱1,000\.00 into savings.*₱400\.00 was taken back out to your wallets, so savings grew by ₱600\.00/);
  });
});

describe("whether what was saved is good", () => {
  const year = { from: "2026-01-01", to: "2026-11-09", name: "2026 so far" };
  const row = (n: number, date: string, type: string, from: string, to: string, amount: number, category: string): Transaction =>
    ({ id: `g${n}`, recordNumber: n, date, type, fromWallet: from, toWallet: to, category, item: category === "Spending" ? "Food" : "", description: "", amount, fee: 0, total: amount, status: "" }) as unknown as Transaction;
  const paid = [row(1, "2026-10-01", "Revenue", "", "Wallet A", 1_000_000, "Revenue"), row(2, "2026-10-02", "Transfer", "Wallet A", "Bank (Savings)", 100_000, ""), row(3, "2026-11-02", "Transfer", "Wallet A", "Bank (Savings)", 100_000, "")];
  const say = (rows: readonly Transaction[]): string => savedGoodWords(year, rows, wallets, ["Bank (Savings)"]);

  it("reads it after the figure, and as a question of its own", () => {
    const next = savedGoodAgain("is that good?", year);
    expect(next).toBe("is what I saved from January 1, 2026 to November 9, 2026 good");
    expect(readSavedGood(next!, "2026-11-09")).toMatchObject({ from: "2026-01-01", to: "2026-11-09" });
    expect(readSavedGood("is what I saved this year good", "2026-11-09")).toEqual(year);
    for (const said of ["is that right", "is it paid", "is that good food", "and last month"]) expect(savedGoodAgain(said, year), said).toBeNull();
    for (const said of ["is that good", "is my food budget good"]) expect(readSavedGood(said, "2026-11-09"), said).toBeNull();
  });
  it("answers by their own money, never by an outside rule", () => {
    expect(say([...paid, row(4, "2026-10-05", "Spending", "Wallet A", "", 500_000, "Spending")])).toBe(
      "**Yes, it came out of what you earned.** ₱2,000.00 went into savings in 2026 so far, 20% of the ₱10,000.00 that came in, and spending stayed under that at ₱5,000.00. That is ₱1,000.00 a month on average.",
    );
    expect(say([...paid, row(4, "2026-10-05", "Spending", "Wallet A", "", 1_100_000, "Spending")])).toMatch(/^\*\*Only partly\.\*\*.*₱1,000\.00 more than came in/);
    expect(say(paid.slice(0, 1))).toMatch(/^\*\*Not yet\.\*\*/);
    expect(say(paid.slice(1))).toMatch(/^Nothing came in/);
  });
});

describe("savings, month by month", () => {
  const now = "2026-11-05";
  const spent = (n: number, date: string, amount: number): Transaction => ({ ...t(n, date, "Spending", "Wallet A", "", amount), category: "Spending", item: "Food" });
  const all = [...rows, t(6, "2026-09-02", "Revenue", "", "Wallet A", 100_000), spent(7, "2026-10-12", 30_000), spent(8, "2026-09-20", 20_000)];
  const say = (q: string, over: readonly Transaction[] = all): string => savedMonthsWords(readSavedMonths(q, now)!, { rows: over, transactions: over, wallets, savings: ["Bank (Savings)"], asOf: now });

  it.each([
    ["which month did I save the most", "most"],
    ["what month did I save the least?", "least"],
    ["how much did I save every month", null],
    ["do I save anything every month", null],
    ["how much do I save a month", null],
    ["how much did I save each month in 2026", null],
  ])("%s", (q, end) => expect(readSavedMonths(q, now)).toEqual({ year: 2026, end }));
  it.each(["how much did I save this month", "how much can I save a month", "I want to save 500 a month", "how much should I save every month", "which month did I spend the most", "save 500 every month"])("leaves %s", (q) => expect(readSavedMonths(q, now)).toBeNull());

  it("names the month, by what stayed in savings, beside what it left over", () => {
    const w = say("which month did I save the most");
    // Only October and September are over: 1,000.00 in and 400.00 back out in October.
    expect(w.startsWith("**October 2026 is the month you saved the most: ₱600.00 into savings**, and ₱300.00 more went out than came in that month.")).toBe(true);
    expect(w).toContain("| September | ₱0.00 | ₱0.00 | ₱800.00 |");
    expect(w).toContain("| October | ₱1,000.00 | ₱400.00 | −₱300.00 |");
    expect(w).toContain("| November so far | ₱1,500.00 | ₱0.00 | ₱10,002.96 |");
    expect(w).toContain("In October, more went out than came in even so");
  });
  it("says a tie, never the first of them", () => {
    const even = ["2026-08-04", "2026-09-04", "2026-10-04"].map((d, i) => t(i + 1, d, "Transfer", "Wallet A", "Bank (Savings)", 50_000));
    expect(say("which month did I save the most", even)).toContain("**No month stands out: every full month of 2026 was the same, ₱500.00 into savings.**");
    expect(say("which month did I save the most", [...even, spent(4, "2026-07-02", 100)])).toContain("**August, September and October 2026 tie, ₱500.00 into savings each.**");
  });
  it("counts the months it happened in, and says so when it never did", () => {
    expect(say("do I save anything every month")).toContain("**Not every month: money went into savings in 2 of 3 months of 2026**, about ₱700.00 a month");
    expect(say("how much do I save a month", [spent(1, "2026-10-02", 100)])).toContain("**Nothing was moved into savings in 2026 so far.**");
    expect(savedMonthsWords({ year: 2024, end: null }, { rows: all, transactions: all, wallets, savings: [], asOf: now })).toBe("No entry is on record in 2024, so there is nothing to work it out from.");
  });
});
