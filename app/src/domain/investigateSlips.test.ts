import { describe, expect, it } from "vitest";

import { differenceNextStep } from "./differenceFollowUp";
import { clueWords, draftForClue, fixForClue, investigate, movedOn, turnedRound, whichWay, type Clue } from "./investigate";
import type { Centavos } from "./money";
import type { Transaction } from "./types";

/**
 * With no statement, the ledger alone: 23 December 2026, one mistake planted
 * at a time in a year of rows. A figure typed wrong, an entry the wrong way
 * round, a fee left out and a bill never written down were all answered with
 * "a fee, a purchase or a transfer not written down".
 */

const TODAY = "2026-08-29";
let n = 0;
const base = (part: Partial<Transaction>): Transaction => {
  n += 1;
  const t = { id: `t${n}`, recordNumber: n, date: "2026-08-10", type: "Spending", category: "Spending", item: "Food", description: "", amount: 0, fee: 0, total: 0, fromWallet: "Wallet A", toWallet: "", status: "Paid", remarks: "", notes: "", ...part } as unknown as Transaction;
  return { ...t, total: t.amount + t.fee };
};
const spend = (date: string, item: string, amount: number, part: Partial<Transaction> = {}) => base({ date, item, amount, ...part });
const income = (date: string, item: string, amount: number) => base({ date, item, amount, type: "Revenue", category: "Revenue", fromWallet: "", toWallet: "Wallet A", status: "Received" });
const move = (date: string, to: string, amount: number, fee = 0) => base({ date, item: "", amount, fee, type: "Transfer", category: "Transfer", toWallet: to, status: "Transferred" });

const ROWS: Transaction[] = [
  income("2026-05-01", "Salary", 1_450_000),
  income("2026-06-01", "Salary", 1_450_000),
  income("2026-07-01", "Salary", 1_450_000),
  income("2026-08-01", "Salary", 1_450_000),
  spend("2026-05-20", "Phone Plan", 59_900, { category: "Bills" }),
  spend("2026-06-20", "Phone Plan", 59_900, { category: "Bills" }),
  spend("2026-07-20", "Phone Plan", 59_900, { category: "Bills" }),
  spend("2026-08-20", "Phone Plan", 59_900, { category: "Bills" }),
  ...["2026-08-03", "2026-08-05", "2026-08-11", "2026-08-13", "2026-08-19"].map((d) => spend(d, "Transport", 4_700)),
  move("2026-06-02", "Cash", 200_000, 1_500),
  move("2026-07-02", "Cash", 100_000, 1_500),
  move("2026-08-02", "Cash", 150_000, 1_500),
  spend("2026-08-14", "Food", 24_700),
  spend("2026-08-15", "Pets", 163_000),
  spend("2026-08-18", "Clothes", 38_500),
];
const held = (rows: readonly Transaction[], account = "Wallet A"): Centavos => rows.reduce((v, t) => v + movedOn(t, account), 0);
const TRUTH = held(ROWS);
const edit = (find: (t: Transaction) => boolean, part: Partial<Transaction>): Transaction[] =>
  ROWS.map((t) => {
    if (!find(t)) return t;
    const next = { ...t, ...part };
    return { ...next, total: next.amount + next.fee };
  });
const look = (rows: readonly Transaction[], actual: Centavos = TRUTH, account = "Wallet A") => investigate({ transactions: rows, account, actual, asOf: TODAY, countAhead: true });
const first = (rows: readonly Transaction[], kind: Clue["kind"], actual?: Centavos): Clue | undefined => look(rows, actual).possible.find((c) => c.kind === kind);
const food = (t: Transaction): boolean => t.item === "Food";

describe("a figure typed wrong", () => {
  it("is found when two digits were swapped, with the right figure in the fix", () => {
    const clue = first(edit(food, { amount: 42_700 }), "mistyped")!;
    expect(clueWords(clue)).toMatch(/Food on August 14, 2026 is ₱427\.00\. If it was ₱247\.00, with two digits typed the wrong way round, that is the whole difference\.$/);
    expect(fixForClue(clue, "Wallet A")).toMatchObject({ after: { amount: 24_700, total: 24_700 }, label: "Change it to ₱247.00" });
  });
  it("is found with a zero too many and a zero too few", () => {
    expect(first(edit((t) => t.item === "Pets", { amount: 1_630_000 }), "mistyped")).toMatchObject({ amount: 163_000, how: "zero-more" });
    expect(first(edit((t) => t.item === "Pets", { amount: 16_300 }), "mistyped")).toMatchObject({ amount: 163_000, how: "zero-less" });
  });
  it("is found with the decimal point in the wrong place, either way", () => {
    const clue = first(edit(food, { amount: 2_470 }), "mistyped")!;
    expect(clue).toMatchObject({ amount: 24_700, how: "point" });
    expect(clueWords(clue)).toContain("If it was ₱247.00, with the decimal point in the wrong place, that is the whole difference.");
    const bare = ROWS.map((t) => (food(t) ? { ...t, amount: 125_050, total: 125_050 } : t));
    const typed = bare.map((t) => (food(t) ? { ...t, amount: 12_505_000, total: 12_505_000 } : t));
    expect(first(typed, "mistyped", held(bare))).toMatchObject({ amount: 125_050, how: "point" });
  });
  it("closes the difference once the fix is saved", () => {
    const wrong = edit(food, { amount: 42_700 });
    const fix = fixForClue(first(wrong, "mistyped")!, "Wallet A")!;
    expect(look(wrong.map((t) => (t.id === fix.before.id ? fix.after : t))).gap).toBe(0);
  });
});

describe("an entry the wrong way round", () => {
  it("is half the difference: a spending saved as income, opened with its category left to pick", () => {
    const wrong = edit(food, { type: "Revenue", category: "Revenue", item: "Salary", fromWallet: "", toWallet: "Wallet A" });
    const clue = first(wrong, "backwards")!;
    expect(clueWords(clue)).toContain("₱247.00, is saved as money in. If it really went out, that is the whole difference: it counts twice.");
    expect(fixForClue(clue, "Wallet A")).toBeNull();
    const turned = turnedRound(clue, "Wallet A")!;
    expect(turned).toMatchObject({ label: "Make it money out", after: { type: "Spending", item: "", fromWallet: "Wallet A", toWallet: "" } });
    expect(look(wrong.map((t) => (t.id === turned.before.id ? turned.after : t))).gap).toBe(0);
  });
  it("turns a transfer round in one edit", () => {
    const wrong = edit((t) => t.type === "Transfer" && t.date === "2026-08-02", { fromWallet: "Cash", toWallet: "Wallet A", fee: 0 });
    const clue = look(wrong, held(edit((t) => t.type === "Transfer" && t.date === "2026-08-02", { fee: 0 }))).possible.find((c) => c.kind === "backwards")!;
    expect(fixForClue(clue, "Wallet A")).toMatchObject({ label: "Turn it round", after: { fromWallet: "Wallet A", toWallet: "Cash" } });
  });
});

describe("a fee left out", () => {
  it("is named with what that way usually costs", () => {
    const clue = first(edit((t) => t.type === "Transfer" && t.date === "2026-08-02", { fee: 0 }), "fee-missing")!;
    expect(clueWords(clue)).toMatch(/has no fee, and a transfer to Cash usually costs ₱15\.00\. That fee is the whole difference\.$/);
    expect(fixForClue(clue, "Wallet A")).toMatchObject({ after: { fee: 1_500, total: 151_500 }, label: "Add the ₱15.00 fee" });
  });
  it("is not guessed on a way that never cost one", () => {
    expect(first(ROWS.map((t) => ({ ...t, fee: 0, total: t.amount })), "fee-missing", held(ROWS.map((t) => ({ ...t, fee: 0, total: t.amount }))) - 1_500)).toBeUndefined();
  });
});

describe("something of every month, or most days, not written down", () => {
  it("names the bill this month does not have, and adds it as itself, today, under no old number", () => {
    const missing = ROWS.filter((t) => !(t.item === "Phone Plan" && t.date.startsWith("2026-08")));
    const clue = first(missing, "usual")!;
    expect(clueWords(clue)).toMatch(/^₱599\.00 is what Phone Plan costs every month, and this month has none: the last one is #\d{4} on July 20, 2026\. If it already happened, add it\.$/);
    const draft = draftForClue(clue, "Wallet A", TODAY)!;
    expect(draft).toMatchObject({ item: "Phone Plan", category: "Bills", amount: 59_900, date: TODAY, fromWallet: "Wallet A" });
    expect(draft).not.toHaveProperty("id");
    expect(differenceNextStep(draft, "Wallet A")).toContain('say "add it" to record it as Phone Plan.');
  });
  it("names the pay that is not in yet", () => {
    const clue = first(ROWS.filter((t) => !(t.item === "Salary" && t.date.startsWith("2026-08"))), "usual")!;
    expect(clueWords(clue)).toContain("₱14,500.00 is what Salary brings in every month, and this month has none");
  });
  it("names the fare taken most days, and leaves alone a bill this month already has", () => {
    const clue = first(ROWS, "usual", TRUTH - 4_700)!;
    expect(clueWords(clue)).toContain("₱47.00 is what Transport costs most times: 5 times in the last 45 days");
    expect(first(ROWS, "usual", TRUTH - 59_900)).toBeUndefined();
  });
});

describe("what it never does", () => {
  it("says nothing of any of these when the account matches, or for a difference none of them makes", () => {
    expect(look(ROWS).possible).toEqual([]);
    expect(look(ROWS, TRUTH - 12_345).possible.map((c) => c.kind)).toEqual(["unrecorded"]);
  });
  it("counts none of them as found: each is a lead to check", () => {
    const result = look(edit(food, { amount: 42_700 }));
    expect(result.found).toEqual([]);
    expect(result.explained).toBe(0);
  });
});

describe("off by a figure, with no word of which way", () => {
  const way = (rows: readonly Transaction[], by: Centavos) => whichWay({ transactions: rows, account: "Wallet A", asOf: TODAY, countAhead: true }, held(rows), by);
  it("goes the way the ledger has a reason for", () => {
    const noFee = edit((t) => t.type === "Transfer" && t.date === "2026-08-02", { fee: 0 });
    expect(way(noFee, 1_500)).toBe(held(noFee) - 1_500);
  });
  it("is asked when neither way has one", () => {
    expect(way(ROWS, 12_345)).toBeNull();
  });
});
