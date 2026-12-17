import { describe, expect, it } from "vitest";
import { asksWhatCovers, coverWith, coverWords, type DueThing } from "./coverWith";
import { formatMoney } from "./money";

// Invented figures only.
const things: DueThing[] = [
  { kind: "bill", name: "Phone plan", amount: 30000, dueOn: "2026-12-20" },
  { kind: "debt", name: "Card", amount: 150000, dueOn: "2026-12-22" },
  { kind: "bill", name: "Music", amount: 9000, dueOn: "2026-12-28" },
  { kind: "allocation", name: "Fuel", amount: 50000 },
];
const day = (d: string) => d;

describe("what a sum covers", () => {
  it("reads the question and its one figure, never as an entry", () => {
    expect(asksWhatCovers("with my 1,250.40 what can I cover only")).toBe(125040);
    expect(asksWhatCovers("what can 3000 pay")).toBe(300000);
    expect(asksWhatCovers("is 1500 enough for my bills")).toBe(150000);
    expect(asksWhatCovers("what bills can I pay with 2000?")).toBe(200000);
    expect(asksWhatCovers("paid 300 for the phone plan")).toBeNull();
    expect(asksWhatCovers("what can I cover")).toBeNull();
  });

  it("pays in order, skips one that does not fit, keeps the rest", () => {
    const c = coverWith(100000, things);
    expect(c.covered.map((t) => t.name)).toEqual(["Phone plan", "Music", "Fuel"]);
    expect(c.short.map((t) => t.name)).toEqual(["Card"]);
    expect(c.left).toBe(100000 - 30000 - 9000 - 50000);
    const words = coverWords(c, formatMoney, day);
    expect(words).toContain("covers these 3");
    expect(words).toContain("Not covered");
  });

  it("says what is left when everything fits", () => {
    const c = coverWith(300000, things);
    expect(c.short).toHaveLength(0);
    expect(coverWords(c, formatMoney, day)).toContain("₱610.00 is left");
  });
});
