import { describe, expect, it } from "vitest";

import { formatMoney } from "./money";
import { oweReply, readOweSaid } from "./oweSaid";

describe("who owes whom, said as a fact", () => {
  it("is read with the name, the figure and the side", () => {
    expect(readOweSaid("ben owes me 200")).toEqual({ who: "ben", mine: false, amount: 20_000, what: "", side: "theirs" });
    expect(readOweSaid("Ana still owes me 1,500 pesos for lunch")).toMatchObject({ who: "Ana", amount: 150_000, what: "lunch" });
    expect(readOweSaid("my brother owes me 500")).toMatchObject({ who: "brother", mine: true });
    expect(readOweSaid("i owe dan 300")).toMatchObject({ who: "dan", side: "mine" });
  });
  it("is not a question, a supposing, or nobody named", () => {
    for (const t of ["who owes me 200", "does ben owe me 200?", "if ben owes me 200", "someone owes me 200", "how much does ana owe me", "ben owes me", "i owe dan 300 for lunch", "lent ben 200"]) expect(readOweSaid(t), t).toBeNull();
  });
});

describe("held to the record", () => {
  const said = readOweSaid("ana owes me 200")!;
  it("needs nothing when they agree", () => {
    expect(oweReply(said, { name: "Ana", amount: 20_000 }, formatMoney)).toMatchObject({ says: [], card: null });
  });
  it("tells the other figure, and the step that makes them agree", () => {
    const more = oweReply(said, { name: "Ana", amount: 60_000 }, formatMoney);
    expect(more.words).toBe("**On record Ana owes you ₱600.00**, ₱400.00 more than that. If some was paid back, add it.");
    expect(more.says).toEqual(["Ana paid me back 400"]);
    expect(oweReply(said, { name: "Ana", amount: 15_050 }, formatMoney).says).toEqual(["Lent Ana 49.50"]);
    expect(oweReply(readOweSaid("i owe dan 300")!, { name: "Dan", amount: 10_000 }, formatMoney).says).toEqual(["Borrowed 200 from Dan"]);
  });
  it("is the card for lending it when nothing is on record", () => {
    expect(oweReply(readOweSaid("carl owes me 250 for lunch")!, null, formatMoney).card).toBe("lent carl 250 for lunch");
    expect(oweReply(readOweSaid("my brother owes me 500")!, null, formatMoney)).toMatchObject({ card: "lent my brother 500", words: "Nothing on record says your brother owes you. If you lent it, this is the card: pick the account it came from." });
    expect(oweReply(readOweSaid("i owe dan 300")!, { name: "Dan", amount: 0 }, formatMoney).card).toBe("borrowed 300 from dan");
  });
});
