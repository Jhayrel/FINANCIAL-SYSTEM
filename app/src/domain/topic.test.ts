import { describe, expect, it } from "vitest";
import { contradicts, echoes, headingsApart, withoutTags } from "./answerSense";
import { formatMoney } from "./money";
import { alreadyTold, asksAgain, asksPeriodSpent, headingsUsed, historyWithoutDropped, leansOn, onTheTable, readDropped, topicNote, withoutDropped } from "./topic";

/** 23 December 2026: "Forget the 500k thats just scenario" was a purchase of PHP 500,000.00, and "thats not the question" the same answer again. Figures invented. */

const PAY = "If I have 500k salary per month give me a breakdown";
const HELD = "If I set aside next months bills and spend the money today would it be great?";

describe("money imagined, taken back", () => {
  it.each(["Forget the 500k thats just scenario i just comeup ok, stay focus on topic sometimes", "that was just a scenario", "never mind the 500k", "back to my real money"])("%s", (q) => {
    expect(readDropped(q, [PAY])).not.toBeNull();
    expect(withoutDropped([HELD, PAY, q])).toEqual([HELD]);
  });

  it("names the sum it takes back, and keeps what else it asks", () => {
    expect(readDropped("forget the 500k", [PAY])?.figures).toEqual([50_000_000]);
    expect(readDropped("forget the 500k, how much is left this month?", [PAY])?.rest).toContain("how much is left this month");
  });

  it.each(["forget the gas entry", "remove the shoes plan", "drop the food limit to 500", "set aside 500 for gas", "remove 500 from the trip allocation", "I forgot 500 for lunch", "what if I forget to pay the 500"])("not: %s", (q) => {
    expect(readDropped(q, [PAY])).toBeNull();
  });

  it("the conversation sent on leaves out the scenario and its answer", () => {
    const turns = [
      { role: "you" as const, text: HELD },
      { role: "assistant" as const, text: "Yes." },
      { role: "you" as const, text: PAY },
      { role: "assistant" as const, text: "On 500k you keep most of it." },
    ];
    expect(historyWithoutDropped(turns, "forget the 500k").map((t) => t.text)).toEqual([HELD, "Yes."]);
    expect(historyWithoutDropped(turns, "and what about gas?")).toHaveLength(4);
  });
});

describe("a message that leans on the question before", () => {
  it.each([
    ["But whats your say about this?", "opinion"],
    ["what do you think?", "opinion"],
    ["Thats not the question", "missed"],
    ["thats not what i asked", "missed"],
    ["I want a full breakdown", "more"],
    ["more details please", "more"],
    ["why?", "why"],
    // The answer doubted: worked out again, never "How much was it?".
    ["Its not 0, see the numbers", "check"],
    ["are you sure?", "check"],
    ["it should be higher check again", "check"],
    ["thats wrong", "check"],
    ["that looks too low", "check"],
  ])("%s", (q, how) => expect(leansOn(q)).toBe(how));

  it.each(["whats your say about my food spending", "break down my gas", "why is my food higher than july", "I want a full breakdown of January", "not 500, 300"])("has its own subject: %s", (q) => expect(leansOn(q)).toBeNull());

  it("a figure put right is an edit, and a thing of its own is not a doubt", () => {
    expect(leansOn("its not 500, its 300")).toBeNull();
    expect(leansOn("my food budget should be higher")).toBeNull();
    expect(leansOn("the gas entry is wrong")).toBeNull();
  });

  it("what a month cost is about the month, and one entry of it is about that entry", () => {
    expect(asksPeriodSpent("what did I spend on last month")).toBe(true);
    expect(asksPeriodSpent("how much did I spend this week?")).toBe(true);
    expect(asksPeriodSpent("show my last food entry this month")).toBe(false);
    expect(asksPeriodSpent("my biggest expense last month")).toBe(false);
    expect(asksPeriodSpent(null)).toBe(false);
  });

  it("the question on the table is the last that stands on its own", () => {
    expect(onTheTable([HELD, "But whats your say about this?", "thanks", "Thats not the question"])).toBe(HELD);
    expect(onTheTable([HELD, PAY, "forget the 500k"])).toBe(HELD);
    expect(onTheTable(["thanks"])).toBeNull();
  });
});

describe("what the model is told about the conversation", () => {
  const answers = ["## The Verdict\nIt works.\n\n**The Arithmetic**\n- Left after it: PHP 900.00\n- A day until the 1st: PHP 100.00"];
  it("headings and labels already used, never the old figures", () => {
    expect(headingsUsed(answers)).toEqual(["The Verdict", "The Arithmetic"]);
    expect(alreadyTold(answers)).toEqual(["Left after it", "A day until the 1st"]);
    const note = topicNote({ said: [HELD], answers, now: "But whats your say about this?", money: formatMoney });
    expect(note).toContain(HELD);
    expect(note).toContain("The Verdict");
    expect(note).not.toContain("900.00");
  });
  it("nothing with nothing before it", () => expect(topicNote({ said: [], answers: [], now: "hello", money: formatMoney })).toBe(""));
});

describe("an answer that is one", () => {
  it.each([
    ["I want a full breakdown", "I want a full breakdown"],
    ["I want a full breakdown", "**I want a full breakdown.**"],
    ["how will next year look for me", "How will next year look for me?"],
  ])("the question said back: %s", (q, a) => expect(echoes(q, a)).toBe(true));
  it.each([
    ["how much is left", "PHP 250.00 is left."],
    ["is my food high", "Your food is not high."],
    ["thanks", "You're welcome."],
    ["can I buy shoes for 800", "Yes, shoes for 800 are fine: you keep PHP 400.00."],
  ])("an answer: %s", (q, a) => expect(echoes(q, a)).toBe(false));

  it("a yes where the figures say no", () => {
    expect(contradicts("**No.** Your wallets hold PHP 1,000.00.", "Yes, go ahead.")).toBe(true);
    expect(contradicts("**Not PHP 5,000.00, but up to about PHP 600.00 works.**", "## The verdict\n**Yes**, it is fine.")).toBe(true);
    expect(contradicts("**Yes, PHP 100.00 works.**", "Yes, that is fine.")).toBe(false);
    expect(contradicts("You spent PHP 900.00 on Food.", "No, less than usual.")).toBe(false);
  });

  it("a heading inside a line gets a line of its own", () => {
    expect(headingsApart("These are the figures. ## **The choice** Take the first.")).toBe("These are the figures.\n\n## The choice\nTake the first.");
    expect(headingsApart("Entry #0123 is on the 5th.")).toBe("Entry #0123 is on the 5th.");
    expect(headingsApart("## Where it goes\n- Food")).toBe("## Where it goes\n- Food");
  });
});

/** 24 December 2026: "I want detailed" after a question about a pay lost the question, and an answer spoke of "#gas". */
describe("asked for more of the same", () => {
  it("is heard in the ways it is said", () => {
    for (const q of ["I want detailed", "more details", "elaborate", "more please", "tell me more", "in detail", "I want a detailed one"]) expect(leansOn(q), q).toBe("more");
    for (const q of ["detailed list of my food entries in july", "add details to #0045"]) expect(leansOn(q), q).not.toBe("more");
  });

  it("a tag is only its word, and an entry keeps its number", () => {
    expect(withoutTags("PHP 400.00 is set aside for #gas, and #0045 stays.")).toBe("PHP 400.00 is set aside for gas, and #0045 stays.");
  });
});

describe("the question before, asked again", () => {
  it.each(["Thats a question read it", "Try again thats a question", "that's a question", "read it again", "answer it properly", "no, answer me properly", "you didn't read it", "try again", "basahin mo ulit"])("%s", (q) => {
    expect(asksAgain(q)).toBe(true);
    expect(leansOn(q)).toBe("missed");
  });
  it.each(["I'm just asking", "that's a question, not an entry", "read my receipt again", "try again tomorrow", "do it again", "add it again", "read #0045", "is that a question?", "100 food cash", "//thats a question"])("not %s", (q) => {
    expect(asksAgain(q)).toBe(false);
  });
  it("finds the question behind them", () => {
    expect(onTheTable(["do I always go over my budget?", "Thats a question read it", "try again thats a question"])).toBe("do I always go over my budget?");
  });
});
