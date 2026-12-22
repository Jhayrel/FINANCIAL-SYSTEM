/**
 * Every kind of spending a month had, for the Dashboard's list that shows as
 * many as there is room for (22 December 2026). Invented rows.
 */
import { describe, expect, it } from "vitest";

import { arrivingBalance, emptyDraft, runningBalance } from "./entry";
import { monthBrief } from "./monthPlan";
import type { ReferenceLists, Transaction } from "./types";

const reference: ReferenceLists = {
  wallets: ["Cash", "Wallet B"],
  savings: ["Savings Bank"],
  bills: ["Water"],
  subscriptions: ["Netflix"],
  revenueCategories: ["Salary"],
  spendingTypes: ["Food", "Transport", "Pets", "Gas", "Repairs", "Fun", "Gifts"].map((name) => ({ name, remark: "" })),
};
let n = 0;
const row = (date: string, item: string, amount: number, over: Partial<Transaction> = {}): Transaction => {
  n += 1;
  return { id: `k${n}`, recordNumber: n, date, type: "Spending", fromWallet: "Cash", toWallet: "", category: "Spending", item, description: "", amount, fee: 0, total: amount, notes: "", status: "Paid", ...over };
};
const ledger: Transaction[] = [
  row("2026-07-01", "Salary", 900_000, { type: "Revenue", category: "Revenue", fromWallet: "", toWallet: "Cash" }),
  row("2026-07-03", "Gifts", 50_000),
  row("2026-07-04", "Food", 40_000),
  ...["Food", "Transport", "Pets", "Gas", "Repairs", "Fun"].map((item, i) => row(`2026-08-0${i + 1}`, item, 60_000 - i * 5_000)),
  row("2026-08-10", "", 15_000, { type: "Transfer", category: "Transfer", toWallet: "Wallet B", amount: 100_000, fee: 1_500, total: 101_500 }),
];
const brief = monthBrief({ transactions: ledger, reference, budgets: {} as never, debts: [], year: 2026, month: 8, asOf: "2026-08-29" });

describe("every kind of the month", () => {
  it("starts with the largest ones the short list has, in the same order and with the same figures", () => {
    expect(brief.allKinds.slice(0, brief.kinds.length)).toEqual(brief.kinds);
    const spent = brief.allKinds.map((k) => k.amount).filter((a) => a > 0);
    expect(spent).toEqual([...spent].sort((a, b) => b - a));
  });

  it("adds up to what went out", () => {
    expect(brief.allKinds.reduce((s, k) => s + k.amount, 0)).toBe(brief.wentOut);
  });

  it("ends with a kind last month had and this one has not yet, at zero", () => {
    expect(brief.allKinds.at(-1)).toEqual({ name: "Gifts", amount: 0, lastMonth: 50_000 });
    expect(new Set(brief.allKinds.map((k) => k.name)).size).toBe(brief.allKinds.length);
  });
});

describe("both ends of a transfer, before it is saved", () => {
  const draft = { ...emptyDraft("2026-08-29"), flow: "Transfer" as const, fromWallet: "Cash", toWallet: "Wallet B", amount: 20_000, fee: 1_000 };

  it("the amount arrives, and the fee only leaves", () => {
    expect(arrivingBalance(draft, ledger)).toEqual({ wallet: "Wallet B", before: 100_000, after: 120_000 });
    const leaves = runningBalance(draft, ledger)!;
    expect(leaves.before - leaves.after).toBe(21_000);
  });

  it("nothing arrives when it leaves your accounts, or for anything but a transfer", () => {
    expect(arrivingBalance({ ...draft, toWallet: "" }, ledger)).toBeNull();
    expect(arrivingBalance({ ...draft, toWallet: "Cash" }, ledger)).toBeNull();
    expect(arrivingBalance({ ...draft, flow: "Spending" }, ledger)).toBeNull();
  });

  it("editing one counts it once", () => {
    const saved = ledger.at(-1)!;
    expect(arrivingBalance({ ...draft, amount: 100_000 }, ledger, saved.id)).toEqual({ wallet: "Wallet B", before: 0, after: 100_000 });
  });
});
