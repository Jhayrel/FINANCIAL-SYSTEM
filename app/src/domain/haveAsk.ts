/**
 * What is on their own lists: "which wallets do I have", "how many
 * categories do I have", "do I have a wallet called Gcash", "which account
 * has the most".
 *
 * Each of these was weighed as a purchase (24 December 2026: "It depends on
 * the price: up to about PHP 83,600.00 works"), since "have" is also said of
 * a coffee. A list a screen already lays out is asked for in the words its
 * own reader knows (`listQuestion`), so one list has one answer. How many
 * there are, whether a name is on one and which account holds the most are
 * worked out here.
 */
import { addDays, formatMedium } from "./dates";
import { stretchIn, withoutStretch } from "./figureAsk";
import { formatMoney, type Centavos } from "./money";
import type { IsoDate, ReferenceLists, Transaction } from "./types";

type ListOf = "wallets" | "savings" | "accounts" | "bills" | "subscriptions" | "categories" | "income" | "debts" | "goals";

/** How each list is said, the longer names first: "savings goals" are goals, "income categories" are income. */
const SAID_AS: readonly (readonly [ListOf, string])[] = [
  ["goals", String.raw`(?:savings?\s+)?goals?`],
  ["income", String.raw`income\s+(?:categor(?:y|ies)|types?|sources?|kinds?)|(?:sources?|kinds?|types?|categor(?:y|ies))\s+of\s+income`],
  ["categories", String.raw`(?:(?:spending|expense)\s+)?categor(?:y|ies)|(?:spending|expense)\s+(?:types?|kinds?)`],
  ["savings", String.raw`savings?(?:\s+accounts?)?`],
  ["wallets", String.raw`(?:spending\s+|e-?)?wallets?`],
  ["accounts", String.raw`(?:bank\s+|money\s+)?accounts?|banks?`],
  ["bills", String.raw`(?:monthly\s+|recurring\s+)?bills?`],
  ["subscriptions", String.raw`(?:monthly\s+)?(?:subscriptions?|subs)`],
  ["debts", String.raw`debts?|loans?|utang`],
];
const ANY_LIST = SAID_AS.map(([, w]) => w).join("|");
const listNamed = (words: string): ListOf | null => SAID_AS.find(([, w]) => new RegExp(`^(?:${w})$`, "i").test(words.trim()))?.[0] ?? null;

const LEAD = String.raw`^(?:(?:ok(?:ay)?|so|and|but|hey|also|now|please|pls|can\s+you|could\s+you|tell\s+me|show\s+me|list|remind\s+me)\b[\s,]*)*`;
const DO_I_HAVE = String.raw`(?:do|did)\s+(?:i|we)\s+(?:(?:still|currently|even|already|actually|really|now)\s+)*(?:have|got|own|keep|use)`;
const TAIL = String.raw`(?:\s+(?:right\s+now|now|today|currently|so\s+far|in\s+(?:total|all|(?:the|this|my)\s+(?:app|system|list|lists))|on\s+(?:the|my)\s+lists?|here|again|all|exactly|set\s+up|po|ba))*$`;

const flat = (said: string): string => said.trim().replace(/[’]/g, "'").replace(/\s+/g, " ").replace(/[?!.\s]+$/, "");

const WHAT_I_HAVE = new RegExp(String.raw`${LEAD}(?:what|which|ano(?:ng)?|alin(?:g)?)\s+(?:are\s+)?(?:all\s+)?(?:of\s+)?(?:the\s+|my\s+)?(${ANY_LIST})\s+(?:${DO_I_HAVE}|meron\s+ako)${TAIL}`, "i");
const WHAT_ARE_MY = new RegExp(String.raw`${LEAD}(?:what|which)\s+are\s+(?:all\s+)?(?:of\s+)?my\s+(${ANY_LIST})${TAIL}`, "i");

/** The words each list's own reader knows. Income's kinds have none, and are listed here. */
const ASKED_FOR: Readonly<Partial<Record<ListOf, string>>> = {
  wallets: "list my wallets",
  accounts: "show me all my accounts",
  bills: "list my bills",
  subscriptions: "list my subscriptions",
  categories: "list my categories",
  debts: "list my debts",
  goals: "show my goals",
};

/** "Do I have any debts", "may utang pa ba ako": the list, which says so when there is none. */
const ANY_OF = new RegExp(String.raw`${LEAD}(?:(?:do\s+i|have\s+i)\s+(?:(?:still|even|currently|already)\s+)*(?:have|got)\s+(?:any\s+|an?\s+)?|may(?:roon)?\s+(?:(?:ba|pa)\s+)*(?:akong\s+)?)(${ANY_LIST})(?:\s+(?:pa|ba|ako))*${TAIL}`, "i");
const ALL_I_HAVE = new RegExp(String.raw`${LEAD}(?:what|ano(?:ng)?)\s+(?:all\s+)?(?:do\s+i\s+(?:actually\s+|really\s+|still\s+)?have|meron\s+ako)${TAIL}`, "i");

/** "Which wallets do I have" as "list my wallets", or null when it asks something else. */
export function listQuestion(said: string): string | null {
  const t = flat(said);
  if (ALL_I_HAVE.test(t)) return "how much money do I have";
  const list = listNamed((WHAT_I_HAVE.exec(t) ?? WHAT_ARE_MY.exec(t) ?? ANY_OF.exec(t))?.[1] ?? "");
  return list ? (ASKED_FOR[list] ?? null) : null;
}

/* ── "The first", "the second one", of the accounts just listed ────────── */

const PLACES: readonly (readonly string[])[] = [["first", "1st", "una"], ["second", "2nd", "ikalawa", "pangalawa"], ["third", "3rd", "ikatlo", "pangatlo"], ["fourth", "4th"], ["fifth", "5th"], ["sixth", "6th"]];
const PLACE = new RegExp(
  String.raw`\b(from|to|into|in|with|using|and|sa)\s+(?:the\s+)?(${PLACES.flat().join("|")}|last)(?:\s+(?:one|wallet|account))?(?=\s*(?:$|[,.?!]|(?:to|into|from|and|now|please|pls|today|yesterday|then|for|plus|na|po)\b))`,
  "gi",
);

/**
 * "Transfer 500 from the first to the second", after an answer that listed
 * their accounts: the accounts in the order they were listed. It asked which
 * account the money left (24 December 2026). Anything else named by its
 * place is left to its own reader.
 */
export function placesAsNames(said: string, lastAnswer: string, accounts: readonly string[]): string {
  if (!new RegExp(PLACE.source, "i").test(said)) return said;
  const listed: string[] = [];
  for (const line of lastAnswer.split("\n")) {
    const at = /^\s*(?:[-*•]|\d+[.)]|\|)\s*\**\s*([^*:|]+?)\s*(?::|\*|\||$)/.exec(line)?.[1]?.trim().toLowerCase();
    const name = at ? accounts.find((a) => a.trim().toLowerCase() === at) : undefined;
    if (name && !listed.includes(name)) listed.push(name);
  }
  if (listed.length < 2) return said;
  return said.replace(PLACE, (whole: string, before: string, place: string) => {
    const at = place.toLowerCase() === "last" ? listed.length - 1 : PLACES.findIndex((p) => p.includes(place.toLowerCase()));
    return listed[at] ? `${before} ${listed[at]}` : whole;
  });
}

/* ── A kind or the transfers, by month ──────────────────────────────────── */

const esc = (w: string): string => w.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
const UNIT: Readonly<Record<string, string>> = { monthly: "month", weekly: "week", daily: "day", yearly: "year" };

/**
 * "Show my food by month", "food per month", "monthly transfers": a chart of
 * it. Income and spending as a whole have their own readers, and with a
 * figure in it "food per month 3000" is a limit or an entry.
 */
export function byMonthQuestion(said: string, kinds: readonly string[]): string | null {
  const t = flat(said);
  if (/\d/.test(t.replace(/\b20\d{2}\b/g, "")) || t.split(" ").length > 12) return null;
  const names = [...kinds].filter((k) => k.trim().length > 1).sort((a, b) => b.length - a.length);
  if (names.length === 0) return null;
  const name = `(${names.map(esc).join("|")}|transfers?)`;
  const lead = String.raw`${LEAD}(?:(?:show|give|see|view|display|let\s+me\s+see)\s+(?:me\s+)?)?(?:(?:my|the|all)\s+)*`;
  const over = String.raw`((?:\s+(?:in|for|of|over|during))?\s+(?:this\s+year|last\s+year|20\d{2}|the\s+(?:last|past)\s+(?:six|three|twelve)\s+months))?$`;
  const by = new RegExp(String.raw`${lead}${name}(?:\s+(?:spending|expenses?|costs?|payments?|bills?|entries))?\s+(?:by|per|each|every)\s+(month|week|day|year)${over}`, "i").exec(t);
  const monthly = by ? null : new RegExp(String.raw`${lead}(monthly|weekly|daily|yearly)\s+${name}(?:\s+(?:spending|expenses?|costs?|payments?))?${over}`, "i").exec(t);
  const [what, unit, when] = by ? [by[1]!, by[2]!.toLowerCase(), by[3]] : monthly ? [monthly[2]!, UNIT[monthly[1]!.toLowerCase()]!, monthly[3]] : [null, "", undefined];
  if (!what) return null;
  const known = /^transfers?$/i.test(what) ? "transfers" : (names.find((n) => n.toLowerCase() === what.replace(/\s+/g, " ").toLowerCase()) ?? what);
  return `chart my ${known} by ${unit}${when ? ` ${when.trim()}` : ""}`;
}

/* ── How many, is there one, and which holds the most ───────────────────── */

export type HaveAsk =
  | { readonly kind: "count"; readonly of: Exclude<ListOf, "debts" | "goals"> }
  | { readonly kind: "named"; readonly name: string; readonly of: ListOf | null }
  | { readonly kind: "top"; readonly of: "wallets" | "savings" | "accounts"; readonly least: boolean }
  | { readonly kind: "used"; readonly of: "wallets" | "accounts"; readonly least: boolean; readonly when?: { readonly from: IsoDate; readonly to: IsoDate; readonly name: string } | undefined };

const HIGH = String.raw`most|highest|biggest|largest|fullest|richest`;
const LOW = String.raw`least|lowest|smallest|emptiest|poorest|fewest`;
const HOW_MANY = new RegExp(String.raw`${LEAD}(?:how\s+many|ilan(?:g)?)\s+(?:different\s+|separate\s+)?(${ANY_LIST})(?:\s+(?:${DO_I_HAVE}|have\s+i(?:\s+got)?|are\s+there|meron\s+ako|ko))?${TAIL}`, "i");
const IS_THERE = new RegExp(String.raw`${LEAD}(?:do\s+i\s+(?:(?:still|already|even)\s+)*have|have\s+i\s+got|is\s+there|may\s+(?:ba\s+)?akong|meron\s+ba\s+akong)\s+(?:an?\s+|any\s+|my\s+|the\s+)?(.+?)${TAIL}`, "i");
const TOP = new RegExp(String.raw`${LEAD}(?:which|what|alin(?:g)?)(?:'s|\s+is)?\s+(?:of\s+)?(?:my\s+|the\s+)?(?:(${HIGH}|${LOW})\s+)?(${ANY_LIST})(?:\s+(?:has|have|holds?|got|is|with)\s+(?:the\s+)?(${HIGH}|${LOW})(?:\s+(?:money|balance|cash|pera|in\s+it|inside))*)?${TAIL}`, "i");
const MOST_OF_IT = /^(?:(?:ok(?:ay)?|so|and|but)\s+)*(?:where(?:'s|\s+is)?|nasaan|in\s+which\s+(?:wallet|account)\s+is)\s+(?:do\s+i\s+(?:keep|have)\s+)?(?:most|the\s+most|the\s+bulk|karamihan)\s+(?:of\s+|ng\s+)?(?:my\s+)?(?:money|cash|pera)(?:\s+ko)?(?:\s+(?:kept|held|now|right\s+now|at))*$/i;

/** "Which wallet do I use the most": how often, never what it holds. It was weighed as a purchase (24 December 2026). */
const USES = String.raw`(?:use|used|using|pay\s+(?:with|from)|paid\s+(?:with|from)|spend\s+(?:from|with)|spent\s+(?:from|with)|gamit\w*|ginagamit)`;
const USED = new RegExp(String.raw`${LEAD}(?:which|what|alin(?:g)?)(?:'s|\s+is)?\s+(?:of\s+)?(?:my\s+)?(wallets?|accounts?|banks?)\s+(?:(?:do|did|have|am)\s+)?(?:i|ko)?\s*(?:(?:really|actually)\s+)*(?:${USES}\s+(?:the\s+)?(?:(most|more|least|less)(?:\s+(?:often|of\s+all))?|(?:usually|often))|(?:usually|mostly|always|often)\s+${USES})${TAIL}`, "i");
const MOST_USED = new RegExp(String.raw`${LEAD}(?:what|which)?(?:'s|\s+is)?\s*(?:my\s+|the\s+)?(most|least)[\s-]+(?:often\s+)?used\s+(wallet|account|bank)${TAIL}`, "i");

export function readHaveAsk(said: string, lists: ReferenceLists, asOf?: IsoDate): HaveAsk | null {
  const t = flat(said);
  if (!t || t.length > 90 || /\n/.test(said)) return null;
  // "Which account did I use the most in december": that one question over the days it names (1 January 2027: no answer).
  const when = asOf ? stretchIn(t, asOf) : null;
  const bareUse = when ? flat(withoutStretch(t)) : "";
  const whole = when && (USED.test(bareUse) || MOST_USED.test(bareUse)) ? readHaveAsk(bareUse, lists) : null;
  if (when && whole?.kind === "used") return { ...whole, when };
  if (MOST_OF_IT.test(t)) return { kind: "top", of: "accounts", least: false };
  const used = USED.exec(t);
  if (used) return { kind: "used", of: /^wallet/i.test(used[1]!) ? "wallets" : "accounts", least: /^l/i.test(used[2] ?? "") };
  const mostUsed = MOST_USED.exec(t);
  if (mostUsed) return { kind: "used", of: /^wallet/i.test(mostUsed[2]!) ? "wallets" : "accounts", least: /^l/i.test(mostUsed[1]!) };
  const many = listNamed(HOW_MANY.exec(t)?.[1] ?? "");
  if (many && many !== "debts" && many !== "goals") return { kind: "count", of: many };
  // These two have no list of their own to ask for in other words.
  const asked = listNamed((WHAT_I_HAVE.exec(t) ?? WHAT_ARE_MY.exec(t) ?? ANY_OF.exec(t))?.[1] ?? "");
  if (asked === "income" || asked === "savings") return { kind: "count", of: asked };
  if (new RegExp(String.raw`${LEAD}(?:see\s+|view\s+)?(?:all\s+)?my\s+income\s+categor(?:y|ies)${TAIL}`, "i").test(t)) return { kind: "count", of: "income" };
  const top = TOP.exec(t);
  const rank = top?.[1] ?? top?.[3];
  const at = listNamed(top?.[2] ?? "");
  if (rank && (at === "wallets" || at === "savings" || at === "accounts")) return { kind: "top", of: at, least: new RegExp(`^(?:${LOW})$`, "i").test(rank) };
  const there = IS_THERE.exec(t)?.[1]?.trim();
  // "Do I have enough for my bills" is about the money, never a list's name.
  if (!there || /\d/.test(there) || /^(?:enough|sufficient)\b/i.test(there)) return null;
  const called = new RegExp(String.raw`^(${ANY_LIST})\s+(called|named|for|like)\s+(?:my\s+|the\s+)?["']?([a-z][\w&' -]{0,30}?)["']?$`, "i").exec(there) ?? null;
  if (called) {
    const of = listNamed(called[1]!);
    // "A loan for the car", "a wallet for savings": what it is for, never its name.
    return of === "debts" || of === "goals" || (/^for$/i.test(called[2]!) && (of === "wallets" || of === "savings" || of === "accounts")) ? null : { kind: "named", name: called[3]!.trim(), of };
  }
  const kinded = new RegExp(String.raw`^["']?([a-z][\w&' -]{0,30}?)["']?\s+(?:as\s+an?\s+)?(${ANY_LIST})$`, "i").exec(there);
  // "Any unpaid bills", "enough savings" ask about those, never for one by that name.
  if (kinded && !/^(?:any|enough|unpaid|late|overdue|due|open|active|other|more|new|old|upcoming|pending|separate|another|some|no|monthly|recurring|bank|joint|spending|good|bad|too\s+many)$/i.test(kinded[1]!)) {
    const of = listNamed(kinded[2]!);
    return of === "debts" || of === "goals" ? null : { kind: "named", name: kinded[1]!.trim(), of };
  }
  return onLists(there, lists) ? { kind: "named", name: there, of: null } : null;
}

const same = (a: string, b: string): boolean => {
  const base = (s: string): string => s.trim().toLowerCase().replace(/ies$/, "y").replace(/(?:es|s)$/, "");
  return a.trim().toLowerCase() === b.trim().toLowerCase() || base(a) === base(b);
};

/** The list a name is on, and how it is written there. */
function onLists(name: string, lists: ReferenceLists): { readonly name: string; readonly of: Exclude<ListOf, "accounts" | "debts" | "goals"> } | null {
  const each: readonly (readonly [Exclude<ListOf, "accounts" | "debts" | "goals">, readonly string[]])[] = [
    ["wallets", lists.wallets],
    ["savings", lists.savings],
    ["categories", lists.spendingTypes.map((k) => k.name)],
    ["bills", lists.bills],
    ["subscriptions", lists.subscriptions],
    ["income", lists.revenueCategories],
  ];
  for (const [of, names] of each) {
    const found = names.find((n) => same(n, name));
    if (found) return { name: found, of };
  }
  return null;
}

const row = (names: readonly string[]): string => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]!}`);
const n = (count: number, one: string, more = `${one}s`): string => `${count.toLocaleString("en-US")} ${count === 1 ? one : more}`;
const ONE_OF: Readonly<Record<Exclude<ListOf, "accounts" | "debts" | "goals">, string>> = {
  wallets: "spending wallets",
  savings: "savings accounts",
  categories: "spending categories",
  bills: "bills",
  subscriptions: "subscriptions",
  income: "kinds of income",
};

export interface HaveInput {
  readonly lists: ReferenceLists;
  readonly transactions: readonly Transaction[];
  readonly holds: (account: string) => Centavos;
  readonly asOf: IsoDate;
}

function countWords(of: Extract<HaveAsk, { kind: "count" }>["of"], { lists, holds }: HaveInput): string {
  const { wallets, savings, bills, subscriptions, revenueCategories } = lists;
  const kinds = lists.spendingTypes.map((k) => k.name);
  const lead = (names: readonly string[], one: string, more?: string): string => `**${n(names.length, one, more)}**${names.length > 0 ? `: ${row(names)}` : ""}.`;
  switch (of) {
    case "wallets":
      return `${lead(wallets, "spending wallet")}${savings.length > 0 ? ` Savings are apart from them: ${row(savings)}.` : ""}`;
    case "savings":
      return savings.length > 0
        ? `**${n(savings.length, "savings account")}, ${formatMoney(savings.reduce((s, a) => s + holds(a), 0))} in all.**\n${savings.map((a) => `- **${a}:** ${formatMoney(holds(a))}`).join("\n")}`
        : "**No savings account yet.** Add one on Settings, Accounts.";
    case "accounts":
      return `**${n(wallets.length + savings.length, "account")}**: ${n(wallets.length, "spending wallet")} (${row(wallets)})${savings.length > 0 ? ` and ${n(savings.length, "savings account")} (${row(savings)})` : ""}.`;
    case "bills":
      return bills.length > 0 ? lead(bills, "bill") : '**No bills yet.** To add one, say it, like "add Water as a bill".';
    case "subscriptions":
      return subscriptions.length > 0 ? lead(subscriptions, "subscription") : '**No subscriptions yet.** To add one, say it, like "add Netflix as a subscription".';
    case "income":
      return revenueCategories.length > 0 ? `${lead(revenueCategories, "kind of income", "kinds of income")} To add one, say it, like "add Freelance as an income category".` : '**No kinds of income yet.** To add one, say it, like "add Salary as an income category".';
    case "categories":
      return `${lead(kinds, "spending category", "spending categories")} Beside them: ${n(bills.length, "bill")}, ${n(subscriptions.length, "subscription")} and ${n(revenueCategories.length, "kind of income", "kinds of income")}.`;
  }
}

function namedWords(ask: Extract<HaveAsk, { kind: "named" }>, { lists, transactions, holds }: HaveInput): string {
  const found = onLists(ask.name, lists);
  const accounts = ask.of === "wallets" || ask.of === "savings" || ask.of === "accounts";
  if (!found) {
    const name = ask.name.replace(/^./, (c) => c.toUpperCase());
    if (accounts) return `**No.** None of your accounts is called ${name}. You have ${row([...lists.wallets, ...lists.savings])}. A new one is added on Settings, Accounts.`;
    const as = ask.of === "bills" ? `add ${name} as a bill` : ask.of === "subscriptions" ? `add ${name} as a subscription` : ask.of === "income" ? `add ${name} as an income category` : `add a category called ${name}`;
    return `**No.** ${name} is on none of your lists. To add it, say "${as}", and I make the card to approve.`;
  }
  const fits = ask.of === null || ask.of === found.of || (ask.of === "accounts" && (found.of === "wallets" || found.of === "savings"));
  const lead = fits ? `**Yes.** ${found.name} is one of your ${ONE_OF[found.of]}` : `**Not there.** ${found.name} is one of your ${ONE_OF[found.of]}`;
  if (found.of === "wallets" || found.of === "savings") return `${lead}, and holds ${formatMoney(holds(found.name))} now.`;
  const rows = transactions.filter((t) => t.item.trim().toLowerCase() === found.name.toLowerCase());
  const last = [...rows].sort((a, b) => b.date.localeCompare(a.date) || b.recordNumber - a.recordNumber)[0];
  return last ? `${lead}: ${n(rows.length, "entry", "entries")}, the last on ${formatMedium(last.date)} for ${formatMoney(last.amount)}.` : `${lead}, with no entry yet.`;
}

function topWords(ask: Extract<HaveAsk, { kind: "top" }>, { lists, holds }: HaveInput): string {
  const names = ask.of === "wallets" ? lists.wallets : ask.of === "savings" ? lists.savings : [...lists.wallets, ...lists.savings];
  if (names.length === 0) return ask.of === "savings" ? "**No savings account yet.** Add one on Settings, Accounts." : "**No account yet.** Add one on Settings, Accounts.";
  const held = names.map((name) => ({ name, value: holds(name) })).sort((a, b) => (ask.least ? a.value - b.value : b.value - a.value));
  const [first, next] = held;
  const all = held.reduce((s, h) => s + h.value, 0);
  const share = !ask.least && held.length > 1 && all > 0 && held.every((h) => h.value >= 0) ? `, ${Math.round((first!.value * 100) / all)}% of the ${formatMoney(all)} in ${ask.of === "accounts" ? "all of them" : ask.of === "savings" ? "savings" : "your wallets"}` : "";
  if (next && next.value === first!.value) return `**${row(held.filter((h) => h.value === first!.value).map((h) => h.name))} hold the ${ask.least ? "least" : "most"}, the same ${formatMoney(first!.value)} each.**`;
  const below = first!.value < 0 ? " It is below zero, so an entry is missing or has the wrong wallet." : "";
  const lines = held.length > 2 ? `\n${held.map((h) => `- **${h.name}:** ${formatMoney(h.value)}`).join("\n")}` : "";
  return `**${first!.name} holds the ${ask.least ? "least" : "most"}: ${formatMoney(first!.value)}**${share}.${below}${next ? ` Next is ${next.name}, ${formatMoney(next.value)}.` : ""}${lines}`;
}

/** How often each account is used: the entries that moved money in or out of it, and what was paid from it, since the first of this year. */
function usedWords(ask: Extract<HaveAsk, { kind: "used" }>, { lists, transactions, asOf }: HaveInput): string {
  const year = asOf.slice(0, 4);
  /*
   * In the first weeks of a year there is nothing in it to go by: "No entry
   * of 2027" answered a question about a habit on the 2nd of January. The
   * last ninety days are the habit then.
   */
  const early = !ask.when && asOf < `${year}-03-01`;
  const from = ask.when?.from ?? (early ? addDays(asOf, -89) : `${year}-01-01`);
  const until = ask.when && ask.when.to < asOf ? ask.when.to : asOf;
  const span = ask.when ? (/^since\b/i.test(ask.when.name) ? ask.when.name : ask.when.from === ask.when.to ? `on ${ask.when.name}` : `in ${ask.when.name}`) : early ? "over the last 90 days" : `so far in ${year}`;
  const since = transactions.filter((t) => t.date >= from && t.date <= until);
  const own = ask.of === "wallets" ? lists.wallets : [...lists.wallets, ...lists.savings];
  const seen = own
    .map((name) => ({
      name,
      n: since.filter((t) => t.fromWallet === name || t.toWallet === name).length,
      paid: since.filter((t) => t.type === "Spending" && t.fromWallet === name).reduce((s, t) => s + t.total, 0),
    }))
    .sort((a, b) => b.n - a.n || b.paid - a.paid || a.name.localeCompare(b.name));
  const used = seen.filter((a) => a.n > 0);
  if (used.length === 0) return `No entry ${span.replace(/^so far /, "")} moved money in or out of ${own.length === 1 ? own[0]! : `any of your ${ask.of}`} yet.`;
  const one = ask.least ? seen[seen.length - 1]! : seen[0]!;
  const most = [...used].sort((a, b) => b.paid - a.paid)[0]!;
  const lead = `**You use ${one.name} the ${ask.least ? "least" : "most"}: ${one.n === 0 ? "no entry" : one.n === 1 ? "1 entry" : `${one.n} entries`} ${span}.**`;
  const also = !ask.least && most.name !== one.name && most.paid > 0 ? ` By amount it is ${most.name}: ${formatMoney(most.paid)} was paid from it.` : "";
  return `${lead}${also}\n\n| Account | Entries | Paid from it |\n|---|---:|---:|\n${seen.map((a) => `| ${a.name} | ${a.n} | ${formatMoney(a.paid)} |`).join("\n")}`;
}

export function haveWords(ask: HaveAsk, input: HaveInput): string {
  if (ask.kind === "used") return usedWords(ask, input);
  return ask.kind === "count" ? countWords(ask.of, input) : ask.kind === "named" ? namedWords(ask, input) : topWords(ask, input);
}
