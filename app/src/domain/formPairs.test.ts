import { describe, expect, it } from "vitest";

import { formLines, inPairs } from "./formPairs";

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

describe("the form's two arrangements", () => {
  const own = ["date", "covers", "more"] as const;
  const spending = ["category", "item", "description", "from", "date", "covers", "more"] as const;
  const sent = ["amount", "fee", "from", "description", "date", "more"] as const;
  const behalf = ["who", "amount", "fee", "from", "description", "date", "notes"] as const;

  it("gives the day's buttons, its range and the fold lines of their own where there is height", () => {
    expect([...formLines(spending, own).roomy]).toEqual(["category", "item", "description", "from"]);
    expect([...formLines(sent, own).roomy]).toEqual(["amount", "fee", "from", "description"]);
    // Whose money it is stands alone, and so do the notes: the day's own line is between them and the description.
    expect([...formLines(behalf, own, "first").roomy]).toEqual(["amount", "fee", "from", "description"]);
  });

  it("has them share lines where there is not, and says which field sits beside the day", () => {
    const s = formLines(spending, own);
    expect([...s.close]).toEqual(["category", "item", "description", "from", "date", "covers"]);
    expect(s.beside("date")).toBe("covers");
    expect(formLines(sent, own).beside("date")).toBe("more");
    expect(formLines(behalf, own, "first").beside("date")).toBe("notes");
    expect(formLines(["amount", "fee", "from", "to", "description", "date", "more"], own).beside("date")).toBe("description");
  });

  it("a field with a line of its own has nothing beside it", () => {
    expect(formLines(spending, own).beside("more")).toBeUndefined();
    expect(formLines(["amount", "from", "date"], own).beside("date")).toBeUndefined();
  });
});
