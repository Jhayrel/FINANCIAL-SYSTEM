/**
 * The message after one of the weighed answers: "what about november", "and
 * for 2000", "what about on the 10th", "when was the last", "how do I fix
 * the second one". The same question is asked again with the one thing
 * changed, so it is worked out like the first and never guessed at.
 *
 * 1 January 2027: each of these went to the model alone, and with the model
 * away the chat had nothing to say about its own answer one line above.
 */
import { billNamed } from "./billsAsk";
import { figuresIn } from "./money";

const MONTH = String.raw`(?:january|february|march|april|may|june|july|august|september|october|november|december)`;
/** A day, month or year as a question names it. */
const WHEN = new RegExp(String.raw`\b(?:the\s+)?(?:\d{1,2}(?:st|nd|rd|th)(?:\s+of\s+${MONTH})?|${MONTH}(?:\s+\d{1,2}(?:st|nd|rd|th)?)?(?:,?\s+20\d{2})?|(?:last|this|next)\s+(?:month|year|week|weekend)|(?:last|past)\s+\d{1,3}\s+(?:days|weeks|months)|20\d{2}|tomorrow|yesterday|today)\b`, "i");
const LEAD = /^(?:(?:and|or|but|so|then|ok(?:ay)?|eh|e)\b[\s,]*)*(?:(?:what|how)\s+(?:about|if)\b|paano\s+(?:kung|naman)\b|kung\b|(?:and|or)\b|for\b|in\b|on\b|at\b|with\b|if\b)?[\s,]*(?:it'?s\s+|it\s+is\s+|it\s+comes?\s+|i\s+(?:spend|only\s+spend|use|pay)\s+)?(?:(?:only|just|for|in|on|at|with|until|by|sa|ng|noong|from|to)\s+)*/i;
const NUMBER = /(?:\u20b1|php\s*)?\d[\d,]*(?:\.\d{1,2})?\s*k?(?:\s*(?:pesos?|%|percent))?/i;
const NTH: Readonly<Record<string, number>> = { first: 1, "1st": 1, one: 1, second: 2, "2nd": 2, two: 2, third: 3, "3rd": 3, three: 3, fourth: 4, "4th": 4, four: 4, fifth: 5, "5th": 5, five: 5, last: -1 };

/** Every digit that is money and not part of a day, a year or an ordinal. */
const moneySpot = (text: string): RegExpExecArray | null => {
  const hidden = text.replace(new RegExp(WHEN.source, "gi"), (w) => "_".repeat(w.length)).replace(/#\s*\d+/g, (w) => "_".repeat(w.length));
  const m = NUMBER.exec(hidden);
  return m ? ({ ...m, 0: text.slice(m.index, m.index + m[0].length), index: m.index } as RegExpExecArray) : null;
};

/** `before` with what the new message names put in its place, or null when it names nothing that question has. */
export function askedAgainWith(note: string, before: string, names: readonly string[]): string | null {
  const t = note.trim().replace(/\u2019/g, "'").replace(/\s+/g, " ").replace(/[?.!\s]+$/, "");
  if (!t || t.length > 60 || t.split(" ").length > 8) return null;
  // "When was the last", after how many times: the same thing, and the day it last happened.
  const times = /^(?:how\s+(?:many\s+times|often)|ilang\s+beses)\s+(?:did|have|has)\s+i\b/i;
  if (/^(?:and\s+|so\s+)*when\s+was\s+(?:the|my)\s+last(?:\s+(?:one|time))?$/i.test(t)) return times.test(before) ? before.replace(/\s+(?:in|this|last|since|during)\s+[a-z0-9 ]+$/i, "").replace(times, "when did i last") : null;
  const rest = t.replace(LEAD, "").replace(/\s+(?:instead|then|naman|na\s+lang|only|a\s+day|per\s+day|a\s+month|per\s+month)$/i, "").trim();
  if (!rest || rest === t && !/^(?:\d|\u20b1)/.test(t) && !WHEN.test(t) && !names.some((n) => n.trim().toLowerCase() === t.toLowerCase())) return null;
  const at = WHEN.exec(rest);
  // "And for 2000" is a year only where the question named one.
  const sum = /^20\d{2}$/.test(rest) && !WHEN.test(before) && moneySpot(before) !== null;
  if (at && !sum && at[0].trim().length === rest.length) {
    const old = WHEN.exec(before);
    if (old) {
      // "On the 15th" becomes "on january 20", and "the 10th" keeps its "the".
      return `${before.slice(0, old.index)}${at[0].trim()}${before.slice(old.index + old[0].length)}`;
    }
    return /^(?:the\s+)?\d{1,2}(?:st|nd|rd|th)|^(?:tomorrow|yesterday|today)$/i.test(at[0].trim()) ? `${before} on ${at[0].trim()}` : `${before} ${/^(?:last|this|next|past)\b/i.test(at[0]) ? "" : "in "}${at[0].trim()}`;
  }
  const figures = figuresIn(rest);
  if (figures.length === 1 && NUMBER.exec(rest)?.[0].trim() === rest) {
    const spot = moneySpot(before);
    return spot ? `${before.slice(0, spot.index)}${rest}${before.slice(spot.index + spot[0].trimEnd().length)}` : null;
  }
  const byLength = [...names].filter((n) => n.trim()).sort((a, b) => b.length - a.length);
  const named = byLength.find((n) => n.trim().toLowerCase() === rest.replace(/^(?:my|the)\s+/i, "").toLowerCase()) ?? billNamed(rest, byLength);
  if (!named) return null;
  const esc = (w: string): string => w.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const was = byLength.find((n) => new RegExp(String.raw`(?<![a-z0-9])${esc(n)}(?![a-z0-9])`, "i").test(before));
  return was && was !== named ? before.replace(new RegExp(String.raw`(?<![a-z0-9])${esc(was)}(?![a-z0-9])`, "i"), named) : null;
}

const FIX = /\b(?:fix|solve|change|improve|avoid|stop|do\s+(?:something\s+)?about|help\s+(?:me\s+)?with|ayusin|baguhin)\b/i;

/**
 * "How do I fix the second one", after the numbered reasons: the question
 * that answers that reason. A large one-time payment has no question of its
 * own, so its words are given here.
 */
export function fixesReason(note: string, answer: string): { readonly ask: string } | { readonly say: string } | null {
  const t = note.trim().toLowerCase().replace(/[?.!\s]+$/, "");
  if (!FIX.test(t) || !/^(?:how|what|can|paano|ano)\b/.test(t) || t.split(/\s+/).length > 12) return null;
  const lines = answer.split("\n").map((l) => /^(\d)\.\s+\*\*(.+?)\*\*(.*)$/.exec(l.trim())).filter((m): m is RegExpExecArray => m !== null);
  if (lines.length === 0 || !/\breasons?\b/i.test(answer)) return null;
  const word = /\b(first|second|third|fourth|fifth|last|1st|2nd|3rd|4th|5th)\b/.exec(t)?.[1] ?? /\b(?:number|no\.?|#)\s*(one|two|three|four|five|\d)\b/.exec(t)?.[1];
  const n = word ? (NTH[word] ?? Number(word)) : 1;
  const line = n === -1 ? lines[lines.length - 1] : lines[n - 1];
  if (!line) return { say: `There ${lines.length === 1 ? "is only 1 reason" : `are only ${lines.length} reasons`} in the list above.` };
  const lead = line[2]!.toLowerCase();
  if (/^borrowing/.test(lead)) return { ask: "should i use my savings to pay my debt" };
  if (/^less came in/.test(lead)) return { ask: "how much do i need to earn this month to not go negative" };
  if (/^what is due/.test(lead)) return { ask: `how do i make my money last until ${/\bby ([A-Z][a-z]+ \d{1,2})\b/.exec(line[3]!)?.[1] ?? "the end of the month"}` };
  if (/large payment/.test(lead)) return { say: `A large payment is easier when it is saved for. Say what it was and when it comes again, such as "I need 6000 for school fees in march", and the chat works out how much to set aside each month. It was: ${line[3]!.trim()}` };
  return { ask: "where can i cut back" };
}
