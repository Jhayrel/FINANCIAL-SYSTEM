/**
 * Where a notice opens. "Cash is running low" opened the Database searching
 * "Cash 2026-12", which the owner could not connect to the warning (15
 * December 2026: "it redirect me to this section like it doesnt even
 * relate"). The warning says to top the wallet up, so it opens that. Every
 * name and figure here is invented.
 */
import { describe, expect, it } from "vitest";

import { financeAlerts } from "./alerts";
import type { Transaction } from "./types";

const row = (o: Partial<Transaction>): Transaction =>
  ({ id: "r", recordNumber: 1, date: "2026-12-01", type: "Spending", category: "Spending", item: "Snacks", fromWallet: "Wallet B", toWallet: "", description: "", amount: 0, fee: 0, total: 0, notes: "", status: "Paid", ...o }) as Transaction;
const rows = [
  row({ id: "in", recordNumber: 1, type: "Revenue", category: "Revenue", item: "Pay", fromWallet: "", toWallet: "Wallet B", amount: 60_000, total: 60_000 }),
  row({ id: "out", recordNumber: 2, date: "2026-12-12", amount: 20_000, total: 20_000 }),
];
const accounts = [{ id: "wallet-b", name: "Wallet B", kind: "spending", archived: false }];
const alerts = () => financeAlerts({ transactions: rows, accounts, budgets: {}, debts: [], bills: [], lowBalanceThreshold: 50_000, asOf: "2026-12-14" } as never);

describe("a wallet running low", () => {
  it("opens a top-up into the wallet, not a search of its entries", () => {
    const low = alerts().find((a) => a.id === "low-wallet-b");
    expect(low?.title).toBe("Wallet B is running low");
    expect(low?.topUp).toBe("Wallet B");
    expect(low?.actionLabel).toBe("Top up Wallet B");
    expect(low?.query).toBeUndefined();
  });
});
