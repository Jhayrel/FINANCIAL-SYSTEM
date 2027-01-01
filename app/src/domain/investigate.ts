/**
 * Where did the difference go.
 *
 * ── The question ──────────────────────────────────────────────────────────
 *
 * The owner, 2026-09-17: "My balance in my bank account is 30000, where's the
 * rest? In my tracking system it's 50000, where's the 20?" And the answer
 * they wanted: "I found your 20k. It is scattered across 4 transactions: 5k
 * was the cinema, 15k was travel."
 *
 * ── How it looks ──────────────────────────────────────────────────────────
 *
 * The gap is what the ledger says minus what the account really holds. Every
 * clue explains part of it, in centavos, with a sign, so clues add up and the
 * total can be checked against the gap exactly. Nothing here rounds.
 *
 * With the account's own history (a statement, a screenshot of the
 * transaction list, a pasted list), the evidence is direct:
 *
 *   missing           on the statement, not in the ledger
 *   not on statement  in the ledger for that period, not on the statement
 *   amount differs    the same movement, recorded at a different figure
 *   duplicate         recorded twice, once on the statement
 *
 * Without it, the ledger alone still says a good deal:
 *
 *   mistyped          one entry whose digits were swapped, or that has a zero
 *                     too many or too few, for exactly the gap
 *   backwards         one entry of half the gap, saved the wrong way round
 *   fee missing       a transfer with no fee, on a way that usually costs one
 *   duplicate         two rows that are the same movement
 *   together          a handful of recent rows that add up to the gap exactly,
 *                     offered as a possibility and never as a finding
 *   cash              for cash, which has no statement, how many days of
 *                     unrecorded spending the gap is at the recent rate
 *   wrong account     a row filed on another account for exactly the gap
 *   unrecorded        money that came in or went out and was never written
 *                     down: interest, a refund, someone paying you back, a fee
 *
 * ── When it last matched ──────────────────────────────────────────────────
 *
 * "Yesterday it matched to the peso, today the bank has more." The owner
 * knows the day it was last right, and that one fact rules out every row
 * before it. Given that day, only what moved after it is searched, however
 * many hundreds of rows came before.
 *
 * ── What it never does ────────────────────────────────────────────────────
 *
 * Change anything. Integrity checks report and never auto-correct
 * (CLAUDE.md). Every clue is offered with the action that would fix it, and
 * nothing happens until the owner presses it.
 *
 * No service is called and nothing leaves the device. Reading a screenshot is
 * the chat's job; this takes the lines it read.
 */

import { addDays, addMonths, daysBetween, formatMedium } from "./dates";
import { draftToTransactions, emptyDraft, transactionToDraft, type Draft } from "./entry";
import { formatMoney, type Centavos } from "./money";
import type { IsoDate, Transaction } from "./types";
import { feeInside } from "./withdrawal";
import { walletDelta } from "./balances";
import { addingUp, bareTransfers, feesTwice, halfTransfers, isKept, lineElsewhere, looseCopies, missingFees, oddPrices, rankLeads, seenPrices, type LeadContext } from "./differenceLeads";

/** One line of an account's own history, as it moved that account. */
export interface StatementLine {
  readonly date: IsoDate;
  /** Signed: money in is positive, money out negative. */
  readonly amount: Centavos;
  readonly description: string;
}

/** A clue, with the one sentence of the ledger that makes it likely, when there is one (`differenceLeads.ts`). */
export type Clue = ClueKinds & { readonly because?: string | undefined };

type ClueKinds =
  | { readonly kind: "missing"; readonly line: StatementLine; readonly explains: Centavos }
  | { readonly kind: "not-on-statement"; readonly row: Transaction; readonly explains: Centavos }
  | {
      readonly kind: "amount-differs";
      readonly row: Transaction;
      readonly line: StatementLine;
      readonly explains: Centavos;
    }
  /** `loose`: the same figure a day apart at most, in other words. Two things as often as one, so it is only ever a lead. */
  | { readonly kind: "duplicate"; readonly row: Transaction; readonly twin: Transaction; readonly explains: Centavos; readonly loose?: boolean | undefined }
  /** Entered again, though an older row already holds it with others, as the statement lists them. */
  | { readonly kind: "inside"; readonly row: Transaction; readonly whole: Transaction; readonly explains: Centavos }
  | { readonly kind: "together"; readonly rows: readonly Transaction[]; readonly explains: Centavos }
  | { readonly kind: "cash"; readonly perDay: Centavos; readonly days: number; readonly explains: Centavos }
  | { readonly kind: "wrong-account"; readonly row: Transaction; readonly other: string; readonly explains: Centavos }
  | {
      readonly kind: "unrecorded";
      readonly direction: "in" | "out";
      readonly explains: Centavos;
      /** On a cash account: no bank, so no interest, and the reasons are a person's. */
      readonly cash?: boolean | undefined;
    }
  /**
   * An earlier estimate of spending not written down ("Unknown", "Cash
   * spending not written down at the time"), large enough to be where the
   * difference is: when there is more in hand than recorded, the guess was
   * too high.
   */
  | { readonly kind: "estimate"; readonly row: Transaction; readonly explains: Centavos }
  /**
   * Withdrawals saved as one figure with a machine's fee inside it: each put
   * the fee into this account as well as the cash (`feeInside`). PHP
   * 1,018.00 out of Maya is PHP 1,000.00 of cash; saved whole, Cash holds
   * PHP 18.00 that never arrived (4 October 2026).
   */
  | { readonly kind: "fee-inside"; readonly rows: readonly Transaction[]; readonly explains: Centavos }
  /**
   * One entry whose figure, typed the way figures get mistyped, is the whole
   * difference: two digits the wrong way round, a zero too many or too few.
   */
  | { readonly kind: "mistyped"; readonly row: Transaction; readonly amount: Centavos; readonly how: Slip; readonly explains: Centavos }
  /** One entry of exactly half the difference: saved as money in when it went out, or the other way round. */
  | { readonly kind: "backwards"; readonly row: Transaction; readonly explains: Centavos; readonly line?: StatementLine | undefined }
  /** Transfers saved with no fee on a way that usually costs one, and the fees make the difference. */
  | {
      readonly kind: "fee-missing";
      readonly rows: readonly Transaction[];
      readonly fee: Centavos;
      readonly explains: Centavos;
      /** That way nearly always costs one. */
      readonly often?: boolean | undefined;
      /** The history lists the fee by itself, beside this payment. */
      readonly line?: StatementLine | undefined;
      /** One of this many has no fee that should have one; the rows are the newest of them. */
      readonly oneOf?: number | undefined;
    }
  /** A move between two accounts saved on one side: it left `other` with nowhere named, or arrived there from nowhere. */
  | { readonly kind: "half"; readonly row: Transaction; readonly other: string; readonly explains: Centavos }
  /** Two or three things odd in themselves that make the whole difference between them. */
  | { readonly kind: "several"; readonly parts: readonly Clue[]; readonly explains: Centavos }
  /**
   * What this account usually pays, gets or moves, for exactly the
   * difference: a bill of every month with no entry this month, or a fare of
   * one price taken most days. The likeliest thing to have been left out.
   */
  | { readonly kind: "usual"; readonly row: Transaction; readonly every: "month" | "often"; readonly times: number; readonly explains: Centavos }
  /** Entries dated after the day the balance was read, counted already, as every screen counts them (`countAhead`). */
  | { readonly kind: "ahead"; readonly rows: readonly Transaction[]; readonly explains: Centavos };

export interface Investigation {
  readonly account: string;
  readonly asOf: IsoDate;
  /** What the ledger says the account holds on `asOf`. */
  readonly recorded: Centavos;
  /** What the account really holds, as the owner or the statement says. */
  readonly actual: Centavos;
  /** recorded − actual. Positive: the ledger shows more money than there is. */
  readonly gap: Centavos;
  /** Clues with evidence behind them. They add up. */
  readonly found: readonly Clue[];
  /** Possibilities with no evidence: each could be the whole answer, and they overlap. */
  readonly possible: readonly Clue[];
  /**
   * Rows in the period that what was sent does not show, which the balance
   * does not need: the rest already accounts for the difference to the
   * centavo, so these are most likely a part of the history the picture
   * does not reach. Said, never counted.
   */
  readonly aside: readonly Clue[];
  /**
   * Rows entered twice that pull the other way from the difference: a second
   * income row makes the ledger too high, so it cannot explain the ledger
   * being too low. Said apart, never counted (20 October 2026). Nor are two
   * that look alike when something else is the whole difference to the
   * centavo: counted first, they hid it (1 January 2027).
   */
  readonly against?: readonly Clue[];
  /** The part of the gap the found clues account for. */
  readonly explained: Centavos;
  /** What is still unaccounted for. */
  readonly unexplained: Centavos;
  /**
   * The findings add up to more than the difference, or point the other way.
   *
   * Rows entered twice are worth putting right whatever the balance says, so
   * they are still listed. What cannot be done is arithmetic on the rest:
   * "the other ₱8,915.00 could be" was printed against a ₱500.00 difference.
   */
  readonly overshoot: boolean;
  /** The period the statement covered, when there was one. */
  readonly covered?: { readonly from: IsoDate; readonly to: IsoDate } | undefined;
  /** The last day the account and the ledger agreed, when the owner said. */
  readonly since?: IsoDate | undefined;
  /** What the ledger recorded on the account after that day. */
  readonly movedSince?: { readonly count: number; readonly into: Centavos; readonly outOf: Centavos } | undefined;
}

/** What one row did to one account, by the same terms `walletBalance` uses. */
export function movedOn(t: Transaction, account: string): Centavos {
  return walletDelta(t, (w) => w === account);
}

const words = (text: string): Set<string> =>
  new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 2),
  );

/** How much two descriptions share, 0 to 1. */
function likeness(a: string, b: string): number {
  const left = words(a);
  const right = words(b);
  if (left.size === 0 || right.size === 0) return 0;
  let shared = 0;
  for (const w of left) if (right.has(w)) shared += 1;
  return shared / Math.min(left.size, right.size);
}

const describe = (t: Transaction): string => [t.item, t.description, t.notes].filter(Boolean).join(" ");

/** A row that stands for spending nobody wrote down: a guess, not a purchase. */
const isEstimate = (t: Transaction): boolean =>
  /^(?:unknown|not classified|day total)$/i.test(t.item.trim()) ||
  /\b(?:not written down|no detail|unknown spending|unrecorded)\b/i.test(t.description);

/**
 * Figures a slip of the finger apart: one digit too many or too few, or two
 * digits the wrong way round. ₱1,500.00 typed as ₱15,000.00, or ₱540 as ₱450.
 */
export function looksMistyped(a: Centavos, b: Centavos): boolean {
  const x = Math.abs(a);
  const y = Math.abs(b);
  if (x === 0 || y === 0 || x === y) return false;
  if (x === y * 10 || y === x * 10) return true;
  const dx = String(x);
  const dy = String(y);
  return dx.length === dy.length && [...dx].sort().join("") === [...dy].sort().join("");
}

/**
 * Several rows whose effects add up to exactly `target`.
 *
 * Smallest sets first, so a single row that explains it all is offered before
 * four that happen to. Bounded on purpose: past four rows, a sum matching is
 * more likely coincidence than cause.
 */
export function rowsAddingTo(
  rows: readonly { readonly row: Transaction; readonly value: Centavos }[],
  target: Centavos,
  most = 3,
  /** The largest set worth offering. */
  largest = 4,
): Transaction[][] {
  if (target === 0) return [];
  const out: Transaction[][] = [];
  const pick = rows.slice(0, 48);
  const add = (set: number[]): boolean => {
    out.push(set.map((i) => pick[i]!.row));
    return out.length >= most;
  };

  for (let i = 0; i < pick.length; i += 1) {
    if (pick[i]!.value === target && add([i])) return out;
  }

  if (largest < 2) return out;
  const pairs = new Map<number, [number, number][]>();
  for (let i = 0; i < pick.length; i += 1) {
    for (let j = i + 1; j < pick.length; j += 1) {
      const sum = pick[i]!.value + pick[j]!.value;
      if (sum === target && add([i, j])) return out;
      const list = pairs.get(sum) ?? [];
      list.push([i, j]);
      pairs.set(sum, list);
    }
  }

  if (largest < 3) return out;
  for (let k = 0; k < pick.length; k += 1) {
    for (const [i, j] of pairs.get(target - pick[k]!.value) ?? []) {
      if (k > j && add([i, j, k])) return out;
    }
  }

  if (largest < 4) return out;
  for (const [sum, list] of pairs) {
    for (const [i, j] of list) {
      for (const [k, l] of pairs.get(target - sum) ?? []) {
        if (k > j && add([i, j, k, l])) return out;
      }
    }
  }
  return out;
}

/**
 * What the owner wrote about a row, without its kind: the description, or
 * the notes when there is none. Lowercase, one space between words.
 */
const ownWords = (t: Transaction): string =>
  (t.description.trim() || t.notes.trim()).toLowerCase().replace(/\s+/g, " ");

/**
 * Two rows on one account that are the same movement entered twice.
 *
 * ── What it got wrong ─────────────────────────────────────────────────────
 *
 * 3 October 2026, the owner's Cash: "#3854 Food on September 29 looks like
 * #3842 Food on September 28 entered a second time". #3842 was breakfast and
 * #3854 lunch, PHP 95.00 each; the other pair was water, bought on each day.
 * The kind was read together with the words, so "Food breakfast" and "Food
 * ate lunch" shared "Food" and passed as alike, and a day apart was allowed
 * as freely as the same day.
 *
 * Now the kind never makes two rows alike, only the owner's own words do.
 * On the same day: the same kind and words alike, or the very same words.
 * A day apart: the very same words, and only when it is not a habit. Water
 * bought every day for PHP 25.00 is three rows on three days, and the one
 * after it is the fourth, not the third again.
 */
function twins(
  rows: readonly Transaction[],
  account: string,
  history: readonly Transaction[] = rows,
): { row: Transaction; twin: Transaction }[] {
  const out: { row: Transaction; twin: Transaction }[] = [];
  const used = new Set<string>();
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date) || a.recordNumber - b.recordNumber);

  /** The days a row like this one turns up on: the same amount, the same kind or the same words. */
  const daysLike = (t: Transaction): number => {
    const value = movedOn(t, account);
    const words = ownWords(t);
    const kind = t.item.trim().toLowerCase();
    const days = new Set<string>();
    for (const other of history) {
      if (movedOn(other, account) !== value) continue;
      const otherWords = ownWords(other);
      const sameKind = kind !== "" && other.item.trim().toLowerCase() === kind;
      const alike = words !== "" && otherWords !== "" && likeness(words, otherWords) >= 0.6;
      if (sameKind || alike) days.add(other.date);
    }
    return days.size;
  };

  for (let i = 0; i < sorted.length; i += 1) {
    const a = sorted[i]!;
    if (used.has(a.id)) continue;
    for (let j = i + 1; j < sorted.length; j += 1) {
      const b = sorted[j]!;
      if (daysBetween(a.date, b.date) > 1) break;
      // Looked at in Needs review and kept: both are real.
      if (isKept(a) || isKept(b)) continue;
      if (used.has(b.id) || movedOn(a, account) !== movedOn(b, account)) continue;
      const wa = ownWords(a);
      const wb = ownWords(b);
      const sameWords = wa !== "" && wa === wb;
      const sameKind = a.item.trim().toLowerCase() === b.item.trim().toLowerCase();
      const twice =
        a.date === b.date
          ? sameWords || (sameKind && (wa === "" || wb === "" || likeness(wa, wb) >= 0.6))
          : sameWords && daysLike(a) < 3;
      if (twice) {
        out.push({ row: b, twin: a });
        used.add(a.id);
        used.add(b.id);
        break;
      }
    }
  }
  return out;
}

export interface InvestigateInput {
  readonly transactions: readonly Transaction[];
  readonly account: string;
  /** What the account really holds. */
  readonly actual: Centavos;
  /** The day that balance was read. Rows after it are left out. */
  readonly asOf: IsoDate;
  /** The account's own history, when there is one. */
  readonly statement?: readonly StatementLine[] | undefined;
  /** How far back to look without a statement. */
  readonly lookBackDays?: number | undefined;
  /**
   * The last day the account and the ledger agreed. Everything on or before
   * it is taken as right, so only what came after is searched.
   */
  readonly matchedOn?: IsoDate | undefined;
  /**
   * The balance was read today, so it is set against what every screen
   * shows: entries dated after today count, and are named as a possible
   * cause. 4 October 2026, the phone scenario: the sidebar said Cash holds
   * PHP 14,292.00 and the answer began "The ledger says Cash holds PHP
   * 13,159.00", a figure no screen shows, because five entries dated after
   * today were left out.
   */
  readonly countAhead?: boolean | undefined;
}

const INTEREST_WORDS = /\binterest\b|\btubo\b/i;

/**
 * "Off by 15" says how far and not which way. What the account then holds,
 * the way the ledger has a reason for, or null when neither or both have one
 * and it has to be asked.
 */
export function whichWay(input: Omit<InvestigateInput, "actual">, recorded: Centavos, by: Centavos): Centavos | null {
  const reason = (actual: Centavos): number => {
    const r = investigate({ ...input, actual });
    if (r.found.length > 0 && r.unexplained === 0) return 1;
    // A fee this account pays all the time is a reason by itself; a coincidence of sums is half of one.
    const fee = r.possible.some((c) => c.kind === "unrecorded" && Boolean(c.because) && Math.abs(r.unexplained) >= 100) ? 0.6 : 0;
    const best = rankLeads(r.possible, r.unexplained, { all: input.transactions, account: input.account, asOf: input.asOf })[0];
    return Math.max(fee, best ? (best.clue.kind === "together" ? best.weight / 2 : best.weight) : 0);
  };
  const less = reason(recorded - by);
  const more = reason(recorded + by);
  return Math.abs(less - more) < 0.1 ? null : less > more ? recorded - by : recorded + by;
}

export function investigate(input: InvestigateInput): Investigation {
  const { transactions, account, actual, asOf } = input;
  const since = input.matchedOn && input.matchedOn < asOf ? input.matchedOn : undefined;
  /** Inside the search: after the day it last matched, or within the look-back. */
  const searched = (t: Transaction, days: number): boolean => (since ? t.date > since : t.date >= addDays(asOf, -days));
  const onAccount = transactions.filter((t) => (t.date <= asOf || input.countAhead === true) && movedOn(t, account) !== 0);
  const later = onAccount.filter((t) => t.date > asOf);
  const recorded = onAccount.reduce((sum, t) => sum + movedOn(t, account), 0);
  const gap = recorded - actual;

  const context: LeadContext = { all: transactions, account, asOf };
  let found: Clue[] = [];
  let aside: Clue[] = [];
  const against: Clue[] = [];
  const statement = [...(input.statement ?? [])].filter((l) => l.amount !== 0 && l.date <= asOf);
  let covered: Investigation["covered"];

  if (statement.length > 0) {
    const from = statement.reduce((m, l) => (l.date < m ? l.date : m), statement[0]!.date);
    const to = statement.reduce((m, l) => (l.date > m ? l.date : m), statement[0]!.date);
    covered = { from, to };
    const inPeriod = (t: Transaction): boolean => t.date >= from && t.date <= to;
    /*
     * Rows a few days either side are matched too: Maya listed on 1 October
     * a withdrawal and a transfer the owner had dated 30 September (2 October
     * 2026). Only a row inside the period is ever said to be missing from it.
     */
    const inWindow = onAccount.filter((t) => t.date >= addDays(from, -3) && t.date <= addDays(to, 3));

    const lines = statement.map((line, index) => ({ line, index }));
    const unmatchedLines = new Set(lines.map((l) => l.index));
    const unmatchedRows = new Set(inWindow.map((t) => t.id));
    /** The row each line matched to the centavo, for the parts found below. */
    const rowOfLine = new Map<number, Transaction>();

    /*
     * Pass 1: the same figure, the closest date, the likeliest words, the
     * closest pairs first across the whole list. Line by line, today's
     * ₱100.00 took yesterday's ₱100.00 row and yesterday's line was called
     * missing (2 October 2026).
     */
    const pairs: { index: number; row: Transaction; score: number }[] = [];
    for (const { line, index } of lines) {
      for (const row of inWindow) {
        if (movedOn(row, account) !== line.amount) continue;
        const apart = Math.abs(daysBetween(row.date, line.date));
        if (apart > 3) continue;
        pairs.push({ index, row, score: apart * 10 - likeness(describe(row), line.description) * 5 });
      }
    }
    pairs.sort((a, b) => a.score - b.score || a.index - b.index || a.row.recordNumber - b.row.recordNumber);
    for (const { index, row } of pairs) {
      if (!unmatchedLines.has(index) || !unmatchedRows.has(row.id)) continue;
      unmatchedRows.delete(row.id);
      unmatchedLines.delete(index);
      rowOfLine.set(index, row);
    }

    // Pass 2: a transfer and its fee listed as two lines on the same day.
    for (const row of inWindow) {
      if (!unmatchedRows.has(row.id)) continue;
      const open = lines.filter((l) => unmatchedLines.has(l.index) && Math.abs(daysBetween(row.date, l.line.date)) <= 1);
      search: for (let i = 0; i < open.length; i += 1) {
        for (let j = i + 1; j < open.length; j += 1) {
          if (open[i]!.line.amount + open[j]!.line.amount === movedOn(row, account)) {
            unmatchedRows.delete(row.id);
            unmatchedLines.delete(open[i]!.index);
            unmatchedLines.delete(open[j]!.index);
            break search;
          }
        }
      }
    }

    // Pass 3: the same movement at a different figure.
    for (const { line, index } of lines) {
      if (!unmatchedLines.has(index)) continue;
      let best: { row: Transaction; score: number } | null = null;
      for (const row of inWindow) {
        if (!unmatchedRows.has(row.id)) continue;
        const delta = movedOn(row, account);
        if (Math.sign(delta) !== Math.sign(line.amount)) continue;
        const apart = Math.abs(daysBetween(row.date, line.date));
        if (apart > 2) continue;
        const alike = likeness(describe(row), line.description);
        const typo = looksMistyped(delta, line.amount);
        if (alike < 0.5 && !typo) continue;
        const score = apart * 10 - alike * 5 - (typo ? 8 : 0);
        if (!best || score < best.score) best = { row, score };
      }
      if (best) {
        unmatchedRows.delete(best.row.id);
        unmatchedLines.delete(index);
        found.push({ kind: "amount-differs", row: best.row, line, explains: movedOn(best.row, account) - line.amount });
      }
    }

    /*
     * Pass 4: one row the statement lists in parts, entered again part by
     * part. 2 October 2026: Maya listed three load purchases, ₱204.00,
     * ₱102.00 and ₱102.00, that the owner had logged as one ₱408.00 row; two
     * of them were then added again from the picture. Pass 1 matched the two
     * new rows to their lines and left the ₱408.00 as "not on the
     * statement", which is the wrong way round. A row left over that two to
     * four of the day's lines add up to takes those lines, when every row
     * they had matched was entered after it: those rows are the copies.
     */
    for (const whole of inWindow) {
      if (!unmatchedRows.has(whole.id)) continue;
      const value = movedOn(whole, account);
      const near = lines.filter(
        (l) =>
          Math.abs(daysBetween(l.line.date, whole.date)) <= 1 &&
          Math.sign(l.line.amount) === Math.sign(value) &&
          Math.abs(l.line.amount) < Math.abs(value) &&
          (unmatchedLines.has(l.index) || (rowOfLine.get(l.index)?.recordNumber ?? 0) > whole.recordNumber),
      );
      const parts = bestParts(near.slice(0, 12), value, (l) => l.line.amount, (l) => unmatchedLines.has(l.index));
      if (!parts) continue;
      unmatchedRows.delete(whole.id);
      for (const l of parts) {
        const again = unmatchedLines.has(l.index) ? undefined : rowOfLine.get(l.index);
        unmatchedLines.delete(l.index);
        if (again) found.push({ kind: "inside", row: again, whole, explains: movedOn(again, account) });
      }
    }

    /*
     * Pass 5: interest recorded in lumps. The owner's savings list shows two
     * credits a day ("Net base interest ₱0.23", "Net boosted interest
     * ₱0.27"), and the ledger often holds them as one entry worked out from
     * the balance ("Interest earned, October 24", ₱2.00 for several days).
     * Line by line, every credit was "missing" and every lump "not on the
     * statement": the same money twice over (owner, 1 November 2026, "train it
     * better in duplication like in maya bank interest"). A lump takes the
     * credits from the day after the interest before it up to its own day.
     * When the list starts inside those days the lump cannot be checked, so
     * it is taken as matching; otherwise a different sum is said.
     */
    const isInterestRow = (t: Transaction): boolean => t.type === "Revenue" && movedOn(t, account) > 0 && INTEREST_WORDS.test(`${t.item} ${t.description}`);
    const interestRows = onAccount.filter(isInterestRow).sort((a, b) => a.date.localeCompare(b.date) || a.recordNumber - b.recordNumber);
    for (const lump of inWindow.filter((t) => unmatchedRows.has(t.id) && isInterestRow(t)).sort((a, b) => a.date.localeCompare(b.date))) {
      const before = interestRows.filter((t) => t.date < lump.date).pop();
      const open = lines.filter((l) => unmatchedLines.has(l.index) && l.line.amount > 0 && INTEREST_WORDS.test(l.line.description) && l.line.date <= lump.date && (!before || l.line.date > before.date));
      if (open.length === 0) continue;
      const sum = open.reduce((n, l) => n + l.line.amount, 0);
      unmatchedRows.delete(lump.id);
      for (const l of open) unmatchedLines.delete(l.index);
      const whole = !before || before.date >= addDays(from, -1);
      const value = movedOn(lump, account);
      if (whole && sum !== value) {
        const first = open.reduce((m, l) => (l.line.date < m ? l.line.date : m), open[0]!.line.date);
        found.push({ kind: "amount-differs", row: lump, line: { date: lump.date, amount: sum, description: `${open.length} interest credits, ${formatMedium(first)} to ${formatMedium(lump.date)}` }, explains: value - sum });
      }
    }

    // Money the history shows going out, saved as coming in that day, or the other way round: one entry turned, not one missing and one extra.
    for (const { line, index } of lines) {
      if (!unmatchedLines.has(index)) continue;
      const turned = inWindow.find((t) => unmatchedRows.has(t.id) && t.type !== "Debt" && movedOn(t, account) === -line.amount && Math.abs(daysBetween(t.date, line.date)) <= 1);
      if (!turned) continue;
      unmatchedLines.delete(index);
      unmatchedRows.delete(turned.id);
      found.push({ kind: "backwards", row: turned, explains: -2 * line.amount, line, because: `The history shows it going ${line.amount < 0 ? "out" : "in"} on ${formatMedium(line.date)}.` });
    }

    // What is left over on either side.
    const leftRows = inWindow.filter((t) => unmatchedRows.has(t.id) && inPeriod(t));
    const doubled = twins(inWindow, account, onAccount).filter((p) => unmatchedRows.has(p.row.id) && !unmatchedRows.has(p.twin.id));
    const doubledIds = new Set(doubled.map((p) => p.row.id));
    for (const p of doubled) found.push({ kind: "duplicate", row: p.row, twin: p.twin, explains: movedOn(p.row, account) });
    for (const row of leftRows) {
      if (!doubledIds.has(row.id)) found.push({ kind: "not-on-statement", row, explains: movedOn(row, account) });
    }
    // Interest credits not in the ledger are one finding, not one per credit.
    const interestLeft = lines.filter((l) => unmatchedLines.has(l.index) && l.line.amount > 0 && INTEREST_WORDS.test(l.line.description));
    if (interestLeft.length >= 2) {
      const sum = interestLeft.reduce((n, l) => n + l.line.amount, 0);
      const days = interestLeft.map((l) => l.line.date).sort();
      for (const l of interestLeft) unmatchedLines.delete(l.index);
      found.push({ kind: "missing", line: { date: days[days.length - 1]!, amount: sum, description: `${interestLeft.length} interest credits, ${formatMedium(days[0]!)} to ${formatMedium(days[days.length - 1]!)}` }, explains: -sum });
    }
    /*
     * A line with no row here can still have one in the ledger: filed on
     * another account, saved as a move with nowhere named, or a fee listed by
     * itself whose payment was saved with none. "Not in the ledger" was said
     * of all three, with a button that added it a second time (1 January 2027).
     */
    const taken = new Set<string>();
    for (const { line, index } of lines) {
      if (!unmatchedLines.has(index)) continue;
      const clue = lineElsewhere(line, [...rowOfLine.values()], context, taken);
      if ("row" in clue) taken.add(clue.row.id);
      found.push(clue);
    }
  } else {
    // Without a statement: rows entered twice are evidence enough on their own.
    const recent = onAccount.filter((t) => searched(t, input.lookBackDays ?? 90));
    for (const p of twins(recent, account, onAccount)) {
      const explains = movedOn(p.row, account);
      /*
       * Not when it matches. Counted and matching, two lunches on one day
       * were both real: calling the second "entered a second time" beside
       * "Cash matches" was a false alarm (4 October 2026,
       * `monthScenarios.test.ts`). A difference the other way still lists
       * them, as rows worth looking at: on 19 September five such rows were
       * real duplicates beside a difference they did not explain. One that
       * pulls the other way is said apart and not counted, so it never
       * stands in for the difference (19 October 2026: a doubled ₱0.23
       * income was "found" for a ledger ₱1.23 short).
       */
      if (gap === 0) continue;
      if (Math.sign(explains) !== Math.sign(gap)) {
        against.push({ kind: "duplicate", row: p.row, twin: p.twin, explains });
        continue;
      }
      found.push({ kind: "duplicate", row: p.row, twin: p.twin, explains });
    }
  }

  /*
   * A row the picture does not show is the weakest of the findings: a
   * screenshot is part of a history. When the rest account for the
   * difference to the centavo, with none of them or with some, the others
   * are said apart and not counted (2 October 2026: a cashback and a ₱5.05
   * row of the owner's own, true but under the picture's edge, would have
   * been listed as causes beside the real ones).
   */
  const loose = found.filter((c) => c.kind === "not-on-statement");
  if (loose.length > 0 && loose.length <= 12 && gap !== 0) {
    const firm = found.filter((c) => c.kind !== "not-on-statement");
    const firmSum = firm.reduce((sum, c) => sum + c.explains, 0);
    let keep = -1;
    let fewest = Infinity;
    for (let mask = 0; mask < 1 << loose.length; mask += 1) {
      let sum = firmSum;
      let count = 0;
      loose.forEach((c, k) => {
        if (mask & (1 << k)) {
          sum += c.explains;
          count += 1;
        }
      });
      if (sum === gap && count < fewest) {
        keep = mask;
        fewest = count;
      }
    }
    if (keep >= 0 && fewest < loose.length) {
      aside = loose.filter((_, k) => !(keep & (1 << k)));
      found = found.filter((c) => !aside.includes(c));
    }
  }

  const isCash = /(^|[^a-z])cash([^a-z]|$)/i.test(account);

  /*
   * What is left, as possibilities: one recent row, or two, that add up to
   * exactly what is unaccounted for. With a statement, only rows from before
   * it can be the cause, because inside its period every row was checked.
   *
   * Only rows that moved money the way the gap points. A recorded income that
   * never arrived makes the ledger too high; a recorded spending that never
   * happened makes it too low. Mixing the two, or offering three and four
   * rows at a time, found coincidences in any real ledger: tried on 440 rows,
   * it offered three different sets of three for ₱1,100.00, none of them the
   * answer.
   */
  const leadsFor = (left: Centavos): Clue[] => {
    if (left === 0) return [];
    const possible: Clue[] = [];
    // Counted, though dated after today: if it has not happened yet, the account cannot show it.
    const ahead = later.reduce((sum, t) => sum + movedOn(t, account), 0);
    // Only when they fit inside it: PHP 1,133.00 dated ahead cannot be why the account is PHP 95.00 short.
    const named = ahead !== 0 && Math.sign(ahead) === Math.sign(left) && Math.abs(ahead) <= Math.abs(left);
    if (named) possible.push({ kind: "ahead", rows: later, explains: ahead });
    /** Rows already named as dated ahead are not offered again as "adds up to exactly". */
    const namedAhead = new Set(named ? later.map((t) => t.id) : []);

    /*
     * More recorded than there is, and withdrawals into this account carry a
     * machine's fee inside their figure: each put that fee here too. Said
     * first, because it is in the ledger already and names its rows.
     */
    if (left > 0) {
      const folded = onAccount
        .filter((t) => searched(t, input.lookBackDays ?? 60) && t.toWallet === account && feeInside(t, account) !== null)
        .sort((a, b) => a.date.localeCompare(b.date) || a.recordNumber - b.recordNumber);
      const fees = folded.reduce((sum, t) => sum + (feeInside(t, account)?.fee ?? 0), 0);
      if (folded.length > 0 && fees > 0) possible.push({ kind: "fee-inside", rows: folded, explains: fees });
    }

    /*
     * An estimate that was too high. More in hand than recorded, and a
     * "spent, not written down" row on this account big enough to hold the
     * difference: the owner's own guess, made to settle the account once
     * before, is the likeliest place for it (3 October 2026, Cash: PHP 340.00
     * more in hand, with a PHP 3,523.00 "Cash spending not written down at
     * the time" from 27 September). Newest first, two at most.
     */
    if (left < 0) {
      const guesses = onAccount
        .filter((t) => searched(t, input.lookBackDays ?? 60) && t.type === "Spending" && isEstimate(t) && -movedOn(t, account) >= -left)
        .sort((a, b) => b.date.localeCompare(a.date) || b.recordNumber - a.recordNumber)
        .slice(0, 2);
      for (const row of guesses) possible.push({ kind: "estimate", row, explains: left });
    }

    const pool = onAccount
      .filter((t) => searched(t, input.lookBackDays ?? 60) && (!covered || t.date < covered.from) && !namedAhead.has(t.id))
      .map((row) => ({ row, value: movedOn(row, account) }))
      .filter((r) => Math.sign(r.value) === Math.sign(left))
      .sort((a, b) => b.row.date.localeCompare(a.row.date) || Math.abs(b.value) - Math.abs(a.value));
    for (const rows of rowsAddingTo(pool, left, 2, 2)) {
      possible.push({ kind: "together", rows, explains: left });
    }

    const looked = onAccount.filter((t) => searched(t, input.lookBackDays ?? 60) && (!covered || t.date < covered.from) && !namedAhead.has(t.id));
    possible.push(...slips(looked, account, left), ...missingFees(looked, context, left), ...feesTwice(looked, context, left), ...looseCopies(looked, context, left));
    // Odd in themselves, whatever the difference is: one of them alone, or two or three that make it between them.
    const odd = [...oddPrices(looked, context), ...bareTransfers(looked, context), ...(statement.length === 0 ? twins(looked, account, onAccount).map((p): Clue => ({ kind: "duplicate", row: p.row, twin: p.twin, explains: movedOn(p.row, account) })) : [])];
    possible.push(...odd.filter((k) => k.kind === "mistyped" && k.explains === left), ...seenPrices(looked, context, left));
    const together = addingUp(odd, left);
    if (together) possible.push(together);
    possible.push(...halfTransfers(context, left, since ? addDays(since, 1) : addDays(asOf, -(input.lookBackDays ?? 60))));

    /*
     * Cash keeps no statement. If there is less cash than recorded, the likely
     * reason is spending nobody wrote down, and the recent rate says how much
     * of that it would take.
     */
    // The word on its own: Gcash is an e-wallet with a statement, not cash.
    if (isCash && left > 0) {
      const monthAgo = addDays(asOf, -30);
      const spent = onAccount
        .filter((t) => t.date > monthAgo && t.type === "Spending")
        .reduce((sum, t) => sum - movedOn(t, account), 0);
      const perDay = Math.round(spent / 30);
      if (perDay > 0) {
        possible.push({ kind: "cash", perDay, days: Math.max(1, Math.round(left / perDay)), explains: left });
      }
    }

    /*
     * Filed on the wrong account. Buried in hundreds of rows, an entry saved
     * against Gcash that really moved Maya is invisible from Maya's side. A
     * row on another account for exactly what is unaccounted for, moving the
     * way the gap points, is offered to be opened and corrected.
     *
     * Too much recorded here: something left this account and was filed as
     * leaving another. Too little: something arrived here and was filed as
     * arriving somewhere else.
     */
    const elsewhere = transactions
      .filter((t) => t.date <= asOf && searched(t, input.lookBackDays ?? 60) && movedOn(t, account) === 0)
      .sort((a, b) => b.date.localeCompare(a.date));
    let wrong = 0;
    for (const t of elsewhere) {
      if (wrong >= 12) break;
      for (const other of new Set([t.fromWallet, t.toWallet])) {
        if (!other || other === account || movedOn(t, other) !== -left) continue;
        possible.push({ kind: "wrong-account", row: t, other, explains: left });
        wrong += 1;
        break;
      }
    }

    for (const clue of usuals(onAccount.filter((t) => t.date <= asOf), account, left, asOf)) possible.push(clue);

    // Money nobody wrote down, which is the answer whenever nothing recorded is.
    if (!(isCash && left > 0)) {
      possible.push({ kind: "unrecorded", direction: left < 0 ? "in" : "out", explains: left, ...(isCash ? { cash: true } : {}) });
    }

    return rankLeads(possible, left, context).map((l) => l.clue);
  };
  /** How good the best of them is, by what the ledger says of it. */
  const bestOf = (clues: readonly Clue[], left: Centavos): number => rankLeads(clues, left, context)[0]?.weight ?? 0;

  /*
   * With only the ledger to go by, two entries that look alike are a lead as
   * the others are. They are counted as found when they come to the whole
   * difference, or when nothing else does and the rest still fits. Counted
   * first, whatever the difference was, one pair that had been two real
   * purchases hid every fee left out and every entry on the wrong account
   * (1 January 2027, `differenceLeads.ts`).
   */
  let leads: Clue[] | null = null;
  if (statement.length === 0 && found.length > 0) {
    const exact = smallestSum(found, gap);
    const whole = exact ? [] : leadsFor(gap);
    const rest = gap - found.reduce((sum, c) => sum + c.explains, 0);
    const fits = Math.sign(rest) === Math.sign(gap);
    const best = bestOf(whole, gap);
    /*
     * One pair can be two real purchases, so it gives way to a fair lead, and
     * always when it is more than the difference. Several pairs are a day
     * entered twice over: only a good lead stands before them.
     */
    const gives = found.length === 1 ? !fits || best >= 0.35 : best >= 0.5;
    const keep = exact ?? (gives && best >= (fits ? bestOf(leadsFor(rest), rest) : 0) ? [] : found);
    if (keep.length < found.length) {
      against.push(...found.filter((c) => !keep.includes(c)));
      found = [...keep];
      leads = keep.length === 0 ? whole : null;
    }
  }
  /*
   * Two things wrong at once: one of the pairs that look alike is a copy, and
   * what is left then has a good reason of its own. Only when nothing good
   * is the whole of it.
   */
  const pairs = [...found, ...against].slice(0, 4);
  if (statement.length === 0 && gap !== 0 && pairs.length > 0 && found.reduce((sum, c) => sum + c.explains, 0) !== gap && bestOf(leads ?? [], gap) < 0.55) {
    const both = pairs
      .flatMap((pair) => {
        const rest = gap - pair.explains;
        const ids = pair.kind === "duplicate" ? [pair.row.id, pair.twin.id] : [];
        const others = rest === 0 ? [] : leadsFor(rest).filter((k) => !("row" in k && ids.includes(k.row.id)) && !("rows" in k && k.rows.some((t) => ids.includes(t.id))));
        const next = rankLeads(others, rest, context)[0];
        return next && next.weight >= 0.55 && next.clue.kind !== "several" && next.clue.kind !== "fee-inside" ? [{ pair, next }] : [];
      })
      .sort((a, b) => b.next.weight - a.next.weight)[0];
    if (both) {
      const whole = leads ?? leadsFor(gap);
      const apart = [...found, ...against].filter((c) => c !== both.pair);
      found = [];
      against.splice(0, against.length, ...apart);
      leads = [{ kind: "several", parts: [both.pair, both.next.clue], explains: gap }, ...whole.filter((c) => c.kind !== "several")];
    }
  }

  const explained = found.reduce((sum, c) => sum + c.explains, 0);
  const unexplained = gap - explained;

  /*
   * More found than there is to find. Every possibility below is worked out
   * from the remainder, and a remainder larger than the difference itself is
   * not a remainder: it means some of the findings are wrong, or the
   * difference has more than one cause pulling both ways.
   */
  const overshoot = gap !== 0 && explained !== 0 && (Math.sign(explained) !== Math.sign(gap) || Math.abs(explained) > Math.abs(gap));
  const possible: Clue[] = unexplained !== 0 && !overshoot ? (leads ?? leadsFor(unexplained)) : [];

  const movedSince = since
    ? onAccount
        .filter((t) => t.date > since)
        .reduce(
          (m, t) => {
            const v = movedOn(t, account);
            return { count: m.count + 1, into: m.into + Math.max(0, v), outOf: m.outOf + Math.max(0, -v) };
          },
          { count: 0, into: 0, outOf: 0 },
        )
    : undefined;

  return { account, asOf, recorded, actual, gap, found, possible, aside, ...(against.length > 0 ? { against } : {}), explained, unexplained, overshoot, covered, since, movedSince };
}

/** The fewest of these that come to the whole difference, or null. */
function smallestSum(clues: readonly Clue[], gap: Centavos): Clue[] | null {
  const list = clues.slice(0, 12);
  let best: Clue[] | null = null;
  for (let mask = 1; mask < 1 << list.length; mask += 1) {
    const set = list.filter((_, i) => mask & (1 << i));
    if (best && set.length >= best.length) continue;
    if (set.reduce((sum, c) => sum + c.explains, 0) === gap) best = set;
  }
  return best;
}

/** The usual slips of the hand: a pair of neighbouring digits swapped, a zero more, a zero less, the point somewhere else. */
export type Slip = "digits" | "zero-more" | "zero-less" | "point" | "fee-in" | "words" | "price" | "seen";
const SLIP_WORDS: Readonly<Record<Slip, string>> = {
  digits: "with two digits typed the wrong way round",
  "zero-more": "with a zero too many",
  "zero-less": "with a zero missing",
  point: "with the decimal point in the wrong place",
  "fee-in": "with the fee typed into the amount as well",
  words: "the figure in its own description",
  price: "what it takes every other time",
  seen: "a price it has had before",
};

/** The figures one amount becomes by each of them. */
function slipsOf(amount: Centavos): { amount: Centavos; how: Slip }[] {
  const whole = Math.floor(amount / 100);
  const cents = amount % 100;
  const digits = String(whole);
  const out: { amount: Centavos; how: Slip }[] = [];
  for (let i = 0; i + 1 < digits.length; i += 1) {
    if (digits[i] === digits[i + 1] || (i === 0 && digits[1] === "0")) continue;
    out.push({ amount: Number(`${digits.slice(0, i)}${digits[i + 1]}${digits[i]}${digits.slice(i + 2)}`) * 100 + cents, how: "digits" });
  }
  // The figure saved has a zero too many, so the real one has fewer, and the other way round.
  if (whole % 10 === 0 && cents === 0 && whole >= 100) out.push({ amount: amount / 10, how: "zero-more" });
  if (whole >= 10 && cents === 0) out.push({ amount: amount * 10, how: "zero-less" });
  // PHP 247.00 typed as 24.70, 1,250.50 with no point at all, and the other way round.
  if (cents > 0) {
    if (cents % 10 === 0) out.push({ amount: amount * 10, how: "point" });
    out.push({ amount: amount * 100, how: "point" });
  } else if (whole % 100 !== 0 && whole >= 100) {
    out.push({ amount: whole, how: "point" });
  }
  return out;
}

/**
 * The slips a bookkeeper looks for first, with only the ledger to go by.
 *
 * Each is the whole difference to the centavo and rests on one entry, or on
 * the fee that way of moving money usually costs (`missingFees`). Which of
 * them is the likeliest is weighed afterwards (`differenceLeads.ts`): the
 * newest two were taken, and the one that fitted was often the third. The
 * owner, 22 December 2026: "the findings the difference improve it make it
 * more advanced".
 */
function slips(rows: readonly Transaction[], account: string, gap: Centavos): Clue[] {
  const newest = [...rows].sort((a, b) => b.date.localeCompare(a.date) || b.recordNumber - a.recordNumber);
  const out: Clue[] = [];

  // Half the difference, on the side that is too heavy: turning it round takes it away twice.
  const back = newest.filter((t) => movedOn(t, account) * 2 === gap && t.type !== "Debt" && !(t.fromWallet === account && t.toWallet === account)).slice(0, 8);
  for (const row of back) out.push({ kind: "backwards", row, explains: gap });

  const typed: Clue[] = [];
  for (const row of newest) {
    const now = movedOn(row, account);
    const side = Math.sign(now);
    for (const slip of slipsOf(row.amount)) {
      // What this account would hold with the other figure, less what it holds with this one, closes the gap.
      if (side * (row.amount - slip.amount) !== gap) continue;
      typed.push({ kind: "mistyped", row, amount: slip.amount, how: slip.how, explains: gap });
      break;
    }
    if (typed.length === 24) break;
  }
  out.push(...typed);
  return out;
}

/** What an entry is, to tell a bill from a fare: its kind, or the way the money went. */
const sortOf = (t: Transaction): string => (t.type === "Transfer" ? `${t.fromWallet} to ${t.toWallet}` : t.item);

/**
 * What usually moves on this account for exactly the difference.
 *
 * A bill paid in two of the last three months with none this month comes
 * first, then what is taken at one price at least four times in 45 days. The
 * price has to be the difference to the centavo: near it is not a lead.
 */
function usuals(rows: readonly Transaction[], account: string, gap: Centavos, asOf: IsoDate): Clue[] {
  const same = rows.filter((t) => t.type !== "Debt" && !t.partOf && sortOf(t).trim() !== "" && !isEstimate(t) && movedOn(t, account) === -gap);
  const groups = new Map<string, Transaction[]>();
  for (const t of same) groups.set(sortOf(t), [...(groups.get(sortOf(t)) ?? []), t]);
  const month = asOf.slice(0, 7);
  const before = [1, 2, 3].map((n) => addMonths(`${month}-01`, -n).slice(0, 7));
  const newestOf = (list: readonly Transaction[]): Transaction => [...list].sort((a, b) => b.date.localeCompare(a.date) || b.recordNumber - a.recordNumber)[0]!;
  const out: Clue[] = [];
  for (const list of groups.values()) {
    // Any entry of its kind this month, at any price, means this month's is in.
    const kind = sortOf(list[0]!);
    if (rows.some((t) => t.date.startsWith(month) && sortOf(t) === kind)) continue;
    const times = before.filter((m) => list.filter((t) => t.date.startsWith(m)).length === 1).length;
    if (times >= 2) out.push({ kind: "usual", row: newestOf(list), every: "month", times, explains: gap });
  }
  const often = [...groups.values()]
    .map((list) => list.filter((t) => daysBetween(t.date, asOf) <= 45))
    .filter((list) => list.length >= 4)
    .sort((a, b) => b.length - a.length)[0];
  if (often) out.push({ kind: "usual", row: newestOf(often), every: "often", times: often.length, explains: gap });
  return out.slice(0, 2);
}

/**
 * The lines, two to four of them, that add up to `value`, preferring the set
 * with the most lines nothing else matched, then the smallest.
 */
function bestParts<T>(items: readonly T[], value: Centavos, amountOf: (item: T) => Centavos, free: (item: T) => boolean): T[] | null {
  let best: { set: T[]; free: number } | null = null;
  const consider = (set: T[]): void => {
    if (set.reduce((sum, item) => sum + amountOf(item), 0) !== value) return;
    const n = set.filter(free).length;
    if (!best || n > best.free || (n === best.free && set.length < best.set.length)) best = { set, free: n };
  };
  const n = items.length;
  for (let a = 0; a < n; a += 1)
    for (let b = a + 1; b < n; b += 1) {
      consider([items[a]!, items[b]!]);
      for (let c = b + 1; c < n; c += 1) {
        consider([items[a]!, items[b]!, items[c]!]);
        for (let d = c + 1; d < n; d += 1) consider([items[a]!, items[b]!, items[c]!, items[d]!]);
      }
    }
  return best === null ? null : (best as { set: T[] }).set;
}

// ── In words ───────────────────────────────────────────────────────────────

const row = (t: Transaction): string =>
  `#${String(t.recordNumber).padStart(4, "0")} ${t.item || t.description || t.type} on ${formatMedium(t.date)}`;

/** One of several, each a part of the difference and none of it the whole. */
function partWords(clue: Clue): string {
  if (clue.kind === "mistyped") return `${row(clue.row)} is ${formatMoney(clue.row.amount)}, and ${formatMoney(clue.amount)} is ${SLIP_WORDS[clue.how]}.`;
  if (clue.kind === "fee-missing") return `${row(clue.rows[0]!)} has no fee, and that way usually costs ${formatMoney(clue.fee)}.`;
  return clueWords(clue).replace(/that is the (?:whole )?difference/gi, "that is part of it");
}

/** One clue, said the way the owner would say it. */
export function clueWords(clue: Clue): string {
  const said = clueSaid(clue);
  return clue.because ? `${said} ${clue.because}` : said;
}

function clueSaid(clue: Clue): string {
  switch (clue.kind) {
    case "missing":
      return clue.line.amount < 0
        ? `${formatMoney(-clue.line.amount)} went out on ${formatMedium(clue.line.date)} (${clue.line.description || "no description"}) and is not in the ledger.`
        : `${formatMoney(clue.line.amount)} came in on ${formatMedium(clue.line.date)} (${clue.line.description || "no description"}) and is not in the ledger. If it was money for someone else, record it as received for them.`;
    case "not-on-statement":
      return `${row(clue.row)} is in the ledger as ${formatMoney(Math.abs(clue.explains))} ${
        clue.explains > 0 ? "in" : "out"
      }, and the statement does not show it. It may be on another account, or it never happened.`;
    case "amount-differs":
      return `${row(clue.row)} is recorded as ${formatMoney(Math.abs(clue.explains + clue.line.amount))} and the statement says ${formatMoney(
        Math.abs(clue.line.amount),
      )}.`;
    case "duplicate":
      if (clue.loose) {
        return `${row(clue.row)} and ${row(clue.twin)} are both ${formatMoney(clue.row.total)}, ${clue.row.date === clue.twin.date ? "on one day" : "a day apart"}. If they are one payment entered twice, that is the whole difference.`;
      }
      return `${row(clue.row)} looks like ${row(clue.twin)} entered a second time, ${formatMoney(Math.abs(clue.explains))}.`;
    case "inside":
      return `${row(clue.row)}, ${formatMoney(Math.abs(clue.explains))}, is already part of ${row(clue.whole)}, ${formatMoney(
        clue.whole.total,
      )}, which the statement lists in parts: it was entered a second time.`;
    case "together":
      return `${clue.rows.length === 1 ? "One entry adds" : `${clue.rows.length} entries add`} up to exactly ${formatMoney(
        Math.abs(clue.explains),
      )}: ${clue.rows.map(row).join("; ")}. If ${clue.rows.length === 1 ? "it was" : "they were"} never on this account, that is the difference: ${clue.rows.length === 1 ? "Edit it to the right account, or move it to the bin if it never happened." : "Edit each to the right account."}`;
    case "cash":
      return `Cash has no statement. At your recent rate of ${formatMoney(clue.perDay)} a day, ${formatMoney(clue.explains)} is about ${clue.days} ${
        clue.days === 1 ? "day" : "days"
      } of spending that was not written down.`;
    case "wrong-account":
      return `${row(clue.row)} is filed on ${clue.other}, for exactly ${formatMoney(Math.abs(clue.explains))}. If it really ${
        clue.explains > 0 ? "came out of" : "went into"
      } this account, that is the difference.`;
    case "half":
      return clue.explains < 0
        ? `${row(clue.row)} took ${formatMoney(clue.row.amount)} out of ${clue.other} with no account it went to. If it came into this one, that is the whole difference.`
        : `${row(clue.row)} brought ${formatMoney(clue.row.amount)} into ${clue.other} as income. If it came from this account, it was a transfer, and that is the whole difference.`;
    case "several":
      return `${clue.parts.length === 2 ? "Two things" : "Three things"} that are odd already make exactly ${formatMoney(Math.abs(clue.explains))} between them. ${clue.parts.map((part, i) => `${i + 1}) ${partWords(part)}`).join(" ")}`;
    case "mistyped":
      if (clue.how === "fee-in") {
        return `${row(clue.row)} is ${formatMoney(clue.row.amount)} and a ${formatMoney(clue.row.fee)} fee. If ${formatMoney(clue.amount)} was moved and the fee was typed into the amount as well, that is the whole difference.`;
      }
      return `${row(clue.row)} is ${formatMoney(clue.row.amount)}. If it was ${formatMoney(clue.amount)}, ${
        SLIP_WORDS[clue.how]
      }, that is the whole difference.`;
    case "backwards":
      return clue.row.type === "Transfer"
        ? `${row(clue.row)} moved ${formatMoney(clue.row.amount)} from ${clue.row.fromWallet} to ${clue.row.toWallet}. If it went the other way, that is the whole difference.`
        : `${row(clue.row)}, ${formatMoney(clue.row.amount)}, is saved as money ${clue.explains > 0 ? "in" : "out"}. If it really ${clue.explains > 0 ? "went out" : "came in"}, ${clue.line ? `it counts twice: ${formatMoney(Math.abs(clue.explains))}` : "that is the whole difference: it counts twice"}.`;
    case "fee-missing": {
      const n = clue.rows.length;
      const to = clue.rows[0]!.toWallet || "someone else";
      if (clue.line) return `${row(clue.rows[0]!)} is saved with no fee, and the history shows ${formatMoney(clue.fee)} charged on ${formatMedium(clue.line.date)}.`;
      if (clue.oneOf) {
        return `A transfer to ${to} usually costs ${formatMoney(clue.fee)}, and ${clue.oneOf} have no fee. One that did cost it is the whole difference: ${clue.rows.map((t) => `${row(t)}, ${formatMoney(t.amount)}`).join("; ")}${clue.oneOf > n ? `, and ${clue.oneOf - n} older` : ""}.`;
      }
      return `${n === 1 ? `${row(clue.rows[0]!)} has` : `${n} transfers to ${to} have`} no fee, and ${n === 1 ? `a transfer to ${to}` : "each"} usually costs ${formatMoney(clue.fee)}. ${
        n === 1 ? "That fee is" : "Those fees are"
      } the whole difference.`;
    }
    case "usual": {
      const t = clue.row;
      const sum = formatMoney(Math.abs(clue.explains));
      const last = `the last one is #${String(t.recordNumber).padStart(4, "0")} on ${formatMedium(t.date)}`;
      const what = t.type === "Transfer" ? `what moves from ${t.fromWallet} to ${t.toWallet}` : `what ${t.item} ${t.type === "Revenue" ? "brings in" : "costs"}`;
      return clue.every === "month"
        ? `${sum} is ${what} every month, and this month has none: ${last}. If it already happened, add it.`
        : `${sum} is ${what} most times: ${clue.times} times in the last 45 days, and ${last}. One may not have been written down.`;
    }
    case "estimate": {
      const was = clue.row.total;
      const over = Math.abs(clue.explains);
      return `${row(clue.row)}, ${formatMoney(was)}, was an estimate of spending not written down. If ${formatMoney(over)} of it was never spent, ${
        was === over ? "it can go" : `lowering it to ${formatMoney(was - over)}`
      } settles the difference.`;
    }
    case "fee-inside": {
      const n = clue.rows.length;
      return `${n === 1 ? "One withdrawal was" : `${n} withdrawals were`} saved with the machine's fee inside the figure, so ${formatMoney(clue.explains)} of fees went into this account as if it were cash: ${clue.rows
        .map((t) => `${row(t)}, ${formatMoney(t.amount)}`)
        .join("; ")}. A machine gives whole hundreds. Edit ${n === 1 ? "it" : "each"}: the cash in Amount and the rest in Fee.`;
    }
    case "ahead": {
      const n = clue.rows.length;
      const shown = clue.rows.slice(0, 3).map(row).join("; ");
      return `${n === 1 ? "One entry is" : `${n} entries are`} dated after today and counted already, ${formatMoney(Math.abs(clue.explains))} ${
        clue.explains < 0 ? "out" : "in"
      }: ${shown}${n > 3 ? `, and ${n - 3} more` : ""}. If ${n === 1 ? "it has" : "they have"} not happened yet, that is the difference; if ${n === 1 ? "it has, edit its date" : "they have, edit their dates"}.`;
    }
    case "unrecorded":
      if (clue.direction === "in" && clue.cash) {
        return `${formatMoney(Math.abs(clue.explains))} more cash than recorded: cash someone gave you or paid back, change you were handed, or a cash spending entered that did not happen or was paid another way. Add it as what it was, or edit that spending.`;
      }
      return clue.direction === "in"
        ? `${formatMoney(Math.abs(clue.explains))} came in that the ledger does not have: bank interest, a refund or cashback, or someone sending or paying you back. Add it as what it was.`
        : `${formatMoney(Math.abs(clue.explains))} went out that the ledger does not have: a fee, a purchase or a transfer not written down. Add it as what it was.`;
  }
}

/** The whole answer, as a headline and a list. */
export function investigationWords(result: Investigation): {
  readonly headline: string;
  readonly lines: readonly string[];
  /** The sentence about what is still unaccounted for, when something is. */
  readonly rest: string | null;
  /** What was searched, when the owner gave the day it last matched. */
  readonly since: string | null;
} {
  const { account, recorded, actual, gap, found, possible, aside, against = [], explained, unexplained, overshoot, covered, since, movedSince } = result;
  if (gap === 0) {
    return {
      headline: `${account} matches: the ledger and the account both hold ${formatMoney(actual)}.`,
      lines: found.length > 0 ? found.map(clueWords) : [],
      rest: null,
      since: null,
    };
  }

  const headline = `The ledger says ${account} holds ${formatMoney(recorded)} and it really holds ${formatMoney(actual)}: ${formatMoney(
    Math.abs(gap),
  )} ${gap > 0 ? "more is recorded than is there" : "more is there than is recorded"}.`;

  const lines: string[] = [];
  let rest: string | null = null;
  let searched: string | null = null;
  if (since && movedSince) {
    searched =
      movedSince.count === 0
        ? `Nothing is recorded on ${account} since ${formatMedium(since)}, when it last matched, so the whole difference arrived or left since then without being written down.`
        : `Since ${formatMedium(since)}, when it last matched, ${movedSince.count} ${movedSince.count === 1 ? "movement is" : "movements are"} recorded on ${account}: ${formatMoney(movedSince.into)} in and ${formatMoney(movedSince.outOf)} out. Only those were searched.`;
    lines.push(searched);
  }
  if (found.length > 0) {
    lines.push(
      overshoot
        ? `${found.length} ${found.length === 1 ? "row is" : "rows are"} worth looking at, ${formatMoney(Math.abs(explained))} between them, which is more than the difference. Put right the ones that are wrong and the difference is worked out again:`
        : unexplained === 0
          ? `Found all ${formatMoney(Math.abs(gap))}, in ${found.length} ${found.length === 1 ? "place" : "places"}:`
          : !covered && found.length === 1
            ? `${formatMoney(Math.abs(explained))} of it could be one entry saved twice:`
            : `Found ${formatMoney(Math.abs(explained))} of it, in ${found.length} ${found.length === 1 ? "place" : "places"}:`,
    );
    /*
     * The same line read twice, same day, amount and words, is said once
     * with how many times: a stitched screenshot repeats its rows, and on
     * 17 October 2026 "₱0.23 came in on October 15" was listed twice, word
     * for word, and added twice.
     */
    const lineKey = (c: Clue): string | null => (c.kind === "missing" ? `${c.line.date}|${c.line.amount}|${c.line.description.trim().toLowerCase()}` : null);
    const times = new Map<string, number>();
    for (const c of found) {
      const k = lineKey(c);
      if (k) times.set(k, (times.get(k) ?? 0) + 1);
    }
    const said = new Set<string>();
    for (const c of found) {
      const k = lineKey(c);
      if (k && said.has(k)) continue;
      if (k) said.add(k);
      const n = k ? (times.get(k) ?? 1) : 1;
      lines.push(n > 1 ? `${clueWords(c)} It is listed ${n === 2 ? "twice" : `${n} times`} in what you sent: if the picture shows the same line again, add it once.` : clueWords(c));
    }
  }
  if (aside.length > 0) {
    lines.push(
      `Also in the ledger and not in what you sent, though the difference does not need ${aside.length === 1 ? "it" : "them"}, so ${aside.length === 1 ? "it is" : "they are"} most likely past the edge of the picture:`,
    );
    lines.push(...aside.map((c) => ("row" in c ? `${row(c.row)}, ${formatMoney(Math.abs(c.explains))} ${c.explains > 0 ? "in" : "out"}.` : clueWords(c))));
  }
  const separately: string[] = [];
  for (const c of against) {
    if (c.kind !== "duplicate") continue;
    if (Math.sign(c.explains) === Math.sign(gap)) {
      separately.push(
        `Separately, ${row(c.row)} looks like ${row(c.twin)} (${formatMoney(Math.abs(c.explains))} ${c.explains > 0 ? "in" : "out"}), and the difference does not need it. If it is a copy, bin it; if both are real, leave them.`,
      );
      continue;
    }
    // 19 October 2026: a doubled ₱0.23 income was blamed for the ledger being ₱1.23 short.
    separately.push(
      `Separately, ${row(c.row)} looks like ${row(c.twin)} entered a second time (${formatMoney(Math.abs(c.explains))} ${c.explains > 0 ? "in" : "out"}). That makes the ledger ${c.explains > 0 ? "too high" : "too low"}, not ${gap > 0 ? "too high" : "too low"}, so it is not the difference: if it is a copy, bin it, and the difference becomes ${formatMoney(Math.abs(gap) + Math.abs(c.explains))}.`,
    );
  }
  if (unexplained !== 0 && !overshoot) {
    if (possible.length > 0) {
      const several = possible.filter((c) => c.kind !== "unrecorded" && c.kind !== "cash").length > 1;
      rest = `${found.length > 0 ? "The other" : "The whole"} ${formatMoney(Math.abs(unexplained))} could be${several ? ", the likeliest first" : ""}:`;
      lines.push(rest);
      lines.push(...possible.map(clueWords));
    } else {
      rest = covered
        ? `${formatMoney(Math.abs(unexplained))} is from before ${formatMedium(covered.from)}. Send an older part of the history to find it.`
        : `${formatMoney(Math.abs(unexplained))} has no match in the ledger alone. Send the account's transaction history, as screenshots or pasted lines, and each movement is checked against the ledger.`;
      lines.push(rest);
    }
  }
  // After what the difference could be, which is what was asked.
  lines.push(...separately);
  return { headline, lines, rest, since: searched };
}

// ── Putting it right ───────────────────────────────────────────────────────

/**
 * The ways to record money nobody wrote down, each as an entry to check.
 *
 * More money than recorded is interest, income, or a loan coming back; less
 * is spending. The owner picks which it was, since the balance alone cannot
 * say.
 */
export function choicesForClue(
  clue: Clue,
  account: string,
  asOf: IsoDate,
  interestItem = "",
): { readonly label: string; readonly draft: Draft }[] {
  if (clue.kind !== "unrecorded") {
    const draft = draftForClue(clue, account, asOf, interestItem);
    return draft ? [{ label: "Add it", draft }] : [];
  }
  const amount = Math.abs(clue.explains);
  if (clue.direction === "out") {
    return [
      {
        label: "Add as spending",
        draft: { ...emptyDraft(asOf), flow: "Spending", category: "Spending", fromWallet: account, amount, description: "Spent, not written down at the time", status: "Paid" },
      },
    ];
  }
  const income = (item: string, description: string): Draft => ({
    ...emptyDraft(asOf),
    flow: "Revenue",
    category: "Revenue",
    toWallet: account,
    item,
    amount,
    description,
    status: "Received",
  });
  return [
    // Cash earns no interest: there is no bank to pay it.
    ...(interestItem && !clue.cash ? [{ label: "Add as interest", draft: income(interestItem, "Interest earned") }] : []),
    { label: "Add as income", draft: income("", clue.cash ? "Cash received, not written down at the time" : "Came in, not written down at the time") },
    {
      label: "Someone paid me back",
      draft: { ...emptyDraft(asOf), flow: "Debt", debtEffect: "collect", toWallet: account, amount },
    },
  ];
}

/**
 * The edit a finding points at, as the row before and after, for a card the
 * owner presses: the statement's own figure on a row saved at another one,
 * a machine's fee taken out of a withdrawal's amount, an estimate lowered by
 * what was never spent, or a row moved onto this account. Null for a finding
 * with no single edit (a copy is binned, not edited) or when the edit cannot
 * be worked out to the centavo.
 *
 * The owner, 9 November 2026: "find the difference sometimes its bad at
 * helping fix it". Each of these was "Check it" beside the row, and the
 * figure had to be worked out and typed by hand.
 */
export interface ClueFix {
  readonly before: Transaction;
  readonly after: Transaction;
  readonly why: string;
  /** What the button that opens it filled in says. */
  readonly label: string;
}

export function fixForClue(clue: Clue, account: string): ClueFix | null {
  const edited = (t: Transaction, change: Partial<Transaction>): Transaction => {
    const next = { ...t, ...change };
    return { ...next, total: next.amount + next.fee };
  };
  if (clue.kind === "amount-differs") {
    const t = clue.row;
    if (t.type === "Spending" && t.fromWallet === account && clue.line.amount < 0) {
      const amount = -clue.line.amount - t.fee;
      return amount > 0 ? { before: t, after: edited(t, { amount }), why: `The history shows ${formatMoney(-clue.line.amount)} out on ${formatMedium(clue.line.date)}.`, label: `Change it to ${formatMoney(amount)}` } : null;
    }
    if (t.type === "Revenue" && t.toWallet === account && clue.line.amount > 0 && t.fee === 0) {
      return { before: t, after: edited(t, { amount: clue.line.amount }), why: `The history shows ${formatMoney(clue.line.amount)} in on ${formatMedium(clue.line.date)}.`, label: `Change it to ${formatMoney(clue.line.amount)}` };
    }
    return null;
  }
  if (clue.kind === "estimate") {
    const t = clue.row;
    const amount = t.amount - Math.abs(clue.explains);
    return t.type === "Spending" && amount > 0 ? { before: t, after: edited(t, { amount }), why: `An estimate: ${formatMoney(Math.abs(clue.explains))} of it was never spent.`, label: `Lower it to ${formatMoney(amount)}` } : null;
  }
  if (clue.kind === "mistyped") {
    const t = clue.row;
    return { before: t, after: edited(t, { amount: clue.amount }), why: clue.because ?? `${clue.how === "words" || clue.how === "price" || clue.how === "seen" ? `${formatMoney(clue.amount)} is` : "Typed"} ${SLIP_WORDS[clue.how].replace("typed ", "")}.`, label: `Change it to ${formatMoney(clue.amount)}` };
  }
  // A transfer turned round is one edit. Income that was spending needs its category too, which only the form can ask.
  if (clue.kind === "backwards" && clue.row.type === "Transfer" && clue.row.fee === 0 && clue.row.fromWallet && clue.row.toWallet) {
    const t = clue.row;
    return { before: t, after: edited(t, { fromWallet: t.toWallet, toWallet: t.fromWallet }), why: `It went from ${t.toWallet} to ${t.fromWallet}.`, label: "Turn it round" };
  }
  // Both sides of a move, in one edit. Income that was a move needs more changed than that: the form asks.
  if (clue.kind === "half" && clue.row.type === "Transfer" && clue.row.fromWallet !== account) {
    const t = clue.row;
    return { before: t, after: edited(t, { toWallet: account }), why: `It left ${clue.other} with no account it went to.`, label: `Set To as ${account}` };
  }
  if (clue.kind === "fee-missing" && clue.rows.length === 1) {
    const t = clue.rows[0]!;
    return { before: t, after: edited(t, { fee: clue.fee }), why: clue.line ? `The history shows ${formatMoney(clue.fee)} charged on ${formatMedium(clue.line.date)}.` : `A transfer to ${t.toWallet || "someone else"} usually costs ${formatMoney(clue.fee)}.`, label: `Add the ${formatMoney(clue.fee)} fee` };
  }
  if (clue.kind === "wrong-account") {
    const t = clue.row;
    const change: Partial<Transaction> = t.fromWallet === clue.other ? { fromWallet: account } : t.toWallet === clue.other ? { toWallet: account } : {};
    if (Object.keys(change).length === 0) return null;
    // Moving it here must not make it a transfer from an account into itself.
    const after = edited(t, change);
    if (after.fromWallet && after.fromWallet === after.toWallet) return null;
    return { before: t, after, why: `Filed on ${clue.other}: if it was ${account}, this moves it.`, label: `Move it to ${account}` };
  }
  return null;
}

/**
 * An entry saved the wrong way round, with its direction turned and its
 * category left to pick: only the form can ask that, so this is what the form
 * opens with, never a card to press.
 */
export function turnedRound(clue: Clue, account: string): ClueFix | null {
  if (clue.kind !== "backwards" || clue.row.type === "Transfer") return null;
  const t = clue.row;
  const wasIn = t.type === "Revenue";
  const after: Transaction = wasIn
    ? { ...t, type: "Spending", category: "Spending", item: "", fromWallet: account, toWallet: "", status: "Paid" }
    : { ...t, type: "Revenue", category: "Revenue", item: "", fromWallet: "", toWallet: account, status: "Received" };
  return { before: t, after, why: `It ${wasIn ? "went out" : "came in"}.`, label: `Make it money ${wasIn ? "out" : "in"}` };
}

/** The withdrawals a fee-inside finding names, each with the cash in Amount and the machine's fee in Fee. */
export function feeFixes(clue: Clue, account: string): { readonly before: Transaction; readonly after: Transaction }[] {
  if (clue.kind !== "fee-inside") return [];
  return clue.rows.flatMap((t) => {
    const split = feeInside(t, account);
    return split && split.fee > 0 ? [{ before: t, after: { ...t, amount: split.cash, fee: split.fee, total: split.cash + split.fee } }] : [];
  });
}

/** The entry a finding would add, for the Add form or a card to check before it is saved. */
export function draftForClue(clue: Clue, account: string, asOf: IsoDate, interestItem = ""): Draft | null {
  if (clue.kind === "unrecorded") {
    const choices = choicesForClue(clue, account, asOf, interestItem);
    // Small sums arriving on their own are nearly always interest; anything larger is left for the owner to name.
    const pick = clue.direction === "in" && interestItem && Math.abs(clue.explains) <= 10000 ? choices[0] : choices.find((c) => c.label !== "Add as interest");
    return pick?.draft ?? null;
  }
  if (clue.kind === "missing") {
    const out = clue.line.amount < 0;
    return {
      ...emptyDraft(clue.line.date),
      flow: out ? "Spending" : "Revenue",
      category: out ? "Spending" : "Revenue",
      fromWallet: out ? account : "",
      toWallet: out ? "" : account,
      amount: Math.abs(clue.line.amount),
      description: clue.line.description,
      status: out ? "Paid" : "Received",
    };
  }
  if (clue.kind === "usual") {
    // The same thing again, today: a new entry, never the old one under its own number.
    const { id: _id, coversTo: _covers, ...again } = transactionToDraft(clue.row);
    return { ...again, date: asOf, notes: "" };
  }
  if (clue.kind === "cash") {
    return {
      ...emptyDraft(asOf),
      flow: "Spending",
      category: "Spending",
      fromWallet: account,
      amount: clue.explains,
      description: "Cash spending not written down at the time",
      status: "Paid",
    };
  }
  return null;
}

/**
 * Rows read off a screenshot, as lines of that account's history.
 *
 * Each row is built the way it would be saved, then measured on the account
 * the way the balance is, so a transfer with a fee reads as the whole amount
 * leaving, and a charge added to a credit line moves no wallet at all.
 */
export function linesFromDrafts(drafts: readonly Draft[], account: string): StatementLine[] {
  const out: StatementLine[] = [];
  for (const draft of drafts) {
    if (draft.amount === null) continue;
    const rows = draftToTransactions(draft, 0, "statement-line");
    const amount = rows.reduce((sum, t) => sum + movedOn(t, account), 0);
    if (amount !== 0) {
      out.push({ date: draft.date, amount, description: draft.description || draft.item || draft.flow });
    }
  }
  return out;
}

// ── Reading pasted history ─────────────────────────────────────────────────

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/**
 * Lines of history as they are copied out of a banking app or typed:
 *
 *   2026-09-03  Cinema  -5,000.00
 *   Sep 3 Cinema 5000 out
 *   09/05/2026 Received from client +12,500
 *
 * A figure with no sign, and no word saying which way it went, is read as
 * money out, which is what most history lists hold. Lines with no figure or
 * no date are skipped rather than guessed.
 */
/** Whether a date is a day that exists: 31 September is not. */
function isRealDate(date: IsoDate): boolean {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  if (!y || !m || !d || m < 1 || m > 12 || d < 1) return false;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return d <= last;
}

export function readHistory(text: string, year: number): StatementLine[] {
  const out: StatementLine[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const lineText = raw.trim();
    if (!lineText) continue;

    let date: IsoDate | null = null;
    let rest = lineText;
    const iso = /\b(20\d{2})-(\d{2})-(\d{2})\b/.exec(rest);
    const slashed = /\b(\d{1,2})\/(\d{1,2})\/(20\d{2})\b/.exec(rest);
    const named = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:,?\s+(20\d{2}))?\b/i.exec(rest);
    if (iso) {
      date = `${iso[1]}-${iso[2]}-${iso[3]}`;
      rest = rest.replace(iso[0], " ");
    } else if (slashed) {
      date = `${slashed[3]}-${slashed[1]!.padStart(2, "0")}-${slashed[2]!.padStart(2, "0")}`;
      rest = rest.replace(slashed[0], " ");
    } else if (named) {
      const month = MONTHS.indexOf(named[1]!.slice(0, 3).toLowerCase()) + 1;
      date = `${named[3] ?? year}-${String(month).padStart(2, "0")}-${named[2]!.padStart(2, "0")}`;
      rest = rest.replace(named[0], " ");
    }
    /*
     * A day that does not exist is a line that was misread.
     *
     * "Sep 31" and "02/30/2026" both parsed, and the date went on to be
     * compared and subtracted: JavaScript reads 2026-09-31 as 1 October, so
     * the line quietly moved a day and could match the wrong entry. A
     * statement line whose date cannot be real is not evidence.
     */
    if (!date || !isRealDate(date)) continue;

    const figures = [...rest.matchAll(/([+-]|−)?\s*(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/gi)];
    const last = figures.at(-1);
    if (!last?.[2]) continue;
    const [pesos, cents = ""] = last[2].replace(/,/g, "").split(".");
    const centavos = Number(pesos) * 100 + Number((cents + "00").slice(0, 2));
    if (!Number.isFinite(centavos) || centavos === 0) continue;

    const description = rest.replace(last[0], " ").replace(/\s+/g, " ").trim();
    const incoming =
      last[1] === "+" || (!last[1] && /\b(received|receive|cash in|cash-in|deposit|deposited|credited|refund|refunded|salary|income|incoming)\b/i.test(description));
    out.push({ date, amount: incoming ? centavos : -centavos, description });
  }
  return out;
}

/**
 * The finding, written out for the model.
 *
 * ── Why the assistant is asked at all ──────────────────────────────────────
 *
 * The arithmetic here is exact and the model would only make it worse, so it
 * is never asked to work anything out. What it is good at is the part this
 * module cannot do: saying which of five candidate rows is the likely one
 * given what the owner actually does, and what to check first when nothing
 * matched. So it is given the finished result and asked to read it, never to
 * compute it.
 *
 * Figures and item names only. Descriptions and notes are the free text in
 * the ledger and they stay on the device, the same boundary `describe.ts` and
 * `categorise.ts` keep.
 */
export function investigationForModel(result: Investigation): string {
  const { headline, lines, rest } = investigationWords(result);
  const clue = (c: Clue): string => {
    const row = "row" in c ? c.row : undefined;
    const named = row ? `${row.item || row.category || row.type} on ${row.date}` : "";
    return `${clueWords(c)}${named ? ` (${named})` : ""}`;
  };

  return [
    `Account: ${result.account}.`,
    `The ledger says ${formatMoney(result.recorded)}; it really holds ${formatMoney(result.actual)}.`,
    `Difference: ${formatMoney(result.gap)}.`,
    headline,
    result.found.length > 0 ? `Rows it matched: ${result.found.map(clue).join("; ")}.` : "It matched no rows.",
    result.possible.length > 0 ? `Possibilities it offered: ${result.possible.map(clueWords).join("; ")}.` : "",
    (result.against ?? []).length > 0 ? `Not the difference, they pull the other way: ${(result.against ?? []).map(clue).join("; ")}. Never name these as the cause.` : "",
    result.overshoot ? "What it matched comes to more than the difference, so some of it is wrong." : "",
    rest ?? "",
    ...lines.slice(0, 2),
  ]
    .filter((line) => line.trim() !== "")
    .join(String.fromCharCode(10));
}
