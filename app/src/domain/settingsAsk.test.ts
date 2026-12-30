import { describe, expect, it } from "vitest";
import type { Debt } from "./debt";
import { readLineAsk, readSettingsAsk, readSettingsReply } from "./settingsAsk";

const lists = { kinds: ["Food", "Transport", "Self Care", "Home Internet", "Fun", "Salary"], accounts: ["Cash", "Wallet A", "Savings Bank"] };
const read = (s: string, entryOpen = false): string | null => {
  const r = readSettingsAsk(s, { ...lists, entryOpen });
  return r ? [r.act, r.name || (r.unknown ? `?${r.unknown}` : "-"), r.to].filter(Boolean).join(" ") : null;
};

describe("a category's name, however it is said", () => {
  it.each([
    ["Edit the food in settings lets changes the name", "rename Food"],
    ["edit food in settings, change the name", "rename Food"],
    ["i want to change the name of food", "rename Food"],
    ["can you change food's name", "rename Food"],
    ["how do i rename the food category", "rename Food"],
    ["rename food to meals", "rename Food Meals"],
    ["Rename the Food category to Meals", "rename Food Meals"],
    ["change the name of food to Eating out", "rename Food Eating out"],
    ["food should be called meals", "rename Food Meals"],
    ["let's call the food category Meals instead", "rename Food Meals"],
    ["i want food to be named Groceries please", "rename Food Groceries"],
    ["change food category to meals", "rename Food Meals"],
    ["change the name from food to meals", "rename Food Meals"],
    ["the name of home internet is wrong, change it to Fiber", "rename Home Internet Fiber"],
    ["rename my wallet a account to Main", "rename Wallet A Main"],
    ["change the name of cash to Pocket money", "rename Cash Pocket money"],
    ["rename a category", "rename -"],
    ["i want to change a category name", "rename -"],
    ["rename the snacks category to treats", "rename ?snacks"],
    ["edit the food category", "show Food"],
    ["edit food in settings", "show Food"],
    ["remove the food category", "remove Food"],
    ["take food off my categories in settings", "remove Food"],
    ["i don't need the fun category anymore", "remove Fun"],
  ])("%s", (said, want) => expect(read(said)).toBe(want));
});

describe("the same words about something else", () => {
  it.each([
    "edit the food entry",
    "edit food yesterday",
    "change the name of the food entry to lunch",
    "rename the description of #0045 to snacks",
    "change #0046 to transport",
    "change the food to 130",
    "edit food",
    "change food to transport",
    "what is the name of the food place I went to",
    "why is the food category so high",
    "how much is in the food category",
    "I called for food delivery 250 cash",
    "call Ana about the food money",
    "food 120 cash",
    "the food category went up this month",
    "delete the food entries",
    "delete food",
    "set the food category limit to 3000",
    "change my food budget to 5000",
    "bought a name tag 80 cash",
    "change the category to food",
    "I want food",
    "show me the food category",
  ])("%s", (said) => expect(read(said)).toBeNull());

  it("leaves an open entry's category to the entry", () => {
    expect(read("change the food category to transport", true)).toBeNull();
    expect(read("change the category", true)).toBeNull();
    expect(read("change the food category to meals", true)).toBe("rename Food Meals");
  });
});

describe("the reply to the question", () => {
  const food = { name: "Food", what: "kind" } as const;
  const to = (s: string) => { const r = readSettingsReply(s, food, lists); return r && r !== "drop" ? r.to : r; };
  it("takes a name, and only a name", () => {
    expect(to("Meals")).toBe("Meals");
    expect(to("meals")).toBe("Meals");
    expect(to("call it Eating out")).toBe("Eating out");
    expect(to("make it \"Food and drinks\"")).toBe("Food and drinks");
    expect(to("never mind")).toBe("drop");
    for (const s of ["how much is left?", "lunch 120 cash", "show my last 5 entries", "what do you think", "add 50 for ice cream"]) expect(to(s), s).toBeNull();
  });
  it("takes the category when that was asked", () => {
    const any = { name: "", what: "kind" } as const;
    expect(readSettingsReply("food", any, lists)).toMatchObject({ name: "Food", to: "" });
    expect(readSettingsReply("food to meals", any, lists)).toMatchObject({ name: "Food", to: "Meals" });
    expect(readSettingsReply("pizza", any, lists)).toBeNull();
  });
});

describe("a category said that is on no list (23 December 2026)", () => {
  it("is named back, wherever it stands in the sentence", () => {
    for (const s of ["edit the snacks category name", "rename the snacks category", "change the name of my snacks category", "rename my category snacks", "change the category name of snacks"]) {
      expect([s, readSettingsAsk(s, lists)]).toEqual([s, { act: "rename", name: "", what: "kind", to: "", unknown: "snacks" }]);
    }
    for (const s of ["edit the category name", "rename the category name", "rename the category"]) expect([s, readSettingsAsk(s, lists)?.unknown]).toEqual([s, undefined]);
    // What it is to become names no category of theirs, and with an entry open it is that entry's.
    for (const s of ["change its category to a new one", "change the category to snacks"]) expect([s, readSettingsAsk(s, { ...lists, entryOpen: true })]).toEqual([s, null]);
  });
});

describe("a debt line or a person named to change", () => {
  const line = (id: string, name: string, more: object = {}): Debt => ({ id, name, kind: "payable", counterparty: "Acme", counterpartyType: "institution", form: "credit-line", openedDate: "2026-01-01", interestType: "none", interestRate: 0, wallet: "Wallet A", archived: false, ...more }) as Debt;
  const credits = [line("pay", "Pay Later"), line("dan", "Dan", { counterparty: "Dan", counterpartyType: "person", form: "pass-through" }), line("old", "Bank Loan", { archived: true })];
  const read = (t: string, open = false) => {
    const r = readLineAsk(t, credits, open, ["Wallet A", "Wallet B"]);
    return r && [r.act, r.debt.id, r.to];
  };

  it("reads what is done to which line", () => {
    expect(read("archive my pay later")).toEqual(["archive", "pay", ""]);
    expect(read("can you close the Pay Later please")).toEqual(["archive", "pay", ""]);
    expect(read("rename dan to ben cruz")).toEqual(["rename", "dan", "Ben cruz"]);
    expect(read("change Dan's name to Ben")).toEqual(["rename", "dan", "Ben"]);
    expect(read("change the name of pay later to Store Card")).toEqual(["rename", "pay", "Store Card"]);
    expect(read("how do I archive my pay later?")).toEqual(["archive", "pay", ""]);
    expect(read("reopen my bank loan")).toEqual(["reopen", "old", ""]);
    expect(read("remove Dan")).toEqual(["remove", "dan", ""]);
    expect(read("undo the archive of my bank loan")).toEqual(["reopen", "old", ""]);
    expect(read("restore my bank loan")).toEqual(["reopen", "old", ""]);
    expect(read("move my pay later to wallet b")).toEqual(["account", "pay", "Wallet B"]);
  });

  it("leaves entries, questions and money to their own readers", () => {
    for (const t of ["delete dan's 500", "remove the pay later payment", "delete Dan entries", "close the gap with Dan", "I paid pay later", "what is left on pay later", "restore pay later", "move dan to wallet b", "move the pay later payment to wallet b", "rename acme to Main", "remove pay later payment"]) {
      expect([t, read(t)]).toEqual([t, null]);
    }
    // An entry just talked about: "remove Dan" may be about that one.
    expect(read("remove Dan", true)).toBeNull();
  });
});
