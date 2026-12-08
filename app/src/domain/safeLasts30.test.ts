/**
 * Safe to spend has to last 30 days (owner, 2 December 2026: "what if you
 * still dont have income ... Fix the logic and improve it").
 *
 * Near a month's end the figure spread all the money over the few days
 * left, as if next month's bills would pay themselves. Now the money has to
 * last 30 days from today, today included, or to the month's end when that
 * is later, and what falls due in those days after the month ends is held
 * back too. Every figure here is invented.
 *
 * The month: ₱10,000.00 in on 1 November, ₱2,000.00 borrowed on a store
 * card due on the 6th, internet ₱1,200.00 paid on the 3rd and music ₱300.00
 * on the 20th, ₱1,000.00 of food. ₱9,500.00 in the wallet. On 28 November
 * the 30 days run to 27 December, and December's internet (3rd), the card
 * (6th) and music (20th) all fall in them: ₱3,500.00 held, ₱6,000.00 safe,
 * ₱200.00 a day.
 */
import { describe, expect, it } from "vitest";

import type { Debt } from "./debt";
import type { AllocationLine } from "./monthAllocation";
import {
  aheadLabel,
  budgetBeyondMoney,
  lastsUntilFor,
  lastsWords,
  monthBrief,
  nextMonthStart,
  safeOverDays,
  spendable,
  spreadWords,
  weekAhead,
  yesterdayOf,
} from "./monthPlan";
import { makePlan } from "./planner";
import { safeWords } from "./safeAsk";
import type { Budgets, IsoDate, ReferenceLists, Transaction } from "./types";

const reference: ReferenceLists = {
  wallets: ["Wallet"],
  savings: [],
  bills: ["Internet"],
  subscriptions: ["Music"],
  revenueCategories: ["Allowance"],
  spendingTypes: [{ name: "Food", remark: "" }],
};

const CARD: Debt = {
  id: "card",
  name: "Store card",
  kind: "payable",
  counterparty: "Store",
  openedDate: "2026-01-01",
  dueDay: 6,
  wallet: "Wallet",
  interestType: "none",
  interestRate: 0,
  archived: false,
} as Debt;

let n = 0;
const row = (over: Partial<Transaction>): Transaction => {
  n += 1;
  const amount = over.amount ?? 0;
  return {
    id: `s${n}`,
    recordNumber: n,
    date: "2026-11-01",
    type: "Spending",
    fromWallet: "Wallet",
    toWallet: "",
    category: "Spending",
    item: "Food",
    description: "",
    fee: 0,
    notes: "",
    status: "",
    ...over,
    amount,
    total: amount + (over.fee ?? 0),
  };
};

const income = (date: IsoDate, amount: number) => row({ date, type: "Revenue", fromWallet: "", toWallet: "Wallet", category: "Revenue", item: "Allowance", amount });
const ledger: Transaction[] = [
  income("2026-11-01", 1_000_000),
  row({ date: "2026-11-02", type: "Debt", fromWallet: "", toWallet: "Wallet", category: "", item: "Store card", description: "Purchase", amount: 200_000, debtId: "card", debtEffect: "draw" }),
  row({ date: "2026-11-03", category: "Bills", item: "Internet", amount: 120_000 }),
  row({ date: "2026-11-20", category: "Subscriptions", item: "Music", amount: 30_000 }),
  row({ date: "2026-11-10", amount: 100_000 }),
];

const at = (asOf: IsoDate, rows: Transaction[] = ledger, ref: ReferenceLists = reference, budgets: Budgets = {}, debts: Debt[] = [CARD]) =>
  monthBrief({ transactions: rows, reference: ref, budgets, debts, year: Number(asOf.slice(0, 4)), month: Number(asOf.slice(5, 7)), asOf });
const money = (c: number) => `₱${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;

describe("how long the money has to last", () => {
  it("is 30 days from today, today included, or to the month's end when that is later", () => {
    expect(lastsUntilFor("2026-11-28")).toBe("2026-12-27");
    expect(lastsUntilFor("2026-11-01")).toBe("2026-11-30");
    expect(lastsUntilFor("2026-12-01")).toBe("2026-12-31");
    expect(lastsUntilFor("2027-01-30")).toBe("2027-02-28");
    const safe = at("2026-11-28").safe!;
    expect(safe.lastsUntil).toBe("2026-12-27");
    expect(safe.daysLeft).toBe(30);
    expect(safe.monthDaysLeft).toBe(3);
    const early = at("2026-11-01").safe!;
    expect(early.daysLeft).toBe(30);
    expect(early.monthDaysLeft).toBe(30);
    expect(early.reservedAhead).toBe(0);
  });

  it("holds back what falls due in next month's first days: bills, subscriptions and debt payments", () => {
    const safe = at("2026-11-28").safe!;
    expect(safe.wallets).toBe(950_000);
    expect(safe.reservedBills).toBe(0);
    expect(safe.reservedDebt).toBe(0);
    expect(safe.ahead).toEqual([
      { kind: "bill", name: "Internet", amount: 120_000, dueOn: "2026-12-03" },
      { kind: "debt", name: "Store card", amount: 200_000, dueOn: "2026-12-06" },
      { kind: "bill", name: "Music", amount: 30_000, dueOn: "2026-12-20" },
    ]);
    expect(safe.reservedAhead).toBe(350_000);
    expect(safe.safe).toBe(600_000);
    expect(safe.perDay).toBe(20_000);
    expect(safe.perDayAfter).toBe(20_000);
  });

  it("says so, on the Dashboard, in the notes and in the chat", () => {
    const brief = at("2026-11-28");
    const safe = brief.safe!;
    expect(lastsWords(safe, 11)).toBe("until December 27");
    expect(lastsWords(at("2026-11-10").safe!, 11)).toBe("until December 9");
    expect(lastsWords(at("2026-11-01").safe!, 11)).toBe("until November ends");
    expect(spreadWords(safe)).toBe("the 30 days to December 27");
    expect(aheadLabel(safe, "2026-11-28")).toBe("Due 1 to 27 December");
    expect(brief.notes).toContain("Your wallets hold ₱9,500.00 and nothing more is due this month. Less the ₱3,500.00 that falls due after it, ₱6,000.00 is safe to spend until December 27.");
    expect(brief.notes.some((n) => n.startsWith("It has to last 30 days, not only the 3 days left in November"))).toBe(true);
    const words = safeWords(brief);
    expect(words).toContain("- Due after November ends, by December 27: −₱3,500.00 (Internet ₱1,200.00 on December 3, Store card ₱2,000.00 on December 6, Music ₱300.00 on December 20)");
    expect(words).toContain("- Safe until December 27: **₱6,000.00**");
    expect(words).toContain("split over the 30 days to December 27, including today: ₱200.00");
  });

  it("gives a week and a weekend past the month's end, which used to be cut at it", () => {
    const safe = at("2026-11-28").safe!;
    expect(weekAhead(safe)).toEqual({ days: 7, amount: 7 * 20_000 });
    const weekend = safeOverDays(safe, "2026-11-28", "2026-12-05", "2026-12-06");
    expect(weekend).toMatchObject({ from: "2026-12-05", to: "2026-12-06", days: 2, keeping: 40_000 });
  });

  it("has no cliff on the 1st: December starts about where November ended", () => {
    const last = at("2026-11-30").safe!;
    const first = at("2026-12-01").safe!;
    expect(last.perDay).toBe(20_000);
    // On the 1st the same ₱3,500.00 is this month's, now spread over December's 31 days.
    expect(first.reservedBills + first.reservedDebt).toBe(350_000);
    expect(first.safe).toBe(600_000);
    expect(first.perDay).toBe(Math.floor(600_000 / 31));
    expect(first.perDay).toBeGreaterThan(last.perDay * 0.9);
  });

  it("carries yesterday's unspent share across the month's end", () => {
    const input = { transactions: ledger, reference, budgets: {}, debts: [CARD], year: 2026, month: 12, asOf: "2026-12-01" };
    expect(yesterdayOf(input)).toEqual({ date: "2026-11-30", share: 20_000, spent: 0, unspent: 20_000 });
  });

  it("holds a bill still unpaid this month here and its next one there: two payments", () => {
    const unpaid = ledger.filter((t) => !(t.item === "Internet" && t.date === "2026-11-03"));
    const rows = [...unpaid, row({ date: "2026-10-03", category: "Bills", item: "Internet", amount: 120_000 })];
    const safe = at("2026-11-28", rows).safe!;
    expect(safe.reservedBills).toBe(120_000);
    expect(safe.ahead.filter((a) => a.name === "Internet")).toEqual([{ kind: "bill", name: "Internet", amount: 120_000, dueOn: "2026-12-03" }]);
  });

  it("does not hold a bill already entered for next month", () => {
    const rows = [...ledger, row({ date: "2026-12-03", category: "Bills", item: "Internet", amount: 120_000 })];
    const safe = at("2026-11-28", rows).safe!;
    expect(safe.ahead.some((a) => a.name === "Internet")).toBe(false);
    // Already out of the wallets, so the figure is the same.
    expect(safe.safe).toBe(600_000);
  });

  it("holds a plan counted in safe to spend that falls due in those days, and only those", () => {
    const counted = makePlan({ title: "Gift", amount: 50_000, due: "2026-12-10", item: "Food", wallet: "Wallet", need: true, setAside: true, notes: "" }, "2026-11-20", "owner", "p1");
    const notCounted = makePlan({ title: "Treat", amount: 40_000, due: "2026-12-11", item: "Food", wallet: "Wallet", need: false, setAside: false, notes: "" }, "2026-11-20", "owner", "p2");
    const later = makePlan({ title: "Shoes", amount: 70_000, due: "2026-12-28", item: "Food", wallet: "Wallet", need: false, setAside: true, notes: "" }, "2026-11-20", "owner", "p3");
    const safe = at("2026-11-28", ledger, { ...reference, plans: [counted, notCounted, later] }).safe!;
    expect(safe.ahead.filter((a) => a.kind === "plan")).toEqual([{ kind: "plan", name: "Gift", amount: 50_000, dueOn: "2026-12-10" }]);
    expect(safe.safe).toBe(550_000);
  });

  it("holds next month's allocation for the days it reaches, by days", () => {
    const line: AllocationLine = { id: "a1", month: "2026-12", name: "Groceries", kind: "Food", words: "", amount: 310_000, wallet: "Wallet", createdOn: "2026-11-20" };
    const safe = at("2026-11-28", ledger, { ...reference, allocations: [line] }).safe!;
    expect(safe.ahead.filter((a) => a.kind === "allocation")).toEqual([{ kind: "allocation", name: "Groceries", amount: Math.floor((310_000 * 27) / 31), dueOn: "2026-12-27" }]);
  });

  it("measures the budget against this month's share of the money, not all 30 days of it", () => {
    const budgets = { "2026": { spending: Array(12).fill(0).map((_, i) => (i === 10 ? 160_000 : 0)), billsSubs: Array(12).fill(0) } } as unknown as Budgets;
    const safe = at("2026-11-28", ledger, reference, budgets).safe!;
    // ₱600.00 left of the budget; this month's share of ₱6,000.00 over 30 days is 3 days of it, ₱600.00.
    expect(safe.untilMonthEnd).toBe(60_000);
    expect(safe.budgetLeft).toBe(60_000);
    expect(safe.limitedBy).toBe("wallets");
    expect(safe.budgetPerDay).toBe(20_000);
  });

  it("keeps next month's dues out of what the budget can spend", () => {
    const safe = at("2026-11-28").safe!;
    expect(spendable({ ...safe, reservedPlans: 10_000 })).toBe(950_000 - 350_000);
    expect(budgetBeyondMoney({ ...safe, budgetLeft: 700_000, reservedPlans: 10_000 })).toBe(700_000 - 600_000);
  });

  it("warns when the wallets cover this month but not next month's first days", () => {
    const brief = at("2026-11-28", [...ledger, row({ date: "2026-11-25", amount: 650_000 })]);
    expect(brief.safe?.free).toBe(300_000 - 350_000);
    expect(brief.safe?.safe).toBe(0);
    expect(brief.warnings).toContain(
      "Your wallets cover what is still due this month, but not the ₱3,500.00 that falls due after it, by December 27: that is ₱500.00 more than they hold, so nothing is safe to spend until money comes in.",
    );
  });

  it("counts income once it is in the wallets, never before", () => {
    const before = at("2026-11-28").safe!;
    const after = at("2026-11-28", [...ledger, income("2026-11-28", 300_000)]).safe!;
    expect(after.safe).toBe(before.safe + 300_000);
    expect(after.perDay).toBe(Math.floor(900_000 / 30));
  });

  it("starts next month from what is left after keeping to today's figure, its first days already held", () => {
    const input = { transactions: ledger, reference, budgets: {}, debts: [CARD], asOf: "2026-11-28" };
    const safe = at("2026-11-28").safe!;
    const next = nextMonthStart(input, safe);
    // Three days at ₱200.00 are kept to; December's own dues come off what is left.
    expect(next.keeping).toBe(60_000);
    expect(next.carried).toBe(950_000 - 60_000);
    expect(next.reservedBills + next.reservedDebt).toBe(350_000);
    expect(next.days).toBe(31);
    expect(next.safe).toBe(950_000 - 60_000 - 350_000);
    expect(money(next.perDay)).toBe(money(Math.floor(540_000 / 31)));
  });
});
