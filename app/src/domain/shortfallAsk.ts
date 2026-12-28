/**
 * "How much is my short fall?": what the wallets are short of everything due.
 *
 * The owner had it typed under a list that named two gaps, the month past
 * its budget and the wallets past what falls due (28 December 2026). Nothing
 * on the device read the question, so the model chose one by itself. A
 * shortfall is money that is needed and not there: the wallets against what
 * is due. A budget gone past is said after it, as the different thing it is.
 */

import { formatMedium, getMonth, monthName } from "./dates";
import { formatMoney, type Centavos } from "./money";
import { onDayWords, type SafeToSpend } from "./monthPlan";
import type { IsoDate } from "./types";

export interface ShortfallAsk {
  /** They said which gap: the budget's, this month's only, or neither. */
  readonly of: "budget" | "month" | "all";
}

const SAYS =
  /\bshort\s*-?\s*falls?\b|\bhow\s+(?:much\s+|far\s+)?(?:am|are|will|would)\s+(?:i|we)\s+(?:be\s+)?short\b|\bhow\s+short\s+(?:am|are|is|will)\b|\b(?:am|are|will)\s+(?:i|we)\s+(?:be\s+)?short\b|\bmy\s+deficit\b|\b(?:magkano|gaano)\b.*\bkulang\b|\bkulang\s+(?:ko|ba\s+ako|(?:ang|ba\s+ang)\s+pera(?:\s+ko)?)\b/i;
/** Short of or for one thing with a name ("short for the trip", "short of 500 for shoes"): what that costs decides it, not everything due. */
const OF_ONE = /\bshort(?:\s*-?\s*fall)?\s+(?:for|of|on)\s+(?!(?:everything|all|(?:the\s+|my\s+)?bills?|(?:the|this|next)\s+month|money|cash|funds)\b)/i;
const PAST = /\b(?:last|previous|past)\s+(?:month|week|year)\b|\bwas\b|\bwere\b|\byesterday\b|\bif\b|\bwhy\b/i;

export function readShortfall(note: string): ShortfallAsk | null {
  const text = note.trim();
  if (text.length > 120 || !SAYS.test(text) || OF_ONE.test(text) || PAST.test(text) || /[\u20b1\d]/.test(text)) return null;
  return { of: /\bbudget\b/i.test(text) ? "budget" : /\bthis\s+month\b|\bngayong\s+buwan\b/i.test(text) ? "month" : "all" };
}

export interface ShortfallFacts {
  readonly safe: SafeToSpend;
  /** The month's budget and what is spent of it, or null when none is set. */
  readonly budget: { readonly spent: Centavos; readonly budget: Centavos } | null;
  readonly asOf: IsoDate;
}

const MOST = 5;

export function shortfallAnswer(ask: ShortfallAsk, { safe, budget, asOf }: ShortfallFacts): string {
  const month = monthName(getMonth(asOf));
  const over = budget && budget.budget > 0 ? budget.spent - budget.budget : null;
  const now = safe.wallets - safe.free - safe.reservedAhead;
  const free = safe.free + safe.reservedAhead;
  const by = safe.reservedAhead > 0 ? onDayWords(safe.lastsUntil) : "";

  const budgetLine =
    over === null
      ? null
      : over > 0
        ? `Spending is ${formatMoney(over)} past ${month}'s budget (${formatMoney(budget!.spent)} of ${formatMoney(budget!.budget)}). That is a limit you set, so it is not money you owe.`
        : `${month}'s budget is not past: ${formatMoney(-over)} of it is left.`;
  const lines = [
    `- In your wallets: ${formatMoney(safe.wallets)}`,
    now > 0 ? `- Still kept for ${month}: ${formatMoney(now)}` : null,
    safe.reservedAhead > 0 ? `- Due after ${month}, by ${by}: ${formatMoney(safe.reservedAhead)}` : null,
  ].filter(Boolean);
  const due = [...safe.ahead].sort((a, b) => b.amount - a.amount);
  // The largest of them, in the order they fall due.
  const soonest = due.slice(0, MOST).sort((a, b) => (a.dueOn < b.dueOn ? -1 : a.dueOn > b.dueOn ? 1 : 0));
  const table =
    due.length > 1
      ? ["", "| Due after the month | Date | Amount |", "| --- | --- | ---: |", ...soonest.map((d) => `| ${d.name} | ${formatMedium(d.dueOn)} | ${formatMoney(d.amount)} |`), ...(due.length > MOST ? [`| ${due.length - MOST} more | | ${formatMoney(due.slice(MOST).reduce((s, d) => s + d.amount, 0))} |`] : [])]
      : due.length === 1
        ? ["", `That is ${due[0]!.name}, on ${formatMedium(due[0]!.dueOn)}.`]
        : [];

  if (ask.of === "budget" && over !== null) {
    const lead = over > 0 ? `**${month}'s budget is ${formatMoney(over)} short.** ${formatMoney(budget!.spent)} is spent of ${formatMoney(budget!.budget)}.` : `**${month}'s budget is not short.** ${formatMoney(-over)} of it is left.`;
    const wallets = safe.free < 0 ? `Your wallets are a different gap: ${formatMoney(-safe.free)} short of everything due${by ? ` by ${by}` : ""}.` : `Your wallets cover everything due${by ? ` by ${by}` : ""}, with ${formatMoney(safe.free)} over.`;
    return [lead, wallets].join("\n\n");
  }
  const lead =
    ask.of === "month"
      ? free < 0
        ? `**You are ${formatMoney(-free)} short this month.** Your wallets hold less than what ${month} still needs.`
        : `**You are not short this month.** After what ${month} still needs, ${formatMoney(free)} is free.${safe.free < 0 ? ` It is what comes after that is short, by **${formatMoney(-safe.free)}**.` : ""}`
      : safe.free < 0
        ? `**Your wallets are ${formatMoney(-safe.free)} short** of everything due ${by ? `by ${by}` : "this month"}.`
        : `**You are not short.** Your wallets cover everything due${by ? ` by ${by}` : " this month"}, with ${formatMoney(safe.free)} over.`;
  const after =
    ask.of === "all" && safe.free < 0 && safe.reservedAhead > 0 && free >= 0
      ? `${month} itself is covered, with ${formatMoney(free)} free until it ends. The gap closes when ${formatMoney(-safe.free)} more comes in before those dates.`
      : null;
  return [lead, [...lines, ...table].join("\n"), after, budgetLine].filter(Boolean).join("\n\n");
}
