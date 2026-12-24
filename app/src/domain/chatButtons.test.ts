import { describe, expect, it } from "vitest";
import { drawn, drew, nextIn, said, workingIn } from "./chat";

/* The buttons under an answer went with the session: after a refresh "press it here" had nothing to press (24 December 2026). */
describe("the buttons under an answer, kept with it", () => {
  const go = { screen: "budget", label: "Budget" };
  const says = ["Leave it out", { label: "Allocate again", words: "allocate 500 for gym" }];

  it("come back, with the figures behind the answer", () => {
    const m = said("assistant", "Which one?", "this device", undefined, "Food PHP 120.00", { go, says });
    expect(nextIn(m)).toEqual({ go, says });
    expect(workingIn(m)).toBe("Food PHP 120.00");
    expect(drawn(m)).toBeNull();
  });

  it("are never taken for a chart, on this version or the one before it", () => {
    const m = said("assistant", "Open it?", "this device", undefined, undefined, { go });
    // The version before knows the field holds no chart by `working` being a string.
    expect(JSON.parse(m.chart ?? "{}")).toEqual({ working: "", next: { go } });
    expect(drawn(m)).toBeNull();
    expect(nextIn(drew({ title: "Food", rows: [] }, "Food", ""))).toBeNull();
  });

  it("write nothing when there are none, and never crowd out the figures", () => {
    expect(said("assistant", "Done.", "this device", undefined, undefined, { go: undefined, says: undefined }).chart).toBeUndefined();
    expect(said("you", "food 120").chart).toBeUndefined();
    const many = Array.from({ length: 60 }, (_, i) => ({ label: `Entry ${i}`, words: `show entry number ${i} with all of it` }));
    const m = said("assistant", "Pick one.", "this device", undefined, "Food PHP 120.00", { says: many });
    expect(nextIn(m)).toBeNull();
    expect(workingIn(m)).toBe("Food PHP 120.00");
    const long = said("assistant", "All of it.", "this device", undefined, Array.from({ length: 400 }, (_, i) => `Line ${i} PHP 1.00`).join("\n"), { says });
    expect((long.chart ?? "").length).toBeLessThanOrEqual(4000);
    expect(nextIn(long)?.says).toEqual(says);
  });

  it("leaves out a button that is not in its shape", () => {
    const m = { ...said("assistant", "x"), chart: JSON.stringify({ working: "", next: { go: "budget", says: ["ok", { label: 1 }, null] } }) };
    expect(nextIn(m)).toEqual({ says: ["ok"] });
    expect(nextIn({ ...m, chart: "not json" })).toBeNull();
  });
});
