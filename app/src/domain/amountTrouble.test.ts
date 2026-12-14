/**
 * A figure typed and refused is said, never silently asked for again, and a
 * comma slip is never read as the figure inside it (14 December 2026 chat run).
 */
import { describe, expect, it } from "vitest";

import { REFERENCE, TODAY } from "./eval/corpus";
import { readEntry } from "./readEntry";

const read = (s: string) => readEntry(s, [], REFERENCE, TODAY);

describe("a figure that is not an amount", () => {
  it("never reads a comma slip as the thousands inside it", () => {
    for (const said of ["lunch 1,0000 cash", "food 1,00 cash", "spent 12,50 on lunch cash"]) {
      const r = read(said);
      expect(r.draft.amount, said).toBeNull();
      expect(r.worthOffering, said).toBe(true);
      expect(r.because.some((b) => /is not a figure: a comma comes before exactly three digits/.test(b)), said).toBe(true);
    }
  });

  it("still reads a comma that groups thousands", () => {
    expect(read("lunch 1,000 cash").draft.amount).toBe(100_000);
    expect(read("spent 1,234,567.50 on lunch cash").draft.amount).toBe(123_456_750);
  });

  it("says why zero and a figure past the limit are asked again", () => {
    expect(read("spent 0 on lunch cash").because).toContain("₱0.00 is not an amount. Say how much it was.");
    const big = read("spent 99999999999 lunch cash");
    expect(big.draft.amount).toBeNull();
    expect(big.because).toContain("99999999999 is more than one entry can hold: ₱999,999,999.99 at most. Say how much it was.");
  });

  it("says nothing about a figure that was read", () => {
    expect(read("spent 120 on lunch cash").because.some((b) => /Say how much it was/.test(b))).toBe(false);
  });
});
