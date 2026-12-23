import { describe, expect, it } from "vitest";

import type { ChatMessage } from "./chat";
import { saysItWasAQuestion } from "./intent";
import { keepInMind } from "./memory";
import { wantsPlanCard } from "./planIntent";
import { asksWhatIsKept, forgetsIt, keptIn, pointsToRemember } from "./rememberThat";

const saved = (rows: readonly (readonly ["you" | "assistant", string])[]): ChatMessage[] =>
  rows.map(([role, text], i) => ({ id: `m${i}`, role, text, at: `2026-10-0${1 + Math.floor(i / 4)}T0${i % 4}:00:00.000Z` }) as unknown as ChatMessage);

const PLAN = "Help me split 40,000 a month: 8,000 for the household, 10,000 savings, 6,000 transport, the rest for bills and food.";
const ANSWER = "With PHP 40,000.00 a month, the household gets PHP 8,000.00 and PHP 10,000.00 is saved first, which leaves PHP 16,000.00.";

describe("remember that (owner, 22 December 2026)", () => {
  it.each(["Thanks, please remember that", "remember that", "ok please keep that in mind", "please remember this po", "take note of that", "tandaan mo yan"])("%s points at what came before", (t) => {
    expect(pointsToRemember(t)).toBe(true);
  });
  it.each(["remember that my allowance is 8000 a month", "do you remember what we talked about yesterday?", "remember to pay the water bill", "save it", "keep it"])("%s does not", (t) => {
    expect(pointsToRemember(t)).toBe(false);
  });

  it("keeps the message and the answer it got, for the model, in every later session", () => {
    const chat = saved([["you", PLAN], ["assistant", ANSWER], ["you", "Thanks, please remember that"], ["assistant", "Kept."]]);
    const [first] = keptIn(chat, []);
    expect(first).toMatchObject({ text: PLAN, answer: ANSWER });
    const pinned = keepInMind(chat, [], "2026-10-20", []);
    expect(pinned).toContain("8,000 for the household");
    expect(pinned).not.toContain('"Thanks, please remember that"');
  });

  it("forgets it when told straight after, and never by a stray word later", () => {
    const kept = [["you", PLAN], ["assistant", ANSWER], ["you", "please remember that"], ["assistant", "Kept."]] as const;
    expect(keptIn(saved([...kept, ["you", "forget that"]]), [])).toEqual([]);
    expect(keptIn(saved([...kept, ["you", "lunch 120 cash"], ["you", "forget it"]]), [])).toHaveLength(1);
    expect(keptIn(saved([...kept, ["you", "lunch 120 cash"], ["you", "forget everything"]]), [])).toEqual([]);
    expect(forgetsIt("forget the 200 Ana owes me")).toBe(false);
  });

  it("tells what is kept when asked", () => {
    for (const t of ["what do you remember about me?", "what are you keeping in mind"]) expect(asksWhatIsKept(t)).toBe(true);
    for (const t of ["what do you remember about yesterday's talk", "what do i have in cash"]) expect(asksWhatIsKept(t)).toBe(false);
  });
});

describe("a question is only a question", () => {
  it.each(["Dont setup anything. I'm just asking", "don't add anything, i was just asking", "I'm just asking"])("%s", (t) => expect(saysItWasAQuestion(t)).toBe(true));
  it("opens a plan card only when a plan is wanted", () => {
    for (const t of ["Can I afford to buy new camera worth 45k? Like if i started earning 30k per month", "should i buy shoes for 2000 next month", "how much would a trip to Baguio cost me", "thinking about a new laptop for 30k"]) expect(wantsPlanCard(t)).toBe(false);
    for (const t of ["I want to buy shoes for 2000 next month", "make a plan for the laptop", "plan it", "can you create a plan to save 500 a month", "I'm going to buy a bag worth 900 in january"]) expect(wantsPlanCard(t)).toBe(true);
  });
});
