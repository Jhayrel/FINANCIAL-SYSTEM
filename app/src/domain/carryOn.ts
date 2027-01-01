/**
 * A short message read with the question it follows: "and june?", "what
 * about transport", "which was higher", "why", "pay him 100", "raise it by
 * 500".
 *
 * The owner, 21 December 2026: "Think of scenario like this like following
 * up with the current like an actual conversation". Follow-ups about entries
 * already on screen are `followUps.ts`. These are about a question: "how
 * much did I spend on food in july", then "and june?", then "which was
 * higher". Each word of the short one is only a change to the question
 * before it, so it is put back into that question whole and asked again,
 * and every reader, the figures and the AI get a sentence that stands on its
 * own (23 December 2026 sweep: with the model away eleven such talks ended
 * at the second line, and with it the figures came from its memory).
 *
 * Two rules keep it honest. A message that already stands on its own is
 * never touched. And what is put together is read back by the same readers:
 * unless it comes out as the same kind of question, nothing is carried and
 * the message goes on as it was typed.
 */
import { asksBiggestDay, asksDearest, eitherAsked } from "./pickAsk";
import { readBalanceThen, type BalanceThen } from "./balanceThen";
import { accountsIn } from "./betweenAccounts";
import { debtNamedIn, debtTalkAgain, firstRanked, debtTalkQuestion, readDebtTalk, type DebtTalk } from "./debtTalk";
import { ifMovedAgain, ifMovedQuestion, readIfMoved, type IfMoved } from "./ifMoved";
import { movedAgain, movedQuestion, readMovedAsk, type MovedAsk, type MovedLists } from "./movedAsk";
import { asksAboutLimit } from "./limitAsk";
import { asksOverAnywhere, limitAgain, limitSetIn, readLimitIf } from "./limitMore";
import { readSavedAsk, savedGoodAgain } from "./savedAsk";
import { asksNothing } from "./drawBack";
import { asksSafeToSpend } from "./safeAsk";
import { asksWhyBelowZero } from "./belowZero";
import { billNamed, readBillsAsk } from "./billsAsk";
import { comparedPeriods, drawReply, drawsBack, wantsChart } from "./charts";
import { addDays, dayInWords, daysBetween, formatMedium, getYear, lastOfMonth, MONTH_NAMES } from "./dates";
import { isAffordQuestion } from "./affordAsk";
import { amountOver, inWhen, isEverything, isWholeMonth, lowestKind, NOTHING, readFigureAsk, stretchIn, thingIn, thingWords, withoutStretch, type FigureAsk, type Per, type Stretch, type Thing } from "./figureAsk";
import { plainlyDone } from "./intent";
import { readDebtAsk } from "./debtAsk";
import { readEarnAsk } from "./earnAsk";
import { readLastTimeAsk } from "./lastTimeAsk";
import { leftOutWords, readLeftOut } from "./leaveOut";
import { readWorthWhy, worthWhyQuestion, type WorthWhy } from "./worthWhy";
import { asksGoalTold } from "./goalTold";
import { readListAsk, PERIOD_WORDS, type ListAsk } from "./ledgerList";
import { periodLast } from "./periodPhrase";
import { readQuickAsk } from "./quickAsk";
import { readSpendAsk } from "./spendAsk";
import { formatMoney } from "./money";
import type { Debt } from "./debt";
import type { IsoDate, ReferenceLists, Transaction } from "./types";
import { readHabitFact } from "./habitFact";

export interface CarryLists {
  readonly asOf: IsoDate;
  readonly reference: ReferenceLists;
  readonly transactions: readonly Transaction[];
  readonly debts: readonly Debt[];
  /** The plans still open, by title. */
  readonly plans: readonly string[];
  /** A card is waiting to be pressed: "make it 2000" and "remove it" are about it, never about the question. */
  readonly card: boolean;
}

/** The message as a question of its own, or the answer when it can be said here. */
export type Carried = { readonly text: string } | { readonly say: string };

type Shape = "spend" | "figure" | "list" | "bill" | "last" | "balance" | "owe" | "limit" | "afford" | "safe" | "earn" | "pair" | "periods" | "plans" | "day" | "dearest" | "biggest" | "chart" | "moved" | "ifMoved" | "saved" | "worthWhy" | "goal" | "billMoved" | "came";

/** What the conversation is about: a question, taken apart into what a short message can change. */
interface Topic {
  readonly shape: Shape;
  readonly text: string;
  readonly of: Thing;
  readonly when: Stretch | null;
  readonly figure?: FigureAsk;
  readonly list?: ListAsk;
  readonly pair?: readonly [string, string];
  /** A name on the debts, "who owes me". */
  readonly person?: string;
  /** Every debt, and it was what is owed to the owner: "how much did people owe me". */
  readonly toMe?: boolean;
  /** A balance asked of the savings or of everything, less what is owed, and not of the wallets. */
  readonly held?: BalanceThen["of"];
  /** Why what they have changed: of everything, the savings, the wallets or one account. */
  readonly why?: WorthWhy["of"];
  /** Money moved between their own accounts: which way, and what of it was asked. */
  readonly moved?: MovedAsk;
  /** What was asked about a debt beyond what is owed: whether it is late, what was borrowed. */
  readonly debtTalk?: DebtTalk;
  /** A move only being thought about: "can I transfer 3000 to savings". */
  readonly ifMoved?: IfMoved;
  /** A limit they said to set, and its figure: the card's, until it is pressed. */
  readonly limitSaid?: number | null;
  /** Whether anything at all was over, so "by how much" is of that. */
  readonly over?: boolean;
  /** That figure was only supposed, so it is the one meant whether or not a card is open. */
  readonly limitIf?: boolean;
  /** Several accounts asked about at once: "how much is in Cash and Savings Bank". */
  readonly accounts?: readonly string[] | undefined;
}

interface State {
  readonly topic: Topic | null;
  /** The last two sums asked for, newest last: what "which was higher" sets against each other, whatever was asked between. */
  readonly sums: readonly Topic[];
  /** Two kinds last set side by side: "which one went up" is still about them after "why". */
  readonly pair: Topic | null;
  /** The last person named, by a debt's own name or as said ("my brother"). */
  readonly person: string | null;
  /** The topic was put together from a short message, so its words are nowhere in the chat. */
  readonly carried: boolean;
  /** An entry or an order came after the topic. */
  readonly stale: boolean;
  /** The last thing said was which of the two was higher. */
  readonly weighed: boolean;
  /** The accounts whose balances were asked, one after another: "both together" is of those. */
  readonly accounts: readonly string[];
  /** That answer was which of two kinds went up: "by how much" is then how far each moved, not how far apart they are. */
  readonly moved?: boolean;
}

const esc = (w: string): string => w.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
const kindsOf = (r: ReferenceLists): string[] => [...r.spendingTypes.map((k) => k.name), ...r.bills, ...r.subscriptions];
const billsOf = (r: ReferenceLists): string[] => [...r.bills, ...r.subscriptions];
const accountsOf = (r: ReferenceLists): string[] => [...r.wallets, ...r.savings];
const isBill = (name: string | null, r: ReferenceLists): boolean => name !== null && billsOf(r).includes(name);

/* ── Saying a question ──────────────────────────────────────────────────── */

/** A stretch of days as it would be typed, so that it reads back as the same days. */
export function whenWords(w: Stretch, asOf: IsoDate): string {
  if (w.from <= "0001-01-01") return "all time";
  if (w.from === w.to) return w.from === asOf ? "today" : w.from === addDays(asOf, -1) ? "yesterday" : `on ${formatMedium(w.from)}`;
  if (isWholeMonth(w)) return `in ${MONTH_NAMES[Number(w.from.slice(5, 7)) - 1]} ${w.from.slice(0, 4)}`;
  if (w.from.endsWith("-01-01") && w.to === `${w.from.slice(0, 4)}-12-31`) return `in ${w.from.slice(0, 4)}`;
  for (const said of ["this week", "last week", "this quarter", "last quarter"]) {
    const read = stretchIn(said, asOf);
    if (read && read.from === w.from && read.to === w.to) return said;
  }
  return `from ${formatMedium(w.from)} to ${formatMedium(w.to)}`;
}

const bothNames = (names: readonly string[]): string => `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
const thing = (of: Thing): string => of.word ?? of.item ?? (of.group ? of.group.toLowerCase() : "");
const fromWallet = (of: Thing): string => `${of.wallet ? ` from ${of.wallet}` : ""}${of.but && of.but.length > 0 ? ` without ${leftOutWords(of.but)}` : ""}`;
const tidy = (s: string): string => s.replace(/\s+/g, " ").trim();

/** The question a topic asks, in the words its own reader knows. */
function compose(t: Topic, lists: CarryLists): string {
  const { asOf, reference } = lists;
  const when = t.when ? ` ${whenWords(t.when, asOf)}` : "";
  const what = thing(t.of);
  const verb = isBill(t.of.item, reference) ? "pay" : "buy";
  switch (t.shape) {
    case "spend":
      return tidy(`how much did I spend${what ? ` on ${what}` : ""}${fromWallet(t.of)}${when}`);
    case "earn":
      return tidy(`how much did I earn${what ? ` from ${what}` : ""}${when}`);
    case "balance": {
      if (t.accounts && t.accounts.length > 1) return tidy(`how much ${t.when ? "did" : "do"} I have in ${bothNames(t.accounts)}${t.when ? when : " together"}`);
      if (t.when) return t.held === "worth" ? tidy(`what was my net worth${when}`) : t.held === "savings" ? tidy(`how much did my savings hold${when}`) : tidy(`how much did I have${t.of.wallet ? ` in ${t.of.wallet}` : " in all my wallets"}${when}`);
      return t.of.wallet ? `how much do I have in ${t.of.wallet}` : t.held === "worth" ? "what is my net worth" : t.held === "savings" ? "how much is my savings" : "how much do I have in all";
    }
    case "bill":
      return tidy(`${t.when && !(isWholeMonth(t.when) && t.when.from.slice(0, 7) === asOf.slice(0, 7)) ? "was" : "is"} ${what} paid${t.when ? when : " this month"}`);
    case "billMoved":
      return `did my ${what} bill go up`;
    case "came":
      return tidy(`how much money came in ${t.when ? whenWords(t.when, asOf) : "today"}`);
    case "last":
      return `when did I last ${verb} ${what}`;
    case "limit":
      return `what is my ${what} limit`;
    case "saved":
      return `how much did I save ${bareWhen(t.when!, lists.asOf)}`;
    case "worthWhy":
      return worthWhyQuestion(t.why ?? "worth", t.of.wallet, t.when ? whenWords(t.when, asOf) : "");
    case "goal":
      return "how much more do I need for my goal";
    case "owe": {
      if (t.debtTalk) {
        const debt = t.person ? debtNamedIn(t.person, lists.debts) : null;
        const next = t.debtTalk.kind === "ranked" || !debt ? t.debtTalk : t.debtTalk.kind === "so-far" ? { ...t.debtTalk, debt, when: t.when } : { ...t.debtTalk, debt };
        return debtTalkQuestion(next);
      }
      const d = lists.debts.find((x) => x.name === t.person);
      const toMe = d ? d.kind === "receivable" : (t.toMe ?? false);
      // On a day gone by it is said in the past, which `balanceThen.ts` reads.
      if (t.when) return tidy(toMe ? `how much did ${t.person ?? "people"} owe me${when}` : `how much did I owe ${t.person ?? ""}${when}`);
      return toMe ? (t.person ? `how much does ${t.person} owe me` : "who owes me") : tidy(`how much do I owe ${t.person ?? ""}`);
    }
    case "pair":
      return tidy(`compare ${t.pair?.[0] ?? ""} and ${t.pair?.[1] ?? ""}${when}`);
    case "day":
      return tidy(`what was my biggest spending day${when}`);
    case "dearest":
      return tidy(`what was my most expensive purchase${when}`);
    case "biggest":
      return tidy(`what did I spend the most on${when}`);
    case "list": {
      const { count, order } = t.list ?? { count: null, order: "newest" as const };
      const n = count ? `${count} ` : "";
      const rank = order === "largest" ? `${n || "1 "}biggest ` : order === "smallest" ? `${n}smallest ` : order === "oldest" ? `first ${n}` : count ? `last ${n}` : "";
      const type = t.list?.set.type && !what ? `${t.list.set.type === "Revenue" ? "income" : t.list.set.type.toLowerCase()} ` : "";
      return tidy(`show my ${rank}${what ? `${what} ` : type}${count === 1 ? "entry" : "entries"}${fromWallet(t.of)}${when}`);
    }
    case "figure":
      return composeFigure(t, when, what, verb);
    case "moved":
      return t.moved ? movedQuestion(t.moved, when) : t.text;
    case "ifMoved":
      return t.ifMoved ? ifMovedQuestion(t.ifMoved) : t.text;
    default:
      return t.text;
  }
}

function composeFigure(t: Topic, when: string, what: string, verb: string): string {
  const f = t.figure;
  switch (f?.kind) {
    case "times":
      return tidy(`how many times did I ${what ? `${verb} ${what}` : "spend"}${fromWallet(t.of)}${when}`);
    case "average":
      return tidy(`what is my average ${what} ${f.income ? "income" : "spending"}${fromWallet(t.of)} per ${f.per}${when}`);
    case "share":
      return tidy(`what percent of my spending is ${what}${fromWallet(t.of)}${when}`);
    case "ofIncome":
      return tidy(what ? `how much of my income went to ${what}${when}` : `what percent of my income did I ${f.saved ? "save" : "spend"}${when}`);
    case "peak":
      return tidy(`which ${f.unit} did I ${f.income ? "earn" : "spend"} the ${f.least ? "least" : "most"}${what ? ` ${f.income ? "from" : "on"} ${what}` : ""}${when}`);
    case "lowest":
      return tidy(`which category did I spend the least on${fromWallet(t.of)}${when}`);
    case "why":
      return tidy(`why was my ${what || (f.income ? "income" : "spending")} ${!f.said ? "like that" : f.said === "less" || f.said === "low" ? "so low" : "so high"}${fromWallet(t.of)}${when}`);
    case "sum":
      return tidy(`how much did I spend on ${f.items.length === 2 ? f.items.join(" and ") : `${f.items.slice(0, -1).join(", ")} and ${f.items[f.items.length - 1]}`}${fromWallet(t.of)}${when}`);
    case "rest":
      return tidy(`how much did I spend${what ? ` on ${what}` : ""}${fromWallet(t.of)}${when}`);
    case "cost":
      return `how much is my ${what}`;
    case "paid":
      return tidy(`was ${what} paid${when}`);
    case "one": {
      const rank = { newest: "last", oldest: "first", largest: "biggest", smallest: "cheapest" }[f.order];
      return tidy(`${/^(?:how\s+much|when|where|what|which)\b[^?]*?\b(?:was|is|pay|buy|get|use|receive)\b/i.exec(f.said)?.[0] ?? "how much was"} my ${rank} ${what}${when}`);
    }
    default:
      return t.text;
  }
}

/* ── What a message asks ────────────────────────────────────────────────── */

const movedLists = ({ reference, asOf }: CarryLists): MovedLists => ({ wallets: reference.wallets, savings: reference.savings, kinds: [...kindsOf(reference), ...reference.revenueCategories], asOf });

const topicOf = (raw: string, lists: CarryLists): Topic | null => {
  // "How much was last month's food": the period put last, as every reader knows it.
  const text = periodLast(raw) ?? raw.trim();
  if (!text || /\n/.test(text) || text.split(/\s+/).length > 24 || plainlyDone(text)) return null;
  const { asOf, reference, debts } = lists;
  const kinds = kindsOf(reference);
  const all = [...kinds, ...reference.revenueCategories];
  const when = stretchIn(text, asOf);
  const base = { text, of: NOTHING, when };
  const fact = readHabitFact(text, reference, asOf);
  if (fact?.kind === "bill") return { ...base, shape: "billMoved", when: null, of: { ...NOTHING, item: fact.item } };
  if (fact?.kind === "came") return { ...base, shape: "came", when: { from: fact.from, to: fact.to, name: fact.name } };
  const moved = readMovedAsk(text, movedLists(lists));
  if (moved) return { ...base, shape: "moved", moved, when: moved.when };
  const thought = readIfMoved(text, movedLists(lists));
  if (thought) return { ...base, shape: "ifMoved", ifMoved: thought, when: null };
  if (wantsChart(text)) return { ...base, shape: "chart" };
  const below = asksWhyBelowZero(text, accountsOf(reference));
  // Why an account is under zero is still about what it holds: "and wallet b?" next is its balance.
  if (below) return { ...base, shape: "balance", of: { ...NOTHING, wallet: below } };
  // "Why did my net worth change this month", then "and in july?": why, of that month (24 December 2026).
  const worth = readWorthWhy(text, reference, asOf);
  if (worth) return { ...base, shape: "worthWhy", why: worth.of, of: { ...NOTHING, wallet: worth.account }, when: { from: worth.from, to: worth.to, name: "" } };
  if (asksGoalTold(text)) return { ...base, shape: "goal", when: null };
  const pair = eitherAsked(text, kinds);
  if (pair) return { ...base, shape: "pair", pair };
  if (comparedPeriods(text, asOf)) return { ...base, shape: "periods", of: thingIn(withoutStretch(text).replace(/\b(?:compare[ds]?|with|and|vs\.?|versus|against|to|than|difference|between|changed?|how)\b/gi, " "), reference) ?? NOTHING };
  const figure = readFigureAsk(text, { reference, asOf });
  if (figure) {
    const of = figure.kind === "one" ? (figure.pick ? { ...NOTHING, item: figure.pick.set.item ?? null, wallet: figure.pick.set.wallet ?? null } : figure.of) : figure.kind === "cost" || figure.kind === "paid" ? { ...NOTHING, item: figure.name } : figure.kind === "sum" ? { ...NOTHING, wallet: figure.wallet } : figure.of;
    return { ...base, shape: "figure", of, when: "when" in figure ? figure.when : null, figure };
  }
  const list = readListAsk(text, reference, asOf);
  if (list) {
    const { set } = list;
    return { ...base, shape: "list", of: { item: set.item ?? null, word: null, group: set.category === "Bills" || set.category === "Subscriptions" ? set.category : null, wallet: set.wallet ?? null }, when: set.from && set.to ? { from: set.from, to: set.to, name: set.when ?? "" } : null, list };
  }
  if (asksOverAnywhere(text)) return { ...base, shape: "limit", when: null, over: true };
  // "How much would be left of a 5000 food limit": the figure stays with what is asked next.
  const supposed = readLimitIf(text, kinds);
  if (supposed) return { ...base, shape: "limit", when: null, of: { ...NOTHING, item: supposed.kind }, limitSaid: supposed.limit, limitIf: true };
  if (asksAboutLimit(text, kinds)) return { ...base, shape: "limit", of: { ...NOTHING, item: kindSaid(text, reference) } };
  const limitSet = limitSetIn(text, kinds);
  if (limitSet) return { ...base, shape: "limit", when: null, of: { ...NOTHING, item: limitSet.kind }, limitSaid: limitSet.limit };
  if (asksBiggestDay(text)) return { ...base, shape: "day" };
  if (asksDearest(text)) return { ...base, shape: "dearest" };
  if (asksSafeToSpend(text)) return { ...base, shape: "safe" };
  if (isAffordQuestion(text)) return { ...base, shape: "afford", of: { ...NOTHING, item: kindSaid(text, reference), wallet: accountSaid(text, reference) } };
  const then = readBalanceThen(text, reference, asOf, debts);
  if (then?.of === "owed") {
    const owed = debts.find((d) => d.id === then.debt)?.name;
    return { ...base, shape: "owe", ...(owed ? { person: owed } : {}), toMe: then.toMe ?? false };
  }
  if (then) return { ...base, shape: "balance", of: { ...NOTHING, wallet: then.wallet }, ...(then.wallet && then.also ? { accounts: [then.wallet, ...then.also] } : {}), held: then.of, when: then.over ?? { from: then.day, to: then.day, name: formatMedium(then.day) } };
  const quick = readQuickAsk(text, all, accountsOf(reference));
  if (quick?.kind === "worth" || quick?.kind === "savings") return { ...base, shape: "balance", when: null, held: quick.kind };
  if (quick?.kind === "balance") return { ...base, shape: "balance", when: null, of: { ...NOTHING, wallet: quick.wallet }, ...(quick.wallet && quick.also ? { accounts: [quick.wallet, ...quick.also] } : {}) };
  if (quick?.kind === "biggest") return { ...base, shape: "biggest" };
  if (quick?.kind === "received") return { ...base, shape: "earn" };
  const bill = readBillsAsk(text, billsOf(reference));
  if (bill?.name) return { ...base, shape: "bill", of: { ...NOTHING, item: bill.name } };
  const last = readLastTimeAsk(text, all);
  if (last && !last.usual) return { ...base, shape: "last", of: { ...NOTHING, item: last.item, word: last.word } };
  const talk = readDebtTalk(text, debts, asOf);
  if (talk) return { ...base, shape: "owe", when: talk.kind === "so-far" ? talk.when : null, ...(talk.kind !== "ranked" && talk.debt ? { person: talk.debt.name } : {}), toMe: talk.kind === "ranked" ? talk.toMe : talk.debt?.kind === "receivable", debtTalk: talk };
  const owe = readDebtAsk(text, debts);
  if (owe && !owe.history) return { ...base, shape: "owe", when: null, ...(owe.debt ? { person: owe.debt.name } : {}), toMe: /\bow(?:e|es|ed|ing)\s+(?:to\s+)?me\b/i.test(text) };
  if (/\b(?:plans?|planned|planner|plano)\b/i.test(text) && /^\s*(?:what|which|show|list|any|do\s+i|see|ano|may|meron)\b/i.test(text)) return { ...base, shape: "plans" };
  const spend = readSpendAsk(text, all, asOf, accountsOf(reference));
  if (spend) return { ...base, shape: "spend", of: { item: spend.item, word: spend.word ?? null, group: spend.group ?? null, wallet: spend.wallet ?? null }, when: when ?? { from: spend.from, to: spend.to, name: spend.name } };
  const earn = readEarnAsk(text, reference.revenueCategories, asOf);
  if (earn) return { ...base, shape: "earn", of: { ...NOTHING, item: earn.only } };
  // "What about savings" is what they hold, not what was saved.
  const kept = /\b(?:did|have)\s+i\s+(?:save|saved|put|move|moved)\b|\bnaipon\b/i.test(text) ? readSavedAsk(text, asOf) : null;
  if (kept) return { ...base, shape: "saved", when: kept };
  return null;
};

const named = (text: string, names: readonly string[]): string | null =>
  [...names].filter((n) => n.trim().length > 1).sort((a, b) => b.length - a.length).find((n) => new RegExp(`(?<![a-z0-9])${esc(n)}(?:s|es)?(?![a-z0-9])`, "i").test(text)) ?? null;
const kindSaid = (text: string, r: ReferenceLists): string | null => named(text, kindsOf(r)) ?? billNamed(text, billsOf(r));
const accountSaid = (text: string, r: ReferenceLists): string | null => named(text, accountsOf(r));

/* ── Reading the short one ──────────────────────────────────────────────── */

/** "And", "what about", "how much on": the words that hand a message back to the one before it. */
const LEAD =
  /^\s*(?:(?:and|but|ok(?:ay)?|so|then|now|also|well|hm+|e|eh|at|tapos|oh|wait|how\s+about|what\s+about|(?:and\s+)?what\s+if(?:\s+(?:it'?s|its|it\s+is|it\s+was))?|paano(?:\s+(?:naman|kung))?|(?:do\s+|now\s+)?(?:the\s+)?same\s+(?:thing\s+)?(?:for|with|in|on)|how\s+much\s+(?:for|on|to|in|about|from|did\s+i\s+spend)?|magkano\s+(?:naman\s+)?(?:sa|ang|yung)?)(?![a-z])[\s,]*)+/i;
const ABOUT = /\b(?:what|how)\s+about\b|\bwhat\s+if\b|\bpaano\b|\bsame\s+(?:thing\s+)?(?:for|with|in|on)\b|^\s*(?:and\s+|but\s+|so\s+)?how\s+much\s+(?:for|on|to|in|about|from)\b|\bnaman\b/i;
const TAIL = /(?:[\s,]+(?:naman|too|also|instead|please|pls|po|ba|rin|din|then|lang|only|though|again|as\s+well|alone))+\s*$/i;
const FILL = /\b(?:for|on|in|of|the|my|a|an|is|are|was|were|to|from|with|at|sa|ng|ang|yung|mga|just|only|it|did|do|i|we|spend|spent|have|had|about|during|using|use|if|that|this|one|much|how)\b/gi;

/** Days said against the ones asked about: "the day after", "next month", "the month before that". */
function relative(text: string, topic: Topic, asOf: IsoDate): Stretch | null {
  const t = text.toLowerCase();
  const back = /\b(?:the\s+)?(day|week|month|year)\s+(?:before|prior)(?:\s+(?:that|it))?\b|\b(?:the\s+)?(?:previous|prior|preceding)\s+(day|week|month|year)\b|\b(before)\s+(?:that|it|then)\b/.exec(t);
  const on = back ? null : /\b(?:the\s+)?(day|week|month|year)\s+after(?:\s+(?:that|it))?\b|\b(?:the\s+)?(?:next|following)\s+(day|week|month|year)\b|\b(after)\s+(?:that|it|then)\b/.exec(t);
  const said = back ?? on;
  const w = topic.when;
  if (!said || !w || w.from <= "0001-01-01") return null;
  const days = daysBetween(w.from, w.to) + 1;
  const own = isWholeMonth(w) ? "month" : w.from.endsWith("-01-01") && w.to.endsWith("-12-31") ? "year" : days === 7 ? "week" : days === 1 ? "day" : null;
  const unit = said[1] ?? said[2] ?? own;
  const by = back ? -1 : 1;
  let from: IsoDate;
  let to: IsoDate;
  if (unit === "day") from = to = by < 0 ? addDays(w.from, -1) : addDays(w.to, 1);
  else if (unit === "week") {
    from = addDays(w.from, 7 * by);
    to = addDays(from, 6);
  } else if (unit === "month") {
    const at = new Date(Date.UTC(getYear(w.from), Number(w.from.slice(5, 7)) - 1 + by, 1));
    from = at.toISOString().slice(0, 10);
    to = lastOfMonth(getYear(from), Number(from.slice(5, 7)));
  } else if (unit === "year") {
    const y = getYear(w.from) + by;
    from = `${y}-01-01`;
    to = `${y}-12-31`;
  } else return null;
  // What has not happened has nothing spent in it: left to the readers of the days ahead.
  return from > asOf ? null : { from, to, name: from === to ? dayInWords(from) : "" };
}

const RELATIVE = /\b(?:the\s+)?(?:(?:next|following|previous|prior|preceding)\s+(?:day|week|month|year)|(?:day|week|month|year)\s+(?:before|after|prior)(?:\s+(?:that|it))?|(?:before|after)\s+(?:that|it|then))\b/gi;

/** The stretch a short message names, in the question's own year or month when it leaves that out. */
function stretchSaid(text: string, topic: Topic, asOf: IsoDate): Stretch | null {
  const rel = relative(text, topic, asOf);
  if (rel) return rel;
  const w = topic.when;
  // "And the 5th?", after a question about July: July's.
  const nth = /\b(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)\b/i.exec(text);
  if (nth?.[1] && w && w.from.slice(0, 7) === w.to.slice(0, 7) && !new RegExp(MONTH_NAMES.join("|"), "i").test(text)) {
    const d = `${w.from.slice(0, 7)}-${nth[1].padStart(2, "0")}`;
    if (Number(nth[1]) <= Number(lastOfMonth(getYear(d), Number(d.slice(5, 7))).slice(8)) && d <= asOf) return { from: d, to: d, name: dayInWords(d) };
  }
  const said = stretchIn(text, asOf);
  if (!said) return null;
  // "And june?" after a question about last year's July is last year's June.
  if (w && w.from > "0001-01-01" && !/\b20\d{2}\b/.test(text) && getYear(w.from) !== getYear(asOf) && getYear(w.from) === getYear(w.to) && /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i.test(text)) {
    const move = (d: IsoDate): IsoDate => `${getYear(w.from)}${d.slice(4)}`;
    if (getYear(said.from) === getYear(said.to)) return { from: move(said.from), to: isWholeMonth(said) ? lastOfMonth(getYear(w.from), Number(said.from.slice(5, 7))) : move(said.to), name: "" };
  }
  return said;
}

interface Short {
  /** Handed back by a word: "and", "what about". */
  readonly lead: boolean;
  /** Asked: a question mark, or "what about". */
  readonly asks: boolean;
  readonly item: string | null;
  readonly group: Thing["group"];
  readonly wallet: string | null;
  readonly person: string | null;
  readonly amount: string | null;
  readonly when: Stretch | null;
  /** What is left once the rest is read: a thing on no list, two words at most. */
  readonly rest: string;
  /** Kinds it leaves out: "and without bills". */
  readonly but: readonly string[] | null;
}

function readShort(said: string, topic: Topic, lists: CarryLists): Short | null {
  const { asOf, reference, debts } = lists;
  const typed = said.trim();
  if (!typed || typed.split(/\s+/).length > 9 || /\n|#/.test(typed)) return null;
  const about = ABOUT.test(typed);
  const lead = LEAD.test(typed);
  const without = readLeftOut(typed, reference);
  let t = ` ${(without?.rest ?? typed).replace(/[?!]+/g, " ").replace(/\.(?!\d)/g, " ").replace(LEAD, " ").replace(TAIL, " ")} `;
  const take = (names: readonly string[]): string | null => {
    const name = named(t, names);
    if (name) t = t.replace(new RegExp(`(?:\\b(?:in|from|using|with|on|for|to|of|sa)\\s+)?(?:\\b(?:my|the)\\s+)?(?<![a-z0-9])${esc(name)}(?:s|es)?(?![a-z0-9])`, "i"), " ");
    return name;
  };
  // Whose names come first depends on what was asked: "Maya" is an account, and a lender too.
  const people = debts.filter((d) => !d.archived);
  const takePerson = (): string | null => {
    for (const d of [...people].sort((a, b) => b.name.length - a.name.length)) {
      if (take([d.name]) ?? (d.counterparty.trim().length > 2 ? take([d.counterparty]) : null)) return d.name;
    }
    return null;
  };
  const personFirst = topic.shape === "owe" ? takePerson() : null;
  const wallet = take(accountsOf(reference));
  let item = take(kindsOf(reference)) ?? take(reference.revenueCategories);
  if (!item) {
    const bill = billNamed(t, billsOf(reference));
    if (bill) {
      item = bill;
      for (const w of bill.toLowerCase().split(/[^a-z0-9]+/).filter((x) => x.length >= 4)) t = t.replace(new RegExp(`(?<![a-z0-9])${esc(w)}(?![a-z0-9])`, "i"), " ");
    }
  }
  const person = personFirst ?? takePerson();
  let group: Thing["group"] = null;
  if (!item) {
    const m = /\b(bills?|subscriptions?|subs)\b/i.exec(t);
    if (m) {
      group = /^b/i.test(m[1] ?? "") ? "Bills" : "Subscriptions";
      t = t.replace(m[0], " ");
    }
  } else t = t.replace(/\b(?:bill|subscription)\b/i, " ");
  const when = stretchSaid(t, topic, asOf);
  if (when) t = withoutStretch(t.replace(RELATIVE, " "));
  const money = /(?:₱|php\s*)?(?<![\d.])(\d[\d,]*(?:\.\d{1,2})?)\s*(k)?(?:\s*(?:pesos?|php))?\b/i.exec(t);
  const amount = money?.[1] ? `${money[1]}${money[2] ?? ""}` : null;
  if (money) t = t.replace(money[0], " ");
  const rest = t.replace(FILL, " ").replace(/[^a-z0-9ñ' -]+/gi, " ").replace(/\s+/g, " ").trim();
  return { lead, asks: about || /\?\s*$/.test(typed), item, group, wallet, person, amount, when, rest, but: without?.but ?? null };
}

/* ── Putting the two together ───────────────────────────────────────────── */

/** Read back: the same kind of question, or none. */
const same = (text: string, shape: Shape | readonly Shape[], lists: CarryLists): string | null => {
  const read = topicOf(text, lists);
  return read && (typeof shape === "string" ? read.shape === shape : shape.includes(read.shape)) ? text : null;
};

function changed(topic: Topic, s: Short, lists: CarryLists): string | null {
  const { reference, asOf } = lists;
  const given = [s.item, s.group, s.wallet, s.person, s.amount, s.when, s.rest || null, s.but].filter((x) => x !== null).length;
  if (given === 0) return null;
  const word = s.rest && s.rest.split(" ").length <= 2 && s.rest.length >= 3 && /^[a-zñ' -]+$/i.test(s.rest) && !ASIDE.test(s.rest) ? s.rest.toLowerCase() : null;
  if (s.rest && !word) return null;
  // A thing on no list is taken only when it is handed back by a word ("what about shoes"), and never beside a kind ("food for my brother").
  if (word && (!s.lead || s.item || s.group)) return null;
  const money = s.amount !== null;
  const income = s.item !== null && reference.revenueCategories.includes(s.item) && !kindsOf(reference).includes(s.item);
  const swap = (): Thing => ({
    item: s.item ?? (word || s.group ? null : topic.of.item),
    word: word ?? (s.item || s.group ? null : topic.of.word),
    group: s.group ?? (s.item || word ? null : topic.of.group),
    wallet: s.wallet ?? topic.of.wallet,
    // "And without bills", then "in july?": still without them, until another kind is asked about.
    ...(s.but || (topic.of.but && !s.item && !word && !s.group) ? { but: [...new Set([...(topic.of.but ?? []), ...(s.but ?? [])])] } : {}),
  });
  const when = s.when ?? topic.when;
  const redo = (t: Topic, shape: Shape | readonly Shape[] = t.shape): string | null => same(compose(t, lists), shape, lists);
  // What is held or owed stands on one day: days that reach today are today's.
  const past = (said: Stretch | null, kept: Stretch | null): Stretch | null => (said ? (said.to >= asOf ? null : said) : kept);
  if (topic.shape === "afford") return affordChanged(topic, s, word, lists);
  if (topic.shape === "safe") return money || s.item || word || s.person ? null : safeChanged(s, lists);
  // Money beside a name is an entry, or a change to one: never part of a question about the past.
  if (money) return null;
  if (s.person) {
    return topic.shape === "owe" && !s.item && !s.wallet ? redo({ ...topic, person: s.person, when: past(s.when, topic.when) }) : null;
  }
  // Leaving something out is asked of a sum, an average or the like, never of a balance or a bill.
  if (s.but) {
    if (s.item || s.group || word) return null;
    // Under a chart, or what the most went to: the chart of the rest.
    if (topic.shape === "chart" && !s.when && !s.wallet) return same(`${topic.text.replace(/[?!.\s]+$/, "")} without ${leftOutWords(s.but)}`, "chart", lists);
    if (topic.shape === "biggest") return same(tidy(`chart my spending without ${leftOutWords(s.but)}${when ? ` ${whenWords(when, asOf)}` : ""}`), "chart", lists);
    if ((topic.shape !== "spend" && topic.shape !== "figure") || topic.of.item !== null || topic.of.word !== null) return null;
  }
  switch (topic.shape) {
    case "spend":
      return income ? redo({ ...topic, shape: "earn", of: { ...NOTHING, item: s.item }, when }) : redo({ ...topic, of: swap(), when }, s.but ? ["spend", "figure"] : "spend");
    case "earn":
      return s.wallet || word ? null : s.item && !income ? redo({ ...topic, shape: "spend", of: { ...NOTHING, item: s.item }, when }) : redo({ ...topic, of: { ...NOTHING, item: s.item ?? topic.of.item }, when });
    case "figure": {
      const f = topic.figure;
      if (f?.kind === "rest") return income ? null : redo({ ...topic, shape: "spend", of: swap(), when }, ["spend", "figure"]);
      if (!f || f.kind === "sum") return income || !f ? null : s.item || word || s.group ? redo({ ...topic, shape: "spend", of: { ...swap() }, when }) : redo({ ...topic, of: swap(), when });
      if (f.kind === "peak" && word) return null;
      if (f.kind === "cost" || f.kind === "paid") return !s.item || s.wallet || word ? (s.when && !s.item && f.kind === "paid" ? redo({ ...topic, when }) : null) : isBill(s.item, reference) ? redo({ ...topic, of: { ...NOTHING, item: s.item }, when }, ["figure", "bill"]) : redo({ ...topic, shape: "spend", of: { ...NOTHING, item: s.item }, when: s.when });
      if (f.kind === "average" && f.income !== income && s.item) return null;
      return redo({ ...topic, of: swap(), when });
    }
    case "list":
      return income || word ? null : redo({ ...topic, of: swap(), when });
    case "bill":
      if (word || s.wallet || (s.item && !isBill(s.item, reference))) return null;
      return redo({ ...topic, of: { ...NOTHING, item: s.item ?? topic.of.item }, when: s.when }, ["bill", "figure"]);
    case "billMoved":
      return s.item && isBill(s.item, reference) && !s.wallet && !word && !s.when ? redo({ ...topic, of: { ...NOTHING, item: s.item } }) : null;
    case "came":
      return s.when && !s.item && !s.wallet && !word ? redo({ ...topic, when: s.when }, ["came", "earn", "figure"]) : null;
    case "last":
      return s.when || s.wallet || s.group ? null : redo({ ...topic, of: { ...NOTHING, item: s.item, word } });
    case "balance":
      // "And in june?", "and last month?": the same accounts at the end of those days; "and now?" is today's.
      if (s.item || word || (!s.wallet && !s.when)) return null;
      return redo({ ...topic, of: s.wallet ? { ...NOTHING, wallet: s.wallet } : topic.of, ...(s.wallet ? { held: "wallet" as const, accounts: undefined } : {}), when: past(s.when, topic.when) });
    case "worthWhy":
      // "And in july?", "and wallet b?", after why something changed.
      return s.item || word || (!s.when && !s.wallet) ? null : redo({ ...topic, ...(s.wallet ? { why: "account" as const, of: { ...NOTHING, wallet: s.wallet } } : {}), when: s.when ?? topic.when });
    case "owe":
      // "And in june?", after what was owed to one of them.
      return s.item || word || s.wallet || !s.when ? null : redo({ ...topic, when: past(s.when, topic.when) });
    case "saved":
      return s.item || word || s.wallet || !s.when ? null : redo({ ...topic, when: past(s.when, topic.when) });
    case "limit":
      return s.item && !s.when && !s.wallet && !word ? redo({ ...topic, of: { ...NOTHING, item: s.item } }) : null;
    case "pair":
      // The same two in another month; a third kind is its own figure.
      return s.item ? redo({ ...topic, shape: "spend", of: { ...NOTHING, item: s.item }, when }) : s.when && !s.wallet && !word ? redo({ ...topic, when }) : null;
    // A chart of two periods set side by side, and then another kind: the same two periods. Any other chart is the chart's own to change.
    case "chart":
    case "periods": {
      const periods = comparedPeriods(topic.text, asOf);
      if (!periods || (topic.shape === "chart" && s.when)) return null;
      if (s.when) return redo({ ...topic, shape: "spend", of: swap(), when: s.when });
      return s.item && !s.wallet ? same(`compare ${s.item} ${bareWhen(byMonth(periods.now), asOf)} and ${bareWhen(byMonth(periods.before), asOf).replace(/^in /, "")}`, "periods", lists) : null;
    }
    case "day":
    case "dearest":
    case "biggest":
      return s.when && !s.item && !s.wallet && !word ? redo({ ...topic, when }) : null;
    default:
      return null;
  }
}

/** A month so far is said by its name: the reader of two months sets the same days of each beside the other again. */
const byMonth = (w: Pick<Stretch, "from" | "to">): Stretch =>
  w.from.endsWith("-01") && w.from.slice(0, 7) === w.to.slice(0, 7) ? { from: w.from, to: lastOfMonth(getYear(w.from), Number(w.from.slice(5, 7))), name: "" } : { from: w.from, to: w.to, name: "" };
const bareWhen = (w: Pick<Stretch, "from" | "to">, asOf: IsoDate): string => whenWords({ ...w, name: "" }, asOf);

/** "What about 5000", "and next month?", "a bag for 3000" after "can I buy shoes for 2000". */
function affordChanged(topic: Topic, s: Short, word: string | null, lists: CarryLists): string | null {
  if (s.person || s.group) return null;
  // A name with an amount and nothing asked is an entry.
  if (!(s.asks || (s.lead && !(s.amount && (s.item || word || s.wallet))))) return null;
  const figure = /(?:₱|php\s*)?(?<![\d.])\d[\d,]*(?:\.\d{1,2})?\s*k?(?:\s*(?:pesos?|php))?\b(?!\s*(?:st|nd|rd|th|days?|weeks?|months?)\b)/i;
  let text = topic.text.replace(/[?!.\s]+$/, "");
  const thingNow = s.item ?? word;
  if (thingNow) {
    // The thing between the verb and its price: "buy [shoes] for 2000", "spend 3000 on [shoes]".
    const at = /\b(buy|afford|get|order|book|purchase|pay(?:\s+for)?)\s+(?:a\s+|an\s+|some\s+|the\s+|my\s+|new\s+)*(.+?)(?=\s+(?:for|at|worth|today|tomorrow|this|next|on|in|from|using|with)\b|$)/i.exec(text);
    if (at?.[1] && at[2] && !figure.test(at[2])) text = text.replace(at[0], `${at[1]} ${/^[aeiou]/i.test(thingNow) ? "an" : "a"} ${thingNow.toLowerCase()}`);
    else if (/\bon\s+\S+/i.test(text)) text = text.replace(/\bon\s+(?:my\s+|the\s+)?\S+/i, `on ${thingNow}`);
    else return null;
  }
  if (s.amount) {
    const now = s.amount;
    if (figure.test(text)) text = text.replace(figure, (m) => `${now}${/\s$/.test(m) ? " " : ""}`);
    else if (/\b(?:buy|afford|get|order|book)\b/i.test(text)) text = `${text} for ${s.amount}`;
    else return null;
  }
  if (s.wallet) text = `${text.replace(new RegExp(`\\s*\\b(?:from|using|with|in)\\s+(?:my\\s+)?(?:${accountsOf(lists.reference).map(esc).join("|")})\\b`, "i"), "")} from ${s.wallet}`;
  if (!thingNow && !s.amount && !s.wallet) return null;
  return same(tidy(text), "afford", lists);
}

/** "And tomorrow?", "this week?", "a day?" after how much is safe to spend: the days ahead, so read as said. */
function safeChanged(s: Short, lists: CarryLists): string | null {
  return s.wallet ? same(`how much can I spend from ${s.wallet}`, "safe", lists) : null;
}
const AHEAD = /\b(today|tonight|tomorrow|this\s+week|next\s+week|this\s+weekend|this\s+month|next\s+month|(?:a|per|each)\s+day|the\s+next\s+\d{1,2}\s+days)\b/i;

/* ── The replies that change nothing but ask something of the answer ────── */

const MOSTLY = /^(?:(?:and|so|ok|but)\s+)?(?:(?:mostly\s+)?on\s+what(?:\s+(?:mostly|mainly))?|(?:mostly|mainly)\s+(?:on\s+)?(?:what|where)|(?:what|where)\s+(?:mostly|mainly)|(?:where|what)\s+did\s+(?:most\s+of\s+)?(?:it|that)\s+(?:all\s+|mostly\s+|mainly\s+)?go(?:\s+(?:to|on))?|sa\s+ano(?:\s+(?:mostly|pinaka(?:malaki|marami)))?|saan\s+(?:napunta|karamihan|mostly))$/i;
const HIGHER = /^(?:(?:and|so|ok|but)\s+)?(?:which|what|alin)\s+(?:one\s+|month\s+|day\s+|of\s+(?:them|the\s+two)\s+)?(?:was|is|has|had|had\s+the|ang)?\s*(?:the\s+)?(?:higher|bigger|more|most|greater|larger|biggest|highest|mas\s+malaki|mas\s+mataas)(?:\s+one)?\b/i;
const LOWER = /^(?:(?:and|so|ok|but)\s+)?(?:which|what|alin)\s+(?:one\s+|month\s+|day\s+|of\s+(?:them|the\s+two)\s+)?(?:was|is|has|had|ang)?\s*(?:the\s+)?(?:lower|smaller|less|least|cheaper|lowest|mas\s+maliit|mas\s+mababa)(?:\s+one)?\b/i;
const GAP = /^(?:(?:and|so|ok)\s+)?(?:what(?:'?s|\s+is|\s+was)?\s+(?:the\s+)?(?:difference|gap)|by\s+how\s+much|how\s+much\s+(?:more|less|higher|lower|is\s+the\s+difference)|(?:the\s+)?difference|magkano\s+(?:ang\s+)?(?:difference|diperensya|pagkakaiba))(?:\s+(?:between\s+)?(?:them|the\s+two|both|it|in\s+all|was\s+it|is\s+it))?$/i;
const BOTH = /^(?:(?:and|so|ok)\s+)?(?:(?:what|how\s+much)\s+(?:is|are|was|were|about)\s+)?(?:both|(?:the\s+)?(?:two|both)(?:\s+of\s+them)?\s+(?:together|combined|in\s+all|added\s+up)|together|combined|altogether|(?:add|sum)\s+(?:them|the\s+two|both)(?:\s+up)?|(?:the\s+)?total\s+of\s+(?:both|the\s+two|them))(?:\s+(?:together|combined))?$/i;
const COMPARE = /^(?:(?:and|so|ok|now|then|please)\s+)?(?:compare|contrast)\s+(?:them|the\s+two|both|those|these|the\s+two\s+of\s+them|the\s+\w+\s+two)(?:\s+(?:please|side\s+by\s+side))?$/i;
/** "Compare it with may", "vs july", "compared to last month": the period just asked about, set beside another. */
const BESIDE =
  /^(?:(?:and|so|ok(?:ay)?|now|then|please|can\s+you|what\s+about|how\s+about|how\s+(?:is|does|did)\s+(?:it|that)(?:\s+look)?)\s+)*(?:(?:compared?|set|put|check|stack(?:\s+up)?)\s+(?:(?:it|that|this|them|those|these)\s+)?(?:up\s+)?(?:with|to|against|beside|vs\.?|versus)|vs\.?|versus|against)\s+(?:(?:in|that\s+of|what\s+(?:it\s+)?(?:was|i\s+spent)\s+in)\s+)?(.+)$/i;
const WHY = /^(?:(?:and|but|so|ok|then|wait)\s+)?(?:why|bakit|how\s+come|what\s+happened)(?:\s+(?:is|was)\s+(?:it|that|this)(?:\s+(?:so|too|that)?\s*(?:high|much|big|expensive|low))?|\s+(?:so|that|ganon|ganun)(?:\s+(?:much|high|big|low))?|\s+then|\s+though|\s+kaya)?$/i;
const WHY_MOVED = /^(?:(?:and|but|so|ok|then|wait)\s+)?(?:(?:why|bakit|how\s+come)(?:\s+(?:is|was|did|has|does)?\s*(?:it|that|this|they)?(?:\s+(?:so|too|that|much|even|a\s+lot))*\s*(?:low(?:er)?|high(?:er)?|less|more|small(?:er)?|big(?:ger)?|chang(?:e|ed)|go(?:ne)?\s+(?:up|down)|went\s+(?:up|down)|drop(?:ped)?|f[ae]ll(?:en)?|increased?|decreased?|gr[eo]w)?)?|what\s+(?:happened|changed)(?:\s+(?:to|with)\s+(?:it|them))?|what\s+made\s+(?:it|them)\s+(?:change|drop|fall|grow|go\s+(?:up|down)))(?:\s+(?:then|though|kaya|since\s+then))?$/i;
const ROWS = /^(?:(?:and|ok|so|now|please|can\s+you)\s+)?(?:(?:show|list|give|let\s+me\s+see|see|view)\s+(?:me\s+)?(?:(?:all\s+)?(?:of\s+)?(?:the\s+|those\s+|these\s+|its\s+)?(?:entries|transactions|records|rows|purchases|list)|them(?:\s+all)?|those|these|all\s+of\s+(?:them|it))|(?:what|which)\s+(?:were|are)\s+(?:they|those|these|the\s+entries)|(?:which|what)\s+(?:entries|ones|purchases)|what\s+did\s+i\s+(?:buy|get|spend\s+it\s+on)|on\s+what|what\s+(?:exactly|on)|(?:the\s+)?entries)(?:\s+(?:one\s+by\s+one|then|please))?$/i;
const COUNT = /^(?:(?:and|ok|so)\s+)?(?:how\s+many\s+(?:times|entries|purchases|was\s+that|is\s+that|were\s+(?:there|they))|how\s+often(?:\s+(?:is\s+that|do\s+i|was\s+(?:that|it)))?|ilang\s+beses)$/i;
const USUAL = /^(?:(?:and|ok|so|but)\s+)?(?:(?:(?:what|how\s+much)\s+(?:is|was)\s+(?:the|my|that|it)\s*)?(?:on\s+)?average(?:\s+(?:a|per)\s+(day|week|month))?|(?:how\s+much\s+(?:is\s+(?:that|it)\s+)?)?(?:a|per|each|every)\s+(day|week|month)|(?:(?:is|was)\s+(?:that|it|this)\s+)(?:a\s+lot|normal|usual|too\s+(?:much|high)|high|low|ok(?:ay)?|good|bad)|(?:what\s+(?:is|do\s+i)\s+)?(?:my\s+)?usual(?:ly)?(?:\s+spend)?)$/i;
const PERCENT = /^(?:(?:and|ok|so)\s+)?(?:what|how\s+many)\s+(?:percent(?:age)?|share|part|%)(?:\s+(?:is|was)\s+(?:that|it|this))?(?:\s+of\s+(?:the\s+total|my\s+(?:total\s+)?spending|everything|all\s+of\s+it|it\s+all))?$|^how\s+much\s+of\s+(?:my\s+)?(?:total\s+)?spending\s+(?:is|was)\s+(?:that|it)$/i;
const TOP = /^(?:(?:and|ok|so)\s+)?(?:(?:what|which)(?:\s+(?:one|entry|purchase))?\s*(?:'?s|\s+is|\s+was)?|show(?:\s+me)?)\s+(?:the\s+|my\s+)?(biggest|largest|highest|most\s+expensive|cheapest|smallest|lowest)(?:\s+(?:one|entry|purchase|of\s+(?:them|those)))?$/i;
/** What is still missing for a goal just asked about. */
const MORE_NEEDED =
  /^(?:(?:and|so|ok|but|then)\s+)*(?:how\s+much\s+(?:more|is\s+(?:still\s+)?(?:left|missing|needed)|(?:do|would|will)\s+i\s+(?:still\s+)?need)|(?:how\s+much|what)(?:'s|\s+is)?\s+(?:still\s+)?(?:left|missing)|how\s+(?:far|long|close)|when\s+(?:will|would|can)\s+i|am\s+i\s+on\s+track|will\s+i\s+(?:make|reach|hit)|magkano\s+pa)\b(?!.*\d)(?:\s+(?:do|does|would|will|i|it|is|to|there|save|go|need|still|take|reach|make|hit|get|until|till|be|on|pa|ang|kulang|kailangan|ko|then|now))*$/i;
/** One account more, beside the ones just asked about. */
const WITH = /^(?:(?:and|ok|so|now|what\s+about|how\s+about)\s+)*(?:(?:together\s+|also\s+)?with|plus|add(?:ing)?|includ(?:e|ing))\b/i;
/** The accounts just asked about, taken as one sum. */
const TOGETHER =
  /^(?:(?:and|so|ok|what\s+about|how\s+about|how\s+much\s+(?:is|are|do\s+i\s+have)|what(?:'?s|\s+is|\s+are)?)\s+)*(?:(?:it|that|they|them|those)\s+)?(?:(?:add|sum)\s+(?:them|both|the\s+(?:two|three)|it\s+all)(?:\s+(?:up|together))?|(?:the\s+)?(?:total|sum)(?:\s+(?:of|for)\s+(?:them|both|the\s+(?:two|three)|those)(?:\s+two)?)?|(?:(?:them|both|all|all\s+of\s+them|the\s+(?:two|three)|all\s+(?:two|three))\s*(?:of\s+them\s*)?)?(?:together|combined|altogether|in\s+(?:total|all)|added(?:\s+(?:up|together))?)|both(?:\s+of\s+them)?|all\s+(?:two|three|four)|the\s+(?:two|three)(?:\s+of\s+them)?)$/i;
const PEAK = /^(?:(?:and|ok|so|but)\s+)?(?:which|what|on\s+(?:which|what))\s+(day|week|month)\s+(?:(?:was|is|had)\s+)?(?:did\s+(?:i|we)\s+spend\s+)?(?:it\s+)?(?:the\s+)?(highest|biggest|largest|most|peak|lowest|least|smallest|cheapest)(?:\s+(?:one|spending|expense))?$/i;
const LATEST = /^(?:(?:and|ok|so)\s+)?(?:when\s+(?:was|is)\s+(?:the|my)\s+last(?:\s+(?:one|time|entry))?|when\s+did\s+i\s+last\s+(?:buy|pay|get)\s+(?:it|that|one)|(?:the\s+)?last\s+(?:one|time))$/i;
const LIMIT = /^(?:(?:and|ok|so|but)\s+)?(?:(?:what(?:'?s|\s+is)\s+(?:the|my|its)\s+(?:limit|budget)(?:\s+(?:for|on)\s+(?:it|that))?)|(?:is|was)\s+(?:that|it)\s+(?:over|within|under|past)\s+(?:my|the|its)\s+(?:limit|budget)|am\s+i\s+over(?:\s+(?:it|my\s+limit|the\s+limit))?|how\s+much\s+(?:is\s+)?left(?:\s+(?:of|in|on)\s+(?:it|that|the\s+(?:limit|budget)|my\s+(?:limit|budget)))?)$/i;
const DRAW = /^(?:(?:and|ok|so|now|then|please|can\s+you)\s+)?(?:chart|graph|plot|draw|visuali[sz]e|show)\b/i;
const LEAST_TOO = /^(?:(?:and|so|ok|but|what\s+about|how\s+about|which\s+(?:one\s+)?(?:was|is)|what\s+(?:was|is))\s+)*(?:the\s+|my\s+)?(?:least|lowest|smallest|cheapest)(?:\s+(?:one|month|week|year))?$/i;
const MOST_TOO = /^(?:(?:and|so|ok|but|what\s+about|how\s+about|which\s+(?:one\s+)?(?:was|is)|what\s+(?:was|is))\s+)*(?:the\s+|my\s+)?(?:most|highest|biggest|largest)(?:\s+(?:one|month|week|year))?$/i;
const WENT_UP = /^(?:(?:and|so|ok)\s+)?(?:which|what|did\s+(?:it|they|that))(?:\s+one|\s+of\s+(?:them|the\s+two))?\s*(?:has\s+|have\s+)?(?:went|gone|go|going|is\s+going)?\s*(?:up|down)(?:\s+(?:more|the\s+most|most))?$/i;
const ASIDE =
  /\b(?:higher|lower|bigger|smaller|biggest|smallest|highest|lowest|cheapest|difference|why|which|when|where|what|who|how|compare|thanks?|salamat|sure|yes|no|not|ok(?:ay)?|good|bad|nice|cool|great|fine|wow|really|seriously|right|correct|true|false|wrong|accurate|exact(?:ly)?|same|more|less|most|least|much|many|other|others|else|rest|help|next|last|first|second|third|another|everything|before|after|total|average|percent|share|chart|graph|pie|bars?|table|list|show|open|undo|cancel|delete|remove|edit|change|save|add|skip|move|stop|wait|continue|go|you|your|me|app|system|ai|chat|answer|question|explain|details?|summary|advice|suggest\w*|ideas?|tips?|it|that|this|them|those|these|there|one|ones|everyone|talaga|sigurado|tama|mali|ano|sino|bakit|saan|kailan|paano|limit|budget|income|expenses?|spending|savings?|plans?|debts?|balance|entries|entry|hello|hi|hey)\b/i;

/** How a topic counts as an amount, for "which was higher" and "both together". */
function weighed(t: Topic | null, lists: CarryLists): { readonly value: number; readonly label: string; readonly t: Topic } | null {
  if (!t) return null;
  const w = t.when;
  if (!w) return null;
  const income = t.shape === "earn";
  const to = w.to > lists.asOf ? lists.asOf : w.to;
  return { value: amountOver(t.of, lists.transactions, w.from, to, income), label: `${thingWords(t.of, income ? "Income" : "Spending")} ${inWhen(nameOf(w, lists.asOf))}`.replace(/^./, (c) => c.toUpperCase()), t };
}
/** A stretch with a name to say it by, for the ones worked out here. */
const nameOf = (w: Stretch, asOf: IsoDate): Stretch => (w.name ? w : { ...w, name: whenWords(w, asOf).replace(/^(?:in|on|from) /, "") });

/**
 * "Compare it with may" after June's figure is June against May. A month named
 * alone in a comparison is set beside this month when nothing came before it,
 * which is the wrong month here (`comparedPeriods`, 23 December 2026).
 */
function setBeside(said: string, topic: Topic, lists: CarryLists): Carried | null {
  const { asOf } = lists;
  if (!["spend", "list", "earn", "periods", "figure"].includes(topic.shape) || topic.person) return null;
  const rest = BESIDE.exec(said.trim().replace(/[?!.\s]+$/, "").replace(/\s+/g, " "))?.[1];
  if (!rest) return null;
  const other = stretchSaid(rest, topic, asOf);
  if (!other || withoutStretch(rest.replace(RELATIVE, " ")).replace(/\b(?:the|in|of|my|too|please|instead)\b/gi, " ").trim() !== "") return null;
  const now = topic.shape === "periods" ? (comparedPeriods(topic.text, asOf)?.now ?? null) : topic.when;
  const first = now && byMonth(now);
  if (!first || first.from === other.from) return null;
  const [later, earlier] = first.from > other.from ? [first, other] : [other, first];
  const income = topic.shape === "earn" || (topic.shape !== "figure" && topic.list?.set.type === "Revenue") || (topic.shape === "periods" && /\b(?:income|earn\w*|revenue|came\s+in)\b/i.test(topic.text));
  if (topic.shape === "list" && topic.list?.set.type && topic.list.set.type !== "Spending" && !income) return null;
  const what = thing(topic.of);
  const text = tidy(`compare ${income ? `my income${what ? ` from ${what}` : ""}` : what || "my spending"}${fromWallet(topic.of)} ${bareWhen(later, asOf)} and ${bareWhen(earlier, asOf).replace(/^in /, "")}`);
  return comparedPeriods(text, asOf) ? { text } : null;
}

function aside(said: string, state: State, lists: CarryLists): Carried | null {
  const { topic, sums } = state;
  if (!topic) return null;
  const t = said.trim().replace(/[?!.\s]+$/, "").replace(/\s+/g, " ").replace(/\bwhat[’']s\b/i, "what's");
  if (!t || t.split(" ").length > 12) return null;
  const { asOf, reference } = lists;
  const again = (next: Topic, shape: Shape | readonly Shape[]): Carried | null => {
    const text = same(compose(next, lists), shape, lists);
    return text ? { text } : null;
  };
  const has = !isEverything(topic.of);
  const when = topic.when;
  // "And my savings?", after why everything changed: why the savings did, over the same days.
  if (topic.shape === "worthWhy") {
    const other = /^(?:(?:and|but|so|what\s+about|how\s+about)\s+)+(?:my\s+|the\s+)?(savings?|ipon|net\s*-?\s*worth|wallets?|money)$/i.exec(t)?.[1]?.toLowerCase();
    const why = !other ? null : /^(?:saving|ipon)/.test(other) ? ("savings" as const) : /worth/.test(other) ? ("worth" as const) : ("money" as const);
    if (why && why !== topic.why) return again({ ...topic, why, of: NOTHING }, "worthWhy");
  }
  const figure = topic.shape === "figure" ? topic.figure : undefined;
  const amount = topic.shape === "spend" || topic.shape === "list" || (figure !== undefined && ["times", "share", "why", "average"].includes(figure.kind));

  // Two figures just given, set against each other: two kinds or two months of one question, or the last two sums asked for.
  // The two kinds set side by side, still, after "why" was asked of one of them.
  const beside = topic.shape === "pair" ? topic : state.pair?.pair && topic.of.item !== null && state.pair.pair.includes(topic.of.item) ? state.pair : null;
  if (beside && beside !== topic && COMPARE.test(t)) return again(beside, "pair");
  const month = (beside ?? topic).when ?? stretchIn("this month", asOf);
  const periods = topic.shape === "periods" ? comparedPeriods(topic.text, asOf) : null;
  const pair = beside?.pair && month && (beside === topic || HIGHER.test(t) || LOWER.test(t) || GAP.test(t) || BOTH.test(t)) ? beside.pair.map((item): Topic => ({ ...topic, shape: "spend", of: { ...NOTHING, item }, when: month })) : periods ? [periods.now, periods.before].map((w): Topic => ({ ...topic, shape: "spend", when: { from: w.from, to: w.to, name: "" } })) : null;
  const [a, b] = (pair ?? sums.slice(-2)).length === 2 ? (pair ?? sums.slice(-2)).map((x) => weighed(x, lists)) : [];
  if (a && b && a.label !== b.label) {
    // "By how much", after which of two kinds went up: how far each moved.
    if (GAP.test(t) && beside && state.weighed && state.moved) return pairMoved(beside, lists);
    const [more, less] = a.value >= b.value ? [a, b] : [b, a];
    const gap = more.value - less.value;
    if (COMPARE.test(t) && !pair) {
      const one = JSON.stringify(a.t.of) === JSON.stringify(b.t.of);
      const text = one
        ? same(`compare ${thing(b.t.of) || "my spending"}${fromWallet(b.t.of)} ${bareWhen(a.t.when!, asOf)} and ${bareWhen(b.t.when!, asOf).replace(/^(?:in|on) /, "")}`, "periods", lists)
        : a.t.of.item && b.t.of.item && a.t.when?.from === b.t.when?.from && a.t.when?.to === b.t.when?.to
          ? same(`compare ${a.t.of.item} and ${b.t.of.item} ${bareWhen(b.t.when!, asOf)}`, "pair", lists)
          : null;
      if (text) return { text };
    }
    if (HIGHER.test(t) || LOWER.test(t) || GAP.test(t) || COMPARE.test(t)) {
      if (gap === 0) return { say: `**The same: ${formatMoney(more.value)} each.** ${a.label}, and ${b.label}.` };
      const [lead, other] = LOWER.test(t) ? [less, more] : [more, less];
      return { say: `**${lead.label} was ${LOWER.test(t) ? "lower" : "higher"}, by ${formatMoney(gap)}**: ${formatMoney(lead.value)} against ${formatMoney(other.value)} for ${other.label}.` };
    }
    if (BOTH.test(t)) return { say: `**${formatMoney(a.value + b.value)} together**: ${a.label} ${formatMoney(a.value)}, ${b.label} ${formatMoney(b.value)}.` };
  }
  // "And before that?" after when it was last: all of them, newest first.
  if (topic.shape === "last" && topic.of.item && /^(?:(?:and|what\s+about|how\s+about|when\s+was)\s+)*(?:(?:the\s+)?(?:one|time|ones|times)\s+)?before\s+(?:that|it|then)$|^(?:and\s+)?(?:the\s+)?(?:previous|earlier)(?:\s+(?:ones?|times?))?$/i.test(t)) return again({ ...topic, shape: "list", when: null, list: { set: {}, count: null, order: "newest", how: "list" } }, "list");

  // The kind the least went to, when the lists know it: a transfer's fee is no list of its own.
  const lowest = figure?.kind === "lowest" ? lowestKind(figure, lists.transactions, asOf) : null;
  const low = lowest !== null && kindsOf(reference).includes(lowest) ? lowest : null;
  if (figure?.kind === "lowest" && MOST_TOO.test(t)) return { text: tidy(`what did I spend the most on${figure.of.wallet ? ` from ${figure.of.wallet}` : ""} ${inWhen(figure.when)}`) };
  if (low && figure?.kind === "lowest" && ROWS.test(t)) return again({ ...topic, of: { ...topic.of, item: low }, when: figure.when, shape: "list", list: { set: {}, count: null, order: "newest", how: "list" } }, "list");
  // "Why did it change", "why is it lower", after what an account or everything came to: what moved it (`worthWhy.ts`).
  if (topic.shape === "balance" && !(topic.accounts && topic.accounts.length > 1) && !/\b(?:negative|minus|below|under)\b/i.test(t) && WHY_MOVED.test(t)) {
    const days = !topic.when ? "" : topic.when.from === topic.when.to ? `since ${formatMedium(addDays(topic.when.to, 1))}` : whenWords(topic.when, asOf);
    return { text: worthWhyQuestion(topic.of.wallet ? "account" : topic.held === "worth" ? "worth" : topic.held === "savings" ? "savings" : "money", topic.of.wallet, days) };
  }
  if (WHY.test(t)) {
    if (topic.shape === "balance" && topic.of.wallet && /\b(?:negative|minus|below)\b/i.test(said)) return { text: `why is ${topic.of.wallet} negative` };
    // "Why", after what the least went to: why that one was so little.
    if (figure?.kind === "lowest") return low ? again({ ...topic, of: { ...topic.of, item: low }, shape: "figure", figure: { kind: "why", of: { ...topic.of, item: low }, when: figure.when, said: "less" } }, "figure") : null;
    if ((!amount && !pair && topic.shape !== "earn") || figure?.kind === "why") return null;
    // Two sums were set side by side: why the higher one was.
    const about = a && b && (pair || state.weighed) ? (a.value >= b.value ? a.t : b.t) : topic;
    if (about.shape === "earn") return again({ ...about, shape: "figure", figure: { kind: "why", of: about.of, when: about.when ?? stretchIn("this month", asOf)!, income: true } }, "figure");
    return again({ ...about, shape: "figure", figure: { kind: "why", of: about.of, when: about.when ?? stretchIn("this month", asOf)! } }, "figure");
  }
  if (topic.shape === "balance" && topic.of.wallet && /^(?:(?:and|but|so)\s+)?(?:why|bakit|how\s+come)\b.*\b(?:negative|minus|below\s+zero|under\s+zero)\b/i.test(t)) return { text: `why is ${topic.of.wallet} negative` };

  // "And the least?" after which month was the most; "and my biggest?" after how much the last one was.
  if (figure?.kind === "peak") {
    const least = LEAST_TOO.test(t);
    if (least || MOST_TOO.test(t)) return least === figure.least ? null : again({ ...topic, figure: { ...figure, least } }, "figure");
    if (/^(?:(?:and|what\s+about|how\s+about)\s+)+(?:my\s+|the\s+)?(?:income|earnings|kita)$/i.test(t) && !figure.income) return again({ ...topic, of: NOTHING, figure: { ...figure, of: NOTHING, income: true } }, "figure");
  }
  if (figure?.kind === "one") {
    const rank = /^(?:(?:and|what\s+about|how\s+about|what\s+was|how\s+much\s+was)\s+)*(?:my\s+|the\s+)?(last|latest|first|oldest|biggest|largest|most\s+expensive|cheapest|smallest)(?:\s+one)?$/i.exec(t)?.[1]?.toLowerCase();
    const order = !rank ? null : /last|latest/.test(rank) ? "newest" : /first|oldest/.test(rank) ? "oldest" : /cheap|small/.test(rank) ? "smallest" : "largest";
    if (order && order !== figure.order) return again({ ...topic, figure: { ...figure, order } }, "figure");
  }
  if (/^(?:(?:and|what\s+about|how\s+about)\s+)+(?:my\s+|the\s+)?(?:income|earnings|kita)$/i.test(t) && topic.shape === "spend") return again({ ...topic, shape: "earn", of: NOTHING }, "earn");
  if (/^(?:(?:and|what\s+about|how\s+about)\s+)+(?:my\s+|the\s+)?(?:spending|expenses?|gastos)$/i.test(t) && topic.shape === "earn") return again({ ...topic, shape: "spend", of: NOTHING }, "spend");

  // "Which day was the highest" after a month's figure: the day of that month (23 December 2026 sweep: it had no answer).
  const peak = (amount || topic.shape === "earn") && when ? PEAK.exec(t) : null;
  if (peak?.[1] && peak[2] && !topic.of.word) {
    const unit = peak[1].toLowerCase() as "day" | "week" | "month";
    const least = /^(?:lowest|least|smallest|cheapest)$/i.test(peak[2]);
    return again({ ...topic, shape: "figure", figure: { kind: "peak", unit, of: topic.of, when, least, income: topic.shape === "earn" } }, "figure");
  }
  if (amount || topic.shape === "last" || topic.shape === "limit") {
    if (ROWS.test(t) && (has || when) && !topic.of.word) return again({ ...topic, shape: "list", list: { set: has ? {} : { type: "Spending" }, count: null, order: "newest", how: "list" } }, "list");
    if (COUNT.test(t)) return again({ ...topic, shape: "figure", figure: { kind: "times", of: topic.of, when } }, "figure");
    const usual = USUAL.exec(t);
    if (usual) {
      const per = (usual[1] ?? usual[2] ?? "month").toLowerCase() as Per;
      return again({ ...topic, shape: "figure", when: null, figure: { kind: "average", of: topic.of, per, when: null, income: topic.shape === "earn" || (figure?.kind === "why" && figure.income === true) } }, "figure");
    }
    if (PERCENT.test(t) && has) return again({ ...topic, shape: "figure", figure: { kind: "share", of: topic.of, when: when ?? stretchIn("this month", asOf)! } }, "figure");
    const top = TOP.exec(t);
    if (top?.[1]) {
      const least = /^(?:cheapest|smallest|lowest)$/i.test(top[1]);
      if (!has) return least ? null : again({ ...topic, shape: "dearest" }, "dearest");
      return again({ ...topic, shape: "figure", figure: { kind: "one", pick: null, of: topic.of, order: least ? "smallest" : "largest", when, said: "what was" } }, "figure");
    }
    if (LATEST.test(t) && has && !topic.of.group) return again({ ...topic, shape: "last" }, "last");
    if (LIMIT.test(t) && topic.of.item && reference.spendingTypes.some((k) => k.name === topic.of.item)) return again({ ...topic, shape: "limit" }, "limit");
  }
  // Two accounts or more, asked one after another: "both together", "which has more", "and with Savings Bank".
  if (topic.shape === "balance" && (topic.of.wallet || state.accounts.length > 1)) {
    const here = accountsIn(said, accountsOf(reference));
    const beside = here.length > 0 && WITH.test(t) && !accountsIn(said, accountsOf(reference)).reduce((l, a) => l.replace(new RegExp(esc(a), "ig"), " "), t).replace(WITH, " ").replace(/\b(?:and|my|the|too|also|as\s+well|in|it|that|together|total|account|wallet)\b|[^a-z0-9]+/gi, " ").trim();
    const all = beside ? [...new Set([...state.accounts, ...here])] : state.accounts;
    if (all.length > 1 && (beside || (here.length === 0 && TOGETHER.test(t)))) return again({ ...topic, accounts: all }, "balance");
    if (all.length > 1 && !when && here.length === 0 && (HIGHER.test(t) || LOWER.test(t) || GAP.test(t) || COMPARE.test(t))) return { text: `which has more, ${all.slice(0, -1).join(", ")} or ${all[all.length - 1]}` };
  }
  // "And now?", after what was held last month; "and my savings?", after the wallets.
  if ((topic.shape === "balance" || topic.shape === "owe") && when && /^(?:(?:and|but|so|what\s+about|how\s+about)\s+)*(?:right\s+)?(?:now|today|currently|at\s+the\s+moment|ngayon)(?:\s+(?:na|naman))?$/i.test(t)) return again({ ...topic, when: null }, topic.shape);
  if (topic.shape === "balance" && topic.held !== "savings" && /^(?:(?:and|but|so|what\s+about|how\s+about|how\s+much\s+(?:is|are|was|were))\s+)+(?:in\s+)?(?:my\s+|the\s+)?(?:savings?|ipon)$/i.test(t)) return again({ ...topic, of: NOTHING, held: "savings" }, "balance");
  if (topic.shape === "balance" && /^(?:(?:and|ok|so)\s+)?(?:(?:how\s+much\s+(?:do\s+i\s+have\s+)?)?(?:in\s+)?(?:total|all|everything|altogether)|all\s+(?:my\s+)?(?:accounts|wallets|of\s+(?:them|it))|(?:the\s+)?rest|the\s+others)$/i.test(t)) return { text: "how much do I have in all" };
  // A chart of a question put together here: its words are nowhere in the chat for the chart readers to find.
  if (state.carried && amount && when && (drawsBack(t) ?? drawReply(t)) !== null && DRAW.test(t)) return { text: tidy(`chart my ${thing(topic.of)} spending${fromWallet(topic.of)} ${whenWords(when, asOf)}${/\b(?:pie|donut)\b/i.test(t) ? " as a pie" : ""}`) };
  if (WENT_UP.test(t) && beside) return pairMoved(beside, lists);
  if (topic.shape === "plans" && /^(?:(?:and|so|ok)\s+)?(?:which|what|when|ano)(?:\s+(?:one|plan))?\s*(?:'?s|\s+is|\s+are|\s+do\s+i\s+pay)?\s+(?:up\s+)?(?:the\s+)?(?:next|first|soonest|nearest|una)(?:\s+(?:one|plan|due))?$/i.test(t)) return { text: "which plan is next" };
  return null;
}

/** "Which one went up", after two kinds were set against each other: each against the stretch before. */
function pairMoved(topic: Topic, lists: CarryLists): Carried | null {
  const { asOf, transactions } = lists;
  const w = topic.when ?? stretchIn("this month", asOf);
  if (!w || !topic.pair || !isWholeMonth(w)) return null;
  const before = relative("the month before", { ...topic, when: w }, asOf);
  if (!before) return null;
  const to = w.to > asOf ? asOf : w.to;
  // A month still running is set against the same days of the one before.
  const end = w.to > asOf ? addDays(before.from, daysBetween(w.from, asOf)) : before.to;
  const moved = topic.pair.map((item) => {
    const of = { ...NOTHING, item };
    const now = amountOver(of, transactions, w.from, to);
    const was = amountOver(of, transactions, before.from, end > before.to ? before.to : end);
    return { item, now, was, by: now - was };
  });
  const line = (m: (typeof moved)[number]): string => `${m.item} ${m.by === 0 ? `stayed at ${formatMoney(m.now)}` : `went ${m.by > 0 ? "up" : "down"} ${formatMoney(Math.abs(m.by))}, from ${formatMoney(m.was)} to ${formatMoney(m.now)}`}`;
  const most = [...moved].sort((a, b) => b.by - a.by);
  const month = nameOf({ ...w, name: "" }, asOf).name;
  const past = nameOf({ ...before, name: "" }, asOf).name;
  const lead = most[0]!.by <= 0 ? "**Neither went up.**" : most[1]!.by > 0 ? `**Both went up, ${most[0]!.item} the most.**` : `**${most[0]!.item} went up.**`;
  return { say: `${lead} ${moved.map(line).join("; ")}, ${month} against ${w.to > asOf ? `the same days of ${past}` : past}.` };
}

/* ── Someone or something meant by a small word ─────────────────────────── */

const RELATION = String.raw`(?:mother|mom|mommy|mama|nanay|father|dad|daddy|papa|tatay|sister|sis|brother|bro|kuya|ate|cousin|pinsan|tita|tito|aunt|auntie|uncle|lola|lolo|friend|boss|classmate|roommate|partner|wife|husband|girlfriend|boyfriend|neighbou?r)`;

/** The one person a message names: a name on the debts, "my brother", or a name after "to", "from" or "paid". Two or more is nobody. */
function personIn(text: string, lists: CarryLists): string | null {
  const people = lists.debts.filter((d) => !d.archived && d.counterpartyType !== "institution");
  const known = people.filter((d) => new RegExp(`(?<![a-z0-9])${esc(d.name)}(?![a-z0-9])`, "i").test(text)).map((d) => d.name);
  if (known.length > 0) return new Set(known).size === 1 ? known[0]! : null;
  const family = new RegExp(String.raw`\bmy\s+${RELATION}\b`, "gi");
  const kin = [...text.matchAll(family)].map((m) => m[0].toLowerCase());
  if (kin.length > 0) return new Set(kin).size === 1 ? kin[0]! : null;
  const met = /\b(?:lent|lend|loaned|owe|owes|borrowed\s+[\d,.]+\s+from|pautang|umutang)\b/i.test(text) ? /\b(?:to|from|kay|si|owe|lent|lend)\s+(?!(?:me|my|the|a|an|him|her|them|us|cash|you|it)\b)([a-z][a-z'-]{2,14})\b/i.exec(text) : null;
  const name = met?.[1] ?? null;
  if (!name || named(name, [...accountsOf(lists.reference), ...kindsOf(lists.reference), ...lists.reference.revenueCategories])) return null;
  return name;
}

/** "Pay him 100 from cash", "how much does she still owe": with the person's name in place of the small word. */
function withPerson(said: string, state: State, lists: CarryLists): string | null {
  const who = state.topic?.shape === "owe" && state.topic.person ? state.topic.person : state.person;
  if (!who || personIn(said, lists)) return null;
  const t = said.trim();
  // "Her gift", "their share": something of theirs, not them.
  const small = /\b(?:he|she|him|siya|niya|kanya)\b|\bher\b(?!\s+(?!back\b|for\b|from\b|the\b|a\b|to\b|now\b|today\b|yesterday\b|again\b|still\b|and\b|with\b|on\b|in\b|my\b)[a-z])/i;
  if (!small.test(t)) return null;
  return t.replace(new RegExp(small.source, "gi"), who);
}

/** "Is it paid", "when did I last buy it", "raise it by 500", "cancel it": with the thing asked about in place of "it". */
function withThing(said: string, state: State, lists: CarryLists): string | null {
  const { topic } = state;
  if (!topic || state.stale) return null;
  const t = said.trim().replace(/\s+/g, " ");
  if (!/\b(?:it|that|this|there|one)\b/i.test(t) || t.split(" ").length > 12) return null;
  const { reference } = lists;
  const only = lists.plans.length === 1 ? lists.plans[0]! : null;
  if (topic.shape === "plans" && !lists.card && only && /^(?:(?:ok|and|so|please|now|then)\s+)*(?:cancel|skip|move|push|postpone|finish|pay|mark|remove|delete|change|make|raise|lower|when|how\s+much)\b/i.test(t)) return t.replace(/\b(?:it|that(?:\s+one)?|this(?:\s+one)?)\b/i, `the ${only} plan`);
  const kind = topic.of.item;
  if (topic.shape === "limit" && kind && !lists.card) {
    const by = /\b(raise|increase|lower|reduce|cut|decrease|bump(?:\s+up)?|up|drop)\s+(?:it|that|the\s+limit)\s+(by|to)\s+((?:₱|php\s*)?\d[\d,.]*k?)\b/i.exec(t) ?? /\b(add)\s+((?:₱|php\s*)?\d[\d,.]*k?)\s+(?:more\s+)?to\s+(?:it|that)\b/i.exec(t);
    if (by) return by[1]!.toLowerCase() === "add" ? `raise my ${kind} limit by ${by[2]}` : `${/^(?:lower|reduce|cut|decrease|drop)$/i.test(by[1]!) ? "lower" : "raise"} my ${kind} limit ${by[2]} ${by[3]}`;
    const to = /\b(?:make|set|change|put|turn)\s+(?:it|that)\s+(?:to\s+|at\s+|into\s+)?((?:₱|php\s*)?\d[\d,.]*k?)\b/i.exec(t);
    if (to) return `set my ${kind} limit to ${to[1]}`;
    if (/\b(?:remove|delete|clear|drop|cancel|take\s+(?:it\s+)?off)\b/i.test(t)) return `remove my ${kind} limit`;
  }
  // The names "it" can stand for, put in and read back: only a question that comes out whole is asked.
  const names = [topic.of.wallet, topic.of.word, topic.of.item, topic.shape === "bill" || topic.figure?.kind === "cost" || topic.figure?.kind === "paid" ? topic.of.item : null].filter((n): n is string => n !== null);
  for (const name of names) {
    const whole = t.replace(/\b(?:it|that(?:\s+one)?|this(?:\s+one)?|there)\b/i, name);
    if (whole === t) continue;
    if (/^(?:please\s+|ok\s+|now\s+)?(?:pay|settle)\b/i.test(whole) && isBill(name, reference)) return whole;
    const read = topicOf(whole, lists);
    if (read && read.shape !== "afford" && read.shape !== "safe" && read.shape !== "plans") return whole;
  }
  return null;
}

/* ── The conversation ───────────────────────────────────────────────────── */

const EMPTY: State = { topic: null, sums: [], pair: null, person: null, carried: false, stale: false, weighed: false, accounts: [] };
/** "From it", "is that over my limit": something said before is pointed at, so it is not a question of its own. */
const POINTS = /\b(?:from|on|in|for|with|using|to|of|by|buy|bought|pay|paid|use|used|is|was|does|did|when|why|how\s+much)\s+(?:it|that(?:\s+one)?|this(?:\s+one)?|there)\b(?!\s+(?:month|week|year|day|time|much|many|i\b))/i;

/** What one message comes to, given what came before it: the question it asks, or nothing. */
function resolve(said: string, state: State, lists: CarryLists): Carried | null {
  // "Him" and "it" are someone and something named before, even in a question that is otherwise whole.
  const person = withPerson(said, state, lists);
  if (person) return { text: person };
  // "Vs july" is a whole comparison by itself, and about the month before it when there is one.
  const set = state.topic ? setBeside(said, state.topic, lists) : null;
  if (set) return set;
  // "When is it due", "can I pay it off", "which one is the biggest", after what is owed.
  if (state.topic?.shape === "owe") {
    const ranked = state.topic.debtTalk?.kind === "ranked" ? firstRanked(state.topic.debtTalk, lists.debts, lists.transactions, lists.asOf) : null;
    const again = debtTalkAgain(said, { person: state.topic.person ?? ranked, toMe: state.topic.toMe ?? false }, lists.debts, lists.asOf);
    if (again && again.toLowerCase() !== said.trim().toLowerCase()) return { text: again };
  }
  // "On what mostly?", "where did most of it go", after what a stretch came to (1 January 2027 sweep).
  if (state.topic?.when && !state.topic.of.item && !state.topic.of.word && (state.topic.shape === "figure" || state.topic.shape === "spend") && MOSTLY.test(said.trim().replace(/[?!.\s]+$/, ""))) {
    return { text: compose({ ...state.topic, shape: "biggest" }, lists) };
  }
  if (state.topic?.over && GAP.test(said.trim().replace(/[?!.\s]+$/, ""))) return { text: "how much am I over on anything" };
  // "Is that good", after what was saved.
  const saved = state.topic ? readSavedAsk(state.topic.text, lists.asOf) : null;
  const good = saved ? savedGoodAgain(said, saved) : null;
  if (good) return { text: good };
  // "How much is left of it", "is that enough", after a limit.
  if (state.topic?.shape === "limit" && state.topic.of.item) {
    const again = limitAgain(said, state.topic.of.item, lists.card || state.topic.limitIf ? (state.topic.limitSaid ?? null) : null);
    if (again) return { text: again };
  }
  // "How much more do I need", "how much is left", "how long will it take", after how a goal is doing: the goal, never what is safe to spend.
  if (state.topic?.shape === "goal" && MORE_NEEDED.test(said.trim().replace(/[?!.\s]+$/, ""))) return { text: compose(state.topic, lists) };
  // "From Wallet B?", "and 5000?", after a move they were only thinking about.
  if (state.topic?.ifMoved) {
    const again = ifMovedAgain(said, state.topic.ifMoved, movedLists(lists));
    const text = again && same(compose({ ...state.topic, ifMoved: again }, lists), "ifMoved", lists);
    if (text) return { text };
  }
  // "And last month?", "from Cash?", "how many times?", after money moved between their accounts.
  if (state.topic?.moved) {
    const again = movedAgain(said, state.topic.moved, movedLists(lists));
    const text = again && same(compose({ ...state.topic, moved: again, when: again.when }, lists), "moved", lists);
    if (text) return { text };
  }
  const own = topicOf(said, lists);
  // "Which week was the highest" is whole, and after July's food it is a week of July, of food.
  const loose = own?.figure?.kind === "peak" && own.figure.when === null && isEverything(own.figure.of) && PEAK.test(said.trim().replace(/[?!.\s]+$/, ""));
  if (own && !loose && !POINTS.test(said)) return null;
  const { topic } = state;
  if (!topic) return null;
  const asked = aside(said, state, lists);
  if (asked) return asked;
  const it = withThing(said, state, lists);
  if (it) return { text: it };
  if (own) return null;
  if (topic.shape === "safe") {
    const ahead = AHEAD.exec(said);
    const left = said.replace(LEAD, " ").replace(AHEAD, " ").replace(TAIL, " ").replace(FILL, " ").replace(/[^a-z0-9]+/gi, " ").trim();
    if (ahead?.[1] && !left) return { text: `how much can I spend ${ahead[1].toLowerCase()}` };
  }
  if (topic.shape === "afford") {
    const ahead = AHEAD.exec(said);
    const left = said.replace(LEAD, " ").replace(AHEAD, " ").replace(TAIL, " ").replace(FILL, " ").replace(/[^a-z0-9]+/gi, " ").trim();
    if (ahead?.[1] && !left) {
      const text = same(tidy(`${topic.text.replace(/[?!.\s]+$/, "").replace(new RegExp(AHEAD.source, "i"), " ")} ${ahead[1].toLowerCase()}`), "afford", lists);
      if (text) return { text };
    }
  }
  const short = readShort(said, topic, lists);
  if (!short || (state.stale && !short.asks)) return null;
  const text = changed(topic, short, lists);
  return text ? { text } : null;
}

const isSum = (t: Topic): boolean => (t.shape === "spend" || t.shape === "earn") && t.when !== null;

function next(state: State, said: string, lists: CarryLists): State {
  const person = personIn(said, lists) ?? state.person;
  const onto = (topic: Topic, carried: boolean): State => ({ topic, sums: isSum(topic) ? [...state.sums, topic].slice(-2) : state.sums, pair: topic.shape === "pair" ? topic : state.pair, person: topic.person ?? person, carried, stale: false, weighed: false, accounts: topic.shape !== "balance" ? [] : topic.accounts ?? (topic.of.wallet ? [...new Set([...state.accounts, topic.of.wallet])] : []) });
  if (asksNothing(said)) return { ...state, person };
  const read = resolve(said, state, lists);
  if (read && "text" in read) {
    const topic = topicOf(read.text, lists);
    return topic ? onto(topic, true) : { ...state, person, weighed: false };
  }
  // Something asked of the answer leaves what it was about as it was.
  if (read) return { ...state, person, weighed: true, moved: WENT_UP.test(said.trim().replace(/[?!.\s]+$/, "")) };
  // After a chart the drawing itself is set beside the other month, by what draws it; what follows is about those two.
  const drawn = state.topic?.shape === "chart" ? setBeside(said, { ...state.topic, shape: "spend", of: { ...(thingIn(withoutStretch(state.topic.text), lists.reference) ?? NOTHING), word: null } }, lists) : null;
  const own = topicOf(drawn && "text" in drawn ? drawn.text : said, lists);
  if (own) return onto(own, false);
  if (plainlyDone(said) || (/\d/.test(withoutPeriods(said)) && !/\?\s*$/.test(said))) return { ...state, person, stale: true, weighed: false };
  return { ...state, person, weighed: false };
}
const withoutPeriods = (t: string): string => t.replace(new RegExp(PERIOD_WORDS.source, "gi"), " ");

/**
 * The message as a question of its own, read with the owner's messages
 * before it, oldest first. Null when it stands on its own or follows nothing.
 */
export function carryOn(said: string, before: readonly string[], lists: CarryLists): Carried | null {
  if (!said.trim() || said.trim().split(/\s+/).length > 16 || /\n/.test(said.trim()) || asksNothing(said)) return null;
  const state = before.slice(-8).reduce((s, m) => next(s, m, lists), EMPTY);
  if (!state.topic && !state.person) return null;
  const read = resolve(said, state, lists);
  return read && "text" in read && read.text.toLowerCase() === said.trim().toLowerCase() ? null : read;
}
