import { describe, expect, it } from "vitest";

import { periodOnly, readSpendAsk } from "./spendAsk";

/* 13 October 2026: "Total summary of school spending", then "All years". */
describe("a sum asked as a summary, and a period said on its own", () => {
  it("reads a summary of one item's spending as a sum", () => {
    expect(readSpendAsk("Total summary of school spending", ["School", "Food"], "2026-10-15")?.item).toBe("School");
    expect(readSpendAsk("Total summary of school spending all years", ["School"], "2026-10-15")).toMatchObject({ item: "School", name: "the whole ledger" });
  });

  it("leaves a summary of everything to the chart that splits it", () => {
    expect(readSpendAsk("Show me a summary of my spending", ["School", "Food"], "2026-10-15")).toBeNull();
  });

  it("finds the period in a follow-up that is only a period", () => {
    expect(periodOnly("All years")).toBe("all years");
    expect(periodOnly("how about 2025?")).toBe("in 2025");
    expect(periodOnly("Like since 2022")).toBe("since 2022");
    expect(periodOnly("I mean since 2022")).toBe("since 2022");
    expect(periodOnly("like the food")).toBeNull();
    expect(periodOnly("and last month")).toBe("last month");
    expect(periodOnly("All years of school")).toBeNull();
    expect(periodOnly("Framelink Media")).toBeNull();
  });
});

import { saysItWasAQuestion } from "./intent";

describe("it was a question to the AI", () => {
  it("is read as the question before, asked again", () => {
    for (const q of ["Thats a question to the ai", "it was a question to the ai", "I'm asking the AI", "that's a question"]) expect(saysItWasAQuestion(q), q).toBe(true);
    expect(saysItWasAQuestion("what is a question to the ai")).toBe(false);
  });
});

import { asksIncomeBudget, readIncomePlan } from "./incomeBudget";

describe("a budget question about recent income", () => {
  it("is the budget against what came in, not a plan to make (19 October 2026)", () => {
    const q = "With my recent income what can you propose in budget change?";
    expect(readIncomePlan(q)).toBeNull();
    expect(asksIncomeBudget(q)).toBe(true);
    expect(readIncomePlan("base my budget on my 10k income, save 20%")).toEqual({ income: 1000000, keep: { percent: 20 } });
  });
});

import { readEditAsk } from "./chatChanges";
import type { ReferenceLists } from "./types";

describe("an edit said without 'to'", () => {
  const ref = { wallets: ["Cash"], savings: [], spendingTypes: [], bills: [], subscriptions: [], revenueCategories: [] } as unknown as ReferenceLists;
  it("reads the amount (19 October 2026)", () => {
    expect(readEditAsk("Edit #3948 amount 0.27", ref, "2026-10-19")?.change.amount).toBe(27);
    expect(readEditAsk("#3948 should be 0.27", ref, "2026-10-19")?.change.amount).toBe(27);
    expect(readEditAsk("Edit the last entry with 1000 not 1050", ref, "2026-10-19")?.change.amount).toBe(100000);
    expect(readEditAsk("I paid 500 for food", ref, "2026-10-19")).toBeNull();
  });
});

import { answerMoveIn } from "./incomeBudget";

describe("what the answer proposed for this month's budget", () => {
  it("reads a raise or a cut, only for the running month (19 October 2026)", () => {
    expect(answerMoveIn("You can raise your October spending budget by **PHP 1,229.51** at most, which sets it to PHP 27,229.51.", 10)).toBe("raise");
    expect(answerMoveIn("Yes, the calculations are correct: you could raise the October spending budget by up to PHP 1,229.51.", 10)).toBe("raise");
    expect(answerMoveIn("The budget promises more than your money: lower it to PHP 25,907.51.", 10)).toBe("fit");
    expect(answerMoveIn("I recommend a budget of PHP 15,172.00 for November 2026.", 10)).toBeNull();
    expect(answerMoveIn("You can raise your November budget by PHP 500.", 10)).toBeNull();
  });
});

import { tracksIn } from "./budgetAsk";

describe("the budget an answer proposes", () => {
  it("is the one it tells you to set, never what was already spent (19 October 2026)", () => {
    const answer =
      "I recommend a budget of **PHP 27,229.51** for October 2026 spending. This figure is the most your current money can support, worked out by adding your **PHP 1,752.46** safe to spend to the **PHP 25,477.05** you have already spent this month. Type set October spending to 27229.51 and bills to 1700 to apply it.";
    expect(tracksIn(answer.replace(/\*\*/g, ""))).toEqual({ spending: 2722951, billsSubs: 170000 });
    expect(tracksIn("Your PHP 1,752.46 safe to spend to the PHP 25,477.05 you have already spent.").spending).toBeUndefined();
    expect(tracksIn("Spending: PHP 12,478.00, Bills and subscriptions: PHP 1,522.00")).toEqual({ spending: 1247800, billsSubs: 152200 });
  });
});

import { readBudgetAsk, spanIn } from "./budgetAsk";

describe("budget sentences from the 19 October audit", () => {
  const ref = { wallets: ["Cash"], savings: [], spendingTypes: [], bills: [], subscriptions: [], revenueCategories: [] } as unknown as ReferenceLists;
  it("reads each figure beside its own line, either way round", () => {
    expect(tracksIn("set november budget 12k spending and 2k bills")).toEqual({ spending: 1200000, billsSubs: 200000 });
    expect(tracksIn("split my november budget 12000 spending 2000 bills")).toEqual({ spending: 1200000, billsSubs: 200000 });
    expect(tracksIn("spending 9000 bills 1500")).toEqual({ spending: 900000, billsSubs: 150000 });
  });
  it("keeps a total said beside one line, and two months side by side", () => {
    expect(readBudgetAsk("budget 14000 for november, 1500 for bills", ref, "2026-10-19")).toMatchObject({ month: 11, total: 1400000, billsSubs: 150000 });
    expect(spanIn("make november and december budget 14000 each", "2026-10-19")).toMatchObject({ month: 11, toMonth: 12 });
    expect(spanIn("september and december", "2026-10-19")?.toMonth).toBeUndefined();
  });
});

import { readDebtSentence } from "./debtSentence";
import { readSettleAsk } from "./settleLine";
import type { Debt } from "./debt";

describe("debt sentences read by who acts (19 October 2026 audit)", () => {
  const effect = (t: string) => readDebtSentence(t, () => 50000, () => 50000).effect;
  it("knows paying back, being lent to and lending", () => {
    expect(effect("I gave back the 500 I borrowed from Ana")).toBe("repay");
    expect(effect("I returned the money I borrowed from Ana, 500 cash")).toBe("repay");
    expect(effect("I owe Ana 500, she lent it to me in cash")).toBe("draw");
    expect(effect("Ana borrowed 500 from me cash")).toBe("lend");
    expect(effect("Ana paid me back 200 cash")).toBe("collect");
  });
  it("never reads a payment as clearing a lender's line", () => {
    const credit = { id: "c", name: "Card Credit", counterparty: "Card", kind: "payable", form: "credit-line", archived: false } as unknown as Debt;
    expect(readSettleAsk("paid 4302.06 from card to clear my card credit", [credit], undefined, ["Card"])).toBeNull();
    expect(readSettleAsk("clear card credit", [credit], undefined, ["Card"])).toBeNull();
  });
});

import { readFollowUp, type JustShown } from "./followUps";
import { LISTS, ROWS, TODAY } from "./smallLedger.testkit";

/* 23 December 2026 sweep: the list just shown, taken further by a few words. */
describe("a list just shown, taken further", () => {
  const july = ROWS.filter((t) => t.date.startsWith("2026-07") && t.type === "Spending").reverse();
  const shown = (over: Partial<JustShown> = {}): JustShown => ({
    rows: july,
    whole: july,
    ledger: ROWS,
    fresh: true,
    card: null,
    chart: null,
    drawn: false,
    listAsked: "show my july spending",
    asked: "show my july spending",
    names: [...LISTS.spendingTypes.map((k) => k.name), ...LISTS.bills],
    reference: LISTS,
    asOf: TODAY,
    ...over,
  });
  /** The record numbers in an answer, in its own order. */
  const numbers = (words: string): number[] => [...words.matchAll(/^- #(\d{4})/gm)].map((m) => Number(m[1]));
  const say = (said: string, over: Partial<JustShown> = {}): string => {
    const got = readFollowUp(said, shown(over));
    expect(got, said).not.toBeNull();
    return "say" in got! ? got!.say : `=> ${got!.text}`;
  };

  it("after a chart of one kind, another is added to it or set beside it, for the same window", () => {
    const names = ["Food", "Transport", "Pets", "Internet"];
    const chart = { rows: [], whole: [], chart: "Food by month, 2026", names };
    expect(readFollowUp("add transport", shown(chart))).toEqual({ text: "chart my Food and Transport in 2026" });
    expect(readFollowUp("include pets too", shown(chart))).toEqual({ text: "chart my Food and Pets in 2026" });
    expect(readFollowUp("ok add transport and pets to the chart", shown(chart))).toEqual({ text: "chart my Food, Transport and Pets in 2026" });
    expect(readFollowUp("compare it with transport", shown(chart))).toEqual({ text: "compare my Food with Transport in 2026" });
    expect(readFollowUp("add pets", shown({ ...chart, chart: "Food and Transport by item, July 2026" }))).toEqual({ text: "chart my Food, Transport and Pets in July 2026" });
    expect(readFollowUp("add food", shown(chart))).toEqual({ say: "Food is in that chart already." });
  });

  it("an amount makes it an entry, and a chart of everything has nothing to add to", () => {
    const names = ["Food", "Transport", "Pets", "Internet"];
    expect(readFollowUp("add transport 50 cash", shown({ rows: [], whole: [], chart: "Food by month, 2026", names }))).toBeNull();
    expect(readFollowUp("add transport", shown({ rows: [], whole: [], chart: "Spending by category, July 2026", names }))).toBeNull();
    expect(readFollowUp("add transport", shown({ rows: [], whole: [], chart: null, names }))).toBeNull();
  });

  it("narrowed: by amount, by kind, by account, or by leaving some out", () => {
    // The list's own words can take the change, so the question is asked in full.
    expect(readFollowUp("only the ones over 250", shown())).toEqual({ text: "show my july spending over 250" });
    // They cannot when they already pick some: the rows on screen are what is kept. 300.00, 411.00 and 999.00.
    expect(numbers(say("only the ones over 250", { listAsked: "my last 5 july entries please" }))).toEqual([10, 9, 8]);
    expect(numbers(say("without food"))).toEqual([9, 8, 6]);
    expect(say("which are from Wallet B?")).toMatch(/#0008|Wallet B/i);
    // Its name alone is that account's entries, as "from Wallet B" is.
    expect(numbers(say("only wallet b", { listAsked: "my last 5 july entries please" }))).toEqual([8]);
    expect(say("only wallet b", { listAsked: "my last 5 july entries please", rows: july.slice(0, 2), whole: july.slice(0, 2) })).toContain("is through Wallet B");
  });

  it("nothing left is said, never an empty list", () => {
    expect(say("only the ones over 5000")).toBe("None of the 5 listed is over PHP 5,000.00.");
  });

  it("sorted the way it was asked", () => {
    expect(numbers(say("sort by amount"))).toEqual([8, 10, 9, 7, 6]);
    expect(numbers(say("oldest first"))).toEqual([6, 7, 8, 9, 10]);
    // 150.00 twice: the newer of the two first.
    expect(numbers(say("cheapest first"))).toEqual([7, 6, 9, 10, 8]);
  });

  it("one of them, by its place", () => {
    expect(readFollowUp("the second one", shown())).toEqual({ text: "show #0009" });
    expect(say("the fourth one", { rows: july.slice(0, 2), whole: july.slice(0, 2) })).toContain("has only 2 entries, so there is no such one on it");
  });

  it("a new entry or a question of its own is not about the list", () => {
    for (const s of ["lunch 120 cash", "how much did I earn in july", "what are my plans", "thanks"]) expect(readFollowUp(s, shown()), s).toBeNull();
  });

  it("an entry only named beside a total is not what 'make it' means", () => {
    const one = july.slice(0, 1);
    const got = say("make it 2500", { rows: one, whole: one, passing: true, told: true });
    expect(got).toContain("Make what ₱2,500.00?");
    expect(got).toContain('"change #0010');
  });
});

/* The owner, 21 December 2026: "when delete works, but when I ask it to show not working". */
describe("asked to see what a card would change", () => {
  const under = (said: string, records: readonly number[], kind: "bin" | "edit" | "change" = "bin") =>
    readFollowUp(said, { rows: [], whole: [], ledger: ROWS, fresh: false, card: { kind, records }, chart: null, drawn: false, listAsked: "", asked: "delete my last food entry", names: ["Food"], reference: LISTS, asOf: TODAY });

  it("shows the entry, or each of them", () => {
    for (const s of ["show it", "Show me that first", "let me see it", "can I see it?", "ok show it please", "view the entry".replace("the entry", "that entry")]) expect([s, under(s, [45])]).toEqual([s, { text: "show #0045" }]);
    expect(under("show them", [45, 46, 47])).toEqual({ text: "show #0045, #0046 and #0047" });
    expect(under("show it", [45], "change")).toEqual({ text: "show #0045" });
  });

  it("leaves a question of its own alone", () => {
    for (const s of ["show my food this month", "show the chart", "let me see the budget", "check my balance"]) expect([s, under(s, [45])]).toEqual([s, null]);
  });
});

describe("the last of what was just asked about (23 December 2026)", () => {
  const after = (asked: string, said = "when was the last one?") =>
    readFollowUp(said, { rows: [], whole: [], ledger: ROWS, fresh: false, card: null, chart: null, drawn: false, listAsked: "", asked, names: ["Food", "Transport"], reference: LISTS, asOf: TODAY });

  it("takes the one kind named before it", () => {
    expect(after("show my food this month")).toEqual({ text: "when was the last food" });
    expect(after("how much did I spend on transport", "ok when was the latest?")).toEqual({ text: "when was the last transport" });
  });

  it("two kinds, or none, are not guessed between", () => {
    expect(after("compare food with transport")).toBeNull();
    expect(after("how am I doing")).toBeNull();
  });
});
