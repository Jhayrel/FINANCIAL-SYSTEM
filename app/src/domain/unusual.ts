/**
 * An amount far larger than anything of its kind before it.
 *
 * ── The figure this is for ────────────────────────────────────────────────
 *
 * On 2026-09-15 the Dashboard read September revenue of PHP 1,005,006.95 and
 * a net worth of PHP 937,921.32, against wallets that had held about
 * PHP 1,300 the month before. Nothing on any screen asked about it. Extra
 * zeros are not something the form can refuse, because a real windfall looks
 * exactly the same, but they are something it can ask about once, before the
 * row moves every total in the app.
 *
 * The test is deliberately blunt: five times the largest row of the same
 * kind, and at least PHP 10,000.00, with at least five rows of that kind to
 * judge by. A new ledger with three entries has nothing to compare against,
 * and a PHP 600 lunch after a PHP 100 one is not what this is about.
 */

import { addDays, daysBetween } from "./dates";
import type { Centavos } from "./money";
import type { IsoDate, Transaction } from "./types";

export const UNUSUAL_TIMES = 5;
/** PHP 10,000.00. Below this a slip costs less than the question would annoy. */
export const UNUSUAL_FLOOR: Centavos = 1_000_000;
const MIN_PEERS = 5;

type Kind = Pick<Transaction, "type" | "category" | "debtEffect">;

/** One key per kind: the type, and for a debt row its effect. Starting balances have none. */
export function kindKey(row: Kind): string | null {
  if (row.category === "Opening") return null;
  return row.type === "Debt" ? `Debt:${row.debtEffect ?? ""}` : row.type;
}

export interface Unusual {
  /** The largest row of the kind it is measured against. */
  readonly largest: Centavos;
  /** How many times larger, rounded down. */
  readonly times: number;
}

/** Whether `total` is unusual against these rows. Null when not, or with too little to go by. */
export function unusualAgainst(total: Centavos, peers: readonly Transaction[]): Unusual | null {
  if (total < UNUSUAL_FLOOR || peers.length < MIN_PEERS) return null;
  let largest = 0;
  for (const p of peers) if (p.total > largest) largest = p.total;
  if (largest <= 0 || total < largest * UNUSUAL_TIMES) return null;
  return { largest, times: Math.floor(total / largest) };
}

export interface UnusualRow extends Unusual {
  readonly row: Transaction;
}

/**
 * Rows from the last `days` that were unusual against every row of their
 * kind dated before them. Measured against what came before, so the row
 * cannot excuse itself, and a second large row after the first is not
 * flagged again.
 */
export function unusualRows(
  transactions: readonly Transaction[],
  asOf: IsoDate,
  days = 60,
): UnusualRow[] {
  const from = addDays(asOf, -days);
  const sorted = [...transactions].sort(
    (a, b) => a.date.localeCompare(b.date) || a.recordNumber - b.recordNumber,
  );
  const seen = new Map<string, { count: number; largest: Centavos }>();
  const out: UnusualRow[] = [];

  for (const t of sorted) {
    const key = kindKey(t);
    if (key === null) continue;
    const prior = seen.get(key) ?? { count: 0, largest: 0 };
    if (
      t.date > from &&
      t.date <= asOf &&
      prior.count >= MIN_PEERS &&
      prior.largest > 0 &&
      t.total >= UNUSUAL_FLOOR &&
      t.total >= prior.largest * UNUSUAL_TIMES
    ) {
      out.push({ row: t, largest: prior.largest, times: Math.floor(t.total / prior.largest) });
    }
    seen.set(key, { count: prior.count + 1, largest: Math.max(prior.largest, t.total) });
  }

  return out;
}

/** Entries of one kind to judge by, how much past its largest, and the least worth a line. */
const SLIP_PEERS = 8;
const SLIP_TIMES = 3;
/** A bill comes back at about the same amount, so fewer of them say more. */
const BILL_PEERS = 3;
const BILL_TIMES = 4;
const SLIP_FLOOR: Centavos = 50_000;

export interface KindSlip extends UnusualRow {
  /** The amount with one zero less, when that is an ordinary one for the kind. */
  readonly tenth: Centavos | null;
}

/**
 * Spending from the last `days` far past anything its own kind took before.
 *
 * `unusualRows` measures against all spending and starts at PHP 10,000.00, so
 * a PHP 247.00 meal saved as PHP 2,470.00 passed: a rent or a phone was
 * larger. Measured against its own kind it stands out. This is a line in the
 * alerts and never a question while saving, which keeps its higher floor.
 * Tried on a whole real ledger of 4,155 entries it spoke once.
 */
export function slipsInKind(transactions: readonly Transaction[], asOf: IsoDate, days = 60): KindSlip[] {
  const from = addDays(asOf, -days);
  const sorted = transactions
    .filter((t) => t.type === "Spending" && t.item.trim() !== "" && t.total > 0 && t.date <= asOf)
    .sort((a, b) => a.date.localeCompare(b.date) || a.recordNumber - b.recordNumber);
  const seen = new Map<string, Centavos[]>();
  const out: KindSlip[] = [];
  for (const t of sorted) {
    const key = t.item.trim().toLowerCase();
    const prior = seen.get(key) ?? [];
    const bill = t.category === "Bills" || t.category === "Subscriptions";
    const largest = Math.max(0, ...prior);
    if (t.date > from && t.total >= SLIP_FLOOR && prior.length >= (bill ? BILL_PEERS : SLIP_PEERS) && t.total >= largest * (bill ? BILL_TIMES : SLIP_TIMES)) {
      const low = Math.min(...prior);
      const tenth = t.total % 10 === 0 ? t.total / 10 : null;
      out.push({ row: t, largest, times: Math.floor(t.total / largest), tenth: tenth !== null && tenth >= low && tenth <= largest ? tenth : null });
    }
    seen.set(key, [...prior, t.total]);
  }
  return out;
}

/** Entries saved just before and just after, on each side. */
const NEIGHBOURS = 4;
/** Days from the entries saved beside it: most of a year, so a late entry is not one. */
const YEAR_OFF = 300;

export interface WrongYear {
  readonly row: Transaction;
  /** The middle date of the entries saved beside it. */
  readonly beside: IsoDate;
}

/**
 * An entry dated most of a year before the ones saved beside it: a year typed
 * wrong. It falls in a month that is over, where nobody looks. Only entries
 * saved in the last `days` are asked about.
 */
export function wrongYears(transactions: readonly Transaction[], asOf: IsoDate, days = 60): WrongYear[] {
  const from = addDays(asOf, -days);
  const rows = transactions.filter((t) => t.category !== "Opening" && t.recordNumber > 0).sort((a, b) => a.recordNumber - b.recordNumber);
  const out: WrongYear[] = [];
  rows.forEach((t, i) => {
    if (t.date >= from) return;
    const near = [...rows.slice(Math.max(0, i - NEIGHBOURS), i), ...rows.slice(i + 1, i + 1 + NEIGHBOURS)].map((x) => x.date).sort();
    const beside = near[Math.floor(near.length / 2)];
    if (near.length < NEIGHBOURS || !beside || beside < from || beside > asOf) return;
    if (daysBetween(t.date, beside) >= YEAR_OFF) out.push({ row: t, beside });
  });
  return out;
}
