/**
 * The day money is expected, out of the sentence that expects it: "if I get
 * 10000 on january 15", "my pay comes on the 15th", "in 5 days", "next
 * monday". Only days still to come; null when none is said.
 *
 * Only weekday names were read, so money said to come on January 15 was
 * weighed as if it came today, and a debt due on January 6 was "paid" with
 * it (1 January 2027).
 */
import { addDays, dayOfWeek, lastOfMonth, MONTH_NAMES } from "./dates";
import type { IsoDate } from "./types";

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const COUNTS: Readonly<Record<string, number>> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10 };
const MONTH = String.raw`(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?`;
const iso = (y: number, m: number, d: number): IsoDate | null => {
  if (d < 1 || d > Number(lastOfMonth(y, m).slice(8))) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
};

export function comingDayIn(text: string, asOf: IsoDate): IsoDate | null {
  const t = text.toLowerCase();
  const [y, m] = [Number(asOf.slice(0, 4)), Number(asOf.slice(5, 7))];
  if (/\bday\s+after\s+tomorrow\b/.test(t)) return addDays(asOf, 2);
  if (/\b(?:tomorrow|bukas)\b/.test(t)) return addDays(asOf, 1);
  const inDays = /\b(?:in|after)\s+(\d{1,2}|a|an|one|two|three|four|five|six|seven|ten)\s+(day|week)s?\b/.exec(t);
  if (inDays) {
    const n = COUNTS[inDays[1]!] ?? Number(inDays[1]);
    return addDays(asOf, n * (inDays[2] === "week" ? 7 : 1));
  }
  const dated = new RegExp(String.raw`\b${MONTH}\s+(\d{1,2})(?:st|nd|rd|th)?\b(?!\s*[,.]?\d)`, "i").exec(t) ?? null;
  const other = dated ? null : new RegExp(String.raw`\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?${MONTH}(?![a-z])`, "i").exec(t);
  const named = dated ? { month: dated[1]!, day: Number(dated[2]) } : other ? { month: other[2]!, day: Number(other[1]) } : null;
  if (named) {
    const month = MONTH_NAMES.findIndex((n) => n.toLowerCase().startsWith(named.month.slice(0, 3))) + 1;
    if (month > 0) {
      const day = iso(y, month, named.day);
      return day && day >= asOf ? day : iso(y + 1, month, named.day);
    }
  }
  const ofMonth = /\b(?:on|by|this|every|until)\s+(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)\b/.exec(t);
  if (ofMonth) {
    const day = iso(y, m, Number(ofMonth[1]));
    return day && day >= asOf ? day : iso(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1, Number(ofMonth[1]));
  }
  const wd = /\b(?:on\s+|this\s+|next\s+|coming\s+)(sun|mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?)(?:day)?\b/.exec(t) ?? /\b(sun|mon|tues|wednes|thurs|fri|satur)day\b/.exec(t);
  if (wd) {
    const want = WEEKDAYS.findIndex((d) => d.startsWith(wd[1]!.slice(0, 3)));
    return addDays(asOf, (want - dayOfWeek(asOf) + 7) % 7);
  }
  if (/\b(?:end\s+of\s+(?:the\s+|this\s+)?month|month\s*-?\s*end|katapusan)\b/.test(t)) return lastOfMonth(y, m);
  return null;
}
