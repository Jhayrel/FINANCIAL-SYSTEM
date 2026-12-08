/**
 * The same entry saved twice on a day is asked about once, not once for it
 * and again for its fees (2 December 2026: two card purchases on one day,
 * each with its fees, filled two of the Dashboard's three places with one
 * question). Ledger rows are invented.
 */
import { describe, expect, it } from "vitest";

import { financeAlerts } from "./alerts";
import type { Transaction } from "./types";

const CARD = { id: "card", name: "Store card", kind: "payable", counterparty: "Store", openedDate: "2026-01-01", interestRate: 0, interestType: "none", wallet: "Wallet A", archived: false } as const;
const draw = (id: string, n: number, amount: number): Transaction => ({ id, recordNumber: n, date: "2026-11-21", type: "Debt", fromWallet: "", toWallet: "Wallet A", category: "", item: "Store card", description: "Purchase", amount, fee: 0, total: amount, notes: "", status: "Received", debtId: "card", debtEffect: "draw" });
const fees = (of: Transaction, amount: number): Transaction => ({ ...of, id: `${of.id}-charge`, toWallet: "", description: "Fees on Store card", amount, total: amount, debtEffect: "charge", partOf: of.id });
const findings = (transactions: readonly Transaction[]) =>
  financeAlerts({ transactions, accounts: [], budgets: {}, debts: [CARD], bills: [], lowBalanceThreshold: 0, asOf: "2026-12-02" } as never).filter((a) => a.id.startsWith("repeat-"));

describe("the same entry saved twice on one day", () => {
  it("is asked about once, for the entry, not again for its fees", () => {
    const a = draw("a", 10, 120_000);
    const b = draw("b", 11, 120_000);
    const found = findings([a, fees(a, 9_000), b, fees(b, 9_000)]);
    expect(found).toHaveLength(1);
    expect(found[0]?.title).toBe("Store card, ₱1,200.00, saved twice on November 21, 2026");
    expect(found[0]?.detail).toContain("Records #0010, #0011");
  });

  it("still asks about fees saved on their own, twice", () => {
    const own = (id: string, n: number): Transaction => ({ ...draw(id, n, 15_000), toWallet: "", description: "Late fee", debtEffect: "charge" });
    const found = findings([own("f1", 20), own("f2", 21)]);
    expect(found).toHaveLength(1);
    expect(found[0]?.title).toBe("Store card, ₱150.00, saved twice on November 21, 2026");
  });
});
