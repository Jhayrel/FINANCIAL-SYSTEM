/** "What did I save this month?" answered from the ledger (3 November 2026). Invented rows. */
import { describe, expect, it } from "vitest";

import { readSavedAsk, readSavedGood, savedAnswer, savedGoodAgain, savedGoodWords } from "./savedAsk";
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
      "**Yes, it came out of what you earned.** \u20b12,000.00 went into savings in 2026 so far, 20% of the \u20b110,000.00 that came in, and spending stayed under that at \u20b15,000.00. That is \u20b11,000.00 a month on average.",
    );
    expect(say([...paid, row(4, "2026-10-05", "Spending", "Wallet A", "", 1_100_000, "Spending")])).toMatch(/^\*\*Only partly\.\*\*.*\u20b11,000\.00 more than came in/);
    expect(say(paid.slice(0, 1))).toMatch(/^\*\*Not yet\.\*\*/);
    expect(say(paid.slice(1))).toMatch(/^Nothing came in/);
  });
});
