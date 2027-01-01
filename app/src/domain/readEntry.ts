/**
 * Reading an entry out of a sentence, on this device, with no model at all.
 *
 * ── Why this exists ───────────────────────────────────────────────────────
 *
 * "I paid spotify" came back with "I cannot read your question without the
 * model". Every part of that sentence is answerable from the ledger: Spotify
 * is a subscription, it is usually paid from a particular wallet, it is
 * usually the same amount. The model added nothing and its absence broke the
 * whole thing.
 *
 * So the sentence is read here first. It is instant, it costs nothing, it
 * works with the model switched off or the provider rate limited, and it is
 * more reliable than a free model at exactly this job, because it is reading
 * the owner's own ledger rather than guessing at English.
 *
 * The model is still called when this finds too little: a receipt photo, or a
 * sentence with a description worth keeping. This is the floor, not the
 * ceiling.
 *
 * ── What it will not do ───────────────────────────────────────────────────
 *
 * Invent an amount, or invent a wallet. A blank stays blank and becomes a
 * question (`domain/capture.ts`). Debt is never produced: the credit line and
 * the effect cannot be read off a sentence, and getting either wrong misfiles
 * borrowing as spending.
 */

import { saidApart } from "./saidApart";
import { movesApart } from "./betweenAccounts";
import { kindInstead, saidUnder } from "./saidUnder";
import { walletBalance } from "./balances";
import { withoutPlanClause } from "./planClause";
import { withDayWordsFixed } from "./typos";
import { formatMedium } from "./dates";
import { namesMoney, withoutCounts, withoutTotals } from "./entryTotals";
import { cashAndFee, cashWallet } from "./withdrawal";
import { paidTwoWays, splitRun } from "./entryRuns";
import { accountAtEnd, isJustName, oneAccount, oneDay, underHeadings, withoutOpeningDay } from "./entryShared";
import { everydayVerbs, NOT_A_NAME, paidBackSomeone } from "./everydayVerbs";
import { daysBackIn, incomeKindMeant, itemHintIn, kindForHint, kindMeant, waterToDrink, weakHintIn } from "./filipino";
import { emptyDraft, itemsFor, withDebtEffect, type Draft, type Flow } from "./entry";
import { WAIVE, actsAsDebt, payBackClauseAt, readBehalf, readDebtSentence, readPassThrough } from "./debtSentence";
import type { Blank } from "./capture";
import { behalfFor } from "./behalfFor";
import { forgotWhere } from "./forgotWhere";
import { brokenDown, withoutForeign, workedEntry } from "./entrySums";
import { makeDebtId } from "./debt";
import { inferFromHistory, itemFromHistory } from "./infer";
import { centavosInWords } from "./numberWords";
import { readMoney } from "./proposal";
import { formatMoney, MAX_MONEY, parseAmount, withoutDays } from "./money";
import { amountsWritten, chargedOnTheMove, feeBeside } from "./shorthand";
import { spentAfter } from "./spentIt";
import { withoutModelNumbers } from "./modelNumbers";
import { dayFromWords, dayOfMonth, monthDayIn, MONTH_OF, withoutDayWords } from "./dayWords";
import { carriesIdentifier, withoutIdentifiers } from "./identifiers";
import { isAdvice, saysItHappened, spentBySomeoneElse, talksRate } from "./intent";
import type { IsoDate, ReferenceLists, Transaction, TransactionStatus } from "./types";

export interface ReadEntry {
  readonly draft: Draft;
  /** Why each field is what it is, for the card. */
  readonly because: readonly string[];
  /** True when enough was found to be worth showing at all. */
  readonly worthOffering: boolean;
  /** Blanks that are blank on purpose, so nothing asks about them. */
  readonly settled: readonly Blank[];
  /**
   * The sentence is about borrowing or repaying.
   *
   * Never turned into a row: a debt movement needs the credit line and
   * whether it is a draw, a repayment, interest or a write-off, and reading
   * either wrong misfiles borrowing as spending. That is the exact mistake
   * that put PHP 5,450 of borrowed money into the income line for eight
   * months. The caller says so and points at the form.
   */
  readonly readsAsDebt: boolean;
  /**
   * Bought with a credit line: what it bought, as a spend from the wallet
   * the borrowing lands in, dated with it. The chat offers it beside the
   * borrowing card (`debtSentence.ts`, bought).
   */
  readonly boughtWith?: Draft | undefined;
  /**
   * A debt payment said to include interest, with no figure for it: "I paid
   * 1000 including its interest". The chat asks for the figure off the bill
   * rather than assuming a rate.
   */
  readonly interestUnstated?: boolean | undefined;
  /** The interest said is part of the payment's amount (`withInterestInside`). */
  readonly interestInside?: boolean | undefined;
  /** Money passing through for someone else, when the sentence says so. */
  readonly passThrough?: "held" | "fronted" | null | undefined;
  /**
   * Which fields the sentence said in so many words, as opposed to what was
   * filled in from the ledger's habits.
   *
   * 28 September 2026: "6 peosos unknown spending" came back "Cash, which
   * your message named". It named no wallet; Cash was the usual one for
   * Unknown, found in the history. And "revenue 14 pesos change of the
   * electric bill payment" was turned into Spending because "electric bill"
   * is an item in the history, over the model reading Revenue and the owner
   * saying "revenue". A guess from habit may fill a blank; it may not
   * overrule anything.
   */
  readonly named?: {
    readonly flow: boolean;
    readonly fromWallet: boolean;
    readonly toWallet: boolean;
    /** The one kind the sentence names word for word, or "" when it names none or several (`kindNamed`). */
    readonly item?: string;
  } | undefined;
}

/**
 * Money out, in either language.
 *
 * ── Why Tagalog is here and not treated as a separate mode ────────────────
 *
 * The owner types both, often in one sentence: "nag bayad ako ng tricycle 500
 * kanina cash gamit ko". Neither of those messages produced anything at all,
 * because not one word in them was a verb this file knew. From the outside
 * that reads as the app ignoring you, which is the failure hardest to report
 * and easiest to give up on.
 *
 * Filipino verbs carry their tense in a prefix rather than an ending, so the
 * stem is what matters: `bayad` covers nagbayad, binayaran and magbayad, and
 * `bili` covers bumili, binili and bibili. `bumuli` is here as its own word
 * because it is how the owner actually spells it, and a reader that only
 * accepts the dictionary spelling is a reader that fails on real typing.
 */
const SPENT =
  /\b(spent|spend|spending|paid|pay|paying|bought|buy|buying|purchased|purchase|ordered|renewed|topped up|top up|(?<=\b(?:i|we)\s)load|loaded|reloaded|treated|payed|apid|piad|spnt|add|bayad|nagbayad|binayaran|magbayad|bumili|bumuli|binili|bibili|umorder|gumastos|gastos|nagastos|nag-load|nagload|ate|eat|kumain|drank|uminom|donated|donate|nag-?donate|tithed|nawalan|nawala|lost(?=\s+(?:my\s+|the\s+|about\s+)?(?:₱|php\s*)?\d))\b/i;

/**
 * Money in, in either language.
 *
 * "credited to" is here and bare "credited" is not. Money credited *to* an
 * account is arriving, which is what a bank statement means by the word and
 * how "bank interest credited to maya 4.02" reads. "I credited 5000" is the
 * owner drawing on a credit line, which is borrowing, and that is matched
 * separately below.
 */
const GOT =
  /\b(revenue|income|sukli|cash ?back|cashback|refund|refunded|received|receive|recieved|recieve|recived|recive|got|earned|earn|earnd|easrn|earnt|collected|allowance|salary|paid me|pays me|sent me|send me|sends me|gave me|give me|gives me|credited to|natanggap|nakatanggap|tinanggap|nakuha|kumita|sahod|binigyan ako|pinadalhan ako)\b/i;

/** Something got at a price: "got a new case for 250". What is got in "got 300 for lunch" is the money itself. */
const GOT_A_THING =
  /\bgot\s+(?:(?:myself|me|us|her|him|them)\s+)?(?:(?:a|an|one|some|two|three|new|the|this)\s+|\d{1,2}\s*(?:x|pcs?|pieces?)?\s+(?=[a-z]))[^.\n]*?[a-z]{3,}[^.\n]*?\bfor\s+(?:only\s+|just\s+|like\s+|around\s+)?(?:₱|php\s*)?\d/i;
/** What is got when it is money: it came in, whatever it was for. */
const GOT_MONEY =
  /\b(?:refund\w*|salary|sweldo|allowance|bonus|cash\s?back|commission|payment|paid|interest|sukli|change|loan|prize|reward|tips?|money|pesos?|deposit|raffle|gcash\s+from|gift\s+money|scholarship|grant|incentive|dividend)\b|\bfrom\s+(?:my\s+)?(?:mom|mama|dad|papa|friend|boss|client|work|office|company|sister|brother|ate|kuya|tita|tito|lola|lolo)\b/i;

/**
 * Money in that no word above says: something sold, or money found. "sold my
 * old phone for 3500" and "found 100 pesos in my jacket" read as nothing at
 * all (22 December 2026 sweep).
 */
const SOLD_OR_FOUND = /\b(?:sold|nabenta|ibinenta|binenta|nakapulot|napulot|bonus|commission|sweldo)\b|\bfound\s+(?:(?:₱|php\s*)?\d|money\b|cash\b)/i;

/**
 * Money moved, or sent away.
 *
 * `gave` and `padala` are here because giving money away is a transfer out,
 * not a purchase: there is no item and no category, and the destination is
 * what decides whether it counts as spending. Income is tested first, so
 * "gave me 500" is still read as income.
 */
const MOVED =
  /\b(transferred|transfer|transfered|trasfer|tranfer|trasferred|moved|move|sent|send|gave|give|giving|padala|pinadala|nagpadala|magpadala|binigay|ibinigay|nagbigay|naglipat|inilipat|nag-withdraw|nagwithdraw|kinuha|cashed out|cash(?:ed)?[- ]?out|withdrew|withdraw|wihdraw|withraw|withdrawl|withdrawed|deposited|instapay|instapaid|took back|take back|took|brought back|put back|put(?=\s[^.]*?\b(?:in|into)\s+(?:my\s+|the\s+)?\w)|returned)\b/i;

/**
 * Borrowing and repaying, which this file refuses to guess at.
 *
 * Tested before everything else, so "I paid my credit card" is recognised as
 * debt rather than read as ordinary spending by the word "paid".
 */
const DEBT =
  /\b(debt|debts|dept|borrowed|borrow|borrowing|loan|loans|loaned|loaning|utang|nangutang|umutang|inutang|hulog|hulugan|credit card|credit line|installment|instalment|repaid|repay|repayment|interest|paid off|pay off|owe|owes|owed|owing|lent|lend|lending|pinautang|nagpautang|pautang|inutangan|paid me back|pay me back|paying me back|my credit|the credit|credit bill|credit payment)\b/i;

/**
 * Interest earned: a savings account, a time deposit, a bank paying you.
 *
 * "my maya savings earned 0.31 interest today" was read as debt, because
 * "interest" is a debt word. Interest a bank pays you is income, and on the
 * owner's own screen it arrives twice a day into savings. Only "bank
 * interest" was set aside before; now any interest said to be earned, or on
 * savings or a deposit, is income.
 */
const INTEREST_EARNED =
  /\b(earn\w*|received|receive|recieved|got|credited|kumita|natanggap)\b(?:[^.]|\.\d)*\binterest\b|\binterest\b(?:[^.]|\.\d)*\b(earn\w*|received|credited)\b|\b(savings?|saving|deposit|time deposit|td)\b(?:[^.]|\.\d)*\binterest\b|\binterest\b(?:[^.]|\.\d)*\b(savings?|deposit)\b|\binterest (earned|income)\b/i;

/**
 * Drawing on credit, said as "I credited".
 *
 * "i credited 5000 today and recieved it in maya" produced nothing at all:
 * no verb in it moves money, so there was no flow, no amount and no card.
 *
 * Deliberately narrow. A bare "credited" is the ordinary banking word for
 * money arriving, and "bank interest credited to maya" is income rather than
 * borrowing. It is only debt when the owner is the one doing the crediting,
 * which is what "I credited" says and what "credited to" does not.
 *
 * "I credit" too, with a figure or "again" after it, as the owner says it
 * (17 November 2026: "i credit 1000 today then paid then credited again").
 */
const CREDITED_MYSELF = /\b(?:i|we)\s+(?:just\s+|already\s+|also\s+)?(?:credited\b|credit(?=\s+(?:again\b|(?:₱|php\s*)?\d)))/i;

/**
 * Someone else, rather than another of your own pockets.
 *
 * ── Why this is read from the destination clause and nothing else ─────────
 *
 * It used to be tested against the whole sentence, so "I moved 500 from cash
 * to gcash for the store" looked like money given away because the word
 * "store" appeared somewhere in it. Whose pocket the money landed in is
 * decided by the words after "to". Nothing else in the sentence has an
 * opinion about it.
 */
const SOMEONE_ELSE =
  /\b(friend|friends|freind|freinds|frend|frends|fren|frnd|bestfriend|bff|tropa|jowa|gf|bf|kaibigan|barkada|mother|mom|mama|nanay|father|dad|papa|tatay|sister|ate|brother|kuya|cousin|pinsan|tita|tito|aunt|auntie|uncle|lola|lolo|grandma|grandpa|classmate|schoolmate|officemate|roommate|neighbou?r|landlord|landlady|teacher|driver|boss|seller|shop|store|vendor|rider|courier|girlfriend|boyfriend|wife|husband|someone|somebody|him|her|them|his|hers|their|theirs|beggars?|pulubi|homeless|stranger|church|charity|guard|waiter|waitress|barber|helper|yaya|nurse|priest|pastor|kid|kids|child|children)\b/i;

/**
 * A possessive that is not yours: "mama's gcash", "Jhayrel's maya".
 *
 * The apostrophe carries the whole meaning. "to gcash" is your Gcash and "to
 * mama's gcash" is not, and those are opposite entries: one is money moved
 * between your own pockets, where only the fee counts as spending, and the
 * other is money given away, where all of it does.
 */
const THEIR_POSSESSIVE = /\b(?!my\b|our\b)[\w-]+['’]s\b/i;

/**
 * Handing money to a person: "paid my friend", "gave her", "sent my mom".
 *
 * People only. A landlord, a seller, a shop or a driver is somebody you buy
 * from, and that is spending with a real item behind it. A friend or a
 * relative is not selling you anything, so there is no item to find and no
 * point looking for one.
 *
 * The person has to follow the verb closely, so "I paid Globe today, my
 * friend told me about the promo" stays a bill.
 */
const SENT_BY_RAIL = /\b(?:sent|send|nagpadala|nagsend|nag-send)\b.*\b(?:instapay|pesonet|qr\s*ph|bank\s+transfer)\b/i;
const PAID_A_PERSON =
  /\b(?:paid|pay|paying|repaid|reimbursed|sent|send|gave|give|giving|transferred|transfered|tranfer|transfer)\s+(?:back\s+)?(?:\S+\s+)?(?:to\s+)?(?:my|his|her|their|our|the|a)?\s*(?:friend|friends|freind|freinds|frend|fren|frnd|bestfriend|bff|tropa|jowa|kaibigan|barkada|mother|mom|mama|nanay|father|dad|papa|tatay|sister|brother|kuya|cousin|pinsan|tita|tito|aunt|auntie|uncle|lola|lolo|grandma|grandpa|grandmother|grandfather|granny|grandson|granddaughter|niece|nephew|pamangkin|inaanak|ninang|ninong|godmother|godfather|godson|goddaughter|godchild|siblings?|cousins|parents|kapatid|asawa|classmate|schoolmate|girlfriend|boyfriend|wife|husband|someone|somebody|him|her|them)\b|\b(?:nagpadala|pinadala|padala|nagbigay|binigay|ibinigay|bigay)\b[^.]*?\bkay\s+[a-z]+|\b(?:nagpadala|pinadala|padala|nagbigay|binigay|ibinigay)\b[^.]*?\bsa\s+(?:aking\s+|ang\s+|kay\s+)?(?:nanay|tatay|mama|papa|kuya|ate|pinsan|tita|tito|lola|lolo|kaibigan|barkada|pulubi|simbahan)\b/i;

/** Explicitly one of yours: "my gcash", "my own savings". */
const MINE = /\b(my|mine|our|ours|own)\b/i;

/**
 * "to buy food" is not a destination.
 *
 * A transfer sentence often ends in its reason, and a reason starts with
 * "to" as well. Read as a recipient, "I withdrew 5000 to buy food" became
 * money that had left your accounts, which books the whole 5,000 as spending
 * on the day you took it out of the bank and loses the cash you are holding.
 */
const PURPOSE =
  /^(?:buy|buying|pay|paying|get|cover|spend|purchase|order|reload|load|top\s*up|withdraw|send|settle|fund|save|use|treat)\b/i;

/**
 * Which way the money went.
 *
 * Order matters. "sent me 500" is income and contains "sent", so the incoming
 * phrases are tested before the moving ones.
 */
function flowOf(text: string): Flow | null {
  // "Got one new phone case for 250", "got 2 shirts for 500": a thing, for a price, is bought.
  if (GOT_A_THING.test(text) && !GOT_MONEY.test(text)) return "Spending";
  // "Had 50 off": a discount is no money at all (`everydayVerbs.ts` says it with "had").
  if (GOT.test(text)) return "Revenue";
  // Sold or found, with nothing bought in the same breath: "bought from a shop that sold it for 500" is still a purchase.
  if (SOLD_OR_FOUND.test(text) && !SPENT.test(text)) return "Revenue";
  /**
   * Paying a person is money leaving, not a category of purchase.
   *
   * "I paid my friend yesterday 600 cash because I buy clubshirt" came back
   * as Gas, and "I paid my friend 1000 but using gcash and cash" as Food.
   * Both were rejected, seconds apart, and both were the same mistake:
   * "paid" put the sentence on the spending path, and the spending path has
   * to name a thing, so it went looking for one and found a coincidence.
   *
   * There is no thing. The money went to somebody, which is a transfer with
   * nobody on the other end, and this ledger already has a name for that:
   * Money Send, derived from the blank destination rather than typed. The
   * totals are identical either way, because a transfer that left your
   * accounts counts in full. What changes is that nothing has to be invented.
   *
   * Deliberately only people, not roles. Paying a shop, a seller or a driver
   * is buying something, and that is spending with a real item behind it.
   */
  if (PAID_A_PERSON.test(text)) return "Transfer";

  /**
   * The first verb is the sentence's verb.
   *
   * Spending used to be tested first outright, so any sentence containing a
   * spending word became spending however it opened. "I withdrew 5000 from
   * maya to cash, spent 1200 of it on school, and the rest is still in my
   * wallet" was read as PHP 5,000 of Spending out of Maya: the withdrawal
   * became a purchase, the school spending vanished, and the cash the owner
   * is holding was never recorded as arriving anywhere.
   *
   * What a sentence is about is what it opens with. A later verb belongs to
   * a later clause, and if that clause is a separate entry the splitter will
   * find it, which is its job rather than this one's.
   */
  const spentAt = text.search(SPENT);
  const movedAt = text.search(MOVED);

  if (spentAt >= 0 && movedAt >= 0) return movedAt < spentAt ? "Transfer" : "Spending";
  if (spentAt >= 0) return "Spending";
  if (movedAt >= 0) return "Transfer";
  return null;
}

/**
 * The first figure that could be money.
 *
 * Skips a figure that is part of a date, so "paid 500 on 8/31" reads 500 and
 * not 8. Two or more digits, or a decimal, so a stray "1" is not an amount.
 *
 * ── Why k and m are read ──────────────────────────────────────────────────
 *
 * "I earnd 100k today" was read as one hundred pesos. People write amounts
 * that way constantly, and being out by a factor of a thousand is the worst
 * single mistake this file can make: the row looks perfectly ordinary and the
 * balance is wrong by the whole amount.
 *
 * Only when the letter is attached to the digits. "100 k" is not an amount
 * followed by a suffix, it is a number and a stray letter, and reading it as
 * a hundred thousand would be inventing the zeroes.
 */
/**
 * A shop with a number in its name, which is not a price.
 *
 * "bumili ako ng pagkain 500 cash sa 711" was read as PHP 500.00, correctly,
 * and then the card warned "You wrote PHP 711.00": the shop's name. The same
 * shape of mistake made "microsoft office 365" a PHP 365.00 purchase.
 */
/*
 * Written as a shop: "7-11", "7/11", "24/7", "seven eleven", or the bare
 * number after "at", "sa" or "from". A bare 247 or 711 is otherwise a price:
 * "gas yesterday 247 cash" lost its ₱247.00 to the 24/7 store and asked how
 * much it was (16 November 2026 battery).
 */
/*
 * Never a figure with centavos or thousands: "online shop 247.10" was read
 * as PHP 10.00, the 247 taken for the store (the owner's ledger, replayed 14
 * December 2026), and "1,247" would have been PHP 1.00.
 */
const SHOP_NUMBERS = /\b(?:7[\s-]?eleven|seven[\s-]?eleven|7[\s/-]11|24[\s/-]7)\b|(?<=\b(?:at|sa|from|in|ng|the)\s+)(?<![\d,.])(?:711|247)\b(?![.,]\d)/gi;
const SHOP_BARE = /(?<![\d,.])\b(?:711|247)\b(?![.,]\d)/g;

/**
 * The text without its shop numbers. A bare 711 or 247 beside another figure
 * is the shop ("I bought food 711, 100 pesos", 25 October 2026); on its own
 * it is the price ("gas yesterday 247 cash"). `whole` is the sentence a
 * clause came from, so a clause is judged by everything said with it.
 */
export function withoutShopNumbers(text: string, whole: string = text): string {
  const t = text.replace(SHOP_NUMBERS, " ");
  const besides = whole.replace(SHOP_NUMBERS, " ").replace(SHOP_BARE, " ");
  return /\d{2,}/.test(besides) ? t.replace(SHOP_BARE, " ") : t;
}

function amountIn(text: string): number | null {
  // "iphone 18 case 500" is PHP 500.00: a model number is a name, never the price (`modelNumbers.ts`, 27 October 2026).
  let withoutDates = withoutCounts(withoutDays(withoutDayWords(withoutModelNumbers(withoutShopNumbers(withoutIdentifiers(text)))))).replace(/\b\d{1,4}[/-]\d{1,2}([/-]\d{2,4})?\b/g, " ");

  /**
   * A year beside a month is a date, not two thousand pesos.
   *
   * "give me insights oif all transaction under treat this may to august
   * 2026" produced a card proposing a PHP 2,026.00 transfer, built entirely
   * out of the year at the end of the date range. Five messages of
   * bewilderment followed, then a rejection.
   *
   * Only when a month is named and nothing marks the figure as money, so
   * "2026" on its own is still an amount if that is what somebody typed, and
   * "PHP 2,026" always is. A year written next to August is not.
   */
  const NAMES_A_MONTH =
    /\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\b/i;
  const MARKS_MONEY = /₱|\bphp\b|\bpesos?\b/i;

  /**
   * "in 2027" is a year, whether or not a month is named.
   *
   * "How much did I spend on food in 2027?" read PHP 2,027.00. The earlier
   * rule only stripped a year when a month name sat beside it, and a bare
   * year with a preposition in front of it is just as plainly a date: "in",
   * "during", "for" and "back in" are not how anybody writes a price.
   */
  if (!MARKS_MONEY.test(withoutDates)) {
    if (NAMES_A_MONTH.test(withoutDates)) {
      withoutDates = withoutDates.replace(/\b(19|20)\d{2}\b/g, " ");
    }
    withoutDates = withoutDates.replace(
      /\b(?:in|during|for|of|back in|since|until|till)\s+((?:19|20)\d{2})\b/gi,
      " ",
    );
  }

  /*
   * A comma that does not group three digits is a slip, never a figure:
   * "lunch 1,0000 cash" was read as ₱1,000.00 here, from the "1,000" inside
   * it, while the amount field refuses the same figure (13 December 2026).
   * Refused here too, so the card asks (`amountTrouble` says why).
   */
  if (/\d,(?!\d{3}(?!\d))\d/.test(withoutDates)) return null;

  const scaled = /(?:₱|php\s*)?(\d+(?:\.\d+)?)([km])\b/i.exec(withoutDates);
  if (scaled?.[1] && scaled[2]) {
    const pesos = Number(scaled[1]) * (scaled[2].toLowerCase() === "k" ? 1_000 : 1_000_000);
    return Number.isFinite(pesos) ? Math.round(pesos * 100) : null;
  }

  // "50.555" is ₱50.56, rounded to the centavo, never ₱50.55 with a stray 5 (27 October 2026 sweep).
  const match = /(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+\.\d+|\d{2,})/i.exec(
    withoutDates,
  );
  if (match?.[1]) return readMoney(match[1]);

  /*
   * One digit, when it is the only figure and is not counting something.
   *
   * A stray "1" is not an amount ("1 kilo", "2 pcs", "3 days ago"), which is
   * why two digits were required. But "6 unknown spending" and "5 pesos
   * candy" are six and five pesos, and on 28 September 2026 the first was
   * met with "How much was it?" about a sentence that began with how much.
   */
  const lone = [...withoutDates.matchAll(/(?:₱|php\s*)?\b(\d)\b(?!\s*(?:(?:kilos?|kg|g|grams?|pcs|pieces?|pc|x|times?|days?|weeks?|months?|years?|hours?|hrs?|mins?|minutes?|liters?|litres?|l|ml|am|pm|o'?clock|people|persons?|of)\b|[/:]))/gi)];
  if (lone.length === 1 && lone[0]?.[1] && !/\d{2,}/.test(withoutDates)) return Number(lone[0][1]) * 100;

  /*
   * Written out, when nothing was typed in digits.
   *
   * The owner writes properly when the message is long: "I withdrew a
   * thousand pesos from my Maya account into cash, and the bank charged me
   * fifteen pesos". Every figure there is a word, and this reader found none
   * of them, so a paragraph that reads perfectly well was worth nothing
   * without a model. Only as a fallback: a digit anywhere is what somebody
   * typed on purpose, and it wins.
   */
  return centavosInWords(withoutDates);
}

/**
 * Why a figure in the sentence was not taken as the amount, or "". "spent 0",
 * "food 1,00" and a figure with extra zeros were each met with "How much was
 * it?" alone, as though no figure had been typed (14 December 2026 chat
 * run). Each line ends in the question, so the chat can say it in its place.
 */
function amountTrouble(text: string): string {
  const figures = withoutDays(withoutDayWords(withoutModelNumbers(withoutShopNumbers(withoutIdentifiers(text))))).match(/\d[\d,.]*\d|\d/g) ?? [];
  const slip = figures.find((f) => /,(?!\d{3}(?!\d))/.test(f));
  if (slip) return `"${slip}" is not a figure: a comma comes before exactly three digits, as in 1,000. Say how much it was.`;
  /*
   * Read before account numbers are set aside, as a run of eleven nines is
   * one; but never a figure that starts with 0, which a phone number does.
   */
  const whole = withoutDays(withoutDayWords(text)).match(/\d[\d,.]*\d/g) ?? [];
  const big = whole.find((f) => /^[1-9][\d,]*(?:\.\d+)?$/.test(f) && Number(f.replace(/,/g, "")) * 100 >= MAX_MONEY);
  if (big) return `${big} is more than one entry can hold: ${formatMoney(MAX_MONEY - 1)} at most. Say how much it was.`;
  if (figures.length > 0 && figures.every((f) => /^0+(?:\.0+)?$/.test(f))) return `${formatMoney(0)} is not an amount. Say how much it was.`;
  return "";
}

const shift = (asOf: IsoDate, days: number): IsoDate => {
  const date = new Date(`${asOf}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

/** "today", "yesterday", "2026-08-30", "Aug 25", or nothing, in which case today. */
/**
 * A stretch of days: "Oct 9 to 11", "oct 9-11", "from October 9 to October
 * 11", "9 to 11 Oct", "2026-10-09 to 2026-10-11". The first and last day,
 * and the words, so the figures in them are not read as money.
 */
export function daysIn(text: string, asOf: IsoDate): { from: IsoDate; to: IsoDate; said: string } | null {
  // A hyphen or the dash a phone keyboard puts between two days, written by its code so no dash sits in the source (W1).
  const DASH = `[-${String.fromCharCode(0x2013)}]`;
  // "to", "until", "hanggang", a dash; "and" only after "between" ("between oct 5 and oct 10").
  const SEP = `(?:to|until|till|thru|through|hanggang|hangang|${DASH})`;
  const LEAD = "(?:(?:in\\s+)?(?:a\\s+)?span\\s+of\\s+|from\\s+|mula\\s+(?:sa\\s+|noong\\s+)?|simula\\s+(?:sa\\s+|noong\\s+)?)?";
  const ok = (from: IsoDate | null, to: IsoDate | null, said: string): { from: IsoDate; to: IsoDate; said: string } | null =>
    from && to && to > from && daysBetweenIso(from, to) < 92 ? { from, to, said } : null;
  const month = (m: string | undefined): number => (m ? (MONTH_OF[m.toLowerCase()] ?? MONTH_OF[m.toLowerCase().slice(0, 3)] ?? 0) : 0);

  /*
   * "this weekend", "last weekend": Saturday and Sunday. This weekend is the
   * one ahead, or the one running on a Saturday or Sunday; last weekend the
   * one before; next weekend the one after (13 October 2026).
   */
  const weekend = /\b(this|last|past|next|the)\s+weekend\b|\bweekend\b/i.exec(text);
  if (weekend) {
    const dow = new Date(`${asOf}T00:00:00Z`).getUTCDay();
    const word = (weekend[1] ?? "this").toLowerCase();
    const thisSat = dow === 0 ? shift(asOf, -1) : shift(asOf, 6 - dow);
    const sat = word === "last" || word === "past" ? shift(thisSat, -7) : word === "next" ? shift(thisSat, 7) : thisSat;
    const found = ok(sat, shift(sat, 1), weekend[0]);
    if (found) return found;
  }

  const iso = new RegExp(`\\b((?:19|20)\\d{2}-\\d{2}-\\d{2})\\s*(?:${SEP}|and)\\s*((?:19|20)\\d{2}-\\d{2}-\\d{2})\\b`, "i").exec(text);
  if (iso?.[1] && iso[2]) return ok(iso[1], iso[2], iso[0]);

  const M = "january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec";
  const D = "([12]\\d|3[01]|0?[1-9])(?:st|nd|rd|th)?";
  const pairs: [RegExp, (m: RegExpExecArray) => [number, string | undefined, number, string | undefined]][] = [
    // "oct 9 to 11", "from October 9 to October 11", "between oct 5 and oct 10", "mula oct 1 hanggang oct 10"
    [new RegExp(`\\b${LEAD}(${M})\\.?\\s+${D}\\s*${SEP}\\s*(?:(${M})\\.?\\s+)?${D}\\b`, "i"), (m) => [month(m[1]), m[2], month(m[3] ?? m[1]), m[4]]],
    [new RegExp(`\\bbetween\\s+(${M})\\.?\\s+${D}\\s+and\\s+(?:(${M})\\.?\\s+)?${D}\\b`, "i"), (m) => [month(m[1]), m[2], month(m[3] ?? m[1]), m[4]]],
    // "9 to 11 oct", "between 5 and 10 october"
    [new RegExp(`\\b${LEAD}${D}\\s*${SEP}\\s*${D}\\s+(?:of\\s+)?(${M})\\b`, "i"), (m) => [month(m[3]), m[1], month(m[3]), m[2]]],
    [new RegExp(`\\bbetween\\s+${D}\\s+and\\s+${D}\\s+(?:of\\s+)?(${M})\\b`, "i"), (m) => [month(m[3]), m[1], month(m[3]), m[2]]],
    // "10/10 to 10/12", "between 10/5 and 10/10": month first, as the owner's phone writes them
    [new RegExp(`\\b${LEAD}(?:between\\s+)?(\\d{1,2})/(\\d{1,2})(?:/\\d{2,4})?\\s*(?:${SEP}|and)\\s*(\\d{1,2})/(\\d{1,2})(?:/\\d{2,4})?\\b`, "i"), (m) => [Number(m[1]), m[2], Number(m[3]), m[4]]],
  ];
  for (const [re, parts] of pairs) {
    const m = re.exec(text);
    if (!m) continue;
    const [m1, d1, m2, d2] = parts(m);
    if (!m1 || !m2 || !d1 || !d2) continue;
    const from = dayOfMonth(m1, Number(d1), undefined, asOf);
    let to = dayOfMonth(m2, Number(d2), undefined, asOf);
    if (from && to && to < from) to = shift(to, 365);
    const found = ok(from, to, m[0]);
    if (found) return found;
  }

  // "monday to wednesday", "from mon to wed": the latest such run that has begun.
  const W = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  const WD = "(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)(?:day|nesday|sday|rsday|urday)?";
  const weekdays = new RegExp(`\\b${LEAD}${WD}\\s*(?:${SEP}|and)\\s*${WD}\\b`, "i").exec(text);
  if (weekdays?.[1] && weekdays[2]) {
    const index = (w: string): number => W.findIndex((d) => d.startsWith(w.toLowerCase().slice(0, 3)));
    const dow = new Date(`${asOf}T00:00:00Z`).getUTCDay();
    const endBack = (dow - index(weekdays[2]) + 7) % 7;
    const to = shift(asOf, -endBack);
    const startBack = (index(weekdays[2]) - index(weekdays[1]) + 7) % 7;
    const found = ok(shift(to, -startBack), to, weekdays[0]);
    if (found) return found;
  }

  // "the last 3 days", "past three days", "for 3 days", "these 3 days": ending today.
  const NUM: Readonly<Record<string, number>> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, dalawang: 2, tatlong: 3, apat: 4, limang: 5 };
  const recent = /\b(?:(?:the|these)\s+)?(?:last|past|previous|for|these|nakaraang|sa\s+loob\s+ng)\s+(\d{1,2}|two|three|four|five|six|seven|eight|nine|ten|dalawang|tatlong|apat|limang)\s+(?:days?|araw)\b/i.exec(text);
  if (recent?.[1]) {
    const n = /^\d+$/.test(recent[1]) ? Number(recent[1]) : (NUM[recent[1].toLowerCase()] ?? 0);
    if (n > 1) return ok(shift(asOf, -(n - 1)), asOf, recent[0]);
  }

  // "yesterday and today", "yesterday to today", "kahapon hanggang ngayon"
  const both = /\b(?:yesterday|kahapon)\s+(?:and|to|until|hanggang|at)\s+(?:today|ngayon)\b/i.exec(text);
  if (both) return ok(shift(asOf, -1), asOf, both[0]);

  // "since oct 10", "simula oct 10": to today.
  const since = new RegExp(`\\b(?:since|simula\\s+(?:sa\\s+|noong\\s+)?|mula\\s+(?:sa\\s+|noong\\s+)?)(${M})\\.?\\s+${D}\\b(?!\\s*(?:${SEP}|and))`, "i").exec(text);
  if (since?.[1] && since[2]) return ok(dayOfMonth(month(since[1]), Number(since[2]), undefined, asOf), asOf, since[0]);
  return null;
}

const daysBetweenIso = (a: IsoDate, b: IsoDate): number => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** The day a sentence says something happened, read as an entry reads it (past first); today when none is said. */
export const dateSaid = (text: string, asOf: IsoDate): { readonly date: IsoDate; readonly said: boolean } => dateIn(text, asOf);

function dateIn(said: string, asOf: IsoDate): { date: IsoDate; said: boolean } {
  // "tommorrow", "yestarday": the day meant (`typos.ts`).
  const text = withDayWordsFixed(said);
  const iso = /\b(20\d{2}-\d{2}-\d{2})\b/.exec(text);
  if (iso?.[1]) return { date: iso[1], said: true };

  const slashed = /\b(\d{1,2})\/(\d{1,2})\/(20\d{2})\b/.exec(text);
  if (slashed) {
    const [, m, d, y] = slashed;
    return {
      date: `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
      said: true,
    };
  }

  const named = monthDayIn(text, asOf);
  if (named) return { date: named, said: true };

  // Longest phrase first: "day before yesterday" contains "yesterday", and
  // testing the shorter one first reads it as one day back instead of two.
  if (/\bday before yesterday\b/i.test(text)) return { date: shift(asOf, -2), said: true };
  if (/\byesterday\b/i.test(text)) return { date: shift(asOf, -1), said: true };
  // "I gas last night 200" was dated today (19 October 2026). "Kagabi" is the same night.
  if (/\blast\s+night\b|\bkagabi\b/i.test(text)) return { date: shift(asOf, -1), said: true };
  // "last friday", "noong lunes", "2 days ago", "on the 23rd" (`dayWords.ts`, 26 October 2026).
  const worded = dayFromWords(text, asOf);
  if (worded) return { date: worded, said: true };
  if (/\btoday\b|\bjust now\b|\bearlier\b/i.test(text)) return { date: asOf, said: true };
  // "bought load 100 tomorrow" was dated today with "tomorrow" in its words (27 October 2026 sweep); a day ahead is checked on the card.
  if (/\btomorrow\b/i.test(text)) return { date: shift(asOf, 1), said: true };

  /**
   * The same words in Filipino, which is half of how the owner writes.
   *
   * "kanina" means earlier today and appears in most of these sentences.
   * Getting a date wrong by a day is the kind of error that survives into a
   * monthly total without anybody noticing.
   */
  const back = daysBackIn(text);
  if (back !== null) return { date: shift(asOf, back), said: true };

  return { date: asOf, said: false };
}

/**
 * A wallet named in the sentence.
 *
 * Longest name first, so "Maya Bank (Personal savings)" is not beaten by
 * "Maya". Word-boundary anchored, so "Cash" does not match "cashier".
 */
export function walletIn(said: string, accounts: readonly string[]): string {
  /*
   * "maya cash back" is money into Maya, not into Cash (27 September 2026:
   * the card said "Cash rather than Maya: that is the account your message
   * named"). A cash back and a cash-in name a kind of money, not the wallet.
   */
  const text = said.replace(/\bcash[\s-]?(?:back|in)\b/gi, " ");
  const lower = text.toLowerCase();

  /**
   * The same name with its punctuation ignored.
   *
   * The owner's savings account is called "Maya Bank (Personal savings)" and
   * nobody types the brackets. Written out longhand it was not found, and
   * "Maya" was found inside it instead, so "I transferred 5000 from maya to
   * maya bank personal savings" came back as Maya to Maya: the destination
   * collapsed into the source, the row became a transfer with nowhere to go,
   * and PHP 5,000 moved between two of the owner's own accounts would have
   * been booked as PHP 5,000 given away.
   *
   * Only punctuation is ignored, never words.
   */
  const bare = (v: string): string => v.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const flat = ` ${bare(text)} `;

  /**
   * Both spellings of each name, longest name first.
   *
   * One pass rather than two, because two passes let a short name spelled
   * exactly beat a long name spelled without its brackets, which is precisely
   * how "Maya" won against "Maya Bank (Personal savings)".
   */
  for (const account of [...accounts].sort((a, b) => b.length - a.length)) {
    const name = account.trim().toLowerCase();
    if (!name) continue;

    const at = lower.indexOf(name);
    if (at !== -1) {
      const before = at === 0 ? " " : (lower[at - 1] ?? " ");
      const after = lower[at + name.length] ?? " ";
      if (!/[a-z0-9]/.test(before) && !/[a-z0-9]/.test(after)) return account;
    }

    const flattened = bare(account);
    if (flattened && flat.includes(` ${flattened} `)) return account;

    /*
     * The name without its brackets: "maya bank" and "maya banks" for "Maya
     * Bank (Personal savings)". Said that way on 27 September 2026 it fell
     * through to "Maya", and a savings balance was compared with the wallet.
     * Only a name of two words or more, and only one no other account has.
     */
    const short = shortNameOf(account, accounts);
    if (short && (flat.includes(` ${short} `) || flat.includes(` ${short}s `))) return account;

    /*
     * Run together: "deposited 1500 to my mayabank" (owner, 3 November 2026)
     * left the destination blank. A name of two words or more, typed as one.
     */
    const squeezed = (v: string): string => (v.includes(" ") ? v.replace(/ /g, "") : "");
    const joined = [squeezed(flattened), squeezed(short)].filter((v) => v.length >= 6);
    if (joined.some((v) => flat.includes(` ${v} `) || flat.includes(` ${v}s `))) return account;
  }

  /*
   * "Move 500 to savings", "from my savings": the one account whose name says
   * savings. Unread, "to savings" left the destination blank and the transfer
   * was booked as money that left your accounts, all of it spending (27
   * October 2026 sweep). With two such accounts, nothing: which one is asked.
   */
  if (/\b(?:savings?|ipon)\b/.test(flat)) {
    const saving = accounts.filter((a) => /\bsavings?\b/.test(bare(a)));
    if (saving.length === 1) return saving[0]!;
  }

  return "";
}

/**
 * An account's name without its bracketed part, when that is how it is said:
 * "maya bank" for "Maya Bank (Personal savings)". Empty when the short name
 * is one word or belongs to another account too.
 */
export function shortNameOf(account: string, accounts: readonly string[]): string {
  const bare = (v: string): string => v.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  if (!/\(.+\)/.test(account)) return "";
  const short = bare(account.replace(/\(.*?\)/g, " "));
  if (!short.includes(" ")) return "";
  const clash = accounts.some((other) => other !== account && (bare(other) === short || bare(other.replace(/\(.*?\)/g, " ")) === short));
  return clash ? "" : short;
}

/**
 * The wallet named after a particular word.
 *
 * "transferred 1000 from cash to gcash" holds both ends, and which is which is
 * decided by the preposition. Reading the sentence as a whole and taking the
 * first name found gets it backwards: `walletIn` tries longest first, so it
 * returned Gcash as the source and then had nothing left for the destination.
 */
function walletAfter(text: string, words: readonly string[], accounts: readonly string[]): string {
  for (const word of words) {
    const clause = clauseAfter(text, word);
    const found = walletIn(clause, accounts);
    if (found) return found;
  }
  return "";
}

/**
 * The words that follow a direction word, up to the next one.
 *
 * Split out from `walletAfter` because the clause says more than which
 * account it names. "my mom's gcash" and "gcash" name the same account and
 * mean opposite things, and the difference is in the words around the name.
 */
function clauseAfter(text: string, word: string): string {
  const match = new RegExp(`\\b${word}\\s+(.{0,40})`, "i").exec(text);
  if (!match?.[1]) return "";
  /**
   * Stop at the next direction word.
   *
   * Without this the window after "from" in "from cash to gcash" is the
   * whole rest of the sentence, and `walletIn` tries longest first, so it
   * found Gcash and made the destination the source.
   */
  return (match[1].split(BOUNDARY)[0] ?? match[1]).trim();
}

/** The first non-empty clause after any of these words. */
const firstClause = (text: string, words: readonly string[]): string => {
  for (const word of words) {
    const clause = clauseAfter(text, word);
    if (clause) return clause;
  }
  return "";
};

/**
 * Where one clause ends and the next begins.
 *
 * The reason words are here as well as the direction words, because a reason
 * is where a sentence stops talking about the money and starts talking about
 * why. "to gcash for the store" moved money into your own Gcash; without a
 * stop at "for", the destination clause swallowed "the store" and the row
 * came back as money handed to a shop.
 */
const BOUNDARY =
  /\b(?:to|into|from|using|via|thru|through|out of|for|because|since|para)\b/i;

/**
 * The owner's own account the money left: the one after "from", "using" or
 * "I used my", else any named that is not someone else's. "I sent (an amount)
 * to my friend's gcash from maya with (a) fee, he will pay me back" was read as
 * leaving Gcash: the friend's account, found first because names are tried
 * longest first (owner, 2 December 2026).
 */
function sourceOf(text: string, accounts: readonly string[], sentToSomeone = false): string {
  const said = walletAfter(text, FROM_WORDS, accounts);
  if (said) return said;
  const names = accounts.map((a) => a.toLowerCase().replace(/\s*\([^)]*\)/g, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).filter(Boolean);
  if (names.length === 0) return walletIn(text, accounts);
  // "to my friend's gcash", "his gcash", "to my mom gcash", "to my friends gcash" (no apostrophe): theirs, not one of the owner's.
  const theirs = new RegExp(`\\b(?:(?:my\\s+)?[a-z]+'s|his|her|their|(?:my\\s+)?(?:friend|mom|mother|dad|father|tita|tito|kuya|ate|sister|brother|cousin|classmate|boss)s?)\\s+(?:${names.join("|")})\\b`, "gi");
  /*
   * Sent to someone else, an account right after "to" is theirs, never where
   * it came from: "I give (an amount) to my friend +(a fee) fee maya to
   * gcash" left Maya for the friend's GCash, and read as leaving GCash
   * (owner, 2 December 2026). Only then: a borrowing "into gcash" names the
   * owner's own wallet.
   */
  const went = sentToSomeone ? new RegExp(`\\b(?:to|into)\\s+(?:the\\s+)?(?:${names.join("|")})\\b`, "gi") : null;
  const left = text.replace(theirs, " ");
  return walletIn(went ? left.replace(went, " ") : left, accounts);
}

/** Words that can stand between "to" and an account and say nothing about whose it is. */
const NOT_WHOSE = new Set("own other others old main same personal extra second first wallet account acct bank ewallet e-wallet app card savings digital mobile phone buy pay load reload top fund cash".split(" "));

/**
 * Somebody named right before an account, with no apostrophe: "sent 500 to
 * ana gcash", "gave 300 to carl cash". Read as the owner's own account, the
 * first was money moved into their GCash and the second money put into their
 * Cash, so neither was spent and a balance went up instead of down
 * (23 December 2026 sweep). The person's name, or "".
 */
function somebodyBefore(toClause: string, accounts: readonly string[]): string {
  const m = /^(?:my\s+)?([a-z][a-z'-]{1,20})\s+(\S.*)$/i.exec(toClause.trim());
  const name = m?.[1] ?? "";
  if (!m || !name || walletIn(m[2] ?? "", accounts) === "") return "";
  const w = name.toLowerCase();
  if (NOT_A_NAME.has(w) || NOT_WHOSE.has(w) || walletIn(name, accounts) !== "" || PURPOSE.test(toClause)) return "";
  // A word of one of their own accounts' names: "to savings bank", "to reserved fund".
  if (accounts.some((a) => a.toLowerCase().split(/[^a-z0-9]+/).includes(w))) return "";
  // The account has to come straight after the name: "to ana for gcash load" is about what it was for.
  const next = (m[2] ?? "").split(/\s+/).slice(0, 4);
  return next.some((_, i) => i < 4 && walletIn(next.slice(0, i + 1).join(" "), accounts) !== "" && !/\b(?:for|from|via|using|with)\b/i.test(next.slice(0, i + 1).join(" "))) ? name : "";
}

/** Words that mark where money came from, and where it went. */
/**
 * "galing" is Filipino for "from". "nagpadala ako 300 sa nanay ko galing
 * gcash" names its source that way, and without it the source was blank.
 */
const FROM_WORDS = ["from", "using", "used", "thru", "through", "via", "with", "out of", "galing"];
const TO_WORDS = ["to", "into"];

const STATUS_FOR: Partial<Record<Flow, TransactionStatus>> = {
  Spending: "Paid",
  Revenue: "Received",
  Transfer: "Transferred",
};

/**
 * Taking money out is Withdrawn, not Transferred.
 *
 * The owner asked for this in as many words: "fix the status too like if its
 * withdrawn or something". The ledger has five statuses and they are not
 * decoration: the Excel used Withdrawn for cash out of an account, and a
 * transfer that says Transferred when the money came out as cash reads wrong
 * to the person who wrote the original.
 *
 * Only the verb decides. Where the money went is a separate question, and a
 * withdrawal into Cash and a withdrawal into a wallet are both withdrawals.
 */
const WITHDRAWING =
  /\b(withdrew|withdraw|withdrawn|withdrawal|wihdraw|withraw|withdrawl|withdrawed|cashed out|cash(?:ed)?[- ]?out|nag-withdraw|nagwithdraw|kinuha)\b/i;

/** Money arriving from outside, which the Excel booked as Done. */
const DEPOSITING = /\b(deposited|deposit|credited|credit to)\b/i;

/**
 * Read what the sentence says, then let the ledger fill the rest.
 *
 * The two halves are deliberately separate: this one reads English, and
 * `inferFromHistory` reads the owner's own rows. Neither invents.
 */
/** A question, a plan or a budget about money: never read as a row from a bare word and a price. */
const NOT_A_ROW =
  /\?|^\s*(?:how|what|why|when|which|is|are|do|does|can|could|would|should|will)\b|\b(?:how much|how many|should i|can i|could i|would it|budget|limit|plan|planning|save|saving|goal|afford|balance|forecast|recommend|suggest)\b/i;

/** "paid 100 to 150 for food", "cost between 80 and 90": two figures and no way to tell which. It booked the first. */
const RANGE = /(?<=\b(?:paid|spent|cost|costs|costed|was|about|around)\s)(?:between\s+)?((?:₱|php\s*)?\d[\d,]*(?:\.\d{1,2})?)\s*(?:to|or|and)\s*((?:₱|php\s*)?\d[\d,]*(?:\.\d{1,2})?)(?=\s*(?:pesos?\b|for\b|on\b|sa\b|cash\b|$))/i;
function rangeIn(text: string): string {
  const m = RANGE.exec(text);
  if (!m) return "";
  const low = readMoney((m[1] ?? "").replace(/₱|php\s*/i, "")) ?? 0;
  const high = readMoney((m[2] ?? "").replace(/₱|php\s*/i, "")) ?? 0;
  if (/\band\b/i.test(m[0]) && !/^between\b/i.test(m[0])) return "";
  return low > 0 && high > low ? `${formatMoney(low)} to ${formatMoney(high)}` : "";
}
const withoutRange = (text: string): string => (rangeIn(text) ? text.replace(RANGE, "").replace(/ {2,}/g, " ") : text);

/**
 * One of their accounts swapped for another: "exchange 500 cash for 500
 * Wallet B with Dan" is a transfer, whoever stood on the other side. A
 * smaller figure coming back is the fee. Null when both ends are not theirs.
 */
function swapSaid(text: string, accounts: readonly string[]): string | null {
  const m = /\b(?:exchanged?|swapped?|traded?|pinapalit|nagpapalit)\s+(?:my\s+)?(?:₱|php\s*)?(\d[\d,]*(?:\.\d{1,2})?)\s*(?:pesos?\s+)?(?:of\s+|in\s+)?(.{2,30}?)\s+(?:for|to|into|with|sa)\s+(?:(?:₱|php\s*)?(\d[\d,]*(?:\.\d{1,2})?)\s*(?:pesos?\s+)?(?:of\s+|in\s+)?)?(.+)$/i.exec(text);
  if (!m) return null;
  const from = walletIn(m[2] ?? "", accounts);
  const to = walletIn(m[4] ?? "", accounts);
  if (!from || !to || from === to) return null;
  const out = readMoney(m[1] ?? "") ?? 0;
  const back = m[3] ? (readMoney(m[3]) ?? 0) : out;
  if (out <= 0 || back <= 0 || back > out) return null;
  const fee = out - back;
  const pesos = (v: number): string => `${Math.floor(v / 100)}.${String(v % 100).padStart(2, "0")}`;
  return `transferred ${pesos(back)} from ${from} to ${to}${fee > 0 ? ` with ${pesos(fee)} fee` : ""}`;
}

/** Words that say how an account stands, or money coming in, rather than a thing paid for. */
const STANDS =
  /\b(?:has|have|had|holds?|is|are|was|now|left|only|remaining|total|balance|actual|real|extra|transfer|charge|fee|interest|income|salary|allowance|bonus|sahod|refund|cashback|edit|change|fix|delete|remove|set|make|move|open|show|find|search|undo|wrong|not)\b/i;

/**
 * A thing, a price and one of their accounts, with no verb: "parking 30 last
 * monday cash", "tuition 5k wallet b". The account is what makes it a
 * payment: a word and a figure alone ("phone 25000") may be a price being
 * talked about, and stays unread.
 *
 * Only for when the model cannot be reached, where it ended "The AI model is
 * not working" (22 December 2026 sweep): `readEntry` itself still makes
 * nothing of a word that names nothing of theirs, and the model reads it.
 */
export function pricedFromWallet(text: string, accounts: readonly string[]): boolean {
  if (NOT_A_ROW.test(text) || STANDS.test(text) || !namesMoney(text) || walletIn(text, accounts) === "") return false;
  const all = text.toLowerCase().split(/[^a-z']+/).filter(Boolean);
  const theirs = new Set(accounts.flatMap((a) => a.toLowerCase().split(/[^a-z]+/)));
  const said = all.filter((w) => w.length > 2 && !theirs.has(w) && !/^(?:the|and|for|from|using|via|with|php|pesos?|today|yesterday|last|this|ago|day|week|month|morning|afternoon|evening|night|kanina|kahapon|kagabi|(?:mon|tues?|wednes|thurs?|fri|satur|sun)day|jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december)$/.test(w));
  return all.length <= 9 && said.length > 0 && said.length <= 4;
}

/** One of the owner's kinds of spending that an everyday word in the sentence names, or "". */
const kindByWord = (text: string, reference: ReferenceLists): string => kindMeant(text, reference.spendingTypes);

export function readEntry(
  said: string,
  transactions: readonly Transaction[],
  reference: ReferenceLists,
  asOf: IsoDate,
): ReadEntry {
  // "A hundred and twenty pesos" is 120 before anything is read out of it (`shorthand.ts`).
  const message = feeBeside(amountsWritten(said));
  // "But don't use the category Gas, use Repairs": the one refused is never the one named.
  const instead = kindInstead(message, reference);
  if (instead && !instead.name) {
    const read = readWhole(instead.text, transactions, reference, asOf);
    return read.draft.item === instead.refused ? { ...read, draft: { ...read.draft, item: "" }, because: [...read.because.filter((b) => !/^Booked as /.test(b)), `Not filed under ${instead.refused}, as you said.`] } : read;
  }
  const under = instead ?? saidUnder(message, reference);
  if (!under) return readWhole(message, transactions, reference, asOf);
  const read = readWhole(under.text, transactions, reference, asOf);
  const { name } = under;
  const category = reference.bills.includes(name) ? "Bills" : reference.subscriptions.includes(name) ? "Subscriptions" : "Spending";
  const income = category === "Spending" && !reference.spendingTypes.some((k) => k.name === name);
  if (read.draft.flow !== (income ? "Revenue" : "Spending")) return readWhole(message, transactions, reference, asOf);
  return {
    ...read,
    draft: { ...read.draft, item: name, ...(income ? {} : { category }) },
    because: [...read.because.filter((b) => !/^Booked as /.test(b)), `Filed under ${name}, as you said.`],
  };
}

function readWhole(
  message: string,
  transactions: readonly Transaction[],
  reference: ReferenceLists,
  asOf: IsoDate,
): ReadEntry {
  // "I bought shoes 2500 and I plan to buy a bag next month 1500": the entry is the part that happened (planClause.ts).
  /*
   * A sum said in words is worked out first ("3 x 45", "1500 with 20%
   * discount", "paid 500, got 120 change"), and a price in another currency
   * is set aside: this ledger is in pesos and no rate is assumed
   * (`entrySums.ts`, 22 December 2026 sweep).
   */
  // "Mark home internet as paid 999" is "paid home internet 999": its description was "home internet as" (22 December 2026 sweep).
  const worked = workedEntry(withoutPlanClause(message.replace(/^\s*(?:please\s+|pls\s+)?(?:mark|set|tag)\s+(?:the\s+|my\s+)?(.{2,40}?)\s+as\s+paid\b/i, "paid $1")));
  const { text: pesosOnly, said: foreign } = withoutForeign(withoutRange(worked.text));
  const range = rangeIn(worked.text);
  /*
   * And its everyday verb said as what happened: "took a grab 180 cash" is a
   * fare and "got groceries 800" a purchase, where "took 500 from gcash" is
   * money moved and "got 500 from mom" money in (`everydayVerbs.ts`).
   */
  const inPlainVerbs = everydayVerbs(
    swapSaid(pesosOnly, [...reference.wallets, ...reference.savings]) ?? pesosOnly,
    [...reference.wallets, ...reference.savings],
    (words) =>
      reference.spendingTypes.some((t) => t.name.trim() !== "" && namesCredit(words, t.name)) || recurringIn(words, [...reference.bills, ...reference.subscriptions]) !== "",
  );
  /**
   * A named credit line makes the sentence about debt, whatever verb it uses.
   *
   * "I recived it in maya and the credit is from maya credit" produced a
   * Transfer from Maya to Maya: the same wallet on both sides, PHP 5,000, and
   * the error "A transfer needs two different wallets". The reader had never
   * heard of Maya Credit, found the account "Maya" inside those words, and
   * used it for the source and the destination both.
   *
   * A credit line is where borrowed money comes from and is never one of the
   * owner's accounts. Naming one is naming debt, and debt is the one thing
   * this file refuses to turn into a row.
   */
  const people = reference.onBehalf ?? [];
  const creditNamed = (reference.credits ?? []).find(
    (name) => name.trim() !== "" && !people.some((p) => p.name === name) && namesCredit(inPlainVerbs, name),
  );
  const backTo = creditNamed || people.some((p) => namesCredit(inPlainVerbs, p.name)) ? null : paidBackSomeone(inPlainVerbs);
  /*
   * Dog food is for the dog. With a kind for pets on their list, "food" in it
   * is not the kind Food (23 December 2026 sweep).
   */
  const petKind = kindForHint("pets", reference.spendingTypes);
  const forPet = /\b(?:dog|cat|pet|puppy|kitten|fish|bird)\s*(?:food|treats?)\b/gi;
  const text = petKind ? (backTo?.text ?? inPlainVerbs).replace(forPet, petKind) : (backTo?.text ?? inPlainVerbs);

  /**
   * Someone else's money, known from the ledger. "paid globe postpaid 599"
   * is Father's when his rows are the ones that name Globe Postpaid now,
   * and naming him alone ("papa gave me 1000 allowance") is still income.
   * See `behalfFor.ts`.
   */
  const forSomeone = behalfFor(text, transactions, people, asOf, amountIn(text), [
    ...reference.wallets,
    ...reference.savings,
  ]);

  /**
   * "Bank interest" is income, and it contains a debt word.
   *
   * `DEBT` matches "interest", correctly, because interest on a credit line
   * is a debt movement. But Bank interest is one of the owner's own revenue
   * categories, and "bank interest credited to maya 4.02" was being read as
   * borrowing on the strength of that one word. Their ledger has ten of those
   * rows, all of them income.
   *
   * Taken out before the test rather than excepted after it, so "I paid the
   * interest on maya credit" is still debt: only the exact phrase goes.
   */
  /*
   * Interest on one of the owner's savings accounts, or said to be income.
   * "Add the interest to my maya bank" and "its revenue interest" (27
   * September 2026) were read as debt on Maya Credit, the only credit line,
   * because "interest" is a debt word and nothing else was.
   */
  const namesSavings = walletIn(text, reference.savings) !== "";
  const earnsInterest =
    (INTEREST_EARNED.test(text) ||
      (/\binterest\b/i.test(text) &&
        (namesSavings ||
          /\b(?:revenue|income|added|earned|credited|kita)\b/i.test(text) ||
          // "Interest 4.02 maya", "maya gave me 4.02 interest": an account of theirs gives interest, and only a payment or a loan takes it.
          (walletIn(text, [...reference.wallets, ...reference.savings]) !== "" && !/\b(?:pay|paid|payed|paying|payment|charged?|bayad|nagbayad|binayaran|due|billed|with|plus|and)\b|\+/i.test(text))))) &&
    !/\b(credit|loan|utang|debt|owe)\b/i.test(text);
  const withoutIncome = (earnsInterest ? text.replace(/\b(bank )?interest\b/gi, " ") : text).replace(/\bbank interest\b/gi, " ");

  /*
   * A bill or subscription of theirs is never someone else's money: "paid
   * 299 for office maya" is their Microsoft Office 365, and "for office" read
   * as money held for an employer, so a subscription payment opened a debt
   * card (their ledger, replayed 14 December 2026). Its words are set aside
   * before the sentence is read for money that is not theirs.
   */
  const recurringSaid = recurringIn(
    text,
    [...reference.bills, ...reference.subscriptions],
    [...new Set(transactions.filter((t) => t.type === "Spending" && (t.category === "Bills" || t.category === "Subscriptions") && t.date >= shift(asOf, -62)).map((t) => t.item))],
  );
  const notTheirs = recurringSaid
    ? recurringSaid
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3)
        .reduce((t, w) => t.replace(new RegExp(String.raw`\b${w}\b`, "gi"), " "), text)
    : text;
  /** Money passing through for someone else, which is debt in the ledger's terms. */
  const passing = readPassThrough(notTheirs);
  /** On someone's behalf, and what happened: advance, write off, held, released, retained. */
  /*
   * A line of theirs named that is not On behalf (a friend's loan, a credit
   * line) keeps its own words: "ana will never pay the 200, let it go" is
   * Given up on Ana, and "ben said forget the 300 I owe him" is Waived on
   * Ben, never a new On behalf person (21 December 2026 sweep).
   */
  const behalf = forSomeone
    ? { side: forSomeone.person.side, effect: forSomeone.effect }
    : creditNamed
      ? null
      : readBehalf(notTheirs);

  const readsAsDebt =
    DEBT.test(withoutIncome) ||
    creditNamed !== undefined ||
    CREDITED_MYSELF.test(text) ||
    actsAsDebt(text) ||
    passing !== null ||
    behalf !== null ||
    // A lender letting a charge go: "maya waived the 50 late fee". Only a lender's charge is ever waived.
    (WAIVE.test(text) && /\b(?:fee|fees|charge|charges|penalty|penalties|interest|late)\b/i.test(text));

  /**
   * A sentence with no verb in it.
   *
   * "I gas today usual ammount cash" names an item and a wallet and nothing
   * else, and it was answered with a summary of the month because none of the
   * verb lists matched. Once the ledger recognises the item, the sentence is
   * about spending on that item: that is the only thing it could be, and the
   * card shows every field for checking before anything is saved.
   *
   * The item has to be one the ledger already knows. Falling back to Spending
   * on any unrecognised sentence would turn "hatdog" into an entry.
   */
  const verbless =
    !readsAsDebt &&
    flowOf(text) === null &&
    (itemFromHistory(text, transactions.filter((t) => t.type === "Spending")) !== null ||
      // A kind of spending from their own list and a price: "gas 250 cash", "school 150".
      (namesMoney(text) && !NOT_A_ROW.test(text) && reference.spendingTypes.some((t) => t.name.trim() !== "" && namesCredit(text, t.name))) ||
      /*
       * The everyday word for one of their kinds and a price: "lunch 99
       * cash", "grab 250 gcash", "coffee 120". With no model to read it the
       * chat said the AI was not working (3 October 2026). The word has to
       * resolve to a kind on their own list, as "gas" does, so a word that
       * names nothing of theirs still makes nothing; and a question or a
       * plan about money is never a row.
       */
      (namesMoney(text) && !NOT_A_ROW.test(text) && kindByWord(text, reference) !== "") ||
      // One of their bills or subscriptions by name and a price: "spotify 149 maya".
      (namesMoney(text) && !NOT_A_ROW.test(text) && recurringIn(text, [...reference.bills, ...reference.subscriptions]) !== ""));

  const flow = readsAsDebt ? null : earnsInterest ? "Revenue" : (flowOf(text) ?? (verbless ? "Spending" : null));
  if (!flow) {
    /**
     * A debt sentence still gives up its date, amount and wallet.
     *
     * They are not enough to make a row (the credit line and the effect are
     * the two that matter and neither is in a sentence), but they are enough
     * to open the form on Debt with three fields already filled, which is the
     * useful half of what was asked for.
     */
    const accounts = readsAsDebt ? [...reference.wallets, ...reference.savings] : [];
    /**
     * The interest inside a payment, and the effect when the words leave no
     * doubt about it. See `debtSentence.ts`.
     */
    const debtSaid = readsAsDebt && !behalf ? readDebtSentence(text, amountIn, readMoney) : null;
    /*
     * The fee the app charged to send it ("25000 to tita from gcash with 10
     * fee"): the owner's own transfer fee, put on the movement once its
     * effect says money left a wallet. A lender's fee (service, late, stamp)
     * is a charge on the debt instead, and `readDebtSentence` has it.
     */
    const sent = LENDER_FEE.test(text) ? { fee: 0, rest: text } : feeIn(text);
    /*
     * "I paid for my cousin's load 100, he'll pay me back tomorrow" was dated
     * tomorrow: that day is when it comes back, not when it was paid.
     */
    const comesBack = payBackClauseAt(text);
    const whenSaid = comesBack >= 6 && comesBack < text.length ? text.slice(0, comesBack) : text.replace(/\bi\s*(?:'ll|will|have\s+to|need\s+to|should|must)\s+(?:return|give|send|pay)\b[^.!?]*/i, " ");
    const filled: Draft = readsAsDebt
      ? {
          ...emptyDraft(dateIn(whenSaid.trim() ? whenSaid : text, asOf).date),
          flow: "Debt",
          amount: debtSaid?.amount ?? amountIn(sent.rest),
          ...(debtSaid?.interest != null ? { interest: debtSaid.interest } : {}),
          ...(debtSaid?.charges != null ? { charges: debtSaid.charges } : {}),
          /*
           * For money sent for someone, how they pay it back is not where it
           * left from: "send 1000 from maya, she will pay me back in cash"
           * left Maya. The pay-back clause is set aside before the wallet is read.
           */
          fromWallet: sourceOf(
            behalf?.effect === "lend"
              ? text.slice(0, payBackClauseAt(text)).replace(/[\s,;]*(?:and|but|so)?\s*(?:he|she|they)?\s*$/i, " ")
              : text,
            accounts,
          ),
          ...(behalf ? { behalf: behalf.side } : {}),
          /**
           * The credit line, when the sentence named one.
           *
           * The debt card asks two things nobody should guess at: which line,
           * and what the movement does. The second genuinely is not in a
           * sentence. The first often is, in so many words, and asking for it
           * anyway made the card look like it had not read the message.
           *
           * Only from an exact name on the owner's own list, so this cannot
           * invent a line or pick the wrong one of two. What the movement
           * does is a separate field and is still always chosen.
           */
          ...(creditNamed ? { debtId: makeDebtId(creditNamed) } : {}),
          /*
           * Theirs, and what it was: "Globe Postpaid" stays on the row, so
           * the next one is known as his too.
           */
          ...(forSomeone ? { debtId: forSomeone.person.id, description: thingIn(text, transactions, forSomeone.person.name) } : {}),
        }
      : emptyDraft(asOf);
    // The wallet goes on the side the effect moves money through.
    const effect = behalf?.effect ?? debtSaid?.effect;
    const moved = effect ? withDebtEffect(filled, effect) : filled;
    const partial =
      sent.fee > 0 && (moved.debtEffect === "repay" || moved.debtEffect === "lend") ? { ...moved, fee: sent.fee } : moved;

    /*
     * What the credit line paid for: the kind named, from the owner's own
     * list or their history, and the words for the description.
     */
    const boughtWith: Draft | undefined = debtSaid?.bought
      ? (() => {
          const kinds = reference.spendingTypes.map((k) => (typeof k === "string" ? k : k.name));
          const said = ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
          const named = [...kinds, ...reference.bills, ...reference.subscriptions].sort((x, y) => y.length - x.length).find((k) => said.includes(` ${k.toLowerCase()} `));
          const item = named ?? itemFromHistory(text, transactions.filter((t) => t.type === "Spending"))?.item ?? kindByWord(text, reference);
          const category = reference.bills.includes(item) ? "Bills" : reference.subscriptions.includes(item) ? "Subscriptions" : "Spending";
          const what = (/\bfor\s+(?:my\s+|the\s+|a\s+)?([a-z][a-z ]{1,40}?)\s+(?:using|with|via|thru|through|by)\b/i.exec(text) ?? /\bfor\s+(?:my\s+|our\s+|the\s+|a\s+)?([a-z][a-z ]{1,40}?)\s*(?=[,.\d₱]|$|\b(?:today|yesterday|and|but|so)\b)/i.exec(text))?.[1]?.trim() ?? "";
          return { ...emptyDraft(partial.date), flow: "Spending", category, item, description: what || item.toLowerCase(), amount: partial.amount, fromWallet: partial.toWallet, status: "Paid" } as Draft;
        })()
      : undefined;

    return {
      draft: partial,
      because: forSomeone
        ? [forSomeone.because]
        : creditNamed
          ? [`Filed against ${creditNamed}, which the message named.`]
          : [],
      worthOffering: false,
      settled: [],
      readsAsDebt,
      interestUnstated: debtSaid?.interestUnstated ?? false,
      interestInside: debtSaid?.interestInside ?? false,
      passThrough: passing,
      ...(boughtWith ? { boughtWith } : {}),
    };
  }

  const accounts = [...reference.wallets, ...reference.savings];
  // "Oct 9 to 11", "from October 9 to October 11", "9-11 Oct": spending over several days (`covers.ts`).
  const span = daysIn(text, asOf);
  const { date, said } = span ? { date: span.from, said: true } : dateIn(text, asOf);

  /**
   * The fee, before the amount.
   *
   * A transfer usually names both ("sent 1000 to gcash, 15 fee"), and the
   * ledger holds PHP 458.00 of them. Read first, and its digits removed
   * before the amount is looked for, so the fee is not mistaken for the
   * amount in "fee 15" and the amount is not mistaken for the fee.
   */
  // The days of a stretch are not money: "oct 9-11 travel 9500" is PHP 9,500.00, never PHP 11.00.
  const { fee: feeSaid, rest } = feeIn(span ? text.replace(span.said, " ") : text);

  /**
   * A figure inside the name of a thing is not an amount.
   *
   * "I paid my spotify and my google drive and my microsoft office 365 from
   * gcash" came back as PHP 365.00. The 365 is part of the subscription's
   * name, and reading it as the price is the kind of wrong that looks
   * entirely reasonable on the card.
   *
   * Every name the owner keeps that has a digit in it is removed before the
   * figure is looked for. Longest first, so "Microsoft Office 365" goes
   * before anything shorter sitting inside it.
   */
  const numbered = [
    ...reference.bills,
    ...reference.subscriptions,
    ...reference.revenueCategories,
    ...reference.spendingTypes.map((t) => t.name),
  ]
    .filter((name) => /\d/.test(name))
    .sort((a, b) => b.length - a.length);

  let withoutNames = rest;
  for (const name of numbered) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    withoutNames = withoutNames.replace(new RegExp(escaped, "gi"), " ");
    /*
     * And said short: "microsoft 365 299 maya" and "Office 365 subscription
     * 299" are how the owner writes it, and each was read as PHP 365.00 for a
     * PHP 299.00 payment (their ledger, replayed 14 December 2026). The
     * figure goes when a word of the same name sits right beside it.
     */
    const parts = name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    const digits = parts.filter((w) => /^\d+$/.test(w));
    const named = parts.filter((w) => w.length >= 3 && !/\d/.test(w));
    if (digits.length > 0 && named.length > 0) {
      const d = digits.join("|");
      const w = named.join("|");
      withoutNames = withoutNames.replace(new RegExp(String.raw`\b(${w})\s+(?:${d})\b`, "gi"), "$1 ").replace(new RegExp(String.raw`\b(?:${d})\s+(${w})\b`, "gi"), " $1");
    }
  }

  /*
   * A fee that is the thing paid for: "paid tuition fee 3,200 cash",
   * "entrance fee 80", "field trip fee 12,000" (the owner's own entries,
   * replayed 14 December 2026). Its one figure went into the fee, the amount
   * was left blank, and answering "how much" with the same figure would have
   * counted it twice. A fee is charged on top of an amount, so with no other
   * figure in a spending sentence, the figure is the amount.
   */
  const feeIsTheThing = feeSaid > 0 && flow === "Spending" && amountIn(withoutNames) === null;
  const fee = feeIsTheThing ? 0 : feeSaid;
  const amount = feeIsTheThing ? feeSaid : amountIn(withoutNames);

  /**
   * Both ends, read from the prepositions first and only then from the
   * sentence as a whole. A transfer names two wallets and the words say which
   * is which; a purchase usually names one, and either reading finds it.
   */
  const stated = walletAfter(text, FROM_WORDS, accounts);

  /**
   * Whose pocket the money landed in, which is the whole question.
   *
   * CLAUDE.md's transfer rule turns on one thing: a named destination is
   * still your money and only the fee is spending, a blank one means it left
   * your accounts and the whole amount is. So reading the destination wrong
   * does not misfile a row, it misstates what you spent.
   *
   * Three signals, in this order, all read from the words after "to":
   *
   *   theirs   a person, or a possessive that is not yours. "to my mom's
   *            gcash" names Gcash and is not your Gcash, so the account it
   *            names is thrown away rather than trusted.
   *   mine     "my", "our", "own". Yours even when the name is one this app
   *            does not hold, like "to my savings".
   *   neither  a destination was named and nothing says whose it is. That
   *            is a question, not a guess, so nothing is settled and the
   *            assistant asks.
   */
  const toClause = firstClause(text, TO_WORDS);
  const whose = flow === "Transfer" ? somebodyBefore(toClause, accounts) : "";
  /*
   * "Sent money via InstaPay to D** C. (Wallet B)": the account in brackets
   * after a name is that person's, and it was booked as the owner's own Gcash,
   * so money that left read as money still held (24 December 2026 replay). An
   * account of theirs keeps its brackets: "Maya Bank (Personal savings)".
   */
  const bracketed = /^\s*(?!my\b|our\b)([a-z][\w*.'-]*(?:\s+[a-z*][\w*.'-]*){0,5})\s*\(\s*[a-z][^)]*\)/i.exec(toClause);
  const inBrackets = bracketed !== null && walletIn(bracketed[1] ?? "", accounts) === "";
  const theirs = SOMEONE_ELSE.test(toClause) || THEIR_POSSESSIVE.test(toClause) || whose !== "" || inBrackets;
  const mine = !theirs && MINE.test(toClause);
  /*
   * "I put 1000 in my savings bank from wallet b": after put, deposit or
   * save, "in" names where it went. Only after those verbs: "spent 50 in
   * cash" is where it was paid from (21 December 2026 sweep).
   */
  const destination = theirs
    ? ""
    : walletAfter(text, TO_WORDS, accounts) || (flow === "Transfer" && /\b(?:put|deposit(?:ed)?|saved?)\b/i.test(text) ? walletAfter(text, ["in"], accounts) : "");

  // "cash out" says what was done, not which account: "nag cash out ako 300 sa maya" left Maya, not Cash.
  const plain = text.replace(/\bcash(?:ed)?[- ]?out\b/gi, " ");
  // "300 maya to my friends gcash": the friend's account is not where it came from (owner, 2 December 2026).
  const loose = theirs ? sourceOf(plain, accounts, true) : walletIn(plain, accounts);
  /*
   * "I spend 350 today to my maya food" paid from Maya. A purchase has no
   * destination wallet, so a wallet named after "to" is where it was paid
   * from, not where it went.
   */
  /*
   * "Transfer extra cash to cash": the account before "to" is the one it
   * came out of, with no "from" to say so (5 October 2026). Only for a
   * transfer that names where it went, and never that same account.
   */
  const headWallet = (() => {
    if (flow !== "Transfer" || stated || !destination) return "";
    const to = /\b(?:to|into)\b/i.exec(text);
    const head = to ? walletIn(text.slice(0, to.index), accounts) : "";
    return head && head !== destination ? head : "";
  })();
  const source = stated || headWallet || (flow === "Spending" ? destination || loose : destination ? "" : loose);

  const because: string[] = [];
  if (said && date !== asOf) because.push(`Dated ${formatMedium(date)}, from what you said.`);
  /*
   * What was read differently from how it was written, said on the card
   * (27 October 2026 sweep): "spent -50" became PHP 50.00, "50.555" a figure
   * with a stray digit, "feb 30" today, all without a word.
   */
  if (amount !== null && /(?:^|[\s(:])[-\u2212]\s*(?:₱|php\s*)?\d/i.test(text) && !/\d\s*[-\u2212]\s*\d/.test(text)) {
    because.push(`Read as ${formatMoney(amount)}: an amount is never below zero. Money back is a refund: say "refund ${formatMoney(amount, { symbol: false })} to cash".`);
  }
  if (amount !== null && /\d\.\d{3,}/.test(text)) because.push(`Read as ${formatMoney(amount)}: money is counted to the centavo, two places.`);
  because.push(...worked.notes);
  const trouble = amount
    ? ""
    : foreign
      ? `${foreign} is not in pesos, and no rate is assumed. Say what it came to in pesos, as the account was charged.`
      : range
        ? `${range} is a range, and an entry needs one figure. Say how much it was.`
        : amountTrouble(withoutNames);
  if (trouble) because.push(trouble);
  if (!said) {
    // Only a day that cannot be: a month and a day past its last, or a month past twelve.
    const named = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})\b/i.exec(text);
    // "31 november" as well as "november 31": it was dated today without a word (22 December 2026 sweep).
    const dayFirst = named ? null : /\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i.exec(text);
    const slashed = /\b(\d{1,2})\/(\d{1,2})\/((?:19|20)?\d{2})\b/.exec(text);
    const year = Number(asOf.slice(0, 4));
    const daysIn = (m: number): number => new Date(Date.UTC(year, m, 0)).getUTCDate();
    const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
    const spelled = named ?? dayFirst;
    const namedMonth = spelled ? MONTHS.indexOf(((named ? named[1] : dayFirst?.[2]) ?? "").toLowerCase()) + 1 : 0;
    const namedDay = Number(named ? named[2] : dayFirst?.[1]);
    const impossible =
      (spelled && namedMonth > 0 && namedDay > daysIn(namedMonth)) ||
      (slashed && (Number(slashed[1]) > 12 || Number(slashed[1]) < 1 || Number(slashed[2]) > daysIn(Math.min(12, Math.max(1, Number(slashed[1]))))));
    if (impossible) because.push(`"${(spelled ?? slashed)?.[0] ?? ""}" is not a day on the calendar, so it is dated today. Check the date.`);
  }

  /**
   * Said outright, rather than assumed from a bare "to".
   *
   * The old rule fired on any "to" followed by anything, so a sentence that
   * merely explained itself ("withdrew 5000 to buy food") counted the whole
   * amount as gone. It has to be a recipient: a person, or a name that is
   * not one of your accounts and not one of your own possessives.
   */
  const wentSomewhereElse =
    theirs ||
    /**
     * "I paid my friend 1000 using gcash" names no destination at all.
     *
     * The person is the object of the verb rather than the end of a "to"
     * clause, so there is nothing after "to" to read. It still left your
     * accounts, and that is the whole reason this sentence is a transfer.
     */
    (PAID_A_PERSON.test(text) && !destination) ||
    (!destination && !mine && toClause !== "" && !PURPOSE.test(toClause)) ||
    /*
     * "I sent 240 via instapay from Wallet A": sent over a bank rail, with the one
     * account it left. The owner's note on it: "this should be transfer ...
     * to someone else". "Moved" and "transferred" still ask, and so does one
     * said to go to an account of their own.
     */
    (!destination && !mine && SENT_BY_RAIL.test(text)) ||
    /\bout\s+of\s+(?:my|your|our|the)\s+accounts?\b/i.test(text);

  const leftYourAccounts = flow === "Transfer" && wentSomewhereElse;

  const settled: Blank[] = leftYourAccounts ? ["toWallet"] : [];
  if (leftYourAccounts) {
    const name = whose ? `${whose.charAt(0).toUpperCase()}${whose.slice(1)}` : "";
    because.push(
      theirs && !whose
        ? "That account is somebody else's, so it left your accounts and the whole amount counts as spending."
        : `It went to ${name || backTo?.who || "someone else"}, so it left your accounts and the whole amount counts as spending.`,
    );
    if (backTo) because.push(`${backTo.who} is not one of your debts. If you borrowed this from ${backTo.who}, record the borrowing first, then this pays it back.`);
    if (whose && !stated && source && source !== cashWallet(reference.wallets)) because.push(`Read as sent from your ${source}. If ${source} is where ${name} got it, pick the account it came from.`);
  }

  /**
   * An item the sentence named outright beats any hint.
   *
   * "I paid 500 for food at shell" is Food. Shell sells fuel, but the owner
   * said what they bought, and a shop's name is only evidence when the
   * sentence is otherwise silent about it.
   */
  const itemsHere =
    flow === "Spending" || flow === "Revenue"
      ? itemsFor(flow, flow === "Revenue" ? "Revenue" : "Spending", reference)
      : [];
  /*
   * One of their bills or subscriptions named outright, longest first: "paid
   * globe at home wifi 999 from maya" is that bill. Only the spending kinds
   * were looked at, so "globe" was taken as load and the bill was filed as
   * Online Buy, where its budget line and due date never saw it (4 October
   * 2026, `monthScenarios.test.ts`).
   */
  const recurringNamed =
    flow === "Spending"
      ? recurringIn(
          text,
          [...reference.bills, ...reference.subscriptions],
          [...new Set(transactions.filter((t) => t.type === "Spending" && (t.category === "Bills" || t.category === "Subscriptions") && t.date >= shift(asOf, -62)).map((t) => t.item))],
        )
      : "";
  // Where it was bought is not what was bought: "snacks near school" is food (23 December 2026 sweep).
  const bought = flow === "Spending" ? withoutPlaces(mealAtSchool(text), itemsHere, (left) => kindsNamed(left, itemsHere).length > 0 || kindForHint(itemHintIn(left), reference.spendingTypes, left) !== "") : text;
  const kindsHere = recurringNamed ? [] : kindsNamed(bought, itemsHere);
  /*
   * Set here only when the history below would not find it: a name in
   * another form or with a slip, or two names, where the first one wins.
   */
  const firstKind = kindsHere.length > 1 || (kindsHere.length === 1 && !kindsHere[0]!.exact) ? (kindsHere[0]?.name ?? "") : "";
  if (firstKind) {
    const others = [...new Set(kindsHere.slice(1).map((k) => k.name).filter((n) => n !== firstKind))];
    because.push(`Booked as ${firstKind}, which you named${others.length > 0 ? ` first; you also named ${others.join(" and ")}. Check the item` : ""}.`);
  }
  const statesAnItem = recurringNamed !== "" || kindsHere.length > 0;
  const hint = statesAnItem ? "" : itemHintIn(bought);
  const filipinoItem =
    hint && flow === "Spending"
      ? kindForHint(hint, reference.spendingTypes, bought)
      : hint && flow === "Revenue"
        // Money in is one of their kinds of income. A gift of money was given a kind of spending (1 January 2027).
        ? (itemsFor(flow, "Revenue", reference).find((name) => name.toLowerCase() === hint) ?? "")
        : "";

  /*
   * Interest earned lands in the savings account the sentence means. "maya
   * savings" is not the wallet Maya: it is the savings account with Maya in
   * its name, when there is one. "credited to maya" names the wallet itself
   * and stays there.
   */
  const savingsNamed = earnsInterest && /\b(savings?|deposit)\b/i.test(text)
    ? reference.savings.find((name) => {
        const words = name.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && w !== "personal" && w !== "savings" && w !== "bank");
        return words.length > 0 && words.every((w) => new RegExp(`\\b${w}\\b`, "i").test(text));
      }) ?? ""
    : "";
  const interestItem = earnsInterest ? (reference.revenueCategories.find((c) => /interest/i.test(c)) ?? "") : "";

  /*
   * Cash taken out goes into Cash. "i withdraw from maya 1000 16 fee" left
   * the destination blank, and a blank one means the money left the owner's
   * accounts; the owner, 29 September 2026: "since it's physical withdraw
   * means cash". A withdrawal that names where it went keeps that.
   */
  const cashIn = cashWallet(reference.wallets);
  const intoCash =
    flow === "Transfer" && WITHDRAWING.test(text) && !destination && !leftYourAccounts && cashIn !== "" && source !== cashIn;
  if (intoCash) because.push(`Taken out as cash, so into ${cashIn}.`);
  /*
   * A machine gives whole hundreds, so a withdrawal's one figure with a few
   * pesos over is the cash and the machine's fee together (`cashAndFee`).
   * "You withdrew ... at BANCNET ATM", with a few pesos over, was a transfer of the whole
   * figure, putting the fee into Cash as well (owner's chat, 12 November
   * 2026). Only with no fee said, and said on the card.
   */
  const machine = intoCash && fee === 0 && amount !== null ? cashAndFee(amount) : null;
  if (machine) because.push(`${formatMoney(amount ?? 0)} left ${source || "the account"}: ${formatMoney(machine.cash)} of cash and a ${formatMoney(machine.fee)} machine fee, since a machine gives whole hundreds. Change it if that is not so.`);

  const base: Draft = {
    ...emptyDraft(date),
    flow,
    category: flow === "Revenue" ? "Revenue" : flow === "Transfer" ? "Transfer" : "Spending",
    fromWallet: flow === "Revenue" ? "" : source,
    toWallet:
      flow === "Revenue"
        ? savingsNamed || destination || loose
        : flow === "Transfer"
          ? intoCash
            ? cashIn
            : destination !== source
              ? destination
              : ""
          : "",
    amount: machine ? machine.cash : amount,
    fee: machine ? machine.fee : fee,
    status:
      flow === "Transfer" && WITHDRAWING.test(text)
        ? "Withdrawn"
        : flow === "Transfer" && DEPOSITING.test(text)
          ? "Done"
          : (STATUS_FOR[flow] ?? ""),
    /**
     * The thing bought, when it was named in Filipino.
     *
     * Every other route to an item reads English or looks the phrase up in
     * past rows, so "bumuli ako ng pagkain" had no item and no history to
     * find one in. The hint is matched against the owner's own list, so this
     * can only ever choose an item they already have: a word with no match
     * leaves the field blank exactly as before.
     */
    ...(recurringNamed ? { item: recurringNamed } : firstKind ? { item: firstKind } : filipinoItem ? { item: filipinoItem } : {}),
    ...(interestItem ? { item: interestItem, description: "Interest earned" } : {}),
    /**
     * The credit line, when the sentence named one.
     *
     * The debt card asks two things nobody should guess at: which line, and
     * what the movement does. The second genuinely is not in a sentence. The
     * first often is, in so many words, and asking for it anyway made the
     * card feel like it had not read the message at all.
     *
     * Only ever filled from an exact name on the owner's own list, so this
     * cannot invent a credit line or pick the wrong one of two. What it does
     * is a separate field and is still always chosen.
     */
    ...(creditNamed ? { debtId: makeDebtId(creditNamed) } : {}),
    // Tells `checkDraft` the blank destination is the answer rather than a
    // field nobody filled in yet. See `Draft.sentOut`.
    ...(leftYourAccounts ? { sentOut: true } : {}),
  };

  /**
   * A transfer whose destination is not one of your accounts.
   *
   * "I sent money to my friend gotyme 1000 using my gcash" became a transfer
   * from Gcash to Gcash, was refused as needing two different wallets, and
   * then asked which account it went into: it offered the five names and
   * refused the answer, because a friend's bank is not one of them.
   *
   * A blank destination is the answer, not a gap. CLAUDE.md's transfer rule:
   * a named destination is still your money and only the fee is spending; a
   * blank one means it left your accounts and the whole amount is.
   */
  const fromRows = inferFromHistory(base, transactions, reference, bought);
  /*
   * The owner's entries said nothing about the thing, and it has an everyday
   * word: "laundry 150", "fixed my bike 200" (`weakHintIn`). Last, so what
   * they did with the word before always comes first, and said on the card.
   */
  const nearest = fromRows.draft.item.trim() ? "" : flow === "Spending" ? kindForHint(weakHintIn(text), reference.spendingTypes, text) : flow === "Revenue" ? incomeKindMeant(text, reference.revenueCategories) : "";
  const guessed = nearest ? { ...fromRows.draft, item: nearest } : fromRows.draft;
  const guessedWhy = nearest ? [...fromRows.because, `Booked as ${nearest}, the nearest of your kinds. Check it.`] : fromRows.because;
  /*
   * "Spent 50 on food from paypal": an account the owner does not have. It
   * was booked from Cash, where most food came from, with "paypal" left in
   * the description and nothing said (21 December 2026 sweep). The account
   * is left to pick, and the card says why. Only a word that reads as an
   * account (a known kind of one, or "my ...", "... wallet"), so "lunch from
   * the canteen" is still a shop.
   */
  const strayAccount = flow !== "Revenue" && !source ? unknownAccount(text, [...accounts, ...(reference.credits ?? []), ...people.map((p) => p.name)]) : "";
  const inferred = strayAccount ? { ...guessed, fromWallet: "" } : guessed;
  const fromHistory = strayAccount
    ? [...guessedWhy.filter((line) => !/^Paid from /.test(line)), `"${strayAccount}" is not one of your accounts, so where it was paid from is left to pick. If it is new, add it in Settings, Accounts first.`]
    : guessedWhy;

  /*
   * A bill or subscription by name is filed on its own list: "paid spotify
   * 149 maya" read Spotify as the item under plain Spending, a kind no
   * spending list has (3 October 2026), so its budget line and its due date
   * never saw the payment.
   */
  const recurringList: Draft["category"] =
    inferred.flow !== "Spending" || !inferred.item.trim()
      ? ""
      : reference.bills.some((b) => b.trim().toLowerCase() === inferred.item.trim().toLowerCase())
        ? "Bills"
        : reference.subscriptions.some((b) => b.trim().toLowerCase() === inferred.item.trim().toLowerCase())
          ? "Subscriptions"
          : "";
  const filed = recurringList && inferred.category !== recurringList ? { ...inferred, category: recurringList } : inferred;
  /*
   * "Move everything from Wallet B to Wallet A" said how much: what is in
   * it. It asked "How much was it?" (22 December 2026 sweep). By the entries
   * up to that day, and said on the card, so a balance that is off is seen.
   */
  const whole =
    amount === null && filed.flow === "Transfer" && filed.fromWallet.trim() !== "" && filed.toWallet.trim() !== "" && filed.fromWallet !== filed.toWallet && /\b(?:everything|all\s+(?:of\s+)?(?:my\s+|the\s+)?(?:money|balance|funds)|all\s+of\s+it|lahat|whole\s+balance|entire\s+balance)\b/i.test(text)
      ? walletBalance(transactions.filter((t) => t.date <= filed.date), filed.fromWallet)
      : 0;
  const draft = whole > 0 ? { ...filed, amount: whole } : filed;
  if (whole > 0) because.push(`All of ${filed.fromWallet}: ${formatMoney(whole)} by your entries. Check it against the app itself, and add any fee.`);

  /**
   * Worth showing when the sentence gave a figure, or the ledger recognised
   * what it was about. Neither on its own is nothing: "I paid spotify" has no
   * figure but a known item, and "I spent 500" has a figure and no item. Both
   * become a card with one question on it, which is the point.
   */
  /*
   * A transfer between two accounts it names is worth it too, figure or
   * not: "Transfer extra cash to cash" (5 October 2026) is a whole entry
   * with one question, how much, which "all of it" can answer.
   */
  const namedTransfer = draft.flow === "Transfer" && draft.fromWallet.trim() !== "" && draft.toWallet.trim() !== "" && draft.fromWallet !== draft.toWallet;
  /*
   * An item the ledger guessed from habit, with no figure and nothing said to
   * have happened, is not an entry: "income vs spending this year" became a
   * Random card and "look for a pattern in my spending" an Unknown one, each
   * asking "How much was it?" (26 October 2026). The item has to be in the
   * words ("I paid spotify", "gas usual amount cash"), or something has to
   * have happened ("I bought lunch").
   */
  const itemSaid = draft.item
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .some((w) => w.length >= 3 && text.toLowerCase().includes(w));
  /*
   * Asking for advice, or why, is never a card, figure or not: "help me why
   * i spent this like always in a bad way" became Self Care at its usual
   * amount (10 November 2026), the figure taken from habit.
   */
  // "pay 6000 laptop in 3 months installments" is a plan over months, never 6,000.00 leaving today.
  const overMonths = /\b(?:pay|buy|get)\b/i.test(text) && !/\b(?:paid|bought|got)\b/i.test(text) && /\b(?:in|over|for)\s+(?:\d{1,2}|two|three|four|five|six|twelve)\s+(?:months?|installments?|instalments?)\b/i.test(text);
  const worthOffering = !overMonths && !isAdvice(text) && !talksRate(text) && !spentBySomeoneElse(text) && (amount !== null || (Boolean(draft.item.trim()) && (itemSaid || saysItHappened(text) || trouble !== "")) || namedTransfer);
  const spread = span && draft.flow === "Spending" && span.to > span.from;

  return {
    draft: spread ? { ...draft, date: span.from, coversTo: span.to } : draft,
    because: [...because, ...fromHistory],
    worthOffering,
    settled,
    readsAsDebt: false,
    named: {
      flow: flowOf(text) !== null || earnsInterest,
      fromWallet: base.fromWallet !== "",
      toWallet: base.toWallet !== "",
      item: kindNamed(text, draft.flow, reference),
    },
  };
}

/** Kinds of account people pay with, by name, for `unknownAccount`. */
const ACCOUNT_WORDS = /^(?:paypal|gcash|g-cash|maya|paymaya|gotyme|seabank|grabpay|shopeepay|coins|bpi|bdo|unionbank|landbank|metrobank|rcbc|pnb|chinabank|security\s*bank|eastwest|wise|payoneer|revolut|venmo|cashapp|zelle)$/i;

/**
 * An account named as where money came from that is none of the owner's:
 * "from paypal", "using my bdo", "via gotyme wallet". Empty when every
 * account named is theirs, or the word reads as a shop or a place.
 */
export function unknownAccount(text: string, known: readonly string[]): string {
  const flat = ` ${text.toLowerCase().replace(/[^a-z0-9-]+/g, " ")} `;
  if (known.some((name) => name.trim() && flat.includes(` ${name.toLowerCase().replace(/[^a-z0-9-]+/g, " ").trim()} `))) return "";
  const m = /\b(?:from|using|via|thru|through|with)\s+(my\s+)?([a-z][a-z0-9-]{1,19})(\s+(?:wallet|account|acct|card|app|bank))?\b/i.exec(text);
  const word = m?.[2] ?? "";
  if (!word || /^(?:the|a|an|my|our|it|that|this|them|him|her|me|cash|wallet|account|card|bank|friends?|work|home|school)$/i.test(word)) return "";
  // "with my mom" is company, not an account: "with" counts only for a known kind of account or "... wallet".
  const byMine = Boolean(m?.[1]) && !/^with$/i.test(/^\S+/.exec(m?.[0] ?? "")?.[0] ?? "");
  return ACCOUNT_WORDS.test(word) || byMine || m?.[3] ? word : "";
}

/**
 * The one kind of the owner's own that a sentence names word for word.
 *
 * "school contribution for thesis" names School, which is
 * one of their spending types, and the model filed it as Food (owner, 11
 * December 2026: "the contribution said its food but school"). A kind said
 * in so many words is not a judgement about free text. Only one: a sentence
 * that names two ("treat food") leaves the choice to the model, and a name
 * inside a longer one named too ("Globe" in "Globe at Home Wifi") is that
 * longer one.
 */
export function kindNamed(text: string, flow: Draft["flow"], reference: ReferenceLists): string {
  const pool =
    flow === "Spending"
      ? [...reference.spendingTypes.map((t) => t.name), ...reference.bills, ...reference.subscriptions]
      : flow === "Revenue"
        ? reference.revenueCategories
        : [];
  const said = [...new Set(pool.filter((name) => name.trim() !== "" && namesCredit(text, name)))];
  const whole = said.filter((name) => !said.some((other) => other !== name && namesCredit(other, name)));
  return whole.length === 1 ? whole[0]! : "";
}

/**
 * A fee named in the sentence, and what is left once it is taken out.
 *
 * "sent 1000 to gcash with 15 fee" and "fee 15" both say the same thing, and
 * both would otherwise have their fee read as the amount. Removing the words
 * that named it is what keeps the two figures apart.
 */
/** Fees a lender adds to a debt, which are charges on it and never a fee for sending money. */
const LENDER_FEE = /\b(?:service|dst|stamp|documentary|interest|penalty|late|processing|finance charge)\b/i;

function feeIn(text: string): { fee: number; rest: string } {
  const patterns = [
    // "15 fee", "15 pesos fee", "15 charge", "+ 10 transaction fee" (owner's chat, 1 November 2026: the fee was lost)
    /(?:\+\s*)?(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d{1,2})?)\s*(?:pesos?\s*)?(?:(?:transaction|transfer|sending|send|bank|atm|withdrawal|cash[\s-]?out|cash[\s-]?in|convenience|service|processing)\s+)?(?:fees?|charges?)\b/i,
    // "fee 15", "fee of 15", "charge: 15", "transaction fee 10"
    /\b(?:(?:transaction|transfer|sending|send|bank|atm|withdrawal|cash[\s-]?out|cash[\s-]?in|convenience|service|processing)\s+)?(?:fees?|charges?)\s*(?:of|is|are|:)?\s*(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d{1,2})?)/i,
  ];

  /*
   * Both shapes can fit one sentence: "transfer gcash to maya 900 fee 15"
   * reads as "900 fee" and as "fee 15". The first shape won, and the card
   * was the fee sent with the amount as its fee (29 November 2026). A fee is the
   * smaller of the two, so that is the one taken.
   */
  const found = patterns
    .map((pattern) => {
      const match = pattern.exec(text);
      const fee = match?.[1] ? readMoney(match[1]) : null;
      return match && fee !== null && fee > 0 ? { fee, rest: text.replace(match[0], " ") } : null;
    })
    .filter((f): f is { fee: number; rest: string } => f !== null);
  if (found.length === 0) {
    const charged = chargedOnTheMove(text);
    const fee = charged ? readMoney(charged.figure) : null;
    return charged && fee !== null && fee > 0 ? { fee, rest: text.replace(charged.clause, " ") } : { fee: 0, rest: text };
  }
  return found.reduce((a, b) => (b.fee < a.fee ? b : a));
}

/**
 * One message, several entries.
 *
 * ── The sentence this exists for ──────────────────────────────────────────
 *
 *   "Transfer 1000 to my firend maya payment for things I bought and also
 *    add spending treat food 1000 paid gcash and also I paid my spotify and
 *    globe at home for next month"
 *
 * Four things happened. One row was created. Splitting only ever looked at
 * line breaks, so a message typed as one paragraph was one entry however
 * many times it said "and also".
 *
 * ── Why splitting liberally is safe here ──────────────────────────────────
 *
 * It is not this function's job to decide whether a split was right. It
 * offers the pieces, and the caller keeps them only when each piece reads as
 * an entry on its own. So "I paid 250 for gas and food" splits, fails that
 * test, and goes back to being one message: the cost of a wrong split is a
 * discarded guess, not a wrong row.
 *
 * `and` alone is deliberately not a separator. It joins two halves of one
 * thought far more often than it joins two entries, and "gas and food" is
 * the ordinary case.
 */
/*
 * "In exchange" and "in return" join two halves of one swap: "I send 500
 * maya + 10 fee to my friend's bank wallet in exchange she gave me 500 in
 * cash" was read whole as an income of ₱500.00 (owner, 19 December 2026).
 * Cut in two, the halves meet in `payback.ts` as one withdrawal.
 */
const JOINS =
  /(?:\band also\b|\bthen also\b|\band then\b|\bthen\b|,?\s*(?:and\s+)?in\s+(?:exchange|return)\b|\bkapalit\b|\balso add\b|\balso i\b|\bplus i\b|\bpagkatapos\b|\btapos\b|;|\band\b(?=\s*(?:₱|php\s*)?\d))/i;

/**
 * The verb at the front of the first clause, if it is short enough to lend.
 *
 * "I paid", "paid", "I spent", "I sent". Everything before the first figure,
 * capped at four words: past that it is not a verb phrase, it is the start of
 * a description, and prefixing later clauses with a description would invent
 * words the owner did not write.
 */
function leadingVerb(part: string): string {
  const match = /^([a-z' ]{2,40}?)\s*(?=(?:₱|php\s*)?\d)/i.exec(withoutOpeningDay(part).trim());
  const lead = match?.[1]?.trim();
  if (!lead) return "";
  const words = lead.split(/\s+/);
  return words.length <= 4 ? lead : "";
}

/** Starts with a figure, so it has no verb of its own to read. */
const startsWithFigure = (part: string): boolean => /^(?:₱|php\s*)?\d/i.test(part.trim());

/** A verb of paying, buying, eating, moving or taking money, with its subject: "I paid", "i withdraw". */
const VERB_PHRASE =
  /\b(?:(?:i|we|my\s+\w+)\s+)?(?:also\s+|then\s+|just\s+)?(?:paid|pay|payed|bought|buy|spent|spend|purchased|ordered|loaded|topped up|ate|eat|drank|sent|send|gave|give|withdrew|withdraw|withdrawn|transferred|transfer|received|got|earned|borrowed|lent|deposited|saved|set\s+aside|nagbayad|bumili|binili|kumain|nagpadala|nag-withdraw|nagwithdraw)\b/i;

/** The verb a clause opens with, to lend to a clause after it that has none. */
function verbPhrase(part: string): string {
  const m = VERB_PHRASE.exec(part);
  return m ? m[0].trim() : "";
}



/** A clause that is only a fee: "16 fee", "fee of 15", "with 10 charge". */
// "with 75.52 fees" was cut off as its own borrowing, ₱75.52 with ₱75.52 of fees on it (3 November 2026): plurals and interest too.
// And what it was charged for after it: "and 50 fees for the transfer" was a second entry (3 November 2026).
const FEE_ONLY = /^\s*(?:(?:with|a|the|plus|and)\s+)?(?:(?:₱|php\s*)?\d[\d,.]*\s*(?:pesos?\s*)?(?:(?:service\s+)?fees?|charges?|interest|tax)|(?:(?:service\s+)?fees?|charges?|interest|tax)\s*(?:of|is|are|:)?\s*(?:₱|php\s*)?\d[\d,.]*)(?:\s+(?:for|on|sa)\s+(?:the\s+|it\b|that\b|this\b|my\s+)?\s*(?:transfer|sending|send|withdrawal|withdrawing|cash[\s-]?(?:out|in)|payment|it|that|this)?)?\s*[.!?]?\s*$/i;

/**
 * "and" between two things, each with its own figure, is two entries.
 *
 * "I paid 150 for my school and honorarium 300" and "i ate lunch 95 and buy
 * water 25" are two each (29 September 2026). "and" before a figure was
 * already a split; before a word it was not, because "gas and food" is one
 * purchase. So only where both sides carry a figure of their own, and the
 * second opens with a verb or a few words and then its figure. Never before
 * a fee, which belongs to what it was charged on.
 */
function splitOnAnd(part: string): string[] {
  // "and", Tagalog "at", "tsaka" and "saka", and a comma between two things with their own figures.
  const pieces = part.split(/(\s+(?:and|at|tsaka|saka|&)\s+|,\s+)/i);
  if (pieces.length < 3) return [part];
  const out: string[] = [pieces[0] ?? ""];
  for (let k = 1; k < pieces.length; k += 2) {
    const joint = pieces[k] ?? " ";
    const piece = pieces[k + 1] ?? "";
    const before = out[out.length - 1] ?? "";
    const opensAsEntry =
      VERB_PHRASE.test(piece.split(/\s+/).slice(0, 3).join(" ")) ||
      // "A pair of shoes 1200", "2 bottles of water 40": how it is counted is not more words about it.
      /^\s*(?:(?:an?|the|some|my|\d{1,2})\s+)?(?:(?:pairs?|packs?|box(?:es)?|bottles?|cups?|kilos?|kg|bags?|sets?|pieces?|pcs|plates?|bowls?|cans?|sacks?|trays?|dozens?|slices?|order)\s+(?:of|ng)\s+)?(?:[a-z][a-z'-]*\s+){1,3}(?:₱|php\s*)?\d/i.test(piece) ||
      /^\s*(?:₱|php\s*)?\d/i.test(piece);
    // A shop's number is not a figure: "I bought food 711, 100 pesos" is one purchase at 7-Eleven, not a ₱0.00 card and a ₱100.00 one (25 October 2026).
    const money = (s: string): boolean => namesMoney(withoutShopNumbers(s, part));
    /*
     * "at" before a place is English, not the Tagalog "and": "withdrew 3300
     * at an atm with 18 fee" was cut at "at", and the fee became a sentence
     * of its own that could not be read (16 November 2026 robot).
     */
    const atAPlace = /^\s+at\s+$/i.test(joint) && /^\s*(?:a|an|the|my|our|sm|bdo|bpi|mall|store|shop|atm|home|school|work|office|\d{1,2}(?::\d{2})?\s*(?:am|pm))\b/i.test(piece);
    // A piece whose only figure is a fee belongs to what it was charged on.
    const onlyAFee = /\b(?:with|plus|and)\s+(?:an?\s+|the\s+)?(?:₱|php\s*)?\d[\d,.]*\s*(?:pesos?\s+)?(?:fee|charge)s?\b/i.test(piece) && (piece.match(/\d[\d,.]*/g) ?? []).length === 1;
    // "mom gave me 1000 to buy her medicine, it cost 850": what it cost her is not a second entry of theirs.
    const costOfTheirs = /^\s*(?:it|that|this|which)\s+(?:only\s+)?(?:cost|came\s+to|was)\b/i.test(piece) && readBehalf(before)?.side === "held";
    if (money(before) && money(piece) && opensAsEntry && !FEE_ONLY.test(piece) && !atAPlace && !onlyAFee && !costOfTheirs) {
      out.push(piece);
    } else {
      out[out.length - 1] = `${before}${joint}${piece}`;
    }
  }
  return out;
}

/**
 * "I earned 12000 from my job, half went to maya and half to gcash" is two
 * entries of PHP 6,000.00, one into each wallet. It was one card of PHP
 * 12,000.00 into Maya (owner's "//" note of 5 September 2026, replayed on 16
 * November). Only with one figure before it, and only when it halves to the
 * centavo: an odd centavo is left whole for the card to ask about.
 */
const HALVES =
  /[,;]?\s*(?:and\s+|then\s+)?half\s+(?:of\s+it\s+)?(?:went\s+|goes\s+|go\s+|was\s+|is\s+|napunta\s+)?(?:to|into|in|sa)\s+(?:my\s+)?(.+?)\s+and\s+(?:the\s+other\s+)?half\s+(?:went\s+|goes\s+|go\s+|was\s+|is\s+|napunta\s+)?(?:to|into|in|sa)\s+(?:my\s+)?(.+?)\s*[,.]?\s*$/i;

function inHalves(part: string): string[] {
  const m = HALVES.exec(part);
  if (!m) return [part];
  const head = part.slice(0, m.index).replace(/[,;\s]+$/, "");
  const figures = figuresIn(head);
  if (figures.size !== 1) return [part];
  const whole = Number([...figures][0]);
  if (!Number.isInteger(whole) || whole <= 0 || whole % 2 !== 0) return [part];
  const half = whole / 2;
  const written = `${Math.floor(half / 100)}${half % 100 === 0 ? "" : `.${String(half % 100).padStart(2, "0")}`}`;
  const at = [...head.matchAll(/(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+\.\d+|\d{2,})/gi)].find((f) => readMoney(f[1] ?? "") === whole);
  if (!at || at.index === undefined) return [part];
  const halved = `${head.slice(0, at.index)}${written}${head.slice(at.index + at[0].length)}`;
  return [`${halved} into ${(m[1] ?? "").trim()}`, `${halved} into ${(m[2] ?? "").trim()}`];
}

/** The distinct figures written as money in a text, read the way `amountIn` reads one. */
function figuresIn(text: string): Set<string> {
  // A model number is a name, not a figure written as money (`modelNumbers.ts`).
  const undated = withoutModelNumbers(text)
    .replace(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?/gi, " ")
    .replace(/\b\d{1,4}[/-]\d{1,2}(?:[/-]\d{2,4})?\b/g, " ")
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\s*(?:am|pm)?/gi, " ");
  return new Set([...undated.matchAll(/(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+\.\d+|\d{2,})/gi)].map((m) => String(readMoney(m[1] ?? ""))));
}

/**
 * A sentence about the entry before it, with no figure of its own: "I spent
 * 1500 in phone repair cash. its an emergency" made a second card, "I spent
 * its an emergency", for ₱0.00 of Emergency (owner, 12 November 2026). "It's",
 * "that's", "because" and the like say why or what, so it goes back on the
 * entry it is about.
 */
const REMARK_ON_IT = /^(?:it'?s|its|it\s+(?:is|was)|that'?s|thats|that\s+(?:is|was)|this\s+(?:is|was)|because|coz|cause|since|kasi|para\s+sa)\b(?![^]*\d)/i;

/** The lists `splitEntries` needs to know an account and an income by name. */
type SplitLists = Pick<ReferenceLists, "wallets" | "savings" | "revenueCategories">;

/** Income by the kind alone, with no verb: "salary 9000", "allowance 500". */
const INCOME_KIND = /\b(?:salary|sweldo|sahod|allowance|baon|bonus|commission|cash\s?back|refund|dividends?|pension|freelance|honorarium\s+received)\b/i;

const A_SHARE = String.raw`(?:₱|php\s*)?(\d[\d,]*(?:\.\d{1,2})?)`;
const WHOSE = String.raw`(not\s+mine|(?:for|of)\s+[a-z][a-z' ]{1,24}?|(?:my\s+)?[a-z][a-z' ]{1,24}?)`;
const SHARES = new RegExp(
  String.raw`^\s*(?:i\s+)?(?:just\s+)?(?:received|recieved|recived|got|natanggap(?:\s+ko)?)\s+${A_SHARE}\s*(?:pesos?\s*)?(.{0,40}?)[\s,.]*(?:and|but|,|\.)?\s*(?:the\s+)?${A_SHARE}\s*(?:pesos?\s*)?(?:there|of\s+(?:it|that|them|this)|from\s+(?:it|that)|in\s+(?:it|there)|doon)?\s*(?:is|are|was)\s+${WHOSE}[\s,.]*(?:and|but|while|,|\.)?\s*(?:the\s+)?(?:rest|remaining|remainder|other|others|sobra|natira)(?:\s+(?:of\s+it|amount|money))?\s+(?:is|are|was)\s+${WHOSE}\s*[.!]*\s*$`,
  "i",
);

/**
 * One sum received that is partly theirs: "I received 9000 in Wallet B and
 * 4000 there is my allowance and the rest is not mine". The whole sum was read
 * as income with no kind, and the rest as a card with no figure (24 December
 * 2026 replay). It is two: what is theirs, and what is held for someone. The
 * rest is the whole less the share said, worked out in centavos.
 */
export function sharesApart(said: string): string {
  const m = SHARES.exec(said.trim().replace(/[’]/g, "'").replace(/\s+/g, " "));
  const [whole, part] = [parseAmount(m?.[1] ?? ""), parseAmount(m?.[3] ?? "")];
  if (!m || !whole || !part || part >= whole) return said;
  const where = (m[2] ?? "").trim();
  const plain = (c: number): string => `${Math.trunc(c / 100)}${c % 100 === 0 ? "" : `.${String(c % 100).padStart(2, "0")}`}`;
  const one = (sum: number, whose: string): string => {
    const w = whose.trim();
    if (/^not\s+mine$/i.test(w)) return `received ${plain(sum)} ${where} that is not mine`;
    const them = /^(?:for|of)\s+(.+)$/i.exec(w)?.[1] ?? /^(.+)'s$/i.exec(w)?.[1];
    if (them && !/^(?:me|myself|mine)$/i.test(them)) return `received ${plain(sum)} ${where} for ${them}, not mine`;
    return `received ${plain(sum)} ${w.replace(/^my\s+/i, "")} ${where}`;
  };
  return `${one(part, m[4] ?? "")}\n${one(whole - part, m[5] ?? "")}`.replace(/ {2,}/g, " ");
}

/**
 * "Load 100 got 10 cashback wallet a" is a load of 100 and 10 that came back: it
 * was one entry, PHP 100.00 of income (30 December 2026 sweep). The account
 * said once is the account of both.
 */
export function cashbackApart(said: string, named: (words: string) => string): string {
  const m = /^\s*([^\n?]*?[a-z][^\n?]*?\d[^\n?]*?|[^\n?]*?\d[^\n?]*?[a-z][^\n?]*?)\s*(?:[,;]|\band\b|\bbut\b|\bthen\b|\bwith\b)?\s*(?:i\s+)?\b(?:got|received|earned|gained|with)\s+(?:a\s+|an\s+)?((?:₱|php\s*)?\d[\d,]*(?:\.\d{1,2})?)\s*(?:pesos?\s+)?(?:of\s+|in\s+)?cash\s?back\b([^\n?]*)$/i.exec(said);
  if (!m || /\bcash\s?back\b/i.test(m[1]!)) return said;
  const [first, sum, rest] = [m[1]!.trim(), m[2]!, m[3]!.trim()];
  const account = named(first) || named(rest);
  const with_ = (words: string, own: string): string => (account && !named(own) ? `${words} ${account}` : words);
  return `${with_(first, first)}\n${with_(`received ${sum} cashback${rest ? ` ${rest}` : ""}`, rest)}`;
}

export function splitEntries(said: string, lists?: SplitLists): string[] {
  const accounts = lists ? [...lists.wallets, ...lists.savings] : [];
  const named = (words: string): string => (accounts.length > 0 ? walletIn(words, accounts) : "");
  // A day or an account over a list, one to a line, is said for every line under it (`entryShared.ts`).
  // "And spent it all on groceries": said again with its figure (`spentIt.ts`).
  const text = underHeadings(spentAfter(sharesApart(saidApart(cashbackApart(feeBeside(amountsWritten(said)), named), named)), named, cashWallet(lists?.wallets ?? [])), named);
  const wayOf = (part: string): string => {
    const flow = flowOf(everydayVerbs(part, accounts));
    if (flow) return flow;
    return INCOME_KIND.test(part) || kindsNamed(part, lists?.revenueCategories ?? []).some((k) => k.exact) ? "Revenue" : "Spending";
  };
  // A transfer among them keeps its own accounts, and lends them to nothing (`betweenAccounts.ts`).
  const apart = accounts.length > 0 ? movesApart(text, accounts, (part) => (wayOf(part) === "Revenue" ? named(part) : "")) : null;
  if (apart) return apart.flatMap((part) => (part.moves ? [part.text] : splitEntries(part.text, lists)));
  const lines = text.split("\n");
  const twoWays = accounts.length > 0 ? lines.map((line) => paidTwoWays(line, named, cashWallet(lists?.wallets ?? []), (part) => wayOf(part) === "Revenue")) : [];
  // "paid 300 gcash and 200 cash for shoes": one purchase out of two accounts, an entry from each (`entryRuns.ts`).
  if (twoWays.some((w) => w !== null)) {
    // "Shoes 500: 300 gcash 200 cash" has no verb, and each half of it is still money paid.
    const paid = (part: string): string => (wayOf(part) === "Spending" && flowOf(everydayVerbs(part, accounts)) === null ? `paid for ${part}` : part);
    return lines.flatMap((line, i) => twoWays[i]?.map(paid) ?? (line.trim() ? splitUp(line, named) : []));
  }
  const pieces = splitUp(text, accounts.length > 0 ? named : undefined);
  if (pieces.length < 2 || accounts.length === 0) return pieces;
  const rows = lines.filter((line) => line.trim() !== "");
  const last = rows[rows.length - 1] ?? "";
  // One to a line, a wallet at the end of the last line is that line's own: "lunch 60", then "groceries 800 gcash". On a line by itself, or said of all of them, it is everyone's.
  const alone = rows.length > 1 && !/\d/.test(last) && named(last) !== "" && isJustName(last.replace(/^\s*(?:(?:all|both|everything|lahat|puro)\s+)?(?:(?:paid\s+)?(?:in|from|using|via|with|by|sa|gamit(?:\s+ang)?)\s+)?(?:my\s+)?/i, "").replace(/[\s.!]+$/, ""), named(last));
  if (alone) return oneAccount([...pieces.slice(0, pieces[pieces.length - 1]?.trim() === last.trim() ? -1 : undefined), `x ${last.trim()}`], named, wayOf).slice(0, -1);
  if (rows.length > 1 && !accountAtEnd(last, named)?.ofAll) {
    const each = rows.map((row) => splitUp(row, named));
    const flat = each.flat();
    return flat.length === pieces.length && flat.every((p, i) => p === pieces[i]) ? each.flatMap((line) => oneAccount(line, named, wayOf)) : pieces;
  }
  return oneAccount(pieces, named, wayOf);
}

function splitUp(text: string, named?: (words: string) => string): string[] {
  /*
   * A sum in words is one entry: "paid 500 for food and got 120 change" was
   * cut into 500 of food and 120 of income, and "my share is 300" into a
   * second purchase (`entrySums.ts`). Split on what each line comes to, and
   * the line kept as written when it is still one, so the card has the working.
   */
  const itemised = text.includes("\n") ? null : brokenDown(text);
  if (itemised) return itemised;
  const lines = text.split("\n").map((line) => ({ line, worked: workedEntry(line) }));
  if (!lines.some((l) => l.worked.notes.length > 0)) return splitWorked(text, named);
  return lines.flatMap(({ line, worked }) => {
    if (worked.notes.length === 0) return splitWorked(line, named);
    const pieces = splitWorked(worked.text, named);
    return pieces.length === 1 ? [line.trim()] : pieces;
  });
}

function splitWorked(text: string, named?: (words: string) => string): string[] {
  /*
   * A pasted confirmation is one payment, however many sentences it has
   * (`identifiers.ts`). Its reference and account numbers are taken out, and
   * when one figure is left, or the same figure said twice ("Amount 500.00",
   * "Total 500.00"), it is read whole, so the wallet it names reaches the card.
   */
  const clean = carriesIdentifier(text) ? withoutIdentifiers(text) : text;
  if (clean !== text) {
    const plain = clean.replace(/\s*\n\s*/g, ". ").replace(/\s+/g, " ").trim();
    if (figuresIn(plain).size <= 1) return plain.length > 2 ? [plain] : [];
  }

  /*
   * A total and a sentence that only says it again are not entries: "I paid
   * 450, 300 for honorarium and 150 for my donation. All school category
   * basically 300 and 150 total of 450" is two payments (`entryTotals.ts`).
   */
  const lines = withoutTotals(clean)
    .split(String.fromCharCode(10))
    .map((l) => l.trim())
    .filter(Boolean);

  /*
   * A full stop, a question mark or an exclamation ends an entry: "I paid
   * for gas using cash 250. I paid 150 for my school ..." is two payments,
   * and read as one sentence it was one card for ₱250.00 of School
   * (29 September 2026). A point inside a figure is followed by a digit,
   * not a space, so "1,000.50" is never cut.
   */
  const isMoneyIn = (part: string): ((value: number) => boolean) => {
    const money = figuresIn(withoutShopNumbers(part, text));
    return (value) => money.has(String(value));
  };
  const parts = lines.flatMap((line) =>
    line
      .split(/(?<=[.!?])\s+(?=\S)/)
      .flatMap((sentence) =>
        oneDay(
          sentence
            .split(JOINS)
            .map((part) => part.trim().replace(/^(?:and|also|plus)\s+/i, ""))
            .flatMap(splitOnAnd)
            // "lunch 60 jeep 15 water 20": things and prices with nothing between them (`entryRuns.ts`).
            .flatMap((part) => splitRun(part, isMoneyIn(part))),
          (part) => VERB_PHRASE.test(part),
        ),
      )
      // "food 100, 50 and 25": the 50 is two letters long and money all the same. It was dropped without a word.
      .filter((part, _, all) => part.length > 2 || (all.length > 1 && /\d/.test(part)))
      // A fee cut off on its own, by ", and" or a full stop, goes back on the entry it was charged on.
      .reduce<string[]>((kept, part) => {
        if (kept.length > 0 && (FEE_ONLY.test(part) || REMARK_ON_IT.test(part))) kept[kept.length - 1] = `${kept[kept.length - 1]!.replace(/[,.\s]+$/, "")}, ${part}`;
        else kept.push(part);
        return kept;
      }, [])
      .flatMap(inHalves),
  );

  /**
   * ── A clause borrows the verb of the one before it ──────────────────────
   *
   * "I paid 500 for food from gcash, then 300 for gas from cash, then 250 for
   * fun from maya" is three payments in English and was one card in this app.
   * The split was right; the pieces were not readable. `readEntry` needs a
   * verb to decide whether money came in, went out or moved, and the second
   * and third clauses have none: English lets them borrow the first one's,
   * and the reader could not. So "300 for gas from cash" read as no flow, no
   * amount, no wallet, nothing at all, and the caller dropped it for not
   * being an entry. Two of the three payments vanished without a word.
   *
   * A clause that opens with a figure borrows the first clause's opening
   * words, as before. A clause with no verb of its own ("honorarium 300"
   * after "I paid 150 for my school and") borrows the verb of the nearest
   * clause before it that has one. "then paid 500 for food" and "then gave
   * 300 to my mom" have their own verbs and keep them, which is what keeps
   * a borrowed "I borrowed" off a row that was not borrowing.
   */
  const lead = parts.length > 1 ? leadingVerb(parts[0] ?? "") : "";
  /*
   * "Food 106 and 20 load gcash": what was lent is a thing, not a verb, and
   * the 20 has a thing of its own, so it was put down as Food called "food
   * load" (23 December 2026). "Food 100, 50 and 25 cash" has nothing beside
   * the figures but the account, and is food three times.
   */
  const leadIsThing = lead !== "" && verbPhrase(lead) === "" && flowOf(lead) === null;
  const hasOwn = (part: string): boolean => {
    const left = part
      .replace(/(?:₱|php\s*)?\d[\d,.]*k?\b/gi, " ")
      .replace(/\b(?:pesos?|php|from|in|into|using|via|with|sa|ng|the|my|a|an|for|on|only|lang|each|more|too|also|again|today|yesterday|kahapon|kanina|earlier|paid|po|all|both|everything|lahat|(?:mon|tues|wednes|thurs|fri|satur|sun)day|last|next)\b|[^a-z' ]/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!named || !/[a-z]{3,}/i.test(left)) return false;
    const account = named(left);
    return !(account && isJustName(left, account));
  };
  const movesFirst = flowOf(parts[0] ?? "") === "Transfer" && itemHintIn(parts[0] ?? "") === "";
  let nearest = "";
  /*
   * A clause that starts a sentence of its own, subject and all, leads the
   * clauses after it: "... then i spent (an amount) on lunch and (an amount)
   * on water" is two spends, and the water took "I sent" from the first clause, a
   * transfer to nobody (owner, 2 December 2026).
   */
  let sentenceLead = lead;
  const withVerb = parts.map((part, i) => {
    const own = verbPhrase(part);
    if (own) {
      nearest = own;
      if (i > 0 && /^(?:i|we|ako|kami|tayo)\b/i.test(part.trim())) sentenceLead = leadingVerb(part) || sentenceLead;
      return part;
    }
    if (i === 0 || flowOf(part) !== null) return part;
    // "Withdrew 1000 from Wallet A, lunch 120 cash": a thing bought is not withdrawn with it.
    if (movesFirst && !/\b(?:to|into|for)\b/i.test(part) && itemHintIn(part) !== "") return part;
    if (startsWithFigure(part) && sentenceLead) return leadIsThing && sentenceLead === lead && hasOwn(part) ? part : `${sentenceLead} ${part}`;
    /*
     * A clause with its own subject is a sentence of its own: "Then he gave
     * me (an amount)" and then "I have lunch (an amount)" was read as "gave I
     * have lunch", a transfer to nobody (owner's screenshot, 2 December 2026).
     */
    if (/^(?:i|we|ako|kami|tayo)\b/i.test(part)) return part;
    // "nag jeep 15", "nag-lunch 95": the Filipino verb is made from the thing, so there is nothing to borrow.
    if (/^nag(?:pa)?[- ]?[a-z]{3,}/i.test(part)) return part;
    // "mom gave me 1,000", then "load 99" and "coffee 115" on lines of their own: bought, never given or sent.
    if (/\b(?:gave|give|sent|send|received|recieved|got|withdr[ae]w|withdrawn|transfer(?:red)?|borrowed|lent|returned)\b/i.test(nearest) && itemHintIn(part) !== "") return part;
    return nearest ? `${nearest} ${part}` : part;
  });

  /**
   * ── A wallet named once, at the end, belongs to all of them ────────────
   *
   * "I sent 500 to my mom's gcash and 500 to my own gcash, same day, from
   * maya" says where the money came from exactly once, in the last clause,
   * because saying it twice is how nobody talks. Split naively, the first
   * half has no source at all and the card has to ask for something the
   * sentence already answered.
   *
   * This is the same borrowing as the verb above, from the other end. Only
   * into parts that name no source of their own, so a sentence that does say
   * it twice, and says two different things, keeps both.
   */
  /*
   * "Ana borrowed 300, she gave back 100 today": the second is Ana's too,
   * and with only "she" to go by the card asked who (22 December 2026).
   */
  /*
   * "salary 12k came in Wallet B, 2k to Savings Bank": the 2k is part of the
   * 12k being put away, and it was read as a second salary, counting 2,000
   * twice (22 December 2026 sweep). Only where the money came IN one account
   * and goes TO another: "12k to one, 2k to the other" may be two payments.
   */
  const cameIn = flowOf(parts[0] ?? "") === "Revenue" ? /\s(?:in|into|sa)\s+(?!full\b|cash\s+(?:for|from)\b)([^,\d]{2,30})$/i.exec((parts[0] ?? "").trim())?.[1]?.trim() : "";
  if (cameIn) {
    for (let i = 1; i < withVerb.length; i += 1) {
      const piece = parts[i] ?? "";
      if (/^\s*(?:₱|php\s*)?\d[\d,.]*k?\s*(?:pesos?\s+)?(?:of\s+(?:it|that)\s+)?to\s+(?!me\b)/i.test(piece)) withVerb[i] = `transferred ${piece} from ${cameIn}`;
    }
    if (withVerb.some((part) => part.endsWith(` from ${cameIn}`))) return withVerb;
  }

  const who = /^\s*([A-Z][a-z'-]+)\s+(?:just\s+|already\s+)?(?:borrowed|paid|gave|returned|sent|owes)\b/.exec(parts[0] ?? "")?.[1];
  if (who && !/^(?:I|We|My|The|Then|Yesterday|Today)$/.test(who)) {
    for (let i = 1; i < withVerb.length; i += 1) withVerb[i] = (withVerb[i] ?? "").replace(/^(?:she|he|they|siya|sya)\b/i, who);
  }

  /*
   * "Bought lunch 120 and snacks 45 from gcash, then paid jeep fare 26 cash":
   * the lunch shares its verb with the snacks and is paid the same way. It
   * took the last clause's cash instead (24 December 2026 replay). Lent only
   * backwards, from a clause that borrowed its own verb.
   */
  for (let i = withVerb.length - 2; i >= 0; i -= 1) {
    const next = withVerb[i + 1] ?? "";
    if (next === (parts[i + 1] ?? "") || FROM_WORD.test(withVerb[i] ?? "")) continue;
    const near = FROM_TAIL.exec(next.replace(/[\s,.;]+$/, ""))?.[0]?.trim();
    if (near && named !== undefined && named(near) !== "" && named(withVerb[i] ?? "") === "" && flowOf(withVerb[i] ?? "") === flowOf(next)) withVerb[i] = `${withVerb[i]} ${near}`;
  }

  const tail = FROM_TAIL.exec(withVerb[withVerb.length - 1] ?? "");
  const source = tail?.[0]?.trim().replace(/^,\s*/, "");
  if (!source || withVerb.length < 2) return withVerb;
  /*
   * "Paid 150 water cash and got 500 from ana": the one money came in from is
   * who gave it, and the water was not paid out of Ana (23 December 2026
   * sweep). So it is lent only to another part that came in, or was borrowed,
   * the same way: "got 500 and 300 from ana" is hers twice.
   */
  const borrowed = /\b(?:borrow(?:ed)?|loaned|hiniram|humiram|umutang|nangutang)\b/i;
  const last = withVerb[withVerb.length - 1] ?? "";
  const cameInFrom = (part: string): string => (borrowed.test(part) ? "borrowed" : flowOf(part) === "Revenue" ? "came in" : "");
  /*
   * A part that names an account has its own: "earned 2000 in cash and paid
   * 500 for lunch using wallet b" put the 2,000 into Wallet B (23 December
   * 2026 sweep). One it went TO is not where it came from. And how something
   * was paid says nothing of where other money came in.
   */
  const hasAccount = (part: string): boolean => named !== undefined && named(part.replace(/\b(?:to|into)\s.*$/i, " ")) !== "";
  const lends = (part: string): boolean => cameInFrom(part) === cameInFrom(last) && !hasAccount(part) && !forgotWhere(part);

  return withVerb.map((part, i) =>
    i < withVerb.length - 1 && !FROM_WORD.test(part) && lends(part) ? `${part} ${source}` : part,
  );
}

/** "Then took 1400 back out", "moved 500 back", "binalik ko yung 300": the way it came. */
const BACK_AGAIN = /\b(?:took|take|pulled?|moved?|transferr?ed|sent|got|withdrew|put|brought|kinuha|binawi|binalik|ibinalik)\b.{0,40}\bback(?:\s+out)?\b|\b(?:binawi|binalik|ibinalik)\b/i;

/**
 * What one part of a message leaves for the next to say.
 *
 * "Moved 5000 from Wallet A to my savings, then took 1400 back out" names both
 * accounts once: the second is the way back, and its card asked for both.
 * "Paid 500 for food from gcash, then gave 300 to my mom" says the wallet
 * once, and the second card asked for it (24 December 2026 replay). Each is
 * filled from the part before it and says so, so it is checked and never
 * assumed in silence. A part that names an account of its own keeps it.
 */
function followed(reads: ReadEntry[], lines: readonly string[], accounts: readonly string[]): void {
  for (let i = 1; i < reads.length; i += 1) {
    const r = reads[i]!;
    const line = lines[i] ?? "";
    // "Got 5000 in Wallet A, saved 1000 to Savings": the one it names is where it went, so where it came from is still the part before's to say.
    const named = walletIn(line, accounts);
    const whereTo = r.draft.flow === "Transfer" && r.draft.fromWallet.trim() === "" && named === r.draft.toWallet;
    if (r.readsAsDebt || (r.draft.amount ?? 0) <= 0 || (named !== "" && !whereTo)) continue;
    const before = reads[i - 1]!.draft;
    if (BACK_AGAIN.test(line) && before.flow === "Transfer" && before.fromWallet.trim() !== "" && before.toWallet.trim() !== "") {
      reads[i] = {
        ...r,
        worthOffering: true,
        draft: { ...r.draft, flow: "Transfer", category: "Transfer", item: "", status: "Transferred", fromWallet: before.toWallet, toWallet: before.fromWallet, sentOut: false, description: "" },
        because: [`Read as the way back: ${before.toWallet} to ${before.fromWallet}. Change it if it went somewhere else.`],
      };
      continue;
    }
    if (r.draft.flow !== "Spending" && r.draft.flow !== "Transfer") continue;
    if (r.draft.fromWallet.trim() !== "" || forgotWhere(line)) continue;
    for (let at = i - 1; at >= 0; at -= 1) {
      const d = reads[at]!.draft;
      const held = d.flow === "Revenue" || (d.flow === "Transfer" && d.toWallet.trim() !== "") ? d.toWallet : d.flow === "Spending" || d.flow === "Transfer" ? d.fromWallet : "";
      if (held.trim() === "" || held === r.draft.toWallet) continue;
      reads[i] = { ...r, draft: { ...r.draft, fromWallet: held }, because: [...r.because, `From ${held}, as the part before it. Change it if it was another.`] };
      break;
    }
  }
}

/**
 * The parts of one message, read together.
 *
 * "50 load and 100 food cash" splits into "50 load" and "100 food cash". The
 * second reads on its own; the first has a figure and a word that is on none
 * of the owner's lists, so it read as nothing, the split fell back to the
 * whole sentence, and that made one Food card for the first figure: ₱50.00
 * of Food, when food was ₱100.00 and the ₱50.00 was something else
 * (14 December 2026).
 *
 * Beside a part that reads as spending, a part with a figure of its own is
 * spending too: that is how the sentence was said. It is offered with its
 * word kept as the description and the kind left for the owner to pick.
 * A question, a plan or a remark is never read this way (`NOT_A_ROW`).
 */
export function readParts(
  lines: readonly string[],
  transactions: readonly Transaction[],
  reference: ReferenceLists,
  asOf: IsoDate,
): ReadEntry[] {
  const read = lines.map((line) => readEntry(line, transactions, reference, asOf));
  if (lines.length < 2) return read;
  const accounts = [...reference.wallets, ...reference.savings];
  /*
   * A part that says only how much and where takes the kind of the part
   * before it: "I received 2000 allowance in maya, then 400 in gcash" is
   * allowance twice, and the second card asked what it was for (owner's
   * chat, replayed 14 December 2026). Only when nothing else is said in it,
   * so "then 50 hatdog" is never filed as the food before it.
   */
  const FILLER = new Set(["i", "we", "ako", "then", "and", "also", "plus", "in", "on", "to", "into", "from", "using", "via", "thru", "sa", "ng", "pesos", "peso", "php", "the", "my", "of", "it", "went", "another", "more", "again", "same"]);
  const reads = [...read];
  for (let i = 1; i < reads.length; i++) {
    const r = reads[i]!;
    const before = reads[i - 1]!;
    if (!r.worthOffering || r.readsAsDebt || r.draft.item.trim() || r.draft.flow !== before.draft.flow || !before.draft.item.trim()) continue;
    if (r.draft.flow !== "Spending" && r.draft.flow !== "Revenue") continue;
    const walletWords = new Set(accounts.flatMap((a) => a.toLowerCase().split(/[^a-z0-9]+/)).filter(Boolean));
    const own = (lines[i] ?? "")
      .toLowerCase()
      .replace(/[₱\d,.]+k?\b/g, " ")
      .split(/[^a-z']+/)
      .filter((w) => w !== "" && !FILLER.has(w) && !walletWords.has(w) && flowOf(w) === null);
    if (own.length > 0) continue;
    reads[i] = { ...r, draft: { ...r.draft, item: before.draft.item }, because: [...r.because, `${before.draft.item}, as the part before it.`] };
  }
  followed(reads, lines, accounts);
  const spends = reads.some((r) => r.worthOffering && !r.readsAsDebt && r.draft.flow === "Spending");
  if (!spends) return reads;
  return reads.map((r, i) => {
    const line = lines[i] ?? "";
    const figure = amountIn(line);
    if (r.worthOffering || r.readsAsDebt || figure === null || figure <= 0 || NOT_A_ROW.test(line) || isAdvice(line)) return r;
    const again = readEntry(`spent ${line}`, transactions, reference, asOf);
    if (!again.worthOffering || again.readsAsDebt || again.draft.flow !== "Spending" || again.draft.amount !== figure) return r;
    const wallet = walletIn(line, accounts);
    const walletWords = new Set(wallet.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
    const words = line
      .replace(/₱|\bphp\b|\bpesos?\b|\b(?:on|for|sa|from|using)\b/gi, " ")
      .replace(/[\d,.]+k?\b/gi, " ")
      .replace(/[^\p{L}\s'-]/gu, " ")
      .split(/\s+/)
      .filter((w) => w !== "" && !walletWords.has(w.toLowerCase()))
      .join(" ");
    const word = words.split(" ").length <= 4 ? words : "";
    const description = again.draft.description.trim() || again.draft.item.trim() ? again.draft.description : word;
    return {
      ...again,
      draft: { ...again.draft, description },
      because: [
        ...again.because,
        again.draft.item.trim()
          ? `Read as spending, as the rest of your message was.`
          : `Read as spending, as the rest of your message was. ${word ? `"${word}" is not one of your kinds, so pick one.` : "Pick the kind."}`,
      ],
    };
  });
}

/**
 * A credit line named in a sentence, punctuation and all.
 *
 * Matched on whole words with the punctuation flattened, the same way an
 * account is, so "Maya Credit", "maya credit" and "maya-credit" are one name.
 */
/** The item a sentence about someone else's money names, for the row's description: never the person. */
function thingIn(text: string, transactions: readonly Transaction[], person: string): string {
  const found = itemFromHistory(text, transactions.filter((t) => t.type === "Spending" && t.item.trim().toLowerCase() !== person.trim().toLowerCase()));
  return found?.how === "named" ? found.item : "";
}

/** Words of a bill's name that say nothing about which bill it is. */
const GENERIC_NAME_WORDS = new Set(["home", "bill", "bills", "plan", "monthly", "subscription", "premium", "family", "postpaid", "prepaid", "account"]);

/**
 * The bill or subscription a sentence names, in full or as people shorten it,
 * or "". "Globe at Home Wifi" is said "globe at home", "globe wifi" and "my
 * wifi bill"; only the whole name was looked for, so the shortened ones read
 * as nothing, or as load (4 October 2026). A shortened name counts when it
 * leaves no doubt: every word that tells the bill apart, or the name less its
 * last word, or one such word beside "bill"; and only when one name fits.
 */
/**
 * Everyday words for a bill, and the words its name on the list would carry.
 * "electric fan", "wifi router" and "internet cafe" are things bought, never
 * the bill, so a bare "electric" is not one of the words and a thing after
 * "wifi" or "internet" stops the match.
 */
const BILL_FAMILIES: readonly { readonly said: RegExp; readonly name: RegExp }[] = [
  {
    said: /\b(?:internet|wi-?fi|fiber|fibre|broadband)\b(?!\s+(?:router|modem|extender|adapter|cable|card|cafe|shop|pisonet|piso))/i,
    name: /\b(?:internet|wi-?fi|fiber|fibre|broadband)\b/i,
  },
  {
    said: /\b(?:electricity|kuryente|meralco|(?:electric|power|light)\s+bill)\b/i,
    name: /\b(?:electric|electricity|power|meralco|kuryente)\b/i,
  },
  {
    said: /\b(?:water\s+bill|tubig|maynilad|manila\s+water)\b/i,
    name: /\b(?:water|tubig|maynilad)\b/i,
  },
];

export function recurringIn(
  text: string,
  names: readonly string[],
  /**
   * Bills and subscriptions paid in the last two months. "I paid globe 999
   * using maya" fitted both Globe at Home Wifi and Globe Postpaid, so it
   * asked what it was for (26 October 2026); only one of them is still paid.
   */
  recent: readonly string[] = [],
): string {
  const flat = (v: string): string => ` ${v.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
  const said = flat(text);
  /*
   * Water bought to drink is never the water bill: "bili ng tubig 25" and
   * "refilled water 35" were filed under the bill, whose budget line and due
   * date then thought it was paid (23 December 2026 sweep).
   */
  const toDrink = waterToDrink(text);
  const listed = [...new Set(names.map((n) => n.trim()).filter(Boolean))].filter((n) => !toDrink || !/^(?:(?:my|the)\s+)?(?:water|tubig)(?:\s+(?:bill|bills))?$/i.test(n));
  const whole = listed.filter((n) => said.includes(flat(n))).sort((a, b) => b.length - a.length)[0];
  if (whole) return whole;
  const saysBill = /\b(?:bill|bills|subscription)\b/i.test(text);
  const fits = listed.filter((name) => {
    const words = flat(name).trim().split(" ");
    const telling = words.filter((w) => w.length >= 4 && !GENERIC_NAME_WORDS.has(w));
    const hits = telling.filter((w) => said.includes(` ${w} `));
    const allTelling = telling.length >= 2 && hits.length === telling.length;
    const lessLast = words.length >= 3 && said.includes(` ${words.slice(0, -1).join(" ")} `);
    /*
     * Two of its telling words, a figure in the name counting as one:
     * "microsoft 365 299 maya" is Microsoft Office 365, as the owner writes it
     * (their ledger, replayed 14 December 2026).
     */
    const numbered = words.filter((w) => /^\d{2,}$/.test(w) && said.includes(` ${w} `));
    const two = hits.length + numbered.length >= 2;
    return allTelling || lessLast || two || (saysBill && hits.length > 0);
  });
  if (fits.length === 1) return fits[0] ?? "";
  if (fits.length > 1) return "";
  /*
   * The everyday word for a bill, when its name on their list is a brand:
   * "internet 1500 from maya bank" and "paid electricity 1800" read as
   * nothing, or as spending with no item, because the bill is named after
   * the provider and the plan (owner, 21 December 2026). Only when exactly
   * one of their bills or subscriptions is of that kind.
   */
  const family = BILL_FAMILIES.find((f) => f.said.test(text) && !(toDrink && f.name.test("water")));
  if (family) {
    const ofKind = listed.filter((name) => family.name.test(name));
    if (ofKind.length === 1) return ofKind[0] ?? "";
  }
  // One telling word ("globe"), when exactly one name with it is still being paid.
  const paying = /\b(?:paid|pay|payed|bayad|nagbayad|settled)\b/i.test(text);
  const alive = listed.filter((name) => {
    const telling = flat(name).trim().split(" ").filter((w) => w.length >= 4 && !GENERIC_NAME_WORDS.has(w));
    return telling.some((w) => said.includes(` ${w} `)) && recent.includes(name);
  });
  return paying && alive.length === 1 ? (alive[0] ?? "") : "";
}

/**
 * Where a kind of theirs is named, as a word position, and whether it was
 * named exactly; null when it is not named.
 *
 * Their own chat, replayed against what they saved (14 December 2026): "I
 * paid 120 for foood", "80 for travle" and "900 on treating my friends at a
 * restaurant" each missed the kind they named, the first two for a slip of
 * the thumb and the third for "treating", so "restaurant" filed it as Food.
 * A one-word name is also found in another form of the word (treating,
 * traveled, repair for Repairs, never a plain plural) and with a phone slip: a letter typed twice,
 * or two letters swapped in names of five letters or more. A slip never
 * changes a letter, so "great" is never Treat.
 */
export function kindAt(text: string, name: string): { readonly at: number; readonly exact: boolean } | null {
  const said = text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
  const n = name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  if (!n) return null;
  const parts = n.split(" ");
  for (let i = 0; i + parts.length <= said.length; i++) {
    if (parts.every((p, k) => said[i + k] === p)) return { at: i, exact: true };
  }
  if (parts.length > 1 || n.length < 3) return null;
  const stem = n.length > 4 && n.endsWith("s") ? n.slice(0, -1) : n;
  const bare = stem.endsWith("e") ? stem.slice(0, -1) : stem;
  // Not a plural of a plain name: "foods and games at the mall" was a Fun outing, as their ledger files it.
  const forms = new Set([stem, `${bare}ing`, `${bare}ed`, `${stem}${stem.slice(-1)}ing`, `${stem}${stem.slice(-1)}ed`]);
  const once = (w: string): string => w.replace(/(.)\1+/g, "$1");
  const swapped = (w: string, v: string): boolean => {
    if (w.length !== v.length) return false;
    const at = [...w].findIndex((c, i) => c !== v[i]);
    return at >= 0 && at + 1 < w.length && w[at] === v[at + 1] && w[at + 1] === v[at] && w.slice(at + 2) === v.slice(at + 2);
  };
  for (let i = 0; i < said.length; i++) {
    const w = said[i]!;
    if (forms.has(w)) return { at: i, exact: false };
    // A letter typed twice is never another word, so short names take it too: "foood".
    if (n.length >= 4 && w.length > n.length && (once(w) === once(n) || once(w) === once(stem))) return { at: i, exact: false };
    if (n.length >= 5 && w.length >= 4 && (swapped(w, n) || swapped(w, stem))) return { at: i, exact: false };
  }
  return null;
}

/** "School lunch", "office snacks": what was bought is the meal, and the first word is where it was had. */
const mealAtSchool = (text: string): string =>
  text.replace(/\b(?:school|office|work|campus|trabaho|eskwela)\s+(?=(?:breakfast|lunch|dinner|snacks?|meryenda|merienda|meals?|food|coffee|drinks?)\b)/gi, "");

/**
 * The sentence without the places in it that carry a kind's name: "near
 * school", "beside the gas station", "at the repairs shop". Only when `rest`
 * finds the thing outside of them; "paid 500 at school" names nothing else.
 * "In" is not one: "106 in food" is how the owner says which kind.
 */
export function withoutPlaces(text: string, kinds: readonly string[], rest: (left: string) => boolean): string {
  const names = kinds.map((k) => k.trim()).filter((k) => k.length > 2).map((k) => k.replace(/[^A-Za-z0-9]+/g, "[^A-Za-z0-9]+")).sort((a, b) => b.length - a.length);
  if (names.length === 0) return text;
  const at = String.raw`\b(?:near|beside|outside|inside|behind|next\s+to|across(?:\s+from)?|in\s+front\s+of|at|to|malapit\s+sa|(?:sa\s+)?(?:tapat|tabi|harap)\s+ng|papuntang)\s+`;
  const place = new RegExp(String.raw`${at}(?:(?:the|my|our|a|an|that|this)\s+)?(?:(?!(?:for|in|on|and|with|from|to|of|at|sa|ng)\b)[a-z]+\s+){0,2}?(?:${names.join("|")})\b(?:\s+(?:stores?|shops?|station|mall|building|gate|terminal|area|center|centre|canteen))?`, "gi");
  const left = text.replace(place, " ").replace(/\s+/g, " ").trim();
  return left !== text && rest(left) ? left : text;
}

/**
 * The kinds a sentence names, first named first. "300 treat snacks in the
 * travel cash" was filed as Travel and "spent 400 in traveling ... with fare
 * and food" as Food; the owner saved Treat and Travel. What was bought is
 * named first, and what it was part of comes after.
 */
export function kindsNamed(text: string, names: readonly string[]): { readonly name: string; readonly exact: boolean }[] {
  const found = [...new Set(names.filter((n) => n.trim() !== ""))]
    .map((name) => ({ name, hit: kindAt(text, name) }))
    .filter((f): f is { name: string; hit: { at: number; exact: boolean } } => f.hit !== null);
  // A name inside a longer one that was also named is that one: "Home Needs", not a kind called "Home".
  const whole = found.filter((f) => !found.some((o) => o.name !== f.name && o.hit.exact && namesCredit(o.name, f.name)));
  return whole.sort((a, b) => a.hit.at - b.hit.at || b.name.length - a.name.length).map((f) => ({ name: f.name, exact: f.hit.exact }));
}

function namesCredit(text: string, name: string): boolean {
  const flat = (v: string): string => ` ${v.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
  return flat(text).includes(flat(name));
}

/**
 * A source clause sitting at the very end of a message, with no figure in
 * it: "from maya 1000 16 fee" is the last entry's own wallet and amount, and
 * lent to the others it put a ₱16.00 fee and Maya on a lunch (29 September
 * 2026).
 */
const FROM_TAIL = /\b(?:from|out of|using|via|thru|through)\s+[a-z ()'-]{2,40}$/i;

/** Any mention of where money came from, so an inherited one is not doubled. */
const FROM_WORD = /\b(?:from|out of|using|used|via|thru|through|with)\b/i;
