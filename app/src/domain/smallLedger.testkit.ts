/**
 * A small ledger for the tests of what the chat says of a figure: three
 * months, all invented, with sums a person can check by hand. Only tests
 * import it. Today is August 29, 2026.
 *
 *   Food      June 300.00 (2), July 561.00 (2), August 120.00 (1)
 *   Transport July 300.00 (1)
 *   Water     July 150.00, August 160.00
 *   Internet  June 999.00, July 999.00
 *   Repairs   August 610.00
 *   Spending  June 1,299.00, July 2,010.00, August 890.00
 *   Income    June 9,000.00, July 9,000.00, August 5,000.00
 */
import type { Debt } from "./debt";
import type { ReferenceLists, Transaction } from "./types";

export const TODAY = "2026-08-29";

export const LISTS: ReferenceLists = {
  wallets: ["Cash", "Wallet A", "Wallet B"],
  savings: ["Savings Bank"],
  bills: ["Home Internet", "Water"],
  subscriptions: ["Disney"],
  revenueCategories: ["Salary", "Gifts"],
  spendingTypes: ["Food", "Transport", "Self Care", "Gas", "Repairs", "Pets"].map((name) => ({ name, remark: "" })),
  credits: ["Bank Loan"],
};

/** A bank loan, money lent to Ana, and money borrowed from Ben. */
export const DEBTS: readonly Debt[] = (
  [
    ["loan", "Bank Loan", "payable"],
    ["ana", "Ana", "receivable"],
    ["ben", "Ben", "payable"],
  ] as const
).map(([id, name, kind]) => ({ id, name, kind, counterparty: name, openedDate: "2026-01-01", wallet: "Wallet B", interestType: "none", interestRate: 0, notes: "", archived: false }));

const row = (recordNumber: number, date: string, item: string, amount: number, over: Partial<Transaction> = {}): Transaction => ({
  id: `s${recordNumber}`,
  recordNumber,
  date,
  type: "Spending",
  fromWallet: "Cash",
  toWallet: "",
  category: LISTS.bills.includes(item) ? "Bills" : "Spending",
  item,
  description: "",
  amount,
  fee: 0,
  total: amount,
  notes: "",
  status: "Paid",
  ...over,
});
const salary = (n: number, date: string, amount: number): Transaction =>
  row(n, date, "Salary", amount, { type: "Revenue", fromWallet: "", toWallet: "Wallet B", category: "Revenue", status: "Received" });

export const ROWS: readonly Transaction[] = [
  salary(1, "2026-06-01", 900_000),
  row(2, "2026-06-05", "Food", 10_000, { description: "lunch" }),
  row(3, "2026-06-11", "Home Internet", 99_900, { fromWallet: "Wallet B" }),
  row(4, "2026-06-20", "Food", 20_000),
  salary(5, "2026-07-01", 900_000),
  row(6, "2026-07-03", "Water", 15_000),
  row(7, "2026-07-05", "Food", 15_000, { description: "lunch" }),
  row(8, "2026-07-11", "Home Internet", 99_900, { fromWallet: "Wallet B" }),
  row(9, "2026-07-12", "Transport", 30_000, { description: "jeep" }),
  row(10, "2026-07-23", "Food", 41_100, { description: "groceries" }),
  row(11, "2026-07-28", "Cash out", 40_000, { type: "Transfer", fromWallet: "Wallet B", toWallet: "Cash", category: "Transfer", status: "Transferred" }),
  salary(12, "2026-08-01", 500_000),
  row(13, "2026-08-02", "Water", 16_000),
  row(14, "2026-08-04", "Food", 12_000, { description: "lunch" }),
  row(15, "2026-08-09", "Repairs", 61_000, { fromWallet: "Wallet B", description: "bike chain" }),
];
