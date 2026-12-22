/**
 * How much an answer should say (owner, 21 December 2026: "sometimes it just
 * give me a small sentence ... sometimes long sometimes short"). Invented
 * questions; the shape of the owner's, not their figures.
 */
import { describe, expect, it } from "vitest";

import { answerDepth, asksIn } from "./answerDepth";

describe("answerDepth", () => {
  it("counts the questions in a message", () => {
    expect(asksIn("How much did I spend? And on what? Is it too much?")).toBe(3);
    expect(asksIn("what is my balance")).toBe(1);
  });

  it("goes full for an analysis, a scenario, a plan or several asks", () => {
    expect(answerDepth("Can you analyze my spending this year")).toBe("full");
    expect(answerDepth("What if I earn 30k a month and save 10k, how long to reach 90k")).toBe("full");
    expect(answerDepth("How much did I spend? On what? Should I cut anything?")).toBe("full");
    expect(answerDepth("give me a detailed breakdown")).toBe("full");
  });

  it("goes full when they ask for more", () => {
    expect(answerDepth("explain it longer, more detail")).toBe("full");
  });

  it("keeps a follow-up to a full answer full", () => {
    expect(answerDepth("how about 20k", ["What if I earn 30k a month, what will change?"])).toBe("full");
  });

  it("goes short for one figure asked plainly", () => {
    expect(answerDepth("what is my cash balance?")).toBe("short");
    expect(answerDepth("how much is left today?")).toBe("short");
  });

  it("is normal otherwise", () => {
    expect(answerDepth("did I buy lunch yesterday at the canteen near school")).toBe("normal");
  });
});
