/**
 * One saved entry asked about: by "Ask about it" on its sheet, by its number,
 * or by "that" after it was shown (22 December 2026). Invented rows.
 */
import { describe, expect, it } from "vitest";

import { asksAboutThat, entryFacts, readAboutEntry } from "./entryAbout";
import type { Transaction } from "./types";

let n = 40;
const row = (over: Partial<Transaction>): Transaction => {
  n += 1;
  const amount = over.amount ?? 12_000;
  const fee = over.fee ?? 0;
  return { id: `t${n}`, recordNumber: n, date: "2026-08-04", type: "Spending", fromWallet: "Cash", toWallet: "", category: "Spending", item: "Food", description: "", amount, fee, total: amount + fee, notes: "", status: "Paid", ...over };
};

const SEED = "About #0045 (Food, ₱120.00, Aug 4, 2026):";

describe("the words 'Ask about it' writes", () => {
  it("on their own ask for everything about that entry", () => {
    for (const said of [SEED, `${SEED} `, `${SEED} please`]) expect(readAboutEntry(said), said).toMatchObject({ kind: "explain", records: [45] });
  });

  it("a question after them is asked about it", () => {
    expect(readAboutEntry(`${SEED} is that normal?`)).toEqual({ kind: "explain", records: [45], question: "is that normal?" });
    expect(readAboutEntry(`${SEED} why so high`)).toMatchObject({ kind: "explain", question: "why so high" });
  });

  it("something to do to it is that, with its number where 'it' was", () => {
    expect(readAboutEntry(`${SEED} delete it`)).toEqual({ kind: "rewrite", text: "delete #0045" });
    expect(readAboutEntry(`${SEED} change it to 150`)).toEqual({ kind: "rewrite", text: "change #0045 to 150" });
    expect(readAboutEntry(`${SEED} can you move it to Transport?`)).toMatchObject({ kind: "rewrite", text: expect.stringContaining("move #0045 to Transport") });
    expect(readAboutEntry(`${SEED} it should be 150`)).toEqual({ kind: "rewrite", text: "#0045 should be 150" });
  });

  it("the day and the amount in the brackets are never read as the message", () => {
    const read = readAboutEntry(`${SEED} compare with #0044`);
    expect(read).toEqual({ kind: "rewrite", text: "#0045: compare with #0044" });
  });
});

describe("an entry named by its number", () => {
  it("one, or a few", () => {
    expect(readAboutEntry("explain #45")).toMatchObject({ kind: "explain", records: [45] });
    expect(readAboutEntry("can you tell me more about entry #0046 and #0045?")).toMatchObject({ kind: "explain", records: [46, 45] });
  });

  it("an order about it, or a word list with a number in it, is not this", () => {
    for (const said of ["delete #0045", "change #0045 to 150", "add 150 food cash", "how much is 45", "what did I spend on food"]) expect(readAboutEntry(said), said).toBeNull();
  });
});

describe("'that', straight after one entry was shown", () => {
  it("asks about it", () => {
    for (const said of ["let me know about that", "why so high?", "is that normal?", "tell me more", "what was that for", "explain", "is it more than usual"]) expect(asksAboutThat(said), said).toBe(true);
  });

  it("an order, a new question or a new entry does not", () => {
    for (const said of ["delete that", "change it to 150", "how much did I spend on food this week", "that is all", "what about this month", "add 150 food cash", "what is my balance"]) expect(asksAboutThat(said), said).toBe(false);
  });
});

describe("what is said about it", () => {
  const before = row({ date: "2026-07-30", amount: 10_000, total: 10_000 });
  const same = row({ date: "2026-08-04", item: "Transport", amount: 6_000, total: 6_000 });
  const t = row({ date: "2026-08-04", description: "lunch out", amount: 12_000, total: 12_000, notes: "with Dan" });
  const facts = entryFacts(t, [before, same, t], { flagged: "nothing" });

  it("is worked out from the ledger, its own line first", () => {
    expect(facts.split("\n")[0]).toContain(`#${String(t.recordNumber).padStart(4, "0")}`);
    expect(facts).toContain("₱120.00 went to Food from Cash");
    expect(facts).toContain('written as "lunch out"');
    // 120 of the 180 spent that day and that month.
    expect(facts).toContain("67% of the ₱180.00 spent that month");
    expect(facts).toContain("₱120.00 of the ₱180.00 spent that day over 2 entries");
    expect(facts).toContain("₱100.00, 5 days earlier");
    expect(facts).toContain("Its note says: with Dan");
  });

  it("money moved between two wallets is still yours, and its fee is said", () => {
    const moved = row({ type: "Transfer", category: "Transfer", item: "", fromWallet: "Wallet B", toWallet: "Cash", amount: 50_000, fee: 1_500, total: 51_500 });
    const said = entryFacts(moved, [moved]);
    expect(said).toContain("moved from Wallet B to Cash, still yours");
    expect(said).toContain("₱15.00 of it was the fee");
  });
});
