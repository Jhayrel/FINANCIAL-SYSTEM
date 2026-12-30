/**
 * A line read as past its limit only because of fees, after the lender let a
 * borrowing through, says the setting is most likely wrong and where to
 * change it, instead of "past its limit" (2 December 2026: Maya Credit read
 * past its limit in red for days after Maya had let the owner borrow).
 * Reported, never changed. Ledger rows are invented.
 */
import { describe, expect, it } from "vitest";

import { financeAlerts } from "./alerts";
import { creditRoom, limitCountsHint } from "./creditLimit";
import type { Debt } from "./debt";
import type { Transaction } from "./types";

const CARD = { id: "card", name: "Store card", kind: "payable", counterparty: "Store", openedDate: "2026-01-01", interestRate: 0, interestType: "none", wallet: "Wallet A", archived: false, creditLimit: 500_000, limitCounts: "fees" } as unknown as Debt;
let n = 0;
const row = (date: string, debtEffect: "draw" | "charge" | "repay", amount: number): Transaction => {
  n += 1;
  return { id: `r${n}`, recordNumber: n, date, type: "Debt", fromWallet: debtEffect === "repay" ? "Wallet A" : "", toWallet: debtEffect === "draw" ? "Wallet A" : "", category: "", item: "Store card", description: "", amount, fee: 0, total: amount, notes: "", status: "", debtId: "card", debtEffect };
};
const ASOF = "2026-11-20";
const bell = (debt: Debt, rows: readonly Transaction[]) =>
  financeAlerts({ transactions: rows, accounts: [], budgets: {}, debts: [debt], bills: [], lowBalanceThreshold: 0, asOf: ASOF } as never).filter((a) => a.id.includes("limit"));

describe("a limit that counts fees when the lender does not", () => {
  // ₱3,000.00 borrowed with ₱300.00 of fees, then ₱1,900.00 more let through: ₱4,900.00 borrowed, ₱5,200.00 with the fees.
  const rows = [row("2026-11-10", "draw", 300_000), row("2026-11-10", "charge", 30_000), row("2026-11-15", "draw", 190_000), row("2026-11-15", "charge", 15_000)];

  it("finds the borrowing the lender let through", () => {
    const hint = limitCountsHint(CARD, rows, ASOF);
    expect(hint?.date).toBe("2026-11-15");
    expect(hint?.amount).toBe(190_000);
    expect(hint?.byBorrowed.used).toBe(490_000);
    expect(creditRoom(CARD, rows, ASOF)?.over).toBe(35_000);
  });

  it("is said as the setting, with the evidence, not as past the limit", () => {
    const found = bell(CARD, rows);
    expect(found.map((a) => a.id)).toEqual(["limit-counts-card"]);
    expect(found[0]?.level).toBe("warn");
    expect(found[0]?.title).toBe("Store card's limit may count only what was borrowed");
    expect(found[0]?.detail).toBe(
      "Store let you borrow ₱1,900.00 on November 15, 2026, while the fees still owed took it past the ₱5,000.00 limit as this app counts it, so Store most likely counts only what was borrowed: ₱4,900.00 of ₱5,000.00 now. If so, set What counts as used to Only what you borrowed under Store card's Details on the Debt screen. ₱5,350.00 is due December 10, 2026, in 20 days.",
    );
  });

  it("says nothing of it once the line counts only what was borrowed", () => {
    const found = bell({ ...CARD, limitCounts: "borrowed" }, rows);
    expect(found.map((a) => a.id)).toEqual(["limit-card"]);
    expect(found[0]?.title).toBe("Store card is close to its limit");
  });

  it("keeps past its limit when nothing shows the lender allowed it", () => {
    // Fees took it over, and nothing was borrowed after: no evidence.
    const feesOnly = [row("2026-11-10", "draw", 490_000), row("2026-11-10", "charge", 20_000)];
    expect(limitCountsHint(CARD, feesOnly, ASOF)).toBeNull();
    expect(bell(CARD, feesOnly)[0]?.title).toBe("Store card is past its limit");
    // A borrowing past the limit by itself is past it whatever counts.
    const pastByItself = [row("2026-11-10", "draw", 300_000), row("2026-11-10", "charge", 30_000), row("2026-11-15", "draw", 260_000)];
    expect(limitCountsHint(CARD, pastByItself, ASOF)).toBeNull();
    expect(bell(CARD, pastByItself)[0]?.title).toBe("Store card is past its limit");
  });
});
