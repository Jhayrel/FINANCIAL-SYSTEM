/**
 * The custom statement: exactly what goes in it, chosen.
 *
 * The owner, 23 December 2026, on the list of statements: "allow also to
 * choose custom, example Food in cash only in may, Interest in maya only,
 * Interest in savings, Transaction fees only, Charges in debt". Every other
 * statement answers one question and can be cut once (`statementFilter.ts`):
 * the expense sheet to Food, or to Cash, never to Food from Cash. This one is
 * put together from what goes in, which accounts and which debts, each one,
 * several or all of them.
 *
 * This file is the one definition of it. The Statements screen, the PDF, the
 * spreadsheet, the chat's card and what the AI is told all come from here, so
 * the same choice is the same rows and the same total everywhere.
 *
 * ── A row can be counted in part ─────────────────────────────────────────
 *
 * "Transaction fees only" is not a list of transfers: it is the fee on each
 * row that has one, whatever the row was, with what moved said beside it. So
 * a choice counts a share of a row: all of it, its fee, or all but its fee.
 * Food and Transaction fees both chosen count a Food row with a fee once.
 *
 * ── What the columns say ─────────────────────────────────────────────────
 *
 * Money is never added to money it cannot be added to (`lensOf`):
 *
 *   held    accounts and nothing else: their balance after each row
 *   owed    debts and nothing else: what is owed after each row
 *   count   income and spending: what `incomeOf` and `costOf` count
 *   moved   money moved between your own accounts: what moved, and its fee
 *           (in and out of one account when one is chosen: `flow`)
 *   debts   what was borrowed or charged, against what was paid
 *   flow    a mix of those: money in and out of the accounts
 *
 * A charge a lender adds is spending on its day (rule 5.6.2) and leaves no
 * account, so it counts beside spending and never as money out.
 */

import { walletDelta } from "./balances";
import { covers, spreadCovered, wholeRows } from "./covers";
import { owedChange, type Debt } from "./debt";
import { debtNamesApart } from "./debtForms";
import { kindOf } from "./kinds";
import { formatMoney, type Centavos } from "./money";
import { costOf, incomeOf, writtenOffAsSpending } from "./totals";
import type { IsoDate, ReferenceLists, Transaction } from "./types";
import { cashWallet, isWithdrawal } from "./withdrawal";

export interface CustomPick {
  /** What goes in, by key: "spending", "kind:Food", "fees". Empty is everything. */
  readonly what: readonly string[];
  /** Left out of it: "All spending" without Food. */
  readonly except?: readonly string[];
  /** The accounts it is in. Empty is every account. */
  readonly accounts: readonly string[];
  /** The debts it is of, by id. Empty is every debt. */
  readonly debts: readonly string[];
}

export const EVERYTHING: CustomPick = { what: [], accounts: [], debts: [] };

const exceptOf = (p: CustomPick): readonly string[] => p.except ?? [];

export const picksNothing = (p: CustomPick): boolean =>
  p.what.length === 0 && p.accounts.length === 0 && p.debts.length === 0 && exceptOf(p).length === 0;

/** What the names in a choice are read against. */
export interface CustomContext {
  readonly debts: readonly Debt[];
  readonly cash: string;
  readonly savings: readonly string[];
}

export const customContext = (reference: Pick<ReferenceLists, "wallets" | "savings">, debts: readonly Debt[]): CustomContext => ({
  debts,
  cash: cashWallet(reference.wallets),
  savings: reference.savings,
});

// ── What can be chosen ─────────────────────────────────────────────────────

/** The choices that are not a name from the owner's own lists, and what each is called. */
const LABEL: Readonly<Record<string, string>> = {
  spending: "All spending",
  income: "All income",
  everyday: "Everyday spending",
  bills: "All bills",
  subscriptions: "All subscriptions",
  fees: "Transaction fees",
  "interest-in": "Interest earned",
  "interest-out": "Interest paid on debt",
  charges: "Charges added to debt",
  between: "Between your accounts",
  withdrawals: "Cash withdrawals",
  sent: "Money sent to others",
  draw: "Borrowed",
  repay: "Debt payments",
  lend: "Lent",
  collect: "Paid back to you",
  behalf: "On behalf of others",
};

/** The headings a picker shows, in the order they are looked for. */
export const WHAT_GROUPS = ["Whole parts", "Fees and interest", "Spending", "Bills", "Subscriptions", "Income", "Money moved", "Debt"] as const;
type WhatGroup = (typeof WHAT_GROUPS)[number];

const GROUP: Readonly<Record<string, WhatGroup>> = {
  spending: "Whole parts",
  income: "Whole parts",
  everyday: "Whole parts",
  bills: "Whole parts",
  subscriptions: "Whole parts",
  fees: "Fees and interest",
  "interest-in": "Fees and interest",
  "interest-out": "Fees and interest",
  charges: "Fees and interest",
  between: "Money moved",
  withdrawals: "Money moved",
  sent: "Money moved",
  draw: "Debt",
  repay: "Debt",
  lend: "Debt",
  collect: "Debt",
  behalf: "Debt",
};

const NAMED: Readonly<Record<string, WhatGroup>> = { kind: "Spending", bill: "Bills", sub: "Subscriptions", in: "Income" };
/** "kind" of "kind:Food"; empty for a choice of the app's own. */
const listOf = (key: string): string => (key.includes(":") ? key.slice(0, key.indexOf(":")) : "");
const nameIn = (key: string): string => key.slice(key.indexOf(":") + 1);

/** "Food", "Transaction fees", "Charges added to debt". */
export const whatLabel = (key: string): string => (listOf(key) ? nameIn(key) : (LABEL[key] ?? key));
export const whatGroup = (key: string): string => GROUP[key] ?? NAMED[listOf(key)] ?? "";

/** Income, spending, money moved between the owner's own accounts, or a debt's own movement. */
type Side = "income" | "cost" | "move" | "debt";
const DEBT_MOVES: ReadonlySet<string> = new Set(["draw", "repay", "lend", "collect", "behalf"]);
function sideOf(key: string): Side {
  if (key === "income" || key === "interest-in" || listOf(key) === "in") return "income";
  if (key === "between" || key === "withdrawals") return "move";
  return DEBT_MOVES.has(key) ? "debt" : "cost";
}

/** Whether a debt can narrow it, so the picker asks which one. */
const ofDebt = (key: string): boolean => DEBT_MOVES.has(key) || key === "charges" || key === "interest-out";
export const asksDebt = (p: CustomPick): boolean => p.debts.length > 0 || p.what.some(ofDebt);

/** The whole parts a choice is in, the nearest first: a bill is in All bills, Food in Everyday spending, and both in All spending. */
function partsAbove(key: string): readonly string[] {
  if (key === "income" || key === "spending") return [];
  const side = sideOf(key);
  if (side === "income") return ["income"];
  if (side !== "cost") return [];
  const list = listOf(key);
  if (list === "") return ["spending"];
  return [list === "bill" ? "bills" : list === "sub" ? "subscriptions" : "everyday", "spending"];
}

/** Whether ticking `part` takes `key` in with it: All spending has Food in it, and All bills. */
export const isUnder = (key: string, part: string): boolean => partsAbove(key).includes(part);

/** How exactly a choice names a row, so "All spending" without bills can still have Water in it. */
function exactness(key: string): number {
  if (key === "income" || key === "spending") return 0;
  if (key === "everyday" || key === "bills" || key === "subscriptions") return 1;
  return key === "fees" ? 3 : 2;
}

const interestEarned = (t: Transaction): boolean => t.type === "Revenue" && /\binterest\b/i.test(`${t.item} ${t.description}`);

// ── What each choice counts of a row ───────────────────────────────────────

/** All that the row counts for, only its fee, or all but its fee. */
type Share = "whole" | "fee" | "rest";

/** Every choice a row answers to, and how much of the row each one counts. */
export function claimsOf(t: Transaction, ctx: CustomContext): ReadonlyMap<string, Share> {
  const out = new Map<string, Share>();
  // Where the counting started, not something that happened in the period.
  if (t.category === "Opening") return out;

  if (incomeOf(t) > 0) {
    out.set("income", "whole");
    out.set(`in:${kindOf(t, ctx.debts) || "No kind"}`, "whole");
    if (interestEarned(t)) out.set("interest-in", "whole");
  }

  if (costOf(t) > 0) {
    out.set("spending", "whole");
    if (t.type === "Transfer") {
      if (!t.toWallet.trim()) out.set("sent", "whole");
    } else if (t.type === "Spending" || writtenOffAsSpending(t)) {
      const kind = kindOf(t, ctx.debts);
      // Two names the app works out for itself, typed by hand on the oldest rows (`transfers.ts`).
      if (kind === "Transaction Fee") out.set("fees", "whole");
      else if (kind === "Money Send") out.set("sent", "whole");
      else if (t.category === "Bills") out.set("bills", "whole").set(`bill:${kind}`, "whole");
      else if (t.category === "Subscriptions") out.set("subscriptions", "whole").set(`sub:${kind}`, "whole");
      else out.set(`kind:${kind}`, "whole");
      // What the expense sheet calls "Spending only", those two typed by hand included.
      if (t.category === "Spending") out.set("everyday", "whole");
    } else if (t.debtEffect === "charge") out.set("charges", "rest");
    else if (t.debtEffect === "interest" || t.debtEffect === "fee") out.set("interest-out", "rest");
    if (t.fee > 0 && !out.has("fees")) out.set("fees", "fee");
  }

  if (t.type === "Transfer" && t.toWallet.trim()) out.set(isWithdrawal(t, ctx.cash) ? "withdrawals" : "between", "whole");
  if (t.type === "Debt" && t.debtEffect) {
    if (ctx.debts.find((d) => d.id === t.debtId)?.form === "pass-through") out.set("behalf", "whole");
    else if (DEBT_MOVES.has(t.debtEffect)) out.set(t.debtEffect, "whole");
  }
  return out;
}

/** Where income landed: its wallet, even when saved on the other side (`balances.ts`, term 1). */
const arrivedIn = (t: Transaction): string => (t.toWallet.trim() ? t.toWallet : t.fromWallet);

/** The accounts a choice finds a row in: where income landed, where a cost was paid from, both ends of a move. */
function accountsBy(key: string, t: Transaction): readonly string[] {
  const side = sideOf(key);
  if (side === "income") return [arrivedIn(t)].filter(Boolean);
  return (side === "cost" ? [t.fromWallet] : [t.fromWallet, t.toWallet]).filter(Boolean);
}

// ── The columns a choice gives ─────────────────────────────────────────────

export type CustomLens = "held" | "owed" | "count" | "moved" | "debts" | "flow";

const OWED_SIDE: ReadonlySet<string> = new Set(["draw", "repay", "charges", "interest-out"]);
const LENT_SIDE: ReadonlySet<string> = new Set(["lend", "collect"]);

/** What the columns are, by what was chosen and never by what the period happens to hold, so they stay put as it changes. */
export function lensOf(p: CustomPick): CustomLens {
  if (p.what.length === 0) {
    if (exceptOf(p).length > 0) return "flow";
    if (p.debts.length === 0) return "held";
    return p.accounts.length === 0 ? "owed" : "flow";
  }
  if (p.what.every((k) => sideOf(k) === "income" || sideOf(k) === "cost")) return "count";
  // A withdrawal goes one way, into cash, so what was taken out and its fee stay apart whichever account is asked for.
  if (p.what.every((k) => sideOf(k) === "move")) return p.accounts.length === 0 || p.what.every((k) => k === "withdrawals") ? "moved" : "flow";
  if (p.what.every((k) => OWED_SIDE.has(k)) || p.what.every((k) => LENT_SIDE.has(k))) return "debts";
  return "flow";
}

/** Whether the running column starts from what came before the period: a balance does, a count of the period does not. */
export const startsFrom = (p: CustomPick): boolean => lensOf(p) === "held" || lensOf(p) === "owed";

const ADDS: ReadonlySet<string> = new Set(["draw", "charges", "lend"]);

/** Which columns there are. With both, the running one is one side less the other; with one, it adds up. */
function sidesOf(p: CustomPick): { readonly in: boolean; readonly out: boolean } {
  const lens = lensOf(p);
  if (lens === "held" || lens === "owed" || lens === "moved" || p.what.length === 0) return { in: true, out: true };
  if (lens === "debts") return { in: p.what.some((k) => ADDS.has(k)), out: p.what.some((k) => !ADDS.has(k)) };
  // Money moved between the owner's own accounts goes out of one and into another.
  const both = p.what.some((k) => k === "behalf" || (sideOf(k) === "move" && p.accounts.length > 0));
  return {
    in: both || p.what.some((k) => sideOf(k) === "income" || k === "draw" || k === "collect"),
    out: both || p.what.some((k) => sideOf(k) === "cost" || sideOf(k) === "move" || k === "repay" || k === "lend"),
  };
}

/** What a row puts in the columns. */
export interface Counted {
  readonly in: Centavos;
  readonly out: Centavos;
  /** What it does to the running column. */
  readonly run: Centavos;
  /** Only its fee is counted: what moved is said beside it, not added. */
  readonly onlyFee: boolean;
  /** Its fee was left out. */
  readonly noFee: boolean;
}

const inOrOut = (d: Centavos, run: Centavos, noFee = false): Counted => ({ in: Math.max(0, d), out: Math.max(0, -d), run, onlyFee: false, noFee });

/** What a debt's row adds to or takes off what is owed. Interest paid is shown and never taken off (rule 5.6.2). */
function owedOf(t: Transaction, net: boolean): Counted {
  const d = owedChange(t);
  if (d === 0 && (t.debtEffect === "interest" || t.debtEffect === "fee")) return { in: 0, out: t.total, run: net ? 0 : t.total, onlyFee: false, noFee: false };
  return inOrOut(d, net ? d : Math.abs(d));
}

/**
 * Reads one choice into a question asked of every row: what it puts in the
 * columns, or null when it is not in the statement.
 */
export function customReader(p: CustomPick, ctx: CustomContext): (t: Transaction) => Counted | null {
  const lens = lensOf(p);
  const what = new Set(p.what);
  const except = new Set(exceptOf(p));
  const accounts = new Set(p.accounts);
  const debts = new Set(p.debts);
  const sides = sidesOf(p);
  const net = sides.in && sides.out;
  // With something of a debt chosen, a debt narrows that and leaves the rest; with nothing of one, it narrows everything.
  const allOfDebt = !p.what.some(ofDebt);
  const counts = (w: string): boolean => w !== "" && (accounts.size === 0 || accounts.has(w));
  const touches = (t: Transaction): boolean => accounts.size === 0 || accounts.has(t.fromWallet) || accounts.has(t.toWallet);

  return (t) => {
    if (lens === "held") {
      if (!touches(t)) return null;
      const d = walletDelta(t, counts);
      return inOrOut(d, d);
    }
    if (debts.size > 0 && (t.debtId === undefined ? allOfDebt : !debts.has(t.debtId))) return null;
    if (lens === "owed") return owedOf(t, true);
    if (t.category === "Opening") return null;

    /*
     * In or out, for the row and for its fee apart, by the choice that names
     * it most exactly: "All spending" without bills has no Internet in it,
     * and has Water when Water is ticked as well.
     */
    let rest = { in: false, by: -1 };
    let fee = { in: false, by: -1 };
    let moved = false;
    if (what.size === 0) {
      if (!touches(t)) return null;
      rest = { in: true, by: -1 };
      fee = { in: true, by: -1 };
      moved = true;
    }
    for (const [key, share] of claimsOf(t, ctx)) {
      const chosen = what.has(key);
      if (!chosen && !except.has(key)) continue;
      if (accounts.size > 0 && chosen && !accountsBy(key, t).some((a) => accounts.has(a))) continue;
      const by = exactness(key);
      if (share !== "fee" && by > rest.by) rest = { in: chosen, by };
      if (share !== "rest" && by > fee.by) fee = { in: chosen, by };
      if (chosen && sideOf(key) !== "cost") moved = true;
    }
    const ownFee = Math.max(0, t.fee);
    // A charge left out has no fee of its own to stay for (23 December 2026: it kept its row, with no figure).
    if (!rest.in && !(fee.in && ownFee > 0)) return null;
    const noFee = !fee.in && ownFee > 0;
    if (lens === "moved") return { in: t.amount, out: fee.in ? ownFee : 0, run: t.amount, onlyFee: false, noFee };
    if (lens === "debts") return owedOf(t, net);

    // What the row costs, split into its fee and the rest of it.
    const cost = costOf(t);
    const feePart = Math.min(cost, ownFee);
    const spent = (rest.in ? cost - feePart : 0) + (fee.in ? feePart : 0);
    // There for its fee and not for what it moved: a transfer between two accounts, a debt payment, a purchase asked for by its fee.
    const onlyFee = !moved && spent > 0 && spent === feePart && (!rest.in || t.type !== "Spending");

    if (lens === "count") {
      const earned = rest.in ? incomeOf(t) : 0;
      if (earned === 0 && spent === 0) return null;
      return { in: earned, out: spent, run: net ? earned - spent : earned + spent, onlyFee, noFee };
    }

    // Money in and out of the accounts. A cost counts where it was paid from one of them: a charge a lender adds leaves none.
    if (!moved) {
      const paid = counts(t.fromWallet) ? spent : 0;
      return { in: 0, out: paid, run: net ? -paid : paid, onlyFee, noFee };
    }
    const d = walletDelta(t, counts) + (noFee && counts(t.fromWallet) ? ownFee : 0);
    return inOrOut(d, net ? d : Math.abs(d), noFee);
  };
}

/** The rows of a period. Income and spending count a date range by its days in it, as Budget and Insights do; the rest keep it whole, on the day the money left. */
export function customRows(transactions: readonly Transaction[], p: CustomPick, from: IsoDate, to: IsoDate): readonly Transaction[] {
  const within = (t: Transaction): boolean => t.date >= from && t.date <= to;
  if (lensOf(p) !== "count" || !transactions.some(covers)) return transactions.filter(within);
  return wholeRows(spreadCovered(transactions).filter(within));
}

export interface CustomHeadings {
  readonly moneyIn: string;
  readonly moneyOut: string;
  readonly balance: string;
}

/** What one choice's figure is called over its column. */
const NOUN: Readonly<Record<string, string>> = {
  "interest-in": "Interest",
  "interest-out": "Interest",
  fees: "Fees",
  charges: "Charges",
  sent: "Sent",
  draw: "Borrowed",
  repay: "Paid",
  lend: "Lent",
  collect: "Collected",
};

/** The word they all share, or the one for several. */
const shared = (words: readonly string[], several: string): string => {
  const first = words[0];
  return first !== undefined && words.every((n) => n === first) ? first : several;
};

export function customHeadings(p: CustomPick, ctx: CustomContext): CustomHeadings {
  const lens = lensOf(p);
  const sides = sidesOf(p);
  const balance = sides.in && sides.out ? "Net so far" : "Total so far";
  const nouns = (keys: readonly string[], usual: string): string => shared(keys.map((k) => NOUN[k] ?? usual), usual);
  switch (lens) {
    case "held":
      return { moneyIn: "Money in", moneyOut: "Money out", balance: "Balance" };
    case "owed": {
      const mine = ctx.debts.filter((d) => p.debts.includes(d.id));
      const lent = mine.length > 0 && mine.every((d) => d.kind === "receivable");
      return lent ? { moneyIn: "Lent", moneyOut: "Collected", balance: "Owed to you" } : { moneyIn: "Borrowed", moneyOut: "Paid", balance: "You owe" };
    }
    case "count": {
      const moneyIn = sides.in ? nouns(p.what.filter((k) => sideOf(k) === "income"), "Income") : "";
      const moneyOut = sides.out ? nouns(p.what.filter((k) => sideOf(k) === "cost"), "Expense") : "";
      // Interest earned beside interest paid: two columns of one name say nothing.
      return moneyIn === moneyOut ? { moneyIn: "Earned", moneyOut: "Paid", balance } : { moneyIn, moneyOut, balance };
    }
    case "moved": {
      const word = p.what.every((k) => k === "withdrawals") ? "Withdrawn" : "Moved";
      return { moneyIn: word, moneyOut: "Fees", balance: `${word} so far` };
    }
    case "debts":
      return {
        moneyIn: sides.in ? nouns(p.what.filter((k) => ADDS.has(k)), "Added") : "",
        moneyOut: sides.out ? nouns(p.what.filter((k) => !ADDS.has(k)), "Paid") : "",
        balance,
      };
    default:
      return { moneyIn: sides.in ? "Money in" : "", moneyOut: sides.out ? "Money out" : "", balance };
  }
}

/** Whether where it ended says more than the totals beside it: one side less the other. */
export function endsOnNet(p: CustomPick): boolean {
  const lens = lensOf(p);
  const sides = sidesOf(p);
  return lens !== "held" && lens !== "owed" && lens !== "moved" && sides.in && sides.out;
}

// ── What it is called ──────────────────────────────────────────────────────

/** "Food", "Food and Transport", "Food, Transport and 3 more". */
export function listed(names: readonly string[], most = 3): string {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length <= most) return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `${names.slice(0, most - 1).join(", ")} and ${names.length - most + 1} more`;
}

/** Choices that are the whole of something together, said as that and not one by one. */
const TOGETHER: readonly (readonly [string, readonly string[]])[] = [
  ["Transfers", ["between", "withdrawals", "sent"]],
  ["Everything on debts", ["draw", "repay", "charges", "interest-out", "lend", "collect"]],
  ["Everything borrowed", ["draw", "repay", "charges", "interest-out"]],
  ["Everything lent", ["lend", "collect"]],
];

/** As written, but for one of the app's own choices inside a sentence: "Food and transaction fees". */
const labelsOf = (keys: readonly string[], begins: boolean): string[] => {
  const said = new Map<string, string>();
  for (const [name, all] of TOGETHER) {
    if (keys.length > all.length - 1 && all.every((k) => keys.includes(k) && !said.has(k))) for (const [i, k] of keys.filter((x) => all.includes(x)).entries()) said.set(k, i === 0 ? name : "");
  }
  return keys
    .map((k) => ({ word: said.get(k) ?? whatLabel(k), own: !listOf(k) }))
    .filter((x) => x.word)
    .map((x, i) => ((i === 0 && begins) || !x.own ? x.word : x.word.charAt(0).toLowerCase() + x.word.slice(1)));
};

const sameSet = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x) => b.includes(x));

/** Every savings account at once is said as that, not as a list of names. */
export const allSavings = (accounts: readonly string[], ctx: CustomContext): boolean => ctx.savings.length > 1 && sameSet(accounts, ctx.savings);

const whatSaid = (p: CustomPick, most: number): string => {
  const out = exceptOf(p);
  const base = p.what.length === 0 ? (out.length > 0 ? "Everything" : "") : listed(labelsOf(p.what, true), most);
  return out.length > 0 ? `${base} except ${listed(labelsOf(out, false), most)}` : base;
};

/** Which way the money of a choice went, for "Food from Cash", "Salary into Maya", "Interest earned in savings". */
function towards(p: CustomPick, ctx: CustomContext): string {
  const words = p.what.map((k) => {
    if (k === "between" || k === "behalf") return ",";
    if (k === "interest-in") return "in";
    if (k === "withdrawals") return p.accounts.length === 1 && p.accounts[0] === ctx.cash ? "into" : "from";
    return sideOf(k) === "income" || k === "draw" || k === "collect" ? "into" : "from";
  });
  const word = p.what.length === 0 ? "," : shared(words, "in");
  return word === "," ? ", " : ` ${word} `;
}

const debtNames = (p: CustomPick, ctx: CustomContext): string[] => {
  const names = debtNamesApart(ctx.debts);
  return p.debts.map((id) => names.get(id) ?? "").filter(Boolean);
};

/** What the statement is of: "Food from Cash", "Interest earned in savings", "Charges added to debt, Card". Empty for everything. */
export function customName(p: CustomPick, ctx: CustomContext, most = 3): string {
  const what = whatSaid(p, most);
  const all = allSavings(p.accounts, ctx);
  const where = all ? (what ? "savings" : "Savings") : listed(p.accounts, most);
  const said = what && where ? `${what}${towards(p, ctx)}${where}` : what || where;
  return [said, listed(debtNames(p, ctx), most)].filter(Boolean).join(", ");
}

/** The label of each closed picker: "Everything", "Food and 2 more", "All spending except Food". */
export const whatWords = (p: CustomPick): string => whatSaid(p, 2) || "Everything";
export const accountsWords = (p: CustomPick, ctx: CustomContext): string =>
  p.accounts.length === 0 ? "Every account" : allSavings(p.accounts, ctx) ? "All savings" : listed(p.accounts, 2);
export const debtsWords = (p: CustomPick, ctx: CustomContext): string => listed(debtNames(p, ctx), 2) || "Every debt";

// ── Under the total: what it is made of ────────────────────────────────────

/** How many parts a note names before the rest are said as one. */
const MOST_PARTS = 5;

/** What a row's fee was charged on. */
const feeOn = (t: Transaction, ctx: CustomContext): string => {
  if (t.type === "Debt") return "Debt payments";
  if (t.type !== "Transfer") return "Spending";
  if (!t.toWallet.trim()) return "Money sent";
  return isWithdrawal(t, ctx.cash) ? "Withdrawals" : "Transfers";
};

const WHOLE_PARTS: ReadonlySet<string> = new Set(["income", "spending", "everyday", "bills", "subscriptions"]);

/**
 * One line of what the total is made of: "Food ₱1,200.00 (8), Transport
 * ₱300.00 (4)." By what was chosen when several things were; by kind under a
 * whole part; by debt, by account or by what was charged when only one was.
 * Empty when there is nothing to tell apart.
 */
export function customParts(rows: readonly { readonly t: Transaction; readonly c: Counted }[], p: CustomPick, ctx: CustomContext): string {
  const lens = lensOf(p);
  if (lens === "held" || lens === "owed" || p.what.length === 0) return "";
  // One thing on each side: the two totals say it already.
  if (p.what.length === 2 && endsOnNet(p) && lens !== "flow") return "";
  const only = p.what.length === 1 ? p.what[0]! : "";
  const names = debtNamesApart(ctx.debts);
  const partOf = (t: Transaction, c: Counted): string => {
    if (!only) {
      const claims = claimsOf(t, ctx);
      const mine = p.what.filter((k) => claims.has(k)).sort((a, b) => exactness(b) - exactness(a));
      // A row there for all of it is filed under what it is, not under its fee.
      const key = mine.find((k) => k !== "fees" || claims.get(k) === "whole") ?? mine[0];
      return key ? whatLabel(key) : "";
    }
    if (only === "fees") return feeOn(t, ctx);
    if (WHOLE_PARTS.has(only)) {
      const kind = c.onlyFee ? "Transaction Fee" : kindOf(t, ctx.debts);
      return kind === "Transaction Fee" ? whatLabel("fees") : kind === "Money Send" ? whatLabel("sent") : kind;
    }
    if (ofDebt(only)) return names.get(t.debtId ?? "") ?? "";
    if (sideOf(only) === "move") return t.fromWallet;
    return accountsBy(only, t).find((a) => p.accounts.length === 0 || p.accounts.includes(a)) ?? "";
  };
  const parts = new Map<string, { sum: Centavos; count: number }>();
  for (const { t, c } of rows) {
    const name = partOf(t, c);
    const figure = lens === "moved" ? c.in : c.in + c.out;
    if (!name || figure === 0) continue;
    const at = parts.get(name) ?? { sum: 0, count: 0 };
    parts.set(name, { sum: at.sum + figure, count: at.count + 1 });
  }
  if (parts.size < 2) return "";
  const ranked = [...parts.entries()].sort((a, b) => b[1].sum - a[1].sum || a[0].localeCompare(b[0]));
  const say = (name: string, v: { readonly sum: Centavos; readonly count: number }): string => `${name} ${formatMoney(v.sum)} (${v.count.toLocaleString("en-US")})`;
  if (ranked.length <= MOST_PARTS) return `${ranked.map(([n, v]) => say(n, v)).join(", ")}.`;
  const rest = ranked.slice(MOST_PARTS - 1).reduce((a, [, v]) => ({ sum: a.sum + v.sum, count: a.count + v.count }), { sum: 0, count: 0 });
  return `${ranked.slice(0, MOST_PARTS - 1).map(([n, v]) => say(n, v)).join(", ")}, ${say(`${ranked.length - MOST_PARTS + 1} more`, rest)}.`;
}

// ── What a picker offers ───────────────────────────────────────────────────

export interface CustomOption {
  readonly id: string;
  readonly label: string;
  readonly group: string;
  /** Rows of the period it would bring in, with the rest of the choice as it stands. */
  readonly count: number;
}

/** The headings with the owner's own names under them, which go in order of name. */
const OWN_NAMES: ReadonlySet<string> = new Set(Object.values(NAMED));
const byLabel = (a: CustomOption, b: CustomOption): number => a.label.localeCompare(b.label, undefined, { sensitivity: "base" });

/**
 * What can go in: what the period holds (owner, 27 September 2026: "show
 * only the available"), and how many rows each is in the accounts and debts
 * chosen. One the chosen account has none of is offered at 0 rather than
 * left out: with Cash chosen, "Interest earned" was not on the list to
 * change to. What is chosen stays offered whatever the period, so it can be
 * taken off again.
 */
export function whatChoices(rows: readonly Transaction[], p: CustomPick, ctx: CustomContext): CustomOption[] {
  const count = new Map<string, number>();
  for (const t of rows) {
    const here = p.debts.length === 0 || t.debtId === undefined || p.debts.includes(t.debtId);
    for (const key of claimsOf(t, ctx).keys()) {
      const counted = here && (p.accounts.length === 0 || accountsBy(key, t).some((a) => p.accounts.includes(a)));
      count.set(key, (count.get(key) ?? 0) + (counted ? 1 : 0));
    }
  }
  const chosen = [...p.what, ...exceptOf(p)];
  for (const k of chosen) if (!count.has(k)) count.set(k, 0);
  // Income called interest is offered once, as Interest earned.
  if (count.has("interest-in")) {
    for (const k of [...count.keys()]) if (listOf(k) === "in" && /\binterest\b/i.test(nameIn(k)) && !chosen.includes(k)) count.delete(k);
  }
  const all = [...count.entries()].map(([id, n]) => ({ id, label: whatLabel(id), group: whatGroup(id), count: n }));
  const order = Object.keys(LABEL);
  return WHAT_GROUPS.flatMap((g) => {
    const here = all.filter((o) => o.group === g);
    return OWN_NAMES.has(g) ? here.sort(byLabel) : here.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  });
}

/** Whether an account says anything of it: what a lender adds is paid from none. */
export const asksAccount = (p: CustomPick): boolean => p.accounts.length > 0 || p.what.length === 0 || p.what.some((k) => k !== "charges");

/** The accounts the period has, and how many rows of what was chosen each holds: 0 where it has none, listed all the same (`whatChoices`). */
export function accountCounts(rows: readonly Transaction[], p: CustomPick, ctx: CustomContext): ReadonlyMap<string, number> {
  const out = new Map<string, number>();
  const read = customReader({ ...p, accounts: [] }, ctx);
  for (const t of rows) {
    for (const a of [t.fromWallet, t.toWallet]) if (a && !out.has(a)) out.set(a, 0);
    if (!read(t)) continue;
    const at = new Set<string>();
    if (p.what.length === 0) for (const a of [t.fromWallet, t.toWallet]) at.add(a);
    else for (const key of claimsOf(t, ctx).keys()) if (p.what.includes(key)) for (const a of accountsBy(key, t)) at.add(a);
    for (const a of at) if (a) out.set(a, (out.get(a) ?? 0) + 1);
  }
  for (const a of p.accounts) if (!out.has(a)) out.set(a, 0);
  return out;
}

/** The debts what was chosen is found on, the most used first. */
export function debtChoices(rows: readonly Transaction[], p: CustomPick, ctx: CustomContext): CustomOption[] {
  const count = new Map<string, number>();
  const read = customReader({ what: p.what.filter(ofDebt), accounts: p.accounts, debts: [] }, ctx);
  for (const t of rows) if (t.debtId !== undefined && read(t)) count.set(t.debtId, (count.get(t.debtId) ?? 0) + 1);
  for (const id of p.debts) if (!count.has(id)) count.set(id, 0);
  const names = debtNamesApart(ctx.debts);
  return ctx.debts
    .filter((d) => count.has(d.id))
    .map((d) => ({ id: d.id, label: names.get(d.id) ?? d.name, group: "", count: count.get(d.id) ?? 0 }))
    .sort((a, b) => b.count - a.count || byLabel(a, b));
}

/** A box in the picker: ticked, ticked with something in it left out, ticked by the whole part it is in, or not. */
export type Tick = "on" | "part" | "within" | "off";

export function tickOf(p: CustomPick, key: string): Tick {
  const out = exceptOf(p);
  if (p.what.includes(key)) return out.some((e) => isUnder(e, key)) ? "part" : "on";
  if (out.includes(key)) return "off";
  for (const part of partsAbove(key)) {
    if (out.includes(part)) return "off";
    if (p.what.includes(part)) return "within";
  }
  return "off";
}

/**
 * A box pressed. Under a whole part that is ticked, pressing takes that one
 * thing out and pressing again puts it back; on its own it is ticked or not.
 * Ticking a whole part, or taking it out, lets go of what was said of the
 * things in it one by one.
 */
export function togglePick(p: CustomPick, key: string): CustomPick {
  const turningOn = tickOf(p, key) === "off";
  const what = p.what.filter((k) => k !== key && !isUnder(k, key));
  const except = exceptOf(p).filter((k) => k !== key && !isUnder(k, key));
  const next = (w: readonly string[], e: readonly string[]): CustomPick => {
    // Something left out says nothing once the whole part it was in is gone, and a debt nothing once nothing of a debt is chosen.
    const kept = e.filter((k) => partsAbove(k).some((part) => w.includes(part)));
    return { what: w, accounts: p.accounts, debts: w.length > 0 && !w.some(ofDebt) ? [] : p.debts, ...(kept.length > 0 ? { except: kept } : {}) };
  };
  const now = next(what, except);
  const already = tickOf(now, key) !== "off";
  if (turningOn) return already ? now : next([...what, key], except);
  return already ? next(what, [...except, key]) : now;
}

/**
 * A choice without the names that are gone: a kind, an account or a debt
 * renamed or removed since it was kept. One that no longer names anything
 * would open an empty statement with nothing to say why.
 */
export function stillThere(p: CustomPick, transactions: readonly Transaction[], accounts: readonly string[], ctx: CustomContext): CustomPick {
  const keys = new Set(Object.keys(LABEL));
  if ([...p.what, ...exceptOf(p)].some(listOf)) for (const t of transactions) for (const k of claimsOf(t, ctx).keys()) keys.add(k);
  const except = exceptOf(p).filter((k) => keys.has(k));
  return {
    what: p.what.filter((k) => keys.has(k)),
    accounts: p.accounts.filter((a) => accounts.includes(a)),
    debts: p.debts.filter((id) => ctx.debts.some((d) => d.id === id)),
    ...(except.length > 0 ? { except } : {}),
  };
}

/** A choice kept on the device or on a card, read back: only names, and only as many as it can hold. */
/**
 * A remembered choice after a rename: "Interest in savings" kept naming an
 * account that no longer existed, and came up empty. Debts are kept by id,
 * so a renamed one needs nothing.
 */
export function renamePick(pick: CustomPick, what: "account" | "item", from: string, to: string): CustomPick {
  const same = (n: string): boolean => n.trim().toLowerCase() === from.trim().toLowerCase();
  if (what === "account") return { ...pick, accounts: [...new Set(pick.accounts.map((a) => (same(a) ? to : a)))] };
  const key = (k: string): string => (listOf(k) && same(nameIn(k)) ? `${listOf(k)}:${to}` : k);
  return { ...pick, what: [...new Set(pick.what.map(key))], ...(pick.except ? { except: [...new Set(pick.except.map(key))] } : {}) };
}

export function readPick(raw: unknown): CustomPick | null {
  if (typeof raw !== "object" || raw === null) return null;
  const v = raw as Record<string, unknown>;
  const names = (x: unknown): string[] =>
    Array.isArray(x) ? [...new Set(x.filter((w): w is string => typeof w === "string" && w.trim() !== "" && w.length <= 120))].slice(0, 60) : [];
  const except = names(v.except);
  return { what: names(v.what), accounts: names(v.accounts), debts: names(v.debts), ...(except.length > 0 ? { except } : {}) };
}
