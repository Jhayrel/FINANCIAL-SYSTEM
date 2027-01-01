/**
 * Filling the blanks from what you have already done.
 *
 * ── The complaint this answers ────────────────────────────────────────────
 *
 * "I spent 100 today buying load using maya" came back asking "What was it
 * for?". Everything needed to answer that was already in the ledger: there
 * are rows for load, they have an item, they have a usual category, and they
 * are usually marked paid. Asking a question the ledger already answers is
 * the assistant failing to read its own data.
 *
 * So before anything is asked, the blanks are filled from history. Not from a
 * model, and not from a guess: from rows that exist, counted, with the count
 * shown on the card so you can see why it chose what it chose.
 *
 * ── How an item is recognised ─────────────────────────────────────────────
 *
 * Two passes, in order of how sure they are.
 *
 *   1. The words name it. "buying load" contains "Load", which is an item in
 *      the ledger, so it is that item. Longest name wins, so "Cellphone Load"
 *      beats "Load" when both are there.
 *
 *   2. The words have gone with it before. If nothing is named directly, the
 *      words are matched against what past descriptions said. Someone who
 *      writes "load" in the description of rows booked as "Online buy" gets
 *      "Online buy", because that is the pattern their own ledger holds.
 *
 * Pass 2 needs the pairing to have happened more than once. One row is a
 * coincidence, and an item chosen off a coincidence is a wrong row that looks
 * right.
 *
 * ── What is never inferred ────────────────────────────────────────────────
 *
 * The amount, and the wallet when the sentence named one. An amount is the
 * one field where being wrong costs money directly, and a wallet named in the
 * sentence is a statement of fact, not a blank. History fills blanks; it does
 * not overrule you.
 */

import { forgotWhere } from "./forgotWhere";
import { waterToDrink } from "./filipino";
import { itemsFor } from "./entry";
import type { Draft, Flow } from "./entry";
import type { ReferenceLists, Transaction, TransactionCategory, TransactionStatus } from "./types";

/** Only for saying which figure was used. Display, not arithmetic. */
const pesos = (centavos: number): string =>
  `PHP ${(centavos / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export interface Inferred {
  readonly draft: Draft;
  /** Why each field was filled, in the owner's own numbers. */
  readonly because: readonly string[];
  /**
   * Fields that were guessed rather than read out of the sentence.
   *
   * ── Why a card needs this ─────────────────────────────────────────────
   *
   * The record holds 24 rejected cards against 2 corrections. Rejecting is
   * one tap and correcting is several, so almost every time the assistant
   * was wrong the whole card went in the bin, and a rejection teaches it
   * nothing: it will make the same guess again tomorrow.
   *
   * Usually only one field was wrong. "I paid my friend 600 cash because I
   * buy clubshirt" had the date, the wallet and the amount right and the
   * item wrong, and it was thrown away whole.
   *
   * So the card says which field it is least sure of. Correcting the one
   * weak field is then the obvious action rather than the expensive one,
   * and a correction is the only thing that teaches.
   */
  readonly unsure: readonly string[];
}

/**
 * Words that carry no meaning about what was bought.
 *
 * Verbs and connectives, not nouns: "load", "food" and "grab" are exactly
 * what this is looking for and must never end up here.
 */
const NOISE = new Set([
  // Says it is one of something, never what: "some other expense" was filed under a subscription with Other in its name (1 January 2027 replay).
  "other", "others", "another", "thing", "things", "stuff", "something", "one", "ones", "expense", "expenses", "details", "detail",
  // Says money came in, never what for: pay for lessons was filed as bank interest on the word "earned" (1 January 2027 sweep).
  "earned", "earn", "earning", "earnings", "income", "money",
  "i", "spent", "spend", "paid", "pay", "bought", "buy", "buying", "purchased",
  "got", "received", "sent", "send", "gave", "used", "using", "use", "today",
  "yesterday", "the", "a", "an", "my", "me", "for", "with", "from", "to", "in",
  "of", "on", "at", "and", "it", "was", "is", "this", "that", "some", "php",
  "peso", "pesos", "worth", "then", "just", "also", "about", "around", "via",
  "through", "by", "last", "night", "morning", "afternoon", "evening",
]);

/**
 * The same word written apart or together.
 *
 * 28 September 2026: two Maya cashback notifications were read as
 * "cashback", and the owner's seven earlier ones say "cash back". No word
 * matched, so both cards asked what they were, when every one before had
 * been Random.
 */
const TOGETHER: readonly (readonly [RegExp, string])[] = [
  [/\bcash[\s-]+back\b/g, "cashback"],
  [/\btop[\s-]+up\b/g, "topup"],
  [/\be[\s-]+wallet\b/g, "ewallet"],
  [/\bon[\s-]+line\b/g, "online"],
  [/\bpay[\s-]+day\b/g, "payday"],
];

const together = (text: string): string => TOGETHER.reduce((t, [pattern, word]) => t.replace(pattern, word), text.toLowerCase());

const words = (text: string): string[] =>
  together(text)
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !NOISE.has(w) && !/^\d+$/.test(w));

/**
 * The account a shop is usually paid from, by a word its entries share:
 * at least two entries mention it, no more than forty (a common word says
 * nothing), and at least three in four of them came out of one account.
 */
// Tried on the owner's 353 spending entries of 2026: 269 wallets right, against 263 by the item alone.
const SHOP_MIN = 2;
const SHOP_MAX = 40;
const SHOP_SHARE = 0.75;
function shopWallet(
  said: string,
  rows: readonly Transaction[],
  accounts: readonly string[],
  item: string,
): { readonly wallet: string; readonly count: number; readonly word: string } | null {
  const skip = new Set([...accounts.flatMap((a) => words(a)), ...words(item), "purchase", "payment", "paid", "food", "lunch", "dinner", "breakfast", "snack", "snacks", "drinks", "store", "shop", "meal", "meals", "bought", "buy", "from", "with", "for", "the", "and"]);
  const asked = [...new Set(words(said))].filter((w) => w.length >= 4 && !skip.has(w));
  let best: { wallet: string; count: number; word: string } | null = null;
  for (const w of asked) {
    const mentioning = rows.filter((t) => words(t.description).includes(w) && accounts.includes(t.fromWallet));
    if (mentioning.length < SHOP_MIN || mentioning.length > SHOP_MAX) continue;
    const { value, count } = commonest(mentioning, (t) => t.fromWallet);
    if (!value || count < mentioning.length * SHOP_SHARE) continue;
    if (!best || count > best.count) best = { wallet: value, count, word: w };
  }
  return best;
}

/** The most common value among rows, and how many had it. */
function commonest<T extends string>(rows: readonly Transaction[], pick: (t: Transaction) => T): {
  value: T | null;
  count: number;
} {
  const counts = new Map<T, number>();
  for (const row of rows) {
    const value = pick(row);
    if (!value) continue;
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  let best: T | null = null;
  let count = 0;
  for (const [value, n] of counts) {
    if (n > count) {
      best = value;
      count = n;
    }
  }
  return { value: best, count };
}

/** Whole-word, so "load" does not match "download" and "cash" not "cashier". */
const namesIt = (hint: string, name: string): boolean => {
  const escaped = name.trim().toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return escaped ? new RegExp(`\\b${escaped}\\b`).test(hint.toLowerCase()) : false;
};

/** Words for a thing bought that shares a word with a bill: an electric fan, a wifi router. */
const BOUGHT_NOT_BILL =
  /\belectric(?:al)?\s+(?!bills?\b|payments?\b|ko\b|namin\b)[a-z]{3,}|\b(?:wi-?fi|internet)\s+(?:router|modem|extender|adapter|cable|card|cafe|shop|pisonet|piso)\b|\b(?:router|modem|extender|electric fan|bulb|extension cord)\b/i;

export interface ItemMatch {
  readonly item: string;
  /** How many past rows carry this item. */
  readonly seen: number;
  readonly how: "named" | "pattern";
}

/**
 * Which item this sentence is about, going by the ledger.
 *
 * Exported because it is the interesting half and deserves its own tests.
 */
export function itemFromHistory(
  hint: string,
  transactions: readonly Transaction[],
  /**
   * Words that say nothing about what was bought.
   *
   * Wallet names, mostly. "I paid my friend yesterday 600 cash because I buy
   * clubshirt" was booked as Gas, because "cash" appears in the description
   * of several Gas rows and nothing else in the sentence matched anything.
   * The wallet was already read out of that sentence by the time this runs,
   * so letting it vote a second time on what the thing was is the same fact
   * being counted twice, in a place where it means nothing.
   */
  ignore: readonly string[] = [],
): ItemMatch | null {
  const spending = transactions.filter((t) => t.item.trim());
  if (spending.length === 0) return null;

  const seen = new Map<string, number>();
  for (const row of spending) {
    const item = row.item.trim();
    seen.set(item, (seen.get(item) ?? 0) + 1);
  }

  // Pass 1: the sentence names it. Longest first, so a two-word item beats
  // the one-word item inside it.
  const named = [...seen.keys()]
    .filter((item) => namesIt(hint, item))
    .sort((a, b) => b.length - a.length)[0];
  if (named) return { item: named, seen: seen.get(named) ?? 0, how: "named" };

  // Pass 2: these words have gone with an item before, in descriptions.
  const skip = new Set(
    ignore.flatMap((name) =>
      name
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter(Boolean),
    ),
  );
  const hintWords = new Set(words(hint).filter((w) => !skip.has(w)));
  if (hintWords.size === 0) return null;

  const votes = new Map<string, number>();
  /**
   * A word only votes if it means something.
   *
   * "I paid my friend yesterday 600 cash because I buy clubshirt" was booked
   * as Gas, because "cash" appears in the descriptions of several Gas rows
   * and nothing else in the sentence matched anything at all. Counting rows
   * made it worse: twenty Gas rows saying "cash" was twenty votes off one
   * meaningless word.
   *
   * What separates "cash" from "restaurant" is not how often it appears but
   * how widely: a word used across several different items describes none of
   * them. So each word is weighed first, and one that turns up under three or
   * more items is structural noise and votes for nothing.
   */
  // Each word, the items it has gone with, and how many rows each time.
  const itemsPerWord = new Map<string, Map<string, number>>();
  for (const row of spending) {
    const item = row.item.trim();
    for (const w of new Set(words(row.description))) {
      if (!hintWords.has(w)) continue;
      const found = itemsPerWord.get(w) ?? new Map<string, number>();
      found.set(item, (found.get(item) ?? 0) + 1);
      itemsPerWord.set(w, found);
    }
  }

  /*
   * A word with one or two items behind it votes for them by how often it
   * went with each. One vote each was a tie: "load" sat under Online Buy
   * nineteen times and Emergency once, and a Maya receipt for load was
   * booked as Emergency, "what you called it the last few times" (4 October
   * 2026). The habit is the item it went with most.
   */
  const SPREAD = 3;

  /*
   * The entry that says the most of the same words. "i used 25 pesos in
   * carwash earlier in my motorcycle" was booked as Repairs, because
   * "motorcycle" sat under two Repairs rows, when the owner's own "Carwash
   * for motorcycle" says both words and is Random necessities (22 October
   * 2026, edited by the owner on the form). Two words or more in one entry,
   * and every entry that says as many agreeing, is the owner's own answer.
   */
  const telling = new Set([...itemsPerWord].filter(([, items]) => items.size < SPREAD).map(([w]) => w));
  let closest = 0;
  const closestItems = new Map<string, number>();
  for (const row of spending) {
    const shared = new Set(words(row.description).filter((w) => telling.has(w))).size;
    if (shared < 2 || shared < closest) continue;
    if (shared > closest) {
      closest = shared;
      closestItems.clear();
    }
    closestItems.set(row.item.trim(), (closestItems.get(row.item.trim()) ?? 0) + 1);
  }
  if (closestItems.size === 1) {
    const [only, rows] = [...closestItems][0] ?? ["", 0];
    if (only) return { item: only, seen: rows, how: "pattern" };
  }

  const rowsBehind = new Map<string, number>();
  for (const [, items] of itemsPerWord) {
    if (items.size >= SPREAD) continue;
    const most = Math.max(...items.values());
    for (const [item, n] of items) {
      // One that went with it once, beside one that went with it many times, is the exception, not a vote.
      if (items.size > 1 && n * 4 < most) continue;
      votes.set(item, (votes.get(item) ?? 0) + n);
      rowsBehind.set(item, (rowsBehind.get(item) ?? 0) + n);
    }
  }

  let best: string | null = null;
  let score = 0;
  for (const [item, n] of votes) {
    if (n > score) {
      best = item;
      score = n;
    }
  }

  // A word that describes one or two items, and matches, is enough. A word
  // that describes everything was already thrown out above.
  if (!best || score < 1) return null;
  return { item: best, seen: rowsBehind.get(best) ?? seen.get(best) ?? 0, how: "pattern" };
}

/**
 * Fill what history can fill, and say why.
 *
 * `hint` is what the owner actually typed. It is the only place the words are
 * read from: the draft's own fields are what the model already decided, and
 * re-reading those would just agree with it.
 */
export function inferFromHistory(
  draft: Draft,
  transactions: readonly Transaction[],
  reference: ReferenceLists,
  hint: string,
): Inferred {
  if (!draft.flow || draft.flow === "Debt") return { draft, because: [], unsure: [] };

  const flow = draft.flow as Flow;
  const because: string[] = [];
  /**
   * Every field this function fills was guessed, by definition.
   *
   * The sentence did not say it: that is why it was still blank when this
   * ran. The card uses the list to point at the one worth checking, so
   * correcting one field is easier than throwing the whole card away.
   */
  const unsure: string[] = [];
  let next = draft;

  // ── The item ─────────────────────────────────────────────────────────────
  if (!next.item.trim() && (flow === "Spending" || flow === "Revenue")) {
    /*
     * Only rows whose item is still on the owner's lists: a kind from years
     * back that is on no list now is not one to file today's row under
     * (3 October 2026, "make it always align in the database").
     */
    const current = new Set(
      (flow === "Revenue" ? reference.revenueCategories : [...reference.spendingTypes.map((s) => s.name), ...reference.bills, ...reference.subscriptions]).map((n) => n.trim().toLowerCase()),
    );
    /*
     * A row filed as "Unknown" says nobody knew what it was, so it teaches
     * nothing: "washing my motorcycle" was booked as Unknown because one
     * earlier washing row was (21 December 2026, the owner's backup).
     */
    const sameFlow = transactions.filter((t) => t.type === flow && !/^(?:unknown|others?|misc(?:ellaneous)?)$/i.test(t.item.trim()) && (current.size === 0 || current.has(t.item.trim().toLowerCase())));
    /*
     * An open plan the sentence names, with its kind picked: "bought blazer
     * 1500 gcash" with "Buy blazer" planned as Online Buy asked "What was it
     * for?" (3 November 2026). The plan is the owner's own word on it.
     */
    const PLAIN = new Set(["buy", "pay", "plan", "save", "into", "move", "deposit", "for", "the", "new", "and", "with", "from", "trip"]);
    const said = ` ${hint.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
    const planned =
      flow === "Spending"
        ? (reference.plans ?? []).find(
            (p) =>
              p.status === "open" &&
              !p.into &&
              !p.debtId &&
              p.item.trim() !== "" &&
              current.has(p.item.trim().toLowerCase()) &&
              p.title
                .toLowerCase()
                .split(/[^a-z0-9]+/)
                .filter((w) => w.length >= 4 && !PLAIN.has(w))
                .some((w) => said.includes(` ${w} `) || said.includes(` ${w}s `)),
          )
        : undefined;
    /*
     * "spent 50 cash, I don't remember on what": the owner's Unknown is
     * exactly that, cash spent and not written down (511 rows say so). It
     * went to Random necessities by the word "spent" (21 December 2026).
     */
    const forgotWhat =
      flow === "Spending" &&
      current.has("unknown") &&
      /\b(?:don'?t|dont|do\s+not|can'?t|cant|cannot)\s+(?:remember|recall|know)\b|\bnot\s+written(?:\s+down)?\b|\bforgot\s+(?:what|on\s+what|where)\b|\bno\s+idea\b|\bhindi\s+ko\s+(?:alam|maalala)\b|\bdi\s+ko\s+(?:alam|maalala)\b/i.test(hint);
    if (forgotWhat && !planned) {
      const name = reference.spendingTypes.find((t) => t.name.trim().toLowerCase() === "unknown")?.name ?? "Unknown";
      next = { ...next, item: name };
      unsure.push("item");
      because.push(`Booked as ${name}: you said you do not know what it was on.`);
    }
    const found = planned || forgotWhat ? null : itemFromHistory(hint, sameFlow, [
      ...reference.wallets,
      ...reference.savings,
    ]);
    /*
     * A thing bought is never the bill it shares a word with: "electric fan
     * 1500 cash" and "wifi router 1200" were filed as the electric and wifi
     * bills, because past bill rows say "electric" and "wifi" (21 December
     * 2026). Only a match by words; a bill named outright still counts, but
     * for water, which is drunk far more often than it is billed.
     */
    const recurring = new Set([...reference.bills, ...reference.subscriptions].map((n) => n.trim().toLowerCase()));
    const match =
      found && recurring.has(found.item.trim().toLowerCase()) && ((found.how === "pattern" && BOUGHT_NOT_BILL.test(hint)) || (/\b(?:water|tubig)\b/i.test(found.item) && waterToDrink(hint)))
        ? null
        : found;
    if (forgotWhat) {
      // Filed above.
    } else if (planned) {
      next = { ...next, item: planned.item };
      unsure.push("item");
      because.push(`Booked as ${planned.item}, the kind of your "${planned.title}" plan.`);
    } else if (match) {
      next = { ...next, item: match.item };
      unsure.push("item");
      because.push(
        match.how === "named"
          ? `Booked as ${match.item}, which you have used ${match.seen} ${match.seen === 1 ? "time" : "times"}.`
          : match.seen > 1
            ? `Booked as ${match.item}: ${match.seen} of your entries with these words are ${match.item}.`
            : `Booked as ${match.item}: your one entry with these words is ${match.item}.`,
      );
    } else if (namedInLists(hint, flow, next.category, reference)) {
      /**
       * Named outright, whether or not it has ever been used.
       *
       * "I earnd 100k today framelink" left the item empty, because Framelink
       * is a revenue category the owner has set up and had no past rows to
       * find it by. A name they keep in Settings is a name they meant, and
       * waiting for it to have a history before recognising it means a new
       * category never gets recognised at all.
       */
      const named = namedInLists(hint, flow, next.category, reference);
      next = { ...next, item: named };
      unsure.push("item");
      because.push(`Booked as ${named}, which you named.`);
    } else {
      /**
       * The note beside each spending type, which says what counts as it.
       *
       * "I paid 300 in outing maya" has no item in the ledger called outing,
       * but Fun's note reads "Outings, parties, leisure". The owner wrote
       * that line for exactly this purpose, so it is read rather than
       * ignored, and reading it beats creating a new type by accident.
       */
      const byRemark = remarkMatch(hint, flow, reference);
      if (byRemark) {
        next = { ...next, item: byRemark };
        unsure.push("item");
        because.push(`Booked as ${byRemark}, which is what your note on it describes.`);
      }
    }
  }

  /*
   * A cash withdrawal with a fee and no account named: the account the
   * withdrawals with a fee into that wallet come from. An ATM slip names a
   * card, not an account, and "where did it come from?" was asked of a BDO
   * withdrawal when every withdrawal with a fee into Cash since June had come
   * from Maya (owner's 18 November 2026 backup). Only when nearly all of them
   * did; the card says it was guessed.
   */
  if (flow === "Transfer" && !next.fromWallet && next.toWallet && (next.fee ?? 0) > 0) {
    const into = next.toWallet;
    const known = [...reference.wallets, ...reference.savings];
    const withFee = transactions.filter((t) => t.type === "Transfer" && t.toWallet === into && t.fee > 0 && t.fromWallet !== "" && t.fromWallet !== into).slice(-20);
    const { value, count } = commonest(withFee, (t) => t.fromWallet);
    if (value && known.includes(value) && count >= 3 && count / withFee.length >= 0.8) {
      next = { ...next, fromWallet: value };
      unsure.push("fromWallet");
      because.push(`From ${value}, where your last ${count} withdrawals into ${into} with a fee came from. Change it if this one was not.`);
    }
  }

  // Everything below leans on the item, so there is nothing more to do
  // without one.
  const item = next.item.trim();
  if (!item) return { draft: next, because, unsure };

  const past = transactions.filter(
    (t) => t.type === flow && t.item.trim().toLowerCase() === item.toLowerCase(),
  );
  if (past.length === 0) return { draft: next, because, unsure };

  // ── The category ─────────────────────────────────────────────────────────
  // Only for Spending: Revenue and Transfer each have exactly one.
  if (flow === "Spending") {
    const { value, count } = commonest(past, (t) => t.category as TransactionCategory);
    if (value && value !== next.category && count > 0) {
      next = { ...next, category: value };
      unsure.push("category");
      because.push(`Filed under ${value}, where your other ${item} entries are.`);
    }
  }

  // ── The wallet ───────────────────────────────────────────────────────────
  // Only when the sentence did not name one. A stated wallet is a fact.
  const accounts = [...reference.wallets, ...reference.savings];
  /*
   * Named in the message with the picture: "I use gcash" under a receipt
   * came back "Paid from Cash, which is where 197 of these came from", and a
   * warning that Gcash was named (20 October 2026). One account named, and no
   * credit line, is the wallet; the habit is only for when nothing was said.
   */
  const named = saidAccount(hint, accounts, reference.credits ?? []);
  if (named && flow !== "Revenue" && !next.fromWallet && next.toWallet !== named) {
    next = { ...next, fromWallet: named };
    because.push(`Paid from ${named}, as you said.`);
  }
  if (named && flow === "Revenue" && !next.toWallet) {
    next = { ...next, toWallet: named };
    because.push(`Into ${named}, as you said.`);
  }
  /*
   * The shop before the item. A Jollibee receipt came back "Paid from Cash,
   * which is where 197 of these came from" (Food, mostly cash), and the
   * owner moved it to Maya: every Jollibee entry before it was Maya (15
   * October 2026, from the 25 October backup). A word in the description
   * that names few entries, all or nearly all paid from one account, is
   * the shop's habit, and it is the better guess.
   */
  if (flow !== "Revenue" && !next.fromWallet && !forgotWhere(hint)) {
    const shop = shopWallet(`${hint} ${next.description}`, transactions.filter((t) => t.type === flow), accounts, item);
    if (shop) {
      next = { ...next, fromWallet: shop.wallet };
      unsure.push("fromWallet");
      because.push(`Paid from ${shop.wallet}, which is where your ${shop.count} entries mentioning "${shop.word}" came from.`);
    }
  }
  if (flow !== "Revenue" && !next.fromWallet && !forgotWhere(hint)) {
    const { value, count } = commonest(past, (t) => t.fromWallet);
    if (value && accounts.includes(value)) {
      next = { ...next, fromWallet: value };
      unsure.push("fromWallet");
      because.push(`Paid from ${value}, which is where ${count} of these came from.`);
    }
  }
  if (flow === "Revenue" && !next.toWallet) {
    const { value, count } = commonest(past, (t) => t.toWallet);
    if (value && accounts.includes(value)) {
      next = { ...next, toWallet: value };
      unsure.push("toWallet");
      because.push(`Into ${value}, which is where ${count} of these landed.`);
    }
  }

  // ── The amount, when you said it was the usual one ───────────────────────
  //
  // "I gas today usual ammount cash" is a complete instruction if you know
  // what the usual amount is, and the ledger does. Only ever fills a blank:
  // an amount you stated is never overruled, because being wrong about a
  // figure is the one mistake here that costs money directly.
  if ((next.amount === null || next.amount <= 0) && USUAL.test(hint)) {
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

    // Twice is a usual amount. Once is just the last time.
    if (amount > 0 && seen >= 2) {
      next = { ...next, amount };
      unsure.push("amount");
      because.push(
        `The usual ${item} is ${pesos(amount)}, which is what ${seen} of them came to.`,
      );
    }
  }

  /**
   * A bill or a subscription costs what it always costs.
   *
   * ── What the owner asked for ────────────────────────────────────────────
   *
   * "I paid my microsoft office 365 today from maya" left the amount blank,
   * and they wrote: "it should now the amount access the database". They are
   * right, and it is a narrower claim than it looks. Spotify is the same
   * figure every month. That is not a guess about this payment, it is a fact
   * about that subscription, and it is already in the ledger.
   *
   * ── Why this does not break the amount rule ─────────────────────────────
   *
   * CLAUDE.md says an amount is never inferred, because being wrong about a
   * figure is the one mistake that costs money directly. This keeps that
   * rule where it bites and narrows it where it does not:
   *
   *   - Bills and Subscriptions only. A Food row is a different figure every
   *     time and always will be, so it is still never filled.
   *   - The last three payments have to agree exactly. One differing figure
   *     and nothing is filled, because then it is not a fixed cost.
   *   - It only ever fills a blank. An amount you typed is never overruled.
   *   - It is marked unsure, so the card points at it before anything saves.
   */
  if (
    (next.amount === null || next.amount <= 0) &&
    (next.category === "Bills" || next.category === "Subscriptions") &&
    past.length >= 3
  ) {
    const recent = [...past]
      .sort((a, b) => (a.date < b.date ? 1 : -1))
      .slice(0, 3)
      .map((t) => t.total);
    const first = recent[0];

    if (first !== undefined && first > 0 && recent.every((v) => v === first)) {
      next = { ...next, amount: first };
      unsure.push("amount");
      because.push(
        `${item} has been ${pesos(first)} the last three times, so that is what is filled in.`,
      );
    }
  }

  // ── The status ───────────────────────────────────────────────────────────
  const { value: status } = commonest(past, (t) => t.status as TransactionStatus);
  if (status && status !== next.status) {
    next = { ...next, status };
    unsure.push("status");
    because.push(`Marked ${status}, like the rest of them.`);
  }

  return { draft: next, because, unsure };
}

/**
 * "The usual", however it gets typed.
 *
 * Deliberately narrow. "same" alone would match "the same day", so it only
 * counts beside a word about the amount.
 */
const USUAL = /\b(usual|usually|the same|same as usual|normal|regular|as always|like always)\b/i;

/**
 * A spending type whose note covers these words.
 *
 * The note is the owner's own definition of what counts as that type, so it
 * is the right thing to read before inventing anything. Only for Spending:
 * revenue categories have no note.
 */
function remarkMatch(hint: string, flow: Flow, reference: ReferenceLists): string {
  if (flow !== "Spending") return "";

  const said = hint
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 3 && !NOISE.has(w));
  if (said.length === 0) return "";

  for (const type of reference.spendingTypes) {
    const remark = type.remark.toLowerCase();
    if (!remark) continue;
    if (said.some((w) => remark.includes(w) || remark.includes(w.replace(/s$/, "")))) {
      return type.name;
    }
  }
  return "";
}

/**
 * An item from the owner's own lists, named in the sentence.
 *
 * Independent of history: a category set up in Settings and never used is
 * still one they chose, and "framelink" should find Framelink the first time
 * as readily as the tenth.
 *
 * Longest first, so a two-word name beats the one word inside it, and
 * whole-word only, so "Gas" is not found inside "Gasoline station discount".
 */
function namedInLists(
  hint: string,
  flow: Flow,
  category: TransactionCategory,
  reference: ReferenceLists,
): string {
  const allowed = [
    ...itemsFor(flow, category, reference),
    // Bills and subscriptions are only offered under their own category, and
    // the category is often not decided yet when this runs.
    ...(flow === "Spending" ? [...reference.bills, ...reference.subscriptions] : []),
  ];

  // Water bought to drink names no bill, whatever the bill is called.
  const drink = waterToDrink(hint);
  return (
    [...new Set(allowed)]
      .filter((name) => !drink || !reference.bills.includes(name) || !/\b(?:water|tubig)\b/i.test(name))
      .sort((a, b) => b.length - a.length)
      .find((name) => namesIt(hint, name)) ?? ""
  );
}

/** The one account a message names, as a whole word, longest name first; none when it names two or a credit line. */
function saidAccount(text: string, accounts: readonly string[], credits: readonly string[]): string {
  const said = ` ${text.toLowerCase().replace(/[^a-z0-9()]+/g, " ")} `;
  const has = (name: string): boolean => said.includes(` ${name.toLowerCase().replace(/[^a-z0-9()]+/g, " ").trim()} `);
  if (credits.some(has)) return "";
  const found: string[] = [];
  for (const name of [...accounts].sort((a, b) => b.length - a.length)) {
    if (has(name) && !found.some((f) => f.toLowerCase().includes(name.toLowerCase()))) found.push(name);
  }
  return found.length === 1 ? found[0]! : "";
}
