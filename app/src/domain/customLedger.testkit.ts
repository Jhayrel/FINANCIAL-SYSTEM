import type { Debt } from "./debt";
import type { ReferenceLists, Transaction } from "./types";

/**
 * One invented month, May 2026, with one row of every shape a ledger holds.
 * By hand, in pesos:
 *
 *   Food      120.00 cash, 305.00 with a 5.00 fee, 300.00 of a 500.00 trip that
 *             runs into June, 60.00 written off for someone      785.00
 *   Transport 50.00   Bills 999.00 + 150.00   Subscriptions 149.00
 *   Sent      510.00  Charges 90.00 + 45.00   Interest paid 40.00
 *   Fees      5.00 + 18.00 + 15.00 + 10.00 + 7.00 + 6.00           61.00
 *   Spending  785 + 50 + 1,149 + 149 + 510 + 135 + 40, and the
 *             46.00 of fees not inside those                    2,864.00
 *   Income    10,000.00 + 3.50 + 12.25                         10,015.75
 */
export const LISTS: ReferenceLists = {
  wallets: ["Cash", "Wallet A"],
  savings: ["Savings Bank", "Goal Jar"],
  bills: ["Home Internet", "Water"],
  subscriptions: ["Disney"],
  revenueCategories: ["Salary", "Bank interest"],
  spendingTypes: ["Food", "Transport"].map((name) => ({ name, remark: "" })),
};
const debt = (id: string, name: string, over: Partial<Debt>): Debt => ({
  id,
  name,
  kind: "payable",
  counterparty: name,
  openedDate: "2026-01-01",
  wallet: "Wallet A",
  interestType: "none",
  interestRate: 0,
  notes: "",
  archived: false,
  ...over,
});
export const DEBTS: readonly Debt[] = [
  debt("loan", "Bank Loan", { form: "term-loan" }),
  debt("card", "Card", { form: "credit-line" }),
  debt("ana", "Ana", { kind: "receivable" }),
  debt("held", "Trip money", { form: "pass-through" }),
  debt("dan", "Dan", { kind: "receivable", form: "pass-through" }),
];

let n = 0;
const row = (date: string, type: Transaction["type"], item: string, amount: number, over: Partial<Transaction> = {}): Transaction => {
  n += 1;
  const fee = over.fee ?? 0;
  const category = type === "Revenue" ? "Revenue" : type === "Transfer" ? "Transfer" : type === "Debt" ? "" : LISTS.bills.includes(item) ? "Bills" : LISTS.subscriptions.includes(item) ? "Subscriptions" : "Spending";
  return { id: `c${n}`, recordNumber: n, date, type, fromWallet: "", toWallet: "", category, item, description: "", amount, fee, total: amount + fee, notes: "", status: "", ...over };
};
const owed = (date: string, debtId: string, debtEffect: NonNullable<Transaction["debtEffect"]>, amount: number, over: Partial<Transaction> = {}): Transaction =>
  row(date, "Debt", "", amount, { debtId, debtEffect, ...over });

export const ROWS: readonly Transaction[] = [
  row("2026-04-01", "Revenue", "Opening", 500_000, { category: "Opening", toWallet: "Cash" }),
  row("2026-04-01", "Revenue", "Opening", 2_000_000, { category: "Opening", toWallet: "Wallet A" }),
  row("2026-04-10", "Spending", "Food", 20_000, { fromWallet: "Cash" }),
  row("2026-05-01", "Revenue", "Salary", 1_000_000, { toWallet: "Wallet A" }),
  row("2026-05-02", "Spending", "Food", 12_000, { fromWallet: "Cash", description: "lunch" }),
  row("2026-05-03", "Spending", "Food", 30_000, { fromWallet: "Wallet A", fee: 500, description: "delivery" }),
  row("2026-05-04", "Spending", "Transport", 5_000, { fromWallet: "Cash", description: "jeep" }),
  row("2026-05-05", "Spending", "Home Internet", 99_900, { fromWallet: "Wallet A" }),
  row("2026-05-06", "Spending", "Water", 15_000, { fromWallet: "Cash" }),
  row("2026-05-07", "Spending", "Disney", 14_900, { fromWallet: "Wallet A" }),
  row("2026-05-08", "Transfer", "Cash out", 100_000, { fromWallet: "Wallet A", toWallet: "Cash", fee: 1_800 }),
  row("2026-05-09", "Transfer", "To savings", 200_000, { fromWallet: "Wallet A", toWallet: "Savings Bank", fee: 1_500 }),
  row("2026-05-10", "Transfer", "", 50_000, { fromWallet: "Wallet A", fee: 1_000, description: "for Dan" }),
  row("2026-05-11", "Revenue", "Bank interest", 350, { toWallet: "Wallet A" }),
  row("2026-05-12", "Revenue", "Bank interest", 1_225, { toWallet: "Savings Bank" }),
  // The way the oldest rows wrote a fee: a kind of spending, nothing in its amount.
  row("2026-05-13", "Spending", "Transaction Fee", 0, { fromWallet: "Wallet A", fee: 700 }),
  owed("2026-05-14", "loan", "draw", 300_000, { toWallet: "Wallet A" }),
  owed("2026-05-15", "loan", "charge", 9_000, { description: "processing" }),
  owed("2026-05-16", "loan", "repay", 100_000, { fromWallet: "Wallet A", fee: 600 }),
  owed("2026-05-17", "loan", "interest", 4_000, { fromWallet: "Wallet A" }),
  owed("2026-05-18", "ana", "lend", 25_000, { fromWallet: "Cash" }),
  owed("2026-05-19", "ana", "collect", 10_000, { toWallet: "Cash" }),
  owed("2026-05-20", "card", "charge", 4_500, { description: "annual" }),
  owed("2026-05-21", "held", "draw", 70_000, { toWallet: "Cash" }),
  owed("2026-05-22", "dan", "writeoff", 6_000, { category: "Spending", item: "Food", description: "snacks" }),
  row("2026-05-29", "Spending", "Food", 50_000, { fromWallet: "Cash", description: "trip", coversTo: "2026-06-02" }),
  row("2026-06-03", "Spending", "Food", 8_000, { fromWallet: "Cash" }),
];
