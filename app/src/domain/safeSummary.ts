/**
 * Safe to spend in one short list: today, a day from tomorrow, the whole of
 * it until the day it has to last to, the month alone, what the wallets hold,
 * what can be set aside, and whether everything due is covered.
 *
 * The owner, 18 to 20 December 2026: "in dashboard add daily safe to spend,
 * tommorow safe to spend, total safe to spend with the checkmark", "total
 * free to spend this month, including next month, and the actual amount",
 * and "recommended to set aside for savings without breaking the actual
 * budget". One list, worked out here, so the Dashboard, Insights and the
 * chat say the same figures.
 */

import type { Centavos } from "./money";
import type { MonthNeeds } from "./monthNeeds";
import { onDayWords, type SafeToSpend } from "./monthPlan";
import type { SetAside } from "./setAside";

export interface SafeLine {
  readonly key: "today" | "tomorrow" | "total" | "month" | "wallets" | "aside";
  readonly label: string;
  readonly value: Centavos;
  /** One short line under the figure: what it is. */
  readonly hint: string;
  /** Said in the over colour: nothing left, or short. */
  readonly short: boolean;
}

export interface SafeSummary {
  readonly lines: readonly SafeLine[];
  /** Everything due by `lastsUntil` is covered by the wallets. */
  readonly covered: boolean;
  /** The covered line, with its tick or cross said in words beside it. */
  readonly coveredWords: string;
}

export function safeSummary(
  safe: Pick<SafeToSpend, "perDay" | "perDayAfter" | "safe" | "wallets" | "lastsUntil" | "monthDaysLeft" | "daysLeft" | "free" | "reservedAhead">,
  needs: Pick<MonthNeeds, "wallets" | "monthNeed"> | null,
  aside: SetAside | null,
  monthName: string,
  money: (c: Centavos) => string,
): SafeSummary {
  const until = onDayWords(safe.lastsUntil);
  const lines: SafeLine[] = [
    { key: "today", label: "Today", value: safe.perDay, hint: "Today's share, less what today spent", short: safe.perDay === 0 },
  ];
  if (safe.daysLeft > 1) {
    lines.push({ key: "tomorrow", label: "From tomorrow, a day", value: safe.perDayAfter, hint: `Each day to ${until}, if today stays within its share`, short: safe.perDayAfter === 0 });
  }
  lines.push({ key: "total", label: `Total until ${until}`, value: safe.safe, hint: `Everything due by ${until} kept back`, short: safe.safe === 0 });
  /*
   * The month alone: what is left once this month's bills, plans and
   * allocations are paid, with nothing held for next month's first days.
   * Said only when those days hold something, or it says the total again.
   */
  if (needs && safe.reservedAhead > 0) {
    const month = needs.wallets - needs.monthNeed;
    lines.push({ key: "month", label: `${monthName} only`, value: Math.max(0, month), hint: month < 0 ? `${money(-month)} short of what ${monthName} still needs` : `Not holding the ${money(safe.reservedAhead)} due early next month`, short: month <= 0 });
  }
  lines.push({ key: "wallets", label: "In your wallets", value: safe.wallets, hint: "Spending wallets now, savings apart", short: false });
  if (aside) {
    lines.push(
      aside.amount > 0
        ? { key: "aside", label: "Can set aside", value: aside.amount, hint: `Leaves ${money(aside.perDayAfter)} a day, a usual day is ${money(aside.usualDay)}`, short: false }
        : {
            key: "aside",
            label: "Can set aside",
            value: 0,
            // As the chat says it (`setAsideWords`): how much lighter each day ahead is than a usual day.
            hint: aside.usualDay <= 0 ? "Too few months of spending to read a usual day from yet" : aside.usualDay > aside.perDayAfter ? `Nothing spare: each day is ${money(aside.usualDay - aside.perDayAfter)} under a usual day` : "Nothing spare past a usual day",
            short: false,
          },
    );
  }
  const covered = safe.free >= 0;
  const coveredWords = covered ? `Everything due by ${until} is covered.` : `The wallets are ${money(-safe.free)} short of what is due by ${until}.`;
  return { lines, covered, coveredWords };
}
