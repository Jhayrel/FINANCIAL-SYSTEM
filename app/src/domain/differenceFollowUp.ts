/**
 * A difference found, and what the owner says next.
 *
 * The owner, 5 October 2026, after "MY BALANCE NOW IN MAYA IS 6000": "fix
 * this it should know if I am asking or adding entry or investigation etc".
 * Telling the app a balance asks it to look, and the answer came with a
 * card ready to save ₱2,040.56 as unknown spending. That card had been
 * thrown away every time it was offered (₱176.56 on 2 October, ₱220.00 on
 * 3 October): a guess at the remainder is not an entry the owner asked for.
 *
 * So the difference is explained and nothing is offered. The guess is held,
 * and becomes a card only when the next message asks for it: "add it", or
 * what it was, "it was food".
 */

import { matchItem } from "./capture";
import { MOST_DAYS_COVERED } from "./covers";
import { addDays, daysBetween, firstOfMonth, formatMedium, lastOfMonth, makeDate } from "./dates";
import { formatMoney } from "./money";
import type { Draft } from "./entry";
import type { IsoDate, ReferenceLists, Transaction } from "./types";

/** "add it", "yes add it", "record it", "add the difference", "add it as unknown". */
export function asksToAddTheDifference(text: string): boolean {
  return /^\s*(?:ok(?:ay)?|yes|yeah|yup|sige|go|please|pls)?[\s,.!]*(?:please\s+|pls\s+)?(?:add|record|save|log|put|i-?add)\s+(?:it|that|this|the difference|the rest|them)(?:\s+(?:as\s+(?:unknown|spending|income|unknown spending)|na|po|please|in|now))*\s*[.!]?\s*$/i.test(
    text,
  );
}

/**
 * What it was, said in a few words: "it was food", "for school", "gas".
 * The held guess with that kind, or null when the words name none of the
 * owner's own kinds or carry a figure (a figure is a new entry of its own).
 */
export function namedForTheDifference(text: string, guess: Draft, reference: ReferenceLists): Draft | null {
  const said = text.trim();
  if (!said || /\d/.test(said) || said.split(/\s+/).length > 8 || /\?\s*$/.test(said)) return null;
  const rest = said
    .toLowerCase()
    .replace(/[.!]+$/, "")
    .replace(/^(?:no[,.]?\s+|ah[,.]?\s+|oh[,.]?\s+)/, "")
    .replace(/^(?:it|that|those|the rest)\s+(?:was|is|were|are)\s+|^(?:it'?s|its|that'?s)\s+/, "")
    .replace(/^(?:i\s+)?(?:spent|bought|paid|used)\s+(?:it\s+)?(?:on|for)?\s*/, "")
    .replace(/^(?:for|on|in|sa|para sa)\s+/, "")
    .replace(/^(?:my|the|a|an)\s+/, "")
    .trim();
  if (!rest) return null;
  const flow = guess.flow === "Revenue" ? "Revenue" : "Spending";
  const found = matchItem(rest, flow, flow === "Revenue" ? "Revenue" : "Spending", reference);
  if (!found.matched || !found.item) return null;
  return { ...guess, item: found.item, description: said.replace(/[.!]+$/, "") };
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = String.raw`(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)`;
const monthOf = (word: string): number => MONTHS.indexOf(word.slice(0, 3).toLowerCase()) + 1;

/** The year that puts a month's day nearest before (or on) a reference day. */
function nearestDay(month: number, day: number, ref: IsoDate): IsoDate | null {
  const year = Number(ref.slice(0, 4));
  if (day < 1 || day > 31) return null;
  const here = makeDate(year, month, Math.min(day, Number(lastOfMonth(year, month).slice(8))));
  return here <= addDays(ref, 31) ? here : makeDate(year - 1, month, Math.min(day, Number(lastOfMonth(year - 1, month).slice(8))));
}

/**
 * "add that as span spending to the last cash entry to before December"
 * (owner, 2 December 2026, after telling the app what cash held): the difference, spread
 * as one covering entry (`covers.ts`) over the days it went missing in,
 * rather than all on the day the balance was told. It was read as a budget
 * change, "Nothing to change: the budget already reads that way."
 *
 * The first day is the account's last entry on or before the day the
 * balance was told ("since the last entry", or said: "from Nov 20"); the
 * last day is the one said ("before December" is November 30, "to the end
 * of November", "until today"), else the day the balance was told.
 *
 * Null when the words do not ask for a spread; `problem` when they do but
 * no stretch can be made of them, so the answer says why instead of
 * letting another reader guess at the words.
 */
export function spreadForTheDifference(
  text: string,
  guess: Draft,
  transactions: readonly Transaction[],
): { readonly draft: Draft; readonly words: string } | { readonly problem: string } | null {
  const said = text.trim().toLowerCase();
  const spread = /\b(?:spa[nm]{1,2}(?:ed|ing|s)?|spread(?:ing|s)?|covers?|covering|across\s+the\s+days|over\s+the\s+days|daily\s+from)\b/.test(said);
  const toThing = /\b(?:add|record|save|log|put|make|book|spread|span|i-?add)\b[^.?!]*\b(?:it|that|this|the difference|the rest|the gap|them)\b/.test(said);
  if (!spread || !toThing) return null;
  const account = guess.flow === "Revenue" ? guess.toWallet : guess.fromWallet;
  if (guess.flow !== "Spending") {
    return { problem: `Only spending can be spread over days. The ${formatMoney(guess.amount ?? 0)} came in, so say "add it" to record it on one day.` };
  }
  const told = guess.date;

  /*
   * The last day first, since "the last cash entry" means the last one
   * before it: entries made since the balance was told (the same day's
   * lunch) are not where the difference went.
   */
  const latest = (pick: (year: number) => IsoDate): IsoDate => {
    const year = Number(told.slice(0, 4));
    const soon = addDays(told, 31);
    return [year + 1, year, year - 1].map(pick).find((d) => d <= soon) ?? pick(year - 1);
  };
  const before = new RegExp(String.raw`\bbefore\s+(?:the\s+(?:start|first)\s+of\s+)?${MONTH}\b`).exec(said);
  const endOf = new RegExp(String.raw`\b(?:the\s+)?end\s+of\s+(?:last\s+month|${MONTH})`).exec(said);
  const toDay = new RegExp(String.raw`\b(?:to|until|till|til|through|thru|up\s+to)\s+(?:${MONTH}\s+(\d{1,2})|(\d{1,2})\s+${MONTH})\b`).exec(said);
  let end: IsoDate = told;
  if (before) {
    const m = monthOf(before[1] ?? "");
    end = addDays(latest((y) => firstOfMonth(y, m)), -1);
  } else if (endOf) {
    const m = endOf[1] ? monthOf(endOf[1]) : 0;
    end = m > 0 ? latest((y) => lastOfMonth(y, m)) : addDays(firstOfMonth(Number(told.slice(0, 4)), Number(told.slice(5, 7))), -1);
  } else if (toDay) {
    end = nearestDay(monthOf(toDay[1] ?? toDay[4] ?? ""), Number(toDay[2] ?? toDay[3]), told) ?? told;
  } else if (/\b(?:to|until|till|up\s+to)\s+yesterday\b/.test(said)) {
    end = addDays(told, -1);
  }
  // The difference was there on the day it was told, so it went before then.
  if (end > told) end = told;

  const own = transactions
    .filter((t) => t.date <= end && (t.fromWallet === account || t.toWallet === account))
    .map((t) => t.date)
    .sort();
  const lastEntry = own.length > 0 ? own[own.length - 1] : undefined;
  const fromSaid = new RegExp(String.raw`\b(?:from|since|starting)\s+(?:${MONTH}\s+(\d{1,2})|(\d{1,2})\s+${MONTH})\b`).exec(said);
  const start = fromSaid
    ? nearestDay(monthOf(fromSaid[1] ?? fromSaid[4] ?? ""), Number(fromSaid[2] ?? fromSaid[3]), told)
    : lastEntry ?? null;
  if (!start) {
    return { problem: `${account} has no entry on or before ${formatMedium(end)} to start from. Say the first day: "spread it from Nov 20".` };
  }

  if (end < start) {
    return { problem: `${account}'s last entry is on ${formatMedium(start)}, after ${formatMedium(end)}, so there are no days between to spread it over. Say the days: "spread it from Nov 20 to Nov 30".` };
  }
  const days = daysBetween(start, end) + 1;
  if (days > MOST_DAYS_COVERED) {
    return { problem: `${formatMedium(start)} to ${formatMedium(end)} is ${days} days. Up to ${MOST_DAYS_COVERED} can be covered by one entry: say a later first day.` };
  }
  const draft: Draft = end > start ? { ...guess, date: start, coversTo: end } : { ...guess, date: start, coversTo: undefined };
  const from = fromSaid ? formatMedium(start) : `${formatMedium(start)}, the day of ${account}'s last entry`;
  const words =
    end > start
      ? `Spread from ${from}, to ${formatMedium(end)}: ${days} days, as you asked.`
      : `On ${formatMedium(start)}: the first and last day you gave are the same.`;
  return { draft, words };
}

/** The line that ends the answer: nothing was added, and how to add it. */
export function differenceNextStep(guess: Draft, account: string): string {
  const amount = formatMoney(guess.amount ?? 0);
  const as =
    guess.flow === "Transfer" && guess.toWallet
      ? `a transfer from ${guess.fromWallet} to ${guess.toWallet}`
      : guess.item && !/^unknown$/i.test(guess.item)
        ? guess.item
        : guess.flow === "Revenue"
          ? "money that came in"
          : "spending not written down";
  return `Nothing is added. Say what the ${amount} was ("it was food"), send ${account}'s history to find it, or say "add it" to record it as ${as}.`;
}
