/** "Last month's food" read as "food last month", for every reader (23 December 2026 sweep). */
import { describe, expect, it } from "vitest";
import { periodLast } from "./periodPhrase";

describe("a question with its period said as an owner", () => {
  it.each([
    ["how much was last month's food", "how much was food last month"],
    ["what was july's spending", "what was spending in july"],
    ["what's today's spending?", "what's spending today?"],
    ["compare this month's food with last month's", "compare food this month with last month's"],
    ["how does this month's spending compare to last month's", "how does spending this month compare to last month's"],
    ["what was last week's biggest expense", "what was biggest expense last week"],
    ["export last month\u2019s statement", "export statement last month"],
    ["what are next month's bills", "what are bills next month"],
    ["what did monday's trip cost", "what did trip cost on monday"],
  ])("%s", (said, want) => expect(periodLast(said)).toBe(want));

  // An entry keeps its words: it was paid today, whatever month it is for.
  it.each(["paid last month's internet 1500", "show ana's debt", "how much was food last month", "last month's food 120 cash", "what is ben's balance"])("leaves alone: %s", (said) => expect(periodLast(said)).toBeNull());
});

it("keeps safe to spend one name", () => {
  expect(periodLast("which plans are in today's safe to spend and which are not?")).toBe("which plans are in safe to spend today and which are not?");
});
