import { describe, expect, it } from "vitest";
import { readLastTimeAsk } from "./lastTimeAsk";

describe("the last one, with nothing named (23 December 2026)", () => {
  it("is no name of anything: one is not in Phone", () => {
    for (const s of ["when was the last one?", "when was the last entry", "when was my last transaction"]) expect([s, readLastTimeAsk(s, ["Phone Plan", "Food"])]).toEqual([s, null]);
  });

  it("and a name said is still found", () => {
    expect(readLastTimeAsk("when was the last phone plan?", ["Phone Plan", "Food"])).toMatchObject({ item: "Phone Plan" });
    expect(readLastTimeAsk("when did I last buy food", ["Phone Plan", "Food"])).toMatchObject({ item: "Food" });
  });
});
