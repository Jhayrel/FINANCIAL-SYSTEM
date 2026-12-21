import { describe, expect, it } from "vitest";
import { formatMoney } from "./money";
import type { Transaction } from "./types";
import { asksWhyBelowZero, belowZero, belowZeroWords } from "./belowZero";

let n = 0;
const row = (over: Partial<Transaction>): Transaction => {
  n += 1;
  return { id: `r${n}`, recordNumber: n, date: "2026-08-01", type: "Spending", fromWallet: "", toWallet: "", category: "Spending", item: "Food", description: "", amount: 0, fee: 0, total: 0, notes: "", status: "Paid", ...over } as Transaction;
};

describe("asksWhyBelowZero", () => {
  it("names the wallet asked about", () => {
    expect(asksWhyBelowZero("why is my cash below zero?", ["Cash", "Wallet B"])).toBe("Cash");
    expect(asksWhyBelowZero("bakit naka minus wallet b", ["Cash", "Wallet B"])).toBe("Wallet B");
  });
  it("leaves other questions alone", () => {
    expect(asksWhyBelowZero("how much is in cash?", ["Cash"])).toBeNull();
    expect(asksWhyBelowZero("why did I spend so much", ["Cash"])).toBeNull();
  });
});

describe("belowZero", () => {
  const rows = [
    row({ date: "2026-08-01", type: "Revenue", fromWallet: "Cash", item: "Allowance", amount: 500_00, total: 500_00 }),
    row({ date: "2026-08-03", fromWallet: "Cash", amount: 300_00, total: 300_00 }),
    row({ date: "2026-08-05", fromWallet: "Cash", item: "Transport", amount: 400_00, total: 400_00 }),
    row({ date: "2026-08-07", fromWallet: "Cash", amount: 50_00, total: 50_00 }),
    row({ date: "2026-08-08", type: "Transfer", fromWallet: "Wallet B", toWallet: "Cash", amount: 20_00, total: 20_00 }),
  ];
  it("finds the entry that took it under and what left since", () => {
    const z = belowZero("Cash", rows, "2026-08-29");
    expect(z.balance).toBe(-230_00);
    expect(z.first?.row.item).toBe("Transport");
    expect(z.first?.after).toBe(-200_00);
    expect(z.largest.map((t) => t.total)).toEqual([400_00, 50_00]);
    expect(z.inSince).toBe(20_00);
    const words = belowZeroWords(z, formatMoney, (d) => d);
    expect(words).toContain("It first went under with #");
    expect(words).toContain("Only ₱20.00 came into it");
  });
  it("says so when the wallet is not under", () => {
    expect(belowZeroWords(belowZero("Wallet C", rows, "2026-08-29"), formatMoney, (d) => d)).toContain("is not below zero");
  });
});
