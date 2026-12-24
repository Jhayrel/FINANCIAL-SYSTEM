/** What a usual month is made of. Checked by hand against the small invented ledger. */
import { describe, expect, it } from "vitest";
import { asksUsualMonth, usualMonthParts, usualMonthWords } from "./usualMonth";
import { formatMoney } from "./money";
import { LISTS, ROWS, TODAY } from "./smallLedger.testkit";
import type { Transaction } from "./types";

describe("a usual month, laid out", () => {
  it("is asked for in one go, or of the answer before it", () => {
    expect(asksUsualMonth("break down my usual month", null, LISTS, TODAY)).toBe(true);
    expect(asksUsualMonth("What is in my usual month?", null, LISTS, TODAY)).toBe(true);
    expect(asksUsualMonth("what is in it", "how much is my usual month", LISTS, TODAY)).toBe(true);
    expect(asksUsualMonth("break it down", "what is my average month", LISTS, TODAY)).toBe(true);
  });
  it("is never read of any other answer", () => {
    expect(asksUsualMonth("what is in it", null, LISTS, TODAY)).toBe(false);
    expect(asksUsualMonth("what is in it", "how much did I spend on food", LISTS, TODAY)).toBe(false);
    expect(asksUsualMonth("break it down", "how much do i spend on food a month on average", LISTS, TODAY)).toBe(false);
    expect(asksUsualMonth("break down my month", null, LISTS, TODAY)).toBe(false);
  });

  it("adds up to the average, over the same full months", () => {
    // June 1,299.00 and July 2,010.00: 1,654.50 a month.
    const read = usualMonthParts(ROWS, TODAY)!;
    expect(read.each).toBe(165_450);
    expect(read.span).toBe("June to July 2026");
    expect(read.parts.map((p) => [p.name, p.each])).toEqual([["Home Internet", 99_900], ["Food", 43_050], ["Transport", 15_000], ["Water", 7_500]]);
  });

  it("keeps every centavo an average drops", () => {
    const odd = (item: string, amount: number, date: string): Transaction => ({ ...ROWS[1]!, id: `${item}${date}`, item, amount, total: amount, date, fee: 0 });
    // Three kinds of 1 centavo over two months: 1.5 a month, which rounds to 2.
    const rows = [odd("Food", 1, "2026-06-01"), odd("Gas", 1, "2026-06-02"), odd("Pets", 1, "2026-07-02")];
    const read = usualMonthParts(rows, TODAY)!;
    expect(read.each).toBe(2);
    expect(read.parts.reduce((s, p) => s + p.each, 0)).toBe(read.each);
  });

  it("is said as a table, with what came only once named", () => {
    const words = usualMonthWords(ROWS, TODAY, formatMoney);
    expect(words).toContain("**A usual month comes to ₱1,654.50**, over June to July 2026 (2 full months).");
    expect(words).toContain("| Home Internet | ₱999.00 | 60% |");
    expect(words).toContain("| Food | ₱430.50 | 26% |");
    expect(usualMonthWords([], TODAY, formatMoney)).toMatch(/^No full month is on record yet/);
  });
});
