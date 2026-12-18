/**
 * Renaming a kind on one of the owner's lists, and the rows that follow it.
 *
 * 3 October 2026, the owner, on Settings, Categories: "make them editable
 * too then it will sync to the whole system and fix every data". Only kinds
 * of spending could be renamed; a bill, a subscription or a kind of income
 * could only be removed and added again, which left every row under the old
 * name on no list at all.
 *
 * A rename changes the name on the list, every row that carries it (live and
 * in the bin, `renameItem`), the budget limits keyed by it (`renameLimitKind`)
 * and a stop on it. Renaming onto a name already on the same list merges the
 * two: the rows of both are one kind afterwards. Amounts and dates never
 * change, so no balance and no total moves.
 */

import { dropLimitKind, renameLimitKind } from "./budgetView";
import { covers, lineName, type AllocationLine } from "./monthAllocation";
import type { Plan } from "./planner";
import type { AppSettings } from "./settings";
import type { Centavos } from "./money";
import type { Budgets, SpendingType, StoppedItem, Transaction } from "./types";

export type KindList = "bills" | "subscriptions" | "revenueCategories" | "spendingTypes";

/** What each list is called on screen, as Settings names it. */
export const KIND_LIST_WORD: Readonly<Record<KindList, string>> = {
  bills: "bills",
  subscriptions: "subscriptions",
  revenueCategories: "kinds of income",
  spendingTypes: "kinds of spending",
};

type Lists = Pick<AppSettings, "bills" | "subscriptions" | "revenueCategories" | "spendingTypes" | "stopped">;

const key = (name: string): string => name.trim().toLowerCase();

/** The names on one list. */
export function namesOn(lists: Lists, list: KindList): string[] {
  return list === "spendingTypes" ? lists.spendingTypes.map((t) => t.name) : [...lists[list]];
}

/** Money Send and Transaction Fee are worked out from the destination, never picked (`domain/transfers.ts`). */
const DERIVED = new Set(["money send", "transaction fee"]);

/** Words that name a field's values, never a kind: a flow, a category, a status. */
const STRUCTURAL = new Set(["spending", "revenue", "income", "transfer", "debt", "opening", "bills", "subscriptions", "paid", "received", "pending"]);

export type RenameCheck =
  | { readonly ok: true; readonly merge: boolean; readonly to: string }
  | { readonly ok: false; readonly reason: string };

/**
 * Whether `from` on `list` can become `to`, and whether that merges it into
 * a kind already there.
 *
 * A name lives on one list: a bill renamed to a kind of spending's name
 * would be counted under both. An account's or a credit line's name is
 * never a kind. A change of case alone is a rename, not a merge.
 */
export function checkRename(
  lists: Lists,
  list: KindList,
  from: string,
  to: string,
  others: { readonly accounts: readonly string[]; readonly credits: readonly string[] },
): RenameCheck {
  const now = to.trim().replace(/\s+/g, " ");
  if (!now) return { ok: false, reason: "Type the new name first." };
  if (now === from.trim()) return { ok: false, reason: "That is its name already." };
  if (now.length > 80) return { ok: false, reason: "Keep the name under 80 characters." };
  if (DERIVED.has(key(now))) return { ok: false, reason: `${now} is worked out from where the money went, so it is never a name on a list.` };
  if (STRUCTURAL.has(key(now))) return { ok: false, reason: `${now} is the name of a kind of entry, not of a kind on a list. Pick a name that says what the money was for.` };
  if ([...others.accounts, ...others.credits].some((a) => key(a) === key(now))) {
    return { ok: false, reason: `${now} is the name of one of your accounts or credit lines. Pick a name that says what the money was for.` };
  }
  for (const other of Object.keys(KIND_LIST_WORD) as KindList[]) {
    if (other === list) continue;
    if (namesOn(lists, other).some((n) => key(n) === key(now))) {
      return { ok: false, reason: `${namesOn(lists, other).find((n) => key(n) === key(now))} is already one of your ${KIND_LIST_WORD[other]}. A name is on one list only, or its entries would count twice.` };
    }
  }
  const merge = key(now) !== key(from) && namesOn(lists, list).some((n) => key(n) === key(now));
  // Merged into the name as the list already spells it.
  const spelled = merge ? (namesOn(lists, list).find((n) => key(n) === key(now)) ?? now) : now;
  return { ok: true, merge, to: spelled };
}

/**
 * The lists after the rename: the name changed in place, or taken off when
 * it merged into one already there. A stop follows a renamed name; on a
 * merge it goes, and the kind merged into keeps its own. A kind of
 * spending merged keeps the target's note and mark, or takes the old one's
 * where the target has none.
 */
export function renameInLists(lists: Lists, list: KindList, from: string, to: string): Partial<AppSettings> {
  const was = key(from);
  const now = to.trim();
  const merge = key(now) !== was && namesOn(lists, list).some((n) => key(n) === key(now));

  const stopped: StoppedItem[] = [];
  for (const s of lists.stopped) {
    if (key(s.name) !== was) stopped.push(s);
    // A merge keeps the target's own state: a stopped kind merged into a running one must not stop it.
    else if (!merge && !lists.stopped.some((t) => key(t.name) === key(now))) stopped.push({ ...s, name: now });
  }

  if (list === "spendingTypes") {
    const old = lists.spendingTypes.find((t) => key(t.name) === was);
    const spendingTypes: SpendingType[] = merge
      ? lists.spendingTypes
          .filter((t) => key(t.name) !== was)
          .map((t) =>
            key(t.name) === key(now) && old
              ? { ...t, remark: t.remark || old.remark, ...(t.necessity ?? old.necessity ? { necessity: t.necessity ?? old.necessity } : {}) }
              : t,
          )
      : lists.spendingTypes.map((t) => (key(t.name) === was ? { ...t, name: now } : t));
    return { spendingTypes, stopped };
  }

  const names = lists[list];
  const renamed = merge ? names.filter((n) => key(n) !== was) : names.map((n) => (key(n) === was ? now : n));
  return { [list]: renamed, stopped } as Partial<AppSettings>;
}

/**
 * What still uses a kind of spending from this month on: allocations that
 * hold money for it and plans still open on it. Removing the kind leaves
 * them as they are, holding money, so the question says so (what-if review,
 * 13 December 2026: it said "Nothing uses it" over a live allocation).
 */
export function kindUsedBy(name: string, settings: { readonly allocations?: readonly AllocationLine[] | undefined; readonly plans?: readonly Plan[] | undefined }, asOf: string): string[] {
  const k = key(name);
  const ym = asOf.slice(0, 7);
  const lines = (settings.allocations ?? []).filter((l) => !l.removedOn && key(l.kind) === k && (l.month >= ym || covers(l, ym)));
  const plans = (settings.plans ?? []).filter((p) => p.status === "open" && key(p.item) === k);
  return [...new Set(lines.map((l) => `the ${lineName(l)} allocation`)), ...plans.map((p) => `the plan \u201c${p.title}\u201d`)];
}

/** How many rows carry a name, live and binned, whatever its case. */
export function rowsNamed(rows: readonly Transaction[], name: string): number {
  const k = key(name);
  return rows.filter((t) => key(t.item) === k).length;
}

/** A kind the entries use that is on none of the lists. */
export interface Unlisted {
  readonly name: string;
  readonly flow: "Spending" | "Revenue";
  /** The list its rows belong on, by the category most of them carry. */
  readonly list: KindList;
  readonly rows: number;
  readonly last: string;
}

/**
 * The kinds rows carry that no list has: renamed away, removed, or saved
 * from a card before 3 October 2026, when a card could still save one. Each
 * can be moved into a kind on the list or put on the list itself. Money Send
 * and Transaction Fee are worked out, never listed, so they are not here.
 */
export function unlistedKinds(rows: readonly Transaction[], lists: Lists): Unlisted[] {
  const spending = new Set([...lists.spendingTypes.map((t) => t.name), ...lists.bills, ...lists.subscriptions].map(key));
  const income = new Set(lists.revenueCategories.map(key));
  const found = new Map<string, { name: string; flow: "Spending" | "Revenue"; rows: number; last: string; by: Map<KindList, number> }>();
  for (const t of rows) {
    if (t.type !== "Spending" && t.type !== "Revenue") continue;
    if (t.category === "Opening") continue;
    const k = key(t.item);
    if (!k || DERIVED.has(k)) continue;
    if ((t.type === "Spending" ? spending : income).has(k)) continue;
    const id = `${t.type}:${k}`;
    const list: KindList = t.type === "Revenue" ? "revenueCategories" : t.category === "Bills" ? "bills" : t.category === "Subscriptions" ? "subscriptions" : "spendingTypes";
    const was = found.get(id) ?? { name: t.item.trim(), flow: t.type, rows: 0, last: "", by: new Map<KindList, number>() };
    was.rows += 1;
    if (t.date > was.last) was.last = t.date;
    was.by.set(list, (was.by.get(list) ?? 0) + 1);
    found.set(id, was);
  }
  return [...found.values()]
    .map(({ by, ...u }) => ({ ...u, list: [...by.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "spendingTypes" }))
    // Most recent first: what was saved last week matters more than a kind from years back.
    .sort((a, b) => (a.last === b.last ? b.rows - a.rows : a.last < b.last ? 1 : -1));
}

// ── Moving a bill to subscriptions, or back ───────────────────────────────

/*
 * The owner, 6 October 2026, on Settings, Categories: "what happen if I want
 * to change it the subscription to bills ... add option like moving dito from
 * subscription to bills. make sure it works all entry will be connected and
 * the database is still good".
 *
 * A bill or subscription's rows carry the list in their category (Bills or
 * Subscriptions), and the Budget screen, the Dashboard and the statements
 * split by it. Removing a name from one list and adding it to the other left
 * every row it already had under the old category, so the new list showed
 * it never paid. A move changes the name's list and the category of every
 * row that carries it, live and in the bin, together. The name, amounts and
 * dates never change, and bills and subscriptions share one budget line, so
 * no balance, month total or budget moves: only which of the two it counts
 * under.
 */

export type BillList = "bills" | "subscriptions";
export type BillCategory = "Bills" | "Subscriptions";

export const CATEGORY_OF: Readonly<Record<BillList, BillCategory>> = { bills: "Bills", subscriptions: "Subscriptions" };
export const otherList = (list: BillList): BillList => (list === "bills" ? "subscriptions" : "bills");

export type MoveCheck =
  | { readonly ok: true; readonly to: BillList; readonly already: boolean }
  | { readonly ok: false; readonly reason: string };

/** Whether `name` can move off `from` to the other list, and whether the other list has it already. */
export function checkMove(lists: Lists, from: BillList, name: string): MoveCheck {
  const k = key(name);
  if (!k) return { ok: false, reason: "Pick a bill or subscription to move." };
  if (!lists[from].some((n) => key(n) === k)) return { ok: false, reason: `${name.trim()} is not one of your ${KIND_LIST_WORD[from]}.` };
  const to = otherList(from);
  return { ok: true, to, already: lists[to].some((n) => key(n) === k) };
}

/** The two lists after the move: off one, on the other once, spelled as it was. A stop follows the name, so it stays. */
export function moveInLists(lists: Lists, from: BillList, name: string): Partial<AppSettings> {
  const k = key(name);
  const to = otherList(from);
  const spelled = lists[from].find((n) => key(n) === k) ?? name.trim();
  const left = lists[from].filter((n) => key(n) !== k);
  const onto = lists[to].some((n) => key(n) === k) ? [...lists[to]] : [...lists[to], spelled];
  return { [from]: left, [to]: onto } as Partial<AppSettings>;
}

/** Whether a row is one of this name's payments, filed under the other list's category. */
const filedUnder = (t: Transaction, k: string, was: BillCategory): boolean =>
  key(t.item) === k &&
  t.category === was &&
  // A payment, or money paid for someone on this bill and written off as spending (`writtenOffAsSpending`).
  (t.type === "Spending" || (t.type === "Debt" && t.debtEffect === "writeoff"));

/** Every row of `name` filed under the other category, now under `to`. Nothing else on a row changes. */
export function moveRows<T extends Transaction>(rows: readonly T[], name: string, to: BillCategory): T[] {
  const k = key(name);
  const was: BillCategory = to === "Bills" ? "Subscriptions" : "Bills";
  return rows.map((t) => (filedUnder(t, k, was) ? { ...t, category: to } : t));
}

/** How many rows a move to `to` would change. */
export function rowsToMove(rows: readonly Transaction[], name: string, to: BillCategory): number {
  const k = key(name);
  const was: BillCategory = to === "Bills" ? "Subscriptions" : "Bills";
  return rows.filter((t) => filedUnder(t, k, was)).length;
}

// ── What a kind is connected to, before anything changes ──────────────────

/*
 * The owner, 17 December 2026, on Settings, Categories: "what if I remove it
 * and what will happen to the connected entries? Or renamed it? Like would
 * it affect the entries?". Every action on a kind says first what it
 * touches: its entries (live and in the bin), the budget limits keyed by
 * it, the allocations and open plans that hold money for it, and a stop on
 * it. Nothing here changes anything; it only counts.
 */


export interface KindImpact {
  readonly name: string;
  /** Entries in the ledger that carry the name. */
  readonly entries: number;
  /** Entries in the bin that carry it, restorable, so they follow too. */
  readonly binned: number;
  /** Money on the live entries, spending and income alike, for scale only. */
  readonly total: Centavos;
  readonly first: string;
  readonly last: string;
  /** Months, over every year, with a limit on Budget under this name. */
  readonly limitMonths: number;
  /** Allocations and open plans that hold money for it, in words. */
  readonly usedBy: readonly string[];
  readonly stopped: boolean;
}

export const entriesWord = (n: number): string => (n === 1 ? "1 entry" : `${n.toLocaleString()} entries`);

/** Months with a limit under this name, whatever its case, over every year. */
export function limitMonthsFor(budgets: Budgets, name: string): number {
  const k = key(name);
  let months = 0;
  for (const plan of Object.values(budgets)) {
    for (const [kind, amounts] of Object.entries(plan.categories ?? {})) {
      if (key(kind) === k) months += amounts.filter((v) => v > 0).length;
    }
  }
  return months;
}

export function kindImpact(
  name: string,
  data: {
    readonly live: readonly Transaction[];
    readonly binned: readonly Transaction[];
    readonly budgets: Budgets;
    readonly settings: Pick<AppSettings, "stopped" | "allocations" | "plans">;
  },
  asOf: string,
): KindImpact {
  const k = key(name);
  const mine = data.live.filter((t) => key(t.item) === k);
  let total = 0;
  let first = "";
  let last = "";
  for (const t of mine) {
    total += t.amount;
    if (!first || t.date < first) first = t.date;
    if (t.date > last) last = t.date;
  }
  return {
    name: name.trim(),
    entries: mine.length,
    binned: data.binned.filter((t) => key(t.item) === k).length,
    total,
    first,
    last,
    limitMonths: limitMonthsFor(data.budgets, name),
    usedBy: kindUsedBy(name, data.settings, asOf),
    stopped: data.settings.stopped.some((s) => key(s.name) === k),
  };
}

/** "the Food allocation, the plan "Rice" and 2 more", for a sentence. */
export function listWords(items: readonly string[]): string {
  if (items.length <= 1) return items.join("");
  if (items.length <= 3) return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
  return `${items.slice(0, 2).join(", ")} and ${items.length - 2} more`;
}

/** What uses the kind, one line each, for the top of a dialog. */
export function impactLines(impact: KindImpact, money: (c: Centavos) => string, day: (iso: string) => string): string[] {
  const lines: string[] = [];
  if (impact.entries === 0 && impact.binned === 0) lines.push("No entry uses it.");
  else if (impact.entries > 0) {
    const span = impact.first === impact.last ? `on ${day(impact.last)}` : `from ${day(impact.first)} to ${day(impact.last)}`;
    lines.push(`${entriesWord(impact.entries)} use it, ${money(impact.total)} in all, ${span}${impact.binned > 0 ? `, and ${impact.binned} in the bin` : ""}.`);
  } else lines.push(`Only ${entriesWord(impact.binned)} in the bin ${impact.binned === 1 ? "uses" : "use"} it.`);
  if (impact.limitMonths > 0) lines.push(`It has a limit on Budget in ${impact.limitMonths === 1 ? "1 month" : `${impact.limitMonths} months`}.`);
  if (impact.usedBy.length > 0) {
    const words = listWords(impact.usedBy);
    lines.push(`${words.charAt(0).toUpperCase()}${words.slice(1)} ${impact.usedBy.length === 1 ? "holds" : "hold"} money for it.`);
  }
  if (impact.stopped) lines.push("It is stopped, so it is not expected.");
  return lines;
}

// ── Adding a kind ─────────────────────────────────────────────────────────

export type AddCheck =
  | { readonly ok: true; readonly name: string; readonly entries: number }
  /** `from`: it is on another list it can be moved from, as it is spelled there (`name`). */
  | { readonly ok: false; readonly reason: string; readonly from?: MoveList; readonly name?: string };

/**
 * Whether a new name can go on `list`. Adding used to do nothing, silently,
 * for a name already there, and took a name another list had, which counted
 * its rows twice. `entries` says how many rows already carry it, on no list
 * until now, so the owner knows they join it.
 */
export function checkAdd(
  lists: Lists,
  list: KindList,
  name: string,
  others: { readonly accounts: readonly string[]; readonly credits: readonly string[] },
  rows: readonly Transaction[] = [],
): AddCheck {
  const now = name.trim().replace(/\s+/g, " ");
  if (!now) return { ok: false, reason: "Type a name first." };
  const there = namesOn(lists, list).find((n) => key(n) === key(now));
  if (there) return { ok: false, reason: `${there} is on this list already.` };
  /*
   * On another of the spending lists: a name is on one list only, but a kind
   * of spending that turned out to be a monthly bill (an Internet first
   * typed as spending) can be moved here, its entries with it. 17 December
   * 2026: a Move on every kind of spending offered Food to the bills, which
   * is never meant, so this is the one way in.
   */
  if (list !== "revenueCategories") {
    for (const other of MOVE_LISTS) {
      if (other === list) continue;
      const spelled = namesOn(lists, other).find((n) => key(n) === key(now));
      if (spelled) {
        return {
          ok: false,
          reason: `${spelled} is one of your ${KIND_LIST_WORD[other]} already, and a name is on one list only. If it belongs on ${LIST_TITLE[list]}, move it here and its entries come with it.`,
          from: other,
          name: spelled,
        };
      }
    }
  }
  const c = checkRename(lists, list, "", now, others);
  if (!c.ok) return c;
  return { ok: true, name: c.to, entries: rowsNamed(rows, now) };
}

// ── Moving a kind between Bills, Subscriptions and Spending types ─────────

/*
 * The owner, 17 December 2026: "the 'to subscription' 'to bills' fix the
 * logic ... just say move then choose where to move". One Move, with the
 * list chosen, for every list on the spending side. A bill that stopped
 * being monthly becomes a kind of spending; a kind of spending that turned
 * into a monthly bill becomes a bill. Income has one list, so it never
 * moves. The name stays, so allocations, plans and what the assistant
 * learned follow it without a change.
 */

export type MoveList = "bills" | "subscriptions" | "spendingTypes";
export type MoveCategory = "Bills" | "Subscriptions" | "Spending";

export const LIST_CATEGORY: Readonly<Record<MoveList, MoveCategory>> = { bills: "Bills", subscriptions: "Subscriptions", spendingTypes: "Spending" };

/** The list as Settings titles it. */
export const LIST_TITLE: Readonly<Record<KindList, string>> = {
  bills: "Bills",
  subscriptions: "Subscriptions",
  revenueCategories: "Revenue categories",
  spendingTypes: "Spending types",
};

const MOVE_LISTS: readonly MoveList[] = ["bills", "subscriptions", "spendingTypes"];

export const isRecurringList = (list: KindList): boolean => list === "bills" || list === "subscriptions";

/** Where a kind on `from` can move. */
export function moveTargets(from: KindList): MoveList[] {
  return from === "revenueCategories" ? [] : MOVE_LISTS.filter((l) => l !== from);
}

export type MoveToCheck =
  | { readonly ok: true; readonly from: MoveList; readonly to: MoveList; readonly name: string; readonly already: boolean }
  | { readonly ok: false; readonly reason: string };

export function checkMoveTo(lists: Lists, from: MoveList, to: MoveList, name: string): MoveToCheck {
  const k = key(name);
  if (!k) return { ok: false, reason: "Pick a kind to move." };
  if (from === to) return { ok: false, reason: `It is on ${LIST_TITLE[to]} already.` };
  const spelled = namesOn(lists, from).find((n) => key(n) === k);
  if (!spelled) return { ok: false, reason: `${name.trim()} is not on ${LIST_TITLE[from]}.` };
  if (DERIVED.has(k)) return { ok: false, reason: `${spelled} is worked out from where the money went, so it stays where it is.` };
  return { ok: true, from, to, name: spelled, already: namesOn(lists, to).some((n) => key(n) === k) };
}

/**
 * The lists after the move: off `from`, on `to` once, spelled as it was. A
 * kind of spending keeps its note and mark if it ever comes back; moved off
 * the kinds of spending they go, since a bill has neither. A stop means "no
 * longer expected", which only a bill or subscription can be, so it goes
 * when the name becomes a kind of spending.
 */
export function moveToLists(lists: Lists, from: MoveList, to: MoveList, name: string): Partial<AppSettings> {
  const k = key(name);
  const spelled = namesOn(lists, from).find((n) => key(n) === k) ?? name.trim();
  const out: Record<string, unknown> = {};
  if (from === "spendingTypes") out.spendingTypes = lists.spendingTypes.filter((t) => key(t.name) !== k);
  else out[from] = lists[from].filter((n) => key(n) !== k);
  if (to === "spendingTypes") {
    out.spendingTypes = lists.spendingTypes.some((t) => key(t.name) === k)
      ? (out.spendingTypes as SpendingType[] | undefined) ?? [...lists.spendingTypes]
      : [...((out.spendingTypes as SpendingType[] | undefined) ?? lists.spendingTypes), { name: spelled, remark: "" }];
    out.stopped = lists.stopped.filter((s) => key(s.name) !== k);
  } else {
    out[to] = lists[to].some((n) => key(n) === k) ? [...lists[to]] : [...lists[to], spelled];
  }
  return out as Partial<AppSettings>;
}

/** Whether a row is one of this name's payments filed under `was`. */
const filedAs = (t: Transaction, k: string, was: MoveCategory): boolean =>
  key(t.item) === k && t.category === was && (t.type === "Spending" || (t.type === "Debt" && t.debtEffect === "writeoff"));

/**
 * Every payment of `name` filed under `from`'s category now under `to`'s.
 * Only rows filed under the list it leaves move: a row filed somewhere else
 * already, or with no category at all (64 historical rows), is left as it is.
 */
export function moveRowsBetween<T extends Transaction>(rows: readonly T[], name: string, from: MoveCategory, to: MoveCategory): T[] {
  const k = key(name);
  if (from === to) return [...rows];
  return rows.map((t) => (filedAs(t, k, from) ? { ...t, category: to } : t));
}

export function rowsBetween(rows: readonly Transaction[], name: string, from: MoveCategory): number {
  const k = key(name);
  return rows.filter((t) => filedAs(t, k, from)).length;
}

/**
 * What a move changes, in sentences, for the dialog: the entries, what safe
 * to spend expects, the budget line, a limit and a stop. No amount or date
 * changes, so no balance and no month total moves; only where it counts.
 */
export function moveWords(c: Extract<MoveToCheck, { ok: true }>, impact: KindImpact, rowsMoving: number): string[] {
  const there = LIST_TITLE[c.to];
  const lines: string[] = [];
  // Where it goes, first and in so many words (owner, 18 December 2026: "Moving entry to where?").
  lines.push(`${impact.name} moves from ${LIST_TITLE[c.from]} to ${there}.`);
  lines.push(
    rowsMoving === 0
      ? "No entry is filed under it yet, so only the lists change."
      : `Its ${entriesWord(rowsMoving)}${impact.binned > 0 ? ", the ones in the bin too," : ""} will count under ${there}.`,
  );
  const wasRecurring = isRecurringList(c.from);
  const nowRecurring = isRecurringList(c.to);
  /*
   * A stopped one stays stopped: "It is stopped, so it is not expected" sat
   * above "It stays expected each month" in one dialog (owner's screenshot,
   * 18 December 2026).
   */
  if (wasRecurring && nowRecurring) {
    lines.push(
      impact.stopped
        ? `It stays stopped on ${there}, so it is still not expected and safe to spend holds nothing for it. Bills and subscriptions share one budget line, so no budget moves.`
        : "It stays expected each month, and bills and subscriptions share one budget line, so no budget moves.",
    );
  }
  if (wasRecurring && !nowRecurring) {
    lines.push("It is no longer expected each month, so safe to spend stops holding money back for it, and it leaves the bills budget line for everyday spending, where it can have a limit.");
    if (impact.stopped) lines.push("Its stop comes off: only bills and subscriptions are expected.");
  }
  if (!wasRecurring && nowRecurring) {
    lines.push("It becomes expected one month after its last payment, so safe to spend holds money back for it, and it moves from everyday spending to the bills budget line.");
    if (impact.limitMonths > 0) lines.push(`Its limit on Budget (${impact.limitMonths === 1 ? "1 month" : `${impact.limitMonths} months`}) comes off: bills are budgeted as one line, so a limit on one would read nothing.`);
  }
  if (impact.usedBy.length > 0) lines.push(`${listWords(impact.usedBy).replace(/^t/, "T")} ${impact.usedBy.length === 1 ? "keeps" : "keep"} going by its name.`);
  if (c.already) lines.push(`It is on ${there} already, so it stays there once.`);
  lines.push("Amounts and dates do not change, so no balance or month total moves.");
  return lines;
}

/** Why a list move offers only the one list it does, said under it. */
export function onlyTargetWords(from: KindList, to: MoveList): string {
  return `${LIST_TITLE[to]} is the only list ${KIND_LIST_WORD[from]} can move to: both are paid each month. To file its entries under a kind of spending instead, pick Its entries.`;
}

/**
 * Removing a kind: where its entries can go instead, the other names on the
 * same list. Picking one moves them in (a merge, as a rename onto it); not
 * picking one leaves them under the old name, still counted, on no list.
 */
export function removeTargets(lists: Lists, list: KindList, name: string): string[] {
  const k = key(name);
  return namesOn(lists, list).filter((n) => key(n) !== k && !DERIVED.has(key(n)));
}

/** What removing does, for the choice in the dialog. `into` is the kind its entries move to, or null to leave them. */
export function removeWords(list: KindList, impact: KindImpact, into: EntryTarget | null): string[] {
  if (into) {
    const lines = moveEntriesWords(impact, into, false, list);
    if (isRecurringList(list) && impact.stopped) lines.splice(lines.length - 1, 0, "Its stop goes with it.");
    return lines;
  }
  const lines: string[] = [`It comes off ${LIST_TITLE[list]}, and new entries cannot pick it.`];
  const any = impact.entries + impact.binned;
  if (any > 0) lines.push(`Its ${entriesWord(any)} keep the name and still count in every total. They show under Kinds on no list until you move them.`);
  if (impact.limitMonths > 0) lines.push("Its limit on Budget stays, and still counts those entries. Remove it on Budget if it is not needed.");
  if (impact.usedBy.length > 0) lines.push(`${listWords(impact.usedBy).replace(/^t/, "T")} ${impact.usedBy.length === 1 ? "keeps" : "keep"} holding money. Remove ${impact.usedBy.length === 1 ? "it" : "them"} on Budget or the Planner if not needed.`);
  if (isRecurringList(list)) {
    lines.push(impact.stopped ? "Its stop goes with it." : "It is no longer expected, so safe to spend stops holding money back for it. To keep it listed but not expected, press Stop instead.");
  }
  lines.push("No amount or date changes, so no balance moves.");
  return lines;
}

/** The lists after removing `name` from `list`, whatever its case, with any stop on it. Its rows are not touched. */
export function removeFromList(lists: Lists, list: KindList, name: string): Partial<AppSettings> {
  const k = key(name);
  const stopped = lists.stopped.filter((s) => key(s.name) !== k);
  if (list === "spendingTypes") return { spendingTypes: lists.spendingTypes.filter((t) => key(t.name) !== k), stopped };
  return { [list]: lists[list].filter((n) => key(n) !== k), stopped } as Partial<AppSettings>;
}

/*
 * Moving a kind's entries into another kind. The owner, 17 December 2026:
 * "so fix the move under spending", then, on a stopped subscription of
 * odd online payments: "what if like I can connect it to spending like
 * other spending ... I can link it properly and it will update all". The
 * entries take the other kind's name and, when it is on another list, that
 * list's category, so every screen counts them where they now belong. A
 * kind of income moves into another kind of income only. Kept, the old
 * kind stays on its list, empty, with its limits, allocations and plans;
 * taken off, it is a merge and those follow the entries.
 */

/** Entries of `from` moved into `to`, a kind on `toList`; the old kind kept or taken off. */
export interface EntriesMove {
  readonly from: string;
  readonly to: string;
  readonly fromList: KindList;
  readonly toList: KindList;
  readonly keep: boolean;
}

/** A kind entries can move into, and the list it is on. */
export interface EntryTarget {
  readonly name: string;
  readonly list: KindList;
}

/** Where `name`'s entries can go: its own list first, then the other spending lists. Income stays income. */
export function entryTargets(lists: Lists, list: KindList, name: string): EntryTarget[] {
  const k = key(name);
  const order: KindList[] = list === "revenueCategories" ? ["revenueCategories"] : [list, ...MOVE_LISTS.filter((l) => l !== list)];
  return order.flatMap((l) => namesOn(lists, l).filter((n) => key(n) !== k && !DERIVED.has(key(n))).map((n) => ({ name: n, list: l })));
}

/** The category entries take, moving from `from` into a kind on `to`: none when it stays on the same list or is income. */
export function entriesCategory(from: KindList, to: KindList): MoveCategory | null {
  if (from === to || from === "revenueCategories" || to === "revenueCategories") return null;
  return LIST_CATEGORY[to];
}

/** Whether a row is a payment whose category follows its kind (`filedAs`, any of the three). */
const followsKind = (t: Transaction): boolean =>
  (t.type === "Spending" || (t.type === "Debt" && t.debtEffect === "writeoff")) && (t.category === "Bills" || t.category === "Subscriptions" || t.category === "Spending");

/**
 * Every row of `from`, live or binned, renamed `to`, and filed under
 * `category` when given. A row with no category, or one that is not a
 * payment (income under the same name, say), keeps its category.
 */
export function moveEntriesRows<T extends Transaction>(rows: readonly T[], from: string, to: string, category: MoveCategory | null): T[] {
  const k = key(from);
  const now = to.trim();
  if (!now) return [...rows];
  return rows.map((t) => {
    if (key(t.item) !== k) return t;
    const cat = category && followsKind(t) ? category : t.category;
    return t.item === now && cat === t.category ? t : { ...t, item: now, category: cat };
  });
}

/**
 * The limits once entries move. Kept, nothing moves: the kind stays with
 * its limits. Taken off: into a kind of spending they follow, as a rename;
 * into a bill or subscription they come off, since a limit on a bill reads
 * nothing (`dropLimitKind`).
 */
export function limitsAfterEntries(budgets: Budgets, from: string, to: string, toList: KindList, keep: boolean): { readonly budgets: Budgets; readonly years: readonly string[] } {
  if (keep) return { budgets, years: [] };
  return isRecurringList(toList) ? dropLimitKind(budgets, from) : renameLimitKind(budgets, from, to);
}

export function moveEntriesWords(impact: KindImpact, into: EntryTarget, keep: boolean, fromList: KindList): string[] {
  const any = impact.entries + impact.binned;
  const there = into.name;
  const cat = entriesCategory(fromList, into.list);
  const lines: string[] = [
    any > 0
      ? `Its ${entriesWord(any)}${impact.binned > 0 ? ", the ones in the bin too," : ""} will carry the name ${there} and count there.`
      : "No entry uses it, so there is nothing to move.",
  ];
  if (any > 0 && cat) {
    if (isRecurringList(into.list) && !isRecurringList(fromList)) lines.push(`They become payments of ${there} on ${LIST_TITLE[into.list]}: counted on the bills budget line, not everyday spending. ${there}'s next one is expected a month after its latest payment, which may now be one of these.`);
    else if (!isRecurringList(into.list)) lines.push(`They become everyday spending under ${there}: off the bills budget line, so no longer expected each month.`);
    else lines.push(`They count under ${LIST_TITLE[into.list]}. Bills and subscriptions share one budget line, so no budget moves. ${there}'s next one is expected a month after its latest payment, which may now be one of these.`);
  } else if (any > 0 && fromList === into.list && fromList !== "revenueCategories" && isRecurringList(fromList)) {
    lines.push(`${there}'s next one is expected a month after its latest payment, which may now be one of these.`);
  }
  const usedBy = listWords(impact.usedBy).replace(/^t/, "T");
  if (keep) {
    lines.push(
      impact.stopped
        ? `${impact.name} stays on ${LIST_TITLE[fromList]} with no entries, still stopped.`
        : `${impact.name} stays on ${LIST_TITLE[fromList]} with no entries, ready for new ones.`,
    );
    if (impact.limitMonths > 0) lines.push(`Its limit on Budget stays with ${impact.name}.`);
    if (impact.usedBy.length > 0) lines.push(`${usedBy} ${impact.usedBy.length === 1 ? "keeps" : "keep"} holding money for ${impact.name}.`);
  } else {
    lines.push(`${impact.name} comes off ${LIST_TITLE[fromList]}, and new entries cannot pick it.`);
    if (impact.limitMonths > 0) {
      lines.push(isRecurringList(into.list) ? `Its limit on Budget comes off: ${there} is budgeted on the bills line.` : `Its limit on Budget joins ${there}'s, where ${there} has none.`);
    }
    if (impact.usedBy.length > 0) lines.push(`${usedBy} will hold money for ${there}.`);
  }
  lines.push(cat ? "Amounts and dates do not change, so no balance or month total moves." : "No amount or date changes, so no balance, budget line or month total moves: only which kind counts them.");
  return lines;
}
