import { describe, expect, it } from "vitest";

import { AIR, evenColumns, rowsInTurn, type ColumnSize } from "./evenColumns";

const rows = (n: number, height: number): number[] => Array.from({ length: n }, () => height);
const column = (more: Partial<ColumnSize>): ColumnSize => ({ top: 0, fixed: 0, lists: [], grow: 0, airy: 0, ...more });
/** Where a column ends once its rows, its charts and its air are in it. */
const ends = (c: ColumnSize, fit: { shown: readonly number[]; grow: number; air: number }): number => {
  const inLists = c.lists.reduce((sum, l, i) => sum + l.rows.slice(0, fit.shown[i]).reduce((a, b) => a + b, 0), 0);
  const airy = c.airy + c.lists.reduce((sum, l, i) => sum + (l.air ? Math.max(0, (fit.shown[i] ?? 0) - 1) : 0), 0);
  return c.top + c.fixed + inLists + fit.grow + airy * fit.air;
};

describe("columns of cards that end on one line", () => {
  it("shows more of a list beside a taller column, whole rows only", () => {
    const tall = column({ fixed: 1000 });
    const alerts = column({ fixed: 500, lists: [{ least: 3, rows: rows(8, 80), air: false }] });
    const [, fit] = evenColumns([tall, alerts]);
    // 500 of room for rows of 80: six of them, and never part of a seventh.
    expect(fit?.shown).toEqual([6]);
  });

  it("shows the least and no more when it is the tallest itself", () => {
    const short = column({ fixed: 300 });
    const list = column({ fixed: 400, lists: [{ least: 3, rows: rows(20, 50), air: false }] });
    const [first, second] = evenColumns([short, list]);
    expect(second?.shown).toEqual([3]);
    expect(first).toEqual({ shown: [], grow: 0, air: 0 });
  });

  it("fills the first list before the second", () => {
    const tall = column({ fixed: 1000 });
    const side = column({
      fixed: 400,
      lists: [
        { least: 2, rows: rows(4, 100), air: false },
        { least: 2, rows: rows(30, 50), air: true },
      ],
    });
    const [, fit] = evenColumns([tall, side]);
    expect(fit?.shown).toEqual([4, 4]);
    expect(ends(side, fit!)).toBeCloseTo(1000);
  });

  it("counts the wide card above a column", () => {
    const under = column({ top: 500, fixed: 400 });
    const side = column({ fixed: 300, lists: [{ least: 1, rows: rows(40, 50), air: true }] });
    const [, fit] = evenColumns([under, side]);
    expect(fit?.shown).toEqual([12]);
  });

  it("shares what is less than a row between the rows shown", () => {
    const tall = column({ fixed: 630 });
    const list = column({ fixed: 100, lists: [{ least: 3, rows: rows(30, 50), air: true }] });
    const [, fit] = evenColumns([tall, list]);
    expect(fit?.shown).toEqual([10]);
    expect(fit?.air).toBeCloseTo(30 / 9);
    expect(ends(list, fit!)).toBeCloseTo(630);
  });

  it("draws a chart taller before it spreads any row, and no taller than it may be", () => {
    const tall = column({ fixed: 1000 });
    const chart = column({ fixed: 600, grow: 250, airy: 5 });
    const [, fit] = evenColumns([tall, chart]);
    expect(fit?.grow).toBe(250);
    expect(fit?.air).toBe(AIR);
  });

  it("never spreads rows so far that they read as a hole", () => {
    const tall = column({ fixed: 2000 });
    const lines = column({ fixed: 200, airy: 4 });
    const [, fit] = evenColumns([tall, lines]);
    expect(fit?.air).toBe(AIR);
  });

  it("holds for lists that are empty or shorter than their least", () => {
    const tall = column({ fixed: 500 });
    const none = column({ fixed: 200, lists: [{ least: 3, rows: [], air: true }] });
    const one = column({ fixed: 200, lists: [{ least: 3, rows: [60], air: true }] });
    const [, a, b] = evenColumns([tall, none, one]);
    expect(a).toEqual({ shown: [0], grow: 0, air: 0 });
    expect(b).toEqual({ shown: [1], grow: 0, air: 0 });
    expect(evenColumns([])).toEqual([]);
  });

  it("gives the same answer whatever was shown before, for every mix of heights", () => {
    let seed = 7;
    const next = (below: number): number => (seed = (seed * 1103515245 + 12345) % 2147483648) % below;
    for (let round = 0; round < 2000; round++) {
      const columns = Array.from({ length: 1 + next(3) }, () =>
        column({
          top: next(2) * next(700),
          fixed: 100 + next(900),
          lists: Array.from({ length: next(3) }, () => ({ least: next(6), rows: Array.from({ length: next(20) }, () => 30 + next(90)), air: next(2) === 1 })),
          grow: next(2) * next(300),
          airy: next(8),
        }),
      );
      const fits = evenColumns(columns);
      const line = Math.max(...columns.map((c) => c.top + c.fixed + c.lists.reduce((s, l) => s + l.rows.slice(0, l.least).reduce((a, b) => a + b, 0), 0)));
      columns.forEach((c, i) => {
        const fit = fits[i]!;
        // Never past the line, never fewer than the least, never more than there are.
        expect(ends(c, fit)).toBeLessThanOrEqual(line + 0.6 * (c.lists.length + 1));
        c.lists.forEach((l, k) => {
          expect(fit.shown[k]).toBeGreaterThanOrEqual(Math.min(l.least, l.rows.length));
          expect(fit.shown[k]).toBeLessThanOrEqual(l.rows.length);
        });
        expect(fit.air).toBeGreaterThanOrEqual(0);
        expect(fit.air).toBeLessThanOrEqual(AIR);
      });
    }
  });
});

describe("which rows of a list are shown first", () => {
  const kinds = ["Food", "Gas", "Pets", "Fun", "Load", "Clothes"];

  it("the first ones, then what must be seen, then the rest in their order", () => {
    const turn = rowsInTurn(kinds, 2, (k) => k === "Load");
    expect(turn).toEqual({ rows: ["Food", "Gas", "Load", "Pets", "Fun", "Clothes"], least: 3 });
  });

  it("one that is among the first already is not counted twice", () => {
    expect(rowsInTurn(kinds, 3, (k) => k === "Gas").least).toBe(3);
    expect(rowsInTurn(["Food"], 5, () => false)).toEqual({ rows: ["Food"], least: 1 });
  });
});
