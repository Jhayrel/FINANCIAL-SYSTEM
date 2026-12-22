/** A new category from the chat, on a card to approve (owner, 22 December 2026: "Allow with approval"). Invented lists. */
import { amendKindAdd } from "./kindAdd";
import { describe, expect, it } from "vitest";

import { addKindCard, kindAddedWords, readAddKindAsk } from "./kindAdd";

const lists = {
  bills: ["Water"], subscriptions: ["Disney"], revenueCategories: ["Salary"], stopped: [],
  spendingTypes: [{ name: "Food", remark: "" }, { name: "Transport", remark: "" }],
} as unknown as Parameters<typeof addKindCard>[1];
const others = { accounts: ["Cash"], credits: ["Ana"] };
const said = (s: string) => { const r = readAddKindAsk(s); return r ? `${r.list}:${r.name}` : null; };

describe("reading the request", () => {
  it.each([
    ["add a category called Pets", "spendingTypes:Pets"],
    ["can you create a new category for pets please", "spendingTypes:Pets"],
    ["Add category pets", "spendingTypes:Pets"],
    ["new spending type: Pets", "spendingTypes:Pets"],
    ["I need a new category named Arts and crafts", "spendingTypes:Arts and crafts"],
    ["add Pets as a category", "spendingTypes:Pets"],
    ["add an income category called Freelance", "revenueCategories:Freelance"],
    ["add Freelance as an income category", "revenueCategories:Freelance"],
    ["add netflix to my subscriptions", "subscriptions:Netflix"],
    ["add a bill called Rent", "bills:Rent"],
    ["add Pets as a bill", "bills:Pets"],
    ["magdagdag ka ng category na Pets", "spendingTypes:Pets"],
    ["add a category", "spendingTypes:"],
    ["how do I add an income category?", "revenueCategories:"],
  ])("%s", (message, want) => expect(said(message)).toBe(want));

  it.each([
    "add rent 5000 to my bills", "add 500 food cash", "add a bill for water 300 cash", "add it to my bills", "add this to my subscriptions",
    "add food budget to my categories", "open categories", "show my categories", "what category is this", "change the category to food",
    "add a category for the last entry", "add category limits", "rename the Food category to Meals", "pay water bill", "did I add a category called Pets?",
    "add salary 5000 in Cash", "which category do I spend most on", "add a plan for pets",
  ])("leaves alone: %s", (message) => expect(said(message)).toBeNull());

  it("keeps an entry said in the same breath, to send after", () => {
    const r = readAddKindAsk("add a category called Pets and log 500 dog food cash");
    expect(r).toMatchObject({ name: "Pets", then: "log 500 dog food cash" });
    expect(kindAddedWords("Pets", "spendingTypes", r?.then)).toContain('asked for with it: "log 500 dog food cash"');
  });
});

describe("the card", () => {
  const card = (s: string) => addKindCard(readAddKindAsk(s)!, lists, others, []);
  it("says the name and the list, and that a bare category is taken as spending", () => {
    const c = card("add a category called Pets");
    expect(c).toMatchObject({ action: "Add Pets", add: { list: "spendingTypes", name: "Pets" } });
    expect("words" in c && c.words).toContain("Taken as a kind of spending");
    expect("words" in card("add Netflix to my subscriptions")).toBe(true);
  });
  it("refuses what Settings refuses", () => {
    for (const s of ["add a category called food", "add Disney as a category", "add a category called Cash", "add a category called Ana", "add a category called Transfer"]) expect(card(s), s).toHaveProperty("refused");
  });
  it("warns of a name close to one already there", () => {
    const c = card("add a category called Foods");
    expect("words" in c && c.words).toContain("You already have Food");
  });
});

describe("a category for an entry, and a card still waiting", () => {
  it("adds the category first, then files the entry under it", () => {
    expect(readAddKindAsk("move #0046 to a new category called Snacks")).toMatchObject({ name: "Snacks", list: "spendingTypes", then: "change #0046 to Snacks" });
    expect(readAddKindAsk("put #0045 and #0046 under a new bill called Rent")).toMatchObject({ name: "Rent", list: "bills", then: "change #0045 and #0046 to Rent" });
    expect(readAddKindAsk("move #0046 to Food")).toBeNull();
  });

  it("puts the waiting card right by its name or its list", () => {
    const open = { list: "spendingTypes", name: "Pets" } as const;
    expect(amendKindAdd("rename it to Animals", open)).toMatchObject({ name: "Animals", list: "spendingTypes" });
    expect(amendKindAdd("no, call it Dog care", open)).toMatchObject({ name: "Dog care" });
    expect(amendKindAdd("make it a subscription instead", open)).toMatchObject({ name: "Pets", list: "subscriptions" });
    for (const said of ["make it 300", "rename it to 500", "how much is it", "add it"]) expect(amendKindAdd(said, open), said).toBeNull();
  });
});
