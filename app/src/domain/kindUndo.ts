/**
 * Undo for the last change on Settings, Categories.
 *
 * The owner, 17 December 2026, on Move: "but if I click it like I cannot
 * turn it back? can you make a really strict validation". Some changes
 * cannot be reversed by doing the opposite: once Food's entries are moved
 * into Fun, Food's and Fun's look the same, and moving Fun back would take
 * all of them. So every change is remembered exactly as it was made: each
 * row it touched (by id, with what it was and what it became), the lists
 * before and after, the plans and allocations it renamed and the limits it
 * moved. Undo puts back only what is still as the change left it. Anything
 * edited since is skipped and said, never overwritten. If the lists changed
 * since, Undo refuses as a whole rather than guess.
 */

import type { AllocationLine } from "./monthAllocation";
import type { Plan } from "./planner";
import type { AppSettings } from "./settings";
import type { Budgets, BudgetYear, MonthlyAmounts, Transaction, TransactionCategory } from "./types";

type Lists = Pick<AppSettings, "bills" | "subscriptions" | "revenueCategories" | "spendingTypes" | "stopped">;

const key = (name: string): string => name.trim().toLowerCase();

/** A payment whose category follows its kind: the same rows `moveEntriesRows` refiles. */
const followsKind = (t: Transaction): boolean =>
  (t.type === "Spending" || (t.type === "Debt" && t.debtEffect === "writeoff")) && (t.category === "Bills" || t.category === "Subscriptions" || t.category === "Spending");

export interface UndoRow {
  readonly id: string;
  readonly item: string;
  readonly category: TransactionCategory;
  /** What the change left it as: Undo touches it only while it still is. */
  readonly nowItem: string;
  readonly nowCategory: TransactionCategory;
}

export interface KindUndo {
  /** In the owner's words, for the banner and Activity. */
  readonly what: string;
  /** When it was made, ISO. */
  readonly at: string;
  readonly rows: readonly UndoRow[];
  readonly before: Lists;
  readonly after: Lists;
  readonly plans: readonly { readonly id: string; readonly item: string; readonly nowItem: string }[];
  readonly allocations: readonly { readonly id: string; readonly kind: string; readonly nowKind: string }[];
  /** Per year, the limits under the names involved, before and after. Absent: none involved. */
  readonly limits: Readonly<Record<string, { readonly before: Readonly<Record<string, MonthlyAmounts>>; readonly after: Readonly<Record<string, MonthlyAmounts>> }>>;
}

/** What a change does to rows, by kind of change. */
export type KindChange =
  /** Rows named `from` take the name `to` (rename, merge, moving entries). */
  | {
      readonly kind: "name";
      readonly from: string;
      readonly to: string;
      readonly plansFollow: boolean;
      /** Payments also filed under this category: entries moved into a kind on another list (`moveEntriesRows`). */
      readonly toCategory?: TransactionCategory | null | undefined;
    }
  /** Rows of `name` filed under `from` are filed under `to` instead. */
  | { readonly kind: "category"; readonly name: string; readonly from: TransactionCategory; readonly to: TransactionCategory }
  /** Only the lists change. */
  | { readonly kind: "lists" };

const listsOf = (s: Lists): Lists => ({
  bills: [...s.bills],
  subscriptions: [...s.subscriptions],
  revenueCategories: [...s.revenueCategories],
  spendingTypes: s.spendingTypes.map((t) => ({ ...t })),
  stopped: s.stopped.map((t) => ({ ...t })),
});

/** The limits under these names in one year, as stored. */
function limitsIn(plan: BudgetYear | undefined, names: readonly string[]): Record<string, MonthlyAmounts> {
  const ks = new Set(names.map(key));
  const out: Record<string, MonthlyAmounts> = {};
  for (const [n, amounts] of Object.entries(plan?.categories ?? {})) if (ks.has(key(n))) out[n] = amounts;
  return out;
}

/**
 * The record of a change, made before it is applied, from the state it
 * starts in and what it will become. `listsPatch` is what the lists become;
 * `budgetsAfter` is the budgets once the change has moved its limits.
 */
export function undoRecord(input: {
  readonly what: string;
  readonly at: string;
  readonly change: KindChange;
  readonly rows: readonly Transaction[];
  readonly settings: Lists & Pick<AppSettings, "plans" | "allocations">;
  readonly listsPatch: Partial<AppSettings>;
  readonly budgets: Budgets;
  readonly budgetsAfter: Budgets;
}): KindUndo {
  const { change, settings } = input;
  const rows: UndoRow[] = [];
  const plans: { id: string; item: string; nowItem: string }[] = [];
  const allocations: { id: string; kind: string; nowKind: string }[] = [];
  let names: string[] = [];

  if (change.kind === "name") {
    const k = key(change.from);
    const to = change.to.trim();
    names = [change.from, change.to];
    const cat = change.toCategory ?? null;
    for (const t of input.rows) {
      if (key(t.item) !== k) continue;
      const nowCategory = cat && followsKind(t) ? cat : t.category;
      if (t.item !== to || nowCategory !== t.category) rows.push({ id: t.id, item: t.item, category: t.category, nowItem: to, nowCategory });
    }
    if (change.plansFollow) {
      for (const p of (settings.plans ?? []) as readonly Plan[]) if (key(p.item) === k && p.item !== to) plans.push({ id: p.id, item: p.item, nowItem: to });
      for (const l of (settings.allocations ?? []) as readonly AllocationLine[]) if (key(l.kind) === k && l.kind !== to) allocations.push({ id: l.id, kind: l.kind, nowKind: to });
    }
  } else if (change.kind === "category") {
    const k = key(change.name);
    names = [change.name];
    for (const t of input.rows) {
      if (key(t.item) === k && t.category === change.from && (t.type === "Spending" || (t.type === "Debt" && t.debtEffect === "writeoff"))) {
        rows.push({ id: t.id, item: t.item, category: t.category, nowItem: t.item, nowCategory: change.to });
      }
    }
  }

  const limits: Record<string, { before: Record<string, MonthlyAmounts>; after: Record<string, MonthlyAmounts> }> = {};
  if (names.length > 0) {
    for (const year of new Set([...Object.keys(input.budgets), ...Object.keys(input.budgetsAfter)])) {
      const before = limitsIn(input.budgets[year], names);
      const after = limitsIn(input.budgetsAfter[year], names);
      if (Object.keys(before).length > 0 || Object.keys(after).length > 0) limits[year] = { before, after };
    }
  }

  const before = listsOf(settings);
  return { what: input.what, at: input.at, rows, before, after: listsOf({ ...before, ...(input.listsPatch as Partial<Lists>) }), plans, allocations, limits };
}

/** The lists as plain values, the same whatever order a field was written in. */
const canonical = (l: Lists): string =>
  JSON.stringify([
    l.bills,
    l.subscriptions,
    l.revenueCategories,
    l.spendingTypes.map((t) => [t.name, t.remark ?? "", t.necessity ?? ""]),
    l.stopped.map((t) => [t.name, t.since]),
  ]);
const sameLists = (a: Lists, b: Lists): boolean => canonical(a) === canonical(b);

/** What App's Undo did: rows put back, rows skipped as edited since, years whose limits were kept. */
export type UndoResult =
  | { readonly ok: true; readonly restored: number; readonly skipped: number; readonly kept: readonly string[] }
  | { readonly ok: false; readonly reason: string };

export type UndoCheck = { readonly ok: true } | { readonly ok: false; readonly reason: string };

/** Whether the change can still be undone: the lists must be as it left them. */
export function canUndo(undo: KindUndo, settings: Lists): UndoCheck {
  if (!sameLists(settings, undo.after)) {
    return { ok: false, reason: "Your categories have changed since, so undoing it now could undo that too. Nothing was changed. Put it back by hand: Rename, Move or Add." };
  }
  return { ok: true };
}

/** The rows put back, only those still as the change left them. */
export function undoRows<T extends Transaction>(rows: readonly T[], undo: KindUndo): { readonly rows: T[]; readonly restored: number; readonly skipped: number } {
  const byId = new Map(undo.rows.map((r) => [r.id, r]));
  let restored = 0;
  let skipped = 0;
  const out = rows.map((t) => {
    const r = byId.get(t.id);
    if (!r) return t;
    if (t.item !== r.nowItem || t.category !== r.nowCategory) {
      skipped += 1;
      return t;
    }
    restored += 1;
    return { ...t, item: r.item, category: r.category };
  });
  return { rows: out, restored, skipped };
}

/** The lists, plans and allocations put back. Call only once `canUndo` says yes. */
export function undoSettings<S extends Lists & Pick<AppSettings, "plans" | "allocations">>(settings: S, undo: KindUndo): S {
  const plans = new Map(undo.plans.map((p) => [p.id, p]));
  const lines = new Map(undo.allocations.map((l) => [l.id, l]));
  return {
    ...settings,
    ...listsOf(undo.before),
    ...(settings.plans ? { plans: settings.plans.map((p) => { const was = plans.get(p.id); return was && p.item === was.nowItem ? { ...p, item: was.item } : p; }) } : {}),
    ...(settings.allocations ? { allocations: settings.allocations.map((l) => { const was = lines.get(l.id); return was && l.kind === was.nowKind ? { ...l, kind: was.kind } : l; }) } : {}),
  };
}

/**
 * The budgets put back: in each year the change touched, the limits under
 * its names go back to what they were, but only where they are still what
 * the change left. A limit set since is kept, and the year is named.
 */
export function undoBudgets(budgets: Budgets, undo: KindUndo): { readonly budgets: Budgets; readonly years: readonly string[]; readonly kept: readonly string[] } {
  const next: Record<string, BudgetYear> = { ...budgets };
  const years: string[] = [];
  const kept: string[] = [];
  for (const [year, { before, after }] of Object.entries(undo.limits)) {
    const plan = budgets[year];
    if (!plan) continue;
    const names = [...Object.keys(before), ...Object.keys(after)];
    const now = limitsIn(plan, names);
    if (JSON.stringify(now) !== JSON.stringify(after)) {
      kept.push(year);
      continue;
    }
    const ks = new Set(names.map(key));
    const categories: Record<string, MonthlyAmounts> = {};
    for (const [n, amounts] of Object.entries(plan.categories ?? {})) if (!ks.has(key(n))) categories[n] = amounts;
    Object.assign(categories, before);
    const { categories: _was, ...tracks } = plan;
    next[year] = Object.keys(categories).length > 0 ? { ...tracks, categories } : tracks;
    years.push(year);
  }
  return { budgets: next, years, kept };
}

/** What Undo will do, for its confirm. */
export function undoWords(undo: KindUndo): string[] {
  const lines: string[] = [];
  const n = undo.rows.length;
  if (n > 0) lines.push(`${n === 1 ? "1 entry goes" : `${n.toLocaleString()} entries go`} back to what ${n === 1 ? "it was" : "they were"}: only the ones not edited since.`);
  if (!sameLists(undo.before, undo.after)) lines.push("Your lists go back to how they were.");
  if (undo.plans.length + undo.allocations.length > 0) lines.push("The plans and allocations it renamed take their old name again.");
  if (Object.keys(undo.limits).length > 0) lines.push("Limits on Budget it moved go back, where nobody has changed them since.");
  lines.push("No amount or date changes.");
  return lines;
}

// ── Kept on this device until the next change ─────────────────────────────

const STORE = "fms.kindUndo";

export function loadUndo(): KindUndo | null {
  try {
    const raw = localStorage.getItem(STORE);
    if (!raw) return null;
    const u = JSON.parse(raw) as KindUndo;
    return u && typeof u.what === "string" && Array.isArray(u.rows) ? u : null;
  } catch {
    return null;
  }
}

export function saveUndo(undo: KindUndo | null): void {
  try {
    if (undo) localStorage.setItem(STORE, JSON.stringify(undo));
    else localStorage.removeItem(STORE);
  } catch {
    // Storage full or blocked: Undo is offered for this visit only.
  }
}
