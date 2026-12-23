/**
 * What an account held on a day gone by: "how much did I have in Wallet B
 * in july", "what was my balance last month", "balance at the end of july",
 * "how much did I start august with".
 *
 * 23 December 2026 sweep. The first was answered with today's balance, said
 * as if it were July's, and the rest went to the model, which was never
 * handed a past balance. The ledger is continuous (docs/08, rule Y1), so a
 * day's balance is every entry up to it, the same sum as today's
 * (`balances.ts`) stopped earlier.
 *
 * Strict on purpose, as `figureAsk.ts` is: every word has to be understood,
 * so "how much did I have for food in july" is left to the readers of
 * spending, and today's balance keeps its own answer (`quickAsk.ts`).
 */
import { accountsIn } from "./betweenAccounts";
import { walletBalance, walletDelta } from "./balances";
import { wantsChart } from "./charts";
import { addDays, formatMedium, lastOfMonth, MONTH_NAMES } from "./dates";
import { netWorth, positionsOf, type Debt } from "./debt";
import { stretchIn, withoutStretch, type Stretch } from "./figureAsk";
import { periodLast } from "./periodPhrase";
import { formatMoney, type Centavos } from "./money";
import type { IsoDate, ReferenceLists, Transaction } from "./types";

export interface BalanceThen {
  /** One account, every spending wallet, the savings, all of it less what is owed, or what was owed. */
  readonly of: "wallet" | "all" | "savings" | "worth" | "owed";
  readonly wallet: string | null;
  /** The debt or person asked about, for what was owed; null is every one of them. */
  readonly debt?: string | null;
  /** What was owed to the owner, rather than by them: "how much did people owe me in july". */
  readonly toMe?: boolean;
  /** The other accounts named beside it: "how much did I have in Cash and Wallet A in july". */
  readonly also?: readonly string[];
  /** The balance after this day's entries. */
  readonly day: IsoDate;
  /** The days asked about, when more than one: what came in and went out over them is said beside it. */
  readonly over: Stretch | null;
  /** "How much did I start august with": the day before is what counts. */
  readonly opens: IsoDate | null;
}

const esc = (w: string): string => w.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
/** Asked of a time gone by. "Balance at the end of july" has no verb, and is a question all the same. */
const PAST = /\b(?:had|was|were|held|did|used\s+to\s+(?:have|hold)|meron\s+ako|laman\s+(?:ng|noon))\b/i;
const HOLDS = /\b(?:ha(?:d|ve)|held|hold(?:ing)?|balances?|laman|natira|left|remaining|start(?:ed|ing)?|beg[iau]n(?:ning)?|open(?:ed|ing)?|end(?:ed)?|clos(?:e|ed|ing)|worth|inside|sitting)\b/i;
const OPENS = /\b(?:start(?:ed|ing)?|beg[iau]n(?:ning)?|open(?:ed|ing)?)\b/i;
/** What only other readers answer: spending, income, debts, plans, budgets, lists, files, and anything still to come. */
const NOT_THIS =
  /\b(?:sp[ei]nd\w*|spent|paid|pay|bought|buy|cost\w*|earn\w*|receiv\w*|came|got|went|save[ds]?|saving\s+(?:up|for)|owe[sd]?|debts?|loans?|credit|budget\w*|limits?|allocat\w*|goals?|plan\w*|afford|need\w*|safe|will|would|could|should|can|if|entr(?:y|ies)|transactions?|records?|statements?|pdf|csv|export|file|list|average|usual\w*|typical\w*|why|when|which|who|charts?|graphs?|compare[ds]?|vs|versus|than|difference|change[ds]?|wrong|missing|really|actual\w*|supposed|add|set|make|put|move|transfer\w*|delete|remove|edit)\b/i;
/** Debt questions that are not what was owed on a day: what was paid, borrowed or due, and why. */
const OTHER_OWED = /\b(?:pa(?:y|id)|borrow\w*|lent|lend|due|interest|fees?|charges?|why|when|who|entr(?:y|ies)|transactions?|list|history|statement|pdf|csv|export|file|will|would|should|could|can|if|add|record|compare[ds]?|than|vs|versus)\b/i;
const WORTH = /\bnet\s*worth\b|\bworth\b/i;
const SAVINGS = /\b(?:savings?|ipon)\b/i;
/** The question's own words, once its days and its account are taken out. */
const LITTLE =
  /\b(?:how|much|many|what|what'?s|is|are|was|were|did|do|does|have|has|had|held|hold|holds|holding|used|i|my|the|a|an|me|we|our|of|in|on|at|to|for|from|with|by|as|up|until|till|sa|ng|ang|noong|nung|ako|ko|meron|magkano|laman|pera|money|cash\s+on\s+hand|balances?|total|all|altogether|together|overall|accounts?|wallets?|left|remaining|natira|there|then|back|just|only|end(?:ed)?|start(?:ed|ing)?|beg[iau]n(?:ning)?|open(?:ed|ing)?|clos(?:e|ed|ing)|before|after|day|that|sitting|inside|usable|spending|net|worth|networth|savings?|ipon|show|see|tell|know|please|pls|po|and|so|ok|okay|hey|it|month|week|year)\b/gi;

/** What was owed on a day gone by: "how much did I owe Ben last month", "bank loan balance in july", "did ana owe me anything in june". */
function readOwedThen(t: string, debts: readonly Debt[], asOf: IsoDate): BalanceThen | null {
  const called = (d: Debt): string | undefined => [d.name, d.counterparty].filter((w) => w.trim().length > 1).sort((a, b) => b.length - a.length).find((w) => new RegExp(`(?<![a-z0-9])${esc(w)}(?![a-z0-9])`, "i").test(t));
  const debt = [...debts].filter((d) => called(d)).sort((a, b) => (called(b)?.length ?? 0) - (called(a)?.length ?? 0))[0];
  const owing = /\b(?:ow(?:e|ed|ing)|utang|debts?|loans?|outstanding)\b/i.test(t);
  if (!debt && !owing) return null;
  // "How much did I have in maya credit last month": on a debt, what was held there is what was owed.
  if (!owing && !/\b(?:balances?|left|remaining|natitira|(?:have|had)\s+(?:in|on|with)|(?:was|were)\s+(?:in|on))\b/i.test(t)) return null;
  if (!PAST.test(t) && !/\b(?:balances?|outstanding|owed)\b/i.test(t)) return null;
  const span = stretchIn(t, asOf);
  if (!span || span.from <= "0001-01-01") return null;
  const bare = withoutStretch(debt ? t.replace(new RegExp(esc(called(debt)!), "ig"), " ") : t);
  const left = bare
    .replace(/\b(?:ow(?:e|ed|ing)|utang|debts?|loans?|credit|outstanding|still|anything|people|others?|anyone|everyone|they|them|him|her|his|natitira)\b/gi, " ")
    .replace(LITTLE, " ")
    .replace(/[^a-z0-9ñ]+/gi, " ")
    .trim();
  if (left) return null;
  const starts = (OPENS.test(bare) || /\bbefore\b/i.test(bare)) && !/\bend(?:ed)?\b/i.test(bare);
  const day = starts ? addDays(span.from, -1) : span.to;
  if (day >= asOf) return null;
  const toMe = debt ? debt.kind === "receivable" : /\bow(?:e|ed|es|ing)\s+(?:to\s+)?me\b|\bmay\s+utang\s+sa(?:'kin|\s*akin)\b/i.test(t);
  return { of: "owed", wallet: null, debt: debt?.id ?? null, toMe, day, over: null, opens: starts && !/\bbefore\b/i.test(bare) ? span.from : null };
}

/** The question, or null. Today's balance is not this one's. */
export function readBalanceThen(said: string, reference: ReferenceLists, asOf: IsoDate, debts: readonly Debt[] = []): BalanceThen | null {
  const t = (periodLast(said) ?? said).trim().replace(/\s+/g, " ").replace(/\bwhat['’]?s\b/gi, "what is").replace(/['’]s\b/g, "");
  if (!t || t.split(" ").length > 18 || /\n|#\s*\d/.test(said)) return null;
  const accounts = [...reference.wallets, ...reference.savings].filter((a) => a.trim().length > 1).sort((a, b) => b.length - a.length);
  const every = accountsIn(t, accounts);
  const wallet = every[0] ?? null;
  const unnamed = every.reduce((left, a) => left.replace(new RegExp(`(?<![a-z0-9])${esc(a)}(?![a-z0-9])`, "ig"), " "), t).replace(every.length > 1 ? /\b(?:and|together|combined|altogether|both|total)\b/gi : /(?!)/g, " ");
  // "Maya Credit" is a debt, whatever wallet shares a word with it, and so is anything said to be owed.
  if (/\b(?:ow(?:e|ed|ing)|utang|outstanding|debts?|loans?)\b/i.test(t) || debts.some((d) => d.name.trim().length > 1 && new RegExp(`(?<![a-z0-9])${esc(d.name)}(?![a-z0-9])`, "i").test(t)))
    return wantsChart(t) || OTHER_OWED.test(t) ? null : readOwedThen(t, debts, asOf);
  // "Total spending wallets" is a list of accounts; "spending" alone is money gone.
  const plain = unnamed.replace(/\bspending\s+(?:wallets?|accounts?|balances?|money)\b/gi, " money ").replace(/\bcash\s+on\s+hand\b/gi, " money ");
  if (NOT_THIS.test(plain) || wantsChart(t)) return null;
  const span = stretchIn(plain, asOf);
  if (!span || span.from <= "0001-01-01") return null;
  const bare = withoutStretch(plain);
  // "How much was in my cash", "how much were my savings": what an account held, with no word for holding.
  const within = wallet !== null && /\b(?:was|were)\s+(?:in|on|inside|sa)\b/i.test(plain);
  if (/\d/.test(bare) || !(HOLDS.test(bare) || within || (SAVINGS.test(bare) && /\b(?:was|were)\b/i.test(bare)))) return null;
  // Asked in the past, or a balance named beside its days: "july balance", "balance as of august 5".
  if (!PAST.test(plain) && !/\b(?:balances?|net\s*worth|opening|closing)\b/i.test(plain)) return null;
  if (bare.replace(LITTLE, " ").replace(/[^a-z0-9ñ]+/gi, " ").trim()) return null;

  const worth = !wallet && WORTH.test(bare);
  const savings = !wallet && !worth && SAVINGS.test(bare);
  // "How much was left last month" could be of the budget: only money, a balance or an account named makes it this.
  if (!wallet && !worth && !savings && !/\b(?:have|had|balances?|money|pera|start(?:ed|ing)?|beg[iau]n|open(?:ed|ing)?|accounts?|wallets?)\b/i.test(bare)) return null;
  const starts = (OPENS.test(bare) || /\bbefore\b/i.test(bare)) && !/\bend(?:ed)?\b/i.test(bare);
  const day = starts ? addDays(span.from, -1) : span.to;
  if (day >= asOf || span.from > asOf) return null;
  return {
    of: wallet ? "wallet" : worth ? "worth" : savings ? "savings" : "all",
    wallet,
    ...(every.length > 1 ? { also: every.slice(1) } : {}),
    day,
    over: !starts && span.from < span.to ? span : null,
    opens: starts && !/\bbefore\b/i.test(bare) ? span.from : null,
  };
}

const isMonthEnd = (d: IsoDate): boolean => d === lastOfMonth(Number(d.slice(0, 4)), Number(d.slice(5, 7)));
const monthOf = (d: IsoDate): string => `${MONTH_NAMES[Number(d.slice(5, 7)) - 1] ?? ""} ${d.slice(0, 4)}`;

/** "At the end of July 2026", "on August 5, 2026", "when August 2026 began". */
export function whenThen(ask: BalanceThen): string {
  if (ask.opens) return ask.opens.endsWith("-01") ? `when ${monthOf(ask.opens)} began` : `when ${formatMedium(ask.opens)} began`;
  return isMonthEnd(ask.day) ? `at the end of ${monthOf(ask.day)}` : `at the end of ${formatMedium(ask.day)}`;
}

/** The answer, from every entry up to that day. */
export function balanceThenWords(ask: BalanceThen, transactions: readonly Transaction[], reference: ReferenceLists, debts: readonly Debt[], asOf: IsoDate): string {
  const upTo = transactions.filter((r) => r.date <= ask.day);
  const first = transactions.reduce<IsoDate | null>((a, r) => (a === null || r.date < a ? r.date : a), null);
  if (upTo.length === 0) return first ? `Nothing is recorded that far back: your first entry is on ${formatMedium(first)}.` : "Nothing is recorded yet, so there is no balance to give. Add your first entry on the Add screen.";
  const when = whenThen(ask);
  const held = (names: readonly string[], rows: readonly Transaction[]): Centavos => names.reduce((s, w) => s + walletBalance(rows, w), 0);
  const since = (then: Centavos, now: Centavos, does: string): string => {
    const by = now - then;
    return by === 0 ? `Today ${does} the same.` : `Today ${does} ${formatMoney(now)}, ${formatMoney(Math.abs(by))} ${by > 0 ? "more" : "less"}.`;
  };
  // What moved over the days asked about, so the balance is explained and not only given.
  const moved = (names: readonly string[]): string => {
    if (!ask.over) return "";
    const from = ask.over.from;
    const set = new Set(names);
    const opening = held(names, transactions.filter((r) => r.date < from));
    let into = 0;
    let out = 0;
    for (const r of upTo) {
      if (r.date < from) continue;
      const d = walletDelta(r, (w) => set.has(w));
      if (d > 0) into += d;
      else out -= d;
    }
    const start = from.endsWith("-01") ? monthOf(from) : formatMedium(from);
    const began = `${ask.of === "wallet" ? "It" : "They"} began ${start} with ${formatMoney(opening)}`;
    return into === 0 && out === 0 ? `Nothing moved in or out in that time.` : into === 0 ? `${began}, and ${formatMoney(out)} went out.` : out === 0 ? `${began}, and ${formatMoney(into)} came in.` : `${began}: ${formatMoney(into)} came in and ${formatMoney(out)} went out.`;
  };

  if (ask.of === "wallet" && ask.wallet && ask.also?.length) {
    const names = [ask.wallet, ...ask.also];
    const then = held(names, upTo);
    return [
      `**${names.slice(0, -1).join(", ")} and ${names[names.length - 1]} held ${formatMoney(then)} together ${when}.** ${since(then, held(names, transactions), "they hold")}`,
      ...names.map((a) => `- ${a}: ${formatMoney(walletBalance(upTo, a))}`),
    ].join("\n");
  }
  if (ask.of === "wallet" && ask.wallet) {
    const then = walletBalance(upTo, ask.wallet);
    return [`**${ask.wallet} held ${formatMoney(then)} ${when}.**`, moved([ask.wallet]), since(then, walletBalance(transactions, ask.wallet), "it holds")].filter(Boolean).join(" ");
  }
  if (ask.of === "savings") {
    const then = held(reference.savings, upTo);
    return [
      `**Your savings held ${formatMoney(then)} ${when}.** ${[moved(reference.savings), since(then, held(reference.savings, transactions), "they hold")].filter(Boolean).join(" ")}`,
      ...(reference.savings.length > 1 ? reference.savings.map((a) => `- ${a}: ${formatMoney(walletBalance(upTo, a))}`) : []),
    ].join("\n");
  }
  if (ask.of === "worth") {
    const at = (rows: readonly Transaction[], day: IsoDate) => netWorth(held(reference.wallets, rows), held(reference.savings, rows), positionsOf(debts, rows, day));
    const then = at(upTo, ask.day);
    return [
      `**Your net worth was ${formatMoney(then.total)} ${when}.** ${since(then.total, at(transactions, asOf).total, "it is")}`,
      `- Spending wallets: ${formatMoney(then.wallets)}`,
      `- Savings: ${formatMoney(then.savings)}`,
      then.receivables > 0 ? `- Owed to you: ${formatMoney(then.receivables)}` : "",
      then.payables > 0 ? `- You owed: −${formatMoney(then.payables)}` : "",
    ]
      .filter(Boolean)
      .join("\n");
  }
  if (ask.of === "owed") {
    const at = (rows: readonly Transaction[], day: IsoDate) => new Map(positionsOf(debts, rows, day).map((p) => [p.debt.id, p.outstanding]));
    const [then, now] = [at(upTo, ask.day), at(transactions, asOf)];
    const about = ask.debt ? debts.filter((d) => d.id === ask.debt) : debts.filter((d) => (d.kind === "receivable") === (ask.toMe ?? false));
    const sum = (m: ReadonlyMap<string, Centavos>): Centavos => about.reduce((s, d) => s + (m.get(d.id) ?? 0), 0);
    const [was, is] = [sum(then), sum(now)];
    const only = ask.debt ? about[0] : undefined;
    const lead = only
      ? only.kind === "receivable"
        ? was === 0 ? `${only.name} owed you nothing ${when}.` : `${only.name} owed you ${formatMoney(was)} ${when}.`
        : was === 0 ? `Nothing was owed on ${only.name} ${when}.` : `You owed ${formatMoney(was)} on ${only.name} ${when}.`
      : ask.toMe
        ? `You were owed ${formatMoney(was)} ${when}.`
        : `You owed ${formatMoney(was)} ${when}.`;
    const held = about.filter((d) => (then.get(d.id) ?? 0) !== 0);
    return [`**${lead}** ${since(was, is, "it is")}`, ...(only ? [] : held.map((d) => `- ${d.name}: ${formatMoney(then.get(d.id) ?? 0)}`))].join("\n");
  }
  const then = held(reference.wallets, upTo);
  const saved = held(reference.savings, upTo);
  return [
    `**Your spending wallets held ${formatMoney(then)} ${when}.** ${[moved(reference.wallets), since(then, held(reference.wallets, transactions), "they hold")].filter(Boolean).join(" ")}`,
    ...reference.wallets.map((w) => `- ${w}: ${formatMoney(walletBalance(upTo, w))}`),
    reference.savings.length > 0 ? `Savings, apart from them: ${formatMoney(saved)}.` : "",
  ]
    .filter(Boolean)
    .join("\n");
}
