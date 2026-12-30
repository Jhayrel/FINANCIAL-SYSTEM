/**
 * What a usual month brings in: one rule, for every screen and every answer.
 *
 * On 1 January 2027 (the owner's data, read ahead) the same words, "your
 * usual income", were four figures: the Budget screen took the middle of
 * three months, "your usual month brings about" the middle of three months
 * into the wallets, the chat's budgets the middle of six, and the ceiling on
 * a budget card the middle of six with an empty month counted as nothing.
 *
 * It is now the months the chat's budgets have read since 28 September 2026
 * (`budgetAdvice.ts`): the six before the one planned that have entries,
 * reaching back up to a year to find three, the running month only once
 * three quarters of it has passed. Three months let one good or bad one
 * decide the figure; six do not.
 */
import type { Centavos } from "./money";
import { daysInMonth } from "./dates";
import { incomeOf } from "./totals";
import type { IsoDate, Transaction } from "./types";

/** Months read, at most. */
const WINDOW = 6;
/** Months with entries needed before the figure means anything. */
export const ENOUGH = 3;
/** How far back to reach for them. */
const REACH = 12;

/** The middle value, the two middles averaged, in whole centavos. */
export function median(values: readonly Centavos[]): Centavos {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? (sorted[mid] ?? 0) : Math.round(((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2);
}

/** The months a usual month is read from, oldest first, as "2026-04". */
export function monthsRead(withEntries: ReadonlySet<string>, year: number, month: number, asOf: IsoDate): string[] {
  const read: string[] = [];
  const thisMonth = asOf.slice(0, 7);
  const thisMonthCounts = Number(asOf.slice(8, 10)) * 4 >= daysInMonth(Number(asOf.slice(0, 4)), Number(asOf.slice(5, 7))) * 3;
  for (let n = 1; n <= REACH && read.length < WINDOW; n += 1) {
    const index = year * 12 + (month - 1) - n;
    const k = `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
    // A month still to come has nothing to say about a normal one.
    if (k > thisMonth) continue;
    if (k === thisMonth && !thisMonthCounts) continue;
    if (withEntries.has(k)) read.push(k);
    if (n >= WINDOW && read.length >= ENOUGH) break;
  }
  return read.reverse();
}

/** What a usual month brings in, into every account or into the ones named. Null when no month before has entries. */
export function usualIncome(rows: readonly Transaction[], year: number, month: number, asOf: IsoDate, into?: readonly string[]): Centavos | null {
  const wallets = into ? new Set(into) : null;
  const by = new Map<string, Centavos>();
  for (const t of rows) {
    if ((t as Transaction & { deletedAt?: string }).deletedAt) continue;
    const k = t.date.slice(0, 7);
    by.set(k, (by.get(k) ?? 0) + (wallets === null || wallets.has(t.toWallet) ? incomeOf(t) : 0));
  }
  const read = monthsRead(new Set(by.keys()), year, month, asOf);
  return read.length === 0 ? null : median(read.map((k) => by.get(k) ?? 0));
}
