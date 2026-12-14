import { describe, expect, it } from "vitest";

import { asksRatherThanTells, editedAsk, limitTalk, isBudgetForm, namesBudgetCommand, namesMoneyFigure, planBudget, tracksIn, proposedBudgetIn, proposedMonthIn, readBudgetAsk, readBudgetTotal, respell, saysMoneyMoved, spanIn, swappedMonthIn } from "./budgetAsk";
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
