/**
 * What a message says about entries, rather than an entry of its own.
 *
 * ── Why ─────────────────────────────────────────────────────────────────────
 *
 * The owner, 28 December 2026, five entries in one message: "this is all
 * yesterday", one kind said plainly with "not as" the kind it was filed
 * under, and then, with one card saved and the rest open, "Thats all" one
 * account, "but the 150 that i already added is cash". The kind was ignored,
 * the reply made a new Food card called "thats all but the already added",
 * and no open card moved.
 *
 * ── How ─────────────────────────────────────────────────────────────────────
 *
 * A message is cut into its clauses, and each one is read as WHO is WHAT:
 * all of them, the rest, the first, "the 150", "the diesel", or the one just
 * said; and an account, a day or a kind of the owner's own, with what it is
 * not. Every word has to belong to one of the two. A clause with a word left
 * over is not a statement about a card, and then nothing here is used: the
 * message goes on to be read the way it always was. Nothing is triggered by
 * a word being there.
 */
import { walletIn } from "./readEntry";
import { saidApart } from "./saidApart";
import { accountPattern } from "./betweenAccounts";
import { amend } from "./capture";
import { addDays, formatMedium } from "./dates";
import { dayFromWords, monthDayIn, withoutDate } from "./dayWords";
import { kindNamed } from "./entryAside";
import type { Centavos } from "./money";
import { matchExact, readMoney } from "./proposal";
import type { Draft } from "./entry";
import type { IsoDate, ReferenceLists } from "./types";

export type Who =
  | { readonly by: "all" }
  | { readonly by: "rest" }
  /** Counted from the first card, or from the last. `from` and `to` are places, 1 for the first. */
  | { readonly by: "place"; readonly from: number; readonly to: number; readonly end?: boolean }
  | { readonly by: "amount"; readonly amount: Centavos; readonly added: boolean }
  | { readonly by: "words"; readonly words: readonly string[]; readonly added: boolean }
  /** This, that, it: the entry said just before. */
  | { readonly by: "before" }
  /** The entry a piece of the message said, for "this" once it is known which came before it. */
  | { readonly by: "said"; readonly text: string };

export type What =
  | { readonly is: "wallet"; readonly name: string }
  | { readonly is: "day"; readonly date: IsoDate }
  | { readonly is: "kind"; readonly name: string };

export interface Told {
  readonly who: readonly Who[];
  readonly what: readonly What[];
  /** Left out of `who`: "all of them except the first". */
  readonly except: readonly Who[];
}

export interface TellContext {
  readonly accounts: readonly string[];
  /** Every kind of the owner's: spending, bills, subscriptions and income. */
  readonly kinds: readonly string[];
  readonly asOf: IsoDate;
}

/** A card as it can be spoken of. */
export interface CardSeen {
  readonly amount: Centavos | null;
  /** Its item, its description and the words it was read from. */
  readonly words: string;
  /** Saved already, in this conversation. */
  readonly added: boolean;
}

const plain = (s: string): string =>
  ` ${s} `
    .toLowerCase()
    .replace(/[\u2018\u2019`]/g, "'")
    .replace(/\ball?read+y\b|\bal+redy\b|\baldready\b/g, "already")
    .replace(/\b(that|it|this|there|what)'?s\b/g, "$1 is")
    .replace(/\b(they|these|those)'?re\b/g, "$1 are")
    .replace(/\b(is|was|are)n'?t\b/g, "$1 not")
    .replace(/\blahat(?:\s+ng)?\b/g, "all")
    .replace(/\b(?:yung|ung|ang)\b/g, "the")
    .replace(/\b(?:iba|natitira)\b/g, "others")
    .replace(/\bkahapon\b/g, "yesterday")
    .replace(/\bhindi\b/g, "not")
    .replace(/\bmaliban\s+sa\b/g, "except")
    .replace(/\bsa\b/g, "from")
    .replace(/\s+/g, " ")
    .trim();

const LEAD = /^(?:(?:and|also|then|so|but|no|nope|yes|wait|actually|sorry|oops|please|pls|just|ok|okay|only|like|hey|by the way|btw|i mean|i think|for|well|though|however)\b[\s,:]*)+/;
const TRAIL = /(?:[\s,]*\b(?:please|pls|po|lang|only|nalang|na lang|instead|too|as well|also|din|rin|thanks|thank you|okay|ok|actually|though)\b)+$/;
const trim = (s: string): string => s.replace(/^[\s,.;:!()"]+|[\s,.;:!()"]+$/g, "").replace(LEAD, "").replace(TRAIL, "").trim();

/** Words that only join: said round a wallet, a day or a kind. */
const JOIN = /\b(?:from|in|into|on|onto|to|as|under|using|via|with|thru|through|by|for|of|at|a|an|the|my|our|its|own|account|accounts|wallet|wallets|category|type|kind|item|money|purchase|purchases|dated|date|day|came|come|comes|paid|pay|used|use|spent|done|made|happened|really|actually|also|too|and|all|both)\b/g;
/** Words that only point at a card. */
const POINT = /\b(?:the|that|this|these|those|it|they|them|which|i|i've|we|my|have|has|had|was|is|were|just|already|added|add|saved|save|one|ones|entry|entries|card|cards|transaction|transactions|expense|expenses|payment|payments|spending|spendings|spend|purchase|purchases|amount|peso|pesos|php|item|items|for|of|in|on|to|with|a|an|and|earlier|before|above|up)\b/g;
const ADDED = /\b(?:already|added|saved)\b/;
const ALL = /\b(?:all|every|everything|each|both|whole\s+thing)\b/;
const NTH: readonly (readonly [RegExp, number])[] = [
  [/^(?:first|1st|una)$/, 1],
  [/^(?:second|2nd)$/, 2],
  [/^(?:third|3rd)$/, 3],
  [/^(?:fourth|4th)$/, 4],
  [/^(?:fifth|5th)$/, 5],
  [/^(?:sixth|6th)$/, 6],
];
const COUNT: Readonly<Record<string, number>> = { two: 2, three: 3, four: 4, five: 5, six: 6 };
/** Words of a question or a condition: never a card. */
const ASKS = /\b(?:money|how|what|when|where|why|who|whose|which\s+of|much|many|if|would|could|can|spent|bought|got|get|gave|give|sent|send|received?|recieved?|transfer(?:red)?|withdrew|withdraw|deposit(?:ed)?|earned?|borrowed?|owe[sd]?|lent|show|delete|remove|not)\b/;
/** Kinds and accounts are never found in these. */
const PRONOUN = /^(?:this|that|it|these|those|they|them|this one|that one|the entry|the card|)$/;

/** One side of a clause read as the cards it means, or null when a word in it means none. */
function whoOf(said: string, ctx: TellContext): readonly Who[] | null {
  const s = trim(said);
  if (ASKS.test(s)) return null;
  if (PRONOUN.test(s)) return [{ by: "before" }];
  const left = (t: string): string => t.replace(POINT, " ").replace(/[^a-z0-9.]+/g, " ").replace(/\s+/g, " ").trim();
  if (ALL.test(s) && left(s.replace(ALL, " ")) === "") return [{ by: "all" }];
  if (/\b(?:rest|others?|remaining|everything\s+else)\b/.test(s) && left(s.replace(/\b(?:rest|others?|remaining|everything\s+else|all)\b/g, " ")) === "") return [{ by: "rest" }];
  const many = /^(?:the\s+)?(first|last)\s+(\d|two|three|four|five|six)(?:\s+(?:ones?|cards?|entries))?$/.exec(s);
  if (many) {
    const n = COUNT[many[2] ?? ""] ?? Number(many[2]);
    return n > 0 ? [{ by: "place", from: 1, to: n, ...(many[1] === "last" ? { end: true } : {}) }] : null;
  }
  const out: Who[] = [];
  for (const piece of s.split(/\s*,\s*|\s+(?:and|at)\s+/).map((p) => p.trim()).filter(Boolean)) {
    // Another clause, not a card: "the 10 is cash back" before "and the rest is cash".
    if (COPULA.test(` ${piece} `)) return null;
    const added = ADDED.test(piece);
    const place = piece.replace(/\b(?:the|one|ones|card|entry|number|no\.?)\b/g, " ").replace(/\s+/g, " ").trim();
    const nth = NTH.find(([re]) => re.test(place))?.[1] ?? (/\b(?:card|number|no\.?)\s*[1-9]$/.test(piece) ? Number(place) : undefined);
    if (nth !== undefined) {
      out.push({ by: "place", from: nth, to: nth });
      continue;
    }
    if (/^(?:last|latest|final|newest)$/.test(place)) {
      out.push({ by: "place", from: 1, to: 1, end: true });
      continue;
    }
    const figure = /(?:₱\s*|php\s*)?(\d[\d,]*(?:\.\d{1,2})?k?)(?:\s*(?:pesos?|php))?/.exec(piece);
    const words = left(figure ? piece.replace(figure[0], " ") : piece);
    if (figure) {
      const amount = readMoney(figure[1] ?? "");
      if (amount === null || amount <= 0) return null;
      // "The 150", "the 150 one", "the 150 food": a figure pointed at. A bare one is an entry's own.
      if (!/\b(?:the|that|this|those|one|added)\b/.test(piece)) return null;
      out.push({ by: "amount", amount, added });
      if (words) out[out.length - 1] = { by: "words", words: [...words.split(" "), String(amount)], added };
      continue;
    }
    if (!words) return added ? [{ by: "words", words: [], added }] : null;
    if (words.split(" ").length > 4 || accountIn(piece, ctx) !== null) return null;
    out.push({ by: "words", words: words.split(" "), added });
  }
  return out.length > 0 ? out : null;
}

/** The account named in the words, and the words without it. */
function accountIn(said: string, ctx: TellContext): { readonly name: string; readonly rest: string } | null {
  const pattern = accountPattern(ctx.accounts);
  if (!pattern) return null;
  const m = new RegExp(String.raw`(?<![a-z0-9])(${pattern})(?![a-z0-9])`, "i").exec(said);
  if (!m?.[1]) return null;
  const words = m[1].replace(/[^A-Za-z0-9()]+/g, " ").trim();
  const name = matchExact(words, ctx.accounts) || matchExact(m[1], ctx.accounts);
  return name ? { name, rest: `${said.slice(0, m.index)} ${said.slice(m.index + m[0].length)}` } : null;
}

function dayIn(said: string, ctx: TellContext): { readonly date: IsoDate; readonly rest: string } | null {
  const word = /\b(today|yesterday)\b/.exec(said);
  const date = word ? (word[1] === "today" ? ctx.asOf : addDays(ctx.asOf, -1)) : (dayFromWords(said, ctx.asOf) ?? monthDayIn(said, ctx.asOf));
  if (!date) return null;
  const rest = withoutDate(said.replace(/\b(?:today|yesterday)\b/, " "));
  return rest === said ? null : { date, rest };
}

/** What a side of a clause says they are: accounts, a day, a kind, with nothing else in it. */
function whatOf(said: string, ctx: TellContext): readonly What[] | null {
  const out: What[] = [];
  let left = trim(said);
  // A kind can hold an account's name or a day's, so it is looked for whole first.
  const whole = kindNamed(left.replace(/^(?:(?:as|under|in|into|to|for|a|an|the|my|from)\s+)+/, "").replace(/\s+(?:category|kind|type|expense|payment)$/, ""), ctx.kinds);
  // "Cash" is the account, though "Cash back" may be a kind; "cash back" said whole is that kind.
  if (whole && (whole.toLowerCase() === left.replace(/^(?:(?:as|under|in|into|to|for|a|an|the|my|from)\s+)+/, "") || accountIn(left, ctx) === null)) return [{ is: "kind", name: whole }];
  const day = dayIn(left, ctx);
  if (day) {
    out.push({ is: "day", date: day.date });
    left = day.rest;
  }
  const account = accountIn(left, ctx);
  if (account) {
    out.push({ is: "wallet", name: account.name });
    left = account.rest;
  }
  const over = left.replace(JOIN, " ").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  if (over) {
    const kind = kindNamed(over, ctx.kinds);
    if (!kind) return null;
    out.push({ is: "kind", name: kind });
  }
  return out.length > 0 ? out : null;
}

/** "Not as gas", "instead of gas", "rather than the savings": taken out, when it names something of theirs. */
function withoutDenied(said: string, ctx: TellContext): { readonly rest: string; readonly denied: boolean } {
  const m = /(?:[\s,]*\b(?:and|but)\b)?[\s,]*\b(?:(?:is|are|was|were)\s+)?(?:not|instead\s+of|rather\s+than)\s+(?:(?:as|under|from|in|into|for|a|an|the|my)\s+)*(.+?)(?=\s*(?:,|\bbut\b|\bit\s+is\b|\bthat\s+is\b|$))/.exec(said);
  if (!m?.[1]) return { rest: said, denied: false };
  const named = trim(m[1]);
  const theirs = kindNamed(named, ctx.kinds) !== null || accountIn(named, ctx)?.rest.replace(JOIN, " ").trim() === "" || dayIn(named, ctx)?.rest.replace(JOIN, " ").trim() === "";
  return theirs ? { rest: `${said.slice(0, m.index)} ${said.slice(m.index + m[0].length)}`.replace(/\s+/g, " ").replace(/\b(?:is|are|was|were)\s*$/, "").trim(), denied: true } : { rest: said, denied: false };
}

const PUTS = /^(?:(?:you\s+can|can\s+you|could\s+you|i\s+want\s+(?:you\s+)?to|you\s+should)\s+)?(?:put|book|file|log|record|mark|tag|label|classify|categori[sz]e|count|set|treat|move|change|make|switch|turn|consider)\s+/;
const COPULA = /\s(?:should\s+(?:all\s+)?(?:be|go|come)|must\s+be|has\s+to\s+be|have\s+to\s+be|was|were|is|are|came|comes?|goes|go)\s/;

/** One clause. `told` is null for a clause with no WHAT: the cards it names, for a list or an exception. */
interface Clause {
  readonly who: readonly Who[] | null;
  readonly what: readonly What[] | null;
  /** Says plainly it is about a card: "this is", "the 150 is", "put it under", "not as gas", "all". */
  readonly plain: boolean;
}

function clauseOf(said: string, ctx: TellContext): Clause | null {
  const { rest, denied } = withoutDenied(trim(plain(said)), ctx);
  const s = trim(rest);
  if (!s) return denied ? { who: [{ by: "before" }], what: null, plain: true } : null;

  // "Put the diesel under Pets", "make it Pets", "change them all to Wallet B".
  const puts = PUTS.exec(s);
  if (puts) {
    const after = s.slice(puts[0].length);
    for (const m of after.matchAll(/\s(?:as|under|into|in|to|from|on|with)\s/g)) {
      const who = whoOf(after.slice(0, m.index), ctx);
      const what = whatOf(after.slice(m.index), ctx);
      if (who && what) return { who, what, plain: true };
    }
    const short = /^(it|this|that|them(?:\s+all)?|these|those|all(?:\s+of\s+(?:it|them))?|the\s+(?:rest|others))\s+(.+)$/.exec(after);
    const who = short?.[1] ? whoOf(short[1].replace(/^them$/, "all of them"), ctx) : null;
    const what = short?.[2] ? whatOf(short[2], ctx) : null;
    if (who && what) return { who, what, plain: true };
    return null;
  }

  // "This is Pets", "the 150 that I already added is cash", "that is all Wallet B".
  const at = [...` ${s} `.matchAll(new RegExp(COPULA.source, "g"))];
  for (const m of at.reverse()) {
    const left = ` ${s} `.slice(0, m.index).trim();
    let right = ` ${s} `.slice((m.index ?? 0) + m[0].length).trim();
    const every = /\b(?:all|both)\b(?:\s+(?:of\s+)?(?:it|them|these|those|that))?/.exec(right);
    let who = whoOf(left, ctx);
    if (every && who?.length === 1 && who[0]?.by === "before") who = [{ by: "all" }];
    if (every) right = right.replace(every[0], " ").trim();
    const what = whatOf(right, ctx);
    if (who && what) return { who, what, plain: true };
    if (who && denied && right === "") return { who, what: null, plain: true };
  }
  if (/\s(?:is|are)$/.test(` ${s}`)) return null;

  // "I used Wallet B for the 150", "Wallet B to all", "paid the rest with cash", "all Wallet B".
  const used = s.replace(/^(?:i|we)\s+(?=\w)/, "").replace(/^(?:have\s+|had\s+)?(?:used?|using|paid|pay|charged?|got|bought)\s+/, "");
  const account = accountIn(used, ctx);
  const day = account ? null : dayIn(used, ctx);
  if (account || day) {
    // "Both Wallet B yesterday": the account and the day, never cards called "yesterday". The day was dropped, and the account with it.
    const also = account ? dayIn(account.rest, ctx) : null;
    const over = (also ?? account ?? day)!.rest.replace(/\b(?:from|in|into|on|with|using|via|by|to|for|as|paid|and|out\s+of|account|wallet|my)\b/g, " ").replace(/\s+/g, " ").trim();
    const what: What[] = [...(account ? [{ is: "wallet", name: account.name } as const] : []), ...(also ?? day ? [{ is: "day", date: (also ?? day)!.date } as const] : [])];
    if (over === "" || PRONOUN.test(over)) return { who: over === "" ? null : [{ by: "before" }], what, plain: denied };
    if (COPULA.test(` ${over} `)) return null;
    const who = whoOf(over, ctx);
    // A day with loose words round it is a sentence about something else.
    return who && ((account && !also) || who.every((w) => w.by !== "words")) ? { who, what, plain: true } : null;
  }

  // "All Pets", "the rest Pets", "Pets not gas".
  const alone = whatOf(s, ctx);
  // "The drinks" points at a card; "drinks" says what one is.
  if (alone && /^the\s/.test(s)) return { who: whoOf(s, ctx), what: null, plain: denied };
  if (alone && !ALL.test(s)) return { who: null, what: alone, plain: denied };
  const lead = /^((?:all(?:\s+of\s+(?:it|them|these|those))?|(?:the\s+)?(?:rest|others|remaining)|the\s+(?:first|second|third|last|[\d,.]+k?)(?:\s+one)?))\s+(.+)$/.exec(s);
  const who = lead?.[1] ? whoOf(lead[1], ctx) : null;
  const what = lead?.[2] ? whatOf(lead[2], ctx) : null;
  if (who && what) return { who, what, plain: true };
  const only = whoOf(s, ctx);
  return only ? { who: only, what: null, plain: denied } : null;
}

const STRONG = /([.;!\n]+(?=\s|$)|\s+(?:but|pero|however|except(?:\s+for)?|excluding|aside\s+from|other\s+than|besides)\s+)/i;

/** The clauses of a sentence cut at commas and "and", joined back where a list was cut: "the food and the gas are Wallet B". */
function clausesIn(sentence: string, ctx: TellContext): readonly Clause[] | null {
  const one = clauseOf(sentence, ctx);
  if (one?.what) return [one];
  const cuts = [...sentence.matchAll(/\s*,\s*(?:and\s+)?(?!\d{3}\b)|\s+and\s+/gi)];
  for (const cut of cuts) {
    const head = clauseOf(sentence.slice(0, cut.index), ctx);
    if (!head?.what && !head?.who) continue;
    const tail = clausesIn(sentence.slice((cut.index ?? 0) + cut[0].length), ctx);
    // "The 90, that is cash": cards named first, then what they are.
    if (tail && (head.what || head.plain || tail[0]?.who?.[0]?.by === "before")) return [head, ...tail];
  }
  return one?.who ? [one] : null;
}

/** Clauses to statements: who a clause without one means, and what an exception leaves out. */
function joined(list: readonly (Clause & { readonly except: boolean })[]): readonly Told[] | null {
  const out: Told[] = [];
  let who: readonly Who[] | null = null;
  for (const c of list) {
    const before = out[out.length - 1];
    if (c.except && c.who && !c.what) {
      if (!before) return null;
      out[out.length - 1] = { ...before, except: [...before.except, ...c.who] };
      continue;
    }
    // "Except the 150, that is cash": the one left out is the one spoken of next.
    const named: readonly Who[] = c.who && !(c.who[0]?.by === "before" && who) ? c.who : (before && before.except.length > 0 ? before.except : (who ?? c.who ?? [{ by: "before" }]));
    who = named;
    if (!c.what) {
      // "All Wallet B, the 150 too": the same is said of it.
      if (c.who && before) out[out.length - 1] = { ...before, who: [...before.who, ...c.who] };
      continue;
    }
    out.push({ who: named, what: c.what, except: [] });
    if (c.except && before) out[out.length - 2] = { ...before, except: [...before.except, ...named] };
  }
  return out.length > 0 ? out : null;
}

/** An answer that is only an account: "Wallet B", "its wallet b", "from cash". */
export function accountAnswered(text: string, ctx: TellContext): string | null {
  const clause = text.length > 60 || /[?#\d]/.test(text) ? null : clauseOf(text, ctx);
  const only = clause?.what?.length === 1 && (!clause.who || clause.who.every((w) => w.by === "before" || w.by === "all")) ? clause.what[0] : undefined;
  return only?.is === "wallet" ? only.name : null;
}

/** Whether words said over several entries say they came from an account: "from cash", "using Wallet B". Never "cash back". */
export function saysPaidFrom(text: string, account: string): boolean {
  const pattern = accountPattern([account]);
  return pattern !== "" && new RegExp(String.raw`\b(?:from|using|used|use|with|via|thru|through|in|on|paid|sa|gamit)\s+(?:the\s+|my\s+|ang\s+)?${pattern}(?![a-z0-9])(?!\s*-?\s*back)`, "i").test(text);
}

const EXCEPT = /\b(?:except|excluding|aside\s+from|other\s+than|besides)\b/i;

/**
 * A reply that is only about the cards on screen, read whole, or null.
 * "Thats all Wallet B. But the 150 that i already added is cash", "all cash
 * except the first", "the food and the gas are Wallet B".
 */
export function tellsCards(message: string, ctx: TellContext): readonly Told[] | null {
  const said = message.trim();
  if (!said || said.length > 240 || /[?#]/.test(said) || said.startsWith("//")) return null;
  const parts = said.split(STRONG);
  const list: (Clause & { except: boolean })[] = [];
  let except = false;
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i] ?? "";
    if (i % 2 === 1) {
      except = EXCEPT.test(part) || (/\bbut\b/i.test(part) && /^\s*not\s+(?:the|this|that)\b/i.test(parts[i + 1] ?? ""));
      continue;
    }
    if (!trim(plain(part))) continue;
    const clauses = clausesIn(except ? part.replace(/^\s*not\s+/i, "") : part, ctx);
    if (!clauses) return null;
    clauses.forEach((c, n) => list.push({ ...c, except: except && n === 0 }));
    except = false;
  }
  const told = joined(list);
  // Something has to say which cards: "Wallet B" alone is an answer, and "it is Wallet B" is about the newest, both read elsewhere.
  return told && told.some((t) => t.who.some((w) => w.by !== "before")) ? told : null;
}

/**
 * The statements inside a message of entries, and the message without them.
 * "This" is the entry said just before it. Null when there are none, or when
 * nothing but statements is there.
 */
export function liftTold(message: string, ctx: TellContext): { readonly rest: string; readonly told: readonly Told[] } | null {
  if (message.length > 1500 || message.trim().startsWith("//")) return null;
  // "Got my salary 15000, 5000 to savings, rest in Wallet B": where each part of it went, never said of the entries before it.
  if (saidApart(message, (w) => walletIn(w, ctx.accounts)) !== message) return null;
  const kept: string[] = [];
  const told: Told[] = [];
  const take = (piece: string): boolean => {
    if (/\?\s*$/.test(piece) || !trim(plain(piece))) return false;
    const clauses = clausesIn(piece, ctx);
    if (!clauses || !clauses.every((c) => c.what || c.plain) || !clauses.some((c) => c.plain && c.what)) return false;
    const read = joined(clauses.map((c) => ({ ...c, except: false })));
    if (!read) return false;
    const before = kept[kept.length - 1];
    for (const t of read) {
      const who = t.who.map((w): Who => (w.by === "before" ? (before ? { by: "said", text: before } : { by: "all" }) : w));
      told.push({ ...t, who });
    }
    return true;
  };
  for (const sentence of message.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean)) {
    if (take(sentence)) continue;
    // The end of a sentence that began as an entry: "1000 on diesel, this is Pets not gas".
    const cuts = [...sentence.matchAll(/\s*,\s*(?:(?:and|but)\s+)?(?!\d{3}\b)|\s+(?:but|and|then|pero)\s+/gi)];
    let done = false;
    for (const cut of cuts) {
      const head = sentence.slice(0, cut.index);
      const tail = sentence.slice((cut.index ?? 0) + cut[0].length);
      if (!/\d/.test(head)) continue;
      kept.push(head.trim());
      if (take(tail)) {
        done = true;
        break;
      }
      kept.pop();
    }
    if (!done) kept.push(sentence);
  }
  if (told.length === 0 || kept.length === 0) return null;
  const rest = kept.map((k) => (/[.!?]$/.test(k) ? k : `${k}.`)).join(" ");
  return { rest: /[.!?]$/.test(message.trim()) ? rest : rest.replace(/\.$/, ""), told };
}

const stem = (w: string): string => w.toLowerCase().replace(/(?:ing|es|s)$/, "");

/** Whether a card is one of those meant. `at` is its place among the cards, `of` how many there are. */
export function isMeant(who: Who, card: CardSeen, at: number, of: number): boolean {
  switch (who.by) {
    case "all":
      return !card.added;
    case "rest":
      return !card.added;
    case "place": {
      if (card.added) return false;
      const n = who.end ? of - at : at + 1;
      return n >= who.from && n <= who.to;
    }
    case "amount":
      return card.amount === who.amount && (!who.added || card.added);
    case "words": {
      if (who.added && !card.added) return false;
      const theirs = card.words.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map(stem);
      return who.words.every((w) => (/^\d+$/.test(w) ? card.amount === Number(w) || theirs.includes(w) : theirs.includes(stem(w))));
    }
    case "said": {
      const figures = [...who.text.matchAll(/\d[\d,]*(?:\.\d{1,2})?k?/gi)].map((m) => readMoney(m[0])).filter((v): v is number => v !== null);
      return !card.added && card.amount !== null && figures[figures.length - 1] === card.amount;
    }
    case "before":
      return false;
  }
}

/**
 * What is said of each card: the general first ("all"), then the rest, then
 * the ones pointed at, a later word over an earlier one. Null when something
 * is said of a card that is not there: then it was not about these cards.
 */
export function saidOfEach(told: readonly Told[], cards: readonly CardSeen[]): readonly (readonly What[])[] | null {
  const open = cards.map((c, i) => ({ c, i })).filter((x) => !x.c.added);
  const placeOf = new Map(open.map((x, n) => [x.i, n]));
  const ofWho = (who: Who): number[] => cards.flatMap((c, i) => (isMeant(who, c, placeOf.get(i) ?? -1, open.length) ? [i] : []));
  // "The 150 I already added", with none saved here: the card for it, still open because the ledger has one like it.
  const meant = (who: Who): number[] => {
    const hit = ofWho(who);
    return hit.length === 0 && (who.by === "amount" || who.by === "words") && who.added ? ofWho({ ...who, added: false }) : hit;
  };
  const values: Map<What["is"], What>[] = cards.map(() => new Map());
  const pointed = new Set<number>();
  for (const t of told) for (const w of t.who) if (w.by !== "all" && w.by !== "rest") for (const i of meant(w)) pointed.add(i);
  const rank = (w: Who): number => (w.by === "all" ? 0 : w.by === "rest" ? 1 : 2);
  const steps = told.flatMap((t) => t.who.map((who) => ({ who, t }))).sort((a, b) => rank(a.who) - rank(b.who));
  for (const { who, t } of steps) {
    const out = new Set(t.except.flatMap(meant));
    if (t.except.some((w) => meant(w).length === 0)) return null;
    // An open card before a saved one of the same amount: what is said of "the 150" is about the one still to add, unless it says added.
    let hit = meant(who).filter((i) => !out.has(i) && !(who.by === "rest" && pointed.has(i)));
    if ((who.by === "amount" || who.by === "words") && !who.added && hit.some((i) => !cards[i]?.added)) hit = hit.filter((i) => !cards[i]?.added);
    if (hit.length === 0 && who.by !== "rest") return null;
    for (const i of hit) for (const w of t.what) values[i]?.set(w.is, w);
  }
  return values.map((m) => [...m.values()]);
}

/** The account and the day an entry's own words name, which stand over what is said of all of them. */
export const namesOwn = (line: string, ctx: TellContext): { readonly wallet: boolean; readonly day: boolean } => ({ wallet: accountIn(line, ctx) !== null, day: dayIn(plain(line), ctx) !== null });

/**
 * What one card is told, as it is being made: cards the words do not reach
 * are left as they are, and so is what the entry's own words name.
 */
export function toldOfOne(told: readonly Told[], card: CardSeen, at: number, of: number, own: { readonly wallet: boolean; readonly day: boolean } = { wallet: false, day: false }): readonly What[] {
  const values = new Map<What["is"], What>();
  const pointed = told.some((t) => t.who.some((w) => w.by !== "all" && w.by !== "rest" && isMeant(w, card, at, of)));
  const rank = (w: Who): number => (w.by === "all" ? 0 : w.by === "rest" ? 1 : 2);
  for (const { who, t } of told.flatMap((x) => x.who.map((who) => ({ who, t: x }))).sort((a, b) => rank(a.who) - rank(b.who))) {
    if (!isMeant(who, card, at, of) || (who.by === "rest" && pointed) || t.except.some((w) => isMeant(w, card, at, of))) continue;
    for (const w of t.what) {
      if (rank(who) < 2 && ((w.is === "wallet" && own.wallet) || (w.is === "day" && own.day))) continue;
      values.set(w.is, w);
    }
  }
  return [...values.values()];
}

/** The change in words, for the line on the card. */
export const whatWords = (w: What): string => (w.is === "wallet" ? w.name : w.is === "day" ? formatMedium(w.date) : w.name);

/**
 * A card with what was said of it. The rules for each kind of entry are the
 * card's own (`amend`): money in goes into the account, spending comes from it.
 */
export function tellDraft(draft: Draft, what: readonly What[], reference: ReferenceLists, asOf: IsoDate): { readonly draft: Draft; readonly said: readonly What[] } {
  let now = draft;
  const said: What[] = [];
  // The kind first: it can change which accounts and days are asked for.
  for (const w of [...what].sort((a, b) => Number(b.is === "kind") - Number(a.is === "kind"))) {
    if (w.is === "day") {
      if (now.date !== w.date) {
        const { coversTo: _covers, ...rest } = now;
        now = { ...rest, date: w.date };
      }
      said.push(w);
      continue;
    }
    const change = amend(now, w.is === "wallet" ? `from ${w.name}` : `change it to ${w.name}`, reference, asOf);
    if (!change) continue;
    const { draft: next } = change;
    // An account or a kind is all that changes: never the words that say what it was.
    now = { ...next, description: draft.description, amount: draft.amount, fee: draft.fee };
    said.push(w);
  }
  return { draft: now, said };
}

const reasonOf: Readonly<Record<What["is"], RegExp>> = {
  wallet: /^(?:Paid|Received|Put|Came|Sent)\s+(?:from|into|in)\b|^(?:From|Into)\s/,
  day: /^Dated\s/,
  kind: /^(?:Booked|Filed)\s+(?:as|under)\s/,
};

/** The reasons on a card, with what was said in place of what was guessed. */
export function reasonsAsTold(because: readonly string[], said: readonly What[]): string[] {
  const left = because.filter((b) => !said.some((w) => reasonOf[w.is].test(b)));
  return [...left, ...said.map((w) => (w.is === "kind" ? `Booked as ${w.name}, as you said.` : w.is === "day" ? `Dated ${formatMedium(w.date)}, as you said.` : `${w.name}, as you said.`))];
}
