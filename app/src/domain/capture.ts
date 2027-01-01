/**
 * Finishing an entry the assistant only half read.
 *
 * ── Why this exists ───────────────────────────────────────────────────────
 *
 * "I have paid my load today" is a real entry with one detail left out. The
 * first version threw it away and answered "the data does not include a
 * figure for the load payment you made today", which is true, useless, and
 * the opposite of what was wanted. What a person expects is to be asked how
 * much, and for the entry to appear once they say.
 *
 * So a half-read entry becomes a question. One field at a time, most
 * important first, and the answer completes the row.
 *
 * ── Why the answers are read here and not by the model ────────────────────
 *
 * The reply to "how much was it" is "500". Sending that back to a provider to
 * be told it means five hundred pesos costs a round trip, a slice of a rate
 * limit, and a chance of being told something else. Every one of these is a
 * field this app already knows how to parse, so it parses them, instantly and
 * offline, with the same functions the form uses.
 *
 * The model reads pictures and sentences. Filling in one blank is not that.
 */

import { CALLED, COUNTS, readCardFix } from "./cardFix";
import { formatMedium } from "./dates";
import { dayFromWords, dayOfMonth, monthDayIn, withoutDate } from "./dayWords";
import { walletBalance } from "./balances";
import { debtWalletDirection, itemsFor, needs, type Draft, type Flow } from "./entry";
import { figuresIn } from "./money";
import { itemHintIn, kindForHint, weakHintIn } from "./filipino";
import { matchExact, readMoney } from "./proposal";
import type { IsoDate, ReferenceLists, Transaction } from "./types";

/** The blanks worth stopping for, in the order they are worth asking about. */
export type Blank = "amount" | "fromWallet" | "toWallet" | "item";

const ORDER: readonly Blank[] = ["amount", "fromWallet", "toWallet", "item"];

/**
 * What is missing, given the flow.
 *
 * Only what `checkDraft` would refuse to save, plus the item, which it allows
 * empty but which makes a row meaningless in every report. Fee, description
 * and notes are never asked about: they are usually genuinely absent, and an
 * assistant that interrogates you about a fee you did not pay is worse than
 * one that leaves the field blank.
 */
export function blanksIn(
  draft: Draft,
  accounts: readonly string[],
  /**
   * Blanks that are blank on purpose.
   *
   * A transfer to someone else's bank has no destination wallet, and that is
   * the whole meaning of it: CLAUDE.md's transfer rule says a blank
   * destination books the full amount as spending. Asking "which one did it
   * go into" about money that left your accounts is asking an unanswerable
   * question, and the app did exactly that: it offered the five account names
   * and then refused the answer, because the friend's bank is not one of them.
   */
  settled: readonly Blank[] = [],
): Blank[] {
  if (!draft.flow) return [];
  const flow = draft.flow as Flow;

  return ORDER.filter((blank) => {
    if (settled.includes(blank)) return false;
    switch (blank) {
      case "amount":
        return draft.amount === null || draft.amount <= 0;
      case "fromWallet":
        /*
         * A debt movement has a side, and it is the effect that says which.
         *
         * This asked every debt row which wallet it came out of, borrowing
         * included: "I received 2000 from maya credit" was met with "which
         * one did it come out of", and answering it put the wallet on the
         * source side, where rule 3.1 takes the money out of it. A borrowing
         * would have left the wallet 2,000 lower instead of 2,000 higher.
         *
         * A charge and a write off move no wallet at all, so neither side is
         * asked for.
         */
        if (flow === "Debt") {
          return debtWalletDirection(draft.debtEffect) === "out" && !matchExact(draft.fromWallet, accounts);
        }
        return needs(flow, "fromWallet") && !matchExact(draft.fromWallet, accounts);
      case "toWallet":
        /**
         * `sentOut` is an answer, not a blank.
         *
         * Money that left the accounts has no destination wallet, and that is
         * the whole meaning of it. Without this the question was asked, the
         * answer "someone else" was accepted and set the flag, and then the
         * same question was asked again, because nothing here read the flag.
         * The owner could answer correctly and be asked forever.
         */
        if (draft.sentOut === true) return false;
        if (flow === "Debt") {
          return debtWalletDirection(draft.debtEffect) === "in" && !matchExact(draft.toWallet, accounts);
        }
        return flow === "Transfer" && !matchExact(draft.toWallet, accounts);
      case "item":
        return (flow === "Spending" || flow === "Revenue") && !draft.item.trim();
    }
  });
}

/**
 * What an entry was for, in its own words, when no category of theirs is
 * that: "parking 50 cash" was asked "What was it for?", which it had just
 * said (24 December 2026). Only the category is still missing then. Null
 * when the words name nothing.
 */
export function saidWhatFor(words: string, said = ""): string | null {
  const w = words.trim().replace(/\s+/g, " ");
  if (!w || /\d/.test(w) || w.split(" ").length > 6 || w.length > 44) return null;
  return /^(?:(?:some|any|my|the|a)\s+)?(?:something|anything|stuff|things?|items?|it|that|this|one|others?|misc(?:ellaneous)?|cash|money|pesos?|spend(?:ing)?|expenses?|entry|payment|bought|buy|paid|pay)$/i.test(w)
    ? null
    : // "Bought a chair": for a chair, not "for chair".
      `${new RegExp(`\\b((?:an?|the|my|our|some)\\s+)${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w])`, "i").exec(said)?.[1]?.toLowerCase() ?? ""}${w}`;
}

/** The question to put next, or null when nothing is missing. */
export function nextQuestion(
  draft: Draft,
  reference: ReferenceLists,
  settled: readonly Blank[] = [],
  /** What was typed, so a wallet that is not yours, or one named twice, is said (27 October 2026 sweep). */
  said = "",
): { readonly blank: Blank; readonly question: string } | null {
  const accounts = [...reference.wallets, ...reference.savings];
  const blank = blanksIn(draft, accounts, settled)[0];
  if (!blank) return null;

  // Named, so the answer can be one word. A list of your own wallet names is
  // both the question and its own answer key. A transfer's other end is never its own source.
  const list = (
    blank === "toWallet" && draft.flow === "Transfer" && draft.fromWallet
      ? accounts.filter((a) => a !== draft.fromWallet)
      : blank === "fromWallet" && draft.flow === "Transfer" && draft.toWallet
        ? accounts.filter((a) => a !== draft.toWallet)
        : accounts
  ).join(", ");
  const isAccount = (w: string): boolean => accounts.some((a) => a.toLowerCase() === w.toLowerCase() || a.toLowerCase().split(/[^a-z0-9]+/)[0] === w.toLowerCase());
  // "paid 200 from paypal": PayPal is not on the list, and the question said nothing about it.
  const strange = /\b(?:from|using|via|thru|through)\s+(?:my\s+)?([a-z][a-z0-9]{2,})\b/i.exec(said)?.[1];
  const notMine = strange && !isAccount(strange) && !/^(?:the|my|a|an|it|him|her|them|work|home|mama|papa|kuya|ate)$/i.test(strange) ? strange.replace(/^./, (c) => c.toUpperCase()) : "";
  // "transfer 500 from cash to cash": one wallet at both ends moves nothing.
  const twice = draft.flow === "Transfer" && draft.fromWallet && new RegExp(`\\bfrom\\s+${draft.fromWallet.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b[^.?!]*\\bto\\s+${draft.fromWallet.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(said);

  switch (blank) {
    case "amount":
      return { blank, question: "How much was it?" };
    case "fromWallet":
      return {
        blank,
        question: `${notMine ? `${notMine} is not one of your accounts. ` : ""}${list ? `Which one did it come out of? ${list}` : "Which wallet did it come out of?"}${notMine ? `. To keep ${notMine} as its own account, add it in Settings, Accounts first.` : ""}`,
      };
    case "toWallet":
      /**
       * "Someone else" is an answer, and it was not offered.
       *
       * "I sent 130 via instapay from maya" is money leaving the accounts
       * entirely, which this ledger books as a Money Send: the whole amount
       * counts as spending rather than only the fee. The question listed the
       * owner's eight accounts and nothing else, so the true answer was not
       * among the options, and answering it honestly got "that is not one of
       * your wallets".
       *
       * The form has always had this choice. The conversation never did.
       */
      /*
       * Money arriving on a debt movement has landed in one of your own
       * accounts by definition: borrowing and being paid back are not money
       * leaving, so the answer "someone else" is not one of the options.
       */
      if (draft.flow === "Debt") {
        return {
          blank,
          question: list ? `Which one did it land in? ${list}` : "Which wallet did it land in?",
        };
      }
      return {
        blank,
        question: `${twice ? `From ${draft.fromWallet} to ${draft.fromWallet} moves nothing. ` : ""}${list ? `${twice ? "Which" : "And which"} one did it go into? ${list}. Say "someone else" if it left your accounts.` : 'Which wallet did it go into? Say "someone else" if it left your accounts.'}`,
      };
    case "item":
      return { blank, question: "What was it for?" };
  }
}

/**
 * Read a reply into the blank it was asked about.
 *
 * Returns null when the reply does not answer the question, which is the
 * caller's cue to say so rather than to write something wrong into the row.
 * A reply is allowed to be a sentence: "about 500 I think" answers "how much"
 * perfectly well, so the field is looked for inside it rather than required
 * to be the whole of it.
 */
/**
 * A reply that points at the answer instead of giving it.
 *
 * 28 September 2026: a receipt's card asked "What was it for?", the owner
 * answered "Read it", and the card came back with the item "Read it" and an
 * offer to add it as a new spending type. "look at the product name", "you
 * know it", "same as the receipt" are the same kind of reply. What the thing
 * was is then worked out from what the card already says it was.
 */
export const POINTS_ELSEWHERE =
  /^\s*(?:(?:please|pls|just|ok|okay)\s+)?(?:read|look|check|see|scan|refer)\b|\b(?:the\s+)?(?:receipt|picture|photo|screenshot|image|product\s+name)\b|^\s*(?:you\s+know(?:\s+it)?|same|same\s+as\s+(?:before|above|the\s+\w+)|it(?:'s|\s+is)?\s+(?:there|on\s+it)|idk|i\s+don'?t\s+know|ewan|basta)\s*[.!]*\s*$/i;

/**
 * Asking for the last picture to be read again, without attaching it:
 * "Read it", "read the receipt", "look at the product name", "again".
 *
 * 28 September 2026: each of those went to the chat, which said it "cannot
 * read a physical receipt" or described one it had never been given.
 */
/*
 * "Rescan the other one", 6 October 2026, after "Part 1 of 2 of the list
 * could not be read": nothing happened. "rescan", "re-check" and "retry" are
 * reading again, and "the other one", "the rest" and "that part" are what to
 * read.
 */
const READ_AGAIN =
  /\b(?:read|re-?read|look\s+at|check|scan|see)\b[^?]*\b(?:(?:receipt|picture|photo|screenshot|image|statement)s?|pics?|product\s+name|it\s+again|this\s+again|again)\b|^\s*(?:(?:please\s+)?read\s+(?:it|this|that)|again|try\s+again|read\s+again)\s*[.!]*\s*$|^\s*(?:(?:please|pls|can\s+you|could\s+you)\s+)?(?:re-?scan|re-?check|re-?try|re-?read|scan|read)(?:\s+(?:it|this|that|them|those|the\s+(?:other|rest|first|second|last|missing|failed)(?:\s+(?:one|ones|part|parts|half|picture|photo|screenshot|image))?|that\s+part|the\s+part|part\s+\d))?(?:\s+(?:again|please|pls))?\s*[.!]*\s*$/i;

/**
 * Saying one of the pictures was not read: "You didn't read the other one",
 * "you missed the second picture", "hindi mo nabasa yung isa".
 *
 * 29 September 2026: two photos came back as two cards off one of them, and
 * "You didn't read the other one" was answered with where the month's money
 * came from. It is a request to read the picture again, the one that gave
 * nothing.
 */
const ONE_MISSED =
  /\b(?:didn'?t|did\s+not|never|haven'?t|have\s+not|not)\s+(?:read|see|scan|get|catch|check)\b[^?]*\b(?:other|another|second|first|last|one|picture|photo|receipt|screenshot|image|slip)\b|\b(?:missed|skipped|ignored|left\s+out|forgot)\b[^?]*\b(?:other|another|second|first|one|picture|photo|receipt|screenshot|image|slip)\b|\bhindi\s+mo\s+(?:nabasa|binasa|nakita)\b/i;

export const saysOneWasMissed = (note: string): boolean => ONE_MISSED.test(note) && note.trim().split(/\s+/).length <= 14;

/**
 * "Retry the entry", "redo the receipt", "try the picture again": the last
 * pictures, read again. "Retry the entry" was read as a new entry and asked
 * how much it was (owner, 20 November 2026: "it should know when to retry").
 */
const RETRY_IT =
  /^\s*(?:(?:please|pls|can\s+you|could\s+you)\s+)?(?:re-?\s*try|redo|re-?do|try\s+again|read\s+again|scan\s+again|re-?scan|re-?read|re-?check)\s+(?:the|my|that|this|it|last)?\s*(?:entry|entries|receipt|receipts|picture|pictures|photo|photos|image|images|screenshot|screenshots|card|one|last\s+one|upload)(?:\s+again)?(?:\s+(?:please|pls))?\s*[.!]*\s*$|^\s*(?:try|read|scan)\s+(?:the|that|this|my)\s+(?:entry|receipt|picture|photo|image|screenshot|card)\s+again\s*[.!]*\s*$/i;

export const asksToReadAgain = (note: string): boolean =>
  (READ_AGAIN.test(note) || ONE_MISSED.test(note) || RETRY_IT.test(note)) && note.trim().split(/\s+/).length <= 14;

/**
 * "Change the title", with nothing after it: the words come next.
 *
 * 28 September 2026, a receipt's card had been read with the description
 * "Read it" and discarded. "Change the title" was then sent to the finder
 * for saved rows and came back as three entries to correct. It was about
 * the card, and it had not said what the title should be yet, so the
 * answer is a question: what should it say.
 */
const RENAME =
  /^\s*(?:(?:please|pls|can\s+you|could\s+you|kindly)\s+)?(?:change|edit|fix|rename|update|correct|redo)\s+(?:the\s+|its\s+|it'?s\s+|this\s+|that\s+|my\s+)?(?:title|description|desc|name|label|product\s+name|details?)(?:\s+(?:of\s+)?(?:it|this|that|the\s+(?:card|entry|receipt)))?\s*(?:please|pls)?\s*[.!?]*\s*$|^\s*(?:the\s+)?(?:title|description|name|label)\s+(?:is\s+)?(?:wrong|incorrect|not\s+right|mali)\s*[.!]*\s*$|^\s*wrong\s+(?:title|description|name|label)\s*[.!]*\s*$|^\s*(?:please\s+)?rename\s+(?:it|this|that)(?:\s+please)?\s*[.!?]*\s*$/i;

export const asksToRename = (note: string): boolean => RENAME.test(note);

/**
 * A reply naming a field of the entry as the thing to change: "change the
 * date", "edit the amount". An instruction about the card, never the answer
 * to its question: "Change the title" was about to become an item's name.
 */
export const NAMES_A_FIELD =
  /^\s*(?:(?:please|pls|can\s+you|could\s+you)\s+)?(?:change|edit|fix|rename|update|correct|set)\s+(?:the\s+|its\s+|it'?s\s+|this\s+|that\s+)?(?:title|description|desc|name|label|note|details?|date|amount|price|total|wallet|account|fee)\b/i;

/**
 * The words a reply gives for the title, once "what should it say" was
 * asked: "it's Reed diffuser" and "call it Reed diffuser" are both
 * "Reed diffuser".
 */
export function titleFrom(reply: string): string {
  return reply
    .trim()
    .replace(/^(?:(?:it'?s|its|it\s+is|it\s+should\s+be|should\s+be|make\s+it|call\s+it|name\s+it|title:?|description:?|to)\s+)+/i, "")
    .replace(/^["'“”]+|["'“”.!]+$/g, "")
    .trim()
    .slice(0, 160);
}

/**
 * Worded as a correction to the entry already on screen, rather than as a
 * new one: "its 109", "no, it was yesterday", "make it gcash".
 */
export const WORDED_AS_CORRECTION =
  /^\s*(?:no[,.!]?\s+|actually[,]?\s+|wait[,]?\s+|sorry[,]?\s+)*(?:it'?s|its|it\s+(?:is|was)|that'?s|that\s+(?:is|was)|make\s+it|should\s+be|the\s+(?:amount|total|price|date|title|description|name|wallet|fee)\s+(?:is|was|should\s+be))\b/i;

/**
 * A whole new entry, typed while a card is open, rather than a correction to
 * it. 28 September 2026, with a PHP 6.00 card open: "revenue 14 pesos change
 * of the electric bill payment cash" set that card's wallet to Cash and made
 * no card of its own, because a wallet was found in it. A sentence with its
 * own figure that names a kind of entry or something bought is its own row;
 * "make it 300", "gcash" and "300 gcash" still correct the card.
 */
export function startsNewEntry(
  note: string,
  read: {
    readonly worthOffering: boolean;
    readonly draft: { readonly amount: number | null; readonly item: string };
    readonly named?: { readonly flow: boolean } | undefined;
  },
): boolean {
  return (
    read.worthOffering &&
    read.draft.amount !== null &&
    !WORDED_AS_CORRECTION.test(note) &&
    (Boolean(read.named?.flow) || read.draft.item.trim() !== "") &&
    note.trim().split(/\s+/).length >= 3
  );
}

export function applyReply(
  draft: Draft,
  blank: Blank,
  reply: string,
  reference: ReferenceLists,
  /**
   * The ledger, for the answers that are a lookup rather than a figure.
   *
   * "the usual" is a perfectly good answer to "how much was it", and it was
   * met with "I could not find a figure in that". The figure is in the rows:
   * it is whatever this item most often came to.
   */
  transactions: readonly Transaction[] = [],
): Draft | null {
  const text = reply.trim();
  if (!text) return null;

  const accounts = [...reference.wallets, ...reference.savings];

  switch (blank) {
    case "amount": {
      // "999, 199, 239" is three payments, not PHP 999,199,239.00. A list is not one amount.
      if (figuresIn(text).length > 1) return null;
      const amount = /\d\s*k\b/i.test(text) ? firstAmountIn(text) : (readMoney(text) ?? firstAmountIn(text));
      if (amount !== null && amount > 0) return { ...draft, amount };

      // "All of it": what the account it comes out of holds, less its fee.
      if (saysAllOfIt(text)) {
        const all = allOf(draft, transactions);
        return all === null ? null : { ...draft, amount: all };
      }

      // No figure in it. If they said it was the usual one, look it up.
      if (!USUAL_REPLY.test(text)) return null;
      const usual = usualAmountFor(draft, transactions);
      return usual === null ? null : { ...draft, amount: usual };
    }
    case "fromWallet": {
      const wallet = matchExact(text, accounts) || walletInside(text, accounts);
      if (!wallet) return null;
      /*
       * "food cash" to "Which one did it come out of?" (14 December 2026 chat
       * run): the wallet, and the item the entry was also missing. Only the
       * wallet was taken, and the next question asked what it was for.
       */
      const at = text.toLowerCase().indexOf(wallet.toLowerCase());
      const rest = at === -1 ? "" : `${text.slice(0, at)} ${text.slice(at + wallet.length)}`.replace(/\b(?:from|in|using|via|thru|sa|and|paid|it'?s|its)\b/gi, " ").replace(/[^\p{L}\p{N}' -]+/gu, " ").replace(/\s+/g, " ").trim();
      const item = rest && !draft.item.trim() && (draft.flow === "Spending" || draft.flow === "Revenue") && rest.split(" ").length <= 4 ? matchItem(rest, draft.flow, draft.category, reference) : null;
      return { ...draft, fromWallet: wallet, ...(item?.matched && item.item ? { item: item.item } : {}) };
    }
    case "toWallet": {
      /**
       * Out of the accounts entirely, which is a real destination.
       *
       * Checked before the account list, because "someone else" contains no
       * wallet name and would otherwise fall through to "not one of yours".
       * `sentOut` is the flag the ledger reads: a blank destination with it
       * set books the whole amount as spending.
       */
      if (SENT_AWAY.test(text)) return { ...draft, toWallet: "", sentOut: true };
      const wallet = matchExact(text, accounts) || walletInside(text, accounts);
      return wallet ? { ...draft, toWallet: wallet, sentOut: false } : null;
    }
    case "item": {
      /**
       * Typed "outing fun", stored "Fun".
       *
       * The owner's own lists decide the spelling, because a second item that
       * differs only in wording splits every total and every ranking that
       * groups by item. `matchItem` reads those lists, including the note
       * beside each type, which is there to say what counts as it.
       */
      /*
       * "maya and income from my business" answered "What was it for?" and
       * became a new income kind with that whole sentence as its name. It
       * holds two answers: the wallet, which the entry was also missing, and
       * what it was for, which is a description and not a name for a list.
       */
      let next = draft;
      let rest = text;
      const wallet = walletInside(text, accounts);
      if (wallet) {
        const side = draft.flow === "Revenue" ? "toWallet" : draft.flow === "Spending" ? "fromWallet" : null;
        if (side && !draft[side]) next = { ...next, [side]: wallet };
        const at = text.toLowerCase().indexOf(wallet.toLowerCase());
        rest = `${text.slice(0, at)} ${text.slice(at + wallet.length)}`
          .replace(/^[\s,&]*(?:and|in|into|to|from|using|via|thru|sa)?[\s,&]+/i, "")
          .replace(/[\s,&]+(?:and|in|into|to|from|using|via|thru|sa)?[\s,&]*$/i, "")
          .trim();
        if (!rest) return null;
        // "Its cash" (21 October 2026): which wallet, said again, not what it was for. The caller keeps the wallet and asks again.
        if (/^(?:(?:it'?s|it|is|was|that'?s|thats|this|paid|pay|with|using|in|from|my|the|wallet|account|only|lang|po|yung|ang|sa|na)\b[\s,.!]*)+$/i.test(rest)) return null;
      }
      const match = matchItem(rest, draft.flow as Flow, draft.category, reference);
      if (match.matched) return { ...next, item: match.item };
      // "read it", "look at the receipt": pointing at the answer, not giving one. Never an item's name.
      if (POINTS_ELSEWHERE.test(rest)) return { ...next, item: "" };
      // A sentence that names none of their kinds is what it was for, kept as the description; the card offers the kinds.
      if (rest.split(/\s+/).length > 3) {
        return { ...next, item: "", description: next.description.trim() ? next.description : rest };
      }
      return { ...next, item: match.item };
    }
  }
}

/**
 * The one figure in a message that no card has taken yet.
 *
 * "I received 2000 from maya credit and I withdraw 1000 and 18 fee then I
 * spend 900 in treating my friend" made cards for the 2000 and the 1000, and
 * then asked how much the treat was. "add it", "you already know it" and
 * "recall it" were each met with "I could not find a figure in that", four
 * times, when the answer was in the message the question came from. A fee is
 * its own figure and never the missing amount. Only an answer with exactly
 * one figure left is given; two left means the question was a fair one.
 */
export function leftoverFigure(said: string, taken: readonly (number | null | undefined)[]): number | null {
  if (!said.trim()) return null;
  const withoutFees = said
    .replace(/\b\d[\d,]*(?:\.\d{1,2})?\s*(?:pesos?\s*|php\s*)?(?:transaction\s+|service\s+)?fees?\b/gi, " ")
    .replace(/\bfees?\s*(?:of|is|was|na)?\s*(?:₱|php\s*)?\d[\d,]*(?:\.\d{1,2})?/gi, " ")
    .replace(/\b20\d{2}-\d{2}-\d{2}\b/g, " ");
  const used = new Set(taken.filter((v): v is number => typeof v === "number" && v > 0));
  const left = [...new Set(figuresIn(withoutFees))].filter((v) => !used.has(v));
  return left.length === 1 ? (left[0] ?? null) : null;
}

/**
 * The first figure in a sentence.
 *
 * `readMoney` wants the whole string to be an amount. This finds one inside
 * "about 500 I think", which is how people answer.
 */
function firstAmountIn(text: string): number | null {
  // "28k" is PHP 28,000.00: it was read as PHP 28.00 (20 October 2026). Centavos times a thousand, exact.
  const match = /(\d[\d,]*(?:\.\d+)?)(\s*k\b)?/i.exec(text);
  if (!match) return null;
  const base = readMoney(match[1] ?? "");
  return base !== null && match[2] ? base * 1000 : base;
}

/**
 * A wallet named inside a longer reply.
 *
 * Longest first, so "Maya Bank (Personal savings)" is not beaten to the match
 * by "Maya". Word-boundary anchored, so "Cash" does not match "Cashier".
 */
export function walletInside(text: string, accounts: readonly string[]): string {
  const lower = text.toLowerCase();
  const byLength = [...accounts].sort((a, b) => b.length - a.length);

  for (const account of byLength) {
    const name = account.trim().toLowerCase();
    if (!name) continue;
    const at = lower.indexOf(name);
    if (at === -1) continue;
    const before = at === 0 ? " " : lower[at - 1] ?? " ";
    const after = lower[at + name.length] ?? " ";
    if (!/[a-z0-9]/.test(before) && !/[a-z0-9]/.test(after)) return account;
  }
  return "";
}

// ── Changing your mind about a card already on screen ──────────────────────

export interface Amendment {
  readonly draft: Draft;
  /** What changed, for the line that confirms it. */
  readonly what: string;
}

/**
 * Read a correction to a proposal that is already showing.
 *
 * "make it 300" used to be answered with a summary of the month, because it
 * was read as a new question. It is not a question: there is a card on the
 * screen with an amount on it, and that is what "it" means.
 *
 * Deliberately narrow. It amends the four fields a person actually corrects,
 * and returns null for anything else, which sends the message back down the
 * ordinary path. A wrong amendment is worse than no amendment: it changes a
 * figure on a card you are about to approve.
 */
/**
 * A correction aimed at every card, not the one on top.
 *
 * ── The sentences this was written for ────────────────────────────────────
 *
 *   09:04:44  "make this all 2026 and just populate them to the missing
 *              I used maya"
 *   09:31:03  "edit them 2026 and make also I use maya to all"
 *
 * A screenshot of a statement produces one card per line, all from the same
 * account and often all needing the same year. Both sentences say so
 * plainly, and both changed exactly one card: the assistant's record holds a
 * single correction for that whole session, `fromWallet: Cash to Maya`,
 * against eleven cards.
 *
 * The quantifier is the entire signal, and it has to be there. "make it 300"
 * is one card; "make them all 300" is all of them, and reading the first as
 * the second would silently rewrite ten amounts you never looked at.
 */
export function addressesEveryCard(text: string): boolean {
  const said = text.trim();
  /**
   * 60, matching `amend`'s own cap.
   *
   * A longer message can never produce an amendment anyway, so anything
   * above it here would only be a chance to misread an ordinary sentence:
   * "I paid for all of the groceries and then walked home" says "all" and
   * means nothing of the kind.
   */
  if (!said || said.length > 60) return false;
  return /\b(all|them all|to all|for all|every|everything|each|both|them|these|those)\b/i.test(said);
}

/**
 * A sentence saying what an account holds, not what a card should say.
 *
 * 2 October 2026, with a card for ₱102.00 open under a Maya history: "wait
 * my original balance is 176.56" made the card ₱176.56. The owner was
 * saying what Maya really holds, after the cards had taken it to minus
 * ₱29.44. A balance goes to finding the difference (`investigateAsk.ts`).
 */
export function statesBalance(text: string): boolean {
  return /\b(?:balance|bal|natitira|laman)\b/i.test(text) && /\d/.test(text) && !/\b(?:pay|paid|bayad)\b[^.]{0,20}\bbalance\b/i.test(text);
}

/** Words around an item said to a card, which are not the item: "replace it with", "paid in", "it's". */
const AROUND_ITEM =
  /\b(?:replace|change|make|set|put|update|fix|edit|it|its|it'?s|this|that|the|entry|card|with|to|into|as|is|was|instead|and|also|please|pls|paid|from|using|via|in|by|on|item|category|type|kind|one|po|lang)\b/gi;

/**
 * The item a short follow-up names, matched to the owner's own list, or null.
 * The description takes the words when it held nothing of the owner's yet.
 */
function itemTold(text: string, draft: Draft, reference: ReferenceLists): Amendment | null {
  if (draft.flow !== "Spending" && draft.flow !== "Revenue") return null;
  const said = text.replace(AROUND_ITEM, " ").replace(/[^\p{L}\p{N}' -]+/gu, " ").replace(/\s+/g, " ").trim();
  if (!said || said.split(" ").length > 4) return null;
  const match = matchItem(said, draft.flow, draft.category, reference);
  if (!match.matched || !match.item) return null;
  const blank = !draft.description.trim() || /^unspecified\b/i.test(draft.description.trim());
  const description = blank && said.toLowerCase() !== match.item.toLowerCase() ? said : draft.description;
  if (match.item === draft.item && description === draft.description) return null;
  return { draft: { ...draft, item: match.item, description }, what: `Item set to ${match.item}.` };
}

/**
 * The description, after the item changes. "spent 40 food cash" fills the
 * description with "food"; "transport not food" made it Transport and left
 * "food" under it, a row that says two things (14 December 2026 chat run).
 * Only a description that is the old word alone follows the new one: words
 * the owner wrote about the thing stay.
 */
function followsItem(draft: Draft, word: string, wrong?: string): string {
  const now = draft.description.trim().toLowerCase();
  const old = [draft.item, wrong ?? ""].map((w) => w.trim().toLowerCase()).filter(Boolean);
  return now !== "" && old.includes(now) && word.trim() !== "" ? word.trim().slice(0, 500) : draft.description;
}

export function amend(
  draft: Draft,
  text: string,
  reference: ReferenceLists,
  asOf: IsoDate,
): Amendment | null {
  const kindsHere = itemsFor(draft.flow as Flow, draft.category, reference);
  const out =
    readCardFix(draft, text, reference, asOf, (said) => matchExact(said, kindsHere)) ??
    amendEach(draft, text, reference, asOf) ??
    amendAsSaid(draft, text, reference, asOf);
  /*
   * "food" to a card already booked as Food answered "Food instead." as if
   * it had changed something (21 December 2026). Still read as about the
   * card, so it goes nowhere else, but said as it is.
   */
  // "Wrong, it was tea", when tea is no kind, day or account of theirs: what it was for.
  const called = out === null && draft.flow === "Spending" ? CALLED.exec(text)?.[1]?.trim() : "";
  if (called && called.split(/\s+/).length <= 5) return { draft: { ...draft, description: called }, what: `Description set to "${called}".` };
  // Only a line that claims a change; one that says why nothing changed is kept as it is.
  if (out && JSON.stringify(out.draft) === JSON.stringify(draft) && /\binstead\.$|^Dated |^Description: /.test(out.what)) {
    return { draft, what: "The card already says that, so nothing changed." };
  }
  return out;
}

/**
 * "Make it 150 and from Wallet B": two changes in one line. Only the wallet
 * was taken, and the card kept its old amount without a word (22 December
 * 2026 sweep). Every piece must be a change by itself, or the line is read
 * whole as before.
 */
function amendEach(draft: Draft, text: string, reference: ReferenceLists, asOf: IsoDate): Amendment | null {
  if (text.length > 90 || /\?\s*$|\b(?:description|desc|note|call\s+it|name|title|not)\b/i.test(text)) return null;
  const pieces = text.split(/\s*(?:,(?!\d{3}\b)(?!\s*20\d{2}\b)(?:\s*and\b)?|\band\b|&)\s*/i).map((p) => p.trim()).filter(Boolean);
  if (pieces.length < 2 || pieces.length > 4) return null;
  let now = draft;
  const what: string[] = [];
  for (const piece of pieces) {
    // "No" or "please" alone in front of the change says nothing of its own.
    if (/^(?:no|wait|ok(?:ay)?|sorry|oops|actually|please|pls)$/i.test(piece)) continue;
    const step = amendAsSaid(now, piece, reference, asOf);
    if (!step || JSON.stringify(step.draft) === JSON.stringify(now)) return null;
    now = step.draft;
    what.push(step.what);
  }
  return what.length > 1 ? { draft: now, what: what.join(" ") } : null;
}

function amendAsSaid(
  draft: Draft,
  text: string,
  reference: ReferenceLists,
  asOf: IsoDate,
): Amendment | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  // What an account holds is never a card's amount (`statesBalance`).
  if (statesBalance(trimmed)) return null;
  /*
   * A question about what was just done is answered, never applied: "Now are
   * you sure with that? Look 28k all total" turned an open PHP 1.23 interest
   * card into PHP 28.00 (20 October 2026 replay).
   */
  if (/\b(?:why|how come|are you (?:sure|certain)|is (?:that|it|this) (?:right|correct|true)|did you)\b/i.test(trimmed)) return null;
  /*
   * A question of its own is never a change to the card: "how much do I owe
   * maya credit" with a Food card open moved the card to Maya, on the wallet
   * name inside "maya credit" (24 November 2026 what-if run).
   */
  if (/^\s*(?:how\s+(?:much|many|long|often|do|does|did|is|are|can|will)|what(?!\s+about)|when|where|who|which|do\s+i|did\s+i|does|is\s+there|are\s+there|can\s+i|magkano|ilan|kailan|saan)\b/i.test(trimmed)) return null;

  /*
   * "change the description to Buy food" was typed with the card open and
   * nothing happened: the corrections here were dates, wallets, fees, amounts
   * and "x not y", and a description is none of those. Checked first, because
   * what follows "to" can hold a date or a figure ("to lunch on Monday") that
   * belongs to the description, not to the entry.
   */
  const described =
    /^(?:please\s+)?(?:change|set|make|update|put|edit|rename)?\s*(?:the\s+|its\s+|it'?s\s+)?(?:description|desc|note|details?|label|title|product\s+name)\s*(?:to|as|into|:|=|should be|is)\s+(.{1,160})$/i.exec(trimmed) ??
    // "call it Reed diffuser", "rename it to Reed diffuser", "title it ..."
    /^(?:please\s+)?(?:call|name|rename|title|label)\s+(?:it|this|that)\s+(?:to\s+|as\s+)?(.{1,160})$/i.exec(trimmed) ??
    // "note it as bus to school", "describe it as lunch with Ana"
    /^(?:please\s+)?(?:note|describe)\s+(?:it|this|that)\s+(?:down\s+)?(?:as\s+|to\s+be\s+)?(.{1,160})$/i.exec(trimmed);
  if (described?.[1]) {
    const words = described[1].trim().replace(/^["'“”]+|["'“”.]+$/g, "").trim();
    if (words) return { draft: { ...draft, description: words }, what: `Description set to "${words}".` };
  }

  // "change the item to treat": the item, matched to the owner's own list.
  const itemSaid = /^(?:please\s+)?(?:change|set|make|update|put)?\s*(?:the\s+|its\s+)?(?:item|category|type)\s*(?:to|as|into|:|=|should be|is)\s+(.{1,60})$/i.exec(trimmed);
  if (itemSaid?.[1] && (draft.flow === "Spending" || draft.flow === "Revenue")) {
    const said = itemSaid[1].trim();
    const match = matchItem(said, draft.flow, draft.category, reference);
    if (match.matched) return { draft: { ...draft, item: match.item }, what: `Item set to ${match.item}.` };
    // A bill or a subscription by name moves the card to that list.
    const bill = draft.flow === "Spending" ? matchExact(said, reference.bills) : "";
    const sub = draft.flow === "Spending" && !bill ? matchExact(said, reference.subscriptions) : "";
    if (bill || sub) {
      return { draft: { ...draft, item: bill || sub, category: bill ? "Bills" : "Subscriptions" }, what: `Item set to ${bill || sub}, as a ${bill ? "bill" : "subscription"}.` };
    }
    /*
     * Not one of theirs: the card is not given a kind no list has, which
     * saved a row no total or filter finds (3 October 2026, `onList.ts`).
     */
    if (match.item) {
      const kinds = draft.flow === "Revenue" ? "kinds of income" : draft.category === "Bills" ? "bills" : draft.category === "Subscriptions" ? "subscriptions" : "kinds of spending";
      return { draft, what: `"${match.item}" is not one of your ${kinds}, so the item stays as it was. Pick one of yours on the card, or add it in Settings first.` };
    }
  }

  /*
   * "its not subscription", "not a bill": the card is in the wrong group.
   *
   * 26 September 2026, with an online purchase filed as the 2022
   * subscription item "Other online payments":
   *
   *   "All maya and also its not subscription"   (the wallet changed, nothing else)
   *   "Fix the entry its not subscription fix it" (nothing happened at all)
   *
   * The card moves to ordinary spending, and the item is found again among
   * the spending items from what the card already says. Checked before the
   * length cap, and the rest of the sentence is still read, so a wallet
   * named alongside it changes too.
   */
  const notGroup = /\b(?:it'?s\s+|its\s+|is\s+)?not\s+(?:a\s+|an\s+|the\s+|my\s+)?(subscriptions?|subs?|bills?)\b/i.exec(trimmed);
  if (notGroup?.[1] && draft.flow === "Spending") {
    const group = /^bill/i.test(notGroup[1]) ? "Bills" : "Subscriptions";
    if (draft.category === group) {
      const regrouped = spendingInstead(draft, reference);
      const rest = trimmed
        .replace(notGroup[0], " ")
        .replace(/\b(fix|the|entry|it|this|that|and|also|please|pls)\b/gi, " ")
        .replace(/\s+/g, " ")
        .trim();
      const more = rest ? amend(regrouped.draft, rest, reference, asOf) : null;
      return more ? { draft: more.draft, what: `${regrouped.what} ${more.what}` } : regrouped;
    }
  }

  if (trimmed.length > 60) return null;

  const accounts = [...reference.wallets, ...reference.savings];

  /**
   * The date, first.
   *
   * "2026 change the date" holds a four digit number, and reading it as an
   * amount would quietly make the entry PHP 2,026.00. A receipt read as 2022
   * when it was 2026 is a real correction and there was no way to make it:
   * the model answered "I cannot change entries here".
   */
  const date = dateFrom(trimmed, draft.date, asOf);
  if (date) {
    const dated: Amendment = { draft: { ...draft, date }, what: `Dated ${formatMedium(date)}.` };
    // "200 on august 12", "from cash yesterday": the figure or the account said beside the day is a change too, when it is all that is left.
    const left = withoutDate(trimmed)
      .replace(/\b(?:make|set|change|it|its|that|this|to|and|on|dated?|was|is|for|at|the|also|please|pls|no|actually|sorry|wait|should|be)\b|(?<!\d),|,(?!\d)|[.!]+$/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    const figure = /^(?:₱|php\s*)?\d[\d,]*(?:\.\d{1,2})?(?:\s*(?:pesos?|php))?$/i.test(left) && !/^20\d{2}$/.test(left);
    const account = matchExact(left.replace(/^(?:from|with|in|into|using|via)\s+/i, ""), accounts);
    const more = figure || account ? amendAsSaid(dated.draft, left, reference, asOf) : null;
    return more ? { draft: more.draft, what: `${more.what} ${dated.what}` } : dated;
  }

  // A wallet named on its own, or with a correcting phrase around it.
  const wallet = matchExact(trimmed, accounts) || walletInside(trimmed, accounts);
  if (wallet) {
    // "To savings" on a transfer is where it goes, never where it came from (`cardFix.ts` reads the names said in full).
    const goes = draft.flow === "Transfer" && /\b(?:to|into|papunta(?:\s+sa)?|papuntang)\b/i.test(trimmed) && !/\b(?:from|out\s+of|galing|using|via)\b/i.test(trimmed);
    if (goes && wallet !== draft.fromWallet) return { draft: { ...draft, toWallet: wallet, sentOut: false }, what: `To ${wallet} instead.` };
    const moved: Amendment =
      draft.flow === "Revenue"
        ? { draft: { ...draft, toWallet: wallet }, what: `Into ${wallet} instead.` }
        : { draft: { ...draft, fromWallet: wallet }, what: `From ${wallet} instead.` };
    /*
     * "treat food cash" and "replace it with treat food cash", to a card
     * booked as Unknown from Cash (owner, 9 December 2026): only the wallet
     * was read, so the card came back unchanged three times and was thrown
     * away. What the sentence says besides the wallet is read as the item.
     */
    const at = trimmed.toLowerCase().indexOf(wallet.toLowerCase());
    const rest = at === -1 ? "" : `${trimmed.slice(0, at)} ${trimmed.slice(at + wallet.length)}`;
    const item = itemTold(rest, moved.draft, reference);
    return item ? { draft: item.draft, what: `${item.what} ${moved.what}` } : moved;
  }


  /**
   * A fee, before the amount.
   *
   * "15 fee" holds a figure, and without this it would be read as the amount
   * and quietly turn a thousand peso transfer into a fifteen peso one.
   */
  const named = feeNamed(trimmed);
  if (named !== null) {
    return { draft: { ...draft, fee: named }, what: `Fee set to ${plainPesos(named)}.` };
  }

  // "2 of them", "3 pcs" counts things. It made the entry PHP 2.00.
  if (COUNTS.test(trimmed)) return null;

  // A figure, with or without "make it" in front of it.
  const amount = /\d\s*k\b/i.test(trimmed) ? firstAmountIn(trimmed) : (readMoney(trimmed) ?? firstAmountIn(trimmed));
  if (amount !== null && amount > 0 && /\d/.test(trimmed)) {
    return { draft: { ...draft, amount }, what: "Amount changed." };
  }

  /**
   * "new laptop not lkaptop": fixing a typo you can see on the card.
   *
   * Typed at 12:11:30, straight after a card described as "new lkaptop", and
   * nothing happened. It is the most natural correction there is, and the
   * only one where both halves have already been said: what it reads now,
   * and what it should read.
   *
   * Anchored on the wrong half actually being on the card. Without that,
   * "food not gas" on an unrelated entry would rewrite a description that
   * never held either word.
   */
  const instead = /^(.{2,60}?)\s+not\s+(.{2,60})$/i.exec(trimmed);
  if (instead?.[1] && instead[2]) {
    const right = instead[1].trim();
    const wrong = instead[2].trim();
    /*
     * "transport not food" on a Food card: the item, when the wrong half is
     * the card's item and the right half is one of the owner's. It rewrote
     * the description to "transport" and kept Food (14 December 2026 chat run).
     */
    if ((draft.flow === "Spending" || draft.flow === "Revenue") && draft.item.trim()) {
      const wrongItem = matchItem(wrong, draft.flow, draft.category, reference);
      const rightItem = matchItem(right.replace(/^(?:it'?s|its|it\s+is|that'?s)\s+/i, ""), draft.flow, draft.category, reference);
      if (wrongItem.matched && wrongItem.item === draft.item && rightItem.matched && rightItem.item !== draft.item) {
        const word = right.replace(/^(?:it'?s|its|it\s+is|that'?s)\s+/i, "");
        return { draft: { ...draft, item: rightItem.item, description: followsItem(draft, word, wrong) }, what: `${rightItem.item} instead.` };
      }
    }
    if (wrong && draft.description.toLowerCase().includes(wrong.toLowerCase())) {
      /**
       * The right half replaces the whole description, not the wrong word.
       *
       * "new laptop not lkaptop" against "new lkaptop" means the description
       * is "new laptop". Substituting one word for the phrase gives "new new
       * laptop": people restate the whole thing, not the broken part of it.
       */
      const description = right.slice(0, 500);
      return { draft: { ...draft, description }, what: `Description: ${description}` };
    }
  }

  /**
   * A description, said as one.
   *
   * Only when the message asks for it by name. Treating any unrecognised
   * message as a description would put "thanks" and "what about May" into
   * the note field of an entry about to be saved.
   */
  const note = DESCRIBED.exec(trimmed);
  if (note?.[1]?.trim()) {
    const description = note[1].trim().slice(0, 500);
    return { draft: { ...draft, description }, what: `Description: ${description}` };
  }

  // An item the owner already has.
  const known = itemsFor(draft.flow as Flow, draft.category, reference);
  const item = matchExact(trimmed, known);
  if (item) return { draft: { ...draft, item, description: followsItem(draft, trimmed) }, what: `${item} instead.` };

  /*
   * "That's treat", "it's treat not food", "make it treat": the item, said
   * the way anyone corrects one. With a Food card open, "That's treat" went
   * to the model as a question about Treat spending and the card was saved
   * as Food (7 October 2026). Only one of the owner's own items, and "not"
   * only against what the card says now.
   */
  const said = /^(?:no[,.!]?\s+|nope[,.!]?\s+|actually[,.!]?\s+|wait[,.!]?\s+|sorry[,.!]?\s+)?(?:that'?s|thats|that is|it'?s|its|it is|this is|make it|change it to|it should be|should be|dapat|ito ay)\s+(?:a\s+|an\s+|the\s+|for\s+)?(.{2,40}?)(?:\s*,?\s+not\s+(?:a\s+|an\s+|the\s+)?(.{2,40}?))?[.!]?$/i.exec(trimmed) ??
    /^(.{2,40}?)\s*,?\s+not\s+(?:a\s+|an\s+|the\s+)?(.{2,40}?)[.!]?$/i.exec(trimmed) ??
    /^(?:no|nope|actually|wait|sorry|oops)[,.!]?\s+(?:a\s+|an\s+|the\s+)?(.{2,40}?)[.!]?$/i.exec(trimmed);
  if (said?.[1] && (draft.flow === "Spending" || draft.flow === "Revenue")) {
    const right = matchExact(said[1].trim(), known);
    const wrong = said[2]?.trim().toLowerCase();
    if (right && right !== draft.item && (!wrong || wrong === draft.item.trim().toLowerCase())) {
      return { draft: { ...draft, item: right, description: followsItem(draft, said[1].trim(), wrong) }, what: `${right} instead.` };
    }
    /*
     * The kind with a word about the thing after it: "Thats online buy load"
     * is Online Buy, and the load is what was bought. Read as nothing, it
     * went on to make a second entry and asked "How much was it?" (owner, 27
     * October 2026: "Its struggling in editing"). The words after the kind
     * join the description when it does not say them already.
     */
    const leading = !right ? kindLeading(said[1].trim(), known) : null;
    if (leading && leading.item !== draft.item && (!wrong || wrong === draft.item.trim().toLowerCase())) {
      const extra = leading.rest && !draft.description.toLowerCase().includes(leading.rest.toLowerCase()) ? leading.rest : "";
      const description = extra ? `${draft.description.trim()} ${extra}`.trim().slice(0, 500) : draft.description;
      return { draft: { ...draft, item: leading.item, description }, what: `${leading.item} instead${extra ? `, "${extra}" added to the description` : ""}.` };
    }
    /*
     * "change it to transport" with no kind called that: Travel, by the
     * owner's own notes and the usual words for it (`matchItem`). Only for a
     * change asked in so many words; "that's the purchase" is not one. It
     * was taken for an edit of a saved entry and answered "No entry matches
     * that" (24 November 2026 what-if run).
     */
    const asked = /^(?:no[,.!]?\s+|actually[,.!]?\s+|wait[,.!]?\s+)?(?:make it|change it to|it should be|should be|dapat)\b/i.test(trimmed);
    if (asked && !right && !leading) {
      const loose = matchItem(said[1].trim(), draft.flow, draft.category, reference);
      if (loose.matched && loose.item !== draft.item && (!wrong || wrong === draft.item.trim().toLowerCase())) {
        return { draft: { ...draft, item: loose.item, description: followsItem(draft, said[1].trim(), wrong) }, what: `${loose.item} instead.` };
      }
    }
    if (draft.flow === "Spending" && !right) {
      const bill = matchExact(said[1].trim(), reference.bills);
      const sub = bill ? "" : matchExact(said[1].trim(), reference.subscriptions);
      if ((bill || sub) && (!wrong || wrong === draft.item.trim().toLowerCase())) {
        return { draft: { ...draft, item: bill || sub, category: bill ? "Bills" : "Subscriptions" }, what: `${bill || sub} instead, as a ${bill ? "bill" : "subscription"}.` };
      }
    }
    // Asked for, and not one of theirs: said so, and the card keeps its kind.
    if (asked && !right && !leading && said[1].trim().split(/\s+/).length <= 3 && !/\d/.test(said[1])) {
      const kinds = draft.flow === "Revenue" ? "kinds of income" : "kinds of spending";
      return { draft, what: `"${said[1].trim()}" is not one of your ${kinds}, so it stays ${draft.item || "as it was"}. Pick one of yours on the card, or add it in Settings first.` };
    }
  }

  // "treat food", "replace it with treat": the item alone, said to the card, when nothing above read it.
  return /\d|\bnot\b/i.test(trimmed) ? null : itemTold(trimmed, draft, reference);
}

/**
 * One of the owner's kinds at the start of a phrase, and the few words after
 * it: "online buy load" is Online Buy and "load". The longest kind wins, so
 * "Online Buy" beats an "Online" kind. Null when no kind starts it, or more
 * than three words follow.
 */
export function kindLeading(phrase: string, known: readonly string[]): { readonly item: string; readonly rest: string } | null {
  const said = phrase.toLowerCase().replace(/\s+/g, " ").trim();
  const hit = [...known]
    .filter((k) => {
      const name = k.trim().toLowerCase();
      return name.length >= 3 && (said === name || said.startsWith(`${name} `));
    })
    .sort((a, b) => b.length - a.length)[0];
  if (!hit) return null;
  const rest = phrase.trim().slice(hit.trim().length).trim().replace(/^(?:for|of|na|ng)\s+/i, "");
  return rest.split(/\s+/).filter(Boolean).length <= 3 ? { item: hit, rest } : null;
}

/**
 * A date correction, in the forms people type.
 *
 * A whole date, a relative day, or a bare year, which replaces the year in
 * what is already there: "2026" against 2022-10-07 gives 2026-10-07. A bare
 * year alone is not enough, because "2026" on its own is ambiguous with an
 * amount; something has to say it is about the date.
 */
function dateFrom(text: string, current: IsoDate, asOf: IsoDate): IsoDate | null {
  const iso = /\b(20\d{2}-\d{2}-\d{2})\b/.exec(text);
  if (iso?.[1]) return iso[1];

  const slashed = /\b(\d{1,2})\/(\d{1,2})\/(20\d{2})\b/.exec(text);
  if (slashed) {
    const [, m, d, y] = slashed;
    return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }

  // "August 12", "12 aug 2025", "the date to may 5": only its figure was read, as the amount.
  const named = monthDayIn(text, asOf);
  if (named) return named;
  const may = /^(?:(?:make|set|change|it|its|that|to|on|the|date|dated|day|is|was|should|be|no|actually)\s+)*may\s+([12]\d|3[01]|0?[1-9])\s*[.!]*$/i.exec(text.trim());
  if (may) return dayOfMonth(5, Number(may[1]), undefined, asOf);

  const shift = (days: number): IsoDate => {
    const at = new Date(`${asOf}T00:00:00Z`);
    at.setUTCDate(at.getUTCDate() + days);
    return at.toISOString().slice(0, 10);
  };

  if (/\bday before yesterday\b/i.test(text)) return shift(-2);
  if (/\byesterday\b|\blast\s+night\b|\bkagabi\b|\bkahapon\b/i.test(text)) return shift(-1);
  // "no, it was last friday", "2 days ago" (`dayWords.ts`).
  const worded = dayFromWords(text, asOf);
  if (worded) return worded;
  if (/\btoday\b/i.test(text)) return asOf;

  /**
   * A bare year.
   *
   * ── What this used to do, and what it cost ────────────────────────────
   *
   * It only counted as a date when the message also said "date" or "year".
   * "edit them 2026" says neither, so it fell through to the amount branch
   * and set the card to PHP 2,026.00. The owner typed that phrasing twice in
   * one session, both times meaning the year on a receipt read as 2022.
   *
   * Silently changing an amount is the worst outcome this file has, so the
   * widening is fenced on three things at once:
   *
   *   - it is the only figure in the message, so "1000 in 2026" is an amount
   *   - nothing marks it as money: no currency, no comma, no decimal point
   *   - it differs from the year already on the card, because correcting a
   *     date to the date it already has is not what anybody meant
   *
   * A real amount of exactly 2026 pesos, written bare, is the one case this
   * reads wrong, and the card still shows the change before anything saves.
   */
  const year = /\b(20\d{2})\b/.exec(text);
  if (year?.[1] && /^\d{4}-/.test(current)) {
    const saysSo = /\b(date|dat|year|dated)\b/i.test(text);
    const onlyFigure = (text.match(/\d+/g) ?? []).length === 1;
    const notMoney = !/[₱.,]|php|peso/i.test(text);
    const differs = current.slice(0, 4) !== year[1];
    if (saysSo || (onlyFigure && notMoney && differs)) {
      return `${year[1]}${current.slice(4)}`;
    }
  }

  return null;
}

// ── Matching what you said against what you already have ───────────────────

/**
 * The item the owner meant, from the lists they already keep.
 *
 * ── The bug this fixes ────────────────────────────────────────────────────
 *
 * Asked "What was it for?" the owner answered "outing fun". The ledger has a
 * spending type called Fun, whose note reads "Outings, parties, leisure", and
 * the reply was stored verbatim as a brand new item called "outing fun". A
 * new type created by a typo splits every ranking and every total that groups
 * by item, quietly, forever.
 *
 * So the reply is matched against the owner's own lists first, in order of
 * how sure each step is, and only a reply that matches nothing at all is kept
 * as typed. That last case is real, it is how a genuinely new item gets
 * added, and the caller says so out loud when it happens.
 */
export function matchItem(
  text: string,
  flow: Flow,
  category: Draft["category"],
  reference: ReferenceLists,
  /**
   * What you have already corrected, from `domain/aiLog.ts`.
   *
   * This is the learning. Told once that "Jollibee" is Food, it is Food from
   * then on, without a model and without asking again. Consulted before
   * every other rule, because your own correction outranks any guess this
   * file could make.
   */
  learned: ReadonlyMap<string, string> = new Map(),
): { readonly item: string; readonly matched: boolean } {
  const said = text.trim();
  if (!said) return { item: "", matched: false };

  const known = itemsFor(flow, category, reference);

  const remembered = learned.get(said.toLowerCase());
  if (remembered && known.includes(remembered)) {
    return { item: remembered, matched: true };
  }

  // 1. The same words, however they were capitalised.
  const exact = matchExact(said, known);
  if (exact) return { item: exact, matched: true };

  // 2. A known item named inside the reply. Longest first, so "Cellphone
  //    Load" wins over "Load" when the reply holds both.
  const inside = [...known]
    .sort((a, b) => b.length - a.length)
    .find((name) => wholeWord(said, name));
  if (inside) return { item: inside, matched: true };

  /**
   * 3. What the owner wrote in the note beside the type.
   *
   * "Outings, parties, leisure" is the note on Fun, and it is there precisely
   * to say what counts as it. Matching against it is reading the owner's own
   * definition rather than guessing.
   */
  const words = said
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 3);

  if (words.length > 0 && flow === "Spending") {
    for (const type of reference.spendingTypes) {
      if (!known.includes(type.name)) continue;
      const remark = type.remark.toLowerCase();
      // Stemmed loosely: "outing" should find "outings".
      if (words.some((w) => remark.includes(w) || remark.includes(w.replace(/s$/, "")))) {
        return { item: type.name, matched: true };
      }
    }
  }

  /**
   * 3b. The same match, made in Filipino.
   *
   * "bumuli ako ng pagkain 200 gcash" is an ordinary Food entry, and every
   * rule above missed it because not one word in it is English. The hint is
   * matched against the owner's own list and their own notes, exactly as an
   * English word would be, so this can only ever find an item they already
   * have. A word with no match falls through unchanged.
   */
  for (const hint of [itemHintIn(said), weakHintIn(said)]) {
    if (!hint) continue;
    const named = matchExact(hint, known) || known.find((name) => wholeWord(hint, name));
    if (named) return { item: named, matched: true };

    // By the note beside a kind, or another common name for it: "jeep" where the kind is Transport.
    const meant = flow === "Spending" ? kindForHint(hint, reference.spendingTypes.filter((type) => known.includes(type.name)), said) : "";
    if (meant) return { item: meant, matched: true };
  }

  /**
   * 4. The app's own vocabulary is never an item.
   *
   * ── The entry this exists to stop ─────────────────────────────────────
   *
   * A card was saved reading "2026-08-29 Revenue **Revenue** PHP 100,000,000".
   * The item was the word Revenue, because the reply to "what was it for" was
   * "revenue", nothing matched it, and rule 5 below keeps whatever is left as
   * a new type. So the owner's list of revenue categories gained an entry
   * called "Revenue", sitting beside Allowance and Framelink and meaning
   * nothing.
   *
   * Flow names, category names, status words and account names are all the
   * values of *other fields*. None of them can name a thing bought or earned,
   * and a list of items containing "Revenue", "Paid" or "Gcash" is a list
   * that has stopped being about items at all. Anything already in the
   * owner's own list matched at rule 1 and never reaches here, so this cannot
   * refuse a name they actually use.
   */
  if (isStructural(said, reference)) return { item: "", matched: false };

  // 5. Genuinely new. Kept, tidied, and flagged.
  return { item: tidy(said), matched: false };
}

/**
 * A bill or subscription card moved to ordinary spending.
 *
 * The item is found again among the spending items, from the description
 * first and then the item it had. A shared word is enough for a guess the
 * owner is about to look at: "Other online payments" and "Online Buy" share
 * "online". Nothing shared leaves the item empty for them to pick, never an
 * item made up from the old name.
 */
function spendingInstead(draft: Draft, reference: ReferenceLists): Amendment {
  const known = itemsFor("Spending", "Spending", reference);
  const direct = [draft.description, draft.item]
    .map((text) => matchItem(text, "Spending", "Spending", reference))
    .find((m) => m.matched && known.includes(m.item));
  const words = `${draft.description} ${draft.item}`
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 3);
  const shared = known.find((name) => name.toLowerCase().split(/[^a-z0-9]+/).some((w) => words.includes(w)));
  const item = direct?.item ?? shared ?? "";
  const was = draft.category === "Bills" ? "a bill" : "a subscription";
  return {
    draft: { ...draft, category: "Spending", item },
    what: item ? `Spending, not ${was}: ${item}.` : `Spending, not ${was}. Pick the item.`,
  };
}

/** The flows, categories and statuses, which are field values and not things. */
const STRUCTURAL = new Set([
  "revenue",
  "spending",
  "spend",
  "transfer",
  "debt",
  "bills",
  "bill",
  "subscriptions",
  "subscription",
  "opening",
  "paid",
  "received",
  "transferred",
  "withdrawn",
  "done",
  "pending",
  "income",
  "expense",
  "expenses",
  "amount",
  "wallet",
  "account",
  "category",
  "item",
]);

/**
 * True when the words name a field rather than a thing.
 *
 * Accounts are included because "gcash" answers "which wallet", not "what
 * for", and an item called Gcash would then compete with the wallet of the
 * same name in every ranking that groups by item.
 */
function isStructural(said: string, reference: ReferenceLists): boolean {
  const lower = said.trim().toLowerCase();
  if (STRUCTURAL.has(lower)) return true;
  return [...reference.wallets, ...reference.savings].some(
    (account) => account.trim().toLowerCase() === lower,
  );
}

/**
 * A new item, written the way the existing ones are.
 *
 * Answering "dog" stored an item called "dog" beside Food, Gas and Online
 * Buy. Case is the only thing separating it from a second, identical type
 * later typed as "Dog", and two spellings of one item split every ranking
 * that groups by item.
 *
 * Only the first letter. The owner's own list is mixed ("Online Buy" beside
 * "Random necessities"), so title-casing every word would impose a
 * convention they do not use, and this is the one change that is never wrong.
 */
function tidy(said: string): string {
  const trimmed = said.trim().replace(/\s+/g, " ").slice(0, 80);
  return trimmed ? trimmed.charAt(0).toUpperCase() + trimmed.slice(1) : trimmed;
}

/** Word-boundary containment, so "Fun" does not match "funeral". */
function wholeWord(text: string, name: string): boolean {
  const lower = text.toLowerCase();
  const needle = name.trim().toLowerCase();
  if (!needle) return false;
  const at = lower.indexOf(needle);
  if (at === -1) return false;
  const before = at === 0 ? " " : (lower[at - 1] ?? " ");
  const after = lower[at + needle.length] ?? " ";
  return !/[a-z0-9]/.test(before) && !/[a-z0-9]/.test(after);
}

/** "it was for two tickets", "note: paid at the counter", "description X". */
const DESCRIBED =
  /^(?:(?:the\s+)?(?:note|description|desc|memo)\s*[:\-]?\s*|(?:it\s+)?(?:was|is)\s+for\s+|for\s+)(.+)$/i;

/** A fee named in a correction, or null when none was. */
function feeNamed(text: string): number | null {
  const patterns = [
    /(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d{1,2})?)\s*(?:pesos?\s*)?(?:fee|charge)\b/i,
    /\b(?:fee|charge)\s*(?:of|is|was|should\s+be|:|=)?\s*(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d{1,2})?)/i,
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(text);
    const fee = match?.[1] ? readMoney(match[1]) : null;
    if (fee !== null && fee >= 0) return fee;
  }
  return null;
}

/** For saying which figure was set. Display, not arithmetic. */
const plainPesos = (centavos: number): string =>
  `PHP ${(centavos / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** "the usual", "same as always", "normal". */
/**
 * "All of it", "everything", "check my balance and transfer it", "lahat".
 *
 * The owner, 5 October 2026: "Transfer extra cash to cash" was asked how
 * much, and "Check my balance and transfer it" went to the chat, which said
 * it could not transfer anything and wrote a second card beside the first.
 * The answer was the account's balance, which the ledger knows.
 */
export function saysAllOfIt(text: string): boolean {
  return /\b(?:all(?:\s+of\s+it|\s+of\s+them|\s+the\s+money|\s+my\s+money)?|everything|lahat(?:\s+na)?|ubos(?:in)?|empty\s+it|the\s+whole\s+(?:thing|balance|amount)|whole\s+(?:balance|amount)|full\s+(?:balance|amount)|(?:my|the|its|current)\s+balance|what(?:ever)?\s+(?:is\s+)?(?:in\s+it|left|remains|it\s+(?:has|holds)))\b/i.test(text) && !/\d/.test(text);
}

/** What the account a card takes money from holds, less the card's fee, or null when it holds nothing. */
export function allOf(draft: Draft, transactions: readonly Transaction[]): number | null {
  if (!draft.fromWallet || (draft.flow !== "Transfer" && draft.flow !== "Spending")) return null;
  const held = walletBalance(transactions, draft.fromWallet) - (draft.fee || 0);
  return held > 0 ? held : null;
}

const USUAL_REPLY = /\b(usual|usually|same|normal|regular|always|like before|as before)\b/i;

/**
 * The money left the accounts, which is a destination and not a wallet.
 *
 * "someone else", "my mom", "a friend", "out", "nobody": all of these mean
 * the same thing to the ledger, that this is a Money Send and the whole
 * amount counts as spending rather than only the fee.
 *
 * Deliberately broad, because it is only ever consulted when the question
 * being answered is "which wallet did it go into", and an answer that is not
 * one of the owner's own accounts is, by elimination, not one of them.
 */
const SENT_AWAY =
  /\b(someone else|somebody else|another person|a friend|my (?:mom|mum|dad|friend|brother|sister|cousin|kuya|ate)|other person|outside|not (?:mine|my|one of)|nobody|no one|left my accounts?|sent it out|gave it away)\b/i;

/**
 * What this item most often came to.
 *
 * The commonest amount rather than the average: an average of 200, 200 and
 * 5,000 is 1,800, which is a figure that never happened. Twice is a usual
 * amount; once is just the last time, and guessing from one row is how a
 * wrong figure gets saved because someone answered "the usual".
 */
export function usualAmountFor(draft: Draft, transactions: readonly Transaction[]): number | null {
  const item = draft.item.trim().toLowerCase();
  if (!item || !draft.flow) return null;

  const past = transactions.filter(
    (t) => t.type === draft.flow && t.item.trim().toLowerCase() === item,
  );

  const counts = new Map<number, number>();
  for (const row of past) counts.set(row.amount, (counts.get(row.amount) ?? 0) + 1);

  let amount = 0;
  let seen = 0;
  for (const [value, n] of counts) {
    if (n > seen) {
      amount = value;
      seen = n;
    }
  }

  return amount > 0 && seen >= 2 ? amount : null;
}

/**
 * "also in gcash 100000000 too": the same kind of entry, somewhere else.
 *
 * ── The three that did nothing ────────────────────────────────────────────
 *
 *   12:14:41  "also in gcash 100000000 too"
 *   12:15:01  "also in cahs"
 *   09:18:58  "also in this month"
 *
 * Typed straight after an entry was added, each one means the same thing:
 * that again, in this wallet, for this much. Every one of them was read as a
 * fresh sentence, found nothing to work with, and produced nothing at all.
 *
 * It is deliberately narrow. A short message, opening with a word that
 * refers back, naming a wallet. Anything longer is a new sentence that
 * happens to start with "also", and reading that as a repeat would copy a
 * figure from an unrelated entry into a row about something else.
 *
 * The period case ("also in this month") is not here: that is a chart
 * follow-up and `isChartFollowUp` already has it.
 */
export interface AlsoIn {
  readonly wallet: string;
  /** The new figure, when one was given. Null keeps the previous one. */
  readonly amount: number | null;
}

const REFERS_BACK = /^(?:and\s+)?(?:also|same|too|another|again|plus)\b/i;

export function detectAlsoIn(text: string, reference: ReferenceLists): AlsoIn | null {
  const said = text.trim();
  if (!said || said.length > 40) return null;
  if (!REFERS_BACK.test(said)) return null;

  const accounts = [...reference.wallets, ...reference.savings];
  const wallet = matchExact(said, accounts) || walletInside(said, accounts);
  if (!wallet) return null;

  const amount = firstAmountIn(said);
  return { wallet, amount: amount !== null && amount > 0 ? amount : null };
}
