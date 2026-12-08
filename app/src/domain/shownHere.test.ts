/** "Can you show me here" after an answer about entries (4 December 2026). Ledger rows are invented. */
import { describe, expect, it } from "vitest";

import { asksToShowHere, rowsNamedIn } from "./shownHere";
import type { Transaction } from "./types";

const row = (id: string, n: number, date: string, amount: number, extra: Partial<Transaction> = {}): Transaction => ({ id, recordNumber: n, date, type: "Spending", fromWallet: "Wallet A", toWallet: "", category: "Spending", item: "Food", description: "", amount, fee: 0, total: amount, notes: "", status: "Paid", ...extra });

describe("showing the entries an answer was about", () => {
  it("knows the ask", () => {
    for (const s of ["Can you show me here", "show me", "show them", "where are they?", "show me those entries", "pls show me the duplicates here"]) expect(asksToShowHere(s)).toBe(true);
    for (const s of ["show me my balance", "can you show that in chart?", "show me a chart of this month", "show me how much I spent on food"]) expect(asksToShowHere(s)).toBe(false);
  });

  it("finds them by the day and amount said together", () => {
    const a = row("a", 10, "2026-11-21", 120_000);
    const b = row("b", 11, "2026-11-21", 120_000);
    const fees = row("a-charge", 10, "2026-11-21", 9_000, { partOf: "a" });
    const other = row("c", 12, "2026-11-22", 120_000);
    const said = "You have two possible repeats on **November 21, 2026**, for **PHP 1,200.00** and PHP 90.00. Your Cash is low.";
    expect(rowsNamedIn(said, [a, b, fees, other], "2026-12-04").map((c) => c.row.recordNumber)).toEqual([10, 11]);
  });

  it("takes record numbers first, and names nothing when the answer names nothing", () => {
    const rows = [row("a", 10, "2026-11-21", 100), row("b", 11, "2026-11-21", 100)];
    expect(rowsNamedIn("Records #0011 and #10 look alike.", rows, "2026-12-04").map((c) => c.row.id)).toEqual(["b", "a"]);
    expect(rowsNamedIn("You have PHP 500.00 safe to spend until December ends.", rows, "2026-12-04")).toEqual([]);
  });
});
