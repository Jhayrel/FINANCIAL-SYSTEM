/**
 * "Mark my last food entry as pending", "set netflix as unpaid": an entry is
 * money that already moved, so there is no such mark. The first drew a chart
 * of Food and the second went to the model (23 December 2026 sweep). What
 * the owner can do instead is said, with buttons for it, and nothing is
 * changed by the words alone.
 */
import { formatMedium } from "./dates";
import { formatMoney } from "./money";
import type { Transaction } from "./types";

const PENDING = String.raw`(?:pending|unpaid|un-paid|not\s+(?:yet\s+)?paid(?:\s+yet)?|on\s+hold|unsettled|hindi\s+pa\s+(?:bayad|nabayaran))`;
const ASKS = new RegExp(
  String.raw`^\s*(?:(?:please|pls|ok(?:ay)?|and|now|can\s+you|could\s+you|can\s+i|paki)[\s,]+)*(?:mark|set|tag|make|change|put|flag|update|turn)\s+(.{2,60}?)(?:'s)?(?:\s+status)?\s+(?:as|to|into|on|back\s+to)?\s*(?:a\s+|be\s+)?${PENDING}\s*[.!?]*$`,
  "i",
);

/** The words that say which entry, or null when nothing of the kind is asked. */
export function readPendingAsk(text: string): string | null {
  const t = text.trim();
  if (t.length > 120 || /\n/.test(t)) return null;
  const which = ASKS.exec(t)?.[1]?.trim() ?? "";
  // "Make a plan pending" and "set my budget on hold" are about other things.
  return which && !/\b(?:plans?|budgets?|limits?|allocations?|goals?|debts?|loans?|reminders?)\b/i.test(which) ? which : null;
}

export interface PendingWords {
  readonly text: string;
  readonly says: readonly { readonly label: string; readonly words: string }[];
}

/** What is said back about the entry named, or in general when none was found. */
export function pendingWords(row: Transaction | null): PendingWords {
  if (!row) return { text: "An entry is money that already moved, so there is no pending here. Something still to be paid goes in the Planner: say what it is, how much and when, such as \"plan shoes 1500 on friday\".", says: [] };
  const no = `#${String(row.recordNumber).padStart(4, "0")}`;
  const what = row.item.trim() || row.type;
  const bin = { label: `Move ${no} to the bin`, words: `delete ${no}` };
  if (row.category === "Bills" || row.category === "Subscriptions") {
    return {
      text: `${what} counts as paid because of ${no}, ${formatMoney(row.amount)} on ${formatMedium(row.date)}. If that was not paid, move the entry to the bin and ${what} is still to pay again.`,
      says: [bin],
    };
  }
  const text = `${no}, ${what} ${formatMoney(row.amount)} on ${formatMedium(row.date)}, is money that already moved, and there is no pending for that. If it has not been paid yet, move the entry to the bin and plan it instead, so your balances are right.`;
  const plannable = row.type === "Spending" && row.amount > 0;
  const named = row.description.trim() && row.description.trim().length <= 40 && !/\d/.test(row.description) ? row.description.trim() : what;
  return { text, says: [...(plannable ? [{ label: "Plan it instead", words: `plan ${named} ${(row.amount / 100).toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 2 })}` }] : []), bin] };
}
