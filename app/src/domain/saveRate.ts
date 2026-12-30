/**
 * "If I save 100 a day, when will I have 10,000", "how long until I have
 * 10,000 if I save 50 a day": so much at a time, towards a sum.
 *
 * Asked on 30 December 2026 it drew the money left month by month, going
 * down, and never said how many days. It is one division, and the app's to
 * do: how many times, the day it is reached, and whether the owner's own
 * recent months have room for it.
 */
import { figuresAt } from "./entryRuns";
import { addDays, addMonths, formatMedium } from "./dates";
import type { Centavos } from "./money";
import type { IsoDate } from "./types";

export type SavePer = "day" | "week" | "month";

export interface SaveRate {
  readonly target: Centavos;
  readonly each: Centavos;
  readonly per: SavePer;
}

const SAVES = /\b(?:sav(?:e|ed|ing)|set(?:ting)?\s+aside|put(?:ting)?\s+(?:aside|away|in)|keep(?:ing)?|ipon|mag-?ipon|iipon|hulog)\b/i;
const HOW_LONG = /\b(?:when|how\s+(?:long|many\s+(?:days?|weeks?|months?|years?))|kailan|gaano\s+katagal|ilang\s+(?:araw|linggo|buwan))\b/i;
const PER = /^\s*(?:pesos?\s*)?(?:(?:a|per|every|each|kada|\/)\s*(day|week|month|araw|linggo|buwan)|(daily|weekly|monthly))\b/i;
const PER_OF: Readonly<Record<string, SavePer>> = { day: "day", araw: "day", daily: "day", week: "week", linggo: "week", weekly: "week", month: "month", buwan: "month", monthly: "month" };

export function readSaveRate(said: string): SaveRate | null {
  const text = said.replace(/(\d)\s*k\b/gi, "$1,000").replace(/\s+/g, " ");
  if (!SAVES.test(text) || !HOW_LONG.test(text)) return null;
  const found = figuresAt(text).filter((f) => !/^\s*(?:days?|weeks?|months?|years?|%)\b/i.test(text.slice(f.at + f.len)));
  if (found.length !== 2) return null;
  const rates = found.map((f) => PER.exec(text.slice(f.at + f.len)));
  const at = rates.findIndex((r) => r !== null);
  if (at < 0 || rates[1 - at]) return null;
  const each = found[at]!.value;
  const target = found[1 - at]!.value;
  const per = PER_OF[(rates[at]![1] ?? rates[at]![2] ?? "").toLowerCase()];
  return per && each > 0 && target > each ? { target: target as Centavos, each: each as Centavos, per } : null;
}

/** How many times it takes, and the day of the last one when the first is today. */
export function saveSteps(target: Centavos, each: Centavos, per: SavePer, asOf: IsoDate): { readonly times: number; readonly on: IsoDate } {
  const times = Math.ceil(target / each);
  return { times, on: per === "month" ? addMonths(asOf, times - 1) : addDays(asOf, (times - 1) * (per === "week" ? 7 : 1)) };
}

const A_MONTH: Readonly<Record<SavePer, number>> = { day: 30, week: 4, month: 1 };

export function saveRateWords(
  ask: SaveRate,
  /** What the savings hold now, what the last three months kept a month, and what is safe to spend today: null when not known. */
  now: { readonly savings: Centavos; readonly kept: Centavos; readonly span: string; readonly safeToday: Centavos | null; readonly asOf: IsoDate },
  money: (c: Centavos) => string,
): string {
  const { times, on } = saveSteps(ask.target, ask.each, ask.per, now.asOf);
  const count = (n: number): string => `${n.toLocaleString("en-US")} ${ask.per}${n === 1 ? "" : "s"}`;
  const row = (each: Centavos): string => {
    const s = saveSteps(ask.target, each, ask.per, now.asOf);
    return `| ${money(each)} a ${ask.per} | ${count(s.times)} | ${formatMedium(s.on)} |`;
  };
  const monthly = ask.each * A_MONTH[ask.per];
  const left = ask.target - now.savings;
  const half = Math.round(ask.each / 200) * 100;
  return [
    `**${count(times)}: you reach ${money(ask.target)} on ${formatMedium(on)}**, putting ${money(ask.each)} aside every ${ask.per} from today.`,
    now.savings > 0
      ? left <= 0
        ? `Your savings accounts already hold ${money(now.savings)}, so this is a new ${money(ask.target)} on top of that.`
        : `That is from zero. Your savings accounts hold ${money(now.savings)} now. Counting that, it takes ${count(saveSteps(left as Centavos, ask.each, ask.per, now.asOf).times)}.`
      : "",
    ["| Put aside | It takes | Reached on |", "|---|---:|---|", ...(half > 0 && half < ask.each ? [row(half as Centavos)] : []), row(ask.each), row((ask.each * 2) as Centavos)].join("\n"),
    now.kept >= monthly
      ? `It is about ${money(monthly as Centavos)} a month. Your last three months (${now.span}) kept ${money(now.kept)} a month on average, so there is room for it.`
      : now.kept > 0
        ? `It is about ${money(monthly as Centavos)} a month. Your last three months (${now.span}) kept ${money(now.kept)} a month on average, so ${money((monthly - now.kept) as Centavos)} a month has to come from spending less or earning more.`
        : `It is about ${money(monthly as Centavos)} a month. Your last three months (${now.span}) spent ${money(-now.kept as Centavos)} a month more than came in, so all of it has to come from spending less or earning more.`,
    ask.per === "day" && now.safeToday !== null
      ? now.safeToday >= ask.each
        ? `Today it leaves ${money((now.safeToday - ask.each) as Centavos)} of the ${money(now.safeToday)} safe to spend.`
        : `Safe to spend today is ${money(now.safeToday)}, less than ${money(ask.each)}, so it cannot start until money comes in.`
      : "",
  ].filter(Boolean).join("\n\n");
}
