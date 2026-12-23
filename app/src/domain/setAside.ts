/**
 * What can go to savings without breaking safe to spend.
 *
 * The owner, 18 December 2026: "how much I can set aside without breaking my
 * safe to spend?" The answer was the whole of safe to spend, ₱0.00 a day
 * after it ("thats not want i want to have 0"), and a second ask gave a
 * different figure ("the answer is inconsistent and sometimes changing").
 * Then: "in dashboard add recommended to set aside for savings like without
 * breaking the actual budget".
 *
 * Breaking it means leaving too little for a usual day. So a usual day is
 * kept for every day safe to spend has to last, and only what is past that
 * can be set aside. A usual day is the budget recommendation's day to day
 * spending (`budgetAdvice.ts`, each item at its usual month, transfer fees
 * with it), less what the month's allocations already hold for the same
 * kinds: safe to spend keeps that back already, so it is not kept twice.
 *
 * Worked out the same way everywhere (Dashboard, Insights, chat), so the
 * figure never changes with who is asked. Integer centavos throughout.
 */
import { budgetAdvice, type AdviceInput, type BudgetAdvice } from "./budgetAdvice";
import type { Centavos } from "./money";
import type { IsoDate } from "./types";

/** The suggestion is a round figure: whole ₱10s, never more than what is past a usual day. */
const ROUND: Centavos = 1000;

export interface SetAside {
  /** A usual day's day to day spending, what allocations hold apart. */
  readonly usualDay: Centavos;
  /** The days safe to spend has to last, today included. */
  readonly days: number;
  readonly until: IsoDate;
  /** A usual day for each of those days. */
  readonly keep: Centavos;
  /** What can be set aside: safe to spend past `keep`, down to whole ₱10s. 0 when nothing is past it. */
  readonly amount: Centavos;
  /** Safe to spend a day once `amount` is set aside. */
  readonly perDayAfter: Centavos;
  /** How far safe to spend falls short of a usual day for each day. 0 when it does not. */
  readonly short: Centavos;
}

/**
 * A usual day: the usual month's day to day items and fees, each item less
 * what this month's allocations of that kind hold for it, over the days in
 * the month.
 */
export function usualDayOf(
  advice: Pick<BudgetAdvice, "items" | "fees">,
  allocations: readonly { readonly kind: string; readonly amount: Centavos }[],
  daysInMonth: number,
): Centavos {
  const byKind = new Map<string, Centavos>();
  for (const a of allocations) byKind.set(a.kind, (byKind.get(a.kind) ?? 0) + a.amount);
  const items = advice.items.reduce((s, i) => s + Math.max(0, i.amount - (byKind.get(i.name) ?? 0)), 0);
  return daysInMonth > 0 ? Math.floor((items + advice.fees) / daysInMonth) : 0;
}

export function setAsideFrom(safe: { readonly safe: Centavos; readonly daysLeft: number; readonly lastsUntil: IsoDate }, usualDay: Centavos): SetAside {
  const days = Math.max(1, safe.daysLeft);
  const keep = usualDay * days;
  const past = Math.max(0, safe.safe - keep);
  const amount = past - (past % ROUND);
  return {
    usualDay,
    days,
    until: safe.lastsUntil,
    keep,
    amount,
    perDayAfter: Math.floor((safe.safe - amount) / days),
    short: Math.max(0, keep - safe.safe),
  };
}

/** One line under the figure on the Dashboard and Insights: what it keeps, or why nothing is spare. */
export function setAsideLine(s: SetAside, money: (c: Centavos) => string): string {
  if (s.usualDay <= 0) return "Too few months of spending to read a usual day from yet.";
  return s.amount > 0
    ? `Keeps a usual ${money(s.usualDay)} a day for the ${s.days} ${s.days === 1 ? "day" : "days"} ahead.`
    : `A usual day is ${money(s.usualDay)}, and safe to spend gives ${money(s.perDayAfter)} a day: nothing is spare yet.`;
}

/** The chat's answer, said from the same figures as the Dashboard. */
export function setAsideWords(s: SetAside, safeTotal: Centavos, money: (c: Centavos) => string, day: (d: IsoDate) => string): string {
  const over = `Safe to spend until ${day(s.until)} is ${money(safeTotal)}, over ${s.days} ${s.days === 1 ? "day" : "days"}.`;
  if (s.usualDay <= 0) return `${over} There are too few months of spending to read a usual day from, so no amount to set aside is suggested yet.`;
  if (s.amount > 0) {
    return `${over} A usual day of spending is about ${money(s.usualDay)}.\n\n**You can set aside ${money(s.amount)}** and still have ${money(s.perDayAfter)} a day, a usual day or more, until ${day(s.until)}. More than that makes the days ahead tighter than usual.`;
  }
  return `${over} A usual day of spending is about ${money(s.usualDay)}.\n\n**Nothing is spare to set aside:** every day ahead is already ${money(Math.max(0, s.usualDay - s.perDayAfter))} lighter than a usual day. Anything saved now comes out of those days, about one usual day for every ${money(s.usualDay)}.`;
}

/**
 * "How much can I set aside without breaking my safe to spend?", "can I
 * save some", "how much should I save": the figure above, never an entry.
 */
export function asksSetAside(text: string): boolean {
  const t = text.toLowerCase();
  if (/\b(?:i|we)\s+(?:set|put|moved?|transferred|saved)\s+(?:aside\s+)?(?:₱|php\s*)?\d/.test(t)) return false;
  /*
   * What has been set aside already is a question about the past, not about
   * room: "how much have I set aside so far" (21 December 2026 sweep).
   */
  if (/\b(?:have|has|did)\s+(?:i|we)\s+(?:already\s+)?(?:set\s+aside|saved?|put\s+(?:aside|away|in(?:to)?))\b|\bso\s+far\b/.test(t)) return false;
  // "How much would I save if I cancel Netflix": what stopping it saves, never what can be put away (22 December 2026 sweep).
  if (/\b(?:cancel\w*|unsubscrib\w*|subscriptions?|subs)\b/.test(t)) return false;
  /*
   * The word, not the money: "can I edit an entry after saving it" and
   * "should I transfer money to savings bank" were answered with how much
   * can be set aside (21 December 2026 sweep, the owner: "it cannot trigger
   * by a keyword"). Saving a thing, or a savings account by name, is not
   * putting money away.
   */
  const saveWord = String.raw`(?:set\s+aside|save(?!\s+(?:it|them|that(?!\s+(?:month|week|year))|this(?!\s+(?:month|week|year|payday|cutoff))|the\s+(?:entry|entries|file|card|changes?|edit)|changes?))|saving(?!\s+(?:it|them|that(?!\s+(?:month|week|year))|this(?!\s+(?:month|week|year))|the\s+(?!month|week|year)\w+))|savings(?!\s+(?:bank|account|wallet|acct))|put\s+(?:aside|away|in\s+(?:my\s+)?savings))`;
  return (
    new RegExp(String.raw`\b(?:how\s+much|what|can\s+i|could\s+i|should\s+i|recommend(?:ed)?|suggest(?:ed)?)\b[^.?!]{0,40}\b${saveWord}\b`).test(t) &&
    !/\b(?:edit|change|delete|undo|restore|entry|entries|record)\b/.test(t) &&
    !/\bgoal\b/.test(t)
  );
}

/** From the ledger and the Dashboard's safe to spend: the one place every screen and the chat get the figure from. */
export function setAsideFor(
  input: Omit<AdviceInput, "year" | "month" | "income" | "keep" | "planned" | "readBefore">,
  safe: { readonly safe: Centavos; readonly daysLeft: number; readonly lastsUntil: IsoDate; readonly allocations?: { readonly lines: readonly { readonly line: { readonly kind: string; readonly amount: Centavos } }[] } | undefined },
): SetAside {
  const year = Number(input.asOf.slice(0, 4));
  const month = Number(input.asOf.slice(5, 7));
  const advice = budgetAdvice({ ...input, year, month });
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return setAsideFrom(safe, usualDayOf(advice, (safe.allocations?.lines ?? []).map((l) => l.line), days));
}

/**
 * Money imagined in the wallets ("if my wallets have 4 million each"): what
 * safe to spend would be, held back as today, and what of it the app would
 * suggest setting aside rather than spending. The owner asked whether it
 * "would just say I can safe to spend [a huge figure] per day" (20 December 2026): it
 * says the daily figure, then keeps a usual day and sets the rest aside.
 */
export function imaginedWords(
  imagined: { readonly total: Centavos; readonly each: Centavos | null; readonly count: number },
  now: { readonly wallets: Centavos; readonly free: Centavos; readonly daysLeft: number; readonly lastsUntil: IsoDate },
  usualDay: Centavos,
  money: (c: Centavos) => string,
  day: (d: IsoDate) => string,
): string {
  const held = Math.max(0, now.wallets - now.free);
  const safe = Math.max(0, imagined.total - held);
  const s = setAsideFrom({ safe, daysLeft: now.daysLeft, lastsUntil: now.lastsUntil }, usualDay);
  const lead =
    imagined.each !== null
      ? `In this what-if your ${imagined.count} spending ${imagined.count === 1 ? "wallet holds" : "wallets hold"} ${money(imagined.each)} each: ${money(imagined.total)} in all.`
      : `In this what-if your spending wallets hold ${money(imagined.total)}.`;
  const lines = [
    "A what-if, worked out from your figures. Nothing is added or planned.",
    lead,
    `What falls due by ${day(now.lastsUntil)} stays as it is, ${money(held)}, so safe to spend would be ${money(safe)}: ${money(Math.floor(safe / s.days))} a day for ${s.days} ${s.days === 1 ? "day" : "days"}.`,
  ];
  if (usualDay > 0) {
    lines.push(
      s.amount > 0
        ? `That daily figure is what the money allows, not a pace to spend at. A usual day is about ${money(usualDay)}, so the app would keep ${money(s.keep)} for those days and suggest setting aside ${money(s.amount)}.`
        : `A usual day is about ${money(usualDay)}, and that is all it covers: nothing is spare to set aside.`,
    );
  }
  lines.push("What the set-aside money goes to (savings, a goal, a big purchase on the Planner) is yours to choose. The app works out what fits; it does not pick investments.");
  return lines.join("\n");
}
