/**
 * What a statement should hold, read from how it is asked for.
 *
 * The owner, 23 December 2026: "Food in cash only in may", "Interest in maya
 * only", "Interest in savings", "Transaction fees only", "Chrages in debt",
 * and the same by chat as on the screen. The chat could cut a statement once
 * (`withCut` in `exportAsk.ts`), so the first made everything in Cash, the
 * fees became the whole system as a spreadsheet, and "expense statement
 * without food" made the food and nothing else.
 *
 * It is read the way the pickers on Statements are pressed: what goes in, what
 * is left out of it, which accounts, which debts. Every name is one of the
 * owner's own, the longest first, so "Maya Credit" is the debt and never the
 * Maya account with a word left over. The months are read elsewhere
 * (`readExportAsk`) and skipped here, or May would be a word nobody knows.
 *
 * ── The other statements come first ──────────────────────────────────────
 *
 * When one of them says exactly what was asked, that one is made
 * (`asStatement`): "Maya statement" has the balance after every row, which a
 * choice of rows does not. A custom one is for what no other can say.
 *
 * ── A short reply ─────────────────────────────────────────────────────────
 *
 * Under a statement's card, "only food", "from cash", "without bills", "add
 * transport" change that part and leave the rest (`amendPick`). There every
 * word must be understood, or the reply is about something else.
 */

import { claimsOf, customContext, customName, customReader, isUnder, type CustomContext, type CustomPick } from "./customStatement";
import { pickFrom } from "./customFrom";
import { debtInScope, type StatementType } from "./statements";
import type { Debt } from "./debt";
import { PERIOD_WORDS } from "./ledgerList";
import { editsBetween } from "./nearly";
import type { IsoDate, ReferenceLists, Transaction } from "./types";

export interface ChoiceLists {
  readonly transactions: readonly Transaction[];
  readonly reference: ReferenceLists;
  readonly debts: readonly Debt[];
}

// ── What a phrase can be ───────────────────────────────────────────────────

type Part =
  /** Something that goes in: a kind, a bill, a source of income, or one of the app's own choices. */
  | { readonly as: "what"; readonly keys: readonly string[] }
  | { readonly as: "account"; readonly names: readonly string[] }
  | { readonly as: "debt"; readonly ids: readonly string[] }
  /** Words that are one thing or another by what is said beside them, and words that only say "all of them". */
  | { readonly as: "fees" | "charges" | "interest" | "payments" | "paidBack" | "received" | "savings" | "reserves" | "goals" | "loans" | "cards" | "debts" | "everyAccount" | "everything" | "when" | "skip" };

interface Hit {
  readonly at: number;
  readonly end: number;
  readonly part: Part;
  /** Between two of one length: a name in full, then a word of the app's, then a name said short. */
  readonly weight: number;
}

const what = (...keys: string[]): Part => ({ as: "what", keys });
const MOVES = ["between", "withdrawals", "sent"] as const;

/** The app's own choices, as they are said. Several words before one: the longest that fits is the one meant. */
const OWN: readonly (readonly [RegExp, Part])[] = [
  // The withdrawals show the fee on each beside what was taken out, so what they cost is their own total.
  [/(?:(?:cash|atm)\s+)?withdrawal\s+(?:fees?|charges?)|(?:atm|cash[\s-]?out)\s+(?:fees?|charges?)/g, what("withdrawals")],
  [/(?:transaction|transfer|service|convenience|delivery|handling|bank|cash[\s-]?in|gateway|system)\s+(?:fees?|charges?)/g, what("fees")],
  [/(?:late|annual|processing|overdue|lending|finance|financing|penalty)\s+(?:payment\s+)?(?:fees?|charges?)|penalt(?:y|ies)/g, what("charges")],
  [/fees?|bayad\s+sa\s+transaksyon/g, { as: "fees" }],
  [/charges?|charged/g, { as: "charges" }],
  [/(?:bank\s+)?interests?|tubo/g, { as: "interest" }],
  [/(?:(?:cash|atm)\s+)?(?:withdrawals?|withdrawn|withdrew|withdraws?)|cash[\s-]?outs?|cashed\s+out|taken\s+out\s+as\s+cash/g, what("withdrawals")],
  [/(?:(?:transfers?|moves?|money|moved)\s+)?between\s+(?:my|your|our)\s+(?:own\s+)?(?:accounts?|wallets?)|(?:own|internal)\s+transfers?/g, what("between")],
  [/(?:money\s+)?sent\s+(?:out|away|to\s+(?:others?|other\s+people|people|someone|somebody|friends?|family))|money\s+sen[dt](?:\s+to\s+(?:others?|other\s+people|people|someone))?|remittances?|padala/g, what("sent")],
  [/transfers?|transferred|money\s+moved/g, what(...MOVES)],
  [/(?:debts?|utang)\s+(?:re)?payments?|repayments?|instal?lments?|amorti[sz]ations?|hulog/g, what("repay")],
  [/(?:paid|pays|paying|gave)\s+me(?:\s+back)?|(?:paid|gave)\s+(?:it\s+)?back\s+to\s+me|collected|collections?/g, what("collect")],
  [/(?:paid|pay|gave|returned)\s+back/g, { as: "paidBack" }],
  [/payments?|paid|pay|binayad\w*|nagbayad/g, { as: "payments" }],
  [/on\s+behalf(?:\s+of\s+(?:others?|other\s+people|someone|people))?|(?:paid\s+)?for\s+other\s+people|abono/g, what("behalf")],
  [/(?:every\s?day|day[\s-]to[\s-]day|daily|ordinary)\s+(?:spending|expenses?|expenditures?|gastos|purchases?)/g, what("everyday")],
  [/spending|spent|spend|bought|purchased|expenses?|expenditures?|purchases?|gastos|gastusin|money\s+out/g, what("spending")],
  [/(?:i|we)\s+(?:have\s+|also\s+)?(?:received|earned)|natanggap|kinita/g, { as: "received" }],
  [/income|revenues?|earnings?|money\s+in|kita|sahod|sweldo/g, what("income")],
  [/bills?|bayarin/g, what("bills")],
  [/subscriptions?|subs/g, what("subscriptions")],
  [/savings?(?:\s+accounts?)?|ipon/g, { as: "savings" }],
  [/reserves?(?:\s+accounts?)?/g, { as: "reserves" }],
  [/(?:savings?\s+)?goals?(?:\s+accounts?)?/g, { as: "goals" }],
  [/(?:all|every|any|each)\s+(?:of\s+)?(?:my\s+|the\s+)?(?:accounts?|wallets?)/g, { as: "everyAccount" }],
  [/everything|lahat|all\s+of\s+it|all\s+(?:the\s+|my\s+)?(?:entries|transactions|rows|records)/g, { as: "everything" }],
  [/credit\s+(?:cards?|lines?)(?:\s+bills?)?/g, { as: "cards" }],
  [/loans?/g, { as: "loans" }],
  [/(?:all\s+|every\s+)?(?:debts?|utang|borrowings?|lenders?|credits?)|borrowed|lent|owed?|owes|inutang|hiniram|nahiram|pinahiram|pautang/g, { as: "debts" }],
  // Words that name nothing here: "cash flow" is not the Cash account, "load my statement" is not load bought.
  [/cash\s*flow|net\s+worth|load(?:\s+up)?\s+(?:me\s+)?(?:my|the|a|this|that)/g, { as: "skip" }],
  [/all[\s-]?time|(?:all\s+(?:the\s+)?|every\s+)years?|since\s+the\s+(?:start|beginning)/g, { as: "when" }],
  [/enero|pebrero|marso|abril|mayo|hunyo|hulyo|agosto|setyembre|oktubre|nobyembre|disyembre/g, { as: "when" }],
];

/** Names that are the app's own words: "Bills" the kind would make "bills" mean one bill. */
const APP_WORD = /^(?:account|statement|revenue|income|expenses?|spending|bills?|subscriptions?|transfers?|savings?|borrowed|utang|lent|credit|debts?|loans?|opening|interest|fees?|charges?|cash\s*flow)$/i;
/** Words many names share or every sentence about money uses, which never name one thing on their own. */
export const COMMON =
  /^(?:home|house|self|care|bank|money|online|other|others|random|plan|plans|monthly|yearly|weekly|daily|premium|basic|card|credit|loan|loans|debt|account|accounts|wallet|wallets|savings?|cash|payments?|transactions?|transfers?|interest|personal|fund|funds|goal|goals|reserve|reserved|hidden|work|side|bills?|fees?|needs|things|stuff|family|general|extra|main|with|from|your|line)$/i;

const escaped = (s: string): string => s.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
const bareOf = (name: string): string => name.replace(/\s*\([^)]*\)\s*$/, "").trim();
const words = (name: string): string[] => name.toLowerCase().split(/[^a-z0-9ñ]+/).filter(Boolean);

interface Name {
  readonly name: string;
  readonly part: Part;
  /** A bill or an account goes by a word of its own ("the internet" is Home Internet); a kind only by its first. */
  readonly byAnyWord: boolean;
  /** On the lists now. One closed since is still known by its whole name, and gives up its short one. */
  readonly live?: boolean;
}

/** Every name the owner has: what the lists hold and what the ledger does, so one since removed is still known. */
function namesOf(lists: ChoiceLists, ctx: CustomContext): Name[] {
  const kinds = new Map<string, { readonly name: string; readonly listed: Set<string>; readonly used: Set<string> }>();
  const put = (key: string, used: boolean): void => {
    const name = key.slice(key.indexOf(":") + 1).trim();
    if (name.length < 3 || APP_WORD.test(name) || name === "No kind") return;
    // A blank kind is called Unknown too: a name of theirs only when it is on their own list.
    if (name === "Unknown" && !lists.reference.spendingTypes.some((k) => k.name === name)) return;
    const at = kinds.get(name.toLowerCase()) ?? { name, listed: new Set<string>(), used: new Set<string>() };
    kinds.set(name.toLowerCase(), at);
    (used ? at.used : at.listed).add(key);
  };
  for (const k of lists.reference.spendingTypes) if (k.name !== "Transaction Fee" && k.name !== "Money Send") put(`kind:${k.name}`, false);
  for (const b of lists.reference.bills) put(`bill:${b}`, false);
  for (const s of lists.reference.subscriptions) put(`sub:${s}`, false);
  for (const r of lists.reference.revenueCategories) put(`in:${r}`, false);
  const accounts = new Set<string>([...lists.reference.wallets, ...lists.reference.savings]);
  for (const t of lists.transactions) {
    for (const key of claimsOf(t, ctx).keys()) if (key.includes(":")) put(key, true);
    for (const w of [t.fromWallet, t.toWallet]) if (w.trim()) accounts.add(w);
  }
  const debts = new Map<string, { readonly name: string; readonly ids: string[] }>();
  for (const d of lists.debts) {
    const at = debts.get(d.name.trim().toLowerCase()) ?? { name: d.name.trim(), ids: [] };
    at.ids.push(d.id);
    debts.set(d.name.trim().toLowerCase(), at);
  }
  return [
    ...[...accounts].map((name): Name => ({ name, part: { as: "account", names: [name] }, byAnyWord: true, live: lists.reference.wallets.includes(name) || lists.reference.savings.includes(name) })),
    ...[...kinds.values()].map((k): Name => {
      const keys = [...(k.used.size > 0 ? k.used : k.listed)];
      // Income called interest is Interest earned, as the picker offers it.
      const interest = keys.every((key) => key.startsWith("in:") && /\binterest\b/i.test(key));
      return { name: k.name, part: interest ? what("interest-in") : what(...keys), byAnyWord: keys.some((key) => /^(?:bill|sub):/.test(key)) };
    }),
    ...[...debts.values()].map((d): Name => ({ name: d.name, part: { as: "debt", ids: d.ids }, byAnyWord: false })),
  ].filter((n) => n.name.length >= 3);
}

/** What each name is looked for as, with the ways of saying it short that are nobody else's. */
function formsOf(names: readonly Name[]): { readonly text: string; readonly part: Part; readonly weight: number }[] {
  const uses = new Map<string, number>();
  for (const n of names) for (const w of new Set(words(n.name))) uses.set(w, (uses.get(w) ?? 0) + 1);
  const bare = new Map<string, number>();
  for (const n of names) bare.set(bareOf(n.name).toLowerCase(), (bare.get(bareOf(n.name).toLowerCase()) ?? 0) + 1);
  /*
   * "Savings Bank" with one open account of that name and four closed ones
   * is the open one. Shared by five, the short name was nobody's, and "how
   * much interest did it earn" was answered for another account whose name
   * is its first word (28 December 2026).
   */
  const open = new Map<string, number>();
  for (const n of names) if (n.live) open.set(bareOf(n.name).toLowerCase(), (open.get(bareOf(n.name).toLowerCase()) ?? 0) + 1);
  const itsOwn = (n: Name, short: string): boolean => bare.get(short) === 1 || (n.live === true && open.get(short) === 1);
  return names.flatMap((n) => {
    const out = [{ text: n.name, part: n.part, weight: 3 }];
    const short = bareOf(n.name);
    if (short.length >= 3 && short !== n.name && itsOwn(n, short.toLowerCase())) out.push({ text: short, part: n.part, weight: 2 });
    const parts = words(short);
    if (parts.length > 1) {
      for (const w of n.byAnyWord ? parts : parts.slice(0, 1)) {
        if (w.length >= 4 && uses.get(w) === 1 && !COMMON.test(w) && !/^\d+$/.test(w)) out.push({ text: w, part: n.part, weight: 1 });
      }
    }
    return out;
  });
}

/** A name as it is written, one of it or several: "gift" is Gifts, "grocery" is Groceries. */
function written(name: string): RegExp {
  const said = escaped(name.toLowerCase());
  if (/[a-z]{3}ies$/.test(said)) return new RegExp(`${said.slice(0, -3)}(?:ies|y)`);
  return new RegExp(/[a-z]{4}s$/.test(said) && !said.endsWith("ss") ? `${said}?` : `${said}(?:'?s|es)?`);
}

const all = (text: string, re: RegExp, part: Part, weight: number): Hit[] => {
  const out: Hit[] = [];
  const whole = new RegExp(`(?<![a-z0-9ñ])(?:${re.source})(?![a-z0-9ñ])`, "gi");
  for (let m = whole.exec(text); m; m = whole.exec(text)) out.push({ at: m.index, end: m.index + m[0].length, part, weight });
  return out;
};

/** Words around a request that say nothing about what goes in it. */
const FILLER = new Set(
  (
    "a an the this that these those it its is are was were be been do does did done has have had i i'd id i'm im we me us my mine our you your he she they them his her their " +
    "can could would will shall should may might must please pls plz po sige ok okay yes yeah yep sure hi hello hey thanks thank thx so then now again also too and or both plus with as well " +
    "to of in on at for from by into onto up out over about per via through using use used like instead rather else " +
    "make made making create generate build prepare produce give gimme send get got want wants need needs wanna let let's lets show see view list open print printed printable export exported download save put turn convert " +
    "file files version copy copies format form document documents pdf pdfs csv spreadsheet spreadsheets spread excel xlsx google sheet sheets statement statements report reports custom customized customised customize personalized " +
    "only just exact exactly specific specifically particular single one ones each every all any whole full complete total totals sum " +
    "what which who whose where when how much many went go goes going gone came come comes coming buy buys buying received receive earned earn got money cost costs " +
    "entry entries transaction transactions record records row rows item items thing things kind kinds type types category categories account accounts wallet wallets side part parts period date dates months month year years week weeks day days " +
    "new quick quickly fast clean simple detailed detail details breakdown summary combined together separate separately include included including add change not no without except excluding " +
    "ko mo na naman lang nga ng sa ang yung mga ito iyan yan pa at o ba gawa gawin gawan ka mo akin aking natin namin para lahat puro noong noon nung gamit mula hanggang buwan taon"
  ).split(" "),
);

/** Whether a word is one keystroke or two from another: a letter dropped, doubled or changed, or two neighbours swapped ("chrages"). */
function nearlyIs(word: string, meant: string): boolean {
  if (word.length < 5 || meant.length < 5) return false;
  if (editsBetween(word, meant, meant.length >= 8 ? 2 : 1) <= (meant.length >= 8 ? 2 : 1)) return true;
  if (word.length !== meant.length) return false;
  const at = [...word].findIndex((c, i) => c !== meant[i]);
  return at >= 0 && at < word.length - 1 && word.slice(0, at) + word[at + 1] + word[at] + word.slice(at + 2) === meant;
}

/** The app's words worth reading through a slip of the thumb. */
const SPELLED: readonly (readonly [string, Part])[] = [
  ["charges", { as: "charges" }],
  ["interest", { as: "interest" }],
  ["withdrawals", what("withdrawals")],
  ["withdrawal", what("withdrawals")],
  ["transfers", what(...MOVES)],
  ["transfer", what(...MOVES)],
  ["expenses", what("spending")],
  ["expense", what("spending")],
  ["spending", what("spending")],
  ["income", what("income")],
  ["revenue", what("income")],
  ["subscriptions", what("subscriptions")],
  ["subscription", what("subscriptions")],
  ["savings", { as: "savings" }],
];
/** One keystroke from a word above or from a name somebody has ("later" and Water, "other" and Mother), and meaning itself. */
const ITSELF = new Set(
  "charged change changes expensive sending incomes interested interesting savings saving saving's later after other others never there where these those right might night light until still since while again close clean start stop wrong maybe thing think".split(" "),
);

// ── What was said, place by place ──────────────────────────────────────────

/** Where the words that leave something out are, and how far each one reaches. */
const OUT =
  /\b(?:except(?:ing)?(?:\s+for)?|exclud(?:e|es|ing)|without|but\s+not|and\s+not|not\s+(?:including|counting)|other\s+than|aside\s+from|apart\s+from|besides|minus|leav(?:e|ing)\s+out|tak(?:e|ing)\s+out|remov(?:e|ing)|drop(?:ping)?|(?:all|everything|anything)\s+but|maliban\s+sa|bukod\s+sa|hindi\s+kasama(?:\s+ang)?|walang|wala\s+ang)\b|\bw\/o\b|\b(?:no|not)(?=\s+[a-z])/gi;
const LITTLE = String.raw`(?:(?:the|my|any|all|for|of|from|in|on|sa|ang|yung|mga|anything|those|paid|also|both)\s+)*`;
const FIRST_OUT = new RegExp(String.raw`^[\s:]*${LITTLE}$`, "i");
const NEXT_OUT = new RegExp(String.raw`^\s*(?:,|(?:,\s*)?(?:and|or|nor|&|\+|plus|at|o))\s*${LITTLE}$`, "i");
/** Two things named as a pair: "bills and water", not "the water bill". */
const JOINED = /^[\s,]*(?:and|&|\+|plus|with|together\s+with|including|as\s+well\s+as|at|saka)\s+(?:(?:my|the|all|any)\s+)*$/i;

type Way = "in" | "out";
interface Said extends Hit {
  readonly way: Way;
}

interface Heard {
  readonly text: string;
  readonly said: readonly Said[];
  /** The words nothing here explains. */
  readonly left: readonly string[];
}

function hear(typed: string, lists: ChoiceLists, ctx: CustomContext): Heard {
  const text = typed.toLowerCase().replace(/[\u2018\u2019`]/g, "'");
  const names = namesOf(lists, ctx);
  const forms = formsOf(names);
  const found: Hit[] = [
    ...forms.flatMap((f) => all(text, written(f.text), f.part, f.weight)),
    ...OWN.flatMap(([re, part]) => all(text, re, part, 2)),
    ...all(text, PERIOD_WORDS, { as: "when" }, 2),
  ];
  const kept: Hit[] = [];
  const free = (h: Hit): boolean => kept.every((k) => h.end <= k.at || h.at >= k.end);
  for (const h of found.sort((a, b) => b.end - b.at - (a.end - a.at) || b.weight - a.weight || rank(a.part) - rank(b.part))) if (free(h)) kept.push(h);

  // What is left, word by word: a slip of the thumb is read as what it nearly is, anything else is kept as unknown.
  const outs = [...text.matchAll(OUT)].map((m) => ({ at: m.index, end: m.index + m[0].length, one: /^(?:no|not)$/i.test(m[0]) }));
  const left: string[] = [];
  for (const m of text.matchAll(/[a-z0-9ñ][a-z0-9ñ'-]*/gi)) {
    const at = m.index;
    const word = m[0];
    const end = at + word.length;
    if (!free({ at, end, part: { as: "skip" }, weight: 0 }) || outs.some((o) => at >= o.at && end <= o.end)) continue;
    if (FILLER.has(word) || FILLER.has(word.replace(/'s$/, ""))) continue;
    const meant = ITSELF.has(word) ? [] : [...SPELLED.filter(([w]) => nearlyIs(word, w)).map(([, part]) => part), ...forms.filter((f) => !/\s/.test(f.text) && nearlyIs(word, f.text.toLowerCase())).map((f) => f.part)];
    const one = [...new Map(meant.map((p) => [JSON.stringify(p), p])).values()];
    if (one.length === 1) kept.push({ at, end, part: one[0]!, weight: 1 });
    else left.push(word);
  }

  kept.sort((a, b) => a.at - b.at);
  const out = new Set<Hit>();
  for (const o of outs) {
    let from = o.end;
    for (const h of kept.filter((k) => k.at >= o.end && k.part.as !== "when" && k.part.as !== "skip")) {
      const gap = text.slice(from, h.at);
      if (!(from === o.end ? FIRST_OUT : NEXT_OUT).test(gap)) break;
      out.add(h);
      // "Not food, transport" says what it should be after the comma; "without food, transport" goes on leaving out.
      if (o.one) break;
      from = h.end;
    }
  }
  return { text, said: kept.map((h) => ({ ...h, way: out.has(h) ? "out" : "in" })), left };
}

/** Of one word that is two things: the account, then the kind, then the person. */
const rank = (p: Part): number => (p.as === "account" ? 0 : p.as === "what" ? 1 : 2);

// ── What it comes to ───────────────────────────────────────────────────────

interface Parts {
  readonly what: readonly string[];
  readonly except: readonly string[];
  readonly accounts: readonly string[];
  /** The accounts said to be left out. */
  readonly notIn: readonly string[];
  readonly debts: readonly string[];
  /** Said to be all of them, which takes a choice off again. */
  readonly everything: boolean;
  readonly everyAccount: boolean;
  readonly everyDebt: boolean;
}

const WHOLE = new Set(["spending", "income", "everyday", "bills", "subscriptions"]);
const OF_DEBT = new Set(["draw", "repay", "lend", "collect", "behalf", "charges", "interest-out"]);
const asksOfDebt = (k: string): boolean => OF_DEBT.has(k);
/** Everything that is done on a debt, for the debts beside something else. */
const ON_A_DEBT = ["draw", "repay", "lend", "collect", "charges", "interest-out"] as const;
const uniq = <T>(xs: readonly T[]): T[] => [...new Set(xs)];

/** `ofDebt`: the choice being changed is of a debt already, so "only my loan" says which, and "add interest" is that one's. */
function partsOf(heard: Heard, lists: ChoiceLists, ctx: CustomContext, ofDebt: "owed" | "lent" | "" = ""): Parts {
  const { text } = heard;
  const has = (as: Part["as"]): boolean => heard.said.some((h) => h.part.as === as);
  const debtSaid = has("debt") || has("loans") || has("cards") || has("debts");
  const accountSaid = has("account") || has("savings") || has("reserves") || has("goals") || has("everyAccount");
  const earned = /\b(?:earn(?:ed|s|ings)?|receiv(?:ed|e)|gained|credited|kinita|kumita)\b/.test(text);
  // "Add interest" under a debt's statement is that debt's, unless the words say it was earned.
  const aboutDebt = debtSaid || (ofDebt && !accountSaid && !earned);
  const uses = (key: string): boolean => lists.transactions.some((t) => claimsOf(t, ctx).has(key));

  const debtsNamed = uniq(heard.said.flatMap((h) => (h.way === "in" && h.part.as === "debt" ? h.part.ids : [])));
  const owedToThem = debtsNamed.length > 0 && debtsNamed.every((id) => lists.debts.find((d) => d.id === id)?.kind === "receivable");

  /** What a word that depends on the rest is here. */
  const keysOf = (h: Said): readonly string[] => {
    switch (h.part.as) {
      case "what":
        return h.part.keys;
      case "fees":
        // "Fees on my loan" are the lender's; every other fee is what a move or a purchase cost.
        return aboutDebt ? ["charges"] : ["fees"];
      case "received":
        // "What I received from Ana" is what they paid back; from a lender, what was borrowed.
        return debtsNamed.length === 0 ? ["income"] : owedToThem ? ["collect"] : ["draw"];
      case "charges":
        return aboutDebt ? ["charges"] : accountSaid ? ["fees"] : uses("charges") || !uses("fees") ? ["charges"] : ["fees"];
      case "interest": {
        const paid = /\b(?:pa(?:id|y|ying)|binayad\w*|nagbayad)\b/.test(text);
        const added = /\b(?:charged|added)\b/.test(text);
        // What a lender adds is often interest by another name, so only "interest I paid" leaves it out.
        const owed = paid && !added ? ["interest-out"] : ["interest-out", "charges"];
        if (aboutDebt) return has("savings") || earned ? ["interest-in", ...owed] : owed;
        if (!earned && added) return owed;
        return !earned && paid && uses("interest-out") ? ["interest-out"] : ["interest-in"];
      }
      default:
        return [];
    }
  };

  const first = heard.said.map((h) => ({ h, keys: keysOf(h) })).filter((x) => x.keys.length > 0);
  /*
   * "Payments to Maya Credit", "what I paid back": the payments, when nothing
   * else is named that was paid ("the interest I paid", "bills paid from cash").
   */
  const back = aboutDebt || has("paidBack");
  const paidOnly =
    first.some((x) => x.h.way === "in") || !(back || /\b(?:i|we)\s+(?:have\s+|already\s+)?paid\b/.test(text))
      ? []
      : heard.said.filter((h) => h.part.as === "payments" || h.part.as === "paidBack").slice(0, 1).map((h) => ({ h, keys: [!back ? "spending" : owedToThem || (ofDebt === "lent" && debtsNamed.length === 0) ? "collect" : "repay"] }));
  const named = [...first, ...paidOnly];
  const into = named.filter((x) => x.h.way === "in");
  /*
   * "Food expenses", "the water bill", "expense statement for food" name the
   * food and the water: the whole part is only the sheet they are on. "Bills
   * and water" names the bills, and water is one of them.
   */
  const dropped = new Set<(typeof named)[number]>();
  for (const w of into) {
    if (!w.keys.every((k) => WHOLE.has(k))) continue;
    for (const u of into) {
      if (u === w || !u.keys.every((k) => w.keys.some((part) => isUnder(k, part)))) continue;
      const [a, b] = w.h.at < u.h.at ? [w, u] : [u, w];
      dropped.add(JOINED.test(text.slice(a.h.end, b.h.at)) ? u : w);
    }
  }

  const savings = ctx.savings;
  /** By what each account is; by its name where the lists do not say. */
  const ofKind = (kind: "reserve" | "goal"): string[] => {
    const known = savings.filter((a) => lists.reference.accountKinds?.[a] === kind);
    return known.length > 0 ? known : savings.filter((a) => new RegExp(`\\b${kind}`, "i").test(a));
  };
  /** "Cash in Wallet B" is the money in it, not the Cash account beside it. */
  const onlyMoney = (h: Said): boolean => {
    const next = heard.said.find((n) => n.at >= h.end && (n.part.as === "account" || n.part.as === "savings"));
    return /^cash$/.test(text.slice(h.at, h.end)) && next !== undefined && /^\s+(?:in|on|inside|sa)\s+(?:my\s+|the\s+)?$/.test(text.slice(h.end, next.at));
  };
  const accountsIn = (h: Said): readonly string[] => {
    switch (h.part.as) {
      case "account":
        return onlyMoney(h) ? [] : h.part.names;
      case "savings":
        return savings;
      case "reserves":
        return ofKind("reserve");
      case "goals":
        return ofKind("goal");
      default:
        return [];
    }
  };
  const accountsOf = (way: Way): string[] =>
    uniq(heard.said.filter((h) => h.way === way).flatMap((h) => accountsIn(h)));
  const formIds = (as: "loans" | "cards"): string[] => {
    const want = as === "loans" ? "term-loan" : "credit-line";
    return lists.debts.filter((d) => d.kind === "payable" && (d.form ?? "credit-line") === want).map((d) => d.id);
  };
  const notIn = accountsOf("out");
  const inside = accountsOf("in").filter((a) => !notIn.includes(a));
  const known = uniq([...lists.reference.wallets, ...savings, ...lists.transactions.flatMap((t) => [t.fromWallet, t.toWallet])]).filter((a) => a.trim() !== "");
  const chosen = uniq(into.filter((x) => !dropped.has(x)).flatMap((x) => x.keys));
  // "Debts and food": everything on a debt beside the food, which "food debts" would not say.
  const beside = heard.said.some((h, i) => {
    if (h.way === "out" || !["debts", "loans", "cards"].includes(h.part.as)) return false;
    const [before, after] = [heard.said[i - 1], heard.said[i + 1]];
    return (before && JOINED.test(text.slice(before.end, h.at))) || (after && JOINED.test(text.slice(h.end, after.at)));
  });
  const goesIn = beside && chosen.length > 0 && !chosen.some(asksOfDebt) ? [...chosen, ...ON_A_DEBT] : chosen;
  /*
   * "Everything, with my debts" is everything, the debts an example of it.
   * "Everything in cash" and "everything except food" are a part.
   */
  const every = heard.said.find((h) => h.part.as === "everything");
  const next = every && heard.said.find((h) => h.at >= every.end && h.part.as !== "when" && h.part.as !== "skip");
  const everything = every !== undefined && (!next || /^\s*(?:[,:(]|and\b|including\b|even\b|with\b|plus\b|like\b|such\s+as\b|pati\b|kasama\b)/i.test(text.slice(every.end, next.at)));
  // "Charges on my loan" are the loans'; "my loan statement" is everything borrowed, as it always was.
  const ofOne = ofDebt !== "" || goesIn.some(asksOfDebt);
  const debts = uniq([
    ...debtsNamed,
    ...(ofOne && debtsNamed.length === 0 ? heard.said.flatMap((h) => (h.way === "in" && (h.part.as === "loans" || h.part.as === "cards") ? formIds(h.part.as) : [])) : []),
  ]);
  return {
    what: goesIn,
    except: uniq(named.filter((x) => x.h.way === "out").flatMap((x) => x.keys)).filter((k) => !goesIn.includes(k)),
    // Every account but one is the rest of them by name.
    accounts: inside.length > 0 ? inside : notIn.length > 0 ? known.filter((a) => !notIn.includes(a)) : [],
    notIn,
    debts,
    everything,
    everyAccount: has("everyAccount"),
    everyDebt: has("debts"),
  };
}

/** The parts as a choice, with a debt named beside something that is not of one counted as everything on it. */
function pickOf(p: Parts, debts: readonly Debt[]): CustomPick {
  const mixed = p.debts.length > 0 && p.what.length > 0 && !p.what.some(asksOfDebt);
  const lent = p.debts.every((id) => debts.find((d) => d.id === id)?.kind === "receivable");
  const whatIn = mixed ? [...p.what, ...(lent ? ["lend", "collect"] : ["draw", "repay", "charges", "interest-out"])] : p.what;
  const except = p.except.filter((k) => whatIn.length === 0 || k === "fees" || whatIn.some((part) => isUnder(k, part)));
  return { what: whatIn, accounts: p.accounts, debts: p.debts, ...(except.length > 0 ? { except } : {}) };
}

const same = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x) => b.includes(x));
/** Whether two choices are the same one, in whatever order each was made. */
export const samePick = (a: CustomPick, b: CustomPick): boolean =>
  same(a.what, b.what) && same(a.except ?? [], b.except ?? []) && same(a.accounts, b.accounts) && same(a.debts, b.debts);

export interface Choice {
  readonly pick: CustomPick;
  /** All of it was asked for, so a name beside it is an example and not a choice. */
  readonly everything: boolean;
  /** One sentence for the reply, when part of what was said cannot be followed. */
  readonly aside: string;
}

const REASON = /\b(?:because|since\s+(?:i|we|my)\b|so\s+(?:that|i\s+can)|kasi|dahil|para\s+(?:makita|malaman))/i;
/** A sentence with the reason in it taken out: what goes in a statement is never in "because I spent too much on food". */
function withoutReason(line: string): string {
  const at = line.search(REASON);
  if (at < 0) return line;
  return /\w/.test(line.slice(0, at)) ? line.slice(0, at) : line.slice(at).replace(/^[^,]*,?/, "");
}

/**
 * The words a statement is read from: the request, with what was said ahead of
 * it only when it points back there ("make it a statement"), and without the
 * phrases that name nothing. "I paid water from cash yesterday. Export my july
 * statement" is July's, not the water's.
 */
export function wordsOf(said: string): string {
  const { asked, before } = requestIn(said);
  const text = before && refersBack(asked, before) ? `${before} ${asked}` : asked;
  return text.replace(/\bcash\s*flow\b|\bnet\s+worth\b|\bload(?:\s+up)?\s+(?:me\s+)?(?=(?:my|the|a|this|that)\b)/gi, " ");
}

/** The request itself, and what was said ahead of it. */
function requestIn(said: string): { readonly asked: string; readonly before: string } {
  const lines = said.split(/(?<=[.!?])\s+|\n+|,\s*(?=(?:now|then|and\s+then|after\s+that)\b)/i).map(withoutReason);
  const first = lines.findIndex((l) => /\b(?:export|download|backup|csv|spreadsheet|excel|pdf|statements?|print|file)\b/i.test(l));
  return first > 0 ? { asked: lines.slice(first).join(" "), before: lines.slice(0, first).join(" ") } : { asked: lines.join(" "), before: "" };
}
/** Whether "make it a statement" is about what was said ahead of it, and "export my july statement" about itself. */
const refersBack = (asked: string, before: string): boolean =>
  /\b(?:it|that|this|those|these|them|iyan|yan|ito)\b/i.test(asked) ||
  (!new RegExp(PERIOD_WORDS.source, "i").test(asked) &&
    !/\b(?:i|we)\s+(?:just\s+|already\s+|also\s+)?(?:paid|bought|spent|sent|got|received|withdrew|borrowed|lent|transferred|moved|earned|ordered|ate)\b/i.test(before));

/** The name nothing here goes by, when it is said where a name goes. */
function unknownIn(heard: Heard): string {
  const where = [
    /\b(?:from|using|via|through|into|in|at|gamit(?:\s+ang)?|sa)\s+(?:my\s+|the\s+)?((?:(?:wallet|account)\s+)?([a-z][\w'-]*))/gi,
    /\b(?:statements?|pdf|csv|spreadsheet|excel|export|download|print)\s+(?:of|for|on|about)\s+(?:my\s+|the\s+|all\s+)*(([a-z][\w'-]*))/gi,
    /\b(([a-z][\w'-]*))\s+(?:only\s+)?statement\b/gi,
  ];
  for (const re of where) for (const m of heard.text.matchAll(re)) if (m[1] && m[2] && heard.left.includes(m[2])) return m[1];
  return "";
}

/**
 * "Transfers from Wallet B to savings": a statement shows whole accounts, not
 * one direction, so it is of the side fewer transfers touch, and says so.
 */
function routeIn(heard: Heard, lists: ChoiceLists, ctx: CustomContext): { readonly from: readonly string[]; readonly to: readonly string[] } | null {
  const ends = heard.said.filter((h) => h.way === "in" && (h.part.as === "account" || h.part.as === "savings"));
  const names = (h: Said): readonly string[] => (h.part.as === "account" ? h.part.names : ctx.savings);
  for (const [i, a] of ends.entries()) {
    const b = ends[i + 1];
    if (!b || !/^\s*(?:to|into|papunta\s+sa|-+>|\u2192)\s+(?:(?:my|the)\s+)?$/i.test(heard.text.slice(a.end, b.at))) continue;
    const moves = (accounts: readonly string[]): number =>
      lists.transactions.filter((t) => (accounts.includes(t.fromWallet) || accounts.includes(t.toWallet)) && MOVES.some((k) => claimsOf(t, ctx).has(k))).length;
    return moves(names(b)) <= moves(names(a)) ? { from: names(a), to: names(b) } : { from: names(b), to: names(a) };
  }
  return null;
}
const inWords = (names: readonly string[], ctx: CustomContext): string =>
  names.length > 1 && same(names, ctx.savings) ? "savings" : names.length < 3 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]!}`;

/** What a request for a statement names, as the pickers would be ticked. Nothing ticked when it names nothing. */
export function readChoice(said: string, lists: ChoiceLists): Choice {
  const ctx = customContext(lists.reference, lists.debts);
  const read = (text: string): Choice => {
    const heard = hear(text, lists, ctx);
    const parts = partsOf(heard, lists, ctx);
    const pick = pickOf(parts, lists.debts);
    // "From Cash to Wallet B" is a transfer whether or not it says so.
    const moves = pick.what.every((k) => (MOVES as readonly string[]).includes(k)) && (pick.what.length > 0 || /\bfrom\b/i.test(heard.text));
    const route = moves && pick.debts.length === 0 ? routeIn(heard, lists, ctx) : null;
    const name = unknownIn(heard);
    // A shop or a person is in what was typed on an entry, which a statement does not go by.
    const typed = heard.left.find((w) => w.length >= 4 && lists.transactions.some((t) => new RegExp(`\\b${escaped(w)}\\b`, "i").test(t.description)));
    return {
      pick: route ? { ...pick, what: pick.what.length > 0 ? pick.what : MOVES, accounts: route.to } : pick,
      everything: parts.everything,
      aside: route
        ? `It has every transfer in or out of ${inWords(route.to, ctx)}, not only the ones with ${inWords(route.from, ctx)}.`
        : typed
          ? `It is not cut to "${typed}": a statement goes by kind, account and debt, not by the words in an entry.`
          : name
            ? `Nothing here is called "${name}", so it is not cut to that.`
            : "",
    };
  };
  const { asked, before } = requestIn(said);
  const choice = read(asked);
  // "Food in cash only in may. Make it a statement": what goes in was said before the asking.
  return before && namesNothing(choice.pick) && refersBack(asked, before) ? { ...read(before), everything: false } : choice;
}

export const namesNothing = (p: CustomPick): boolean => p.what.length === 0 && p.accounts.length === 0 && p.debts.length === 0 && (p.except ?? []).length === 0;

// ── The statement that says it ─────────────────────────────────────────────

export interface AsStatement {
  readonly type: StatementType;
  readonly wallet?: string;
  readonly only?: string;
  readonly custom?: CustomPick;
}

/** The statement on the list that shows exactly this, or null when none does. */
function listed(p: CustomPick, ctx: CustomContext): AsStatement | null {
  if ((p.except ?? []).length > 0) return null;
  const { accounts, debts } = p;
  const one = accounts.length === 1 ? accounts[0] : undefined;
  if (p.what.length === 0) {
    if (debts.length > 0) {
      if (accounts.length > 0) return null;
      const mine = ctx.debts.filter((d) => debts.includes(d.id));
      for (const type of ["borrowed", "lent", "onbehalf"] as const) {
        const scope = ctx.debts.filter((d) => debtInScope(d, type)).map((d) => d.id);
        // The only one there is, still by its name: "for Ana" never reads as if she was not heard.
        if (mine.length === 1 && scope.includes(mine[0]!.id)) return { type, only: `debt:${mine[0]!.id}` };
        if (same(debts, scope) && type !== "onbehalf") return { type };
      }
      return same(debts, ctx.debts.filter((d) => debtInScope(d, "credit")).map((d) => d.id)) ? { type: "credit" } : null;
    }
    if (accounts.length === 0) return { type: "account" };
    if (one) return { type: "wallet", wallet: one };
    return same(accounts, ctx.savings) ? { type: "savings" } : null;
  }
  if (debts.length > 0 || accounts.length > 1) return null;
  if (same(p.what, MOVES)) return { type: "transfers", ...(one ? { only: `wallet:${one}` } : {}) };
  if (same(p.what, ["bills", "subscriptions"])) return one ? null : { type: "bills" };
  const key = p.what.length === 1 ? p.what[0]! : "";
  if (one) return key === "spending" ? { type: "expense", only: `from:${one}` } : key === "income" ? { type: "revenue", only: `into:${one}` } : null;
  const name = key.slice(key.indexOf(":") + 1);
  switch (key.includes(":") ? key.slice(0, key.indexOf(":")) : key) {
    case "spending":
      return { type: "expense" };
    case "income":
      return { type: "revenue" };
    case "everyday":
      return { type: "expense", only: "cat:Spending" };
    case "bills":
      return { type: "bills", only: "cat:Bills" };
    case "subscriptions":
      return { type: "bills", only: "cat:Subscriptions" };
    case "between":
      return { type: "transfers", only: "between" };
    case "withdrawals":
      return { type: "transfers", only: "withdrawals" };
    case "sent":
      return { type: "transfers", only: "out" };
    case "behalf":
      return { type: "onbehalf" };
    case "kind":
      return { type: "expense", only: `kind:${name}` };
    case "bill":
    case "sub":
      return { type: "bills", only: `kind:${name}` };
    case "in":
      return { type: "revenue", only: `kind:${name}` };
    default:
      return null;
  }
}

/** A choice as the statement to make: one on the list when it shows exactly that, a custom one when none does. */
export function asStatement(asked: CustomPick, lists: ChoiceLists): AsStatement {
  const ctx = customContext(lists.reference, lists.debts);
  // "Debt payments" of every debt there is to pay is all of them: naming each says nothing more.
  const owed = ["draw", "repay", "charges", "interest-out"];
  const lent = ["lend", "collect"];
  const side = asked.what.length > 0 && asked.debts.length > 1 ? (asked.what.every((k) => owed.includes(k)) ? "borrowed" : asked.what.every((k) => lent.includes(k)) ? "lent" : null) : null;
  const p = side && same(asked.debts, ctx.debts.filter((d) => debtInScope(d, side)).map((d) => d.id)) ? { ...asked, debts: [] } : asked;
  const one = listed(p, ctx);
  if (!one) return { type: "custom", custom: p };
  if (one.type === "account") return one;
  // Read back as the picker would, so a name on two lists is never shown as one of them.
  const back = pickFrom(one.type, one, lists.transactions, ctx);
  return back !== null && samePick(back, p) ? one : { type: "custom", custom: p };
}

// ── A reply under a statement's card ───────────────────────────────────────

const ADDS = /^\s*(?:(?:ok(?:ay)?|yes|and)[\s,]+)*(?:and|&|\+|plus|also|add|include|with|together\s+with|isama|idagdag|dagdag)\b|\b(?:too|also|as\s+well|din|rin)\s*[.!]*\s*$/i;

const DOES_IT =
  /^\s*(?:(?:please|pls|i(?:'ll|\s+(?:just|will|want\s+to|need\s+to))?)\s+)*(?:(?:paid|bought|sent|transferred|withdrew|borrowed|lent|received|got|earned|spent)\s+(?!(?:only|just|lang|from|with|by|in|into|to|and|or|out|through|using|via|money|back|too|also|instead)\b)|(?:pay|buy|send|transfer|withdraw|borrow|lend|spend|move)\s+(?!(?:only|just|lang|fees?|and|or|out|too|also|instead)\b))\S/i;

const LENT = /\b(?:lent|lend(?:ing|ings)?|owe[ds]?\s+(?:to\s+)?me|pinahiram|pautang|nagpautang)\b/i;

/** "Ana paid me back", "ben sent me money": something that happened, said by who did it. */
const THEY_DID = /^\s*(?:[a-z][\w'-]*\s+){1,2}(?:paid|gave|sent|returned|lent|loaned|borrowed|owes?|nagbayad|nagpadala|umutang)\s+(?:me|us|back|it|sa\s+akin)\b/i;

export interface Amended {
  readonly pick: CustomPick;
  /** Something that goes in, or an account or a debt, was said. */
  readonly named: boolean;
  /** Said to go beside what is there: "add transport", "june too". */
  readonly adds: boolean;
}

/**
 * The choice a short reply leaves: "only food" is what goes in, "from cash"
 * the accounts, "without bills" leaves them out, "add transport" puts it in
 * beside the rest. Null when any word of it is not understood, or when it
 * would leave nothing in the statement.
 */
export function amendPick(now: CustomPick, said: string, lists: ChoiceLists): Amended | null {
  // "How much did I spend", "show me the food entries": a question or a list, not a change to the file.
  if (/^\s*(?:(?:so|and|but|ok(?:ay)?)[\s,]+)*(?:how|what|why|when|where|who|which|whose|did|do|does|is|are|was|were|should|will|tell|explain)\b/i.test(said)) return null;
  if (/^\s*(?:show|list|see|view)\b/i.test(said) && !/\b(?:only|just)\b/i.test(said)) return null;
  // "Paid water", "transfer to savings": something done or to do with money, not a part of the file.
  if (DOES_IT.test(said) || (THEY_DID.test(said) && !/\b(?:only|just|what)\b/i.test(said))) return null;
  const ctx = customContext(lists.reference, lists.debts);
  const heard = hear(said, lists, ctx);
  // A figure is one of the words left over, so "make it 500" is never about a statement.
  if (heard.left.length > 0) return null;
  const mine = lists.debts.filter((d) => now.debts.includes(d.id));
  const lent = mine.length > 0 ? mine.every((d) => d.kind === "receivable") : now.what.some((k) => k === "lend" || k === "collect") && !now.what.some((k) => k === "draw" || k === "repay");
  const p = partsOf(heard, lists, ctx, now.debts.length > 0 || now.what.some(asksOfDebt) ? (lent ? "lent" : "owed") : "");
  const adds = ADDS.test(said);
  const none = { what: [] as readonly string[], except: [] as readonly string[] };

  let whatIn = now.what;
  let except = now.except ?? [];
  if (p.everything) ({ what: whatIn, except } = none);
  if (p.what.length > 0) {
    if (adds) {
      // Put back when it was left out, and never beside the whole part it is already in.
      except = except.filter((k) => !p.what.includes(k));
      const already = (k: string): boolean => whatIn.includes(k) || whatIn.some((part) => isUnder(k, part));
      // Beside one debt's whole statement it is put in with what that debt holds (`pickOf`); beside everything it is in already.
      if (whatIn.length > 0 || now.debts.length > 0) whatIn = [...whatIn.filter((k) => !p.what.some((part) => isUnder(k, part))), ...p.what.filter((k) => !already(k))];
    } else ({ what: whatIn, except } = { what: p.what, except: [] });
  }
  if (p.except.length > 0) {
    const gone = whatIn.filter((k) => !p.except.includes(k) && !p.except.some((part) => isUnder(k, part)));
    // The only thing in it cannot be taken out: that is an empty statement, not a choice.
    if (whatIn.length > 0 && gone.length === 0) return null;
    except = uniq([...except, ...p.except.filter((k) => !whatIn.includes(k))]);
    whatIn = gone;
  }
  const outside = heard.said.some((h) => h.way === "out" && ["account", "savings", "reserves", "goals"].includes(h.part.as));
  let accounts: readonly string[] = p.everyAccount ? [] : now.accounts;
  if (p.accounts.length > 0) {
    // "Not cash" leaves the others that were picked, and every other account when it was the only one.
    const others = now.accounts.filter((a) => !p.notIn.includes(a));
    if (outside && others.length < now.accounts.length && others.length > 0) accounts = others;
    else if (outside) accounts = p.accounts;
    else accounts = adds && now.accounts.length > 0 ? uniq([...now.accounts, ...p.accounts]) : p.accounts;
  }
  let debts: readonly string[] = p.everyDebt ? [] : now.debts;
  if (p.everyDebt && p.debts.length === 0 && p.what.length === 0 && !whatIn.some(asksOfDebt)) {
    // "Only my debts" is everything on what they owe; "only what I lent", or under a debt owed to them, on what is owed to them.
    const side = (kind: Debt["kind"]): string[] => lists.debts.filter((d) => d.kind === kind && d.form !== "pass-through").map((d) => d.id);
    const every = lent || LENT.test(said) || side("payable").length === 0 ? side("receivable") : side("payable");
    if (!adds) {
      [debts, whatIn] = [every, []];
      if (p.accounts.length === 0) accounts = [];
    } else if (whatIn.length > 0) whatIn = [...whatIn, ...ON_A_DEBT];
    // Beside everything there is, they are in it already.
    else if (now.debts.length > 0) debts = every;
  }
  if (p.debts.length > 0) {
    debts = adds && now.debts.length > 0 ? uniq([...now.debts, ...p.debts]) : p.debts;
    // "Make it for Ana" under the food: a different statement, not the food she is owed.
    if (p.what.length === 0 && !whatIn.some(asksOfDebt)) whatIn = [];
  }
  if (whatIn.length > 0 && !whatIn.some(asksOfDebt) && p.debts.length === 0 && !(adds && now.what.length === 0)) debts = [];
  const named = !namesNothing(pickOf(p, lists.debts)) || p.everything || p.everyAccount || p.everyDebt;
  return { pick: named ? pickOf({ ...p, what: whatIn, except, accounts, debts }, lists.debts) : now, named, adds };
}

// ── What there is to choose, when nothing was ─────────────────────────────

/**
 * Statements this ledger can make in the days asked for, for "make a custom
 * statement" with nothing said to go in it: what is bought most with the
 * account it comes from most, then fees, interest, and what a lender added,
 * each only where there is some. The owner's own four, 23 December 2026:
 * "Food in cash only in may / Interest in savings / Transaction fees only /
 * Chrages in debt".
 */
export function customExamples(lists: ChoiceLists, from: IsoDate, to: IsoDate): readonly { readonly name: string; readonly pick: CustomPick }[] {
  const ctx = customContext(lists.reference, lists.debts);
  const rows = lists.transactions.filter((t) => t.date >= from && t.date <= to);
  const bought = new Map<string, { readonly key: string; readonly wallet: string; n: number }>();
  for (const t of rows) {
    if (t.type !== "Spending" || !t.fromWallet.trim()) continue;
    const key = [...claimsOf(t, ctx).keys()].find((k) => k.startsWith("kind:"));
    if (!key) continue;
    const at = `${key}|${t.fromWallet}`;
    const was = bought.get(at) ?? { key, wallet: t.fromWallet, n: 0 };
    was.n += 1;
    bought.set(at, was);
  }
  const most = [...bought.values()].sort((a, b) => b.n - a.n || a.key.localeCompare(b.key))[0];
  const saved = ctx.savings.length > 0 && ctx.savings.length < 12 ? ctx.savings : [];
  const of = (what: readonly string[], accounts: readonly string[] = []): CustomPick => ({ what, accounts, debts: [] });
  const holds = (p: CustomPick): boolean => {
    const read = customReader(p, ctx);
    return rows.some((t) => read(t) !== null);
  };
  const interest = [of(["interest-in"], saved), of(["interest-in"])].find(holds);
  return [...(most ? [of([most.key], [most.wallet])] : []), of(["fees"]), ...(interest ? [interest] : []), of(["charges"]), of(["bills"]), of(["income"])]
    .filter(holds)
    .slice(0, 4)
    .map((pick) => ({ name: customName(pick, ctx), pick }));
}
