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
import type { SpendingType } from "./types";

/**
 * Everything ridden for a fare, as part of a pattern. "Took a jeep" and "got
 * a grab" are fares whatever the verb does elsewhere (`everydayVerbs.ts`).
 */
export const RIDES =
  String.raw`jeep(?:ney)?s?|traysikel|tricycles?|trike|pedicab|padyak|habal[- ]?habal|bus(?:es)?|taxi|cab|grab(?:[ -]?(?:car|bike|taxi))?|angkas|joy\s?ride|move\s?it|uber|train|lrt|mrt|pnr|ferry|roro|van|uv(?:\s?express)?|p2p|carousel|shuttle|flight|plane|ride`;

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
  // The rest of the rides, found missing on 23 December 2026: "train 25 cash", "cab 200 cash".
  [/\b(jeeps|tricycles|buses|trike|cab|train|van|uv(?:\s?express)?|habal[- ]?habal|pedicab|padyak|ferry|roro|uber|shuttle|carousel|flight|plane\s+tickets?|toll(?:\s+(?:fee|gate))?|tollgate)\b/i, "travel"],
  [/\b(gasolina|krudo|diesel|gasoline)\b/i, "gas"],
  [/\b(tuition|matrikula|proyekto|project|libro|notebook|papel|eskwela|paaralan)\b/i, "school"],
  [/\b(gamot|doktor|ospital|check ?up|bakuna)\b/i, "health"],
  [/\b(load|reload|prepaid|data|internet|wifi)\b/i, "load"],
  [/\b(?:nag|mag|nagpa|magpa|pa)-?load\b/i, "load"],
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
  [/\b(breakfast|lunch|dinner|brunch|meals?|snacks?|merienda|coffees?|kape|milk ?tea|burgers?|pizzas?|fries|chicken|rice|bread|drinks?|softdrinks?)\b/i, "food"],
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
 * Words found missing on 23 December 2026, looked at only after the owner's
 * own entries have said nothing: "laundry 150", "got shoes 2000", "fixed my
 * bike 200". The list above names a kind before the ledger is read, because
 * each of its words is filed one way every time. These are not so settled
 * ("gym" is Fun for one person and Self Care for another), so what the owner
 * did with the word before always comes first.
 */
const MORE_THINGS: readonly (readonly [RegExp, string])[] = [
  [/\b(?:(?:dog|cat|pet|puppy|kitten|fish|bird)\s*(?:food|treats?|litter|toys?|groom\w*|vitamins?)|vet|veterinar\w+|kibble)\b/i, "pets"],
  [/\b(doctor|dentist|dermatologist|derma|hospital|laborator(?:y|ies)|lab\s+tests?|x-?ray|consultation|bandages?|paracetamol|biogesic|antibiotics?|eyeglasses|braces)\b/i, "health"],
  [/\b(repairs?|repaired|repairing|fix(?:ed|ing)?(?!\s+(?:deposit|cost|rate|income|expense))|vulcani[sz]\w*|tune[- ]?up|pa-?ayos|pinaayos|nagpaayos|mechanic|mekaniko|talyer|spare\s+parts?|change\s+oil|oil\s+change|welding|plumber|tubero|electrician|car\s?wash)\b/i, "repairs"],
  [/\b(shoes?|sneakers|slippers|tsinelas|sandals|t-?shirts?|shirts?|polo|pants|jeans|shorts|dress(?:es)?|skirt|jacket|hoodie|socks|underwear|clothes|clothing|damit|sapatos|pantalon|uniform|outfit|ukay(?:-ukay)?)\b/i, "clothes"],
  [/\b(laundry|laundromat|labada|nagpalaba|pa-?laba|dry\s?clean\w*)\b/i, "laundry"],
  [/\b(church|offering|tithes?|donat\w+|charity|abuloy|limos|alms|beggar|pulubi)\b/i, "donation"],
  [/\b(gym|fitness|workout|yoga|zumba|crossfit)\b/i, "fitness"],
  [/\b(billiards?|bowling|badminton|basketball|volleyball|tennis|pickle\s?ball|court|swimming|resort|concert|museum|zoo|videoke|hiking|escape\s+room|laser\s+tag)\b/i, "fun"],
  [/\b(lunches|dinners|breakfasts|brunches|merienda|meryendas|juice|sodas?|beers?|cakes?|donuts?|chips|cand(?:y|ies)|chocolates?|noodles|ramen|sushi|samgyup\w*|shawarma|sandwich(?:es)?|salad|barbecue|bbq|isaw|street\s?food|canteen|carinderia|karinderya|fruits?|gulay|vegetables?|eggs?|itlog|karne|meat|isda|manok|baboy|bigas|buffet|water\s+(?:refill|bottle)|(?:mineral|bottled?|drinking|purified)\s+(?:of\s+)?water)\b/i, "food"],
  [/\b(market|supermarket|palengke|namalengke|shampoo|toilet\s+paper|trash\s?bags?|batter(?:y|ies)|light\s?bulbs?|bulb)\b/i, "home needs"],
  [/\b(thesis|xeroxed|photocopied|printed|print|school\s+project|enrol(?:l|led|lment|ment)|seminar|field\s?trip)\b/i, "school"],
  [/\b(haircuts?|trim|manicure|pedicure|nails|massage|spa|facial|perfume|make-?up|pagupit|gupit)\b/i, "self care"],
  [/\b(tank)\b/i, "gas"],
  [/\b(flowers|bouquet|souvenirs?|presents?)\b/i, "treat"],
];

/** Water by the bottle, the glass or the gallon, and the words that say it is the bill after all. */
const WATER_TO_DRINK =
  /\b(?:bought|buy|buys|buying|drank|drink|got|bumili|bumuli|binili|bibili|bili|uminom|refill(?:ed|ing)?|gallons?|galon|bottled?|mineral|purified|distilled)\b(?:\s+[a-z]+){0,3}?\s+(?:water|tubig)\b|\b(?:water|tubig)\s+(?:refill(?:ing)?|gallons?|galon|bottles?|jug|station)\b/i;
const WATER_BILL = /\b(?:bills?|bayarin|maynilad|manila\s+water|water\s+district|due|paid|pay)\b/i;

/** Whether the water in a sentence is a drink, so never the water bill. */
export const waterToDrink = (text: string): boolean => WATER_TO_DRINK.test(text) && !WATER_BILL.test(text);

/** The same, for the words above, or empty. Asked only after the ledger. */
export function weakHintIn(text: string): string {
  if (waterToDrink(text)) return "food";
  return MORE_THINGS.find(([pattern]) => pattern.test(text))?.[1] ?? "";
}

/**
 * What else a list may call the kind a hint means.
 *
 * Every hint is the word one ledger used, and the kinds are the owner's to
 * name: with a kind called "Transport", or Travel renamed to it in Settings,
 * "jeep 15" found nothing and the chat said the AI was not working (23
 * December 2026 sweep). Longest-standing names first. Only ever chooses a
 * kind that is on the list.
 */
const ALSO_CALLED: Readonly<Record<string, readonly string[]>> = {
  travel: ["transport", "transportation", "transpo", "transit", "commute", "commuting", "fare", "fares", "pamasahe", "rides", "travels", "trips"],
  food: ["foods", "meals", "meal", "food and drinks", "food & drinks", "dining", "eating out", "pagkain", "snacks"],
  gas: ["fuel", "gasoline", "petrol", "gas and fuel", "motor", "vehicle", "car"],
  school: ["education", "studies", "study", "school supplies", "tuition", "eskwela"],
  health: ["medical", "medicine", "medicines", "healthcare", "health care", "health and wellness", "wellness"],
  load: ["prepaid load", "mobile load", "phone load", "mobile", "phone", "data"],
  "self care": ["self-care", "selfcare", "personal care", "personal", "grooming", "beauty", "hygiene", "toiletries"],
  "home needs": ["groceries", "grocery", "household", "household needs", "home supplies", "home", "house"],
  fun: ["entertainment", "leisure", "recreation", "hobbies", "hobby", "games", "hangouts", "going out"],
  treat: ["treats", "gifts", "gift", "gifts and treats", "presents", "libre"],
  parking: ["parking fee", "parking fees", "parking and toll"],
  bills: ["utilities", "utility"],
  unknown: ["others", "other", "misc", "miscellaneous", "uncategorised", "uncategorized"],
  "online buy": ["online shopping", "online purchases", "online", "shopping"],
  repairs: ["repair", "maintenance", "repairs and maintenance", "car maintenance", "motor maintenance"],
  clothes: ["clothing", "clothes and shoes", "apparel", "fashion", "shopping"],
  laundry: ["laundry and cleaning", "home needs", "household", "self care", "personal care"],
  donation: ["donations", "charity", "giving", "church", "offering", "tithes"],
  fitness: ["gym", "sports", "sport", "exercise", "health", "self care"],
  pets: ["pet", "pet care", "dog", "cat"],
};

/** A trip away rather than a ride across town, for a list that keeps the two apart. */
const RIDE_ACROSS_TOWN = new RegExp(String.raw`\b(?:${RIDES}|pamasahe|pasahe|fare|commut\w+|toll)\b`, "i");

/**
 * The owner's kind that a hint means, or empty: by its own name, by the note
 * they keep beside it, by another common name for the same thing, then by a
 * name that has the word in it when only one does.
 */
export function kindForHint(hint: string, kinds: readonly Pick<SpendingType, "name" | "remark">[], said = ""): string {
  if (!hint) return "";
  const named = kinds.filter((k) => k.name.trim() !== "");
  const lower = (v: string | undefined): string => (v ?? "").trim().toLowerCase();
  const called = (name: string): string => named.find((k) => lower(k.name) === name)?.name ?? "";
  // A list with both Travel and Transport: a jeep is Transport, a vacation is Travel.
  if (hint === "travel" && RIDE_ACROSS_TOWN.test(said)) {
    const across = ["transport", "transportation", "transpo", "commute", "fare"].map(called).find(Boolean);
    if (across) return across;
  }
  const exact = called(hint);
  if (exact) return exact;
  const noted = named.find((k) => lower(k.remark).includes(hint));
  if (noted) return noted.name;
  for (const other of ALSO_CALLED[hint] ?? []) {
    const found = called(other);
    if (found) return found;
  }
  const holds = named.filter((k) => ` ${lower(k.name).replace(/[^a-z0-9]+/g, " ")} `.includes(` ${hint} `));
  return holds.length === 1 ? holds[0]!.name : "";
}

/** The owner's kind an everyday word in the sentence means, from either list of words, or empty. */
export const kindMeant = (text: string, kinds: readonly Pick<SpendingType, "name" | "remark">[]): string =>
  kindForHint(itemHintIn(text), kinds, text) || kindForHint(weakHintIn(text), kinds, text);

/** What money in was for, and the names a list of income may keep it under. */
const INCOME: readonly (readonly [RegExp, readonly string[]])[] = [
  [/\b(?:salary|sahod|sweldo|wages?|payday)\b/i, ["salary", "income", "pay", "wages", "work", "job"]],
  [/\b(?:allowance|baon)\b/i, ["allowance", "baon"]],
  [/\b(?:tutor(?:ing|ial)?|freelanc\w*|sideline|side\s+(?:line|job|work|hustle)|raket|commissions?|gig|part[\s-]?time|odd\s+jobs?)\b/i, ["side income", "side work", "freelance", "work", "job", "other income", "random", "other", "others", "misc", "miscellaneous"]],
  [/\b(?:sold|sale\s+of|nagbenta|naibenta|binenta)\b/i, ["sales", "sold", "selling", "other income", "random", "other", "others", "misc", "miscellaneous"]],
  [/\b(?:cash\s?back|rewards?|rebate)\b/i, ["cashback", "rewards", "random", "other", "others", "misc", "miscellaneous"]],
  [/\b(?:gifts?|aguinaldo|pamasko|regalo|found|napulot|unknown|prize|raffle|napanalunan|won)\b/i, ["gift", "gifts", "random", "other", "others", "misc", "miscellaneous", "other income"]],
];

/** The owner's kind of income an everyday word means, by a name they keep, or empty. */
export function incomeKindMeant(text: string, kinds: readonly string[]): string {
  for (const [said, names] of INCOME) {
    if (!said.test(text)) continue;
    for (const name of names) {
      const found = kinds.find((k) => k.trim().toLowerCase() === name);
      if (found) return found;
    }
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
