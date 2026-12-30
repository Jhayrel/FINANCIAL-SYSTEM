/**
 * Adding a backup file to what is already here.
 *
 * ── Why this was rewritten (30 December 2026) ─────────────────────────────
 *
 * A merge matched rows by their words alone: date, amount, accounts, kind and
 * description. Anything changed here since the file was made no longer
 * matched its own older self, so it came in again beside it. An entry edited
 * since was in the ledger twice, an entry in the Bin came back live, and
 * after an account or a kind was renamed every one of its entries doubled,
 * with the old account back on the list. The doubles carried the same id, so
 * the database then kept one of each pair, and not always the newer.
 *
 * ── What is the same entry ────────────────────────────────────────────────
 *
 *   1. The same id is the same entry. The one here is kept as it is here:
 *      edited, renamed or in the Bin, that was done after the file was made.
 *   2. No row with that id, but one that reads the same: the same purchase
 *      typed on two devices, or a file made by another tool. Also here.
 *      Counted one for one, so two equal coffees in a day stay two.
 *   3. Anything else is missing here, and is added under the names used now.
 *
 * An id with nothing at all in common is another entry that happens to share
 * it (a file from another tool), and is given an id of its own.
 */
import type { Account } from "./accounts";
import type { BackupData } from "./backup";
import { renameLimitKind } from "./budgetView";
import { nameNow, renameDebtRows, whoOf } from "./connected";
import { renameDebtAccount, type Debt } from "./debt";
import { renameAllocations } from "./monthAllocation";
import { mergeOwner } from "./owner";
import { renamePlans } from "./planner";
import type { AppSettings } from "./settings";
import type { Budgets, DeletedTransaction, Transaction } from "./types";

const key = (s: string | undefined): string => (s ?? "").trim().toLowerCase();

/** What an entry reads as, for one with no id in common. */
export const identity = (t: Transaction): string =>
  [t.date, t.type, t.total, t.fromWallet, t.toWallet, t.item, t.description.trim()].join(" ");

export interface MergePlan {
  readonly transactions: readonly Transaction[];
  readonly deleted: readonly DeletedTransaction[];
  readonly budgets: Budgets;
  readonly settings: AppSettings;
  /** The file's rows that were not here: what has to be written, live and in the Bin. */
  readonly rows: readonly Transaction[];
  readonly binned: readonly DeletedTransaction[];
  /** File rows here already. */
  readonly same: number;
  /** Of those, the ones changed here since the file was made. This device's are kept. */
  readonly changed: number;
  /** File rows that are in the Bin here, and stay there. */
  readonly inBin: number;
}

/** An id shared by two entries with nothing else in common. */
const unrelated = (a: Transaction, b: Transaction): boolean =>
  a.date !== b.date && a.total !== b.total && key(a.item) !== key(b.item) && key(a.description) !== key(b.description);

/** A name in the file, and what it is called here now. */
type Names = ReadonlyMap<string, string>;

/** Accounts: by id first, so a name given to another account since is not mistaken for it, then by a name it had before. */
function accountNames(file: readonly Account[], here: readonly Account[]): Names {
  const out = new Map<string, string>();
  for (const f of file) {
    const now = here.find((a) => a.id === f.id)?.name ?? nameNow(f.name, here);
    if (now !== f.name) out.set(f.name.trim(), now);
  }
  return out;
}

/** Debts and people: the file's id, and the one here. */
function debtIds(file: readonly Debt[], here: readonly Debt[]): ReadonlyMap<string, Debt> {
  const out = new Map<string, Debt>();
  for (const f of file) {
    const same = here.find((d) => d.id === f.id) ?? here.find((d) => key(d.name) === key(f.name) && d.kind === f.kind && d.form === f.form) ?? here.find((d) => key(d.name) === key(f.name));
    if (same) out.set(f.id, same);
  }
  return out;
}

const listedIn = (s: AppSettings): ReadonlySet<string> => new Set([...s.bills, ...s.subscriptions, ...s.revenueCategories, ...s.spendingTypes.map((k) => k.name)].map(key));

/**
 * Kinds of spending renamed or moved to another list since. A kind keeps no
 * record of its old names, but the entries do: when every entry the file has
 * under one kind is under one other kind here, and none is left under the
 * old one nor on any list, it was renamed. Kept apart by type: a kind of income and a kind of
 * spending can share a name.
 */
function kindNames(file: readonly Transaction[], here: ReadonlyMap<string, Transaction>, live: readonly Transaction[], listed: ReadonlySet<string>): ReadonlyMap<string, { readonly item: string; readonly category: Transaction["category"] }> {
  const of = (t: Transaction): string => `${t.type}|${key(t.item)}`;
  const used = new Set(live.map(of));
  const seen = new Map<string, Map<string, Transaction>>();
  for (const t of file) {
    const now = here.get(t.id);
    if (!now || t.type === "Debt" || now.type !== t.type || !t.item.trim() || used.has(of(t)) || listed.has(key(t.item))) continue;
    const to = seen.get(of(t)) ?? new Map<string, Transaction>();
    to.set(key(now.item), now);
    seen.set(of(t), to);
  }
  const out = new Map<string, { item: string; category: Transaction["category"] }>();
  for (const [was, to] of seen) {
    const only = [...to.values()][0];
    if (to.size === 1 && only?.item.trim()) out.set(was, { item: only.item, category: only.category });
  }
  return out;
}

export function planMerge(file: Pick<BackupData, "transactions" | "deleted" | "budgets" | "settings">, current: Pick<BackupData, "transactions" | "deleted" | "budgets" | "settings">, renumber = true): MergePlan {
  const hereLive = new Map(current.transactions.map((t) => [t.id, t] as const));
  const hereBin = new Map(current.deleted.map((t) => [t.id, t] as const));
  const here = new Map<string, Transaction>([...hereBin, ...hereLive]);

  const wallets = accountNames(file.settings.accounts, current.settings.accounts);
  const debts = debtIds(file.settings.credits, current.settings.credits);
  const kinds = kindNames(file.transactions, here, current.transactions, listedIn(current.settings));
  const walletNow = (name: string): string => wallets.get(name.trim()) ?? nameNow(name, current.settings.accounts);
  const renamedDebts = file.settings.credits.flatMap((f) => {
    const now = debts.get(f.id);
    return now && key(whoOf(now)) !== key(whoOf(f)) ? [{ was: f, now: whoOf(now) }] : [];
  });
  const asNow = <T extends Transaction>(t: T): T => {
    let row: T = { ...t, fromWallet: walletNow(t.fromWallet), toWallet: walletNow(t.toWallet) };
    if (row.debtId) for (const r of renamedDebts) row = renameDebtRows([row], [r.was], r.now)[0]!;
    if (row.debtId && debts.has(row.debtId)) row = { ...row, debtId: debts.get(row.debtId)!.id };
    const kind = t.type === "Debt" ? undefined : kinds.get(`${t.type}|${key(t.item)}`);
    return kind ? { ...row, item: kind.item, category: kind.category } : row;
  };

  // Rows here that no row of the file names by id can each stand for one that reads the same.
  const fileIds = new Set([...file.transactions, ...file.deleted].map((t) => t.id));
  const spare = (rows: readonly Transaction[]): Map<string, number> => {
    const out = new Map<string, number>();
    for (const t of rows) if (!fileIds.has(t.id) || unrelatedIds.has(t.id)) out.set(identity(t), (out.get(identity(t)) ?? 0) + 1);
    return out;
  };
  const unrelatedIds = new Set([...file.transactions, ...file.deleted].filter((t) => here.has(t.id) && unrelated(asNow(t), here.get(t.id)!)).map((t) => t.id));
  const liveSpare = spare(current.transactions);
  const binSpare = spare(current.deleted);
  const take = (from: Map<string, number>, t: Transaction): boolean => {
    const left = from.get(identity(t)) ?? 0;
    if (left > 0) from.set(identity(t), left - 1);
    return left > 0;
  };

  const taken = new Set([...here.keys(), ...fileIds]);
  const ownId = (id: string): string => {
    if (!here.has(id)) return id;
    let next = `${id}-file`;
    for (let n = 2; taken.has(next); n += 1) next = `${id}-file-${n}`;
    taken.add(next);
    return next;
  };

  let same = 0;
  let changed = 0;
  let inBin = 0;
  const missing = <T extends Transaction>(rows: readonly T[], count: boolean): T[] =>
    rows.flatMap((given) => {
      const t = asNow(given);
      const mine = unrelatedIds.has(t.id) ? undefined : here.get(t.id);
      const live = mine ? hereLive.has(t.id) : take(liveSpare, t);
      const binned = mine ? !live : !live && take(binSpare, t);
      if (count && live) same += 1;
      if (count && live && mine && identity(mine) !== identity(t)) changed += 1;
      if (count && binned) inBin += 1;
      return live || binned ? [] : [{ ...t, id: ownId(t.id) }];
    });
  let rows = missing(file.transactions, true);
  const binned = missing(file.deleted, false);

  /*
   * Record numbers. Where the ledger renumbers on every write (spec 5.11) the
   * whole of it is put in order again. In the database a number is kept for
   * good, because the activity trail and the chat name entries by it: the
   * ones here never move, and a row coming in keeps its own when it is free
   * and otherwise takes the next one.
   */
  if (!renumber) {
    const used = new Set([...current.transactions, ...current.deleted].map((t) => t.recordNumber));
    let next = Math.max(0, ...used, ...rows.map((t) => t.recordNumber)) + 1;
    rows = rows.map((t) => {
      const recordNumber = t.recordNumber > 0 && !used.has(t.recordNumber) ? t.recordNumber : next++;
      used.add(recordNumber);
      return { ...t, recordNumber };
    });
  }
  const sorted = [...current.transactions, ...rows].sort((a, b) => (a.date === b.date ? a.recordNumber - b.recordNumber : a.date < b.date ? -1 : 1));
  const transactions = renumber ? sorted.map((t, i) => ({ ...t, recordNumber: i + 1 })) : sorted;

  // The file's budgets, plans and allocations under the names used now. A year budgeted here keeps its own.
  let fileBudgets: Budgets = Object.fromEntries(Object.entries(file.budgets).filter(([year]) => !current.budgets[year]));
  let plans = file.settings.plans ?? [];
  let allocations = file.settings.allocations ?? [];
  let credits: readonly Debt[] = file.settings.credits;
  for (const [was, now] of wallets) {
    plans = renamePlans(plans, "wallet", was, now);
    allocations = renameAllocations(allocations, "wallet", was, now);
    credits = renameDebtAccount(credits, was, now);
  }
  for (const [typed, now] of kinds) {
    const was = typed.slice(typed.indexOf("|") + 1);
    if (was === key(now.item)) continue;
    plans = renamePlans(plans, "item", was, now.item);
    allocations = renameAllocations(allocations, "kind", was, now.item);
    fileBudgets = renameLimitKind(fileBudgets, was, now.item).budgets;
  }
  plans = plans.map((p) => (p.debtId && debts.has(p.debtId) ? { ...p, debtId: debts.get(p.debtId)!.id } : p));

  return {
    transactions,
    deleted: [...current.deleted, ...binned],
    budgets: { ...fileBudgets, ...current.budgets },
    settings: mergeSettings(current.settings, { ...file.settings, plans: [...plans], allocations: [...allocations], credits: [...credits] }, {
      debts,
      wallets,
      // An empty system takes every name the file has. One in use takes the names its new entries need: the rest were removed or renamed here.
      wants: here.size === 0 ? null : new Set([...rows, ...binned].map((t) => key(t.item))),
    }),
    rows,
    binned,
    same,
    changed,
    inBin,
  };
}

/** What this device lacks, added from the file. Everything it has stays as it is here. */
function mergeSettings(
  current: AppSettings,
  incoming: AppSettings,
  known: { readonly debts: ReadonlyMap<string, Debt>; readonly wallets: Names; readonly wants: ReadonlySet<string> | null },
): AppSettings {
  const byName = <T extends { name: string }>(a: readonly T[], b: readonly T[]): T[] => {
    const have = new Set(a.map((x) => key(x.name)));
    return [...a, ...b.filter((x) => !have.has(key(x.name)))];
  };
  const wanted = (here: readonly unknown[], name: string): boolean => known.wants === null || here.length === 0 || known.wants.has(key(name));
  const strings = (a: readonly string[], b: readonly string[]): string[] => {
    const have = new Set(a.map(key));
    return [...a, ...b.filter((x) => !have.has(key(x)) && wanted(a, x))];
  };

  // An account renamed here since is the same account, never a second one under its old name.
  const parents = new Map(incoming.accounts.map((f) => [f.id, current.accounts.find((a) => a.id === f.id || key(a.name) === key(known.wallets.get(f.name.trim()) ?? f.name))?.id ?? f.id] as const));
  const accounts = byName<Account>(
    current.accounts,
    incoming.accounts
      .filter((f) => !known.wallets.has(f.name.trim()) && !current.accounts.some((a) => a.id === f.id))
      .map((f) => (f.parentId && parents.has(f.parentId) ? { ...f, parentId: parents.get(f.parentId)! } : f)),
  );

  return {
    ...current,
    accounts,
    credits: [...current.credits, ...incoming.credits.filter((d) => !known.debts.has(d.id))],
    bills: strings(current.bills, incoming.bills),
    subscriptions: strings(current.subscriptions, incoming.subscriptions),
    revenueCategories: strings(current.revenueCategories, incoming.revenueCategories),
    spendingTypes: byName(
      [...current.spendingTypes],
      incoming.spendingTypes.filter((s) => wanted(current.spendingTypes, s.name)),
    ),
    stopped: byName([...(current.stopped ?? [])], [...(incoming.stopped ?? [])]),
    // Plans by id: the file's plans this device does not have are added, its own kept as they are.
    plans: [...(current.plans ?? []), ...(incoming.plans ?? []).filter((p) => !(current.plans ?? []).some((c) => c.id === p.id))],
    // Allocations the same way, by id (docs/17-ALLOCATIONS.md, A3).
    allocations: [...(current.allocations ?? []), ...(incoming.allocations ?? []).filter((a) => !(current.allocations ?? []).some((c) => c.id === a.id))],
    // The owner's details here win; a part left empty here is taken from the file.
    owner: mergeOwner(current.owner, incoming.owner),
  };
}

/** What a merge did, or would do, in one line for the notice. */
export function mergedWords(m: Pick<MergePlan, "rows" | "binned" | "same" | "changed" | "inBin">): string {
  const n = (count: number, one: string, many: string): string => `${count.toLocaleString()} ${count === 1 ? one : many}`;
  const parts = [
    `${n(m.rows.length, "entry", "entries")} added`,
    ...(m.binned.length > 0 ? [`${m.binned.length.toLocaleString()} to the Bin`] : []),
    `${m.same.toLocaleString()} already here`,
    ...(m.inBin > 0 ? [`${m.inBin.toLocaleString()} left in the Bin`] : []),
  ];
  return `${parts.join(", ")}.${m.changed > 0 ? ` ${n(m.changed, "entry", "entries")} changed here since the file: yours kept.` : ""}`;
}
