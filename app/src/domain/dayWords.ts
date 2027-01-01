/**
 * The day a sentence names by weekday, by "days ago", or by its date alone.
 *
 * The owner, 26 October 2026: "make the ai etc knows days, time etc". Typed
 * on a Sunday, "I spent 200 gas last friday", "food 150 noong lunes", "gas
 * 200 2 days ago" and "food 100 on the 23rd" were all dated that Sunday: the
 * reader knew today, yesterday, the day before and a month with its day,
 * and nothing else. An entry a few days off lands in the wrong day's figure
 * and, at a month's end, the wrong month.
 *
 * Only the past: an entry is something that happened. A weekday alone is the
 * latest one on or before today ("friday" on a Sunday is two days back);
 * "last friday" is the latest one before today, so "last sunday" on a Sunday
 * is a week back. "last week monday" is the Monday of the week before this
 * one, the week starting on Monday as the charts count it.
 */
import { formatMedium } from "./dates";
import type { IsoDate } from "./types";

const shift = (asOf: IsoDate, days: number): IsoDate => {
  const at = new Date(`${asOf}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
};

/** 0 is Sunday, as `Date.getUTCDay` counts. */
const WEEKDAYS: readonly (readonly [RegExp, number])[] = [
  [/sunday|linggo/, 0],
  [/monday|lunes/, 1],
  [/tuesday|tues|martes/, 2],
  [/wednesday|wed|miyerkules|myerkules|miyerkoles/, 3],
  [/thursday|thurs|huwebes/, 4],
  [/friday|biyernes|byernes/, 5],
  [/saturday|sabado/, 6],
];

const NUMBER_WORDS: Readonly<Record<string, number>> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  isang: 1, dalawang: 2, tatlong: 3, apat: 4, limang: 5,
};

/** "2 days ago", "three days ago", "a week ago", "2 weeks ago", "3 araw na ang nakalipas": days back, or null. */
export function daysAgoIn(text: string): number | null {
  const m =
    /\b(\d{1,2}|a|an|one|two|three|four|five|six|seven|eight|nine|ten)\s+(days?|weeks?)\s+ago\b/i.exec(text) ??
    /\b(\d{1,2}|isang|dalawang|tatlong|apat|limang)\s+(araw|linggo)\s+(?:na\s+)?(?:ang\s+)?(?:nakalipas|nakaraan)\b/i.exec(text);
  if (!m) return null;
  const n = /^\d+$/.test(m[1] ?? "") ? Number(m[1]) : (NUMBER_WORDS[(m[1] ?? "").toLowerCase()] ?? 0);
  const days = /^(?:weeks?|linggo)$/i.test(m[2] ?? "") ? n * 7 : n;
  return days > 0 && days <= 62 ? days : null;
}

/** The weekday a sentence names with the words around it, or null. */
function weekdayIn(text: string, asOf: IsoDate): IsoDate | null {
  const t = text.toLowerCase();
  /*
   * Tagalog "linggo" is also "week" ("isang linggo", "last linggo"), so as
   * Sunday it needs "noong", "nung", "kahapon" or "sa" before it.
   */
  const m = /\b(last\s+week\s+|this\s+|last\s+|on\s+|noong\s+|nung\s+|nong\s+|sa\s+|this\s+past\s+)?(sunday|monday|tuesday|tues|wednesday|thursday|thurs|friday|saturday|lunes|martes|miyerkules|myerkules|miyerkoles|huwebes|biyernes|byernes|sabado|linggo)\b/.exec(t);
  if (!m) return null;
  const word = m[2] ?? "";
  const lead = (m[1] ?? "").trim().replace(/\s+/g, " ");
  if (word === "linggo" && !/^(?:noong|nung|nong|sa)$/.test(lead)) return null;
  const day = WEEKDAYS.find(([re]) => new RegExp(`^(?:${re.source})$`).test(word))?.[1];
  if (day === undefined) return null;

  const today = new Date(`${asOf}T00:00:00Z`).getUTCDay();
  if (lead === "last week") {
    // This week's Monday, then back a week to the day named.
    const monday = shift(asOf, -((today + 6) % 7));
    return shift(monday, -7 + ((day + 6) % 7));
  }
  const back = (today - day + 7) % 7;
  // "last friday" is before today; "friday", "on friday" may be today.
  if (lead === "last" || lead === "this past") return shift(asOf, back === 0 ? -7 : -back);
  return shift(asOf, -back);
}

/** "on the 23rd", "the 23rd", "noong ika-23": this month when it has come, else last month. */
function dayOfMonthIn(text: string, asOf: IsoDate): IsoDate | null {
  const m = /\b(?:on\s+)?the\s+([12]\d|3[01]|0?[1-9])(?:st|nd|rd|th)\b/i.exec(text) ?? /\b(?:noong|nung|sa)\s+ika-?\s?([12]\d|3[01]|0?[1-9])\b/i.exec(text);
  if (!m) return null;
  const day = Number(m[1]);
  const y = Number(asOf.slice(0, 4));
  const mo = Number(asOf.slice(5, 7));
  const fits = (yy: number, mm: number): IsoDate | null => {
    const last = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
    return day <= last ? `${yy}-${String(mm).padStart(2, "0")}-${String(day).padStart(2, "0")}` : null;
  };
  const here = fits(y, mo);
  if (here && here <= asOf) return here;
  return mo === 1 ? fits(y - 1, 12) : fits(y, mo - 1);
}

/** A part of today: "this morning", "tonight", "kaninang umaga". */
const PART_OF_TODAY = /\b(?:this\s+(?:morning|afternoon|evening|noon)|tonight|kaninang\s+(?:umaga|tanghali|hapon|gabi)|ngayong\s+(?:umaga|hapon|gabi))\b/i;

/**
 * The day the words name, or null when they name none of these. Callers
 * read "today", "yesterday" and a month with its day first.
 */
export function dayFromWords(text: string, asOf: IsoDate): IsoDate | null {
  const ago = daysAgoIn(text);
  if (ago !== null) return shift(asOf, -ago);
  const weekday = weekdayIn(text, asOf);
  if (weekday) return weekday;
  const dated = dayOfMonthIn(text, asOf);
  if (dated) return dated;
  if (PART_OF_TODAY.test(text)) return asOf;
  const feast = withFeastsDated(text, asOf);
  return feast === text ? null : monthDayIn(feast, asOf);
}

/** Days everyone names instead of dating: month and day. */
const FEASTS: readonly (readonly [RegExp, string])[] = [
  [/\b(?:christmas|xmas)\s+eve\b|\bnoche\s+buena\b/i, "12-24"],
  [/\b(?:christmas|xmas|pasko)\b/i, "12-25"],
  [/\bnew\s+year'?s?\s+eve\b/i, "12-31"],
  [/\bnew\s+year'?s?\s+day\b/i, "01-01"],
  [/\bvalentine'?s?(?:\s+day)?\b/i, "02-14"],
  [/\bhalloween\b/i, "10-31"],
];

/**
 * "What did I buy on christmas", "on new year's eve": the day written out,
 * the last time it came round. Only where the sentence puts something on the
 * day, and looks back: a gift for christmas is no date, and a day still to
 * come is a plan's.
 */
export function withFeastsDated(text: string, asOf: IsoDate): string {
  /*
   * "Between christmas and new year": from the last one to the one that
   * follows it. New Year was read as the whole of the year just begun
   * (1 January 2027).
   */
  const F = String.raw`((?:christmas|xmas|noche\s+buena|pasko|new\s+year'?s?|valentine'?s?|halloween)(?:\s+(?:day|eve))?)`;
  const between = new RegExp(String.raw`\b(?:between|from)\s+(?:the\s+)?(?:last\s+)?${F}\s+(?:and|to|until|till|hanggang)\s+(?:the\s+)?${F}(?![a-z'])`, "i");
  const dayOfFeast = (said: string): string | undefined => (/^new\s+year'?s?$/i.test(said.trim()) ? "01-01" : FEASTS.find(([word]) => word.test(said))?.[1]);
  const run = /\b(?:will|going\s+to|next|plan)\b/i.test(text) ? null : between.exec(text);
  const [first, second] = [run ? dayOfFeast(run[1]!) : undefined, run ? dayOfFeast(run[2]!) : undefined];
  if (run && first && second && first !== second) {
    const year = Number(asOf.slice(0, 4));
    const start = `${year}-${first}` <= asOf ? `${year}-${first}` : `${year - 1}-${first}`;
    const end = `${start.slice(0, 4)}-${second}` > start ? `${start.slice(0, 4)}-${second}` : `${Number(start.slice(0, 4)) + 1}-${second}`;
    return text.replace(run[0], `from ${formatMedium(start)} to ${formatMedium(end > asOf ? asOf : end)}`);
  }
  if (/\b(?:will|going\s+to|next|plan|by|before|until)\b/i.test(text)) return text;
  return text.replace(/\b(on|last|this\s+past|during|noong|nung)\s+(?:the\s+)?(?:last\s+)?((?:christmas|xmas|noche\s+buena|pasko|new\s+year'?s?|valentine'?s?|halloween)(?:\s+(?:day|eve))?)\b(?!\s+(?:gifts?|presents?|part(?:y|ies)|money|bonus|shopping|tree|season|lights?|vacation|break|decor))/gi, (whole, lead: string, said: string) => {
    const feast = FEASTS.find(([word]) => word.test(said));
    if (!feast) return whole;
    const y = Number(asOf.slice(0, 4));
    const day = `${y}-${feast[1]}` <= asOf ? `${y}-${feast[1]}` : `${y - 1}-${feast[1]}`;
    return `${/^(?:noong|nung)$/i.test(lead) ? lead : "on"} ${formatMedium(day)}`;
  });
}

/**
 * Days running from one weekday to another or to today: "monday to friday",
 * "since tuesday", "from last wednesday to now". Null when it names one day
 * or none. The first is the one before the last, never after it.
 */
export function weekdaysIn(text: string, asOf: IsoDate): { readonly from: IsoDate; readonly to: IsoDate } | null {
  const DAY = String.raw`((?:last\s+week\s+|this\s+past\s+|last\s+|this\s+)?(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday|lunes|martes|miyerkules|huwebes|biyernes|sabado))`;
  const run = new RegExp(String.raw`\b${DAY}\s*(?:to|until|till|through|thru|up\s+to|hanggang|[-\u2010-\u2015])\s*(?:(today|now|ngayon)\b|${DAY}\b)`, "i").exec(text);
  const since = run ? null : new RegExp(String.raw`\b(?:since|simula|mula)\s+(?:noong\s+)?${DAY}\b`, "i").exec(text);
  const first = run?.[1] ?? since?.[1];
  const from = first ? weekdayIn(first, asOf) : null;
  if (!from) return null;
  const to = run?.[3] ? weekdayIn(run[3], asOf) : asOf;
  if (!to || to === from) return null;
  return { from: from > to ? shift(from, -7) : from, to };
}

/** The same words taken out, so "2 days ago" and "the 23rd" are never read as money. */
export function withoutDayWords(text: string): string {
  return text
    .replace(/\b(\d{1,2}|a|an|one|two|three|four|five|six|seven|eight|nine|ten)\s+(days?|weeks?)\s+ago\b/gi, " ")
    .replace(/\b(\d{1,2}|isang|dalawang|tatlong|apat|limang)\s+(araw|linggo)\s+(?:na\s+)?(?:ang\s+)?(?:nakalipas|nakaraan)\b/gi, " ")
    .replace(/\b(?:on\s+)?the\s+(?:[12]\d|3[01]|0?[1-9])(?:st|nd|rd|th)\b/gi, " ")
    .replace(/\b(?:noong|nung|sa)\s+ika-?\s?(?:[12]\d|3[01]|0?[1-9])\b/gi, " ");
}

/**
 * The weekend a sentence names, Saturday and Sunday. "Show what I spent last
 * weekend" was answered with the whole month (22 December 2026 sweep). "The
 * weekend" on a weekday is the one just gone; on a Saturday or Sunday it is
 * this one.
 */
export function weekendIn(text: string, asOf: IsoDate): { readonly from: IsoDate; readonly to: IsoDate } | null {
  const m = /\b(this|last|past|previous|the)\s+(?:past\s+)?weekend\b/i.exec(text);
  if (!m) return null;
  const today = new Date(`${asOf}T00:00:00Z`).getUTCDay();
  const saturday = shift(asOf, -((today + 6) % 7) + 5);
  const said = (m[1] ?? "").toLowerCase();
  const now = said === "this" || (said === "the" && (today === 0 || today === 6));
  const from = now ? saturday : shift(saturday, -7);
  return { from, to: shift(from, 1) };
}

export const MONTH_OF: Readonly<Record<string, number>> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5,
  jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9,
  oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};
// "May" is left out here and matched on its own terms below: it is also Tagalog for "there is".
const MONTH_WORD = "january|february|march|april|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec";
const DAY_WORD = "([12]\\d|3[01]|0?[1-9])(?:st|nd|rd|th)?";
const YEAR_WORD = "(?:,?\\s+((?:19|20)\\d{2})\\b)?";

/**
 * A day and month with no year belongs to this year, unless that is more
 * than a month ahead: "Dec 30" typed on January 3 is last December's.
 */
export function dayOfMonth(month: number, day: number, year: string | undefined, asOf: IsoDate): IsoDate | null {
  let y = year ? Number(year) : Number(asOf.slice(0, 4));
  const make = (yy: number): IsoDate => `${yy}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  if (!year && make(y) > shift(asOf, 31)) y -= 1;
  const last = new Date(Date.UTC(y, month, 0)).getUTCDate();
  return month >= 1 && month <= 12 && day >= 1 && day <= last ? make(y) : null;
}

/**
 * "Aug 25", "August 25, 2026", "25 Aug", "25th of August", "May 5th", "08/25".
 *
 * The owner, 28 September 2026, a list typed into the chat: "Aug 25 Food 150
 * cash", "Aug 26 Gas 200 cash", and every card came back dated today. The
 * reader knew "yesterday", "2026-08-30" and "8/25/2026", but not a day named
 * with its month, which is how every bank and wallet history writes one, so a
 * week of spending typed on a Monday would all have been booked on Monday.
 */
export function monthDayIn(text: string, asOf: IsoDate): IsoDate | null {
  const monthFirst = new RegExp(`\\b(${MONTH_WORD})\\.?\\s+${DAY_WORD}\\b${YEAR_WORD}`, "i").exec(text);
  if (monthFirst) return dayOfMonth(MONTH_OF[monthFirst[1]!.toLowerCase()] ?? 0, Number(monthFirst[2]), monthFirst[3], asOf);

  const dayFirst = new RegExp(`\\b${DAY_WORD}\\s+(?:of\\s+)?(${MONTH_WORD})\\b\\.?${YEAR_WORD}`, "i").exec(text);
  if (dayFirst) return dayOfMonth(MONTH_OF[dayFirst[2]!.toLowerCase()] ?? 0, Number(dayFirst[1]), dayFirst[3], asOf);

  /*
   * May, only where it cannot be the Tagalog word: "May 5th", "May 5, 2026",
   * "5th of May", "5 May 2026". "gave 20 may natira pa" is twenty pesos with
   * some left over, not the twentieth of May.
   */
  const may =
    /\bmay\s+([12]\d|3[01]|0?[1-9])(?:(?:st|nd|rd|th)\b|,?\s+((?:19|20)\d{2})\b)/i.exec(text) ??
    /\b([12]\d|3[01]|0?[1-9])(?:st|nd|rd|th)?\s+(?:of\s+may\b(?:,?\s+((?:19|20)\d{2})\b)?|may,?\s+((?:19|20)\d{2})\b)/i.exec(text);
  if (may) return dayOfMonth(5, Number(may[1]), may[2] ?? may[3], asOf);

  // "08/25": month then day, both written in two figures, so "1/2 kilo" is not January 2.
  const slashed = /(?<![\d/])(\d{2})\/(\d{2})(?![\d/])/.exec(text);
  if (slashed) return dayOfMonth(Number(slashed[1]), Number(slashed[2]), undefined, asOf);

  return null;
}

/**
 * Every word that says the day, taken out: what is left of "200 on august
 * 12" is 200. A day read as money is the worst a reader here can do: "change
 * the date to august 12" on an open card made it PHP 12.00 (23 December 2026
 * sweep).
 */
export function withoutDate(text: string): string {
  // A month with its day before "the 12th" alone, or "the 12th of august" leaves "of august".
  return text
    .replace(/\b20\d{2}-\d{2}-\d{2}\b|(?<![\d/])\d{1,2}\/\d{1,2}(?:\/20\d{2})?(?![\d/])/g, " ")
    .replace(new RegExp(`\\b(?:${MONTH_WORD}|may)\\.?\\s+${DAY_WORD}\\b${YEAR_WORD}`, "gi"), " ")
    .replace(new RegExp(`\\b${DAY_WORD}\\s+(?:of\\s+)?(?:${MONTH_WORD}|may)\\b\\.?${YEAR_WORD}`, "gi"), " ")
    .replace(/^.*$/s, withoutDayWords)
    .replace(/\b(?:the\s+)?day\s+before\s+yesterday\b|\b(?:yesterday|today|tomorrow|last\s+night|kagabi|kahapon|ngayon)\b/gi, " ")
    .replace(/\b(?:last\s+week\s+|this\s+past\s+|last\s+|this\s+|on\s+)?(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}
