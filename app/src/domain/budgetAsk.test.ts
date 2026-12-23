import { describe, expect, it } from "vitest";

import { asksRatherThanTells, byItsVerb, everyLimitOff, spentSoFarSaid, type BudgetAsk, editedAsk, limitTalk, isBudgetForm, namesBudgetCommand, namesMoneyFigure, nothingToLower, overMonths, planBudget, tracksIn, proposedBudgetIn, proposedMonthIn, readBudgetAsk, readBudgetTotal, respell, saysMoneyMoved, severalLimits, spanIn, swappedMonthIn } from "./budgetAsk";
import type { Budgets, ReferenceLists } from "./types";

const reference: ReferenceLists = {
  wallets: ["Cash"],
  savings: [],
  bills: [],
  subscriptions: [],
  revenueCategories: [],
  spendingTypes: [{ name: "Food", remark: "" }, { name: "Travel", remark: "" }],
};
const ASOF = "2026-09-10";
const AT = "2026-09-10T08:00:00.000Z";
const twelve = (v: number) => [v, v, v, v, v, v, v, v, v, v, v, v] as unknown as Budgets[string]["spending"];
const budgets: Budgets = { "2026": { spending: twelve(700_000), billsSubs: twelve(200_000) } };

describe("reading a budget request", () => {
  // The whole month, bills inside it, as "set November to 8000" is (13 October 2026); "spending budget" is spending alone.
  it("reads a budget with no line named as the whole month", () => {
    expect(readBudgetAsk("set my budget to 8000", reference, ASOF)).toEqual({ kind: "tracks", year: 2026, month: 9, total: 800_000, scope: "month" });
    expect(readBudgetAsk("set my spending budget to 8000", reference, ASOF)).toMatchObject({ spending: 800_000 });
  });

  it("reads bills for a named month", () => {
    expect(readBudgetAsk("set bills budget for october to 2500", reference, ASOF)).toMatchObject({ month: 10, billsSubs: 250_000 });
  });

  it("reads a limit on a kind of spending, for the rest of the year", () => {
    expect(readBudgetAsk("limit food to 3000 for the rest of the year", reference, ASOF)).toEqual({
      kind: "limit",
      year: 2026,
      month: 9,
      name: "Food",
      value: 300_000,
      scope: "rest",
    });
  });

  it("reads copying last month", () => {
    expect(readBudgetAsk("same budget as last month", reference, ASOF)).toEqual({ kind: "copy", year: 2026, month: 9, scope: "month" });
  });

  it("leaves other sentences alone", () => {
    expect(readBudgetAsk("how is my budget", reference, ASOF)).toBeNull();
    expect(readBudgetAsk("I paid 500 for food", reference, ASOF)).toBeNull();
  });
});

describe("planning it with the Budget screen's rules", () => {
  it("changes the month and keeps the other track", () => {
    const ask = readBudgetAsk("set my budget to 8000", reference, ASOF)!;
    const plan = planBudget(ask, budgets, ASOF, AT);
    expect(plan.outcome.refused).toBeUndefined();
    // PHP 8,000.00 in all: the PHP 2,000.00 of bills already set stays inside it.
    expect(plan.outcome.plan.spending[8]).toBe(600_000);
    expect(plan.outcome.plan.billsSubs[8]).toBe(200_000);
    expect(plan.outcome.plan.spending[7]).toBe(700_000);
    expect(plan.changes).toHaveLength(1);
  });

  it("refuses a closed month, as the Budget screen does without a reason", () => {
    const ask = readBudgetAsk("set my budget for march to 9000", reference, ASOF)!;
    expect(planBudget(ask, budgets, ASOF, AT).outcome.refused).toContain("closed");
  });

  it("sets a limit", () => {
    const ask = readBudgetAsk("limit food to 3000", reference, ASOF)!;
    const plan = planBudget(ask, budgets, ASOF, AT);
    expect(plan.outcome.plan.categories?.["Food"]?.[8]).toBe(300_000);
  });
});

describe("an entry said just after a budget card is not a budget", () => {
  it("counts a small amount as a figure once the dates are gone", () => {
    expect(namesMoneyFigure("I recieved maya cash back in September 13 2026 the amount is 4.25")).toBe(true);
    expect(namesMoneyFigure("Should i go to gym today? 70 pesos to spend")).toBe(true);
    expect(namesMoneyFigure("make it 100k")).toBe(true);
  });

  it("does not count a date, a year or a count of months", () => {
    expect(namesMoneyFigure("how about add it to september to december")).toBe(false);
    expect(namesMoneyFigure("same budget for September 13 2026")).toBe(false);
    expect(namesMoneyFigure("for 3 months starting 13 Sept")).toBe(false);
  });

  it("knows money moving when it reads it", () => {
    expect(saysMoneyMoved("I recieved maya cash back in September 13 2026 the amount is 4.25")).toBe(true);
    expect(saysMoneyMoved("I paid another online buy in September 16 2026 maya 745.48")).toBe(true);
    expect(saysMoneyMoved("how about add it to september to december")).toBe(false);
    expect(saysMoneyMoved("make it long term")).toBe(false);
  });
});


/**
 * The owner's log, 26 September 2026: budget requests the reader missed.
 */
describe("the budget sentences from 26 September", () => {
  it("reads a doubled letter in a month as the month", () => {
    expect(spanIn("how about add it to sseptember to december", "2026-09-26")).toMatchObject({ month: 9, toMonth: 12 });
  });

  it("reads chnage as change", () => {
    expect(namesBudgetCommand("chnage the budget last month i think I changed it or something")).toBe(true);
  });

  it("fixes a month typed badly, and leaves words that only look close", () => {
    expect(respell("septmber octobre novembr decmber febuary augst")).toBe("september october november december february august");
    expect(respell("remember to adjust the number, decide separately")).toBe("remember to adjust the number, decide separately");
  });

  it("takes the month from the sentence that proposes the budget", () => {
    const answer = "I recommend a budget of **PHP 12,000.00** for October 2026. That is between August at PHP 8,814.58 and September at PHP 41,694.36.";
    expect(proposedBudgetIn(answer)).toBe(1200000);
    expect(proposedMonthIn(answer, "2026-09-26")).toMatchObject({ year: 2026, month: 10 });
  });

  it("reads next month as the next month, and nothing when no month is named", () => {
    expect(proposedMonthIn("PHP **41,694.36** is a recommended budget for next month, matching what you spent this September.", "2026-09-26")).toMatchObject({ month: 10 });
    expect(proposedMonthIn("I recommend a budget of PHP 9,000.00.", "2026-09-26")).toBeNull();
  });
});

/*
 * 28 September 2026: "Set October's bills and subscriptions budget to
 * ₱1,641 and spending budget to ₱6,359" made a card with PHP 0.00 for
 * spending, and the same two lines typed as a form became a spending entry.
 */
describe("both budget lines in one message", () => {
  const asOf = "2026-09-28";

  it.each([
    "Bills and subscriptions: 1641\nSpending: 6359\nSave to: Oct only",
    "Set October's bills and subscriptions budget to ₱1,641 and spending budget to ₱6,359, saving it for October only.",
    "set budget october 1641 for bills and 6359 for spending",
  ])("reads each line with its own figure: %s", (said) => {
    expect(readBudgetAsk(said, reference, asOf)).toEqual({ kind: "tracks", year: 2026, month: 10, spending: 635_900, billsSubs: 164_100, scope: "month" });
  });

  it("knows the form for a budget without the word", () => {
    expect(isBudgetForm("Bills and subscriptions: 1641\nSpending: 6359")).toBe(true);
    expect(isBudgetForm("paid wifi 999 bills and spent 50 on food")).toBe(false);
    expect(readBudgetAsk("paid wifi 999 bills and spent 50 on food", reference, asOf)).toBeNull();
  });

  it("changes one line and leaves the other as it is", () => {
    const ask = readBudgetAsk("change november bills budget to 1500", reference, asOf);
    expect(ask).toMatchObject({ kind: "tracks", month: 11, billsSubs: 150_000 });
    expect(ask && "spending" in ask ? ask.spending : undefined).toBeUndefined();
    expect(tracksIn("edit october budget: spending 6000, bills 1500")).toEqual({ spending: 600_000, billsSubs: 150_000 });
  });

  it("raises or lowers by a figure, from what is set", () => {
    const up = readBudgetAsk("raise october spending budget by 1000", reference, asOf);
    expect(up).toMatchObject({ spending: 100_000, by: true });
    expect(planBudget(up!, budgets, asOf, "2026-09-28T00:00:00Z").words).toContain("₱8,000.00 for spending and ₱2,000.00 for bills");
    const down = readBudgetAsk("lower the bills budget for october by 200", reference, asOf);
    expect(planBudget(down!, budgets, asOf, "2026-09-28T00:00:00Z").words).toContain("₱7,000.00 for spending and ₱1,800.00 for bills");
  });
});

describe("a question is not a command", () => {
  it.each(["should I set my budget to 9000?", "is it ok to set spending to 5000 for october?", "do you think I should raise my budget to 12000?", "dapat ba 9000 budget ko?"])("asks: %s", (said) => {
    expect(asksRatherThanTells(said)).toBe(true);
    expect(readBudgetAsk(said, reference, "2026-09-28")).toBeNull();
  });

  it.each(["can you set my october budget to 9000", "please set the budget to 9000", "set budget october 9000"])("tells: %s", (said) => {
    expect(asksRatherThanTells(said)).toBe(false);
    expect(readBudgetAsk(said, reference, "2026-09-28")).not.toBeNull();
  });
});

describe("a budget card's figures, changed before Apply", () => {
  // 3 October 2026: "make sure it's editable too".
  it("plans the same months with the figures typed, as amounts", () => {
    const ask = { kind: "tracks" as const, year: 2026, month: 10, toMonth: 12, spending: 900_000, scope: "month" as const };
    const plan = planBudget(editedAsk(ask, { spending: 600_000, billsSubs: 152_200 }), budgets, ASOF, AT);
    expect(plan.outcome.written).toEqual([10, 11, 12]);
    expect(plan.outcome.revisions.map((r) => [r.spending, r.billsSubs])).toEqual([
      [600_000, 152_200],
      [600_000, 152_200],
      [600_000, 152_200],
    ]);
  });

  it("turns a change by an amount, or a copy, into the figures typed", () => {
    const by = { kind: "tracks" as const, year: 2026, month: 10, spending: 100_000, by: true, scope: "month" as const };
    const edited = editedAsk(by, { spending: 800_000, billsSubs: 200_000 });
    expect(edited).toMatchObject({ kind: "tracks", spending: 800_000, billsSubs: 200_000 });
    expect("by" in edited && edited.by).toBeFalsy();
  });

  it("keeps a limit card a limit on the same kind, never below nothing", () => {
    const ask = { kind: "limit" as const, year: 2026, month: 10, name: "Food", value: 300_000, scope: "month" as const };
    expect(editedAsk({ kind: "copy", year: 2026, month: 10, scope: "month" }, { spending: 1, billsSubs: 2 })).toMatchObject({ kind: "tracks", spending: 1, billsSubs: 2 });
    expect(editedAsk(ask, { limit: 250_000 })).toMatchObject({ kind: "limit", name: "Food", value: 250_000 });
    expect(editedAsk(ask, { limit: -5 })).toMatchObject({ value: 0 });
  });
});

describe("may, the verb", () => {
  // 5 October 2026: an answer's "you may" put a budget change on May 2027.
  it("is never the month", () => {
    expect(proposedMonthIn("I recommend PHP 10,650.00 for spending, so you may keep PHP 500.00 aside.", "2026-10-05")).toBeNull();
    expect(proposedMonthIn("I suggest a budget of PHP 9,000.00; it may be tight.", "2026-10-05")).toBeNull();
  });

  it("is the month where a month is meant", () => {
    expect(proposedMonthIn("I recommend a budget of PHP 9,000.00 for May.", "2026-10-05")).toMatchObject({ month: 5 });
    expect(proposedMonthIn("I recommend PHP 9,000.00 from May to July.", "2026-10-05")).toMatchObject({ month: 5, toMonth: 7 });
    expect(proposedMonthIn("I recommend PHP 9,000.00 in May 2027.", "2026-10-05")).toMatchObject({ year: 2027, month: 5 });
  });
});

/*
 * 7 October 2026 limits audit: each of these did something other than what
 * was asked, from a card for the whole spending budget to no card at all.
 */
describe("a limit said in the chat", () => {
  const asOf = "2026-10-06";
  const refs = { ...reference, spendingTypes: [...reference.spendingTypes, { name: "Subscriptions", remark: "" }] };
  const read = (said: string) => readBudgetAsk(said, refs, asOf);

  it("moves the limit set by the figure, never below nothing", () => {
    expect(read("raise my food limit by 500")).toMatchObject({ kind: "limit", name: "Food", value: 50_000, by: true });
    expect(read("lower food limit by 500")).toMatchObject({ kind: "limit", name: "Food", value: -50_000, by: true });
    const set = { "2026": { spending: Array(12).fill(0), billsSubs: Array(12).fill(0), categories: { Food: [0, 0, 0, 0, 0, 0, 0, 0, 0, 300_000, 300_000, 300_000] } } } as unknown as Budgets;
    const raised = planBudget(read("raise my food limit by 500")!, set, asOf, AT);
    expect(raised.outcome.plan.categories?.["Food"]?.slice(9)).toEqual([350_000, 350_000, 350_000]);
    expect(editedAsk(read("raise my food limit by 500")!, { limit: 400_000 })).not.toHaveProperty("by");
  });

  it("reads a kind's own budget as its limit, plurals included", () => {
    expect(read("set food budget to 3000")).toMatchObject({ kind: "limit", name: "Food", value: 300_000 });
    expect(read("limit foods to 3000")).toMatchObject({ kind: "limit", name: "Food", value: 300_000 });
    expect(read("limit money send to 500")).toMatchObject({ kind: "limit", name: "Money Send", value: 50_000 });
    expect(read("set my spending budget to 9000")).toMatchObject({ kind: "tracks", spending: 900_000 });
  });

  it("never turns a limit on an unknown kind into the whole spending budget", () => {
    expect(read("limit grab to 500")).toBeNull();
    expect(limitTalk("limit grab to 500", ["Food"])).toEqual({ kind: "unknown", name: "grab" });
    expect(limitTalk("limit subscriptions to 500", ["Food"])).toEqual({ kind: "structural", name: "subscriptions" });
    expect(read("limit subscriptions to 500")).not.toMatchObject({ kind: "limit" });
  });

  it("removes when told to remove, whatever figure is said", () => {
    expect(read("remove the 3000 limit on food")).toMatchObject({ kind: "limit", name: "Food", value: 0 });
    expect(read("delete the 3k food limit")).toMatchObject({ kind: "limit", value: 0 });
  });

  it("answers a question about a limit rather than making a card", () => {
    expect(read("did I go over my 3000 food limit?")).toBeNull();
    expect(read("how much of the 3000 food limit is left")).toBeNull();
    expect(read("can you limit food to 3000?")).toMatchObject({ kind: "limit", value: 300_000 });
  });

  it("reads 2000 after 'to' as money, and a year beside a month as a year", () => {
    expect(read("limit food to 2000")).toMatchObject({ kind: "limit", value: 200_000 });
    expect(read("set a 2000 limit on food")).toMatchObject({ kind: "limit", value: 200_000 });
    expect(read("limit food to 3000 in october 2026")).toMatchObject({ kind: "limit", value: 300_000, month: 10 });
  });

  it("runs from this month to December, as the Budget screen does", () => {
    expect(read("limit food to 3000 until december")).toMatchObject({ month: 10, scope: "rest" });
    expect(read("limit food to 3000")).toMatchObject({ month: 10, scope: "rest" });
    expect(read("remove the food limit")).toMatchObject({ value: 0, scope: "rest" });
    expect(read("limit food to 3000 this month only")).toMatchObject({ scope: "month" });
  });
});

/*
 * 13 October 2026: "equal to 14000" meant the whole month, bills inside it,
 * and was made PHP 14,000.00 of spending with nothing for bills, or sent to
 * the entry editor; "add that as budget" was put on May because the answer
 * said the figure was worked from May to September.
 */
describe("a budget said as the month's total", () => {
  const ref = { wallets: ["Cash"], savings: [], bills: [], subscriptions: [], revenueCategories: [], spendingTypes: [{ name: "Food" }], stopped: [] } as never;
  it("keeps the bills inside the total and gives spending the rest", () => {
    const ask = readBudgetAsk("I want to set a budget equalling 9000 all total for next month", ref, "2026-10-13");
    expect(ask).toMatchObject({ kind: "tracks", month: 11, total: 900000 });
    const plan = planBudget({ ...ask!, billsHint: 150000 } as never, {}, "2026-10-13", "2026-10-13T00:00:00Z");
    expect(plan.words).toContain("₱9,000.00 in all, ₱7,500.00 for spending and ₱1,500.00 for bills");
    expect(readBudgetAsk("set November to 9000", ref, "2026-10-13")).toMatchObject({ month: 11, total: 900000 });
    expect(readBudgetAsk("set spending budget to 9000", ref, "2026-10-13")).toMatchObject({ spending: 900000 });
  });
  it("reads a follow-up figure as the total, and never an entry", () => {
    for (const s of ["make it 9000", "Make it equal to 9000", "Make me a card equal to that 9000", "Thats wrong, I said 9000 means make it equal to 9000"]) expect(readBudgetTotal(s)).toBe(900000);
    expect(readBudgetTotal("I paid 9000 for school")).toBeNull();
    expect(readBudgetTotal("make it 500")).toBeNull();
  });
  it("puts a proposal on the month it is for, not the months it was worked from", () => {
    expect(proposedMonthIn("I recommend a budget of PHP 9,000.00 for November 2026, adjusted from the usual month worked from your pattern over May to September 2026.", "2026-10-13")).toMatchObject({ month: 11 });
  });
});

// 13 October 2026 audit: the phrases the app and the AI tell the owner to type, each a budget card, never an entry edit.
describe("the budget phrases the app suggests", () => {
  const ref = { wallets: ["Cash"], savings: [], bills: [], subscriptions: [], revenueCategories: [], spendingTypes: [{ name: "Food" }], stopped: [] } as never;
  it("reads each one", () => {
    expect(readBudgetAsk("set October to December to 9000", ref, "2026-10-13")).toMatchObject({ month: 10, toMonth: 12, total: 900000 });
    expect(readBudgetAsk("set bills and subscriptions to 2000", ref, "2026-10-13")).toMatchObject({ billsSubs: 200000 });
    expect(readBudgetAsk("set November spending to 12000 and bills to 2000", ref, "2026-10-13")).toMatchObject({ month: 11, spending: 1200000, billsSubs: 200000 });
    expect(readBudgetAsk("set the bills of #3929 to 2000", ref, "2026-10-13")).toBeNull();
  });
});

describe("the budget already set is not a proposal (5 December 2026)", () => {
  it("does not read the budget set, a gap or a balance as a proposal", () => {
    expect(proposedBudgetIn("So far PHP 1,000.00 is spent, and you are PHP 9,000.00 within your PHP 10,000.00 budget.")).toBeNull();
    expect(
      proposedBudgetIn(
        "Your December spending budget of **PHP 12,000.00** is also **PHP 9,000.00** higher than your money can cover, as you only have **PHP 500.00** safe to spend. I recommend typing **lower my budget to my money**.",
      ),
    ).toBeNull();
  });
  it("still reads a real proposal beside the budget set", () => {
    expect(proposedBudgetIn("Your **PHP 8,000.00** budget is fine. I recommend a budget of PHP 9,500.00 for next month.")).toBe(950000);
    expect(proposedBudgetIn("PHP 7,000.00 is a sensible budget for next month.")).toBe(700000);
    expect(proposedBudgetIn("A budget of PHP 5,000.00 would work.")).toBe(500000);
  });
});

describe("throwing a budget card away for another month (3 December 2026)", () => {
  const jan = { year: 2027, month: 1 };
  it("reads the month wanted, not the card's own", () => {
    expect(swappedMonthIn("The card above is January discard that and give me December", jan, "2026-12-03")).toEqual({ year: 2026, month: 12 });
    expect(swappedMonthIn("wrong one, I want this month", jan, "2026-12-03")).toEqual({ year: 2026, month: 12 });
    expect(swappedMonthIn("scrap it, make it February", jan, "2026-12-03")).toEqual({ year: 2027, month: 2 });
  });
  it("leaves alone what is not a swap", () => {
    expect(swappedMonthIn("discard that", jan, "2026-12-03")).toBeNull();
    expect(swappedMonthIn("give me December", jan, "2026-12-03")).toBeNull();
    expect(swappedMonthIn("delete the 500 food entry in December", jan, "2026-12-03")).toBeNull();
    expect(swappedMonthIn("discard it, November or December", jan, "2026-12-03")).toBeNull();
    expect(swappedMonthIn("delete that entry in December", jan, "2026-12-03")).toBeNull();
  });
});

describe("the whole, then a line after its word (14 December 2026 chat run)", () => {
  it("reads budget to 9000 bills 1000 as the month's whole with bills inside it", () => {
    expect(readBudgetAsk("set august budget to 9000 bills 1000", reference, "2026-08-29")).toMatchObject({ month: 8, total: 900_000, billsSubs: 100_000 });
    expect(readBudgetAsk("set the budget to 10k bills 2k", reference, "2026-08-29")).toMatchObject({ total: 1_000_000, billsSubs: 200_000 });
  });

  it("keeps each figure with the label after it when both are labelled that way", () => {
    expect(readBudgetAsk("budget 12000 spending 2000 bills", reference, "2026-08-29")).toMatchObject({ spending: 1_200_000, billsSubs: 200_000 });
    expect(readBudgetAsk("budget 10k spending 2k bills", reference, "2026-08-29")).toMatchObject({ spending: 1_000_000, billsSubs: 200_000 });
  });
});

/** Budget phrases said the short way, and several in one message (23 December 2026 sweep). */
describe("budget words with no verb, and what they are over", () => {
  const lists: ReferenceLists = {
    ...reference,
    bills: ["Water"],
    subscriptions: ["Disney"],
    spendingTypes: ["Food", "Transport", "Self Care", "Pets"].map((name) => ({ name, remark: "" })),
  };
  const read = (said: string) => readBudgetAsk(said, lists, ASOF);
  const set: Budgets = { "2026": { spending: twelve(700_000), billsSubs: twelve(200_000), categories: { Food: twelve(300_000) } } };
  const said = (words: string) => {
    const ask = read(words);
    return ask ? byItsVerb(ask, words, set) : null;
  };

  it("runs to the month named, and says when that is next year", () => {
    expect(read("limit food to 3000 until november")).toMatchObject({ kind: "limit", name: "Food", month: 9, toMonth: 11, value: 300_000 });
    expect(read("limit food to 3000 until december")).toMatchObject({ month: 9, scope: "rest" });
    expect(spanIn("limit food to 3000 until march", ASOF)).toMatchObject({ month: 9, toMonth: 12, cut: 3 });
    expect(read("set my budget to 9000 until next month")).toMatchObject({ kind: "tracks", month: 9, toMonth: 10, total: 900_000 });
  });

  it.each([
    ["food budget 2000", { kind: "limit", name: "Food", value: 200_000 }],
    ["my food budget is 2000", { kind: "limit", name: "Food", value: 200_000 }],
    ["food budget: 2000", { kind: "limit", name: "Food", value: 200_000 }],
    ["food budget 2026 is 3000", { kind: "limit", name: "Food", value: 300_000 }],
    ["set a budget of 2000 for food", { kind: "limit", name: "Food", value: 200_000 }],
    ["give food a budget of 2000", { kind: "limit", name: "Food", value: 200_000 }],
    ["budget 2000 for food until november", { kind: "limit", name: "Food", value: 200_000, toMonth: 11 }],
    ["my budget is 9000", { kind: "tracks", total: 900_000 }],
    ["add 500 to my food budget", { kind: "limit", name: "Food", value: 50_000, by: true }],
    ["give food 500 more budget", { kind: "limit", name: "Food", value: 50_000, by: true }],
    ["take 200 off my food budget", { kind: "limit", name: "Food", value: -20_000, by: true }],
    ["increase spending 500", { kind: "tracks", spending: 50_000 }],
    ["lower bills 200", { kind: "tracks", billsSubs: 20_000 }],
  ])("reads %s", (words, want) => expect(read(words)).toMatchObject(want));

  it.each(["food budget 2026", "is my food budget 2000", "food budget 120 cash", "budget 500 for a new phone", "i have a budget of 500 for shoes", "my budget for the trip is 5000"])("makes no limit of: %s", (words) =>
    expect(read(words)).toBeNull(),
  );

  it("raises or lowers by the figure when neither to nor by is said, and only one of them can be meant", () => {
    expect(said("increase my budget 500")).toMatchObject({ spending: 50_000, by: true });
    expect(said("increase my budget to 9500")).toMatchObject({ total: 950_000 });
    expect(said("lower the food limit 200")).toMatchObject({ value: -20_000, by: true });
    // More than half of what is set: the new figure, as it reads.
    expect(said("lower food limit 2000")).toMatchObject({ value: 200_000 });
    expect(said("raise the food limit 4000")).toMatchObject({ value: 400_000 });
    expect(said("lower bills 200")).toMatchObject({ billsSubs: -20_000, by: true });
  });

  it("says there is nothing to lower, instead of setting a limit", () => {
    const none = (words: string) => {
      const ask = read(words);
      return ask ? nothingToLower(ask, words, set) : null;
    };
    expect(none("lower the transport limit 200")).toContain("Transport has no limit in September 2026, so there is nothing to lower");
    expect(none("lower the food limit 200")).toBeNull();
    expect(none("lower the transport limit to 2000")).toBeNull();
    expect(none("limit transport to 2000")).toBeNull();
    const ask = read("lower bills 200");
    expect(ask && nothingToLower(ask, "lower bills 200", {})).toContain("No budget for bills and subscriptions is set");
    // A limit taken off is not one lowered: that there was none is said as a removal.
    const off = read("remove the limit on food");
    expect(off && nothingToLower(off, "remove the limit on food", {})).toBeNull();
  });

  it("holds a limit for each kind named, with its own figure", () => {
    const each = (words: string) => severalLimits(words, lists, ASOF)?.map((a) => (a.kind === "limit" ? `${a.name} ${a.value / 100} ${a.month}${a.toMonth ? `-${a.toMonth}` : ""}` : a.kind)) ?? null;
    expect(each("limit food to 2000 and transport to 1000")).toEqual(["Food 2000 9", "Transport 1000 9"]);
    expect(each("food budget 2000 transport budget 1000")).toEqual(["Food 2000 9", "Transport 1000 9"]);
    expect(each("set 2000 budget for food and 1000 for transport")).toEqual(["Food 2000 9", "Transport 1000 9"]);
    expect(each("limits: food 2000, transport 1000, self care 300")).toEqual(["Food 2000 9", "Transport 1000 9", "Self Care 300 9"]);
    expect(each("food budget 2000, transport 1000 until november")).toEqual(["Food 2000 9-11", "Transport 1000 9-11"]);
    expect(each("limit food and transport to 1000")).toEqual(["Food 1000 9", "Transport 1000 9"]);
    // One kind, an entry beside it, a whole budget beside it, or no word of a limit: not this.
    for (const words of ["limit food to 2000", "limit food to 2000 and pay water 150", "food 2000 transport 1000", "set budget 9000 and limit food to 2000", "limit food to 2000 and food to 1000", "is my food limit 2000 and transport 1000?"]) expect(each(words)).toBeNull();
  });

  it("moves a card over the months it is told, and keeps its own first month for a length alone", () => {
    const ask = read("limit food to 3000");
    const until = spanIn("until november", ASOF);
    expect(ask && until && overMonths(ask, until)).toMatchObject({ kind: "limit", month: 9, toMonth: 11, value: 300_000 });
    const october = spanIn("only for october", ASOF);
    expect(ask && october && overMonths(ask, october)).toMatchObject({ month: 10, scope: "month" });
  });

  it("takes off the ones named, or every one there is", () => {
    const names = (asks: readonly BudgetAsk[] | null) => asks?.map((a) => (a.kind === "limit" ? `${a.name} ${a.value}` : a.kind)) ?? null;
    expect(names(severalLimits("remove the food and transport limits", lists, ASOF))).toEqual(["Food 0", "Transport 0"]);
    expect(names(severalLimits("remove the food limit and the transport limit", lists, ASOF))).toEqual(["Food 0", "Transport 0"]);
    expect(severalLimits("remove the food limit", lists, ASOF)).toBeNull();
    expect(severalLimits("delete the food and transport entries", lists, ASOF)).toBeNull();
    const none = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] as const;
    const limited: Budgets = { "2026": { spending: twelve(0), billsSubs: twelve(0), categories: { Food: [0, 0, 0, 0, 0, 0, 0, 0, 0, 200_000, 0, 0], Transport: [100_000, ...none.slice(1)] as unknown as typeof none } } };
    // Transport's was for January alone, so there is nothing of it left to take off.
    expect(names(everyLimitOff("remove all my limits", lists, ASOF, limited))).toEqual(["Food 0"]);
    expect(everyLimitOff("remove all limits", lists, ASOF, {})).toEqual([]);
    for (const words of ["remove the food limit", "remove all entries", "delete my limit entries"]) expect(everyLimitOff(words, lists, ASOF, limited), words).toBeNull();
  });

  it("reads what is said to be spent beside the limit, apart from it", () => {
    expect(spentSoFarSaid("my food budget is 2000 but i spent 1500 already")).toEqual({ order: "my food budget is 2000", spent: 150_000 });
    expect(spentSoFarSaid("limit food to 2k and i've used 1.5k so far")).toEqual({ order: "limit food to 2k", spent: 150_000 });
    expect(spentSoFarSaid("limit food to 2000 and lunch 120 cash")).toBeNull();
    expect(spentSoFarSaid("i spent 1500 already")).toBeNull();
  });
});
