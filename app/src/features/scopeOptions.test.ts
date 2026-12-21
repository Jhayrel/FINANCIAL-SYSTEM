import { describe, expect, it } from "vitest";
import { scopeOptions } from "./Budget";

const ids = (y: number, m: number, ahead: boolean) => scopeOptions(y, m, ahead).map((o) => o.id);

describe("which months a budget can be saved to", () => {
  it("offers this month and the rest of the year mid-year", () => {
    expect(scopeOptions(2026, 8, false)).toEqual([
      { id: "month", label: "Aug only" },
      { id: "rest", label: "Aug to Dec" },
    ]);
  });

  it("drops 'to Dec' in December, where it would mean the same month", () => {
    expect(ids(2026, 12, false)).toEqual(["month"]);
  });

  it("offers the whole year only when a month before is still to come", () => {
    expect(ids(2027, 3, true)).toEqual(["month", "rest", "year"]);
    expect(scopeOptions(2027, 3, true).at(-1)?.label).toBe("All 2027");
    expect(ids(2026, 3, false)).toEqual(["month", "rest"]);
  });

  it("a December still ahead can reach back over the year", () => {
    expect(ids(2027, 12, true)).toEqual(["month", "year"]);
  });
});
