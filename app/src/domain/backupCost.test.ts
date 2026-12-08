/** A backup that would use up the day's free reads asks first (8 December 2026 review). */
import { describe, expect, it } from "vitest";

import { backupCost, backupCostWords } from "./backupCost";

describe("what a backup costs of today's reads", () => {
  it("goes ahead quietly with plenty left", () => {
    expect(backupCost(11_000, 2_000, 50_000)).toEqual({ reads: 11_000, usedToday: 2_000, leftAfter: 37_000, ask: false });
  });
  it("asks when it would take the day past four fifths", () => {
    expect(backupCost(30_000, 12_000, 50_000).ask).toBe(true);
    expect(backupCost(45_000, 0, 50_000).ask).toBe(true);
  });
  it("says plainly when it would go over", () => {
    const words = backupCostWords(backupCost(48_000, 5_000, 50_000), 50_000, "4:00 PM");
    expect(words.title).toBe("This backup would use up today's free database reads");
    expect(words.body).toContain("refuse reads until 4:00 PM");
    const dashes = [0x2013, 0x2014].map((c) => String.fromCharCode(c));
    for (const d of dashes) expect(words.body).not.toContain(d);
  });
});
