/**
 * A short message read with the questions before it, the way a person would:
 * "and june?", "which was higher", "why", "pay it", "and cash?". Each is
 * turned into the whole question, so it is answered like one typed in full.
 */
import { readWorthWhy } from "./worthWhy";
import { describe, expect, it } from "vitest";

import { carryOn, type CarryLists } from "./carryOn";
import { DEBTS, LISTS, ROWS, TODAY } from "./smallLedger.testkit";

const lists: CarryLists = { asOf: TODAY, reference: LISTS, transactions: ROWS, debts: DEBTS, plans: ["Trip"], card: false };

/** What each message after the first is taken to mean, in order. */
const talk = (...messages: string[]): (string | null)[] =>
  messages.slice(1).map((m, i) => {
    const got = carryOn(m, messages.slice(0, i + 1), lists);
    return got === null ? null : "text" in got ? got.text : `SAY ${got.say}`;
  });

describe("a figure, moved to another period or another thing", () => {
  it("the month alone moves the period and keeps the rest", () => {
    expect(talk("how much did I spend on food in july", "and june?")).toEqual(["how much did I spend on Food in June 2026"]);
    expect(talk("how much did I spend on food last month", "the month before that?")).toEqual(["how much did I spend on Food in June 2026"]);
  });

  it("a period said as an owner is the same question", () => {
    expect(talk("how much was last month's food", "and june?")).toEqual(["how much did I spend on Food in June 2026"]);
    expect(talk("what was july's spending", "and june?")).toEqual(["how much did I spend in June 2026"]);
  });

  it("a balance moves back in time, to another account, and to now", () => {
    expect(talk("how much did I have in wallet b in july", "and june?", "and cash?", "and now?")).toEqual([
      "how much did I have in Wallet B in June 2026",
      "how much did I have in Cash in June 2026",
      "how much do I have in Cash",
    ]);
    expect(talk("how much do i have in wallet b", "and last month?")).toEqual(["how much did I have in Wallet B in July 2026"]);
    expect(talk("what was my balance last month", "what about savings")).toEqual(["how much did my savings hold in July 2026"]);
    expect(talk("what was my net worth last month", "and in june?")).toEqual(["what was my net worth in June 2026"]);
  });

  it("what was owed moves the same way, to another day and another person", () => {
    expect(talk("how much did I owe ben last month", "and in june?", "and ana?", "and now?")).toEqual([
      "how much did I owe Ben in June 2026",
      "how much did Ana owe me in June 2026",
      "how much does Ana owe me",
    ]);
    expect(talk("how much do I owe ben", "and last month?")).toEqual(["how much did I owe Ben in July 2026"]);
    expect(talk("how much did I owe last month", "and in june?", "and now?")).toEqual(["how much did I owe in June 2026", "how much do I owe"]);
    expect(talk("who owes me", "and in june?")).toEqual(["how much did people owe me in June 2026"]);
  });

  it("the thing alone keeps the period", () => {
    expect(talk("how much did I spend in july", "on food?", "from cash?")).toEqual(["how much did I spend on Food in July 2026", "how much did I spend on Food from Cash in July 2026"]);
    expect(talk("magkano nagastos ko sa food nung july", "sa transport naman", "bakit")).toEqual(["how much did I spend on Transport in July 2026", "why was my Transport like that in July 2026"]);
  });

  it("the other side of it", () => {
    expect(talk("how much did I earn in july", "and june?", "and spending?")).toEqual(["how much did I earn in June 2026", "how much did I spend in June 2026"]);
    expect(talk("which month did I spend the most", "and the least?", "on food?")).toEqual(["which month did I spend the least", "which month did I spend the least on Food"]);
  });
});

describe("two figures already said, set against each other", () => {
  it("which was higher, and by how much, from the ledger", () => {
    const higher = "SAY **Food in July 2026 was higher, by ₱261.00**: ₱561.00 against ₱300.00 for Food in June 2026.";
    expect(talk("how much did I spend on food in july", "and june?", "which was higher", "by how much")).toEqual(["how much did I spend on Food in June 2026", higher, higher]);
  });

  it("the same is said to be the same", () => {
    expect(talk("how much did I earn in july", "and june?", "which was higher")[1]).toBe("SAY **The same: ₱9,000.00 each.** Income in July 2026, and Income in June 2026.");
  });

  it("two things compared: which went up, against the month before", () => {
    expect(talk("compare food and transport in july", "which one went up")[0]).toBe(
      "SAY **Both went up, Transport the most.** Food went up ₱261.00, from ₱300.00 to ₱561.00; Transport went up ₱300.00, from ₱0.00 to ₱300.00, July 2026 against June 2026.",
    );
  });
});

describe("the thing the conversation is about, as 'it'", () => {
  it("a bill, an account, a limit, a plan, a person", () => {
    expect(talk("is water paid this month", "what about the internet", "and last month?", "pay it")).toEqual(["is Home Internet paid this month", "was Home Internet paid in July 2026", "pay Home Internet"]);
    expect(talk("how much do I have in Wallet B", "and cash?", "why is it negative")).toEqual(["how much do I have in Cash", "why is Cash negative"]);
    expect(talk("what is my food limit", "raise it by 500", "make it 2000", "remove it")).toEqual(["raise my Food limit by 500", "set my Food limit to 2000", "remove my Food limit"]);
    expect(talk("what are my plans", "which one is next", "cancel it")).toEqual(["which plan is next", "cancel the Trip plan"]);
    expect(talk("who do I owe", "how much to ben", "pay him 100 from cash", "and ana?")).toEqual(["how much do I owe Ben", "pay Ben 100 from cash", "how much does Ana owe me"]);
  });

  it("a price in question stays in question, never an entry", () => {
    expect(talk("can I buy shoes for 2000", "what about 5000", "and next month?")).toEqual(["can I buy shoes for 5000", "can I buy shoes for 5000 next month"]);
  });
});

describe("what is not a follow-up is left as it was typed", () => {
  it("a new entry, thanks, or a yes", () => {
    expect(talk("how much did I spend on food in july", "lunch 120 cash", "transport 50", "thanks", "ok")).toEqual([null, null, null, null]);
  });

  it("and the question before still holds after it", () => {
    expect(talk("how much did I spend on food in july", "thanks", "and june?")[1]).toBe("how much did I spend on Food in June 2026");
  });

  it("with a card waiting, 'make it' and 'remove it' are about the card", () => {
    const waiting = { ...lists, card: true };
    for (const s of ["make it 2000", "remove it", "raise it by 500"]) expect(carryOn(s, ["what is my food limit"], waiting), s).toBeNull();
  });

  it("nothing before it, nothing to carry", () => {
    expect(carryOn("and june?", [], lists)).toBeNull();
  });
});

describe("the month just asked about, set beside another", () => {
  it("is that month and the one named, never this month", () => {
    expect(talk("how much did I spend on food in june", "compare it with may", "and july?")[0]).toBe("compare Food in June 2026 and May 2026");
    expect(talk("how much did I spend on food in june", "vs july")).toEqual(["compare Food in July 2026 and June 2026"]);
    expect(talk("how much did I earn in june", "compared to may")).toEqual(["compare my income in June 2026 and May 2026"]);
    expect(talk("how much did I spend in june", "compare with last month")).toEqual(["compare my spending in July 2026 and June 2026"]);
    expect(talk("how much did I spend this month", "vs july")).toEqual(["compare my spending in August 2026 and July 2026"]);
    expect(talk("compare my spending with july", "vs june")).toEqual(["compare my spending in August 2026 and June 2026"]);
  });
  it("leaves a chart to what draws it, and what follows is about the same two", () => {
    expect(talk("chart my spending in june", "compare it with may", "and food only")).toEqual([null, "compare Food in June 2026 and May 2026"]);
  });
  it("keeps the two periods of a chart for the next kind, and leaves a chart of one period alone", () => {
    expect(talk("chart my food this month against last month", "what about gas")).toEqual(["compare Gas in August 2026 and July 2026"]);
    expect(talk("chart my food this month against last month", "gas")).toEqual(["compare Gas in August 2026 and July 2026"]);
    expect(talk("chart my food this year", "what about gas")).toEqual([null]);
  });
  it("is not a balance, nor a comparison of its own", () => {
    expect(talk("what is my balance", "vs june")).toEqual([null]);
    expect(talk("how much did I spend on food in june", "compare gas in june and may")).toEqual([null]);
  });
});

describe("why what they have changed, carried on", () => {
  it("stays the reason, of another month, account or part of it", () => {
    const [july, account] = talk("why did my net worth change this month", "and in july?", "and wallet b?");
    expect(readWorthWhy(july!, LISTS, TODAY)).toMatchObject({ of: "worth", from: "2026-07-01", to: "2026-07-31" });
    expect(readWorthWhy(account!, LISTS, TODAY)).toMatchObject({ of: "account", account: "Wallet B", from: "2026-07-01", to: "2026-07-31" });
    expect(readWorthWhy(talk("why did my net worth change this month", "and my savings?")[0]!, LISTS, TODAY)).toMatchObject({ of: "savings", from: "2026-08-01" });
  });
  it("is not taken over by a kind of spending", () => {
    expect(talk("why did my net worth change this month", "and food?")).toEqual([null]);
  });
});

describe("a goal, carried on", () => {
  it("is still the goal when what is missing is asked", () => {
    for (const said of ["how much more do i need", "how long will it take", "am i on track", "how much is left"]) expect(talk("how am i doing on my goal", said), said).toEqual(["how much more do I need for my goal"]);
  });
  it("is not, when something else is asked", () => {
    for (const said of ["how much did i spend on food", "how much is left for food"]) expect(talk("how am i doing on my goal", said)[0], said).not.toBe("how much more do I need for my goal");
  });
});
