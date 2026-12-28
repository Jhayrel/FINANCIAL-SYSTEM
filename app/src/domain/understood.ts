/**
 * What the small model understood, checked before the app acts on it.
 *
 * The app works figures out exactly and reads only the ways of asking it
 * knows. A small model reads almost any way of asking and cannot be trusted
 * with a figure. So each does its own half: the model says the message again
 * as one complete request ("what about the other one" as "how much did I
 * spend on transport in May"), this file holds that against what was really
 * said, and the app's own readers work it out.
 *
 * The owner, 28 December 2026: "make your cheap ai api and system ai to work
 * as one". What was published on it agrees: code first, the model to
 * understand and to write, and nothing it returns used unchecked.
 *
 * Refused, and the message read as it was typed, when the request holds a
 * figure, a name or a month nobody said, drops a "not", or turns a question
 * into something to do.
 */
import { figuresIn, withoutYears } from "./money";
import { amountsWritten } from "./shorthand";
import type { IsoDate } from "./types";

/** Leans on what came before, or is too short or too long to be read alone. */
const POINTS = /\b(?:it|its|that|this|those|these|them|they|same|again|others?|instead|ones?|then|also|too|there|what\s+about|how\s+about|only|just|rather|continue|mean|meant|yan|yun|ito|iyon|din|rin)\b/i;

const MONTH = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/gi;
const monthsIn = (text: string): string[] => [...text.matchAll(MONTH)].map((m) => m[1]!.toLowerCase());
const yearsIn = (text: string): string[] => text.match(/\b20\d{2}\b/g) ?? [];

/** To be done, not told: never put into a message that did not say it. */
const DOES = /\b(?:add|set|delete|remove|move|change|edit|record|log|save|pay|transfer|send|restore|rename|cancel|clear|apply|create)\b/gi;
const REFUSES = /\b(?:not|no|never|don'?t|doesn'?t|without|except|excluding|exclude|aside\s+from|hindi|wag|huwag|maliban)\b/i;

/** The plain words a request is made of, which say nothing about their money by themselves. */
const PLAIN = new Set(
  "show tell give list explain compare what which when where why how much many does did have has had was were are is the and for from with into over under between during about my mine me this that last next month months year years week weeks day days today yesterday tomorrow total spend spent spending spends cost costs expense expenses income earn earned revenue money amount amounts balance balances wallet wallets account accounts savings debt debts owed owe bill bills subscription subscriptions budget budgets limit plan plans planned entry entries transaction transactions purchase purchases category categories kind kinds chart graph pie line trend table break down breakdown detail detailed details full summary summarize all each every only just largest biggest highest smallest lowest most least more less than versus against average usual usually left remaining safe afford can could should will would happen happens receive received receives expected expect expecting new then still also export file statement report including include excluding except without not part parts come comes came coming goes going went first second third previous current recent recently so far per whole complete please need needs want wants using use used impact affect affects effect change changes calculate calculation analysis look".split(" "),
);

/** Every figure said, "5k" as 5,000; a year is checked by itself. */
const figuresSaid = (text: string): number[] => figuresIn(withoutYears(amountsWritten(text)));

const wordsOf = (text: string): string[] => text.toLowerCase().replace(/[^\p{L}\p{N}' ]+/gu, " ").split(/\s+/).filter(Boolean);
const stem = (w: string): string => w.replace(/'s$|'$/, "").replace(/(?:ies)$/, "y").replace(/(?:es|s)$/, "");

/** Within two letters of each other: "transprt" and "transport". */
function near(a: string, b: string): boolean {
  if (a === b) return true;
  const room = Math.min(a.length, b.length) >= 6 ? 2 : 1;
  if (Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > room) return false;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) next.push(Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length]! <= room;
}

/**
 * The request to work out in place of the message, or null to read the
 * message as it is. `before` is what was said and answered just before it.
 */
export function understood(said: string, ask: string, before: readonly string[], asOf: IsoDate): string | null {
  const text = said.trim();
  const clear = ask.replace(/\s+/g, " ").trim().replace(/^["'“]|["'”]$/g, "").trim();
  if (!clear || clear.length > 320 || text.startsWith("//") || wordsOf(clear).length < 3) return null;
  const typed = wordsOf(text);
  if (!(typed.length <= 5 || typed.length > 28 || POINTS.test(text))) return null;

  const own = new Set(typed.map(stem));
  const says = wordsOf(clear);
  // Nothing in it that the message did not already say.
  if (says.every((w) => own.has(stem(w)))) return null;

  const context = [text, ...before].join("\n");
  const figures = new Set(figuresSaid(context));
  if (figuresSaid(clear).some((f) => !figures.has(f))) return null;
  // A figure of theirs left out is a different question.
  const kept = new Set(figuresSaid(clear));
  if (figuresSaid(text).some((f) => !kept.has(f))) return null;

  const year = Number(asOf.slice(0, 4));
  const years = new Set([...yearsIn(context), String(year), String(year + 1), String(year - 1)]);
  if (yearsIn(clear).some((y) => !years.has(y))) return null;
  const now = Number(asOf.slice(5, 7)) - 1;
  const names = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const months = new Set([...monthsIn(context), names[now]!, names[(now + 1) % 12]!, names[(now + 11) % 12]!]);
  if (monthsIn(clear).some((m) => !months.has(m))) return null;
  // A month they named stays.
  const askedMonths = monthsIn(clear);
  if (monthsIn(text).some((m) => !askedMonths.includes(m))) return null;

  if (REFUSES.test(text.replace(/^\s*(?:no|nope|hindi)\b/i, "")) && !REFUSES.test(clear)) return null;
  const does = new Set([...text.matchAll(DOES)].map((m) => m[0].toLowerCase()));
  if ([...clear.matchAll(DOES)].some((m) => !does.has(m[0].toLowerCase()) && !/^(?:change|save|pay|send|transfer)$/i.test(m[0]))) return null;
  if (/^\s*(?:please\s+)?(?:change|save|pay|send|transfer)\b/i.test(clear) && !/^\s*(?:please\s+)?(?:change|save|pay|send|transfer)\b/i.test(text)) return null;

  // What it is about was said by one of them, or is a misspelling put right.
  const heard = [...new Set(wordsOf(context).map(stem))];
  const heardSet = new Set(heard);
  const strange = says.filter((w) => w.length > 3 && !/^\d/.test(w) && !PLAIN.has(w) && !PLAIN.has(stem(w)) && monthsIn(w).length === 0 && !heardSet.has(stem(w)) && !heard.some((h) => near(h, stem(w))));
  return strange.length === 0 ? clear : null;
}
