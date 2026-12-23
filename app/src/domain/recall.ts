/**
 * Finding a row you are talking about, to bin it or to bring it back.
 *
 * ── What this is for ──────────────────────────────────────────────────────
 *
 * "delete the data I created yesterday about the groceries" is a perfectly
 * clear instruction to a person and was previously answered with a summary of
 * the month. It names a day and a thing, which is how anyone refers to an
 * entry they wrote, and both are in the ledger.
 *
 * ── Why it finds rather than deletes ──────────────────────────────────────
 *
 * It returns candidates, ranked, and nothing else. The caller shows them and
 * the owner presses a button. A sentence that matches three rows must never
 * pick one, and a sentence that matches one row must still be looked at:
 * deleting the wrong entry is a silent loss, and the whole point of a soft
 * delete is that a mistake is recoverable rather than that mistakes are fine.
 *
 * ── Why the bin is searched the same way ──────────────────────────────────
 *
 * "bring back the groceries I deleted" is the same sentence with the opposite
 * verb, and the same search answers it.
 */

import { dayFromWords, withoutDayWords } from "./dayWords";
import { lastCount, saysNewest } from "./ledgerList";
import type { IsoDate, Transaction } from "./types";

export type RecallAction = "bin" | "restore";

export interface Recall {
  readonly action: RecallAction;
  /** The words left once the instruction is taken out, for matching on. */
  readonly phrase: string;
}

/**
 * "that last transaction is a mistake", "the input earlier is wrong".
 *
 * Neither names a field or a figure, so neither is a correction to apply:
 * they point at the newest entry and say it is wrong. The caller shows the
 * newest entries with a way to correct or bin each one.
 */
export function saysLatestIsWrong(text: string): boolean {
  const t = text.replace(/\bthe(input|entry|transaction|record|data)\b/gi, "the $1");
  if (/\d/.test(t) || t.trim().split(/\s+/).length > 12) return false;
  return (
    /\b(wrong|mistake|mistaken|incorrect|error|erroneous|mali|maling)\b/i.test(t) &&
    /\b(last|latest|earlier|previous|recent|just now|input|entry|transaction|record|one i (?:added|entered|made|saved))\b/i.test(t)
  );
}

/** Getting rid of one. */
const BIN =
  /\b(delete|remove|erase|bin|cancel|undo|scrap|discard|take out|get rid of|burahin|tanggalin|alisin|idelete|i-delete)\b/i;

/**
 * Bringing one back.
 *
 * "put it back" and "bring that back" too, said right after a delete in the
 * chat (16 November 2026 robot): only "put back" with nothing between was
 * read, so "put it back" found nothing in the Bin. Only a word that points
 * back goes between, never a figure: "put 500 back in maya" is an entry.
 */
const RESTORE =
  /\b(restore|bring back|undelete|recover|put back|unbin|retrieve)\b|\b(?:put|bring|get)\s+(?:it|that|this|them|those|these|(?:the|that|this)\s+(?:entry|row|record|one|last one|deleted one))\s+back\b/i;

/**
 * "Oops wrong delete, bring the salary back": named between the two words,
 * where only a pronoun was read, so what was asked back was offered to the
 * bin instead (22 December 2026 sweep). Money, and anything put back "in" or
 * "to" somewhere, is an entry or a change and not a restore.
 */
const RESTORE_NAMED =
  /\b(?:bring|put)\s+(?:my|the|that|this|those|these)\s+(?![^.?!,]{0,40}\b(?:money|cash|change|pera|refund|loan|deposit|balances?|savings|wallet)\b)[^\d.?!,]{2,40}?\s+back\b(?!\s+(?:in|into|to|on|at|for)\b)|\b(?:get|give|want|need|have)\b[^\d.?!,]{0,40}?\b(?:entry|entries|records?|transactions?|rows?)\s+back\b/i;

/** "Oops", "wait", said before the asking: it names nothing. */
const LEAD = /^\s*(?:(?:oops|whoops|oh\s+no|hala|naku|wait|sorry|shoot|damn|hey|ay)[\s,.!]+)+/i;

/**
 * Words that describe the instruction rather than the row.
 *
 * Stripped before matching, so "delete the entry I created yesterday about
 * the groceries" is matched on "yesterday groceries" and not on "entry",
 * which every row would answer to.
 */
const INSTRUCTION =
  /\b(burahin|tanggalin|alisin|idelete|yung|iyong|ang|mga|ko|mo|po|delete|deleted|deleting|remove|removed|erase|erased|bin|binned|cancel|cancelled|undo|scrap|discard|discarded|restore|restored|bring|back|undelete|recover|recovered|put|get|unbin|retrieve|the|a|an|my|me|i|data|entry|entries|row|rows|record|records|transaction|transactions|that|this|about|for|from|with|of|created|made|added|wrote|logged|please|can|you|it|one|last|paid|pay|spent|spend|bought|buy|sent|send|gave|give|used|use|did|was|were|is|are|on|at|in|to)\b/gi;

/**
 * The app's own vocabulary, which describes no particular row.
 *
 * "delete my latest spending thats wrong" came back with five rows from
 * August, every one of them matched on the word "spending". Every spending
 * row in the ledger answers to that word, so it separates nothing: it is the
 * name of a flow, like Paid is the name of a status and Gcash is the name of
 * a wallet, and none of those say which entry was meant.
 *
 * `capture.ts` already refuses these as item names for the same reason. A
 * search is the other half of the same idea.
 *
 * The name of a field says what to change, not which row: "Change the
 * title" (28 September 2026) found rows by the word "title".
 */
const OUR_OWN_WORDS =
  /\b(spending|spend|revenue|income|transfer|transfers|debt|opening|paid|done|received|transferred|withdrawn|wrong|mistake|error|wallet|wallets|account|accounts|amount|total|item|items|category|categories|title|description|desc|label)\b/gi;

/**
 * Day words, once the day has been read out of them.
 *
 * "yesterday" is not a description of a row, it is the date, and `dayIn` has
 * already turned it into one. Left in the word list it matches nothing and
 * dilutes nothing, but it can appear in the "what matched" line, which then
 * claims a row matched on a word the row does not contain.
 */
const DAY_WORDS = /\b(yesterday|today|tonight|morning|afternoon|evening|day|days|ago)\b/gi;

/** Taking something out of a sum or a figure, said as arithmetic: never a row to delete or restore. */
export function talksArithmetic(text: string): boolean {
  return /\b(?:equation|calculation|computation|compute|formula|the\s+math|(?:in|from|out\s+of)\s+the\s+(?:total|sum|count|figure|income|revenue)|only\s+(?:the\s+)?(?:real|true|actual)\s+(?:revenue|income|money)|(?:without|minus|less|excluding|remove[ds]?|removing|take\s+out)\s+(?:the\s+)?(?:debt|borrow\w*|loans?|credit)\b[^.]{0,30}\b(?:total|income|revenue|how\s+much))\b/i.test(text);
}

const PART_OF_IT = /\b(?:remove|delete|take\s+(?:off|out|away)|clear|erase|drop|discard)\s+(?:the\s+|its\s+|that\s+|this\s+)?(?:(?:transaction|transfer|withdrawal|service|bank)\s+)?(?:fees?|descriptions?|desc|notes?|comments?)\s*(?:$|[.!?]|\b(?:of|on|from|for|in|to|with|please|pls)\b)/i;

export function detectRecall(text: string): Recall | null {
  const trimmed = text.trim().replace(LEAD, "");
  if (!trimmed) return null;

  // Restore first: "undelete" contains "delete".
  const action: RecallAction | null = RESTORE.test(trimmed) || RESTORE_NAMED.test(trimmed)
    ? "restore"
    : BIN.test(trimmed)
      ? "bin"
      : null;
  if (!action) return null;

  /*
   * Taking something out of a sum is arithmetic, not a row to delete:
   * "Like remove debt in the equation only real revenue" was answered "No
   * entry matches that" (owner, 19 November 2026).
   */
  if (talksArithmetic(trimmed)) return null;
  // "Remove the fee of #0940", "delete the note on it": a part of an entry, never the entry. It offered the whole one to the bin (23 December 2026 sweep).
  if (action === "bin" && PART_OF_IT.test(trimmed)) return null;
  // A span ("this month", "in july") is kept whole: its words are instruction words, and "all food month" lost the window (`spanIn`).
  // Binning only: for a restore, "last week" more often means when it was deleted than the entry's own date.
  const span = action === "restore" ? null : /\b(?:this|last|previous)\s+(?:month|week)\b|\b(?:in|during|for|of)\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?(?:\s+20\d{2})?\b(?!\s*\d)/i.exec(trimmed);
  const phrase = `${(span ? trimmed.replace(span[0], " ") : trimmed).replace(INSTRUCTION, " ")} ${span?.[0] ?? ""}`.replace(/\s+/g, " ").trim();
  return { action, phrase };
}

const shift = (asOf: IsoDate, days: number): IsoDate => {
  const at = new Date(`${asOf}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
};

/**
 * A day named in the phrase, and the phrase with that day taken out.
 *
 * The rest matters as much as the day. "2026-08-20" is a date, and the digits
 * in it are not an amount: leaving them in the phrase had `amountIn` read
 * PHP 2,026.00 out of the year, which then filtered away the very row the
 * date was naming. Whatever is consumed here cannot be read as anything else.
 */
function dayIn(phrase: string, asOf: IsoDate): { day: IsoDate | null; rest: string } {
  const iso = /\b20\d{2}-\d{2}-\d{2}\b/.exec(phrase);
  if (iso?.[0]) return { day: iso[0], rest: phrase.replace(iso[0], " ") };

  const slashed = /\b(\d{1,2})\/(\d{1,2})\/(20\d{2})\b/.exec(phrase);
  if (slashed) {
    const [, m, d, y] = slashed;
    return {
      day: `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
      rest: phrase.replace(slashed[0], " "),
    };
  }

  if (/\bday before yesterday\b/i.test(phrase)) return { day: shift(asOf, -2), rest: phrase };
  if (/\byesterday\b/i.test(phrase)) return { day: shift(asOf, -1), rest: phrase };
  if (/\btoday\b/i.test(phrase)) return { day: asOf, rest: phrase };
  /*
   * "The transport on aug 4", "last monday's food", "3 days ago": the day was
   * left in as a word and a figure, and "4" or "monday" matched no entry
   * (22 December 2026 sweep).
   */
  const named = /\b(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(20\d{2}))?\b/i.exec(phrase);
  if (named?.[1] && named[2] && Number(named[2]) >= 1 && Number(named[2]) <= 31) {
    const m = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(named[1].slice(0, 3).toLowerCase()) + 1;
    const on = (y: number): IsoDate => `${y}-${String(m).padStart(2, "0")}-${(named[2] ?? "").padStart(2, "0")}`;
    const y = named[3] ? Number(named[3]) : Number(asOf.slice(0, 4));
    // A day not yet reached this year is last year's.
    return { day: !named[3] && on(y) > asOf ? on(y - 1) : on(y), rest: phrase.replace(named[0], " ") };
  }
  const worded = dayFromWords(phrase, asOf);
  if (worded) return { day: worded, rest: withoutDayWords(phrase).replace(/\b(?:last\s+week\s+|last\s+|this\s+|on\s+)?(?:sun|mon|tues|wednes|thurs|fri|satur)day(?:'?s)?\b/gi, " ") };
  return { day: null, rest: phrase };
}

/** A figure in the phrase, two digits or more so a stray "2" is not one. */
function amountIn(phrase: string): number | null {
  const match = /(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+\.\d{1,2}|\d{2,})/i.exec(phrase);
  if (!match?.[1]) return null;
  const pesos = Number(match[1].replace(/,/g, ""));
  return Number.isFinite(pesos) ? Math.round(pesos * 100) : null;
}

/**
 * A record number: "#441", "entry 3818", "record no. 3818", "edit entry -
 * 3818", or a number standing alone. Only "#441" was read, so "edit entry -
 * 3818" was answered "No entry matches that", twice (7 October 2026). A
 * figure in a sentence about a row ("the 500 food") stays an amount.
 */
const RECORD_NUMBER = /#\s*(\d{1,5})\b|\b(?:entry|record|rec|row|number|no\.?|num)\s*(?:no\.?|number|#)?\s*[-:#]?\s*(\d{1,5})\b|^\s*[-:#]?\s*(\d{3,5})\s*$/i;

function numberMatch(phrase: string): { number: number; text: string; bare: boolean } | null {
  const m = RECORD_NUMBER.exec(phrase);
  const digits = m?.[1] ?? m?.[2] ?? m?.[3];
  return m && digits ? { number: Number(digits), text: m[0], bare: m[3] !== undefined } : null;
}


/**
 * A whole set named at once, rather than one row described.
 *
 * ── Why this is separate from `findRows` ──────────────────────────────────
 *
 * "delete all data entered by ai in financial dataabse" was asked three times
 * in three minutes and did nothing each time. `findRows` strips instruction
 * words and then matches on what is left, keeping only words longer than two
 * letters, so the phrase came down to "entered financial dataabse" and "ai",
 * the only word that mattered, was dropped for being two characters long.
 *
 * The deeper problem is that it is not a description of a row. Every rule in
 * `findRows` asks "which one did you mean", and the answer here is "all of
 * them, and you already know which because you wrote it on each one". Rows
 * carry `entrySource`, which is exactly this question answered at write time.
 *
 * So a sweep is its own thing: a named set, returned whole and uncapped,
 * because five of forty is not a useful answer to "delete all of them".
 */
export interface Sweep {
  readonly what: "ai";
  /** How to say it back, so the confirmation names the set and not a count. */
  readonly label: string;
}

/**
 * Naming the assistant's own entries.
 *
 * Both halves are required. "delete the ai suggestion" is about the card on
 * screen and must not sweep the ledger, so a quantifier has to be present:
 * nothing here fires without "all", "every" or "everything".
 */
const EVERYTHING = /\b(all|every|everything|entire|whole)\b/i;
const BY_THE_AI =
  /\b(ai|a\.i\.|assistant|bot|chatbot|robot|chat)\b/i;

/** A set the phrase names, or null when it names none. */
export function detectSweep(phrase: string): Sweep | null {
  if (!EVERYTHING.test(phrase) || !BY_THE_AI.test(phrase)) return null;
  return { what: "ai", label: "entered by the assistant" };
}

/**
 * Every row in the set. Not capped, and not scored.
 *
 * `entrySource` is written at the moment a row is saved and says which of the
 * two put it there, so this is a fact being read back rather than a guess
 * being made. Rows saved before the assistant existed have no `entrySource`
 * and are correctly left alone: absent is not "ai".
 */
export function sweepRows(
  sweep: Sweep,
  rows: readonly Transaction[],
): Transaction[] {
  if (sweep.what !== "ai") return [];
  return rows.filter((row) => row.entrySource === "ai");
}

/**
 * "discard all": throwing away every card on screen at once.
 *
 * Read a screenshot of a statement, got eleven cards back, and wanted none of
 * them. Typing "discard all" did nothing, so they were rejected one at a
 * time: eleven clicks in thirty seconds, at 09:31:27 through 09:31:48.
 *
 * This is not `detectSweep`. That names rows already in the ledger; this
 * names cards that have not been added to anything, so it is the cheapest,
 * most reversible action in the app. There is nothing to confirm: the cards
 * were never money.
 */
/**
 * Whether a message is the button that clears the chat, said in words:
 * "clear the chat", "delete this conversation", "new chat". The whole message
 * has to be that, so "clear Ana's 50 in the chat" and "delete the message
 * about food" are not.
 */
export function wantsChatCleared(text: string): boolean {
  const said = text.trim().replace(/\s+/g, " ");
  return (
    /^(?:(?:please|pls|can you|could you|can u|ok|okay) )*(?:clear|reset|empty|wipe|erase|delete|remove|clean)(?: up)? (?:(?:all|of|the|this|our|my|whole|entire|old) )*(?:chat|chats|conversation|convo|messages|chat (?:history|box|area|screen|view|messages))(?: (?:please|pls|now))?[.!?]*$/i.test(said) ||
    /^(?:(?:please|pls|can we|can you|let'?s|ok|okay) )*(?:start |open |begin |have )?(?:a )?(?:new|fresh|another) (?:chat|conversation|convo)(?: (?:please|pls|now))?[.!?]*$/i.test(said)
  );
}

/**
 * "discard", meaning the card in front of you.
 *
 * ── The dangerous one ─────────────────────────────────────────────────────
 *
 * The owner wrote this in their own notes while testing:
 *
 *   "now I said the word discard then it show data from database and it
 *    moved to bin. this is..."
 *
 * `discard` is in the BIN list, so a bare "discard" was read as an
 * instruction to find rows in the ledger and offer them for binning. They
 * meant the card on screen. One is throwing away a guess; the other is
 * moving real money records out of the ledger, and they were the same word.
 *
 * They asked four times across two sessions, in four different ways, and
 * every one of them either did nothing or went to the ledger:
 *
 *   "discard it"
 *   "I said discard it mean you should discard it"
 *   "discard"
 *   "//discard"
 *
 * ── What keeps it from firing on a real delete ────────────────────────────
 *
 * A card is a guess that has not become anything, so throwing one away costs
 * a retype. Naming a target means the ledger: a figure, a date, a record, or
 * a possessive like "cancel my google drive". Those all go to the finder.
 *
 * Leading slashes are stripped because the owner writes "//" in front of a
 * note to themselves, and "//discard" is still "discard".
 */
export function wantsDiscardOpen(text: string): boolean {
  const said = text.trim().replace(/^\/+\s*/, "").trim();
  if (!said || said.length > 60) return false;
  if (said.endsWith("?")) return false;

  // A figure, a date or a named thing means a row, not a card.
  if (/\d/.test(said)) return false;
  if (
    /\b(my|the|on|from|dated|about|entry|entries|record|records|row|rows|data|database|dataabse|transaction|transactions|everything|all)\b/i.test(
      said,
    )
  ) {
    return false;
  }

  // "cancel", "cancel this", "cancel it": the card in front of you, never a ledger row.
  return /\b(discard|reject|scrap|nevermind|never mind)\b/i.test(said) || /^(?:please\s+)?(?:cancel|remove|delete|drop)(?:\s+(?:this|it|that|this one|that one|the card))?[.!]*$/i.test(said);
}

export function wantsDiscardAll(text: string): boolean {
  const said = text.trim();
  if (!said || said.length > 40) return false;
  if (!EVERYTHING.test(said)) return false;

  /**
   * Naming a target means you meant those, not the cards on screen.
   *
   * "Delete every entry I made on 2026-08-29" matched: it has "every" and
   * "delete" and it is under forty characters. It is not a request to clear
   * the cards, it is a request to find rows in the ledger, and answering it
   * by throwing away unrelated cards is the wrong action on the wrong things.
   *
   * A discard-all is a bare instruction. The moment it carries a date, a
   * figure, a record number or a name, it is about something specific and
   * belongs to the finder instead.
   */
  if (/\d/.test(said)) return false;
  if (/\b(on|from|dated|about|for|called|named|entry|entries|record|row|rows)\b/i.test(said)) {
    return false;
  }
  /**
   * `throw` bare, not "throw away".
   *
   * "throw them all away" puts two words between the halves, and a phrase
   * match wanted them adjacent. The quantifier and the length cap are what
   * make this safe, not the precision of the verb.
   */
  return /\b(discard|reject|throw|clear|cancel|delete|remove|no|nope|scrap|forget)\b/i.test(said);
}

export interface Candidate {
  readonly row: Transaction;
  /** Higher is a better match. Only for ordering. */
  readonly score: number;
  /** What matched, so the card can say why this one is here. */
  readonly why: readonly string[];
  /** What to do about it, for a row the app's checks flagged (`flaggedRows`). */
  readonly todo?: readonly string[];
  /** Edit alone: the bin is never the answer for what is wrong with it. */
  readonly noBin?: boolean;
}

/** How many to put in front of someone. More than this is not a choice. */
const MOST = 5;

/**
 * Rows that answer to this phrase, best first.
 *
 * Every signal has to come from the phrase: a phrase naming nothing returns
 * nothing, rather than the whole ledger sorted arbitrarily. Being unable to
 * find a row is a fine outcome; offering the wrong one to be deleted is not.
 */
/**
 * Words that name no entry.
 *
 * ── What they cost ────────────────────────────────────────────────────────
 *
 * The owner, 20 September 2026, wrote a polite paragraph: "The food I
 * recorded for today was paid with my Gcash account and not with cash the
 * way it is currently saved". Five rows came back, and the line under them
 * read "Matched on 2026-09-20, the, food, cash, the, the." Three of those
 * five matched on the word "the".
 *
 * The recall path strips them as instruction words, but a correction goes
 * through the same search with the sentence as written, so they are taken
 * out here, where every caller gets it. Only words of three letters or more
 * ever reached the search, which is exactly the length of the worst of them.
 */
const STOPWORDS =
  /\b(?:the|and|but|for|with|that|this|these|those|was|were|are|is|been|being|have|has|had|not|you|your|yours|please|could|would|should|will|can|may|from|into|onto|out|off|than|then|there|here|when|where|which|what|who|whom|because|since|about|around|also|just|only|very|really|actually|currently|rather|way|thing|things|time|one|two|some|any|all|more|most|much|many|such|other|another|same|like|make|made|makes|making|want|wanted|need|needed|think|thought|know|knew|say|said|tell|told|fix|fixed|change|changed|record|recorded|entry|entries|amount|account|instead|now|today|earlier|later|mistake|wrong|right|correct|incorrect)\b/gi;

/**
 * A span a phrase names that is longer than a day: "this month", "last
 * week", "in july". "Delete all food entries this month" listed July's food
 * beside August's, because the span was never read and "month" is not in
 * any row (21 December 2026 sweep). Every row offered must be inside it.
 */
export function spanIn(phrase: string, asOf: IsoDate): { readonly from: IsoDate; readonly to: IsoDate; readonly text: string } | null {
  const day = (d: Date): IsoDate => d.toISOString().slice(0, 10);
  const at = new Date(`${asOf}T00:00:00Z`);
  const month = /\b(this|last|previous)\s+month\b/i.exec(phrase);
  if (month?.[1]) {
    const first = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() - (month[1].toLowerCase() === "this" ? 0 : 1), 1));
    const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0));
    return { from: day(first), to: day(last), text: month[0] };
  }
  const week = /\b(this|last|previous)\s+week\b/i.exec(phrase);
  if (week?.[1]) {
    // Weeks start on Monday, as the week answers count them.
    const monday = new Date(at);
    monday.setUTCDate(at.getUTCDate() - ((at.getUTCDay() + 6) % 7) - (week[1].toLowerCase() === "this" ? 0 : 7));
    const sunday = new Date(monday);
    sunday.setUTCDate(monday.getUTCDate() + 6);
    return { from: day(monday), to: day(sunday), text: week[0] };
  }
  const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const named = /\b(?:in|during|for|of)\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?(?:\s+(20\d{2}))?\b(?!\s*\d)/i.exec(phrase);
  if (named?.[1]) {
    const m = MONTHS.indexOf(named[1].slice(0, 3).toLowerCase());
    let year = named[2] ? Number(named[2]) : at.getUTCFullYear();
    // A month not yet reached this year is last year's.
    if (!named[2] && m > at.getUTCMonth()) year -= 1;
    return { from: day(new Date(Date.UTC(year, m, 1))), to: day(new Date(Date.UTC(year, m + 1, 0))), text: named[0] };
  }
  return null;
}

/**
 * The newest entries a sentence means: "the last one", "the last 3
 * entries", "my last food".
 *
 * One, always the newest of all, was the only answer before 22 December
 * 2026: "delete the last 3 entries" offered one, "delete the last food"
 * offered whatever was newest, and "delete all food entries last month"
 * read "last month" as the last entry. Null when the sentence is not about
 * the newest at all.
 */
export function newestRows(said: string, phrase: string, pool: readonly Transaction[], asOf: IsoDate): Candidate[] | null {
  if (!saysNewest(said)) return null;
  const most = lastCount(said) ?? 1;
  const words = phrase
    .replace(/\b(?:last|latest|newest|recent|most|huling?|two|three|four|five|six|seven|eight|nine|ten|dalawang|tatlong|apat|limang)\b/gi, " ")
    .replace(/\b\d{1,2}\b(?!\s*[,.]\d)/g, lastCount(said) === null ? "$&" : " ")
    .replace(INSTRUCTION, " ");
  // "The last deleted" is by when it was binned; everything else by record number, the order it was saved in.
  const binned = (t: Transaction): string => (t as Transaction & { deletedAt?: string }).deletedAt ?? "";
  const newest = (rows: readonly Transaction[]): Transaction[] => [...rows].sort((a, b) => binned(b).localeCompare(binned(a)) || b.recordNumber - a.recordNumber);
  const matched = findRows(words, pool, asOf, Number.MAX_SAFE_INTEGER);
  if (matched.length > 0) {
    const why = new Map(matched.map((c) => [c.row.id, c.why]));
    return newest(matched.map((c) => c.row)).slice(0, most).map((row) => ({ row, score: 100, why: [`the most recent with ${(why.get(row.id) ?? []).join(", ")}`] }));
  }
  return newest(pool).slice(0, most).map((row) => ({ row, score: 100, why: [most > 1 ? `the ${most} most recent` : "the most recent one"] }));
}

export function findRows(
  phrase: string,
  everything: readonly Transaction[],
  asOf: IsoDate,
  /** How many to return. More than five is for a change meant for every match. */
  most = MOST,
): Candidate[] {
  const span = spanIn(phrase, asOf);
  const rows = span ? everything.filter((r) => r.date >= span.from && r.date <= span.to) : everything;
  const { day, rest } = dayIn(span ? phrase.replace(span.text, " ") : phrase, asOf);
  // A number standing alone is a record number only when a row has it; otherwise it is an amount ("1160").
  const read = numberMatch(rest);
  const said = read && (!read.bare || rows.some((r) => r.recordNumber === read.number)) ? read : null;
  const number = said?.number ?? null;
  // A record number is digits too, and it is not a peso figure either.
  const withoutNumber = said === null ? rest : rest.replace(said.text, " ");
  const amount = amountIn(withoutNumber);

  const words = [
    ...new Set(
      withoutNumber
        .toLowerCase()
        .replace(OUR_OWN_WORDS, " ")
        .replace(DAY_WORDS, " ")
        .replace(STOPWORDS, " ")
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length > 2 && !/^\d+$/.test(w)),
    ),
  ];

  if (!day && amount === null && number === null && words.length === 0) return [];

  /**
   * A word the row actually contains, not a run of letters inside another one.
   *
   * `includes` matched "paid" against the description "paid by the card" and
   * "the" against "the usual", and both of those rows were then offered for
   * binning off the sentence "discard the food I paid yesterday". Boundaries
   * make a word match a word.
   */
  const holds = (haystack: string, word: string): boolean => {
    const at = haystack.indexOf(word);
    if (at < 0) return false;
    const before = at === 0 ? " " : haystack[at - 1] ?? " ";
    const after = haystack[at + word.length] ?? " ";
    return !/[a-z0-9]/.test(before) && !/[a-z0-9]/.test(after);
  };

  const scored: (Candidate & { namesTheThing: boolean })[] = [];

  for (const row of rows) {
    // A record number is unambiguous and answers the question by itself.
    if (number !== null) {
      if (row.recordNumber === number) {
        scored.push({
          row,
          score: 100,
          why: [`record #${String(row.recordNumber).padStart(4, "0")}`],
          namesTheThing: true,
        });
      }
      continue;
    }

    /**
     * ── Everything the phrase names has to agree ────────────────────────
     *
     * This used to add the signals up, so a row that matched on nothing but
     * the date outranked nothing and was still offered. "discard the food I
     * paid yesterday" came back with five rows: two from yesterday that were
     * not food, and two that were months old. Four of the five were wrong,
     * and every one of them had a button on it that moves real money records
     * out of the ledger.
     *
     * A person naming a day and a thing means both, not either. So each
     * signal is now a filter and the score only breaks ties. Finding nothing
     * is a fine outcome and this file already says so: "Being unable to find
     * a row is a fine outcome; offering the wrong one to be deleted is not."
     */
    if (day && row.date !== day) continue;
    if (amount !== null && row.amount !== amount) continue;

    let score = 0;
    const why: string[] = [];

    if (day) {
      score += 10;
      why.push(row.date);
    }

    if (amount !== null) {
      score += 8;
      why.push("the amount");
    }

    const haystack =
      `${row.item} ${row.description} ${row.category} ${row.fromWallet} ${row.toWallet}`.toLowerCase();
    const hits = words.filter((w) => holds(haystack, w));

    /*
     * What it was, as opposed to where it came from.
     *
     * A sentence usually names both: "the food I paid with my Gcash and not
     * with cash". Every row paid from Cash answers to the wallet, so on a
     * busy day the wallet alone returns most of the day. The thing named is
     * the narrower signal and it is the one meant.
     */
    const named = `${row.item} ${row.description}`.toLowerCase();
    const namesTheThing = words.some((w) => holds(named, w));

    // Words were named and none of them is here. Whatever this row is, it is
    // not the one being described.
    if (words.length > 0 && hits.length === 0) continue;

    if (hits.length > 0) {
      score += hits.length * 5;
      why.push(hits.join(", "));
    }

    if (score > 0) scored.push({ row, score: namesTheThing ? score + 6 : score, why, namesTheThing });
  }

  /*
   * When the sentence named a thing and some row carries it, the rows that
   * matched on nothing but a wallet are not candidates. Offering them put
   * five rows under a correction that was about one (20 September 2026), each
   * with a button that changes a saved record.
   */
  const onTheThing = scored.filter((c) => c.namesTheThing);
  const kept = onTheThing.length > 0 ? onTheThing : scored;

  return kept
    .map(({ row, score, why }) => ({ row, score, why }))
    .sort((a, b) => b.score - a.score || b.row.recordNumber - a.row.recordNumber)
    .slice(0, most);
}

/**
 * Entries that match part of what was said, for a request that matched none
 * in full: "delete the 150 food" with a food of PHP 120.00 and a water of
 * PHP 150.00. Named in words only, never on a button: each differs from what
 * was asked, so the owner says which.
 */
export function nearMisses(phrase: string, pool: readonly Transaction[], asOf: IsoDate): Transaction[] {
  const { day, rest } = dayIn(phrase, asOf);
  const amount = numberMatch(rest) ? null : amountIn(rest);
  const words = rest.replace(/[₱\d.,]+/g, " ").trim();
  const newest = (rows: readonly Transaction[]): Transaction[] => [...rows].sort((a, b) => b.date.localeCompare(a.date) || b.recordNumber - a.recordNumber);
  const ofItem = words ? newest(findRows(words, pool, asOf, Number.MAX_SAFE_INTEGER).map((c) => c.row)).slice(0, 2) : [];
  const ofAmount = amount !== null ? newest(pool.filter((t) => t.amount === amount)).slice(0, 2) : [];
  const ofDay = day && ofItem.length === 0 ? newest(pool.filter((t) => t.date === day)).slice(0, 2) : [];
  return [...new Map([...ofItem, ...ofAmount, ...ofDay].map((t) => [t.id, t])).values()].slice(0, 3);
}
