/**
 * What an entry sits beside: the ones saved with it, the plan it paid, and
 * how it compares with your others of the same kind. For the sheet an entry
 * opens in. It reports and never judges: no figure here is called wrong.
 */

import { parentOf, partOf } from "./debt";
import { formatMoney } from "./money";
import type { Plan } from "./planner";
import { costOf, incomeOf } from "./totals";
import type { Transaction } from "./types";

/** The payment an interest row came with, the interest a payment has, the trip an entry was counted inside. */
export function savedWith(t: Transaction, transactions: readonly Transaction[]): readonly Transaction[] {
  const out = [parentOf(t, transactions), partOf(t, transactions), t.coveredBy ? transactions.find((x) => x.id === t.coveredBy) : undefined];
  return out.filter((x, i): x is Transaction => x !== undefined && x.id !== t.id && out.findIndex((y) => y?.id === x.id) === i);
}

/** The plan this entry was counted as paying, by its title. */
export const planPaidWith = (t: Transaction, plans: readonly Plan[]): Plan | undefined => plans.find((p) => p.entryIds.includes(t.id));

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/**
 * "One of 5 Food entries in August 2026, ₱1,200.00 in all. Before it, a Food
 * entry was usually about ₱300.00." The usual is the middle one of the ten
 * before it, and is said only with four or more to read: two are not a habit.
 */
export function besideOthers(t: Transaction, transactions: readonly Transaction[]): string {
  const item = t.item.trim();
  if (!item || (t.type !== "Spending" && t.type !== "Revenue") || t.category === "Opening") return "";
  const worth = t.type === "Revenue" ? incomeOf : costOf;
  const same = transactions.filter((x) => x.type === t.type && x.item.trim().toLowerCase() === item.toLowerCase());
  const month = t.date.slice(0, 7);
  const here = same.filter((x) => x.date.slice(0, 7) === month);
  const when = `${MONTHS[Number(month.slice(5, 7)) - 1] ?? ""} ${month.slice(0, 4)}`;
  const count =
    here.length > 1
      ? `One of ${here.length} ${item} entries in ${when}, ${formatMoney(here.reduce((s, x) => s + worth(x), 0))} in all.`
      : `The only ${item} entry in ${when}.`;
  const usual = usualBefore(same, t, worth);
  if (usual === null) return count;
  return `${count} The ones before it were usually about ${formatMoney(usual)}.`;
}

/** The middle one of the ten before it, or null with fewer than four: two are not a habit. */
function usualBefore(same: readonly Transaction[], at: Pick<Transaction, "date" | "recordNumber"> & { readonly id?: string }, worth: (t: Transaction) => number): number | null {
  const before = same
    .filter((x) => x.id !== at.id && (x.date < at.date || (x.date === at.date && x.recordNumber < at.recordNumber)))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.recordNumber - a.recordNumber))
    .slice(0, 10)
    .map(worth)
    .filter((v) => v > 0)
    .sort((a, b) => a - b);
  if (before.length < 4) return null;
  const mid = before.length >> 1;
  return before.length % 2 === 1 ? (before[mid] ?? 0) : Math.round(((before[mid - 1] ?? 0) + (before[mid] ?? 0)) / 2);
}

export interface Weighed {
  readonly item: string;
  readonly amount: number;
  readonly date: string;
  /** The saved entry it is, when it is one: it is never counted against itself. */
  readonly row?: Transaction | undefined;
}

/**
 * "Bought food 150, is that too much?": this amount beside what they usually
 * pay for the same kind, and what the month comes to with it. It says how it
 * compares and leaves "too much" to them, because only they know the reason.
 */
export function comparedWords(w: Weighed, transactions: readonly Transaction[]): string {
  const item = w.item.trim();
  const same = transactions.filter((x) => x.type === "Spending" && x.item.trim().toLowerCase() === item.toLowerCase());
  if (!item) return `${formatMoney(w.amount)} has no category yet, so there is nothing of its kind to compare it with. Pick one on the card and ask again.`;
  const at = { date: w.date, recordNumber: w.row?.recordNumber ?? Number.MAX_SAFE_INTEGER, ...(w.row ? { id: w.row.id } : {}) };
  const usual = usualBefore(same, at, costOf);
  const month = w.date.slice(0, 7);
  const when = `${MONTHS[Number(month.slice(5, 7)) - 1] ?? ""} ${month.slice(0, 4)}`;
  const others = same.filter((x) => x.date.slice(0, 7) === month && x.id !== w.row?.id);
  const soFar = others.reduce((s, x) => s + costOf(x), 0);
  const dearest = Math.max(0, ...same.filter((x) => x.id !== w.row?.id).map(costOf));
  const lead =
    usual === null
      ? `**There are too few ${item} entries to call an amount usual.** ${same.every((x) => x.id === w.row?.id) ? "This is the first one." : `The highest so far is ${formatMoney(dearest)}.`}`
      : w.amount > usual
        ? `**${formatMoney(w.amount)} is above your usual ${item}**, by ${formatMoney(w.amount - usual)}: the ones before it were about ${formatMoney(usual)}.${w.amount > dearest ? " It is the most you have paid for it." : ""}`
        : w.amount < usual
          ? `**${formatMoney(w.amount)} is below your usual ${item}**: the ones before it were about ${formatMoney(usual)}.`
          : `**${formatMoney(w.amount)} is what you usually pay for ${item}.**`;
  const total = `${w.row ? "With it" : "Once added"}, ${item} in ${when} ${w.row ? "comes" : "would come"} to ${formatMoney(soFar + w.amount)} over ${others.length + 1} ${others.length === 0 ? "entry" : "entries"}.`;
  return `${lead}\n\n${total}`;
}
