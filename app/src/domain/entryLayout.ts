/**
 * Where an answer is about entries, which of its words are entries.
 *
 * "Overthink all scenarios that entries need to be in layout" (28 December
 * 2026). An answer names an entry in a dozen shapes: a line with its number,
 * a line with only its amount and day, several on one line, a table, a name
 * with "Date:" and "Wallet:" under it, or a plain sentence. Each is found
 * here and drawn the one way entries are drawn, as rows to press.
 *
 * An entry is never guessed: it is named by its number, or its exact amount
 * and day belong to one entry only.
 */

import { daysBetween, MONTH_NAMES } from "./dates";
import { entryOnLine, partsOfLine, refParts } from "./entryRefs";
import { figureCell } from "./answerPicture";
import { formatMoney, type Centavos } from "./money";
import type { Block, Segment } from "./richText";
import type { IsoDate, Transaction } from "./types";
import { centavosIn } from "./verify";

export interface EntryFinder {
  /** The entry with this number, or null when there is none, or more than one. */
  readonly find: (record: number) => { readonly row: Transaction; readonly binned: boolean } | null;
  /** Live entries of this total on this day: "2026-12-26", or "12-26" for the newest year that has one. */
  readonly on: (total: Centavos, day: string) => readonly Transaction[];
}

export interface LaidEntry {
  readonly row: Transaction;
  /** Why it is listed, in the answer's own words. */
  readonly about: string;
  /** What changed since the answer was written. */
  readonly note: string;
}

/** `head`: the name a line gives the entries after it, "Meals: #0045 ..., #0046 ...". */
export type LaidItem = { readonly spans: readonly Segment[] } | { readonly entry: LaidEntry } | { readonly head: string };

export interface LaidList {
  readonly items: readonly LaidItem[];
  readonly ordered: boolean;
  readonly start: number;
}

export interface EntryLayout {
  /** Drawn in place of the block at this index. Null: that block is part of the one before it. */
  readonly inPlace: ReadonlyMap<number, LaidList | null>;
  /** Drawn under the paragraph at this index: the entries it names. */
  readonly under: ReadonlyMap<number, LaidList>;
}

const textOf = (spans: readonly Segment[]): string => spans.map((s) => s.text).join("");
const numbersIn = (text: string): number[] => [...new Set(refParts(text).flatMap((p) => ("record" in p ? [p.record] : [])))];

const MONTH = MONTH_NAMES.map((m) => (m === "May" ? m : `${m.slice(0, 3)}(?:${m.slice(3)})?`)).join("|");
const DAYS = new RegExp(String.raw`\b(20\d{2})-(\d{2})-(\d{2})\b|\b(${MONTH}|Sept)\.?\s+(\d{1,2})(?!\d)(?:,?\s+(20\d{2}))?`, "g");
const AMOUNTS = /\u20b1\s?([\d,]+(?:\.\d{1,2})?)/g;

function daysIn(text: string): string[] {
  return [...text.matchAll(DAYS)].map((m) => {
    if (m[1]) return `${m[1]}-${m[2]}-${m[3]}`;
    const month = MONTH_NAMES.findIndex((n) => n.slice(0, 3) === (m[4] ?? "").slice(0, 3)) + 1;
    const day = `${String(month).padStart(2, "0")}-${String(Number(m[5])).padStart(2, "0")}`;
    return m[6] ? `${m[6]}-${day}` : day;
  });
}
/**
 * The rows on a day said without its year. "January 20" said on 30 December
 * is the one coming, so a bill due then was drawn as the entry that paid it
 * last January (30 December 2026): with the day under two months ahead, a row
 * from nearly a year back is not what is meant.
 */
export function onDaySaid(rows: readonly Transaction[], day: string, asOf: IsoDate): readonly Transaction[] {
  if (day.length > 5) return rows.filter((t) => t.date === day);
  const found = rows.filter((t) => t.date.endsWith(`-${day}`));
  const newest = found.reduce((y, t) => (t.date.slice(0, 4) > y ? t.date.slice(0, 4) : y), "");
  const year = Number(asOf.slice(0, 4));
  const next = `${asOf.slice(5) < day ? year : year + 1}-${day}`;
  if (newest && `${newest}-${day}` < asOf && daysBetween(asOf, next) <= 60) return [];
  return found.filter((t) => t.date.startsWith(newest));
}
const amountsIn = (text: string): Centavos[] => [...text.matchAll(AMOUNTS)].flatMap((m) => centavosIn(m[1] ?? "") ?? []);
const has = (text: string, name: string): boolean => name.trim().length > 1 && text.toLowerCase().includes(name.trim().toLowerCase());

/** The entry an amount and a day belong to, told apart by the names said with them. Null when two would do. */
function byAmountAndDay(text: string, finder: EntryFinder, used: ReadonlySet<string>): Transaction | null {
  const [amounts, days] = [amountsIn(text), daysIn(text)];
  if (amounts.length === 0 || days.length !== 1) return null;
  const found = finder.on(amounts[0]!, days[0]!).filter((t) => !used.has(t.id));
  const score = (t: Transaction): number => [t.item, t.description, t.fromWallet, t.toWallet].filter((n) => has(text, n)).length;
  const best = [...found].sort((a, b) => score(b) - score(a));
  const [first, second] = best;
  if (!first || (score(first) === 0 && !/^\W*(?:\u20b1|\d|[A-Z][a-z]{2})/.test(text))) return null;
  // Two of the same thing at the same price on one day are two rows, taken in turn.
  const twin = second !== undefined && score(second) === score(first) && !(second.item === first.item && second.fromWallet === first.fromWallet);
  return twin ? null : first;
}

const feeSaid = (row: Transaction): string => `${formatMoney(row.fee)} of it is the fee`;

/** A line, a row of a table or a group read as one entry. Null when it is not one, or is a sentence about one. */
function readEntry(text: string, finder: EntryFinder, used: ReadonlySet<string>): LaidEntry | null {
  const said = entryOnLine(text);
  if (said) {
    const found = finder.find(said.record);
    return found ? { row: found.row, about: "", note: found.binned ? "In the bin now" : found.row.total !== said.saidTotal ? "Edited since this was written" : "" } : null;
  }
  const numbers = numbersIn(text);
  if (numbers.length > 1) return null;
  const found = numbers.length === 1 ? finder.find(numbers[0]!) : null;
  if (numbers.length === 1 && !found) return null;
  const row = found?.row ?? byAmountAndDay(text, finder, used);
  if (!row) return null;
  const parts = partsOfLine(text, row);
  if (!parts) return null;
  const whole = numbers.length === 1 ? parts.numbered && (parts.priced || !/\u20b1/.test(text)) : parts.priced && parts.dated;
  if (!whole) return null;
  return { row, about: [parts.fee ? feeSaid(row) : "", parts.rest].filter(Boolean).join(". "), note: found?.binned ? "In the bin now" : "" };
}

/** "Meals: #0045 ₱720.00, #0046 ₱330.00 and #0047 ₱600.00": the name, then each. */
function readSeveral(text: string, finder: EntryFinder, used: ReadonlySet<string>): readonly LaidItem[] | null {
  if (numbersIn(text).length < 2) return null;
  const at = text.search(/(?:\u20b1[\d,.]+\s*\(?\s*)?#\d{3,6}/);
  const lead = text.slice(0, at).replace(/[\s:(,-]+$/, "").trim();
  if (lead.length > 48 || lead.split(/\s+/).length > 7) return null;
  const pieces = text.slice(at).split(/\s*(?:[,;+]|\band\b|\bplus\b)+\s*(?=(?:\u20b1[\d,.]+\s*\(?\s*)?#\d)/i);
  const seen = new Set(used);
  const out: LaidItem[] = [];
  for (const piece of pieces) {
    const entry = readEntry(piece.trim(), finder, seen);
    if (!entry || !/\u20b1/.test(piece)) return null;
    seen.add(entry.row.id);
    out.push({ entry });
  }
  return lead ? [{ head: lead }, ...out] : out;
}

/** A table whose every row is one entry, with at most two more things said of each. */
function readTable(table: Extract<Block, { kind: "table" }>, finder: EntryFinder): readonly LaidItem[] | null {
  const used = new Set<string>();
  const out: LaidItem[] = [];
  for (const cells of table.rows) {
    const texts = cells.map(textOf).map((t) => t.trim());
    // A number alone under "#" or "Entry" is the entry's.
    const line = texts.map((t, i) => (/^\d{3,6}$/.test(t) && /^(?:#|no\.?|entry|record|entry\s*#|record\s*#)$/i.test(textOf(table.head[i] ?? []).trim()) ? `#${t}` : t));
    const joined = line.join(" \u00b7 ");
    const numbers = numbersIn(joined);
    const found = numbers.length === 1 ? finder.find(numbers[0]!) : null;
    const row = found?.row ?? (numbers.length === 0 ? byAmountAndDay(joined, finder, used) : null);
    if (!row || used.has(row.id)) return null;
    // An amount that is not the entry's own means the row says something else.
    const amounts = amountsIn(joined);
    if (amounts.length > 0 && !amounts.some((a) => a === row.total || a === row.amount || (row.fee > 0 && a === row.fee))) return null;
    const more = line.flatMap((cell, i) => {
      const left = partsOfLine(cell, row);
      if (!cell || !left || (left.rest === "" && (left.numbered || left.priced || left.dated || !/[\d%\u20b1]/.test(cell)))) return [];
      const words = left.rest || cell;
      return [/\d/.test(words) || figureCell(cells[i] ?? []) ? `${textOf(table.head[i] ?? []).trim()}: ${words}` : words];
    });
    if (more.length > 2) return null;
    used.add(row.id);
    out.push({ entry: { row, about: more.join(". "), note: found?.binned ? "In the bin now" : "" } });
  }
  return out.length > 0 ? out : null;
}

const FIELD = /^(?:date|day|when|wallet|account|from|to|entry|record|number|amount|total|cost|price|category|kind|type|item|description|note|notes|reason|why|fee|status)\s*(?:#|no\.?)?\s*:/i;

const MOST_NAMED = 6;

/**
 * `prose`: whether the entries a sentence names get rows under it. Off while
 * an answer is still being written, and where a card with them follows it.
 */
export function layEntries(blocks: readonly Block[], finder: EntryFinder, prose: boolean): EntryLayout {
  const inPlace = new Map<number, LaidList | null>();
  const under = new Map<number, LaidList>();
  const used = new Set<string>();
  const use = (items: readonly LaidItem[]): void => items.forEach((i) => "entry" in i && used.add(i.entry.row.id));

  // A name with "Date:", "Wallet:" and the rest listed under it is one entry. Several in a row are one list.
  let open: { at: number; end: number; items: LaidItem[]; ordered: boolean; start: number } | null = null;
  for (let i = 0; i + 1 < blocks.length; i += 1) {
    const [head, fields] = [blocks[i]!, blocks[i + 1]!];
    const name = head.kind === "list" && head.items.length === 1 ? textOf(head.items[0]!) : head.kind === "paragraph" && textOf(head.spans).length <= 60 ? textOf(head.spans) : null;
    if (name === null || fields.kind !== "list" || fields.ordered || fields.items.length < 2 || !fields.items.every((f) => FIELD.test(textOf(f)))) continue;
    const entry = readEntry([name, ...fields.items.map(textOf)].join(" \u00b7 "), finder, used);
    if (!entry) continue;
    const at = head.kind === "list" ? (head.start ?? 1) : 1;
    if (open && open.end === i) open.items.push({ entry });
    else open = { at: i, end: i, items: [{ entry }], ordered: head.kind === "list" && Boolean(head.ordered), start: at };
    open.end = i + 2;
    use([{ entry }]);
    inPlace.set(i, null).set(i + 1, null);
    inPlace.set(open.at, { items: open.items, ordered: open.ordered, start: open.start });
    i += 1;
  }

  blocks.forEach((block, i) => {
    if (inPlace.has(i)) return;
    if (block.kind === "table") {
      const items = readTable(block, finder);
      if (!items) return;
      use(items);
      inPlace.set(i, { items, ordered: false, start: 1 });
    } else if (block.kind === "list") {
      // One line that names several gives every line its name, so a single one is not read as part of the group above it.
      const several = block.items.some((spans) => (readSeveral(textOf(spans), finder, used)?.length ?? 0) > 1);
      const items = block.items.flatMap((spans): readonly LaidItem[] => {
        const text = textOf(spans);
        const entry = readEntry(text, finder, used);
        const many = entry ? null : readSeveral(text, finder, used);
        const name = several && spans[0]?.bold && !/[#\u20b1]/.test(spans[0].text) ? spans[0].text.replace(/[\s:]+$/, "") : "";
        const got: readonly LaidItem[] = entry ? (name ? [{ head: name }, { entry }] : [{ entry }]) : (many ?? [{ spans }]);
        use(got);
        return got;
      });
      if (items.some((x) => "entry" in x)) inPlace.set(i, { items, ordered: Boolean(block.ordered) && !several, start: block.start ?? 1 });
    }
  });

  if (!prose) return { inPlace, under };
  /*
   * Named in a sentence: rows under it when it names several, or when the
   * answer is only that sentence. One number in a long answer is a passing
   * mention, and it can be pressed where it stands.
   */
  const short = inPlace.size === 0 && blocks.length <= 2 && blocks.every((b) => b.kind === "paragraph");
  blocks.forEach((block, i) => {
    if (block.kind !== "paragraph" || block.heading || used.size >= MOST_NAMED * 2) return;
    const text = textOf(block.spans);
    const named = numbersIn(text)
      .map((n) => finder.find(n))
      .filter((f): f is NonNullable<typeof f> => f !== null && !used.has(f.row.id));
    if (named.length === 0 && short && numbersIn(text).length === 0) {
      const row = amountsIn(text).length === 1 ? byAmountAndDay(text, finder, used) : null;
      if (row && (has(text, row.item) || has(text, row.description))) named.push({ row, binned: false });
    }
    if (named.length === 0 || named.length > MOST_NAMED || (named.length === 1 && !short)) return;
    const items = named.map((f): LaidItem => ({ entry: { row: f.row, about: "", note: f.binned ? "In the bin now" : "" } }));
    use(items);
    under.set(i, { items, ordered: false, start: 1 });
  });
  return { inPlace, under };
}

/** Entries written one under another with no list mark, "**#0045** · Food · ₱720.00": each is a line of its own, not one long paragraph. */
export function entryLinesApart(text: string): string {
  return text
    .split("\n")
    .map((l) => (/^\s*\*{0,2}(?:entry\s+)?#\d{3,6}\*{0,2}\s*(?:[\u00b7:|]|-\s)/i.test(l) ? `- ${l.trim()}` : l))
    .join("\n");
}
