/**
 * The other half of how the owner writes.
 *
 * ── Why this file exists ──────────────────────────────────────────────────
 *
 * These two messages produced nothing at all. No card, no answer, no reply:
 *
 *   nag bayad ako ng tricycle 500 kanina cash gamit ko
 *   bumuli ako ng pagkain 200 gcash
 *
 * Both are perfectly ordinary entries. The first is a PHP 500 tricycle fare
 * paid in cash earlier today, the second is PHP 200 of food on Gcash. Not one
 * word in either was a word this app knew, so the reader found no verb, no
 * item and no date, and the owner watched their message vanish.
 *
 * The verbs live in `readEntry.ts` beside their English equivalents, because
 * a verb is a verb whichever language it is in and splitting them into two
 * modes would mean guessing which mode a mixed sentence is in. What is here
 * is the part that cannot go there: the words for *things*, which have to be
 * matched against the owner's own item list, and the words for *when*.
 *
 * ── What this deliberately is not ─────────────────────────────────────────
 *
 * Not a translation layer, and not a dictionary. It is a short list of the
 * words that appear in messages about money, mapped onto the categories this
 * particular ledger already has. Anything not on the list falls through to
 * the existing rules unchanged, which is the same outcome as before this file
 * existed rather than a worse one.
 */

import { merchantHintIn } from "./merchants";

/**
 * A thing bought, in Filipino, and the English word it answers to.
 *
 * The right-hand side is matched against the owner's own spending types and
 * the notes beside them, so it never invents an item: if they have no Travel
 * type, "tricycle" simply finds nothing, exactly as it would in English.
 */
const THINGS: readonly (readonly [RegExp, string])[] = [
  [/\b(pagkain|kain|kumain|ulam|meryenda|merienda|almusal|tanghalian|hapunan)\b/i, "food"],
  /*
   * Merienda by name, as the owner writes them: "bought turon", "balot
   * last night" (14 December 2026 replay). Only words their ledger files as
   * Food every time: halo-halo, pancit and ice cream are Treat as often, so
   * those are left to their history.
   */
  [/\b(turon|banana ?cue|kwek ?kwek|fishballs?|siopao|siomai|balot|balut|taho|lugaw|goto|lumpia)\b/i, "food"],
  [/\b(tricycle|traysikel|jeep|jeepney|bus|taxi|grab|angkas|pamasahe|pasahe|biyahe|byahe)\b/i, "travel"],
  [/\b(gasolina|krudo|diesel|gasoline)\b/i, "gas"],
  [/\b(tuition|matrikula|proyekto|project|libro|notebook|papel|eskwela|paaralan)\b/i, "school"],
  [/\b(gamot|doktor|ospital|check ?up|bakuna)\b/i, "health"],
  [/\b(load|reload|prepaid|data|internet|wifi)\b/i, "load"],
  [/\b(sabon|shampoo|gupit|barbero|parlor)\b/i, "self care"],
  [/\b(bilihin|grocery|groseri|palengke|ulam sa bahay|gamit sa bahay)\b/i, "home needs"],
  [/\b(inuman|lakwatsa|sine|sineh|gala|laro|libangan)\b/i, "fun"],
  [/\b(pasalubong|regalo|handa|libre|nilibre)\b/i, "treat"],
  [/\b(parking|paradahan)\b/i, "parking"],
  [/\b(kuryente|tubig|bayarin|bills)\b/i, "bills"],
  /*
   * The same things in English. "spent 95 on breakfast using cash" asked what
   * it was for, with the model out of reach (28 September 2026): the list
   * above knew "almusal" and not "breakfast". Resolved against the owner's
   * list like the rest, so a word here never becomes an item they lack.
   */
  [/\b(breakfast|lunch|dinner|brunch|meals?|snacks?|merienda|coffees?|kape|milk ?tea|burgers?|pizza|fries|chicken|rice|bread|drinks?|softdrinks?)\b/i, "food"],
  [/\b(fare|commute|commuting|ride|jeep fare|bus fare|taxi fare)\b/i, "travel"],
  [/\b(fuel|petrol|gas station|refuel)\b/i, "gas"],
  [/\b(school supplies|supplies|books?|tuition fee|printing|photocopy|xerox)\b/i, "school"],
  [/\b(medicine|meds|pharmacy|drugstore|clinic|vitamins?|hospital)\b/i, "health"],
  [/\b(haircut|salon|toothpaste|soap|toiletries|skincare|lotion|deodorant)\b/i, "self care"],
  [/\b(groceries|detergent|air freshener|diffuser|cleaning|dishwashing|tissue|home items?|household)\b/i, "home needs"],
  [/\b(movie|cinema|games?|arcade|karaoke|outing|night ?out|entrance fee|entrance)\b/i, "fun"],
  // Money lost is not a purchase: their own Unknown, when they keep one.
  [/\b(lost|nawala|nawalan)\b/i, "unknown"],
  [/\b(gift|birthday|blowout|treated|treating|treats?)\b/i, "treat"],
  /*
   * The names a model gives a kind the owner calls something else: Vacation
   * for their Travel (3 October 2026), Entertainment for Fun. Last, so a
   * plainer word in the same message decides first.
   */
  [/\b(vacations?|trips?|tours?|travell?(?:ed|ing|er|ers)|transport(?:ation)?|transpo)\b/i, "travel"],
  [/\b(entertainment|leisure|recreation|hangout|hang out)\b/i, "fun"],
  [/\b(medicines|medications?|dental|dentist|check-up)\b/i, "health"],
  [/\b(dining|restaurants?|eating out|take ?out|food delivery)\b/i, "food"],
  [/\b(personal care|grooming|hygiene)\b/i, "self care"],
];

/**
 * What an item word means in English, or empty when nothing matched.
 *
 * Returns a hint rather than an item name. The caller matches the hint
 * against the owner's real list, so this can never put an item on a row that
 * the owner does not have.
 */
export function itemHintIn(text: string): string {
  /**
   * A named shop first, then a Filipino word for the thing.
   *
   * The shop is the stronger evidence: "bumili sa jollibee" says where, and
   * where settles what. Both hints are resolved against the owner's own list
   * by the caller, so neither can invent an item.
   */
  const shop = merchantHintIn(text);
  if (shop) return shop;

  for (const [pattern, english] of THINGS) {
    if (pattern.test(text)) return english;
  }
  return "";
}

/**
 * When it happened, in Filipino.
 *
 * `kanina` is the one that matters most: it means earlier today, and it is
 * how most of these sentences are dated. Getting it wrong by a day is the
 * kind of error that survives into a monthly total unnoticed.
 */
export const DAY_WORDS: readonly (readonly [RegExp, number])[] = [
  [/\bkamakalawa\b/i, -2],
  // "Kagabi" is last night: yesterday (19 October 2026).
  [/\b(?:kahapon|kagabi)\b/i, -1],
  [/\b(kanina|ngayon|ngayong araw|kanina lang|kaninang umaga|kaninang hapon)\b/i, 0],
];

/**
 * How many days back a Filipino day word points, or null when none is there.
 *
 * Longest first in the list above, so "kamakalawa" is not read as "kahapon".
 */
export function daysBackIn(text: string): number | null {
  for (const [pattern, back] of DAY_WORDS) {
    if (pattern.test(text)) return back;
  }
  return null;
}
