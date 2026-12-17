/**
 * "edit that entry that was december 14": the entry just saved, and the day
 * it should have. It read no change and loaded the entry into the form with
 * nothing changed (owner, 17 December 2026: "make this work"). Every name and
 * figure here is invented.
 */
import { describe, expect, it } from "vitest";

import { planEdit, readEditAsk } from "./chatChanges";
import type { ReferenceLists, Transaction } from "./types";

const asOf = "2026-12-17";
const reference = {
  wallets: ["Wallet A", "Wallet B"],
  savings: [],
  bills: [],
  subscriptions: [],
  revenueCategories: ["Random"],
  spendingTypes: [{ name: "Gas", remark: "" }],
  credits: [],
} as unknown as ReferenceLists;
const row = (o: Partial<Transaction>): Transaction =>
  ({ id: "r", recordNumber: 1, date: asOf, type: "Spending", category: "Spending", item: "Gas", fromWallet: "Wallet A", toWallet: "", description: "", amount: 10_000, fee: 0, total: 10_000, notes: "", status: "Paid", ...o }) as Transaction;
const ledger = [
  row({ id: "in", recordNumber: 1, date: "2026-12-01", type: "Revenue", category: "Revenue", item: "Random", fromWallet: "", toWallet: "Wallet B", amount: 500_000, total: 500_000, status: "Received" }),
  row({ id: "gas", recordNumber: 2, date: "2026-12-14" }),
  row({ id: "cash", recordNumber: 3, date: asOf, type: "Revenue", category: "Revenue", item: "Random", fromWallet: "", toWallet: "Wallet B", amount: 523, total: 523, description: "cashback", status: "Received" }),
];

describe("a day said of the entry just talked about", () => {
  it("dates the latest entry that day, on a card to apply", () => {
    for (const said of ["edit that entry that was december 14", "change that entry to dec 14", "make it december 14", "fix the last entry, it should be 14 december", "edit this one, it was dec 14"]) {
      const ask = readEditAsk(said, reference, asOf);
      expect(ask?.change.date, said).toBe("2026-12-14");
      expect(ask?.change.amount, said).toBeUndefined();
      // "that entry" is the one the chat just saved (the chat names it by its number); "the last entry" is the newest.
      expect(ask?.target, said).toBe(/last/.test(said) ? "latest" : "that");
      const plan = planEdit(ask!.target === "that" ? { ...ask!, target: "#3" } : ask!, ledger, reference, [], asOf);
      expect(plan.rows.map((r) => [r.before.recordNumber, r.after.date]), said).toEqual([[3, "2026-12-14"]]);
    }
  });

  it("leaves finding an entry by its day alone", () => {
    // No "that entry" or "it": the day says which entry, and nothing changes yet.
    expect(readEditAsk("edit the gas on december 14", reference, asOf)).toBeNull();
    // A change said in full still reads as before.
    expect(readEditAsk("change the date of #3 to dec 14", reference, asOf)?.change.date).toBe("2026-12-14");
  });

  it("reads the number the chat puts in for that entry", () => {
    // The chat turns "that entry" into the record it just saved before reading.
    const ask = readEditAsk("edit #0003 that was december 14", reference, asOf);
    expect(ask?.target).toBe("#3");
    expect(ask?.change.date).toBe("2026-12-14");
    expect(ask?.change.amount).toBeUndefined();
  });
});
