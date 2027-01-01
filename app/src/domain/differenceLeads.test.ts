/**
 * Which cause of a difference is named first, and what is never claimed
 * (1 January 2027). One lookalike pair used to be called "found" whatever the
 * difference was, and everything else was listed in no order.
 *
 * Every figure here is invented.
 */
import { describe, expect, it } from "vitest";

import { walletBalance } from "./balances";
import { settledOn } from "./differenceLeads";
import { clueWords, investigate, type Clue, type Investigation, type StatementLine } from "./investigate";
import { KEPT_NOTE } from "./integrity";
import type { Transaction } from "./types";

let n = 0;
const row = (over: Partial<Transaction>): Transaction => {
  n += 1;
  return { id: `r${n}`, recordNumber: n, date: "2026-05-01", type: "Spending", fromWallet: "Wallet A", toWallet: "", category: "Spending", item: "Pets", description: "", amount: 0, fee: 0, total: 0, notes: "", status: "Paid", ...over };
};
const spend = (date: string, amount: number, item: string, description = "", wallet = "Wallet A"): Transaction => row({ date, amount, total: amount, item, description, fromWallet: wallet });
const income = (date: string, amount: number, item: string, wallet = "Wallet A"): Transaction => row({ date, type: "Revenue", category: "Revenue", fromWallet: "", toWallet: wallet, amount, total: amount, item, status: "Received" });
const move = (date: string, amount: number, fee: number, from: string, to: string, description = ""): Transaction => row({ date, type: "Transfer", category: "", item: "Transfer", fromWallet: from, toWallet: to, amount, fee, total: amount + fee, description, status: "Transferred" });

const look = (rows: readonly Transaction[], by: number, statement?: readonly StatementLine[], account = "Wallet A"): Investigation =>
  investigate({ account, actual: walletBalance(rows, account) - by, transactions: rows, asOf: "2026-05-30", statement });
const rowsIn = (c: Clue | undefined): readonly number[] => (c === undefined ? [] : "rows" in c ? c.rows.map((t) => t.recordNumber) : "row" in c ? [c.row.recordNumber] : "parts" in c ? c.parts.flatMap(rowsIn) : []);

describe("a pair that looks alike", () => {
  const rows = [
    income("2026-05-01", 900_000, "Side Work"),
    spend("2026-05-10", 45_000, "Camping", "tent pegs"),
    spend("2026-05-10", 45_000, "Camping", "tent pegs"),
    move("2026-05-12", 60_000, 1_000, "Wallet A", "Wallet B"),
    move("2026-05-15", 50_000, 1_000, "Wallet A", "Wallet B"),
    move("2026-05-18", 70_000, 0, "Wallet A", "Wallet B"),
  ];

  it("is the difference when it comes to all of it", () => {
    const seen = look(rows, -45_000);
    expect(seen.unexplained).toBe(0);
    expect(seen.found[0]?.kind).toBe("duplicate");
  });

  it("does not hide a fee left out when the difference is something else", () => {
    const seen = look(rows, 1_000);
    expect(seen.found).toEqual([]);
    expect(seen.possible[0]?.kind).toBe("fee-missing");
    expect(rowsIn(seen.possible[0])).toEqual([rows[5]!.recordNumber]);
    expect((seen.against ?? []).some((c) => c.kind === "duplicate")).toBe(true);
  });

  it("is never named again once it was looked at and kept", () => {
    const kept = rows.map((t, i) => (i === 2 ? { ...t, notes: KEPT_NOTE } : t));
    const seen = look(kept, -45_000);
    expect([...seen.found, ...seen.possible, ...(seen.against ?? [])].some((c) => c.kind === "duplicate")).toBe(false);
  });
});

describe("what is likeliest comes first", () => {
  it("names an entry on the wrong account, with why", () => {
    const rows = [
      income("2026-04-01", 900_000, "Side Work"),
      income("2026-04-01", 900_000, "Side Work", "Wallet B"),
      ...[2, 9, 16, 23].map((d) => spend(`2026-04-${String(d).padStart(2, "0")}`, 30_000 + d, "Disney")),
      spend("2026-05-14", 32_500, "Disney", "", "Wallet B"),
    ];
    const seen = look(rows, 32_500);
    const first = seen.possible[0];
    expect(first?.kind).toBe("wrong-account");
    expect(rowsIn(first)).toEqual([rows[6]!.recordNumber]);
    expect(first?.because ?? "").toMatch(/usually/);
    expect(first ? clueWords(first) : "").toContain("Wallet B");
  });

  it("finds a move into the account that was saved with no To", () => {
    const rows = [
      income("2026-05-01", 900_000, "Side Work"),
      income("2026-05-01", 900_000, "Side Work", "Wallet B"),
      move("2026-05-06", 80_000, 0, "Wallet B", "Wallet A", "top up"),
      move("2026-05-11", 64_000, 0, "Wallet B", "", "top up"),
    ];
    const seen = look(rows, -64_000);
    expect(seen.possible[0]?.kind).toBe("half");
    expect(rowsIn(seen.possible[0])).toEqual([rows[3]!.recordNumber]);
  });

  it("adds two odd things that come to it exactly", () => {
    const rows = [
      income("2026-05-01", 900_000, "Side Work"),
      spend("2026-05-10", 45_300, "Camping", "tent pegs"),
      spend("2026-05-10", 45_300, "Camping", "tent pegs"),
      move("2026-05-12", 60_000, 1_500, "Wallet A", "Wallet B"),
      move("2026-05-15", 50_000, 1_500, "Wallet A", "Wallet B"),
      move("2026-05-18", 70_000, 0, "Wallet A", "Wallet B"),
    ];
    const seen = look(rows, -45_300 + 1_500);
    const all = [...seen.found, ...seen.possible];
    expect(all.some((c) => c.kind === "several" && rowsIn(c).includes(rows[5]!.recordNumber))).toBe(true);
  });

  it("says under a peso is centavos left off", () => {
    const seen = look([income("2026-05-01", 900_000, "Side Work"), spend("2026-05-10", 45_300, "Camping")], 37);
    expect(seen.possible.map((c) => clueWords(c)).join(" ")).toMatch(/centavos/i);
  });

  it("reads the day an account was last settled by hand", () => {
    const rows = [income("2026-05-01", 900_000, "Side Work"), spend("2026-05-20", 12_000, "Unknown", "Spent, not written down at the time"), spend("2026-05-22", 5_000, "Water")];
    expect(settledOn({ all: rows, account: "Wallet A", asOf: "2026-05-30" })).toBe("2026-05-20");
    expect(settledOn({ all: rows, account: "Wallet B", asOf: "2026-05-30" })).toBeNull();
  });
});

describe("with the account's own history", () => {
  const rows = [
    income("2026-05-01", 900_000, "Side Work"),
    income("2026-05-01", 900_000, "Side Work", "Wallet B"),
    spend("2026-05-10", 45_300, "Camping"),
    spend("2026-05-14", 32_500, "Disney", "", "Wallet B"),
    spend("2026-05-20", 11_000, "Water"),
  ];
  const line = (date: string, amount: number): StatementLine => ({ date, amount, description: "" });

  it("never calls an entry missing that is saved on another account", () => {
    const seen = look(rows, 32_500, [line("2026-05-10", -45_300), line("2026-05-14", -32_500), line("2026-05-20", -11_000)]);
    const all = [...seen.found, ...seen.possible];
    const named = all.find((c) => rowsIn(c).includes(rows[3]!.recordNumber));
    expect(named !== undefined || all.some((c) => /#/.test(c.because ?? ""))).toBe(true);
  });
});
