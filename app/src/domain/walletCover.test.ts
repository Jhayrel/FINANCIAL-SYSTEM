import { describe, expect, it } from "vitest";
import { formatMoney } from "./money";
import type { DueThing } from "./coverWith";
import type { Transaction } from "./types";
import { asksCoverByWallet, lastPaidFrom, walletCover, walletCoverWords } from "./walletCover";

const money = formatMoney;
const day = (d: string): string => d;

const row = (over: Partial<Transaction>): Transaction =>
  ({ id: "x", recordNumber: 1, date: "2026-11-02", type: "Spending", fromWallet: "", toWallet: "", category: "Bills and subscriptions", item: "", description: "", amount: 0, fee: 0, total: 0, notes: "", status: "Cleared", ...over }) as Transaction;

describe("asksCoverByWallet", () => {
  it("reads the owner's question and close ones", () => {
    expect(asksCoverByWallet("Can you breakdown what can I cover with my balances? Like per wallet and based on my transaction history")).toBe(true);
    expect(asksCoverByWallet("what can each wallet pay")).toBe(true);
    expect(asksCoverByWallet("which bills can my wallets cover?")).toBe(true);
  });
  it("leaves a figure to coverWith, and entries alone", () => {
    expect(asksCoverByWallet("what can 3000 in my wallets cover")).toBe(false);
    expect(asksCoverByWallet("paid internet from my wallet")).toBe(false);
  });
});

describe("walletCover", () => {
  const things: DueThing[] = [
    { kind: "bill", name: "Internet", amount: 1_500_00, dueOn: "2026-12-23" },
    { kind: "bill", name: "Phone", amount: 300_00, dueOn: "2026-12-25" },
    { kind: "plan", name: "Shoes", amount: 2_500_00, dueOn: "2026-12-28" },
  ];
  const rows = [
    row({ item: "Internet", fromWallet: "Bank", date: "2026-11-23" }),
    row({ item: "Internet", fromWallet: "Wallet A", date: "2026-10-23" }),
    row({ item: "Phone", fromWallet: "Wallet A", date: "2026-11-25" }),
    row({ item: "Phone", fromWallet: "Savings", date: "2026-11-26" }),
  ];
  const spending = new Set(["Wallet A", "Bank", "Cash"]);

  it("finds the wallet that paid last, spending wallets only", () => {
    expect(lastPaidFrom("Internet", rows, spending)).toBe("Bank");
    expect(lastPaidFrom("phone", rows, spending)).toBe("Wallet A");
    expect(lastPaidFrom("Shoes", rows, spending)).toBeUndefined();
  });

  it("pays from the usual wallet, then the roomiest, and says what no one wallet can take", () => {
    const c = walletCover(
      [
        { name: "Wallet A", balance: 2_000_00 },
        { name: "Bank", balance: 1_800_00 },
        { name: "Cash", balance: -50_00 },
      ],
      things,
      (n) => lastPaidFrom(n, rows, spending),
    );
    expect(c.wallets.map((w) => [w.name, w.pays.map((t) => t.name), w.left])).toEqual([
      ["Wallet A", ["Phone"], 1_700_00],
      ["Bank", ["Internet"], 300_00],
      ["Cash", [], -50_00],
    ]);
    expect(c.short.map((t) => t.name)).toEqual(["Shoes"]);
    expect(c.total).toBe(3_750_00);
    const words = walletCoverWords(c, money, day);
    expect(words).toContain("below zero, so it pays nothing");
    expect(words).toContain("₱2,000.00 left between them, ₱500.00 short even together");
  });

  it("says moving money covers it when the wallets together have room", () => {
    const c = walletCover(
      [
        { name: "Wallet A", balance: 2_000_00 },
        { name: "Bank", balance: 2_500_00 },
      ],
      [{ kind: "plan", name: "Shoes", amount: 3_000_00 }],
      () => undefined,
    );
    expect(c.short).toHaveLength(1);
    expect(walletCoverWords(c, money, day)).toContain("moving money from one to another covers it");
  });
});
