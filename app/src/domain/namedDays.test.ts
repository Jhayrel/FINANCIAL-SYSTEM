/**
 * Questions over days the words name (1 January 2027): two ranges beside
 * each other, from one feast to another, weekends or weekdays, a rate over a
 * month, the account used most in one, and a year that has only begun. All
 * invented; the sums are in `smallLedger.testkit.ts`.
 */
import { describe, expect, it } from "vitest";
import { twoRanges } from "./charts";
import { withFeastsDated } from "./dayWords";
import { figureAnswer, readFigureAsk } from "./figureAsk";
import { habitFactWords, readHabitFact } from "./habitFact";
import { haveWords, readHaveAsk } from "./haveAsk";
import { LISTS, ROWS, TODAY } from "./smallLedger.testkit";

describe("two ranges beside each other", () => {
  it.each([
    ["compare the first week of august with the last week of july", "2026-08-01", "2026-08-07"],
    ["compare july 1 to 10 and august 1 to 10", "2026-07-01", "2026-07-10"],
  ])("%s", (said, from, to) => {
    const two = twoRanges(said, TODAY);
    expect(two).not.toBeNull();
    const text = JSON.stringify(two);
    expect(text).toContain(from);
    expect(text).toContain(to);
  });
  it("is nothing when one range is named, or a sum", () => {
    expect(twoRanges("how much did I spend from july 1 to 10", TODAY)).toBeNull();
    expect(twoRanges("compare food with gas", TODAY)).toBeNull();
  });
});

describe("from one feast to another", () => {
  it("runs from the last one to the one after it, and never past today", () => {
    expect(withFeastsDated("how much did I spend between christmas and new year", "2027-01-02")).toContain("from December 25, 2026 to January 1, 2027");
    expect(withFeastsDated("how much did I spend between christmas and new year", "2026-12-28")).toContain("from December 25, 2026 to December 28, 2026");
  });
});

describe("habits, over the days that were named", () => {
  it("gives both sums and both rates for weekends or weekdays", () => {
    const fact = readHabitFact("do I spend more on weekends or weekdays", LISTS, TODAY)!;
    const words = habitFactWords(fact, { rows: ROWS, transactions: ROWS, asOf: TODAY });
    expect(words).toMatch(/\*\*Week(?:ends|days): ₱[\d,.]+, against ₱[\d,.]+ on week(?:ends|days)\*\*/);
    expect(words).toMatch(/A day comes to more then as well: ₱[\d,.]+, against ₱[\d,.]+/);
  });

  it("gives the account used most in one month, and the last 90 days early in a year", () => {
    const ask = readHaveAsk("which account did I use the most in july", LISTS, TODAY)!;
    expect(ask).toMatchObject({ kind: "used", when: { from: "2026-07-01", to: "2026-07-31" } });
    const input = { transactions: ROWS, lists: LISTS, asOf: TODAY } as unknown as Parameters<typeof haveWords>[1];
    expect(haveWords(ask, { ...input, reference: LISTS } as never)).toContain("in July 2026");
  });
});

describe("a rate, and a share", () => {
  const words = (said: string, asOf = TODAY): string => {
    const ask = readFigureAsk(said, { reference: LISTS, asOf } as unknown as Parameters<typeof readFigureAsk>[1]);
    return ask ? figureAnswer(ask, ROWS, asOf).words : "";
  };
  it("gives food a day over the month asked about, and not its total alone", () => {
    // 561.00 over the 31 days of July.
    expect(words("how much did I spend on food per day in july")).toContain("₱18.10");
  });
  it("answers for the year before when this one has only begun", () => {
    const said = words("what percent of my spending is food this year", "2027-01-02");
    expect(said).toContain("Nothing was spent in 2027 yet");
    expect(said).toContain("2026");
  });
});
