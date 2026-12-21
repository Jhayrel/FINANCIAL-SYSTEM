import { describe, expect, it } from "vitest";
import { asksSetAside, setAsideFrom, setAsideLine, setAsideWords, usualDayOf } from "./setAside";
import { formatMoney } from "./money";

const day = (d: string) => d;

describe("what can be set aside without breaking safe to spend", () => {
  it("keeps a usual day for every day and offers the rest, in whole ₱10s", () => {
    const s = setAsideFrom({ safe: 1_234_567, daysLeft: 30, lastsUntil: "2027-01-19" }, 30_000);
    expect(s.keep).toBe(900_000);
    expect(s.amount).toBe(334_000);
    expect(s.perDayAfter).toBe(Math.floor((1_234_567 - 334_000) / 30));
    expect(s.perDayAfter).toBeGreaterThanOrEqual(30_000);
    expect(s.short).toBe(0);
    expect(setAsideWords(s, 1_234_567, formatMoney, day)).toContain("**You can set aside ₱3,340.00**");
  });

  it("offers nothing when safe to spend is under a usual day, and says by how much a day", () => {
    const s = setAsideFrom({ safe: 48_000, daysLeft: 30, lastsUntil: "2027-01-19" }, 35_000);
    expect(s.amount).toBe(0);
    expect(s.perDayAfter).toBe(1_600);
    const words = setAsideWords(s, 48_000, formatMoney, day);
    expect(words).toContain("**Nothing is spare to set aside:**");
    expect(words).toContain("₱334.00 lighter than a usual day");
    expect(words).toContain("is ₱480.00, over 30 days.");
    expect(setAsideLine(s, formatMoney)).toBe("A usual day is ₱350.00, and safe to spend gives ₱16.00 a day: nothing is spare yet.");
  });

  it("a very large balance is mostly set aside, never a huge daily figure", () => {
    // Twelve million in the wallets: a what-if like the owner's of 20 December 2026.
    const s = setAsideFrom({ safe: 1_200_000_000, daysLeft: 30, lastsUntil: "2027-01-19" }, 45_000);
    expect(s.amount).toBe(1_198_650_000);
    expect(s.perDayAfter).toBeLessThan(46_000);
    expect(s.perDayAfter).toBeGreaterThanOrEqual(45_000);
  });

  it("a usual day leaves out what allocations already hold for the same kind", () => {
    const advice = { items: [{ name: "Food", amount: 600_000 }, { name: "Gas", amount: 150_000 }], fees: 3_000 };
    expect(usualDayOf(advice, [], 30)).toBe(25_100);
    expect(usualDayOf(advice, [{ kind: "Gas", amount: 100_000 }], 30)).toBe(21_766);
    expect(usualDayOf(advice, [{ kind: "Gas", amount: 900_000 }], 30)).toBe(20_100);
  });

  it("with no usual day to read, suggests nothing", () => {
    const s = setAsideFrom({ safe: 500_000, daysLeft: 10, lastsUntil: "2027-01-19" }, 0);
    expect(setAsideLine(s, formatMoney)).toContain("Too few months");
    expect(setAsideWords(s, 500_000, formatMoney, day)).toContain("no amount to set aside is suggested");
  });

  it("knows the question, and never takes a saving already made for it", () => {
    for (const q of [
      "So how much I can set aside without breaking my safe to spend?",
      "With my current balance and safe to spend can I save some without breaking my safe to spend?",
      "how much should I put in savings this month",
      "can you recommend how much to save",
    ])
      expect(asksSetAside(q), q).toBe(true);
    for (const q of ["I set aside 500 to savings", "I saved 200 today", "how is my savings goal going", "I spent 120 food cash"]) expect(asksSetAside(q), q).toBe(false);
  });
});
