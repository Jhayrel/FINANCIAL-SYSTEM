/**
 * "Why is 18 red?", "why is 18 so red", "look at my screen, the 18 is so
 * red", "I mean December 18": the shade of a day on the Insights calendar.
 *
 * The owner, 23 December 2026, with Insights open behind the chat. The
 * assistant said "18 is red because it is part of a record number", then that
 * the data does not say, and read the screenshot sent to show it as a receipt.
 * The shade is this app's own: how much went out that day, against the
 * biggest day of the month. So it is worked out here, by the same rule the
 * calendar is drawn with (`heatOf`), and never guessed at.
 */
import { daysInMonth, formatMedium, makeDate, monthName, MONTH_NAMES_SHORT } from "./dates";
import type { Centavos } from "./money";
import { costOf, incomeOf } from "./totals";
import type { IsoDate, Transaction } from "./types";

/** How dark a day is drawn, 0 for nothing out, 4 for the biggest day of its month and any close to it. */
export const heatOf = (spent: Centavos, biggest: Centavos): number => (spent <= 0 ? 0 : Math.min(4, Math.ceil((spent / Math.max(1, biggest)) * 4)));

/** What went out and what came in on each day of a month, as the calendar counts them. */
export function calendarDays(transactions: readonly Transaction[], month: string): { readonly spent: ReadonlyMap<IsoDate, Centavos>; readonly came: ReadonlyMap<IsoDate, Centavos> } {
  const prefix = month.slice(0, 7);
  const spent = new Map<IsoDate, Centavos>();
  const came = new Map<IsoDate, Centavos>();
  for (const t of transactions) {
    if (!t.date.startsWith(prefix)) continue;
    const cost = costOf(t);
    if (cost > 0) spent.set(t.date, (spent.get(t.date) ?? 0) + cost);
    const got = incomeOf(t);
    if (got > 0) came.set(t.date, (came.get(t.date) ?? 0) + got);
  }
  return { spent, came };
}

/** What the colours of the app mean, for a question about one that is not a day's. The assistant is handed it whenever a colour is asked about. */
export const COLOUR_GUIDE = [
  "What the colours in this app mean, on every screen:",
  "- Red: money that went out, a figure below zero, or a limit that has been passed.",
  "- Green: money that came in, a limit still kept, and the button or choice that is on.",
  "- Amber: a debt, or a limit nearly reached.",
  "- Grey: a transfer between their own accounts, which is neither gained nor lost.",
  "- On the Insights calendar each day is shaded red by what went out on it: the more, the redder, measured against the biggest day of that month. A green dot is money that came in that day, and a ring is today.",
  "A record number such as #0123 is a button that opens its entry; it is never a reason for a colour.",
].join("\n");

export interface DayColourAsk {
  /** The day asked about; null when it is about the colours themselves. */
  readonly day: IsoDate | null;
}

export interface Shown {
  /** The month the calendar on Insights shows, YYYY-MM, when that screen is open or was the last one. */
  readonly month?: string | null;
  /** The one day picked on it. */
  readonly day?: IsoDate | null;
}

const COLOUR = /\b(?:reds?|redder|reddest|reddish|pink(?:ish)?|dark(?:er|est)?|lighter|lightest|paler?|white|blank|bright(?:er|est)?|colou?r(?:ed|s|ing)?|shad(?:e|ed|es|ing)|highlight(?:ed|s)?|pula(?:ng)?|mapula|kapula|kulay|green|dot|dots|ring(?:ed)?|circled?|outlined?)\b/i;
/** The words that ask, or point: "why", "what does", "look at", a question mark. */
const ASKS = /\?|\b(?:why|what|whats|what's|how\s+come|explain|meaning|means?|look|see|tell\s+me|bakit|ano|anong|tignan|tingnan)\b/i;
const MONTHS = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";

const monthOf = (word: string): number => MONTH_NAMES_SHORT.findIndex((m) => m.toLowerCase() === word.slice(0, 3).toLowerCase()) + 1;

/** The day of the month a sentence names, with its month and year when said. A price, a share, a count of days and a record number are none. */
function dayNamed(text: string): { readonly day: number; readonly month: number | null; readonly year: number | null } | null {
  const both = new RegExp(`\\b(${MONTHS})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(20\\d\\d))?`, "i").exec(text);
  if (both) return { day: Number(both[2]), month: monthOf(both[1] ?? ""), year: both[3] ? Number(both[3]) : null };
  const turned = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTHS})\\b(?:,?\\s+(20\\d\\d))?`, "i").exec(text);
  if (turned) return { day: Number(turned[1]), month: monthOf(turned[2] ?? ""), year: turned[3] ? Number(turned[3]) : null };
  const alone = /(?<![₱#\d.,/-])(?<!\b(?:php|p|entry|record|no|number)\s)\b(\d{1,2})(?:st|nd|rd|th)?\b(?!\s*(?:%|percent|pesos?|php|k\b|days?|weeks?|months?|times|entries|x\b)|[.,/-]?\d)/i.exec(text);
  return alone ? { day: Number(alone[1]), month: null, year: null } : null;
}

/** That day in the month on the screen, else in the last one with such a day that has begun. */
function placed(named: { readonly day: number; readonly month: number | null; readonly year: number | null }, shown: Shown, asOf: IsoDate): IsoDate | null {
  const here = (shown.month ?? asOf).slice(0, 7);
  let year = named.year ?? Number(here.slice(0, 4));
  const month = named.month ?? Number(here.slice(5, 7));
  if (named.month !== null && named.year === null && !shown.month && makeDate(year, month, 1) > asOf) year -= 1;
  if (named.day < 1 || named.day > daysInMonth(year, month)) return null;
  return makeDate(year, month, named.day);
}

/** Whether a message asks why a day, or something else, is the colour it is. */
export const asksOfColour = (text: string): boolean => COLOUR.test(text) && ASKS.test(text);

/**
 * The day whose colour is asked about. `before` holds their messages, the
 * newest first, so "I mean December 18" after "why is 18 so red?" is the same
 * question. Null when the message is about something else that has a colour.
 */
export function readDayColour(text: string, before: readonly string[], shown: Shown, asOf: IsoDate): DayColourAsk | null {
  const said = text.trim();
  if (said.length > 160) return null;
  if (asksOfColour(said)) {
    // "Why is my balance red", "why is food red in the budget": another thing's colour.
    if (/\b(?:balance|wallet|budget|limit|bar|card|button|bell|badge|net\s+worth|shoes?|shirt|dress|bag|phone|car|paint|wine|horse)\b/i.test(said) && !/\b(?:calendar|day|insights?)\b/i.test(said)) return null;
    const named = dayNamed(said);
    if (named) {
      const day = placed(named, shown, asOf);
      return day ? { day } : null;
    }
    if (/\b(?:this|that|the)\s+(?:day|one|date)\b|\b(?:it|this|that)\b/i.test(said) && shown.day) return { day: shown.day };
    return /\b(?:calendar|days?|dates?|insights?)\b/i.test(said) || /\bcolou?rs\b|\bmga\s+kulay\b/i.test(said) ? { day: null } : null;
  }
  // Only a day, after a question about a day's colour: "means december 18", "i mean the 18th", "what about the 5th?", "and 12?"
  const last = before.find((t) => t.trim() !== "" && !t.trim().startsWith("//"));
  if (!last || !asksOfColour(last) || readDayColour(last, [], shown, asOf) === null) return null;
  const rest = /^(?:no,?\s+|(?:i\s+)?means?\s+|meaning\s+|like\s+|and\s+|how\s+about\s+|what\s+about\s+|about\s+|ibig\s+kong\s+sabihin\s+)*(.+?)[?.!]*$/i.exec(said)?.[1] ?? said;
  const named = dayNamed(rest);
  if (!named) return null;
  const only = rest.replace(new RegExp(`\\b(?:${MONTHS})\\b\\.?|\\b20\\d\\d\\b|\\b\\d{1,2}(?:st|nd|rd|th)?\\b|\\b(?:the|on|of|day|date|ang|yung)\\b|[,\\s]`, "gi"), "");
  if (only !== "") return null;
  const day = placed(named, shown, asOf);
  return day ? { day } : null;
}

const numbered = (t: Transaction): string => `#${String(t.recordNumber).padStart(4, "0")}`;

const SHADES = ["no shade", "a light shade", "a medium shade", "a deep shade", "the deepest shade"] as const;

/** Which place a day holds among the month's days, the biggest first. */
function placeOf(day: IsoDate, spent: ReadonlyMap<IsoDate, Centavos>): number {
  const mine = spent.get(day) ?? 0;
  return [...spent.values()].filter((v) => v > mine).length + 1;
}

const nth = (n: number): string => `${n}${n % 100 > 10 && n % 100 < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

export interface DayColour {
  readonly day: IsoDate;
  readonly spent: Centavos;
  readonly came: Centavos;
  readonly heat: number;
  readonly place: number;
  readonly days: number;
  /** The month's biggest day, when it is another one. */
  readonly biggest: { readonly date: IsoDate; readonly spent: Centavos } | null;
  /** What the day's money went to, the biggest first. */
  readonly rows: readonly Transaction[];
  readonly ahead: boolean;
}

/** Everything the shade of one day comes from. */
export function dayColour(transactions: readonly Transaction[], day: IsoDate, asOf: IsoDate): DayColour {
  const { spent, came } = calendarDays(transactions, day);
  const top = [...spent].sort((a, b) => b[1] - a[1])[0];
  const mine = spent.get(day) ?? 0;
  return {
    day,
    spent: mine,
    came: came.get(day) ?? 0,
    heat: day > asOf ? 0 : heatOf(mine, top?.[1] ?? 0),
    place: placeOf(day, spent),
    days: spent.size,
    biggest: top && top[0] !== day ? { date: top[0], spent: top[1] } : null,
    rows: transactions.filter((t) => t.date === day && costOf(t) > 0).sort((a, b) => costOf(b) - costOf(a)),
    ahead: day > asOf,
  };
}

/** The answer in the device's own words: the reason first, then what the day's money went to. */
export function dayColourWords(c: DayColour, money: (v: Centavos) => string): string {
  const month = monthName(Number(c.day.slice(5, 7)));
  const date = formatMedium(c.day);
  const cameLine = c.came > 0 ? `The **${money(c.came)}** that came in that day does not change the shade. It is the green dot on it.` : "";
  if (c.ahead) return `**${date}** is still ahead, so nothing is counted on it yet. A day is shaded by what went out on it.`;
  if (c.spent === 0) return [`**${date}** has no red on it: nothing went out that day.`, cameLine].filter(Boolean).join(" ");
  const rank =
    c.place === 1
      ? c.days > 1
        ? `the most of any day in ${month}`
        : `the only day in ${month} with money out so far`
      : `the ${nth(c.place)} biggest of the ${c.days} days in ${month} with money out`;
  const first =
    c.place === 1
      ? `**${date}** is the reddest day because more went out on it than on any other: **${money(c.spent)}**, ${rank}.`
      : `**${date}** has ${SHADES[c.heat]} of red because **${money(c.spent)}** went out on it, ${rank}.${c.biggest ? ` The reddest is ${formatMedium(c.biggest.date)}, with ${money(c.biggest.spent)}.` : ""}`;
  const shown = c.rows.slice(0, 5);
  const rest = c.rows.slice(5);
  const list = shown.map((t) => `- ${t.item || t.description || t.category}${t.item && t.description && t.description !== t.item ? `, ${t.description}` : ""}: ${money(costOf(t))} (${numbered(t)})`);
  if (rest.length > 0) list.push(`- ${rest.length} more: ${money(rest.reduce((sum, t) => sum + costOf(t), 0))}`);
  return [
    first,
    ...(list.length > 0 ? ["", "What it went to:", ...list] : []),
    "",
    ["On the Insights calendar a day gets redder the more went out on it, against the biggest day of its month. It is not an error.", cameLine].filter(Boolean).join(" "),
  ].join("\n");
}

/** The month's reddest days, for "what do the colours mean" and for the screen's own report. */
export function reddestDays(transactions: readonly Transaction[], month: string, most = 3): readonly { readonly date: IsoDate; readonly spent: Centavos }[] {
  return [...calendarDays(transactions, month).spent]
    .sort((a, b) => b[1] - a[1])
    .slice(0, most)
    .map(([date, spent]) => ({ date, spent }));
}

/** The colours themselves, in the device's words. */
export function calendarColourWords(transactions: readonly Transaction[], month: string, money: (v: Centavos) => string): string {
  const top = reddestDays(transactions, month);
  return [
    "On the Insights calendar each day is shaded by what went out on it: **the redder, the more**, measured against the biggest day of that month. A day with no red had nothing go out.",
    "",
    "- Green dot: money came in that day",
    "- Ring: today",
    ...(top.length > 0
      ? ["", `The reddest in ${monthName(Number(month.slice(5, 7)))}: ${top.map((d) => `**${formatMedium(d.date)}** with ${money(d.spent)}`).join(", ")}.`]
      : []),
  ].join("\n");
}

/** The same, for the model that writes the answer. */
export function dayColourWorked(c: DayColour, money: (v: Centavos) => string): string {
  return [
    `They ask about the colour of a day on the Insights calendar: ${formatMedium(c.day)}. It is about that day, not about a record number.`,
    dayColourWords(c, money),
    "Say why in the first sentence, then what the money went to, and whether that day stands out for one big purchase or for many small ones. Do not say that anything is wrong.",
    COLOUR_GUIDE,
  ].join("\n");
}
