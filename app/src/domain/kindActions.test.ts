/**
 * Settings, Categories: what Add, Remove, Rename and Move do to a kind and
 * to everything connected to it. The owner, 17 December 2026: "what if I
 * remove it and what will happen to the connected entries? Or renamed it?
 * ... just say move then choose where to move". Lists, rows, limits, plans
 * and allocations are invented.
 */
import { describe, expect, it } from "vitest";

import { renameItem } from "./accounts";
import { dropLimitKind, monthBills, renameLimitKind } from "./budgetView";
import { spendingTrackByKind } from "./kinds";
import {
  checkAdd,
  checkMoveTo,
  entriesCategory,
  entryTargets,
  impactLines,
  kindImpact,
  limitsAfterEntries,
  moveEntriesRows,
  moveRowsBetween,
  moveTargets,
  moveToLists,
  moveEntriesWords,
  moveWords,
  onlyTargetWords,
  removeFromList,
  removeTargets,
  removeWords,
  renameInLists,
  rowsBetween,
  unlistedKinds,
} from "./kindRename";
import { canUndo, undoBudgets, undoRecord, undoRows, undoSettings, undoWords } from "./kindUndo";
import type { AllocationLine } from "./monthAllocation";
import type { Plan } from "./planner";
import { monthTotals } from "./totals";
import type { Budgets, ReferenceLists, Transaction } from "./types";

const lists = {
  bills: ["Internet", "Water"],
  subscriptions: ["Music app"],
  revenueCategories: ["Allowance", "Sideline"],
  spendingTypes: [
    { name: "Food", remark: "Meals" },
    { name: "Fun", remark: "Outings", necessity: "discretionary" as const },
    { name: "Leisure", remark: "" },
    { name: "Gym", remark: "" },
    { name: "Money Send", remark: "" },
  ],
  stopped: [{ name: "Water", since: "2026-10-01" }],
};
const others = { accounts: ["Cash", "Wallet A"], credits: ["Card B"] };

let n = 0;
const row = (over: Partial<Transaction>): Transaction => {
  n += 1;
  const amount = over.amount ?? 10_000;
  return {
    id: `k${n}`,
    recordNumber: n,
    date: "2026-11-05",
    type: "Spending",
    fromWallet: "Cash",
    toWallet: "",
    category: "Spending",
    item: "Fun",
    description: "",
    fee: 0,
    notes: "",
    status: "Paid",
    ...over,
    amount,
    total: amount + (over.fee ?? 0),
  };
};

const ledger: Transaction[] = [
  row({ date: "2026-10-03", amount: 25_000 }),
  row({ date: "2026-11-05", amount: 12_550 }),
  row({ date: "2026-11-20", item: "fun ", amount: 7_500 }),
  row({ date: "2026-11-08", item: "Food", amount: 30_000 }),
  row({ date: "2026-11-11", item: "Internet", category: "Bills", amount: 99_900 }),
  row({ date: "2026-10-11", item: "Internet", category: "Bills", amount: 99_900 }),
  row({ date: "2026-11-02", item: "Gym", amount: 80_000 }),
  // A historical row with no category: preserved, never swept by a move.
  row({ date: "2026-09-02", item: "Gym", category: "", amount: 80_000 }),
  // Income under a spending name is not a payment: nothing moves it.
  row({ date: "2026-11-15", type: "Revenue", fromWallet: "", toWallet: "Cash", category: "Revenue", item: "Gym", amount: 5_000 }),
];
const binned: Transaction[] = [row({ date: "2026-08-01", amount: 3_000 })];

const twelve = (v: number) => Array.from({ length: 12 }, () => v) as unknown as Budgets[string]["spending"];
const limit = (months: number[]) => Array.from({ length: 12 }, (_, i) => (months.includes(i + 1) ? 50_000 : 0)) as unknown as Budgets[string]["spending"];
const budgets: Budgets = {
  "2026": { spending: twelve(800_000), billsSubs: twelve(200_000), categories: { Fun: limit([11, 12]), Gym: limit([12]), Food: limit([12]) } },
  "2027": { spending: twelve(800_000), billsSubs: twelve(200_000), categories: { fun: limit([1]) } },
};

const allocations = [
  { id: "a1", month: "2026-12", kind: "Fun", name: "", words: "", amount: 100_000 } as unknown as AllocationLine,
];
const plans = [
  { id: "p1", title: "Movie night", item: "Fun", status: "open", amount: 40_000, date: "2026-12-20" } as unknown as Plan,
  { id: "p2", title: "Old trip", item: "Fun", status: "done", amount: 40_000, date: "2026-10-20" } as unknown as Plan,
];
const settings = { stopped: lists.stopped, allocations, plans };

const money = (c: number): string => `PHP ${(c / 100).toFixed(2)}`;
const day = (iso: string): string => iso;

describe("what a kind is connected to", () => {
  const fun = kindImpact("Fun", { live: ledger, binned, budgets, settings }, "2026-12-17");

  it("counts its entries in any case, live and in the bin, their money and their span", () => {
    expect(fun.entries).toBe(3);
    expect(fun.binned).toBe(1);
    expect(fun.total).toBe(45_050);
    expect([fun.first, fun.last]).toEqual(["2026-10-03", "2026-11-20"]);
  });

  it("counts its limits over every year, whatever their case, and what holds money for it", () => {
    expect(fun.limitMonths).toBe(3);
    expect(fun.usedBy).toEqual(["the Fun allocation", "the plan \u201cMovie night\u201d"]);
    expect(fun.stopped).toBe(false);
    expect(kindImpact("water", { live: ledger, binned, budgets, settings }, "2026-12-17").stopped).toBe(true);
  });

  it("says it in plain lines, and says so when nothing uses it", () => {
    const lines = impactLines(fun, money, day);
    expect(lines[0]).toBe("3 entries use it, PHP 450.50 in all, from 2026-10-03 to 2026-11-20, and 1 in the bin.");
    expect(lines[1]).toBe("It has a limit on Budget in 3 months.");
    expect(lines[2]).toBe("The Fun allocation and the plan \u201cMovie night\u201d hold money for it.");
    const leisure = kindImpact("Leisure", { live: ledger, binned, budgets, settings }, "2026-12-17");
    expect(impactLines(leisure, money, day)).toEqual(["No entry uses it."]);
  });
});

describe("adding a kind", () => {
  it("refuses with a reason, never in silence", () => {
    expect(checkAdd(lists, "spendingTypes", "  ", others)).toEqual({ ok: false, reason: "Type a name first." });
    expect(checkAdd(lists, "spendingTypes", "food", others)).toEqual({ ok: false, reason: "Food is on this list already." });
    // A name another list has would be counted under both.
    expect(checkAdd(lists, "spendingTypes", "internet", others)).toMatchObject({ ok: false });
    expect(checkAdd(lists, "bills", "Cash", others)).toMatchObject({ ok: false });
    expect(checkAdd(lists, "spendingTypes", "Transaction Fee", others)).toMatchObject({ ok: false });
    expect(checkAdd(lists, "spendingTypes", "Spending", others)).toMatchObject({ ok: false });
  });

  it("a name on another spending list is offered as a move here, never added twice", () => {
    expect(checkAdd(lists, "bills", "food", others)).toMatchObject({ ok: false, from: "spendingTypes", name: "Food" });
    expect(checkAdd(lists, "subscriptions", "Internet", others)).toMatchObject({ ok: false, from: "bills", name: "Internet" });
    expect(checkAdd(lists, "spendingTypes", "water", others)).toMatchObject({ ok: false, from: "bills", name: "Water" });
    // Income and spending never trade names.
    const income = checkAdd(lists, "revenueCategories", "Food", others);
    expect(income.ok).toBe(false);
    expect(income).not.toHaveProperty("from");
    expect(checkAdd(lists, "bills", "Allowance", others)).not.toHaveProperty("from");
  });

  it("takes a new name, and says how many rows already carry it", () => {
    const rows = [row({ item: "Snacks" }), row({ item: "snacks" })];
    expect(checkAdd(lists, "spendingTypes", "  Snacks  ", others, rows)).toEqual({ ok: true, name: "Snacks", entries: 2 });
    expect(checkAdd(lists, "revenueCategories", "Gift", others, rows)).toEqual({ ok: true, name: "Gift", entries: 0 });
  });
});

describe("removing a kind", () => {
  it("offers the other names on the same list for its entries, never the worked-out ones", () => {
    expect(removeTargets(lists, "spendingTypes", "fun")).toEqual(["Food", "Leisure", "Gym"]);
    expect(removeTargets(lists, "bills", "Internet")).toEqual(["Water"]);
  });

  it("left as they are: the entries keep the name, still count, and show on no list", () => {
    const after = { ...lists, ...removeFromList(lists, "spendingTypes", "Fun") };
    expect(after.spendingTypes.map((t) => t.name)).not.toContain("Fun");
    const before = monthTotals(ledger, 2026, 11);
    expect(monthTotals(ledger, 2026, 11).total).toBe(before.total);
    const unlisted = unlistedKinds(ledger, after);
    expect(unlisted.find((u) => u.name.trim().toLowerCase() === "fun")?.rows).toBe(3);
  });

  it("moved into another kind: no row keeps the old name, the limit and the plans follow", () => {
    const moved = renameItem(ledger, "Fun", "Leisure");
    const after = { ...lists, ...renameInLists(lists, "spendingTypes", "Fun", "Leisure") };
    expect(moved.filter((t) => t.item.trim().toLowerCase() === "fun")).toHaveLength(0);
    expect(moved.filter((t) => t.item === "Leisure")).toHaveLength(3);
    expect(unlistedKinds(moved, after).filter((u) => u.name.trim().toLowerCase() === "fun")).toHaveLength(0);
    expect(monthTotals(moved, 2026, 11).total).toBe(monthTotals(ledger, 2026, 11).total);
    const limits = renameLimitKind(budgets, "Fun", "Leisure");
    expect(limits.budgets["2026"]?.categories?.Leisure).toEqual(limit([11, 12]));
    // Kept under another case in another year: it follows too, or it would sit on a name no row uses.
    expect(limits.budgets["2027"]?.categories).toEqual({ Leisure: limit([1]) });
  });

  it("a bill taken off forgets its stop, and its rows are not touched", () => {
    const after = removeFromList(lists, "bills", "water");
    expect(after).toEqual({ bills: ["Internet"], stopped: [] });
  });

  it("merging a stopped bill into a running one leaves the running one running", () => {
    const merged = renameInLists(lists, "bills", "Water", "Internet");
    expect(merged).toEqual({ bills: ["Internet"], stopped: [] });
    // A plain rename still carries the stop to the new name.
    expect(renameInLists(lists, "bills", "Water", "Water bill").stopped).toEqual([{ name: "Water bill", since: "2026-10-01" }]);
  });

  it("says what each choice does", () => {
    const fun = kindImpact("Fun", { live: ledger, binned, budgets, settings }, "2026-12-17");
    const leave = removeWords("spendingTypes", fun, null).join(" ");
    expect(leave).toContain("Its 4 entries keep the name and still count in every total.");
    expect(leave).toContain("Kinds on no list");
    expect(leave).toContain("Its limit on Budget stays");
    expect(leave).toContain("keep holding money");
    const into = removeWords("spendingTypes", fun, { name: "Leisure", list: "spendingTypes" }).join(" ");
    expect(into).toContain("will carry the name Leisure and count there.");
    expect(into).toContain("will hold money for Leisure");
    const water = kindImpact("Water", { live: ledger, binned, budgets, settings }, "2026-12-17");
    expect(removeWords("bills", water, null)).toContain("Its stop goes with it.");
  });
});

describe("moving a kind to another list", () => {
  it("offers every other spending list, and none for income", () => {
    expect(moveTargets("bills")).toEqual(["subscriptions", "spendingTypes"]);
    expect(moveTargets("subscriptions")).toEqual(["bills", "spendingTypes"]);
    expect(moveTargets("spendingTypes")).toEqual(["bills", "subscriptions"]);
    expect(moveTargets("revenueCategories")).toEqual([]);
  });

  it("is checked: the list it is on, a name on it, never a worked-out kind", () => {
    expect(checkMoveTo(lists, "spendingTypes", "bills", "gym")).toEqual({ ok: true, from: "spendingTypes", to: "bills", name: "Gym", already: false });
    expect(checkMoveTo(lists, "bills", "bills", "Internet").ok).toBe(false);
    expect(checkMoveTo(lists, "subscriptions", "bills", "Internet").ok).toBe(false);
    expect(checkMoveTo(lists, "spendingTypes", "bills", "Money Send").ok).toBe(false);
  });

  it("a kind of spending that became a monthly bill: off one list, on the other once", () => {
    expect(moveToLists(lists, "spendingTypes", "bills", "gym")).toEqual({
      spendingTypes: lists.spendingTypes.filter((t) => t.name !== "Gym"),
      bills: ["Internet", "Water", "Gym"],
    });
  });

  it("a bill that stopped being monthly: a kind of spending, its stop gone", () => {
    expect(moveToLists(lists, "bills", "spendingTypes", "Water")).toEqual({
      bills: ["Internet"],
      spendingTypes: [...lists.spendingTypes, { name: "Water", remark: "" }],
      stopped: [],
    });
  });

  it("moves only its rows filed under the list it leaves, live and in the bin", () => {
    expect(rowsBetween([...ledger, ...binned], "Gym", "Spending")).toBe(1);
    const moved = moveRowsBetween(ledger, "Gym", "Spending", "Bills");
    const changed = moved.filter((t, i) => t !== ledger[i]);
    expect(changed).toHaveLength(1);
    expect(changed[0]?.category).toBe("Bills");
    // No category, or income: left as they were.
    expect(moved.find((t) => t.date === "2026-09-02")?.category).toBe("");
    expect(moved.find((t) => t.type === "Revenue")?.category).toBe("Revenue");
    expect(moveRowsBetween(binned, "Fun", "Spending", "Subscriptions")[0]?.category).toBe("Subscriptions");
  });

  it("changes no month total: only whether it counts as a bill or as everyday spending", () => {
    const moved = moveRowsBetween(ledger, "Gym", "Spending", "Bills");
    const before = monthTotals(ledger, 2026, 11);
    const after = monthTotals(moved, 2026, 11);
    expect(after.total).toBe(before.total);
    expect(after.bills).toBe(before.bills + 80_000);
    expect(spendingTrackByKind(moved).has("Gym")).toBe(false);
    const reference = { wallets: ["Cash"], savings: [], ...lists, ...moveToLists(lists, "spendingTypes", "bills", "Gym") } as unknown as ReferenceLists;
    expect(monthBills(moved, reference, 2026, 11, "2026-11-30").bills.find((b) => b.item === "Gym")?.state).toBe("paid");
  });

  it("takes a moved kind's limits off every year, whatever their case, and nothing else", () => {
    const dropped = dropLimitKind(budgets, "FUN");
    expect(dropped.years).toEqual(["2026", "2027"]);
    expect(dropped.budgets["2026"]?.categories).toEqual({ Gym: limit([12]), Food: limit([12]) });
    expect(dropped.budgets["2027"]).not.toHaveProperty("categories");
    expect(dropped.budgets["2026"]?.spending).toEqual(budgets["2026"]?.spending);
    expect(dropLimitKind(budgets, "Leisure").years).toEqual([]);
  });

  it("says what the move does, by where it goes", () => {
    const fun = kindImpact("Fun", { live: ledger, binned, budgets, settings }, "2026-12-17");
    const toBills = checkMoveTo(lists, "spendingTypes", "bills", "Fun");
    if (!toBills.ok) throw new Error("expected a move");
    const words = moveWords(toBills, fun, 4).join(" ");
    expect(words).toContain("Its 4 entries, the ones in the bin too, will count under Bills.");
    expect(words).toContain("safe to spend holds money back for it");
    expect(words).toContain("Its limit on Budget (3 months) comes off");
    expect(words).toContain("keep going by its name");
    const water = kindImpact("Water", { live: ledger, binned, budgets, settings }, "2026-12-17");
    const toSpending = checkMoveTo(lists, "bills", "spendingTypes", "Water");
    if (!toSpending.ok) throw new Error("expected a move");
    const back = moveWords(toSpending, water, 0).join(" ");
    expect(back).toContain("No entry is filed under it yet");
    expect(back).toContain("no longer expected each month");
    expect(back).toContain("Its stop comes off");
    const sideways = checkMoveTo(lists, "bills", "subscriptions", "Internet");
    if (!sideways.ok) throw new Error("expected a move");
    expect(moveWords(sideways, water, 2).join(" ")).toContain("share one budget line");
  });
});

describe("moving a kind of spending's entries into another", () => {
  const fun = kindImpact("Fun", { live: ledger, binned, budgets, settings }, "2026-12-17");

  it("kept: only the entries move, the kind stays with its limit and what holds money for it", () => {
    const moved = renameItem(ledger, "Fun", "Leisure");
    expect(moved.filter((t) => t.item === "Leisure")).toHaveLength(3);
    // Still Spending: no budget line and no month total moves.
    expect(moved.filter((t) => t.item === "Leisure").every((t) => t.category === "Spending")).toBe(true);
    expect(monthTotals(moved, 2026, 11)).toEqual(monthTotals(ledger, 2026, 11));
    const words = moveEntriesWords(fun, { name: "Leisure", list: "spendingTypes" }, true, "spendingTypes").join(" ");
    expect(words).toContain("Its 4 entries, the ones in the bin too, will carry the name Leisure and count there.");
    expect(words).toContain("Fun stays on Spending types with no entries");
    expect(words).toContain("Its limit on Budget stays with Fun.");
    expect(words).toContain("keep holding money for Fun");
  });

  it("taken off: a merge, and the limit and plans follow the entries", () => {
    const words = moveEntriesWords(fun, { name: "Leisure", list: "spendingTypes" }, false, "spendingTypes").join(" ");
    expect(words).toContain("Fun comes off Spending types");
    expect(words).toContain("joins Leisure's");
    expect(words).toContain("will hold money for Leisure");
  });
});


describe("moving a kind's entries into a kind on another list", () => {
  it("offers its own list first, then the other spending lists, never a worked-out kind; income only to income", () => {
    const into = entryTargets(lists, "subscriptions", "Music app");
    expect(into[0]).toEqual({ name: "Internet", list: "bills" });
    expect(into.map((t) => t.list)).toEqual(["bills", "bills", "spendingTypes", "spendingTypes", "spendingTypes", "spendingTypes"]);
    expect(into.some((t) => t.name === "Money Send")).toBe(false);
    expect(entryTargets(lists, "spendingTypes", "Fun")[0]?.list).toBe("spendingTypes");
    expect(entryTargets(lists, "revenueCategories", "Allowance")).toEqual([{ name: "Sideline", list: "revenueCategories" }]);
  });

  it("refiles only payments, and only when the lists differ", () => {
    expect(entriesCategory("spendingTypes", "spendingTypes")).toBeNull();
    expect(entriesCategory("revenueCategories", "revenueCategories")).toBeNull();
    expect(entriesCategory("bills", "spendingTypes")).toBe("Spending");
    expect(entriesCategory("spendingTypes", "subscriptions")).toBe("Subscriptions");
    const moved = moveEntriesRows(ledger, "Gym", "Internet", "Bills");
    const gym = moved.filter((t, i) => t !== ledger[i]);
    expect(gym).toHaveLength(3);
    expect(gym.every((t) => t.item === "Internet")).toBe(true);
    // The payment is refiled; the row with no category and the income keep theirs.
    expect(gym.map((t) => t.category)).toEqual(["Bills", "", "Revenue"]);
  });

  it("changes no month total, only which line it counts on", () => {
    const moved = moveEntriesRows(ledger, "Internet", "Food", "Spending");
    const before = monthTotals(ledger, 2026, 11);
    const after = monthTotals(moved, 2026, 11);
    expect(after.total).toBe(before.total);
    expect(after.bills).toBe(before.bills - 99_900);
  });

  it("limits: kept stays, into a spending type follows, into a bill comes off", () => {
    expect(limitsAfterEntries(budgets, "Fun", "Leisure", "spendingTypes", true).years).toEqual([]);
    const follow = limitsAfterEntries(budgets, "Fun", "Leisure", "spendingTypes", false);
    expect(follow.budgets["2026"]?.categories).toHaveProperty("Leisure");
    expect(follow.budgets["2026"]?.categories).not.toHaveProperty("Fun");
    const off = limitsAfterEntries(budgets, "Fun", "Internet", "bills", false);
    expect(off.budgets["2026"]?.categories).not.toHaveProperty("Fun");
    expect(off.budgets["2026"]?.categories).not.toHaveProperty("Internet");
  });

  it("says where they count now", () => {
    const internet = kindImpact("Internet", { live: ledger, binned, budgets, settings }, "2026-12-17");
    const words = moveEntriesWords(internet, { name: "Food", list: "spendingTypes" }, true, "bills").join(" ");
    expect(words).toContain("everyday spending under Food");
    expect(words).toContain("no longer expected each month");
  });
});

describe("undoing the last change", () => {
  const all = { ...lists, plans, allocations };

  it("puts back a merge across lists exactly, plans, allocations and limits too", () => {
    const after = limitsAfterEntries(budgets, "Fun", "Internet", "bills", false);
    const patch = removeFromList(lists, "spendingTypes", "Fun");
    const undo = undoRecord({
      what: "Moved Fun's entries into Internet",
      at: "2026-12-17T10:00:00Z",
      change: { kind: "name", from: "Fun", to: "Internet", plansFollow: true, toCategory: "Bills" },
      rows: [...ledger, ...binned],
      settings: all,
      listsPatch: patch,
      budgets,
      budgetsAfter: after.budgets,
    });
    expect(undo.rows).toHaveLength(4);
    expect(undo.plans.map((p) => p.id)).toEqual(["p1", "p2"]);
    expect(undo.allocations.map((a) => a.id)).toEqual(["a1"]);

    const moved = moveEntriesRows(ledger, "Fun", "Internet", "Bills");
    const back = undoRows(moved, undo);
    expect(back.restored).toBe(3);
    expect(back.skipped).toBe(0);
    expect(back.rows).toEqual(ledger);

    const nowSettings = { ...all, ...patch, plans: plans.map((p) => ({ ...p, item: "Internet" })), allocations: allocations.map((a) => ({ ...a, kind: "Internet" })) };
    expect(canUndo(undo, nowSettings).ok).toBe(true);
    const restored = undoSettings(nowSettings, undo);
    expect(restored.spendingTypes).toEqual(lists.spendingTypes);
    expect(restored.plans?.map((p) => p.item)).toEqual(["Fun", "Fun"]);
    expect(restored.allocations?.[0]?.kind).toBe("Fun");

    const limitsBack = undoBudgets(after.budgets, undo);
    expect(limitsBack.kept).toEqual([]);
    expect(limitsBack.budgets).toEqual(budgets);
    expect(undoWords(undo).join(" ")).toContain("No amount or date changes.");
  });

  it("skips a row edited since, and keeps a limit set since", () => {
    const after = renameLimitKind(budgets, "Fun", "Leisure");
    const undo = undoRecord({
      what: "Merged Fun into Leisure",
      at: "2026-12-17T10:00:00Z",
      change: { kind: "name", from: "Fun", to: "Leisure", plansFollow: true },
      rows: ledger,
      settings: all,
      listsPatch: removeFromList(lists, "spendingTypes", "Fun"),
      budgets,
      budgetsAfter: after.budgets,
    });
    const moved = renameItem(ledger, "Fun", "Leisure");
    const edited = moved.map((t) => (t.id === ledger[0]?.id ? { ...t, item: "Food" } : t));
    const back = undoRows(edited, undo);
    expect(back.restored).toBe(2);
    expect(back.skipped).toBe(1);
    expect(back.rows.find((t) => t.id === ledger[0]?.id)?.item).toBe("Food");

    const changed: Budgets = { ...after.budgets, "2027": { ...after.budgets["2027"]!, categories: { Leisure: limit([2]) } } };
    const limitsBack = undoBudgets(changed, undo);
    expect(limitsBack.kept).toEqual(["2027"]);
    expect(limitsBack.years).toEqual(["2026"]);
    expect(limitsBack.budgets["2027"]?.categories).toEqual({ Leisure: limit([2]) });
  });

  it("refuses as a whole when the lists changed since", () => {
    const undo = undoRecord({
      what: "Renamed Gym",
      at: "2026-12-17T10:00:00Z",
      change: { kind: "name", from: "Gym", to: "Fitness", plansFollow: true },
      rows: ledger,
      settings: all,
      listsPatch: renameInLists(lists, "spendingTypes", "Gym", "Fitness"),
      budgets,
      budgetsAfter: renameLimitKind(budgets, "Gym", "Fitness").budgets,
    });
    const since = { ...all, ...renameInLists(lists, "spendingTypes", "Gym", "Fitness"), bills: ["Internet"] };
    const check = canUndo(undo, since);
    expect(check.ok).toBe(false);
    if (!check.ok) expect(check.reason).toContain("Nothing was changed.");
  });
});

describe("a move says where it goes (owner, 18 December 2026: \"Moving entry to where?\")", () => {
  it("names the list it leaves and the one it goes to, first", () => {
    const fun = kindImpact("Fun", { live: ledger, binned, budgets, settings }, "2026-12-17");
    const c = checkMoveTo(lists, "spendingTypes", "subscriptions", "Fun");
    if (!c.ok) throw new Error("expected a move");
    expect(moveWords(c, fun, 4)[0]).toBe("Fun moves from Spending types to Subscriptions.");
  });

  it("a stopped bill moved to subscriptions stays stopped, never 'expected each month'", () => {
    const water = kindImpact("Water", { live: ledger, binned, budgets, settings }, "2026-12-17");
    const c = checkMoveTo(lists, "bills", "subscriptions", "Water");
    if (!c.ok) throw new Error("expected a move");
    const words = moveWords(c, water, 0).join(" ");
    expect(words).toContain("It stays stopped on Subscriptions, so it is still not expected");
    expect(words).not.toContain("It stays expected each month");
    const internet = kindImpact("Internet", { live: ledger, binned, budgets, settings }, "2026-12-17");
    const running = checkMoveTo(lists, "bills", "subscriptions", "Internet");
    if (!running.ok) throw new Error("expected a move");
    expect(moveWords(running, internet, 2).join(" ")).toContain("It stays expected each month");
  });

  it("moving a stopped bill's entries out and keeping it: still stopped, not 'ready for new ones'", () => {
    const water = kindImpact("Water", { live: ledger, binned, budgets, settings }, "2026-12-17");
    const words = moveEntriesWords(water, { name: "Food", list: "spendingTypes" }, true, "bills").join(" ");
    expect(words).toContain("Water stays on Bills with no entries, still stopped.");
    expect(words).not.toContain("ready for new ones");
  });

    it("says why there is only one list to pick", () => {
    expect(onlyTargetWords("subscriptions", "bills")).toBe(
      "Bills is the only list subscriptions can move to: both are paid each month. To file its entries under a kind of spending instead, pick Its entries.",
    );
  });
});
