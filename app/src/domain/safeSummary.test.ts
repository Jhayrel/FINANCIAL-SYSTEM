import { describe, expect, it } from "vitest";

import { formatMoney } from "./money";
import { safeSummary, safeSummaryWords } from "./safeSummary";
import { setAsideFrom } from "./setAside";

const safe = { perDay: 20_000, perDayAfter: 19_000, safe: 600_000, wallets: 900_000, lastsUntil: "2026-12-30", monthDaysLeft: 10, daysLeft: 30, free: 600_000, reservedAhead: 50_000 };
const needs = { wallets: 900_000, monthNeed: 250_000 };

describe("safe to spend in one list", () => {
  it("today, each day after, the total, the month alone, the wallets, and what can be set aside", () => {
    const s = safeSummary(safe, needs, setAsideFrom(safe, 10_000), "December", formatMoney);
    expect(s.lines.map((l) => [l.key, l.value])).toEqual([
      ["today", 20_000],
      ["total", 600_000],
      ["month", 650_000],
      ["wallets", 900_000],
      ["aside", 300_000],
    ]);
    expect(s.coveredWords).toBe("Everything due by December 30 is covered.");
    expect(s.lines.map((l) => l.label)).toEqual(["You can spend today", "Free until December 30", "Free in December only", "In your wallets", "You can save"]);
    expect(s.lines[0]?.hint).toBe("Then ₱190.00 a day until December 30");
    expect(safeSummaryWords(s, formatMoney)).toMatch(/^Shown as: You can spend today ₱200\.00 \(Then ₱190\.00 a day until December 30\); Free until December 30 ₱6,000\.00/);
  });

  it("no month line when nothing is due early next month, and short said in the over colour", () => {
    const s = safeSummary({ ...safe, reservedAhead: 0, perDay: 0, free: -12_000 }, needs, setAsideFrom(safe, 30_000), "December", formatMoney);
    expect(s.lines.some((l) => l.key === "month")).toBe(false);
    expect(s.lines.find((l) => l.key === "today")?.short).toBe(true);
    // Short of what is due: nothing can be saved, so the line is not shown.
    expect(s.lines.some((l) => l.key === "aside")).toBe(false);
    expect(s.covered).toBe(false);
    expect(s.coveredWords).toBe("The wallets are ₱120.00 short of what is due by December 30.");
  });

  it("says nothing twice when nothing is safe (owner's phone, 21 December 2026)", () => {
    const s = safeSummary({ ...safe, perDay: 0, perDayAfter: 0, safe: 0, free: -4_250 }, needs, setAsideFrom(safe, 10_000), "December", formatMoney);
    expect(s.lines[0]?.hint).toBe("Nothing more until money comes in");
    expect(s.lines.map((l) => l.key)).toEqual(["today", "month", "wallets"]);
    expect(s.coveredWords).toBe("The wallets are ₱42.50 short of what is due by December 30.");
  });

  it("an aside of nothing, while covered, keeps its line and its reason", () => {
    const s = safeSummary({ ...safe, reservedAhead: 0 }, needs, setAsideFrom(safe, 30_000), "December", formatMoney);
    expect(s.lines.find((l) => l.key === "aside")?.hint).toMatch(/^Nothing spare: each day is ₱100\.00 under a usual day/);
  });
});
