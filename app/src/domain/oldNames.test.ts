import { describe, expect, it } from "vitest";

import type { AiEvent } from "./aiLog";
import { renamedNames, withNewNames } from "./oldNames";

let n = 0;
const changed = (from: string, to: string, text = "Renamed in the chat"): AiEvent => ({ id: `e${(n += 1)}`, at: `2026-08-29T10:00:${String(n).padStart(2, "0")}.000Z`, action: "edited", where: "add", field: "item", proposed: from, corrected: to, text }) as AiEvent;
const NAMES = ["Meals", "Rides", "Pets"];

describe("a name since changed, still said", () => {
  it("leads to what it is called now, through every change since", () => {
    const now = renamedNames([changed("Food", "Dining"), changed("Dining", "Meals"), changed("Transport", "Rides", "Merged in Settings")], NAMES);
    expect([...now]).toEqual([["food", "Meals"], ["dining", "Meals"], ["transport", "Rides"]]);
  });

  it("is left alone when it is on a list again, leads nowhere, or was one entry put right", () => {
    expect(renamedNames([changed("Pets", "Meals"), changed("Food", "Boats"), changed("snacks", "Meals", "Edited from the chat")], NAMES).size).toBe(0);
    // Changed and changed back.
    expect(renamedNames([changed("Rides", "Transport"), changed("Transport", "Rides")], NAMES).get("transport")).toBe("Rides");
  });

  it("is read in a question, never in what may be an entry", () => {
    const now = new Map([["food", "Meals"]]);
    expect(withNewNames("what is my biggest food entry this month", now)).toBe("what is my biggest Meals entry this month");
    expect(withNewNames("and food?", now)).toBe("and Meals?");
    expect(withNewNames("Food in July 2026", now)).toBe("Meals in July 2026");
    for (const said of ["120 cat food cash", "how much is my cat food", "show my seafood", "food 120 cash"]) expect(withNewNames(said, now), said).toBe(said);
    expect(withNewNames("and food?", new Map())).toBe("and food?");
    // How a rename is taken back, and how the old name is made again.
    for (const said of ["rename Meals to Food", "call it food", "add a category called food", "change the Meals category to food"]) expect(withNewNames(said, now), said).toBe(said);
  });
});
