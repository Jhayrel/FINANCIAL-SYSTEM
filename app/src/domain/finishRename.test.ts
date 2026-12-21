/**
 * A rename cut short (open item 15): the renamed account keeps its old name
 * in the same settings save, so money left under that name is known as its
 * own and the bell offers to finish the rename. Invented data.
 */
import { describe, expect, it } from "vitest";

import { rememberRename, renameAccount, type Account } from "./accounts";
import { financeAlerts } from "./alerts";
import type { Transaction } from "./types";

const row = (id: string, fromWallet: string, toWallet: string, amount: number): Transaction => ({
  id,
  recordNumber: Number(id.slice(2)),
  date: "2026-12-01",
  type: fromWallet ? "Spending" : "Revenue",
  fromWallet,
  toWallet,
  category: fromWallet ? "Spending" : "Revenue",
  item: fromWallet ? "Food" : "Allowance",
  description: "",
  amount,
  fee: 0,
  total: amount,
  notes: "",
  status: "Paid",
});

const before: Account[] = [{ id: "wallet-a", name: "Wallet A", kind: "spending", archived: false }];
const alertsFor = (rows: Transaction[], accounts: Account[]) =>
  financeAlerts({ transactions: rows, accounts, budgets: {}, debts: [], bills: [], lowBalanceThreshold: 0, asOf: "2026-12-21" });

describe("a rename cut short", () => {
  it("remembers the old name on the renamed account, five at most, newest last", () => {
    const renamed = rememberRename(before.map((a) => ({ ...a, name: "Wallet Main" })), "Wallet A", "Wallet Main");
    expect(renamed[0]!.formerNames).toEqual(["Wallet A"]);
    let many = renamed;
    for (const n of ["B", "C", "D", "E", "F"]) many = rememberRename(many, n, "Wallet Main");
    expect(many[0]!.formerNames).toEqual(["B", "C", "D", "E", "F"]);
    expect(rememberRename(renamed, "Wallet Main", "Wallet Main")[0]!.formerNames).toEqual(["Wallet A"]);
  });

  it("offers to finish it when rows are still under the old name", () => {
    const accounts = rememberRename(before.map((a) => ({ ...a, name: "Wallet Main" })), "Wallet A", "Wallet Main");
    const rows = [row("t-1", "", "Wallet Main", 50000), row("t-2", "", "Wallet A", 20000)];
    const found = alertsFor(rows, accounts).find((a) => a.id === "stray-Wallet A");
    expect(found?.finishRename).toEqual({ from: "Wallet A", to: "Wallet Main" });
    expect(found?.actionLabel).toBe("Finish the rename");
    expect(found?.title).toBe('₱200.00 is still under "Wallet A", the old name of Wallet Main');
    // Finished, the money is in the account and the finding is gone.
    const after = renameAccount(rows, "Wallet A", "Wallet Main");
    expect(alertsFor(after, accounts).some((a) => a.id.startsWith("stray-"))).toBe(false);
  });

  it("says a stray name with no rename behind it as before", () => {
    const found = alertsFor([row("t-1", "", "Wallet Z", 20000)], before).find((a) => a.id === "stray-Wallet Z");
    expect(found?.finishRename).toBeUndefined();
    expect(found?.title).toContain("which is not one of your accounts");
  });
});
