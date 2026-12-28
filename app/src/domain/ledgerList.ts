/**
 * "Show me my last 5 entries", "list all transfers this month", "show food
 * entries in July", "show everything over 200", "how many entries do I have
 * this month": the ledger listed, in the chat.
 *
 * 22 December 2026 sweep: every one of these went to the model, which reads
 * a part of the ledger, for an answer the device has in full. "Delete the
 * last 3 entries" and "delete all entries in July" ask for a set the same
 * way, so the same reading serves both.
 *
 * Strict on purpose. Every word has to be understood, or the message is left
 * to the readers after it: a list of the wrong entries reads as an answer.
 */
import { daysOf, type LedgerFilter } from "./ledgerFilter";
import { namesWindow, windowOf } from "./charts";
import { formatMedium, MONTH_NAMES } from "./dates";
import { dayFromWords } from "./dayWords";
import { formatMoney, parseAmount, type Centavos } from "./money";
import { costOf, incomeOf } from "./totals";
import type { IsoDate, ReferenceLists, Transaction } from "./types";

export interface LedgerSet {
  readonly from?: IsoDate | undefined;
  readonly to?: IsoDate | undefined;
  /** The period in words: "July 2026", "the last 7 days". */
  readonly when?: string | undefined;
  readonly type?: Transaction["type"] | undefined;
  readonly category?: "Bills" | "Subscriptions" | undefined;
  readonly item?: string | undefined;
  /** More kinds named beside the first: "food and transport". */
  readonly also?: readonly string[] | undefined;
  readonly wallet?: string | undefined;
  readonly over?: Centavos | undefined;
  readonly under?: Centavos | undefined;
  readonly blank?: "description" | "item" | undefined;
  /** Only those with a note, or with a description. */
  readonly filled?: "description" | "notes" | undefined;
}

export interface ListAsk {
  readonly set: LedgerSet;
  /** "last 5": how many. Null for all of them. */
  readonly count: number | null;
  readonly order: "newest" | "oldest" | "largest" | "smallest";
  readonly how: "list" | "count";
}

const NUMBER_WORD: Readonly<Record<string, number>> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twenty: 20, dalawa: 2, dalawang: 2, tatlo: 3, tatlong: 3, apat: 4, lima: 5, limang: 5 };
const N = String.raw`(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|twenty|dalawang|tatlong|apat|limang)`;
const numberOf = (word: string): number => (/^\d+$/.test(word) ? Number(word) : (NUMBER_WORD[word.toLowerCase()] ?? 0));
const FIGURE = String.raw`((?:₱|php\s*)?\d[\d,]*(?:\.\d{1,2})?)(?:\s*(?:pesos?|php))?`;

const escape = (w: string): string => w.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");

/** How many of the newest a sentence means: "the last 3 entries", "my two latest". Never "last 3 days". */
export function lastCount(text: string): number | null {
  const m =
    new RegExp(String.raw`\b(?:last|latest|newest|most\s+recent|recent|huling)\s+${N}\b(?!\s*(?:days?|weeks?|months?|years?|hours?|araw|linggo|buwan)\b)`, "i").exec(text) ??
    new RegExp(String.raw`\b${N}\s+(?:last|latest|newest|most\s+recent|huling)\b(?!\s+(?:days?|weeks?|months?|years?))`, "i").exec(text);
  const n = m?.[1] ? numberOf(m[1]) : 0;
  return n >= 1 && n <= 50 ? n : null;
}

/** "The last one", "my latest food": recency, and never a period like "last month" or "last friday". */
export function saysNewest(text: string): boolean {
  const t = text.replace(
    /\blast\s+(?:\d+\s+|few\s+|couple\s+of\s+)?(?:days?|weeks?|weekend|months?|years?|night|time|sunday|monday|tuesday|wednesday|thursday|friday|saturday|jan\w*|feb\w*|mar\w*|apr\w*|may|june?|july?|aug\w*|sept?\w*|oct\w*|nov\w*|dec\w*)\b(?!\s+(?:entry|entries|transactions?|one))/gi,
    " ",
  );
  return /\b(?:last|latest|most\s+recent|newest|recent|huli|huling)\b/i.test(t);
}

const MONTH = `(?:${MONTH_NAMES.join("|")}|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)`;
const COUNT = String.raw`(?:\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:a\s+)?(?:few|couple(?:\s+of)?))`;
const NTH = "(?:first|second|third|fourth|last|1st|2nd|3rd|4th)";
export const PERIOD_WORDS = new RegExp(
  [
    String.raw`\b20\d{2}-\d{2}-\d{2}\b`,
    // "1 to 15 june".
    String.raw`\b\d{1,2}(?:st|nd|rd|th)?\s*(?:to|-|until|till|through)\s*\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?${MONTH}\b(?:,?\s+20\d{2}\b)?`,
    // Part of a year or a month: "the first half of 2026", "the second week of july" (the month is read below).
    String.raw`\b(?:the\s+)?(?:${NTH}\s+(?:half|week)|week\s+[1-4])\s+(?:of|in)\s+(?:(?:the|this|last|previous)\s+(?:year|month)\b|(?=20\d{2}\b|${MONTH}\b))`,
    String.raw`\b(?:the\s+)?${NTH}\s+quarter\b(?:\s+of\b(?:\s+(?:the|this|last)\s+year\b)?)?`,
    String.raw`\b(?:the\s+)?(?:month|year)\s+before\s+last\b`,
    String.raw`\b(?:the\s+)?(?:this|last|past|previous|current|whole|entire)\s+(?:${COUNT}\s+)?(?:days?|weeks?|weekends?|months?|quarter|years?)\b`,
    String.raw`\b\d{1,3}\s+days?\b`,
    String.raw`\b(?:last\s+week\s+|this\s+|last\s+|on\s+)?(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b`,
    String.raw`\b\w+\s+(?:days?|weeks?|months?|years?)\s+ago\b`,
    String.raw`\b(?:the\s+)?weekend\b`,
    // A month and not the start of another word: "Maya" is an account, "market" a kind.
    String.raw`\b${MONTH}(?![a-z])\.?(?:\s+\d{1,2}(?:st|nd|rd|th)?\b)?(?:,?\s+20\d{2}\b)?(?:\s*(?:to|and|-|until|through)\s*\d{1,2}\b)?`,
    String.raw`\b(?:the\s+)?\d{1,2}(?:st|nd|rd|th)\b`,
    String.raw`\b(?:today|yesterday|since|ytd|q[1-4]|20\d{2})\b`,
  ].join("|"),
  "gi",
);

const TYPES: readonly (readonly [RegExp, Transaction["type"]])[] = [
  [/\b(?:transfers?|cash\s*-?\s*outs?|withdrawals?)\b/i, "Transfer"],
  [/\b(?:income|revenue|earnings?|money\s+in)\b/i, "Revenue"],
  [/\b(?:spending|expenses?|purchases?|gastos|money\s+out)\b/i, "Spending"],
  [/\b(?:debts?|borrowings?|loans?|utang)\b/i, "Debt"],
];
const NOUN = /\b(?:entry|entries|transactions?|records?|rows?|logs?|everything|items?)\b/i;
const FILLER =
  /\b(?:please|pls|can|could|you|me|my|mine|the|a|an|all|every|each|any|of|in|on|for|from|with|to|and|between|during|within|that|which|are|is|were|was|i|have|has|had|do|did|made|make|added|add|entered|recorded|logged|saved|paid|pay|spent|spend|where|when|cost|costs|costing|out|up|so|far|now|just|only|there|using|through|via|here|chat|entry|entries|transactions?|records?|rows?|logs?|everything|items?|list|worth|amounts?|than|by|po|yung|mga|ang|sa|ng|ko|purchase|purchases|filed|under|category|kind)\b/gi;

/**
 * "Last month's", "july's", "yesterday's": the period alone. The "'s" was a
 * word not understood, so "show last month's food entries" listed nothing (23
 * December 2026 sweep). "Last months food" is the same with the mark left out.
 */
const ofPeriod = (said: string): string =>
  said
    .replace(new RegExp(String.raw`\b(${MONTH}|today|yesterday|weekend|month|week|year|(?:sun|mon|tues|wednes|thurs|fri|satur)day|20\d{2})['\u2019]s(?![a-z])`, "gi"), "$1")
    .replace(/\b(last|this)\s+(month|week|year)s(?=\s+[a-z])/gi, "$1 $2");

/**
 * The set of entries a phrase names, or null when any word of it is not
 * understood. Verbs and counts are taken out by the caller.
 */
export function readLedgerSet(said: string, reference: ReferenceLists, asOf: IsoDate): LedgerSet | null {
  let rest = ` ${ofPeriod(said).replace(/[?!]+|\.(?!\d)/g, " ")} `;
  const set: { -readonly [K in keyof LedgerSet]: LedgerSet[K] } = {};
  const take = (re: RegExp): RegExpExecArray | null => {
    const m = re.exec(rest);
    if (m) rest = rest.replace(m[0], " ");
    return m;
  };
  const filled = take(/\b(?:with|that\s+have|having)\s+(?:an?\s+|any\s+)?(descriptions?|notes?)\b/i);
  if (filled) set.filled = /^desc/i.test(filled[1] ?? "") ? "description" : "notes";
  const blank = take(/\b(?:with\s*out|with\s+no|missing|having\s+no|have\s+no|that\s+have\s+no|no|blank|empty)\s+(?:an?\s+|any\s+|the\s+)?(descriptions?|notes?|items?|categor(?:y|ies))\b/i);
  if (blank) set.blank = /^(?:desc|note)/i.test(blank[1] ?? "") ? "description" : "item";

  const between = take(new RegExp(String.raw`\bbetween\s+${FIGURE}\s+and\s+${FIGURE}(?!\s*(?:st|nd|rd|th|${MONTH})\b)`, "i"));
  if (between?.[1] && between[2]) {
    const [a, b] = [parseAmount(between[1]) ?? 0, parseAmount(between[2]) ?? 0].sort((x, y) => x - y) as [Centavos, Centavos];
    set.over = a - 1;
    set.under = b + 1;
  }
  const over = take(new RegExp(String.raw`\b(over|above|more\s+than|greater\s+than|higher\s+than|bigger\s+than|at\s+least|lagpas(?:\s+sa)?)\s+${FIGURE}`, "i"));
  if (over?.[2]) set.over = (parseAmount(over[2]) ?? 0) - (/at\s+least/i.test(over[1] ?? "") ? 1 : 0);
  const under = take(new RegExp(String.raw`\b(under|below|less\s+than|lower\s+than|smaller\s+than|cheaper\s+than|at\s+most|up\s+to)\s+${FIGURE}`, "i"));
  if (under?.[2]) set.under = (parseAmount(under[2]) ?? 0) + (/at\s+most|up\s+to/i.test(under[1] ?? "") ? 1 : 0);

  // The owner's own names before the period: an account or a kind may carry a word a period would take.
  const named = (names: readonly string[]): string | undefined => {
    for (const name of [...names].filter((n) => n.trim().length >= 2).sort((a, b) => b.length - a.length)) {
      if (take(new RegExp(String.raw`(?<![a-z0-9])${escape(name)}(?![a-z0-9])`, "i"))) return name;
    }
    return undefined;
  };
  set.wallet = named([...reference.wallets, ...reference.savings]);
  const kinds = [...reference.spendingTypes.map((t) => t.name), ...reference.bills, ...reference.subscriptions, ...reference.revenueCategories];
  set.item = named(kinds);
  if (set.item) {
    const also: string[] = [];
    for (let more = named(kinds); more; more = named(kinds)) also.push(more);
    if (also.length > 0) set.also = also;
  }

  if (namesWindow(rest)) {
    const w = windowOf(rest, asOf);
    set.from = w.from;
    set.to = w.to;
    set.when = w.name;
    rest = rest.replace(PERIOD_WORDS, " ");
  } else {
    const day = dayFromWords(rest, asOf);
    if (day) {
      set.from = day;
      set.to = day;
      set.when = formatMedium(day);
      rest = rest.replace(PERIOD_WORDS, " ");
    }
  }
  if (!set.item) {
    const cat = take(/\b(bills?|subscriptions?|subs)\b/i);
    if (cat) set.category = /^b/i.test(cat[1] ?? "") ? "Bills" : "Subscriptions";
  }
  for (const [re, type] of TYPES) {
    if (take(re)) {
      set.type = type;
      break;
    }
  }
  // "The entry where I paid 610", "my 150 entries": exactly that much, only when entries are what is asked for.
  if (set.over === undefined && set.under === undefined && NOUN.test(said)) {
    const exact = take(new RegExp(String.raw`(?<![#\d]|\b(?:entry|record|transaction|row|number|no)\.?\s*)${FIGURE}(?![\d%]|\s*(?:st|nd|rd|th|days?|weeks?|months?|entries|records|transactions)\b)`, "i"));
    const amount = exact?.[1] ? parseAmount(exact[1]) : null;
    if (amount && amount >= 1000) {
      set.over = amount - 1;
      set.under = amount + 1;
    } else if (exact) return null;
  }
  const left = rest.replace(FILLER, " ").replace(/[^a-z0-9ñ]+/gi, " ").trim();
  return left === "" ? set : null;
}

const OPENS = /^\s*(?:(?:can|could|may)\s+(?:you|i)\s+(?:please\s+)?|let\s+me\s+|i\s*(?:'?d\s+like|want|wanna|need)\s+(?:to\s+)?|please\s+|pls\s+)?(?:show|list|view|see|display|give|pull\s+up|open|what\s+(?:are|is|were|was)|what'?s|which|ano(?:\s+(?:ang|yung))?|pakita|ipakita|patingin(?:\s+ng)?)\b/i;
const COUNTS = /^\s*(?:how\s+many|ilan|ilang|count(?:\s+(?:my|the|all))?)\b/i;
const MAKES = /\b(?:add|adding|make|create|enter|save|log|record|new|another|more|pay|want|need|had|have|has|made|did|no|not|i(?:'m|'ve)?)\b/i;
const NOT_A_LIST =
  /\b(?:chart|graph|pie|bars?|trend|table|pdf|excel|csv|spreadsheet|export|file|files|print|delete|deleted|remove|bin|restore|edit|change|compare|versus|vs|why|should|average|total|sum|budget|limits?|plans?|planned|due|unpaid|owe|owes|review|wrong|duplicates?|twice|forget|forgot|missing\s+(?:entries|money)|allocat\w*|if|or|but)\b/i;

/** The listing asked for, or null. */
export function readListAsk(said: string, reference: ReferenceLists, asOf: IsoDate): ListAsk | null {
  // "My food entries are wrong": those entries, so the one that is wrong can be pressed and edited. It asked "How much was it?".
  const t = ofPeriod(said.trim()).replace(/(\bentr(?:y|ies)|\brecords?|\btransactions?)((?:\s+(?:for|in|on|from|of|last|this)\b[^?.!]*?)?)\s+(?:is|are|looks?|seems?)\s+(?:all\s+)?(?:wrong|incorrect|off|mixed\s+up|messed\s+up|not\s+right|mali)\s*[.!?]*$/i, "$1$2");
  if (!t || t.split(/\s+/).length > 16 || /\n/.test(t)) return null;
  const counting = COUNTS.test(t);
  /*
   * "What did I spend last weekend", "what I bought last friday": a day or
   * two is its entries, not a chart. It drew the whole month.
   */
  const bought = /^\s*(?:please\s+)?(?:show\s+(?:me\s+)?)?what\s+(?:did\s+i|i)\s+(?:spend|spent|buy|bought|pay\s+for|paid\s+for)(?:\s+(?:on|my\s+money\s+on|for))?\s+(.+?)\s*[?.!]*\s*$/i.exec(t);
  if (bought?.[1] && /\bweekend\b|\b(?:sun|mon|tues|wednes|thurs|fri|satur)day\b/i.test(bought[1])) {
    const days = readLedgerSet(bought[1], reference, asOf);
    if (days?.from) return { set: { ...days, type: "Spending" }, count: null, order: "newest", how: "list" };
  }
  // "Show my last transfers", "my latest purchase", "my last expense": the newest few, or the newest, of one kind of movement.
  const kind = saysNewest(t) && !counting && !/\d/.test(t) ? /\b(?:last|latest|newest|most\s+recent)\s+(?:few\s+)?(transfer|purchase|expense|spending)(s?)\b(?!\s*(?:limit|budget|categor|type|report|by\b|per\b))/i.exec(t) : null;
  if (kind?.[1] && !NOUN.test(t)) {
    const as = `last ${kind[2] ? 5 : 1} ${/^transfer$/i.test(kind[1]) ? "transfer" : "spending"} entries`;
    const read = readListAsk(t.replace(kind[0], as), reference, asOf);
    if (read) return read;
  }
  // "Show me my biggest food": one of a kind, by its size. With no kind named it is where the money went, answered elsewhere.
  const single = /\b(?:biggest|largest|highest|most\s+expensive)\b(?!\s+(?:\d|expense|spending|purchase|categor))/i.exec(t) ?? (saysNewest(t) ? /\b(?:last|latest|newest|most\s+recent)\b(?!\s+(?:\d|days?\b|weeks?\b|weekend\b|months?\b|quarter\b|years?\b|expense|spending|purchase|categor))/i.exec(t) : null);
  if (single && !counting && !new RegExp(String.raw`\b(?:top|${N})\s+${single[0]}`, "i").test(t) && !NOUN.test(t)) {
    const recent = saysNewest(single[0]);
    const picked = readListAsk(t.replace(single[0], recent ? "last 1" : `1 ${single[0]}`).replace(/\s*[?.!]*\s*$/, " entry"), reference, asOf);
    return picked?.set.item ? picked : null;
  }
  const newest = lastCount(t);
  const bare =
    (/^\s*(?:my\s+|the\s+)?(?:last|latest|newest|recent)\s+/i.test(t) && newest !== null && NOUN.test(t)) ||
    // "My latest entry", "last food entry": asked for with no verb. One with a figure may be an entry being told.
    (/^\s*(?:and\s+)?(?:my\s+|the\s+)?(?:very\s+)?(?:last|latest|newest|most\s+recent)\s+(?!(?:month|week|year|night)s?\b)/i.test(t) && NOUN.test(t) && !/\d/.test(t)) ||
    (new RegExp(String.raw`^\s*(?:my\s+|the\s+)?(?:top\s+${N}|${N}\s+(?:biggest|largest))\b`, "i").test(t) && (NOUN.test(t) || /\bpurchases?\b/i.test(t)));
  // "Food entries last month", "july's transfers": the list itself, with no verb. One that is being added, or told of, is not it.
  const named = /\b(?:entries|transactions|records|rows|logs|transfers)\b/i.test(t) && t.split(/\s+/).length <= 9 && !MAKES.test(t);
  if (!counting && !OPENS.test(t) && !bare && !named) return null;
  // "Entries with no item" is a list; the word "missing" on its own is about money that went.
  if (NOT_A_LIST.test(t)) return null;
  const small = /\b(?:cheapest|smallest|lowest|least\s+expensive|pinakamura(?:ng)?)\b/i;
  const big = new RegExp(String.raw`\btop\s+${N}\b|\b${N}\s+(?:biggest|largest|highest|most\s+expensive)\b|\b(?:biggest|largest|highest|most\s+expensive)\s+${N}\b`, "i");
  const old = new RegExp(String.raw`\b(?:oldest|first|earliest)(?:\s+${N})?\b`, "i");
  let body = t.replace(OPENS, " ").replace(COUNTS, " ");
  let order: ListAsk["order"] = "newest";
  let count: number | null = null;
  if (newest !== null) {
    count = newest;
    body = body.replace(new RegExp(String.raw`\b(?:last|latest|newest|most\s+recent|recent|huling)\s+${N}\b|\b${N}\s+(?:last|latest|newest|most\s+recent|huling)\b`, "i"), " ");
  } else if (small.test(body)) {
    order = "smallest";
    count = new RegExp(String.raw`\b${N}\s+(?:cheapest|smallest|lowest)`, "i").test(body) ? numberOf(new RegExp(String.raw`\b${N}\s+(?:cheapest|smallest|lowest)`, "i").exec(body)?.[1] ?? "1") : 1;
    body = body.replace(new RegExp(String.raw`\b${N}\s+(?=cheapest|smallest|lowest)`, "i"), " ").replace(small, " ");
  } else if (big.test(body) && (NOUN.test(body) || /\bpurchases?\b/i.test(body))) {
    const m = big.exec(body);
    order = "largest";
    count = numberOf(m?.[1] ?? m?.[2] ?? m?.[3] ?? "5") || 5;
    body = body.replace(big, " ").replace(/\b(?:biggest|largest|highest)\b/i, " ");
  } else if (old.test(body) && NOUN.test(body)) {
    order = "oldest";
    count = numberOf(old.exec(body)?.[1] ?? "1") || 1;
    body = body.replace(old, " ");
  } else if (/\b(?:latest|newest|most\s+recent|recent|huling)\b/i.test(body) && NOUN.test(body)) {
    count = /\b(?:entries|transactions|records|rows|mga)\b/i.test(body) ? 5 : 1;
    body = body.replace(/\b(?:latest|newest|most\s+recent|recent|huling)\b/i, " ");
  } else if (NOUN.test(body) && saysNewest(body)) {
    // "My last food entry", "the last transfers": the word takes its kind between. "Last month's food entries" is a month.
    count = /\b(?:entries|transactions|records|rows)\b/i.test(body) ? 5 : 1;
    body = body.replace(/\blast\b(?!\s+(?:days?|weeks?|weekend|months?|quarter|years?)\b)/i, " ");
  }
  const set = readLedgerSet(body, reference, asOf);
  if (!set) return null;
  const narrowed = set.over !== undefined || set.under !== undefined || set.blank !== undefined || set.filled !== undefined || (set.also !== undefined && set.type === undefined);
  /*
   * "Show my expenses this month" is where the money went, which has its own
   * answer and chart. It is a list when it says entries, a count, an amount,
   * or "list" and "all" of one kind of movement.
   */
  const says = NOUN.test(t) || (/\b(?:transfers?|purchases?)\b/i.test(t) && (/\b(?:all|every|list|show|my)\b/i.test(t) || set.from !== undefined || set.wallet !== undefined)) || (/^\s*(?:please\s+)?list\b/i.test(t) && set.type !== undefined && set.type !== "Debt");
  if (!says && count === null && !narrowed) return null;
  // "Show everything" with nothing to narrow it is the Database, which opens by name.
  const nothing = Object.values(set).every((v) => v === undefined);
  if (nothing && count === null && !counting) return null;
  // "How many expenses" may ask for the sum; how many entries does not.
  if (counting && !NOUN.test(t) && set.type !== "Transfer") return null;
  return { set, count, order, how: counting ? "count" : "list" };
}

const live = (t: Transaction): boolean => !(t as Transaction & { deletedAt?: string }).deletedAt;

export function rowsIn(set: LedgerSet, transactions: readonly Transaction[]): Transaction[] {
  return transactions.filter(
    (t) =>
      live(t) &&
      (set.from === undefined || t.date >= set.from) &&
      (set.to === undefined || t.date <= set.to) &&
      (set.type === undefined || t.type === set.type) &&
      (set.category === undefined || t.category === set.category) &&
      (set.item === undefined || t.item === set.item || (set.also ?? []).includes(t.item)) &&
      (set.wallet === undefined || t.fromWallet === set.wallet || t.toWallet === set.wallet) &&
      (set.over === undefined || t.total > set.over) &&
      (set.under === undefined || t.total < set.under) &&
      (set.filled === undefined || (set.filled === "notes" ? t.notes : t.description).trim() !== "") &&
      // A transfer's kind is worked out, so a blank there is not a gap.
      (set.blank === undefined || (set.blank === "description" ? !t.description.trim() : !t.item.trim() && t.type !== "Transfer" && t.type !== "Debt")),
  );
}

export const newestFirst = (a: Transaction, b: Transaction): number => b.date.localeCompare(a.date) || b.recordNumber - a.recordNumber;

const money = (c: Centavos): string => `PHP ${formatMoney(c).replace(/^[−-]?₱/, "")}`;

/** "Aug 9, 2026": short, so an entry and its amount stay on one line on a phone. */
export const entryDay = (d: IsoDate): string => formatMedium(d).replace(/^([A-Z][a-z]{2})[a-z]*/, "$1");

/** One entry on one line, the same in every list the chat writes. Spending goes without saying; any other kind is named. */
export function entryLine(t: Transaction): string {
  const what = [t.item, t.description && t.description !== t.item ? t.description : ""].filter(Boolean).join(", ");
  const way = t.type === "Transfer" ? [t.fromWallet, t.toWallet].filter(Boolean).join(" to ") : "";
  return `- #${String(t.recordNumber).padStart(4, "0")} · ${entryDay(t.date)}${t.type === "Spending" && what ? "" : ` · ${t.type}`}${what ? ` · ${what}` : ""}${way ? ` · ${way}` : ""} · ${money(t.total)}`;
}

/** The set in words: "Food entries in July 2026 over PHP 200.00". */
export function setWords(set: LedgerSet, many: boolean): string {
  const several = set.item && set.also ? [set.item, ...set.also].sort((a, b) => a.localeCompare(b)) : [];
  const names = several.length > 0 ? `${several.slice(0, -1).join(", ")} and ${several[several.length - 1]}` : set.item;
  const kind = names ?? (set.category ? (set.category === "Bills" ? "bill" : "subscription") : set.type === "Revenue" ? "income" : set.type ? set.type.toLowerCase() : "");
  const both = set.type && names ? `${names} ${set.type === "Revenue" ? "income" : set.type.toLowerCase()}` : kind;
  const when = set.when ? (/^(?:the\s+)?(?:today|yesterday|this |last |the )/i.test(set.when) ? ` ${/^(?:today|yesterday|this |last )/i.test(set.when) ? "" : "in "}${set.when}` : set.from === set.to ? ` on ${set.when}` : / to /.test(set.when) ? ` from ${set.when}` : ` in ${set.when}`) : "";
  return [
    `${both ? `${both} ` : ""}${many ? "entries" : "entry"}`,
    set.blank ? ` with no ${set.blank}` : "",
    set.filled ? ` with ${set.filled === "notes" ? "a note" : "a description"}` : "",
    set.wallet ? ` through ${set.wallet}` : "",
    when.replace(/ {2,}/g, " "),
    set.over !== undefined && set.under === set.over + 2 ? ` of ${money(set.over + 1)}` : set.over !== undefined && set.under !== undefined ? ` between ${money(set.over + 1)} and ${money(set.under - 1)}` : set.over !== undefined ? ` over ${money(set.over)}` : set.under !== undefined ? ` under ${money(set.under)}` : "",
  ].join("");
}

/** What the rows come to: spending, income and transfers said apart, never added together. */
export function sumsOf(rows: readonly Transaction[]): string {
  const spent = rows.reduce((s, t) => s + costOf(t), 0);
  const came = rows.reduce((s, t) => s + incomeOf(t), 0);
  const moved = rows.filter((t) => t.type === "Transfer").reduce((s, t) => s + t.amount, 0);
  /*
   * Money out of an account in the years before the ledger, kept with no
   * category because nobody can say whether it was spent or only moved. No
   * total counts it, so a list that holds some says so: hundreds of
   * entries stood over a sum of a few of them (28 December 2026).
   */
  const apart = rows.filter((t) => t.type === "Spending" && t.total > 0 && costOf(t) === 0).length;
  const counted = rows.filter((t) => costOf(t) > 0).length;
  const ofThem = apart === 0 ? "" : ` over ${counted} of them, with ${apart} left out: old records that do not say whether the money was spent or only moved`;
  return [spent > 0 ? `spent **${money(spent)}**${ofThem}` : apart > 0 ? `nothing counted as spent: ${apart} ${apart === 1 ? "is an old record that does" : "are old records that do"} not say whether the money was spent or only moved` : "", came > 0 ? `came in **${money(came)}**` : "", moved > 0 ? `moved between accounts **${money(moved)}**` : ""].filter(Boolean).join(", ");
}

const inOrder = (rows: readonly Transaction[], order: ListAsk["order"]): Transaction[] =>
  [...rows].sort(
    order === "newest"
      ? newestFirst
      : order === "oldest"
        ? (a, b) => -newestFirst(a, b)
        : order === "largest"
          ? (a, b) => b.total - a.total || newestFirst(a, b)
          : (a, b) => a.total - b.total || newestFirst(a, b),
  );

/** How many lines a list in the chat holds. The Database shows the rest. */
const MOST = 12;

/** The same set as the Database shows it, or null where its filters cannot say it. */
export function setFilter(set: LedgerSet): { readonly filter: LedgerFilter; readonly query: string } | null {
  if (set.blank || set.filled) return null;
  const figure = (c: Centavos): string => `${Math.trunc(c / 100)}${c % 100 === 0 ? "" : `.${String(c % 100).padStart(2, "0")}`}`;
  return {
    filter: {
      type: set.type ?? "all",
      days: daysOf(set.from ?? "", set.to ?? ""),
      kind: set.item !== undefined ? `item:${[set.item, ...(set.also ?? [])].join("|")}` : set.category === "Bills" ? "bills" : set.category === "Subscriptions" ? "subscriptions" : "all",
      wallet: set.wallet ?? "all",
    },
    query: [set.over !== undefined ? `>${figure(set.over)}` : "", set.under !== undefined ? `<${figure(set.under)}` : ""].filter(Boolean).join(" "),
  };
}

export interface ListAnswer {
  readonly words: string;
  /** Entries left off the list, for the Database button. */
  readonly more: number;
}

export function listAnswer(ask: ListAsk, transactions: readonly Transaction[]): ListAnswer {
  const all = rowsIn(ask.set, transactions);
  if (all.length === 0) {
    const { from: _f, to: _t, when: _w, ...any } = ask.set;
    const last = ask.set.from ? rowsIn(any, transactions).sort(newestFirst)[0] : undefined;
    const said = setWords(ask.set, true);
    return { words: `There are no ${said}.${last ? ` The newest one on record:\n${entryLine(last)}` : ""}`, more: 0 };
  }
  if (ask.how === "count") {
    const by = new Map<string, number>();
    for (const t of all) by.set(t.type, (by.get(t.type) ?? 0) + 1);
    const sums = sumsOf(all);
    return {
      words: [
        `**${all.length} ${setWords(ask.set, all.length !== 1)}.**`,
        by.size > 1 ? [...by.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k}: ${n}`).join(", ") + "." : "",
        sums ? `In all, ${sums}.` : "",
      ]
        .filter(Boolean)
        .join(" "),
      more: 0,
    };
  }
  const sorted = inOrder(all, ask.order);
  const asked = ask.count === null ? sorted : sorted.slice(0, ask.count);
  const shown = asked.slice(0, Math.max(MOST, Math.min(ask.count ?? 0, 20)));
  const more = asked.length - shown.length;
  const which = ask.count === null ? "" : `${ask.order} `;
  const head = asked.length === 1 ? `**The ${which || "one "}${setWords(ask.set, false)}:**` : `**${asked.length === sorted.length && ask.count === null ? asked.length : `The ${asked.length}`} ${which}${setWords(ask.set, true)}.**`;
  const sums = asked.length > 1 ? sumsOf(asked) : "";
  return {
    words: [`${head}${sums ? ` In all, ${sums}.` : ""}`, "", ...shown.map(entryLine), more > 0 ? `\nAnd ${more} more, on the Database screen.` : ""].filter((l, i) => l !== "" || i === 1).join("\n"),
    more,
  };
}

/**
 * Every entry of a named set, for "delete all food entries in July". Only
 * when it says all of them, or names them in the plural, and something
 * narrows it: "delete everything" is never a set.
 */
export function readWholeSet(said: string, reference: ReferenceLists, asOf: IsoDate): LedgerSet | null {
  const t = said.trim();
  if (lastCount(t) !== null || /#\s*\d/.test(t) || !/\b(?:all|every|entries|transactions|transfers|expenses|purchases|records|rows)\b/i.test(t)) return null;
  const body = t.replace(/^\s*(?:(?:can|could)\s+you\s+|please\s+|pls\s+)?(?:delete|remove|erase|bin|discard|scrap|get\s+rid\s+of|restore|bring\s+back|recover|undelete)\b/i, " ");
  if (body === t) return null;
  const set = readLedgerSet(body, reference, asOf);
  return set && Object.values(set).some((v) => v !== undefined) ? set : null;
}

/**
 * "Delete the cheapest food", "edit the biggest expense in July", "remove my
 * first entry": one entry picked by its size or its age. It offered five
 * foods and left the owner to find the cheapest (22 December 2026 sweep).
 */
export function readPick(said: string, reference: ReferenceLists, asOf: IsoDate): ListAsk | null {
  const t = said.trim();
  const body = t.replace(/^\s*(?:(?:can|could)\s+you\s+|please\s+|pls\s+)?(?:delete|remove|erase|bin|discard|edit)\b/i, " ");
  if (body === t) return null;
  const one = body.replace(new RegExp(String.raw`(?<!\b${N}\s+)(?<!top\s+)\b(biggest|largest|highest|most\s+expensive)\b(?!\s+${N}\b)`, "i"), (w) => `1 ${w}`);
  const noun = NOUN.test(one) || /\bpurchases?\b/i.test(one) ? one : `${one} entry`;
  const ask = readListAsk(`show ${noun.trim()}`, reference, asOf);
  return ask && ask.order !== "newest" && ask.how === "list" ? ask : null;
}

/** The rows a pick means, in its order. */
export function pickedRows(ask: ListAsk, pool: readonly Transaction[]): Transaction[] {
  return inOrder(rowsIn(ask.set, pool), ask.order).slice(0, ask.count ?? 1);
}

/**
 * Record numbers said as numbers of entries: "#40", "entry 40 and 41",
 * "entries 40, 41 and 42". "Remove entry 40 and 41" found nothing. A figure
 * with no "#" and no "entry" before it is an amount, never a number.
 */
export function recordNumbersIn(said: string): number[] {
  const m = /(?:\b(?:entry|entries|records?|rows?|transactions?)\s*(?:nos?\.?|numbers?)?\s*|(?=#))((?:#?\s*\d{1,5}\s*(?:,|and|&|\+|at)\s*(?:entry\s+)?)*#?\s*\d{1,5})\b(?!\s*(?:pesos?|php|days?|weeks?|months?|\.\d))/i.exec(said);
  if (!m?.[1]) return [];
  // "Entry 150 food": a figure with more said after it may be the amount. "Entry 46 to 150", "entry 46 should be 150" is a number and what it becomes.
  const after = said.slice((m.index ?? 0) + m[0].length);
  if (!/#/.test(m[1]) && !/^\s*(?:[.,!?]|$|please|pls|po\b|from|in|on|to|into|as|should|was|is|again|and\s+(?:make|change|move|set|edit|delete|remove)|(?:amount|date|day|category|kind|item|wallet|account|description|notes?|title)\b)/i.test(after)) return [];
  return [...new Set([...m[1].matchAll(/\d{1,5}/g)].map((x) => Number(x[0])))].slice(0, 20);
}
