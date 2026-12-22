import { describe, expect, it } from "vitest";

import { inPairs } from "./formPairs";

describe("fields two to a line", () => {
  it("pairs an even number of them all", () => {
    expect([...inPairs(["category", "item", "description", "from"])]).toEqual(["category", "item", "description", "from"]);
  });

  it("leaves the last one a line of its own", () => {
    expect([...inPairs(["amount", "charges", "to", "date", "notes"])]).toEqual(["amount", "charges", "to", "date"]);
  });

  it("or the first, when the rest hangs from it", () => {
    expect([...inPairs(["who", "amount", "fee", "from", "description", "date", "notes"], "first")]).toEqual(["amount", "fee", "from", "description", "date", "notes"]);
  });

  it("says nothing shares a line when there is only one", () => {
    expect(inPairs(["amount"]).size).toBe(0);
    expect(inPairs([]).size).toBe(0);
  });
});
