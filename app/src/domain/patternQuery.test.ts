/** A pattern in the bell opens the entries it is about (owner, 17 November 2026). Invented findings. */
import { describe, expect, it } from "vitest";

import { amountTerm, financeAlerts, patternQuery, walletMonthQuery } from "./alerts";
import { matchesSearch, parseSearch } from "./search";
import type { Transaction } from "./types";

describe("the entries a pattern is about", () => {
  it("a long gap: that kind of entry", () => {
    expect(patternQuery({ id: "streak-Money Send", detail: "" })).toBe("Money Send");
  });
  it("a wallet that keeps reaching zero: that wallet", () => {
    expect(patternQuery({ id: "zeroes-Wallet B", detail: "" })).toBe("Wallet B");
  });
  it("money that left quickly: the day it arrived", () => {
    expect(patternQuery({ id: "velocity-2026-11-05", detail: "" })).toBe("2026-11-05");
  });
  it("spending that shifted: the kind that rose", () => {
    expect(patternQuery({ id: "migration", detail: "Food fell by PHP 500.00 while Treat rose by PHP 800.00. It moved." })).toBe("Treat");
  });
  it("rows with no category: none to search for", () => {
    expect(patternQuery({ id: "uncategorised", detail: "" })).toBeUndefined();
  });
  it("a long gap that ended: the one entry that ended it", () => {
    expect(patternQuery({ id: "streak-Home Needs", detail: "", on: "2026-11-19" })).toBe("Home Needs 2026-11-19");
  });
});

/*
 * The bell opened the Database on every row a wallet ever had, which reads as
 * pointing nowhere (owner, 13 December 2026). Invented rows.
 */
describe("what the bell opens is the rows it is about", () => {
  const row = (recordNumber: number, date: string, fromWallet: string, item: string, total: number): Transaction =>
    ({ id: `t${recordNumber}`, recordNumber, date, type: "Spending", category: "Spending", item, description: "", fromWallet, toWallet: "", amount: total, fee: 0, total, status: "Paid", notes: "" }) as Transaction;
  const ledger = [row(1, "2026-10-03", "Wallet A", "Food", 12000), row(2, "2026-11-04", "Wallet A", "Food", 12000), row(3, "2026-11-04", "Wallet A", "Food", 12000), row(4, "2026-11-09", "Wallet B", "Travel", 5000)];
  const hits = (q: string): number[] => ledger.filter((t) => matchesSearch(t, parseSearch(q))).map((t) => t.recordNumber);

  it("a low wallet: this month's rows of it, not every one", () => {
    expect(hits(walletMonthQuery("Wallet A", "2026-11-20"))).toEqual([2, 3]);
  });
  it("an exact figure, worked in centavos", () => {
    expect(amountTerm(12000)).toBe("p120.00");
    expect(amountTerm(1005)).toBe("p10.05");
    expect(hits(`2026-11-04 ${amountTerm(12000)}`)).toEqual([2, 3]);
  });
});

describe("a bill due names the bill, so the bell can fill the form", () => {
  it("carries the bill with its last amount", () => {
    const found = financeAlerts({
      transactions: [],
      accounts: [],
      budgets: {},
      debts: [],
      bills: [{ item: "Internet", category: "Bills", lastPaid: "2026-10-21", lastAmount: 70000, nextDue: "2026-11-21", rhythm: "monthly", daysToDue: 0, paidThisMonth: false } as never],
      lowBalanceThreshold: 0,
      asOf: "2026-11-21",
    });
    const today = found.find((a) => a.id === "bills-today");
    expect(today?.bills).toEqual([{ item: "Internet", category: "Bills", amount: 70000 }]);
  });
});
