/** Viewing, reviewing, deleting, moving and requesting, as said in the chat. Invented data. */
import { describe, expect, it } from "vitest";
import { readMergeAsk, readPointer, asksToSendFile } from "./chatPointers";
import { planEdit, readEditAsk } from "./chatChanges";
import { copiesFor, readCopyAsk } from "./copyEntry";
import { windowOf } from "./charts";
import { readEntry } from "./readEntry";
import { asksForGoals, goalsWords } from "./accounts";
import { describedAs } from "./learning";
import { asksAboutLimit } from "./limitAsk";
import { readReviewRowAsk } from "./reviewAsk";
import { asksForWrongRows } from "./integrity";
import { auditAnswer, forgotAnswer, readCheckAsk, twiceAnswer } from "./ledgerChecks";
import { findRows, newestRows } from "./recall";
import { asksAboutDeleted } from "./deletedAsk";
import { unchangedWords } from "./budgetAsk";
import type { ReferenceLists, Transaction } from "./types";

const lists: ReferenceLists = {
  wallets: ["Cash", "Wallet B"],
  savings: ["Rainy Day"],
  bills: ["Water"],
  subscriptions: ["Netflix"],
  revenueCategories: ["Salary"],
  spendingTypes: [{ name: "Food" }, { name: "Transport" }, { name: "Fun" }] as unknown as ReferenceLists["spendingTypes"],
};
const asOf = "2026-08-29";
const row = (recordNumber: number, over: Partial<Transaction>): Transaction => {
  const amount = over.amount ?? 10000;
  return { id: `t${recordNumber}`, recordNumber, date: "2026-08-20", type: "Spending", fromWallet: "Cash", toWallet: "", category: "Spending", item: "Food", description: "", amount, fee: 0, total: amount, notes: "", status: "Paid", ...over };
};
const money = row(1, { date: "2026-07-01", type: "Revenue", fromWallet: "", toWallet: "Cash", item: "Salary", category: "Revenue", amount: 5000000 });
const other = row(2, { date: "2026-07-01", type: "Revenue", fromWallet: "", toWallet: "Wallet B", item: "Salary", category: "Revenue", amount: 5000000 });
const rows = [money, other, row(3, { item: "Food", description: "rice", date: "2026-08-10" }), row(4, { item: "Transport", description: "bus", date: "2026-08-24" }), row(5, { item: "Fun", description: "film", fromWallet: "Wallet B", date: "2026-08-25" })];
const edit = (said: string) => {
  const ask = readEditAsk(said, lists, asOf);
  return ask ? planEdit(ask, rows, lists, [], asOf) : null;
};

describe("the newest entries, as many as said", () => {
  const newest = (said: string): number[] => (newestRows(said, said, rows, asOf) ?? []).map((c) => c.row.recordNumber);
  it("takes the count", () => expect(newest("delete the last 3 entries")).toEqual([5, 4, 3]));
  it("takes the kind", () => expect(newest("delete the last food entry")).toEqual([3]));
  it("takes the newest when nothing is named", () => expect(newest("delete my last entry")).toEqual([5]));
  it("is not a period", () => expect(newestRows("delete all food entries last month", "food last month", rows, asOf)).toBeNull());
  it("reads a weekday and a named day", () => {
    expect(findRows("transport last monday", rows, asOf).map((c) => c.row.recordNumber)).toEqual([4]);
    expect(findRows("food on aug 10", rows, asOf).map((c) => c.row.recordNumber)).toEqual([3]);
  });
});

describe("changes to saved entries", () => {
  it("changes the last two, not one", () => expect(edit("change the last two entries to Transport")?.refused.length).toBe(1));
  it("changes both when both can change", () => expect(edit("change the last two entries to Food")?.rows.map((r) => r.after.item)).toEqual(["Food", "Food"]));
  it("makes spending a transfer, from the wallet it was paid from", () => {
    const after = edit("make #0004 a transfer to Rainy Day")?.rows[0]?.after;
    expect(after).toMatchObject({ type: "Transfer", fromWallet: "Cash", toWallet: "Rainy Day", item: "", category: "", description: "bus" });
  });
  it("renames an entry's words, never makes a new one", () => {
    expect(edit("rename the description of #0003 to snacks")?.rows[0]?.after).toMatchObject({ recordNumber: 3, description: "snacks", item: "Food" });
    expect(edit("rename #0003 to snacks")?.rows[0]?.after.description).toBe("snacks");
    expect(readEditAsk("rename Food to Meals", lists, asOf)).toBeNull();
  });
  it("changes a whole month of a kind, and nothing outside it", () => {
    const july = [...rows, row(8, { item: "Transport", date: "2026-07-10" }), row(9, { item: "Transport", date: "2026-07-20" })];
    const plan = planEdit(readEditAsk("move all july transport to Fun", lists, asOf)!, july, lists, [], asOf);
    expect(plan.rows.map((r) => r.before.recordNumber)).toEqual([9, 8]);
  });
  it("moves every entry of a kind on one wallet to another", () => expect(edit("change all Cash food to Wallet B")?.rows.map((r) => [r.before.recordNumber, r.after.fromWallet])).toEqual([[3, "Wallet B"]]));
  it("dates a bill's entry from the day said, when it has gone", () => {
    expect(readEditAsk("please move the water bill to aug 5", lists, asOf)?.change).toEqual({ date: "2026-08-05" });
    expect(readEditAsk("move the water bill to dec 5", lists, asOf)?.change.date).toBeUndefined();
  });
  it("changes every entry named by number, not only the first", () => expect(edit("move #0003, #0004 to Fun")?.rows.map((r) => r.before.recordNumber)).toEqual([3, 4]));
  it("keeps an account's name whole when it holds the word wallet", () => expect(readEditAsk("change all Wallet B food to Cash", lists, asOf)?.target).toBe("Wallet B food"));
  it("takes all of an account as what it holds", () => {
    const made = readEntry("move everything from Cash to Wallet B", rows, lists, asOf);
    expect(made.draft).toMatchObject({ flow: "Transfer", fromWallet: "Cash", toWallet: "Wallet B", amount: 4980000 });
    expect(made.because.join(" ")).toMatch(/by your entries/);
  });
  it("never reads the money in an account as every entry on it", () => expect(readEditAsk("move everything from Cash to Wallet B", lists, asOf)).toBeNull());
  it("says the last one is on that wallet already, rather than changing an older one", () => {
    const plan = edit("the last one should be from Wallet B not cash");
    expect(plan?.rows).toEqual([]);
    expect(plan?.refused[0]).toMatchObject({ row: { recordNumber: 5 }, reason: "It is on Wallet B already, not Cash." });
  });
});

describe("an entry made again", () => {
  it.each([["same as #0004 but today"], ["duplicate #4"], ["add another one like #4"], ["add #0004 again"], ["repeat entry 4"]])("%s", (said) => {
    const ask = readCopyAsk(said, asOf);
    const made = ask && copiesFor(ask, rows).drafts[0]?.draft;
    expect(made).toMatchObject({ date: asOf, item: "Transport", amount: 10000, fromWallet: "Cash" });
    expect(made && "id" in made).toBe(false);
  });
  it("takes another day or amount", () => expect(readCopyAsk("same as #0004 but 250 yesterday", asOf)).toMatchObject({ date: "2026-08-28", amount: 25000 }));
  it("copies a day", () => expect(copiesFor(readCopyAsk("same as last monday", asOf)!, rows).drafts.map((d) => d.from.recordNumber)).toEqual([4]));
  it("says when there is nothing to copy", () => expect(copiesFor(readCopyAsk("same as yesterday", asOf)!, rows).refused).toMatch(/Nothing is recorded/));
  it.each(["same as 45", "is it the same as #0004?", "same as #0004 but from Wallet B"])("leaves alone: %s", (said) => expect(readCopyAsk(said, asOf)).toBeNull());
});

describe("the ledger looked over", () => {
  it.each([
    ["any duplicates?", "twice"],
    ["did I enter the same thing twice", "twice"],
    ["remove the duplicate", "twice"],
    ["what did I forget to log", "forgot"],
    ["double check the last entry", "last"],
    ["audit my august", "audit"],
    ["review my entries today", "audit"],
  ])("%s", (said, kind) => expect(readCheckAsk(said, asOf)?.kind).toBe(kind));
  it.each(["I forgot to log my lunch 150 cash", "review my spending this month", "check my budget this month", "#0045 is a duplicate", "duplicate this budget to next month"])("leaves alone: %s", (said) => expect(readCheckAsk(said, asOf)).toBeNull());

  it("finds a pair and offers the later one", () => {
    const pair = [...rows, row(6, { item: "Food", description: "rice", date: "2026-08-10" })];
    const found = twiceAnswer(pair, asOf);
    expect(found.words).toMatch(/#0003 and #0006/);
    expect(found.later.map((t) => t.recordNumber)).toEqual([6]);
    expect(twiceAnswer(rows, asOf).later).toEqual([]);
  });
  it("names a bill not recorded", () => {
    const words = forgotAnswer([...rows, row(7, { item: "Water", category: "Bills", date: "2026-07-05", amount: 20000 })], lists, asOf);
    expect(words).toMatch(/Water/);
  });
  it("sums a month up", () => {
    const { words, flagged } = auditAnswer({ from: "2026-08-01", to: "2026-08-31", when: "August 2026" }, rows, lists, asOf);
    expect(words).toMatch(/August 2026: 3 entries, nothing wrong found/);
    expect(flagged).toEqual([]);
  });
  it("asks about one entry, or keeps it", () => {
    expect(readReviewRowAsk("is #0045 right?")).toEqual({ recordNumber: 45, keep: false });
    expect(readReviewRowAsk("#0045 is right")).toEqual({ recordNumber: 45, keep: true });
  });
  it.each(["is there something wrong with my records", "are there entries with the wrong category"])("is the checks' list: %s", (said) => expect(asksForWrongRows(said)).toBe(true));
});

describe("what is pointed at rather than done", () => {
  const say = (t: string) => readPointer(t, { kinds: ["Food", "Fun", "Water", "Netflix"], recurring: ["Water", "Netflix"], binned: 2 });
  it.each([
    ["lock my budget", /locks on its own/, "budget"],
    ["clear my bin", /holds 2 entries/, "bin"],
    ["notify me when cash is low", /low balance warning/, "settings"],
    ["move Fun to subscriptions", /everyday spending/, "settings"],
    ["move Netflix to bills", /Press Move beside Netflix/, "settings"],
  ])("%s", (said, words, screen) => {
    const p = say(said);
    expect(p?.words).toMatch(words);
    expect(p?.go?.screen).toBe(screen);
  });
  it("says how to split one", () => expect(say("split #0045 into two")?.words).toMatch(/change #0045 to 100/));
  it.each(["move 500 to Cash", "set my budget to 9000", "move #0045 to Fun", "tell me when water is due"])("leaves alone: %s", (said) => expect(say(said)).toBeNull());
  it("reads a merge of two kinds only", () => {
    expect(readMergeAsk("merge Fun into Food", ["Food", "Fun"])).toEqual({ from: "Fun", to: "Food" });
    expect(readMergeAsk("merge Fun into Meals", ["Food", "Fun"])).toBeNull();
  });
  it("knows a file asked for by mail", () => {
    expect(asksToSendFile("email me my statement")).toBe(true);
    expect(asksToSendFile("give me my statement")).toBe(false);
  });
});

describe("periods and answers", () => {
  it("reads the weekend", () => {
    expect(windowOf("what I spent last weekend", asOf)).toMatchObject({ from: "2026-08-22", to: "2026-08-23" });
    expect(windowOf("spending this weekend", asOf)).toMatchObject({ from: "2026-08-29", to: "2026-08-30" });
    expect(windowOf("spending last weekend", "2026-08-31")).toMatchObject({ from: "2026-08-29", to: "2026-08-30" });
  });
  it("knows a limit or a goal asked for by name", () => {
    expect(asksAboutLimit("show my limits")).toBe(true);
    expect(asksAboutLimit("set a limit of 1000 on Fun")).toBe(false);
    expect(asksForGoals("show my goals")).toBe(true);
    expect(asksForGoals("add a goal to save 5000")).toBe(false);
    expect(goalsWords([], rows, asOf, String)).toMatch(/no savings goals/);
  });
  it("describes an entry by what it was, not how it was told", () => {
    expect(describedAs("mark home internet as paid 999 wallet b", lists)).not.toMatch(/\bas\b|mark/);
    expect(describedAs("idagdag mo pagkain 85 cash", lists)).toBe("pagkain");
  });
  it.each([["restore everything", true], ["bring them all back", true], ["put everything back", true], ["restore #0045", false], ["restore the food entry", false], ["delete everything", false]])("lists the bin for: %s", (said, want) => expect(asksAboutDeleted(said)).toBe(want));
  it("opens the bin when asked to view it", () => expect(asksAboutDeleted("view my bin")).toBe(true));
  it("says why a budget change changes nothing", () => {
    const at = { year: 2026, month: 9, scope: "month" as const };
    expect(unchangedWords({ kind: "copy", ...at }, {})).toMatch(/August 2026 has no budget to copy/);
    expect(unchangedWords({ kind: "limit", name: "Food", value: 0, ...at }, {})).toMatch(/no limit in September 2026/);
  });
});
