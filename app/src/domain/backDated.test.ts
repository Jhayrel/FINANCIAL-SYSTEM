/**
 * A back-dated entry checked against the days after its own date, not only
 * today's balance (open item 14). Invented data.
 */
import { describe, expect, it } from "vitest";

import { checkDraft, emptyDraft, runningBalance } from "./entry";
import type { ReferenceLists, Transaction } from "./types";

const reference = {
  wallets: ["Cash"],
  savings: [],
  bills: [],
  subscriptions: [],
  revenueCategories: ["Allowance"],
  spendingTypes: [{ name: "Food", remark: "" }],
  credits: [],
} as ReferenceLists;

let n = 0;
const row = (date: string, type: "Revenue" | "Spending", amount: number): Transaction => {
  n += 1;
  return {
    id: `t-${n}`,
    recordNumber: n,
    date,
    type,
    fromWallet: type === "Spending" ? "Cash" : "",
    toWallet: type === "Revenue" ? "Cash" : "",
    category: type,
    item: type === "Revenue" ? "Allowance" : "Food",
    description: "",
    amount,
    fee: 0,
    total: amount,
    notes: "",
    status: "Paid",
  };
};

// ₱100 on the 1st, ₱80 spent on the 3rd (₱20 left), ₱500 in on the 10th.
const ledger = [row("2026-12-01", "Revenue", 10000), row("2026-12-03", "Spending", 8000), row("2026-12-10", "Revenue", 50000)];
const draft = (date: string, amount: number) => ({ ...emptyDraft(date), flow: "Spending" as const, category: "Spending" as const, item: "Food", fromWallet: "Cash", amount });

describe("a back-dated entry", () => {
  it("is caught when it takes a past day below zero, though today's balance holds", () => {
    const b = runningBalance(draft("2026-12-02", 5000), ledger)!;
    expect(b.after).toBe(52000 - 5000);
    expect(b.dips).toEqual({ day: "2026-12-03", after: -3000 });
    expect(b.goesNegative).toBe(true);
    const words = checkDraft(draft("2026-12-02", 5000), ledger, reference, [], "2026-12-21").warnings.map((w) => w.message);
    expect(words).toContain("This puts Cash at −₱30.00 at the close of December 3, 2026. Save anyway?");
  });

  it("is quiet when every day after it stays at zero or above", () => {
    const b = runningBalance(draft("2026-12-02", 2000), ledger)!;
    expect(b.dips).toBeUndefined();
    expect(b.goesNegative).toBe(false);
  });

  it("checks its own day when nothing else moved that day", () => {
    const b = runningBalance(draft("2026-12-05", 3000), ledger)!;
    expect(b.dips).toEqual({ day: "2026-12-05", after: -1000 });
  });

  it("does not repeat a day that was already below zero", () => {
    const already = [...ledger, row("2026-12-04", "Spending", 4000)];
    const b = runningBalance(draft("2026-12-05", 1000), already)!;
    expect(b.dips).toBeUndefined();
  });

  it("dated today, says today's figure as before", () => {
    const b = runningBalance(draft("2026-12-21", 60000), ledger)!;
    expect(b.after).toBe(-8000);
    const words = checkDraft(draft("2026-12-21", 60000), ledger, reference, [], "2026-12-21").warnings.map((w) => w.message);
    expect(words).toContain("This puts Cash at −₱80.00. Save anyway?");
  });
});
