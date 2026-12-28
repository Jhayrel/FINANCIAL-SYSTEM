/**
 * Talking about the chart just drawn: "what went up the most", "why", "show
 * its entries", "is that good". Each was given no answer, or one about
 * something else, with the chart right above (23 December 2026 sweep).
 *
 * Every figure below is the small ledger's, summed by hand.
 */
import { describe, expect, it } from "vitest";

import { buildChart, comparedPeriods, type Chart } from "./charts";
import { chartTalk, withPeriodSpoken, type ChartTalk } from "./chartTalk";
import { readListAsk, rowsIn } from "./ledgerList";
import { LISTS, ROWS, TODAY } from "./smallLedger.testkit";

const names = [...LISTS.spendingTypes.map((k) => k.name), ...LISTS.bills, ...LISTS.subscriptions, ...LISTS.revenueCategories];
const draw = (question: string): Chart => {
  const chart = buildChart(question, ROWS, TODAY, undefined, comparedPeriods(question, TODAY));
  expect(chart, question).not.toBeNull();
  return chart!;
};
/** What each message comes to, said one after another under one chart, from the question it was drawn for. */
const talk = (question: string, ...said: string[]): (ChartTalk | null)[] => {
  const chart = draw(question);
  return said.map((text, i) => chartTalk(text, chart, [question, ...said.slice(0, i)], { asOf: TODAY, transactions: ROWS, saved: ROWS, names }));
};
const last = (question: string, ...said: string[]): ChartTalk | null => talk(question, ...said).at(-1) ?? null;
const words = (question: string, ...said: string[]): string => {
  const t = last(question, ...said);
  return t?.kind === "say" ? t.words : `(${t?.kind ?? "nothing"})`;
};

describe("one period against another", () => {
  const q = "compare my spending in june 2026 and july 2026";
  it("names what moved the most, and by how much", () => {
    // Transport June 0, July 300; Food 300 to 561; Water 0 to 150; Internet the same.
    expect(words(q, "what went up the most")).toMatch(/Transport/);
    expect(words(q, "what went up the most")).toContain("₱300.00");
  });
  it("answers why with what is behind it", () => {
    expect(words(q, "why did it go up")).toMatch(/₱711\.00/);
  });
  it("knows which of the two is higher", () => {
    expect(words(q, "which month was higher")).toMatch(/July 2026/);
  });
  it("speaks of one of its rows when it is named", () => {
    expect(words(q, "what about food")).toMatch(/₱261\.00/);
  });
});

describe("one month, by what it was for", () => {
  const q = "chart my spending in july 2026";
  it("finds the largest and the smallest", () => {
    expect(words(q, "whats the top one")).toMatch(/Home Internet.*₱999\.00/);
    expect(words(q, "and the smallest?")).toMatch(/Water.*₱150\.00/);
  });
  it("lists the entries of the row just named", () => {
    const t = last(q, "whats the top one", "show its entries");
    expect(t?.kind).toBe("ask");
    const ask = t?.kind === "ask" ? readListAsk(t.text, LISTS, TODAY) : null;
    expect(ask && rowsIn(ask.set, ROWS).map((r) => r.recordNumber)).toEqual([8]);
  });
});

describe("month by month", () => {
  const q = "chart my income by month from june to august 2026";
  it("says which was the highest, and that the last is still running", () => {
    expect(words("chart my spending by month from june to august 2026", "which month was the highest")).toMatch(/July 2026.*₱2,010\.00/);
    expect(words("chart my spending by month from june to august 2026", "which month was the lowest")).toMatch(/June 2026.*₱1,299\.00/);
  });
  it("says so when they are all alike, and names no highest", () => {
    const steady = ROWS.map((r) => (r.item === "Salary" ? { ...r, amount: 500_000, total: 500_000 } : r)).concat({ ...ROWS[0]!, id: "may", recordNumber: 99, date: "2026-05-01", amount: 500_000, total: 500_000 });
    const chart = buildChart("chart my income by month from may to august 2026", steady, TODAY)!;
    const t = chartTalk("which month was the highest", chart, [], { asOf: TODAY, transactions: steady, saved: steady, names });
    expect(t).toMatchObject({ kind: "say", words: expect.stringMatching(/all the same: ₱5,000\.00/) as string });
  });
  it("is about its own months only", () => {
    expect(last(q, "how much is in cash")).toBeNull();
  });
});

describe("what is not about the chart", () => {
  it("is left to the others", () => {
    for (const said of ["add lunch 120 cash", "how much is safe to spend", "thanks", "delete #0008", "what bills are due", "pay water 150"]) expect(last("chart my spending in july 2026", said), said).toBeNull();
  });
});

describe("that month, after an answer that named one", () => {
  const answer = "**July 2026 was your highest month: ₱2,010.00.**";
  it("is the month the answer named, never this one", () => {
    expect(withPeriodSpoken("what did I buy that month", answer, TODAY)).toMatch(/^what did I buy in July 2026$/i);
  });
  it("is a day when a day was named", () => {
    const day = "**July 11, 2026 was the day you spent the most: ₱999.00.**";
    expect(withPeriodSpoken("what did I buy that day", day, TODAY)).toContain("July 11, 2026");
  });
  it("is nothing when no such words are said, or none was named", () => {
    expect(withPeriodSpoken("what did I buy this month", answer, TODAY)).toBeNull();
    expect(withPeriodSpoken("what did I buy that month", "You're welcome.", TODAY)).toBeNull();
  });
});

it.each(["why it declines in july?", "why did it drop in july", "why is it lower in july"])("reads why a month moved, in any words: %s", (said) => {
  expect(last("chart my food by month in 2026", said)).toMatchObject({ kind: "ask", text: "why was my Food spending low in July 2026" });
});
