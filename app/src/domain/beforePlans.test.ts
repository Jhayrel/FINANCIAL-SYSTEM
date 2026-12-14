/**
 * Safe to spend with nothing held back for plans or allocations, beside the
 * figure itself. The owner, 8 December 2026: plans made in advance for money
 * not received yet left safe to spend at zero, "but now I cannot see my
 * actual usable". Every name and figure here is invented.
 */
import { describe, expect, it } from "vitest";

import { formatMoney } from "./money";
import { beforePlansLabel, monthBrief, notCoveredYet, shortfallWords } from "./monthPlan";
import { linkPayments, makePlan, type Plan } from "./planner";
import { asksBeforePlans, asksSafeToSpend, safeWords } from "./safeAsk";
import type { Budgets, ReferenceLists, Transaction } from "./types";

const asOf = "2026-11-14";
let n = 0;
const row = (o: Partial<Transaction>): Transaction =>
  ({ id: `b${(n += 1)}`, recordNumber: 7000 + n, date: asOf, type: "Spending", category: "Spending", item: "Groceries", fromWallet: "Wallet A", toWallet: "", description: "", amount: 0, fee: 0, total: 0, notes: "", status: "Paid", ...o }) as Transaction;
const income = row({ id: "in", date: "2026-11-01", type: "Revenue", category: "Revenue", item: "Pay", fromWallet: "", toWallet: "Wallet A", amount: 500_000, total: 500_000 });
const plan = (o: Partial<Plan> = {}): Plan => ({ ...makePlan({ title: "Groceries", amount: 200_000, due: "2026-11-30", dueKind: "day", item: "Groceries", wallet: "Wallet A", need: true, setAside: true, notes: "" }, "2026-11-10", "owner", "plan-groceries"), ...o });
const reference = (plans: Plan[]): ReferenceLists => ({ wallets: ["Wallet A"], savings: [], bills: [], subscriptions: [], revenueCategories: ["Pay"], spendingTypes: [{ name: "Groceries", remark: "" }], plans }) as unknown as ReferenceLists;
const brief = (plans: Plan[], rows: Transaction[] = [income], on = asOf) =>
  monthBrief({ transactions: rows, reference: reference(plans), budgets: {} as Budgets, debts: [], year: Number(on.slice(0, 4)), month: Number(on.slice(5, 7)), asOf: on });

describe("safe to spend before plans", () => {
  it("adds back what the plans hold, and leaves safe to spend as it was", () => {
    const safe = brief([plan()]).safe;
    expect(safe?.safe).toBe(300_000);
    expect(safe?.reservedPlans).toBe(200_000);
    expect(safe?.beforePlans).toEqual({ plans: 200_000, allocations: 0, held: 200_000, safe: 500_000, perDay: Math.floor(500_000 / 30), perDayAfter: Math.floor(500_000 / 30) });
  });

  it("is absent when nothing is held back, so every screen shows what it did before", () => {
    expect(brief([]).safe?.beforePlans).toBeUndefined();
    expect(brief([plan({ setAside: false })]).safe?.beforePlans).toBeUndefined();
    expect(brief([plan({ status: "skipped" })]).safe?.beforePlans).toBeUndefined();
  });

  it("counts a plan paid today as today's spending, since nothing was held for it here", () => {
    const paid = row({ id: "pay", amount: 50_000, total: 50_000 });
    const linked = linkPayments(plan(), ["pay"], [income, paid], asOf);
    const safe = brief([linked], [income, paid]).safe;
    // Safe to spend: held already, so not out of today's share.
    expect(safe?.spentToday).toBe(0);
    expect(safe?.reservedPlans).toBe(150_000);
    // Before plans: the 500.00 went today, past today's share of what there was.
    expect(safe?.beforePlans?.safe).toBe(450_000);
    expect(safe?.beforePlans?.perDay).toBe(0);
  });

  it("adds back a plan among next month's first days too", () => {
    const early = plan({ id: "plan-rent", title: "Rent share", amount: 100_000, due: "2026-12-02", item: "Groceries" });
    const safe = brief([early], [{ ...income, date: "2026-11-01" }], "2026-11-28").safe;
    expect(safe?.reservedAhead).toBe(100_000);
    expect(safe?.beforePlans?.plans).toBe(100_000);
    expect(safe?.beforePlans?.safe).toBe((safe?.safe ?? 0) + 100_000);
  });

  it("is absent when the bills alone take everything, and the warning says the bills are short", () => {
    const power = row({ id: "power", date: "2026-10-20", category: "Bills", item: "Power", amount: 90_000, total: 90_000 });
    const pay = { ...income, id: "small", amount: 100_000, total: 100_000 };
    const ref = { ...reference([plan({ amount: 20_000 })]), bills: ["Power"] } as ReferenceLists;
    const b = monthBrief({ transactions: [pay, power], reference: ref, budgets: {} as Budgets, debts: [], year: 2026, month: 11, asOf });
    expect(b.safe?.safe).toBe(0);
    expect(b.safe?.beforePlans).toBeUndefined();
    expect(b.warnings.join(" ")).toContain("more than your wallets hold");
  });

  it("says the bills are covered when only a plan is short", () => {
    const b = brief([plan({ amount: 600_000 })]);
    expect(b.safe?.safe).toBe(0);
    expect(b.safe?.beforePlans?.safe).toBe(500_000);
    const said = b.warnings.join(" ");
    expect(said).toContain("After this month's bills, ₱5,000.00 is left: ₱1,000.00 short of the ₱6,000.00 for plans. That part waits for money still to come.");
    expect(said).not.toContain("more than your wallets hold");
    // The chat says the same.
    expect(safeWords(b)).toContain("₱1,000.00 short of the ₱6,000.00 for plans");
    // The Dashboard says the shortfall in words under its column: wallets less everything due, short by what is not covered yet.
    const s = b.safe!;
    expect(s.wallets - s.reservedBills - s.reservedDebt - s.reservedPlans - (s.reservedAllocations ?? 0) - s.reservedAhead + notCoveredYet(s)).toBe(s.safe);
    expect(notCoveredYet(s)).toBe(100_000);
    expect(shortfallWords(s, formatMoney)).toBe("Your wallets are ₱1,000.00 short of everything due this month. That part waits for money still to come.");
    expect(shortfallWords({ ...s, free: 0 }, formatMoney)).toBe("");
    expect(shortfallWords({ ...s, reservedAhead: 5_000, lastsUntil: "2026-12-12" }, formatMoney)).toContain("short of everything due by December 12.");
  });

  it("counts the shortfall in date order, as the Planner does: next month's first days wait too", () => {
    const early = plan({ id: "plan-early", title: "Rent share", amount: 50_000, due: "2026-12-02" });
    const b = brief([plan({ amount: 480_000 }), early], [income], "2026-11-28");
    const s = b.safe;
    expect(s?.reservedPlans).toBe(480_000);
    expect(s?.reservedAhead).toBe(50_000);
    // This month: 5,000.00 less 4,800.00 leaves 200.00, so this month's plan is covered; the early December one is not.
    expect(b.warnings.join(" ")).not.toContain("held for plans is");
    expect(b.warnings.join(" ")).toContain("not the ₱500.00 that falls due after it");
  });

  it("names only what is held back", () => {
    expect(beforePlansLabel({ plans: 1, allocations: 0 })).toBe("Before plans");
    expect(beforePlansLabel({ plans: 0, allocations: 1 })).toBe("Before allocations");
    expect(beforePlansLabel({ plans: 1, allocations: 1 })).toBe("Before plans and allocations");
  });
});

describe("asked in the chat", () => {
  it("is the safe to spend answer, with the figure beside it", () => {
    for (const q of ["how much is my usable without the plans", "what can I use without the allocation and plan", "show my actual usable balance without plans", "usable before plans", "money left excluding allocations"]) {
      expect(asksBeforePlans(q)).toBe(true);
      expect(asksSafeToSpend(q)).toBe(true);
    }
    const words = safeWords(brief([plan()]));
    expect(words).toContain("- Before plans, today: ₱166.66");
    expect(words).toContain("if the ₱2,000.00 set aside for plans waits for money still to come (₱5,000.00 until");
  });

  it("leaves plan changes and plan lists alone", () => {
    for (const q of ["add a plan for groceries", "remove the groceries plan", "what plans do I have", "move the groceries plan to December"]) expect(asksBeforePlans(q)).toBe(false);
  });
});
