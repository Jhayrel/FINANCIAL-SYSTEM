/**
 * An entry this device reads with certainty, so no model is waited on.
 *
 * ── Why ────────────────────────────────────────────────────────────────────
 *
 * The owner, 10 November 2026: "I buy food 100" took 25 seconds to become a
 * card. It waited on two model calls in turn: one to sort the message ("buy"
 * was not a word for money that has moved, so it was not plainly an entry),
 * then one to read it, three models raced and the stronger held for. The
 * card that came back was the one this device reads in a millisecond: Food,
 * the amount said, from Cash, today.
 *
 * Cards are the device's (the AI-first rule of 28 September 2026 is for
 * answers; "actions stay the device's"), and the owner checks every card
 * before it is added. So a message this device reads whole makes its card at
 * once. "Whole" is strict, because a quick wrong card is worse than a slow
 * right one:
 *
 * - one entry, typed, said as done, never a question, a plan or a what-if;
 * - one figure, the amount, and no other number;
 * - money out or in with its kind named in the words ("food" for Food, or a
 *   word the owner's own entries of that kind use), and its wallet; never a
 *   transfer, which often carries a fee the words leave out;
 * - no debt, nothing on someone's behalf, no run of days;
 * - and every word accounted for: the verb, the kind, the wallet, the day,
 *   and the small words between. A word left over that only describes it
 *   ("turon in sm") goes in the description; one that may be a person, or
 *   another kind, or may change whose money it is ("for mom", "split with
 *   Ana") and the model reads it, as before.
 *
 * ── Replayed ───────────────────────────────────────────────────────────────
 *
 * On 1 January 2027 every message that had become one saved entry was read
 * again by this device alone: many of them had waited on the model for the
 * card this reading had right.
 */
import { itemHintIn, kindForHint } from "./filipino";
import { carriesIdentifier, withoutIdentifiers } from "./identifiers";
import { isPlan, isQuestion } from "./intent";
import { withoutDayWords } from "./dayWords";
import { withoutDays } from "./money";
import { readEntry, splitEntries, withoutShopNumbers } from "./readEntry";
import { feeBeside } from "./shorthand";
import type { IsoDate, ReferenceLists, Transaction } from "./types";

/** How a sentence says money moved, now or before, in either language. */
const VERBS = new Set(
  (
    "buy buys buying bought purchase purchased spend spends spent pay pays paid receive receives received recieved got get gets earned earn " +
    "send sends sent transfer transfers transferred withdraw withdrew withdrawn withdrawal deposit deposited cashed ate eat eating " +
    "took take rode ride grabbed had have hailed caught tipped shopped used use " +
    "bili bumili binili bumibili bayad nagbayad binayaran gastos nagastos ginastos gumastos natanggap tanggap nagpadala padala"
  ).split(" "),
);

/** The small words between, and the ways of saying a day that has been. */
const FILLER = new Set(
  (
    "i i've ive me my mine a an the some of for on in at to with using via from into by worth pesos peso php p just already also and " +
    "today now this morning afternoon evening tonight yesterday last night ago earlier way fee fees transaction charge " +
    "monday tuesday wednesday thursday friday saturday sunday mon tue tues wed thu thurs fri sat sun week day days " +
    "january february march april may june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec " +
    "ako ko ng sa na po ang si kay para gamit galing kanina ngayon kahapon kagabi umaga hapon gabi lang"
  ).split(" "),
);

/** Saying it has not happened yet, or might not. */
const NOT_DONE = /\b(?:will|gonna|going\s+to|plan\w*|tomorrow|later|next|soon|bukas|mamaya|if|kung|should|could|would|can|want|need|maybe|baka|not|didn'?t|don'?t|hindi|di|wala|half|split|each|per|every|then|tapos|at\s+saka|(?:a|this\s+coming)\s+(?:day|week|month|year)|monthly|weekly|daily)\b/i;

/**
 * Words that say whose money it is, or that it went another way than the
 * verb says. Left over, one of these may change the whole entry, so the
 * model reads it.
 */
const CHANGES_IT =
  /\b(?:back|refund\w*|return\w*|change|sukli|discount\w*|promo|free|voucher|points|cash\s?back|credit\w*|loan\w*|utang\w*|borrow\w*|hiram\w*|lend|lent|owes?|owed|debts?|share|instead|except|without|wrong|mistake\w*|cancel\w*|balance|total|remaining|left|behalf|abono|installment|down\s?payment|interest|their|his|her|nila|niya|kanila|unknown|budget|limit|allocat\w*|goal|entry|entries|is|was|were|less|more|than|under|over|below|above|most|max|other|another|make|set|put|move|restore|rescan|scan|undo|fix|update|correct|delete|edit|remove|show|find|search|look|check|see|details?|receipt)\b/i;

/** Somebody it went to who is nobody in particular: no name to ask about, so it is money sent. */
const SOMEONE = /\bto\s+(?:some(?:one|body)(?:\s+else)?|(?:my|a|the|our)\s+(?:friends?|classmates?|teacher|professor|seller|driver|rider|groupmates?|officemates?|neighbou?r)|the\s+(?:shop|store))\b/i;

/** Money sent, as its verb. */
const SENT = /^\s*(?:i\s+|we\s+)?(?:just\s+|also\s+)?(?:send|sent|transfer(?:red)?|gave|pass(?:ed)?)\b/i;

const words = (s: string): string[] => s.toLowerCase().split(/[^a-z0-9']+/).filter(Boolean);

/** How many words may be left that only describe it: "turon", "sm", "la union". */
const DESCRIBED_AT_MOST = 5;

export function certainEntry(text: string, transactions: readonly Transaction[], reference: ReferenceLists, asOf: IsoDate): boolean {
  // "Way back Oct 22" is a day, and "711" beside another figure is the shop.
  const typed = text.trim();
  if (confirmed(typed, transactions, reference, asOf)) return true;
  const t = feeBeside(typed.replace(/[.!]+$/, "").replace(/\bway\s+back\b/gi, "way"));
  if (!t || t.length > 120 || /[?\n;]/.test(t) || isQuestion(t) || isPlan(t) || NOT_DONE.test(t)) return false;
  if (splitEntries(t).length !== 1) return false;
  const all = words(t);
  if (all.length > 20) return false;
  /*
   * One figure, the amount: "food 100", never "food 100 50". The day it was,
   * and the number in a shop's name, are not figures: "90 in Wallet B 711
   * yesterday" and "80 on load last dec 9" each waited on the model for a
   * card this reading had right (1 January 2027). A fee, said as one, is the
   * second.
   */
  const counted = withoutDays(withoutDayWords(withoutShopNumbers(t)));
  // A bare 711 or 247 with no other figure is the price or the shop, and only asking tells which.
  if (/(?<![\d,.])\b(?:711|247)\b(?![.,]\d)/.test(t) && !/\d/.test(counted.replace(/\b(?:711|247)\b/g, " "))) return false;
  const numbers = counted.match(/\d[\d,]*(?:\.\d+)?|(?<!\d)\.\d+/g) ?? [];
  // A comma with one figure is a pause ("food, balot yesterday 100"); with two it may be a second entry.
  if (numbers.length > 2 || (numbers.length > 1 && /,(?!\d{3}\b)/.test(t))) return false;
  const read = readEntry(t, transactions, reference, asOf);
  if (!read.worthOffering || read.readsAsDebt || read.passThrough || read.interestUnstated) return false;
  const d = read.draft;
  if (!d.amount || d.amount <= 0 || d.coversTo || d.date > asOf) return false;
  const feeSaid = d.fee > 0 && /\bfees?\b|\bcharge\b/i.test(t);
  if (numbers.length === 2 && !(d.flow !== "Revenue" && feeSaid)) return false;
  // "And" joins a fee to its amount, or two things: the second is the model's.
  if (/\band\b/i.test(t) && !(feeSaid && /\band\s+(?:a\s+)?(?:\d[\d.,]*\s*(?:pesos?|php)?\s*(?:transaction\s+|transfer\s+)?(?:fee|charge))/i.test(t))) return false;
  /*
   * A transfer between two of their own accounts, both named, with its fee
   * said, or with no fee to say: out of savings into a wallet, or between
   * two of one bank's own. A GCash to Maya transfer with its fee said took 29
   * seconds and one out of Maya savings 35, each waiting on
   * the model for what the words said whole (owner's 26 November chat). A
   * transfer with no fee said, between wallets that charge one, still goes
   * to the model, which asks.
   */
  const accounts = [...reference.wallets, ...reference.savings];
  const ownEnds = d.flow === "Transfer" && accounts.includes(d.fromWallet) && accounts.includes(d.toWallet) && d.fromWallet !== d.toWallet;
  const noFee = ownEnds && (reference.savings.includes(d.fromWallet) || reference.savings.includes(d.toWallet));
  const transferWhole = ownEnds && (d.fee > 0 || noFee);
  // Sent to nobody in particular, from an account of theirs, with its fee: 32 seconds of waiting on 31 December 2026.
  const sentWhole = d.flow === "Transfer" && !d.toWallet.trim() && accounts.includes(d.fromWallet) && feeSaid && SENT.test(t) && SOMEONE.test(t);
  // Money out or in, or a transfer said whole.
  if (d.flow === "Spending" ? !d.fromWallet.trim() || !d.item.trim() : d.flow === "Revenue" ? !d.toWallet.trim() || !d.item.trim() : !transferWhole && !sentWhole) return false;
  // Every word accounted for: an account's name as one word too ("mayabank" for Maya Bank), and "fee".
  const joined = accounts.flatMap((a) => [a.toLowerCase().replace(/\s*\([^)]*\)/g, "").replace(/[^a-z0-9]+/g, "")]);
  const own = new Set([...words(d.item), ...words(d.fromWallet), ...words(d.toWallet), ...words(d.category), ...joined]);
  const sameKind = transactions.filter((r) => r.item.trim().toLowerCase() === d.item.trim().toLowerCase()).map((r) => ` ${words(`${r.description} ${r.notes}`).join(" ")} `);
  const others = transactions.filter((r) => r.type === d.flow && r.item.trim() !== "" && r.item.trim().toLowerCase() !== d.item.trim().toLowerCase()).map((r) => ` ${words(r.description).join(" ")} `);
  // Used for it, and not as often for another: "from my uncle" is an allowance as well as a gift, so that is the model's.
  const usedForIt = (w: string): boolean => {
    if (d.item.trim() === "" || w.length < 3) return false;
    const mine = sameKind.filter((s) => s.includes(` ${w} `)).length;
    return mine >= 2 && (d.flow !== "Revenue" || mine > others.filter((s) => s.includes(` ${w} `)).length);
  };
  // The everyday word that names the kind is the kind said: "jeep" for Travel, "lunch" for Food (`filipino.ts`).
  const kindOf = (w: string): string => kindForHint(itemHintIn(w), reference.spendingTypes, w);
  // Two words that name it together: "milk tea".
  const pairs = new Set(all.flatMap((w, i) => (i > 0 && d.flow === "Spending" && kindOf(`${all[i - 1]} ${w}`) === d.item && kindOf(`${all[i - 1]} ${w}`) !== "" && kindOf(all[i - 1]!) === "" && kindOf(w) === "" ? [all[i - 1]!, w] : [])));
  const saysKind = (w: string): boolean => d.flow === "Spending" && (kindOf(w) === d.item || pairs.has(w));
  const plain = sentWhole ? t.replace(SOMEONE, " ") : t;
  const left = words(plain).filter((w) => !/^\d/.test(w) && !VERBS.has(w) && !FILLER.has(w) && !own.has(w) && !usedForIt(w) && !saysKind(w));
  if (left.length === 0) return true;
  /*
   * Words left over that only describe it: "turon in sm", "711". Its kind has
   * to be in the words all the same, so nothing is filed by a guess, and none
   * of what is left may be a person, another of their kinds, or a word that
   * changes whose money it is.
   */
  if (left.length > DESCRIBED_AT_MOST || CHANGES_IT.test(plain.replace(/\b(?:cash|savings)\b/gi, " "))) return false;
  const kindSaid = sentWhole || all.some((w) => words(d.item).some((i) => i === w && !FILLER.has(w)) || (!VERBS.has(w) && saysKind(w)) || (!VERBS.has(w) && !FILLER.has(w) && !accounts.some((a) => words(a).includes(w)) && usedForIt(w)));
  if (!kindSaid || d.flow === "Revenue") return false;
  const otherKinds = new Set([...reference.spendingTypes.map((k) => k.name), ...reference.bills, ...reference.subscriptions].filter((k) => k !== d.item).flatMap(words).filter((w) => w.length > 2));
  if (left.some((w) => otherKinds.has(w) || (kindOf(w) !== "" && kindOf(w) !== d.item))) return false;
  // "Ana paid food 200": another did it.
  const said = words(plain);
  if (said.some((w, i) => left.includes(w) && VERBS.has(said[i + 1] ?? ""))) return false;
  // "for my cousin", "with Ana": somebody, until the model says otherwise.
  const after = /\b(?:for|with|to|by|kay|para\s+kay|kasama|of)\s+(?:my\s+|the\s+|a\s+|our\s+)?([a-z']+)/gi;
  for (const m of plain.matchAll(after)) if (left.includes((m[1] ?? "").toLowerCase()) && !(sentWhole && /\bfor\b/i.test(m[0]))) return false;
  return true;
}

/**
 * A wallet's own message, pasted: "Success! You paid PHP120.00 at ...",
 * "You withdrew PHP515.00 from ...". It is written by a machine and always
 * the same way, with one figure once its account, reference and balance are
 * taken out, so a kind and a wallet read from it are read whole. Each waited
 * on the model all the same.
 */
function confirmed(text: string, transactions: readonly Transaction[], reference: ReferenceLists, asOf: IsoDate): boolean {
  if (text.length > 320 || !carriesIdentifier(text) || !/^\s*(?:success\w*[!.,:]?\s*)?you(?:'ve|\s+have)?\s+(?:successfully\s+)?(?:paid|withdrew|withdrawn|sent|bought|purchased|loaded)\b/i.test(text)) return false;
  if (/[?]/.test(text) || (withoutIdentifiers(text).match(/(?:php|₱)\s?\d/gi) ?? []).length !== 1) return false;
  const read = readEntry(text, transactions, reference, asOf);
  const d = read.draft;
  if (!read.worthOffering || read.readsAsDebt || read.passThrough || !d.amount || d.amount <= 0 || d.date > asOf) return false;
  if (d.flow === "Spending") return d.item.trim() !== "" && d.fromWallet.trim() !== "";
  const accounts = [...reference.wallets, ...reference.savings];
  return d.flow === "Transfer" && accounts.includes(d.fromWallet) && accounts.includes(d.toWallet) && d.fromWallet !== d.toWallet;
}
