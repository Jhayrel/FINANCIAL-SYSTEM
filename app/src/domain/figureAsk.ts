/**
 * Questions with one figure for an answer: how many times, how much on
 * average, what share, which month the most, why a kind came to what it did,
 * and one entry picked out by being the last, the first, the biggest or the
 * smallest.
 *
 * 23 December 2026 sweep. "Average food per month" was read as an entry and
 * answered "How much was it?"; "which month did I spend the most" drew this
 * month by kind and never named a month; "how many times did I buy food in
 * july" and "what percent of my spending is transport" went to the model,
 * which adds up rows it was given only a part of. Each is a filter and a
 * sum, so the app does it, over the rows and the cost per row the Insights
 * screen uses (`totals.ts`, `costOf`).
 *
 * Strict on purpose, as `ledgerList.ts` is: every word has to be understood.
 * "How many times did I buy food for my brother" counts something the lists
 * cannot tell apart, so it is left to the readers after this one.
 */
import { namesWindow, windowOf } from "./charts";
import { addDays, dayInWords, daysBetween, formatMedium, getMonth, getYear, lastOfMonth, MONTH_NAMES } from "./dates";
import { saidAs } from "./nameSaid";
import { necessityAsked } from "./wantsAsk";
import { dayFromWords } from "./dayWords";
import { itemHintIn, kindForHint, weakHintIn } from "./filipino";
import { billNamed, readBillsAsk } from "./billsAsk";
import { spreadCovered } from "./covers";
import { entryLine, PERIOD_WORDS, pickedRows, readListAsk, type ListAsk } from "./ledgerList";
import { kindOf } from "./kinds";
import { formatMoney, type Centavos } from "./money";
import { daysIn } from "./readEntry";
import { isLeftOut, leftOutWords, manyLeftOut, readLeftOut, type LeftOut } from "./leaveOut";
import { costOf, incomeOf } from "./totals";
import type { IsoDate, ReferenceLists, Transaction } from "./types";

/** What is counted or added up. All null is everything. */
export interface Thing {
  /** The kind, bill or source of income, as the lists name it. */
  readonly item: string | null;
  /** A word the entries say: "shoes" on no list, or "jeep" under Transport. */
  readonly word: string | null;
  readonly group: "Bills" | "Subscriptions" | null;
  readonly wallet: string | null;
  /** Kinds left out of it: "without bills" (`leaveOut.ts`). */
  readonly but?: readonly string[] | undefined;
}

export interface Stretch {
  readonly from: IsoDate;
  readonly to: IsoDate;
  readonly name: string;
}

export type Per = "day" | "week" | "month" | "year" | "entry";

export type FigureAsk =
  | { readonly kind: "times"; readonly of: Thing; readonly when: Stretch | null; /** "How often", a habit, and not a count in some days. */ readonly often?: true | undefined }
  | { readonly kind: "average"; readonly of: Thing; readonly per: Per; readonly when: Stretch | null; readonly income: boolean }
  | { readonly kind: "share"; readonly of: Thing; readonly when: Stretch }
  | { readonly kind: "ofIncome"; readonly saved: boolean; readonly of: Thing; readonly when: Stretch; /** No period was said: this month, or the last full ones while nothing has come in yet. */ readonly unsaid?: true | undefined }
  | { readonly kind: "peak"; readonly unit: "day" | "week" | "month" | "year"; readonly least: boolean; readonly of: Thing; readonly when: Stretch | null; readonly income: boolean }
  /** What the least went to: "which kind did I spend the least on in august". */
  | { readonly kind: "lowest"; readonly of: Thing; readonly when: Stretch }
  | { readonly kind: "why"; readonly of: Thing; readonly when: Stretch; /** Of money that came in: "why was my income low in june". */ readonly income?: boolean; /** Which way they take it to have gone: "why did I spend more", "why is food so high". Said plainly when it went the other way. */ readonly said?: "more" | "less" | "high" | "low" }
  /** Two or more kinds added together: "how much on food and transport in july". */
  /** What was spent with some kinds left out: "how much did I spend in august without bills". */
  | { readonly kind: "rest"; readonly of: Thing; readonly when: Stretch }
  | { readonly kind: "sum"; readonly items: readonly string[]; readonly wallet: string | null; readonly when: Stretch }
  /** What a bill or subscription costs: "how much is my internet". */
  | { readonly kind: "cost"; readonly name: string; /** The others asked with it: "how much is Netflix and Water in total". */ readonly also?: readonly string[] }
  /** Whether a bill was paid in a month that is not this one: "was water paid last month". */
  | { readonly kind: "paid"; readonly name: string; readonly when: Stretch }
  | { readonly kind: "one"; readonly pick: ListAsk | null; readonly of: Thing; readonly order: ListAsk["order"]; readonly when: Stretch | null; readonly said: string };

export interface FigureLists {
  readonly reference: ReferenceLists;
  readonly asOf: IsoDate;
}

const escaped = (w: string): string => w.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
const LEAD = /^\s*(?:(?:ok(?:ay)?|so|and|but|now|then|also|hi|hey|please|pls|can\s+you|could\s+you|do\s+you\s+know|tell\s+me|let\s+me\s+know|i\s+(?:want|need|would\s+like)\s+to\s+know|show\s+me)\b[\s,]*)*/i;

/** Every kind a question can name, spending first. */
const namesOf = (r: ReferenceLists): string[] => [...r.spendingTypes.map((k) => k.name), ...r.bills, ...r.subscriptions, ...r.revenueCategories].filter((n) => n.trim().length > 1);

/** Everything on record, however it is said. */
const ALL_TIME = /\b(?:all[\s-]?time|ever(?!\s*y)|overall|so\s+far|in\s+total|since\s+(?:the\s+)?(?:start|beginning|my\s+first\s+entry|i\s+(?:started|began))|the\s+whole\s+(?:ledger|time|record))\b/i;

/** Words that name a stretch of days. "Month" alone does not: "which month", "a month". */
const NAMES_STRETCH = new RegExp(PERIOD_WORDS.source, "i");

/** The stretch of days a sentence names, or null when it names none. Read as the charts and the lists read it. */
export function stretchIn(text: string, asOf: IsoDate): Stretch | null {
  if (ALL_TIME.test(text) && !NAMES_STRETCH.test(text.replace(ALL_TIME, " "))) return { from: "0001-01-01", to: asOf, name: "since your first entry" };
  const day = dayFromWords(text, asOf);
  if (day && !/\b(?:since|from|until|to|hanggang)\b/i.test(text)) return { from: day, to: day, name: formatMedium(day) };
  const span = daysIn(text, asOf);
  if (span) return { from: span.from, to: span.to, name: `${formatMedium(span.from)} to ${formatMedium(span.to)}` };
  if (!NAMES_STRETCH.test(text) || !namesWindow(text)) return null;
  const w = windowOf(text, asOf);
  return { from: w.from, to: w.to, name: w.name };
}

/** The words of a period taken out, with the little word before it: "in july", "this month". */
export function withoutStretch(text: string): string {
  const all = new RegExp(String.raw`\b(?:(?:in|on|for|during|over|of|from|since|within|noong|nung|sa)\s+(?:the\s+)?)?(?:${PERIOD_WORDS.source})`, "gi");
  return text.replace(ALL_TIME, " ").replace(all, " ");
}

/** Words that say nothing about which entries are meant. */
const LITTLE =
  /\b(?:my|the|a|an|of|on|for|in|at|to|from|with|i|we|me|do|did|does|have|has|had|is|are|was|were|am|be|been|spend|spends|spent|spending|expenses?|cost|costs|pay|pays|paid|paying|money|entries|entry|buy|buys|bought|buying|get|gets|got|purchased?|ordered?|orders?|eat|ate|eating|take|took|rides?|rode|use|used|go|goes|went|going|usually|normally|typically|already|so|far|each|every|time|times|thing|things|stuff|please|pls|po|ko|kong|aking|akong|natin|namin|ako|ba|ng|ang|sa|yung|ung|yun|mga|na|gastos|gumastos|nagastos|bumili|bili|bayad|nagbayad|magkano|there|all|total|just|only|about|and|really|actually|show|give|tell|what|how|much)\b/gi;

/**
 * What a phrase names, with the question's own words and its period taken
 * out by the caller. Null when any word of it is not understood.
 */
export function thingIn(phrase: string, reference: ReferenceLists): Thing | null {
  let rest = ` ${phrase.toLowerCase().replace(/[?!,;:]+|\.(?!\d)/g, " ")} `;
  const take = (names: readonly string[], before = ""): string | null => {
    for (const name of [...names].filter((n) => n.trim().length > 1).sort((a, b) => b.length - a.length)) {
      const m = new RegExp(`${before}(?<![a-z0-9])${saidAs(name)}(?![a-z0-9])`, "i").exec(rest);
      if (!m) continue;
      rest = `${rest.slice(0, m.index)} ${rest.slice(m.index + m[0].length)}`;
      return name;
    }
    return null;
  };
  const wallet = take([...reference.wallets, ...reference.savings], String.raw`\b(?:from|using|with|via|through|thru|in|sa|out\s+of)\s+(?:my\s+)?`);
  // "The internet" is Home Internet: a bill goes by its own word too (`billNamed`).
  const item = take(namesOf(reference)) ?? billBy(rest, reference, (w) => (rest = rest.replace(w, " ")));
  let group: Thing["group"] = null;
  if (!item) {
    const said = /\b(bills?|subscriptions?|subs)\b/i.exec(rest);
    if (said) {
      group = /^b/i.test(said[1] ?? "") ? "Bills" : "Subscriptions";
      rest = rest.replace(said[0], " ");
    }
  }
  const left = rest.replace(LITTLE, " ").replace(/[^a-z0-9ñ' -]+/gi, " ").replace(/\s+/g, " ").trim();
  if (!left) return { item, word: null, group, wallet };
  // One thing is asked about: a word beside a kind's own name narrows it in a way the lists cannot tell.
  if (item || group || left.split(" ").length > 2 || /\d/.test(left) || left.length < 3) return null;
  if (NOT_A_THING.test(left)) return null;
  if ([...reference.wallets, ...reference.savings].some((a) => new RegExp(`(?<![a-z0-9])${escaped(left)}(?![a-z0-9])`, "i").test(a))) return null;
  const kinds = reference.spendingTypes.map((k) => ({ name: k.name, remark: k.remark ?? "" }));
  const kind = kindForHint(itemHintIn(left), kinds, left) || kindForHint(weakHintIn(left), kinds, left);
  return { item: kind || null, word: left, group: null, wallet };
}
/** A bill or subscription named by a word of its own, with that word taken out by the caller. */
function billBy(rest: string, reference: ReferenceLists, taken: (word: RegExp) => void): string | null {
  const name = billNamed(rest, [...reference.bills, ...reference.subscriptions]);
  if (!name) return null;
  const own = name.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
  for (const w of own) taken(new RegExp(`(?<![a-z0-9])${escaped(w)}(?![a-z0-9])`, "i"));
  return name;
}
const NOT_A_THING = /^(?:it|its|that|this|there|them|those|these|one|ones|day|days|date|everything|anything|nothing|something|myself|you|us|now|then|here|more|less|most|least|high|low|bad|good|today|average|budget|balance|worth|money|cash|income|salary|credit|interest|limits?|plans?|bins?|cards?|debts?|loans?|savings?|month|week|year|out|up|off|by|or|vs|versus|than|between|which|who|when|where|why)\b/i;

export const NOTHING: Thing = { item: null, word: null, group: null, wallet: null };
export const isEverything = (t: Thing): boolean => t.item === null && t.word === null && t.group === null && t.wallet === null;

const PER_WORD: Readonly<Record<string, Per>> = {
  day: "day", daily: "day", araw: "day", week: "week", weekly: "week", linggo: "week", month: "month", monthly: "month", buwan: "month", year: "year", yearly: "year", annually: "year", taon: "year",
  entry: "entry", purchase: "entry", transaction: "entry", meal: "entry", time: "entry", visit: "entry", ride: "entry",
};
const PER = /\b(?:per|a|an|each|every|kada|bawat|in\s+a|in\s+an|average|typical|normal|usual)\s+(day|week|month|year|entry|purchase|transaction|meal|time|visit|ride|araw|linggo|buwan|taon)\b|\b(daily|weekly|monthly|yearly|annually)\b/i;
const AVERAGE = /\b(?:average(?:s|d)?|averaging|avg|on\s+average|the\s+mean|typical(?:ly)?|usual(?:ly)?|normal(?:ly)?|karaniwan(?:g)?)\b/i;
const EARNS = /\b(?:earn(?:s|ed|ing|ings)?|income|receiv(?:e|ed)|made|make|kumita|kita|sweldo|sahod|revenue)\b/i;
/** Asking what could be, what is allowed or for a picture: other readers' questions. */
const NOT_THIS =
  /\b(?:can|could|should|would|will|may\s+i|might|if|afford|budget(?:s|ed)?|limits?|safe|plan(?:s|ned)?|owe|owes|debts?|loans?|allocat\w*|goals?|left|remaining|charts?|graphs?|pie|bars?|trend|plot|draw|pdf|csv|export|delete|remove|edit|change|add|bin|forecast|expect\w*|pwede|kaya)\b/i;

/** The word "plan" taken off a bill's own name, so what is left can be read for a plan of the Planner. */
function withoutBillPlan(text: string, bills: readonly string[]): string {
  const name = billNamed(text, bills);
  if (!name) return text;
  const own = name.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && w !== "plan" && w !== "home");
  return own.reduce((s, w) => s.replace(new RegExp(`\\b(${escaped(w)})\\s+plans?\\b`, "i"), "$1"), text);
}

/** The question, or null. */
export function readFigureAsk(said: string, lists: FigureLists): FigureAsk | null {
  // "What was the last thing I deleted" is the bin's: it was looked for among entries that say "deleted" (24 December 2026).
  if (/\b(?:i|we|i've|was|were|got|have)\s+(?:just\s+|ever\s+|already\s+)?(?:deleted?|removed?|binned)\b/i.test(said)) return null;
  const { reference, asOf } = lists;
  const t = said.trim().replace(/\s+/g, " ");
  if (!t || t.split(" ").length > 18 || /\n|#\s*\d/.test(said)) return null;
  // "How much of my spending is wants" goes by the marks in Settings, not by the word (`wantsAsk.ts`).
  if (necessityAsked(said)) return null;
  // A figure in it is money, a record or a count; a year or a day of the month is not.
  if (/\d/.test(withoutStretch(t))) return null;
  // "The internet plan" and "my phone plan" are bills by those names, not a plan of the Planner.
  if (NOT_THIS.test(withoutBillPlan(t, [...reference.bills, ...reference.subscriptions]))) return null;
  const q = t.replace(LEAD, "").replace(/\s*[?.!]+\s*$/, "").replace(/\bwhat['\u2019]?s\b/gi, "what is").trim();

  const without = readLeftOut(q, reference);
  if (without) return readWithout(without, lists);

  const one = readOne(q, lists);
  if (one) return one;

  const when = stretchIn(q, asOf);
  const bare = withoutStretch(q);
  const of = (left: string): Thing | null => thingIn(left, reference);

  // "How many times did I buy food in july", "how often do I ride the jeep".
  const times = /\b(?:how\s+many\s+times|how\s+often|ilang\s+beses|gaano\s+ka(?:dalas|\s*dalas))\b/i.exec(bare);
  if (times) {
    const thing = of(bare.replace(times[0], " "));
    return thing && (!isEverything(thing) || /\b(?:spend|spent|spending|buy|bought|gumastos)\b/i.test(bare)) ? { kind: "times", of: thing, when, ...(!when && /often|gaano/i.test(times[0]) ? { often: true as const } : {}) } : null;
  }

  const bill = readBill(q, bare, when, reference, asOf);
  if (bill) return bill;
  const several = readSum(bare, when, reference, asOf);
  if (several) return several;

  // "What percent of my income did I spend", "how much of my salary did I save in july".
  const partOf = /\b(?:what\s+(?:percent(?:age)?|%|share|part|portion|fraction)|how\s+much|ilang\s+porsyento)\s+(?:of\s+|ng\s+)(?:my\s+|the\s+|total\s+|all\s+)*(?:income|salary|sahod|sweldo|earnings?|allowance|kita)\b/i.exec(bare);
  if (partOf) {
    const rest = bare.replace(partOf[0], " ");
    const saved = /\b(?:save|saved|keep|kept|naipon|natira)\b/i.test(rest);
    const spent = /\b(?:spend|spent|used?|went|goes|go|gastos|nagastos|napunta)\b/i.test(rest);
    const thing = of(rest.replace(/\b(?:save|saved|keep|kept|naipon|natira|used?|napunta)\b/gi, " "));
    return (saved || spent) && thing && (!saved || isEverything(thing)) ? { kind: "ofIncome", saved, of: thing, when: when ?? thisMonth(asOf), ...(when ? {} : { unsaid: true as const }) } : null;
  }

  // "What percent of my spending is transport", "how much of my spending went to food in july".
  const share =
    /\b(?:what|how\s+much|which)?\s*(?:percent(?:age)?|%|share|part|portion|fraction)\s+of\s+(?:my\s+|the\s+|all\s+|total\s+)*(?:spending|expenses?|money|gastos|it\s+all)\b|\bhow\s+much\s+of\s+(?:my\s+|the\s+)*(?:total\s+)?(?:spending|expenses?|money|gastos)\b|\bilang\s+porsyento\s+ng\s+(?:gastos|spending)\s*(?:ko)?\b/i.exec(bare) ??
    /\b(?:what|how\s+many)\s+(?:percent(?:age)?|%|share)\b/i.exec(bare);
  if (share) {
    const thing = of(bare.replace(share[0], " "));
    return thing && !isEverything(thing) ? { kind: "share", of: thing, when: when ?? thisMonth(asOf) } : null;
  }

  // "Which month did I spend the most", "my most expensive month", "what week did I spend the least on food".
  const MOST = String.raw`(?:the\s+)?(?:most|highest|biggest|largest|more|(?:most\s+)?expensive|pinakamalaki(?:ng)?|pinakamataas)`;
  const LEAST = String.raw`(?:the\s+)?(?:least|lowest|smallest|cheapest|fewest|less|pinakamaliit|pinakamababa(?:ng)?)`;
  // "My biggest food day": the words between are the thing, never "the biggest one of the month".
  const between = String.raw`(?<kept>(?:(?!(?:of|the|this|that|last|next|in|on|per|for|a|an|my|each|every|and|or|to|from)\b)[a-z]+\s+){0,2})`;
  // "Which day of the week", "what day do I usually": a habit (`habitsAsk.ts`), not one day.
  const aHabit = /\bdays?\s+of\s+(?:the|a)\s+week\b|\bweekdays?\b|\b(?:usually|usual|typically|normally|often|mostly|madalas)\b/i.test(bare);
  const peak =
    /\b(?:which|what|anong?|alin(?:g)?)\s+(?<unit>month|week|year|buwan|linggo|taon)\b/i.exec(bare) ??
    (aHabit ? null : /\b(?:which|what|anong?|alin(?:g)?)\s+(?<unit>day|araw)\b/i.exec(bare)) ??
    new RegExp(String.raw`\b(?:${MOST}|${LEAST})\s+${between}(?<unit>${aHabit ? "" : "day|"}month|week|year)\b`, "i").exec(bare) ??
    new RegExp(String.raw`\b(?<unit>${aHabit ? "" : "day|"}month|week|year)\s+(?:that\s+|when\s+|where\s+|in\s+which\s+)?(?:i|we)\s+(?:spend|spent|earned|received)\b`, "i").exec(bare) ??
    /^when\s+did\s+(?:i|we)\s+(?:spend|earn|receive)\b/i.exec(bare);
  if (peak && new RegExp(String.raw`\b(?:${MOST}|${LEAST})(?![a-z])`, "i").test(bare)) {
    const least = new RegExp(String.raw`\b${LEAST}(?![a-z])`, "i").test(bare);
    // "When did I spend the most in july": the day of it. Over a longer stretch, or none, the month.
    const unit = peak.groups?.unit ? (PER_WORD[peak.groups.unit.toLowerCase()] as "day" | "week" | "month" | "year") : when && daysBetween(when.from < "1900" ? "1900-01-01" : when.from, when.to) < 62 ? "day" : "month";
    const income = EARNS.test(bare);
    const thing = of(
      bare
        .replace(peak[0], ` ${peak.groups?.kept ?? ""} `)
        .replace(new RegExp(String.raw`\b(?:${MOST}|${LEAST})(?![a-z])`, "gi"), " ")
        .replace(new RegExp(EARNS.source, "gi"), " ")
        .replace(/\b(?:saw|by\s+far)\b/gi, " "),
    );
    // A month out of a month is no question of which.
    if (!thing || (when && daysBetween(when.from < "1900" ? "1900-01-01" : when.from, when.to) < (unit === "year" ? 366 : unit === "month" ? 32 : unit === "week" ? 8 : 1))) return null;
    return { kind: "peak", unit, least, of: thing, when, income };
  }

  // "Which kind did I spend the least on in august", "what did I spend the least on", "my smallest expense category". What the most went to is `quickAsk.ts`'s.
  const KIND = String.raw`(?:kinds?|categor(?:y|ies)|spending\s+types?|types?)`;
  const lowest = [
    String.raw`^(?:which|what)\s+(?:(?:${KIND}|things?)\s+)?(?:did|do|have|had)\s+(?:i|we)\s+(?:spend|spent)\s+(?:my\s+money\s+)?${LEAST}(?:\s+(?:money|amount))?(?:\s+on\b|\s*$)`,
    String.raw`^(?:which|what)\s+${KIND}\s+(?:is|was|has|had|cost|costs|got|gets|took)\s+(?:me\s+)?(?:my\s+)?${LEAST}(?:\s+(?:spending|spent|expenses?|money))?`,
    String.raw`\b${LEAST}\s+(?:spending\s+|expenses?\s+)?${KIND}\b`,
  ].flatMap((p) => new RegExp(p, "i").exec(bare) ?? [])[0];
  if (lowest) {
    const thing = of(bare.replace(lowest, " "));
    return thing && thing.item === null && thing.word === null && !EARNS.test(bare) ? { kind: "lowest", of: thing, when: when ?? thisMonth(asOf) } : null;
  }

  // "Why is food so high this month", "why did I spend so much on transport in july".
  const why = /^(?:why|how\s+come|bakit)\b/i.exec(bare);
  if (why && !/\b(?:than|versus|vs|or|compared?)\b/i.test(bare)) {
    const body = bare.slice(why[0].length).replace(/\b(?:so|too|that|this|very|ang|kay|ganito|ganoon)?\s*(?:higher|bigger|larger|lower|less|smaller|more|high|much|big|large|low|little|small|expensive|many|laki|malaki|mahal|taas|mataas|liit|maliit|baba|mababa)\b|\blike\s+(?:that|this)\b|\b(?:ganyan|ganoon)\b/gi, " ");
    const earns = EARNS.test(body);
    const way = /\b(?:higher|bigger|larger|more)\b/i.test(bare) ? { said: "more" as const } : /\b(?:lower|less|smaller|fewer)\b/i.test(bare) ? { said: "less" as const } : /\b(?:high|much|big|large|expensive|many|laki|malaki|mahal|taas|mataas)\b/i.test(bare) ? { said: "high" as const } : /\b(?:low|little|small|liit|maliit|baba|mababa)\b/i.test(bare) ? { said: "low" as const } : {};
    const thing = body.length < bare.length - why[0].length ? of(earns ? body.replace(new RegExp(EARNS.source, "gi"), " ") : body) : null;
    // "Why was my income low in june", "why is my salary lower": of what came in, never of spending on something called that.
    if (thing && (earns || (thing.item !== null && reference.revenueCategories.includes(thing.item))) && !/\b(?:spend|spent|spending|expenses?|gastos)\b/i.test(bare)) return { kind: "why", of: thing, when: when ?? thisMonth(asOf), income: true, ...way };
    // What a wallet holds is not this: "why is my cash so low".
    return thing && !(isEverything(thing) && !/\b(?:spend|spent|spending|expenses?|gastos)\b/i.test(bare)) ? { kind: "why", of: thing, when: when ?? thisMonth(asOf), ...way } : null;
  }

  // "Average food per month", "how much do I spend on food a week", "my average daily spending this month".
  const per = PER.exec(q);
  const averaged = AVERAGE.test(q);
  const habit = /\bhow\s+much\s+(?:do|does|am)\s+(?:i|we)\b[^?]*\b(?:spend|spending|pay|earn|make|receive)\b|\bmagkano\b[^?]*\bgastos\b|^how\s+much\s+(?:is|are|does)\b/i.test(q);
  // "How much do I usually pay for load?", with no month or week in it, is the last few times (`lastTimeAsk.ts`).
  // "How much did I spend on food per day in december": a rate over days that are named. It gave the total and no rate.
  const rated = per !== null && /^(?:day|week|month|daily|weekly|monthly|araw|linggo|buwan)$/i.test(per[1] ?? per[2] ?? "") && /\b(?:per|a|each|every|kada|bawat|daily|weekly|monthly)\b/i.test(per[0]) && /^(?:how\s+much\s+(?:did|was|were|have)|magkano)\b/i.test(q) && /\b(?:spen[dt]|spending|pay|paid|earn(?:ed)?|went|gastos|cost)\b/i.test(q) && stretchIn(q.replace(per[0], " "), asOf) !== null;
  if ((averaged && !(!per && /\busual/i.test(q))) || (habit && per) || rated) {
    const unit = per ? PER_WORD[(per[1] ?? per[2] ?? "month").toLowerCase()] ?? "month" : null;
    // "This month" is the period and "a month" the measure: only the measure's words go.
    const apart = per ? q.replace(per[0], " ") : q;
    const body = withoutStretch(apart).replace(new RegExp(AVERAGE.source, "gi"), " ");
    const income = EARNS.test(body);
    const thing = of(body.replace(new RegExp(EARNS.source, "gi"), " "));
    if (!thing) return null;
    const over = stretchIn(apart, asOf);
    if (isEverything(thing) && !income && !per && !/\b(?:spend|spent|spending|expenses?|gastos)\b/i.test(q)) return null;
    return { kind: "average", of: thing, per: unit ?? (isEverything(thing) || income ? "month" : "entry"), when: over, income };
  }
  return null;
}

/** "How much do I spend a month without bills": the same question of what is left, or the sum of it. */
function readWithout({ rest, but }: LeftOut, lists: FigureLists): FigureAsk | null {
  const { reference, asOf } = lists;
  const ask = readFigureAsk(rest, lists);
  if (ask) {
    const takes = ask.kind === "times" || ask.kind === "average" || ask.kind === "peak" || ask.kind === "lowest" || ask.kind === "why" || (ask.kind === "ofIncome" && !ask.saved);
    if (!takes || ask.of.item !== null || ask.of.word !== null || ("income" in ask && ask.income)) return null;
    return { ...ask, of: { ...ask.of, but } };
  }
  const body = withoutStretch(rest).replace(/\b(?:on\s+)?(?:everything|anything|all\s+of\s+it)\b/gi, " ");
  // Entries to look at are a list, not a sum.
  if (/\b(?:show|list|see|find|entries|entry|transactions?|compare[ds]?|vs|versus|than)\b/i.test(body)) return null;
  if (!/\b(?:spend|spent|spending|expenses?|gastos|nagastos|ginastos|gumastos)\b/i.test(body)) return null;
  const thing = thingIn(body, reference);
  return thing && thing.item === null && thing.word === null ? { kind: "rest", of: { ...thing, but }, when: stretchIn(rest, asOf) ?? thisMonth(asOf) } : null;
}

export function thisMonth(asOf: IsoDate): Stretch {
  const w = windowOf("this month", asOf);
  return { from: w.from, to: w.to, name: w.name };
}

/** "Was water paid last month", "did I pay the internet in june", "how much is my internet". */
function readBill(q: string, bare: string, when: Stretch | null, reference: ReferenceLists, asOf: IsoDate): FigureAsk | null {
  const names = [...reference.bills, ...reference.subscriptions];
  const name = billNamed(q, names);
  if (!name) return null;
  // "What is my water bill this month", "how much is Netflix and Water in total": what they cost, as of now.
  const nowish = when !== null && ((when.from === `${asOf.slice(0, 7)}-01` && /\bthis\s+month\b/i.test(q)) || (when.from <= "0001-01-01" && /\bin\s+(?:all|total)\b/i.test(q))) && !/\b(?:spen[dt]|paid|did|was|were)\b/i.test(q);
  const only = (body: string): boolean => thingIn(body.replace(/\b(?:bills?|subscriptions?|payment|plan|usually|normally|now|lately|current(?:ly)?|cost|price)\b/gi, " "), reference)?.item === name;
  if (/^(?:was|is|were|has|did|have)\b[^?]*\b(?:paid|pay|settled)\b|^(?:nabayaran|bayad)\b/i.test(q)) {
    // This month's is the Budget screen's list, answered from it (`billsAsk.ts`).
    if (!when || (when.from === `${asOf.slice(0, 7)}-01` && readBillsAsk(q, names))) return null;
    return only(bare.replace(/\b(?:was|is|were|has|been|settled|nabayaran|bayad|already)\b/gi, " ")) ? { kind: "paid", name, when } : null;
  }
  if (/^(?:how\s+much\s+(?:is|are|does|was|do\s+(?:i|we)\s+(?:usually\s+)?pay)|what\s+(?:is|does)|magkano)\b/i.test(q) && (!when || nowish) && !AVERAGE.test(q.replace(/\busual(?:ly)?|normal(?:ly)?\b/gi, "")) && !PER.test(q)) {
    const named = (n: string): RegExp => new RegExp(`(?<![a-z0-9])${n.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z0-9])`, "ig");
    const also = names.filter((n) => n !== name && named(n).test(q));
    if (also.length > 0) {
      const left = [name, ...also].reduce((l, n) => l.replace(named(n), " "), q).replace(/\b(?:how|much|what|is|are|does|do|was|i|we|usually|pay|for|my|the|bills?|subscriptions?|subs?|and|both|together|combined|altogether|in|all|total|cost|a|per|each|every|month|monthly|come|to|magkano|ang|sum|of)\b|[^a-z0-9]+/gi, " ").trim();
      const said = [name, ...also].sort((a, b) => q.search(named(a)) - q.search(named(b)));
      return left ? null : { kind: "cost", name: said[0]!, also: said.slice(1) };
    }
    return only(bare.replace(/\b(?:how\s+much|what)\b/gi, " ")) ? { kind: "cost", name } : null;
  }
  return null;
}

/** "How much did I spend on food and transport in july": kinds added together, never one of them alone. */
function readSum(bare: string, when: Stretch | null, reference: ReferenceLists, asOf: IsoDate): FigureAsk | null {
  if (!/\b(?:how\s+much|magkano|total)\b/i.test(bare) || !/\b(?:spend|spent|spending|pay|paid|expenses?|gastos|cost)\b/i.test(bare)) return null;
  if (!/,|\band\b|&|\+|\bplus\b|\bat\b/i.test(bare) || /\b(?:or|vs\.?|versus|than|compared?)\b/i.test(bare)) return null;
  const items: string[] = [];
  let rest = bare;
  for (;;) {
    const name = [...namesOf(reference)].filter((n) => !items.includes(n)).sort((a, b) => b.length - a.length).find((n) => new RegExp(`(?<![a-z0-9])${escaped(n)}(?:s|es)?(?![a-z0-9])`, "i").test(rest)) ?? billNamed(rest, [...reference.bills, ...reference.subscriptions].filter((n) => !items.includes(n)));
    if (!name) break;
    items.push(name);
    const whole = new RegExp(`(?<![a-z0-9])${escaped(name)}(?:s|es)?(?![a-z0-9])`, "i");
    if (whole.test(rest)) rest = rest.replace(whole, " ");
    else for (const w of name.toLowerCase().split(/[^a-z0-9]+/).filter((x) => x.length >= 4)) rest = rest.replace(new RegExp(`(?<![a-z0-9])${escaped(w)}(?![a-z0-9])`, "i"), " ");
  }
  if (items.length < 2) return null;
  const left = thingIn(rest.replace(/\b(?:and|plus|both|together|combined|altogether|at|bills?)\b|[&+]/gi, " "), reference);
  if (!left || left.item || left.word || left.group) return null;
  // In the order they were said.
  const at = (n: string): number => bare.toLowerCase().search(new RegExp(escaped(n.toLowerCase().split(/\s+/).find((w) => bare.toLowerCase().includes(w)) ?? n), "i"));
  return { kind: "sum", items: items.sort((a, b) => at(a) - at(b)), wallet: left.wallet, when: when ?? thisMonth(asOf) };
}

/** "How much was my last food", "when was my first salary", "where did I pay the biggest one from": one entry, and what is asked of it. */
function readOne(q: string, { reference, asOf }: FigureLists): FigureAsk | null {
  const m =
    /^(how\s+much\s+(?:was|is|were|did\s+i\s+(?:pay|spend)(?:\s+(?:for|on))?)|what\s+(?:was|is)|when\s+(?:was|is|did\s+i\s+(?:pay|buy|get|receive|have))|(?:where|what|which\s+(?:wallet|account))\s+did\s+i\s+(?:pay|buy|get|use)(?:\s+for)?|magkano(?:\s+(?:ang|yung))?|kailan(?:\s+(?:ang|yung))?)\s+(?:for\s+|on\s+)?(?:my\s+|the\s+|our\s+|ang\s+|yung\s+|aking\s+)*(last|latest|most\s+recent|newest|huling?|first|oldest|earliest|biggest|largest|highest|(?:most\s+)?expensive|cheapest|smallest|lowest)\s+(.+?)(?:\s+(?:entry|transaction|record))?(?:\s+(?:from|with))?$/i.exec(q);
  if (!m?.[2] || !m[3]) return null;
  // "How much was my last month's food": a period, never the last one.
  if (/^last$/i.test(m[2]) && /^(?:few\s+|couple\s+|\d+\s+)?(?:days?|weeks?|months?|years?|night|weekend|time)\b/i.test(m[3])) return null;
  const order: ListAsk["order"] = /^(?:last|latest|most\s+recent|newest|huling?)$/i.test(m[2]) ? "newest" : /^(?:first|oldest|earliest)$/i.test(m[2]) ? "oldest" : /^(?:cheapest|smallest|lowest)$/i.test(m[2]) ? "smallest" : "largest";
  // "My last water payment", "my last bus ride": the payment or the ride is the entry itself.
  const rest = m[3].replace(/\s+(?:payment|purchase|ride|trip|load|order)s?(?=$|\s+(?:in|on|last|this|from)\b)/i, "").trim();
  const rank = { newest: "latest", oldest: "first", smallest: "cheapest", largest: "1 biggest" }[order];
  const pick = readListAsk(`show my ${rank} ${rest} entry`, reference, asOf);
  if (pick && pick.how === "list" && (pick.count ?? 1) === 1) {
    const { item, type, category, wallet } = pick.set;
    // "What's my biggest expense" is where the money went, answered by kind (`quickAsk.ts`).
    if (!item && !category && !wallet && type === "Spending" && (order === "largest" || order === "smallest")) return null;
    if (item || type || category || wallet) return { kind: "one", pick: { ...pick, count: 1 }, of: NOTHING, order, when: null, said: q };
  }
  const of = thingIn(withoutStretch(rest), reference);
  // "The last thing I bought": any spending at all. The biggest thing is `asksDearest`'s.
  if (of && isEverything(of) && (order === "newest" || order === "oldest") && /\b(?:thing|bought|paid\s+for|spent)\b/i.test(rest)) return { kind: "one", pick: null, of, order, when: stretchIn(rest, asOf), said: q };
  return of && !isEverything(of) ? { kind: "one", pick: null, of, order, when: stretchIn(rest, asOf), said: q } : null;
}

export interface FigureAnswer {
  readonly words: string;
  /** What to draw beside it, as a chart would be asked for, and what its bars stand for. */
  readonly draw?: { readonly asked: string; readonly by: "item" | "day" | "week" | "month" | "year" } | undefined;
}

type Row = Transaction & { readonly deletedAt?: string };

/** What a thing came to over some days, as every answer here adds it up. */
export function amountOver(of: Thing, transactions: readonly Transaction[], from: IsoDate, to: IsoDate, income = false): Centavos {
  return sum(rowsOf(of, spreadCovered(transactions.filter((t) => !(t as Row).deletedAt)), from, to, income));
}

/** The rows a thing covers over some days, and what each comes to. */
function rowsOf(of: Thing, rows: readonly Transaction[], from: IsoDate, to: IsoDate, income = false): { readonly t: Transaction; readonly value: Centavos }[] {
  const word = of.word ? new RegExp(`\\b${escaped(of.word.replace(/(?:es|s)$/, (s) => (of.word!.length > 4 ? "" : s)))}`, "i") : null;
  return rows.flatMap((t) => {
    if ((t as Row).deletedAt || t.date < from || t.date > to) return [];
    const value = income ? incomeOf(t) : costOf(t);
    if (value <= 0) return [];
    if (of.item !== null && t.item.trim().toLowerCase() !== of.item.trim().toLowerCase()) return [];
    if (of.group && t.category !== of.group) return [];
    if (of.wallet && (income ? t.toWallet : t.fromWallet) !== of.wallet) return [];
    if (word && !word.test(`${t.description} ${t.notes}`)) return [];
    if (of.but && isLeftOut(t, of.but)) return [];
    return [{ t, value }];
  });
}

/** "July 3, 2026, July 5, 2026 and July 9, 2026": a day holds a comma of its own. */
const inARow = (names: readonly string[]): string => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);
const sum = (list: readonly { readonly value: Centavos }[]): Centavos => list.reduce((s, x) => s + x.value, 0);
/** One entry over several days is one entry. */
const entriesIn = (list: readonly { readonly t: Transaction }[]): number => new Set(list.map((x) => x.t.coveredBy ?? x.t.id)).size;
const many = (n: number, one: string, more = `${one}s`): string => `${n.toLocaleString("en-US")} ${n === 1 ? one : more}`;
const monthName = (ym: string): string => `${MONTH_NAMES[Number(ym.slice(5, 7)) - 1] ?? ""} ${ym.slice(0, 4)}`;
const shiftMonth = (ym: string, by: number): string => {
  const at = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + by, 1));
  return at.toISOString().slice(0, 7);
};
const endOf = (ym: string): IsoDate => lastOfMonth(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)));

/** "Food", "the bills", "\"jeep\"", "spending from Cash": what is counted, in words. */
export function thingWords(of: Thing, bare = "spending"): string {
  const what = of.word ? `"${of.word}"` : of.item ?? (of.group ? of.group.toLowerCase() : bare);
  return `${what}${of.wallet ? ` from ${of.wallet}` : ""}${butSaid(of)}`;
}
/** " without bills", or nothing. */
const butSaid = (of: Thing): string => (of.but && of.but.length > 0 ? ` without ${leftOutWords(of.but)}` : "");

/** "No Food entry", "No entry that says \"jeep\"": said when there is none. */
const noEntry = (of: Thing, income = false): string => `No ${of.word ? `entry that says "${of.word}"` : `${of.item ?? (of.group === "Bills" ? "bill" : of.group ? "subscription" : income ? "income" : "spending")} entry`}${of.wallet ? ` ${income ? "into" : "from"} ${of.wallet}` : ""}`;
const cap = (w: string): string => w.charAt(0).toUpperCase() + w.slice(1);

export const inWhen = (w: Stretch): string =>
  /^since\b/i.test(w.name) || /^(?:today|yesterday)$/i.test(w.name)
    ? w.name
    : /^(?:the last|the past)\b/i.test(w.name)
      ? `in ${w.name}`
      : /^(?:this|last) (?:week|month|year)/i.test(w.name)
        ? w.name
        : w.from === w.to
          ? `on ${formatMedium(w.from)}`
          : / to /.test(w.name)
            ? `from ${w.name}`
            : `in ${w.name}`;
export const isWholeMonth = (w: Stretch): boolean => w.from.slice(0, 7) === w.to.slice(0, 7) && w.from.endsWith("-01") && w.to === endOf(w.from.slice(0, 7));

/** The answer in words, over the ledger's own rows: an entry over several days is spread over them here (`covers.ts`). */
export function figureAnswer(ask: FigureAsk, transactions: readonly Transaction[], asOf: IsoDate): FigureAnswer {
  const saved = transactions.filter((t) => !(t as Row).deletedAt);
  const live = spreadCovered(saved).filter((t) => t.date <= asOf);
  const first = live.reduce<IsoDate | null>((d, t) => (d === null || t.date < d ? t.date : d), null);
  if (!first) return { words: "There are no entries yet, so there is nothing to work this out from." };
  switch (ask.kind) {
    case "times":
      return timesAnswer(ask, live, saved, first, asOf);
    case "average":
      return averageAnswer(ask, live, first, asOf);
    case "share":
      return shareAnswer(ask, live, asOf);
    case "ofIncome":
      return ofIncomeAnswer(ask, live, asOf);
    case "peak":
      return peakAnswer(ask, live, first, asOf);
    case "lowest":
      return lowestAnswer(ask, live, asOf);
    case "why":
      return whyAnswer(ask, live, saved, first, asOf);
    case "rest":
      return restAnswer(ask, live, first, asOf);
    case "sum":
      return sumAnswer(ask, live, asOf);
    case "cost":
      return costAnswer(ask, saved, asOf);
    case "paid":
      return paidAnswer(ask, saved, asOf);
    case "one":
      return oneAnswer(ask, saved, asOf);
  }
}

function timesAnswer(ask: Extract<FigureAsk, { kind: "times" }>, live: readonly Transaction[], saved: readonly Transaction[], first: IsoDate, asOf: IsoDate): FigureAnswer {
  const w = ask.when ?? { from: `${asOf.slice(0, 7)}-01`, to: asOf, name: monthName(asOf.slice(0, 7)) };
  const to = w.to > asOf ? asOf : w.to;
  const list = rowsOf(ask.of, live, w.from, to);
  const n = entriesIn(list);
  const ever = rowsOf(ask.of, live, first, asOf);
  const all = entriesIn(ever);
  if (all === 0) return { words: `**Not once.** ${noEntry(ask.of)} is on record since your first entry on ${formatMedium(first)}.` };
  const every = isEverything(ask.of);
  const out: string[] = [];
  if (ask.often && !every) {
    // The days between, over the last three months: how often it is now, and not how many in a month a day old.
    const start = addDays(asOf, -89) > first ? addDays(asOf, -89) : first;
    const lately = rowsOf(ask.of, live, start, asOf);
    const k = new Set(lately.map((x) => x.t.date)).size;
    const long = daysBetween(start, asOf) + 1;
    const last = ever.map((x) => x.t).sort((p, q) => q.date.localeCompare(p.date))[0];
    const gone = last ? daysBetween(last.date, asOf) : 0;
    const gap = Math.round(long / Math.max(1, k));
    out.push(
      k === 0
        ? `**Not lately: not once in the last ${long} days.**`
        : k === 1
          ? `**Once in the last ${long} days**, ${formatMoney(sum(lately))}.`
          : `**About ${gap <= 1 ? "every day" : `once every ${gap} days`} lately**: on ${many(k, "day")} of the last ${long}, ${formatMoney(sum(lately))} in all, ${formatMoney(Math.round(sum(lately) / Math.max(1, entriesIn(lately))))} each on average.`,
    );
    if (last) out.push(`The last was ${gone === 0 ? "today" : gone === 1 ? "yesterday" : `${gone} days ago`}, on ${formatMedium(last.date)}${k > 1 && gone > gap * 1.5 ? ", longer than usual" : ""}.`);
    const since = Math.round(Math.max(1, daysBetween(first, asOf) + 1) / all);
    out.push(`Since your first entry on ${formatMedium(first)}: ${many(all, "time")}, about ${since <= 1 ? "once a day" : `one every ${since} days`}.`);
    return { words: out.join(" ") };
  }
  if (n === 0) out.push(`**Not once ${inWhen(w)}.** ${noEntry(ask.of)} is dated then.`);
  else {
    const days = new Set(list.map((x) => x.t.date)).size;
    out.push(`**${every ? `${many(n, "spending entry", "spending entries")}${butSaid(ask.of)}` : many(n, "time")} ${inWhen(w)}**${every ? "" : ` for ${thingWords(ask.of)}`}, ${formatMoney(sum(list))} in all${n > 1 ? `, ${formatMoney(Math.round(sum(list) / n))} each on average` : ""}.${days < n && days > 1 ? ` That is over ${many(days, "different day")}.` : ""}`);
  }
  // One paid on another day and shared over these ones is in the figure and not in a list of what is dated here: said, or the two disagree.
  const shared = [...new Map(list.filter((x) => x.t.coveredBy).map((x) => [x.t.coveredBy!, x])).keys()].map((id) => saved.find((t) => t.id === id)).filter((t): t is Transaction => t !== undefined && (t.date < w.from || t.date > to));
  if (shared[0]) {
    const part = sum(list.filter((x) => x.t.coveredBy === shared[0]!.id));
    out.push(
      shared.length === 1
        ? `${formatMoney(part)} of it is the part of #${String(shared[0].recordNumber).padStart(4, "0")}, paid on ${formatMedium(shared[0].date)} for several days, that falls in these ones.`
        : `${many(shared.length, "entry", "entries")} of them were paid on another day and shared over several.`,
    );
  }
  if (isWholeMonth(w) || (ask.when === null && w.to === asOf)) {
    const prev = shiftMonth(w.from.slice(0, 7), -1);
    if (endOf(prev) >= first) {
      const before = entriesIn(rowsOf(ask.of, live, `${prev}-01`, endOf(prev)));
      out.push(`${monthName(prev)}: ${before === 0 ? "none" : every ? before.toLocaleString("en-US") : many(before, "time")}.`);
    }
  }
  if (!/^since\b/.test(w.name) && all > n) {
    const gap = Math.round(Math.max(1, daysBetween(first, asOf) + 1) / all);
    out.push(`Since your first entry on ${formatMedium(first)}: ${every ? many(all, "entry", "entries") : many(all, "time")}, about ${gap <= 1 ? (every ? `${Math.max(1, Math.round(all / Math.max(1, daysBetween(first, asOf) + 1)))} a day` : "once a day") : `one every ${gap} days`}.`);
  }
  if (n === 0) {
    const last = ever.map((x) => x.t).sort((p, q) => q.date.localeCompare(p.date))[0];
    if (last) out.push(`The last one was on ${formatMedium(last.date)}.`);
  }
  return { words: out.join(" ") };
}

function sumAnswer(ask: Extract<FigureAsk, { kind: "sum" }>, live: readonly Transaction[], asOf: IsoDate): FigureAnswer {
  const w = ask.when;
  const to = w.to > asOf ? asOf : w.to;
  const each = ask.items.map((item) => {
    const list = rowsOf({ ...NOTHING, item, wallet: ask.wallet }, live, w.from, to);
    return { item, value: sum(list), n: entriesIn(list) };
  });
  const names = ask.items.length === 2 ? ask.items.join(" and ") : `${ask.items.slice(0, -1).join(", ")} and ${ask.items[ask.items.length - 1]}`;
  const all = each.reduce((s, x) => s + x.value, 0);
  const from = ask.wallet ? ` from ${ask.wallet}` : "";
  if (all === 0) return { words: `Nothing was spent on ${names}${from} ${inWhen(w)}.` };
  return {
    words: `**${formatMoney(all)} on ${names}${from} ${inWhen(w)}**: ${each.map((x) => `${x.item} ${x.value === 0 ? "none" : `${formatMoney(x.value)} over ${many(x.n, "entry", "entries")}`}`).join(", ")}.`,
    ...(ask.wallet || each.filter((x) => x.value > 0).length < 2 ? {} : { draw: { asked: `${names} ${/^since/.test(w.name) ? "all time" : w.name}`, by: "item" as const } }),
  };
}

/** What was spent with some kinds left out, what those came to, and the month before counted the same way. */
function restAnswer(ask: Extract<FigureAsk, { kind: "rest" }>, live: readonly Transaction[], first: IsoDate, asOf: IsoDate): FigureAnswer {
  const w = ask.when;
  const to = w.to > asOf ? asOf : w.to;
  const but = ask.of.but ?? [];
  const list = rowsOf(ask.of, live, w.from, to);
  const value = sum(list);
  const all = sum(rowsOf({ ...ask.of, but: undefined }, live, w.from, to));
  const names = leftOutWords(but);
  const what = `${ask.of.group ? ` on ${ask.of.group.toLowerCase()}` : ""}${ask.of.wallet ? ` from ${ask.of.wallet}` : ""}`;
  if (all === 0) return { words: `Nothing was spent${what} ${inWhen(w)}.` };
  const out = [
    `**${formatMoney(value)}${what} ${inWhen(w)}, without ${names}**, over ${many(entriesIn(list), "entry", "entries")}.`,
    all > value ? `${cap(names)} ${manyLeftOut(but) ? "were" : "was"} ${formatMoney(all - value)} of the ${formatMoney(all)} in all.` : `Nothing went to ${names} then, so that is all of it.`,
  ];
  if (w.from.endsWith("-01") && w.from.slice(0, 7) === w.to.slice(0, 7)) {
    const prev = shiftMonth(w.from.slice(0, 7), -1);
    const running = to < endOf(w.from.slice(0, 7));
    const last = endOf(prev);
    const until = running && to.slice(8) < last.slice(8) ? `${prev}-${to.slice(8)}` : last;
    if (`${prev}-01` >= `${first.slice(0, 7)}-01`) out.push(`${until < last ? `The same days of ${monthName(prev)}` : monthName(prev)} came to ${formatMoney(sum(rowsOf(ask.of, live, `${prev}-01`, until)))} counted the same way.`);
  }
  return { words: out.join(" "), ...(value > 0 && !ask.of.wallet && !ask.of.group ? { draw: { asked: `my spending without ${names} ${/^since/.test(w.name) ? "all time" : w.name}`, by: "item" as const } } : {}) };
}

/** What a bill costs, going by its own entries: the last one, the ones before it, and whether it moves. */
function costAnswer(ask: Extract<FigureAsk, { kind: "cost" }>, saved: readonly Transaction[], asOf: IsoDate): FigureAnswer {
  if (ask.also?.length) {
    const each = [ask.name, ...ask.also].map((name) => ({ name, last: rowsOf({ ...NOTHING, item: name }, saved, "0001-01-01", asOf).map((x) => x.t).sort((a, b) => b.date.localeCompare(a.date) || b.recordNumber - a.recordNumber)[0] }));
    const known = each.filter((e) => e.last);
    if (known.length === 0) return { words: `No entry is on record for ${each.map((e) => e.name).join(" or ")}, so what they cost is not known yet.` };
    return {
      words: [
        `**${known.map((e) => e.name).join(" and ")} last cost ${formatMoney(known.reduce((n, e) => n + e.last!.total, 0))}${known.length > 1 ? " together" : ""}.**`,
        ...known.map((e) => `- ${e.name}: ${formatMoney(e.last!.total)}, on ${formatMedium(e.last!.date)}`),
        ...each.filter((e) => !e.last).map((e) => `- ${e.name}: no entry yet`),
      ].join("\n"),
    };
  }
  const rows = rowsOf({ ...NOTHING, item: ask.name }, saved, "0001-01-01", asOf).map((x) => x.t).sort((a, b) => b.date.localeCompare(a.date) || b.recordNumber - a.recordNumber);
  const last = rows[0];
  if (!last) return { words: `No ${ask.name} entry is on record, so what it costs is not known yet. The first one you add will say.` };
  const before = rows.slice(1, 4);
  const recent = rows.slice(0, 12).map((t) => t.total);
  const [low, high] = [Math.min(...recent), Math.max(...recent)];
  const out = [`**${ask.name} last cost ${formatMoney(last.total)}**, on ${formatMedium(last.date)}.`];
  if (before.length > 0) {
    out.push(low === high ? `It was the same the ${rows.length > 12 ? "last 12 times" : rows.length === 2 ? "time before" : `${rows.length - 1} times before`}.` : `Before that: ${before.map((t) => `${formatMoney(t.total)} on ${formatMedium(t.date)}`).join("; ")}. ${rows.length > 12 ? "The last 12 run" : "They run"} from ${formatMoney(low)} to ${formatMoney(high)}, ${formatMoney(Math.round(recent.reduce((s, v) => s + v, 0) / recent.length))} on average.`);
  }
  out.push(last.date.slice(0, 7) === asOf.slice(0, 7) ? `That is ${MONTH_NAMES[getMonth(asOf) - 1]}'s.` : `None is entered for ${MONTH_NAMES[getMonth(asOf) - 1]} yet.`);
  return { words: out.join(" ") };
}

function paidAnswer(ask: Extract<FigureAsk, { kind: "paid" }>, saved: readonly Transaction[], asOf: IsoDate): FigureAnswer {
  const all = rowsOf({ ...NOTHING, item: ask.name }, saved, "0001-01-01", asOf).map((x) => x.t).sort((a, b) => b.date.localeCompare(a.date) || b.recordNumber - a.recordNumber);
  const rows = all.filter((t) => t.date >= ask.when.from && t.date <= ask.when.to);
  if (rows.length > 0) return { words: `**Yes, ${ask.name} was paid ${inWhen(ask.when)}**: ${rows.length === 1 ? "" : `${many(rows.length, "entry", "entries")}, ${formatMoney(rows.reduce((s, t) => s + t.total, 0))} in all.`}\n${rows.slice(0, 6).map(entryLine).join("\n")}` };
  const before = all.find((t) => t.date < ask.when.from);
  const after = [...all].reverse().find((t) => t.date > ask.when.to);
  return {
    words: `**No ${ask.name} payment is entered ${inWhen(ask.when)}.** ${before ? `The one before was on ${formatMedium(before.date)}, ${formatMoney(before.total)}` : "None is entered before it"}${after ? `${before ? ", and" : ";"} the next on ${formatMedium(after.date)}, ${formatMoney(after.total)}` : ""}. If it was paid and not entered, tell me the amount and the day and I will add it.`,
  };
}

/** The whole months, weeks or years inside a stretch that are over, so a running one never pulls an average down. */
function whole(per: "week" | "month" | "year", from: IsoDate, to: IsoDate): { readonly from: IsoDate; readonly to: IsoDate; readonly name: string }[] {
  const out: { from: IsoDate; to: IsoDate; name: string }[] = [];
  if (per === "week") {
    const at = new Date(`${from}T00:00:00Z`).getUTCDay();
    for (let monday = addDays(from, (8 - at) % 7); addDays(monday, 6) <= to; monday = addDays(monday, 7)) out.push({ from: monday, to: addDays(monday, 6), name: `the week of ${formatMedium(monday)}` });
    return out;
  }
  if (per === "month") {
    for (let ym = from.slice(8) === "01" ? from.slice(0, 7) : shiftMonth(from.slice(0, 7), 1); endOf(ym) <= to; ym = shiftMonth(ym, 1)) out.push({ from: `${ym}-01`, to: endOf(ym), name: monthName(ym) });
    return out;
  }
  for (let y = getYear(from) + (from.endsWith("-01-01") ? 0 : 1); `${y}-12-31` <= to; y += 1) out.push({ from: `${y}-01-01`, to: `${y}-12-31`, name: String(y) });
  return out;
}

/** The full months an average month is taken over when no days are named, and every row in them: what `usualMonth.ts` lays out by kind. */
export function usualMonthRows(transactions: readonly Transaction[], asOf: IsoDate): { readonly months: number; readonly span: string; readonly rows: readonly { readonly t: Transaction; readonly value: Centavos }[] } | null {
  const live = spreadCovered(transactions.filter((t) => !(t as Row).deletedAt));
  const first = live.reduce((a, t) => (t.date < a ? t.date : a), asOf);
  const start = `${shiftMonth(asOf.slice(0, 7), -6)}-01`;
  const units = whole("month", start < first ? first : start, asOf);
  const last = units[units.length - 1];
  if (!units[0] || !last) return null;
  const span = units.length === 1 ? last.name : `${units[0].name.replace(/ \d{4}$/, (y) => (last.name.endsWith(y) ? "" : y))} to ${last.name}`;
  return { months: units.length, span, rows: rowsOf(NOTHING, live, units[0].from, last.to) };
}

function averageAnswer(ask: Extract<FigureAsk, { kind: "average" }>, live: readonly Transaction[], first: IsoDate, asOf: IsoDate): FigureAnswer {
  const what = ask.income ? (ask.of.item ?? "money that came in") : thingWords(ask.of);
  const verb = ask.of.item || ask.of.word ? `${cap(what)} comes to` : ask.of.group ? `${cap(what)} come to` : ask.income ? "You receive" : `${ask.of.but ? `Without ${leftOutWords(ask.of.but)}, you spend` : "You spend"}${ask.of.wallet ? ` from ${ask.of.wallet}` : ""}`;
  // The month the records begin counts from its first day: nothing says it was a part of one.
  const start = `${first.slice(0, 7)}-01`;
  const asked = ask.when ? { from: ask.when.from < start ? start : ask.when.from, to: ask.when.to > asOf ? asOf : ask.when.to } : null;

  if (ask.per === "entry") {
    const w = asked ?? { from: start, to: asOf };
    const list = rowsOf(ask.of, live, w.from, w.to, ask.income);
    const n = entriesIn(list);
    if (n === 0) return { words: `${noEntry(ask.of, ask.income)} is on record${ask.when ? ` ${inWhen(ask.when)}` : ""}, so there is no average to give.` };
    const each = new Map<string, Centavos>();
    for (const x of list) each.set(x.t.coveredBy ?? x.t.id, (each.get(x.t.coveredBy ?? x.t.id) ?? 0) + x.value);
    const sorted = [...each.values()].sort((a, b) => a - b);
    // By month too, over the months that are over: the figure "a month" gives, never a second one beside it.
    const months = whole("month", w.from < start ? start : w.from, w.to);
    const monthly = months.length > 1 ? Math.round(sum(rowsOf(ask.of, live, months[0]!.from, months[months.length - 1]!.to, ask.income)) / months.length) : 0;
    return {
      words: `**${formatMoney(Math.round(sum(list) / n))} each time on average**, for ${what}${ask.when ? ` ${inWhen(ask.when)}` : ""}: ${formatMoney(sum(list))} over ${many(n, "entry", "entries")}${n > 1 ? `, from ${formatMoney(sorted[0] ?? 0)} to ${formatMoney(sorted[sorted.length - 1] ?? 0)}` : ""}.${monthly > 0 ? ` By month: ${formatMoney(monthly)} on average, over ${many(months.length, "full month")}.` : ""}`,
    };
  }

  if (ask.per === "day") {
    const w = asked ?? { from: `${asOf.slice(0, 7)}-01`, to: asOf };
    const name = ask.when ? inWhen(ask.when) : `so far in ${monthName(asOf.slice(0, 7))}`;
    const list = rowsOf(ask.of, live, w.from, w.to, ask.income);
    const days = Math.max(1, daysBetween(w.from, w.to) + 1);
    const out = [`**${verb} ${formatMoney(Math.round(sum(list) / days))} a day ${name}**: ${formatMoney(sum(list))} over ${many(days, "day")}.`];
    if (w.from.endsWith("-01") && w.from.slice(0, 7) === w.to.slice(0, 7)) {
      const prev = shiftMonth(w.from.slice(0, 7), -1);
      if (`${prev}-01` >= start) {
        const before = sum(rowsOf(ask.of, live, `${prev}-01`, endOf(prev), ask.income));
        out.push(`${monthName(prev)} was ${formatMoney(Math.round(before / Number(endOf(prev).slice(8))))} a day.`);
      }
    }
    return { words: out.join(" ") };
  }

  const per = ask.per;
  const range = asked ?? { from: per === "week" ? addDays(asOf, -62) : per === "month" ? `${shiftMonth(asOf.slice(0, 7), -6)}-01` : start, to: asOf };
  const from = range.from < start ? start : range.from;
  const units = whole(per, from, range.to);
  if (units.length === 0) {
    const list = rowsOf(ask.of, live, from, range.to, ask.income);
    const days = Math.max(1, daysBetween(from, range.to) + 1);
    return { words: `No full ${per} is on record ${ask.when ? inWhen(ask.when) : "yet"}, so there is no average for one. So far: ${formatMoney(sum(list))} over ${many(days, "day")}, ${formatMoney(Math.round(sum(list) / days))} a day.` };
  }
  const totals = units.map((u) => ({ ...u, value: sum(rowsOf(ask.of, live, u.from, u.to, ask.income)) }));
  const avg = Math.round(sum(totals) / units.length);
  const sorted = [...totals].sort((a, b) => b.value - a.value);
  const high = sorted[0]!;
  const low = sorted[sorted.length - 1]!;
  const span = units.length === 1 ? units[0]!.name : per === "week" ? (ask.when ? `${units.length} full weeks` : `the last ${units.length} full weeks`) : `${units[0]!.name.replace(/ \d{4}$/, (y) => (units[0]!.name.endsWith(units[units.length - 1]!.name.slice(-4)) ? "" : y))} to ${units[units.length - 1]!.name}`;
  const out = [`**${verb} ${formatMoney(avg)} a ${per} on average**, over ${span}${units.length > 1 && per !== "week" ? ` (${many(units.length, `full ${per}`)})` : ""}.`];
  const none = totals.filter((u) => u.value === 0).length;
  if (units.length > 1) out.push(high.value === low.value ? `Each was ${formatMoney(high.value)}.` : `The highest was ${high.name}, ${formatMoney(high.value)}; ${none > 1 ? `${none} of them had none` : `the lowest ${low.name}, ${low.value === 0 ? "none" : formatMoney(low.value)}`}.`);
  const running = addDays(units[units.length - 1]!.to, 1);
  if (running <= range.to && per !== "year") {
    const now = sum(rowsOf(ask.of, live, running, range.to, ask.income));
    out.push(`This ${per} so far: ${now === 0 ? "none" : formatMoney(now)}.`);
  }
  const drawn = !ask.of.word && !ask.of.wallet && !ask.of.group && !ask.income && units.length > 1;
  return { words: out.join(" "), ...(drawn ? { draw: { asked: `${ask.of.item ?? ""} spending${butSaid(ask.of)} by ${per}${ask.when && !/^since/.test(ask.when.name) ? ` ${ask.when.name}` : ""}`.trim(), by: per } } : {}) };
}

function shareAnswer(ask: Extract<FigureAsk, { kind: "share" }>, live: readonly Transaction[], asOf: IsoDate): FigureAnswer {
  const w = ask.when;
  const to = w.to > asOf ? asOf : w.to;
  const everything = rowsOf(NOTHING, live, w.from, to);
  const all = sum(everything);
  const list = rowsOf(ask.of, live, w.from, to);
  const part = sum(list);
  const what = thingWords(ask.of);
  const Label = cap(what);
  if (all === 0) {
    // A year or a month just begun has nothing in it yet: the one before answers what was meant.
    const [y, m] = [Number(w.from.slice(0, 4)), Number(w.from.slice(5, 7))];
    const wholeYear = w.from === `${y}-01-01` && /\b(?:20\d{2}|year)\b/i.test(w.name) && !/[a-z]{3,}\s+20\d{2}/i.test(w.name.replace(/so\s+far|this\s+year/gi, ""));
    const was: Stretch | null = to !== asOf || !w.from.endsWith("-01") ? null : wholeYear ? { from: `${y - 1}-01-01`, to: `${y - 1}-12-31`, name: String(y - 1) } : w.from.slice(0, 7) === asOf.slice(0, 7) ? { from: m === 1 ? `${y - 1}-12-01` : `${y}-${String(m - 1).padStart(2, "0")}-01`, to: addDays(w.from, -1), name: `${MONTH_NAMES[(m + 10) % 12]!} ${m === 1 ? y - 1 : y}` } : null;
    const before = was && rowsOf(NOTHING, live, was.from, was.to).length > 0 ? shareAnswer({ ...ask, when: was }, live, asOf) : null;
    return { words: `Nothing was spent ${inWhen(w)}${before ? " yet" : ", so there is no share to give"}.${before ? ` The one before: ${before.words}` : ""}` };
  }
  if (part === 0) return { words: `**None of it.** ${noEntry(ask.of)} is on record ${inWhen(w)}, out of ${formatMoney(all)} spent.` };
  const pct = (v: Centavos): string => {
    const x = (v * 100) / all;
    return x > 0 && x < 1 ? "under 1%" : x > 99 && x < 100 ? "over 99%" : `${Math.round(x)}%`;
  };
  const out = [`**${Label} ${ask.of.group ? "are" : "is"} ${pct(part)} of your spending ${inWhen(w)}**: ${formatMoney(part)} of ${formatMoney(all)}, over ${many(entriesIn(list), "entry", "entries")}.`];
  if (ask.of.item && !ask.of.word && !ask.of.wallet) {
    const by = new Map<string, Centavos>();
    for (const x of everything) by.set(x.t.item.trim() || x.t.category, (by.get(x.t.item.trim() || x.t.category) ?? 0) + x.value);
    const ranked = [...by].sort((a, b) => b[1] - a[1]);
    const at = ranked.findIndex(([k]) => k.toLowerCase() === ask.of.item!.trim().toLowerCase());
    if (at === 0) out.push(ranked[1] ? `It is the largest; next is ${ranked[1][0]}, ${pct(ranked[1][1])}.` : "It is all of it.");
    else if (at > 0) out.push(`It is number ${at + 1} of ${ranked.length}; the largest is ${ranked[0]![0]}, ${pct(ranked[0]![1])}.`);
  }
  return { words: out.join(" "), ...(!ask.of.word && !ask.of.wallet ? { draw: { asked: `spending by item ${/^since/.test(w.name) ? "all time" : w.name}`, by: "item" as const } } : {}) };
}

/** The last twelve full months, or as many as the ledger has: what a habit is read from when this month has hardly begun. */
function lastFullYear(live: readonly Transaction[], asOf: IsoDate): Stretch | null {
  const first = live.reduce((d, t) => (t.date < d ? t.date : d), "9999-12-31");
  const to = addDays(`${asOf.slice(0, 7)}-01`, -1);
  if (first > to) return null;
  const back = `${Number(asOf.slice(0, 4)) - 1}-${asOf.slice(5, 7)}-01`;
  const from = back > first ? back : first;
  return { from, to, name: `${formatMedium(from)} to ${formatMedium(to)}` };
}

function ofIncomeAnswer(ask: Extract<FigureAsk, { kind: "ofIncome" }>, live: readonly Transaction[], asOf: IsoDate): FigureAnswer {
  const w = ask.when;
  const to = w.to > asOf ? asOf : w.to;
  const spent = sum(rowsOf(ask.of, live, w.from, to));
  const came = sum(rowsOf(NOTHING, live, w.from, to, true));
  const every = isEverything(ask.of);
  if (came === 0 && ask.unsaid) {
    const lately = lastFullYear(live, asOf);
    if (lately && rowsOf(NOTHING, live, lately.from, lately.to, true).length > 0) return ofIncomeAnswer({ ...ask, when: lately, unsaid: undefined }, live, asOf);
  }
  if (came === 0) return { words: `No income is on record ${inWhen(w)}, so there is nothing to take a share of. ${formatMoney(spent)} was spent${every ? "" : ` on ${thingWords(ask.of)}`}.` };
  const pct = Math.round((spent * 100) / came);
  const left = "Borrowed money, opening balances and moves between your own accounts are not income, so they are left out.";
  if (!every) return { words: `**${cap(thingWords(ask.of))} took ${spent > 0 && pct === 0 ? "under 1" : pct}% of your income ${inWhen(w)}**: ${formatMoney(spent)} of ${formatMoney(came)}. ${left}` };
  const kept = came - spent;
  const lead = ask.saved
    ? kept >= 0
      ? `**You kept ${Math.max(0, 100 - pct)}% of your income ${inWhen(w)}**: ${formatMoney(kept)} of ${formatMoney(came)}.`
      : `**You kept none of your income ${inWhen(w)}**: ${formatMoney(spent)} was spent against ${formatMoney(came)} received, ${formatMoney(-kept)} more than came in.`
    : `**You spent ${pct}% of your income ${inWhen(w)}${butSaid(ask.of)}**: ${formatMoney(spent)} of ${formatMoney(came)}${ask.of.but ? "" : kept < 0 ? `, ${formatMoney(-kept)} more than came in` : `, with ${formatMoney(kept)} kept`}.`;
  return { words: `${lead} ${left}` };
}

function peakAnswer(ask: Extract<FigureAsk, { kind: "peak" }>, live: readonly Transaction[], first: IsoDate, asOf: IsoDate): FigureAnswer {
  const from = ask.when && ask.when.from > first ? ask.when.from : first;
  const to = ask.when && ask.when.to < asOf ? ask.when.to : asOf;
  const key = (d: IsoDate): string => (ask.unit === "day" ? d : ask.unit === "month" ? d.slice(0, 7) : ask.unit === "year" ? d.slice(0, 4) : addDays(d, -((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7)));
  const list = rowsOf(ask.of, live, from, to, ask.income);
  const by = new Map<string, Centavos>();
  // Every month in the stretch counts, one with nothing in it too: it is the least. A day with nothing spent is no news: they are only counted.
  if (ask.least && ask.unit !== "day") for (let d = from; d <= to; d = addDays(d, 1)) if (!by.has(key(d))) by.set(key(d), 0);
  for (const x of list) by.set(key(x.t.date), (by.get(key(x.t.date)) ?? 0) + x.value);
  const what = ask.income ? (ask.of.item ? `${ask.of.item} income` : "income") : thingWords(ask.of);
  if (list.length === 0) return { words: `${noEntry(ask.of, ask.income)} is on record${ask.when ? ` ${inWhen(ask.when)}` : ""}, so no ${ask.unit} stands out.` };
  const name = (k: string): string => (ask.unit === "day" ? formatMedium(k) : ask.unit === "month" ? monthName(k) : ask.unit === "year" ? k : `the week of ${formatMedium(k)}`);
  const running = key(asOf);
  // The one still running is not over, so it cannot be the least.
  const ranked = [...by].filter(([k]) => !(ask.least && k === running && by.size > 1)).sort((a, b) => (ask.least ? a[1] - b[1] : b[1] - a[1]) || a[0].localeCompare(b[0]));
  const [top, ...rest] = ranked;
  const on = ask.income ? "" : isEverything(ask.of) ? butSaid(ask.of) : ` on ${what}`;
  const did = ask.income ? "received" : "spent";
  const tied = rest.filter(([, v]) => v === top![1]);
  const Name = name(top![0]).charAt(0).toUpperCase() + name(top![0]).slice(1);
  const out = [
    tied.length > 0
      ? `**${inARow([top!, ...tied].map(([k]) => name(k)).slice(0, 4)).replace(/^./, (c) => c.toUpperCase())} are the same: ${formatMoney(top![1])} ${did}${on} in each.**`
      : `**${Name} is the ${ask.unit} you ${did} the ${ask.least ? "least" : "most"}${on}: ${formatMoney(top![1])}${top![0] === running ? " so far" : ""}.**`,
  ];
  const others = rest.filter(([k]) => !tied.some(([x]) => x === k)).slice(0, 2);
  if (others.length > 0) out.push(`Then ${others.map(([k, v]) => `${name(k)}, ${formatMoney(v)}${k === running ? " so far" : ""}`).join("; ")}.`);
  if (ask.least && by.size > 1 && by.has(running)) out.push(`${name(running).charAt(0).toUpperCase() + name(running).slice(1)} is not over, so it is left out: ${formatMoney(by.get(running)!)} so far.`);
  if (ask.least && ask.unit === "day") {
    const none = daysBetween(from, to) + 1 - by.size;
    if (none > 0) out.push(`Nothing was ${did}${on} on ${many(none, "other day", "other days")}.`);
  }
  // What made it so, for the whole of spending in a month.
  if (!ask.income && (isEverything(ask.of) || ask.of.wallet) && !ask.of.item && !ask.of.word && !ask.least && tied.length === 0) {
    const kinds = new Map<string, Centavos>();
    for (const x of list) if (key(x.t.date) === top![0]) kinds.set(x.t.item.trim() || x.t.category, (kinds.get(x.t.item.trim() || x.t.category) ?? 0) + x.value);
    // The second only when it is a real part of it: a 30 peso fee was named beside 1,500 pesos as "most of it".
    const biggest = [...kinds].sort((a, b) => b[1] - a[1]).slice(0, 2).filter(([, v], i) => i === 0 || v * 5 >= top![1]);
    if (biggest.length > 0) out.push(`Most of it was ${biggest.map(([k, v]) => `${k} (${formatMoney(v)})`).join(" and ")}.`);
  }
  if (!ask.when && first.slice(0, 7) !== asOf.slice(0, 7)) out.push(`Going by your entries since ${formatMedium(first)}.`);
  // By day needs a stretch to draw, and no more of one than can be read.
  const drawn = !ask.of.word && !ask.of.wallet && !ask.of.group && by.size > 1 && (ask.unit !== "day" || (ask.when !== null && daysBetween(from, to) < 93));
  return { words: out.join(" "), ...(drawn ? { draw: { asked: `${ask.income ? "income" : `${ask.of.item ?? ""} spending${butSaid(ask.of)}`.trim()} by ${ask.unit}${ask.when && !/^since/.test(ask.when.name) ? ` ${ask.when.name}` : ask.unit === "month" ? " all time" : ""}`, by: ask.unit } } : {}) };
}

/** Every kind with something spent on it in a stretch, the least first, under the names Insights files them by. Fees and interest are charged, not spent on, so they are no answer to "what did I spend the least on". */
const CHARGED = /^(?:Transaction Fee$|Interest and fees)/;
function byKind(ask: Extract<FigureAsk, { kind: "lowest" }>, live: readonly Transaction[], asOf: IsoDate): [string, { value: Centavos; n: Set<string> }][] {
  const by = new Map<string, { value: Centavos; n: Set<string> }>();
  for (const { t, value } of rowsOf(ask.of, live, ask.when.from, ask.when.to > asOf ? asOf : ask.when.to)) {
    const key = kindOf(t);
    if (CHARGED.test(key)) continue;
    const at = by.get(key) ?? { value: 0, n: new Set<string>() };
    at.value += value;
    at.n.add(t.coveredBy ?? t.id);
    by.set(key, at);
  }
  return [...by].sort((a, b) => a[1].value - b[1].value || a[0].localeCompare(b[0]));
}

/** The one kind the least went to, for "why" and "show its entries" after it. */
export const lowestKind = (ask: Extract<FigureAsk, { kind: "lowest" }>, live: readonly Transaction[], asOf: IsoDate): string | null => byKind(ask, live, asOf)[0]?.[0] ?? null;

/** What the least went to, the next ones up, and what the most went to. Only kinds with something spent: the others are no small spending. */
function lowestAnswer(ask: Extract<FigureAsk, { kind: "lowest" }>, live: readonly Transaction[], asOf: IsoDate): FigureAnswer {
  const w = ask.when;
  const from = `${ask.of.wallet ? ` from ${ask.of.wallet}` : ""}${butSaid(ask.of)}`;
  const [low, ...rest] = byKind(ask, live, asOf);
  if (!low) return { words: `Nothing was spent${from} ${inWhen(w)}, so no category is the lowest.` };
  if (rest.length === 0) return { words: `**${low[0]}** is the only thing ${from ? `paid${from}` : "you spent on"} ${inWhen(w)}: ${formatMoney(low[1].value)}, over ${many(low[1].n.size, "entry", "entries")}.` };
  const tied = rest.filter(([, v]) => v.value === low[1].value);
  const next = rest.filter(([k]) => !tied.some(([x]) => x === k));
  const most = next[next.length - 1];
  const out = [
    tied.length > 0
      ? `**${inARow([low, ...tied].map(([k]) => k).slice(0, 4))} are the lowest${from} ${inWhen(w)}: ${formatMoney(low[1].value)} each.**`
      : `**${low[0]} is what you spent the least on${from} ${inWhen(w)}: ${formatMoney(low[1].value)}**, over ${many(low[1].n.size, "entry", "entries")}.`,
  ];
  if (next.length > 1) out.push(`Then ${next.slice(0, Math.min(2, next.length - 1)).map(([k, v]) => `${k}, ${formatMoney(v.value)}`).join("; ")}.`);
  if (most) out.push(`The most went to ${most[0]}, ${formatMoney(most[1].value)}.`);
  const charged = sum(rowsOf(ask.of, live, w.from, w.to > asOf ? asOf : w.to).filter((x) => CHARGED.test(kindOf(x.t))));
  if (charged > 0) out.push(`Fees and interest, ${formatMoney(charged)}, are left out.`);
  return { words: out.join(" ") };
}

/** Why something came to what it did: more or fewer entries, dearer ones, and which were the largest. */
function whyAnswer(ask: Extract<FigureAsk, { kind: "why" }>, live: readonly Transaction[], saved: readonly Transaction[], first: IsoDate, asOf: IsoDate): FigureAnswer {
  const w = ask.when;
  const to = w.to > asOf ? asOf : w.to;
  const income = ask.income === true;
  const list = rowsOf(ask.of, live, w.from, to, income);
  const now = sum(list);
  const n = entriesIn(list);
  const what = income ? (ask.of.item ?? "income") : thingWords(ask.of);
  const Label = cap(what);
  if (n === 0) return { words: `${noEntry(ask.of, income)} is on record ${inWhen(w)}, so there is nothing to explain.` };
  const out: string[] = [];
  // Against the same days of the period before, so a month still running is not set against a whole one.
  const days = daysBetween(w.from, to) + 1;
  const month = w.from.endsWith("-01") && w.from.slice(0, 7) === w.to.slice(0, 7);
  const prevYm = month ? shiftMonth(w.from.slice(0, 7), -1) : "";
  const running = month && to < w.to;
  const before = month
    ? { from: `${prevYm}-01`, to: running ? (addDays(`${prevYm}-01`, days - 1) > endOf(prevYm) ? endOf(prevYm) : addDays(`${prevYm}-01`, days - 1)) : endOf(prevYm), name: running ? `the first ${many(days, "day")} of ${monthName(prevYm)}` : monthName(prevYm) }
    : { from: addDays(w.from, -days), to: addDays(w.from, -1), name: days === 1 ? "the day before" : `the ${many(days, "day")} before` };
  out.push(`**${Label} ${inWhen(w)} came to ${formatMoney(now)}** over ${many(n, "entry", "entries")}${running ? " so far" : ""}.`);
  if (before.to >= first) {
    const was = rowsOf(ask.of, live, before.from, before.to, income);
    const old = sum(was);
    const m = entriesIn(was);
    const diff = now - old;
    // Asked why it went up when it went down: that first, or the rest reads as a yes.
    if ((ask.said === "high" && diff < 0) || (ask.said === "low" && diff > 0 && m > 0)) out[0] = `**It is no ${ask.said === "high" ? "higher" : "lower"} than ${before.name}.** ${out[0]!.replace(/\*\*/g, "")}`;
    if ((ask.said === "more" || ask.said === "less") && (diff === 0 || diff > 0 !== (ask.said === "more"))) out[0] = `**${diff === 0 ? "It is neither more nor less" : `It is ${diff > 0 ? "more, not less" : "less, not more"}`}.** ${out[0]!.replace(/\*\*/g, "")}`;
    if (m === 0) out.push(`${before.name.charAt(0).toUpperCase() + before.name.slice(1)} had none, so all of it is new.`);
    else if (diff === 0) out.push(`That is the same as ${before.name}, so ${w.name} was not unusual.`);
    else {
      const each = Math.round(now / n);
      const eachWas = Math.round(old / m);
      const byCount = (n - m) * eachWas;
      const byPrice = (each - eachWas) * n;
      const more = diff > 0;
      const counted = n === m ? "" : `${many(Math.abs(n - m), "entry", "entries")} ${n > m ? "more" : "fewer"}`;
      const priced = Math.abs(each - eachWas) * 20 < eachWas ? "" : `each ${income ? "came to" : "cost"} ${formatMoney(each)} on average against ${formatMoney(eachWas)}`;
      const reasons = (Math.abs(byCount) >= Math.abs(byPrice) ? [counted, priced] : [priced, counted]).filter(Boolean);
      out.push(`That is ${formatMoney(Math.abs(diff))} ${more ? "more" : "less"} than ${before.name} (${formatMoney(old)} over ${m}): ${reasons.join(", and ") || (income ? "about as many, of about the same size" : "about as many, at about the same price")}.`);
      if (isEverything(ask.of) || ask.of.wallet || ask.of.group) {
        const change = new Map<string, Centavos>();
        for (const x of list) change.set(x.t.item.trim() || x.t.category, (change.get(x.t.item.trim() || x.t.category) ?? 0) + x.value);
        for (const x of was) change.set(x.t.item.trim() || x.t.category, (change.get(x.t.item.trim() || x.t.category) ?? 0) - x.value);
        const moved = [...change].filter(([, v]) => (more ? v > 0 : v < 0)).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 3);
        if (moved.length > 0) out.push(`What changed most: ${moved.map(([k, v]) => `${k}, ${formatMoney(Math.abs(v))} ${v > 0 ? "more" : "less"}`).join("; ")}.`);
      }
    }
  }
  const each = new Map<string, { value: Centavos; t: Transaction }>();
  for (const x of list) {
    const key = x.t.coveredBy ?? x.t.id;
    const had = each.get(key);
    // The entry as it was saved, not one day's part of it.
    each.set(key, { value: (had?.value ?? 0) + x.value, t: had?.t ?? saved.find((t) => t.id === key) ?? x.t });
  }
  const top = [...each.values()].sort((a, b) => b.value - a.value).slice(0, 3);
  const share = Math.round((sum(top) * 100) / now);
  out.push(`${top.length === 1 ? "The entry" : n > top.length ? `The ${top.length} largest, ${share}% of it` : "The entries"}:\n${top.map((x) => entryLine(x.t)).join("\n")}`);
  return { words: out.join(" ") };
}

function oneAnswer(ask: Extract<FigureAsk, { kind: "one" }>, saved: readonly Transaction[], asOf: IsoDate): FigureAnswer {
  const rank = ask.order === "newest" ? "last" : ask.order === "oldest" ? "first" : ask.order === "largest" ? "biggest" : "smallest";
  const past = saved.filter((t) => t.date <= asOf);
  let row: Transaction | undefined;
  let what = "";
  let when = "";
  if (ask.pick) {
    const { set } = ask.pick;
    row = pickedRows(ask.pick, past)[0];
    what = set.item ?? (set.category ? (set.category === "Bills" ? "bill" : "subscription") : set.type ? (set.type === "Revenue" ? "income" : set.type.toLowerCase()) : "");
    when = set.when ?? "";
  } else {
    const order = (a: Transaction, b: Transaction): number => {
      const by = a.date.localeCompare(b.date) || a.recordNumber - b.recordNumber;
      return ask.order === "newest" ? -by : ask.order === "oldest" ? by : ask.order === "largest" ? b.total - a.total || -by : a.total - b.total || -by;
    };
    row = rowsOf(ask.of, past, ask.when?.from ?? "0001-01-01", ask.when?.to ?? asOf).map((x) => x.t).sort(order)[0];
    what = thingWords(ask.of);
    when = ask.when && !/^since/.test(ask.when.name) ? ask.when.name : "";
  }
  if (!row) return { words: `${ask.pick ? `No ${what || "such"} entry` : noEntry(ask.of)} is on record${when ? ` in ${when}` : ""}, so there is no ${rank} one.` };
  const fact = factAsked(ask.said, row, asOf) ?? `**${row.description.trim() && row.description.trim().toLowerCase() !== row.item.trim().toLowerCase() ? `${row.description.trim()}, ` : ""}${formatMoney(row.total)}** on ${formatMedium(row.date)}.`;
  return { words: `${fact} Your ${rank} ${what ? `${what} ` : ""}entry${when ? ` in ${when}` : ""}:\n${entryLine(row)}` };
}

/** "today", "yesterday", "25 days ago": how long back a day is. */
export function agoWords(d: IsoDate, asOf: IsoDate): string {
  const n = daysBetween(d, asOf);
  return n === 0 ? "today" : n === 1 ? "yesterday" : n > 1 ? `${many(n, "day")} ago` : n === -1 ? "tomorrow" : `in ${many(-n, "day")}`;
}

/**
 * The one fact a question about an entry asks for, said first and in a few
 * words: how much, when, from which account, what for, to whom. Null when it
 * asks for more than one of them, or for something that takes explaining.
 */
export function factAsked(question: string, t: Transaction, asOf: IsoDate): string | null {
  const q = question.trim().replace(/[?.!\s]+$/, "");
  if (!q || q.split(/\s+/).length > 14 || /\b(?:why|explain|more\s+about|everything|normal|usual|too\s+much|compare\w*|vs|versus|and\s+(?:when|where|what|how|why))\b/i.test(q)) return null;
  const when = `${dayInWords(t.date)}${getYear(t.date) !== getYear(asOf) || getMonth(t.date) > getMonth(asOf) ? `, ${getYear(t.date)}` : ""}`;
  if (/\b(?:when|what\s+(?:day|date)|which\s+(?:day|date)|kailan)\b/i.test(q)) return `**${when}**, ${agoWords(t.date, asOf)}.`;
  if (/\b(?:where\b[^?]*\bfrom|which\s+(?:wallet|account|card)|what\s+(?:wallet|account|card)|from\s+(?:where|what|which)|how\s+did\s+i\s+pay|paid\s+(?:with|from)\s+what|saan)\b/i.test(q) || /^where\s+did\s+i\s+pay\b/i.test(q)) {
    if (t.type === "Transfer") return `**From ${t.fromWallet || "an account not named"} to ${t.toWallet || "someone else"}.**`;
    const account = t.type === "Revenue" ? t.toWallet : t.fromWallet || t.toWallet;
    return account ? `**${t.type === "Revenue" ? "Into" : "From"} ${account}.**` : "**No account is on it.**";
  }
  // "How much of it is my spending?": what counts as spent, never the whole amount that moved.
  if (/\bhow\s+much\s+of\s+(?:it|that|this)\b/i.test(q) && /\b(?:my|mine|spen\w*|cost|expense|really|actually)\b/i.test(q)) {
    const cost = costOf(t);
    return `**${formatMoney(cost)}**${cost === t.total ? ", all of it" : ` of the ${formatMoney(t.total)}`} counts as your spending.${cost > 0 && cost === t.fee && cost < t.total ? " It is the fee." : ""}`;
  }
  if (/\b(?:how\s+much|magkano|what\s+(?:was|is)\s+the\s+(?:amount|price|cost|total))\b/i.test(q)) return `**${formatMoney(t.total)}**${t.fee > 0 ? `, ${formatMoney(t.fee)} of it the fee` : ""}.`;
  if (/\b(?:what\s+(?:was|is|did)\b[^?]*\bfor|what\s+did\s+i\s+(?:buy|get)|what\s+(?:kind|category)|which\s+(?:kind|category)|para\s+saan|what\s+(?:was|is)\s+(?:it|that))$/i.test(q) || /\b(?:what|which)\s+(?:kind|category)\b/i.test(q)) {
    const said = t.description.trim();
    const kind = t.item.trim() || t.type;
    return `**${said && said.toLowerCase() !== kind.toLowerCase() ? `${said}, filed under ${kind}` : kind}.**`;
  }
  return null;
}
