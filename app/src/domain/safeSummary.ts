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
  readonly key: "today" | "total" | "month" | "wallets" | "aside";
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

/*
 * Plain names, each said once (owner, 21 December 2026: "from tommorow, a
 * day ... it so confusing"). A day from tomorrow is no figure of its own:
 * it is what today's figure goes on to be, said under it.
 */
export function safeSummary(
  safe: Pick<SafeToSpend, "perDay" | "perDayAfter" | "safe" | "wallets" | "lastsUntil" | "monthDaysLeft" | "daysLeft" | "free" | "reservedAhead">,
  needs: Pick<MonthNeeds, "wallets" | "monthNeed"> | null,
  aside: SetAside | null,
  monthName: string,
  money: (c: Centavos) => string,
): SafeSummary {
  const until = onDayWords(safe.lastsUntil);
  const lines: SafeLine[] = [
    {
      key: "today",
      label: "You can spend today",
      value: safe.perDay,
      /*
       * "Then ₱0.00 a day until January 19" under ₱0.00 said nothing twice
       * (owner's phone, 21 December 2026). With nothing for any day, it says
       * what changes that.
       */
      hint:
        safe.perDay === 0 && safe.perDayAfter === 0
          ? "Nothing more until money comes in"
          : safe.daysLeft > 1
            ? `Then ${money(safe.perDayAfter)} a day until ${until}`
            : `The last day until ${until}`,
      short: safe.perDay === 0,
    },
  ];
  // ₱0.00 free under ₱0.00 today is the same nothing said again: left out until there is something.
  if (!(safe.safe === 0 && safe.perDay === 0)) {
    lines.push({ key: "total", label: `Free until ${until}`, value: safe.safe, hint: "After the bills, plans and allocations due by then", short: safe.safe === 0 });
  }
  /*
   * The month alone: what is left once this month's bills, plans and
   * allocations are paid, with nothing held for next month's first days.
   * Said only when those days hold something, or it says the total again.
   */
  if (needs && safe.reservedAhead > 0) {
    const month = needs.wallets - needs.monthNeed;
    lines.push({ key: "month", label: `Free in ${monthName} only`, value: Math.max(0, month), hint: month < 0 ? `${money(-month)} short of what ${monthName} still needs` : `If the ${money(safe.reservedAhead)} due early next month waits`, short: month <= 0 });
  }
  lines.push({ key: "wallets", label: "In your wallets", value: safe.wallets, hint: "Spending wallets, savings not counted", short: false });
  // Nothing can be saved while the wallets are short of what is due: the line would only ever say ₱0.00.
  if (aside && safe.free >= 0) {
    lines.push(
      aside.amount > 0
        ? { key: "aside", label: "You can save", value: aside.amount, hint: `Still leaves ${money(aside.perDayAfter)} a day, a usual day is ${money(aside.usualDay)}`, short: false }
        : {
            key: "aside",
            label: "You can save",
            value: 0,
            // As the chat says it (`setAsideWords`): how much lighter each day ahead is than a usual day.
            hint: aside.usualDay <= 0 ? "Too few months of spending to tell yet" : aside.usualDay > aside.perDayAfter ? `Nothing spare: each day is ${money(aside.usualDay - aside.perDayAfter)} under a usual day` : "Nothing spare past a usual day",
            short: false,
          },
    );
  }
  const covered = safe.free >= 0;
  const coveredWords = covered ? `Everything due by ${until} is covered.` : `The wallets are ${money(-safe.free)} short of what is due by ${until}.`;
  return { lines, covered, coveredWords };
}

/** The list in one line, as the screens name it, for the assistant's view of a screen. */
export function safeSummaryWords(s: SafeSummary, money: (c: Centavos) => string): string {
  return `Shown as: ${s.lines.map((l) => `${l.label} ${money(l.value)} (${l.hint})`).join("; ")}. ${s.coveredWords}`;
}
