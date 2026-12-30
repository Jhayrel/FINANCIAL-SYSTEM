/** So much at a time towards a sum. Every figure is invented. */
import { describe, expect, it } from "vitest";
import { formatMoney } from "./money";
import { readSaveRate, saveRateWords, saveSteps } from "./saveRate";

describe("saving so much at a time", () => {
  it.each([
    ["if i save 100 a day when will i have 10000?", [1_000_000, 10_000, "day"]],
    ["how long until i have 10,000 if i save 50 a day", [1_000_000, 5_000, "day"]],
    ["i want to save 20k, how long at 500 per week?", [2_000_000, 50_000, "week"]],
    ["kailan ako magkakaroon ng 6000 kung mag ipon ako ng 1000 kada buwan", [600_000, 100_000, "month"]],
  ])("%s", (said, want) => {
    const r = readSaveRate(said);
    expect(r && [r.target, r.each, r.per]).toEqual(want);
  });

  it("is not a target with a day, a limit, or one figure", () => {
    for (const said of ["how much a day to save 10000 by june?", "how long until i have 10000", "when did i spend 100 a day", "save 100 a day", "how long will 5000 last at 100 a day"]) expect([said, readSaveRate(said)]).toEqual([said, null]);
  });

  it("counts the first one today, and works across a short month", () => {
    expect(saveSteps(1_000_000, 10_000, "day", "2026-12-30")).toEqual({ times: 100, on: "2027-04-08" });
    expect(saveSteps(100_050, 10_000, "week", "2026-12-30")).toEqual({ times: 11, on: "2027-03-10" });
    expect(saveSteps(200_000, 100_000, "month", "2026-12-31")).toEqual({ times: 2, on: "2027-01-31" });
    expect(saveSteps(300_000, 100_000, "month", "2026-12-31").on).toBe("2027-02-28");
  });

  it("says the days, what is saved already, and whether there is room", () => {
    const now = { savings: 200_000, kept: 100_000, span: "September to November", safeToday: 5_000, asOf: "2026-12-30" };
    const words = saveRateWords({ target: 1_000_000, each: 10_000, per: "day" }, now, formatMoney);
    expect(words).toContain("**100 days: you reach ₱10,000.00 on April 8, 2027**");
    expect(words).toContain("Counting that, it takes 80 days.");
    expect(words).toContain("| ₱50.00 a day | 200 days |");
    expect(words).toContain("₱2,000.00 a month has to come from spending less or earning more");
    expect(words).toContain("Safe to spend today is ₱50.00, less than ₱100.00");
  });
});
