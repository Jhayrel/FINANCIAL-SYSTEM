/**
 * The Bin holds everything taken off (owner, 22 December 2026), what-if by
 * what-if: what each thing reads as, what restoring it does, and what cannot
 * come back. Rows, plans and amounts are invented; 26 October 2026 is the day.
 */
import { describe, expect, it } from "vitest";

import type { Account } from "./accounts";
import { applyAllocationChange } from "./allocationApply";
import {
  binFacts,
  binItems,
  binnedAgainWords,
  BIN_SECTIONS,
  countWords,
  matchesBin,
  monthsWords,
  nameOf,
  removedBudgets,
  restoredWords,
  restoreEffect,
  restoreItems,
  restoreQuestion,
  safeNow,
  undoRestore,
  type BinContext,
  type BinState,
} from "./binItems";
import { budgetForYear } from "./budget";
import { saveLimit, saveTracks, undoLast } from "./budgetLock";
import type { Debt } from "./debt";
import { normaliseAllocations, type AllocationLine } from "./monthAllocation";
import { linkPayments, makePlan, NO_DATE, removePlan, skipPlan, statusNow, type Plan, type PlanInput } from "./planner";
import { parseSearch } from "./search";
import type { Budgets, DeletedTransaction, ReferenceLists, Transaction } from "./types";

const asOf = "2026-10-26";
const AT = "2026-10-26T09:00:00.000Z";
const reference: ReferenceLists = {
  wallets: ["Cash", "Maya"],
  savings: ["Phone fund"],
  bills: ["Water"],
  subscriptions: ["Disney"],
  revenueCategories: ["Allowance"],
  spendingTypes: [
    { name: "School", remark: "" },
    { name: "Food", remark: "" },
    { name: "Gas", remark: "" },
    { name: "Fun", remark: "" },
  ],
};
const goal: Account = { id: "g1", name: "Phone fund", kind: "goal", target: 2_500_000, deadline: "2027-03-31", archived: false };
const accounts: Account[] = [{ id: "a1", name: "Cash", kind: "spending", archived: false }, { id: "a2", name: "Maya", kind: "spending", archived: false }, goal];
const ctx: BinContext = { reference, accounts, debts: [], asOf };

let n = 0;
const tx = (over: Partial<Transaction>): Transaction => {
  n += 1;
  const amount = over.amount ?? 10_000;
  return { id: `t${n}`, recordNumber: n, date: "2026-10-01", type: "Spending", fromWallet: "Cash", toWallet: "", category: "Spending", item: "Food", description: "", fee: 0, notes: "", status: "Paid", ...over, amount, total: amount + (over.fee ?? 0) };
};
const binned = (over: Partial<DeletedTransaction>): DeletedTransaction => ({ ...tx(over), deletedAt: over.deletedAt ?? "2026-10-20T04:00:00.000Z" });
const income = tx({ type: "Revenue", fromWallet: "", toWallet: "Cash", category: "Revenue", item: "Allowance", amount: 500_000, status: "Received" });
const planInput = (over: Partial<PlanInput>): PlanInput => ({ title: "New phone", amount: 100_000, due: "2026-11-15", item: "Fun", wallet: "Cash", need: false, setAside: true, notes: "", ...over });
const plan = (over: Partial<PlanInput> = {}): Plan => makePlan(planInput(over), "2026-10-02", "owner");
const line = (over: Partial<AllocationLine>): AllocationLine => ({ id: `l${(n += 1)}`, month: "2026-10", name: "", kind: "Gas", words: "", amount: 60_000, wallet: "", createdOn: "2026-10-01", ...over });
const state = (over: Partial<BinState>): BinState => ({ transactions: [income], deleted: [], plans: [], allocations: [], budgets: {}, ...over });
const keysOf = (s: BinState): string[] => binItems(s, ctx).map((i) => i.key);

describe("what is in the bin", () => {
  it("reads entries, plans, allocations and limits into one list, by section, the last removed on top", () => {
    const older = binned({ item: "Food", deletedAt: "2026-10-10T04:00:00.000Z" });
    const newer = binned({ item: "Gas", description: "full tank", deletedAt: "2026-10-22T04:00:00.000Z" });
    const removed = removePlan(plan(), "2026-10-21", "Bought it second hand");
    const off = line({ removedOn: "2026-10-05" });
    const limits = saveLimit(saveLimit(budgetForYear({}, 2026), 2026, 10, "Fun", 50_000, "month", "2026-10-01", "2026-10-01T01:00:00.000Z").plan, 2026, 10, "Fun", 0, "month", asOf, "2026-10-24T03:00:00.000Z").plan;
    const all = binItems(state({ deleted: [older, newer], plans: [removed, plan({ title: "Still on" })], allocations: [off, line({ kind: "Food" })], budgets: { "2026": limits } }), ctx);

    expect(all.map((i) => i.key)).toEqual([`entry:${newer.id}`, `entry:${older.id}`, `plan:${removed.id}`, "limit:2026:fun:2026-10-24T03:00:00.000Z", `allocation:${off.id}`]);
    expect(all.map((i) => i.section)).toEqual(["entries", "entries", "planner", "budget", "budget"]);
    expect(all.map((i) => i.title)).toEqual(["Gas", "Food", "New phone", "Fun", "Gas"]);
    expect(all.map((i) => i.detail)).toEqual(["full tank", "", "Due Nov 15, 2026 · Fun · from Cash", "October 2026", "October 2026"]);
    expect(all.map((i) => i.amount)).toEqual([10_000, 10_000, 100_000, 50_000, 60_000]);
    expect(all.map((i) => i.removedWords)).toEqual(["removed Oct 22, 2026", "removed Oct 10, 2026", "removed Oct 21, 2026", "removed Oct 24, 2026", "removed Oct 5, 2026"]);
    expect(all.map((i) => i.why)).toEqual(["", "", "Bought it second hand", "", ""]);
    expect(countWords(all)).toBe("2 entries, 1 plan, 1 allocation and 1 limit");
    expect(BIN_SECTIONS.map((s) => s.label)).toEqual(["Entries", "Planner", "Budget"]);
  });

  it("holds nothing that was skipped, done or archived", () => {
    expect(binItems(state({ plans: [skipPlan(plan(), asOf, "Not this year"), plan()] }), ctx)).toEqual([]);
  });

  it("names a plan's day only when it has one, and never repeats its own name", () => {
    const some = removePlan(plan({ title: "Fun", due: NO_DATE, wallet: "" }), asOf);
    expect(binItems(state({ plans: [some] }), ctx)[0]!.detail).toBe("No date yet");
  });

  it("lists a repeating allocation stopped from a month, with the day when it is known", () => {
    const old = line({ repeat: true, stoppedFrom: "2026-12" });
    const now = line({ kind: "Food", repeat: true, stoppedFrom: "2027-01", stoppedOn: "2026-10-25" });
    const all = binItems(state({ allocations: [old, now] }), ctx);
    expect(all.map((i) => i.removedWords)).toEqual(["stopped from January 2027, on Oct 25, 2026", "stopped from December 2026"]);
  });

  it("searches everything: words, an amount, and a record number for an entry", () => {
    const entry = binned({ item: "Food", description: "rice", amount: 15_000 });
    const all = binItems(state({ deleted: [entry], plans: [removePlan(plan({ amount: 150_000 }), asOf)], allocations: [line({ removedOn: "2026-10-05" })] }), ctx);
    const found = (words: string): string[] => all.filter((i) => matchesBin(i, parseSearch(words))).map((i) => i.title);
    expect(found("rice")).toEqual(["Food"]);
    expect(found("phone")).toEqual(["New phone"]);
    expect(found("plan")).toEqual(["New phone"]);
    expect(found("allocation")).toEqual(["Gas"]);
    expect(found("150.00")).toEqual(["Food"]);
    expect(found("1,500")).toEqual(["New phone"]);
    expect(found(">1000")).toEqual(["New phone"]);
    expect(found(`#${entry.recordNumber}`)).toEqual(["Food"]);
    expect(found("")).toHaveLength(3);
  });
});

describe("limits and budgets taken off", () => {
  const year = (): ReturnType<typeof budgetForYear> => saveLimit(budgetForYear({}, 2026), 2026, 10, "Fun", 50_000, "rest", "2026-10-01", "2026-10-01T01:00:00.000Z").plan;
  const at = "2026-10-24T03:00:00.000Z";

  it("keeps one save as one thing, with every month it was in", () => {
    const off = saveLimit(year(), 2026, 10, "Fun", 0, "rest", asOf, at).plan;
    expect(removedBudgets({ "2026": off }, ctx)).toEqual([
      { what: "limit", year: 2026, name: "Fun", at, months: [10, 11, 12].map((month) => ({ month, limit: 50_000, spending: 0, billsSubs: 0 })) },
    ]);
    const [item] = binItems(state({ budgets: { "2026": off } }), ctx);
    expect(item!.detail).toBe("October to December 2026 · ₱500.00 a month");
    expect(nameOf(item!)).toBe("the Fun limit");
  });

  it("is not in the bin once it is set again, or when it was only set and undone", () => {
    const off = saveLimit(year(), 2026, 10, "Fun", 0, "month", asOf, at).plan;
    const again = saveLimit(off, 2026, 10, "fun", 70_000, "month", asOf, "2026-10-25T03:00:00.000Z").plan;
    expect(removedBudgets({ "2026": again }, ctx)).toEqual([]);
    const set = saveLimit(budgetForYear({}, 2026), 2026, 10, "Gas", 30_000, "month", asOf, at);
    const undone = undoLast(set.plan, 2026, 10, asOf, "2026-10-24T03:01:00.000Z");
    expect(undone.written).toEqual([10]);
    expect(removedBudgets({ "2026": undone.plan }, ctx)).toEqual([]);
  });

  it("leaves out a month that is over, a kind gone from the list and a kind that is a bill now", () => {
    const off = saveLimit(year(), 2026, 10, "Fun", 0, "rest", asOf, at).plan;
    expect(removedBudgets({ "2026": off }, { ...ctx, asOf: "2026-11-02" })[0]!.months.map((m) => m.month)).toEqual([11, 12]);
    expect(removedBudgets({ "2026": off }, { ...ctx, asOf: "2027-01-02" })).toEqual([]);
    const without = { ...reference, spendingTypes: reference.spendingTypes.filter((t) => t.name !== "Fun") };
    expect(removedBudgets({ "2026": off }, { ...ctx, reference: without })).toEqual([]);
    expect(removedBudgets({ "2026": off }, { ...ctx, reference: without }, [tx({ item: "Fun" })])).toHaveLength(1);
    expect(removedBudgets({ "2026": off }, { ...ctx, reference: { ...without, bills: ["Fun"] } }, [tx({ item: "Fun" })])).toEqual([]);
  });

  it("restores a limit in each of its months, and Undo takes it off again and back into the bin", () => {
    const off = saveLimit(year(), 2026, 10, "Fun", 0, "rest", asOf, at).plan;
    const s = state({ budgets: { "2026": off } });
    const done = restoreItems(keysOf(s), s, ctx, AT);
    expect(done.after.budgets["2026"]!.categories!.Fun!.slice(9)).toEqual([50_000, 50_000, 50_000]);
    expect(done.budgets[0]!.written.map((w) => [w.month, w.revision.reason])).toEqual([[10, "Restored from the bin"], [11, "Restored from the bin"], [12, "Restored from the bin"]]);
    expect(binItems(done.after, ctx)).toEqual([]);

    const undone = undoRestore(done, done.after, asOf, "2026-10-26T09:01:00.000Z").budgets;
    const back: Budgets = { ...done.after.budgets, "2026": undone[0]!.now };
    expect(back["2026"]!.categories).toBeUndefined();
    expect(binItems(state({ budgets: back }), ctx).map((i) => i.detail)).toEqual(["October to December 2026 · ₱500.00 a month"]);
  });

  it("Undo leaves alone a month whose limit was changed since the restore", () => {
    const off = saveLimit(year(), 2026, 10, "Fun", 0, "rest", asOf, at).plan;
    const s = state({ budgets: { "2026": off } });
    const done = restoreItems(keysOf(s), s, ctx, AT);
    const changed = saveLimit(done.after.budgets["2026"]!, 2026, 11, "Fun", 80_000, "month", asOf, "2026-10-26T09:00:30.000Z").plan;
    const undone = undoRestore(done, { ...done.after, budgets: { "2026": changed } }, asOf, "2026-10-26T09:01:00.000Z").budgets;
    expect(undone[0]!.now.categories!.Fun!.slice(9)).toEqual([0, 80_000, 0]);
  });

  it("a month's budget set to zero comes back with both its amounts", () => {
    const set = saveTracks(budgetForYear({}, 2026), 2026, 11, { spending: 300_000, billsSubs: 120_000 }, "month", asOf, "2026-10-20T01:00:00.000Z").plan;
    const off = saveTracks(set, 2026, 11, { spending: 0, billsSubs: 0 }, "month", asOf, at).plan;
    const s = state({ budgets: { "2026": off } });
    const [item] = binItems(s, ctx);
    expect([item!.title, item!.detail, item!.amount]).toEqual(["Budget for November 2026", "₱3,000.00 for spending, ₱1,200.00 for bills and subscriptions", 420_000]);
    expect(nameOf(item!)).toBe("the budget for November 2026");
    const back = restoreItems([item!.key], s, ctx, AT).after.budgets["2026"]!;
    expect([back.spending[10], back.billsSubs[10]]).toEqual([300_000, 120_000]);
  });
});

describe("restoring", () => {
  it("brings an entry back, says each account it moves, and takes it out of the bin", () => {
    const row = binned({ item: "Food", amount: 15_000, fee: 500 });
    const s = state({ deleted: [row, binned({ item: "Gas" })] });
    const done = restoreItems([`entry:${row.id}`], s, ctx, AT);
    expect(done.after.transactions.map((t) => t.id)).toEqual([income.id, row.id]);
    expect("deletedAt" in done.after.transactions[1]!).toBe(false);
    expect(done.after.deleted.map((t) => t.item)).toEqual(["Gas"]);
    expect(restoreEffect(done, s, ctx).wallets).toEqual([{ wallet: "Cash", change: -15_500, before: 500_000, after: 484_500 }]);
    expect(restoredWords(done)).toBe(`Restored #${String(row.recordNumber).padStart(4, "0")}, Food.`);
  });

  it("a payment brings its interest back, and the question says so", () => {
    const debt = { id: "d1", name: "Bank Loan", kind: "installment", archived: false } as unknown as Debt;
    const paid = binned({ type: "Debt", item: "", debtId: "d1", debtEffect: "repay", amount: 20_000 });
    const interest = binned({ type: "Debt", item: "", debtId: "d1", debtEffect: "interest", amount: 1_000, partOf: paid.id } as Partial<DeletedTransaction>);
    const s = state({ deleted: [paid, interest] });
    const done = restoreItems([`entry:${paid.id}`], s, { ...ctx, debts: [debt] }, AT);
    expect(done.back).toHaveLength(2);
    expect(done.along.map((t) => t.id)).toEqual([interest.id]);
    const q = restoreQuestion(done, s, { ...ctx, debts: [debt] });
    expect(q.title).toBe(`Restore #${String(paid.recordNumber).padStart(4, "0")}, Bank Loan, paid?`);
    expect(q.also[0]).toBe(`#${String(interest.recordNumber).padStart(4, "0")} was saved and removed with it, so it comes back too.`);
    expect(q.effect.wallets).toEqual([{ wallet: "Cash", change: -21_000, before: 500_000, after: 479_000 }]);
    expect(q.things).toHaveLength(1);
  });

  it("a plan paid in full comes back paid, and one half paid comes back open", () => {
    const pay = tx({ item: "Fun", amount: 100_000, date: "2026-10-15" });
    const paid = removePlan(linkPayments(plan(), [pay.id], [income, pay], "2026-10-15"), asOf);
    const s = state({ transactions: [income, pay], plans: [paid] });
    const back = restoreItems([`plan:${paid.id}`], s, ctx, AT).after.plans[0]!;
    expect([back.status, back.closedOn, back.reason]).toEqual(["done", "2026-10-15", undefined]);

    const half = tx({ item: "Fun", amount: 40_000, date: "2026-10-15" });
    const open = removePlan(linkPayments(plan(), [half.id], [income, half], "2026-10-15"), asOf);
    const s2 = state({ transactions: [income, half], plans: [open] });
    const again = restoreItems([`plan:${open.id}`], s2, ctx, AT).after.plans[0]!;
    expect([again.status, again.entryIds]).toEqual(["open", [half.id]]);

    const settled = removePlan(linkPayments(plan(), [half.id], [income, half], "2026-10-15", true), asOf);
    expect(restoreItems([`plan:${settled.id}`], state({ transactions: [income, half], plans: [settled] }), ctx, AT).after.plans[0]!.status).toBe("done");
  });

  it("a plan and the payment removed with it come back paid together", () => {
    const pay = binned({ item: "Fun", amount: 100_000, date: "2026-10-15" });
    const gone = removePlan({ ...plan(), entryIds: [pay.id] }, asOf);
    const s = state({ deleted: [pay], plans: [gone] });
    const both = restoreItems(keysOf(s), s, ctx, AT);
    expect(statusNow(both.after.plans[0]!, both.after.transactions)).toBe("done");
    expect(countWords(both.back)).toBe("1 entry and 1 plan");
    // The entry alone says the plan it paid is in the bin too.
    const alone = restoreItems([`entry:${pay.id}`], s, ctx, AT);
    expect(restoreQuestion(alone, s, ctx).also).toEqual(['"New phone", the plan paid by it, is in the bin too.']);
    // The plan alone comes back open: its payment is not in the ledger.
    expect(restoreItems([`plan:${gone.id}`], s, ctx, AT).after.plans[0]!.status).toBe("open");
  });

  it("an open plan whose payment comes back is marked paid again", () => {
    const pay = binned({ item: "Fun", amount: 100_000, date: "2026-10-15" });
    const done: Plan = { ...plan(), status: "done", closedOn: "2026-10-15", entryIds: [pay.id] };
    const s = state({ deleted: [pay], plans: [done] });
    expect(restoreQuestion(restoreItems([`entry:${pay.id}`], s, ctx, AT), s, ctx).also).toEqual(['"New phone" is marked paid again on the Planner.']);
  });

  it("says what safe to spend becomes, the same figure the Dashboard shows after", () => {
    const off = line({ removedOn: "2026-10-05", amount: 60_000 });
    const s = state({ allocations: [off] });
    const done = restoreItems([`allocation:${off.id}`], s, ctx, AT);
    const effect = restoreEffect(done, s, ctx);
    expect(effect.safe!.before).toBe(safeNow(s, ctx));
    expect(effect.safe!.after).toBe(safeNow(done.after, ctx));
    expect(effect.safe!.before - effect.safe!.after).toBe(60_000);
    expect(done.after.allocations[0]!.removedOn).toBeUndefined();
  });

  it("brings back only one of two removed for one kind in one month, and says why the other stays", () => {
    const a = line({ removedOn: "2026-10-05" });
    const b = line({ removedOn: "2026-10-06", amount: 80_000 });
    const s = state({ allocations: [a, b] });
    const done = restoreItems(keysOf(s), s, ctx, AT);
    expect(done.back.map((i) => i.key)).toEqual([`allocation:${b.id}`]);
    expect(done.refused.map((r) => r.why)).toEqual(["October 2026 has an allocation for Gas already. Change that one instead."]);
    expect(done.after.allocations.filter((l) => l.removedOn)).toHaveLength(1);
    expect(restoredWords(done)).toBe("Restored the Gas allocation. The Gas allocation stays in the bin.");
    expect(restoreQuestion(done, s, ctx).stays[0]).toMatch(/^The Gas allocation stays in the bin\. October 2026 has an allocation/);
  });

  it("one stopped, then removed whole, comes back up to its stop, whatever took its place after", () => {
    const old = line({ repeat: true, stoppedFrom: "2027-01", removedOn: "2026-10-20" });
    const next = line({ repeat: true, month: "2027-01" });
    const s = state({ allocations: [old, next] });
    const done = restoreItems([`allocation:${old.id}`], s, ctx, AT);
    expect(done.refused).toEqual([]);
    expect([done.after.allocations[0]!.removedOn, done.after.allocations[0]!.stoppedFrom]).toEqual([undefined, "2027-01"]);
  });

  it("refuses an allocation whose kind is gone or is a bill now", () => {
    const gone = line({ kind: "Snacks", removedOn: "2026-10-05" });
    const bill = line({ kind: "Water", removedOn: "2026-10-05" });
    const s = state({ allocations: [gone, bill] });
    const done = restoreItems(keysOf(s), s, ctx, AT);
    expect(done.back).toEqual([]);
    expect(done.refused.map((r) => r.why).sort()).toEqual([
      "Snacks is not on your list of spending types any more. Add it in Settings, Categories, then restore this.",
      "Water is a bill or subscription now. Those are held already as bills still to pay, so they are not allocated.",
    ]);
    expect(done.after).toEqual(s);
    expect(restoreEffect(done, s, ctx)).toEqual({ wallets: [], safe: null });
  });

  it("starts a stopped allocation again, or gives it back the stop it had before", () => {
    const every = line({ repeat: true });
    const stop = (lines: readonly AllocationLine[], from: string, on: string): readonly AllocationLine[] => {
      const done = applyAllocationChange(lines, { kind: "remove", id: every.id, month: from }, { reference, transactions: [income], asOf: on, newId: () => "x" });
      if (!done.ok) throw new Error(done.why);
      return done.lines;
    };
    const once = stop([every], "2027-01", "2026-10-20");
    expect(once[0]!.stoppedOn).toBe("2026-10-20");
    expect(normaliseAllocations(once)[0]!.stoppedOn).toBe("2026-10-20");
    const s = state({ allocations: once });
    const back = restoreItems([`allocation:${every.id}`], s, ctx, AT).after.allocations[0]!;
    expect([back.stoppedFrom, back.stoppedOn]).toEqual([undefined, undefined]);

    const twice = stop(once, "2026-12", "2026-10-22");
    expect(normaliseAllocations(twice)).toEqual(twice);
    const s2 = state({ allocations: twice });
    const done = restoreItems([`allocation:${every.id}`], s2, ctx, AT);
    // Back at the first stop, with the day that one was made, not the day of the one taken back.
    expect(done.after.allocations).toEqual(once);
    // Undo puts the second stop back whole, the first still under it.
    const again = undoRestore(done, { ...s2, allocations: done.after.allocations }, "2026-10-25", AT).allocations;
    expect(again).toEqual(twice);
  });

  it("counts what was asked for and is not there any more, and says so", () => {
    const s = state({ deleted: [binned({ item: "Food" })] });
    const done = restoreItems(["entry:gone", "plan:gone"], s, ctx, AT);
    expect([done.gone, done.back.length]).toEqual([2, 0]);
    expect(done.after).toEqual(s);
    expect(restoredWords(done)).toBe("It is not in the bin any more: it was restored or changed already.");
  });

  it("restores many of every kind in one go, and nothing is left or lost", () => {
    const deleted = Array.from({ length: 40 }, (_, i) => binned({ item: i % 2 ? "Food" : "Gas", amount: 100 * (i + 1), date: `2026-0${1 + (i % 9)}-1${i % 9}` }));
    const plans = Array.from({ length: 12 }, (_, i) => removePlan(plan({ title: `Plan ${i}`, amount: 1_000 * (i + 1) }), asOf));
    const allocations = ["Gas", "Food", "Fun", "School"].map((kind) => line({ kind, removedOn: "2026-10-05" }));
    const s = state({ deleted, plans, allocations });
    const done = restoreItems(keysOf(s), s, ctx, AT);
    expect(done.refused).toEqual([]);
    expect(done.after.transactions).toHaveLength(41);
    expect(binItems(done.after, ctx)).toEqual([]);
    const q = restoreQuestion(done, s, ctx);
    expect(q.title).toBe("Restore 40 entries, 12 plans and 4 allocations?");
    expect([q.things.length, q.more]).toEqual([5, 51]);
  });
});

describe("Undo after a restore", () => {
  /** What App does with it. */
  const put = (s: BinState, u: ReturnType<typeof undoRestore>): BinState => {
    const gone = new Set(u.entries.map((t) => t.id));
    return {
      transactions: s.transactions.filter((t) => !gone.has(t.id)),
      deleted: [...u.entries, ...s.deleted],
      plans: s.plans.map((p) => u.plans.find((x) => x.id === p.id) ?? p),
      allocations: s.allocations.map((l) => u.allocations.find((x) => x.id === l.id) ?? l),
      budgets: { ...s.budgets, ...Object.fromEntries(u.budgets.map((b) => [String(b.year), b.now])) },
    };
  };

  it("puts everything back in the bin as it was, each with its own day", () => {
    const half = tx({ item: "Fun", amount: 40_000, date: "2026-10-15" });
    const s = state({
      transactions: [income, half],
      deleted: [binned({ deletedAt: "2026-10-10T04:00:00.000Z" }), binned({ item: "Gas", deletedAt: "2026-10-22T04:00:00.000Z" })],
      plans: [removePlan(linkPayments(plan(), [half.id], [income, half], "2026-10-15", true), "2026-10-21", "Not needed")],
      allocations: [line({ removedOn: "2026-10-05" }), line({ kind: "Food", repeat: true, stoppedFrom: "2027-01", stoppedOn: "2026-10-20", laterStop: "2027-03" })],
    });
    const done = restoreItems(keysOf(s), s, ctx, AT);
    expect(done.back).toHaveLength(5);
    const undone = undoRestore(done, done.after, asOf, AT);
    expect(binnedAgainWords(undone)).toBe("Moved 2 entries, 1 plan and 2 allocations back to the bin.");
    const after = put(done.after, undone);
    expect(binItems(after, ctx)).toEqual(binItems(s, ctx));
    expect(after.transactions).toEqual(s.transactions);
  });

  it("keeps an edit made since, and leaves out what was removed again or is gone", () => {
    const row = binned({ item: "Food", amount: 15_000 });
    const gone = binned({ item: "Gas" });
    const p = removePlan(plan(), "2026-10-21");
    const s = state({ deleted: [row, gone], plans: [p] });
    const done = restoreItems(keysOf(s), s, ctx, AT);
    const since: BinState = { ...done.after, transactions: done.after.transactions.filter((t) => t.id !== gone.id).map((t) => (t.id === row.id ? { ...t, description: "rice" } : t)), plans: [removePlan(done.after.plans[0]!, asOf)] };
    const undone = undoRestore(done, since, asOf, AT);
    expect(undone.entries.map((t) => [t.id, t.description, t.deletedAt])).toEqual([[row.id, "rice", row.deletedAt]]);
    expect(undone.plans).toEqual([]);
    expect(binnedAgainWords(undone)).toBe(`Moved #${String(row.recordNumber).padStart(4, "0")}, Food back to the bin.`);
    expect(binnedAgainWords(undoRestore(done, s, asOf, AT))).toMatch(/^Nothing to undo/);
  });
});

describe("what to look at first", () => {
  const checks = (s: BinState, keys = keysOf(s), c: BinContext = ctx): readonly string[] => restoreQuestion(restoreItems(keys, s, c, AT), s, c).checks;

  it("an entry like one in the ledger, and an account it takes below zero", () => {
    const twin = tx({ item: "Food", amount: 15_000, date: "2026-10-02" });
    const row = binned({ item: "Food", amount: 15_000, date: "2026-10-01" });
    expect(checks(state({ transactions: [income, twin], deleted: [row] }))).toEqual([`#${String(twin.recordNumber).padStart(4, "0")} Food on October 2, 2026 is the same ₱150.00, so restoring it may count it twice.`]);
    expect(checks(state({ deleted: [binned({ item: "Food", amount: 600_000, date: "2026-10-01" })] }))).toEqual(["It takes Cash from ₱5,000.00 to −₱1,000.00."]);
  });

  it("two alike coming back together, and a crowd of them counted rather than listed", () => {
    const pair = [binned({ item: "Food", amount: 15_000 }), binned({ item: "Food", amount: 15_000 })];
    expect(checks(state({ deleted: pair }))).toHaveLength(1);
    const twins = Array.from({ length: 6 }, (_, i) => tx({ item: "Gas", amount: 1_000 * (i + 1) }));
    const many = twins.map((t) => binned({ item: "Gas", amount: t.amount }));
    const said = checks(state({ transactions: [income, ...twins], deleted: many }));
    expect(said).toHaveLength(1);
    expect(said[0]).toMatch(/^6 may count twice, with one like each in the ledger: #.*; and 3 more\.$/);
  });

  const archive = (...names: string[]): BinContext => ({ ...ctx, accounts: accounts.map((a) => (names.includes(a.name) ? { ...a, archived: true } : a)) });

  it("an account, a goal or a debt archived since, each said once however many use it", () => {
    expect(checks(state({ deleted: [binned({ amount: 1_000 }), binned({ item: "Gas", amount: 2_000 })] }), undefined, archive("Cash"))).toEqual(["Cash is an account you archived."]);
    const save = removePlan(plan({ title: "Save up", into: "Phone fund" }), asOf);
    const from = removePlan(plan({ title: "Trip", goalId: "g1", wallet: "Maya" }), asOf);
    expect(checks(state({ plans: [save, from] }), undefined, archive("Phone fund", "Maya"))).toEqual(["Maya is an account you archived.", "Phone fund is a goal you archived."]);
    const debt = { id: "d1", name: "Bank Loan", kind: "installment", archived: true } as unknown as Debt;
    const paid = binned({ type: "Debt", item: "", debtId: "d1", debtEffect: "repay", amount: 1_000 });
    expect(checks(state({ deleted: [paid] }), undefined, { ...ctx, debts: [debt] })).toEqual(["Bank Loan is a debt you archived."]);
  });

  it("a plan whose day has passed, whose goal is gone, or that is on the list already", () => {
    const late = removePlan(plan({ due: "2026-10-12" }), asOf);
    expect(checks(state({ plans: [late] }))).toEqual(['"New phone" was due Oct 12, 2026, which has passed, so it comes back overdue. Move its date on the Planner after.']);
    const month = removePlan(plan({ title: "Shoes", due: "2026-09-10", dueKind: "month" }), asOf);
    expect(checks(state({ plans: [month] }))).toEqual(['"Shoes" was due sometime in September 2026, which has passed, so it comes back overdue. Move its date on the Planner after.']);
    expect(checks(state({ plans: [late, month] }))).toEqual(['"New phone" and "Shoes" were due on days that have passed, so they come back overdue. Move their dates on the Planner after.']);
    const twice = [removePlan(plan(), asOf), plan({ amount: 90_000, due: "2026-12-01" })];
    expect(checks(state({ plans: twice }))).toEqual(['The Planner has "New phone", ₱900.00, due Dec 1, 2026 already. Restoring this makes two.']);
    const lost = removePlan(plan({ goalId: "gone" }), asOf);
    expect(checks(state({ plans: [lost] }))).toEqual(['"New phone" was for a goal or a debt that is not on your lists any more. Edit it on the Planner after.']);
  });

  it("an allocation for a month that has ended holds no money", () => {
    const s = state({ allocations: [line({ month: "2026-09", removedOn: "2026-09-10" })] });
    expect(checks(s)).toEqual(["September 2026 has ended, so the Gas allocation holds no money: it only shows in that month again."]);
    expect(restoreQuestion(restoreItems(keysOf(s), s, ctx, AT), s, ctx).effect.safe).toBeNull();
  });

  it("asks plainly when there is nothing to look at", () => {
    const s = state({ deleted: [binned({ item: "Food", description: "rice", amount: 15_000 })] });
    const q = restoreQuestion(restoreItems(keysOf(s), s, ctx, AT), s, ctx);
    expect([q.checks, q.stays, q.confirmLabel]).toEqual([[], [], "Restore"]);
    expect(q.things).toEqual([{ name: "", detail: "Oct 1, 2026 · rice", amount: 15_000 }]);
  });
});

describe("one of them, opened", () => {
  const facts = (s: BinState): string[] => binFacts(binItems(s, ctx)[0]!, ctx, s.transactions).map((f) => `${f.label}: ${f.value ?? f.amount}`);

  it("a plan says when, what for, from where, what is paid and why it went", () => {
    const half = tx({ item: "Fun", amount: 40_000, date: "2026-10-15" });
    const p = removePlan(linkPayments(plan(), [half.id], [income, half], "2026-10-15"), asOf, "Bought it second hand");
    expect(facts(state({ transactions: [income, half], plans: [p] }))).toEqual(["Amount: 100000", "Paid so far: 40000", "When: November 15, 2026", "Kind: Fun", "From: Cash", "Safe to spend: Set aside until paid", "Why it was removed: Bought it second hand"]);
    expect(facts(state({ plans: [removePlan(plan({ title: "Save up", into: "Phone fund", due: NO_DATE, dueKind: "none", setAside: false }), asOf)] }))).toEqual(["Amount: 100000", "When: No date yet", "Into: Phone fund", "From: Cash", "Safe to spend: Not set aside"]);
  });

  it("an allocation, a limit and a budget say their months", () => {
    expect(facts(state({ allocations: [line({ repeat: true, stoppedFrom: "2027-01", words: "motor", wallet: "Cash" })] }))).toEqual(["Amount a month: 60000", "Kind: Gas", "For: motor", "Months: Every month from October 2026", "Paid from: Cash"]);
    const uneven = saveLimit(saveLimit(budgetForYear({}, 2026), 2026, 11, "Fun", 50_000, "month", asOf, "2026-10-01T01:00:00.000Z").plan, 2026, 12, "Fun", 90_000, "month", asOf, "2026-10-01T02:00:00.000Z").plan;
    const off = saveLimit(uneven, 2026, 11, "Fun", 0, "rest", asOf, "2026-10-24T03:00:00.000Z").plan;
    expect(facts(state({ budgets: { "2026": off } }))).toEqual(["November 2026: 50000", "December 2026: 90000"]);
    expect(binItems(state({ budgets: { "2026": off } }), ctx)[0]!.detail).toBe("November and December 2026 · ₱500.00 to ₱900.00 a month");
  });
});

describe("months in words", () => {
  it("runs, pairs and one", () => {
    expect(monthsWords([12], 2026)).toBe("December 2026");
    expect(monthsWords([12, 11], 2026)).toBe("November and December 2026");
    expect(monthsWords([10, 11, 12], 2026)).toBe("October to December 2026");
    expect(monthsWords([8, 10, 12], 2026)).toBe("August, October and December 2026");
  });
});
