/**
 * Two entries alike on one day, each real: the owner says so once and the
 * bell stops asking (4 December 2026: the warning said "if each is real,
 * leave them" and then stayed up with nothing to press). Ledger rows are
 * invented.
 */
import { describe, expect, it } from "vitest";

import { financeAlerts, savedTwice } from "./alerts";
import { KEPT_NOTE } from "./integrity";
import { readReviewRowAsk, reviewRowAnswer } from "./reviewAsk";
import type { Transaction } from "./types";

const CARD = { id: "card", name: "Store card", kind: "payable", counterparty: "Store", openedDate: "2026-01-01", interestRate: 0, interestType: "none", wallet: "Wallet A", archived: false } as const;
const draw = (id: string, n: number): Transaction => ({ id, recordNumber: n, date: "2026-11-21", type: "Debt", fromWallet: "", toWallet: "Wallet A", category: "", item: "Store card", description: "Purchase", amount: 120_000, fee: 0, total: 120_000, notes: "", status: "Received", debtId: "card", debtEffect: "draw" });
const repeats = (transactions: readonly Transaction[]) =>
  financeAlerts({ transactions, accounts: [], budgets: {}, debts: [CARD], bills: [], lowBalanceThreshold: 0, asOf: "2026-12-02" } as never).filter((a) => a.id.startsWith("repeat-"));
const ctx = { wallets: ["Wallet A"], asOf: "2026-12-02" };

describe("a pair saved twice, marked real", () => {
  it("tells how to end the warning", () => {
    const found = repeats([draw("a", 10), draw("b", 11)]);
    expect(found).toHaveLength(1);
    expect(found[0]?.detail).toContain('say "keep #0011 as it is"');
    // Both are real, from where the notice opens: the later one is kept (owner, 15 December 2026).
    expect(found[0]?.detail).toContain("press Both are real");
    expect(found[0]?.keepIds).toEqual(["b"]);
    expect(repeats([draw("a", 10), draw("b", 11), draw("c", 12)])[0]?.keepIds).toEqual(["b", "c"]);
  });

  it("explains it in the chat, then offers the keep card", () => {
    const rows = [draw("a", 10), draw("b", 11)];
    const asked = reviewRowAnswer(readReviewRowAsk("what's wrong with #11?")!, rows, ctx);
    expect(asked.words).toContain("#0011 looks saved twice");
    expect(asked.keep).toBeUndefined();
    const kept = reviewRowAnswer(readReviewRowAsk("keep #11 as it is")!, rows, ctx);
    expect(kept.keep?.rows).toHaveLength(1);
    const after = kept.keep!.rows[0]!.after;
    expect(after.notes).toContain(KEPT_NOTE);
    expect(after.amount).toBe(120_000);
    expect(after.debtEffect).toBe("draw");
  });

  it("stops warning once one of them is kept", () => {
    const b = { ...draw("b", 11), notes: KEPT_NOTE };
    expect(savedTwice([draw("a", 10), b], "2026-12-02")).toHaveLength(0);
    expect(repeats([draw("a", 10), b])).toHaveLength(0);
    // Three alike with one kept: the other two are still a pair.
    expect(repeats([draw("a", 10), b, draw("c", 12)])).toHaveLength(1);
  });
});
