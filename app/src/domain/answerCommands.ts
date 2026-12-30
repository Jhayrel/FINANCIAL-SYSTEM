/**
 * The commands a model's answer tells the owner to type, offered as buttons.
 *
 * ── Why ────────────────────────────────────────────────────────────────────
 *
 * The owner, 10 November 2026: "also why I cant edit or add here in
 * allocation using ai?". Answers ended "Type change the gym allocation to"
 * a figure "to update it", or with a bare "allocate" line of their own, or
 * "Pressing the card below will set this" with no card below. A
 * command the app understands is a button under the answer instead: pressing
 * it sends the command, which shows the card, and nothing changes until the
 * card is pressed too, so the owner stays in control.
 */

import { MONTH_NAMES } from "./dates";
import { parseAmount, type Centavos } from "./money";
import type { IsoDate } from "./types";

/** A command the chat carries out as a card: a verb that changes something, and the thing it changes. */
const VERB = /^(?:allocate|change|make|set|limit|cap|plan|move|skip|remove|extend|stop|copy|put back|lower|raise|increase|decrease|mark)\b/i;
// "set January spending to 6000 and bills to 1500" is the budget, without the word (28 December 2026).
const THING = /\b(?:allocation|budget|plan|limit)\b|^allocate\b|^set\s+(?:my\s+)?[a-z]+\s+(?:20\d{2}\s+)?(?:spending|bills)\s+to\s+\d/i;

function command(raw: string): string | null {
  const c = raw.replace(/[*_`"“”]/g, "").replace(/\s+/g, " ").trim().replace(/[.,;:!]+$/, "");
  if (!VERB.test(c) || !THING.test(c)) return null;
  const words = c.split(" ").length;
  if (words < 3 || words > 14) return null;
  // A sentence about the command, not the command: "change it when you are ready".
  if (/\b(?:you|your|i|we|will|would|can|could|should|when|if|this|it)\b/i.test(c.replace(/^\w+\s+(?:it|this)\b/i, ""))) return null;
  return c.charAt(0).toLowerCase() + c.slice(1);
}

/**
 * The answer without the lines written for the app: "Entry: Spending ₱795.00
 * ...", "Plan: ...", "Budget: ...". Each is read into a card or a button, and
 * the line itself stood in the answer beside it (owner's screenshot, 28
 * December 2026). An answer that is nothing else is left as it is.
 */
export function withoutOrderLines(answer: string): string {
  const left = answer
    .split("\n")
    .filter((line) => !/^\s*(?:[-*]\s*)?\**(?:entry|plan|budget)\**\s*:\**\s*(?=.*\d)(?:spending|revenue|transfer|debt|on\s+behalf|[^|]{2,60},)/i.test(line))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return left || answer;
}

/** The commands an answer suggests, in order, without repeats; at most two. */
export function suggestedCommands(answer: string): string[] {
  const found: string[] = [];
  const add = (raw: string | undefined): void => {
    const c = raw ? command(raw) : null;
    if (c && !found.some((f) => f.toLowerCase() === c.toLowerCase())) found.push(c);
  };
  /*
   * The command ends before "to update it" or a full stop, but not before
   * "to 750" or inside "1,500.00": the button sent "change the gym
   * allocation" without its figure, and was asked what should change
   * (owner, 14 November 2026).
   */
  for (const m of answer.matchAll(/\b(?:type|say|send|write)\s*:?\s*(\*\*[^*\n]{4,90}\*\*|"[^"\n]{4,90}"|“[^”\n]{4,90}”|[a-z](?:[^.\n]|\.(?=\d)){4,90}?)(?=\s+(?:to(?!\s+(?:₱|php\s*)?\d)|and|on|in|here)\b|[.,;!](?!\d)|\n|$)/gi)) add(m[1]);
  for (const m of answer.matchAll(/^\s*(?:[-*]\s*)?(\**[A-Za-z][^\n]{4,90}?)\s*$/gm)) add(m[1]);
  /*
   * Never a button that goes the other way from the answer: "Lower my budget
   * to my money" sat under an answer raising the budget (owner, 18 November
   * 2026).
   */
  const raises = raisesBudget(answer);
  return found.filter((c) => !(raises && /^(?:lower|decrease|reduce|cut)\b/i.test(c))).slice(0, 2);
}

/**
 * A limit that could still hold. "Limit Drinks to 2000" on the 30th, with
 * nearly twice that already spent on it, sets a limit that is broken before
 * it starts: the owner's note under one was "FIX SUGGESTIONS" (29 December
 * 2026). It becomes the next month's, where it can be kept. One with room
 * left stays as it is.
 */
export function limitThatHolds(command: string, spent: (kind: string) => Centavos | null, asOf: IsoDate): string {
  const m = /^(limit|cap)\s+(?:my\s+)?(.+?)\s+(?:to|at)\s+(?:₱|php\s*)?(\d[\d,]*(?:\.\d{1,2})?)(?:\s+(?:a|per|each|every|this)\s+month)?$/i.exec(command.trim());
  if (!m?.[2] || !m[3]) return command;
  const limit = parseAmount(m[3]);
  const already = spent(m[2]);
  if (limit === null || already === null || already < limit) return command;
  const month = Number(asOf.slice(5, 7));
  const year = Number(asOf.slice(0, 4));
  return `limit ${m[2]} to ${m[3]} in ${MONTH_NAMES[month % 12]} ${month === 12 ? year + 1 : year}`;
}

/** An answer that proposes a budget above the one it says is set now. */
function raisesBudget(answer: string): boolean {
  const plain = answer.replace(/\*\*/g, "").replace(/,/g, "");
  if (/\b(?:raise|increase|rise|go\s+up|higher|up\s+by)\b/i.test(plain) && /\bbudget\b/i.test(plain) && !/\b(?:lower|reduce|decrease|cut)\s+(?:it|the|your|my)\b/i.test(plain)) return true;
  const proposed = /\b(?:recommend|suggest|propose)\w*\s+(?:a\s+)?(?:budget\s+(?:of\s+)?)?(?:₱|php\s*)?(\d+(?:\.\d{1,2})?)/i.exec(plain);
  const current = /\b(?:current|your|existing)\s+(?:spending\s+)?budget\s+(?:of|is)\s+(?:₱|php\s*)?(\d+(?:\.\d{1,2})?)/i.exec(plain);
  if (!proposed?.[1] || !current?.[1]) return false;
  const cents = (v: string): number => {
    const [whole, frac = ""] = v.split(".");
    return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  };
  return cents(proposed[1]) > cents(current[1]);
}

/**
 * The answer without what the buttons say instead: a line that is only a
 * command, and a sentence that only tells the owner to type one ("Type
 * change the gym allocation to" a figure "to update it."), which read twice
 * with the button under it.
 */
export function withoutCommandLines(answer: string, commands: readonly string[]): string {
  if (commands.length === 0) return answer;
  const lower = commands.map((c) => c.toLowerCase());
  const plainOf = (t: string): string => t.replace(/[*_`"“”]/g, "").toLowerCase();
  const tellsToType = (sentence: string): boolean => /\b(?:type|say|send|write)\b/i.test(sentence) && lower.some((c) => plainOf(sentence).includes(c));
  return answer
    .split("\n")
    .filter((line) => {
      const c = command(line.replace(/^\s*[-*]\s*/, ""));
      return !(c && lower.includes(c.toLowerCase()));
    })
    .map((line) =>
      line
        .split(/(?<=[.!?])\s+(?=[A-Z*"“])/)
        .filter((sentence) => !tellsToType(sentence))
        .join(" "),
    )
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const FILLER = new Set(["the", "a", "an", "my", "of", "for", "to", "please", "pls", "now", "it", "that"]);
const keyWords = (t: string): string[] => t.toLowerCase().replace(/[^a-z0-9.\s]/g, " ").split(/\s+/).filter((w) => w && !FILLER.has(w));

/**
 * The command an answer suggested, when the owner types it without its
 * figure: "To set this, type change the gym allocation to 750", then
 * "change the gym allocation", was asked "What should change on Gym?", and
 * so was "Change the allocation of gym" (owner, 14 November 2026). The
 * words typed, in any order, are all in the one command suggested, and only
 * its figure is missing. Null otherwise.
 */
export function completedCommand(typed: string, answer: string): string | null {
  const t = typed.trim();
  if (!t || /\d/.test(t) || t.endsWith("?") || t.split(/\s+/).length > 10) return null;
  const mine = keyWords(t);
  if (mine.length < 2) return null;
  const fits = suggestedCommands(answer).filter((c) => /\d/.test(c) && mine.every((w) => keyWords(c).includes(w)));
  return fits.length === 1 ? fits[0]! : null;
}

/**
 * The line a model ends a budget proposal with ("set November spending to
 * 12000 and bills to 2000"), and the answer without it: the app makes the
 * card for it. The line was printed for the owner to type, under "Pressing
 * the card below will update your November budget", with no card below
 * (18 November 2026). A whole line only, never a sentence quoting one.
 */
export function budgetLineIn(text: string): { readonly line: string; readonly rest: string } | null {
  const found = /^[ \t>*-]*["“]?(set\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|this\s+month|next\s+month)\b[^\n]*?\bto\b[^\n]*?\d[^\n]*?)["”]?[ \t.]*$/im.exec(text);
  if (!found?.[1]) return null;
  return { line: found[1].replace(/[.*"”]+$/g, "").trim(), rest: text.replace(found[0], "").replace(/\n{3,}/g, "\n\n").trim() };
}

/**
 * "Ok add it", "yes do that", "apply it" straight after an answer that
 * suggested a change. The owner, 21 December 2026: an answer ended with
 * "allocate 300 for gas", "Ok add it" went to the model, and the model
 * replied "Added allocation of PHP 300.00": nothing had been added. A reply
 * that accepts a suggestion is the suggestion's button, pressed.
 */
export function acceptsSuggestion(typed: string): boolean {
  return /^\s*(?:(?:ok(?:ay)?|yes|yeah|yep|sure|sige|go|please|pls|then)[\s,!.]+)*(?:add|do|apply|make|set|create|go\s+with|use|save)\s+(?:it|that|this|them|those|the\s+(?:allocation|limit|budget|plan|suggestion|one))(?:\s+(?:please|pls|now|for me))?\s*[.!]*\s*$/i.test(typed);
}

