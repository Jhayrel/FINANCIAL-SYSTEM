/**
 * The owner's 29 November 2026 backup and catch-up, with invented figures:
 * screenshots of a wallet's, a credit line's and a savings account's lists,
 * checked against the ledger so only what is missing is offered; a borrowing
 * or a transfer seen on two lists booked once; balances checked after; a
 * transfer's fee read the right way round; transfers said whole read at once;
 * and a sentence that moves money never taken for the chart on screen.
 */

import { describe, expect, it } from "vitest";

import { isChartFollowUp, movesMoney } from "./charts";
import { asksCatchUp, balancesChecked, inLedgerOrNot } from "./checkPicture";
import { emptyDraft, type Draft } from "./entry";
import { certainEntry } from "./entryCertain";
import { datesFromHeadings, pairBorrowings, sameTransferTwice, type Proposal } from "./proposal";
import { readEntry } from "./readEntry";
import type { ReferenceLists, Transaction } from "./types";

const reference = {
  wallets: ["Cash", "Wallet", "Pocket"],
  savings: ["Vault (Savings)"],
  bills: [],
  subscriptions: [],
  revenueCategories: ["Allowance", "Bank interest", "Random"],
  spendingTypes: [{ name: "Food", remark: "Food expense", necessity: "essential" }],
  credits: ["Quick Credit"],
} as unknown as ReferenceLists;

let n = 0;
const row = (over: Partial<Transaction>): Transaction => {
  n += 1;
  return {
    id: `b29-${n}`, recordNumber: 500 + n, date: "2026-11-10", type: "Spending", fromWallet: "", toWallet: "", category: "Spending", item: "",
    description: "", amount: 0, fee: 0, total: 0, notes: "", status: "Paid", ...over,
  } as Transaction;
};
const draft = (over: Partial<Draft>): Draft => ({ ...emptyDraft("2026-11-10"), ...over });
const prop = (over: Partial<Draft>, extra: Partial<Proposal> = {}): Proposal => ({ draft: draft(over), confidence: "high", sourceRef: "", adjustments: [], ...extra });

describe("a transfer's fee, read the right way round", () => {
  it("1200 fee 15 is 1,200.00 with a 15.00 fee, never the other way", () => {
    const r = readEntry("I transfer pocket to wallet 1200 fee 15", [], reference, "2026-11-10");
    expect(r.draft.amount).toBe(120000);
    expect(r.draft.fee).toBe(1500);
  });
  it("15 fee after the amount still works", () => {
    const r = readEntry("withdrew 3000 from wallet 15 fee", [], reference, "2026-11-10");
    expect(r.draft.amount).toBe(300000);
    expect(r.draft.fee).toBe(1500);
  });
});

describe("a transfer said whole is read on the device", () => {
  it.each(["I transfer pocket to wallet 1200 fee 15", "I transfer from vault savings to wallet 900", "withdrew 3000 from wallet 15 fee"])("%s", (s) => {
    expect(certainEntry(s, [], reference, "2026-11-10")).toBe(true);
  });
  it("one with no fee said, between wallets that charge one, waits for the model", () => {
    expect(certainEntry("transfer 500 wallet to pocket", [], reference, "2026-11-10")).toBe(false);
  });
});

describe("money moved is never a follow-up to the chart on screen", () => {
  it.each(["I transfer from vault to wallet 2000", "paid 300 wallet", "withdrew 2000 from wallet 15 fee"])("%s", (s) => {
    expect(movesMoney(s)).toBe(true);
    expect(isChartFollowUp(s, true)).toBe(false);
  });
  it("a period after a chart still is", () => {
    expect(isChartFollowUp("last month", true)).toBe(true);
  });
});

describe("catching up, said", () => {
  it.each(["Help me catch up, add only what is missing", "I didn't log some entries and now I am behind", "back track my entries"])("%s", (s) => {
    expect(asksCatchUp(s)).toBe(true);
  });
  it("an ordinary entry is not", () => {
    expect(asksCatchUp("food 100 cash")).toBe(false);
  });
});

describe("one movement on two lists, booked once", () => {
  it("a borrowing on the credit line's list and the wallet's: one, with the fees", () => {
    const credit = prop({ flow: "Debt", debtEffect: "draw", debtId: "qc", item: "Quick Credit", toWallet: "Wallet", amount: 100000, charges: 7500 }, { time: "10:39", answer: 0 });
    const wallet = prop({ flow: "Debt", debtEffect: "draw", debtId: "qc", item: "Quick Credit", toWallet: "Wallet", amount: 100000 }, { time: "10:39", answer: 1 });
    const out = pairBorrowings([wallet, credit]);
    expect(out).toHaveLength(1);
    expect(out[0]?.draft.charges).toBe(7500);
  });
  it("money from their own name a minute before a borrowing of the same amount is its own row", () => {
    const own = prop({ flow: "Transfer", toWallet: "Wallet", amount: 100000 }, { time: "10:38", answer: 0 });
    const drawn = prop({ flow: "Debt", debtEffect: "draw", debtId: "qc", toWallet: "Wallet", amount: 100000 }, { time: "10:39", answer: 0 });
    expect(pairBorrowings([drawn, own])).toHaveLength(2);
  });
  it("a transfer on both accounts' lists is one; two on one list stay two", () => {
    const a = prop({ flow: "Transfer", fromWallet: "Vault (Savings)", toWallet: "Wallet", amount: 200000 }, { time: "11:32", answer: 0 });
    const b = prop({ flow: "Transfer", fromWallet: "Vault (Savings)", toWallet: "Wallet", amount: 200000 }, { time: "11:32", answer: 1 });
    expect(sameTransferTwice([a, b])).toHaveLength(1);
    const c = prop({ flow: "Transfer", fromWallet: "Vault (Savings)", toWallet: "Wallet", amount: 200000 }, { time: "15:00", answer: 0 });
    expect(sameTransferTwice([a, c])).toHaveLength(2);
  });
});

describe("dates from the list's own headings", () => {
  it("three rows of one amount keep the days they were read on", () => {
    const reading = "November 26, 2026\nTransferred money to My Wallet -₱1,000.00\nNovember 19, 2026\nTransferred money to My Wallet -₱1,000.00\nNovember 16, 2026\nTransferred money to My Wallet -₱1,000.00";
    const rows = ["2026-11-26", "2026-11-19", "2026-11-16"].map((date) => prop({ flow: "Debt", debtEffect: "draw", amount: 100000, date }));
    const out = datesFromHeadings(rows, [reading, reading], ["2026-11-29", "2026-11-29"], "2026-11-29");
    expect(out.map((p) => p.draft.date)).toEqual(["2026-11-26", "2026-11-19", "2026-11-16"]);
  });
});

describe("only what is missing, and the balances checked", () => {
  const ledger = [
    row({ date: "2026-11-05", type: "Revenue", toWallet: "Wallet", item: "Allowance", amount: 500000, total: 500000 }),
    row({ id: "own", date: "2026-11-12", type: "Transfer", fromWallet: "Pocket", toWallet: "Wallet", item: "Transaction Fee", amount: 100000, fee: 1000, total: 101000 }),
    row({ id: "d1", recordNumber: 601, date: "2026-11-08", type: "Debt", debtId: "qc", debtEffect: "draw", item: "Quick Credit", toWallet: "Wallet", amount: 100000, total: 100000 }),
    row({ id: "d1-charge", recordNumber: 601, date: "2026-11-08", type: "Debt", debtId: "qc", debtEffect: "charge", item: "Quick Credit", amount: 7500, total: 7500, partOf: "d1" } as Partial<Transaction>),
    row({ date: "2026-11-09", type: "Spending", fromWallet: "Wallet", item: "Food", amount: 30000, total: 30000 }),
    // The same purchase saved twice.
    row({ id: "p1", recordNumber: 610, date: "2026-11-10", type: "Debt", debtId: "qc", debtEffect: "draw", item: "Quick Credit", toWallet: "Wallet", amount: 45000, total: 45000 }),
    row({ id: "p2", recordNumber: 611, date: "2026-11-10", type: "Debt", debtId: "qc", debtEffect: "draw", item: "Quick Credit", toWallet: "Wallet", amount: 45000, total: 45000 }),
    row({ date: "2026-11-10", type: "Spending", fromWallet: "Wallet", item: "Food", amount: 45000, total: 45000 }),
  ];
  const pictures = [
    draft({ flow: "Transfer", toWallet: "Wallet", amount: 100000, date: "2026-11-12", description: "Received money from their own name" }),
    draft({ flow: "Debt", debtEffect: "draw", debtId: "qc", item: "Quick Credit", toWallet: "Wallet", amount: 100000, charges: 7500, date: "2026-11-08" }),
    // Missing: a second borrowing of the same amount, on the 12th too.
    draft({ flow: "Debt", debtEffect: "draw", debtId: "qc", item: "Quick Credit", toWallet: "Wallet", amount: 100000, charges: 7500, date: "2026-11-12" }),
    draft({ flow: "Spending", fromWallet: "Wallet", item: "Food", amount: 30000, date: "2026-11-09" }),
    draft({ flow: "Debt", debtEffect: "draw", debtId: "qc", item: "Quick Credit", toWallet: "Wallet", amount: 45000, date: "2026-11-10" }),
    draft({ flow: "Spending", fromWallet: "Wallet", item: "Food", amount: 45000, date: "2026-11-10" }),
    draft({ flow: "Spending", fromWallet: "Wallet", item: "Food", amount: 12000, date: "2026-11-13" }),
  ];
  const balances = [
    { account: "Wallet", amount: 500000 + 100000 + 100000 - 30000 + 45000 - 45000 + 100000 - 12000, date: "2026-11-13", sourceRef: "" },
    { account: "Quick Credit", amount: 107500 + 45000 + 107500, date: "2026-11-13", sourceRef: "", owed: true },
  ];
  const r = inLedgerOrNot(pictures, ledger, balances);
  it("the borrowing is missing, not matched to the owner's own transfer of the same amount", () => {
    expect(r.missing).toEqual([2, 6]);
    expect(r.already.find((a) => a.index === 0)?.record).toBe(ledger[1]?.recordNumber);
  });
  it("a borrowing's fees count with it", () => {
    expect(r.notShown).not.toContain(601);
  });
  it("the second copy is named, and explains both balances to the centavo", () => {
    expect(r.notShown).toHaveLength(1);
    expect(r.words).toMatch(/the same as #06(10|11), which the pictures do show/);
    expect(r.words).toMatch(/Wallet: .* ₱450\.00 more here\. #06(10|11) is in your ledger but not on the screenshots, and is exactly that/);
    expect(r.words).toMatch(/Quick Credit: .* ₱450\.00 more here\. #06(10|11) is in your ledger/);
  });
  it("a balance that agrees says so", () => {
    expect(balancesChecked([{ account: "Wallet", amount: 500000 + 100000 + 100000 - 30000 + 90000 - 45000, date: "2026-11-13", sourceRef: "" }], ledger)).toMatch(/the same as the screenshot/);
  });
});
