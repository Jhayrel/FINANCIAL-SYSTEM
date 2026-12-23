/** What the open cards would leave (23 December 2026 sweep). */
import { describe, expect, it } from "vitest";

import { asksWhatIsLeft, leftAfter } from "./cardsAfter";
import type { Debt } from "./debt";
import { LISTS } from "./smallLedger.testkit";
import type { Transaction } from "./types";

const row = (o: Partial<Transaction>): Transaction =>
  ({ id: Math.random().toString(36), recordNumber: 1, date: "2026-08-29", type: "Spending", category: "Spending", item: "Food", fromWallet: "", toWallet: "", description: "", amount: 0, fee: 0, total: (o.amount ?? 0) + (o.fee ?? 0), notes: "", status: "Paid", ...o }) as Transaction;
const now = [
  row({ type: "Revenue", category: "Revenue", item: "Salary", toWallet: "Wallet A", amount: 500_000 }),
  row({ type: "Revenue", category: "Revenue", item: "Salary", toWallet: "Cash", amount: 30_000 }),
  row({ type: "Debt", category: "", item: "", debtId: "loan", debtEffect: "draw", toWallet: "Wallet B", amount: 200_000 }),
];
const LOAN = { id: "loan", name: "Bank Loan", counterparty: "Bank", kind: "payable", form: "credit-line", archived: false, openedDate: "2026-01-01", interestRate: 0, notes: "" } as unknown as Debt;
const after = (said: string, added: readonly Transaction[], cards = 1, unread = 0): string | null => leftAfter(said, { now, added, cards, unread, reference: LISTS, debts: [LOAN] });

describe("which questions are about what the cards would leave", () => {
  it("hears them, however they are said", () => {
    for (const said of ["how much will be left", "and how much will be left?", "what will be left after this", "how much will I have after this", "what will wallet a have after this", "how much will be left in wallet b", "how much will I still owe", "magkano matitira", "how much will be left in cash after I add these", "how much cash will I have", "how much will he owe me"]) expect(asksWhatIsLeft(said), said).toBe(true);
  });
  it("leaves every other question alone", () => {
    for (const said of ["how much is in wallet a", "how much will be left of my budget", "what will be left this month", "how much will be left if I pay 500", "how much was it", "is it saved", "how much do I owe", "what is left to pay", "left", "how much did I spend", "how much will I have next month"]) expect(asksWhatIsLeft(said), said).toBe(false);
  });
});

describe("what they would leave", () => {
  it("names the account, before and after, and the wallets in all", () => {
    expect(after("how much will be left", [row({ fromWallet: "Wallet A", amount: 12_000 })])).toBe("**Wallet A would hold ₱4,880.00**, from ₱5,000.00, once this card is added. Your spending wallets would hold ₱7,180.00 in all.");
  });
  it("leads with the account asked about, even one the card does not touch", () => {
    expect(after("how much will be left in cash", [row({ fromWallet: "Wallet A", amount: 12_000 })])).toMatch(/^\*\*Cash stays at ₱300\.00\*\*: this card does not touch it\. Wallet A would hold ₱4,880\.00, from ₱5,000\.00, once this card is added\./);
  });
  it("adds up several cards, and says which are left out", () => {
    const words = after("how much will be left", [row({ fromWallet: "Wallet A", amount: 12_000 }), row({ fromWallet: "Cash", amount: 5_000, fee: 100 })], 2, 1);
    expect(words).toContain("Cash would hold ₱249.00**, from ₱300.00, once the 2 cards above are added.");
    expect(words).toContain("One card is left out: it has no amount or account yet.");
  });
  it("says what stays owed, first when that was asked", () => {
    const paid = [row({ type: "Debt", category: "", item: "", debtId: "loan", debtEffect: "repay", fromWallet: "Wallet B", amount: 50_000 })];
    expect(after("how much will I still owe", paid)).toMatch(/^\*\*₱1,500\.00 would still be owed on Bank Loan\*\*, from ₱2,000\.00, once this card is added\. Wallet B would hold ₱1,500\.00/);
    expect(after("how much will be left", paid)).toMatch(/^\*\*Wallet B would hold ₱1,500\.00\*\*.*₱1,500\.00 would still be owed on Bank Loan, from ₱2,000\.00\./);
  });
  it("says nothing when no card can be counted", () => {
    expect(after("how much will be left", [], 0, 1)).toBeNull();
  });
});
