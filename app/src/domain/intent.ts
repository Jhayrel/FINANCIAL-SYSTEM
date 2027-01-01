/**
 * Is this message a question, or an entry?
 *
 * ── Why this is decided here and not by the model ─────────────────────────
 *
 * "How much did I spend on food" and "I spent 100 on food" want completely
 * different things to happen, and asking a model which one it is costs a
 * network round trip before any work starts, gets it wrong occasionally, and
 * gets it wrong invisibly.
 *
 * So the guess is made locally, from the words themselves, in about a
 * microsecond. It is shown on a chip above the box before you press anything,
 * and one tap changes it. A visible wrong guess you can correct beats an
 * invisible right one.
 *
 * ── Why it errs towards a question ────────────────────────────────────────
 *
 * Guessing "question" when it was an entry costs a sentence you did not want.
 * Guessing "entry" when it was a question puts a card in front of you with an
 * Add button on it. Neither saves anything, but only one of them puts a
 * button near your ledger that you were not asking for, so the rule requires
 * real evidence before it says entry: an amount and a verb that moves money,
 * and nothing that reads as asking.
 */

import { everydayVerbs } from "./everydayVerbs";
import { asHappened } from "./saidNow";

export type Intent = "ask" | "log";

/**
 * Words that open a question, even without a question mark.
 *
 * People drop the punctuation constantly ("how much did I spend on food"), so
 * the mark alone is not enough to go on.
 */
const ASKING =
  /^(how|what|whats|what's|wat|wht|why|when|where|who|which|wich|whcih|whose|did|do|does|is|are|was|were|can|could|should|shall|will|would|am|have|has|had|any|show|tell|list|compare|explain|expalin|explian)\b/i;

/**
 * Verbs that move money.
 *
 * Present and past, because both get typed. "Add" is here because "add 100
 * cash food" is how this gets used once the novelty wears off.
 */
/*
 * "I earn 1000" was missing, and it cost more than a missed entry: with a card
 * open, a message that is not an entry is read as a correction to that card,
 * so a ₱20.00 snack became ₱1,000.00 and the next reply moved it to Maya.
 * The spellings the owner actually types are here too.
 */
const MOVING =
  /\b(spent|spend|spending|paid|pay|paying|bought|buy|purchased|paid for|cost|got|received|receive|recieved|recieve|recived|earned|earn|earns|earnd|sent|send|transferred|transfer|transfered|added|add|log|logged|record|withdrew|withdraw|withdrawed|deposited|deposit|gave|given|borrowed|borrow|lent|lend|loaned|collected|loaded|reload|topped up|top up|refunded|cashed out|cash(?:ed)?[- ]?out|kumita|natanggap|nagbayad|bumili|binili|nagpadala|nangutang|pinautang)\b/i;

/**
 * A figure that could be money.
 *
 * Two or more digits, or one digit with a decimal, so a stray "1" in a
 * sentence does not turn a question into an entry. Thousands separators and
 * a peso sign are allowed because that is how amounts get typed.
 */
const AMOUNT = /(?:₱|php)?\s*\d{1,3}(?:,\d{3})+(?:\.\d+)?|(?:₱|php)?\s*\d+\.\d+|(?:₱|php)?\s*\d{2,}/i;

/**
 * Something that has already happened.
 *
 * This is the signal that carries on its own, without an amount, because
 * "I have paid my load today" is a completed transaction with one detail left
 * out rather than a question about loads. The missing amount is then asked
 * for (see `domain/capture.ts`), which is the whole point: reporting
 * something you did should start an entry even when you were vague about it.
 *
 * Present tense is deliberately not here. "I pay rent monthly" and "remind me
 * to pay electricity" are not entries, and both would be caught by a looser
 * rule.
 */
const HAPPENED =
  /\b(spent|paid|bought|purchased|received|recieved|recived|earned|earnd|sent|transferred|transfered|withdrew|withdrawed|deposited|gave|borrowed|lent|loaned|collected|loaded|refunded|topped up|cashed out|cash(?:ed)?[- ]?out|kumita|natanggap|nagbayad|bumili|binili|nagpadala|nangutang|pinautang|nag[- ]?(?:withdraw|withdrew|deposit|transfer|send|load|padala|bayad|bili|utang))\b/i;

/** Says money has already moved: "paid", "bought", "received", "nagbayad". */
export function saysItHappened(text: string): boolean {
  // "took a jeep 15", "got lunch 120": said with a verb that means many things, and read by what follows it (`everydayVerbs.ts`).
  return HAPPENED.test(text) || HAPPENED.test(everydayVerbs(text));
}

/**
 * "Had lunch 120 cash", "had a haircut 150": something done, opening with a
 * word that also asks. In the chat it was sent to the model as a question
 * (23 December 2026 sweep). It is an entry only when what they had is a thing
 * and it has its price; "had I paid it" and "has Netflix been paid" still ask.
 */
const toldWhatTheyHad = (t: string): boolean =>
  /^(?:had|have)\s+(?!i\b|we\b|you\b|he\b|she\b|they\b|it\b)/i.test(t) && !/\?\s*$|\b(?:been|paid|added|recorded|logged)\b/i.test(t) && /\d/.test(t) && everydayVerbs(t) !== t;

/** Opens as a question does, and is one. */
const asks = (t: string): boolean => ASKING.test(t) && !toldWhatTheyHad(t);

/** What this message most likely wants. */
/**
 * Money not spent yet.
 *
 * "I plan to spend 1000", "balak kong bumili", "I am going to borrow":
 * every one of them is about a decision, and the useful answer is whether
 * it fits, not a row in the ledger. Past tense is deliberately absent, so
 * "I planned to spend 1000 and did" is still an entry.
 */
const PLANNING =
  /\b(?:plan(?:ning)? to|planning on|thinking of|thinking about|about to|going to|gonna|intend to|balak|plano|gusto kong|will (?:i|we) )\b/i;

/**
 * Someone else's money, told as a story: "my brother spent 5000 on a phone
 * yesterday, crazy". It started an entry and asked which of the owner's
 * wallets it came out of (21 December 2026 sweep). The spender is another
 * person, and nothing in the sentence brings it back to the owner: no "I",
 * "me", "my", "for me", no wallet of theirs. "Mama gave me 500" and "my
 * friend paid for my lunch" still read as the owner's.
 */
const SOMEONE_ELSE =
  /^\s*(?:(?:my|our|his|her|their|a|the)\s+(?:(?:big|little|older|younger|best)\s+)?(?:brother|bro|sister|sis|friends?|cousins?|mom|mother|mama|ma|nanay|dad|father|papa|pa|tatay|tita|tito|aunt|auntie|uncle|boss|classmates?|roommates?|partner|boyfriend|girlfriend|bf|gf|wife|husband|son|daughter|kids?|lola|lolo|grandma|grandpa|neighbou?r|officemate|coworker|co-worker|parents)|he|she|they|someone|somebody|kuya|ate)\s+(?:just\s+|already\s+|really\s+)?(?:spent|spends|bought|buys|purchased|splurged|wasted|blew|paid|pays|lost)\b/i;
/** A person by name, capitalised as names are: "Carlo spent 3000 on shoes". */
const NAMED_SPENDER = /^\s*[A-Z][a-z]{2,}\s+(?:just\s+|already\s+|really\s+)?(?:spent|spends|bought|buys|purchased|splurged|wasted|blew)\b/;

export function spentBySomeoneElse(text: string): boolean {
  const t = text.trim();
  if (!SOMEONE_ELSE.test(t) && !NAMED_SPENDER.test(t)) return false;
  // A capitalised first word is a name only when it is not one of the sentence-openers people write.
  const first = /^\s*([A-Za-z]+)/.exec(t)?.[1] ?? "";
  if (/^(?:I|Spent|Paid|Bought|Today|Yesterday|Lunch|Dinner|Food|Gas|Load|Got|Sent|Just|Also|Then|So|Ok|Okay)$/i.test(first)) return false;
  return !/\b(?:i|me|my|mine|myself|i'm|i've|i'd|ako|ko|akin)\b/i.test(t.replace(/^\s*(?:my|our)\s+/i, ""));
}

export function detectIntent(text: string): Intent {
  const trimmed = text.trim();
  if (!trimmed) return "ask";
  if (spentBySomeoneElse(trimmed)) return "ask";

  // An explicit question is a question, whatever else is in it.
  if (trimmed.endsWith("?") || askedThenSaid(trimmed)) return "ask";
  if (asks(trimmed)) return "ask";
  if (ASKING_ANYWHERE.test(trimmed)) return "ask";
  // Asking why, or what to do: "help me why i spent this" is not an entry (10 November 2026).
  if (isAdvice(trimmed) || talksRate(trimmed)) return "ask";

  /*
   * An intention is not an entry.
   *
   * The owner, 20 September 2026: "where going dinner today I plan to spend
   * 1000 in cash". Nothing has happened yet. Read as an entry it books a
   * thousand pesos they have not spent; read as what it is, it is a question
   * about whether they can, which is the thing they were actually asking.
   */
  if (PLANNING.test(trimmed)) return "ask";
  // The same plans `isQuestion` knows ("I will be spending 1000 cash tomorrow"), so the button never says Log for one.
  if (isPlan(trimmed)) return "ask";

  // Something done: an entry, whether or not the figure was mentioned.
  if (saysItHappened(trimmed)) return "log";

  // Otherwise it takes both: a figure, and a verb that moves it.
  return AMOUNT.test(trimmed) && MOVING.test(trimmed) ? "log" : "ask";
}

/**
 * Is this phrased as a question, whatever else is in it.
 *
 * Narrower than `detectIntent`, and used for a different decision. Reading a
 * sentence against the ledger is cheap and offline, so the caller tries it on
 * anything that is not obviously a question, rather than only on what this
 * file could recognise from the words alone.
 *
 * That is what "I gas today usual ammount cash" needed. It has no verb, so
 * `detectIntent` called it a question and it never reached the reader, which
 * would have recognised Gas and Cash immediately.
 */
/**
 * Asking for something, anywhere in the sentence.
 *
 * ── The entry that should never have existed ──────────────────────────────
 *
 *   14:48:04  "give me insights oif all transaction under treat this may to
 *              august 2026"
 *   14:48:18  "all, under treat"
 *   14:48:27  "I said all"
 *   14:48:37  "ok maya"
 *   14:48:53  "what is this???"
 *   14:49:04  rejected: 2026-08-29 Transfer PHP 2,026.00
 *
 * A request for insights became a card proposing a two thousand peso
 * transfer, built out of the year in the date range. Five messages of
 * increasing bewilderment, then a rejection.
 *
 * `ASKING` is anchored at the start of the sentence, and none of these begin
 * with one of its words. "give me insights" opens with a verb; "I want to
 * know how much" opens with a pronoun. Both are plainly requests, and both
 * were read as things that had happened.
 *
 * Phrases, not bare words, and this matters: "give me" is a request and "I
 * give 1000 to my friend" is an entry, and they share a verb.
 */
const REQUESTING =
  /\b(?:give me|show me|tell me|make me|draw me|send me a|i want to know|i want insight|i want an? insight|i want summary|i want a summary|i need to know|how much|how many|insights? (?:of|on|about|for)|review the|summar(?:y|ise|ize))\b/i;

/**
 * Asking for advice, which does not have to start the sentence.
 *
 * ── The two rows this exists to stop ──────────────────────────────────────
 *
 * "I have 20000 saved and tuition is 18000 next month, what should I do"
 * became two ledger entries:
 *
 *   2026-09-05 Spending School    PHP 20,000.00
 *   2026-09-05 Spending Parking   PHP 20,000.00
 *
 * Neither of those happened. It is a question about a decision, and the whole
 * point of the assistant being an adviser is that it answers rather than
 * files. `ASKING` is anchored to the start of the sentence, and this one
 * opens with "I have", so nothing recognised it as a question at all.
 *
 * Advice is asked for in the middle and at the end far more often than at the
 * beginning, because the figures come first and the question follows them.
 * So these are matched anywhere.
 */
const ADVICE =
  /\b(what should i|should i|shall i|what would you|what do you think|do you think i|any advice|advi[cs]e me|(?:pls|please|plz)\s+advi[cs]e|need (?:your )?advi[cs]e|help me (?:with|on|budget|plan|save|decide|manage|cut|spend|understand|figure)|i need help|need help (?:with|on)|is it (?:good|bad|wise|smart|ok|okay|worth|better)|is that (?:good|bad|wise|worth|better)|worth it|help me decide|ano ang dapat|dapat ba)\b/i;

/**
 * Asking what to do, which outranks everything a sentence also contains.
 *
 * ── Why this is separate from `isQuestion` ────────────────────────────────
 *
 * The scoreboard found three more sentences of the kind that once filed
 * "what should I do" as two PHP 20,000 rows:
 *
 *   should I go to mcdonalds today spend 30k?
 *   is it worth it to buy a 5000 phone now
 *   if i spend today 1000 is it good? I can adjust my budget
 *
 * Each is recognised as a question, and each also reads as a complete entry,
 * because it has a verb, a figure and something bought. The app checks for an
 * entry first, so all three would have been filed. An ordinary question mark
 * does not settle that, since people put one on an entry they are unsure of.
 * Asking whether to do something does settle it: nobody asks "should I" about
 * money that has already moved.
 */
/*
 * Asking why, or for help seeing why, anywhere in the sentence. The owner,
 * 10 November 2026: "Also help me why i spent this like always in a bad way
 * like ever since starting its bad" became a Self Care card at its usual
 * amount, twice, because "why" counted only as the first word and "help
 * me" only before "with", "plan" and the like. Nobody asks why about an
 * entry they are making.
 */
const WHY =
  /\b(?:why|bakit|how come|help me (?:why|know|see|find|stop|improve|fix|change|reduce|lower|avoid|get|be better|do better)|what(?:'s| is) wrong with my|what am i doing wrong|where am i going wrong)\b/i;

export const isAdvice = (text: string): boolean => ADVICE.test(text.trim()) || WHY.test(text.trim());

/*
 * What something would do, or a rate: "that would cover" a price "per session
 * and 3x per week" became a Parking card for that price in a talk about the
 * gym allocation (10 November 2026). Money that moved is said as done, not
 * as what it would be or how often.
 */
const RATE_OR_WOULD =
  /\b(?:would|that'?d|it'?d)\b(?!\s+(?:like|love|want))|\b(?:per|each|every|a)\s+(?:session|visit|class|lesson)\b|\b\d+\s*x\s*(?:a|per|each|every)\s+(?:week|day|month)\b|\b(?:once|twice|thrice|\d+\s+times)\s+(?:a|per|each|every)\s+(?:week|day|month)\b/i;

/*
 * Working something out aloud: "My balance in cash is 1500+ and i need gas
 * 500 means its covered then 670 gym its covered ... Run it" became a Gas
 * card and a Food card (owner, 15 November 2026). What is needed, what
 * something means, what is covered, and a request to run the figures are
 * reasoning, never money that moved.
 */
const REASONS_ALOUD =
  /\b(?:means|its\s+covered|it'?s\s+covered|(?:is|are|be)\s+covered|covered\s+(?:by|using|with|na)|i\s+need|we\s+need|needs?\s+to|run\s+it|run\s+(?:the|some|an?|your)\s+(?:numbers?|figures?|calculations?|analysis|math)|calculate|compute|work\s+(?:it|this|that)\s+out|my\s+balance\s+(?:in|is|on))\b/i;

/** A rate, what something would do, or figures reasoned about, with nothing said to have happened. */
export const talksRate = (text: string): boolean => (RATE_OR_WOULD.test(text) || REASONS_ALOUD.test(text)) && !HAPPENED.test(text);

/**
 * An instruction to change a budget, which the assistant does not carry out.
 *
 * "add buget same as last month" came back as "Dropped it.": the misspelling
 * hid the word, a half-read entry was waiting for an amount, and the sentence
 * was taken as the end of that entry. Budgets are set on the Budget screen,
 * not by the assistant (spec: the assistant writes transactions only), so the
 * answer is where to do it, and the entry being asked about stays as it was.
 *
 * Misspellings are matched because they are how it gets typed. A question
 * about a budget ("how is my budget") is a question, and is left alone.
 */
const BUDGET_WORD = /\b(?:budget|buget|budgt|budjet|bugdet|bajet|budgets|budgeting)\b/i;
const BUDGET_VERB =
  /\b(?:set|add|make|create|change|raise|lower|increase|decrease|cut|copy|use|put|update|adjust|edit|same as|like last|as last|reset|lock|close)\b/i;

export function isBudgetCommand(text: string): boolean {
  const said = text.trim();
  if (!said || said.length > 120) return false;
  if (!BUDGET_WORD.test(said)) return false;
  if (said.endsWith("?") || asks(said) || REQUESTING.test(asHappened(said)) || ADVICE.test(said)) return false;
  return BUDGET_VERB.test(said);
}

/**
 * "paid all my bills": every bill still open this month, each as its own card.
 *
 * It has no figure and names no bill, so it read as an entry with nothing in
 * it and asked "How much was it?", which has no one answer. The bills it
 * means are known, and so is what each cost last time.
 */
export function wantsAllBillsPaid(text: string): boolean {
  const said = text.trim();
  if (!said || said.length > 80 || said.endsWith("?")) return false;
  if (/\d/.test(said)) return false;
  return /\b(?:paid|pay|settled|done with)\b.*\b(?:all|every|each)\b.*\b(?:bills?|subscriptions?|subs)\b/i.test(said);
}

/**
 * Which ones "paid all my ..." means.
 *
 * "bills" and "subscriptions" are two lists in Settings, and "paid all my
 * subscriptions" made a card for every open bill too. "I paid all my
 * balances" (27 September 2026) names neither, and was answered as something
 * else entirely: it is `unclear`, and the assistant asks which. Null when the
 * message is not about paying everything at all.
 */
export type AllPaid = "bills" | "subscriptions" | "both" | "unclear";

export function allPaidScope(text: string): AllPaid | null {
  const said = text.trim();
  if (!said || said.length > 80 || said.endsWith("?") || /\d/.test(said)) return null;
  if (!/\b(?:paid|pay|payed|settled|done with|nabayaran|binayaran)\b/i.test(said)) return null;
  // "The rest of my bills", "the other subscriptions": only the ones still open get a card, so it is the same thing said.
  if (!/\b(?:all|every|each|lahat)\b|\b(?:rest\s+of|remaining|other|others|unpaid|leftover)\b[^.?!]{0,20}\b(?:bills?|subscriptions?|subs|dues)\b/i.test(said)) return null;
  /*
   * "I paid my debt all of it": a debt named is the debt, not a question of
   * which list. It was asked "bills, subscriptions, both, or Maya Credit?"
   * and answered again (owner, 27 September 2026).
   */
  if (/\b(?:debts?|credit|loans?|utang|owed?)\b/i.test(said) && !/\b(?:bills?|subscriptions?|subs)\b/i.test(said)) return null;
  const bills = /\bbills?\b/i.test(said);
  const subs = /\b(?:subscriptions?|subs)\b/i.test(said);
  if (bills && subs) return "both";
  if (bills) return "bills";
  if (subs) return "subscriptions";
  if (/\b(?:dues|monthlies|monthly)\b/i.test(said)) return "both";
  if (/\b(?:balances?|everything|all of (?:it|them)|lahat)\b/i.test(said)) return "unclear";
  return null;
}

/**
 * "I mean subscription": the last message again, with this in place of what
 * it got wrong. The words after "I mean", or null when it is not one.
 */
export function meantInstead(text: string): string | null {
  const said = text.trim().replace(/[.!]+$/, "");
  const m = /^(?:no[,.]?\s+|sorry[,.]?\s+|oh[,.]?\s+)?(?:i\s+mean(?:t)?|what\s+i\s+mean(?:t)?\s+(?:is|was)|i'?m\s+talking\s+about|i\s+was\s+talking\s+about|i\s+am\s+talking\s+about|(?:i'?m|i\s+am|i\s+was)\s+referring\s+to|ang\s+ibig\s+kong\s+sabihin(?:\s+ay)?)\s+(?:the\s+|my\s+|ang\s+)?(.{1,40})$/i.exec(said);
  // "I am referring to maya bank not maya": what was meant, without what was not.
  const meant = m?.[1]?.replace(/[\s,]+(?:not|hindi)\s+(?:the\s+|my\s+)?.+$/i, "").trim();
  if (!meant || meant.split(/\s+/).length > 4) return null;
  // "The other one" points at a row and names nothing: said into the last message it became a card for a bill with "other" in its name (28 December 2026).
  if (/^(?:(?:that|this|the|very)\s+)?(?:other|another|next|previous|first|second|third|fourth|fifth|last|one|it|that|this|them|those|these)(?:\s+(?:one|ones|entry|row|thing))?$/i.test(meant)) return null;
  return meant;
}

/**
 * The earlier message said again, with what was meant in place of the word
 * that was wrong: "I paid all my balances" and "subscription" is "I paid all
 * my subscription". The word replaced is the one after "all" or "my", where
 * the thing paid or bought is named; failing that, the meaning is added on.
 */
export function sayInstead(previous: string, meant: string, notMeant?: string | null): string {
  /*
   * The word said to be wrong, where the earlier message has it on its own:
   * "maya" becomes "maya bank", and a "maya" already inside "maya bank" is
   * left as it is.
   */
  if (notMeant && !new RegExp(`\\b${escapeRe(meant)}\\b`, "i").test(previous)) {
    const wrong = new RegExp(`\\b${escapeRe(notMeant)}\\b`, "i");
    if (wrong.test(previous)) return previous.replace(wrong, meant);
  }
  const all = /\b((?:all|every|each|lahat)\s+(?:of\s+)?(?:my\s+|the\s+|ng\s+)?)([a-z][\w-]*)/i;
  if (all.test(previous)) return previous.replace(all, (_, lead: string) => `${lead}${meant}`);
  const mine = [...previous.matchAll(/\bmy\s+([a-z][\w-]*)/gi)].pop();
  if (mine?.index !== undefined) {
    const at = mine.index + mine[0].length - (mine[1]?.length ?? 0);
    return `${previous.slice(0, at)}${meant}${previous.slice(at + (mine[1]?.length ?? 0))}`;
  }
  return `${previous.replace(/[.!]+$/, "")}, ${meant}`;
}

/**
 * Asking whether there is money for something, or saying it was a question.
 *
 * The owner, 27 September 2026: "so with my current balance, what can I
 * afford", "I need gas for tommorrow can I affored it? with my current
 * balance not with the budget", "I am asking not adding ledger". None opens
 * with a question word, so each went to the entry reader, found nothing, and
 * was asked "How much was it?", six times over (`affordAsk.ts`).
 */
const ASKING_ANYWHERE =
  /\b(?:afford|affored|aford|kaya ko ba|do i have enough|what can i (?:buy|get|spend|afford)|how much (?:can|could|should) i|can i spare|i am asking|i'?m asking|just asking|not adding|it'?s a question|this is a question|based on (?:my )?(?:current )?balance|not (?:with |on )?(?:the |my )?budget)\b|\bcan i\s*\??\s*$/i;

/**
 * Asking how, or what if, wherever in the sentence it is.
 *
 * 2 October 2026: "if I recieved my salary woth 10k today how can I budget
 * it? maya" ends with the wallet, not the question mark, and opens with
 * "if", so it was read as ₱10,000.00 of income, twice, and the owner wrote
 * "//I am asking" both times. A question mark with a word or three after it
 * is still the end of a question.
 */
const HOW_OR_IF =
  /\bhow (?:can|could|should|do|would|will|to) (?:i|we)\b|\bwhat (?:should|would|can|could) i do\b|^\s*(?:if|kung)\s+(?:i|ako)\b[^.]*\b(?:how|what|should|can|could|would|will|ba)\b|\?(?=\s*(?:[^\s?\d]+\s*){1,3}$)/i;

/**
 * Asking, in the shapes the owner's record shows the reader missing, scored
 * against every sentence they sent (3 October 2026): "so if the night comes
 * what happens", "rate your self how advanced are you", "hw much i spnt on
 * gas last wek", "magkano nagastos ko sa pagkain nung august?".
 */
const ASKED_ELSEWHERE =
  /\bwhat (?:happens|will happen|would happen|happened to)\b|\bhow (?:advanced|good|smart|much|many|long|often|far)\b|\b(?:hw|hwo|hoe|hm|haw) (?:much|many)\b|\b(?:magkano|ilan|bakit|paano|kailan|saan napunta)\b|^\s*(?:ano|anong|alin|sino|pwede ba|kaya ba)\b|^\s*(?:rate|grade|describe|explain|summari[sz]e)\b/i;

/**
 * A plan, not money that moved: "I will spend 1000 today for my school"
 * (answered "Thats a question"), "I'm planning to go to the beach today ang
 * spen 500 for food". Saying it will happen records nothing; a past verb in
 * the same sentence ("I paid 500 and will pay the rest") is still an entry,
 * and "I want to add 500 food" is an order to record it.
 */
/*
 * Said before it happens. 4 October 2026: "I will be spending 1000 cash" was
 * answered with a PHP 1,000.00 card. "im" without the apostrophe, a bare
 * "planning to" or "about to", "will be", and the Filipino future ("bibili",
 * "gagastos", "magbabayad": the first syllable said twice) are plans too, and
 * so is money said for later, tomorrow or next week with nothing done yet.
 */
const PLANNED =
  /\b(?:i(?:'ll| will| shall)|i(?: am|'m|m) (?:going|planning|thinking of|about) to|i(?: am|'m|m) (?:planning|thinking)|i plan to|i want to|i wanna|i would like to|i intend to|will be (?:spending|paying|buying|sending|using|getting)|(?:planning|about|going) to (?:spend|pay|buy|send|use|get|withdraw|transfer|lend|borrow)|gonna|balak ko|plano ko|gusto ko(?:ng)?|(?:bibili|gagastos|gagastusin|magbabayad|babayaran|babayad|magpapadala|ipapadala|magwi-?withdraw|mangungutang|uutang|magpapautang|kakain)\b|(?:later|tomorrow|tmrw|tonight|next (?:week|month)|mamaya|bukas|mamayang gabi|sa susunod)\b)\b(?!\s+(?:add|record|log|save|enter|input|put|note|delete|remove|restore|edit|change|fix|move)\b)/i;
const MOVED = /\b(?:spent|paid|bought|received|recieved|got|sent|transferred|withdrew|withdrawn|earned|borrowed|lent|loaned|gave|deposited|cashed|nagbayad|bumili|binili|nagastos|natanggap|ginastos|umutang|nangutang|inutang|nagpadala|nagbigay)\b/i;

export function isPlan(text: string): boolean {
  return PLANNED.test(text) && !MOVED.test(text);
}

/**
 * Money that has moved, said with its figure and nothing asked: "I spent
 * 1000 cash", "bought load 100 gcash". Plain enough that no model is needed
 * to say it is an entry, so the chat skips that round trip and goes straight
 * to the model that reads the entry (4 October 2026: the wait before every
 * answer). A word that changes or removes something, or a question, is
 * never plain.
 */
/*
 * The present tense, said as a record: "I buy food 100", "pay wifi 999 gcash".
 * Not in MOVED, which also decides what is a plan: "I will buy shoes" must
 * stay a plan. Here it counts only with nothing future or supposed in the
 * sentence. "I buy food 100" waited 25 seconds on a sorting call it never
 * needed (10 November 2026).
 */
const DOING = /\b(?:buy|buys|pay|pays|spend|spends|receive|receives|send|sends|withdraw|deposit|bili|bayad|gastos)\b/i;
const NOT_YET = /\b(?:will|shall|gonna|going\s+to|want|need|should|could|would|can|if|kung|maybe|baka|later|tomorrow|next|soon|bukas|mamaya)\b/i;

export function plainlyDone(text: string): boolean {
  const t = text.trim();
  return (
    (MOVED.test(t) || MOVED.test(everydayVerbs(t)) || (DOING.test(t) && !PLANNED.test(t) && !NOT_YET.test(t))) &&
    /\d/.test(t) &&
    t.split(/\s+/).length <= 14 &&
    !isQuestion(t) &&
    !/\b(?:delete|remove|restore|edit|change|wrong|instead|undo|bin|budget|not|hindi|mali)\b/i.test(t)
  );
}

/**
 * Putting right what the assistant understood: "I said 250 not 450", "I
 * meant 250", "no, 250 not 450". The owner, 4 October 2026, after the
 * answer to a weekly plan took 250 and 200 for 450: "I said 250 not 450"
 * became a Spending card of PHP 250.00 described "said not". With no card
 * on screen to correct, it is the conversation being corrected, and the
 * model answers it again.
 */
export function correctsWhatWasSaid(text: string): boolean {
  const t = text.trim().toLowerCase();
  if (!t || t.split(/\s+/).length > 16) return false;
  // A figure being put right, and nothing to do: "I said delete it" is a delete, and its own rules read it.
  if (!/\d/.test(t) || /\b(?:delete|discard|remove|restore|bring back|add|edit|change|bin|undo|cancel|record|save)\b/.test(t)) return false;
  return (
    /^(?:no[,.!]?\s+|nope[,.!]?\s+|hindi[,.!]?\s+|wait[,.!]?\s+)?(?:i\s+(?:said|meant|mean|told you|was saying)|i'?m saying|what i (?:said|meant)|sabi ko)\b/.test(t) ||
    /^(?:no[,.!]?\s+|hindi[,.!]?\s+)?(?:it'?s\s+|its\s+|it is\s+)?(?:php\s*|₱)?\d[\d,.]*k?\s+(?:not|hindi)\s+(?:php\s*|₱)?\d/.test(t)
  );
}

export function isQuestion(text: string): boolean {
  /**
   * Leading punctuation is not part of the question.
   *
   * ". how is this week going" was typed for real and read as nothing,
   * because `ASKING` is anchored to the start of the sentence and the start
   * was a full stop. A stray character before the first word changes nothing
   * about what was asked.
   */
  const trimmed = text.trim().replace(/^[^a-z0-9]+/i, "");
  if (!trimmed) return true;
  return (
    trimmed.endsWith("?") ||
    askedThenSaid(trimmed) ||
    asks(trimmed) ||
    REQUESTING.test(asHappened(trimmed)) ||
    ADVICE.test(trimmed) ||
    ASKING_ANYWHERE.test(trimmed) ||
    HOW_OR_IF.test(trimmed) ||
    ASKED_ELSEWHERE.test(trimmed) ||
    isPlan(trimmed) ||
    namesTheMost(trimmed)
  );
}

/**
 * "Biggest single thing I bought in 2026", "cheapest purchase last month":
 * one entry looked for by its size, with no asking word and no amount. "I
 * bought" in it read as a payment made, and it was asked how much it was (1
 * January 2027).
 */
const namesTheMost = (t: string): boolean =>
  /^(?:(?:so|and|ok(?:ay)?|my|the|our)\s+)*(?:(?:single|one|top)\s+)?(?:biggest|largest|priciest|costliest|highest|cheapest|smallest|lowest|(?:most|least)\s+expensive)\s+(?:(?:single|one|ever)\s+)?(?:thing|item|purchase|buy|expense|entry|transaction|payment|spending|income|transfer|day|week|month|bill)s?\b/i.test(t) &&
  !/\d/.test(t.replace(/\b20\d{2}\b/g, ""));

/**
 * A question, then a sentence of what it is about, with no money in either.
 *
 * The owner, 5 October 2026, after "How much gas can I use?" was answered
 * PHP 250.00: "Thats apply today or this week? A gas can last a week or 4
 * days". The question mark was mid-message, so the whole was not a question,
 * and it was cut in two and offered as a Parking card and a Gas card, both
 * with no amount. A question followed by its context is still a question.
 * A figure that is money ("is that right? I paid 300 for gas") is left to
 * the entry reader; a count of days, weeks or litres is not money.
 */
export function askedThenSaid(text: string): boolean {
  const trimmed = text.trim();
  if (!/\?\s*\S/.test(trimmed)) return false;
  const withoutCounts = trimmed.replace(
    /\b\d+(?:\.\d+)?\s*(?:days?|weeks?|wks?|months?|mos?|years?|yrs?|hours?|hrs?|minutes?|mins?|times?|x|liters?|litres?|l|km|kms|kilometers?|pcs|pieces?|people|persons?|pax|meals?|%)(?![a-z])/gi,
    " ",
  );
  return !/\d/.test(withoutCounts) && !HAPPENED.test(trimmed);
}

/**
 * How many entries are sitting inside a message that is not one.
 *
 * ── What this is for ───────────────────────────────────────────────────────
 *
 * A message can be both. Live, 20 September 2026: thirty purchases in
 * Taglish, then "pakisagot din: magkano lahat ng ginastos ko". It ends in a
 * question, so it was answered, and the thirty entries were dropped without a
 * word. Losing an entry the owner typed is the worst thing this app does, and
 * a question mark at the end is not a reason to do it.
 *
 * Deliberately conservative. Every piece must carry a figure and a verb that
 * moves money before it counts, so "how much did I spend on food in August,
 * about 3000 I think" is one loose figure in a question and not an entry. The
 * caller only acts on two or more, because one is almost always the question
 * talking about itself.
 */
export function entriesInside(text: string): number {
  const pieces = text
    .split(/[\n.;]+|\b(?:then|tapos|after that|and also|at saka)\b/i)
    .map((piece) => piece.trim())
    .filter((piece) => piece.length > 0);

  return pieces.filter((piece) => HAPPENED.test(piece) && AMOUNT.test(piece)).length;
}

/**
 * "Yes, add them": an answer to the offer, and nothing else.
 *
 * Short and explicit on purpose. This runs before everything, so a phrase
 * that could be an entry of its own must not match it.
 */
export function wantsThoseEntries(text: string): boolean {
  return /^\s*(?:yes[,!. ]*)?(?:please[,!. ]*)?(?:go ahead[,!. ]*)?(?:add|log|save|record|i-?add|ilagay|isave)(?:\s+(?:them|those|these|all|lahat|it|the entries|the rest))?(?:\s+(?:mo|na|please|po))*\s*[.!]?\s*$/i.test(
    text,
  );
}

/**
 * A message that explains rather than states.
 *
 * The owner, 27 September 2026, wrote two careful messages about their
 * mother's ₱40,000: several paragraphs, a dozen figures, what was theirs and
 * what was a plan. The device's shortcuts read single sentences, and they
 * read these by their words: one as "check my GCash balance" because it said
 * the wallet and a figure, the other as "set September's bills budget to
 * ₱40,000". A message like that is for the model, which reads it whole; only
 * its first line is offered to the shortcuts, since a balance question with
 * the history pasted under it starts the same way.
 */
export function isEssay(text: string): boolean {
  const figures = new Set(
    (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((x) => x.replace(/,/g, "")).filter((x) => Number(x) >= 100),
  );
  const lines = text.split(/\n+/).filter((l) => l.trim()).length;
  return text.length > 320 || lines >= 5 || figures.size >= 4;
}

/**
 * A long text pasted in from somewhere else: another assistant's plan, an
 * article, a letter. It speaks to "you", at length, and holds no list of
 * entries.
 *
 * The chat's readers look for one short sentence each, and somewhere in
 * several paragraphs is a sentence for nearly all of them: one pasted plan
 * was taken for a change to the budget, then for an edit of an entry, then
 * for a backup (22 and 23 December 2026). So it goes to none of them.
 */
export function isPastedText(text: string): boolean {
  if (text.length <= 900 || entriesInside(text) >= 2) return false;
  return (text.match(/\b(?:you|your|yours|you're|you'll|you've)\b/gi) ?? []).length >= 5;
}

/**
 * The entry an answer worked out, on its own line: "Entry: Revenue PHP 6.25,
 * Bank interest, into Maya Bank (Personal savings)". The chat is told to end
 * such an answer with one (ai.ts), and the panel offers it as a card.
 */
export function entryLineIn(text: string): string {
  const found = /^\s*(?:[-*]\s*)?\**entry\**\s*:\s*(.+?)\s*$/im.exec(text);
  return found?.[1]?.replace(/\*\*/g, "").trim() ?? "";
}

/** What a correction says was not meant: "maya" in "I am referring to maya bank not maya". */
export function notMeantIn(text: string): string | null {
  const m = /[\s,]+(?:not|hindi)\s+(?:the\s+|my\s+)?([a-z][\w ()-]{0,30}?)\s*[.!]?\s*$/i.exec(text.trim());
  return m?.[1]?.trim() || null;
}

const escapeRe = (v: string): string => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * "Thats a question", "I am asking", "it's a question, read it": saying the
 * message before was a question, with nothing new in it.
 *
 * The owner, 5 and 6 October 2026, each time straight after a question was
 * read as something else (a chart, a card, a change to Settings). Once the
 * model happened to answer the question before; once it answered "Sure, what
 * would you like to know?". The question is the message before, so that is
 * what is answered. "THATWS A QUESTION" too, a slip of the thumb on a phone
 * keyboard, answered "Sure, what would you like to know?" (backup of 7
 * October 2026).
 */
const SAYS_IT_WAS_A_QUESTION =
  /^\s*(?:no[,.!]?\s+|hindi[,.!]?\s+|bro[,.!]?\s+|wait[,.!]?\s+)?(?:(?:please\s+|pls\s+)?(?:try|read|answer)(?:\s+(?:it|that|me))?(?:\s+again)?[,.!]?\s+)?(?:(?:(?:that'?w?s|thats|that\s+is|that\s+was|that|it'?s|its|it\s+is|it\s+was|this\s+is|i\s+said|i\s+asked)\s+)?(?:an?\s+|my\s+)?(?:questions?|tanong(?:\s+(?:lang|yan|ko))?)|(?:i'?m|im|i\s+am|i\s+was|just)\s+(?:just\s+)?asking(?:\s+(?:you|the\s+ai|the\s+assistant))?(?:\s+(?:an?\s+)?questions?)?|i\s+(?:just\s+|only\s+)?asked(?:\s+(?:you|an?\s+questions?))?|nagtatanong(?:\s+(?:ako|lang))*)\b(?:[\s,.!]+(?:(?:to|for)\s+(?:the\s+)?(?:ai|assistant|model|bot|chatbot|you)|read\s+it(?:\s+(?:again|properly|carefully))?|answer\s+(?:it|me)(?:\s+(?:again|properly))?|try\s+(?:it\s+)?again|not\s+an?\s+[a-z]+|not\s+adding(?:\s+(?:an?\s+)?(?:entry|ledger))?|please|pls|po|lang|lol|again|bro|naman|nga|ha|ok|okay))*\s*[.!?]*\s*$/i;

/** "That's a statement", "I was just saying": the last message was a remark, never a request for a file or an entry (12 October 2026 audit). */
const SAYS_IT_WAS_A_STATEMENT =
  /^\s*(?:no[,.!]?\s+|hindi[,.!]?\s+|bro[,.!]?\s+|wait[,.!]?\s+)?(?:(?:that'?w?s|thats|that\s+is|that\s+was|it'?s|its|it\s+is|it\s+was)\s+(?:just\s+)?(?:a\s+|my\s+)?(?:statement|remark|comment|opinion)|i\s+was\s+(?:just\s+)?(?:saying|commenting|telling\s+you)|(?:that'?s|thats|it'?s|its)\s+not\s+a\s+(?:question|request|command))\b(?:[\s,.!]+(?:not\s+an?\s+[a-z]+|please|pls|po|lang|lol|bro|naman|nga|ha|ok|okay))*\s*[.!?]*\s*$/i;

export function saysItWasAStatement(text: string): boolean {
  const t = text.trim();
  return t.split(/\s+/).length <= 10 && SAYS_IT_WAS_A_STATEMENT.test(t);
}

export function saysItWasAQuestion(text: string): boolean {
  // "Dont setup anything. I'm just asking": the refusal said first (owner, 22 December 2026).
  const t = text
    .trim()
    .replace(/^(?:please\s+|pls\s+|no[,.!]?\s+|hey[,.!]?\s+)?(?:don'?t|do\s+not|huwag|wag)\s+(?:mo\s+)?(?:set\s*-?up|add|save|make|create|do|plan|put|record|enter|log)(?:\s+(?:up|anything|any|it|that|this|a|an|the|plans?|entry|entries|cards?|yet|muna|please))*[\s.,!;]+(?:and\s+|coz\s+|cause\s+|because\s+|kasi\s+)?(?=\S)/i, "");
  return t.split(/\s+/).length <= 10 && SAYS_IT_WAS_A_QUESTION.test(t);
}
