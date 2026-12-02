/**
 * The owner's 2 December 2026 backup, with invented figures: money sent for
 * a friend who paid it straight back, said in one message; a third line
 * that borrowed the last one's words; a told cash balance answered as a
 * spending total; the difference spread over the days it went missing in;
 * a borrowing matched to the wrong borrowing ten days away; and a budget
 * checked against the money in hand on the month's second day, before the
 * allowance had come.
 */

import { describe, expect, it } from "vitest";

import { inLedgerOrNot } from "./checkPicture";
import { effectMeaning } from "./debtWords";
import { spreadForTheDifference } from "./differenceFollowUp";
import { emptyDraft, type Draft } from "./entry";
import { holdToMoney, incomeStillToCome } from "./incomeBudget";
import { readInvestigateAsk } from "./investigateAsk";
import { pairPayback } from "./payback";
import type { Proposal } from "./proposal";
import { readEntry, splitEntries } from "./readEntry";
import { readSpendAsk } from "./spendAsk";
import type { ReferenceLists, Transaction } from "./types";

const reference = {
  wallets: ["Cash", "Wallet", "Pocket"],
  savings: ["Pocket Bank (Savings)"],
  bills: [],
  subscriptions: [],
  revenueCategories: ["Allowance", "Random"],
  spendingTypes: [{ name: "Food", remark: "Food expense", necessity: "essential" }],
  credits: ["Quick Credit"],
} as unknown as ReferenceLists;

let n = 0;
const row = (over: Partial<Transaction>): Transaction => {
  n += 1;
  return {
    id: `b02-${n}`, recordNumber: 700 + n, date: "2026-11-10", type: "Spending", fromWallet: "", toWallet: "", category: "Spending", item: "",
    description: "", amount: 0, fee: 0, total: 0, notes: "", status: "Paid", ...over,
  } as Transaction;
};
const draft = (over: Partial<Draft>): Draft => ({ ...emptyDraft("2026-12-02"), ...over });
const prop = (over: Partial<Draft>): Proposal => ({ draft: draft(over), confidence: "high", sourceRef: "", adjustments: [] });

describe("sent for a friend who paid it back", () => {
  const said = "I sent 120 5 fee to my friend wallet but I used my pocket. Then he gave me 120";
  const read = [
    prop({ flow: "Transfer", fromWallet: "Pocket", toWallet: "", amount: 12000, fee: 500, description: "to my friend" }),
    prop({ flow: "Revenue", toWallet: "Cash", amount: 12000, description: "he gave me" }),
  ];

  it("is On behalf, fronted and paid back: neither spending nor income", () => {
    const [sent, back] = pairPayback(read, said);
    expect(sent?.draft).toMatchObject({ flow: "Debt", debtEffect: "lend", behalf: "owed", fromWallet: "Pocket", amount: 12000, fee: 500 });
    expect(back?.draft).toMatchObject({ flow: "Debt", debtEffect: "collect", behalf: "owed", toWallet: "Cash", amount: 12000 });
    expect(sent?.adjustments.join(" ")).toMatch(/The fee is yours, and counts as spending/);
  });

  it("is left alone when nothing came back, or a different amount did", () => {
    expect(pairPayback(read, "I sent 120 to my friend wallet from pocket")).toEqual(read);
    const other = [read[0] as Proposal, prop({ flow: "Revenue", toWallet: "Cash", amount: 5000 })];
    expect(pairPayback(other, said)).toEqual(other);
  });

  it("leaves the owner's own account, not the friend's account of the same name", () => {
    const r = readEntry("I sent 300 to my friend's wallet from pocket with 15 fee, he will pay me back", [], reference, "2026-12-02");
    expect(r.draft).toMatchObject({ flow: "Debt", debtEffect: "lend", behalf: "owed", fromWallet: "Pocket", amount: 30000, fee: 1500 });
  });

  it("tells the owner the fee goes on the same entry, which counts it as spending", () => {
    const words = effectMeaning("lend", { kind: "receivable", form: "pass-through" });
    expect(words).toMatch(/put it in Fee on this entry/);
    expect(words).not.toMatch(/add it on its own/);
  });
});

describe("one message, three lines", () => {
  it("a line that starts with I is its own entry, not the end of the line before", () => {
    const parts = splitEntries("I sent 150 8 fee to my friend wallet but I used my pocket\nThen he gave me 150\nI have lunch 70");
    expect(parts).toHaveLength(3);
    expect(parts[2]).toBe("I have lunch 70");
    expect(parts.some((p) => /gave I have/.test(p))).toBe(false);
  });
});

describe("a told balance asks where the difference went", () => {
  const balances: Record<string, number> = { Cash: 26000, Pocket: 54210, "Pocket Bank (Savings)": 500000, Wallet: 0 };
  const accounts = ["Cash", "Wallet", "Pocket", "Pocket Bank (Savings)"];
  const recorded = (a: string): number => balances[a] ?? 0;

  it("\"my cash is 39 how much I spent\" is a balance to check, not a month's spending", () => {
    expect(readInvestigateAsk("My cash is 39 how much I spent minus to the current balance", accounts, recorded, "2026-12-02")).toMatchObject({ account: "Cash", actual: 3900 });
    expect(readSpendAsk("My cash is 39 how much I spent minus to the current balance", ["Food"], "2026-12-02", ["Cash", "Wallet", "Pocket"])).toBeNull();
    expect(readSpendAsk("how much I spent from cash this month", ["Food"], "2026-12-02", ["Cash", "Wallet", "Pocket"])).toMatchObject({ wallet: "Cash" });
  });

  it("the account said, not the savings talked about before, when the figure is nearer it", () => {
    const r = readInvestigateAsk("My real pocket balance is 612.40 look why its different in the system", accounts, recorded, "2026-12-02", "Pocket Bank (Savings)");
    expect(r).toMatchObject({ account: "Pocket", actual: 61240 });
  });
});

describe("the difference spread over the days it went missing in", () => {
  const ledger = [
    row({ date: "2026-11-20", fromWallet: "Cash", item: "Food", amount: 5000, total: 5000 }),
    row({ date: "2026-11-25", fromWallet: "Cash", item: "Food", amount: 4000, total: 4000 }),
    // Added after the stretch named: not where the difference went.
    row({ date: "2026-12-01", fromWallet: "Cash", item: "Food", amount: 3000, total: 3000 }),
    row({ date: "2026-11-29", fromWallet: "Pocket", item: "Food", amount: 2000, total: 2000 }),
  ];
  const guess = draft({ flow: "Spending", category: "Spending", fromWallet: "Cash", amount: 11500, description: "Cash spending not written down at the time", status: "Paid" });

  it("from the account's last entry to the day before the month named", () => {
    const r = spreadForTheDifference("Can you add that as span spending to the last cash entry to before December", guess, ledger);
    expect(r && "draft" in r ? [r.draft.date, r.draft.coversTo, r.draft.amount] : r).toEqual(["2026-11-25", "2026-11-30", 11500]);
  });

  it("days said are the days used", () => {
    const r = spreadForTheDifference("spread it from nov 20 to nov 30", guess, ledger);
    expect(r && "draft" in r ? [r.draft.date, r.draft.coversTo] : r).toEqual(["2026-11-20", "2026-11-30"]);
  });

  it("\"add it\" alone is not a spread", () => {
    expect(spreadForTheDifference("add it", guess, ledger)).toBeNull();
  });

  it("money that came in is never spread, and says why", () => {
    const r = spreadForTheDifference("add that as spread spending", { ...guess, flow: "Revenue", fromWallet: "", toWallet: "Cash" }, ledger);
    expect(r && "problem" in r ? r.problem : r).toMatch(/Only spending can be spread/);
  });

  it("a stretch longer than one entry can cover is said, not made", () => {
    const r = spreadForTheDifference("spread it from jan 2 to nov 30", guess, ledger);
    expect(r && "problem" in r ? r.problem : r).toMatch(/Up to 92 can be covered/);
  });
});

describe("a borrowing on a screenshot matches only the same borrowing", () => {
  const ledger = [
    row({ date: "2026-11-16", type: "Debt", debtId: "qc", debtEffect: "draw", item: "Quick Credit", toWallet: "Pocket", amount: 100000, total: 100000 }),
    row({ date: "2026-11-26", type: "Transfer", fromWallet: "Pocket", toWallet: "Wallet", item: "Transaction Fee", amount: 100000, total: 100000 }),
  ];

  it("a draw ten days from the ledger's draw, and beside a transfer of the same amount, is missing", () => {
    const r = inLedgerOrNot([draft({ flow: "Debt", debtEffect: "draw", debtId: "qc", item: "Quick Credit", toWallet: "Pocket", amount: 100000, date: "2026-11-26" })], ledger);
    expect(r.missing).toEqual([0]);
  });

  it("the draw on its own day is found", () => {
    const r = inLedgerOrNot([draft({ flow: "Debt", debtEffect: "draw", debtId: "qc", item: "Quick Credit", toWallet: "Pocket", amount: 100000, date: "2026-11-16" })], ledger);
    expect(r.missing).toEqual([]);
  });
});

describe("a budget early in the month counts the income still to come", () => {
  const months = [400000, 500000, 600000, 700000, 800000, 900000];
  const ledger = months.map((amount, i) =>
    row({ date: `2026-${String(6 + i).padStart(2, "0")}-05`, type: "Revenue", category: "Revenue", item: "Allowance", toWallet: "Cash", amount, total: amount, status: "Received" }),
  );

  it("the usual month's income, less what already came in", () => {
    // The middle of the six months before December: (600000 + 700000) / 2.
    expect(incomeStillToCome(ledger, 2026, 12, 0)).toBe(650000);
    expect(incomeStillToCome(ledger, 2026, 12, 200000)).toBe(450000);
    expect(incomeStillToCome(ledger, 2026, 12, 900000)).toBe(0);
  });

  it("a budget within the money in hand and the income to come is not brought down", () => {
    const ib = { most: 21500, spent: 0, safe: 21500, plans: 0, billsBudget: 0 } as never;
    const ask = { kind: "tracks", year: 2026, month: 12, spending: 600000, scope: "month" } as const;
    expect(holdToMoney(ask, ib).note).toMatch(/Brought down to/);
    expect(holdToMoney(ask, ib, 650000)).toEqual({ ask, note: "" });
  });
});
