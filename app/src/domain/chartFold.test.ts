import { describe, expect, it } from "vitest";
import { chartNote, foldOf } from "./chartAsk";
import { underTop } from "./answerPicture";
import type { Chart } from "./charts";
import { readRich } from "./richText";

const rows = (values: readonly number[]): Chart["rows"] => {
  const total = values.reduce((a, b) => a + b, 0);
  return values.map((value, i) => ({ label: `Kind ${i + 1}`, value, share: value / total, count: 1 }));
};

const chart = (values: readonly number[], more: Partial<Chart> = {}): Chart =>
  ({ title: "Spending by kind, August 2026", by: "item", kind: "bars", rows: rows(values), total: values.reduce((a, b) => a + b, 0), othersCount: 0, direction: "spending", ...more }) as Chart;

describe("a long chart inside an answer", () => {
  it("shows six rows, and says what the rest come to", () => {
    const fold = foldOf(chart([90000, 80000, 70000, 60000, 50000, 40000, 3000, 2000, 1000]));
    expect(fold).toMatchObject({ from: 0, to: 6 });
    expect(fold?.words).toBe("Show 3 more, \u20B160.00 together");
  });

  it("is whole when folding would hide a single row", () => {
    expect(foldOf(chart([7, 6, 5, 4, 3, 2, 1]))).toBeNull();
    expect(foldOf(chart([3, 2, 1]))).toBeNull();
  });

  it("of months or days, keeps the newest", () => {
    const fold = foldOf(chart([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], { by: "month" }));
    expect(fold).toMatchObject({ from: 4, to: 10 });
    expect(fold?.words).toMatch(/^Show the 4 months/);
  });

  it("beside another period, never adds up two columns as one", () => {
    const fold = foldOf(chart([9, 8, 7, 6, 5, 4, 3], { against: { name: "July 2026", total: 50, now: "August 2026" } }));
    expect(fold).toMatchObject({ from: 0, to: 5, words: "Show 2 more" });
  });
});

describe("the words under a chart at the top of an answer", () => {
  it("the model is told the chart is above its words, and to explain it rather than list it", () => {
    const one = chartNote([chart([2, 1])]);
    expect(one).toContain("at the top of your answer");
    expect(one).toContain("never list the rows again");
    expect(chartNote([chart([2, 1]), chart([3, 1])])).toContain("the first at the top of your answer");
  });

  it("the chart's own heading is not said twice, and any other heading stays", () => {
    const own = underTop(readRich("## Where it went\nMost of it was Food.\n\n## What to do\nHold Food where it is."), chart([2, 1]));
    expect(JSON.stringify(own)).not.toContain("Where it went");
    expect(JSON.stringify(own)).toContain("What to do");
    const other = readRich("## What to do\nHold Food where it is.");
    expect(underTop(other, chart([2, 1]))).toBe(other);
  });
});
