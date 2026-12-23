/**
 * Bills said in the chat: several paid in one message, and short messages
 * about a list of bills just given.
 *
 * 23 December 2026 sweep: "paid Netflix and Water" made one card, for one of
 * them, with the other in its description. Under "what bills are still due",
 * "pay the first one", "pay them all" and "when is the second one due" had no
 * answer, though the list was right above.
 *
 * Nothing here is guessed: an item is one on screen or one named, an amount is
 * what it cost last time, and the card says so before anything is saved.
 */
import { accountsIn } from "./betweenAccounts";
import { dayInWords, addDays } from "./dates";
import { formatMoney, parseAmount, type Centavos } from "./money";
import type { IsoDate } from "./types";

/** A bill as the app knows it this month. */
export interface KnownBill {
  readonly item: string;
  readonly amount: Centavos;
  readonly dueOn?: IsoDate | undefined;
  /** Its day has passed and it is not paid. */
  readonly late: boolean;
  readonly paid: boolean;
}

export interface BillsLists {
  /** Every bill and subscription, as the owner's lists name them. */
  readonly names: readonly string[];
  readonly accounts: readonly string[];
  readonly asOf: IsoDate;
}

export type BillsTalk =
  /** Cards for these, with the words that say from where or when. */
  | { readonly kind: "pay"; readonly items: readonly string[]; readonly tail: string }
  | { readonly kind: "ask"; readonly text: string }
  | { readonly kind: "say"; readonly words: string };

const esc = (w: string): string => w.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
/** Words of a bill's name that say nothing about which one it is. */
const COMMON = /^(?:home|bill|bills|plan|plans|monthly|service|payment|subscription|account|prepaid|postpaid|phone|premium|family|basic|plus)$/;

/** Every way a bill may be called: its whole name, or a word of it no other bill has. */
function calledAs(names: readonly string[]): readonly { readonly word: string; readonly item: string }[] {
  const words = (n: string): string[] => n.toLowerCase().split(/[^a-z0-9ñ]+/).filter((w) => w.length >= 4 && !COMMON.test(w));
  const all = names.flatMap((n) => {
    const own = words(n).filter((w) => names.filter((o) => words(o).includes(w)).length === 1);
    return [{ word: n.trim(), item: n }, ...own.filter((w) => w !== n.trim().toLowerCase()).map((word) => ({ word, item: n }))];
  });
  return all.filter((a) => a.word.length > 2).sort((a, b) => b.word.length - a.word.length);
}

/** "Ok", "yes, and", "please", "I just": before the verb, and nothing by themselves. */
const LEAD = String.raw`(?:(?:ok(?:ay)?|yes|yep|sure|and|also|then|now|so|please|pls|just|let'?s|let\s+me|i\s+want\s+to|i'?ll|i\s+will|i'?m\s+going\s+to|can\s+you|could\s+you|paki)\s*,?\s+)*(?:(?:i|we)\s+)?(?:(?:have|'ve|already|just|also)\s+)*`;
const PAYS = String.raw`(?:pay(?:ing)?|paid|payed|settled?|binayaran(?:\s+ko)?|nagbayad(?:\s+ako)?(?:\s+ng)?|bayad(?:an)?(?:\s+ko)?)`;
/** Said after what was paid: where from and when, which the card takes, and words that add nothing. */
const LITTLE = /\b(?:from|using|use|with|via|through|out\s+of|in|on|at|by|sa|gamit|my|the|account|wallet|too|also|please|pls|now|already|as\s+well|na|po|rin|din|today|yesterday|tomorrow|bukas|next\s+week|this\s+weekend|coming|this|next|tonight|this\s+morning|this\s+afternoon|this\s+evening|earlier|just\s+now|kahapon|kanina|ngayon|last\s+night)\b/gi;
const DAYS = /\b(?:last\s+|this\s+)?(?:mon|tues?|wednes|thurs?|fri|satur|sun)day\b|\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+\d{1,2}(?:st|nd|rd|th)?\b|\b\d{1,2}(?:st|nd|rd|th)\b|\b(?:a\s+|one\s+|two\s+|\d\s+)days?\s+ago\b/gi;

/** The words after what is paid, when they only say from where and when. Null for anything more: it is another message's. */
function tailOf(rest: string, accounts: readonly string[]): string | null {
  const said = rest.replace(/^[\s,]+/, "").replace(/[\s.!]+$/, "");
  const left = accountsIn(said, accounts)
    .reduce((l, a) => l.replace(new RegExp(`(?<![a-z0-9])${esc(a)}(?![a-z0-9])`, "ig"), " "), said)
    .replace(DAYS, " ")
    .replace(LITTLE, " ")
    .replace(/[^a-z0-9ñ]+/gi, " ")
    .trim();
  return left ? null : said;
}

/**
 * Bills to be paid on a day still to come: "pay Water on friday", "plan
 * Netflix and Water for friday", "I will pay Water tomorrow". Which day is the
 * caller's to read; "paid" is past, and so is nothing here. Null when anything
 * else is said with them.
 */
export function billsAhead(said: string, names: readonly string[]): readonly string[] | null {
  const t = said.trim().replace(/\s+/g, " ").replace(/[’]/g, "'").replace(/^i'll\b/i, "i will");
  if (!t || t.length > 160 || t.endsWith("?")) return null;
  const start = /^(?:(?:ok(?:ay)?|yes|sure|and|also|then|now|so|please|pls|just|let'?s|paki)\s*,?\s+)*(?:(?:i|we)\s+)?(?:(?:will|shall|must|should|need\s+to|have\s+to|want\s+to|(?:am\s+|'m\s+)?(?:going|planning)\s+to|plan\s+to|gonna)\s+)*(?:pay|settle|plan|schedule)(?:\s+(?:to\s+pay|for|on|off|the\s+payment\s+(?:of|for)))?\s+/i.exec(t);
  if (!start) return null;
  let rest = t.slice(start[0].length);
  if (!/\b(?:tomorrow|bukas|later|next\s+\w+|this\s+\w+|(?:mon|tues?|wednes|thurs?|fri|satur|sun)day|weekend|in\s+\w+\s+(?:days?|weeks?)|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d|\d{1,2}(?:st|nd|rd|th))\b/i.test(rest)) return null;
  const found: { readonly item: string; readonly at: number }[] = [];
  for (const c of calledAs(names)) {
    const re = new RegExp(`(?<![a-z0-9])${esc(c.word)}(?![a-z0-9])`, "i");
    const at = rest.search(re);
    if (at < 0) continue;
    // Blanked, not cut, so the places of the others stay as they were said.
    rest = rest.replace(re, (m) => " ".repeat(m.length));
    if (!found.some((f) => f.item === c.item)) found.push({ item: c.item, at });
  }
  if (found.length === 0) return null;
  const left = rest
    .replace(DAYS, " ")
    .replace(/\b(?:tomorrow|bukas|later|weekend|week|month|coming|next|this|the|my|for|and|both|bills?|subscriptions?|subs?|on|by|before|until|in|a|few|due|it|too|also|please|pls|morning|afternoon|evening|night|noon|pesos?|php|cash|from|with|using)\b/gi, " ")
    .replace(/(?:₱|php\s*)?\d[\d,]*(?:\.\d{1,2})?(?:st|nd|rd|th|k)?/gi, " ")
    .replace(/[^a-zñ]+/gi, " ")
    .trim();
  return left ? null : found.sort((a, b) => a.at - b.at).map((f) => f.item);
}

/** "Pay all my bills on friday", naming none: every one still open. The day is the caller's to read. */
export const allBillsAhead = (said: string): boolean =>
  billsAhead(said.replace(/\b(?:all\s+(?:of\s+)?)?(?:my|the|our)\s+(?:(?:rest\s+of\s+(?:my|the)|remaining|other|unpaid|monthly)\s+)?(?:bills?(?:\s+and\s+subscriptions?)?|subscriptions?(?:\s+and\s+bills?)?|dues)\b|\ball\s+bills\b/i, "allbillsofmine"), ["allbillsofmine"]) !== null;

export interface BillsPaid {
  readonly items: readonly string[];
  readonly tail: string;
  /** One figure said for all of them, or for each: "paid Netflix and Water 484", "300 each". */
  readonly figure?: { readonly amount: Centavos; readonly each: boolean } | undefined;
}

/**
 * "Paid Netflix and Water", "pay Netflix, Water and Home Internet from Cash":
 * two or more of the owner's bills, with no amount or one after them all. Null
 * for one bill, for a figure beside each (the entry reader splits those), and
 * for a question.
 */
export function billsPaidIn(said: string, lists: BillsLists): BillsPaid | null {
  const t = said.trim().replace(/\s+/g, " ").replace(/[’]/g, "'");
  if (!t || t.length > 200 || t.endsWith("?")) return null;
  const start = new RegExp(`^${LEAD}${PAYS}\\s+`, "i").exec(t);
  if (!start) return null;
  const called = calledAs(lists.names);
  if (called.length < 2) return null;
  const name = new RegExp(`^(?:(?:my|the|for|both|all)\\s+)*(?:${called.map((c) => esc(c.word)).join("|")})(?:'s)?(?:\\s+(?:bills?|subscriptions?|subs?|payment|account))?(?![a-z0-9])`, "i");
  const items: string[] = [];
  let rest = t.slice(start[0].length);
  for (;;) {
    const hit = name.exec(rest);
    if (!hit) break;
    const item = called.find((c) => new RegExp(`(?<![a-z0-9])${esc(c.word)}(?![a-z0-9])`, "i").test(hit[0]))?.item;
    if (!item) break;
    items.push(item);
    rest = rest.slice(hit[0].length);
    const joint = new RegExp(`^\\s*(?:,\\s*(?:and|&|plus|at|tsaka)?|and|&|\\+|plus|then|at|tsaka|as\\s+well\\s+as)\\s+(?:(?:i\\s+)?(?:also\\s+)?${PAYS}\\s+)?(?:also\\s+)?`, "i").exec(rest);
    if (!joint) break;
    // "Paid Netflix and lunch": what follows is no bill, so the message is not this one's.
    if (!name.test(rest.slice(joint[0].length))) return null;
    rest = rest.slice(joint[0].length);
  }
  const each = [...new Set(items)];
  if (each.length < 2) return null;
  const said1 = /^\s*(?:for\s+|,\s*|at\s+|worth\s+|:\s*)?(?:a\s+total\s+of\s+)?((?:₱|php\s*)?\d[\d,]*(?:\.\d{1,2})?\s*(?:k\b|pesos?\b|php\b)?)(?!\s*(?:st|nd|rd|th|days?|weeks?)\b)\s*(?:(each|apiece)|in\s+(?:all|total)|total|together|altogether|(?:for\s+)?both)?(?![a-z0-9])/i.exec(rest);
  const amount = said1 ? parseAmount(said1[1]!.replace(/\s*(?:pesos?|php)\b/gi, "").replace(/^php\s*/i, "")) : null;
  const tail = tailOf(said1 && amount ? rest.slice(said1[0].length) : rest, lists.accounts);
  return tail === null ? null : { items: each, tail, ...(said1 && amount ? { figure: { amount, each: Boolean(said1[2]) } } : {}) };
}

/**
 * "I paid all my bills except Water", "everything but Netflix and Water":
 * the ones left out, and the words after them. It made a card for the one not
 * paid (23 December 2026 sweep). Null when nothing is left out, or something
 * no bill is.
 */
export function billsExcept(said: string, lists: BillsLists): { readonly not: readonly string[]; readonly of: "bills" | "subscriptions" | "both"; readonly tail: string } | null {
  const t = said.trim().replace(/\s+/g, " ").replace(/[’]/g, "'");
  if (!t || t.length > 200 || t.endsWith("?")) return null;
  const m = new RegExp(`^${LEAD}${PAYS}\\s+(?:for\\s+)?((?:all|every|each|everything|the\\s+rest|lahat)\\b[^,]{0,40}?)\\s*,?\\s*(?:except(?:\\s+for)?|but(?:\\s+not)?|besides|other\\s+than|apart\\s+from|aside\\s+from|excluding|without|not|maliban\\s+sa|pwera(?:\\s+sa)?)\\s+(.+)$`, "i").exec(t);
  if (!m || !/\b(?:bills?|subscriptions?|subs|everything|dues|them|lahat|rest|all)\b/i.test(m[1]!)) return null;
  let rest = m[2]!;
  const not: string[] = [];
  for (const c of calledAs(lists.names)) {
    const re = new RegExp(`(?<![a-z0-9])${esc(c.word)}(?:'s)?(?:\\s+(?:bills?|subscriptions?|subs?))?(?![a-z0-9])`, "i");
    if (!re.test(rest)) continue;
    rest = rest.replace(re, " ");
    if (!not.includes(c.item)) not.push(c.item);
  }
  const tail = not.length > 0 ? tailOf(rest.replace(/(?:^|\s)(?:the|my|and|or|for|&|,)(?=\s|$)/gi, " ").replace(/\s+/g, " "), lists.accounts) : null;
  if (tail === null) return null;
  const [bills, subs] = [/\bbills?\b/i.test(m[1]!), /\b(?:subscriptions?|subs)\b/i.test(m[1]!)];
  return { not, of: bills === subs ? "both" : bills ? "bills" : "subscriptions", tail };
}

/**
 * "Paid Netflix and lunch 120", "lunch 120 and paid Netflix": a bill at its
 * usual amount beside an entry with an amount of its own. The figure went on
 * the bill, and the lunch into its description. Two messages, or null.
 */
export function billBesideEntry(said: string, lists: BillsLists): readonly string[] | null {
  const t = said.trim().replace(/\s+/g, " ").replace(/[’]/g, "'");
  if (!t || t.length > 200 || t.endsWith("?")) return null;
  const called = calledAs(lists.names);
  const any = called.map((c) => esc(c.word)).join("|");
  if (!any) return null;
  const bills = String.raw`(?:(?:my|the)\s+)?(?:${any})(?:\s+(?:bills?|subscriptions?|subs?))?`;
  const names = (text: string): readonly string[] => [...new Set(called.filter((c) => new RegExp(`(?<![a-z0-9])${esc(c.word)}(?![a-z0-9])`, "i").test(text)).map((c) => c.item))];
  const first = new RegExp(`^(${LEAD}${PAYS}\\s+)(${bills}(?:\\s*(?:,|and|&)\\s*${bills})*)\\s*(?:,|and|&|then|also|plus|tsaka)\\s+(?:(?:i\\s+)?(?:also\\s+)?)(.+)$`, "i").exec(t);
  // One figure, and it is after a thing that is no bill: "paid Netflix and water 418" is a question of its own.
  const own = (rest: string): boolean => names(rest).length === 0 && /[a-zñ]{3,}/i.test(rest.replace(LITTLE, " ")) && /^(?:(?!\d).)*\d[\d,.]*k?(?!.*\d)/i.test(rest);
  if (first && !/\d/.test(first[2]!) && own(first[3]!)) return [...names(first[2]!).map((n) => `paid ${n}`), first[3]!.trim()];
  const last = new RegExp(`^(.+?\\d[\\d,.]*k?(?:\\s+[^,]{0,30}?)?)\\s*(?:,|and|&|then|plus|tsaka)\\s+(?:and\\s+)?(${LEAD}${PAYS}\\s+)(${bills}(?:\\s*(?:,|and|&)\\s*${bills})*)\\s*[.!]*$`, "i").exec(t);
  if (last && !/\d/.test(last[3]!) && names(last[1]!).length === 0) return [last[1]!.trim(), ...names(last[3]!).map((n) => `paid ${n}`)];
  return null;
}

/**
 * The bills an answer put on screen, in the order it put them. A list or a
 * table counts wherever it is; bills only named in sentences do when the
 * answer was to a question about bills.
 */
export function billsListed(answer: string, bills: readonly KnownBill[], asked: boolean): readonly KnownBill[] {
  const at = (text: string, b: KnownBill): number => text.search(new RegExp(`(?<![a-z0-9])${esc(b.item)}(?![a-z0-9])`, "i"));
  const inOrder = (text: string, from: readonly KnownBill[]): KnownBill[] => from.filter((b) => at(text, b) >= 0).sort((a, b) => at(text, a) - at(text, b));
  const rows = answer.split("\n").filter((l) => /^\s*(?:[-*•|]|\d+[.)])\s*\S/.test(l)).join("\n");
  const listed = inOrder(rows, bills);
  if (listed.length > 0) return listed;
  return asked ? inOrder(answer, bills.filter((b) => !b.paid)) : [];
}

const NTH: Readonly<Record<string, number>> = { first: 0, "1st": 0, top: 0, second: 1, "2nd": 1, third: 2, "3rd": 2, fourth: 3, "4th": 3, fifth: 4, "5th": 4, sixth: 5, "6th": 5, seventh: 6, "7th": 6, eighth: 7, "8th": 7 };
const COUNT: Readonly<Record<string, number>> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8 };
const ORD = Object.keys(NTH).join("|");
const NUMBER = `${Object.keys(COUNT).join("|")}|[2-8]`;
const ONES = String.raw`(?:\s+(?:ones?|bills?|of\s+(?:them|those|these)|on\s+the\s+list|listed))?`;

/**
 * Which of the listed ones the words mean, and what is left after them:
 * "the first two from Cash" is two, and "from Cash".
 */
function chosen(said: string, listed: readonly KnownBill[], taken: readonly string[]): { readonly items: readonly KnownBill[]; readonly rest: string } | null {
  const open = listed.filter((b) => !b.paid);
  const take = (re: RegExp, pick: (m: RegExpExecArray) => readonly KnownBill[]): { items: readonly KnownBill[]; rest: string } | null => {
    const m = re.exec(said);
    if (!m) return null;
    const items = pick(m);
    return items.length > 0 ? { items, rest: said.slice(m[0].length) } : null;
  };
  const r = (body: string): RegExp => new RegExp(`^(?:the\\s+)?${body}(?![a-z0-9])`, "i");
  const count = (w: string): number => COUNT[w.toLowerCase()] ?? Number(w);
  const nth = (w: string): readonly KnownBill[] => (w.toLowerCase() === "last" ? listed.slice(-1) : listed.slice(NTH[w.toLowerCase()] ?? 99, (NTH[w.toLowerCase()] ?? 99) + 1));
  const bySize = [...open].sort((a, b) => b.amount - a.amount);
  const byDay = [...open].sort((a, b) => (a.dueOn ?? "9999").localeCompare(b.dueOn ?? "9999"));
  return (
    take(r(`first\\s+(${NUMBER})${ONES}`), (m) => listed.slice(0, count(m[1]!))) ??
    take(r(`last\\s+(${NUMBER})${ONES}`), (m) => listed.slice(-count(m[1]!))) ??
    take(r(`((?:${ORD}|last)(?:(?:\\s*,\\s*(?:and\\s+)?|\\s+(?:and|&)\\s+)(?:the\\s+)?(?:${ORD}|last))+)${ONES}`), (m) => m[1]!.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w in NTH || w === "last").flatMap(nth)) ??
    take(r(`(${ORD}|last)${ONES}`), (m) => nth(m[1]!)) ??
    take(r(`(?:number|no\\.?)\\s+(\\d)`), (m) => listed.slice(Number(m[1]) - 1, Number(m[1]))) ??
    take(r(`(?:late|overdue)${ONES}`), () => open.filter((b) => b.late)) ??
    take(r(`(?:biggest|largest|highest|most\\s+expensive)${ONES}`), () => bySize.slice(0, 1)) ??
    take(r(`(?:smallest|cheapest|lowest|least\\s+expensive)${ONES}`), () => bySize.slice(-1)) ??
    take(r(`(?:next|soonest|earliest|most\\s+urgent)${ONES}`), () => byDay.slice(0, 1)) ??
    take(r(`(?:rest|others?|remaining|other\\s+ones?)${ONES}`), () => open.filter((b) => !taken.includes(b.item))) ??
    take(new RegExp(`^(?:them\\s+all|all\\s+(?:of\\s+)?(?:them|those|these|it)|all\\s+(?:the\\s+)?(?:${NUMBER})(?:\\s+of\\s+them)?|both(?:\\s+of\\s+them)?|everything|all(?:\\s+(?:the\\s+)?(?:bills|ones))?|them|those|these)(?![a-z0-9])`, "i"), () => open) ??
    // "It" is the one bill just spoken of, and no list.
    (listed.length === 1 ? take(/^(?:it|that(?:\s+(?:one|bill))?|this(?:\s+(?:one|bill))?)(?![a-z0-9])/i, () => listed) : null)
  );
}

const names = (items: readonly KnownBill[]): string => (items.length < 2 ? (items[0]?.item ?? "") : `${items.slice(0, -1).map((b) => b.item).join(", ")} and ${items[items.length - 1]!.item}`);
const sum = (items: readonly KnownBill[]): Centavos => items.reduce((s, b) => s + b.amount, 0);

/** "due tomorrow", "late since Thursday, September 3", "paid". */
function dueWords(b: KnownBill, asOf: IsoDate): string {
  if (b.paid) return "already paid this month";
  if (!b.dueOn) return "with no day the app knows";
  if (b.late) return `late since ${dayInWords(b.dueOn)}`;
  return `due ${b.dueOn === asOf ? "today" : b.dueOn === addDays(asOf, 1) ? "tomorrow" : dayInWords(b.dueOn)}`;
}

/** Whether what the spending wallets hold covers these. They are kept back already, so nothing else changes. */
export function coversBills(items: readonly KnownBill[], holds: Centavos, asOf: IsoDate): string {
  const all = sum(items);
  const what = items.length === 1 ? `${items[0]!.item} comes` : `the ${items.length} come`;
  if (all <= holds)
    return `**Yes**: ${what} to ${formatMoney(all)} and your spending wallets hold ${formatMoney(holds)}, so ${formatMoney(holds - all)} is left after. Safe to spend already keeps ${items.length === 1 ? "it" : "them"} back, so paying ${items.length === 1 ? "it" : "them"} does not lower that.`;
  const fits: KnownBill[] = [];
  let left = holds;
  for (const b of [...items].sort((x, y) => (x.dueOn ?? "9999").localeCompare(y.dueOn ?? "9999"))) {
    if (b.amount > left) break;
    fits.push(b);
    left -= b.amount;
  }
  return `**Not ${items.length === 1 ? "yet" : "all of them"}**: ${what} to ${formatMoney(all)} and your spending wallets hold ${formatMoney(Math.max(0, holds))}, ${formatMoney(all - Math.max(0, holds))} short.${fits.length > 0 ? ` In the order they fall due, ${names(fits)} ${fits.length === 1 ? "fits" : "fit"}, with ${formatMoney(left)} left. ${dueWords([...items].filter((b) => !fits.includes(b)).sort((x, y) => (x.dueOn ?? "9999").localeCompare(y.dueOn ?? "9999"))[0]!, asOf).replace(/^\w/, (c) => c.toUpperCase())}: ${[...items].filter((b) => !fits.includes(b)).sort((x, y) => (x.dueOn ?? "9999").localeCompare(y.dueOn ?? "9999"))[0]!.item}.` : ""}`;
}

/**
 * A short message about the bills listed. `taken` are the ones a card already
 * waits for, so "the rest" is the others. Null when it is not about them.
 */
export function billsTalk(said: string, listed: readonly KnownBill[], lists: BillsLists & { readonly holds: Centavos; readonly taken?: readonly string[] | undefined }): BillsTalk | null {
  const t = said.trim().replace(/\s+/g, " ").replace(/[’]/g, "'").replace(/[?.!\s]+$/, "");
  if (!t || listed.length === 0 || t.split(" ").length > 16) return null;
  const taken = lists.taken ?? [];
  const open = listed.filter((b) => !b.paid);
  const pays = (items: readonly KnownBill[], rest: string): BillsTalk | null => {
    const tail = tailOf(rest, lists.accounts);
    if (tail === null || items.length === 0) return null;
    const due = items.filter((b) => !b.paid);
    if (due.length === 0) return { kind: "say", words: `${names(items)} ${items.length === 1 ? "is" : "are"} already recorded as paid this month, so there is nothing to add.` };
    return { kind: "pay", items: due.map((b) => b.item), tail };
  };
  const asks = said.trim().endsWith("?");

  // "Pay the first one", "I paid them all from Cash", "mark the second as paid", "the last one is paid".
  const verb = new RegExp(`^${LEAD}${PAYS}(?:\\s+(?:for|off))?\\s+(.+)$`, "i").exec(t);
  if (verb && !asks) {
    const which = chosen(verb[1]!, listed, taken);
    if (which) return pays(which.items, which.rest);
  }
  const marked = new RegExp(`^${LEAD}(?:mark|set|tag|count|log|record)\\s+(.+)$`, "i").exec(t);
  if (marked && !asks) {
    const which = chosen(marked[1]!, listed, taken);
    if (which && /^\s*(?:as\s+|to\s+)?(?:already\s+)?(?:paid|done|settled)\b/i.test(which.rest)) return pays(which.items, which.rest.replace(/^\s*(?:as\s+|to\s+)?(?:already\s+)?(?:paid|done|settled)\b/i, ""));
  }
  const told = !asks ? chosen(t.replace(/^(?:(?:and|also|so|ok(?:ay)?|yes)\s+)+/i, ""), listed, taken) : null;
  if (told && /^\s*(?:is|are|was|were)?\s*(?:already\s+|now\s+)?(?:paid|settled|bayad)\b/i.test(told.rest)) return pays(told.items, told.rest.replace(/^\s*(?:is|are|was|were)?\s*(?:already\s+|now\s+)?(?:paid|settled|bayad)\b/i, ""));

  const bare = t.replace(/^(?:(?:and|also|so|ok(?:ay)?|but|then)\s+)+/i, "");
  // "Can I pay them all", "is my money enough for the first two".
  const can = /^(?:(?:can|could)\s+i\s+(?:still\s+)?(?:pay|afford|cover|settle)|(?:do|will)\s+i\s+have\s+enough\s+(?:for|to\s+(?:pay|cover|settle))|(?:is|will)\s+(?:my|the)\s+(?:money|balance|cash)\s+(?:be\s+)?enough\s+(?:for|to\s+(?:pay|cover))|kaya\s+(?:ko\s+)?(?:ba(?:ng)?\s+)?(?:bayaran|pay))\s+(.+)$/i.exec(bare);
  if (can) {
    const which = chosen(can[1]!, listed, taken);
    const due = which?.items.filter((b) => !b.paid) ?? [];
    if (which && due.length > 0 && !which.rest.replace(/\b(?:now|today|this\s+month|at\s+once|right\s+away|on\s+time|all|together|in\s+full)\b/gi, "").trim()) return { kind: "say", words: coversBills(due, lists.holds, lists.asOf) };
  }
  // "When is the second one due", "when do I pay the last".
  const when = /^(?:when\s+(?:is|are|do\s+i\s+(?:have\s+to\s+|need\s+to\s+)?pay|should\s+i\s+pay)|what\s+(?:day|date)\s+is|kailan(?:\s+ang)?)\s+(.+)$/i.exec(bare);
  if (when) {
    const which = chosen(when[1]!, listed, taken);
    if (which && !which.rest.replace(/\b(?:due|supposed\s+to\s+be\s+paid|to\s+be\s+paid|paid|again|by)\b/gi, "").trim())
      return { kind: "say", words: which.items.map((b) => `${which.items.length > 1 ? "- " : ""}**${b.item}** is ${dueWords(b, lists.asOf)}, ${formatMoney(b.amount)} going by the last time.`).join("\n") };
  }
  // "And the third?", "what about the last one": the same said of it.
  const about = /^(?:(?:and|so|ok(?:ay)?|but|then)\s+(?:(?:what|how)\s+about\s+)?|(?:what|how)\s+about\s+)(.+)$/i.exec(t);
  const next = about ? chosen(about[1]!, listed, taken) : null;
  if (next && !next.rest.trim()) return { kind: "say", words: next.items.map((b) => `${next.items.length > 1 ? "- " : ""}**${b.item}** is ${dueWords(b, lists.asOf)}, ${formatMoney(b.amount)} going by the last time.`).join("\n") };
  // "How much are the first two", "how much in all".
  const much = /^(?:how\s+much(?:\s+(?:is|are|for|do|does|was|were|would|will))?|magkano(?:\s+(?:ang|yung))?|what\s+(?:is|are|do|does|would)|total(?:\s+(?:of|for))?|what'?s)\s+(.+)$/i.exec(bare);
  if (much) {
    const which = chosen(much[1]!.replace(/^(?:the\s+)?(?:total|sum)\s+(?:of|for)\s+/i, ""), listed, taken);
    const left = which?.rest.replace(/\b(?:come|cost|to|be|add(?:ed)?\s+up|together|combined|altogether|in\s+(?:all|total)|total|again|all)\b/gi, "").trim();
    if (which && left === "" && (which.items.length > 1 || /^(?:how\s+much|magkano|total)/i.test(bare)))
      return { kind: "say", words: which.items.length === 1 ? `**${formatMoney(which.items[0]!.amount)}** for ${which.items[0]!.item}, going by the last time, ${dueWords(which.items[0]!, lists.asOf)}.` : `**${formatMoney(sum(which.items))}**: ${which.items.map((b) => `${b.item} ${formatMoney(b.amount)}`).join(", ")}.` };
  }
  if (open.length > 1 && /^(?:(?:how\s+much|magkano)\s+(?:(?:is|are)\s+(?:it|that|they|those)\s+)?|what(?:'?s|\s+is)\s+(?:the\s+)?|the\s+)?(?:in\s+(?:all|total)|total|altogether|sum|all\s+(?:together|of\s+(?:it|them)))(?:\s+(?:of\s+(?:them|those|it)(?:\s+all)?|amount))?$/i.test(bare)) return { kind: "say", words: `**${formatMoney(sum(open))}** for the ${open.length} still to pay: ${open.map((b) => `${b.item} ${formatMoney(b.amount)}`).join(", ")}.` };
  // "Which one is the biggest", "which should I pay first", "are any of them late".
  if (open.length > 1) {
    const byDay = [...open].sort((a, b) => (a.dueOn ?? "9999").localeCompare(b.dueOn ?? "9999"));
    if (/^(?:which|what|alin)\s+(?:one\s+|bill\s+|of\s+(?:them|those)\s+)?(?:should\s+i\s+pay\s+first|do\s+i\s+pay\s+first|(?:is|comes)\s+(?:due\s+)?(?:first|next)|is\s+(?:the\s+)?(?:most\s+urgent|soonest|earliest|next)(?:\s+(?:one|bill))?)$/i.test(bare))
      return { kind: "say", words: `**${byDay[0]!.item}** first: ${formatMoney(byDay[0]!.amount)}, ${dueWords(byDay[0]!, lists.asOf)}. Then ${byDay[1]!.item}, ${dueWords(byDay[1]!, lists.asOf)}.` };
    if (/^(?:(?:which|what|alin)\s+(?:ones?\s+|bills?\s+|of\s+(?:them|those)\s+)?(?:is|are)\s+(?:already\s+)?(?:late|overdue)|(?:is|are)\s+(?:any|some|one)(?:\s+of\s+(?:them|those))?\s+(?:late|overdue)|any(?:\s+of\s+(?:them|those))?\s+late)$/i.test(bare)) {
      const late = open.filter((b) => b.late);
      return { kind: "say", words: late.length === 0 ? `None of them is late. The next is **${byDay[0]!.item}**, ${dueWords(byDay[0]!, lists.asOf)}.` : late.map((b) => `**${b.item}**: ${formatMoney(b.amount)}, ${dueWords(b, lists.asOf)}.`).join("\n") };
    }
    const size = /^(?:which|what|alin)\s+(?:one\s+|bill\s+|of\s+(?:them|those)\s+)?(?:is|was|costs?|ang)\s+(?:the\s+)?(?:(biggest|largest|highest|most(?:\s+expensive)?|pinakamalaki|pinakamahal)|(smallest|cheapest|lowest|least(?:\s+expensive)?|pinakamaliit|pinakamura))(?:\s+(?:one|bill))?$/i.exec(bare);
    if (size) {
      const ranked = [...open].sort((a, b) => (size[1] ? b.amount - a.amount : a.amount - b.amount));
      return { kind: "say", words: `**${ranked[0]!.item}**, ${formatMoney(ranked[0]!.amount)}, ${dueWords(ranked[0]!, lists.asOf)}. ${size[1] ? "Next" : "Then"} ${ranked[1]!.item}, ${formatMoney(ranked[1]!.amount)}.` };
    }
  }
  return null;
}
