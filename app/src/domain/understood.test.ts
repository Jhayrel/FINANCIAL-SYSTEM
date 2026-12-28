import { describe, expect, it } from "vitest";
import { understood } from "./understood";

const on = "2026-12-20" as never;
const before = ["how much did I spend on food in November", "You spent ₱2,400.00 on Food in November 2026. Transport was ₱900.00."];

describe("what the small model understood, held against what was said", () => {
  it("takes a short message made whole from the conversation", () => {
    expect(understood("what about the other one", "How much did I spend on transport in November?", before, on)).toBe("How much did I spend on transport in November?");
    expect(understood("only the big ones", "Show only my largest food purchases in November", before, on)).toBe("Show only my largest food purchases in November");
  });
  it("takes a misspelling put right, and 5k as 5,000", () => {
    expect(understood("how abt trnsport this month", "How much did I spend on transport this month?", [], on)).toBe("How much did I spend on transport this month?");
    expect(understood("can i spend 5k on it", "Can I spend 5,000 on transport?", before, on)).toBe("Can I spend 5,000 on transport?");
  });
  it("refuses a figure, a name, a month or a year nobody said", () => {
    expect(understood("what about it", "How much of the 3,000 did I spend on food?", before, on)).toBeNull();
    expect(understood("what about it", "How much did I spend on groceries at Landmark?", before, on)).toBeNull();
    expect(understood("what about it", "How much did I spend on food in March?", before, on)).toBeNull();
    expect(understood("what about it", "How much did I spend on food in November 2021?", before, on)).toBeNull();
  });
  it("refuses one that drops what they did say", () => {
    expect(understood("can i spend 500 on it", "Can I spend on transport?", before, on)).toBeNull();
    expect(understood("that but not food", "Show my spending in November", before, on)).toBeNull();
    expect(understood("and in october", "How much did I spend on food in November?", before, on)).toBeNull();
  });
  it("never turns a question into something to do", () => {
    expect(understood("what about it", "Delete my food entries in November", before, on)).toBeNull();
    expect(understood("and that one", "Add 900 transport", before, on)).toBeNull();
    expect(understood("and that one", "Pay transport in November", before, on)).toBeNull();
  });
  it("leaves a clear message, a note and an empty answer alone", () => {
    expect(understood("how much did I spend on food last month", "Show total food spending for November 2026", before, on)).toBeNull();
    expect(understood("//what about it", "How much did I spend on food?", before, on)).toBeNull();
    expect(understood("what about it", "", before, on)).toBeNull();
    expect(understood("same again for food", "same again food", before, on)).toBeNull();
  });
});
