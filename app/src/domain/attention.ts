/**
 * What needs attention, as a list the chat can cut to the few that matter.
 *
 * "Just show 3 crucial" (the owner's phone, 28 December 2026) was left to the
 * model, and with the AI off it had no answer at all. The bell's own findings
 * are the list; nothing being safe to spend and a payment within two weeks
 * join them, since both are pressing before the bell would ring for them.
 */

import type { Alert } from "./alerts";
import { formatMedium } from "./dates";
import { debtDue, positionsOf, type Debt } from "./debt";
import { formatMoney } from "./money";
import type { SafeToSpend } from "./monthPlan";
import type { IsoDate, Transaction } from "./types";

const NUMBERS = ["one", "two", "three", "four", "five", "six"];
const N = String.raw`(?:[1-6]|${NUMBERS.join("|")})`;
/** "Crucial", spelt as it comes on a phone. */
const PRESSING = String.raw`(?:cr\w{0,3}[iu]\w*al|critical|important|urgent|pressing|serious|worst)`;
const THINGS = String.raw`(?:things?|points?|ones?|issues?|problems?|alerts?|warnings?|concerns?|items?)`;
const START = String.raw`^\s*(?:(?:ok(?:ay)?|now|so|and|please|pls|can\s+you|could\s+you)[\s,]+)*(?:(?:just|only)\s+)?(?:(?:show|give|tell|list|name|pick|say|keep)\s+)?(?:me\s+)?(?:(?:just|only)\s+)?(?:the\s+|my\s+)?(?:top\s+)?`;
const END = String.raw`(?:\s+(?:please|pls|only|now|for\s+now|of\s+(?:them|those|these)))*\s*[.!?]*\s*$`;
const NAMED = new RegExp(`${START}(${N})?\\s*(?:most\\s+)?${PRESSING}(?:\\s+(${N}))?(?:\\s+${THINGS})?${END}`, "i");
const BARE = new RegExp(`${START}(?:it\\s+)?(${N})(?:\\s+${THINGS})?${END}`, "i");

const counted = (word: string | undefined): number => (word ? (/\d/.test(word) ? Number(word) : NUMBERS.indexOf(word.toLowerCase()) + 1) : 3);

/** "What needs my attention?", in any of the ways it is asked. */
export const asksAttention = (text: string): boolean =>
  /\b(?:what\s+needs\s+(?:my\s+)?attention|anything\s+(?:i\s+should|to)\s+(?:watch|worry|fix|check)|what\s+should\s+i\s+(?:watch|worry\s+about|fix|check)|any\s+(?:problems?|issues?|warnings?|alerts?)|(?:my|any|the)\s+notifications?|what\s+(?:are\s+)?(?:my\s+)?notifications?|anything\s+urgent|what(?:'s|\s+is)\s+urgent|the\s+bell)\b/i.test(text);

/** How many of them are wanted: "just show 3 crucial", or a bare "only 2" right after the list. Null when it is not that. */
export function attentionCount(text: string, justListed: boolean): number | null {
  const named = NAMED.exec(text);
  if (named) return counted(named[1] ?? named[2]);
  const bare = justListed ? BARE.exec(text) : null;
  return bare ? counted(bare[1]) : null;
}

export interface Pressing {
  readonly title: string;
  readonly detail: string;
}

const SOON = 14;

export function pressingNow(input: { readonly found: readonly Alert[]; readonly safe: SafeToSpend | null | undefined; readonly debts: readonly Debt[]; readonly transactions: readonly Transaction[]; readonly asOf: IsoDate }): readonly Pressing[] {
  const { found, safe, debts, transactions, asOf } = input;
  const ranked: { readonly at: number; readonly item: Pressing }[] = found.map((a) => ({
    // What has a date comes first, whatever its level, and a pattern last (19 October 2026 audit).
    at: (a.area === "bills" || a.id.startsWith("debt-") ? 1000 : a.area === "pattern" ? 0 : a.level === "over" ? 800 : a.level === "warn" ? 500 : 300) + Math.min(a.weight, 199),
    item: { title: a.title, detail: a.detail },
  }));
  if (safe && safe.safe <= 0 && safe.wallets > 0) {
    const set = [
      [safe.reservedBills, "bills"],
      [safe.reservedDebt, "debt payments"],
      [safe.reservedPlans, "plans"],
      [safe.reservedAllocations ?? 0, "allocations"],
      [safe.reservedAhead, "what is due early next month"],
    ] as const;
    const parts = set.filter(([sum]) => sum > 0).map(([sum, what]) => `${formatMoney(sum)} for ${what}`);
    ranked.push({ at: 790, item: { title: "Nothing is safe to spend", detail: `${formatMoney(safe.safe)}, because your wallets hold ${formatMoney(safe.wallets)}${parts.length > 0 ? ` and it is already needed: ${parts.join(", ")}` : ""}.` } });
  }
  for (const p of positionsOf(debts, transactions, asOf)) {
    const due = debtDue(p, transactions, asOf);
    if (p.debt.kind !== "payable" || due.nextDue === undefined || due.daysToDue === undefined || due.daysToDue <= 7 || due.daysToDue > SOON || due.amountDue <= 0) continue;
    ranked.push({ at: 780 - due.daysToDue, item: { title: `${p.debt.name} is due in ${due.daysToDue} days`, detail: `${formatMoney(due.amountDue)} to pay on ${formatMedium(due.nextDue)}.` } });
  }
  return ranked.sort((a, b) => b.at - a.at).map((r) => r.item);
}

const MOST = 6;

export function pressingWords(all: readonly Pressing[], count: number | null): string {
  if (all.length === 0) return "**Nothing needs attention.** The app has no warnings for you right now.";
  const shown = all.slice(0, count ?? MOST);
  const lead =
    count === null
      ? `**${all.length === 1 ? "One thing needs" : `${all.length} things need`} attention${all.length > shown.length ? `. The ${shown.length} most urgent, first to last` : all.length > 1 ? ", most urgent first" : ""}:**`
      : `**${shown.length === 1 ? "The most urgent" : `The ${shown.length} most urgent`}${all.length > shown.length ? ` of ${all.length}` : shown.length < count ? ", and there are no more" : ""}:**`;
  return [lead, shown.map((p, i) => `${i + 1}. **${p.title.replace(/[.\s]+$/, "")}.** ${p.detail}`).join("\n")].join("\n\n");
}
