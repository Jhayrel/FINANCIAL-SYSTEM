/** "Show me some over spending entry in database" and how answers are drawn, on invented data (28 December 2026). */
import { describe, expect, it } from "vitest";

import { pointsOf } from "./answerPoints";
import { attentionCount, pressingWords } from "./attention";
import { withWholeEntries } from "./answerWhole";
import { entryNamed, saidOfEntry } from "./entryRefs";
import { overEntriesWords, readOverEntries, workOverEntries } from "./overEntries";
import { addQuestion, binQuestion, discardQuestion } from "./pressQuestions";
import { readableDates, readRich } from "./richText";
import type { Budgets, IsoDate, Transaction } from "./types";
import { emptyDraft } from "./entry";

const asOf = "2026-12-28" as IsoDate;
const row = (n: number, date: string, item: string, pesos: number, more: Partial<Transaction> = {}): Transaction =>
  ({ id: `o${n}`, recordNumber: n, date: date as IsoDate, type: "Spending", fromWallet: "Cash", toWallet: "", category: "Spending", item, description: "", amount: pesos * 100, fee: 0, total: pesos * 100, notes: "", status: "Paid", ...more }) as unknown as Transaction;
const budgets = { "2026": { spending: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 100_000], billsSubs: Array(12).fill(0) } } as unknown as Budgets;
const ROWS = [
  row(1, "2026-09-03", "Food", 300), row(2, "2026-10-03", "Food", 400), row(3, "2026-11-03", "Food", 500),
  row(4, "2026-12-02", "Food", 600), row(5, "2026-12-05", "Water", 900, { category: "Bills" as Transaction["category"] }),
  row(6, "2026-12-10", "Camping", 700), row(7, "2026-12-12", "Food", 150), row(8, "2026-12-20", "Drinks", 250),
];
const ask = { year: 2026, month: 12 };

describe("the entries that are over the budget", () => {
  it.each(["Show me some over spending entry in database", "which entries put me over budget", "what purchases made me go over this month", "list the transactions over my budget in December"])("is asked: %s", (q) =>
    expect(readOverEntries(q, asOf, ["Food"])).toEqual(ask),
  );
  it("takes the month said", () => {
    expect(readOverEntries("overspending entries last month", asOf)).toEqual({ year: 2026, month: 11 });
    expect(readOverEntries("entries that went over in October", asOf)).toEqual({ year: 2026, month: 10 });
  });
  it.each(["am I over budget", "how often do I overspend", "which months did my entries go over", "entries over 500", "food entries over my budget", "add an entry for over budget", "show my entries", "delete the overspending entries"])("is something else: %s", (q) =>
    expect(readOverEntries(q, asOf, ["Food"])).toBeNull(),
  );

  it("finds the entry the budget ran out on, and what came after, bills aside", () => {
    const w = workOverEntries(ask, ROWS, budgets);
    expect([w.budget, w.spent, w.over]).toEqual([100_000, 170_000, 70_000]);
    expect(w.ranOut).toMatchObject({ row: { recordNumber: 6 }, past: 30_000 });
    expect(w.past.map((t) => t.row.recordNumber)).toEqual([6, 8, 7]);
    const words = overEntriesWords(ask, w);
    expect(words).toContain("**December 2026 is ₱700.00 over: ₱1,700.00 spent of the ₱1,000.00 spending budget, bills aside.** It ran out on December 10, 2026, on #0006: ₱300.00 of it was past the budget, and so is everything after it.");
    expect(words).toContain("- #0006 · Dec 10, 2026 · Camping · PHP 700.00 · Camping is ₱700.00 above its usual month");
    expect(words).toContain("Camping at its usual month. It took ₱700.00 more than that, enough to stay inside the budget by itself.");
  });
  it("lists a trip spread over its days once, and a borrowing by its charge", () => {
    const trip = row(9, "2026-12-14", "Camping", 900);
    const loan = row(10, "2026-12-15", "Pay Later", 3000, { type: "Debt" as Transaction["type"], fromWallet: "", toWallet: "Cash", debtEffect: "draw" } as Partial<Transaction>);
    const days = [14, 15, 16].map((d, i) => ({ ...trip, id: `o9@${i}`, date: `2026-12-${d}` as IsoDate, amount: 30_000, total: 30_000, coveredBy: "o9" }) as unknown as Transaction);
    const w = workOverEntries(ask, [...ROWS, ...days], budgets, [...ROWS, trip, loan]);
    expect(w.past.map((t) => [t.row.recordNumber, t.cost])).toEqual([[9, 90_000], [6, 70_000], [8, 25_000], [7, 15_000]]);
    expect(overEntriesWords(ask, w).match(/#0009/g)).toHaveLength(1);
    expect(overEntriesWords(ask, { ...w, past: [{ row: loan, cost: 12_000 }] })).toContain("PHP 3,000.00 · ₱120.00 of it is a charge, which counts as spending");
  });
  it("says so when nothing is over, or there is no budget", () => {
    const more = { "2026": { ...budgets["2026"], spending: Array(12).fill(500_000) } } as unknown as Budgets;
    expect(overEntriesWords(ask, workOverEntries(ask, ROWS, more))).toContain("**No entry is over in December 2026.** ₱1,700.00 is spent of the ₱5,000.00 budget, bills aside: ₱3,300.00 is left.");
    expect(overEntriesWords(ask, workOverEntries(ask, ROWS, {} as Budgets))).toContain("has no spending budget");
    expect(overEntriesWords({ year: 2026, month: 8 }, workOverEntries({ year: 2026, month: 8 }, ROWS, budgets))).toContain("Nothing is spent in August 2026 yet");
  });
  it("puts the whole list back when the answer named one of them", () => {
    const own = overEntriesWords(ask, workOverEntries(ask, ROWS, budgets));
    const said = withWholeEntries("Here is an entry contributing to your overspending this month:\n\n- #0008: ₱250.00 for Drinks from Cash on 2026-12-20.\n\nKeep an eye on it.", own);
    expect(said.split("\n").filter((l) => /^- #/.test(l))).toHaveLength(3);
    expect(said).toMatch(/^\*\*December 2026 is ₱700\.00 over/);
    expect(withWholeEntries("You are ₱700.00 over. Here is an entry:\n\n- #0008: ₱250.00 for Drinks", own)).toMatch(/^You are ₱700\.00 over\. Here are the entries:/);
    expect(said).toMatch(/Keep an eye on it\.$/);
    expect(withWholeEntries(own, own)).toBe(own);
  });
});

describe("an entry in a list, with a reason after it", () => {
  const meal = row(45, "2026-12-26", "Food", 330, { fromWallet: "Cash", description: "lunch" });
  it("keeps only what its row does not show", () => {
    expect(saidOfEntry("#0045: ₱330.00 for Food from Cash on 2026-12-26, part of the spending that put December over budget by ₱3,000.50.", meal)).toBe("Part of the spending that put December over budget by ₱3,000.50.");
    expect(saidOfEntry("Food: ₱330.00 (#0045), the largest meal", meal)).toBe("The largest meal");
    expect(saidOfEntry("#0045 · Dec 26, 2026 · Food, lunch · ₱330.00 · Food is ₱50.00 above its usual month", meal)).toBe("Food is ₱50.00 above its usual month");
    expect(saidOfEntry("#0045: ₱330.00 for Food on December 26, 2026", meal)).toBe("");
  });
  it("leaves a sentence a sentence", () => {
    expect(saidOfEntry("You spent ₱330.00 on Food in #0045", meal)).toBeNull();
    expect(saidOfEntry("#0045 cost ₱200.00 more than usual", meal)).toBeNull();
    expect(entryNamed("#0045 and #0046 are the same")).toBeNull();
  });
});

describe("a list of points", () => {
  const items = (t: string) => readRich(t).flatMap((b) => (b.kind === "list" ? b.items : []));
  it("has its name, its figure and the rest, and a screen to open", () => {
    const got = pointsOf(items("1. **December spending** is over budget by ₱3,000.50, with ₱14,000.75 spent.\n2. **Safe to spend** is ₱0.00, as bills take the rest.\n3. **Pay Later** balance of ₱3,200.25 is due in **9 days**.\n4. **Water:** ₱150.00"), ["Pay Later"])!;
    expect(got.map((p) => [p.name, p.value, p.go?.screen ?? null])).toEqual([["December spending", 300_050, "budget"], ["Safe to spend", 0, "dashboard"], ["Pay Later", 320_025, "debt"], ["Water", 15_000, null]]);
    expect(got.map((p) => p.words)).toEqual(["Over budget by ₱3,000.50, with ₱14,000.75 spent.", "As bills take the rest.", "Balance of ₱3,200.25 is due in 9 days.", ""]);
  });
  it.each(["- Food took ₱100.00\n- **Gas** ₱50.00", "- **One** ₱1.00", "- **Do this first** by moving money\n- **Then this** ₱50.00"])("stays a list: %s", (t) => expect(pointsOf(items(t))).toBeNull());
});

describe("what needs attention, cut to a few", () => {
  it.each([["Just show 3 cruicial", 3], ["show me the 2 most important", 2], ["only the urgent ones", 3], ["just give me the top five critical issues please", 5]] as const)("%s", (q, n) => expect(attentionCount(q, false)).toBe(n));
  it("takes a bare number only right after the list", () => {
    expect([attentionCount("just 2", true), attentionCount("top 3", true), attentionCount("only show two of them", true)]).toEqual([2, 3, 2]);
    expect([attentionCount("just 2", false), attentionCount("top 3", false)]).toEqual([null, null]);
  });
  it.each(["what are the 3 most important kinds of spending", "show 3 important entries", "it is important to save", "just 300 for food", "why is that crucial"])("is something else: %s", (q) => expect(attentionCount(q, true)).toBeNull());
  it("lists them with a title each, and says when there are no more", () => {
    const all = [{ title: "Over budget this month", detail: "₱80.00 spent of ₱50.00, over by ₱30.00." }, { title: "Cash is running low", detail: "₱40.00 left." }];
    expect(pressingWords(all, 1)).toBe("**The most urgent of 2:**\n\n1. **Over budget this month.** ₱80.00 spent of ₱50.00, over by ₱30.00.");
    expect(pressingWords(all, 3)).toContain("**The 2 most urgent, and there are no more:**");
    expect(pressingWords(all, null)).toContain("**2 things need attention, most urgent first:**");
    expect(pressingWords([], 3)).toContain("Nothing needs attention");
    const points = pointsOf(readRich(pressingWords(all, 2)).flatMap((b) => (b.kind === "list" ? b.items : [])))!;
    expect(points.map((p) => [p.name, p.value, p.go?.screen])).toEqual([["Over budget this month", 3_000, "budget"], ["Cash is running low", 4_000, "dashboard"]]);
  });
});

describe("dates in an answer", () => {
  it("are read, not decoded", () => {
    expect(readableDates("due on 2027-01-06. From 2026-12-01 to 2026-12-28, in 2026-11.")).toBe("due on January 6, 2027. From December 1, 2026 to December 28, 2026, in November 2026.");
    expect(readableDates("fms-backup-2026-12-27.json and #2026-12 and 12026-12-01")).toBe("fms-backup-2026-12-27.json and #2026-12 and 12026-12-01");
  });
});

describe("what a button asks first", () => {
  const draft = { ...emptyDraft(asOf), flow: "Spending" as const, item: "Food", amount: 12_000, fromWallet: "Cash", date: asOf };
  it("names the thing", () => {
    expect(addQuestion([draft])).toMatchObject({ title: "Add ₱120.00?", confirmLabel: "Add to ledger", cancelLabel: "Not yet" });
    expect(addQuestion([draft]).body).toMatch(/Food.*₱120\.00.*from Cash/);
    expect(addQuestion([draft], { again: true }).title).toBe("Add it a second time?");
    expect(addQuestion([draft, draft, draft, draft])).toMatchObject({ title: "Add 4 entries?", body: "Food ₱120.00, Food ₱120.00, Food ₱120.00, and 1 more.", confirmLabel: "Add 4" });
    expect(discardQuestion(draft).body).toMatch(/Nothing on it is saved\.$/);
    expect(binQuestion([ROWS[0]!])).toMatchObject({ title: "Move #0001 to the bin?", tone: "danger" });
    expect(binQuestion(ROWS.slice(0, 3)).body).toBe("₱1,200.00 in all. You can restore them from the Bin.");
  });
});
