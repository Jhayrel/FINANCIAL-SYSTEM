import { describe, expect, it } from "vitest";

import { personIn } from "./debtFill";
import { asksAboutThat } from "./entryAbout";
import { addsIt, kindNameIn, readAddKindAsk, readMoveToUnknown, readNamelessKind } from "./kindAdd";
import { centavosInWords, numbersInWords } from "./numberWords";
import { askAmountWords } from "./planIntent";
import { asksBiggestDay } from "./pickAsk";
import { readEntry } from "./readEntry";
import { REFERENCE } from "./eval/corpus";

/** Found on 23 December 2026: a change to "a new one" was saved as an entry of one peso, and a name on no list was asked "How much was it?". */

describe("a category with no name yet", () => {
  it("is asked for, with what to do kept", () => {
    expect(readNamelessKind("change my last food entry category to a new one")).toBe("change my last food entry category");
    expect(readNamelessKind("move it to a new category please")).toBe("move it");
    expect(readNamelessKind("move my last food entry to a new one")).toBe("move my last food entry");
    for (const t of ["change the food category to a new name", "change my wallet to a new one", "change the wallet of my last entry to a new one", "add a new category", "move #0045 to a new category called Pets"]) expect(readNamelessKind(t), t).toBeNull();
  });
  it("takes the next words as the name, and nothing that is an answer or a request", () => {
    expect(kindNameIn("Pets")).toBe("Pets");
    expect(kindNameIn("call it pet care")).toBe("Pet care");
    for (const t of ["never mind", "no", "why?", "add 250 food cash", "how much is left"]) expect(kindNameIn(t), t).toBeNull();
  });
  it("is one request once it has a name", () => {
    expect(readAddKindAsk("change my last food entry category to a new category called Pets")).toMatchObject({ name: "Pets", then: "change my last food entry category to Pets" });
    expect(readAddKindAsk("change #0045's category to a new category called Pets")).toMatchObject({ name: "Pets", then: "change #0045's category to Pets" });
  });
});

describe("a change to a category that is on no list", () => {
  const known = ["Food", "Groceries", "Cash", "Home Internet", "Ana"];
  it("says which entries and which name", () => {
    expect(readMoveToUnknown("change all food entries in august to Camping", known)).toEqual({ what: "change all food entries in august", name: "Camping" });
    expect(readMoveToUnknown("move #0955 to pet care", known)).toEqual({ what: "move #0955", name: "Pet care" });
    expect(readMoveToUnknown("change #0955's category to Camping", known)).toEqual({ what: "change #0955's category", name: "Camping" });
    expect(readMoveToUnknown("move #0045 and #0046 to Camping", known)).toEqual({ what: "move #0045 and #0046", name: "Camping" });
  });
  it("leaves every other change alone", () => {
    for (const t of ["change all food entries in august to groceries", "move #0955 to the bin", "change #0955 to yesterday", "change #0955 to 250", "change my last food entry to cash", "change the description of #0955 to lunch", "move #0955 to paid", "change #0955 to internet"])
      expect(readMoveToUnknown(t, known), t).toBeNull();
  });
  it("adds it on a yes, or by its own button", () => {
    expect(addsIt("yes", "Camping")).toBe("Camping");
    expect(addsIt("Add Camping as a category", "Camping")).toBe("Camping");
    expect(addsIt("groceries", "Camping")).toBeNull();
    expect(addsIt("yes", undefined)).toBeNull();
  });
});

describe("small words read for what they are", () => {
  it("one is a thing, unless pesos are said", () => {
    expect(numbersInWords("change it to a new one")).toEqual([]);
    expect(numbersInWords("the last one")).toEqual([]);
    expect(centavosInWords("one peso")).toBe(100);
    expect(numbersInWords("one hundred and twenty")).toEqual([120]);
  });
  it("a thing got for a price is bought, and money got came in", () => {
    const flow = (t: string) => readEntry(t, [], REFERENCE, "2026-08-29").draft?.flow;
    expect(flow("got a new phone case for 250 cash")).toBe("Spending");
    expect(flow("got 2 shirts for 500 cash")).toBe("Spending");
    expect(flow("got a refund for 300 cash")).toBe("Revenue");
    expect(flow("got 300 for lunch cash")).toBe("Revenue");
  });
  it("one fact of the entry just shown", () => {
    for (const t of ["which wallet", "when", "how much", "what category", "from where"]) expect(asksAboutThat(t), t).toBe(true);
    for (const t of ["which wallet has the most", "how much is left", "when is my next bill"]) expect(asksAboutThat(t), t).toBe(false);
  });
  it("lent and then a name", () => {
    expect(personIn("lent carl 250 for lunch", ["Cash"])).toBe("Carl");
    expect(personIn("lent 250 cash", ["Cash"])).toBeNull();
  });
  it("a day of one month is a date, and of every week a weekday", () => {
    expect(asksBiggestDay("which day did I spend the most in july")).toBe(true);
    expect(asksBiggestDay("which day do I spend the most")).toBe(false);
    expect(asksBiggestDay("which day of the week do I spend the most this month")).toBe(false);
  });
  it("a plan named by what is done is asked for in words that fit", () => {
    expect(askAmountWords("Visit my friend", "", "2026-08-30", true)).toContain("How much will it cost to visit your friend?");
    expect(askAmountWords("Tuition", "", "2026-08-30", true)).toContain("How much will the tuition be?");
    expect(askAmountWords("My trip", "", "2026-08-30", true)).toContain("How much will My trip be?");
  });
});
