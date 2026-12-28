/**
 * A budget raised to make room is noticed and said, and an honest change is
 * left alone (owner, 21 December 2026). Invented figures throughout.
 */

import { describe, expect, it } from "vitest";

import { budgetRaises, raiseQuestion, raisesFromSave, raiseWords } from "./budgetRaise";
import { saveTracks } from "./budgetLock";
import { formatMoney } from "./money";
import type { BudgetRevision, BudgetYear, MonthlyAmounts, Transaction } from "./types";

let n = 0;
const spend = (date: string, amount: number, category: Transaction["category"] = "Spending"): Transaction => {
  n += 1;
  return {
    id: `r${n}`,
    recordNumber: n,
    date,
    type: "Spending",
    fromWallet: "Cash",
    toWallet: "",
    category,
    item: category === "Bills" ? "Water" : "Food",
    description: "",
    fee: 0,
    notes: "",
    status: "Paid",
    amount,
    total: amount,
  };
};

const twelve = (december: number): MonthlyAmounts => [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, december] as unknown as MonthlyAmounts;

/** December with a spending budget of `now`, after the changes given. */
const plan = (now: number, revisions: BudgetRevision[], bills = 100_000): BudgetYear => ({
  spending: twelve(now),
  billsSubs: twelve(bills),
  revisions: { "12": revisions },
});

const raise = (at: string, was: number, now: number, bills = { was: 100_000, now: 100_000 }): BudgetRevision => ({
  at,
  what: "tracks",
  spending: now,
  billsSubs: bills.now,
  wasSpending: was,
  wasBillsSubs: bills.was,
  when: "open",
});

// ₱2,880.00 spent by 20 December against ₱3,000.00, then ₱300.00 more.
const ledger = [spend("2026-12-05", 150_000), spend("2026-12-18", 138_000), spend("2026-12-21", 30_000)];

describe("a budget raised to make room", () => {
  it("is noticed when it was raised near its line, with the month said against the budget it had", () => {
    const found = budgetRaises({ plan: plan(350_000, [raise("2026-12-20T10:00:00", 300_000, 350_000)]), year: 2026, month: 12, transactions: ledger });
    expect(found).toHaveLength(1);
    expect(found[0]?.before).toBe(300_000);
    expect(raiseWords(found, 12, formatMoney)).toEqual([
      "The spending budget was raised on December 20, from ₱3,000.00 to ₱3,500.00, when 96% of it was spent. Against the ₱3,000.00 it had, December is ₱180.00 over.",
    ]);
  });

  it("is said as already over when it was past its line", () => {
    const found = budgetRaises({ plan: plan(350_000, [raise("2026-12-21T20:00:00", 300_000, 350_000)]), year: 2026, month: 12, transactions: ledger });
    expect(raiseWords(found, 12, formatMoney)[0]).toMatch(/when it was already ₱180\.00 over/);
  });

  it("asks before saving, and the question can be answered either way", () => {
    const before = plan(300_000, []);
    const saved = saveTracks(before, 2026, 12, { spending: 350_000, billsSubs: 100_000 }, "month", "2026-12-20", "2026-12-20T10:00:00");
    const added = raisesFromSave({ before, after: saved.plan, year: 2026, month: 12, transactions: ledger });
    expect(added).toHaveLength(1);
    const q = raiseQuestion(added[0]!, 12, formatMoney);
    expect(q.title).toBe("Raise December's spending budget?");
    expect(q.body).toMatch(/^₱2,880\.00 of its ₱3,000\.00 is spent\. Raising it to ₱3,500\.00 adds ₱500\.00, leaving ₱620\.00 to spend\./);
    expect(q.keep).toBe("Keep ₱3,000.00");
  });

  it("never says the money is there when the raise only reaches what is spent", () => {
    const before = plan(200_000, []);
    const saved = saveTracks(before, 2026, 12, { spending: 288_000, billsSubs: 100_000 }, "month", "2026-12-20", "2026-12-20T10:00:00");
    const [added] = raisesFromSave({ before, after: saved.plan, year: 2026, month: 12, transactions: ledger });
    const body = raiseQuestion(added!, 12, formatMoney, 0).body;
    expect(body).toContain("exactly what is spent");
    expect(body).toContain("It adds nothing to spend, and nothing in your wallets is free after the bills and debt still to pay.");
    expect(body).not.toMatch(/still ₱0\.00 over|the money is there/);
  });
});

describe("an honest change is left alone", () => {
  it("a raise with room to spare: an adjustment", () => {
    // ₱1,500.00 of ₱3,000.00 by 10 December.
    expect(budgetRaises({ plan: plan(350_000, [raise("2026-12-10T09:00:00", 300_000, 350_000)]), year: 2026, month: 12, transactions: ledger })).toEqual([]);
  });

  it("lowering a budget, however late", () => {
    expect(budgetRaises({ plan: plan(250_000, [raise("2026-12-21T20:00:00", 300_000, 250_000)]), year: 2026, month: 12, transactions: ledger })).toEqual([]);
  });

  it("setting a budget for the first time: setup", () => {
    expect(budgetRaises({ plan: plan(350_000, [raise("2026-12-21T20:00:00", 0, 350_000)]), year: 2026, month: 12, transactions: ledger })).toEqual([]);
  });

  it("a raise put back later", () => {
    const back = { ...raise("2026-12-21T21:00:00", 350_000, 300_000) };
    expect(budgetRaises({ plan: plan(300_000, [raise("2026-12-20T10:00:00", 300_000, 350_000), back]), year: 2026, month: 12, transactions: ledger })).toEqual([]);
  });

  it("a month set ahead, before it began: planning", () => {
    expect(budgetRaises({ plan: plan(350_000, [raise("2026-11-28T10:00:00", 300_000, 350_000)]), year: 2026, month: 12, transactions: ledger })).toEqual([]);
  });

  it("lowered by mistake and put back: no raise", () => {
    const down = raise("2026-12-20T10:00:00", 300_000, 250_000);
    const back = raise("2026-12-20T10:00:18", 250_000, 300_000);
    expect(budgetRaises({ plan: plan(300_000, [down, back]), year: 2026, month: 12, transactions: ledger })).toEqual([]);
  });

  it("an edit to a closed month, which carries its own reason", () => {
    const closed: BudgetRevision = { ...raise("2027-01-20T10:00:00", 300_000, 350_000), when: "closed", reason: "Typed the wrong figure" };
    expect(budgetRaises({ plan: plan(350_000, [closed]), year: 2026, month: 12, transactions: ledger })).toEqual([]);
  });
});

describe("said gently when it is usually a real adjustment", () => {
  it("moved from bills and subscriptions, the total unchanged", () => {
    const moved = raise("2026-12-20T10:00:00", 300_000, 350_000, { was: 100_000, now: 50_000 });
    const found = budgetRaises({ plan: plan(350_000, [moved], 50_000), year: 2026, month: 12, transactions: ledger });
    expect(found[0]?.raises[0]?.moved).toBe(true);
    expect(raiseWords(found, 12, formatMoney)[0]).toMatch(/It came from the bills and subscriptions budget, so the two together did not grow\./);
  });

  it("brought up to a usual month's spending", () => {
    const usual = [spend("2026-09-10", 360_000), spend("2026-10-10", 370_000), spend("2026-11-10", 380_000)];
    const found = budgetRaises({ plan: plan(350_000, [raise("2026-12-20T10:00:00", 300_000, 350_000)]), year: 2026, month: 12, transactions: [...usual, ...ledger] });
    expect(found[0]?.usual).toBe(370_000);
    expect(raiseWords(found, 12, formatMoney)[0]).toMatch(/no more than a usual month's ₱3,700\.00, so it reads as setting it right/);
  });

  it("kept within what had come in that month", () => {
    const pay: Transaction = { ...spend("2026-12-15", 500_000), type: "Revenue", category: "Revenue" as Transaction["category"], item: "Salary", fromWallet: "", toWallet: "Cash" };
    const found = budgetRaises({ plan: plan(350_000, [raise("2026-12-20T10:00:00", 300_000, 350_000)]), year: 2026, month: 12, transactions: [...ledger, pay] });
    expect(found[0]?.raises[0]?.withinIncome).toBe(true);
    expect(raiseWords(found, 12, formatMoney)[0]).toMatch(/₱5,000\.00 had come in by then, more than both budgets together\./);
  });

  it("a month that has ended says was, not is", () => {
    const found = budgetRaises({ plan: plan(350_000, [raise("2026-12-20T10:00:00", 300_000, 350_000)]), year: 2026, month: 12, transactions: ledger });
    expect(raiseWords(found, 12, formatMoney, true)[0]).toMatch(/December was ₱180\.00 over\.$/);
  });

  it("raised twice: said once, with the count", () => {
    const found = budgetRaises({
      plan: plan(400_000, [raise("2026-12-20T10:00:00", 300_000, 350_000), raise("2026-12-21T20:00:00", 350_000, 400_000)]),
      year: 2026,
      month: 12,
      transactions: [...ledger, spend("2026-12-21", 20_000)],
    });
    expect(raiseWords(found, 12, formatMoney)[0]).toMatch(/^The spending budget was raised 2 times in December, from ₱3,000\.00 to ₱4,000\.00/);
  });
});
