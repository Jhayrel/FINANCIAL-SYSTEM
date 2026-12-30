import { describe, expect, it } from "vitest";

import { accountAnswered, liftTold, saidOfEach, saysPaidFrom, tellsCards, toldOfOne, type CardSeen, type TellContext } from "./aboutCards";

const ctx: TellContext = {
  accounts: ["Cash", "Wallet A", "Wallet B", "Savings Bank"],
  kinds: ["Food", "Drinks", "Pets", "Gas", "Gifts", "Random things", "Water", "Netflix", "Allowance", "Camping", "Cash back"],
  asOf: "2026-05-20",
};
const card = (amount: number, words: string, added = false): CardSeen => ({ amount: amount * 100, words, added });
/** Food 150 is saved; drinks 90, allowance 2000, gas 1000 and 10 back are still open. */
const cards = [card(150, "Food food", true), card(90, "Drinks drinks at Burger Palace"), card(2000, "Allowance from my mom"), card(1000, "Gas diesel"), card(10, "Allowance back from Ana")];

const read = (text: string, on: readonly CardSeen[] = cards): string => {
  const told = tellsCards(text, ctx);
  if (!told) return "not about the cards";
  const each = saidOfEach(told, on);
  if (!each) return "no such card";
  return each.map((ws) => ws.map((w) => (w.is === "day" ? w.date : w.name)).join("+") || "-").join(" | ");
};

describe("a reply about the cards on screen", () => {
  it("reads one account for all of them, and another for the one already added", () => {
    expect(read("Thats all wallet b. But the 150 that i allready added is cash")).toBe("Cash | Wallet B | Wallet B | Wallet B | Wallet B");
    expect(read("all of it is from wallet b but the 150 is cash")).toBe("Cash | Wallet B | Wallet B | Wallet B | Wallet B");
    expect(read("everything is wallet b")).toBe("- | Wallet B | Wallet B | Wallet B | Wallet B");
    expect(read("those are all from wallet b")).toBe("- | Wallet B | Wallet B | Wallet B | Wallet B");
    expect(read("all of it is wallet b, the 150 too")).toBe("Wallet B | Wallet B | Wallet B | Wallet B | Wallet B");
    expect(read("the 10 is cash back and the rest is cash")).toBe("- | Cash | Cash | Cash | Cash back");
    expect(read("lahat wallet b po")).toBe("- | Wallet B | Wallet B | Wallet B | Wallet B");
  });

  it("reads the account and the day said together", () => {
    for (const said of ["both wallet b yesterday", "all wallet b yesterday", "both yesterday wallet b"]) expect([said, tellsCards(said, ctx)?.[0]?.what.map((w) => w.is).sort()]).toEqual([said, ["day", "wallet"]]);
  });

  it("leaves out what is excepted", () => {
    expect(read("all wallet b except the first")).toBe("- | - | Wallet B | Wallet B | Wallet B");
    expect(read("all wallet b except for the 90 and the diesel")).toBe("- | - | Wallet B | - | Wallet B");
    expect(read("all wallet b except the 90, that is cash")).toBe("- | Cash | Wallet B | Wallet B | Wallet B");
    expect(read("all wallet b but not the diesel")).toBe("- | Wallet B | Wallet B | - | Wallet B");
  });

  it("knows a card by its amount, its words or its place", () => {
    expect(read("the 1000 is from wallet a")).toBe("- | - | - | Wallet A | -");
    expect(read("the drinks and the diesel are wallet a, the rest is cash")).toBe("- | Wallet A | Cash | Wallet A | Cash");
    expect(read("the first two are cash and the last is wallet a")).toBe("- | Cash | Cash | - | Wallet A");
    expect(read("i used wallet a for the diesel")).toBe("- | - | - | Wallet A | -");
    expect(read("paid the 90 with cash")).toBe("- | Cash | - | - | -");
    expect(read("the third one was yesterday")).toBe("- | - | - | 2026-05-19 | -");
  });

  it("changes the kind, and never to the one it is said not to be", () => {
    expect(read("the diesel is random things not gas")).toBe("- | - | - | Random things | -");
    expect(read("put the diesel under random things")).toBe("- | - | - | Random things | -");
    expect(read("the diesel is not gas, its random things")).toBe("- | - | - | Random things | -");
    expect(read("the 1000 is random things from wallet a yesterday")).toBe("- | - | - | 2026-05-19+Wallet A+Random things | -");
  });

  it("is nothing when a word is left over, when it asks, or when no card is meant", () => {
    for (const no of [
      "wallet b",
      "its wallet b",
      "how much is in wallet b",
      "is it all wallet b?",
      "i paid 300 for camping from wallet b",
      "i spent all my cash on food",
      "all the money my mom gave me is in wallet b",
      "150 food cash",
      "move 500 from wallet a to wallet b",
      "delete the first one",
      "show all wallet b entries",
      "what did i spend on food yesterday",
      "make a chart of all food",
      "set my food budget to 2000",
      "the bank is closed today",
      "all good",
      "thank you",
      "the first one is good",
      "the 150 is wrong",
      "is the 150 already added",
      "the drinks",
      "i already added the 150",
      "all of them are correct",
      "add all",
      "discard the rest",
      "the food was good and the drinks were cheap",
      "wallet b has 500 and cash has 200",
      "the rest of my money is in wallet b and i want to keep it there",
    ]) expect(tellsCards(no, ctx), no).toBeNull();
    expect(read("the 777 is wallet b")).toBe("no such card");
    expect(read("the laptop is wallet b")).toBe("no such card");
  });

  it("takes an account alone as the answer to which one paid", () => {
    for (const yes of ["wallet b", "its wallet b", "from Wallet B po", "all wallet b", "paid with wallet b"]) expect(accountAnswered(yes, ctx), yes).toBe("Wallet B");
    for (const no of ["food", "wallet b 500", "is it wallet b?", "the drinks are wallet b", "move it to wallet b tomorrow"]) expect(accountAnswered(no, ctx), no).toBeNull();
  });

  it("knows an account that paid from one only named", () => {
    expect(saysPaidFrom("yesterday using my cash: 90 drinks, 1000 diesel", "Cash")).toBe(true);
    expect(saysPaidFrom("90 drinks. i received cash back 10", "Cash")).toBe(false);
    expect(saysPaidFrom("90 drinks from wallet a", "Wallet B")).toBe(false);
  });

  it("means the open card before a saved one of the same amount", () => {
    const two = [card(150, "Food food", true), card(150, "Drinks coffee")];
    expect(read("the 150 is wallet a", two)).toBe("- | Wallet A");
    expect(read("the 150 i already added is wallet a", two)).toBe("Wallet A | -");
    // None saved here: its card is still open.
    expect(read("all wallet b but the 90 i already added is cash")).toBe("- | Cash | Wallet B | Wallet B | Wallet B");
  });
});

describe("what is said inside a message of entries", () => {
  const lifted = (text: string): readonly [string, string] | null => {
    const got = liftTold(text, ctx);
    if (!got) return null;
    return [got.rest, got.told.map((t) => `${t.who.map((w) => (w.by === "said" ? `<${w.text}>` : w.by)).join(",")}=${t.what.map((w) => (w.is === "day" ? w.date : w.name)).join("+")}`).join("; ")];
  };

  it("takes the statements out and keeps every entry", () => {
    expect(lifted("This is all yesterday. I spent 150 on food. I bought diesel 1000. This is random things not as gas. My mom gave me 2000")).toEqual([
      "I spent 150 on food. I bought diesel 1000. My mom gave me 2000",
      "all=2026-05-19; said".replace("said", "<I bought diesel 1000.>=Random things"),
    ]);
    expect(lifted("i spent 1000 on diesel, this is random things not gas")).toEqual(["i spent 1000 on diesel", "<i spent 1000 on diesel>=Random things"]);
    expect(lifted("1000 diesel, random things not as gas")).toEqual(["1000 diesel", "<1000 diesel>=Random things"]);
    expect(lifted("1000 diesel for the van but put it in random things")).toEqual(["1000 diesel for the van", "<1000 diesel for the van>=Random things"]);
    expect(lifted("1000 diesel. file it under random things")).toEqual(["1000 diesel", "<1000 diesel.>=Random things"]);
    expect(lifted("spent 90 on drinks, 1000 on diesel. the diesel is random things not gas")).toEqual(["spent 90 on drinks, 1000 on diesel", "words=Random things"]);
    expect(lifted("spent 90 on drinks and 1000 on diesel. all from wallet b")).toEqual(["spent 90 on drinks and 1000 on diesel", "all=Wallet B"]);
  });

  it("leaves alone what is an entry, a question or a word of its own", () => {
    for (const no of [
      "spent 90 on drinks, 1000 on diesel from cash",
      "i bought a phone. it is 5000",
      "i paid 500 to Ana, this is for lunch",
      "yesterday i spent 150 on food and 90 on drinks",
      "transferred 500 from wallet a to wallet b",
      "how much is my food. is this all cash?",
      "1000 diesel wallet a",
      "i received 2000 from my mom in wallet b",
      "all from wallet b",
    ]) expect(lifted(no), no).toBeNull();
  });

  it("reaches each card by what was said of it", () => {
    const got = liftTold("This is all yesterday from wallet b. 90 drinks. 1000 diesel. This is random things not as gas. 10 back from Ana", ctx)!;
    const of = (c: CardSeen): string => toldOfOne(got.told, c, 0, 1).map((w) => (w.is === "day" ? w.date : w.name)).join("+");
    expect(of(card(90, "Drinks drinks"))).toBe("2026-05-19+Wallet B");
    expect(of(card(1000, "Gas diesel"))).toBe("2026-05-19+Wallet B+Random things");
    expect(of(card(10, "Allowance back from Ana"))).toBe("2026-05-19+Wallet B");
  });
});
