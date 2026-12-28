/**
 * How a hard question, and a pushback on its answer, is thought through
 * (owner, 28 December 2026: "fix reasoning"). Invented messages, in the
 * shapes their log holds.
 */
import { describe, expect, it } from "vitest";

import { answerDepth, needsThought } from "./answerDepth";
import { onlyListened, thinner } from "./answerSense";
import { pointsAgain } from "./followUps";
import { meantInstead } from "./intent";
import { formatMoney } from "./money";
import { aboutTheTalk, asksOfTheSize, inShort, leansOn, onTheTable, putsRight, topicNote } from "./topic";

const ASKED = "Can I afford a 3000 camping trip in January without touching my savings?";

describe("a message that is only about the conversation", () => {
  it.each([
    ["Thats a question. Help me", "missed"],
    ["That's a scenario question please read it", "missed"],
    ["You didn't read my prompt read it", "missed"],
    ["I repeat", "missed"],
    ["read the whole message", "missed"],
    ["you dont understand", "missed"],
    ["think again", "check"],
    ["think harder", "check"],
    ["your logic is wrong", "check"],
    ["fix your reasoning", "check"],
    ["that doesnt make sense", "check"],
    ["your answer is wrong", "check"],
    ["how did you get that number", "check"],
    ["So what?????", "opinion"],
    ["so can i or not", "opinion"],
    ["in simple words", "simple"],
    ["too long", "simple"],
    ["i dont get it", "simple"],
    ["huh?", "simple"],
  ])("%s", (q, how) => expect(leansOn(q)).toBe(how));

  // One word of the ledger's, or a figure, and it is a message of its own.
  it.each([
    "how did food get so high",
    "is my water bill wrong",
    "the gas number is wrong",
    "read my last 5 entries",
    "I have a question",
    "can I ask something",
    "just asking a question",
    "ok I understand now",
    "what can you do",
    "help me",
    "thank you",
    "should I save more or not this January",
    "wrong wallet",
    "fix it",
  ])("has its own subject: %s", (q) => expect(aboutTheTalk(q)).toBeNull());

  it("is passed over for the question behind it", () => {
    expect(onTheTable([ASKED, "Thats a question. Help me", "So what?????", "think again"])).toBe(ASKED);
  });
});

describe("a part of the question put right", () => {
  it.each(["you forgot my bills", "that's wrong because I still have savings", "no, I mean the allowance and the tuition are separate", "wait you didn't count the wifi"])("%s", (q) => expect(putsRight(q)).toBe(true));
  it.each(["I forgot to add lunch 120 cash", "the wifi is wrong", "you can add 200 food"])("is not one: %s", (q) => expect(putsRight(q)).toBe(false));

  it("goes to the model with the question it is about", () => {
    const note = topicNote({ said: [ASKED], answers: ["Yes, it fits."], now: "you forgot my bills", money: formatMoney });
    expect(note).toContain(ASKED);
    expect(note).toContain("Keep everything else they said");
  });
});

describe("a word on the size of the figure before", () => {
  it.each([["why", "why", false], ["why is it so high", "why", false], ["why so low?", "why", true], ["is that a lot", "judge", false], ["so is that bad or not", "judge", false], ["is it normal", "judge", false]] as const)("%s", (q, kind, low) => expect(asksOfTheSize(q)).toEqual({ kind, low }));
  it.each(["why is my gas high", "is #12 a lot", "why did you add it", "how did you get that", "is that paid", "is 500 a lot"])("has its own subject: %s", (q) => expect(asksOfTheSize(q)).toBeNull());
});

describe("whether a question has to be worked through", () => {
  it.each([ASKED, "why is my food so high this month", "should I pay the loan first", "what happens to January if the allowance is late", "which one is better, the loan or the card"])("%s", (q) => expect(needsThought(q)).toBe(true));
  it.each(["what is my cash balance?", "show my last 5 entries", "add lunch 120 cash"])("is a look-up: %s", (q) => expect(needsThought(q)).toBe(false));
  it("a pushback is thought through harder, but not with nothing before it", () => {
    expect(needsThought("think again", [ASKED])).toBe(true);
    expect(needsThought("you forgot my bills", [ASKED])).toBe(true);
    expect(needsThought("think again")).toBe(false);
  });
  it("a condition on one figure is more than one figure", () => {
    expect(answerDepth("how much can I spend without going short?")).toBe("normal");
    expect(answerDepth("how much is in my wallet?")).toBe("short");
    expect(answerDepth("too long", [ASKED])).toBe("short");
  });
});

describe("an answer that only listened", () => {
  const FULL = "Not all of it. Your wallets hold PHP 2,000.00 and PHP 1,200.00 of that is due by January 5, so PHP 800.00 is what the trip can take. Put the rest off to February, when the allowance is in and nothing large is due.";
  it.each(["Sure, I've read it.", "I have read the scenario and understand the details.", "Your feedback is noted and recorded.", "Understood."])("%s", (a) => expect(onlyListened(a)).toBe(true));
  it.each([FULL, "No, not this month.", "Sure, PHP 300.00 fits."])("is an answer: %s", (a) => expect(onlyListened(a)).toBe(false));

  it("never takes the place of one with figures", () => {
    expect(thinner(FULL, "Sure, I've read it.")).toBe(true);
    expect(thinner(FULL, "No. The trip does not fit what your wallets hold.")).toBe(true);
    expect(thinner(FULL, FULL.replace("PHP 800.00", "PHP 750.00"))).toBe(false);
  });
});

describe("the lead of an answer, for when it was too long", () => {
  it("is its first words, never its rows", () => {
    expect(inShort("**The trip**\n\nIt does not fit: PHP 800.00 is free. Wait for the allowance. Then it does.\n\n| Day | Left |\n|---|---|")).toBe("It does not fit: PHP 800.00 is free. Wait for the allowance.");
    expect(inShort('You asked: "can I?"\n\nNot PHP 3,000.00, but PHP 1,150.00 works.')).toBe("Not PHP 3,000.00, but PHP 1,150.00 works.");
    expect(inShort("- one\n- two")).toBe("");
  });
});

describe("pointing at another row", () => {
  it("names nothing to put in the last message's place", () => {
    for (const q of ["no i mean the other one", "i meant the third one", "no, i mean that"]) expect(meantInstead(q)).toBeNull();
    expect(meantInstead("i mean subscription")).toBe("subscription");
    expect(pointsAgain("no i mean the other one")).toBe("which");
    expect(pointsAgain("no i mean the third one")).toEqual({ place: "the third one" });
    for (const q of ["the third one", "no i mean food", "delete the other one", "the next one"]) expect(pointsAgain(q)).toBeNull();
  });
});
