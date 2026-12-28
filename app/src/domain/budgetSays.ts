/**
 * The budget and safe to spend, told apart, and when the budget starts over.
 *
 * "What's the difference between my budget and safe to spend" was answered
 * with safe to spend alone (28 December 2026), as if the two were one. One is
 * a limit that was set, the other is money that is there.
 */

import { addDays, daysBetween, formatMedium, getMonth, monthName } from "./dates";
import { formatMoney, type Centavos } from "./money";
import type { SafeToSpend } from "./monthPlan";
import type { IsoDate } from "./types";

export type BudgetSaysAsk = { readonly kind: "difference" } | { readonly kind: "resets" };

export function readBudgetSays(note: string): BudgetSaysAsk | null {
  const text = note.trim();
  if (text.length > 120) return null;
  if (/\bbudget\b/i.test(text) && /\bsafe\s+to\s+spend\b/i.test(text) && /\b(?:differen\w*|same|versus|vs\.?|compare[d]?|why|confus\w*|which\s+(?:one|is))\b/i.test(text)) return { kind: "difference" };
  if (/\bbudget\b/i.test(text) && /\b(?:reset\w*|starts?\s+(?:over|again)|renew\w*|refresh\w*|new\s+budget\s+start)\b/i.test(text) && /\b(?:when|how\s+(?:many|long)|what\s+day|kailan|does|do)\b/i.test(text)) return { kind: "resets" };
  return null;
}

export interface BudgetSaysFacts {
  readonly asOf: IsoDate;
  readonly budget: { readonly spent: Centavos; readonly budget: Centavos } | null;
  readonly safe: SafeToSpend;
}

export function budgetSaysAnswer(ask: BudgetSaysAsk, { asOf, budget, safe }: BudgetSaysFacts): string {
  const month = monthName(getMonth(asOf));
  const set = budget && budget.budget > 0 ? budget : null;
  const over = set ? set.spent - set.budget : 0;
  const stands = set ? (over > 0 ? `${formatMoney(set.spent)} is spent of ${formatMoney(set.budget)}, ${formatMoney(over)} past it` : `${formatMoney(set.spent)} is spent of ${formatMoney(set.budget)}, ${formatMoney(-over)} left`) : `no budget is set for ${month}`;

  if (ask.kind === "resets") {
    const y = Number(asOf.slice(0, 4));
    const m = getMonth(asOf);
    const first = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
    const n = daysBetween(asOf, first);
    return `**In ${n} ${n === 1 ? "day" : "days"}, on ${formatMedium(first)}.** Each month has a budget of its own, so ${monthName(getMonth(first))}'s starts at nothing spent. What is left of ${month}'s is not added to it, and what went over is not taken from it.\n\n${month} so far: ${stands}. Its last day is ${formatMedium(addDays(first, -1))}.`;
  }

  const held = Math.max(0, safe.wallets - safe.safe);
  return [
    "**Your budget is a limit you chose. Safe to spend is money you really have.**",
    `The budget is ${month}'s plan for how much may go out: ${stands}. It does not look at what your wallets hold.`,
    `Safe to spend is ${formatMoney(safe.safe)} now: the ${formatMoney(safe.wallets)} in your wallets, less what is already spoken for${held > 0 ? ` (${formatMoney(held)} for bills, debts, allocations and plans due)` : ""}. It does not know whether your limit was passed.`,
    set && over > 0 && safe.safe > 0
      ? "So money is there, but it is past what you meant to spend: the budget is the one to go by."
      : (!set || over <= 0) && safe.safe <= 0
        ? "So the budget may have room while the money does not: safe to spend is the one to go by."
        : set && over > 0
          ? "Now both say the same: past the limit, and nothing free. Only what cannot wait should go out."
          : "When they disagree, go by the smaller of the two.",
  ].join("\n\n");
}
