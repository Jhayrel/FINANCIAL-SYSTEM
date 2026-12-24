/**
 * "How much can I spend today?", answered with the Dashboard's own figures.
 *
 * ── The conversation this exists for ──────────────────────────────────────
 *
 * The owner, 5 and 6 October 2026:
 *
 *   Make me a breakdown of how much i can spend today
 *     -> "There is nothing in that period to draw."              (x3)
 *   Actually 200 per day is the safe to spend like look. You need to remove
 *   the subscription and bill to the equation then only whats left is use.
 *     -> "Settings are yours to change: accounts, categories, bills ..."
 *   How much i can spend today since i already spend too much yesterday
 *     -> "PHP 297.95 a day left to spend under your budget"
 *   Thats wrong check my balance again
 *   What is my safe spending? Like the actual safe spending based remove
 *   the subscription and bills
 *     -> "Settings are yours to change ..."                       (x2)
 *
 * "breakdown" read as a chart, "remove the subscription" read as a change to
 * Settings, and the one answer that came was the budget's pace, which is the
 * plan and not the money. The question is always the same one: what the
 * spending wallets hold, less the bills, subscriptions and debt payments
 * still to pay this month, and what of that is today's (`monthPlan.ts`).
 */

import { formatMoney as money } from "./money";
import { aheadWords, BILLS_ONLY_LABEL, budgetLimitWords, notHeldWords, ifNothingMoreToday, plansShortWords, shortOnlyBy, isOpenBill, lastsWords, onDayWords, spreadWords, weekAhead, safeOverDays, type MonthBrief, type NextMonthStart, type SafeToSpend } from "./monthPlan";
import { addDays, dayOfWeek, formatMedium, MONTH_NAMES } from "./dates";
import { daysIn } from "./readEntry";
import { dayIn, expectedSaid } from "./expected";
import type { IsoDate } from "./types";

/**
 * Asking what is safe, free or left to spend, in the owner's words.
 *
 * Anything that only names the bills and subscriptions to take them out of
 * a sum ("remove the subscription and bill to the equation") is this
 * question too, never a change to Settings.
 */
const SAFE_ASK =
  /\bsafe(?:ly)?(?:\s+to)?\s+spend(?:ing)?\b|\bspend(?:ing)?\s+safely\b|\bsafe\s+(?:amount|figure|limit)\b|\bhow\s+much\s+(?:money\s+|cash\s+)?(?:can|could|should|do|may|am)\s+i\s+(?:spend|use|spare|allowed\s+to\s+spend)\b|\bhow\s+much\s+(?:money\s+|cash\s+)?i\s+(?:can|could|should|may)\s+(?:spend|use|spare)\b|\bhow\s+much\s+(?:is\s+)?(?:left|free|available)\s+(?:to|for)\s+(?:spend|use|today)\b|\bwhat\s+can\s+i\s+(?:spend|use)\b|\b(?:free|left|available)\s+to\s+(?:spend|use)\b|\bspendable\b|\b(?:my\s+)?(?:daily|today'?s)\s+(?:allowance|limit)\b|\bmagkano\s+(?:ang\s+)?(?:pwede|puwede|kaya|pede)\s+(?:ko\s+)?(?:gastusin|gamitin|i-?spend|gastos)\b/i;

const TAKES_OUT_BILLS =
  /\b(?:remove|removing|minus|take\s+out|taking\s+out|less|without|exclude|excluding|subtract|deduct|set\s+aside|alis(?:in)?|bawas(?:an)?)\b[^.?!]{0,30}\b(?:bills?|subscriptions?|subs)\b/i;
const ABOUT_A_SUM = /\b(?:spend(?:ing)?|left|use|usable|safe|equation|computation|calculation|compute|total|figure|formula|balance|money|wallets?|budget|per\s+day|a\s+day|daily|today|whats?\s+left|what'?s\s+left)\b/i;

/** "minus the bills": arithmetic on its own, never a request to delete one. */
const ARITHMETIC = /\b(?:minus|subtract|deduct|less|bawas(?:an)?)\b/i;

/** "remove the subscription and bills": both named at once is the sum, not deleting one of them (owner, 5 October 2026). */
const BOTH_KINDS = /\bbills?\b[^.?!]{0,30}\bsubscriptions?\b|\bsubscriptions?\b[^.?!]{0,30}\bbills?\b/i;

/** "how much is left after paying the bills", "what do I have after bills and subscriptions". */
const AFTER_BILLS =
  /\b(?:left|have|remain\w*|natira|matitira|free|usable)\b[^.?!]{0,40}\bafter\s+(?:paying\s+|i\s+pay\s+|i'?ve\s+paid\s+)?(?:all\s+)?(?:of\s+)?(?:the\s+|my\s+)?(?:monthly\s+)?(?:bills?|subscriptions?|subs|debts?|expenses|everything)\b/i;
/** "How much do I have left after paying my bills": what is free, never what the accounts hold. */
export const asksAfterBills = (text: string): boolean => AFTER_BILLS.test(text);

/** "how much can I spend on food": one kind of spending, which the affordability answer knows the usual cost of. */
const ON_ONE_THING = /\bspend(?:ing)?\s+(?:on|for)\s+(?!today\b|tomorrow\b|the\s+rest\b|this\b|now\b|the\s+day\b|the\s+week(?:end)?\b|the\s+month\b|ngayon\b|(?:the\s+)?next\b|the\s+coming\b|the\s+whole\b|(?:the\s+)?weekend\b|\d+\s+days?\b|a\s+few\s+days\b|[a-z]+\s+days?\b)[a-z]/i;

/**
 * What happens to money not spent: "I didn't spend yesterday", "should it be
 * 72, I have not spent yesterday", "if I don't spend today does it add
 * tomorrow", "does it carry over". 15 October 2026: the second was taken as
 * the answer to a card's question from the night before.
 */
export function asksCarryOver(text: string): boolean {
  const t = text.trim();
  return (
    /\b(?:didn'?t|did\s+not|don'?t|do\s+not|won'?t|will\s+not|haven'?t|have\s+not|hadn'?t|had\s+not|not|never|no|wala(?:ng)?|hindi)\s+(?:(?:yet|even|really)\s+)?(?:spen[dt]|spending|gastos|gumastos|nagastos|used?\s+(?:it|the\s+money))\b[^.?!]{0,40}\b(?:yesterday|today|kahapon|ngayon|this\s+week|for\s+\d+\s+days)\b/i.test(t) ||
    /\b(?:yesterday|kahapon)\b[^.?!]{0,30}\b(?:didn'?t|did\s+not|haven'?t|have\s+not|not|never|no|hindi)\s+(?:spen[dt]|gumastos)\b/i.test(t) ||
    /\b(?:carr(?:y|ies|ied)\s+over|roll(?:s|ed)?\s+over|add(?:s|ed)?\s+(?:it\s+|up\s+)?(?:(?:to|on|into)\s+)?(?:tomorrow|the\s+next\s+day|bukas)|(?:unspent|unused|leftover|left\s+over|natira)\b[^.?!]{0,30}\b(?:tomorrow|bukas|next\s+day|go|goes|happen))/i.test(t)
  );
}

/**
 * What happens when the next month starts: "what happen to the available to
 * spend if the next month sets in??" (25 October 2026). The next month by
 * name counts too, from the month `asOf` is in.
 */
export function asksNextMonth(text: string, asOf: IsoDate): boolean {
  const next = MONTH_NAMES[Number(asOf.slice(5, 7)) % 12] ?? "";
  return (
    /\b(?:next|new|following|coming)\s+month\b|\b(?:on|from|by|after)\s+the\s+(?:1st|first)\b|\bstart\s+of\s+(?:the\s+)?(?:next\s+)?month\b|\bmonth\s+(?:ends|is\s+over|starts|begins|sets\s+in|changes)\b|\bsusunod\s+na\s+buwan\b/i.test(text) ||
    (next !== "" && new RegExp(`\\b${next}\\b`, "i").test(text) && /\b(?:start|starts|begin|begins|comes|sets\s+in|when)\b/i.test(text))
  );
}

/** The next month's start, in words: nothing resets, what carries over, less its bills, over its days (`nextMonthStart`). */
export function nextMonthWords(next: NextMonthStart): string {
  const name = MONTH_NAMES[next.month - 1] ?? "next month";
  const due = next.reservedBills + next.reservedDebt + next.reservedPlans + (next.reservedAllocations ?? 0) + (next.beyond ?? 0);
  const parts = ["bills", "subscriptions", ...(next.reservedDebt > 0 ? ["debt payments"] : []), ...(next.reservedPlans > 0 ? ["planned spending"] : []), ...((next.reservedAllocations ?? 0) > 0 ? ["allocations"] : [])];
  const what = `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1] ?? ""}`;
  const carried = Math.max(0, next.carried);
  return next.safe > 0
    ? `**From ${name} 1: ${money(next.perDay)} a day** for ${next.days} days, if you keep to today's figure until then and nothing comes in. Nothing resets on the 1st: the ${money(carried)} left then carries over, less ${name}'s ${what} (${money(due)}), leaving ${money(next.safe)} safe. Today's figure already holds back what falls due in ${name}'s first days. Money that comes in before then raises it.`
    : carried > 0
      ? `**From ${name} 1: ${money(0)} a day** until money comes in. Nothing resets on the 1st: the ${money(carried)} not spent now carries over, but ${name}'s ${what} come to ${money(due)}, which is more, so all of it is set aside for them.`
      : `**From ${name} 1: ${money(0)} a day** until money comes in. Nothing resets on the 1st, and nothing is left over now for ${name}'s ${what} (${money(due)}).`;
}

/**
 * "My usable without the plans", "what's available before allocations": the
 * figure with nothing held back for plans or allocations, which the safe to
 * spend answer gives beside its own (`SafeToSpend.beforePlans`, owner,
 * 8 December 2026).
 */
export function asksBeforePlans(text: string): boolean {
  return /\b(?:usable|available|actual|real|spend(?:able|ing)?|use|left|balance|money|safe|budget)\b[^.?!]{0,40}\b(?:without|before|excluding|exclude|not\s+counting|ignoring|ignore|apart\s+from|w\/o)\b[^.?!]{0,20}?\b(?:plans?|planned|allocations?|allocated)\b/i.test(text);
}

/** A time and nothing else after the question: "this month", "until payday", "today". */
const JUST_WHEN = String.raw`(?:\s+(?:for\s+me|of\s+my\s+money|sa\s+akin|ko|lang))?(?:\s+(?:today|now|tonight|ngayon|na\s+lang|(?:for\s+|in\s+)?(?:this|the|ngayong)\s+(?:month|week|weekend|buwan|linggo)|(?:until|till|til|before|hanggang)\s+(?:my\s+|the\s+|sa\s+)?(?:pay\s*day|payday|sweldo|sahod|end(?:\s+of\s+(?:the\s+)?month)?|month\s+end|next\s+(?:month|week)|katapusan)|(?:until|till|til|'til|before|by|hanggang|bago)\s+(?:then|that(?:\s+day)?|it\s+(?:comes?|arrives?|gets?\s+here)(?:\s+in)?|tomorrow|bukas|(?:this\s+|next\s+|sa\s+)?(?:sun|mon|tues|wednes|thurs|fri|satur)day|(?:the\s+)?\d{1,2}(?:st|nd|rd|th)|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2})|for\s+the\s+rest\s+of\s+(?:the\s+)?(?:month|week)))?`;
/**
 * What is left, asked in full with nothing named: "how much is left this
 * month", "can I still spend", "magkano pa natitira ko". With no model it had
 * no answer, and "can I still spend" was a search for the word "still"
 * (23 December 2026 sweep). "How much is left of my food budget" is another
 * question, so the whole message has to be this one.
 */
const WHATS_LEFT = new RegExp(
  String.raw`^\s*(?:(?:so|and|ok(?:ay)?|but|then|hi|hey|pero|eh|tapos)[\s,]+)*(?:how\s+much(?:\s+(?:money|cash|more))?\s+(?:is|'?s|do\s+i(?:\s+still)?\s+have)\s+(?:still\s+)?(?:left|remaining|available)|how\s+much(?:\s+(?:money|cash|more))?\s+(?:can|could|may)\s+i\s+still\s+(?:spend|use)|(?:can|could|may)\s+i\s+still\s+(?:spend|buy\s+(?:things|stuff|something))|what\s*(?:'?s|is)\s+(?:still\s+)?left|magkano\s+(?:pa|na\s+lang)?\s*(?:ang\s+)?(?:natitira|natira|matitira)|kaya\s+(?:ko\s+)?pa\s+ba)${JUST_WHEN}\s*(?:po|ba)?\s*[?.!]*\s*$`,
  "i",
);

export function asksSafeToSpend(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  if (asksBeforePlans(t)) return true;
  if (ON_ONE_THING.test(t)) return false;
  if (asksCarryOver(t)) return true;
  if (SAFE_ASK.test(t)) return true;
  /*
   * In Filipino: "may pera pa ba ako", "may natitira pa ba", "magkano pa
   * pwede kong gastusin", "kaya ko pa ba gumastos". It went to the model
   * with nothing worked out (9 November 2026 sweep).
   */
  if (/\bmay\s+(?:pera|natitira|natira)\s+pa\b|\bmagkano\s+(?:pa\s+)?(?:ang\s+)?(?:pwede|puwede|pede)\b|\bkaya\s+ko\s+pa\s+(?:ba\s+)?(?:gumastos|bumili)\b|\b(?:ilan|magkano)\s+(?:pa\s+)?(?:ang\s+)?(?:natitira|natira)\s+(?:sa\s+)?(?:pera|wallet)\b/i.test(t)) return true;
  if (AFTER_BILLS.test(t) || WHATS_LEFT.test(t)) return true;
  // "what if I didn't spend yesterday", "if I don't spend today": what carries over (12 October 2026 audit, A9).
  if (/\b(?:what\s+if|if)\s+i\s+(?:didn'?t|did\s+not|hadn'?t|had\s+not|don'?t|do\s+not|won'?t|will\s+not|never)\s+spen[dt]\b/i.test(t)) return true;
  // "Chart my spending without bills", "what did I spend in July without bills": money already spent (`leaveOut.ts`), never what is free.
  if (/\b(?:charts?|graphs?|plot|draw|spent|did\s+(?:i|we)\s+spend|nagastos|gumastos)\b/i.test(t)) return false;
  return TAKES_OUT_BILLS.test(t) && (ABOUT_A_SUM.test(t) || ARITHMETIC.test(t) || BOTH_KINDS.test(t));
}

/**
 * The answer, from the brief the Dashboard shows, in the order the owner
 * asked for it: today, then the month, then from tomorrow, then the plan.
 */
/**
 * A figure a day the message proposes: "200 per day", "₱150 a day", "250
 * daily". In centavos, or null.
 */
export function rateIn(text: string): number | null {
  const m = /(?:₱|php\s*|p)?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s*(?:pesos?\s+)?(?:per\s+day|a\s+day|each\s+day|every\s+day|daily|\/\s*day|kada\s+araw|isang\s+araw)\b/i.exec(text);
  if (!m) return null;
  const whole = Number((m[1] ?? "").replace(/,/g, ""));
  if (!Number.isFinite(whole) || whole <= 0) return null;
  return whole * 100 + (m[2] ? Number(m[2].padEnd(2, "0")) : 0);
}

export function safeWords(
  brief: MonthBrief,
  rate: number | null = null,
  /**
   * The owner's own money in the spending wallets beside what is borrowed
   * there (`borrowed.ts`): safe to spend counts every peso in the wallets,
   * and part of it may be a credit line's (7 October 2026).
   */
  own: { readonly own: number; readonly borrowed: number; readonly from: string } | null = null,
): string {
  const safe = brief.safe;
  const name = MONTH_NAMES[brief.month - 1] ?? "the month";
  if (!safe) return `Safe to spend is worked out for the month running only.`;
  if (safe.wallets < 0) return `Nothing is safe to spend: your wallets are ${money(-safe.wallets)} below zero.`;

  /*
   * The sum as the Dashboard lays it out, one line each, then what it means
   * for today and the plan in a sentence or two.
   */
  const due = brief.bills.bills.filter(isOpenBill);
  const named = due.map((b) => `${b.item} ${money(b.amount)}`);
  const sum = [
    `- In your wallets: ${money(safe.wallets)}`,
    `- Bills and subscriptions still to pay: ${safe.reservedBills > 0 ? `\u2212${money(safe.reservedBills)}${named.length > 0 ? ` (${named.join(", ")})` : ""}` : "none"}`,
    ...(safe.reservedDebt > 0 ? [`- Debt payments due: \u2212${money(safe.reservedDebt)}`] : []),
    ...(safe.reservedPlans > 0 ? [`- Planned, set aside: \u2212${money(safe.reservedPlans)} (${safe.plansDue.map((p) => `${p.title} ${money(p.left)}`).join(", ")})`] : []),
    // Allocations: what is left of each, held like a bill (docs/17-ALLOCATIONS.md, A5).
    ...((safe.reservedAllocations ?? 0) > 0 && safe.allocations ? [`- Allocations, set aside: \u2212${money(safe.reservedAllocations ?? 0)} (${safe.allocations.lines.filter((l) => l.held > 0).map((l) => `${l.name} ${money(l.held)}`).join(", ")})`] : []),
    ...(safe.reservedAhead > 0 ? [`- Due after ${name} ends, by ${onDayWords(safe.lastsUntil)}: \u2212${money(safe.reservedAhead)} (${aheadWords(safe, money)})`] : []),
    `- Safe ${lastsWords(safe, brief.month)}: **${money(safe.safe)}**`,
    /*
     * With nothing held back for plans or allocations: plans are often made
     * ahead of money still to come, and the owner wants to see what the
     * wallets can do now (8 December 2026).
     */
    ...(safe.beforePlans
      ? [`- ${BILLS_ONLY_LABEL}, today: ${money(safe.beforePlans.perDay)}${(safe.monthDaysLeft ?? safe.daysLeft) > 1 ? `, ${money(safe.beforePlans.perDayAfter)} a day from tomorrow to ${name}'s end` : ""}, holding back ${name}'s bills and nothing else: not ${notHeldWords(safe, money)}`]
      : []),
    /*
     * How today's figure comes from it: the model twice called it the wallets
     * less the bills, which is the line above (backup of 7 October 2026).
     */
    ...(safe.daysLeft > 0
      ? [
          `- Today's share: ${money(Math.max(0, safe.safe) + safe.spentToday)} split over ${spreadWords(safe)}, including today: ${money(safe.todayShare)}${safe.spentToday > 0 ? `, less ${money(safe.spentToday)} spent today: ${money(safe.perDay)}` : ""}`,
        ]
      : []),
    // Spent today out of allocations: not out of today's share, said so the figure is not taken as missing it.
    ...(safe.allocations && safe.allocations.coveredToday > 0
      ? [`- Out of allocations today, not today's share: ${money(safe.allocations.coveredToday)} (${safe.allocations.lines.filter((l) => l.coveredToday > 0).map((l) => `${l.name} ${money(l.coveredToday)}`).join(", ")})`]
      : []),
    ...(safe.daysLeft > 1 ? [`- From tomorrow: ${money(safe.perDayAfter)} a day for ${safe.daysLeft - 1} ${safe.daysLeft === 2 ? "day" : "days"}`] : []),
    // Unspent money carries over: the days after rise by what today leaves (`ifNothingMoreToday`).
    ...(safe.daysLeft > 1 && ifNothingMoreToday(safe) > safe.perDayAfter
      ? [`- If nothing more is spent today: ${money(ifNothingMoreToday(safe))} a day from tomorrow, since what is not spent carries over`]
      : []),
    ...(() => {
      const week = weekAhead(safe);
      return week.days > 1 ? [`- The next ${week.days} days, including today: ${money(week.amount)}${week.days < 7 ? `, to the end of ${name}` : ""}`] : [];
    })(),
  ];
  /*
   * Why the figure is lower than the money over the days left: it has to
   * last 30 days, so next month's first days are covered if nothing comes
   * in (owner, 2 December 2026).
   */
  const spread =
    safe.daysLeft > safe.monthDaysLeft
      ? `It is spread over ${safe.daysLeft} days, not only the ${safe.monthDaysLeft} ${safe.monthDaysLeft === 1 ? "day" : "days"} left in ${name}, so the first days of next month are covered even if nothing comes in. Money still to come counts once it is in your wallets; until then, spending each day's figure leaves the next a little lower, as the ${safe.daysLeft} days move on.`
      : "";

  const after: string[] = [];
  if (safe.free < 0 && shortOnlyBy(safe) > 0) {
    // Only the plans or allocations are short, as the Dashboard says it (8 December 2026).
    after.push(`${plansShortWords(safe, money)}${safe.beforePlans ? ` Until it comes, ${money(safe.beforePlans.perDay)} today still covers this month's bills but spends from it.` : ""}`);
  } else if (safe.free < 0) {
    after.push(
      safe.free + safe.reservedAhead >= 0
        ? `What is still to pay this month is covered, but with the ${money(safe.reservedAhead)} that falls due after it, by ${onDayWords(safe.lastsUntil)}, it is ${money(-safe.free)} more than your wallets hold, so nothing is safe to spend until more comes in.`
        : `What is still to pay is ${money(-safe.free)} more than your wallets hold, so nothing is safe to spend until more comes in.`,
    );
  } else if (safe.spentToday > 0) {
    after.push(
      safe.overToday > 0
        ? `Today's share was ${money(safe.todayShare)} and ${money(safe.spentToday)} went out today, ${money(safe.overToday)} past it.`
        : `Today's share is ${money(safe.todayShare)}, and ${money(safe.spentToday)} of it is spent.`,
    );
  }
  if (rate !== null && safe.daysLeft > 0) {
    /*
     * Counted from before today's spending, with today at whichever is more,
     * the rate or what today already spent: a day already past the rate
     * cannot be spent at it. Counting today at the rate said PHP 150.00 a day
     * fits with PHP 3,219.00 gone today and PHP 80.42 a day left from
     * tomorrow (6 October 2026 audit).
     */
    const days = safe.daysLeft;
    const need = Math.max(rate, safe.spentToday) + rate * (days - 1);
    const room = safe.safe + safe.spentToday;
    const pastToday = safe.spentToday > rate;
    const what = pastToday
      ? `Today already spent ${money(safe.spentToday)}, so ${money(rate)} a day from tomorrow for ${days - 1} ${days - 1 === 1 ? "day" : "days"} comes to ${money(need)} with today`
      : `${money(rate)} a day for ${spreadWords(safe)}, including today, is ${money(need)}`;
    const fits = safe.overToday > 0 ? `${money(safe.perDayAfter)} a day from tomorrow fits.` : `${money(safe.todayShare)} a day fits.`;
    after.push(need <= room ? `${what}: it fits, with ${money(room - need)} to spare.` : `${what}: ${money(need - room)} more than is safe. ${fits}`);
  }
  if (own && own.borrowed > 0 && own.own < safe.safe) {
    after.push(
      `Of what is safe, ${money(own.own)} is your own money; ${money(Math.min(own.borrowed, safe.safe - own.own))} of it is borrowed, from ${own.from}, so spending past ${money(own.own)} spends what you borrowed.`,
    );
  }
  // The one sentence every screen says about the budget (`budgetLimitWords`).
  if (safe.budgetLeft !== null) after.push(budgetLimitWords(safe, money));
  // The plan promising more than the money, said as the Dashboard says it (`monthPlan.ts` notes).
  const beyond = (brief.warnings ?? []).find((w) => /more than your money can cover/.test(w)) ?? "";
  return [`**Safe to spend today: ${money(safe.perDay)}**`, sum.join("\n"), after.join(" "), spread, beyond].filter(Boolean).join("\n\n");
}

/**
 * The days ahead a safe-to-spend question asks about: "from oct 15 to oct
 * 20", "next week", "this week", "the next 5 days", "this weekend". The
 * chart reader looks back ("this week" is the last seven days); money to
 * spend looks forward. Null when it names none.
 */
export function daysAskedAbout(text: string, asOf: IsoDate): { from: IsoDate; to: IsoDate; name: string } | null {
  const span = daysIn(text, asOf);
  if (span) return { from: span.from, to: span.to, name: `${formatMedium(span.from)} to ${formatMedium(span.to)}` };
  const dow = dayOfWeek(asOf); // 0 Sunday
  const toSunday = (7 - dow) % 7;
  if (/\bnext week\b|\bsusunod na linggo\b/i.test(text)) {
    const monday = addDays(asOf, toSunday + 1);
    return { from: monday, to: addDays(monday, 6), name: "next week" };
  }
  if (/\bthis week\b|\bngayong linggo\b/i.test(text)) return { from: asOf, to: addDays(asOf, toSunday), name: "the rest of this week" };
  if (/\b(?:this )?weekend\b/i.test(text)) {
    const saturday = addDays(asOf, (6 - dow + 7) % 7);
    return { from: saturday < asOf ? asOf : saturday, to: addDays(saturday, 1), name: "the weekend" };
  }
  const next = /\b(?:next|coming)\s+(\d{1,2})\s+days?\b/i.exec(text);
  if (next?.[1]) return { from: addDays(asOf, 1), to: addDays(asOf, Number(next[1])), name: `the next ${next[1]} days` };
  return null;
}

/** Money said to be coming, on a day still ahead. */
export interface Coming {
  readonly amount: number;
  readonly on: IsoDate;
}

export interface UntilAsked {
  /** The last day counted: the day before the money comes, or the day named. */
  readonly to: IsoDate;
  readonly coming: Coming | null;
}

/** "Until then", "before it comes", "until my allowance": the day the money comes, never a day of its own. */
const UNTIL_IT = /\b(?:until|till|til|'til|before|by|hanggang|bago)\s+(?:then\b|that\b(?!\s+(?:one|entry))|it\s+(?:comes?|arrives?|gets?\s+here|is\s+in)\b|(?:the|my)\s+(?:allowance|salary|money|pay(?:ment)?|income|sahod|sweldo)\b)/i;
const UNTIL_DAY = /\b(until|till|til|'til|before|by|hanggang|bago)\s+(?:sa\s+)?((?:the\s+)?\d{1,2}(?:st|nd|rd|th)|tomorrow|bukas|(?:(?:this|next)\s+)?(?:sun|mon|tues|wednes|thurs|fri|satur)day|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2})\b/i;

/** "The 15th", said of a day still ahead: this month's, or the next one that has it. */
function numbered(words: string, asOf: IsoDate): IsoDate | null {
  const n = Number(/^(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)$/i.exec(words.trim())?.[1] ?? 0);
  if (n < 1 || n > 31) return null;
  for (let i = 1; i <= 62; i += 1) {
    const d = addDays(asOf, i);
    if (Number(d.slice(8, 10)) === n) return d;
  }
  return null;
}

/**
 * The day a safe-to-spend question runs to: "I expect a 5000 allowance on
 * Sunday, how much can I spend until then", "how much can I spend until
 * Friday". It gave the whole month's figures and never spoke of Sunday or
 * the 5,000 (from the owner's log, 23 December 2026). `waiting` is money
 * they said earlier is coming, for "until then" asked on its own.
 */
export function untilAsked(text: string, asOf: IsoDate, waiting: Coming | null = null): UntilAsked | null {
  const t = text.trim();
  const said = expectedSaid([{ text: t, day: asOf }], asOf)[0];
  const own = said?.on && said.on > asOf ? { amount: said.amount, on: said.on } : null;
  const coming = own ?? waiting;
  if (UNTIL_IT.test(t)) {
    if (coming && coming.on > asOf) return { to: addDays(coming.on, -1), coming };
    // "My salary comes on the 30th, how much can I spend until it comes": the day is known, and how much is not.
    const on = dayIn(t, asOf) ?? numbered(/\bthe\s+\d{1,2}(?:st|nd|rd|th)\b/i.exec(t)?.[0] ?? "", asOf);
    return on && on > asOf ? { to: addDays(on, -1), coming: null } : null;
  }
  const day = UNTIL_DAY.exec(t);
  if (!day?.[1] || !day[2]) return null;
  const on = numbered(day[2], asOf) ?? dayIn(day[2], asOf) ?? null;
  if (!on || on <= asOf) return null;
  if (coming && coming.on === on) return { to: addDays(on, -1), coming };
  return { to: /^(?:before|bago)$/i.test(day[1]) ? addDays(on, -1) : on, coming: coming && coming.on < on ? coming : null };
}

const WEEKDAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const named = (d: IsoDate): string => `${WEEKDAY[dayOfWeek(d)]}, ${formatMedium(d).replace(/,?\s*\d{4}$/, "")}`;

/** What is safe to spend to that day, first, and what the money coming changes once it is in. It is never counted before. */
export function untilWords(safe: SafeToSpend, asOf: IsoDate, until: UntilAsked): string {
  const o = safeOverDays(safe, asOf, asOf, until.to);
  const { coming } = until;
  const income = coming ? money(coming.amount) : "";
  const upTo = coming && until.to < coming.on ? `until the ${income} on ${named(coming.on)}` : `until ${named(until.to)}`;
  const Upper = `U${upTo.slice(1)}`;
  if (!o || safe.safe <= 0) {
    const after = coming ? safe.free - (safe.reservedAhead ?? 0) + coming.amount : 0;
    const then = !coming ? "" : after > 0 ? ` Once it is in, ${money(after)} would be safe.` : ` Even with it, what falls due needs ${money(-after)} more than you would hold.`;
    return `**Nothing is safe to spend ${upTo}.**${then}`;
  }
  const days = `${o.days} ${o.days === 1 ? "day" : "days"}`;
  const each =
    o.days === 1
      ? " That is today."
      : safe.perDay === safe.perDayAfter
        ? ` That is ${money(safe.perDay)} a day for ${days}.`
        : ` That is ${money(safe.perDay)} today, then ${money(safe.perDayAfter)} ${o.days === 2 ? "tomorrow" : `a day for ${o.days - 1} days`}.`;
  const cut = o.to < until.to ? ` That is to ${formatMedium(o.to)}; the days after it depend on the money that comes in by then.` : "";
  const left = safe.daysLeft - o.days;
  const more = coming && left > 0 ? Math.floor(coming.amount / left) : 0;
  const then = coming ? ` The ${income} is not counted until it is in${more > 0 ? `: once it is, about ${money(more)} more a day is safe after that` : ""}.` : "";
  return `**${Upper}: ${money(o.keeping)}.**${each}${cut}${then}`;
}
