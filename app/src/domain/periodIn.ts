/**
 * A period said in words, when it is a range: "march 2026 to today",
 * "january 2026 to june 2026", "from the 5th of may until now".
 *
 * ── Why this exists ───────────────────────────────────────────────────────
 *
 * Two readers of periods had grown one pattern at a time, and both lost the
 * end of a range they had no pattern for. 28 September 2026:
 *
 *   "trend of revenue and spending march 2026 to today"
 *        drew today alone: no range pattern matched, then "today" did
 *   "can you generate pdf of account statement january 2026 to june 2026"
 *        made a statement for January: the first month named was taken
 *        as the whole period
 *
 * So this reads a sentence the general way. It finds every point in time
 * named in it, whatever the form (a month, a month and year, a day, an ISO
 * date, a bare year, today, now, yesterday, this or last month, this or last
 * year), and when two of them are joined by a range word (to, until,
 * through, a dash, and) the period runs from the start of the first to the
 * end of the second. A month or day with no year borrows the year of the
 * other end, and a range that would run backwards starts the year before:
 * "november to february 2026" is November 2025 to February 2026.
 *
 * Only ranges. A single point is left to the callers, which each have their
 * own long-settled reading of "august" or "2025" (a chart's whole month, a
 * statement's month), and those are not what was broken.
 *
 * ── Parts of a year or a month (23 December 2026) ─────────────────────────
 *
 * "How much did I spend on food in the last three months" was August alone,
 * for the number was looked for as a figure; "the first half of 2026" was the
 * whole year, "until july" was July, "15 july" the month, and "june, july and
 * august" left June out. `plainPeriod` puts such words the way every reader
 * knows them, and `partIn` reads the parts, for questions about the past.
 */

import type { IsoDate } from "./types";

export interface Span {
  readonly from: IsoDate;
  readonly to: IsoDate;
  /** In words, for a chart's title or a statement's reply: "March 2026 to today". */
  readonly name: string;
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const MONTH = String.raw`(january|february|march|april|may|june|july|august|september|sept|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec)`;

interface Point {
  readonly at: number;
  readonly end: number;
  readonly kind: "day" | "month" | "year" | "today";
  /** Year as written, or null when it has to be borrowed. */
  readonly year: number | null;
  readonly month: number | null;
  readonly day: number | null;
}

const pad = (n: number): string => String(n).padStart(2, "0");
const monthOf = (word: string): number => MONTHS.findIndex((m) => m.slice(0, 3).toLowerCase() === word.slice(0, 3).toLowerCase()) + 1;

function lastDay(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function shift(date: IsoDate, days: number): IsoDate {
  const at = new Date(`${date}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}

/** Every point in time the sentence names, left to right, none overlapping. */
function pointsIn(text: string, asOf: IsoDate): Point[] {
  const taken: boolean[] = new Array(text.length).fill(false);
  const found: Point[] = [];
  const nowYear = Number(asOf.slice(0, 4));
  const nowMonth = Number(asOf.slice(5, 7));

  const scan = (pattern: RegExp, make: (m: RegExpExecArray) => Omit<Point, "at" | "end"> | null): void => {
    for (const m of text.matchAll(new RegExp(pattern.source, "gi"))) {
      const at = m.index ?? 0;
      const end = at + m[0].length;
      if (taken.slice(at, end).some(Boolean)) continue;
      const point = make(m as RegExpExecArray);
      if (!point) continue;
      for (let i = at; i < end; i += 1) taken[i] = true;
      found.push({ at, end, ...point });
    }
  };

  // 2026-03-05
  scan(/\b(20\d{2})-(\d{2})-(\d{2})\b/, (m) => ({ kind: "day", year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) }));
  // march 5, 2026 / march 5th 2026
  scan(new RegExp(String.raw`\b${MONTH}\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d{2})\b`), (m) => ({
    kind: "day", year: Number(m[3]), month: monthOf(m[1] ?? ""), day: Number(m[2]),
  }));
  // 5 march 2026 / the 5th of march 2026
  scan(new RegExp(String.raw`\b(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?${MONTH}\.?,?\s+(20\d{2})\b`), (m) => ({
    kind: "day", year: Number(m[3]), month: monthOf(m[2] ?? ""), day: Number(m[1]),
  }));
  // march 2026 / march of 2026
  scan(new RegExp(String.raw`\b${MONTH}\.?,?\s+(?:of\s+)?(20\d{2})\b`), (m) => ({
    kind: "month", year: Number(m[2]), month: monthOf(m[1] ?? ""), day: null,
  }));
  // march 5 (no year, and not "march 5 months")
  scan(new RegExp(String.raw`\b${MONTH}\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b(?!\s*(?:months?|days?|weeks?|years?))`), (m) =>
    Number(m[2]) <= 31 ? { kind: "day", year: null, month: monthOf(m[1] ?? ""), day: Number(m[2]) } : null,
  );
  // 5 march / the 5th of march
  scan(new RegExp(String.raw`\b(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?${MONTH}\b`), (m) =>
    Number(m[1]) <= 31 ? { kind: "day", year: null, month: monthOf(m[2] ?? ""), day: Number(m[1]) } : null,
  );
  // this month, last month, this year, last year
  scan(/\b(this|current|last|previous)\s+(month|year)\b/, (m) => {
    const last = /last|previous/i.test(m[1] ?? "");
    if (/year/i.test(m[2] ?? "")) return { kind: "year", year: nowYear - (last ? 1 : 0), month: null, day: null };
    const month = last ? (nowMonth === 1 ? 12 : nowMonth - 1) : nowMonth;
    const year = last && nowMonth === 1 ? nowYear - 1 : nowYear;
    return { kind: "month", year, month, day: null };
  });
  // today, now, to date, so far, present
  scan(/\b(today|now|present|to\s+date|so\s+far|this\s+day)\b/, () => ({ kind: "today", year: null, month: null, day: null }));
  scan(/\byesterday\b/, () => {
    const d = shift(asOf, -1);
    return { kind: "day", year: Number(d.slice(0, 4)), month: Number(d.slice(5, 7)), day: Number(d.slice(8, 10)) };
  });
  // A month on its own. "may" only where it cannot be the verb.
  scan(new RegExp(String.raw`\b${MONTH}\b`), (m) => {
    const word = (m[1] ?? "").toLowerCase();
    if (word === "may") {
      const before = text.slice(0, m.index ?? 0);
      const after = text.slice((m.index ?? 0) + m[0].length);
      const dated = /\b(?:in|of|for|since|from|until|till|to|during|last|this|next|and|through)\s*$/i.test(before) || /^\s*(?:to|until|till|through|and|[-\u2010-\u2015]|\d)/i.test(after);
      if (!dated) return null;
    }
    return { kind: "month", year: null, month: monthOf(word), day: null };
  });
  // 2026
  scan(/\b(20\d{2})\b/, (m) => ({ kind: "year", year: Number(m[1]), month: null, day: null }));

  return found.sort((a, b) => a.at - b.at);
}

/** Where a point starts and ends, once it has a year. */
function bounds(p: Point, year: number, asOf: IsoDate): { from: IsoDate; to: IsoDate } {
  if (p.kind === "today") return { from: asOf, to: asOf };
  if (p.kind === "year") return { from: `${year}-01-01`, to: `${year}-12-31` };
  const month = p.month ?? 1;
  if (p.kind === "month") return { from: `${year}-${pad(month)}-01`, to: `${year}-${pad(month)}-${pad(lastDay(year, month))}` };
  const day = Math.min(p.day ?? 1, lastDay(year, month));
  const d = `${year}-${pad(month)}-${pad(day)}`;
  return { from: d, to: d };
}

function nameOf(p: Point, year: number, asOf: IsoDate): string {
  if (p.kind === "today") return "today";
  if (p.kind === "year") return String(year);
  const month = MONTHS[(p.month ?? 1) - 1] ?? "";
  if (p.kind === "month") return `${month} ${year}`;
  const { from } = bounds(p, year, asOf);
  return from === asOf ? "today" : `${month.slice(0, 3)} ${Number(from.slice(8, 10))}, ${year}`;
}

/** Joins two points into one range: "to", "until", "through", a dash, or "and". */
const JOIN = /^\s*,?\s*(?:to|until|till|til|through|thru|up\s+to|up\s+until|upto|and|hanggang|[-\u2010-\u2015~&+])\s*(?:the\s+)?$/i;
/** Between the months of a list: "june, july and august", "june july august". */
const LISTED = /^\s*,?\s+$|^\s*,\s*$/;

const COUNTS: Readonly<Record<string, number>> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, couple: 2, few: 3,
  isang: 1, dalawang: 2, tatlong: 3, apat: 4, limang: 5, anim: 6,
};
const COUNT = Object.keys(COUNTS).join("|");
const NTH: Readonly<Record<string, number>> = { first: 1, "1st": 1, second: 2, "2nd": 2, third: 3, "3rd": 3, fourth: 4, "4th": 4 };

/**
 * A period in the words every reader of one knows: "the last three months"
 * with its number as a figure, "previous month" and "nakaraang buwan" as last
 * month, "the second quarter" as q2. "The past month" is the last thirty
 * days, as "the past week" is the last seven; "past month" alone, or beside
 * this month, is the month before this one.
 */
export function plainPeriod(text: string): string {
  const unit: Readonly<Record<string, string>> = { araw: "days", linggo: "weeks", buwan: "months", taon: "years" };
  const beside = /\b(?:this|current|ngayong)\s+(?:month|year|buwan|taon)\b/i.test(text);
  return text
    .replace(new RegExp(String.raw`\b(last|past|previous|recent)\s+(?:(?:a\s+)?(${COUNT})(?:\s+of)?)\s+(days?|weeks?|months?|years?)\b`, "gi"), (_, lead: string, n: string, of: string) => `${lead} ${COUNTS[n.toLowerCase()] ?? 1} ${of}`)
    .replace(new RegExp(String.raw`\b(?:nakaraang|nakalipas\s+na)\s+(\d{1,2}|${COUNT})\s+(?:na\s+)?(araw|linggo|buwan|taon)\b`, "gi"), (_, n: string, of: string) => `last ${COUNTS[n.toLowerCase()] ?? n} ${unit[of.toLowerCase()] ?? of}`)
    .replace(/\b(?:nakaraang|noong\s+isang|nung\s+isang)\s+(linggo|buwan|taon)\b/gi, (_, of: string) => `last ${(unit[of.toLowerCase()] ?? of).slice(0, -1)}`)
    .replace(/\bngayong\s+(linggo|buwan|taon)\b/gi, (_, of: string) => `this ${(unit[of.toLowerCase()] ?? of).slice(0, -1)}`)
    .replace(/\bkahapon\b/gi, "yesterday")
    // "1 to 15 june", "1st-15th of june 2026": the month ahead of its days, as every reader of days has it.
    .replace(new RegExp(String.raw`\b(\d{1,2})(?:st|nd|rd|th)?\s*(?:to|-|until|till|through)\s*(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(${MONTH.slice(1, -1)})\b(?:,?\s+(20\d{2})\b)?`, "gi"), (_, a: string, b: string, m: string, y: string | undefined) => `${m} ${a} to ${b}${y ? ` ${y}` : ""}`)
    .replace(/\b(the|this|over)\s+past\s+(month|year)\b/gi, (said: string, lead: string, of: string) => (beside ? said : `${lead} last ${/month/i.test(of) ? "30 days" : "12 months"}`))
    .replace(/\b(?:previous|past)\s+month\b/gi, "last month")
    .replace(/\bpast\s+(year|quarter)\b/gi, "last $1")
    .replace(/\bweek\s+([1-4])\s+(?=of\b|in\b)/gi, (_, n: string) => `${["first", "second", "third", "fourth"][Number(n) - 1] ?? "first"} week `)
    .replace(/\b(first|second|third|fourth|1st|2nd|3rd|4th)\s+quarter\b/gi, (_, n: string) => `q${NTH[n.toLowerCase()] ?? 1}`)
    .replace(/\b(?:last|final)\s+quarter\s+of\s+(?=20\d{2}|(?:last|this|the)\s+year)/gi, "q4 of ");
}

/** Asking about what is still to come, where "until december" ends a plan and not a record. */
const AHEAD = /\b(?:can|could|will|would|should|going\s+to|gonna|left|remaining|enough|safe|last\s+me|budget|plan(?:s|ned)?|due|how\s+(?:long|many\s+days))\b/i;

/**
 * Part of a year or a month, or the days up to one: "the first half of
 * 2026", "the second week of july", "15 july", "until july", "june onwards".
 * Null when the words name none of these. A part that has not begun is last
 * year's, as a month named alone is.
 */
export function partIn(said: string, asOf: IsoDate): Span | null {
  const text = plainPeriod(said);
  const thisYear = Number(asOf.slice(0, 4));
  const thisMonth = Number(asOf.slice(5, 7));
  const written = /\b(20\d{2})\b/.exec(text)?.[1];
  const year = written ? Number(written) : /\b(?:last|previous)\s+year\b/i.test(text) ? thisYear - 1 : thisYear;
  const yearSaid = year !== thisYear || written !== undefined || /\bthis\s+year\b/i.test(text);
  const short = (d: IsoDate): string => `${(MONTHS[Number(d.slice(5, 7)) - 1] ?? "").slice(0, 3)} ${Number(d.slice(8, 10))}`;
  const days = (y: number, m: number, a: number, b: number): Span => {
    const [from, to] = [`${y}-${pad(m)}-${pad(a)}`, `${y}-${pad(m)}-${pad(Math.min(b, lastDay(y, m)))}`];
    return { from, to, name: `${short(from)} to ${short(to)} ${y}` };
  };
  /** The month a part is of: named, "last month", or this one; the latest that has begun when no year is said. */
  const monthSaid = (word: string): { readonly y: number; readonly m: number } => {
    if (/^(?:last|previous)/i.test(word)) return thisMonth === 1 ? { y: thisYear - 1, m: 12 } : { y: thisYear, m: thisMonth - 1 };
    if (/month$/i.test(word)) return { y: thisYear, m: thisMonth };
    const m = monthOf(word);
    return { y: !yearSaid && m > thisMonth ? year - 1 : year, m };
  };
  const OF_MONTH = String.raw`((?:this|last|previous|the)\s+month|${MONTH.slice(1, -1)})\b`;

  const half = new RegExp(String.raw`\b(first|1st|second|2nd)\s+half\s+of\s+(?:${OF_MONTH}|(?:(?:the|this|last|previous)\s+)?year\b|20\d{2}\b)`, "i").exec(text);
  if (half) {
    const second = NTH[(half[1] ?? "").toLowerCase()] === 2;
    if (half[2]) {
      const { y, m } = monthSaid(half[2]);
      return second ? days(y, m, 16, 31) : days(y, m, 1, 15);
    }
    const y = !yearSaid && second && thisMonth < 7 ? year - 1 : year;
    return second ? { from: `${y}-07-01`, to: `${y}-12-31`, name: `July ${y} to December ${y}` } : { from: `${y}-01-01`, to: `${y}-06-30`, name: `January ${y} to June ${y}` };
  }

  const week = new RegExp(String.raw`\b(first|second|third|fourth|1st|2nd|3rd|4th|last)\s+week\s+(?:of|in)\s+${OF_MONTH}`, "i").exec(text);
  if (week?.[1] && week[2]) {
    const { y, m } = monthSaid(week[2]);
    const n = NTH[week[1].toLowerCase()];
    return n ? days(y, m, (n - 1) * 7 + 1, n * 7) : days(y, m, lastDay(y, m) - 6, 31);
  }

  // "Two months ago", "a year ago", "the month before last": that whole one.
  const ago = new RegExp(String.raw`\b(\d{1,2}|an?|${COUNT})\s+(month|year)s?\s+ago\b`, "i").exec(text);
  const back = /\b(month|year)\s+before\s+last\b/i.exec(text);
  if (ago?.[1] && ago[2] ? !/\bsince\s*$/i.test(text.slice(0, ago.index)) : back !== null) {
    const n = back ? 2 : (COUNTS[(ago?.[1] ?? "").toLowerCase()] ?? (/^an?$/i.test(ago?.[1] ?? "") ? 1 : Number(ago?.[1])));
    if (/year/i.test(back?.[1] ?? ago?.[2] ?? "")) return { from: `${thisYear - n}-01-01`, to: `${thisYear - n}-12-31`, name: String(thisYear - n) };
    const at = thisYear * 12 + thisMonth - 1 - n;
    const [y, m] = [Math.floor(at / 12), (at % 12) + 1];
    return { from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(lastDay(y, m))}`, name: `${MONTHS[m - 1] ?? ""} ${y}` };
  }

  const points = pointsIn(text, asOf);
  const one = points.length === 1 ? points[0] : undefined;
  if (!one || one.kind === "today") return null;
  const start = (): number => (one.year === null && one.month !== null && `${thisYear}-${pad(one.month)}-${pad(one.day ?? 1)}` > asOf ? thisYear - 1 : (one.year ?? thisYear));
  const before = text.slice(0, one.at);
  if (/\b(?:until|till|til|up\s+to|upto|up\s+until|hanggang)\s*(?:the\s+end\s+of\s+)?$/i.test(before) && !AHEAD.test(text) && one.kind !== "year") {
    const y = start();
    const { to } = bounds(one, y, asOf);
    return { from: `${y}-01-01`, to, name: `January ${y} to ${one.kind === "month" ? `${MONTHS[(one.month ?? 1) - 1] ?? ""} ${y}` : short(to)}` };
  }
  if ((/\b(?:starting|beginning)\s*(?:from\s*)?$/i.test(before) || /^\s*(?:onwards?|forward|up\s+to\s+now)\b/i.test(text.slice(one.end))) && !AHEAD.test(text)) {
    const y = start();
    return { from: bounds(one, y, asOf).from, to: asOf, name: `${nameOf(one, y, asOf)} to today` };
  }
  if (one.kind === "day") {
    const y = start();
    const d = bounds(one, y, asOf).from;
    return { from: d, to: d, name: /^yesterday$/i.test(text.slice(one.at, one.end)) ? "yesterday" : y === thisYear ? short(d) : `${short(d)}, ${y}` };
  }
  return null;
}

/**
 * The days a question about plans means. Plans are ahead, so "january" said in
 * December is the one to come, "this week" runs to its Sunday and a range is
 * not stopped at today: a PDF of the plans for January was last January's,
 * with nothing in it (23 December 2026). With no year said, the nearer one.
 */
export function aheadIn(said: string, asOf: IsoDate): { readonly from: IsoDate; readonly to: IsoDate } | null {
  const text = plainPeriod(said);
  const [year, month] = [Number(asOf.slice(0, 4)), Number(asOf.slice(5, 7))];
  const whole = (y: number, m: number, last = m, lastYear = y): { from: IsoDate; to: IsoDate } => ({ from: `${y}-${pad(m)}-01`, to: `${lastYear}-${pad(last)}-${pad(lastDay(lastYear, last))}` });
  const after = (n: number): { y: number; m: number } => ({ y: Math.floor((year * 12 + month - 1 + n) / 12), m: ((year * 12 + month - 1 + n) % 12) + 1 });

  const run = new RegExp(String.raw`\b(?:next|coming|following|susunod\s+na)\s+(\d{1,2}|${COUNT})\s+(day|week|month|year)s?\b`, "i").exec(text);
  if (run?.[1] && run[2]) {
    const n = COUNTS[run[1].toLowerCase()] ?? Number(run[1]);
    if (/day|week/i.test(run[2])) return { from: asOf, to: shift(asOf, /week/i.test(run[2]) ? n * 7 : n) };
    const end = after(/year/i.test(run[2]) ? n * 12 : n);
    return { from: asOf, to: `${end.y}-${pad(end.m)}-${pad(Math.min(Number(asOf.slice(8, 10)), lastDay(end.y, end.m)))}` };
  }
  const one = /\b(this|next|current|coming|following)\s+(weekend|week|month|year)\b/i.exec(text);
  const day = /\b(today|tonight|tomorrow|bukas)\b/i.exec(text);
  if (one?.[1] && one[2] && !/\b(?:this|current)\b/i.test(one[1])) {
    const next = after(1);
    if (/month/i.test(one[2])) return whole(next.y, next.m);
    if (/year/i.test(one[2])) return whole(year + 1, 1, 12);
  }
  if (one?.[1] && one[2] && /week/i.test(one[2])) {
    const monday = shift(asOf, -((new Date(`${asOf}T00:00:00Z`).getUTCDay() + 6) % 7) + (/next|following/i.test(one[1]) ? 7 : 0));
    return /weekend/i.test(one[2]) ? { from: shift(monday, 5), to: shift(monday, 6) } : { from: monday, to: shift(monday, 6) };
  }

  /** A year later or earlier, whichever is nearer to today. */
  const nearest = (span: { from: IsoDate; to: IsoDate }): { from: IsoDate; to: IsoDate } => {
    const moved = (by: number): { from: IsoDate; to: IsoDate } => {
      const at = (d: IsoDate): IsoDate => {
        const [y, m, of] = [Number(d.slice(0, 4)) + by, Number(d.slice(5, 7)), Number(d.slice(8, 10))];
        return `${y}-${pad(m)}-${pad(of >= lastDay(y - by, m) ? lastDay(y, m) : Math.min(of, lastDay(y, m)))}`;
      };
      return { from: at(span.from), to: at(span.to) };
    };
    const days = (a: IsoDate, b: IsoDate): number => (Date.parse(b) - Date.parse(a)) / 86_400_000;
    const away = (s: { from: IsoDate; to: IsoDate }): number => (s.from > asOf ? days(asOf, s.from) : s.to < asOf ? days(s.to, asOf) : 0);
    return [moved(1), moved(0), moved(-1)].reduce((best, s) => (away(s) < away(best) ? s : best));
  };
  const written = /\b20\d{2}\b/.test(text) || /\b(?:this|last|previous)\s+year\b/i.test(text);
  const range = spanIn(text, asOf);
  if (range) return written || range.from === asOf ? { from: range.from, to: range.to } : nearest(range);

  const points = pointsIn(text, asOf);
  const point = points.length === 1 ? points[0] : undefined;
  if (point && point.kind !== "today") {
    const found = bounds(point, point.year ?? year, asOf);
    const span = point.year === null ? nearest(found) : found;
    // "Until december", "by january 15": from this month to it.
    return /\b(?:until|till|til|up\s+to|upto|through|by|before|hanggang)\s*(?:the\s+end\s+of\s+)?$/i.test(text.slice(0, point.at)) && span.to > asOf ? { from: `${asOf.slice(0, 7)}-01`, to: span.to } : span;
  }
  if (day) {
    const d = /today|tonight/i.test(day[0]) ? asOf : shift(asOf, 1);
    return { from: d, to: d };
  }
  return null;
}

/**
 * The range a sentence names, or null when it names none. "since X" and
 * "from X onwards" run to today.
 */
export function spanIn(text: string, asOf: IsoDate): Span | null {
  const thisYear = Number(asOf.slice(0, 4));

  /*
   * Days of one month, the month said once: "september 1 to 19", "sept
   * 1-19, 2026", "1 to 19 september". The second end is a bare number, which
   * no reader of points takes for a date on its own (28 September 2026: "an
   * account statement september 1 to 19" was made for September so far).
   */
  const run = String.raw`\s*(?:to|until|till|thru|through|-|[\u2010-\u2015]|~|hanggang)\s*`;
  const monthFirst = new RegExp(String.raw`\b${MONTH}\.?\s+(\d{1,2})(?:st|nd|rd|th)?${run}(\d{1,2})(?:st|nd|rd|th)?\b(?!\s*(?:${MONTH.slice(1, -1)})\b)(?:,?\s+(20\d{2}))?`, "i").exec(text);
  const dayFirst = new RegExp(String.raw`\b(\d{1,2})(?:st|nd|rd|th)?${run}(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?${MONTH}\b(?:,?\s+(20\d{2}))?`, "i").exec(text);
  const days = monthFirst
    ? { month: monthOf(monthFirst[1] ?? ""), a: Number(monthFirst[2]), b: Number(monthFirst[3]), year: monthFirst[4] ? Number(monthFirst[4]) : null }
    : dayFirst
      ? { month: monthOf(dayFirst[3] ?? ""), a: Number(dayFirst[1]), b: Number(dayFirst[2]), year: dayFirst[4] ? Number(dayFirst[4]) : null }
      : null;
  if (days && days.month > 0 && days.a >= 1 && days.b >= 1 && days.a <= 31 && days.b <= 31 && days.a !== days.b) {
    // No year said: the most recent such month that has begun.
    let year = days.year ?? thisYear;
    if (days.year === null && `${year}-${pad(days.month)}-01` > asOf) year -= 1;
    const [lo, hi] = days.a < days.b ? [days.a, days.b] : [days.b, days.a];
    const end = lastDay(year, days.month);
    const from = `${year}-${pad(days.month)}-${pad(Math.min(lo, end))}`;
    const to = `${year}-${pad(days.month)}-${pad(Math.min(hi, end))}`;
    const short = (MONTHS[days.month - 1] ?? "").slice(0, 3);
    return { from, to, name: `${short} ${Number(from.slice(8, 10))} to ${Number(to.slice(8, 10))}, ${year}` };
  }

  const points = pointsIn(text, asOf);

  const between = (i: number): string => text.slice(points[i]?.end ?? 0, points[i + 1]?.at ?? 0);
  const months = (i: number): boolean => points[i]?.kind === "month" && points[i + 1]?.kind === "month";
  for (let i = 0; i + 1 < points.length; i += 1) {
    // "June, july, august": the months one after another, with no word between them.
    if (!JOIN.test(between(i)) && !(months(i) && LISTED.test(between(i)))) continue;
    // A list runs from its first to its last: "june, july and august" left June out.
    let first = i;
    let last = i + 1;
    while (first > 0 && months(first - 1) && LISTED.test(between(first - 1))) first -= 1;
    while (months(last) && (LISTED.test(between(last)) || JOIN.test(between(last)))) last += 1;
    const a = points[first];
    const b = points[last];
    if (!a || !b) continue;
    // Nothing to join: "today and today", or the same point twice.
    if (a.kind === "today" && b.kind === "today") continue;

    // Each end takes a year: its own, or the other end's, or this one.
    let yearB = b.year ?? (b.kind === "today" ? thisYear : (a.year ?? thisYear));
    let yearA = a.year ?? (a.kind === "today" ? thisYear : yearB);
    let from = bounds(a, yearA, asOf).from;
    let to = bounds(b, yearB, asOf).to;
    // Neither end names a year: "from august to may" is May to August, as it always was.
    const anyYear = a.year !== null || b.year !== null;
    /*
     * Across New Year, with no year said: "from december to january" asked in
     * January is December just gone to this January. It was read as January
     * to December of the new year (2 November 2026, testing 15 January 2027).
     * A range wholly after this month is last year's: what was spent then.
     */
    const nowMonth = Number(asOf.slice(5, 7));
    const dated = (p: typeof a): boolean => p.year === null && p.kind !== "today" && p.kind !== "year" && p.month !== null;
    if (!anyYear && dated(a) && dated(b) && a.month !== null && b.month !== null) {
      if (a.month > b.month && a.month > nowMonth && b.month <= nowMonth) {
        yearA = thisYear - 1;
        yearB = thisYear;
      } else if (Math.min(a.month, b.month) > nowMonth) {
        yearA = thisYear - 1;
        yearB = thisYear - 1;
      }
      from = bounds(a, yearA, asOf).from;
      to = bounds(b, yearB, asOf).to;
    }
    if (to < from && anyYear) {
      if (a.year === null && a.kind !== "today") {
        yearA -= 1;
        from = bounds(a, yearA, asOf).from;
      } else if (b.year === null && b.kind !== "today") {
        yearB += 1;
        to = bounds(b, yearB, asOf).to;
      }
    }
    // Said later first ("this month and last month"): the range runs forward, and so does its name (owner's chat, 1 November 2026).
    if (to < from) {
      [from, to] = [bounds(b, yearB, asOf).from, bounds(a, yearA, asOf).to];
      return { from, to, name: `${nameOf(b, yearB, asOf)} to ${nameOf(a, yearA, asOf)}` };
    }
    return { from, to, name: `${nameOf(a, yearA, asOf)} to ${nameOf(b, yearB, asOf)}` };
  }

  // "since march", "since march 5, 2026", "from march onwards": to today.
  for (const p of points) {
    const before = text.slice(0, p.at);
    const after = text.slice(p.end);
    const since = /\b(?:since|simula|mula)\s*$/i.test(before);
    const onwards = /\bfrom\s*$/i.test(before) && /^\s*(?:on|onwards?|forward|until\s+now|to\s+now)\b/i.test(after);
    if ((since || onwards) && p.kind !== "today") {
      const year = p.year ?? thisYear;
      const from = bounds(p, year, asOf).from;
      if (from <= asOf) return { from, to: asOf, name: `${nameOf(p, year, asOf)} to today` };
    }
  }
  return null;
}
