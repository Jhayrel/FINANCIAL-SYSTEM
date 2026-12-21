import { describe, expect, it } from "vitest";
import { isQuestionList, listWorked, questionLines, withoutDoneClaims } from "./questionList";

describe("questionLines", () => {
  it("reads a pasted list of questions as a list", () => {
    const text = "How much can I safely spend today?\nIf I spend 500 today, what happens to tomorrow?\nWhat is due in the next 7 days";
    expect(questionLines(text)).toHaveLength(3);
    expect(isQuestionList(text)).toBe(true);
  });
  it("reads a list of what-ifs and commands with questions among them", () => {
    expect(isQuestionList("Set aside 1500 for groceries this month.\nHow much is left in my groceries allocation?\nPlan to buy shoes for 2000 next month.\nWhich plans are counted?")).toBe(true);
  });
  it("leaves one question alone", () => {
    expect(isQuestionList("How much can I save this month?")).toBe(false);
  });
  it("leaves a list of entries alone", () => {
    expect(isQuestionList("lunch 150 gcash\ncoffee 95 cash\njeep 26 cash")).toBe(false);
  });
  it("numbers the lines for the model", () => {
    expect(listWorked(["a?", "b?"])).toContain("1. a?\n2. b?");
  });
});

describe("withoutDoneClaims", () => {
  it("takes out a claim that a change was made and says how it is made", () => {
    const out = withoutDoneClaims("Your food is over pace. I have updated your plans and allocations as requested.\n\n- Food: PHP 1,250.00");
    expect(out).not.toMatch(/I have updated/);
    expect(out).toContain("- Food: PHP 1,250.00");
    expect(out).toMatch(/press the button on its card/);
  });
  it("keeps an answer that claims nothing", () => {
    const text = "You spent PHP 480.00 on food yesterday, and it has been your biggest day this week.";
    expect(withoutDoneClaims(text)).toBe(text);
  });
  it("keeps a sentence about an entry already in the ledger", () => {
    const text = "Your lunch has been recorded as entry #0120.";
    expect(withoutDoneClaims(text)).toBe(text);
  });
});
