import { describe, expect, it } from "vitest";
import { feeForTransferSaid, feeHome, feeHomeWords, noFeeHomeWords } from "./feeFor";
import { formatMoney } from "./money";
import type { Transaction } from "./types";

const row = (recordNumber: number, date: string, o: Partial<Transaction>): Transaction =>
  ({ id: `t${recordNumber}`, recordNumber, date, type: "Spending", fromWallet: "", toWallet: "", category: "", item: "", description: "", amount: 0, fee: 0, total: 0, notes: "", status: "", ...o }) as Transaction;

describe("a fee said for a transfer", () => {
  it("reads the fee and only when it is said to be for a transfer", () => {
    expect(feeForTransferSaid("I spent 12 pesos wallet a use that as fee to a transaction")).toBe(1200);
    expect(feeForTransferSaid("the 15 was the transfer fee")).toBe(1500);
    expect(feeForTransferSaid("I spent 12 pesos food")).toBeNull();
    expect(feeForTransferSaid("I transfer 500 to cash with 12 fee")).toBeNull();
  });

  it("a transfer carrying that fee already: counted, never added twice", () => {
    const rows = [row(10, "2026-12-05", { type: "Transfer", fromWallet: "Wallet B", toWallet: "Cash", amount: 150000, fee: 1200 })];
    const home = feeHome(rows, 1200, "2026-12-05");
    expect(home.counted?.recordNumber).toBe(10);
    expect(feeHomeWords(1200, home, formatMoney, (d) => d)).toContain("already carries a ₱12.00 fee, so it is counted once");
  });

  it("a transfer with no fee is the one to edit; none in two days, nothing said", () => {
    const rows = [row(11, "2026-12-04", { type: "Transfer", fromWallet: "Wallet B", toWallet: "Cash", amount: 50000 }), row(9, "2026-12-01", { type: "Transfer", amount: 1000, fee: 1200 })];
    const home = feeHome(rows, 1200, "2026-12-05");
    expect(home.bare?.recordNumber).toBe(11);
    expect(feeHomeWords(1200, home, formatMoney, (d) => d)).toContain("Edit it below and set its fee to ₱12.00");
    expect(feeHomeWords(1200, feeHome(rows, 1200, "2026-12-09"), formatMoney, (d) => d)).toBeNull();
  });
});

describe("a fee with no transfer to put it on", () => {
  it("says so, and adds nothing", () => {
    expect(noFeeHomeWords(1_500, formatMoney)).toMatch(/^There is no transfer from today or yesterday to put a ₱15\.00 fee on, so nothing was added\./);
  });
});
