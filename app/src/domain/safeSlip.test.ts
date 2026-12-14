import { describe, expect, it } from "vitest";

import { formatMoney } from "./money";
import { safeFiguresGiven, safeNote, safeSlips } from "./safeSlip";

const given = [
  "## Safe to spend, the Dashboard's figure",
  "Spending wallets PHP 2,000.00, less bills PHP 800.00 and planned spending PHP 1,200.00: PHP 0.00 is safe to spend until January 6.",
  "Before plans, today: PHP 40.00 today, PHP 1,200.00 set aside.",
  "Spending budget left PHP 9,000.00.",
].join("\n");

describe("a figure called safe to spend that is not the app's (8 December 2026)", () => {
  const allowed = safeFiguresGiven(given);

  it("flags the wallets less the bills, called safe", () => {
    const answer = "After accounting for remaining bills, you have **PHP 1,200.00** safe to spend in your wallets for the rest of the month.";
    expect(safeSlips(answer.replace("1,200.00", "1,234.00"), allowed)).toEqual([123_400]);
  });

  it("reads the figure after the words too", () => {
    expect(safeSlips("Safe to spend is PHP 1,234.00.", allowed)).toEqual([123_400]);
    expect(safeSlips("Safe to spend until January 6: PHP 0.00.", allowed)).toEqual([]);
  });

  it("leaves the app's own figures, and figures not called safe, alone", () => {
    expect(safeSlips("PHP 0.00 is safe to spend, and PHP 40.00 before plans today.", allowed)).toEqual([]);
    expect(safeSlips("Your budget has PHP 9,000.00 left.", allowed)).toEqual([]);
  });

  it("says what the app's figure is", () => {
    const note = safeNote("you have PHP 1,234.00 safe to spend", allowed, 0, "until January 6", formatMoney);
    expect(note).toContain("₱1,234.00 is called safe to spend here, but the app's safe to spend is ₱0.00 until January 6");
    expect(safeNote("PHP 0.00 is safe to spend", allowed, 0, "until January 6", formatMoney)).toBe("");
  });
});
