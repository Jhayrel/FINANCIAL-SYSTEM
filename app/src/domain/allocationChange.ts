/**
 * Allocations changed from the chat (docs/17 A9): add, change, extend, stop,
 * remove, put back, mark done, hold again and copy, said in words (owner, 9
 * November 2026: "allocation if I want to extend or add or change ... ai
 * should able to do it ... be careful also in keywords").
 *
 * Careful by design. Nothing is read unless the message says "allocation"
 * (or "envelope"), or names a live allocation by its own name with a verb
 * that changes it. A question or a what-if is never a change: it is left to
 * the answers. What is read becomes a card worked out by the same function
 * Budget uses (`applyAllocationChange`), so nothing is saved until the owner
 * presses it, and what the card says is what will be saved. Anything unclear
 * is asked, never guessed.
 *
 * Pure: words in, a change and its card out. Money is integer centavos.
 */
import { applyAllocationChange, heldChange, type ApplyContext } from "./allocationApply";
import { kindFromHistory } from "./planner";
import { formatMoney, withoutYears, type Centavos } from "./money";
import {
  allocatableKinds,
  amountIn,
  cleanDays,
  covers,
  inputOfLine,
  lineName,
  linesIn,
  lineSummary,
  monthAfter,
  monthBefore,
  monthAllocations,
  monthOfDay,
  monthWords,
  copyPlan,
  leftOutWords,
  paceWords,
  removedLines,
  spanWords,
  timesIn,
  type AllocationChange,
  type AllocationInput,
  type AllocationLine,
  type AllocationPace,
} from "./monthAllocation";
import type { IsoDate, ReferenceLists, Transaction } from "./types";

export interface AllocationCardRow {
  readonly label: string;
  readonly value: string;
}

export type AllocationRead =
  | { readonly kind: "change"; readonly change: AllocationChange; readonly words: string; readonly rows: readonly AllocationCardRow[]; readonly action: string }
  | {
      readonly kind: "ask";
      readonly text: string;
      /** What can be done about it, each a button: the label pressed and the words it stands for. No words leaves things as they are. */
      readonly choices?: readonly AllocationChoice[];
    };

export interface AllocationChoice {
  readonly label: string;
  readonly words: string;
}

/** The month's own allocation for a kind, when the month has one: what "add 800 in gas" would add to. */
export function allocationThere(kind: string, ctx: ChangeContext, ym: string = monthOfDay(ctx.asOf)): AllocationLine | null {
  return ctx.lines.find((l) => !l.removedOn && l.kind.toLowerCase() === kind.toLowerCase() && !l.words.trim() && covers(l, ym)) ?? null;
}

/**
 * Asked for one the month has already: said with its figures, and what the
 * new amount could do as buttons. It ended "To change it, say change the Gas
 * allocation to ..." (owner, 23 December 2026: "return say i already have
 * that allocation and then ask if to ignore or i can add").
 */
export function alreadyThere(twin: AllocationLine, said: string, ym: string, ctx: ChangeContext): AllocationRead {
  const status = monthAllocations([twin], ctx.transactions, ym, ctx.asOf).lines[0];
  const name = lineName(twin);
  const holds = twin.amount;
  const used = status?.spent ?? 0;
  const lead = `${name} has an allocation for ${monthWords(ym)} already: **${formatMoney(holds)}**${used > 0 ? `, with ${formatMoney(used)} spent${used > holds ? `, ${formatMoney(used - holds)} past it` : ""}` : ", none of it spent yet"}.`;
  const sum = figuresIn(said)[0]?.cents ?? 0;
  const paced = /\b(?:a|per|every|each)\s+(?:week|day|time|visit|month|mon|tue|wed|thu|fri|sat|sun)\w*|\btimes\b|\b(?:weekly|daily|monthly)\b/i.test(said);
  const leave = { label: "Leave it as it is", words: "" };
  if (sum <= 0) return { kind: "ask", text: `${lead} What should it be?`, choices: [leave] };
  const plain = (c: Centavos): string => formatMoney(c).replace(/^(?:PHP|₱)\s*/, "").replace(/\.00$/, "");
  if (paced) {
    const shape = /(?:₱|php\s*)?\d[\d,.]*\s*k?\b.*$/i.exec(said)?.[0]?.replace(/\s+(?:for|on|in|to)\s+(?:my\s+|the\s+)?[a-z][a-z &]*$/i, "").trim() ?? plain(sum);
    return { kind: "ask", text: `${lead} Change it to what you said, or leave it?`, choices: [{ label: `Change it to ${shape}`, words: `change the ${name} allocation to ${shape}` }, leave] };
  }
  const more = { label: `Add ${formatMoney(sum)}, ${formatMoney(holds + sum)} in all`, words: `add ${plain(sum)} to the ${name} allocation` };
  if (sum === holds) return { kind: "ask", text: `${lead} That is the amount you said. Add as much again, or leave it?`, choices: [leave, more] };
  return { kind: "ask", text: `${lead} Add ${formatMoney(sum)} to it, make it ${formatMoney(sum)}, or leave it?`, choices: [more, { label: `Make it ${formatMoney(sum)}`, words: `change the ${name} allocation to ${plain(sum)}` }, leave] };
}

/**
 * "Add 800 in gas", said while allocations are the subject and Gas has one:
 * more for it, or money already spent? Asked, never guessed: the first was
 * answered with how the allocation stands (23 December 2026 sweep).
 */
export function addsToThere(text: string, ctx: ChangeContext): AllocationRead | null {
  const m = /^\s*(?:(?:please|pls|also|and|then|ok(?:ay)?|can\s+you)\s+)*(?:add|put|give|top\s*up|dagdag\w*)\s+(?:₱|php\s*)?(\d[\d,]*(?:\.\d{1,2})?\s*k?)\s*(?:pesos?|php)?\s*(?:more\s+)?(?:in(?:to)?|to|for|on|sa)\s+(?:my\s+|the\s+)?([a-z][a-z &]{1,30}?)\s*(?:please|pls)?\s*[.!?]*\s*$/i.exec(text);
  if (!m?.[1] || !m[2]) return null;
  const kind = allocatableKinds(ctx.reference).find((k) => k.toLowerCase() === m[2]!.trim().toLowerCase());
  const twin = kind ? allocationThere(kind, ctx) : null;
  if (!twin || !kind) return null;
  const sum = figuresIn(m[1].replace(/\s+/g, ""))[0]?.cents ?? 0;
  if (sum <= 0) return null;
  const got = alreadyThere(twin, `allocate ${m[1]} for ${kind}`, monthOfDay(ctx.asOf), ctx);
  if (got.kind !== "ask") return got;
  const name = lineName(twin);
  const plain = formatMoney(sum).replace(/^(?:PHP|₱)\s*/, "").replace(/\.00$/, "");
  return {
    kind: "ask",
    text: `${got.text.split(" Add ")[0]!.split(" That is the amount")[0]} Is the ${formatMoney(sum)} more for it, or already spent on ${kind}?`,
    choices: [
      { label: `Add it to the allocation`, words: `add ${plain} to the ${name} allocation` },
      { label: "It is already spent", words: `spent ${plain} on ${kind}` },
      { label: "Leave it as it is", words: "" },
    ],
  };
}

export interface ChangeContext {
  /** Every allocation, removed ones too. */
  readonly lines: readonly AllocationLine[];
  readonly reference: Pick<ReferenceLists, "spendingTypes" | "bills" | "subscriptions" | "wallets" | "savings">;
  readonly transactions: readonly Transaction[];
  readonly asOf: IsoDate;
  /** Safe to spend now, the Dashboard's, so the card says where a change leaves it. */
  readonly safe?: number | undefined;
}

const money = formatMoney;

/** Says "allocation" by name: the one gate every change passes. */
const SAYS = /\b(?:allocat\w*|alocat\w*|envelopes?|naka-?allocate)\b/i;
/** A question or a what-if: answered, never acted on. */
const QUESTION = /\b(?:what\s+if|what\s+happens?|what\s+would|if\s+i\b|should\s+i|can\s+i|could\s+i|do\s+i|how\s+much|how\s+many|how\s+does|how\s+do|is\s+it|is\s+my|is\s+there|are\s+my|are\s+there|will\s+it|does\s+it|why|kung\s+(?:mag|i)|ano|magkano|gaano)\b/i;
const ASKING_FOR = /\b(?:can\s+you|could\s+you|would\s+you|will\s+you|pwede|paki|please|pls)\b/i;

const RESTORE = /\b(?:put\s+(?:it\s+)?back|put\s+.{1,40}?\s+back|restore|bring\s+(?:it\s+)?back|bring\s+.{1,40}?\s+back|un-?remove|ibalik)\b/i;
const HOLD_AGAIN = /\b(?:hold\s+(?:it\s+|.{1,40}?\s+)?again|not\s+done|undo\s+(?:the\s+)?done|un-?done)\b/i;
const DONE = /\b(?:done\s+with|(?:is|are|it'?s|its)\s+done|mark\s+(?:it\s+|.{1,40}?\s+)?(?:as\s+)?done|finished\s+with|i'?m\s+finished|release|free\s+(?:up\s+)?(?:the\s+)?(?:rest|what'?s\s+left|what\s+is\s+left|it))\b/i;
const REMOVE = /\b(?:remove|delete|cancel|drop|get\s+rid\s+of|stop|discontinue|tanggalin|alisin)\b/i;
const COPY = /\bcopy\b/i;
const EXTEND = /\b(?:extend|continue|keep\s+(?:it\s+)?going|carry\s+(?:it\s+)?on|repeat|renew)\b/i;
const CHANGE = /\b(?:change|edit|make|set|update|adjust|raise|increase|lower|decrease|reduce|cut|bump|top\s*up|switch|move)\b/i;
const ADD = /\b(?:add|allocate|create|new|set\s+up|start|mag-?allocate|gawa)\b/i;

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_WORD = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const COUNT_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, once: 1, twice: 2, thrice: 3 };
const countOf = (w: string): number | null => (/^\d+$/.test(w) ? Number(w) : (COUNT_WORDS[w.toLowerCase()] ?? null));

/** A month said by name, the first such month on or after `base`: "march" in November 2026 is March 2027. */
function namedMonth(word: string, year: string | undefined, base: string): string | null {
  const i = MONTHS.indexOf(word.slice(0, 3).toLowerCase());
  if (i < 0) return null;
  const mm = String(i + 1).padStart(2, "0");
  if (year) return `${year}-${mm}`;
  const y = Number(base.slice(0, 4));
  return `${i + 1 < Number(base.slice(5, 7)) ? y + 1 : y}-${mm}`;
}

/** "next month", "this month", "last month", or a month by name after a word that says it is one ("in December", "for March"). */
function monthIn(phrase: string, base: string): string | null {
  const t = phrase.toLowerCase();
  if (/\bnext\s+month\b|\bsusunod\s+na\s+buwan\b/.test(t)) return monthAfter(base);
  if (/\bthis\s+month\b|\bngayong\s+buwan\b/.test(t)) return base;
  if (/\blast\s+month\b|\bprevious\s+month\b/.test(t)) return monthBefore(base);
  const m = new RegExp(`\\b(${MONTH_WORD})\\b(?:\\s+(20\\d{2}))?`, "i").exec(t);
  // "may" alone is a verb more often than a month: only after a word that makes it one.
  if (m && (m[1]!.toLowerCase() !== "may" || /\b(?:in|for|of|on|from|until|till|to|through)\s+may\b/.test(t))) return namedMonth(m[1]!, m[2], base);
  return null;
}

/** The days of the week said: "tuesday and thursday", "tue/thu", "weekdays", "every day". */
export function daysSaid(text: string): number[] {
  const t = text.toLowerCase();
  if (/\b(?:every\s*day|daily|araw-?araw)\b/.test(t)) return [1, 2, 3, 4, 5, 6, 0];
  const out = new Set<number>();
  if (/\bweekdays?\b/.test(t)) [1, 2, 3, 4, 5].forEach((d) => out.add(d));
  if (/\bweekends?\b/.test(t)) [6, 0].forEach((d) => out.add(d));
  const names: [RegExp, number][] = [
    [/\b(?:mon(?:day)?s?|lunes)\b/, 1],
    [/\b(?:tue(?:s(?:day)?)?s?|martes)\b/, 2],
    [/\b(?:wed(?:nesday)?s?|miyerkules|myerkules)\b/, 3],
    [/\b(?:thu(?:r(?:s(?:day)?)?)?s?|huwebes)\b/, 4],
    [/\b(?:fri(?:day)?s?|biyernes)\b/, 5],
    [/\b(?:sat(?:urday)?s?|sabado)\b/, 6],
    [/\b(?:sun(?:day)?s?)\b/, 0],
  ];
  for (const [re, d] of names) if (re.test(t)) out.add(d);
  return cleanDays([...out]);
}

interface Figure {
  readonly cents: Centavos;
  readonly pace: AllocationPace | "month" | null;
}

/** The money in a message, each with the pace said after it: "300 a week", "50 each", "1200 for the month". Counts and dates are left out. */
export function figuresIn(text: string): Figure[] {
  // Years only where they are years ("March 2027", "in 2026"): ₱2,000.00 is money (`withoutYears`).
  const t = ` ${withoutYears(text).toLowerCase()} `
    .replace(new RegExp(`\\b${MONTH_WORD}\\s+20\\d{2}\\b`, "gi"), " ")
    .replace(new RegExp(`\\b${MONTH_WORD}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?\\b`, "gi"), " ")
    .replace(/\b\d{1,2}(?:st|nd|rd|th)\b/g, " ")
    .replace(/\bfor\s+\d{1,2}\s+(?:more\s+)?(?:weeks?|months?|times?|days?)\b/g, " ")
    .replace(/\b\d{1,2}\s*(?:x|times?)\b/g, " ")
    .replace(/\b\d{1,2}\s+(?:more\s+)?(?:weeks?|months?|days?)\b/g, " ");
  const out: Figure[] = [];
  const re = /(?:₱|php\s*|\bp)?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s*(k\b)?/gi;
  for (let m = re.exec(t); m; m = re.exec(t)) {
    const whole = Number(m[1]!.replace(/,/g, ""));
    if (!Number.isFinite(whole) || whole <= 0) continue;
    const cents = (whole * 100 + (m[2] ? Number(m[2].padEnd(2, "0")) : 0)) * (m[3] ? 1000 : 1);
    const after = t.slice(m.index + m[0].length, m.index + m[0].length + 40);
    const pace: Figure["pace"] = /^\s*(?:pesos?\s+)?(?:a|per|each|every|\/|kada|bawat)\s*(?:week|wk)\b|^\s*(?:pesos?\s+)?weekly\b/.test(after)
      ? "week"
      : /^\s*(?:pesos?\s+)?(?:a|per|each|every|\/|kada|bawat)\s*(?:time|visit|session|go)\b/.test(after)
        ? "time"
        : /^\s*(?:pesos?\s+)?(?:(?:a|per|each|every|\/|kada|bawat)\s*day\b|daily\b|each\b|every\s+(?:mon|tue|wed|thu|fri|sat|sun|week(?:day|end))|on\s+(?:mon|tue|wed|thu|fri|sat|sun|week(?:day|end))|tuwing\b)/.test(after)
          ? "day"
          : /^\s*(?:pesos?\s+)?(?:(?:a|per|for\s+the|this|\/)\s*month\b|monthly\b)/.test(after)
            ? "month"
            : null;
    out.push({ cents, pace });
  }
  return out;
}

/** How many weeks or times was said: "for 3 weeks", "8 times", "twice a week" (as times in four weeks). */
function countsIn(text: string): { readonly weeks: number | null; readonly times: number | null; readonly perWeek: number | null } {
  const t = text.toLowerCase();
  const w = /\bfor\s+(\d{1,2}|one|two|three|four|five)\s+weeks?\b/.exec(t);
  const perWeek = /\b(once|twice|thrice|\d|one|two|three|four|five)\s*(?:x|times?)?\s+(?:a|per|every)\s+week\b/.exec(t);
  const times = /\b(?:for\s+)?(\d{1,2}|two|three|four|five|six|seven|eight|nine|ten|twelve)\s*(?:x|times)\b(?!\s+(?:a|per|every)\s+week)/.exec(t);
  return { weeks: w ? countOf(w[1]!) : null, times: times ? countOf(times[1]!) : null, perWeek: perWeek ? countOf(perWeek[1]!) : null };
}

interface Span {
  readonly repeat?: boolean;
  readonly until?: string | undefined;
  /** "for 2 more months": counted from where it ends now. */
  readonly more?: number;
  /** "for 3 months": counted from where it starts. */
  readonly months?: number;
}

/** How long was said: every month, until a month, for some months, or this month only. */
function spanIn(text: string, base: string): Span | null {
  const t = text.toLowerCase();
  if (/\b(?:this\s+month\s+only|only\s+(?:for\s+)?this\s+month|just\s+(?:for\s+)?this\s+month|one\s+month\s+only|not\s+every\s+month)\b/.test(t)) return { repeat: false };
  const until = new RegExp(`\\b(?:until|till|til|up\\s+to|through|thru|hanggang|to)\\s+(?:the\\s+end\\s+of\\s+)?(next\\s+month|${MONTH_WORD})\\b(?:\\s+(20\\d{2}))?`, "i").exec(t);
  if (until) {
    const m = /^next/.test(until[1]!) ? monthAfter(base) : namedMonth(until[1]!, until[2], base);
    // "to" alone is only a span with a word that extends: "extend it to March", never "change it to 500".
    if (m && (!/^to$/i.test(t.slice(until.index, until.index + 2)) || EXTEND.test(t) || /\bkeep\b/.test(t))) return { repeat: true, until: m };
  }
  const more = /\bfor\s+(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+more\s+months?\b|\b(\d{1,2}|one|two|three|four|five|six)\s+more\s+months?\b|\b(?:one|a)\s+more\s+month\b/.exec(t);
  if (more) return { repeat: true, more: more[1] ? (countOf(more[1]) ?? 1) : more[2] ? (countOf(more[2]) ?? 1) : 1 };
  const months = /\bfor\s+(\d{1,2}|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+months\b/.exec(t);
  if (months) return { repeat: true, months: countOf(months[1]!) ?? 1 };
  if (/\b(?:every\s+month|each\s+month|monthly|buwan-?buwan|from\s+now\s+on|indefinitely|for\s+good|repeating|repeat\s+it|keep\s+it\s+going)\b/.test(t)) return { repeat: true };
  return null;
}

/** An account said after "from", "paid from", "using" or "via". */
function walletIn(text: string, accounts: readonly string[]): string | null {
  const t = text.toLowerCase();
  const sorted = [...accounts].sort((a, b) => b.length - a.length);
  for (const a of sorted) {
    const name = a.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`\\b(?:from|paid\\s+from|using|via|out\\s+of|in)\\s+(?:my\\s+)?${name}(?![a-z0-9])`).test(t)) return a;
    /*
     * "Move the gas allocation to maya", "switch it to gcash", "pay it from
     * cash instead": where it is paid from, said with a verb of moving. It
     * was asked again what should change (9 November 2026 sweep).
     */
    if (new RegExp(`\\b(?:move|moved|switch|switched|change|changed|transfer|ilipat)\\b[^.]{0,50}\\b(?:to|into|onto|sa)\\s+(?:my\\s+|the\\s+)?${name}(?![a-z0-9])`).test(t)) return a;
  }
  return null;
}

/** The lines a message names, best first: by their own name, then their words, then their kind. */
function linesSaid(text: string, lines: readonly AllocationLine[]): AllocationLine[] {
  const t = text.toLowerCase();
  const says = (w: string): boolean => {
    const word = w.trim().toLowerCase();
    return word.length >= 2 && new RegExp(`(?<![a-z0-9])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z0-9])`).test(t);
  };
  const byName = lines.filter((l) => l.name.trim() && says(l.name));
  if (byName.length > 0) return byName;
  const byWords = lines.filter((l) => l.words.split(/[,;]+/).some((w) => w.trim() && says(w)));
  if (byWords.length > 0) return byWords;
  /*
   * By kind, the line called by that kind first: "the food allocation", with
   * one called Food and School Lunch counting Food entries, is the one called
   * Food. Both were offered back as "Which one?" (16 November 2026 robot).
   */
  const byKind = lines.filter((l) => says(l.kind));
  const plain = byKind.filter((l) => lineName(l).toLowerCase() === l.kind.toLowerCase());
  return plain.length === 1 ? plain : byKind;
}

/** The kind of spending an addition is for, and the words that narrow it: "gym" is Self Care entries that say gym. */
function kindSaid(text: string, ctx: ChangeContext): { readonly kind: string; readonly words: string; readonly name: string } | null {
  const kinds = allocatableKinds(ctx.reference);
  const t = text.toLowerCase();
  const esc = (s: string): string => s.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const named = [...kinds].sort((a, b) => b.length - a.length).find((k) => new RegExp(`(?<![a-z0-9])${esc(k)}(?![a-z0-9])`).test(t));
  // "for gym", "for the gym", "for parking": a word of its own that is not a kind.
  const forWord = /\bfor\s+(?:the\s+|my\s+|our\s+)?([a-z][a-z-]{2,20})\b/.exec(t)?.[1] ?? null;
  const skip = new Set(["the", "this", "next", "last", "every", "each", "month", "months", "week", "weeks", "time", "times", "day", "days", "allocation", "allocations", "it", "me", "now", "good", "only"]);
  /*
   * "Make the gym allocation higher 500", "add 500 more in gym allocation":
   * the word right before it names it as well as "for gym" does. It was asked
   * which kind of spending, with gym in the sentence (24 December 2026 replay).
   */
  const NOT_NAMES = new Set([...skip, "that", "those", "these", "and", "new", "old", "same", "other", "another", "current", "existing", "proposed", "monthly", "weekly", "daily", "whole", "all", "any", "your", "their", "our", "extra", "more", "budget", "spending", "money", "previous", "first", "second", "a", "an", "my", "of", "in", "on", "to", "from", "no", "make", "change", "edit", "add", "put", "set", "show", "remove", "restore", "copy", "allocate"]);
  const before = /\b([a-z][a-z-]{2,20})\s+(?:allocations?|envelopes?)\b/.exec(t)?.[1] ?? null;
  const usable = (w: string | null): w is string => w !== null && !skip.has(w) && !kinds.some((k) => k.toLowerCase() === w) && !MONTHS.includes(w.slice(0, 3));
  const word = usable(forWord) ? forWord : usable(before) && !NOT_NAMES.has(before) ? before : null;
  if (named) {
    const under = word && new RegExp(`\\b(?:under|in|as)\\s+${esc(named)}`).test(t) ? word : "";
    return { kind: named, words: under, name: under ? under[0]!.toUpperCase() + under.slice(1) : "" };
  }
  if (!word) return null;
  const kind = kindFromEntries(word, ctx.transactions, kinds) ?? kindFromHistory(word, ctx.transactions, kinds);
  return kind ? { kind, words: word, name: word[0]!.toUpperCase() + word.slice(1) } : null;
}

/** The kind the owner's own entries file a word under, as a whole word: "gym" in "Gym", Self Care. */
function kindFromEntries(word: string, transactions: readonly Transaction[], kinds: readonly string[]): string | null {
  const re = new RegExp(`(?<![a-z0-9])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z0-9])`, "i");
  const count = new Map<string, number>();
  for (const t of transactions) {
    if (t.type !== "Spending" || !kinds.includes(t.item)) continue;
    if (re.test(`${t.description} ${t.notes}`)) count.set(t.item, (count.get(t.item) ?? 0) + 1);
  }
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

const ROW = (label: string, value: string): AllocationCardRow => ({ label, value });

/**
 * The input after what was said about amounts, days, counts, span and
 * wallet, on top of `start`. Null fields stay as they were. Returns why it
 * cannot be read, as words, when it is unclear.
 */
function shaped(
  text: string,
  start: AllocationInput,
  ym: string,
  ctx: ChangeContext,
  current: AllocationLine | null,
): { readonly input: AllocationInput; readonly changed: boolean } | { readonly ask: string } {
  const figs = figuresIn(text);
  const days = daysSaid(text);
  const counts = countsIn(text);
  const span = spanIn(text, ym);
  const wallet = walletIn(text, [...ctx.reference.wallets, ...ctx.reference.savings]);
  let input: AllocationInput = { ...start };
  let changed = false;
  const t = text.toLowerCase();
  /*
   * "by 50", "add 50", "a raise of 50": the amount moves. Not "an allocation
   * of 50", which says what it is: "add a gym allocation of 50 each tuesday
   * and thursday" added 50 to Gym's month and asked how 890.00 splits
   * (16 November 2026 robot).
   */
  const by =
    /\bby\s+(?:₱|php\s*)?\d/.test(t) ||
    /\b(?:raise|increase|decrease|cut|reduction|bump|top-?up|boost)\s+of\s+(?:₱|php\s*)?\d/.test(t) ||
    /\badd\s+(?:₱|php\s*)?\d/.test(t) ||
    /\btake\s+(?:₱|php\s*)?\d[\d,.]*\s*k?\s+off\b/.test(t);
  const up = /\b(?:raise|increase|add|bump|top\s*up|more)\b/.test(t);
  const down = /\b(?:lower|decrease|reduce|cut|less|take)\b/.test(t);

  if (days.length > 0) {
    input = { ...input, per: "day", days, amount: null };
    changed = true;
  }
  const paced = figs.find((f) => f.pace && f.pace !== "month");
  const monthly = figs.find((f) => f.pace === "month");
  const bare = figs.find((f) => f.pace === null);
  const timesNow = current ? (timesIn(current, ym) ?? 0) : 0;

  if (by && (up || down) && figs.length > 0 && current) {
    // Raised or lowered by an amount: the month's total moves, the pace kept when it still divides evenly.
    const delta = figs[0]!.cents * (down && !up ? -1 : 1);
    const was = amountIn(current, ym);
    const total = was + delta;
    if (total <= 0) return { ask: `That takes ${lineName(current)} to ${money(Math.max(0, total))}. To end it, say "remove the ${lineName(current)} allocation".` };
    if (current.per && current.each && timesNow > 0) {
      if (total % timesNow !== 0) return { ask: `${money(total)} does not split evenly over ${timesNow} ${current.per === "week" ? "weeks" : current.per === "day" ? "days" : "times"}. Say it as an amount ${current.per === "week" ? "a week" : current.per === "day" ? "each day" : "a time"}, or "make it ${money(total).replace("₱", "")} for the month".` };
      input = { ...input, each: total / timesNow, ...(current.per === "day" ? {} : { times: timesNow }) };
    } else {
      input = { ...input, amount: total, per: undefined, each: null, times: null };
    }
    changed = true;
  } else if (paced) {
    const per = paced.pace as AllocationPace;
    if (per === "day" && days.length === 0 && !(current?.per === "day") && !(input.per === "day")) {
      return { ask: `Which days of the week? Say them: "${money(paced.cents)} every Tuesday and Thursday", or "every day".` };
    }
    const nextPer: AllocationPace = per === "day" ? "day" : per;
    const times =
      nextPer === "week" ? (counts.weeks ?? (current?.per === "week" ? current.times : null) ?? (monthly ? Math.round(monthly.cents / paced.cents) : 4)) : nextPer === "time" ? (counts.times ?? (counts.perWeek ? counts.perWeek * 4 : null) ?? (current?.per === "time" ? current.times : null) ?? (monthly ? Math.round(monthly.cents / paced.cents) : null)) : undefined;
    if (nextPer === "time" && !times) return { ask: `How many times in ${monthWords(ym)}? Say "${money(paced.cents)} a time, 8 times", or "twice a week".` };
    if (monthly && times && monthly.cents !== paced.cents * times) return { ask: `${money(monthly.cents)} for the month is not ${money(paced.cents)} times ${times}. Say one of them.` };
    input = { ...input, per: nextPer, each: paced.cents, amount: null, ...(nextPer === "day" ? { days: days.length > 0 ? days : (input.days ?? []) } : { times: times ?? null }) };
    changed = true;
  } else if (monthly || bare) {
    const cents = (monthly ?? bare)!.cents;
    const keepPace = !monthly && current?.per && timesNow > 0 && input.per === current.per && days.length === 0;
    if (input.per === "day" && days.length > 0 && !current) {
      // "50 every tuesday and thursday" with the pace after the days: each day.
      input = { ...input, each: cents };
    } else if (keepPace && current) {
      if (cents % timesNow !== 0) return { ask: `${lineName(current)} is ${paceWords(current) || "paced"}. Is ${money(cents)} ${current.per === "week" ? "a week" : current.per === "day" ? "each day" : "a time"}, or for the whole month? Say "${money(cents)} ${current.per === "week" ? "a week" : current.per === "day" ? "each day" : "a time"}" or "${money(cents)} for the month".` };
      input = { ...input, each: cents / timesNow };
    } else {
      input = { ...input, amount: cents, per: undefined, each: null, times: null, days: undefined };
    }
    changed = true;
  } else if (counts.weeks && (input.per === "week" || current?.per === "week")) {
    input = { ...input, times: counts.weeks };
    changed = true;
  } else if (counts.times && (input.per === "time" || current?.per === "time")) {
    input = { ...input, times: counts.times };
    changed = true;
  }

  if (span) {
    const base = current?.month ?? ym;
    const endNow = current?.repeat ? (current.until ?? null) : (current?.month ?? null);
    let until = span.until;
    if (span.more) {
      let m = endNow ?? ym;
      for (let i = 0; i < span.more; i += 1) m = monthAfter(m);
      until = m;
    } else if (span.months) {
      let m = base;
      for (let i = 1; i < span.months; i += 1) m = monthAfter(m);
      until = m;
    }
    input = span.repeat ? { ...input, repeat: true, until } : { ...input, repeat: false, until: undefined };
    changed = true;
  }
  if (wallet) {
    input = { ...input, wallet };
    changed = true;
  }
  return { input, changed };
}

/** What Copy leaves out and why, said on the card: " Not copied: ...". Empty when it copies everything. */
function notCopiedWords(lines: readonly AllocationLine[], from: string, to: string, reference: ChangeContext["reference"]): string {
  const plan = copyPlan(lines, from, to, reference);
  const out = [
    ...plan.leftOut.map((x) => leftOutWords(x, to)),
    ...plan.alike.map((a) => `${lineName(a.line)}: may be the same as ${lineName(a.like)}, which ${monthWords(to)} has for ${a.like.kind}. Copy it on Budget if it is separate`),
  ];
  return out.length > 0 ? ` Not copied: ${out.join("; ")}.` : "";
}

/** What the change does to safe to spend this month, in words: the chat's card and Budget's form (`allocationDraft.ts`). */
export function allocationEffect(before: readonly AllocationLine[], after: readonly AllocationLine[], ctx: Pick<ChangeContext, "transactions" | "asOf" | "safe">): string {
  const h = heldChange(before, after, ctx.transactions, ctx.asOf);
  const d = h.after - h.before;
  if (d === 0) return "Safe to spend this month is unchanged.";
  /*
   * Where it leaves safe to spend, said on the card itself, and when it goes
   * below zero, that it is more than is free and still the owner's call. The
   * owner, 10 November 2026: "make the entry also align with the
   * recommendations too like it say not safe but I still insist. but make
   * sure everything is in my control".
   */
  if (ctx.safe !== undefined) {
    const after = ctx.safe - d;
    if (d > 0) {
      return after >= 0
        ? `It sets aside ${money(d)} more now, so safe to spend goes from ${money(ctx.safe)} to ${money(after)}.`
        : `It sets aside ${money(d)} more now, so safe to spend goes from ${money(ctx.safe)} to ${money(-after)} below zero: more than is free this month. It is still your call.`;
    }
    return `It sets aside ${money(-d)} less now, so safe to spend goes from ${money(ctx.safe)} to ${money(after)}.`;
  }
  return d > 0 ? `It sets aside ${money(d)} more now, so safe to spend is ${money(d)} lower.` : `It sets aside ${money(-d)} less now, so safe to spend is ${money(-d)} higher.`;
}

/** The card's rows for a line. */
function lineRows(l: AllocationLine, ym: string): AllocationCardRow[] {
  const pace = paceWords({ ...l, times: timesIn(l, ym) });
  return [
    ROW("Allocation", lineName(l)),
    ROW("Counts", `${l.kind}${l.words ? ` entries that say ${l.words}` : " entries"}`),
    ROW("Amount", `${money(amountIn(l, ym))} for ${monthWords(ym)}${pace ? `, ${pace}` : ""}`),
    ROW("How long", spanWords(l)),
    ...(l.wallet ? [ROW("Paid from", l.wallet)] : []),
  ];
}

const trial = (change: AllocationChange, ctx: ChangeContext): ReturnType<typeof applyAllocationChange> => applyAllocationChange(ctx.lines, change, { ...ctx, newId: () => "preview" } as ApplyContext);

/** The card for a new line. */
function addCard(change: AllocationChange & { readonly kind: "add" }, ctx: ChangeContext): AllocationRead {
  const done = trial(change, ctx);
  if (!done.ok) return { kind: "ask", text: done.why };
  const line = done.line!;
  return {
    kind: "change",
    change,
    action: "Add the allocation",
    words: `Allocate ${lineSummary(line)}.${line.from ? ` It counts from today, ${line.from}: the days before were not in it.` : ""} ${change.month === monthOfDay(ctx.asOf) ? allocationEffect(ctx.lines, done.lines, ctx) : `It holds from ${monthWords(change.month)} 1.`} Nothing is saved until you press Add the allocation.`,
    rows: lineRows(line, change.month),
  };
}

/** The card for a line changed: what it is now, and after. */
function editCard(l: AllocationLine, change: AllocationChange & { readonly kind: "edit" }, ctx: ChangeContext, ym: string): AllocationRead {
  const done = trial(change, ctx);
  if (!done.ok) return { kind: "ask", text: done.why };
  const after = done.line!;
  const shown = done.from ?? ym;
  const paced = (x: AllocationLine): string => {
    const pace = paceWords({ ...x, times: timesIn(x, shown) });
    return pace ? ` (${pace})` : "";
  };
  return {
    kind: "change",
    change,
    action: "Save the change",
    words: `Change ${lineName(l)}${done.from ? ` from ${monthWords(done.from)} on (the months before keep what they had)` : ""}: ${money(amountIn(l, shown))}${paced(l)}, ${spanWords(l)}, becomes ${money(amountIn(after, shown))}${paced(after)}, ${spanWords(after)}. ${allocationEffect(ctx.lines, done.lines, ctx)} Nothing is saved until you press Save the change.`,
    rows: [ROW("Now", lineSummary(l)), ROW("After", lineSummary(after))],
  };
}

/** What a short reply may hold beside its amounts, days, counts, months and accounts. */
const REPLY_WORDS = /\b(?:ok(?:ay)?|no|actually|sorry|please|pls|po|make|set|change|put|turn|raise|lower|increase|reduce|cut|add|bump|let'?s|it|that|this|the|to|at|be|should|for|in|on|only|just|not|but|instead|lang|muna|and|then|by|more|less|until|till|hanggang|from|starting|using|via|paid|pay|every|each|per|a|month|months|week|weeks|weekly|monthly|daily|day|days|time|times|x|whole|year|next|last|end|of|total|twice|once|thrice|now|on|repeat|repeating|pesos?|php|k|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|weekdays?|weekends?|move|switch|my)\b/gi;

/**
 * The change on an open card, put right by a short reply: "make it 400",
 * "raise it by 50", "for 3 weeks", "every tuesday", "until december", "only
 * for september", "from Wallet B". Its pace stays: 400 said of 300 a week is
 * 400 a week, where reading the message again on its own made it 400 for the
 * month (23 December 2026 sweep). Null when the reply holds a word of
 * anything else, so "lunch 120 cash" is still an entry.
 */
export function amendAllocation(change: AllocationChange, said: string, ctx: ChangeContext, figure?: { readonly value: Centavos; readonly by?: 1 | -1 | undefined }): AllocationRead | null {
  if (change.kind !== "add" && change.kind !== "edit") return null;
  const now = monthOfDay(ctx.asOf);
  const ym = change.month ?? now;
  const line = change.kind === "edit" ? ctx.lines.find((l) => l.id === change.id) : undefined;
  if (change.kind === "edit" && !line) return null;
  const card = (input: AllocationInput, month: string): AllocationRead => (change.kind === "add" ? addCard({ ...change, month, input }, ctx) : editCard(line!, { ...change, input, month }, ctx, month));
  const was = change.input;
  if (figure) {
    const start = was.each ?? was.amount ?? 0;
    const value = figure.by ? start + figure.by * figure.value : figure.value;
    if (value <= 0) return null;
    return card(was.each ? { ...was, each: value, amount: null } : { ...was, amount: value }, ym);
  }
  const t = said.trim().replace(/\s+/g, " ");
  if (!t || t.length > 90 || /\?\s*$/.test(t)) return null;
  const accounts = [...ctx.reference.wallets, ...ctx.reference.savings];
  const left = [...accounts]
    .sort((a, b) => b.length - a.length)
    .reduce((rest, a) => rest.replace(new RegExp(`(?<![a-z0-9])${a.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z0-9])`, "gi"), " "), t)
    .replace(new RegExp(`\\b(?:${MONTH_WORD}|(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:days?)?)\\b`, "gi"), " ")
    .replace(REPLY_WORDS, " ")
    .replace(/[\d₱.,!&]+/g, " ")
    .trim();
  if (left) return null;
  // "Only for september": the month it is for, when the reply is about nothing but when.
  const month = /\b(?:until|till|hanggang)\b/i.test(t) ? null : monthIn(t.replace(/^/, "for "), now);
  const tried = trial(change, ctx);
  const current = tried.ok ? (tried.line ?? null) : null;
  const read = shaped(t, was, month ?? ym, ctx, current);
  if ("ask" in read) return { kind: "ask", text: read.ask };
  if (!read.changed && (month === null || month === ym)) return null;
  // "Only for september": that month and no other, whatever it repeated over before.
  const alone = month !== null && /\b(?:only|just|lang)\b/i.test(t);
  return card(alone ? { ...read.input, repeat: false, until: undefined } : read.input, month ?? ym);
}

/**
 * A change to the allocations said in the chat, as a card to press; a
 * question back when something is missing; or null when the message is not
 * one (a question, a what-if, or nothing about allocations).
 */
/**
 * "Set aside 300 for gym this month": an allocation said in the app's own
 * words for one, without the word. It was answered as a savings goal, how
 * long 300 takes to save (21 December 2026 sweep). Only when what it is for
 * is one of the owner's kinds of spending: "set aside 5000 for christmas" is
 * still a goal, for the savings answers.
 */
const SET_ASIDE = /^\s*(?:please\s+|pls\s+)?(?:set\s+aside|reserve|earmark)\s+(?:₱|php\s*)?\d[\d,]*(?:\.\d{1,2})?\s*k?\b/i;

/**
 * "Make the gym budget higher 500", when gym is an allocation of theirs, in
 * this month or an earlier one, and not a kind of spending: the allocation is
 * what they mean. It raised the whole month's spending budget by ₱500.00 and
 * said nothing about gym (24 December 2026 replay). A kind's own budget
 * ("the food budget") is its limit, and stays with the budget's reader.
 */
function budgetOfAnAllocation(said: string, ctx: ChangeContext): string {
  const m = /\b([a-z][a-z-]{2,20})\s+budgets?\b/i.exec(said);
  if (!m?.[1] || SAYS.test(said)) return said;
  const word = m[1].toLowerCase();
  if (allocatableKinds(ctx.reference).some((k) => k.toLowerCase() === word)) return said;
  const theirs = ctx.lines.some((l) => [l.name, ...l.words.split(/[,;]/)].some((w) => w.trim().toLowerCase() === word));
  return theirs ? said.replace(m[0], `${m[1]} allocation`) : said;
}

/**
 * "I mean allocation", after "make the gym budget higher 500": the message
 * before it, about an allocation this time. Null when it is not that.
 */
export function meantAllocation(said: string, before: string): string | null {
  if (!before.trim() || !/^\s*(?:(?:no|nope|sorry|hindi|wait)[\s,.!]+)*(?:i\s+(?:mean|meant)|i'?m\s+talking\s+about|ibig\s+kong\s+sabihin)\s+(?:the\s+|an?\s+|its?\s+|my\s+)?allocations?\s*[.!]*\s*$/i.test(said)) return null;
  if (SAYS.test(before)) return before;
  return /\bbudgets?\b/i.test(before) ? before.replace(/\bbudgets?\b/i, "allocation") : `${before.trim().replace(/[.!?]+$/, "")} allocation`;
}

export function readAllocationChange(text: string, ctx: ChangeContext): AllocationRead | null {
  const said = budgetOfAnAllocation(text.trim(), ctx);
  if (!said || /^\s*\/\//.test(said)) return null;
  const t = SET_ASIDE.test(said) && !QUESTION.test(said) && kindSaid(said.replace(/^\s*(?:please\s+|pls\s+)?(?:set\s+aside|reserve|earmark)\b/i, "allocate"), ctx) !== null
    ? said.replace(/^\s*(?:please\s+|pls\s+)?(?:set\s+aside|reserve|earmark)\b/i, "allocate")
    : said;
  const now = monthOfDay(ctx.asOf);
  const live = (ym: string): AllocationLine[] => linesIn(ctx.lines, ym);
  const saysIt = SAYS.test(t);
  // Not "allocation": only a live line of this month named by its own name, with a verb that changes it.
  const namedNow = linesSaid(t, live(now)).filter((l) => l.name.trim());
  if (!saysIt && !(namedNow.length > 0 && (REMOVE.test(t) || DONE.test(t) || EXTEND.test(t)) && /\b(?:the|my)\s/i.test(t))) return null;
  /*
   * "Delete the self care in july", in August, is July's entries. The month
   * was read as next July, and it answered "July 2027 has no allocations to
   * remove" (22 December 2026 sweep). Said without "allocation", a month
   * gone or a day gone is about what was recorded.
   */
  if (!saysIt) {
    const monthSaid = new RegExp(`\\b(${MONTH_WORD})\\b(?:\\s+(20\\d{2}))?`, "i").exec(t);
    const at = monthSaid?.[1] ? namedMonth(monthSaid[1], monthSaid[2], now) : null;
    if ((at !== null && !monthSaid?.[2] && Number(at.slice(5)) < Number(now.slice(5))) || /\b(?:last\s+(?:week|month|year)|yesterday|entry|entries|transactions?)\b/i.test(t)) return null;
  }
  // A question or a what-if is never a change, however politely asked ("please ... what if": stress test, 9 November 2026).
  if (QUESTION.test(t)) return null;
  if (/\?\s*$/.test(t) && !ASKING_FOR.test(t)) return null;

  const apply = (change: AllocationChange): ReturnType<typeof applyAllocationChange> => applyAllocationChange(ctx.lines, change, { ...ctx, newId: () => "preview" } as ApplyContext);

  // "from next month", "from December": the month a stop or a change starts.
  const fromM = new RegExp(`\\b(?:from|starting|simula)\\s+(next\\s+month|this\\s+month|${MONTH_WORD})\\b(?:\\s+(20\\d{2}))?`, "i").exec(t);
  const fromMonth = fromM ? (/^next/i.test(fromM[1]!) ? monthAfter(now) : /^this/i.test(fromM[1]!) ? now : namedMonth(fromM[1]!, fromM[2], now)) : null;
  // The month spoken of, with "until ..." and "from ..." taken out: "allocate 300 a week for gas next month".
  const plain = t
    .replace(new RegExp(`\\b(?:until|till|til|up\\s+to|through|thru|hanggang|to)\\s+(?:the\\s+end\\s+of\\s+)?(?:next\\s+month|${MONTH_WORD})\\b(?:\\s+20\\d{2})?`, "gi"), " ")
    .replace(new RegExp(`\\b(?:from|starting|simula)\\s+(?:next\\s+month|this\\s+month|${MONTH_WORD})\\b(?:\\s+20\\d{2})?`, "gi"), " ");
  const ym = monthIn(plain, now) ?? fromMonth ?? now;

  // ── Copy ─────────────────────────────────────────────────────────────
  if (COPY.test(t)) {
    /*
     * Both months said: "copy the November allocation to January 2027".
     * The month copied from is the one after copy, the latest such month
     * not after this one; the month copied to is the one after to, the
     * first such month not before this one. "to January 2027" was taken
     * out as an until, November was read as next November, and the copy
     * looked in October 2027 (owner, 21 December 2026).
     */
    const sourceM = new RegExp(`\\bcopy\\s+(?:the\\s+|my\\s+|all\\s+(?:the\\s+|my\\s+)?)?(?:allocations?\\s+(?:of|from|in)\\s+)?(last\\s+month|previous\\s+month|this\\s+month|${MONTH_WORD})\\b(?:\\s+(20\\d{2}))?`, "i").exec(t) ??
      new RegExp(`\\bfrom\\s+(last\\s+month|previous\\s+month|this\\s+month|${MONTH_WORD})\\b(?:\\s+(20\\d{2}))?`, "i").exec(t);
    const targetM = new RegExp(`\\b(?:to|into|for|onto)\\s+(next\\s+month|this\\s+month|${MONTH_WORD})\\b(?:\\s+(20\\d{2}))?`, "i").exec(t);
    const pastNamed = (word: string, year: string | undefined): string | null => {
      const named = namedMonth(word, year, now);
      if (!named || year) return named;
      return named > now ? `${Number(named.slice(0, 4)) - 1}${named.slice(4)}` : named;
    };
    const saidFrom = sourceM?.[1] ? (/^(?:last|previous)/i.test(sourceM[1]) ? monthBefore(now) : /^this/i.test(sourceM[1]) ? now : pastNamed(sourceM[1], sourceM[2])) : null;
    const saidTo = targetM?.[1] ? (/^next/i.test(targetM[1]) ? monthAfter(now) : /^this/i.test(targetM[1]) ? now : namedMonth(targetM[1], targetM[2], now)) : null;
    const toNext = /\b(?:to|into|for)\s+next\s+month\b/i.test(t);
    const from = saidFrom ?? (toNext ? now : /\blast\s+month|previous\s+month\b/i.test(t) ? monthBefore(now) : monthBefore(ym === now ? now : ym));
    const to = saidTo ?? (saidFrom ? (saidFrom >= now ? monthAfter(saidFrom) : now) : toNext ? monthAfter(now) : ym === from ? monthAfter(from) : ym);
    if (from === to) return { kind: "ask", text: `That copies ${monthWords(from)} onto itself. Say the month to copy to, like "copy ${monthWords(from)} allocations to ${monthWords(monthAfter(from))}".` };
    const change: AllocationChange = { kind: "copy", from, to };
    const done = apply(change);
    if (!done.ok) return { kind: "ask", text: done.why };
    const copied = done.copied ?? [];
    return {
      kind: "change",
      change,
      action: "Copy them",
      words: `Copy ${copied.length} ${copied.length === 1 ? "allocation" : "allocations"} from ${monthWords(from)} into ${monthWords(to)}: amounts and pace, never what was left. ${to === now ? allocationEffect(ctx.lines, done.lines, ctx) : `They hold from ${monthWords(to)} 1.`}${notCopiedWords(ctx.lines, from, to, ctx.reference)} Nothing is saved until you press Copy them.`,
      rows: copied.map((l) => ROW(lineName(l), `${money(l.amount)}${paceWords(l) ? `, ${paceWords(l)}` : ""}`)),
    };
  }

  // ── Put back ────────────────────────────────────────────────────────
  if (RESTORE.test(t) && !HOLD_AGAIN.test(t)) {
    const gone = linesSaid(t, removedLines(ctx.lines));
    if (gone.length === 0) {
      const all = removedLines(ctx.lines);
      return { kind: "ask", text: all.length === 0 ? "No allocation is in the bin, so there is nothing to restore." : `Which one? In the bin: ${all.map((l) => `${lineName(l)} (${monthWords(l.stoppedFrom ?? l.month)})`).join(", ")}.` };
    }
    if (gone.length > 1) return { kind: "ask", text: `Which one? ${gone.map((l) => `${lineName(l)}, ${monthWords(l.stoppedFrom ?? l.month)}`).join("; ")}.` };
    const l = gone[0]!;
    const change: AllocationChange = { kind: "restore", id: l.id };
    const done = apply(change);
    if (!done.ok) return { kind: "ask", text: done.why };
    return {
      kind: "change",
      change,
      action: "Restore it",
      words: `Restore the ${lineName(l)} allocation${done.unstopped && l.stoppedFrom ? ` from ${monthWords(l.stoppedFrom)} on` : ""}. ${allocationEffect(ctx.lines, done.lines, ctx)} Nothing is saved until you press Restore it.`,
      rows: lineRows(done.line ?? l, l.stoppedFrom ?? l.month),
    };
  }

  // The live lines of the month spoken of that the message names; with "from next month", this month's too.
  const namedThere = linesSaid(t, live(ym));
  const named = namedThere.length === 0 && fromMonth && ym !== now ? linesSaid(t, live(now)) : namedThere;
  const one = (verb: string): AllocationLine | AllocationRead => {
    if (named.length === 1) return named[0]!;
    if (named.length === 0) {
      const there = live(ym);
      return { kind: "ask", text: there.length === 0 ? `${monthWords(ym)} has no allocations to ${verb}.` : `Which allocation? ${monthWords(ym)} has ${there.map(lineName).join(", ")}.` };
    }
    return { kind: "ask", text: `Which one? ${named.map(lineName).join(" or ")}.` };
  };
  const isLine = (x: AllocationLine | AllocationRead): x is AllocationLine => "id" in x;

  // ── Hold again, done ───────────────────────────────────────────────
  if (HOLD_AGAIN.test(t) || DONE.test(t)) {
    const again = HOLD_AGAIN.test(t);
    const l = one(again ? "hold again" : "mark done");
    if (!isLine(l)) return l;
    if (ym !== now) return { kind: "ask", text: `Done is for the month that is running, ${monthWords(now)}. ${monthWords(ym)} is not running.` };
    const change: AllocationChange = { kind: again ? "undone" : "done", id: l.id, month: ym };
    const done = apply(change);
    if (!done.ok) return { kind: "ask", text: done.why };
    return again
      ? { kind: "change", change, action: "Hold it again", words: `Hold the ${lineName(l)} allocation again for ${monthWords(ym)}. ${allocationEffect(ctx.lines, done.lines, ctx)} Nothing is saved until you press Hold it again.`, rows: lineRows(l, ym) }
      : {
          kind: "change",
          change,
          action: "Mark it done",
          words: `Mark ${lineName(l)} done for ${monthWords(ym)}: the ${money(done.freed ?? 0)} it has left is freed today, what was spent stays counted, and ${l.kind} spent after today is ordinary spending.${l.repeat ? " Next month it holds again as usual." : ""} Nothing is saved until you press Mark it done.`,
          rows: [...lineRows(l, ym), ROW("Freed", money(done.freed ?? 0))],
        };
  }

  // ── Remove, or stop from a month ─────────────────────────────────────
  if (REMOVE.test(t) && !ADD.test(t.replace(/\ballocat\w*/gi, ""))) {
    const target = fromMonth && fromMonth > now ? fromMonth : ym;
    const l = one("remove");
    if (!isLine(l)) return l;
    if (fromMonth && fromMonth > l.month && !l.repeat) return { kind: "ask", text: `${lineName(l)} is for ${monthWords(l.month)} only, so it holds nothing in ${monthWords(fromMonth)} already. To remove it from ${monthWords(l.month)} too, say "remove the ${lineName(l)} allocation".` };
    const change: AllocationChange = { kind: "remove", id: l.id, month: target };
    const done = apply(change);
    if (!done.ok) return { kind: "ask", text: done.why };
    return done.from
      ? {
          kind: "change",
          change,
          action: "Stop it",
          words: `Stop the ${lineName(l)} allocation from ${monthWords(done.from)}: ${monthWords(l.month)} to ${monthWords(monthBefore(done.from))} keep it, with what was spent. It goes to the bin, where you can restore it. Nothing is saved until you press Stop it.`,
          rows: [...lineRows(l, l.month), ROW("Stops from", monthWords(done.from))],
        }
      : {
          kind: "change",
          change,
          action: "Remove it",
          words: `Remove the ${lineName(l)} allocation for ${monthWords(l.month)}. ${allocationEffect(ctx.lines, done.lines, ctx)} It goes to the bin, where you can restore it; entries are not changed. To keep it with what was spent and free only what is left, say "${lineName(l)} is done" instead. Nothing is saved until you press Remove it.`,
          rows: lineRows(l, ym),
        };
  }

  // ── Change or extend a line there is ────────────────────────────────
  const editing = named.length > 0 && (CHANGE.test(t) || EXTEND.test(t) || /\b(?:add|raise|increase|lower|reduce|cut)\b.*\d/i.test(t) || spanIn(t, ym) !== null || (!ADD.test(t) && figuresIn(t).length > 0));
  if (editing) {
    const l = one("change");
    if (!isLine(l)) return l;
    const start = inputOfLine(l);
    const read = shaped(t, start, fromMonth ?? ym, ctx, l);
    if ("ask" in read) return { kind: "ask", text: read.ask };
    if (!read.changed) return { kind: "ask", text: `What should change on ${lineName(l)}? Say the amount ("make it 1500", "400 a week", "60 each time"), the days ("Tuesday and Thursday"), how long ("every month", "until March", "for 2 more months"), or where it is paid from.` };
    // "From next month" on a line for this month only: next month gets its own, this month keeps it.
    if (fromMonth && fromMonth > l.month && !l.repeat && !covers(l, fromMonth)) {
      const change: AllocationChange = { kind: "add", month: fromMonth, input: { ...read.input, repeat: read.input.repeat ?? false } };
      const done = apply(change);
      if (!done.ok) return { kind: "ask", text: done.why };
      return { kind: "change", change, action: "Add the allocation", words: `${lineName(l)} is for ${monthWords(l.month)} only, so ${monthWords(fromMonth)} gets its own: ${lineSummary(done.line!)}. ${monthWords(l.month)} keeps what it has. Nothing is saved until you press Add the allocation.`, rows: lineRows(done.line!, fromMonth) };
    }
    const change: AllocationChange = { kind: "edit", id: l.id, input: read.input, month: fromMonth ?? ym };
    return editCard(l, change, ctx, ym);
  }

  // ── Add ─────────────────────────────────────────────────────────────
  if (ADD.test(t) || /\ballocate\b/i.test(t) || figuresIn(t).length > 0) {
    const what = kindSaid(t, ctx);
    if (!what) {
      const kinds = allocatableKinds(ctx.reference);
      return { kind: "ask", text: `For which kind of spending? Say it with the amount: "allocate 300 a week for Gas", or for part of a kind, "allocate 50 every Tuesday and Thursday for gym under Self Care". Your kinds: ${kinds.slice(0, 12).join(", ")}${kinds.length > 12 ? ", and more" : ""}.` };
    }
    // Already there for the month: said as a change of it, never a second one.
    const twin = live(ym).find((l) => l.kind.toLowerCase() === what.kind.toLowerCase() && l.words.trim().toLowerCase() === what.words.toLowerCase());
    if (twin) return alreadyThere(twin, t, ym, ctx);
    const read = shaped(t, { name: what.name, kind: what.kind, words: what.words, amount: null }, ym, ctx, null);
    if ("ask" in read) return { kind: "ask", text: read.ask };
    if (read.input.amount === null && !read.input.each) return { kind: "ask", text: `How much for ${what.name || what.kind}? Say "1200 for the month", "300 a week", "50 a time, 8 times", or "50 every Tuesday and Thursday".` };
    const change: AllocationChange = { kind: "add", month: ym, input: read.input };
    return addCard(change, ctx);
  }

  // Said "allocation" with no change in it ("my allocations"): a question, for the answers.
  if (!(CHANGE.test(t) || EXTEND.test(t) || ADD.test(t))) return null;
  // One this month does not have: said so, with what it last was, and the way to make it (24 December 2026 replay).
  const missing = kindSaid(t, ctx);
  if (missing && missing.words) {
    const same = (l: AllocationLine): boolean => [l.name, ...l.words.split(/[,;]/)].some((w) => w.trim().toLowerCase() === missing.words.toLowerCase());
    const last = [...ctx.lines].filter((l) => same(l) && l.month < ym).sort((a, b) => (a.month < b.month ? 1 : -1))[0];
    const plain = (c: Centavos): string => formatMoney(c).replace(/^(?:PHP|₱)\s*/, "").replace(/\.00$/, "");
    return {
      kind: "ask",
      text: `${monthWords(ym)} has no ${missing.name} allocation to change.${last ? ` The last one was ${monthWords(last.month)}: ${formatMoney(last.amount)}${paceWords(last) ? `, ${paceWords(last)}` : ""}.` : ""} Say the amount and I make one, like "allocate 500 for ${missing.words}".`,
      ...(last ? { choices: [{ label: `Allocate ${formatMoney(last.amount)} again`, words: `allocate ${plain(last.amount)} for ${missing.words}` }, { label: "Leave it out", words: "" }] } : {}),
    };
  }
  return {
    kind: "ask",
    text: 'Allocations can be added, changed, extended, marked done, stopped, removed and restored from here. For example: "allocate 300 a week for gas", "allocate 50 every Tuesday and Thursday for gym", "change the gas allocation to 1500", "make the gym allocation every month", "extend gas until March", "the gym allocation is done", "remove the parking allocation", "restore the gas allocation", "copy last month\'s allocations".',
  };
}

