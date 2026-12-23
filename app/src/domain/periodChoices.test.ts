/** The months a statement can be asked for: only those the ledger has, each stretch once. */

import { describe, expect, it } from "vitest";

import { eachMonth, lastMonths, periodChoices, spanId, spanWords, withFirstMonth, withFirstYear, withLastYear, yearSpan, type MonthSpan, type MonthsKept } from "./statementPeriod";

const kept = (years: Record<number, readonly number[]>): MonthsKept => new Map(Object.entries(years).map(([y, months]) => [Number(y), new Set(months)]));
const labels = (years: Record<number, readonly number[]>, asOf: string): string[] => periodChoices(kept(years), asOf).map((c) => c.label);

describe("the periods a statement offers", () => {
  it("names this month, last month, each year and all of it", () => {
    expect(labels({ 2025: [6, 7, 8, 9, 10, 11, 12], 2026: [1, 2, 3, 4, 5, 6, 7, 8] }, "2026-08-29")).toEqual([
      "This month, August",
      "Last month, July",
      "This year, 2026",
      "2025",
      "Everything, 2025 to 2026",
    ]);
  });

  it("offers no month with nothing in it", () => {
    expect(labels({ 2026: [1, 2, 3] }, "2026-08-29")).toEqual(["This year, 2026"]);
    expect(labels({}, "2026-08-29")).toEqual([]);
  });

  it("goes back over the new year, and says a stretch once", () => {
    // In January this month is all of this year so far.
    expect(labels({ 2026: [10, 11, 12], 2027: [1] }, "2027-01-03")).toEqual(["This month, January", "Last month, December", "2026", "Everything, 2026 to 2027"]);
  });

  it("looks ahead for plans, which are mostly ahead", () => {
    expect(labels({ 2026: [12], 2027: [1, 3] }, "2026-12-22")).toEqual(["This month, December", "Next month, January", "2027", "Everything, 2026 to 2027"]);
  });

  it("every one starts and ends in a month that is there, the start never after the end", () => {
    let seed = 7;
    const next = (n: number): number => (seed = (seed * 48271) % 2147483647) % n;
    for (let run = 0; run < 400; run++) {
      const years: Record<number, number[]> = {};
      for (let y = 2023; y <= 2027; y++) if (next(3) > 0) years[y] = Array.from({ length: 12 }, (_, i) => i + 1).filter(() => next(2) === 0);
      const months = kept(years);
      const asOf = `${2023 + next(5)}-${String(1 + next(12)).padStart(2, "0")}-15`;
      const choices = periodChoices(months, asOf);
      expect(new Set(choices.map((c) => c.id)).size).toBe(choices.length);
      expect(new Set(choices.map((c) => c.label)).size).toBe(choices.length);
      for (const { span } of choices) {
        expect(months.get(span.year)?.has(span.from)).toBe(true);
        expect(months.get(span.toYear)?.has(span.to)).toBe(true);
        expect(span.year * 12 + span.from).toBeLessThanOrEqual(span.toYear * 12 + span.to);
      }
    }
  });
});

describe("each month by its name", () => {
  /* "Food in cash only in May" is one pick (owner, 23 December 2026), not a first month and a last one. */
  it("newest first, a heading a year, only those with something in them", () => {
    const months = kept({ 2025: [3, 11, 12], 2026: [1, 5, 7, 8] });
    const listed = periodChoices(months, "2026-08-29");
    expect(eachMonth(months, listed).map((c) => `${c.group}: ${c.label}`)).toEqual([
      "Months of 2026: May 2026",
      "Months of 2026: January 2026",
      "Months of 2025: December 2025",
      "Months of 2025: November 2025",
      "Months of 2025: March 2025",
    ]);
    // August and July are there already, as this month and last month.
    expect(listed.slice(0, 2).map((c) => c.label)).toEqual(["This month, August", "Last month, July"]);
    const may = eachMonth(months, listed)[0]!;
    expect(may.span).toEqual({ year: 2026, from: 5, toYear: 2026, to: 5 });
  });

  it("never one twice, whatever the ledger has", () => {
    const months = kept({ 2024: [2], 2025: [1, 2, 3], 2026: [8] });
    const listed = periodChoices(months, "2026-08-29");
    const all = [...listed, ...eachMonth(months, listed)];
    expect(new Set(all.map((c) => c.id)).size).toBe(all.length);
    expect(eachMonth(kept({}), [])).toEqual([]);
  });
});

describe("a stretch picked month by month", () => {
  const months = kept({ 2025: [3, 4, 9], 2026: [1, 2, 5, 8] });
  const span: MonthSpan = { year: 2026, from: 2, toYear: 2026, to: 5 };

  it("is named by its months, or by its name in the list", () => {
    const choices = periodChoices(months, "2026-08-29");
    expect(spanWords(span, choices)).toBe("February to May 2026");
    expect(spanWords({ year: 2025, from: 9, toYear: 2026, to: 2 }, choices)).toBe("September 2025 to February 2026");
    expect(spanWords(yearSpan(months, 2026)!, choices)).toBe("This year, 2026");
  });

  it("moves its end when the start passes it", () => {
    expect(withFirstMonth(span, 8, months)).toEqual({ year: 2026, from: 8, toYear: 2026, to: 8 });
    expect(withFirstMonth(span, 1, months)).toEqual({ year: 2026, from: 1, toYear: 2026, to: 5 });
  });

  it("another first year keeps the month, or the nearest that year has", () => {
    expect(withFirstYear(span, 2025, months)).toEqual({ year: 2025, from: 3, toYear: 2026, to: 5 });
    expect(withFirstYear({ year: 2025, from: 9, toYear: 2025, to: 9 }, 2026, months)).toEqual({ year: 2026, from: 8, toYear: 2026, to: 8 });
  });

  it("another last year never ends before the start", () => {
    expect(withLastYear({ year: 2025, from: 4, toYear: 2026, to: 1 }, 2025, months)).toEqual({ year: 2025, from: 4, toYear: 2025, to: 9 });
    expect(lastMonths({ year: 2025, from: 4, toYear: 2025, to: 9 }, months)).toEqual([4, 9]);
  });

  it("whatever is picked in whatever order, it stays a stretch the ledger has", () => {
    let seed = 11;
    const next = (n: number): number => (seed = (seed * 48271) % 2147483647) % n;
    const years = [2025, 2026];
    let at: MonthSpan = yearSpan(months, 2026)!;
    for (let step = 0; step < 2000; step++) {
      const pick = next(4);
      const firsts = [...(months.get(at.year) ?? [])];
      const lasts = lastMonths(at, months);
      if (pick === 0) at = withFirstYear(at, years[next(2)]!, months);
      else if (pick === 1) at = withFirstMonth(at, firsts[next(firsts.length)]!, months);
      else if (pick === 2) at = { ...at, to: lasts[next(lasts.length)]! };
      else {
        const later = years.filter((y) => y >= at.year);
        at = withLastYear(at, later[next(later.length)]!, months);
      }
      expect(months.get(at.year)?.has(at.from), spanId(at)).toBe(true);
      expect(months.get(at.toYear)?.has(at.to), spanId(at)).toBe(true);
      expect(at.year * 12 + at.from, spanId(at)).toBeLessThanOrEqual(at.toYear * 12 + at.to);
    }
  });
});
