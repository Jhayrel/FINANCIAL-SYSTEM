/**
 * A spending plan said as a rate, worked out by the app: "250 per week",
 * "200 a day", "1000 a month".
 *
 * The owner, 4 October 2026: "What if I just control them in one week i have
 * 2 classes means 250 per week then I'll use 200 for gas and other too?
 * Wouldthat work?" The model added the figures itself, took them as PHP
 * 450.00 a week, worked out PHP 64.29 a day and PHP 1,030.95 left, and the
 * app could only say those were not its figures. The owner meant PHP 250.00.
 *
 * Here each figure the plan names is set beside what is left of the spending
 * budget, a day, a week and over the days left, in integer centavos, and so
 * is their sum, so the model chooses the reading and does no arithmetic.
 */

import { assessMonthFor } from "./budget";
import { daysLeft } from "./alerts";
import { formatMoney, withoutYears, type Centavos } from "./money";
import { lastsWords, type SafeToSpend } from "./monthPlan";
import type { Budgets, IsoDate, Transaction } from "./types";

export type Per = "day" | "week" | "month";

/** The period a plan is said over: "per week", "a day", "weekly", "in one week". */
export function periodIn(text: string): Per | null {
  const t = text.toLowerCase();
  if (/\b(?:per|a|an|each|every|in one|one|kada|isang)\s+(?:week|linggo)\b|\bweekly\b|\/\s*(?:wk|week)\b/.test(t)) return "week";
  if (/\b(?:per|a|each|every|kada|isang)\s+(?:day|araw)\b|\bdaily\b|\/\s*day\b|\barawaw?\b/.test(t)) return "day";
  if (/\b(?:per|a|each|every|kada|isang)\s+(?:month|buwan)\b|\bmonthly\b|\/\s*(?:mo|month)\b/.test(t)) return "month";
  return null;
}

/**
 * The money figures a message names: not counts ("2 classes", "3 days"), not
 * years, not anything under PHP 10.00.
 */
export function figuresIn(text: string): Centavos[] {
  const out: Centavos[] = [];
  const re = /(?:₱|php\s*)?(?<![\d.,])(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?(?![\d,])\s*(k\b)?(?!\s*(?:%|days?|weeks?|months?|years?|times?|classes|class|pcs|pieces|x\b|am\b|pm\b|people|persons|kids|items|hours?|hrs?|mins?|minutes?))/gi;
  // Years taken out as years, so 2000 to 2099 can still be money (`withoutYears`).
  for (const m of withoutYears(text).matchAll(re)) {
    const whole = Number((m[1] ?? "").replace(/,/g, ""));
    if (!Number.isFinite(whole)) continue;
    const pesos = m[3] ? whole * 1000 : whole;
    const centavos = Math.round(pesos * 100) + (m[2] && !m[3] ? Number(m[2].padEnd(2, "0")) : 0);
    if (centavos >= 1000) out.push(centavos);
  }
  return out;
}

const PERIOD_DAYS: Readonly<Record<Exclude<Per, "month">, number>> = { day: 1, week: 7 };

const TIMES = /\b(\d{1,2}|one|two|three|four|five|six|seven)\s*(?:x|times?|sessions?|days?|visits?|trips?|rides?)\s*(?:\/|per|a|each|every|in\s+(?:a|one)|kada)\s*(week|month|linggo|buwan)\b|\b(twice|once|thrice)\s+(?:per|a|each|every)\s+(week|month)\b/i;
const EACH = /(?<![\d.,])(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s*(?:pesos?\s*)?(?:\/|per|a|an|each|every|kada)\s*(?:session|time|visit|trip|ride|day|class|meal|go|entry|one|isa)\b|(?<![\d.,])(?:₱|php\s*)?(\d+)(?:\.(\d{1,2}))?\s*(?:pesos?\s*)?each\b/i;

/** "90 pesos per session and 2x per week": what one costs, and how many in the week or the month. Null unless both are said. */
export function timesIn(text: string): { readonly each: Centavos; readonly times: number; readonly per: "week" | "month" } | null {
  const often = TIMES.exec(text);
  if (!often) return null;
  const word = (often[1] ?? often[3] ?? "").toLowerCase();
  const times = /^\d/.test(word) ? Number(word) : word === "once" ? 1 : word === "twice" ? 2 : word === "thrice" ? 3 : ["one", "two", "three", "four", "five", "six", "seven"].indexOf(word) + 1;
  const per = /^(?:month|buwan)$/i.test(often[2] ?? often[4] ?? "") ? "month" : "week";
  const one = EACH.exec(text.replace(often[0], " "));
  if (!one || times < 1) return null;
  const whole = Number((one[1] ?? one[3] ?? "").replace(/,/g, ""));
  const cents = one[2] ?? one[4] ?? "";
  const each = whole * 100 + (cents ? Number(cents.padEnd(2, "0")) : 0);
  return each > 0 ? { each, times, per } : null;
}

/** Whole pesos and centavos as digits, for a sentence the readers take: never through a fraction. */
const plainPesos = (c: Centavos): string => `${Math.floor(c / 100)}${c % 100 ? `.${String(c % 100).padStart(2, "0")}` : ""}`;


/**
 * The plan beside the spending budget, as figures for the model. Empty when
 * the message names no period (and none was said just before) or no figure.
 */
export function planWorked(
  text: string,
  data: {
    readonly transactions: readonly Transaction[];
    readonly budgets: Budgets;
    readonly asOf: IsoDate;
    /** The owner's messages just before, newest first, for "I said 250 not 450". */
    readonly before?: readonly string[];
    /**
     * The Dashboard's safe to spend (`monthPlan.ts`). A plan was set against
     * the spending budget only: "150 a day, would that work?" was told it
     * fit with PHP 627.95 to spare while PHP 80.42 a day was safe (6 October
     * 2026 audit). The money comes first now, the budget after, as the plan.
     */
    readonly safe?: (Pick<SafeToSpend, "safe" | "spentToday" | "perDay" | "perDayAfter"> & Partial<Pick<SafeToSpend, "lastsUntil" | "daysLeft">>) | null;
  },
): string {
  const timed = timesIn(text);
  if (timed) return planWorked(`${plainPesos(timed.each * timed.times)} a ${timed.per}`, data).replace("The plan's", `The plan's ${formatMoney(timed.each)} a time, ${timed.times} times a ${timed.per}, is`);
  const per = periodIn(text) ?? (data.before ?? []).map(periodIn).find((p) => p !== null) ?? null;
  // "250 not 450": the figure after "not" is the one being put right, never part of the plan.
  const figures = figuresIn(text.replace(/\b(?:not|hindi)\s+(?:php\s*|₱)?\d[\d,.]*\s*k?\b/gi, " "));
  if (!per || figures.length === 0) return "";

  const { asOf } = data;
  const year = Number(asOf.slice(0, 4));
  const month = Number(asOf.slice(5, 7));
  const days = daysLeft(asOf);
  const inMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const spending = assessMonthFor(data.transactions, data.budgets, year, month).spending;
  const left: Centavos | null = spending.budget > 0 ? spending.remaining : null;

  const periodDays = per === "month" ? inMonth : PERIOD_DAYS[per];
  const line = (amount: Centavos, label: string): string => {
    const aDay = Math.round(amount / periodDays);
    const aWeek = Math.round((amount * 7) / periodDays);
    const overLeft = Math.round((amount * days) / periodDays);
    // Today at whichever is more, the plan's day or what today already spent: a day past the plan cannot be spent at it.
    // Over the days safe to spend has to last, which reach past the month near its end (2 December 2026).
    const safeDays = safe?.daysLeft ?? days;
    const need = safe ? Math.max(aDay, safe.spentToday) + Math.round((amount * Math.max(0, safeDays - 1)) / periodDays) : 0;
    const room = safe ? safe.safe + safe.spentToday : 0;
    const money = !safe
      ? ""
      : need <= room
        ? ` Against the money: it fits what is safe to spend, with ${formatMoney(room - need)} to spare.`
        : ` Against the money: it is ${formatMoney(need - room)} more than is safe to spend${safe.spentToday > aDay ? `, counting today at the ${formatMoney(safe.spentToday)} already spent` : ""}.`;
    const against =
      left === null
        ? ""
        : overLeft <= left
          ? ` Against the plan: it fits what is left of the spending budget, with ${formatMoney(left - overLeft)} to spare.`
          : ` Against the plan: it is ${formatMoney(overLeft - left)} more than what is left of the spending budget.`;
    return `${label} ${formatMoney(amount)} a ${per}: ${formatMoney(aDay)} a day, ${formatMoney(aWeek)} a week, ${formatMoney(overLeft)} over the ${days} ${days === 1 ? "day" : "days"} left in the month.${money}${against}`;
  };
  const safe = data.safe ?? null;

  const lines = [
    `A plan said ${per === "day" ? "by the day" : per === "week" ? "by the week" : "by the month"}, worked out by the app. Its figures are correct: use them and do no arithmetic of your own. Each figure the message names is set out on its own, and their sum after, because the message may mean either: answer the reading the message means, and when a correction says which figure, use that one.`,
    ...(safe
      ? [
          `What is safe to spend, the Dashboard's figure and the money: ${formatMoney(safe.safe)} ${lastsWords(safe, month)}; ${formatMoney(safe.perDay)} today, then ${formatMoney(safe.perDayAfter)} a day from tomorrow. Say whether the plan fits this first.`,
        ]
      : []),
    left === null
      ? "No spending budget is set for the month, so nothing is said against one."
      : `What is left of the spending budget, the plan: ${formatMoney(left)} over the ${days} ${days === 1 ? "day" : "days"} left, ${formatMoney(Math.max(0, Math.floor(left / Math.max(days, 1))))} a day.`,
    ...figures.map((f) => line(f, "The plan's")),
  ];
  if (figures.length > 1) lines.push(line(figures.reduce((s, f) => s + f, 0), "All together,"));
  return lines.join("\n");
}

/**
 * The same plan, said to the owner: whether it fits, and what it comes to.
 *
 * With the model away the lines written for the model were shown as the
 * answer, its instructions with them ("Say whether the plan fits this
 * first"), and "90 a session, 2 times a week" was worked out as ₱90.00 a
 * week (24 December 2026 replay). Empty when there is no plan in it.
 */
export function planRateWords(text: string, data: Parameters<typeof planWorked>[1]): string {
  if (!planWorked(text, data)) return "";
  const timed = timesIn(text);
  const per = timed?.per ?? periodIn(text) ?? (data.before ?? []).map(periodIn).find((p) => p !== null) ?? null;
  const figures = timed ? [timed.each * timed.times] : figuresIn(text.replace(/\b(?:not|hindi)\s+(?:php\s*|₱)?\d[\d,.]*\s*k?\b/gi, " "));
  if (!per || figures.length === 0) return "";
  const { asOf } = data;
  const days = daysLeft(asOf);
  const amount = figures.reduce((s, f) => s + f, 0);
  const inMonth = new Date(Date.UTC(Number(asOf.slice(0, 4)), Number(asOf.slice(5, 7)), 0)).getUTCDate();
  const periodDays = per === "month" ? inMonth : PERIOD_DAYS[per];
  const overLeft = Math.round((amount * days) / periodDays);
  const spending = assessMonthFor(data.transactions, data.budgets, Number(asOf.slice(0, 4)), Number(asOf.slice(5, 7))).spending;
  const left: Centavos | null = spending.budget > 0 ? spending.remaining : null;
  const safe = data.safe ? Math.max(0, data.safe.safe) + data.safe.spentToday : null;
  const fits = (safe === null || overLeft <= safe) && (left === null || overLeft <= left);
  const what = timed ? `${formatMoney(timed.each)} a time, ${timed.times} ${timed.times === 1 ? "time" : "times"} a ${timed.per}, is ${formatMoney(amount)} a ${timed.per}` : `${figures.length > 1 ? `${figures.map((f) => formatMoney(f)).join(" and ")}: ${formatMoney(amount)}` : formatMoney(amount)} a ${per}`;
  const spare = [
    safe === null ? "" : overLeft <= safe ? `Safe to spend covers it, with ${formatMoney(safe - overLeft)} to spare.` : `Safe to spend is ${formatMoney(safe)}, ${formatMoney(overLeft - safe)} less than it needs.`,
    left === null ? "" : overLeft <= left ? `The spending budget has ${formatMoney(left)} left, so it fits the plan too.` : `The spending budget has ${formatMoney(Math.max(0, left))} left, so it would go ${formatMoney(overLeft - Math.max(0, left))} past the plan.`,
  ].filter(Boolean);
  return [
    `**${fits ? "Yes, it fits" : safe !== null && overLeft > safe ? "Not on the money you hold now" : "It fits the money, not the budget"}.** ${what}, about ${formatMoney(Math.round((amount * inMonth) / periodDays))} a full month and ${formatMoney(overLeft)} over the ${days} ${days === 1 ? "day" : "days"} left in this one.`,
    spare.join(" "),
  ]
    .filter(Boolean)
    .join("\n\n");
}
