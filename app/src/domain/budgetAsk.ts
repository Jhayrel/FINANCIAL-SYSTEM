/**
 * Setting a budget from the chat.
 *
 * It used to be refused: "Budgets are set on the Budget screen, not here." The
 * owner asked on 2026-09-17 for the assistant to be able to change everything
 * except Settings, and a budget is not a setting. So the chat reads the
 * request, works out the change with the Budget screen's own rules
 * (`budgetLock.ts`: a running month changes freely, a closed month only as a
 * correction with a reason, every change kept in the month's history), and
 * shows it on a card to apply.
 *
 *   "set my budget to 8000"                     spending, this month
 *   "set bills budget for october to 2500"      bills and subscriptions
 *   "limit food to 3000 for the rest of the year"
 *   "same budget as last month"
 */

import { budgetForMonth, budgetForYear } from "./budget";
import { monthLock, revisionSummary, saveLimit, saveTracks, type SaveOutcome } from "./budgetLock";
import type { PlanScope } from "./budgetView";
import { MONTH_NAMES } from "./dates";
import { limitable } from "./kinds";
import { formatMoney, parseAmount, type Centavos } from "./money";
import type { Budgets, IsoDate, ReferenceLists } from "./types";

export type BudgetAsk = (
  | {
      readonly kind: "tracks";
      readonly year: number;
      readonly month: number;
      readonly spending?: Centavos | undefined;
      readonly billsSubs?: Centavos | undefined;
      readonly scope: PlanScope;
      /** The figures are changes to what is set ("raise spending by 1000"), signed, not the new amounts. */
      readonly by?: boolean | undefined;
      /**
       * The whole month, bills and spending together ("14000 all total",
       * "make it equal to 14000"): bills stay as set, or as planned, and
       * spending takes the rest. 13 October 2026: "equal to 14000" made
       * PHP 14,000.00 of spending and PHP 0.00 for bills, three times.
       */
      readonly total?: Centavos | undefined;
      /** The bills to keep inside a total when the month has none set: the usual plan's. */
      readonly billsHint?: Centavos | undefined;
    }
  | { readonly kind: "copy"; readonly year: number; readonly month: number; readonly scope: PlanScope }
  | {
      readonly kind: "limit";
      readonly year: number;
      readonly month: number;
      readonly name: string;
      readonly value: Centavos;
      readonly scope: PlanScope;
      /** The figure is a change to the limit set ("raise my food limit by 500"), signed, not the new limit. */
      readonly by?: boolean | undefined;
    }
) & {
  /** The last month of a range ("September to December"), written month by month. */
  readonly toMonth?: number | undefined;
};

/** The whole month's figure, bills inside it: "14000 all total", "equal to 14000", "14k overall". */
const TOTAL = /\b(?:all\s+total|in\s+total|total(?:ling|ing)?|overall|all[- ]in|in\s+all|altogether|equal(?:s|ling|ing)?(?:\s+to)?|lahat\s+lahat|kabuuan)\b/i;

/**
 * A follow-up that remakes the budget just shown at another figure: "make it
 * 14000", "make it equal to 14000", "make me a card equal to that 14000"
 * (13 October 2026, each sent to the entry editor or read as spending
 * alone). The figure is the month's total; the caller checks a budget card
 * or proposal is just above, and finds the month from it.
 */
export function readBudgetTotal(said: string): Centavos | null {
  const text = respell(said).toLowerCase();
  if (text.split(/\s+/).length > 24 || asksRatherThanTells(said)) return null;
  // A record named is an entry to change, never a budget: "change #3964 to extra cash" made a PHP 3,964.00 budget (3 November 2026; the respelling drops the "#").
  if (/#\s*\d/.test(said) || /\b(paid|spent|bought|received|bayad|nagastos|from (?:cash|maya|gcash)|#\s*\d)/i.test(text)) return null;
  if (!/\b(make|set|change|put|gawin|card|equal\w*|total\w*|overall|budget|it|that)\b/.test(text)) return null;
  const m = new RegExp(NUM, "i").exec(text.replace(/\b20\d{2}\b/g, " "));
  if (!m?.[1]) return null;
  const value = pesosOf(m[1], m[2]);
  return value >= 100000 ? value : null;
}

const SET = /\b(set|make|change|update|increase|raise|lower|reduce|put|copy|use|same|limit|cap|save|apply|adjust|edit|modify|fix|allocate|assign|decrease|cut)\b/i;

const NUM = String.raw`(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)(\s*k\b)?`;
const BILLS_LABEL = String.raw`(?:bills?(?:\s*(?:and|&|\/|\+|n)\s*subs(?:criptions?)?)?|subscriptions?|subs)`;
const SPENDING_LABEL = String.raw`(?:spending|spend|expenses?|day[- ]to[- ]day)`;

const pesosOf = (digits: string, k: string | undefined): Centavos => {
  const [whole = "0", cents = ""] = digits.replace(/,/g, "").split(".");
  return (Number(whole) * 100 + Number((cents + "00").slice(0, 2))) * (k ? 1000 : 1);
};

/**
 * The two budget lines in one message, each with its own figure.
 *
 * 28 September 2026: "Set October's bills and subscriptions budget to
 * ₱1,641 and spending budget to ₱6,359" made a card with the bills figure
 * and PHP 0.00 for spending, because one figure was read per sentence and
 * the word "bills" decided which line it went to. And the same two lines
 * typed as a form, "Bills and subscriptions: 1641 / Spending: 6359 / Save
 * to: Oct only", has no word "budget" in it and became a PHP 1,641.00
 * spending entry. Each line is read with the figure beside it, either way
 * round ("1641 for bills", "bills: 1641").
 */
export function tracksIn(said: string): { spending?: Centavos; billsSubs?: Centavos } {
  /*
   * An answer that says what to type ("Type set October spending to 27229.51
   * and bills to 1700 to apply it") is read from that sentence alone: the
   * rest of an answer is full of other figures.
   */
  const told = /[^.!?\n]*\bset\b[^.!?\n]*\b(?:spending|spend)\b[^.!?\n]*\bto\s+(?:₱|php\s*)?\d[^!?\n]*?(?=\s+to\s+apply\b|[!?\n]|\.(?!\d)|$)/i.exec(said);
  if (told && told[0].length < said.trim().length) {
    const inside = tracksIn(told[0]);
    if (inside.spending !== undefined) return inside;
  }
  /*
   * A year beside a month or after "in", "of", "for" is a date; anywhere else
   * 2000 to 2099 is money: "bills to 2000" lost its figure (13 October 2026 audit).
   */
  const text = said
    .toLowerCase()
    .replace(new RegExp(String.raw`\b${MONTH_TOKEN}\s+20\d{2}\b`, "g"), (m) => m.replace(/\s+20\d{2}$/, " "))
    .replace(/\b(in|of|for|year|since)\s+20\d{2}\b/g, "$1 ")
    .replace(/\b\d{1,2}\s+months?\b/g, " ")
    /*
     * Figures that are not the budget: "your PHP 1,752.46 safe to spend to the
     * PHP 25,477.05 you have already spent" set spending to what was already
     * spent (19 October 2026).
     */
    .replace(/\bsafe[- ]to[- ]spend\b/g, "safe-figure")
    .replace(/\b(?:already\s+spent|spent\s+so\s+far|have\s+spent|you\s+spent)\b/g, "used")
    /*
     * "set august budget to 9000 bills 1000": the 9000 is the month's whole,
     * and the bills are the figure after their word. It set bills to 9000 and
     * spending to nothing (14 December 2026 chat run). Only when the figure
     * after the label has no label of its own: in "budget 12000 spending 2000
     * bills" each figure is the line after it.
     */
    .replace(
      new RegExp(
        String.raw`(\bbudget\b(?:\s+(?:to|of|is|at|na|sa))?\s*[:=]?\s*(?:₱|php\s*)?[\d,]+(?:\.\d{1,2})?k?)\s+(?=(?:the\s+|my\s+)?(?:${SPENDING_LABEL}|${BILLS_LABEL})\b(?:\s+budget)?\s*[:=]?\s*(?:to\s+|is\s+)?(?:₱|php\s*)?[\d,]+(?:\.\d{1,2})?k?(?![\d,.k])(?!\s*(?:pesos?\s*)?(?:the\s+|my\s+)?(?:${SPENDING_LABEL}|${BILLS_LABEL})\b))`,
        "g",
      ),
      "$1, ",
    );
  // Which way round the figures are written: "12000 spending 2000 bills" or "spending 9000 bills 1500".
  const figureFirst = new RegExp(String.raw`${NUM}\s*(?:pesos?\s*)?(?:the\s+|my\s+)?(?:${SPENDING_LABEL}|${BILLS_LABEL})\b`).exec(text);
  const labelFirst = new RegExp(String.raw`\b(?:${SPENDING_LABEL}|${BILLS_LABEL})\b(?:\s+budget)?\s*[:=]?\s*(?:to\s+|is\s+)?(?:₱|php\s*)?\d`).exec(text);
  const numbersLead = figureFirst !== null && (labelFirst === null || figureFirst.index < labelFirst.index);
  const read = (label: string): Centavos | undefined => {
    /*
     * "12k spending and 2k bills" has no word between: the figure before the
     * label is its own (19 October 2026 audit). Not when the figure follows a
     * label itself: in "spending 9000 bills 1500" the 9000 is spending's.
     */
    const before =
      new RegExp(String.raw`${NUM}\s*(?:pesos?\s*)?(?:for|on|to|sa|as|in|of)\s+(?:the\s+|my\s+|ang\s+)?${label}\b`).exec(text) ??
      new RegExp(
        (numbersLead ? "" : String.raw`(?<!\b(?:${SPENDING_LABEL}|${BILLS_LABEL})(?:\s+budget)?\s*[:=]?\s*(?:to\s+|is\s+)?(?:₱|php\s*)?[\d,.]*)`) +
          String.raw`${NUM}\s*(?:pesos?\s*)?(?:the\s+|my\s+|ang\s+)?${label}\b`,
      ).exec(text);
    if (before?.[1]) return pesosOf(before[1], before[2]);
    const after = new RegExp(String.raw`\b${label}\b(?:\s+budget)?[^\d\n]{0,28}?${NUM}`).exec(text);
    if (after?.[1]) return pesosOf(after[1], after[2]);
    return undefined;
  };
  const billsSubs = read(BILLS_LABEL);
  // "bills and subscriptions spending" is one label, not both.
  const spending = read(SPENDING_LABEL);
  return { ...(spending !== undefined ? { spending } : {}), ...(billsSubs !== undefined ? { billsSubs } : {}) };
}

/** Both lines with a figure each, laid out like a form: a budget, whether or not it says so. */
export function isBudgetForm(said: string): boolean {
  const t = tracksIn(said);
  return t.spending !== undefined && t.billsSubs !== undefined && !/\b(paid|spent|bought|bayad|received)\b/i.test(said);
}
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function figure(text: string): Centavos | null {
  const m = /(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*(k)?\b/i.exec(text);
  if (!m?.[1]) return null;
  const [pesos = "0", cents = ""] = m[1].replace(/,/g, "").split(".");
  const value = (Number(pesos) * 100 + Number((cents + "00").slice(0, 2))) * (m[2] ? 1000 : 1);
  return value;
}

/**
 * A month named in words, whole or cut to three letters, and nothing that
 * merely starts like one: "decide" is not December and "separate" is not
 * September, which the first version of this read them as.
 */
const MONTH_TOKEN = String.raw`(january|february|march|april|may|june|july|august|september|sept|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec)`;

/** Edits between two short words: letters added, dropped or changed. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) {
      next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length]!;
}

const LONG_MONTHS = ["january", "february", "august", "september", "october", "november", "december"];

/**
 * The month and verb misspellings that came in, read as the word.
 *
 * "how about add it to sseptember to december" (26 September 2026) was read
 * as December alone, and "chnage the budget last month" as no request at
 * all. A long month name is matched within an edit or two, but only a word
 * that starts with the same letter, so "remember" never becomes December.
 */
export function respell(text: string): string {
  return text
    .replace(/\b(chnage|chnge|cahnge|chane|chage|chang|chaneg)\b/gi, "change")
    .replace(/\b(udpate|updte|upadte|updat)\b/gi, "update")
    .replace(/\b[a-z]{5,11}\b/gi, (word) => {
      const lower = word.toLowerCase();
      if (LONG_MONTHS.includes(lower)) return word;
      const near = LONG_MONTHS.find(
        (m) => m[0] === lower[0] && distance(lower, m) <= (m.length >= 7 && lower.length >= 7 ? 2 : 1),
      );
      return near ?? word;
    });
}

/**
 * "may" the verb, which is not the month: "it may be", "you may cover it".
 *
 * The month only where a month is meant: after "in", "for", "next" and the
 * like, before a year or a day, or in a range. 5 October 2026, an answer's
 * "you may ..." put a budget change on May 2027.
 */
/** "may" the verb read as "might", so only May the month is a month (also `budgetAdvice.ts`, `adviceMonthIn`). */
export const notTheMonth = (text: string): string =>
  respell(text).replace(/\bmay\b/gi, (word, at: number, whole: string) => {
    const before = whole.slice(Math.max(0, at - 12), at).toLowerCase();
    const after = whole.slice(at + word.length, at + word.length + 14).toLowerCase();
    const isMonth =
      /\b(?:in|for|of|this|next|last|until|till|to|from|by|since|on|during|before|after|thru|through|and|or|early|late|mid|end of)\s+$|[,(-]\s*$/.test(before) ||
      /^\s*(?:\d|20\d{2}|to\b|until\b|till\b|[-\u2010-\u2015]|onwards?\b|budget\b|spending\b|bills?\b)/.test(after) ||
      /^\s*$/.test(after);
    return isMonth ? word : "might";
  });

function monthIn(raw: string, asOf: IsoDate): { year: number; month: number } {
  const text = notTheMonth(raw);
  const year = Number(asOf.slice(0, 4));
  const now = Number(asOf.slice(5, 7));
  if (/\bnext month\b/i.test(text)) return now === 12 ? { year: year + 1, month: 1 } : { year, month: now + 1 };
  if (/\blast month\b/i.test(text) && !/\b(same|as|copy|like)\b.*\blast month\b/i.test(text)) {
    return now === 1 ? { year: year - 1, month: 12 } : { year, month: now - 1 };
  }
  const named = new RegExp(String.raw`\b${MONTH_TOKEN}\b(?:\s+(20\d{2}))?`, "i").exec(text.replace(/\blast month\b/gi, " "));
  if (named?.[1]) {
    const month = MONTHS.indexOf(named[1].slice(0, 3).toLowerCase()) + 1;
    /*
     * "Set January's budget", said in December, is the January coming, not
     * the one closed eleven months ago: with no year said, the nearer of the
     * two (28 December 2026). "This year" and what was said of the past keep
     * the year running.
     */
    const coming = !named[2] && month < now && month + 12 - now < now - month && !/\b(?:this\s+year|last|was|were|did|had|closed|past|ago)\b/i.test(text);
    return { year: named[2] ? Number(named[2]) : coming ? year + 1 : year, month };
  }
  return { year, month: now };
}

const SCOPE_WORDS = /\b(whole|all|entire)\s+year\b|\bevery month (of|in) \d{4}\b|\b(rest of the year|from now on|every month|each month|onwards|until december)\b/i;

function scopeIn(text: string): PlanScope {
  if (/\b(whole|all|entire)\s+year\b|\bevery month (of|in) \d{4}\b/i.test(text)) return "year";
  if (/\b(rest of the year|from now on|every month|each month|onwards|until december)\b/i.test(text)) return "rest";
  return "month";
}

/** Which months a budget sentence covers. */
export interface BudgetSpan {
  readonly year: number;
  readonly month: number;
  /** The last month of a range, when the sentence named one ("September to December"). */
  readonly toMonth?: number;
  readonly scope: PlanScope;
  /**
   * Whether the sentence itself said when it starts. "make it long term" does
   * not, so a card it moves keeps its own first month rather than jumping to
   * this one.
   */
  readonly anchored?: boolean;
  /** Months asked for past December ("the next 3 months" in October): next year's budget, said on the card, never dropped silently. */
  readonly cut?: number;
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
};

const MONTH_WORD = MONTH_TOKEN;

/**
 * The months a sentence means, when it means more than one or names any.
 *
 * ── Why spans ─────────────────────────────────────────────────────────────
 *
 * The owner, 26 September 2026, after a budget card for October: "how about
 * add it to september to december", and then "in applying budget it should
 * know even if like long term". The reader knew one month, "the rest of the
 * year" and "the whole year", and a range was read as nothing at all, so the
 * sentence fell to the entry reader. It reads these now:
 *
 *   "september to december", "from oct until dec", "oct-dec"    a range
 *   "for the next 3 months", "for three months"                a count
 *   "long term", "from now on", "every month", "for good"      to December
 *   "the whole year", "all of 2026"                            the year
 *
 * Null when the sentence names no month and no span, so the caller can tell
 * "for October" from saying nothing about when.
 */
/**
 * The month an open budget card is to be swapped to, when the message throws
 * the card away and names another month.
 *
 * "The card above is January discard that and give me December" (owner, 3
 * December 2026) found two January entries to move to the bin: "discard"
 * and "January" read as a row to delete. It is about the card: the month it
 * names that is not the card's own is the one wanted. Null unless the
 * message both drops the card and names exactly one other month.
 */
export function swappedMonthIn(said: string, card: { readonly year: number; readonly month: number }, asOf: IsoDate): { readonly year: number; readonly month: number } | null {
  const text = notTheMonth(said).toLowerCase();
  if (/\d/.test(text.replace(new RegExp(String.raw`\b${MONTH_TOKEN}\s+20\d{2}\b`, "g"), "$1"))) return null;
  const drops = /\b(?:discard|scrap|cancel|drop|remove|delete|replace|wrong|not\s+(?:that|this|it))\b/.test(text) || /\binstead\b/.test(text);
  const aboutCard = /\b(?:card|that|this|it|one)\b/.test(text);
  // "delete that entry in December" is about a row, never the card.
  const aboutRows = /\b(?:entry|entries|record|records|row|rows|transaction|transactions|spent|paid|received|bought)\b/.test(text);
  if (!drops || !aboutCard || aboutRows) return null;
  const year = Number(asOf.slice(0, 4));
  const now = Number(asOf.slice(5, 7));
  const named = [...text.matchAll(new RegExp(String.raw`\b${MONTH_TOKEN}(?:\s+(20\d{2}))?\b`, "g"))]
    .map((m) => {
      const month = MONTHS.indexOf((m[1] ?? "").slice(0, 3)) + 1;
      return { month, year: m[2] ? Number(m[2]) : month < now ? year + 1 : year };
    })
    .filter((m) => m.month > 0 && !(m.month === card.month && m.year === card.year));
  const months = [...new Map(named.map((m) => [`${m.year}-${m.month}`, m])).values()];
  if (/\bthis month\b/.test(text) && !(card.year === year && card.month === now)) months.push({ year, month: now });
  const only = months.length === 1 ? months[0] : undefined;
  return only ?? null;
}

/** The months a message names, laid over a card's ask, so "September to December" moves the card rather than making a new one. */
export function overMonths(ask: BudgetAsk, s: BudgetSpan): BudgetAsk {
  const { toMonth: _dropped, ...rest } = ask as BudgetAsk & { readonly toMonth?: number };
  // "make it long term" says how long, not when it starts: the card keeps its own first month.
  const start = s.anchored === false ? { year: ask.year, month: ask.month } : { year: s.year, month: s.month };
  return { ...rest, ...start, scope: s.scope, ...(s.toMonth && s.toMonth > start.month ? { toMonth: s.toMonth } : {}) } as BudgetAsk;
}

export function spanIn(said: string, asOf: IsoDate): BudgetSpan | null {
  const text = notTheMonth(said).toLowerCase();
  const year = Number(asOf.slice(0, 4));
  const now = Number(asOf.slice(5, 7));
  const monthNumber = (word: string): number => MONTHS.indexOf(word.slice(0, 3).toLowerCase()) + 1;

  const range = new RegExp(String.raw`\b${MONTH_WORD}\b(?:\s+(20\d{2}))?\s*(?:to|until|till|through|thru|up to|[-\u2010-\u2015])\s*\b${MONTH_WORD}\b`, "i").exec(text);
  if (range?.[1] && range[3]) {
    const from = monthNumber(range[1]);
    const to = monthNumber(range[3]);
    const inYear = range[2] ? Number(range[2]) : year;
    // A range that runs past December stops at December: a budget belongs to its year.
    return to > from ? { year: inYear, month: from, toMonth: to, scope: "month", anchored: true } : { year: inYear, month: from, scope: "rest", anchored: true };
  }

  /*
   * "november and december": two months side by side are a run of them. Only
   * when they follow each other: "september and december" are two months,
   * not four (19 October 2026 audit, December left with no budget).
   */
  const pair = new RegExp(String.raw`\b${MONTH_WORD}\b(?:\s+(20\d{2}))?\s*(?:and|&|,)\s*\b${MONTH_WORD}\b`, "i").exec(text);
  if (pair?.[1] && pair[3] && monthNumber(pair[3]) === monthNumber(pair[1]) + 1) {
    return { year: pair[2] ? Number(pair[2]) : year, month: monthNumber(pair[1]), toMonth: monthNumber(pair[3]), scope: "month", anchored: true };
  }

  if (/\b(whole|all|entire)\s+year\b|\ball of 20\d{2}\b|\bevery month (of|in) 20\d{2}\b/.test(text)) {
    return { year, month: 1, scope: "year", anchored: true };
  }

  const start = (): { year: number; month: number } => monthIn(said, asOf);
  const anchored = new RegExp(String.raw`\b${MONTH_WORD}\b|\b(this|next|last) month\b`, "i").test(text);

  const count = /\b(?:for\s+)?(?:the\s+)?(next|coming|following)?\s*(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+months?\b/.exec(text);
  if (count?.[2]) {
    const n = NUMBER_WORDS[count[2]] ?? Number(count[2]);
    if (n >= 1 && n <= 12) {
      const first = count[1] ? (now === 12 ? { year: year + 1, month: 1 } : { year, month: now + 1 }) : start();
      const last = Math.min(12, first.month + n - 1);
      const isAnchored = Boolean(count[1]) || anchored;
      const cut = first.month + n - 1 - 12;
      const past = cut > 0 ? { cut } : {};
      return last > first.month ? { ...first, toMonth: last, scope: "month", anchored: isAnchored, ...past } : { ...first, scope: "month", anchored: isAnchored, ...past };
    }
  }

  /*
   * "until november", "up to next month": where it ends, from this month or
   * the card's own. It set November alone, and "until march" said in August
   * set the March already gone (23 December 2026 sweep). A month past
   * December is next year's budget: said on the card, never dropped silently.
   */
  const upTo = new RegExp(String.raw`\b(?:until|till|up\s+to|hanggang)\s+(?:(?:the\s+)?end\s+of\s+)?(?:${MONTH_WORD}\b(?:\s+(20\d{2}))?|(this|next)\s+month\b)`, "i").exec(text);
  if (upTo) {
    const before = `${text.slice(0, upTo.index)} ${text.slice(upTo.index + upTo[0].length)}`;
    const own = new RegExp(String.raw`\b${MONTH_WORD}\b|\b(?:this|next)\s+month\b`, "i").test(before);
    const first = own ? monthIn(before, asOf) : { year, month: now };
    const end = upTo[1] ? monthNumber(upTo[1]) : upTo[3]?.toLowerCase() === "next" ? now + 1 : now;
    const endYear = upTo[2] ? Number(upTo[2]) : upTo[1] && end < first.month ? first.year + 1 : first.year;
    const last = (endYear - first.year) * 12 + end;
    if (last >= first.month) {
      const cut = last > 12 ? { cut: Math.min(12, last - 12) } : {};
      if (last === 12 && upTo[1]) return { ...first, scope: "rest", anchored: own };
      const toMonth = Math.min(12, last);
      return { ...first, ...(toMonth > first.month ? { toMonth } : {}), scope: "month", anchored: own, ...cut };
    }
  }

  // "from october on", "starting october": that month and every one after it.
  // A "to" before the month is the amount's ("limit food to 3000 from november"); only one after it ends the run.
  if (
    new RegExp(String.raw`\b(?:from|starting|beginning)\s+(?:in\s+)?${MONTH_WORD}\b(?:\s+on(?:wards?)?\b)?`, "i").test(text) &&
    !new RegExp(String.raw`\b(?:from|starting|beginning)\s+(?:in\s+)?${MONTH_WORD}\b.*\b(?:to|until|till|through)\b`, "i").test(text)
  ) {
    return { ...start(), scope: "rest", anchored: true };
  }

  if (/\b(long[- ]?term|from now on|onwards?|moving forward|going forward|for good|permanently|every month|each month|monthly from now|rest of (?:the )?year|until december|till december|to december|all (?:the )?(?:remaining|coming|next) months)\b/.test(text)) {
    /*
     * "until december" names where it ends, not where it starts: read as the
     * month, it set December only (7 October 2026 limits audit). From this
     * month, unless another month is named as the start.
     */
    const others = text.replace(/\b(?:until|till|to)\s+december\b/g, " ");
    if (others !== text && !new RegExp(String.raw`\b${MONTH_WORD}\b|\b(this|next) month\b`, "i").test(others)) {
      return { year, month: now, scope: "rest", anchored: true };
    }
    return { ...start(), scope: "rest", anchored };
  }

  if (anchored) {
    return { ...start(), scope: "month", anchored: true };
  }
  return null;
}

/**
 * A budget command that names no figure of its own.
 *
 * ── The conversation this comes from, 21 September 2026 ────────────────────
 *
 *   "so based on my spending and current balance what do you propose??"
 *   ... a budget is proposed ...
 *   "ok thanks. can you add those to my budget?"
 *   "Yes, the entries will be added to your budget."
 *   "so is it added?"
 *   "Yes, the app will add those budget entries when you press the button."
 *   "the budget still not change"
 *
 * `readBudgetAsk` wants a figure and the sentence has none, because the
 * figure is in the answer above it, which is how anyone would say this. So
 * it returned null, no card was made, and the model filled the silence with
 * a yes.
 *
 * This is the first half of the gate, without the figure: enough to know
 * the owner is asking for the budget to change, so the app can go and look
 * for the figure rather than saying nothing.
 */
export function namesBudgetCommand(said: string): boolean {
  const text = respell(said).replace(/\b(buget|budjet|bugdet|budgt|budet|bujet|budgets?)\b/gi, "budget");
  if (!/\b(budget|limit|cap)\b/i.test(text)) return false;
  // "did I change my budget", "what did I change": the history, never a change (`asksBudgetHistory`).
  if (/^\s*(?:did|have|has|when|how many|how often|what did|what changes|what was)\b/i.test(text)) return false;

  /*
   * Asking for advice about the budget is not asking for it to change.
   * "should I raise my budget?" wants an answer; "can you set my budget?"
   * wants a card. The verbs of degree, raise and lower and increase, are
   * left out on purpose: they nearly always come with a figure, which
   * `readBudgetAsk` already handles, and without one they are usually a
   * question about whether to.
   */
  if (/\b(should|shall|would|might|worth it|do you think|is it|are you able)\b/i.test(text)) return false;

  return /\b(add|set|change|update|copy|make|put|apply|use|same)\b/i.test(text);
}

/**
 * A short yes to whatever was just proposed: "ok add it", "yes apply that".
 *
 * On 26 September 2026 the answer above was "PHP 41,694.36 is the
 * recommended budget for next month", the owner said "ok add it", and the
 * chat replied "I could not find an entry in that" and asked how much it
 * was. The sentence never says "budget", because it did not need to: the
 * thing to add was the last thing said. This is only half the gate. The
 * caller also needs the answer above it to have proposed a budget, so a yes
 * after anything else is left alone.
 */
export function confirmsProposal(said: string): boolean {
  const text = said.trim().toLowerCase().replace(/[.!?,]+/g, " ").replace(/\s+/g, " ").trim();
  if (!text || /\d/.test(text) || text.split(" ").length > 7) return false;
  if (/\b(no|not|don'?t|dont|never|wait|stop|cancel|hindi|huwag|wag)\b/.test(text)) return false;
  /*
   * "Update it add it" after a proposal is the same yes, twice (owner, 18
   * November 2026): it was not read as one, and the budget stayed.
   */
  const DO = String.raw`(?:(?:please|pls)\s+)?(?:add|set|apply|use|do|save|put|make|update|change)\s+(?:it|that|this|those|them|the\s+budget|that\s+one)`;
  return new RegExp(String.raw`^(?:(?:ok(?:ay)?|yes|yeah|yep|sure|sige|oo|go|please|pls|then|now|so|alright|fine)\s+)*${DO}(?:\s+(?:and\s+|then\s+)?${DO})*(?:\s+(?:please|pls|now|in|then|for\s+me|to\s+my\s+budget))*$|^(?:yes|yeah|yep|sige|oo|go\s+ahead|do\s+it)(?:\s+(?:please|pls|go\s+ahead|do\s+it))*$`).test(text);
}

/**
 * The budget an answer proposed, when it named one.
 *
 * Only a figure the sentence itself calls a budget. An answer about the
 * month is full of figures, the overage and the daily rate and last month's
 * total, and picking the first of them would set a budget to a number
 * nobody proposed. "a budget of PHP 53,710.80 for next month" says which
 * one it means, and nothing else here counts.
 */
export function proposedBudgetIn(text: string): Centavos | null {
  return proposalIn(text)?.value ?? null;
}

/**
 * The month a proposal is for, when the sentence that proposes it names one.
 *
 * "I recommend a budget of PHP 9,000.00 for October 2026" was applied to the
 * running month, because only "next month" was looked for. Read from the
 * proposing sentence alone, so a month the answer mentions elsewhere ("you
 * spent this in September") is not taken for it.
 */
export function proposedMonthIn(text: string, asOf: IsoDate): BudgetSpan | null {
  const found = proposalIn(text);
  if (!found?.sentence) return null;
  /*
   * "a budget of PHP 14,000.00 for November 2026, adjusted from ... May to
   * September 2026" was applied to May (13 October 2026): the months the
   * figure was worked from are not the month it is for. "for <month>" first;
   * otherwise the sentence without its "over May to September".
   */
  const forMonth = new RegExp(String.raw`\bfor\s+(?:the\s+month\s+of\s+)?(${MONTH_TOKEN}(?:\s+20\d{2})?)\b`, "i").exec(found.sentence);
  if (forMonth?.[1]) {
    const named = spanIn(forMonth[1], asOf);
    if (named) return named;
  }
  const without = found.sentence.replace(
    new RegExp(String.raw`\b(?:over|across|during|(?:worked|calculated|built|based|adjusted|averaged|taken|drawn)\s+(?:on|from|over|across))\s+(?:the\s+months?\s+(?:of\s+)?)?${MONTH_TOKEN}\b[^.,;]*`, "gi"),
    " ",
  );
  return spanIn(without, asOf);
}

function proposalIn(text: string): { readonly value: Centavos; readonly sentence: string } | null {
  const MONEY = String.raw`(?:₱|php\s*)?\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|(?:₱|php\s*)\d+(?:\.\d{1,2})?`;

  /*
   * By sentence first: the sentence that recommends, and the first figure in
   * it that is not about what already happened.
   *
   * "Recommended budget next month is PHP 8,814.58, based on the August 2026
   * spending total. September was over by PHP 33,494.36 against a PHP 7,700
   * budget" (26 September 2026). The patterns below read "a PHP 7,700
   * budget" from the second sentence, and "add it" made a card for PHP
   * 7,700.00. The recommendation is the sentence that says it recommends;
   * a figure after "over by", "spent" or "against" in it is context, not the
   * proposal. Strong words first across the whole answer ("recommend",
   * "suggest"), then the weaker "a budget of", so an answer that mentions
   * the old budget before recommending a new one still reads the new one.
   */
  const plain = text.replace(/\*\*|__/g, "");
  const sentences = plain.split(/(?<=[.!?])\s+|\n+/);
  const STRONG = /\b(recommend(?:ed|s|ation)?|suggest(?:ed|s|ion)?|propos(?:e|ed|al)|should set|would set|i'?d set|aim for|realistic|reasonable|sensible)\b/i;
  const WEAK = /\bbudget\s+(?:of|for next month|next month)\b|\bnext month'?s budget\b/i;
  const PAST = /(over|exceeded|short|deficit|shortfall|spent|against|was|were|used|already)[^.]{0,18}$/i;
  /*
   * The budget as it stands is not a proposal: "Your spending budget of
   * (the figure set) already fits your money" was taken for one, and "add that
   * proposed budget" then pointed at the budget already set, not the
   * higher figure recommended above it (owner, 18 November 2026).
   */
  // "Your December spending budget of PHP 12,000.00 is higher than your money can cover" too (4 December 2026).
  const STANDING = new RegExp(
    String.raw`\b(?:your|the\s+current|current|existing|present|the\s+old|old|set)\s+(?:${MONTH_TOKEN}(?:\s+20\d{2})?\s+)?(?:monthly\s+)?(?:spending\s+|bills?\s+(?:and\s+subscriptions\s+)?)?budget\s+(?:of|is|was|at)\s*$`,
    "i",
  );
  const money = new RegExp(MONEY, "gi");
  for (const cue of [STRONG, WEAK]) {
    for (const sentence of sentences) {
      if (!cue.test(sentence)) continue;
      for (const m of sentence.matchAll(money)) {
        const before = sentence.slice(Math.max(0, (m.index ?? 0) - 28), m.index ?? 0);
        if (PAST.test(before)) continue;
        if (STANDING.test(sentence.slice(Math.max(0, (m.index ?? 0) - 48), m.index ?? 0))) continue;
        // A gap or a balance is not a budget: "is PHP 9,000.00 higher than your money can cover", "you only have PHP 500.00 safe to spend" (4 December 2026).
        if (/^\S*\s+(?:more|higher|less|lower|over|above|below|short|under|safe|left|spent|still|due|in\s+your)\b/i.test(sentence.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 24))) continue;
        const value = figure(m[0]);
        if (value !== null && value > 0) return { value, sentence };
      }
    }
  }

  // The bold markers are optional: the model uses them sometimes and not others.
  const B = String.raw`\*{0,2}`;
  /*
   * The recommending words first, because they are the proposal. "PHP
   * 41,694.36 is the recommended budget for next month" was the answer on
   * 26 September 2026, and neither pattern below it read that: a word stood
   * between the figure and "budget". Read first, they also win over an
   * earlier figure the answer merely mentions ("your budget of PHP 7,700.00
   * was exceeded... the recommended budget is PHP 9,000.00").
   */
  const PROPOSING = String.raw`(?:recommended|suggested|proposed|realistic|reasonable|sensible|new|better)`;
  const patterns = [
    new RegExp(String.raw`${B}(${MONEY})${B}\s+(?:is|would\s+be|as)\s+(?:a|the|your|my)?\s*${PROPOSING}\s+(?:monthly\s+)?budget`, "i"),
    new RegExp(String.raw`${PROPOSING}\s+(?:monthly\s+)?budget(?:\s+for\s+(?:next|the\s+next|this|each)\s+month)?\s*(?:of|is|at|to|would\s+be|:)?\s*${B}(${MONEY})`, "i"),
    new RegExp(String.raw`(?:recommend|suggest|propose)\s+(?:a\s+|the\s+)?(?:monthly\s+)?(?:budget\s+(?:of\s+)?)?${B}(${MONEY})`, "i"),
    new RegExp(String.raw`budget(?:\s+of)?\s+(?:is\s+|at\s+|to\s+|would\s+be\s+)?${B}(${MONEY})`, "i"),
    new RegExp(String.raw`${B}(${MONEY})${B}\s+(?:a\s+month\s+|for\s+next\s+month\s+|per\s+month\s+)?(?:as\s+(?:a|the|your)\s+)?budget`, "i"),
  ];

  for (const pattern of patterns) {
    const found = pattern.exec(text);
    if (found?.[1]) {
      // The budget as it stands, said as such, is not what was proposed.
      if (STANDING.test(text.slice(Math.max(0, found.index - 48), found.index + found[0].length - found[1].length).replace(/\*/g, ""))) continue;
      /*
       * Nor is "within your PHP 10,000.00 budget": the figure owned before it
       * is the budget set. A "Yes" to an edit card made a budget card from
       * that sentence (owner, 5 December 2026).
       */
      const lead = text.slice(Math.max(0, found.index + found[0].indexOf(found[1]) - 40), found.index + found[0].indexOf(found[1])).replace(/\*/g, "");
      if (/\b(?:your|the\s+current|current|existing|old|this\s+month'?s|the\s+month'?s)\s+(?:monthly\s+|spending\s+|total\s+)*$/i.test(lead)) continue;
      const value = figure(found[1]);
      if (value !== null && value > 0) return { value, sentence: sentences.find((x) => x.includes(found[1]!.replace(/\*/g, ""))) ?? "" };
    }
  }
  return null;
}

/** Read a budget request, or return null when the sentence is not one. */
/**
 * Asking what to do, not saying to do it.
 *
 * "should I set my budget to 9000?" named a verb, the word budget and a
 * figure, and would have made a card: a question read as a command. It is
 * the model's to answer. A polite command ("can you set my budget to 9000",
 * "please set it") is still a command.
 */
export function asksRatherThanTells(said: string): boolean {
  const t = said.toLowerCase();
  const polite = /\b(?:can|could|would|will) you\b|\bplease\b|\bpls\b|\bkindly\b|\bpaki/.test(t);
  const opinion =
    /\b(?:should i|should we|shall i|what if|would it be|is it (?:good|ok|okay|wise|better|enough|realistic|smart|too)|is that (?:good|ok|okay|enough|realistic)|do you think|good idea|too (?:much|little|low|high)|worth it|makes sense|wise to|dapat ba|pwede ba|how (?:can|could|should|do|would) i|(?:this is a |it'?s a |a )?question)\b/.test(t) ||
    // "if I received my salary ... how can I budget it": what if, not what to set (2 October 2026).
    /^\s*(?:if|kung)\s+(?:i|ako)\b/.test(t) ||
    /*
     * "so can we make my emergency fund higher? like in case of emergency"
     * was read as editing a saved entry (owner's note of 12 November 2026,
     * replayed 16 November), and "let me know if we can higher up the
     * budget" made a budget card (17 November: "Thats Question").
     */
    (/\b(?:can|could)\s+(?:we|i)\b/.test(t) && /\?/.test(t)) ||
    /\blet\s+me\s+know\s+(?:if|whether)\b|\btell\s+me\s+(?:if|whether)\b/.test(t);
  /*
   * A question about a figure, or asking for help, is never a command to
   * change a row: "If you removed debt how much it total?" listed the bin,
   * and "Can you help me change?" was answered "No entry matches that"
   * (owner, 19 November 2026, who then had to say "Thats a question" five
   * times in a row).
   */
  const plainlyAsks =
    (/\bhow\s+(?:much|many)\b/.test(t) && (/\?\s*$/.test(t) || /^\s*(?:if|kung|what\s+if|so|and|but)\b/.test(t))) ||
    /^\s*(?:can|could|will|would)\s+you\s+(?:help|explain|tell|show|teach|guide|advise)\b[^?]*\?\s*$/.test(t) ||
    /^\s*if\s+you\s+(?:removed?|took|take|left|leave|excluded?|added?|counted?)\b/.test(t);
  return plainlyAsks || (opinion && !polite);
}

/**
 * What a "limit X to ..." sentence limits, when it is not a kind a limit can
 * count.
 *
 * 7 October 2026 limits audit: "limit money send to 500" and "limit grab to
 * 500" became a card setting the whole spending budget to PHP 500.00, since
 * only the kinds on Settings' list were known; "limit subscriptions to 500"
 * made a limit no row could ever reach, since subscriptions are not filed as
 * a kind of spending. "structural" names a track (subscriptions, bills),
 * "unknown" a kind with no rows and no list entry.
 */
export function limitTalk(said: string, kinds: readonly string[]): { readonly kind: "structural" | "unknown"; readonly name: string } | null {
  const m = /\b(?:limit|cap)\s+(?:on\s+|for\s+)?(?:my\s+|the\s+|ang\s+)?([a-z][a-z' ]{0,30}?)\s+(?:to|at|of|=)\s/i.exec(` ${respell(said)} `);
  const target = m?.[1]?.trim() ?? "";
  if (!target || /^(?:spending|spend|budget|my budget|the budget|spending budget|monthly|month|overall|total|it|that|this)$/i.test(target)) return null;
  if (/^(?:bills?|subscriptions?|subs|bills and subscriptions)$/i.test(target)) return { kind: "structural", name: target };
  const norm = (k: string): string => k.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  if (kinds.some((k) => norm(k) === norm(target))) return null;
  return { kind: "unknown", name: target };
}

/**
 * "Can you set limit to food", with no figure: the kind a limit is asked for,
 * so the app can recommend one from that kind's usual month. It made a card
 * for the whole month's budget instead (owner, 21 December 2026). Null for a
 * figure, a removal, a question about a limit already set, or no kind named.
 */
export function limitWithoutFigure(said: string, reference: ReferenceLists, known: readonly string[] = []): string | null {
  const text = said.trim();
  if (!/\b(?:limit|cap)\b/i.test(text) || /\d/.test(text.replace(/\b20\d{2}\b/g, ""))) return null;
  if (/\b(?:remove|clear|no limit|delete|take off|drop|over|left|went|spent)\b/i.test(text)) return null;
  const polite = /\b(?:can|could|would|will) you\b|\bplease\b|\bpls\b/i.test(text);
  if (!polite && !/^\s*(?:set|put|add|make|give|create|start|recommend|suggest)\b/i.test(text) && !/\b(?:recommend|suggest)\b/i.test(text)) return null;
  const flat = ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
  const wordsOf = (k: string): string => k.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const kinds = limitKinds(reference, known).sort((a, b) => b.length - a.length);
  return kinds.find((k) => [` ${wordsOf(k)} `, ` ${wordsOf(k)}s `, ` ${wordsOf(k)}es `].some((w) => flat.includes(w))) ?? null;
}

/** Kinds a limit can be set on: the list, the two transfer kinds, and any kind already limited. */
export function limitKinds(reference: Pick<ReferenceLists, "spendingTypes">, known: readonly string[] = []): string[] {
  const all = [...reference.spendingTypes.map((t) => t.name), "Money Send", "Transaction Fee", ...known];
  return [...new Set(all.map((k) => k.trim()).filter((k) => k && limitable(k)))];
}

/**
 * "Food budget 2000", "my budget is 9000", "budget 2000 for food until
 * november": a budget's own words and a figure, with no verb and nothing else
 * said. With no "set" in it, it was read as ₱2,000.00 spent on food (23
 * December 2026 sweep). "Food budget 120 cash", "budget 500 for a new phone"
 * have a word of something else, so they are not this.
 */
function onlyABudget(text: string, kinds: readonly string[], asOf: IsoDate): boolean {
  if (/\?\s*$/.test(text) || /^\s*(?:is|was|are|do|does|did|what|how|why|when|if|can|should)\b/i.test(text) || !new RegExp(NUM, "i").test(text)) return false;
  // "Food budget 2026", "budget 2026": that year's, never ₱2,026.00.
  const years = [...text.matchAll(/(?<![\d,.₱])20\d{2}(?![\d,.]\d|\d)/g)].map((m) => Number(m[0]));
  const now = Number(asOf.slice(0, 4));
  if (years.some((y) => Math.abs(y - now) <= 5) && !new RegExp(NUM, "i").test(text.replace(/(?<![\d,.₱])20\d{2}(?![\d,.]\d|\d)/g, " "))) return false;
  return besideABudget(text, kinds) === "";
}

const kindAt = (kind: string): RegExp => new RegExp(String.raw`(?<![a-z0-9])${kind.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/ /g, "\\s+")}(?:e?s)?(?![a-z0-9])`, "g");
const plainly = (text: string): string => ` ${text.toLowerCase().replace(/[^a-z0-9.,₱']+/g, " ")} `;

/** What a budget sentence holds beside its kinds, figures, months and own words: "" when it is only a budget. */
function besideABudget(text: string, kinds: readonly string[]): string {
  let rest = plainly(text);
  for (const k of [...kinds].sort((a, b) => b.length - a.length)) rest = rest.replace(kindAt(k), " ");
  return rest
    .replace(new RegExp(NUM, "gi"), " ")
    .replace(new RegExp(String.raw`\b${MONTH_TOKEN}\b`, "gi"), " ")
    .replace(/\b(?:budgets?|limits?|cap|spending|bills?|subscriptions?|subs|and|month(?:ly|s)?|year|week|next|this|every|each|per|rest|now|on|onwards?|until|till|up|hanggang|from|starting|to|through|for|of|at|is|be|should|will|sa|ang|my|the|a|an|i|want|need|have|give|set|make|put|php|pesos?|only|just|please|pls|po|new|total|ok|okay|so|lang)\b/g, " ")
    .replace(/[^a-z0-9]+/g, "");
}

/**
 * "My food budget is 2000 but I spent 1500 already": the limit, and what
 * they say has gone from it, apart. Read whole it was ₱2,000.00 spent on
 * food (23 December 2026 sweep). Null when nothing is said to be spent.
 */
export function spentSoFarSaid(said: string): { readonly order: string; readonly spent: Centavos } | null {
  const m = /^(.*\b(?:budget|limit|cap)\b.*?\d.*?)[\s,;]+(?:but|and|pero|kaso|though)\s+(?:i|we)(?:\s+have|['’]ve)?\s+(?:already\s+)?(?:spent|used|gone\s+through)\s+(?:about\s+|around\s+|like\s+)?((?:₱|php\s*)?\d[\d,.]*\s*k?)\s*(?:pesos?\s*)?(?:already|so\s+far|na|of\s+it|by\s+now)?(?:\s+(?:this\s+month|already))?\s*[.!]*$/i.exec(said.trim());
  if (!m?.[1] || !m[2]) return null;
  const figure = parseAmount(m[2].replace(/php|k\s*$/gi, "").trim());
  const spent = figure === null ? 0 : /k\s*$/i.test(m[2]) ? figure * 1000 : figure;
  return spent > 0 ? { order: m[1].trim(), spent } : null;
}

/**
 * "Remove all limits", "clear my limits": every kind with a limit from this
 * month on, each to be taken off. It searched the entries for one called
 * "all limits" (23 December 2026 sweep). Null when something else is asked,
 * and an empty list when there are none.
 */
export function everyLimitOff(said: string, reference: ReferenceLists, asOf: IsoDate, budgets: Budgets): BudgetAsk[] | null {
  if (!/^\s*(?:(?:please|pls|ok(?:ay)?|now|also|and|can\s+you)\b[\s,]*)*(?:remove|delete|clear|drop|take\s+(?:off|away)|get\s+rid\s+of|cancel)\s+(?:(?:all|every(?:\s+one)?)\s+(?:of\s+)?(?:my\s+|the\s+)?(?:spending\s+|category\s+|budget\s+)?limits?|(?:my|the)\s+(?:spending\s+|category\s+|budget\s+)?limits)(?:\s+(?:please|pls|po|now))?\s*[.!]*\s*$/i.test(said)) return null;
  const month = Number(asOf.slice(5, 7));
  const set = Object.entries(budgets[asOf.slice(0, 4)]?.categories ?? {}).filter(([, months]) => months.some((v, i) => i + 1 >= month && v > 0));
  const known = set.map(([kind]) => kind);
  return known.map((kind) => readBudgetAsk(`remove the ${kind} limit`, reference, asOf, known)).filter((a): a is BudgetAsk => a?.kind === "limit");
}

/**
 * "Limit food to 2000 and transport to 1000", "food budget 2000, transport
 * 1000 until november": a limit for each, in the order said. They became one
 * limit, on the longest name with the first figure (23 December 2026 sweep).
 * Null unless two kinds or more each have a figure of their own and nothing
 * else is said.
 */
export function severalLimits(said: string, reference: ReferenceLists, asOf: IsoDate, known: readonly string[] = []): BudgetAsk[] | null {
  const text = respell(said);
  if (asksRatherThanTells(said) || /\?\s*$/.test(said) || !/\b(?:budgets?|limits?|cap)\b/i.test(text)) return null;
  const all = limitKinds(reference, known).sort((a, b) => b.length - a.length);
  // "Remove the food and transport limits": each of them taken off.
  const off = /^\s*(?:(?:please|pls|ok(?:ay)?|now|also|and)\b[\s,]*)*(?:remove|delete|clear|drop|take\s+(?:off|away))\b/i.exec(text);
  if (off && !new RegExp(NUM, "i").test(text)) {
    const rest = text.slice(off[0].length);
    const words = plainly(rest);
    const kinds = all.map((kind) => ({ kind, at: words.search(kindAt(kind)) })).filter((k) => k.at >= 0).sort((a, b) => a.at - b.at);
    if (kinds.length < 2 || besideABudget(rest, all) !== "") return null;
    const asks = kinds.map((k) => readBudgetAsk(`remove the ${k.kind} limit`, reference, asOf, known));
    return asks.every((a): a is BudgetAsk => a?.kind === "limit") ? asks : null;
  }
  if (besideABudget(text, all) !== "") return null;
  let left = plainly(text);
  const marks: { readonly at: number; readonly kind?: string; readonly figure?: string }[] = [];
  const blank = (m: RegExpMatchArray): void => {
    left = `${left.slice(0, m.index)}${" ".repeat(m[0].length)}${left.slice((m.index ?? 0) + m[0].length)}`;
  };
  for (const kind of all) for (const m of [...left.matchAll(kindAt(kind))]) (marks.push({ at: m.index, kind }), blank(m));
  // Counts of months and years are when, not how much.
  const dated = left.replace(new RegExp(String.raw`\b${MONTH_TOKEN}\s+20\d{2}\b|\b\d{1,2}\s+months?\b`, "gi"), (w) => " ".repeat(w.length));
  for (const m of [...dated.matchAll(new RegExp(NUM, "gi"))]) (marks.push({ at: m.index, figure: m[0].trim() }), blank(m));
  marks.sort((a, b) => a.at - b.at);
  const kinds = marks.filter((m) => m.kind !== undefined);
  const figures = marks.filter((m) => m.figure !== undefined);
  if (kinds.length < 2 || new Set(kinds.map((k) => k.kind)).size !== kinds.length) return null;
  // Months of its own for each ("food 2000 for october and transport 1000 for november"): each is an order by itself.
  if ((left.match(new RegExp(String.raw`\b(?:for|in|from|until|till|starting)\s+(?:the\s+)?(?:next\s+month|this\s+month|${MONTH_TOKEN})`, "gi")) ?? []).length > 1 && !new RegExp(String.raw`\bfrom\s+${MONTH_TOKEN}`, "i").test(left)) return null;
  const when = left.replace(/\b(?:budgets?|limits?|cap|set|make|put|and|my|the)\b/g, " ").replace(/\s+/g, " ").trim();
  // "Limit food and transport to 1000": a limit is of one kind, so the one figure is for each.
  const each = figures.length === 1 ? figures[0]!.figure : undefined;
  if (each === undefined && (figures.length !== kinds.length || marks.some((m, i) => (i % 2 === 0) !== ((m.kind === undefined) === (marks[0]!.kind === undefined))))) return null;
  const asks = kinds.map((k, i) => readBudgetAsk(`limit ${k.kind!} to ${each ?? figures[i]!.figure!} ${when.replace(/\b(?:each|both)\b(?!\s+month)/g, " ")}`, reference, asOf, known));
  return asks.every((a): a is BudgetAsk => a?.kind === "limit") ? asks : null;
}

export function readBudgetAsk(said: string, reference: ReferenceLists, asOf: IsoDate, known: readonly string[] = []): BudgetAsk | null {
  if (asksRatherThanTells(said)) return null;
  // "add buget same as last month": the misspellings that came in, read as the word.
  const text = respell(said).replace(/\b(buget|budjet|bugdet|budgt|budet|bujet|budgets?)\b/gi, "budget");
  const form = isBudgetForm(text);
  const labelled = tracksIn(text);
  const namesLine = labelled.spending !== undefined || labelled.billsSubs !== undefined;
  // "set November to 14000": a month and a figure alone, which the model itself told the owner to type (13 October 2026).
  // And "set October to December to 9000", which the app's own examples tell the owner to type (13 October 2026 audit).
  const monthOnly = new RegExp(
    String.raw`^\s*(?:please\s+)?(?:set|make|put|change)\s+(?:the\s+)?${MONTH_TOKEN}(?:\s+20\d{2})?(?:\s*(?:to|-|until|through|hanggang|and|&)\s*${MONTH_TOKEN}(?:\s+20\d{2})?)?\s+(?:to|at|=)\s+(?:₱|php\s*)?[\d,]+(?:\.\d{1,2})?\s*k?\s*(?:total|in\s+all|all\s+in|overall)?\s*[.!]?\s*$`,
    "i",
  ).test(text);
  /*
   * "set bills and subscriptions to 2000", "set November spending to 12000
   * and bills to 2000": a line of the budget named with "set", no word
   * budget. Both went to the entry editor and offered to change a saved
   * row's amount (13 October 2026 audit). Never when a row is named.
   */
  const lineCommand = namesLine && /^\s*(?:please\s+)?(?:set|make|put|change|update|raise|increase|lower|reduce|decrease|cut)\b/i.test(text) && !/#\s*\d|\b(?:entry|entries|row|record|paid|spent|bought|received)\b/i.test(text);
  // "Add 500 to my food budget", "take 200 off it", "500 more": the same. "Add 500 to my budget" made the whole month ₱500.00 (23 December 2026 sweep).
  const added = new RegExp(String.raw`\b(?:add|plus|dagdag(?:an)?)\s+(?:another\s+|an?\s+extra\s+)?${NUM}\s*(?:pesos?\s+)?(?:more\s+)?(?:to|on|onto|into|sa)\s+(?:[a-z][\w']*\s+){0,5}(?:budget|limit|cap)\b|\b${NUM}\s*(?:pesos?\s+)?(?:more|extra)\b`, "i").test(text);
  const taken = new RegExp(String.raw`\b(?:take|cut|remove|deduct|subtract|minus|trim|bawas(?:an)?)\s+${NUM}\s*(?:pesos?\s+)?(?:off|from|out\s+of|sa)\s+(?:[a-z][\w']*\s+){0,5}(?:budget|limit|cap)\b|\b${NUM}\s*(?:pesos?\s+)?less\b`, "i").test(text);
  if (!form && !monthOnly && !lineCommand && (!/\b(budget|limit|cap)\b/i.test(text) || !(SET.test(text) || /\badd\b/i.test(text) || (namesLine && /\bbudget\b/i.test(text)) || onlyABudget(text, limitKinds(reference, known), asOf) || added || taken))) return null;
  const span = spanIn(text, asOf);
  const { year, month } = span ?? monthIn(text, asOf);
  const scope = span?.scope ?? scopeIn(text);
  const toMonth = span?.toMonth;

  if (/\b(same|copy|use)\b.*\b(as|from)?\s*last month('?s)?\b/i.test(text) && !/\d/.test(text.replace(/20\d{2}/g, ""))) {
    return { kind: "copy", year, month, scope, ...(toMonth ? { toMonth } : {}) };
  }

  const kinds = limitKinds(reference, known).sort((a, b) => b.length - a.length);
  const flat = ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
  const wordsOf = (k: string): string => k.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  // "foods", "transaction fees": a plural is the kind (7 October 2026 limits audit).
  const kind = kinds.find((k) => [` ${wordsOf(k)} `, ` ${wordsOf(k)}s `, ` ${wordsOf(k)}es `].some((w) => flat.includes(w)));
  // A limit on something no kind is called never becomes a change to the whole spending budget.
  if (/\b(limit|cap)\b/i.test(text) && !kind && limitTalk(text, kinds) !== null) return null;
  /*
   * Dates and counts of months are not the figure: "for the next 3 months"
   * is not PHP 3.00. A year is a year beside a month or after in, of or for;
   * after "to", "at", "a" or "limit" it is money, so "limit food to 2000" is
   * PHP 2,000.00 and not the year (7 October 2026 limits audit).
   */
  const withoutDates = text
    .replace(/\b20\d{2}\b/g, (y: string, at: number, whole: string) => {
      // "Food budget 2026 is 3000": with another figure there, this year is the year, not ₱2,026.00.
      if (Math.abs(Number(y) - Number(asOf.slice(0, 4))) <= 2 && !/₱|\bphp\s*$/i.test(whole.slice(Math.max(0, at - 5), at)) && new RegExp(NUM, "i").test(`${whole.slice(0, at)} ${whole.slice(at + 4)}`.replace(/\b20\d{2}\b|\b\d{1,2}\s+months?\b/gi, " "))) return " ";
      const before = whole.slice(Math.max(0, at - 14), at);
      const money = /(?:\bto|\bat|\ba|₱|\bphp|\blimit(?: of)?|\bcap(?: of)?|\bbudget(?: of)?|\bby)\s*$/i.test(before);
      const dated = new RegExp(String.raw`\b${MONTH_TOKEN}\s*$`, "i").test(before);
      return money && !dated ? y : " ";
    })
    .replace(/\b\d{1,2}\s+months?\b/gi, " ")
    .replace(new RegExp(String.raw`\b${MONTH_TOKEN}\s+\d{1,2}\b`, "gi"), " ");
  // "Food budget: 2000", "my food budget is 2000": the only figure there, with nothing before it that dates it, is the money.
  const loose = /(?<!\b(?:in|of|for|since|year|during)\s)(?<!\d)20\d{2}(?!\d)/i.exec(text.replace(new RegExp(String.raw`\b${MONTH_TOKEN}\s+20\d{2}\b`, "gi"), " "));
  const value = figure(withoutDates) ?? (loose ? figure(loose[0]) : null);
  // "raise spending by 1000", "cut bills by 200": a change to what is there, not a new figure.
  const by = /\bby\s+(?:₱|php\s*)?\d/i.test(text)
    ? (/\b(lower|reduce|cut|decrease|less|minus|bawas)\w*/i.test(text) ? -1 : /\b(increase|raise|add|more|plus|dagdag)\w*/i.test(text) ? 1 : 0)
    : taken ? -1 : added ? 1 : 0;
  /*
   * "set food budget to 3000" is a limit on Food: it replaced the month's
   * whole spending budget with PHP 3,000.00 (7 October 2026 limits audit).
   */
  const kindWords = kind ? wordsOf(kind) : "";
  const kindBudget =
    kind !== undefined &&
    !/\b(spending|bills?|subscriptions?)\s+budget\b/i.test(text) &&
    (flat.includes(` ${kindWords} budget `) ||
      flat.includes(` ${kindWords}s budget `) ||
      // "Set a budget of 2000 for food", "give food a budget of 2000": the figure between. It became the whole month's budget (23 December 2026 sweep).
      new RegExp(String.raw`\bbudget (?:(?:of|at|to|is|php) )*(?:[\dk]+ ){0,4}(?:(?:pesos?|php) )?(?:(?:a|per|each|every) month |monthly )?(?:for|on|of|sa) (?:my |the |ang )?${kindWords}\b|\b${kindWords}s? an? (?:monthly )?(?:[\dk]+ ){0,4}budget\b|\bbudget ${kindWords} \d|\b${kindWords}s? (?:[\dk]+ ){1,4}(?:pesos? )?(?:more |extra |less )?budget\b`).test(flat));

  if ((/\b(limit|cap)\b/i.test(text) || kindBudget) && kind) {
    // A question about a limit is answered, never made into a card: "did I go over my 3000 food limit?"
    const polite = /\b(?:can|could|would|will) you\b|\bplease\b|\bpls\b/i.test(said);
    if ((/\?\s*$/.test(said) || /^\s*(?:did|am|is|are|was|were|how|what|do|does|have|has|why|when|which)\b/i.test(said)) && !polite) return null;
    // Remove means remove, whatever figure the sentence also names: "remove the 3000 limit on food".
    const removing = !taken && /\b(remove|clear|no limit|delete|take off|drop)\b/i.test(text);
    if (value === null && !removing) return null;
    /*
     * With no months said, a limit is set, or taken off, from this month to
     * December, as the Budget screen does. "remove the food limit" cleared
     * October only and the limit came back on 1 November (7 October 2026
     * limits audit).
     */
    const saidScope = span?.scope ?? (/\b(?:this month|only|just)\b/i.test(text) ? "month" : SCOPE_WORDS.test(text) ? scopeIn(text) : null);
    const limitScope: PlanScope = saidScope ?? (month < 12 ? "rest" : "month");
    const amount = removing ? 0 : (value ?? 0);
    return {
      kind: "limit",
      year,
      month,
      name: kind,
      value: by !== 0 && !removing ? by * amount : amount,
      scope: limitScope,
      ...(by !== 0 && !removing ? { by: true } : {}),
      ...(toMonth ? { toMonth } : {}),
    };
  }
  /*
   * "budget 14000 for november, 1500 for bills": one line named and the
   * month's whole beside it. The 14000 was dropped and only the bills set
   * (19 October 2026 audit).
   */
  const oneLine = (labelled.spending === undefined) !== (labelled.billsSubs === undefined);
  if (namesLine && oneLine && by === 0 && /\bbudget\b/i.test(text)) {
    const named = labelled.spending ?? labelled.billsSubs ?? 0;
    const whole = [...withoutDates.matchAll(/(?:₱|php\s*)?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?\s*k?\b/gi)]
      .map((m) => figure(m[0]))
      .find((v): v is Centavos => v !== null && v !== named && v > named);
    if (whole !== undefined) {
      return labelled.billsSubs !== undefined
        ? { kind: "tracks", year, month, total: whole, billsSubs: labelled.billsSubs, scope, ...(toMonth ? { toMonth } : {}) }
        : { kind: "tracks", year, month, spending: named, billsSubs: whole - named, scope, ...(toMonth ? { toMonth } : {}) };
    }
  }
  if (namesLine) {
    const sign = (c: Centavos | undefined): Centavos | undefined => (c === undefined ? undefined : by < 0 ? -c : c);
    return {
      kind: "tracks",
      year,
      month,
      ...(labelled.spending !== undefined ? { spending: by !== 0 ? sign(labelled.spending) : labelled.spending } : {}),
      ...(labelled.billsSubs !== undefined ? { billsSubs: by !== 0 ? sign(labelled.billsSubs) : labelled.billsSubs } : {}),
      ...(by !== 0 ? { by: true } : {}),
      scope,
      ...(toMonth ? { toMonth } : {}),
    };
  }
  if (value === null) return null;
  if ((TOTAL.test(text) || monthOnly) && by === 0) return { kind: "tracks", year, month, total: value, scope, ...(toMonth ? { toMonth } : {}) };
  if (/\b(bills?|subscriptions?|subs)\b/i.test(text)) return { kind: "tracks", year, month, billsSubs: by < 0 ? -value : value, ...(by !== 0 ? { by: true } : {}), scope, ...(toMonth ? { toMonth } : {}) };
  // A budget with no line named is the whole month, bills inside it, as "set November to 9000" is (13 October 2026 audit).
  if (by === 0) return { kind: "tracks", year, month, total: value, scope, ...(toMonth ? { toMonth } : {}) };
  return { kind: "tracks", year, month, spending: by < 0 ? -value : value, by: true, scope, ...(toMonth ? { toMonth } : {}) };
}

const isBy = (value: Centavos, was: Centavos, way: 1 | -1): boolean => (way === 1 ? value <= was : value >= was || value * 2 < was);

/**
 * "Increase my budget 500", "lower the food limit 200": raised or lowered,
 * with neither "by" nor "to" said. Against what is set, only one of them can
 * be meant: a raise to less than there is now is a raise by it. It set the
 * whole month to ₱500.00 (23 December 2026 sweep). Lowered to less than half
 * of it is taken as by it too: "lower the food limit 200" of ₱3,000.00. Left
 * as "to" otherwise, or when nothing is set yet; the card shows both figures.
 */
export function byItsVerb(ask: BudgetAsk, said: string, budgets: Budgets): BudgetAsk {
  if (ask.kind === "copy" || ask.by) return ask;
  const verb = new RegExp(String.raw`\b(increase|raise|higher|up|dagdagan|taasan|lower|reduce|cut|decrease|bawasan|babaan)\b(?!.*\b(?:to|at|by|=)\s+(?:₱|php\s*)?\d)[^\d]{0,60}\d`, "i").exec(respell(said))?.[1]?.toLowerCase();
  if (!verb) return ask;
  const way = /^(?:increase|raise|higher|up|dagdagan|taasan)$/.test(verb) ? 1 : -1;
  if (ask.kind === "limit") {
    const was = budgetForYear(budgets, ask.year).categories?.[ask.name]?.[ask.month - 1] ?? 0;
    return was > 0 && isBy(ask.value, was, way) ? { ...ask, value: way * ask.value, by: true } : ask;
  }
  const now = budgetForMonth(budgets, ask.year, ask.month);
  const line = ask.total !== undefined ? "total" : ask.billsSubs !== undefined && ask.spending === undefined ? "billsSubs" : ask.spending !== undefined && ask.billsSubs === undefined ? "spending" : null;
  if (!line) return ask;
  const was = line === "total" ? now.spending + now.billsSubs : now[line];
  const value = ask[line] ?? 0;
  if (was <= 0 || !isBy(value, was, way)) return ask;
  const { total: _t, spending: _s, billsSubs: _b, billsHint: _h, ...rest } = ask;
  return { ...rest, by: true, ...(line === "billsSubs" ? { billsSubs: way * value } : { spending: way * value }) };
}

/**
 * "Lower the food limit 200", "take 200 off my food budget" with nothing set:
 * there is nothing to lower, and the card it made set ₱200.00 where there was
 * no limit. Said instead, with what to say to set one. Null when there is
 * something to lower, or a new figure was given ("lower it to 2000").
 */
export function nothingToLower(ask: BudgetAsk, said: string, budgets: Budgets): string | null {
  if (ask.kind === "copy") return null;
  const lowers = /\b(?:lower|reduce|cut|decrease|bawasan|babaan|take|remove|minus|less)\b/i.test(respell(said)) && !new RegExp(String.raw`\b(?:to|at|=)\s+(?:₱|php\s*)?\d`, "i").test(respell(said));
  // "Raise my food limit by 500" with none set made one of ₱500.00 (23 December 2026 sweep).
  const raises = !lowers && ask.by === true && /\b(?:raise|increase|higher|bump|up|dagdagan|taasan|more|add)\b/i.test(respell(said));
  if (!lowers && !raises) return null;
  const what = lowers ? "lower" : "raise";
  const month = `${MONTH_NAMES[ask.month - 1] ?? ""} ${ask.year}`;
  if (ask.kind === "limit") {
    const was = budgetForYear(budgets, ask.year).categories?.[ask.name]?.[ask.month - 1] ?? 0;
    // The whole of it taken off is a removal, which the plan answers in its own words (`planBudget`).
    if (ask.by === undefined && ask.value === 0) return null;
    return was > 0 ? null : `${ask.name} has no limit in ${month}, so there is nothing to ${what}. To set one, say "limit ${ask.name.toLowerCase()} to" and the figure.`;
  }
  const now = budgetForMonth(budgets, ask.year, ask.month);
  const bills = ask.billsSubs !== undefined && ask.spending === undefined;
  if ((bills ? now.billsSubs : now.spending + now.billsSubs) > 0) return null;
  return `No ${bills ? "budget for bills and subscriptions" : "budget"} is set for ${month}, so there is nothing to ${what}. To set one, say "set my ${bills ? "bills" : "budget"} to" and the figure.`;
}

/** The figures typed on a budget card, a month. */
export type CardFigures = { readonly spending: Centavos; readonly billsSubs: Centavos } | { readonly limit: Centavos };

/**
 * The ask a budget card is planned from, with the owner's own figures in it.
 *
 * 3 October 2026, of a card the assistant made: "make sure it's editable
 * too". The months and their span stay as asked; the figures are the ones
 * typed, as amounts, never as changes to what is set. A limit card keeps
 * its kind of spending and takes the new limit.
 */
export function editedAsk(ask: BudgetAsk, figures: CardFigures): BudgetAsk {
  const span = { year: ask.year, month: ask.month, scope: ask.scope, ...(ask.toMonth ? { toMonth: ask.toMonth } : {}) };
  if ("limit" in figures) {
    // A typed figure is the new limit, not a change to it.
    if (ask.kind !== "limit") return ask;
    const { by: _change, ...rest } = ask;
    return { ...rest, value: Math.max(0, figures.limit) };
  }
  return { kind: "tracks", ...span, spending: Math.max(0, figures.spending), billsSubs: Math.max(0, figures.billsSubs) };
}

export interface BudgetPlan {
  readonly year: number;
  readonly outcome: SaveOutcome;
  /** What it would do, in a sentence. */
  readonly words: string;
  /** One line per month it would change, for the activity trail. */
  readonly changes: readonly string[];
}

/** The change, worked out with the Budget screen's own rules. Nothing is saved. */
export function planBudget(ask: BudgetAsk, budgets: Budgets, asOf: IsoDate, at: string): BudgetPlan {
  const plan = budgetForYear(budgets, ask.year);
  const name = `${MONTH_NAMES[ask.month - 1] ?? ""} ${ask.year}`;

  /*
   * A span that starts in a month already closed, or runs over several, is
   * written month by month: the closed ones are left as they were and said
   * so (rule B6), and the rest take the change. Through `saveTracks` with
   * "rest", a closed first month refused the whole change instead, so "from
   * August on" in late September changed nothing at all.
   */
  const firstClosed = monthLock(ask.year, ask.month, asOf).state === "closed";
  const last = ask.toMonth && ask.toMonth > ask.month ? ask.toMonth : ask.scope === "rest" && firstClosed ? 12 : null;
  if (last !== null) return planRange(ask, budgets, plan, last, asOf, at);

  const span = ask.scope === "month" ? name : ask.scope === "rest" ? `${name} to December` : `every month of ${ask.year} still ahead`;
  let outcome: SaveOutcome;
  let words: string;

  if (ask.kind === "limit") {
    // "raise my food limit by 500": the limit set, moved by the figure, never below nothing.
    const was = plan.categories?.[ask.name]?.[ask.month - 1] ?? 0;
    const value = ask.by ? Math.max(0, was + ask.value) : ask.value;
    outcome = saveLimit(plan, ask.year, ask.month, ask.name, value, ask.scope, asOf, at);
    words =
      value > 0
        ? `${ask.name} limited to ${formatMoney(value)} a month${ask.by ? `, was ${formatMoney(was)}` : ""}, ${span}.`
        : `The limit on ${ask.name} removed, ${span}.`;
  } else {
    const current = budgetForMonth(budgets, ask.year, ask.month);
    const value = valueFor(ask, budgets, ask.month);
    outcome = saveTracks(plan, ask.year, ask.month, value, ask.scope, asOf, at);
    words =
      ask.kind === "copy"
        ? `${span}: the same budget as the month before, ${formatMoney(value.spending)} for spending and ${formatMoney(value.billsSubs)} for bills and subscriptions.`
        : `${span}: ${ask.kind === "tracks" && ask.total !== undefined ? `${formatMoney(ask.total)} in all, ` : ""}${formatMoney(value.spending)} for spending and ${formatMoney(value.billsSubs)} for bills and subscriptions, was ${formatMoney(
            current.spending,
          )} and ${formatMoney(current.billsSubs)}.`;
  }

  const changes = outcome.revisions.map((r, i) => revisionSummary(ask.year, outcome.written[i] ?? ask.month, r));
  return { year: ask.year, outcome, words, changes };
}

/** The two tracks one month would take under this ask. */
function valueFor(ask: BudgetAsk, budgets: Budgets, month: number): { spending: Centavos; billsSubs: Centavos } {
  const current = budgetForMonth(budgets, ask.year, month);
  if (ask.kind === "copy") {
    const prevYear = ask.month === 1 ? ask.year - 1 : ask.year;
    const prevMonth = ask.month === 1 ? 12 : ask.month - 1;
    return budgetForMonth(budgets, prevYear, prevMonth);
  }
  if (ask.kind === "tracks" && ask.by) {
    // A change to what each month already has, never below nothing.
    return { spending: Math.max(0, current.spending + (ask.spending ?? 0)), billsSubs: Math.max(0, current.billsSubs + (ask.billsSubs ?? 0)) };
  }
  if (ask.kind === "tracks" && ask.total !== undefined) {
    // Bills inside the total: as said, as set for the month, or as the usual plan has them, never more than the total.
    const bills = Math.min(ask.total, ask.billsSubs ?? (current.billsSubs > 0 ? current.billsSubs : (ask.billsHint ?? 0)));
    return { spending: ask.total - bills, billsSubs: bills };
  }
  if (ask.kind === "tracks") return { spending: ask.spending ?? current.spending, billsSubs: ask.billsSubs ?? current.billsSubs };
  return current;
}

/** "September to December": each month on its own, closed ones left alone. */
function planRange(ask: BudgetAsk, budgets: Budgets, start: ReturnType<typeof budgetForYear>, last: number, asOf: IsoDate, at: string): BudgetPlan {
  let plan = start;
  const written: number[] = [];
  const skipped: number[] = [];
  const revisions: SaveOutcome["revisions"][number][] = [];

  for (let m = ask.month; m <= last; m += 1) {
    if (monthLock(ask.year, m, asOf).state === "closed") {
      skipped.push(m);
      continue;
    }
    const out =
      ask.kind === "limit"
        ? saveLimit(plan, ask.year, m, ask.name, ask.by ? Math.max(0, (plan.categories?.[ask.name]?.[m - 1] ?? 0) + ask.value) : ask.value, "month", asOf, at)
        : saveTracks(plan, ask.year, m, valueFor(ask, budgets, m), "month", asOf, at);
    if (out.refused) {
      skipped.push(m);
      continue;
    }
    plan = out.plan;
    written.push(...out.written);
    revisions.push(...out.revisions);
  }

  const from = MONTH_NAMES[ask.month - 1] ?? "";
  const to = MONTH_NAMES[last - 1] ?? "";
  const span = `${from} to ${to} ${ask.year}`;
  const value = valueFor(ask, budgets, ask.month);
  const words =
    ask.kind === "limit"
      ? ask.by
        ? `${ask.name} limit ${ask.value >= 0 ? "raised" : "lowered"} by ${formatMoney(Math.abs(ask.value))} a month, ${span}.`
        : ask.value > 0
          ? `${ask.name} limited to ${formatMoney(ask.value)} a month, ${span}.`
          : `The limit on ${ask.name} removed, ${span}.`
      : ask.kind === "copy"
        ? `${span}: the same budget as ${MONTH_NAMES[(ask.month + 10) % 12] ?? "the month before"}, ${formatMoney(value.spending)} for spending and ${formatMoney(value.billsSubs)} for bills and subscriptions each month.`
        : `${span}: ${formatMoney(value.spending)} for spending and ${formatMoney(value.billsSubs)} for bills and subscriptions each month.`;
  const allClosed = written.length === 0 && skipped.length > 0 && skipped.every((m) => monthLock(ask.year, m, asOf).state === "closed");
  const outcome: SaveOutcome = {
    plan,
    written,
    skipped,
    revisions,
    ...(allClosed ? { refused: `Every month from ${from} to ${to} ${ask.year} is closed. Closed months are edited one at a time on the Budget screen, with a reason.` } : {}),
  };
  const changes = revisions.map((r, i) => revisionSummary(ask.year, written[i] ?? ask.month, r));
  return { year: ask.year, outcome, words, changes };
}

/**
 * A figure of money in a message, once its dates are gone.
 *
 * Years, days of a month ("September 13", "13 Sept", "9/13") and counts of
 * months ("for 3 months") are taken out first; any number left counts. It
 * needed three digits, so "the amount is 4.25" read as no figure at all, and
 * a sentence about cash back became a budget change (26 September 2026).
 */
export function namesMoneyFigure(text: string): boolean {
  const left = text
    .replace(/\b20\d{2}\b/g, " ")
    .replace(/\b\d{1,2}\s+months?\b/gi, " ")
    .replace(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(st|nd|rd|th)?\b/gi, " ")
    .replace(/\b\d{1,2}(st|nd|rd|th)?\s+(of\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b/gi, " ")
    .replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, " ");
  return /(?:₱|php\s*)?\d[\d,]*(?:\.\d+)?|\b\d+(?:\.\d+)?\s*k\b/i.test(left);
}

/**
 * Money moving, in the owner's words: an entry or a question about one,
 * never a budget. Received, paid, spent, bought, cash back, sent, a
 * withdrawal, a reimbursement, a loan.
 */
export function saysMoneyMoved(text: string): boolean {
  return /\b(re?cei?e?ve?d?|recieved|got|paid|pay|spent|spend|bought|buy|purchased?|cash ?back|sent|send|transferr?ed|withdr[ae]w\w*|deposit\w*|earned|salary|allowance|reimburs\w*|refund\w*|borrowed|lent|loan)\b/i.test(
    text,
  );
}


/**
 * Why a budget change changed nothing, in terms of what was asked. "Copy
 * last month's budget to September" with none set last month, and "remove
 * the limit on Food" with no limit, both said "the budget already reads that
 * way" (22 December 2026 sweep), which explains neither.
 */
export function unchangedWords(ask: BudgetAsk, budgets: Budgets): string {
  const month = `${MONTH_NAMES[ask.month - 1] ?? "that month"} ${ask.year}`;
  if (ask.kind === "limit") {
    return ask.value === 0
      ? `${ask.name} has no limit in ${month}, so there is nothing to remove.`
      : `Nothing to change: the ${ask.name} limit is already ${formatMoney(ask.value)} in ${month}.`;
  }
  const before = ask.month === 1 ? { year: ask.year - 1, month: 12 } : { year: ask.year, month: ask.month - 1 };
  if (ask.kind === "copy") {
    const from = budgetForMonth(budgets, before.year, before.month);
    const set = from.spending + from.billsSubs;
    const name = `${MONTH_NAMES[before.month - 1] ?? "the month before"} ${before.year}`;
    return set === 0
      ? `${name} has no budget to copy. Say "make a budget for ${MONTH_NAMES[ask.month - 1] ?? "that month"}" and I work one out from your usual months, or name the amount.`
      : `Nothing to change: ${month} already has the same budget as ${name}.`;
  }
  return `Nothing to change: ${month}'s budget already reads that way.`;
}
