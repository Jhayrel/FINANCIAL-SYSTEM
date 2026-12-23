/**
 * Everything taken off, in one list: the Bin (owner, 22 December 2026: "can
 * you put all things removed or deleted here like sections like planner etc
 * so all bin is here").
 *
 * Nothing the owner removes is destroyed, but each kind was kept where it was
 * made: an entry in the bin, a plan under Removed on the Planner, an
 * allocation under Removed on Budget, and a limit or a month's budget nowhere
 * but in that month's list of changes. This reads all of them into one list,
 * and works out what restoring any of them does, several at once included.
 * The question the Bin asks, the figures beside it, the chat's answer and
 * what App saves all come from here, so no two of them can disagree. Pure:
 * no storage, no React.
 *
 * Accounts, goals and debts are archived with their history, never removed,
 * and a category is taken off a list: all of that stays in Settings, where it
 * is reopened, so none of it is here.
 */

import type { Account } from "./accounts";
import { applyAllocationChange } from "./allocationApply";
import { restoreImpact, type WalletMove } from "./binView";
import { budgetForYear } from "./budget";
import { monthLock, saveLimit, saveTracks, UNDID, type SaveOutcome } from "./budgetLock";
import { spreadCovered } from "./covers";
import { localDay, MONTH_NAMES } from "./dates";
import { isPartOf, type Debt } from "./debt";
import { entryNumber, rowTitle } from "./entryWords";
import { listWords } from "./kindRename";
import { limitable } from "./kinds";
import { entryDay } from "./ledgerList";
import { formatMoney, type Centavos } from "./money";
import { isBillKind, lineName, monthBefore, monthWords, paceWords, spanWords, stopOf, type AllocationLine } from "./monthAllocation";
import { monthBrief } from "./monthPlan";
import { dueKindOf, isSave, NO_DATE, paidSoFar, paysDebt, removePlan, restorePlan, statusNow, whenOf, type Plan } from "./planner";
import { twinOf, twinWords } from "./restoreCheck";
import { figureMatches, matchesSearch, type SearchTerm } from "./search";
import { walletBalance } from "./balances";
import type { BudgetRevision, Budgets, BudgetYear, DeletedTransaction, IsoDate, ReferenceLists, Transaction } from "./types";

export type BinKind = "entry" | "plan" | "allocation" | "limit" | "budget";

/** Named by the screen each is made on, as the menu names them. */
export type BinSection = "entries" | "planner" | "budget";

export const BIN_SECTIONS: readonly { readonly id: BinSection; readonly label: string }[] = [
  { id: "entries", label: "Entries" },
  { id: "planner", label: "Planner" },
  { id: "budget", label: "Budget" },
];

/** The one word on the pill beside its name. */
export const BIN_KIND: Readonly<Record<Exclude<BinKind, "entry">, string>> = { plan: "Plan", allocation: "Allocation", limit: "Limit", budget: "Budget" };

/** A limit, or a month's whole budget, taken off in one save: every month of it still running or ahead. */
export interface RemovedBudget {
  readonly what: BudgetRevision["what"];
  readonly year: number;
  /** The kind of spending, for a limit. */
  readonly name: string;
  readonly months: readonly { readonly month: number; readonly limit: Centavos; readonly spending: Centavos; readonly billsSubs: Centavos }[];
  readonly at: string;
}

interface Base {
  /** The same thing on every device and after a restart: "entry:t45", "limit:2026:fun:2026-08-05T10:00:00Z". */
  readonly key: string;
  readonly section: BinSection;
  readonly title: string;
  /** What it was for, in one line; "" when there is nothing to add. */
  readonly detail: string;
  /** Short facts before the day it was removed: "#0442 · Aug 5, 2026". */
  readonly about: string;
  readonly amount: Centavos;
  /** The moment, or the day, it was removed; "" when it was never kept. Sorts newest first. */
  readonly removedAt: string;
  /** "removed Dec 22, 2026", "stopped from January 2027". */
  readonly removedWords: string;
  /** Why, in the owner's words, when they gave a reason; "" when not. */
  readonly why: string;
}

export type BinItem =
  | (Base & { readonly kind: "entry"; readonly entry: DeletedTransaction })
  | (Base & { readonly kind: "plan"; readonly plan: Plan })
  | (Base & { readonly kind: "allocation"; readonly line: AllocationLine })
  | (Base & { readonly kind: "limit" | "budget"; readonly cut: RemovedBudget });

/** Everything a restore reads and changes. */
export interface BinState {
  readonly transactions: readonly Transaction[];
  readonly deleted: readonly DeletedTransaction[];
  readonly plans: readonly Plan[];
  readonly allocations: readonly AllocationLine[];
  readonly budgets: Budgets;
}

/** What it is read against. */
export interface BinContext {
  readonly reference: ReferenceLists;
  readonly accounts: readonly Account[];
  readonly debts: readonly Debt[];
  readonly asOf: IsoDate;
}

const lower = (s: string): string => s.trim().toLowerCase();
const upperFirst = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** "a", "a and b", "a, b and c": every one of them named. */
export function allOf(words: readonly string[]): string {
  return words.length <= 1 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

/** "December 2026", "October to December 2026", "October and December 2026". */
export function monthsWords(months: readonly number[], year: number): string {
  const sorted = [...months].sort((a, b) => a - b);
  const name = (m: number): string => MONTH_NAMES[m - 1] ?? "";
  const run = sorted.every((m, i) => i === 0 || m === (sorted[i - 1] ?? 0) + 1);
  if (sorted.length > 2 && run) return `${name(sorted[0]!)} to ${name(sorted[sorted.length - 1]!)} ${year}`;
  return `${allOf(sorted.map(name))} ${year}`;
}

const removedOnWords = (at: string): string => (at ? `removed ${entryDay(localDay(at))}` : "removed");

// ── The list ───────────────────────────────────────────────────────────────

/**
 * Limits and budgets taken off, read from each month's list of changes.
 *
 * Only months still running or ahead: a month that is over keeps the verdict
 * it had, so there is nothing to put back in one. Only when the last change
 * to it is the one that took it off, it is still off, and it was not an
 * undone mistake: a limit set and undone was never one the owner had.
 */
export function removedBudgets(budgets: Budgets, ctx: Pick<BinContext, "reference" | "asOf">, transactions: readonly Transaction[] = []): RemovedBudget[] {
  const onList = new Set(ctx.reference.spendingTypes.map((t) => lower(t.name)));
  let used: Set<string> | null = null;
  // A kind entries still use counts as one, on the list or not, as it does on the Budget screen.
  const isKind = (name: string): boolean => {
    if (!limitable(name) || isBillKind(name, ctx.reference)) return false;
    if (onList.has(lower(name))) return true;
    used ??= new Set(transactions.map((t) => lower(t.item)));
    return used.has(lower(name));
  };
  const cuts = new Map<string, { -readonly [K in keyof RemovedBudget]: K extends "months" ? RemovedBudget["months"][number][] : RemovedBudget[K] }>();
  for (const [key, plan] of Object.entries(budgets)) {
    const year = Number(key);
    if (!Number.isInteger(year)) continue;
    for (const [m, list] of Object.entries(plan.revisions ?? {})) {
      const month = Number(m);
      if (!(month >= 1 && month <= 12) || monthLock(year, month, ctx.asOf).state !== "open") continue;
      const last = new Map<string, BudgetRevision>();
      for (const r of list) last.set(r.what === "tracks" ? "" : `limit ${lower(r.name ?? "")}`, r);
      for (const r of last.values()) {
        if (r.reason === UNDID) continue;
        const name = r.what === "limit" ? (r.name ?? "").trim() : "";
        if (r.what === "limit") {
          if ((r.limit ?? 0) > 0 || (r.wasLimit ?? 0) <= 0 || !isKind(name)) continue;
          if (Object.entries(plan.categories ?? {}).some(([n, amounts]) => lower(n) === lower(name) && (amounts[month - 1] ?? 0) > 0)) continue;
        } else {
          if ((r.spending ?? 0) + (r.billsSubs ?? 0) > 0 || (r.wasSpending ?? 0) + (r.wasBillsSubs ?? 0) <= 0) continue;
          if ((plan.spending[month - 1] ?? 0) + (plan.billsSubs[month - 1] ?? 0) > 0) continue;
        }
        const id = `${r.what === "limit" ? "limit" : "budget"}:${year}:${lower(name)}:${r.at}`;
        const cut = cuts.get(id) ?? { what: r.what, year, name, months: [], at: r.at };
        cut.months.push({ month, limit: r.wasLimit ?? 0, spending: r.wasSpending ?? 0, billsSubs: r.wasBillsSubs ?? 0 });
        cuts.set(id, cut);
      }
    }
  }
  return [...cuts.values()].map((c) => ({ ...c, months: [...c.months].sort((a, b) => a.month - b.month) }));
}

const cutKey = (c: RemovedBudget): string => `${c.what === "limit" ? "limit" : "budget"}:${c.year}:${lower(c.name)}:${c.at}`;
/** The day an allocation left the list, or "" for one stopped before the day was kept. */
const lineRemovedAt = (l: AllocationLine): string => l.removedOn ?? l.stoppedOn ?? "";

function entryItem(t: DeletedTransaction, debts: readonly Debt[]): BinItem {
  const title = rowTitle(t, debts);
  const said = t.description.trim();
  return {
    kind: "entry",
    key: `entry:${t.id}`,
    section: "entries",
    title,
    detail: said && said !== title ? said : "",
    about: `${entryNumber(t)} · ${entryDay(t.date)}`,
    amount: t.total,
    removedAt: t.deletedAt ?? "",
    removedWords: removedOnWords(t.deletedAt ?? ""),
    why: "",
    entry: t,
  };
}

function planItem(p: Plan): BinItem {
  const what = isSave(p) ? `Into ${p.into}` : paysDebt(p) ? "Debt payment" : p.item.trim();
  const when = p.due === NO_DATE ? "No date yet" : dueKindOf(p) === "day" ? `Due ${entryDay(p.due)}` : whenOf(p);
  return {
    kind: "plan",
    key: `plan:${p.id}`,
    section: "planner",
    title: p.title,
    detail: [when, what && lower(what) !== lower(p.title) ? what : "", p.wallet ? `from ${p.wallet}` : ""].filter(Boolean).join(" · "),
    about: "",
    amount: p.amount,
    removedAt: p.closedOn ?? "",
    removedWords: removedOnWords(p.closedOn ?? ""),
    why: p.reason?.trim() ?? "",
    plan: p,
  };
}

function allocationItem(l: AllocationLine): BinItem {
  const pace = paceWords(l);
  const held = l.removedOn ? l : { ...l, stoppedFrom: undefined };
  // "October 2026", not "October 2026 only": the row is read on its own, not against the ones that repeat.
  const when = upperFirst(spanWords(held)).replace(/ only$/, "");
  return {
    kind: "allocation",
    key: `allocation:${l.id}`,
    section: "budget",
    title: lineName(l),
    detail: [when, pace, lower(l.kind) !== lower(lineName(l)) ? l.kind : ""].filter(Boolean).join(" · "),
    about: "",
    amount: l.amount,
    removedAt: lineRemovedAt(l),
    removedWords: l.removedOn || !l.stoppedFrom ? removedOnWords(l.removedOn ?? "") : `stopped from ${monthWords(l.stoppedFrom)}${l.stoppedOn ? `, on ${entryDay(l.stoppedOn)}` : ""}`,
    why: "",
    line: l,
  };
}

function cutItem(c: RemovedBudget): BinItem {
  const months = monthsWords(c.months.map((m) => m.month), c.year);
  const first = c.months[0]!;
  const sums = c.months.map((m) => (c.what === "limit" ? m.limit : m.spending + m.billsSubs));
  const low = Math.min(...sums);
  const high = Math.max(...sums);
  const each = c.months.length > 1 ? (low === high ? `${formatMoney(low)} a month` : `${formatMoney(low)} to ${formatMoney(high)} a month`) : "";
  return {
    kind: c.what === "limit" ? "limit" : "budget",
    key: cutKey(c),
    section: "budget",
    title: c.what === "limit" ? c.name : `Budget for ${months}`,
    detail: c.what === "limit" ? [months, each].filter(Boolean).join(" · ") : low === high ? `${formatMoney(first.spending)} for spending, ${formatMoney(first.billsSubs)} for bills and subscriptions` : each,
    about: "",
    amount: sums[0] ?? 0,
    removedAt: c.at,
    removedWords: removedOnWords(c.at),
    why: "",
    cut: c,
  };
}

/** A day beside a moment on the same day: the day has no time, so the day decides and the moment only between two moments. */
export function newestFirst(a: BinItem, b: BinItem): number {
  if (!a.removedAt || !b.removedAt) return (a.removedAt ? 0 : 1) - (b.removedAt ? 0 : 1);
  const both = a.removedAt.length > 10 && b.removedAt.length > 10;
  const [x, y] = both ? [a.removedAt, b.removedAt] : [localDay(a.removedAt), localDay(b.removedAt)];
  if (x !== y) return y.localeCompare(x);
  return a.kind === "entry" && b.kind === "entry" ? b.entry.recordNumber - a.entry.recordNumber : a.title.localeCompare(b.title);
}

const SECTION_ORDER: Readonly<Record<BinSection, number>> = { entries: 0, planner: 1, budget: 2 };

/** Everything in the Bin: by section, the last one removed on top of each. */
export function binItems(state: BinState, ctx: Pick<BinContext, "reference" | "debts" | "asOf">): BinItem[] {
  return [
    ...state.deleted.map((t) => entryItem(t, ctx.debts)),
    ...state.plans.filter((p) => p.status === "removed").map(planItem),
    ...state.allocations.filter((l) => l.removedOn || l.stoppedFrom).map(allocationItem),
    ...removedBudgets(state.budgets, ctx, state.transactions).map(cutItem),
  ].sort((a, b) => SECTION_ORDER[a.section] - SECTION_ORDER[b.section] || newestFirst(a, b));
}

const KIND_WORDS: readonly (readonly [BinKind, string, string])[] = [
  ["entry", "entry", "entries"],
  ["plan", "plan", "plans"],
  ["allocation", "allocation", "allocations"],
  ["limit", "limit", "limits"],
  ["budget", "budget", "budgets"],
];

/** How many of each kind, one phrase each: "3 entries", "1 plan". */
export function countParts(items: readonly Pick<BinItem, "kind">[]): string[] {
  return KIND_WORDS.flatMap(([kind, one, many]) => {
    const n = items.filter((i) => i.kind === kind).length;
    return n === 0 ? [] : [`${n.toLocaleString("en-US")} ${n === 1 ? one : many}`];
  });
}

/** The same in a sentence: "3 entries, 1 plan and 2 allocations". */
export const countWords = (items: readonly Pick<BinItem, "kind">[]): string => allOf(countParts(items));

/** One of them in a sentence: "#0442, Food", "the plan New phone", "the Gas allocation". */
export function nameOf(item: BinItem): string {
  if (item.kind === "entry") return `${entryNumber(item.entry)}, ${item.title}`;
  if (item.kind === "plan") return `the plan ${item.title}`;
  if (item.kind === "allocation") return `the ${item.title} allocation`;
  if (item.kind === "limit") return `the ${item.title} limit`;
  return `the ${item.title.charAt(0).toLowerCase()}${item.title.slice(1)}`;
}

/** Enough of one to draw its row once it is back, or after a refresh: what a list in the chat keeps. */
export type BinRowFacts = Pick<BinItem, "key" | "kind" | "title" | "detail" | "amount">;

export const rowFactsOf = ({ key, kind, title, detail, amount }: BinItem): BinRowFacts => ({ key, kind, title, detail, amount });

/** The kind a key names: "plan:p1" is a plan's. */
export const binKindOf = (key: string): BinKind => {
  const kind = key.slice(0, Math.max(0, key.indexOf(":")));
  return kind === "plan" || kind === "allocation" || kind === "limit" || kind === "budget" ? kind : "entry";
};

/**
 * Something listed a while ago, as it stands now: still in the Bin, back
 * where it was made, or neither (its month ended, or it was changed since on
 * another device).
 */
export function standingOf(key: string, items: readonly BinItem[], state: BinState): "here" | "back" | "gone" {
  if (items.some((i) => i.key === key)) return "here";
  const [kind = "", ...rest] = key.split(":");
  const id = rest.join(":");
  if (kind === "entry") return state.transactions.some((t) => t.id === id) ? "back" : "gone";
  if (kind === "plan") return state.plans.some((p) => p.id === id && p.status !== "removed") ? "back" : "gone";
  if (kind === "allocation") return state.allocations.some((l) => l.id === id && !l.removedOn && !l.stoppedFrom) ? "back" : "gone";
  // "2026:fun:2026-08-05T10:00:00.000Z": the moment has two colons of its own, and a name may have some too.
  const at = rest.slice(-3).join(":");
  const name = rest.slice(1, -3).join(":");
  const later = Object.values(state.budgets[rest[0] ?? ""]?.revisions ?? {}).flat().filter((r) => r.at > at && (r.what === "limit") === (kind === "limit") && lower(r.name ?? "") === name);
  return later.some((r) => (kind === "limit" ? (r.limit ?? 0) : (r.spending ?? 0) + (r.billsSubs ?? 0)) > 0) ? "back" : "gone";
}

/** Whether it matches a search: an entry as the Database matches it, anything else by its words and its amount. */
export function matchesBin(item: BinItem, terms: readonly SearchTerm[]): boolean {
  if (terms.length === 0) return true;
  if (item.kind === "entry") return matchesSearch(item.entry, terms);
  const words = lower(
    [
      item.title,
      item.detail,
      item.removedWords,
      item.why,
      BIN_KIND[item.kind],
      ...(item.kind === "plan" ? [item.plan.item, item.plan.wallet, item.plan.into ?? "", item.plan.notes] : item.kind === "allocation" ? [item.line.kind, item.line.words, item.line.wallet] : []),
    ].join(" \n "),
  );
  return terms.every((term) => {
    if (term.kind === "record") return false;
    if (term.kind === "amount") return term.op === "over" ? item.amount > term.value : term.op === "under" ? item.amount < term.value : item.amount === term.value;
    return words.includes(term.value) || figureMatches([item.amount], term.value);
  });
}

// ── One of them, opened ────────────────────────────────────────────────────

export interface BinFact {
  readonly label: string;
  readonly value?: string;
  /** Drawn as money, never as words. */
  readonly amount?: Centavos;
  /** Text to read, under its label rather than beside it. */
  readonly long?: boolean;
}

/**
 * Everything about a plan, an allocation, a limit or a budget in the Bin. An
 * entry has its own sheet (`EntrySheet`), the one it opens in everywhere.
 */
export function binFacts(item: BinItem, ctx: Pick<BinContext, "accounts" | "debts">, transactions: readonly Transaction[]): BinFact[] {
  const said = (label: string, value: string | undefined, long = false): BinFact[] => (value?.trim() ? [{ label, value: value.trim(), ...(long ? { long } : {}) }] : []);
  if (item.kind === "plan") {
    const p = item.plan;
    const paid = p.entryIds.length > 0 ? paidSoFar(p, transactions).amount : 0;
    return [
      { label: "Amount", amount: p.amount },
      ...(paid > 0 ? [{ label: isSave(p) ? "Moved so far" : "Paid so far", amount: paid }] : []),
      { label: "When", value: whenOf(p) },
      ...(isSave(p) ? said("Into", p.into) : paysDebt(p) ? said("Pays", ctx.debts.find((d) => d.id === p.debtId)?.name) : said("Kind", p.item)),
      ...said("From", p.wallet),
      ...said("Saved in", ctx.accounts.find((a) => a.id === p.goalId)?.name),
      ...(p.goalId && !isSave(p) ? [] : [{ label: "Safe to spend", value: p.setAside ? "Set aside until paid" : "Not set aside" }]),
      ...said("Why it was removed", item.why, item.why.length > 40),
      ...said("Notes", p.notes, p.notes.trim().length > 40),
    ];
  }
  if (item.kind === "allocation") {
    const l = item.line;
    return [
      { label: l.repeat ? "Amount a month" : "Amount", amount: l.amount },
      ...said("Kind", l.kind),
      ...said("For", l.words),
      { label: "Months", value: upperFirst(spanWords(l.removedOn ? l : { ...l, stoppedFrom: undefined })).replace(/ only$/, "") },
      ...said("Pace", upperFirst(paceWords(l))),
      ...said("Paid from", l.wallet),
    ];
  }
  if (item.kind === "entry") return [{ label: "Amount", amount: item.amount }];
  const { cut } = item;
  const name = (m: number): string => monthsWords([m], cut.year);
  if (cut.what === "limit") {
    const same = cut.months.every((m) => m.limit === cut.months[0]!.limit);
    return same
      ? [{ label: cut.months.length > 1 ? "Limit a month" : "Limit", amount: cut.months[0]!.limit }, { label: "Months", value: monthsWords(cut.months.map((m) => m.month), cut.year) }]
      : cut.months.map((m) => ({ label: name(m.month), amount: m.limit }));
  }
  return cut.months.length === 1
    ? [{ label: "Spending", amount: cut.months[0]!.spending }, { label: "Bills and subscriptions", amount: cut.months[0]!.billsSubs }]
    : cut.months.map((m) => ({ label: name(m.month), amount: m.spending + m.billsSubs }));
}

/** What being in the Bin means for it, in one sentence. */
export function whileInBin(item: BinItem): string {
  if (item.kind === "entry") return "It counts in no balance and no total while it is here. Restoring puts it back as it was, on its own day.";
  if (item.kind === "plan") return "Nothing is set aside for it while it is here, and it reminds you of nothing.";
  if (item.kind === "allocation") return "It sets no money aside while it is here. What was spent stays in your entries.";
  if (item.kind === "limit") return `${item.title} has no limit in ${item.cut.months.length === 1 ? "that month" : "those months"} while it is here.`;
  return `${item.cut.months.length === 1 ? "That month has" : "Those months have"} no budget while it is here.`;
}

// ── Restoring ──────────────────────────────────────────────────────────────

export interface Restored {
  /** What comes back, a payment's interest or a borrowing's fees included with it. */
  readonly back: readonly BinItem[];
  /** What stays in the Bin, each with why. */
  readonly refused: readonly { readonly item: BinItem; readonly why: string }[];
  /** Asked for, and no longer in the Bin: restored or changed since, perhaps on another device. */
  readonly gone: number;
  /** Rows that come back only because the one they were saved with does. */
  readonly along: readonly DeletedTransaction[];
  readonly entries: readonly DeletedTransaction[];
  readonly plans: readonly { readonly was: Plan; readonly now: Plan }[];
  readonly allocations: readonly { readonly was: AllocationLine; readonly now: AllocationLine; readonly unstopped: boolean }[];
  readonly budgets: readonly { readonly year: number; readonly now: BudgetYear; readonly written: readonly { readonly month: number; readonly revision: BudgetRevision }[] }[];
  /** Everything as it stands after. */
  readonly after: BinState;
}

const REASON = "Restored from the bin";
/** Kept on the change that takes one off again, so it is in the Bin once more. */
export const BINNED_AGAIN = "Moved back to the bin";

const alive = ({ deletedAt: _gone, ...row }: DeletedTransaction): Transaction => row;

/** One limit, or one month's budget, put back in each of its months. */
function putBack(plan: BudgetYear, cut: RemovedBudget, asOf: IsoDate, at: string): { readonly plan: BudgetYear; readonly written: { month: number; revision: BudgetRevision }[]; readonly why?: string } {
  let current = plan;
  const written: { month: number; revision: BudgetRevision }[] = [];
  for (const m of cut.months) {
    const out: SaveOutcome =
      cut.what === "limit"
        ? saveLimit(current, cut.year, m.month, cut.name, m.limit, "month", asOf, at, REASON)
        : saveTracks(current, cut.year, m.month, { spending: m.spending, billsSubs: m.billsSubs }, "month", asOf, at, REASON);
    if (out.refused) return { plan, written: [], why: out.refused };
    current = out.plan;
    out.written.forEach((month, i) => written.push({ month, revision: out.revisions[i]! }));
  }
  return { plan: current, written };
}

/**
 * What restoring these does, worked out in one go and in order: entries
 * first, so a plan and the payment that was binned with it come back paid,
 * then plans, then allocations one by one, so two removed for one kind in one
 * month cannot both return, then limits and budgets. Nothing is saved here.
 */
export function restoreItems(keys: readonly string[], state: BinState, ctx: BinContext, at: string): Restored {
  const all = binItems(state, ctx);
  const byKey = new Map(all.map((i) => [i.key, i] as const));
  const wanted = new Set(keys.filter((k) => byKey.has(k)));
  const along: DeletedTransaction[] = [];
  /*
   * A payment comes back with its interest, and an interest row with its
   * payment, when they went to the bin together: they left the wallet
   * together (App, `handleDelete`).
   */
  for (const t of state.deleted) {
    if (!wanted.has(`entry:${t.id}`)) continue;
    for (const d of state.deleted) {
      const key = `entry:${d.id}`;
      if (!wanted.has(key) && d.deletedAt === t.deletedAt && (isPartOf(d, t) || isPartOf(t, d))) {
        wanted.add(key);
        along.push(d);
      }
    }
  }
  const items = all.filter((i) => wanted.has(i.key));
  const refused: { item: BinItem; why: string }[] = [];
  const back: BinItem[] = [];

  const entries = items.flatMap((i) => (i.kind === "entry" ? [i.entry] : []));
  const entryIds = new Set(entries.map((t) => t.id));
  const transactions = entries.length > 0 ? [...state.transactions, ...entries.map(alive)] : state.transactions;

  const plans: { was: Plan; now: Plan }[] = [];
  let allocations: readonly AllocationLine[] = state.allocations;
  const lines: { was: AllocationLine; now: AllocationLine; unstopped: boolean }[] = [];
  const years = new Map<number, { now: BudgetYear; written: { month: number; revision: BudgetRevision }[] }>();

  for (const item of items) {
    if (item.kind === "plan") plans.push({ was: item.plan, now: restorePlan(item.plan, transactions, ctx.asOf) });
    if (item.kind === "allocation") {
      const done = applyAllocationChange(allocations, { kind: "restore", id: item.line.id }, { reference: ctx.reference, transactions, asOf: ctx.asOf, newId: () => "" });
      if (!done.ok) {
        refused.push({ item, why: done.why });
        continue;
      }
      allocations = done.lines;
      if (done.was && done.line) lines.push({ was: done.was, now: done.line, unstopped: Boolean(done.unstopped) });
    }
    if (item.kind === "limit" || item.kind === "budget") {
      const year = years.get(item.cut.year) ?? { now: budgetForYear(state.budgets, item.cut.year), written: [] };
      const done = putBack(year.now, item.cut, ctx.asOf, at);
      if (done.why) {
        refused.push({ item, why: done.why });
        continue;
      }
      years.set(item.cut.year, { now: done.plan, written: [...year.written, ...done.written] });
    }
    back.push(item);
  }

  const planNow = new Map(plans.map((p) => [p.now.id, p.now] as const));
  const budgets = [...years].map(([year, y]) => ({ year, ...y }));
  return {
    back,
    refused,
    gone: keys.filter((k) => !byKey.has(k)).length,
    along,
    entries,
    plans,
    allocations: lines,
    budgets,
    after: {
      transactions,
      deleted: entries.length > 0 ? state.deleted.filter((t) => !entryIds.has(t.id)) : state.deleted,
      plans: plans.length > 0 ? state.plans.map((p) => planNow.get(p.id) ?? p) : state.plans,
      allocations,
      budgets: budgets.length > 0 ? { ...state.budgets, ...Object.fromEntries(budgets.map((b) => [String(b.year), b.now])) } : state.budgets,
    },
  };
}

/** A kind's limit in a month, however the year spells the kind. */
const limitOn = (plan: BudgetYear, name: string, i: number): Centavos => Object.entries(plan.categories ?? {}).find(([n]) => lower(n) === lower(name))?.[1][i] ?? 0;

export interface BinnedAgain {
  /** Entries still in the ledger, each with the moment it was first removed: back as if it had never been restored. */
  readonly entries: readonly DeletedTransaction[];
  readonly plans: readonly Plan[];
  readonly allocations: readonly AllocationLine[];
  readonly budgets: Restored["budgets"];
  /** What went back, for the notice and the trail. */
  readonly items: readonly BinItem[];
}

/**
 * A restore taken back, for Undo. Each thing goes back as it was in the Bin,
 * with its day and its reason. Read from what is there now: anything edited
 * since keeps the edit, and what is gone, or was removed again, is left out.
 * A limit or a budget changed since the restore is the owner's new figure, so
 * that month is left alone.
 */
export function undoRestore(restored: Pick<Restored, "back" | "entries" | "plans" | "allocations">, state: BinState, asOf: IsoDate, at: string): BinnedAgain {
  const live = new Map(state.transactions.map((t) => [t.id, t] as const));
  const entries = restored.entries.flatMap((t) => (live.has(t.id) ? [{ ...live.get(t.id)!, deletedAt: t.deletedAt || at }] : []));
  const plans = restored.plans.flatMap(({ was }) => {
    const now = state.plans.find((p) => p.id === was.id);
    return now && now.status !== "removed" ? [removePlan(now, was.closedOn ?? asOf, was.reason)] : [];
  });
  const allocations = restored.allocations.flatMap(({ was, unstopped }): readonly AllocationLine[] => {
    const now = state.allocations.find((l) => l.id === was.id);
    if (!now || now.removedOn) return [];
    if (!unstopped) return [{ ...now, removedOn: was.removedOn ?? asOf }];
    return now.repeat && was.stoppedFrom && was.stoppedFrom > now.month
      ? [{ ...now, ...stopOf(was) }]
      : [];
  });

  const years = new Map<number, { now: BudgetYear; written: { month: number; revision: BudgetRevision }[] }>();
  const cuts = new Set<string>();
  for (const item of restored.back) {
    if (item.kind !== "limit" && item.kind !== "budget") continue;
    const { cut } = item;
    const year = years.get(cut.year) ?? { now: budgetForYear(state.budgets, cut.year), written: [] };
    for (const m of cut.months) {
      const i = m.month - 1;
      const same = cut.what === "limit" ? limitOn(year.now, cut.name, i) === m.limit : (year.now.spending[i] ?? 0) === m.spending && (year.now.billsSubs[i] ?? 0) === m.billsSubs;
      if (!same) continue;
      const out = cut.what === "limit" ? saveLimit(year.now, cut.year, m.month, cut.name, 0, "month", asOf, at, BINNED_AGAIN) : saveTracks(year.now, cut.year, m.month, { spending: 0, billsSubs: 0 }, "month", asOf, at, BINNED_AGAIN);
      year.now = out.plan;
      out.written.forEach((month, n) => year.written.push({ month, revision: out.revisions[n]! }));
      if (out.written.length > 0) cuts.add(item.key);
    }
    if (year.written.length > 0) years.set(cut.year, year);
  }

  const went = new Set([...entries.map((t) => `entry:${t.id}`), ...plans.map((p) => `plan:${p.id}`), ...allocations.map((l) => `allocation:${l.id}`), ...cuts]);
  return { entries, plans, allocations, budgets: [...years].map(([year, y]) => ({ year, ...y })), items: restored.back.filter((i) => went.has(i.key)) };
}

/** "Moved #0442, Food back to the bin.", "Moved 3 entries and 1 plan back to the bin." */
export function binnedAgainWords(back: Pick<BinnedAgain, "items">): string {
  if (back.items.length === 0) return "Nothing to undo: what was restored has been changed or removed since.";
  return `Moved ${back.items.length === 1 ? nameOf(back.items[0]!) : countWords(back.items)} back to the bin.`;
}

// ── What it does ───────────────────────────────────────────────────────────

/** Safe to spend, as the Dashboard works it out from the same things. */
export function safeNow(state: BinState, ctx: BinContext): Centavos | null {
  const { asOf } = ctx;
  return (
    monthBrief({
      transactions: spreadCovered(state.transactions),
      reference: { ...ctx.reference, plans: state.plans, allocations: state.allocations },
      budgets: state.budgets,
      debts: ctx.debts,
      year: Number(asOf.slice(0, 4)),
      month: Number(asOf.slice(5, 7)),
      asOf,
    }).safe?.safe ?? null
  );
}

export interface RestoreEffect {
  readonly wallets: readonly (WalletMove & { readonly before: Centavos; readonly after: Centavos })[];
  /** Safe to spend before and after, when it moves. */
  readonly safe: { readonly before: Centavos; readonly after: Centavos } | null;
}

/** Each balance it moves, and safe to spend. `before` is worked out once and handed in when many are asked about in turn. */
export function restoreEffect(restored: Restored, state: BinState, ctx: BinContext, before: Centavos | null = safeNow(state, ctx)): RestoreEffect {
  const after = restored.back.length > 0 ? safeNow(restored.after, ctx) : before;
  const wallets = restoreImpact(restored.entries).map((m) => {
    const now = walletBalance(state.transactions, m.wallet);
    return { ...m, before: now, after: now + m.change };
  });
  return { wallets, safe: before !== null && after !== null && before !== after ? { before, after } : null };
}

/** How many warnings of one kind are written out before the rest are counted. */
const SPELLED = 3;

/** "due Oct 12, 2026", "some time in December 2026": when a plan is for, inside a sentence. */
const dueWords = (p: Pick<Plan, "due" | "dueKind">): string => (dueKindOf(p) === "day" ? `due ${entryDay(p.due)}` : `due ${whenOf(p).charAt(0).toLowerCase()}${whenOf(p).slice(1)}`);

/**
 * What to look at before restoring: an entry like one already in the ledger,
 * an account taken below zero, a plan whose day has passed or that is on the
 * list under the same name, an account or a goal archived since. Said, never
 * a reason to refuse: the owner decides.
 */
export function restoreNotes(restored: Restored, state: BinState, ctx: BinContext): string[] {
  const out: string[] = [];
  const many = restored.back.length > 1;

  // An entry like it in the ledger, or among those coming back before it.
  const twins: string[] = [];
  const seen: Transaction[] = [...state.transactions];
  for (const t of restored.entries) {
    const twin = twinOf(t, seen);
    if (twin) twins.push(many ? `${entryNumber(t)}: ${twinWords(twin)}` : twinWords(twin));
    seen.push(t);
  }
  if (twins.length === 1) out.push(`${twins[0]}, so restoring it may count it twice.`);
  else if (twins.length > 1) out.push(`${twins.length} may count twice, with one like each in the ledger: ${twins.slice(0, SPELLED).join("; ")}${twins.length > SPELLED ? `; and ${twins.length - SPELLED} more` : ""}.`);

  for (const m of restoreImpact(restored.entries)) {
    const now = walletBalance(state.transactions, m.wallet);
    if (m.change < 0 && now + m.change < 0) out.push(`It takes ${m.wallet} from ${formatMoney(now)} to ${formatMoney(now + m.change)}.`);
  }

  // Said once each, whatever uses them: twelve entries on one closed account are one thing to know.
  const used = { accounts: new Set<string>(), goals: new Set<string>(), debts: new Set<string>() };
  const account = (name: string): void => {
    const found = name.trim() ? ctx.accounts.find((a) => a.archived && lower(a.name) === lower(name)) : undefined;
    if (found) (found.kind === "goal" ? used.goals : used.accounts).add(found.name);
  };
  const debt = (id: string | undefined): void => {
    const found = id ? ctx.debts.find((d) => d.id === id && d.archived) : undefined;
    if (found) used.debts.add(found.name);
  };
  for (const t of restored.entries) {
    account(t.fromWallet);
    account(t.toWallet);
    debt(t.debtId);
  }
  for (const { was } of restored.plans) {
    account(was.wallet);
    account(was.into ?? "");
    account(ctx.accounts.find((a) => a.id === was.goalId)?.name ?? "");
    debt(was.debtId);
  }
  for (const { was } of restored.allocations) account(was.wallet);
  const closed = (names: ReadonlySet<string>, one: string, more: string): void => {
    if (names.size > 0) out.push(`${listWords([...names])} ${names.size === 1 ? `is ${one}` : `are ${more}`} you archived.`);
  };
  closed(used.accounts, "an account", "accounts");
  closed(used.goals, "a goal", "goals");
  closed(used.debts, "a debt", "debts");

  const doubled: string[] = [];
  const late: { readonly name: string; readonly due: string }[] = [];
  const lost: string[] = [];
  for (const { was, now } of restored.plans) {
    const name = `"${was.title}"`;
    const twin = state.plans.find((p) => p.id !== was.id && statusNow(p, state.transactions) === "open" && lower(p.title) === lower(was.title));
    if (twin) doubled.push(`${name}, ${formatMoney(twin.amount)}${twin.due === NO_DATE ? "" : `, ${dueWords(twin)}`}`);
    if (now.status === "open" && now.due !== NO_DATE && now.due < ctx.asOf) late.push({ name, due: dueWords(now) });
    if ((was.goalId && !ctx.accounts.some((a) => a.id === was.goalId)) || (was.debtId && !ctx.debts.some((d) => d.id === was.debtId))) lost.push(name);
  }
  if (doubled.length === 1) out.push(`The Planner has ${doubled[0]} already. Restoring this makes two.`);
  else if (doubled.length > 1) out.push(`The Planner has ${doubled.length} of these already: ${doubled.slice(0, SPELLED).join("; ")}${doubled.length > SPELLED ? `; and ${doubled.length - SPELLED} more` : ""}. Restoring makes two of each.`);
  if (late.length === 1) out.push(`${late[0]!.name} was ${late[0]!.due}, which has passed, so it comes back overdue. Move its date on the Planner after.`);
  else if (late.length > 1) out.push(`${listWords(late.map((l) => l.name))} were due on days that have passed, so they come back overdue. Move their dates on the Planner after.`);
  if (lost.length > 0) out.push(`${listWords(lost)} ${lost.length === 1 ? "was" : "were"} for a goal or a debt that is not on your lists any more. Edit ${lost.length === 1 ? "it" : "them"} on the Planner after.`);

  const month = ctx.asOf.slice(0, 7);
  const ended = restored.allocations.flatMap(({ was, now }) => {
    const last = now.stoppedFrom ? monthBefore(now.stoppedFrom) : now.repeat ? now.until : now.month;
    return last && last < month ? [{ name: lineName(was), last }] : [];
  });
  if (ended.length === 1) out.push(`${monthWords(ended[0]!.last)} has ended, so the ${ended[0]!.name} allocation holds no money: it only shows in that month again.`);
  else if (ended.length > 1) out.push(`The ${listWords(ended.map((e) => e.name))} allocations are for months that have ended, so they hold no money: they only show in those months again.`);
  return out;
}

/** What else restoring does that a figure does not say: interest that comes along, a plan marked paid again. */
export function restoreAlso(restored: Restored, state: BinState): string[] {
  const out: string[] = [];
  if (restored.along.length > 0) {
    out.push(`${allOf(restored.along.map(entryNumber))} ${restored.along.length === 1 ? "was" : "were"} saved and removed with ${restored.entries.length - restored.along.length === 1 ? "it" : "them"}, so ${restored.along.length === 1 ? "it comes" : "they come"} back too.`);
  }
  const ids = new Set(restored.entries.map((t) => t.id));
  const paid = state.plans.filter((p) => p.entryIds.some((id) => ids.has(id)));
  const again = paid.filter((p) => p.status === "done" && statusNow(p, state.transactions) === "open" && statusNow(p, restored.after.transactions) === "done");
  if (again.length > 0) out.push(`${allOf(again.map((p) => `"${p.title}"`))} ${again.length === 1 ? "is" : "are"} marked ${again.every((p) => isSave(p)) ? "done" : "paid"} again on the Planner.`);
  const backPlans = new Set(restored.plans.map((p) => p.was.id));
  const binned = paid.filter((p) => p.status === "removed" && !backPlans.has(p.id));
  if (binned.length > 0) out.push(`${allOf(binned.map((p) => `"${p.title}"`))}, the plan${binned.length === 1 ? "" : "s"} paid by ${ids.size === 1 ? "it" : "them"}, ${binned.length === 1 ? "is" : "are"} in the bin too.`);
  return out;
}

export interface RestoreQuestion {
  readonly title: string;
  /** One thing in a line, or up to five of several, each with its amount. */
  readonly things: readonly { readonly name: string; readonly detail: string; readonly amount: Centavos }[];
  readonly more: number;
  readonly effect: RestoreEffect;
  readonly also: readonly string[];
  readonly checks: readonly string[];
  /** What cannot come back, and why. */
  readonly stays: readonly string[];
  readonly confirmLabel: string;
}

const LISTED = 5;

/** The question before anything is restored, for the Bin, the entry sheet and the chat alike. */
export function restoreQuestion(restored: Restored, state: BinState, ctx: BinContext, before?: Centavos | null): RestoreQuestion {
  // What came along is said on its own line, not counted as asked for.
  const along = new Set(restored.along.map((t) => `entry:${t.id}`));
  const asked = restored.back.filter((i) => !along.has(i.key));
  const one = asked.length === 1 ? asked[0] : undefined;
  const checks = restoreNotes(restored, state, ctx);
  return {
    title: one ? `Restore ${nameOf(one)}?` : `Restore ${countWords(asked)}?`,
    things: asked.slice(0, LISTED).map((i) => ({
      name: one ? "" : i.kind === "entry" ? `${entryNumber(i.entry)} ${i.title}` : `${i.title}${i.kind === "budget" ? "" : ` ${BIN_KIND[i.kind].toLowerCase()}`}`,
      detail: i.kind === "entry" ? [entryDay(i.entry.date), i.detail].filter(Boolean).join(" · ") : i.detail,
      amount: i.amount,
    })),
    more: Math.max(0, asked.length - LISTED),
    effect: restoreEffect(restored, state, ctx, before === undefined ? safeNow(state, ctx) : before),
    also: restoreAlso(restored, state),
    checks,
    stays: restored.refused.map((r) => `${upperFirst(nameOf(r.item))} stays in the bin. ${r.why}`),
    confirmLabel: checks.length > 0 ? "Restore anyway" : one ? "Restore" : `Restore ${asked.length}`,
  };
}

/** What was done, in one line for the notice: "Restored #0442, Food.", "Restored 3 entries and 1 plan. 1 stays in the bin." */
export function restoredWords(restored: Restored): string {
  const along = new Set(restored.along.map((t) => `entry:${t.id}`));
  const asked = restored.back.filter((i) => !along.has(i.key));
  const stays = restored.refused.length > 0 ? ` ${restored.refused.length === 1 ? `${upperFirst(nameOf(restored.refused[0]!.item))} stays` : `${restored.refused.length} stay`} in the bin.` : "";
  if (asked.length === 0) return restored.gone > 0 && restored.refused.length === 0 ? "It is not in the bin any more: it was restored or changed already." : stays.trim();
  return `Restored ${asked.length === 1 ? nameOf(asked[0]!) : countWords(asked)}.${stays}`;
}
