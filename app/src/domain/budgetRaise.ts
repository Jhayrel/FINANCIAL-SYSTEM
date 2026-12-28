/**
 * A budget raised to make room, noticed and said, never refused.
 *
 * The owner, 21 December 2026: "the system ai etc should know if I am
 * cheating budget ... the budget is nearing like i change it just to so the
 * system can add new budget and it would break. But be careful because
 * sometimes i really need to adjust or decrease".
 *
 * Worked out from the month's own change history (`BudgetYear.revisions`),
 * which every save already keeps, so nothing new is stored. A raise counts
 * only when all of these hold:
 *
 * - It made a track bigger. Lowering a budget is never noticed.
 * - The track had a budget before. Setting one for the first time is setup.
 * - It was made on or after the month began, and before it was closed. A
 *   month set ahead is planning, and an edit to a closed month already
 *   carries its reason (`budgetLock.ts`).
 * - At that moment the track was at least 80% spent (`NEAR`). A raise made
 *   with room to spare is an adjustment.
 * - It still stands: a raise put back later is no raise.
 * - It goes higher than the track had been this month. Lowering by mistake
 *   and putting it back is no raise (the owner's 13 October 2026 budget: down
 *   and back up again within a minute).
 *
 * What it says is facts, not blame: when, from what, how much was spent, and
 * what the month is against the budget it had. Three cases are said gently,
 * because they are usually real adjustments: a raise that only brings the
 * track up to a usual month's spending, one moved from the other track with
 * the total unchanged, and one that keeps both budgets within what had come
 * in that month by then (the money was there). Tried on the owner's own
 * October and November 2026: three raises of the eight past a usual month
 * and past what had come in, five gentle, one put back.
 */

import { assessMonth } from "./budget";
import { addMonths, firstOfMonth, lastOfMonth, localDay, monthName } from "./dates";
import type { Centavos } from "./money";
import { monthTotals, rangeTotals } from "./totals";
import type { BudgetRevision, BudgetYear, IsoDate, Transaction } from "./types";

/** How far spent a track was when it was raised, for the raise to count: 80%. */
export const NEAR_PERCENT = 80;

export type Track = "spending" | "billsSubs";

const TRACKS: readonly Track[] = ["spending", "billsSubs"];

export interface BudgetRaise {
  readonly track: Track;
  /** When it was saved, ISO 8601. */
  readonly at: string;
  /** The local day it was saved. */
  readonly day: IsoDate;
  readonly was: Centavos;
  readonly now: Centavos;
  /** What the track had spent by that day. */
  readonly spentThen: Centavos;
  /** Saved in the days just after the month ended. */
  readonly late: boolean;
  /** No more than a usual month's spending on the track: setting it right, not extra room. */
  readonly toUsual: boolean;
  /** Taken from the other track, the two together no bigger. */
  readonly moved: boolean;
  /** Both budgets together no more than what had come in that month by then. */
  readonly withinIncome: boolean;
  /** What had come in that month by then. */
  readonly cameIn: Centavos;
}

/** Said gently: usually a real adjustment, not room made. */
export const gentle = (r: BudgetRaise): boolean => r.moved || r.toUsual || r.withinIncome;

export interface TrackRaises {
  readonly track: Track;
  readonly raises: readonly BudgetRaise[];
  /** The budget before the first raise counted. */
  readonly before: Centavos;
  /** The budget now. */
  readonly now: Centavos;
  /** Spent on the track in the month, all of it. */
  readonly spent: Centavos;
  /** A usual month's spending on the track, 0 when there is too little to tell. */
  readonly usual: Centavos;
}

const spentOn = (transactions: readonly Transaction[], start: IsoDate, end: IsoDate, track: Track): Centavos =>
  assessMonth(rangeTotals(transactions, start, end), { spending: 0, billsSubs: 0 })[track].spent;

/** The middle of the last three months' spending on a track, months with nothing left out. */
function usualFor(transactions: readonly Transaction[], year: number, month: number, track: Track): Centavos {
  const first = firstOfMonth(year, month);
  const amounts: Centavos[] = [];
  for (let back = 1; back <= 3; back++) {
    const d = addMonths(first, -back);
    const y = Number(d.slice(0, 4));
    const m = Number(d.slice(5, 7));
    const spent = assessMonth(monthTotals(transactions, y, m), { spending: 0, billsSubs: 0 })[track].spent;
    if (spent > 0) amounts.push(spent);
  }
  if (amounts.length < 2) return 0;
  amounts.sort((a, b) => a - b);
  return amounts[Math.floor(amounts.length / 2)] ?? 0;
}

const valueOf = (r: BudgetRevision, track: Track): { was: Centavos; now: Centavos } =>
  track === "spending" ? { was: r.wasSpending ?? 0, now: r.spending ?? 0 } : { was: r.wasBillsSubs ?? 0, now: r.billsSubs ?? 0 };

/** The raises that count in a month, by track, oldest first. Tracks with none are left out. */
export function budgetRaises(input: {
  readonly plan: BudgetYear | undefined;
  readonly year: number;
  readonly month: number;
  readonly transactions: readonly Transaction[];
}): TrackRaises[] {
  const { plan, year, month, transactions } = input;
  const list = plan?.revisions?.[String(month)] ?? [];
  if (!plan || list.length === 0) return [];
  const start = firstOfMonth(year, month);
  const end = lastOfMonth(year, month);
  const current = { spending: plan.spending[month - 1] ?? 0, billsSubs: plan.billsSubs[month - 1] ?? 0 };

  const out: TrackRaises[] = [];
  for (const track of TRACKS) {
    const other: Track = track === "spending" ? "billsSubs" : "spending";
    let usual: Centavos | null = null;
    const raises: BudgetRaise[] = [];
    // The highest the track has stood this month, before each change.
    let highest = 0;
    for (const r of list) {
      if (r.what !== "tracks" || r.when === "closed") continue;
      const { was, now } = valueOf(r, track);
      const before = highest;
      highest = Math.max(highest, was, now);
      if (was <= 0 || now <= was) continue;
      // Back to a figure it already had this month: putting it back, not raising it.
      if (now <= before) continue;
      // Put back since: the budget it stands at now is no higher than before this raise.
      if (current[track] <= was) continue;
      const day = localDay(r.at);
      if (day < start) continue;
      const spentThen = spentOn(transactions, start, day > end ? end : day, track);
      if (spentThen * 100 < was * NEAR_PERCENT) continue;
      usual ??= usualFor(transactions, year, month, track);
      const o = valueOf(r, other);
      const cameIn = rangeTotals(transactions, start, day > end ? end : day).revenue;
      raises.push({
        track,
        at: r.at,
        day,
        was,
        now,
        spentThen,
        late: r.when === "grace",
        toUsual: usual > 0 && now <= usual,
        moved: o.now < o.was && now + o.now <= was + o.was,
        withinIncome: cameIn > 0 && now + o.now <= cameIn,
        cameIn,
      });
    }
    if (raises.length === 0) continue;
    out.push({
      track,
      raises,
      before: raises[0]!.was,
      now: current[track],
      spent: spentOn(transactions, start, end, track),
      usual: usual ?? 0,
    });
  }
  return out;
}

const trackName = (track: Track): string => (track === "spending" ? "spending budget" : "bills and subscriptions budget");

const dayWords = (d: IsoDate): string => `${monthName(Number(d.slice(5, 7)))} ${Number(d.slice(8, 10))}`;

/** How spent it was when raised: "when 92% of it was spent", "when it was already ₱40.00 over". */
function howSpent(r: BudgetRaise, money: (c: Centavos) => string): string {
  if (r.spentThen > r.was) return `when it was already ${money(r.spentThen - r.was)} over`;
  if (r.spentThen === r.was) return "when all of it was spent";
  return `when ${Math.floor((r.spentThen * 100) / r.was)}% of it was spent`;
}

/** Why one raise reads as an adjustment, or "" when it does not. */
function gentleWords(r: BudgetRaise, t: TrackRaises, money: (c: Centavos) => string): string {
  if (r.moved) return `It came from the ${trackName(t.track === "spending" ? "billsSubs" : "spending")}, so the two together did not grow.`;
  if (r.withinIncome) return `${money(r.cameIn)} had come in by then, more than both budgets together.`;
  if (r.toUsual) return `That is no more than a usual month's ${money(t.usual)}, so it reads as setting it right, not extra room.`;
  return "";
}

/**
 * One track's raises, said plainly: what happened, why it may be fine, and
 * the month against the budget it had. `ended`: the month is over, so it
 * "was" over rather than "is".
 */
export function trackRaiseWords(t: TrackRaises, month: number, money: (c: Centavos) => string, ended = false): string {
  const name = trackName(t.track);
  const first = t.raises[0]!;
  const parts: string[] = [];
  if (t.raises.length === 1) {
    parts.push(`The ${name} was raised on ${dayWords(first.day)}${first.late ? ", after the month ended" : ""}, from ${money(first.was)} to ${money(first.now)}, ${howSpent(first, money)}.`);
    const why = gentleWords(first, t, money);
    if (why) parts.push(why);
  } else {
    parts.push(`The ${name} was raised ${t.raises.length} times in ${monthName(month)}, from ${money(t.before)} to ${money(t.now)}, each time near or past its line.`);
    const kept = t.raises.filter(gentle).length;
    if (kept === t.raises.length) parts.push("Each time it stayed within what had come in, came from the other budget, or came up to a usual month.");
    else if (kept > 0) parts.push(`${kept} of them stayed within what had come in, came from the other budget, or came up to a usual month; ${t.raises.length - kept} went past all three.`);
  }
  const against = t.spent - t.before;
  const is = ended ? "was" : "is";
  parts.push(
    against > 0
      ? `Against the ${money(t.before)} it had, ${monthName(month)} ${is} ${money(against)} over.`
      : `Against the ${money(t.before)} it had, ${monthName(month)} ${is} still within it, ${money(-against)} ${ended ? "to spare" : "left"}.`,
  );
  return parts.join(" ");
}

/** Every track's raises in a month, in a sentence each. */
export function raiseWords(raises: readonly TrackRaises[], month: number, money: (c: Centavos) => string, ended = false): string[] {
  return raises.map((t) => trackRaiseWords(t, month, money, ended));
}

/**
 * The raises a save would add, for asking before it is kept: the plan as it
 * is against the plan as it would be. Empty when the save adds none.
 */
export function raisesFromSave(input: {
  readonly before: BudgetYear | undefined;
  readonly after: BudgetYear;
  readonly year: number;
  readonly month: number;
  readonly transactions: readonly Transaction[];
}): TrackRaises[] {
  const was = new Set(budgetRaises({ ...input, plan: input.before }).flatMap((t) => t.raises.map((r) => `${t.track} ${r.at}`)));
  return budgetRaises({ ...input, plan: input.after })
    .map((t) => ({ ...t, raises: t.raises.filter((r) => !was.has(`${t.track} ${r.at}`)) }))
    .filter((t) => t.raises.length > 0);
}

/** A spending budget that would leave more to spend than the wallets have for it, said, or "" when they have it. */
export function beyondMoneyWords(now: Centavos, spent: Centavos, free: Centavos, money: (c: Centavos) => string): string {
  const left = now - spent;
  return left > free ? `Your wallets have ${money(free)} for it after the bills and debt still to pay, so ${money(left - free)} of that is not there.` : "";
}

/**
 * Asked before a raise that makes room is saved: what is spent, what the
 * raise adds. The owner decides; the question never refuses.
 */
export function raiseQuestion(
  t: TrackRaises,
  month: number,
  money: (c: Centavos) => string,
  /**
   * What the wallets can still pay for spending this month (`spendable`), for
   * the month running. What came in says nothing about what is left of it:
   * "enough for both budgets, so the money is there" was said with nearly all
   * of it spent (owner, 22 December 2026).
   */
  free: Centavos | null = null,
): { title: string; body: string; keep: string } {
  const r = t.raises[t.raises.length - 1]!;
  const name = t.track === "spending" ? "spending budget" : "bills and subscriptions budget";
  const spent = r.spentThen > r.was ? `${money(r.spentThen)} is spent, ${money(r.spentThen - r.was)} past its ${money(r.was)}` : `${money(r.spentThen)} of its ${money(r.was)} is spent`;
  const soft = r.moved
    ? " It comes from the other budget, so the total stays the same."
    : free !== null && t.track === "spending"
      ? r.now - r.spentThen > free
        ? ` ${beyondMoneyWords(r.now, r.spentThen, free, money)}`
        : r.now > r.spentThen
          ? ` Your wallets have ${money(free)} for it after the bills and debt still to pay, so the money is there.`
          : // At what is spent or under it, nothing is added to spend: "₱0.00 over ... the money is there" was said of an empty wallet (29 December 2026).
            free > 0
            ? ` It adds nothing to spend. Your wallets have ${money(free)} after the bills and debt still to pay.`
            : " It adds nothing to spend, and nothing in your wallets is free after the bills and debt still to pay."
      : r.withinIncome
      ? ` ${money(r.cameIn)} has come in this month, more than both budgets together.`
      : r.toUsual
        ? ` ${money(r.now)} is no more than a usual month, so this may simply be setting it right.`
        : "";
  return {
    title: `Raise ${monthName(month)}'s ${name}?`,
    body: `${spent}. Raising it to ${money(r.now)} adds ${money(r.now - r.was)}${r.now > r.spentThen ? `, leaving ${money(r.now - r.spentThen)} to spend` : r.now === r.spentThen ? ", exactly what is spent" : `, and it is still ${money(r.spentThen - r.now)} over`}.${soft} If the month really needs it, go ahead: the month is still shown against ${money(t.before)} as well, on Budget, the Dashboard and in the chat.`,
    keep: `Keep ${money(r.was)}`,
  };
}
