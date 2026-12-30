/**
 * Money the owner said is NOT coming.
 *
 * 30 December 2026: "I dont expect a salary of 9k on January so I will rely
 * on allowance" was kept as "PHP 9,000.00 is coming", because the reader of
 * expected money looks for "expect" beside a sum. The month was then
 * budgeted on the very money they had just taken out of it.
 *
 * Only their own words, and only pay: a purchase not made is none of this.
 */
import { MONTH_NAMES } from "./dates";
import type { Centavos } from "./money";
import type { IsoDate } from "./types";

const PAY = String.raw`(?:salary|sahod|sweldo|suweldo|income|wages?|kita|pay(?:check|day|ment)?|allowance|baon|bonus|commission|remittance|padala|stipend)`;
const SUM = String.raw`(?:₱\s*|php\s*)?\d[\d,]*(?:\.\d+)?\s*k?\b`;
const NOT = String.raw`(?:don'?t|do\s+not|won'?t|will\s+not|wouldn'?t|am\s+not|i'?m\s+not|not|can'?t|cannot|no\s+longer|never)`;
const TAKE = String.raw`(?:expect\w*|get(?:ting)?|receiv\w*|recieve\w*|count(?:ing)?\s+on|rely(?:ing)?\s+on|earn\w*)`;
const END = String.raw`(?=[.,](?!\d)|[;!?\n]|\s+(?:so|and|but|pero|kasi|because|then|i\s+will|i'?ll|lets|let'?s)\b|$)`;

/** One clause that says it, up to where the next begins. */
const CLAUSES: readonly RegExp[] = [
  new RegExp(String.raw`\b(?:i\s+)?${NOT}\s+(?:\w+\s+){0,2}?${TAKE}\s+(?:to\s+(?:get|receive)\s+)?(?:(?!\b(?:so|but|because)\b)[\w'₱.,]+\s+){0,5}?(?:${PAY}|${SUM})(?:[^.;!?\n]|\.(?=\d))*?${END}`, "i"),
  new RegExp(String.raw`\b(?:i\s+)?(?:won'?t|will\s+not|do\s+not|don'?t)\s+have\s+(?:any\s+|a\s+|my\s+|the\s+)?${PAY}\b(?:[^.;!?\n]|\.(?=\d))*?${END}`, "i"),
  new RegExp(String.raw`\b(?:there(?:'?s|\s+is|\s+will\s+be)\s+)?(?:no|without|walang|wala(?:ng|\s+akong|\s+pang|\s+na\s+akong)?|zero)\s+(?:more\s+|my\s+|any\s+|the\s+|a\s+|incoming\s+)?${PAY}\b(?:[^.;!?\n]|\.(?=\d))*?${END}`, "i"),
  new RegExp(String.raw`\b(?:my\s+|the\s+|ang\s+)?${PAY}\b[^.;,!?\n]{0,30}?\s(?:won'?t|will\s+not|is\s+not|isn'?t|does\s+not|doesn'?t|hindi|di)\s+(?:be\s+)?(?:com\w*|arriv\w*|there|sure|certain|darating)(?:[^.;!?\n]|\.(?=\d))*?${END}`, "i"),
  // "Hindi darating yung sweldo ko sa January", "hindi ako makakatanggap ng allowance".
  new RegExp(String.raw`\b(?:hindi|di|walang)\s+(?:na\s+|pa\s+|muna\s+|ako\s+|kami\s+){0,2}(?:darating|dadating|papasok|makukuha|matatanggap|makakatanggap|makakakuha|aasahan)\s+(?:(?!\b(?:kaya|pero|kasi)\b)[\w'-]+\s+){0,4}?${PAY}\b(?:[^.;!?\n]|\.(?=\d))*?${END}`, "i"),
];
/** "I don't expect more than 5000" says the most that comes, not that nothing does. */
const A_CEILING = /\b(?:more\s+than|over|above|higher\s+than|beyond|hihigit|lampas)\b/i;
/** "I can't get my budget right", "I don't get the income chart": not understood, never not received. */
const NOT_PAY = /\b(?:chart|graph|table|budget|figure|answer|question|why|how|part|section|line|entry|entries|report|category|screen)\b/i;

export interface NotComing {
  /** What will not come, in their word: "salary". */
  readonly what: string;
  /** Its size, when they said one. */
  readonly amount: Centavos | null;
  /** The month named, or null. */
  readonly month: { readonly year: number; readonly month: number } | null;
}

const clauseIn = (text: string): string | null => {
  for (const c of CLAUSES) {
    const m = c.exec(text);
    if (m && !A_CEILING.test(m[0]) && !NOT_PAY.test(m[0])) return m[0];
  }
  return null;
};

/** The message without what it says is not coming, so what is left can be read for what is. */
export function withoutNotComing(text: string): string {
  let rest = text;
  for (let i = 0; i < 4; i += 1) {
    const clause = clauseIn(rest);
    if (!clause) break;
    rest = rest.replace(clause, " ");
  }
  return rest;
}

const monthIn = (text: string, asOf: IsoDate): NotComing["month"] => {
  const y = Number(asOf.slice(0, 4));
  const m = Number(asOf.slice(5, 7));
  if (/\bnext\s+month\b|\bsusunod\s+na\s+buwan\b/i.test(text)) return m === 12 ? { year: y + 1, month: 1 } : { year: y, month: m + 1 };
  if (/\bthis\s+month\b|\bngayong\s+buwan\b/i.test(text)) return { year: y, month: m };
  const named = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b(?:\s*,?\s*(20\d{2}))?/i.exec(text);
  if (!named?.[1]) return null;
  const month = MONTH_NAMES.findIndex((n) => n.slice(0, 3).toLowerCase() === named[1]!.slice(0, 3).toLowerCase()) + 1;
  if (named[2]) return { year: Number(named[2]), month };
  return { year: month < m ? y + 1 : y, month };
};

/** What the message says will not come, or null. A question or an "if" asks about it and says nothing. */
export function notComingIn(text: string, asOf: IsoDate): NotComing | null {
  const clause = clauseIn(text);
  if (!clause) return null;
  const before = text.slice(0, text.indexOf(clause));
  if (/\b(?:if|what\s+if|kung|suppose|in\s+case)\s+(?:\w+\s+){0,2}$/i.test(before) || /^\s*(?:if|what\s+if|kung)\b/i.test(clause)) return null;
  const sum = new RegExp(SUM, "i").exec(clause.replace(/\b20\d{2}\b/g, " "));
  const raw = sum ? /(\d[\d,]*(?:\.\d+)?)\s*(k)?/i.exec(sum[0]) : null;
  const value = raw?.[1] ? Math.round(Number(raw[1].replace(/,/g, "")) * (raw[2] ? 1000 : 1) * 100) : 0;
  return {
    what: (new RegExp(`\\b${PAY}\\b`, "i").exec(clause)?.[0] ?? "income").toLowerCase(),
    // A day of the month ("on January 5") is no amount.
    amount: value >= 10_000 ? value : null,
    month: monthIn(clause, asOf) ?? monthIn(text, asOf),
  };
}

const COMES = String.raw`(?:com(?:e|es|ing)|arriv\w+|push(?:es|ing)?\s+through|darating|dadating|papasok|matutuloy|tuloy)`;
const COMES_AFTER_ALL = new RegExp(
  [
    String.raw`\b${PAY}\b\s+(?:(?:is|will|ko|na|ay|now|still|actually|really|finally|already|be)\s+){0,4}?${COMES}\b`,
    String.raw`\b(?:i\s+will|i'?ll|i\s+am|i'?m)\s+(?:(?:still|now|actually|finally|going\s+to)\s+){0,2}?(?:get(?:ting)?|receiv\w+|hav(?:e|ing))\s+(?:my|the|a)\s+${PAY}\b`,
    String.raw`\b(?:darating|tuloy|matutuloy)\s+(?:na\s+|pa\s+|pala\s+)*(?:ang\s+|yung\s+)?${PAY}\b`,
  ].join("|"),
  "i",
);

/** "The salary is coming after all": what they said would not come does. Never a question, an "if", or a "not". */
export function comesAfterAll(text: string): boolean {
  if (/\?\s*$/.test(text) || /^\s*(?:when|what|will|is|are|does|do|how|if|kung|kailan|paano)\b/i.test(text) || /\b(?:if|kung|hope|maybe|might|sana|baka)\b/i.test(text)) return false;
  return clauseIn(text) === null && COMES_AFTER_ALL.test(text);
}

export interface NotComingSaid extends NotComing {
  readonly saidOn: IsoDate;
  readonly text: string;
  readonly month: { readonly year: number; readonly month: number };
}

const nextOf = (d: IsoDate): { year: number; month: number } => {
  const y = Number(d.slice(0, 4));
  const m = Number(d.slice(5, 7));
  return m === 12 ? { year: y + 1, month: 1 } : { year: y, month: m + 1 };
};

/**
 * The newest thing said not to be coming that still holds: its month has not
 * passed, and nothing said later says that it is coming after all.
 */
export function notComingSaid(said: readonly { readonly text: string; readonly day: IsoDate }[], asOf: IsoDate, expects: (text: string) => boolean): NotComingSaid | null {
  const newest = said.map((m, i) => ({ ...m, i })).sort((a, b) => b.day.localeCompare(a.day) || b.i - a.i);
  for (const m of newest) {
    if (Date.parse(`${asOf}T00:00:00Z`) - Date.parse(`${m.day}T00:00:00Z`) > 45 * 86_400_000) return null;
    const gone = notComingIn(m.text, m.day);
    if (gone) {
      const month = gone.month ?? nextOf(m.day);
      return month.year * 12 + month.month >= Number(asOf.slice(0, 4)) * 12 + Number(asOf.slice(5, 7)) ? { ...gone, month, saidOn: m.day, text: m.text } : null;
    }
    if (comesAfterAll(m.text)) return null;
    if (!/\?\s*$/.test(m.text) && new RegExp(`\\b${PAY}\\b`, "i").test(m.text) && expects(m.text)) return null;
  }
  return null;
}
