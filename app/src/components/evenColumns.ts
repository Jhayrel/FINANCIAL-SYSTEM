/**
 * Columns of cards that end on one line, with no hole left in any of them.
 *
 * Cards side by side are rarely as tall as each other. Stretched to meet the
 * tallest, a short one stood mostly empty (owner, 22 December 2026, of "Needs
 * attention": "fix the gap. i dont like gaps make everything adaptive");
 * left short, the hole was under it instead. So a card says what it can do
 * with spare height, and the spare height is used in this order:
 *
 * - `data-fit="3"` on a list: it has more to show. At least that many rows,
 *   and more of them, whole ones only, while there is room. A row marked
 *   `data-keep` is shown whatever the room: one with a limit, one being edited.
 * - `data-grow="200"` on a chart's box: drawn up to that many pixels taller.
 *   Its height reads `var(--grow, 0px)`.
 * - `data-air` on rows: they stand a little further apart, `AIR` at most
 *   each. Their padding or gap reads `var(--air, 0px)`.
 *
 * The line is the tallest column at its shortest, so a list never makes the
 * page longer than the cards that cannot shrink. Works at any width, any
 * zoom, and with any fold open or closed, because it is measured.
 *
 * `data-columns` marks the box, `data-column` each column in it. A column can
 * hold a box of its own (two columns under a wide card): that one is settled
 * first, and counts as one card in the column around it.
 */

import { useLayoutEffect, useRef, useState, type RefObject } from "react";

/** The most a row stands away from the next one: past this it reads as a hole. */
export const AIR = 18;

export interface ColumnSize {
  /** Where the column starts, so one under a wide card counts that card's height too. */
  readonly top: number;
  /** Its height without the rows of its lists. */
  readonly fixed: number;
  readonly lists: readonly {
    readonly least: number;
    /** Each row's height, the space before it included. */
    readonly rows: readonly number[];
    /** Whether its rows can take air. */
    readonly air: boolean;
  }[];
  /** How much taller its charts may be drawn, together. */
  readonly grow: number;
  /** Rows outside a list that can take air. */
  readonly airy: number;
}

export interface ColumnFit {
  /** How many rows each list shows. */
  readonly shown: readonly number[];
  readonly grow: number;
  /** Pixels added to each airy row. */
  readonly air: number;
}

const upTo = (rows: readonly number[], n: number): number => rows.slice(0, n).reduce((sum, h) => sum + h, 0);

export function evenColumns(columns: readonly ColumnSize[]): readonly ColumnFit[] {
  const lowest = columns.map((c) => c.top + c.fixed + c.lists.reduce((sum, l) => sum + upTo(l.rows, l.least), 0));
  const line = Math.max(0, ...lowest);
  return columns.map((c, i) => {
    let room = line - (lowest[i] ?? 0);
    const shown = c.lists.map((l) => {
      let n = Math.min(l.least, l.rows.length);
      // Half a pixel of rounding never costs a row.
      while (n < l.rows.length && (l.rows[n] ?? 0) <= room + 0.5) room -= l.rows[n++] ?? 0;
      return n;
    });
    const grow = Math.max(0, Math.min(room, c.grow));
    room -= grow;
    // A list's first row has nothing above it to stand away from.
    const airy = c.airy + c.lists.reduce((sum, l, at) => sum + (l.air ? Math.max(0, (shown[at] ?? 0) - 1) : 0), 0);
    return { shown, grow, air: airy === 0 ? 0 : Math.max(0, Math.min(room / airy, AIR)) };
  });
}

const px = (value: string | null | undefined): number => {
  const n = Number.parseFloat(value ?? "");
  return Number.isFinite(n) ? n : 0;
};

/** What of `column` matches, leaving out what belongs to a column inside it. */
const own = (column: HTMLElement, selector: string): HTMLElement[] =>
  [...column.querySelectorAll<HTMLElement>(selector)].filter((e) => e.closest("[data-column]") === column);

/** The rows of a list in the order they are given room: its first ones and the ones to keep, then the rest. */
export function rowsInTurn<T>(rows: readonly T[], least: number, keep: (row: T) => boolean): { readonly rows: readonly T[]; readonly least: number } {
  const must = rows.filter((row, i) => i < least || keep(row));
  return { rows: [...must, ...rows.filter((row) => !must.includes(row))], least: must.length };
}

const inTurn = (list: HTMLElement): { readonly rows: readonly HTMLElement[]; readonly least: number } =>
  rowsInTurn([...list.children] as HTMLElement[], Math.max(0, Math.round(px(list.dataset["fit"]))), (row) => row.hasAttribute("data-keep"));

/** How many lines rows stand on: two to a line on a wide card take the air of one. */
const linesOf = (e: HTMLElement): number => new Set([...e.children].map((row) => Math.round(row.getBoundingClientRect().top))).size;

/** Every box of columns, the innermost first: a page lists a box before what is in it. */
const boxesIn = (root: HTMLElement): HTMLElement[] => [root, ...root.querySelectorAll<HTMLElement>("[data-columns]")].reverse();

/**
 * Lays the columns inside `root` out by the rules above, and keeps them so.
 * Returns how many rows each named list shows (`data-fit-name`), for the
 * words beside it.
 */
export function useEvenColumns(root: RefObject<HTMLElement | null>): Readonly<Record<string, number>> {
  const [counts, setCounts] = useState<Readonly<Record<string, number>>>({});
  const watching = useRef<{ observer: ResizeObserver; seen: Set<Element>; frame: number } | null>(null);
  const spaced = useRef(new Set<HTMLElement>());

  const settle = (box: HTMLElement, said: Record<string, number>): void => {
    const start = box.getBoundingClientRect().top;
    const columns = [...box.querySelectorAll<HTMLElement>("[data-column]")].filter((c) => (c.parentElement?.closest("[data-columns]") ?? root.current) === box);
    // A column drawn as tall as the one beside it is measured at the height of its own cards (Budget).
    const stood = columns.map((c) => c.style.alignSelf);
    for (const c of columns) c.style.alignSelf = "start";
    const parts = columns.map((column) => {
      const air = px(column.style.getPropertyValue("--air"));
      const grown = px(column.style.getPropertyValue("--grow"));
      const lists = own(column, "[data-fit]");
      const charts = own(column, "[data-grow]");
      const airy = own(column, "[data-air]:not([data-fit])").reduce((sum, e) => sum + linesOf(e), 0);
      const rect = column.getBoundingClientRect();
      let fixed = rect.height - grown - airy * air;
      const sized = lists.map((list) => {
        const { rows, least } = inTurn(list);
        const stands = list.hasAttribute("data-air");
        const gap = px(getComputedStyle(list).rowGap) - (stands ? air : 0);
        fixed -= list.getBoundingClientRect().height;
        return {
          least,
          rows: rows.map((row, i) => row.getBoundingClientRect().height + (i > 0 ? gap : 0)),
          air: stands,
        };
      });
      return { column, lists, size: { top: rect.top - start, fixed, lists: sized, grow: charts.reduce((sum, c) => sum + px(c.dataset["grow"]), 0), airy } };
    });
    columns.forEach((c, i) => {
      c.style.alignSelf = stood[i] ?? "";
    });
    evenColumns(parts.map((p) => p.size)).forEach((fit, i) => {
      const part = parts[i];
      if (!part) return;
      spaced.current.add(part.column);
      part.lists.forEach((list, at) => {
        const n = fit.shown[at] ?? 0;
        inTurn(list).rows.forEach((row, k) => row.toggleAttribute("data-beyond", k >= n));
        const name = list.dataset["fitName"];
        if (name) said[name] = n;
      });
      for (const [key, value] of [["--air", fit.air], ["--grow", fit.grow]] as const) {
        const next = `${Math.round(value * 100) / 100}px`;
        if (part.column.style.getPropertyValue(key) !== next) part.column.style.setProperty(key, next);
      }
    });
  };

  const lay = (): void => {
    const box = root.current;
    if (!box) return;
    const said: Record<string, number> = {};
    // A window made narrow stacks the cards: what stood apart to meet a taller column closes up again.
    for (const column of spaced.current) {
      if (column.hasAttribute("data-column")) continue;
      column.style.removeProperty("--air");
      column.style.removeProperty("--grow");
      spaced.current.delete(column);
    }
    for (const each of boxesIn(box)) settle(each, said);
    setCounts((was) => {
      const keys = Object.keys(said);
      return keys.length === Object.keys(was).length && keys.every((k) => was[k] === said[k]) ? was : said;
    });
  };
  const latest = useRef(lay);
  latest.current = lay;

  // After every change on the page, before it is painted: a card with a new row is never seen half laid out.
  useLayoutEffect(() => {
    latest.current();
    const watch = watching.current;
    const box = root.current;
    if (!watch || !box) return;
    // A fold opened inside a card changes its height and nothing here is told, so every card is watched.
    for (const e of [box, ...box.querySelectorAll("[data-column], [data-column] > *")]) {
      if (!watch.seen.has(e)) {
        watch.seen.add(e);
        watch.observer.observe(e);
      }
    }
  });

  useLayoutEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    const state = {
      observer: new ResizeObserver(() => {
        cancelAnimationFrame(state.frame);
        state.frame = requestAnimationFrame(() => latest.current());
      }),
      seen: new Set<Element>(),
      frame: 0,
    };
    watching.current = state;
    const box = root.current;
    if (box) {
      for (const e of [box, ...box.querySelectorAll("[data-column], [data-column] > *")]) {
        state.seen.add(e);
        state.observer.observe(e);
      }
    }
    return () => {
      cancelAnimationFrame(state.frame);
      state.observer.disconnect();
      watching.current = null;
    };
  }, [root]);

  return counts;
}
