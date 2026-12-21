/**
 * Every Add form option and the Debt screen's buttons, asked for from the
 * chat (owner, 21 December 2026: "all this ... ai can do it all types of
 * scenario"). Each case was read wrongly, or not at all, by the sweep before
 * its fix. Invented names and figures only.
 */
import { describe, expect, it } from "vitest";

import { asksSettingsChange, settingsReplyFor, withAccountWord } from "./assistantScope";
import type { Debt } from "./debt";
import { debtAnswer, readDebtAsk } from "./debtAsk";
import { debtDetailChange, readDebtDetailAsk } from "./debtDetailAsk";
import { readGoalAsk } from "./goalAsk";
import { readPlannerAsk } from "./plannerAsk";
import { readEntry } from "./readEntry";
import type { ReferenceLists, Transaction } from "./types";

const asOf = "2026-08-29";
const reference = {
  wallets: ["Cash", "Wallet A", "Wallet B"],
  savings: ["Savings Bank"],
  bills: [],
  subscriptions: [],
  revenueCategories: ["Allowance", "Salary"],
  spendingTypes: ["Food", "Transport"].map((name) => ({ name, remark: "" })),
  stopped: [],
  credits: ["Line C", "Bank Loan", "Ana", "Ben", "Mom"],
  onBehalf: [
    { id: "c5", name: "Mom", side: "owed" },
    { id: "c6", name: "Mom", side: "held" },
  ],
} as unknown as ReferenceLists;

const read = (said: string) => {
  const r = readEntry(said, [], reference, asOf);
  return { flow: r.draft.flow, effect: r.draft.debtEffect, debt: r.draft.debtId, behalf: r.draft.behalf, amount: r.draft.amount, debtRead: r.readsAsDebt };
};

describe("let go, by either side", () => {
  it("a lender waiving a fee", () => {
    expect(read("line c waived the 50 late fee")).toMatchObject({ flow: "Debt", effect: "writeoff", amount: 5000 });
  });
  it("a lender forgiving what you owe", () => {
    expect(read("ben said forget the 300 I owe him")).toMatchObject({ effect: "writeoff", debt: "ben", amount: 30000 });
  });
  it("money lent that will never come back is given up, not a payment back", () => {
    expect(read("ana will never pay the 200, let it go")).toMatchObject({ effect: "writeoff", debt: "ana", amount: 20000 });
  });
  it("on someone's behalf, owed to you: Let it go", () => {
    expect(read("forget the 100 mom owes me")).toMatchObject({ effect: "writeoff", debt: "c5", behalf: "owed", amount: 10000 });
  });
  it("never paying late again is not a waiver", () => {
    expect(read("I will never pay late again, paid line c 500 from cash")).toMatchObject({ effect: "repay", amount: 50000 });
  });
});

describe("borrowing said as a loan", () => {
  it("took a loan", () => {
    expect(read("took a 5000 loan from the bank into wallet b")).toMatchObject({ flow: "Debt", effect: "draw", amount: 500000 });
  });
});

describe("money that is someone else's", () => {
  it("given to pay their bill: Received for them", () => {
    expect(read("mom gave me 1000 to pay her bill, into wallet a")).toMatchObject({ effect: "draw", debt: "c6", behalf: "held", amount: 100000 });
  });
  it("handed back: Given to them", () => {
    expect(read("gave mom back 200 of her money, cash")).toMatchObject({ effect: "repay", debt: "c6", behalf: "held", amount: 20000 });
  });
  it("collected for them", () => {
    expect(read("received 500 for mom from a cousin into wallet b")).toMatchObject({ effect: "draw", debt: "c6", behalf: "held" });
  });
  it("said to be theirs", () => {
    expect(read("received 700 into wallet a, it's mom's")).toMatchObject({ effect: "draw", debt: "c6", behalf: "held" });
  });
  it("paid for them, paid back later: Paid for them", () => {
    expect(read("paid 300 for mom's medicine from cash, she'll pay me back")).toMatchObject({ effect: "lend", debt: "c5", behalf: "owed" });
  });
});

describe("the Debt screen's buttons, asked for with no figure", () => {
  it("record borrowing", () => {
    expect(read("record borrowing")).toMatchObject({ flow: "Debt", effect: "draw", amount: null, debtRead: true });
  });
  it("record a payment", () => {
    expect(read("record a payment to line c")).toMatchObject({ effect: "repay", debt: "line-c", amount: null });
  });
  it("add a charge", () => {
    expect(read("add a charge on line c")).toMatchObject({ effect: "charge", debt: "line-c", amount: null });
  });
  it("a payment still due is not one made", () => {
    expect(read("my payment is due on line c").effect).toBeUndefined();
  });
});

const line = { id: "lc", name: "Line C", counterparty: "", kind: "payable", form: "credit-line", archived: false, openedDate: "2026-05-01", limits: [{ from: "2026-05-01", amount: 500_000 }], creditLimit: 500_000, interestRate: 0, notes: "" } as unknown as Debt;

describe("a credit limit, with the day it changed", () => {
  it("a word starting with st is not an ordinal", () => {
    expect(readDebtDetailAsk("raise my line c limit to 8000 starting today", [line], asOf)).toEqual({ debtId: "lc", detail: "limit", value: 800_000, from: asOf });
  });
  it("the day said before the figure is not the figure", () => {
    expect(readDebtDetailAsk("since aug 1 my line c limit is 9000", [line], asOf)).toMatchObject({ value: 900_000, from: "2026-08-01" });
  });
  it("no day said: today", () => {
    expect(readDebtDetailAsk("my line c limit is now 15k", [line], asOf)).toEqual({ debtId: "lc", detail: "limit", value: 1_500_000 });
  });
  it("the card counts it from the day said", () => {
    const change = debtDetailChange({ debtId: "lc", detail: "limit", value: 900_000, from: "2026-08-01" }, [line], asOf);
    expect("refused" in change ? change.refused : change.next.limits).toEqual([
      { from: "2026-05-01", amount: 500_000 },
      { from: "2026-08-01", amount: 900_000 },
    ]);
  });
  it("a day to come is refused", () => {
    const change = debtDetailChange({ debtId: "lc", detail: "limit", value: 900_000, from: "2026-08-30" }, [line], asOf);
    expect("refused" in change).toBe(true);
  });
  it("a day before the first limit is refused", () => {
    const change = debtDetailChange({ debtId: "lc", detail: "limit", value: 900_000, from: "2026-04-01" }, [line], asOf);
    expect("refused" in change).toBe(true);
  });
});

describe("a line's history", () => {
  const rows = [
    { id: "t1", recordNumber: 11, date: "2026-08-02", type: "Debt", fromWallet: "", toWallet: "Wallet A", category: "Debt", item: "", description: "", notes: "", status: "Paid", debtId: "lc", debtEffect: "draw", amount: 120_000, fee: 0, total: 120_000 },
    { id: "t2", recordNumber: 12, date: "2026-08-20", type: "Debt", fromWallet: "Wallet A", toWallet: "", category: "Debt", item: "", description: "", notes: "", status: "Paid", debtId: "lc", debtEffect: "repay", amount: 50_000, fee: 0, total: 50_000 },
  ] as unknown as Transaction[];
  it("is read when asked to show it", () => {
    expect(readDebtAsk("show line c history", [line])).toMatchObject({ debt: { id: "lc" }, history: true });
  });
  it("is not read without a line named", () => {
    expect(readDebtAsk("show history", [line])).toBeNull();
  });
  it("lists the movements newest first, as the Add form names them", () => {
    const words = debtAnswer({ debt: line, said: "show line c history", history: true }, [line], rows, asOf);
    expect(words.indexOf("Paid PHP 500.00 (#0012)")).toBeGreaterThan(-1);
    expect(words.indexOf("Paid PHP 500.00")).toBeLessThan(words.indexOf("Borrowed PHP 1,200.00 (#0011)"));
  });
});

describe("plans asked for", () => {
  it("plan to save is the Planner's, not a savings target", () => {
    expect(readGoalAsk("plan to save 1000 in january", asOf)).toBeNull();
    expect(readGoalAsk("how long to save 1000 by january", asOf)).not.toBeNull();
  });
  it("sometime is when, not part of the name", () => {
    const ask = readPlannerAsk("plan to buy a phone 9000 sometime in january", { plans: [], reference, transactions: [], asOf });
    expect(ask).toMatchObject({ kind: "add", input: { title: "Phone", amount: 900_000 } });
  });
});

describe("settings stay the owner's", () => {
  const accounts = ["Cash", "Wallet A", "Wallet B", "Savings Bank"];
  it.each(["deactivate wallet b", "reactivate wallet b", "disable cash", "deactivate the savings bank", "archive my cash"])("%s", (said) => {
    expect(asksSettingsChange(withAccountWord(said, accounts))).toBe(true);
  });
  it("is answered with the Accounts tab's own rule", () => {
    expect(settingsReplyFor(withAccountWord("deactivate savings bank", accounts))).toContain("Settings, Accounts");
  });
  it.each(["spent 50 cash on lunch", "cash is low", "move 200 from cash to wallet a"])("%s is not a change to an account", (said) => {
    expect(asksSettingsChange(withAccountWord(said, accounts))).toBe(false);
  });
});
