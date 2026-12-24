/**
 * Questions about money moved between the owner's own accounts.
 *
 * "How much did I move to savings this month" was answered with what is safe
 * to spend, and "transfer to Savings Bank" with its balance (23 December 2026
 * sweep). The small ledger has one cash out; the transfers here are added to
 * it and can be summed by hand:
 *
 *   Wallet B to Savings Bank  June 1,000.00, July 1,500.00 (fee 15.00), August 2,000.00
 *   Savings Bank to Cash      August 500.00
 *   Wallet B to Cash          July 400.00
 */
import { describe, expect, it } from "vitest";

import { canMoveWords, movedAgain, movedAnswer, movedQuestion, readCanMove, readMovedAsk, type MovedAsk, type MovedLists } from "./movedAsk";
import { LISTS, ROWS, TODAY } from "./smallLedger.testkit";
import type { Transaction } from "./types";

const lists: MovedLists = { wallets: LISTS.wallets, savings: LISTS.savings, kinds: [...LISTS.spendingTypes.map((k) => k.name), ...LISTS.bills, "To savings", "Cash out"], asOf: TODAY };
const move = (recordNumber: number, date: string, fromWallet: string, toWallet: string, amount: number, fee = 0): Transaction => ({
  id: `m${recordNumber}`, recordNumber, date, type: "Transfer", fromWallet, toWallet, category: fee ? "Spending" : "", item: fee ? "Transaction Fee" : "", description: "", amount, fee, total: amount + fee, notes: "", status: "Transferred",
});
const rows: readonly Transaction[] = [
  ...ROWS,
  move(16, "2026-06-10", "Wallet B", "Savings Bank", 100_000),
  move(17, "2026-07-10", "Wallet B", "Savings Bank", 150_000, 1_500),
  move(18, "2026-08-10", "Wallet B", "Savings Bank", 200_000),
  move(19, "2026-08-20", "Savings Bank", "Cash", 50_000),
];
const read = (said: string): MovedAsk | null => readMovedAsk(said, lists);
const words = (said: string): string => {
  const ask = read(said);
  expect(ask, said).not.toBeNull();
  return movedAnswer(ask!, rows, { savings: LISTS.savings, asOf: TODAY }).words;
};

describe("which moves are asked about", () => {
  it("reads both sides, the days, and what is wanted of them", () => {
    expect(read("how much did I move to savings this month")).toMatchObject({ kind: "sum", from: null, to: { all: "savings", accounts: ["Savings Bank"] }, when: { from: "2026-08-01" } });
    expect(read("how much did I transfer from wallet b to savings bank in july 2026")).toMatchObject({ kind: "sum", from: { name: "Wallet B" }, to: { name: "Savings Bank" }, when: { from: "2026-07-01", to: "2026-07-31" } });
    expect(read("how many times did I transfer to savings bank")).toMatchObject({ kind: "times" });
    expect(read("when did I last transfer to savings bank")).toMatchObject({ kind: "last" });
    expect(read("show my transfers from wallet b to savings bank")).toMatchObject({ kind: "list" });
    expect(read("chart my transfers to savings by month this year")).toMatchObject({ kind: "chart", to: { all: "savings" } });
  });

  it("is never what is held, spent, planned, or an entry being made", () => {
    for (const said of [
      "how much is in savings bank",
      "how much can I transfer to savings bank",
      "how much should I move to savings",
      "how much did I spend on transfer fees",
      "transfer 500 from wallet b to savings bank",
      "how much interest did savings bank earn",
      "how much food did I move",
      "how much did I spend this month",
    ])
      expect(read(said), said).toBeNull();
  });
});

describe("the answer", () => {
  it("leads with the sum of those days", () => {
    expect(words("how much did I move to savings this month")).toMatch(/^\*\*₱2,000\.00/);
    expect(words("how much did I transfer to savings bank in july 2026")).toMatch(/^\*\*₱1,500\.00/);
    expect(words("how much did I transfer to savings bank this year")).toMatch(/^\*\*₱4,500\.00/);
  });
  it("says the fee apart, and what came back out", () => {
    expect(words("how much did I transfer to savings bank in july 2026")).toContain("₱15.00");
    expect(words("how much did I move to savings this month")).toContain("₱500.00");
  });
  it("counts them, and finds the last one", () => {
    expect(words("how many times did I transfer to savings bank this year")).toMatch(/3/);
    expect(words("when did I last transfer to savings bank")).toContain("August 10, 2026");
  });
  it("says so when there is none, never another figure", () => {
    const none = words("how much did I transfer from wallet a to savings bank");
    expect(none).not.toMatch(/₱[1-9]/);
  });
  it("draws them in the colour of a move, month by month", () => {
    const chart = movedAnswer(read("chart my transfers to savings by month this year")!, rows, { savings: LISTS.savings, asOf: TODAY }).chart;
    expect(chart?.measure).toBe("moved");
    expect(chart?.rows.map((r) => r.value).filter((v) => v > 0)).toEqual([100_000, 150_000, 200_000]);
    expect(chart?.total).toBe(450_000);
  });
});

describe("a short message after it", () => {
  const first = read("how much did I transfer to savings bank this month")!;
  const next = (said: string, ask = first): string | null => {
    const again = movedAgain(said, ask, lists);
    return again ? movedAnswer(again, rows, { savings: LISTS.savings, asOf: TODAY }).words : null;
  };
  it("moves the days, a side, or what is asked", () => {
    expect(next("and last month?")).toMatch(/^\*\*₱1,500\.00/);
    expect(movedAgain("from cash?", first, lists)).toMatchObject({ from: { name: "Cash" }, to: { name: "Savings Bank" } });
    expect(movedAgain("how many times?", first, lists)?.kind).toBe("times");
    expect(movedAgain("the other way?", first, lists)).toMatchObject({ from: { name: "Savings Bank" }, to: null });
  });
  it("is nothing for a message about something else", () => {
    for (const said of ["thanks", "and food?", "add lunch 120", "how much is in cash"]) expect(movedAgain(said, first, lists), said).toBeNull();
  });
  it("can be asked again whole, and read back the same", () => {
    expect(read(movedQuestion(first, " in July 2026"))).toMatchObject({ kind: "sum", to: { name: "Savings Bank" }, when: { from: "2026-07-01" } });
  });
});

describe("how much can still be moved", () => {
  const can = (said: string, holds: number, spare: number): string => {
    const sides = readCanMove(said, lists);
    expect(sides?.from, said).toBeTruthy();
    return canMoveWords({ from: sides!.from!, to: sides!.to }, { holds, spare, until: "2026-09-27", savings: LISTS.savings });
  };
  it("is no more than the account holds, nor than is spare", () => {
    expect(can("how much can I move from wallet b to savings bank", 391_726, 5_348_000)).toContain("₱3,917.26");
    expect(can("how much can I move from wallet b to savings bank", 5_000_000, 100_000)).toContain("₱1,000.00");
  });
  it("is only that question", () => {
    expect(readCanMove("how much did I move to savings bank", lists)).toBeNull();
    expect(readCanMove("how much can I spend", lists)).toBeNull();
  });
});

describe("the most in a month, when two months tie", () => {
  it("names both", () => {
    // April 500.00 (not a full month), May 1,900.00, June 1,000.00, July 1,900.00.
    const tied = [...rows, move(20, "2026-04-20", "Wallet B", "Savings Bank", 50_000), move(21, "2026-05-10", "Wallet B", "Savings Bank", 190_000)];
    const said = movedAnswer(read("chart my transfers by month")!, tied, { savings: LISTS.savings, asOf: TODAY }).words;
    expect(said).toContain("The most in a month was May and July 2026, ₱1,900.00; the least June 2026, ₱1,000.00.");
  });
});
