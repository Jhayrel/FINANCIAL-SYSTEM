import { describe, expect, it } from "vitest";

import { claimNote, type ClaimContext } from "./claimCheck";
import type { Transaction } from "./types";

const row = (recordNumber: number, date: string, item: string, amount: number, over: Partial<Transaction> = {}): Transaction =>
  ({ id: `r${recordNumber}`, recordNumber, date, type: "Spending", fromWallet: "Cash", toWallet: "", category: "Spending", item, description: "", status: "Paid", notes: "", amount, fee: 0, total: amount, ...over }) as Transaction;

const transactions = [
  row(41, "2026-07-03", "Food", 41000),
  row(42, "2026-07-20", "Transport", 30000),
  row(45, "2026-08-02", "Food", 12000),
  row(46, "2026-08-04", "Food", 15050),
  row(47, "2026-08-05", "Transport", 52200),
  row(48, "2026-08-09", "Pets", 61000),
];
const ctx: ClaimContext = { transactions, spending: ["Food", "Transport", "Pets"], income: ["Salary"], asOf: "2026-08-29" };
const note = (s: string): string => claimNote(s, ctx);

describe("what an answer says about an entry", () => {
  it("passes an entry with its own amount and day", () => {
    expect(note("Your last one is #0048 (₱610.00, Aug 9, 2026). Before it #0047 for PHP 522.00 on Aug 5.")).toBe("");
  });
  it("names the right amount when it was given another", () => {
    expect(note("The largest is #0046, ₱610.00.")).toBe("#0046 is ₱150.50, not ₱610.00.");
    expect(note("You spent ₱120.00 (#0048) on it.")).toBe("#0048 is ₱610.00, not ₱120.00.");
  });
  it("names the right day", () => {
    expect(note("That was #0045 on August 9.")).toBe("#0045 is dated August 2, 2026.");
  });
  it("says an entry it made up is not there, and leaves one in the bin alone", () => {
    expect(note("See #0999.")).toBe("There is no #0999 in your entries.");
    expect(claimNote("See #0999.", { ...ctx, binned: [999] })).toBe("");
  });
  it("does not read a difference, a change or a count as the entry's amount", () => {
    expect(note("#0046 ₱30.50 more than the one before it.")).toBe("");
    expect(note("#0046, ₱30.50 above your usual.")).toBe("");
    expect(note("#0046 from ₱150.50 to ₱500.00.")).toBe("");
    expect(note("Changed #0046 ₱500.00 to ₱150.50.")).toBe("");
    expect(note("There is no #0999 in the ledger.")).toBe("");
  });
});

describe("what a list says of each kind", () => {
  it("passes totals of any month, the year or everything", () => {
    expect(note("- Food: ₱270.50 (18%), 2 entries\n- Transport: ₱522.00\n- Pets: ₱610.00, 1 entry")).toBe("");
    expect(note("- Food: ₱680.50\n- Transport: ₱822.00")).toBe("");
  });
  it("catches two kinds given each other's totals", () => {
    expect(note("- Food: ₱522.00\n- Transport: ₱270.50")).toBe("₱522.00 is Transport in August 2026, not Food, which is ₱270.50.\n₱270.50 is Food in August 2026, not Transport, which is ₱522.00.");
  });
  it("catches a wrong count of entries", () => {
    expect(note("- Food: ₱270.50, across 9 entries\n- Pets: ₱610.00")).toBe("Food in August 2026 is 2 entries, not 9.");
  });
  it("catches shares that cannot be of one whole", () => {
    expect(note("- Food: ₱270.50 (60%)\n- Transport: ₱522.00 (20%)")).toContain("do not fit its amounts");
    expect(note("- Food: ₱270.50 (19%)\n- Transport: ₱522.00 (37%)\n- Pets: ₱610.00 (43%)")).toBe("");
  });
  it("leaves a proposed budget alone when a figure in it happens to be another kind's month", () => {
    // Pets cost ₱610.00 in August; ₱610.00 for Food here is what is proposed for next month.
    expect(note("For September:\n- Food: ₱610.00\n- Transport: ₱500.00\n- Pets: ₱200.00")).toBe("");
    // Among August's own totals, the same figure is a slip.
    expect(note("In August:\n- Food: ₱610.55\n- Transport: ₱522.00")).toBe("");
  });
  it("leaves budgets, plans and names it does not know alone", () => {
    expect(note("- Food: ₱3,000.00\n- Transport: ₱1,500.00")).toBe("");
    expect(note("- Safe to spend: ₱522.00\n- Rent: ₱610.00")).toBe("");
  });
});
