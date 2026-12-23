import { describe, expect, it } from "vitest";

import { otherLastWords } from "./chatChanges";
import { comparedPeriods, comparisonWords, comparisonWorked } from "./charts";
import { spreadCovered } from "./covers";
import { figureAnswer, readFigureAsk } from "./figureAsk";
import type { ReferenceLists, Transaction } from "./types";

/**
 * One entry paid on 29 May for five days belongs to June in part. The chart
 * counted it so and the words beside it did not, so June was two figures in
 * one answer (23 December 2026 sweep).
 */

const TODAY = "2026-08-29";
let n = 0;
const row = (date: string, item: string, amount: number, more: object = {}): Transaction =>
  ({ id: `t${++n}`, recordNumber: n, date, type: "Spending", category: "Spending", item, description: "", amount, fee: 0, total: amount, fromWallet: "Cash", toWallet: "", status: "Paid", remarks: "", notes: "", ...more }) as unknown as Transaction;
const ROWS = [row("2026-06-10", "Food", 20_000), row("2026-06-20", "Repairs", 90_000), row("2026-07-10", "Food", 50_000), row("2026-07-12", "Repairs", 10_000), row("2026-05-29", "Food", 150_000, { coversTo: "2026-06-02" })];
const reference = { wallets: ["Cash"], savings: [], bills: ["Home Internet", "Phone Plan"], subscriptions: [], revenueCategories: [], spendingTypes: [{ name: "Food", remark: "" }, { name: "Repairs", remark: "" }] } as unknown as ReferenceLists;

describe("two months side by side", () => {
  const pair = comparedPeriods("compare july and june", TODAY)!;
  const spread = spreadCovered(ROWS);
  it("are said with the biggest change first, as a table", () => {
    const words = comparisonWords("compare july and june", spread, pair);
    expect(words.split("\n")[0]).toBe("**PHP 1,100.00 less was spent in July 2026**: PHP 600.00, against PHP 1,700.00 in June 2026.");
    expect(words).toContain("| Item | June | July |");
    expect(words.indexOf("| Repairs |")).toBeLessThan(words.indexOf("| Food |"));
    expect(words).toContain("| Food | PHP 800.00 | PHP 500.00 |");
  });
  it("carry the same figures to the model", () => {
    expect(comparisonWorked("compare july and june", spread, pair)).toContain("against PHP 1,700.00 in June 2026");
  });
});

describe("a count of a kind", () => {
  it("says which part of it was paid on another day", () => {
    const ask = readFigureAsk("how many times did I buy food in june", { reference, asOf: TODAY })!;
    expect(figureAnswer(ask, ROWS, TODAY).words).toContain("₱600.00 of it is the part of #0005, paid on May 29, 2026 for several days, that falls in these ones.");
    const july = readFigureAsk("how many times did I buy food in july", { reference, asOf: TODAY })!;
    expect(figureAnswer(july, ROWS, TODAY).words).not.toContain("the part of");
  });
});

describe("a bill called a plan", () => {
  it("is the bill, and the Planner's plans are not", () => {
    for (const q of ["how much is the internet plan", "how much is my phone plan", "how much do I pay for internet"]) expect(readFigureAsk(q, { reference, asOf: TODAY })?.kind, q).toBe("cost");
    expect(readFigureAsk("how much is my trip plan", { reference, asOf: TODAY })).toBeNull();
  });
});

describe("the last one of a kind", () => {
  it("names the last by day too, when the last one saved is dated before it", () => {
    const said = "change my last food entry to 250";
    expect(otherLastWords(said, ROWS[4]!, ROWS, TODAY)).toBe(" #0005 is the last one you saved, dated May 29, 2026. By day the last is #0003, on July 10, 2026: say its number to change that one.");
    expect(otherLastWords(said, ROWS[2]!, ROWS.slice(0, 4), TODAY)).toBe("");
    expect(otherLastWords("change #0005 to 250", ROWS[4]!, ROWS, TODAY)).toBe("");
  });
});
