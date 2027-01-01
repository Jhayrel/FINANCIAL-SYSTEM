/**
 * The small words the weighed answers share (`weighedAsk.ts`,
 * `weighedSums.ts`, `whatIfSums.ts`, `lookBackAsk.ts`), so a sum, a day and
 * a list read the same in every one of them.
 */
import { billNamed } from "./billsAsk";
import { formatMedium, lastOfMonth, MONTH_NAMES } from "./dates";
import { positionsOf, type DebtPosition } from "./debt";
import type { Stretch } from "./figureAsk";
import { formatMoney, type Centavos } from "./money";
import type { IsoDate, Transaction } from "./types";
import type { WeighedFacts } from "./weighedAsk";

export const php = formatMoney;
export const MINUS = "\u2212";
export const signed = (c: Centavos): string => (c < 0 ? `${MINUS}${php(-c)}` : php(c));
export const list = (names: readonly string[]): string => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]!}`);
/** "January 15": the year is plain from the rest of the answer. */
export const day = (d: IsoDate): string => formatMedium(d).replace(/, \d{4}$/, "");
export const many = (n: number, one: string, more = `${one}s`): string => `${n} ${n === 1 ? one : more}`;
export const pct = (part: Centavos, whole: Centavos): number => (whole > 0 ? Math.round((part * 100) / whole) : 0);
export const sum = (rows: readonly { readonly amount: Centavos }[]): Centavos => rows.reduce((s, r) => s + r.amount, 0);
export const capital = (w: string): string => w.charAt(0).toUpperCase() + w.slice(1);
/** "in December 2026", "since your first entry", "on December 25, 2026". */
export const inWhen = (when: Stretch): string => (/^since\b/i.test(when.name) ? when.name : when.from === when.to ? `on ${when.name}` : /\bto\b/.test(when.name) ? `from ${when.name}` : `in ${when.name}`);
export const upTo = (when: Stretch, asOf: IsoDate): Stretch => (when.to > asOf ? { ...when, to: asOf } : when);
export const record = (t: Transaction): string => `#${String(t.recordNumber).padStart(4, "0")}`;
export const live = (rows: readonly Transaction[]): Transaction[] => rows.filter((t) => !(t as Transaction & { deletedAt?: string }).deletedAt);

/** What they owe to lenders, and never what they hold for someone. */
export const payables = (f: WeighedFacts): DebtPosition[] => positionsOf(f.debts, f.transactions, f.asOf).filter((p) => p.debt.kind === "payable" && p.debt.form !== "pass-through");
/** The one lender the words name, or null when they name none or two. */
export const debtNamed = (t: string, all: readonly DebtPosition[]): DebtPosition | null => {
  const low = t.toLowerCase();
  const named = all.filter((p) => low.includes(p.debt.name.trim().toLowerCase()));
  return named.length === 1 ? named[0]! : null;
};

export interface WholeMonth {
  readonly key: string;
  readonly from: IsoDate;
  readonly to: IsoDate;
}

/** Up to `most` whole months before the one `until` is in, newest first, none from before the first entry. */
export function monthsBefore(f: WeighedFacts, until: IsoDate, most: number): WholeMonth[] {
  const first = live(f.transactions).reduce((d, t) => (t.date < d ? t.date : d), f.asOf).slice(0, 7);
  const out: WholeMonth[] = [];
  let [y, m] = [Number(until.slice(0, 4)), Number(until.slice(5, 7))];
  for (let i = 0; i < most; i += 1) {
    [y, m] = m === 1 ? [y - 1, 12] : [y, m - 1];
    const key = `${y}-${String(m).padStart(2, "0")}`;
    if (key < first) break;
    out.push({ key, from: `${key}-01`, to: lastOfMonth(y, m) });
  }
  return out;
}
/** "July 2026 to December 2026", or the one month. */
export const monthsSaid = (months: readonly WholeMonth[]): string => {
  const name = (k: string): string => `${MONTH_NAMES[Number(k.slice(5, 7)) - 1] ?? ""} ${k.slice(0, 4)}`;
  const [newest, oldest] = [months[0], months[months.length - 1]];
  return !newest || !oldest ? "" : newest === oldest ? name(newest.key) : `${name(oldest.key)} to ${name(newest.key)}`;
};
/** The pieces of "disney and the wifi", each as one of `names`; null unless every piece is one and there are two or more. */
export function severalNamed(text: string, names: readonly string[]): string[] | null {
  const pieces = text.split(/\s*(?:,|&|\+|\band\b|\bplus\b|\bat\b)\s*/i).map((p) => p.replace(/\b(?:my|the|both|all|bills?|subscriptions?|payments?|today|now|tomorrow|for)\b/gi, " ").replace(/\s+/g, " ").trim()).filter(Boolean);
  if (pieces.length < 2) return null;
  const found = pieces.map((p) => names.find((n) => n.trim().toLowerCase() === p.toLowerCase()) ?? billNamed(p, names));
  return found.every((n): n is string => n !== null) && new Set(found).size === found.length ? (found as string[]) : null;
}

/** The question with the lender's name taken out, so "Bank Loan" is never read as borrowing. */
export const withoutName = (t: string, of: DebtPosition | null): string => (of ? t.replace(new RegExp(of.debt.name.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), " ") : t);
