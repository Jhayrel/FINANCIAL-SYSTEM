/**
 * The months ahead, worked out one by one: what comes in, what goes out, and
 * what the spending wallets hold at the end of each.
 *
 * ── Why ────────────────────────────────────────────────────────────────────
 *
 * The owner, 23 December 2026: "it can also show future or etc like
 * projection", "not trigger by by keyword or anything like it will be
 * accurate", and in the same talk "make a visualization how will next year
 * look" and "If I have 500k salary per month give me a full breakdown how
 * will that scenario will play". The first got next month's budget, the
 * second was worked out as one month's money arriving today, and "how will
 * next year look" by itself had no answer at all when no model was there.
 *
 * ── Whose figures ──────────────────────────────────────────────────────────
 *
 * The Budget screen's forecast (`outlook.ts`) for what is known: bills at
 * their latest amount, the debt payments due, the Planner's plans due. This
 * adds the running total, from what the wallets hold now.
 *
 * The day to day is not the forecast's. A usual month leaves one-off buys
 * out, which is right for one month's budget and wrong for a year of them:
 * a year always has some: added up from usual months, a year promised money
 * that never builds up. So what comes in and what goes out here is what the full months kept really averaged, one-offs
 * and all (`keptMonths`), and what usual months alone would leave is said
 * beside it: the difference is what the one-off buys cost. With under three
 * months kept there is no average worth the name, and usual months are used.
 *
 * ── What is asked ──────────────────────────────────────────────────────────
 *
 * Three things have to be there, none of them a single word: a time ahead
 * (or a way of living that carries on), a question about the money as a
 * whole, and nothing else it is about. "How will next year look" has them.
 * "How much will I spend on food next month" is about food, "what is due
 * next month" about bills, "plan my trip in March" is not a question.
 */

import { asksForecast } from "./chartAsk";
import { keptMonths } from "./habitCompare";
import { MONTH_NAMES, daysInMonth } from "./dates";
import type { Debt } from "./debt";
import type { Centavos } from "./money";
import { outlookFor, type MonthOutlook } from "./outlook";
import { usualDayOf } from "./setAside";
import { costOf, incomeOf } from "./totals";
import type { Budgets, IsoDate, Transaction } from "./types";

// ── What would be different ──────────────────────────────────────────────────

/** An amount every so often: "2,000 a month", "200 a day". */
export interface Rate {
  readonly amount: Centavos;
  readonly per: "day" | "week" | "half" | "month" | "year";
}

export type Change =
  /** What comes in: this much instead, or this much on top. */
  | { readonly kind: "income"; readonly rate: Rate; readonly more: boolean }
  /** What comes in, times this ("doubles", "20% less"). */
  | { readonly kind: "incomeBy"; readonly part: number }
  /** Kept out of the wallets each month, into savings. */
  | { readonly kind: "save"; readonly rate: Rate | null; readonly part: number | null }
  /** The day to day spending, or one kind of it, becomes this much. */
  | { readonly kind: "spend"; readonly rate: Rate; readonly name: string | null }
  /** Less of it, by a share or an amount. */
  | { readonly kind: "cut"; readonly rate: Rate | null; readonly part: number | null; readonly name: string | null }
  /** No longer paid or bought: a bill, a subscription, a kind. */
  | { readonly kind: "stop"; readonly name: string }
  /** Once, in one month (null: the first one ahead). */
  | { readonly kind: "buy" | "get"; readonly label: string; readonly amount: Centavos; readonly at: number | null };

export interface Reach {
  /** The first and last months asked about, counted from year 0 (`year * 12 + month - 1`). */
  readonly first: number;
  readonly last: number;
  /** False when no time was said and one was chosen here. */
  readonly named: boolean;
}

export type AheadAbout = "look" | "have" | "lasts" | "save";

export interface AheadAsk {
  readonly reach: Reach;
  readonly about: AheadAbout;
  readonly changes: readonly Change[];
  /** A figure in the condition that nothing here could work in, in their words. */
  readonly unread: string | null;
  /** Every month asked for: "month by month", "full breakdown", "table". */
  readonly monthly: boolean;
  /** What a month can be budgeted at was asked, over months ahead: "how can I budget my money next year". */
  readonly budget?: boolean;
}

const indexOfDay = (d: IsoDate): number => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)) - 1;
const yearOf = (i: number): number => Math.floor(i / 12);
const monthOf = (i: number): number => (i % 12) + 1;
const nameOf = (i: number): string => `${MONTH_NAMES[i % 12] ?? ""} ${yearOf(i)}`;

const COUNTS: Readonly<Record<string, number>> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, few: 3, couple: 2,
};
const COUNT = String.raw`(\d{1,2}|an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|few|couple(?:\s+of)?)`;
const countOf = (word: string): number => (/^\d+$/.test(word) ? Number(word) : (COUNTS[word.toLowerCase().replace(/\s+of$/, "")] ?? 1));

const MONTH = String.raw`(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)`;
const monthIndex = (word: string): number => MONTH_NAMES.findIndex((n) => n.toLowerCase().startsWith(word.toLowerCase().slice(0, 3)));

/** As far ahead as a usual month says anything worth drawing. */
const FURTHEST = 24;

/** The time ahead a question names, or null when it names none. */
export function reachIn(text: string, asOf: IsoDate): Reach | null {
  const q = text.toLowerCase();
  const now = indexOfDay(asOf);
  const y = yearOf(now);
  const to = (last: number, first = now + 1): Reach => {
    const end = Math.min(last, now + FURTHEST);
    return { first: Math.min(first, end), last: end, named: true };
  };

  // "in 6 months", "the next 3 months", "a year from now", "for 2 years", "half a year".
  const half = /\b(?:in|after|for|within|over|next|the\s+next)\s+half\s+a\s+year\b|\bhalf\s+a\s+year\s+(?:from\s+now|later|ahead)\b/.test(q);
  if (half) return to(now + 6);
  const counted =
    new RegExp(String.raw`\b(?:in|after|for|within|over|next|coming|following|about|around)\s+(?:the\s+)?(?:next\s+|coming\s+|following\s+)?(?:a\s+)?${COUNT}\s+(?:more\s+)?(month|year|yr)s?\b(?!\s+(?:ago|old))`).exec(q) ??
    new RegExp(String.raw`\b${COUNT}[\s-]+(month|year|yr)s?\s+(?:from\s+(?:now|today)|ahead|later|forward|projection|forecast|outlook)\b`).exec(q);
  if (counted?.[1] && counted[2]) {
    const n = countOf(counted[1]) * (counted[2] === "month" ? 1 : 12);
    if (n >= 1) return to(now + n);
  }

  // A month by name: "by june", "until march 2027", "december next year", "january to april".
  const named: { readonly at: number; readonly index: number }[] = [];
  for (const m of q.matchAll(new RegExp(String.raw`\b${MONTH}\b\.?(?:,?\s+(?:of\s+)?(?:(20\d{2})|(next\s+year)|(this\s+year)))?`, "g"))) {
    const word = m[1] ?? "";
    // "may" beside no word for a month is "may I".
    if (word === "may" && !m[2] && !m[3] && !m[4] && !/\b(?:in|for|of|on|by|until|till|to|from|this|next|and|before)\s+$/.test(q.slice(0, m.index))) continue;
    const month = monthIndex(word);
    if (month < 0) continue;
    const here = y * 12 + month;
    const index = m[2] ? Number(m[2]) * 12 + month : m[3] ? here + 12 : m[4] ? here : here > now || (here === now && /\b(?:end|by|until|till)\b/.test(q)) ? here : here + 12;
    named.push({ at: m.index ?? 0, index });
  }
  if (named.length > 0) {
    const last = Math.max(...named.map((n) => n.index));
    if (last < now) return null;
    const first = Math.min(...named.map((n) => n.index));
    if (named.length > 1 && first < last && /\b(?:to|through|thru|until|till|and)\b|\s-\s/.test(q.slice(named[0]?.at ?? 0))) return to(last, Math.max(now + 1, first));
    // Up to it when a run is meant ("by june"); that month alone when it is ("how will march look").
    return /\b(?:by|until|till|before|up\s+to|come|end\s+of|through)\b/.test(q) || last === now ? to(last) : to(last, last);
  }

  // A year: the one coming, or one by its number.
  const year = /\b(20\d{2})\b/.exec(q);
  if (year?.[1] && Number(year[1]) > y) return to(Number(year[1]) * 12 + 11, Number(year[1]) * 12);
  if (/\b(?:next|coming|upcoming|following)\s+year\b|\bsusunod\s+na\s+taon\b/.test(q)) return to((y + 1) * 12 + 11, (y + 1) * 12);
  if (/\b(?:end|rest|remainder|remaining\s+(?:part|months?))\s+of\s+(?:the\s+|this\s+)?year\b|\byear[\s-]?end\b|\bby\s+(?:the\s+)?new\s+year\b|\b(?:will|would|does|might)\b[^.?!]{0,24}\bthis\s+year\b|\bthis\s+year\s+(?:will|would)\b/.test(q)) return to(y * 12 + 11);
  if (/\bnext\s+quarter\b/.test(q)) return to(now + 3);
  if (/\bnext\s+month\b|\bsusunod\s+na\s+buwan\b/.test(q)) return to(now + 1);
  if (/\b(?:coming|upcoming|next|following)\s+(?:few\s+)?months\b|\bmonths\s+(?:ahead|to\s+come)\b|\b(?:the|my|our)\s+future\b|\blong[\s-]+(?:term|run)\b/.test(q)) return to(now + 6);
  return null;
}

/** A way of living that carries on: a time ahead without one being named. */
const KEEPS =
  /\bkeep(?:s|ing)?\b[^.?!]{0,30}\b(?:like\s+(?:this|that)|this\s+(?:way|up)|spend\w*|at\s+this\s+(?:rate|pace)|the\s+same|going)\b|\bcontinu\w*\b[^.?!]{0,30}\b(?:like\s+(?:this|that)|this\s+way|spend\w*|the\s+same)\b|\bat\s+this\s+(?:rate|pace)\b|\b(?:if\s+)?nothing\s+changes\b|\b(?:the\s+)?way\s+i(?:'?m|\s+am)?\s+(?:spend\w*|going)\b|\bspend(?:ing)?\s+like\s+this\b|\bif\s+this\s+goes\s+on\b|\bganito\s+pa\s*rin\b/i;

/** A condition set: "if I", "what if", "suppose", "let's say", "kung". */
/** "On 40k a month what would it look like": imagined, without an "if". */
const WOULD = /\bwould\b/i;
const CONDITION = /\b(?:if|kung|kapag|suppose|supposing|assuming|imagine|pretend|say\s+(?:that\s+)?i|let'?s\s+say|once\s+i|when\s+i)\b/i;

const LASTS =
  /\brun(?:ning|s)?\s+out\b|\b(?:will|would|does|can|could)\s+(?:my\s+|the\s+|this\s+)?(?:money|cash|savings?|wallets?|it)\s+(?:still\s+)?last\b|\bhow\s+long\b[^.?!]{0,30}\blast\b|\bgo(?:ing)?\s+(?:broke|negative|bankrupt|to\s+zero|into\s+the\s+red)\b|\bbe\s+(?:broke|bankrupt|ok|okay|fine|alright|all\s+right|safe|short)\b|\bsurviv\w*\b|\b(?:have|be)\s+enough\b|\bmauubos\b|\bmaubusan\b/i;
const SAVES = /\bhow\s+much\b[^.?!]{0,40}\b(?:save[ds]?|saving|set\s+aside|put\s+(?:away|aside)|maiipon|ipon)\b|\b(?:can|could|will|would)\s+i\s+(?:be\s+able\s+to\s+)?save\b/i;
const HAS =
  /\bhow\s+much\b[^.?!]{0,40}\b(?:will|would|can|could|might|do|am)\b[^.?!]{0,24}\b(?:have|hold|be\s+left|remain\w*|left|end\s+(?:up\s+)?with)\b|\bhow\s+much\b[^.?!]{0,16}\b(?:money|cash)\b[^.?!]{0,30}\b(?:have|left|by|in)\b|\bwhat\s+(?:will|would)\s+(?:my\s+(?:money|balance|wallets?|cash|savings?)|i\s+have)\b|\bmy\s+(?:money|balance|wallets?|cash|finances?)\s+(?:will|would|be|look)\b|\bmagkano\b/i;
const LOOKS =
  /\blook(?:s|ing)?(?:\s+like)?\b|\bplay(?:s|ing)?(?:\s+out)?\b|\bturn\s+out\b|\bend\s+up\b|\bpicture\b|\bscenario\b|\bproject(?:ion|ions|ed)?\b|\boutlook\b|\bforecast\w*\b|\bpredict\w*\b|\bwhat\s+(?:will|would|could|might|happens?|is\s+going\s+to)\b|\bwhat'?s\s+going\s+to\s+happen\b|\bwhere\s+(?:will|would|am)\s+i\b|\bhow\s+(?:will|would|am|do|does)\s+(?:i|my|the|it|that|this)\b|\bhow'?s\s+(?:my\s+)?(?:next|the\s+coming)\b|\b(?:visuali[sz]\w*|chart|graph|break\s*down|table|analy[sz]\w*|month\s+by\s+month)\b|\bmangyayari\b|\b(?:show|see|give|project|visuali[sz]e|draw)\b[^.?!]{0,30}\b(?:money|finances?|cash\s*flow|balances?|wallets?)\b/i;

/** Asked, or asked to be shown. A thing told ("I will earn 30k a month") is not a question. */
const ASKS =
  /\?|^\s*(?:so\s+|and\s+|but\s+|ok(?:ay)?\s+|then\s+|also\s+|now\s+|hey\s+|please\s+|pls\s+|claude\s+)*(?:how|what|where|when|will|would|can|could|should|is|are|am|do|does|which|if|suppose|imagine|let'?s\s+say|assuming|kung|paano|ano|magkano)\b|\bhow\s+(?:much|many|long|will|would|is|are|am|do|does)\b|\bwhat\s+(?:if|will|would|happens?|is|are)\b|\bwhere\s+(?:will|would)\b|\b(?:show|give|make|draw|paint|see|want|need|project|forecast|predict|visuali[sz]e|break\s*down|analy[sz]e|tell\s+me|explain|work\s+out|calculate|compute)\b/i;

/** About what has been, not what is ahead. */
const PAST = /\b(?:did|have\s+i|has\s+(?:it|my)|was|were|saved|spent|been|past|last|ago|so\s+far|yesterday)\b/i;
const AHEAD_TENSE = /\b(?:will|would|can|could|going\s+to|gonna|might|if)\b/i;

/** A subject of its own, with its own answer. */
const OTHER =
  /\b(?:budgets?|allocat\w*|planner|plans?|planning|reminders?|statements?|pdf|csv|receipts?|entr(?:y|ies)|transactions?|bills?|subscriptions?|debts?|loans?|owe[ds]?|interest|fees?|charges?|goals?|limits?|bin|activity|due|birthday|afford|trip)\b/i;

/** How to spread their money over the months ahead, or what each of them can take. */
const BUDGETS_AHEAD =
  /\b(?:budget|manage|stretch|divide|spread|allocate|handle|use)\b[^.?!]{0,24}\b(?:money|cash|pera|income|it)\b|\b(?:can|could|should)\s+i\s+(?:only\s+)?spend\b[^.?!]{0,12}\b(?:each|every|a|per)\s+month\b|\bbudget\b[^.?!]{0,20}\b(?:each|every|a|per)\s+month\b/i;

/** Asked to be done, not asked about. */
const DOES = /^\s*(?:(?:please|pls|can\s+you|could\s+you|i\s+(?:want|need|plan|would\s+like)\s+(?:you\s+)?to|help\s+me)\s+)*(?:add|set|record|log|save|move|transfer|remind|delete|remove|edit|change|put|buy|pay|plan)\b/i;

// ── The changes a sentence sets out ──────────────────────────────────────────

const NUM = String.raw`(?:₱|php\s*|p(?=\d))?\s*(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d+)?)\s*(k|thousand|m|million)?\b(?!\s*(?:%|percent|months?\b|years?\b|days?\b|weeks?\b))`;
const PER = String.raw`(?:\s*(?:pesos?|php))?\s*(?:(?:salary|income|pay|sahod|sweldo|allowance|savings?|profit)\s+)?(?:(?:more|extra|less|additional)\s+)?(?:(?:a|an|per|each|every|kada|bawat|\/)\s*(day|araw|week|linggo|15\s+days|fifteen\s+days|2\s+weeks|two\s+weeks|month|buwan|year|taon)|(daily|weekly|monthly|yearly|annually|twice\s+a\s+month|semi-?monthly))`;

const amountOf = (n: string, unit: string | undefined): Centavos => {
  const times = !unit ? 1 : /^k|^t/i.test(unit) ? 1000 : 1_000_000;
  return Math.round(Number(n.replace(/,/g, "")) * times * 100);
};
const perOf = (a: string | undefined, b: string | undefined): Rate["per"] => {
  const w = (a ?? b ?? "month").toLowerCase().replace(/\s+/g, " ");
  if (/^(?:day|araw|daily)$/.test(w)) return "day";
  if (/^(?:week|linggo|weekly)$/.test(w)) return "week";
  if (/15|fifteen|weeks|twice|semi/.test(w)) return "half";
  if (/^(?:year|taon|yearly|annually)$/.test(w)) return "year";
  return "month";
};

/** What a rate comes to in a month of that many days. */
export function inAMonth(rate: Rate, days: number): Centavos {
  switch (rate.per) {
    case "day":
      return rate.amount * days;
    case "week":
      return Math.round((rate.amount * days) / 7);
    case "half":
      return rate.amount * 2;
    case "year":
      return Math.round(rate.amount / 12);
    default:
      return rate.amount;
  }
}

const escaped = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");

/** A thing bought or got once is worth this much at least, or a stray figure would be one. */
const WORTH_WORKING: Centavos = 10_000;

/**
 * The changes in a sentence, and the sentence without them. `names`: the
 * owner's bills, subscriptions and kinds of spending.
 */
export function changesIn(text: string, names: readonly string[], asOf: IsoDate): { readonly changes: readonly Change[]; readonly rest: string } {
  const changes: Change[] = [];
  let rest = text;
  const take = (re: RegExp, make: (m: RegExpExecArray) => Change | null): void => {
    for (let i = 0; i < 4; i += 1) {
      const m = re.exec(rest);
      if (!m) return;
      const made = make(m);
      if (!made) return;
      changes.push(made);
      rest = `${rest.slice(0, m.index)} , ${rest.slice(m.index + m[0].length)}`;
    }
  };
  const known = [...names].filter((n) => n.trim().length > 1).sort((a, b) => b.length - a.length);
  const NAME = known.length > 0 ? `(${known.map(escaped).join("|")})` : "((?!))";
  const real = (name: string): string => known.find((n) => n.toLowerCase() === name.toLowerCase().replace(/\s+/g, " ")) ?? name;
  const MY = String.raw`(?:(?:on|for|my|the|all|of|buying|paying|using|spending)\s+)*`;
  const PCT = String.raw`(\d{1,3})\s*(?:%|percent)`;
  const partOf = (half: string | undefined, pct: string | undefined): number | null => (half ? 0.5 : pct ? Math.min(100, Number(pct)) / 100 : null);

  // Less of a kind, or of the spending as a whole: "cut my food in half", "spend 10% less", "reduce spending by 2000 a month".
  take(new RegExp(String.raw`\b(?:cut(?:ting)?|reduc\w*|lower\w*|lessen\w*|trim\w*|bawas\w*)\s+(?:down\s+)?${MY}(?:(spending|expenses?|gastos)|${NAME})(?:\s+(?:spending|expenses?))?\s*(?:by|in|to|with)?\s*(?:(half)|${PCT}|${NUM}(?:${PER})?)`, "i"), (m) => {
    const name = m[2] ? real(m[2]) : null;
    const part = partOf(m[3], m[4]);
    if (part !== null) return { kind: "cut", rate: null, part, name };
    return m[5] ? { kind: "cut", rate: { amount: amountOf(m[5], m[6]), per: perOf(m[7], m[8]) }, part: null, name } : null;
  });
  take(new RegExp(String.raw`\bspend(?:ing)?\s+(?:only\s+)?(?:(half)|${PCT})\s*(?:less|of\s+(?:what|it)|lower)?\s*(?:${MY}${NAME})?`, "i"), (m) => {
    const part = partOf(m[1], m[2]);
    return part === null ? null : { kind: "cut", rate: null, part: /\bof\b/i.test(m[0]) && m[2] ? 1 - part : part, name: m[3] ? real(m[3]) : null };
  });
  take(new RegExp(String.raw`\bspend(?:ing)?\s+${NUM}\s*(?:pesos?\s+)?less(?:${PER})?|\bspend(?:ing)?\s+less\s+by\s+${NUM}(?:${PER})?`, "i"), (m) => {
    const n = m[1] ?? m[5];
    return n ? { kind: "cut", rate: { amount: amountOf(n, m[2] ?? m[6]), per: perOf(m[3] ?? m[7], m[4] ?? m[8]) }, part: null, name: null } : null;
  });

  // Set aside: "save 2000 a month", "save 20% of my salary".
  take(new RegExp(String.raw`\b(?:sav(?:e|es|ing)|set(?:ting)?\s+aside|put(?:ting)?\s+(?:away|aside)|invest\w*|mag-?ipon\w*|ipon)\b[^.?!\d₱]{0,24}(?:${PCT}|${NUM}${PER})`, "i"), (m) =>
    m[1] ? { kind: "save", rate: null, part: Math.min(100, Number(m[1])) / 100 } : m[2] ? { kind: "save", rate: { amount: amountOf(m[2], m[3]), per: perOf(m[4], m[5]) }, part: null } : null,
  );

  // The spending becomes this much: "if I only spend 10k a month", "live on 300 a day", "spend 2000 a month on food".
  take(new RegExp(String.raw`\b(?:spend(?:ing)?|live\s+on|living\s+on|gastos(?:in)?|gumastos|limit\s+(?:myself|my\s+spending)\s+to|keep\s+(?:my\s+)?spending\s+(?:at|to|under|below|within))\b[^.?!\d₱]{0,24}${NUM}${PER}(?:\s+(?:on|for|in)\s+(?:my\s+)?${NAME})?`, "i"), (m) =>
    m[1] ? { kind: "spend", rate: { amount: amountOf(m[1], m[2]), per: perOf(m[3], m[4]) }, name: m[5] ? real(m[5]) : null } : null,
  );

  // What comes in.
  const PAYS = String.raw`(?:earn\w*|mak(?:e|es|ing)|made|receiv\w*|recieve\w*|get(?:s|ting)?|got|have|has|had|having|with|on|at|to|is|was|becomes?|salary|income|pay|paid|sahod|sweldo|allowance|kita|kumikita)`;
  const more = (m: RegExpExecArray): boolean => /\b(?:more|extra|additional|another|on\s+top|raise[ds]?|increas\w*\s+(?:by|of)|plus|dagdag)\b/i.test(m[0]);
  take(new RegExp(String.raw`\b(?:(?:my\s+)?(?:income|salary|pay|sahod|sweldo|earnings?|allowance)\s+(?:is\s+|was\s+|gets?\s+|will\s+be\s+)?)(?:(doubles?d?|doubled)|(halves|halved|cut\s+in\s+half)|(?:goes\s+up|rises?|increas\w*|grows?|is\s+up|raised?)\s+(?:by\s+)?${PCT}|(?:goes\s+down|falls?|drops?|decreas\w*|is\s+down|cut|lower\w*)\s+(?:by\s+)?${PCT})|\b(?:double|(?:a\s+)?${PCT}\s+(?:raise|increase\s+in\s+(?:pay|salary|income)))\b(?:\s+(?:my\s+)?(?:income|salary|pay))?`, "i"), (m) => {
    const up = m[3] ?? m[5];
    if (up) return { kind: "incomeBy", part: 1 + Number(up) / 100 };
    if (m[4]) return { kind: "incomeBy", part: Math.max(0, 1 - Number(m[4]) / 100) };
    return { kind: "incomeBy", part: m[2] ? 0.5 : 2 };
  });
  take(new RegExp(String.raw`\b${PAYS}\b[^.?!\d₱]{0,34}${NUM}\s*(?:pesos?\s+)?(?:(?:salary|income|pay|sahod|sweldo|allowance|more|extra|additional|raise)\s+){0,2}${PER}(?:\s+(?:more|extra|salary|income|pay))?`, "i"), (m) =>
    m[1] ? { kind: "income", rate: { amount: amountOf(m[1], m[2]), per: perOf(m[3], m[4]) }, more: more(m) } : null,
  );
  take(new RegExp(String.raw`${NUM}${PER}\s+(?:more\s+|extra\s+)?(?:salary|income|pay|sahod|sweldo|allowance|job|work)\b|\b(?:salary|income|sahod|sweldo)\s+(?:of|is|was|at|becomes?|to|ng|na)?\s*(?:about\s+|around\s+|only\s+)?${NUM}|\b(?:a\s+)?${NUM}\s*(?:pesos?\s+)?(?:raise|salary|sahod|sweldo|income)\b|\braise\s+of\s+${NUM}`, "i"), (m) => {
    const n = m[1] ?? m[5] ?? m[7] ?? m[9];
    const u = m[1] ? m[2] : m[5] ? m[6] : m[7] ? m[8] : m[10];
    return n ? { kind: "income", rate: { amount: amountOf(n, u), per: m[1] ? perOf(m[3], m[4]) : "month" }, more: more(m) } : null;
  });

  // "If I earn 30k" names no time: pay is a month's. Money made once, from a sale, is not pay.
  if (CONDITION.test(text)) {
    take(new RegExp(String.raw`\b(?:earn(?:ed|ing)?|mak(?:e|ing)|kumita|kumikita|sahod|sweldo)\s+(?:(?:ng|na|about|around|only|just|at\s+least)\s+)?${NUM}(?!\s*(?:pesos?\s+)?(?:from|by)\s+(?:sell\w*|the\s+sale))(?:\s+(?:more|extra)\b)?`, "i"), (m) =>
      m[1] ? { kind: "income", rate: { amount: amountOf(m[1], m[2]), per: "month" }, more: more(m) } : null,
    );
  }

  // No longer paid: "if I stop netflix", "without the internet", "no more gas".
  take(new RegExp(String.raw`\b(?:stop(?:s|ped|ping)?|cancel\w*|quit|drop(?:ped)?|without|no\s+more|give\s+up|unsubscrib\w*\s+(?:from|to)?|get\s+rid\s+of|remove)\s+(?:(?:my|the|paying|for|buying|spending|on|using|subscription|to|of)\s+)*${NAME}\b(?:\s+(?:subscription|bill))?`, "i"), (m) => (m[1] ? { kind: "stop", name: real(m[1]) } : null));

  // Once: "buy a 25k phone in march", "get a 10k bonus in december".
  const at = (piece: string): number | null => {
    const r = reachIn(piece, asOf);
    return r ? r.last : null;
  };
  const WHEN = String.raw`(?:\s+(?:in|on|by|this|next|sa|come)\s+(?:next\s+|this\s+|the\s+)?(?:month|year|${MONTH.replace("(", "(?:").replace(/\((?!\?)/g, "(?:")}(?:\s+(?:20\d{2}|next\s+year))?))?`;
  const THING = String.raw`((?!(?:a|an|per|each|every|month|day|week|year|pesos?|more|less|in|on|by|this|next|and|or|if|then|how|what|will|would)\b)[a-z][\w'-]*(?:\s+(?!(?:in|on|by|this|next|and|or|if|then|how|what|will|would|for|at|worth|when)\b)[a-z][\w'-]*){0,3})`;
  take(new RegExp(String.raw`\b(?:get|receive|got|win|have|with)\s+(?:a|an|my|another|the)?\s*(?:${NUM}\s*(?:pesos?\s+)?(?:as\s+(?:a|my)\s+)?(bonus|refund|gift|aginaldo|13th\s+month(?:\s+pay)?|scholarship|incentive|commission|prize)|(bonus|refund|gift|aginaldo|13th\s+month(?:\s+pay)?|scholarship|incentive|commission|prize)\s+(?:of|worth)\s+${NUM})${WHEN}`, "i"), (m) => {
    const n = m[1] ?? m[5];
    const label = m[3] ?? m[4] ?? "";
    return n ? { kind: "get", label: label.toLowerCase(), amount: amountOf(n, m[1] ? m[2] : m[6]), at: at(m[0]) } : null;
  });
  take(new RegExp(String.raw`\b(?:buy|buying|get|getting|purchase|order|pay\s+for|spend|bilhin|bibili|bumili(?:\s+ng)?)\s+(?:a|an|the|my|some|another|ng)?\s*(?:new\s+)?(?:${NUM}\s*(?:pesos?\s+)?(?:for\s+|on\s+)?(?:a\s+|an\s+|the\s+|my\s+)?(?:new\s+)?${THING}|${THING}\s+(?:for|worth|at|costing|that\s+costs?|which\s+costs?|=|is|na)?\s*(?:about\s+|around\s+)?${NUM})${WHEN}`, "i"), (m) => {
    const n = m[1] ?? m[5];
    const label = (m[3] ?? m[4] ?? "").trim().replace(/\s+/g, " ");
    const amount = n ? amountOf(n, m[1] ? m[2] : m[6]) : 0;
    return n && label && amount >= WORTH_WORKING ? { kind: "buy", label, amount, at: at(m[0]) } : null;
  });

  return { changes, rest };
}

const EVERY_MONTH = /\bmonth\s+by\s+month\b|\b(?:each|every)\s+month\b|\bper\s+month\b(?=[^.?!]*\b(?:table|show|list|breakdown)\b)|\bmonthly\s+(?:table|breakdown|list|view)\b|\btables?\b|\b(?:full|detailed|complete|whole)\s+(?:break\s*down|detail\w*|analy[sz]\w*|picture|table)\b|\bbreak\s*down\b|\bin\s+detail\b/i;

/** What a sentence asks of the months ahead. */
function aboutIn(text: string): AheadAbout | null {
  if (LASTS.test(text)) return "lasts";
  if (SAVES.test(text)) return "save";
  if (HAS.test(text)) return "have";
  return LOOKS.test(text) ? "look" : null;
}

const YEAR_AHEAD = 12;
const HALF_AHEAD = 6;

/** The owner's own names: what a month can be without (`things`), and what makes a question about one place or person (`others`: accounts, debts). */
export interface AheadNames {
  readonly things: readonly string[];
  readonly others: readonly string[];
}
const NO_NAMES: AheadNames = { things: [], others: [] };

/**
 * A figure said by itself in the same talk: "and if I save 3,000?", "how
 * about 40k", after a line that set one a month. It takes the last one's place.
 */
function bareChange(text: string, was: AheadAsk): Change | null {
  const m = new RegExp(NUM, "i").exec(text);
  if (!m?.[1]) return null;
  const amount = amountOf(m[1], m[2]);
  if (amount < WORTH_WORKING) return null;
  const rate: Rate = { amount, per: "month" };
  if (/\b(?:sav\w*|set\s+aside|put\s+(?:away|aside)|ipon)\b/i.test(text)) return { kind: "save", rate, part: null };
  if (/\b(?:earn\w*|salary|income|pay|sahod|sweldo|mak(?:e|ing)|kita)\b/i.test(text)) return { kind: "income", rate, more: /\b(?:more|extra)\b/i.test(text) };
  if (/\b(?:spend|spending|live|gastos)\b/i.test(text)) return { kind: "spend", rate, name: null };
  if (/[a-z]{3,}/i.test(text.replace(new RegExp(NUM, "i"), " ").replace(/\b(?:and|but|so|what|how|about|if|it|is|its|it's|make|only|just|then|with|at|on|for|instead|ok|okay|like|say|the|a|month|monthly|per|to|i|get|have|had|pesos?|php)\b/gi, " "))) return null;
  for (const c of [...was.changes].reverse()) {
    if (c.kind === "save") return { ...c, rate: { amount, per: c.rate?.per ?? "month" }, part: null };
    if (c.kind === "income" || c.kind === "spend") return { ...c, rate: { amount, per: c.rate.per } };
    if (c.kind === "buy" || c.kind === "get") return { ...c, amount };
  }
  return null;
}

/**
 * Whether a message asks about the months ahead, by itself or as the next
 * line of the same talk ("and if I save 3,000?", "what about until June?").
 * `before`: the owner's messages before it, newest first.
 */
export function readMonthsAhead(text: string, asOf: IsoDate, names: AheadNames = NO_NAMES, before: readonly string[] = []): AheadAsk | null {
  const own = readAlone(text, asOf, names);
  const adds = /^\s*and\b|\b(?:also|too|as\s+well|on\s+top)\b/i.test(text);
  if (own && !(adds && own.changes.length > 0)) return own;
  const words = text.trim().split(/\s+/).length;
  // The line right before it, or with one or two more follow-ups between: each is read on the one before.
  const past = before.filter((t) => !/^\s*\/\//.test(t)).slice(0, 3);
  const was = past.length > 0 && (own || (words <= 14 && !DOES.test(text))) ? readMonthsAhead(past[0] ?? "", asOf, names, past.slice(1)) : null;
  if (own) return was ? { ...own, reach: own.reach.named ? own.reach : was.reach, changes: [...was.changes.filter((c) => !own.changes.some((n) => sameThing(c, n))), ...own.changes] } : own;
  if (!was) return null;
  const read = changesIn(text, names.things, asOf);
  const rest = read.rest.replace(/[,\s]+/g, " ").trim();
  if (OTHER.test(rest) || PAST.test(rest) || named(rest, names)) return null;
  const long = new RegExp(String.raw`\b${COUNT}\s+(month|year)s?\b`, "i").exec(rest);
  const reach = reachIn(rest, asOf) ?? (long ? reachIn(`in ${long[0]}`, asOf) : null);
  const bare = read.changes.length === 0 && !reach ? bareChange(rest, was) : null;
  const said = { changes: bare ? [bare] : read.changes };
  // "Why", "how did you get that": the same months, each one shown.
  const monthly = EVERY_MONTH.test(text) || /^\s*(?:(?:but|and|so|ok)\s+)?(?:why|how\s+come|how\s+so|explain(?:\s+(?:it|that|this))?|how\s+did\s+you\s+(?:get|work|come|calculate|compute)\b.*|paano\s+(?:mo\s+)?nakuha|bakit)\s*[?.!]*\s*$/i.test(text);
  const carries = /^\s*(?:and|but|so|ok|okay|then|what|how|if|kung|paano|with|show|make\s+it|until|till|by|for|also|now|month\s+by\s+month|every\s+month|in|as\s+a\s+table)\b/i.test(text);
  if (!carries && !monthly) return null;
  // Every change said so far stays, unless this one is about the same thing: "and if I also save 2,000".
  if (said.changes.length > 0) {
    const kept = adds || /\bplus\b/i.test(text) ? was.changes.filter((c) => !said.changes.some((n) => sameThing(c, n))) : [];
    return { reach: reach ?? was.reach, about: was.about === "lasts" ? "look" : was.about, changes: [...kept, ...said.changes], unread: null, monthly };
  }
  if (reach) return { ...was, reach, monthly: monthly || was.monthly };
  return monthly ? { ...was, monthly: true } : null;
}

/** Where one request ends and the next starts. */
const JOINTS = /\s*[.?!;]\s+|\s*,?\s+(?:and\s+)?(?:also|then|plus|besides)\s+|\s*,?\s+and\s+|\s*,\s+/gi;

/**
 * A message that asks about the months ahead beside something else: "I want
 * a full breakdown of my budget next month, also make a visualization how
 * will next year look" got the budget and not a word of the year (23
 * December 2026). Cut in two, in the order said; null when it is one ask.
 */
export function splitAhead(text: string, asOf: IsoDate, names: AheadNames = NO_NAMES): readonly [string, string] | null {
  if (text.length > 320 || /^\s*\/\//.test(text) || readAlone(text, asOf, names)) return null;
  for (const m of text.matchAll(JOINTS)) {
    const left = text.slice(0, m.index).trim();
    const right = text.slice((m.index ?? 0) + m[0].length).trim();
    const [a, b] = [readAlone(left, asOf, names), readAlone(right, asOf, names)];
    if ((a === null) === (b === null)) continue;
    const other = a ? right : left;
    // The other half has to stand by itself, and be about something of its own.
    if (other.split(/\s+/).length < 3 || !(ASKS.test(other) || DOES.test(other)) || !(OTHER.test(other) || named(other, names))) continue;
    return [left, right];
  }
  return null;
}

const sameThing = (a: Change, b: Change): boolean => {
  const subject = (c: Change): string => (c.kind === "income" || c.kind === "incomeBy" ? "in" : c.kind === "spend" || c.kind === "cut" ? `out ${c.name ?? ""}` : c.kind === "save" ? "save" : c.kind === "stop" ? `stop ${c.name}` : `${c.kind} ${c.label}`);
  return subject(a) === subject(b);
};

const named = (text: string, names: AheadNames): boolean => [...names.things, ...names.others].some((n) => n.trim().length > 2 && new RegExp(`\\b${escaped(n)}\\b`, "i").test(text));

function readAlone(text: string, asOf: IsoDate, names: AheadNames): AheadAsk | null {
  if (text.length > 320 || /^\s*\/\//.test(text) || !ASKS.test(text)) return null;
  /*
   * How to budget the money left over next year drew
   * this year's spending against its budget (27 December 2026). It is about
   * the months ahead: what comes in, and what a month can take.
   */
  if (BUDGETS_AHEAD.test(text) && !/\d/.test(text.replace(/\b20\d{2}\b|\b\d{1,2}\s+months?\b/g, "")) && !DOES.test(text)) {
    const time = reachIn(text, asOf);
    if (time && time.last > time.first && !named(text, names)) return { reach: time, about: "look", changes: [], unread: null, monthly: /\bmonth\s+by\s+month\b|\b(?:full|detailed)\b/i.test(text), budget: true };
  }
  const { changes, rest } = changesIn(text, names.things, asOf);
  const conditional = CONDITION.test(text) || WOULD.test(text);
  if (DOES.test(text) && !conditional) return null;
  // What is left of the sentence once the changes are out is what it is about.
  if (OTHER.test(rest) || named(rest, names) || (PAST.test(rest) && !AHEAD_TENSE.test(rest))) return null;
  const now = indexOfDay(asOf);
  const about = aboutIn(rest);
  const time = reachIn(rest, asOf);
  // "How much in December" is what there is by then; "how will December look" is that month.
  const reach = time && about !== null && about !== "look" ? { ...time, first: Math.min(time.first, now + 1) } : time;
  const keeps = KEEPS.test(rest);
  const monthlyChange = conditional && changes.some((c) => c.kind === "income" || c.kind === "incomeBy" || c.kind === "save" || c.kind === "spend" || c.kind === "cut");
  const monthly = EVERY_MONTH.test(rest);
  // Figures of the condition that nothing above could read: said, never dropped in silence.
  const left = conditional ? /\bif\b[^.?!]*/i.exec(rest)?.[0] ?? "" : "";
  const unread = conditional && changes.length === 0 && !keeps && new RegExp(NUM, "i").test(left.replace(/\b20\d{2}\b/g, " ")) ? left.trim() : null;
  const none = (count: number): Reach => ({ first: now + 1, last: now + count, named: false });

  if (monthlyChange) return { reach: reach ?? none(YEAR_AHEAD), about: about ?? "look", changes, unread: null, monthly };
  if (reach) {
    if (!about) return null;
    // "Forecast the next 6 months" is the Budget screen's forecast by name, unless it is of the money itself.
    if (changes.length === 0 && about === "look" && asksForecast(rest) && !/\b(?:money|balances?|wallets?|cash|finances?|have|left)\b/i.test(rest)) return null;
    return { reach, about, changes, unread, monthly };
  }
  if (keeps && (about || conditional)) return { reach: none(HALF_AHEAD), about: about ?? "look", changes, unread, monthly };
  // "Will I run out of money": no time said, and the time is what is asked.
  if (about === "lasts" && /\b(?:run(?:ning|s)?\s+out|broke|bankrupt|negative|to\s+zero|mauubos|maubusan)\b/i.test(rest) && !/\b(?:today|tonight|tomorrow|this\s+(?:week|month)|yesterday)\b/i.test(rest)) {
    return { reach: none(HALF_AHEAD), about, changes, unread, monthly };
  }
  return null;
}

// ── Working them out ─────────────────────────────────────────────────────────

export interface AheadInput {
  /** The rows every report reads (`spreadCovered`). */
  readonly transactions: readonly Transaction[];
  readonly budgets: Budgets;
  readonly debts: readonly Debt[];
  readonly stopped?: readonly { readonly name: string; readonly since: IsoDate }[];
  readonly plansIn?: (year: number, month: number) => readonly { readonly name: string; readonly amount: Centavos }[];
  readonly asOf: IsoDate;
  /** The Dashboard's figures for the month running (`monthBrief`). */
  readonly safe: {
    readonly wallets: Centavos;
    readonly reservedBills: Centavos;
    readonly reservedDebt: Centavos;
    readonly reservedPlans: Centavos;
    readonly spentToday: Centavos;
    readonly monthDaysLeft: number;
  };
  /** What the savings accounts hold now. */
  readonly savings: Centavos;
}

export interface AheadMonth {
  readonly index: number;
  readonly name: string;
  readonly cameIn: Centavos;
  /** Spending, bills, debt payments and what is set aside. */
  readonly wentOut: Centavos;
  readonly end: Centavos;
  /** The same month with nothing changed. */
  readonly before: { readonly cameIn: Centavos; readonly wentOut: Centavos; readonly end: Centavos };
  /** Where usual months alone, no one-off buys and no one-off money, would leave it. */
  readonly lean: Centavos;
  readonly debtDue: Centavos;
  readonly planned: readonly { readonly name: string; readonly amount: Centavos }[];
}

/** What a month brings in and takes, without its plans and debt payments. */
export interface MonthFigures {
  readonly cameIn: Centavos;
  readonly wentOut: Centavos;
}

export interface MonthsAhead {
  readonly ask: AheadAsk;
  readonly asOf: IsoDate;
  /** What the spending wallets hold now, and what they are likely to hold when this month ends. */
  readonly wallets: Centavos;
  readonly opening: {
    readonly end: Centavos;
    readonly due: Centavos;
    readonly days: Centavos;
    readonly toCome: Centavos;
    /** The month running. */
    readonly name: string;
  };
  /** The months asked about, oldest first. Empty when only the month running was. */
  readonly months: readonly AheadMonth[];
  /** Every month from the next one, the ones before those asked about included. */
  readonly all: readonly AheadMonth[];
  /** What each month ahead is taken to be: the average of the full months kept, or a usual month when they are too few (`count` 0). */
  readonly each: MonthFigures & { readonly count: number };
  /** A usual month, one-offs left out: the Budget screen's. */
  readonly usual: MonthFigures;
  readonly steady: MonthOutlook["steadiness"];
  /** Each month with the changes, one-time ones left out. The same as `each` with none. */
  readonly changed: MonthFigures & { readonly saved: Centavos };
  /** What is put aside over the months ahead, and what the savings accounts hold now. */
  readonly saved: Centavos;
  readonly savings: Centavos;
  /** The first month the wallets end below zero, as things are and with the changes: null when none does in reach. */
  readonly runsOut: { readonly before: number | null; readonly now: number | null };
  /** What last year's same months had over a usual one, largest first. */
  readonly extras: readonly { readonly month: number; readonly item: string; readonly amount: Centavos }[];
}

/** The most months worked out to find when the money runs out. */
const SEARCH = 36;
/** Full months kept before their average says anything. */
const ENOUGH_MONTHS = 3;

export function monthsAhead(ask: AheadAsk, input: AheadInput): MonthsAhead | null {
  const r = workOut(ask, input);
  // "When will I run out of money", with no time said: as far as the month it does, so the answer and its chart hold that month.
  const at = r && !ask.reach.named && ask.about === "lasts" ? r.runsOut.now : null;
  return at !== null && at > ask.reach.last && at <= indexOfDay(input.asOf) + FURTHEST ? workOut({ ...ask, reach: { ...ask.reach, last: at } }, input) : r;
}

function workOut(ask: AheadAsk, input: AheadInput): MonthsAhead | null {
  const { transactions: rows, budgets, debts, asOf, safe } = input;
  const now = indexOfDay(asOf);
  const next = { year: yearOf(now + 1), month: monthOf(now + 1) };
  const common = { ...(input.stopped ? { stopped: input.stopped } : {}), debts };
  const running = outlookFor(rows, budgets, yearOf(now), monthOf(now), asOf, common);
  const last = Math.max(ask.reach.last, now);
  const of = (index: number): MonthOutlook => {
    const planned = input.plansIn?.(yearOf(index), monthOf(index)) ?? [];
    return outlookFor(rows, budgets, yearOf(index), monthOf(index), asOf, { ...common, readBefore: next, ...(planned.length > 0 ? { planned } : {}) });
  };
  const first = of(now + 1);
  if (first.read.length === 0 || (first.total <= 0 && first.income <= 0)) return null;
  const plansOf = (o: MonthOutlook): Centavos => (o.advice.planned ?? []).reduce((s, p) => s + p.amount, 0);

  // ── What a month ahead is taken to be ─────────────────────────────────────
  const kept = keptMonths(rows, asOf);
  const inKept = new Set(kept.map((m) => m.month));
  const bills = rows.filter((t) => (t.category === "Bills" || t.category === "Subscriptions") && inKept.has(t.date.slice(0, 7))).reduce((s, t) => s + costOf(t), 0);
  const count = kept.length >= ENOUGH_MONTHS ? kept.length : 0;
  const usualDaily = first.spending - plansOf(first);
  const each =
    count > 0
      ? { cameIn: Math.round(kept.reduce((s, m) => s + m.cameIn, 0) / count), daily: Math.round((kept.reduce((s, m) => s + m.wentOut, 0) - bills) / count) }
      : { cameIn: first.income, daily: usualDaily };

  // ── Where this month leaves the wallets ───────────────────────────────────
  const thisMonth = asOf.slice(0, 7);
  const received = rows.filter((t) => t.date.startsWith(thisMonth)).reduce((s, t) => s + incomeOf(t), 0);
  const day = usualDayOf(running.advice, [], daysInMonth(yearOf(now), monthOf(now)));
  const days = Math.max(0, day * safe.monthDaysLeft - Math.min(safe.spentToday, day));
  const due = safe.reservedBills + safe.reservedDebt + safe.reservedPlans;
  const toCome = Math.max(0, running.income - received);
  const opening = safe.wallets - due - days + toCome;

  const usualOf = (name: string): Centavos => {
    const a = first.advice;
    const line = [...a.items, ...a.bills, ...a.subscriptions].find((l) => l.name.toLowerCase() === name.toLowerCase());
    return line?.amount ?? 0;
  };
  const clampAt = (at: number | null): number => Math.min(Math.max(at ?? Math.max(ask.reach.first, now + 1), now + 1), Math.max(last, now + 1));

  /** One month with the changes: what comes in, what goes out, and what of that is set aside. `index` null: no one-time change. */
  const changedMonth = (o: MonthOutlook, index: number | null, days_: number): { cameIn: Centavos; wentOut: Centavos; saved: Centavos } => {
    let cameIn = each.cameIn;
    let daily = each.daily;
    let fixed = o.billsSubs + plansOf(o) + o.debtDue;
    for (const c of ask.changes) {
      if (c.kind === "income") cameIn = c.more ? cameIn + inAMonth(c.rate, days_) : inAMonth(c.rate, days_);
      else if (c.kind === "incomeBy") cameIn = Math.round(cameIn * c.part);
      else if (c.kind === "spend") daily = c.name ? daily - usualOf(c.name) + inAMonth(c.rate, days_) : inAMonth(c.rate, days_);
      else if (c.kind === "cut") {
        const base = c.name ? usualOf(c.name) : daily;
        daily -= Math.min(base, c.part !== null ? Math.round(base * c.part) : c.rate ? inAMonth(c.rate, days_) : 0);
      } else if (c.kind === "stop") {
        const bill = [...o.advice.bills, ...o.advice.subscriptions].find((l) => l.name.toLowerCase() === c.name.toLowerCase());
        if (bill) fixed -= bill.amount;
        else daily -= usualOf(c.name);
      } else if ((c.kind === "buy" || c.kind === "get") && index !== null && index === clampAt(c.at)) {
        if (c.kind === "buy") fixed += c.amount;
        else cameIn += c.amount;
      }
    }
    // Last, so a share is of what comes in with every other change.
    let saved = 0;
    for (const c of ask.changes) if (c.kind === "save") saved += c.part !== null ? Math.round(cameIn * c.part) : c.rate ? inAMonth(c.rate, days_) : 0;
    return { cameIn, wentOut: Math.max(0, daily) + fixed + saved, saved };
  };

  const all: AheadMonth[] = [];
  const extras: { month: number; item: string; amount: Centavos }[] = [];
  let end = opening;
  let endBefore = opening;
  let lean = opening;
  let saved = 0;
  for (let i = now + 1; i <= last; i += 1) {
    const o = i === now + 1 ? first : of(i);
    const out = each.daily + o.billsSubs + plansOf(o) + o.debtDue;
    const c = changedMonth(o, i, daysInMonth(yearOf(i), monthOf(i)));
    endBefore += each.cameIn - out;
    end += c.cameIn - c.wentOut;
    lean += o.income - o.total - o.debtDue;
    saved += c.saved;
    all.push({
      index: i,
      name: nameOf(i),
      cameIn: c.cameIn,
      wentOut: c.wentOut,
      end,
      before: { cameIn: each.cameIn, wentOut: out, end: endBefore },
      lean,
      debtDue: o.debtDue,
      planned: o.advice.planned ?? [],
    });
    if (i >= ask.reach.first) extras.push(...o.seasonal.map((s) => ({ month: i, item: s.item, amount: s.lastYear - s.usual })));
  }

  // ── When it runs out, looked for past the months asked about ──────────────
  const plain = changedMonth(first, null, 30);
  const apart = plansOf(first) + first.debtDue;
  const eachMonth = { cameIn: each.cameIn, wentOut: each.daily + first.billsSubs, count };
  const changed = { cameIn: plain.cameIn, wentOut: plain.wentOut - apart, saved: plain.saved };
  const firstBelow = (ends: readonly { readonly index: number; readonly end: Centavos }[], net: Centavos): number | null => {
    if (opening < 0) return now;
    const found = ends.find((m) => m.end < 0);
    if (found) return found.index;
    if (net >= 0) return null;
    const tail = ends[ends.length - 1] ?? { index: now, end: opening };
    const at = tail.index + Math.floor(tail.end / -net) + 1;
    return at <= now + SEARCH ? at : null;
  };

  return {
    ask,
    asOf,
    wallets: safe.wallets,
    opening: { end: opening, due, days, toCome, name: nameOf(now) },
    months: all.filter((m) => m.index >= ask.reach.first),
    all,
    each: eachMonth,
    usual: { cameIn: first.income, wentOut: usualDaily + first.billsSubs },
    steady: first.steadiness,
    changed,
    saved,
    savings: input.savings,
    runsOut: {
      before: firstBelow(all.map((m) => ({ index: m.index, end: m.before.end })), eachMonth.cameIn - eachMonth.wentOut),
      now: firstBelow(all, changed.cameIn - changed.wentOut),
    },
    extras: extras.sort((a, b) => b.amount - a.amount),
  };
}
