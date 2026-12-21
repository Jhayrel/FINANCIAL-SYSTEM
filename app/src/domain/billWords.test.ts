/**
 * The everyday word for a bill whose name on the list is a brand.
 *
 * "internet 1500 from maya bank" read as nothing and "paid electricity 1800"
 * as spending with no item (owner, 21 December 2026), because the bills are
 * named after the provider. Invented names and figures throughout.
 */

import { describe, expect, it } from "vitest";

import { readEntry, recurringIn } from "./readEntry";
import type { ReferenceLists, Transaction } from "./types";

const reference: ReferenceLists = {
  wallets: ["Gcash", "Maya", "Cash"],
  savings: ["Maya Bank (Savings)"],
  bills: ["Skyline Fiber Plan", "City Power Bill", "Mobile Postpaid"],
  subscriptions: ["Music Plus"],
  revenueCategories: ["Allowance"],
  spendingTypes: [
    { name: "Food", remark: "Meals, snacks, drinks" },
    { name: "Home Needs", remark: "Things for the house" },
  ],
  credits: [],
};

const read = (text: string, rows: readonly Transaction[] = []) => readEntry(text, rows, reference, "2026-12-21");
const bills = [...reference.bills, ...reference.subscriptions];

describe("bill words", () => {
  it("finds the one bill of the kind named in everyday words", () => {
    expect(recurringIn("internet 1500 from maya", bills)).toBe("Skyline Fiber Plan");
    expect(recurringIn("wifi 1500 gcash", bills)).toBe("Skyline Fiber Plan");
    expect(recurringIn("paid electricity 1800", bills)).toBe("City Power Bill");
    expect(recurringIn("kuryente 900 cash", bills)).toBe("City Power Bill");
    expect(recurringIn("meralco 900 cash", bills)).toBe("City Power Bill");
  });

  it("never takes a thing bought for the bill", () => {
    expect(recurringIn("electric fan 1500 cash", bills)).toBe("");
    expect(recurringIn("wifi router 1200 maya", bills)).toBe("");
    expect(recurringIn("internet cafe 20 cash", bills)).toBe("");
  });

  it("asks rather than guesses when two bills are of the kind", () => {
    expect(recurringIn("internet 1500 maya", ["Skyline Fiber Plan", "Home Internet Backup"])).toBe("");
  });

  it("makes a whole entry with no verb", () => {
    const r = read("internet 1500 from maya bank");
    expect(r.draft.flow).toBe("Spending");
    expect(r.draft.category).toBe("Bills");
    expect(r.draft.item).toBe("Skyline Fiber Plan");
    expect(r.draft.amount).toBe(150000);
    expect(r.draft.fromWallet).toBe("Maya Bank (Savings)");
  });

  it("fills the item when a verb is there", () => {
    const r = read("paid electricity 1800 gcash");
    expect(r.draft.item).toBe("City Power Bill");
    expect(r.draft.category).toBe("Bills");
    expect(r.draft.amount).toBe(180000);
  });

  it("does not book a thing bought as the bill its past rows share a word with", () => {
    const row = (id: string, date: string): Transaction =>
      ({
        id,
        recordNumber: 1,
        date,
        type: "Spending",
        category: "Bills",
        item: "City Power Bill",
        description: "Electric payment",
        fromWallet: "Maya",
        toWallet: "",
        amount: 90000,
        fee: 0,
        total: 90000,
        status: "Paid",
        notes: "",
      }) as unknown as Transaction;
    const rows = [row("a", "2026-10-05"), row("b", "2026-11-05")];
    expect(read("electric fan 1500 cash", rows).draft.item).not.toBe("City Power Bill");
    expect(read("paid electric bill 900 maya", rows).draft.item).toBe("City Power Bill");
  });
});
