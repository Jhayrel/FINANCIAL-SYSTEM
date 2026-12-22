/**
 * What the form for an allocation says before it is saved. Invented rows only.
 *
 * The point of it: the words in the form, the chat's card, and what the save
 * does are the same thing worked out once.
 */
import { describe, expect, it } from "vitest";

import { applyAllocationChange } from "./allocationApply";
import { allocationDraft, type DraftContext } from "./allocationDraft";
import { kindLine } from "./budgetView";
import { monthAllocations, type AllocationInput, type AllocationLine } from "./monthAllocation";
import type { ReferenceLists, Transaction } from "./types";

const reference = {
  spendingTypes: [{ name: "Pets", remark: "" }, { name: "Gas", remark: "" }, { name: "Food", remark: "" }],
  bills: ["Water"],
  subscriptions: ["Netflix"],
  wallets: ["Cash", "Maya"],
  savings: [],
} as unknown as ReferenceLists;

let n = 0;
const spent = (item: string, date: string, amount: number, over: Partial<Transaction> = {}): Transaction =>
  ({ id: `t${(n += 1)}`, recordNumber: n, date, type: "Spending", fromWallet: "Cash", toWallet: "", category: "Spending", item, description: item.toLowerCase(), amount, fee: 0, total: amount, notes: "", status: "Paid", ...over }) as Transaction;

const rows = [spent("Pets", "2026-08-04", 30000), spent("Pets", "2026-08-11", 12000), spent("Food", "2026-08-12", 9000), spent("Pets", "2026-07-08", 50000)];
const ctx = (over: Partial<DraftContext> = {}): DraftContext => ({ lines: [], reference, transactions: rows, asOf: "2026-08-15", safe: 500000, ...over });
const add = (input: AllocationInput, month = "2026-08") => ({ kind: "add", month, input }) as const;

describe("what the form for an allocation says", () => {
  it("counts what is spent of the kind already, and what is left of it", () => {
    const draft = allocationDraft(add({ kind: "Pets", amount: 100000 }), "2026-08", ctx());
    expect(draft).toEqual({ why: null, over: false, says: "₱420.00 of it is spent already, ₱580.00 left. It sets aside ₱580.00 more now, so safe to spend goes from ₱5,000.00 to ₱4,420.00." });
  });

  it("says so when more is spent already than it sets aside", () => {
    const draft = allocationDraft(add({ kind: "Pets", amount: 30000 }), "2026-08", ctx());
    expect(draft.over).toBe(true);
    expect(draft.says).toBe("₱420.00 is spent on it already, ₱120.00 more than this. Safe to spend this month is unchanged.");
  });

  it("only the entries its words pick, when it has words", () => {
    const draft = allocationDraft(add({ kind: "Pets", words: "vet", amount: 100000 }), "2026-08", ctx({ transactions: [...rows, spent("Pets", "2026-08-13", 20000, { description: "vet" })] }));
    expect(draft.says).toMatch(/^₱200\.00 of it is spent already, ₱800\.00 left\./);
  });

  it("a month still to come holds from its first day, and says nothing about today", () => {
    expect(allocationDraft(add({ kind: "Pets", amount: 100000 }, "2026-09"), "2026-09", ctx()).says).toBe("It holds from the 1st of September 2026.");
  });

  it("more than is free is said, and still allowed", () => {
    const draft = allocationDraft(add({ kind: "Food", amount: 100000 }), "2026-08", ctx({ safe: 40000 }));
    expect(draft.why).toBeNull();
    expect(draft.says).toMatch(/₱510\.00 below zero: more than is free this month\. It is still your call\.$/);
  });

  it("gives the save's own reason for what it refuses", () => {
    for (const input of [{ kind: "", amount: 100 }, { kind: "Water", amount: 50000 }, { kind: "Pets", amount: null }, { kind: "Pets", amount: 0 }, { kind: "Pets", per: "day" as const, each: 5000, amount: null, days: [] }]) {
      const change = add(input as AllocationInput);
      const saved = applyAllocationChange([], change, { reference, transactions: rows, asOf: "2026-08-15", newId: () => "x" });
      expect(saved.ok, JSON.stringify(input)).toBe(false);
      expect(allocationDraft(change, "2026-08", ctx()).why, JSON.stringify(input)).toBe(saved.ok ? "" : saved.why);
    }
  });

  it("agrees to the centavo with the line Budget shows once it is saved", () => {
    const change = add({ kind: "Pets", amount: 77700 });
    const draft = allocationDraft(change, "2026-08", ctx());
    const saved = applyAllocationChange([], change, { reference, transactions: rows, asOf: "2026-08-15", newId: () => "x" });
    if (!saved.ok) throw new Error(saved.why);
    const line = monthAllocations(saved.lines, rows, "2026-08", "2026-08-15").lines[0]!;
    expect([line.spent, line.left]).toEqual([42000, 35700]);
    expect(draft.says).toContain("₱420.00 of it is spent already, ₱357.00 left.");
  });

  it("an edit is measured against what the line holds now, not from nothing", () => {
    const line: AllocationLine = { id: "a1", month: "2026-08", kind: "Pets", name: "", words: "", amount: 100000, createdOn: "2026-08-01" } as AllocationLine;
    const draft = allocationDraft({ kind: "edit", id: "a1", month: "2026-08", input: { kind: "Pets", amount: 150000 } }, "2026-08", ctx({ lines: [line], safe: 442000 }));
    expect(draft.says).toBe("₱420.00 of it is spent already, ₱1,080.00 left. It sets aside ₱500.00 more now, so safe to spend goes from ₱4,420.00 to ₱3,920.00.");
  });
});

describe("the kind picked, beside it", () => {
  it("gives what is spent this month and the usual, the same as the list on Budget", () => {
    const line = kindLine(rows, 2026, 8, "Pets");
    expect(line?.spent).toBe(42000);
    expect(line?.limit).toBeNull();
  });

  it("a kind with nothing on it yet is nothing, never missing", () => {
    expect(kindLine(rows, 2026, 8, "Gas")).toMatchObject({ name: "Gas", spent: 0, limit: null });
  });

  it("keeps a limit that is set", () => {
    expect(kindLine(rows, 2026, 8, "Pets", new Map([["Pets", 90000]]))?.limit).toBe(90000);
  });
});
