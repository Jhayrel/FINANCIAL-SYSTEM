/**
 * Money that comes round: the same source, about the same amount, about the
 * same day, three months running.
 *
 * 23 December 2026: the same pay had come in three months running, in the
 * first days of each, just before the bills fall due. Asked whether to treat
 * a visitor, the assistant only repeated that safe to spend is PHP 0.00,
 * because next month's bills are kept back in case nothing comes in, and
 * never said when money usually does.
 *
 * It is never counted: safe to spend and every balance hold only what is in
 * the wallets. It says when money usually comes, so a decision can be about
 * the days until then.
 */
import { addDays, daysBetween, daysInMonth } from "./dates";
import type { Centavos } from "./money";
import type { IsoDate, Transaction } from "./types";

export interface RegularPay {
  /** The source, as the ledger names it. */
  readonly item: string;
  /** What came last. */
  readonly amount: Centavos;
  /** The three days it came, oldest first. */
  readonly dates: readonly IsoDate[];
  /** About when it comes next; today when its usual day has just passed. */
  readonly next: IsoDate;
  /** Its usual day has passed and it is not in yet. */
  readonly late: boolean;
}

/** Smaller sums come and go; they are not what a month runs on. */
const LEAST: Centavos = 50_000;
/** How far from a month apart two of them may be, in days. */
const DRIFT = 6;
/** How long past its usual day it is still expected. */
const GRACE = 5;

const aMonthAfter = (d: IsoDate): IsoDate => {
  const y = Number(d.slice(0, 4));
  const m = Number(d.slice(5, 7));
  const [ny, nm] = m === 12 ? [y + 1, 1] : [y, m + 1];
  return `${ny}-${String(nm).padStart(2, "0")}-${String(Math.min(Number(d.slice(8, 10)), daysInMonth(ny!, nm!))).padStart(2, "0")}`;
};

export function regularPay(transactions: readonly Transaction[], asOf: IsoDate): RegularPay | null {
  const since = addDays(asOf, -110);
  const came = transactions
    .filter((t) => t.type === "Revenue" && t.category !== "Opening" && t.date >= since && t.date <= asOf && t.total >= LEAST && !/\binterest\b/i.test(t.item))
    .sort((a, b) => b.date.localeCompare(a.date));
  const near = (row: Transaction, of: Transaction): boolean =>
    row.item.trim().toLowerCase() === of.item.trim().toLowerCase() && Math.abs(row.total - of.total) * 100 <= of.total * 15;
  /** The one about a month before, the nearest to it. */
  const before = (of: Transaction): Transaction | null =>
    came
      .filter((t) => near(t, of) && Math.abs(daysBetween(t.date, of.date) - 30) <= DRIFT)
      .sort((a, b) => Math.abs(daysBetween(a.date, of.date) - 30) - Math.abs(daysBetween(b.date, of.date) - 30))[0] ?? null;

  let best: RegularPay | null = null;
  for (const last of came) {
    const usual = aMonthAfter(last.date);
    if (usual < addDays(asOf, -GRACE)) continue;
    const second = before(last);
    const first = second ? before(second) : null;
    if (!second || !first) continue;
    if (best && best.amount >= last.total) continue;
    best = { item: last.item.trim(), amount: last.total, dates: [first.date, second.date, last.date], next: usual < asOf ? asOf : usual, late: usual < asOf };
  }
  return best;
}
