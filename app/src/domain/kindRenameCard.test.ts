import { describe, expect, it } from "vitest";

import { kindImpact, renameInLists } from "./kindRename";
import { amendRename, asksAnotherList, kindRenamedWords, listHolding, renameKindCard, renameOf, saysTheName, wantsOldName } from "./kindRenameCard";
import { readSettingsAsk } from "./settingsAsk";
import { LISTS, ROWS, TODAY } from "./smallLedger.testkit";
import type { Transaction } from "./types";

/** 24 December 2026: asked whether the chat may rename a category after a card is approved, the owner said "Allow renaming". */
const lists = { ...LISTS, stopped: [] };
const impact = (name: string, over: { binned?: readonly Transaction[]; settings?: object } = {}) =>
  kindImpact(name, { live: ROWS, binned: over.binned ?? [], budgets: {}, settings: { ...LISTS, stopped: [], plans: [], allocations: [], ...over.settings } as unknown as Parameters<typeof kindImpact>[1]["settings"] }, TODAY);
const OPEN = { list: "spendingTypes", from: "Food", to: "Meals" } as const;

describe("a category renamed on a card", () => {
  it("finds the list a name is on, whatever its case", () => {
    expect(listHolding(lists, "food")).toBe("spendingTypes");
    expect(listHolding(lists, "Water")).toBe("bills");
    expect(listHolding(lists, "Disney")).toBe("subscriptions");
    expect(listHolding(lists, "Salary")).toBe("revenueCategories");
    expect(listHolding(lists, "Boats")).toBeNull();
  });

  it("says what takes the new name before anything changes", () => {
    const card = renameKindCard(OPEN, impact("Food", { binned: [ROWS.find((t) => t.item === "Food")!] }));
    expect(card.rows.map((r) => `${r.label}: ${r.value}`)).toEqual(["Now: Food", "New: Meals", "On: Spending types", "Entries: 5 entries, and 1 in the bin"]);
    expect(card.action).toBe("Rename to Meals");
    expect(card.words).toContain("Amounts, dates and balances stay");
    expect(renameKindCard({ ...OPEN, from: "Pets", to: "Animals" }, impact("Pets")).rows).toContainEqual({ label: "Entries", value: "None use it yet" });
  });

  it("is read back from its rows, so one kept in the record can still be changed back", () => {
    expect(renameOf(renameKindCard(OPEN, impact("Food")).rows)).toEqual(OPEN);
    expect(renameOf([{ label: "Name", value: "Pets" }, { label: "Goes on", value: "Spending types" }])).toBeNull();
  });

  it("changes the name in its place on the list, and nothing else on it", () => {
    const after = renameInLists(lists as unknown as Parameters<typeof renameInLists>[0], "spendingTypes", "Food", "Meals").spendingTypes!;
    expect(after.map((k) => k.name)).toEqual(LISTS.spendingTypes.map((k) => (k.name === "Food" ? "Meals" : k.name)));
  });

  it("takes another name for the open card, and leaves everything else alone", () => {
    for (const [said, name] of [["call it Dining instead", "Dining"], ["no, Dining", "Dining"], ["make it Eating out", "Eating out"], ["actually rename it to dining", "Dining"], ["Dining instead", "Dining"], ["the name should be Dining", "Dining"]] as const) expect(amendRename(said, OPEN), said).toBe(name);
    for (const said of ["yes", "no", "cancel", "no, leave it", "why?", "lunch 120 cash", "add 50 coffee", "what will change", "call it Meals", "no thanks", "wait, not now"]) expect(amendRename(said, OPEN), said).toBeNull();
    expect(asksAnotherList("make it a bill", OPEN)).toBe("bills");
    expect(asksAnotherList("call it Dining", OPEN)).toBeNull();
  });

  it("says what was done, in numbers", () => {
    expect(kindRenamedWords(OPEN, { entries: 5, binned: 1, limitMonths: 2, usedBy: ["the plan \u201cParty\u201d"] })).toBe("**Food** is **Meals** now, on every screen: 6 entries, its limits and the plan \u201cParty\u201d carry the new name. No amount, date or balance changed.");
    expect(kindRenamedWords(OPEN, { entries: 0, binned: 0, limitMonths: 0, usedBy: [] })).toBe("**Food** is **Meals** now, on every screen. No amount, date or balance changed.");
  });

  it("hears the old name asked back", () => {
    for (const said of ["change it back", "put the old name back", "undo the rename", "use the old name", "please change the name back", "rename it back"]) expect(wantsOldName(said), said).toBe(true);
    for (const said of ["put it back in the bin", "change it", "bring back my food entry", "undo", "how much did I get back"]) expect(wantsOldName(said), said).toBe(false);
    expect(saysTheName("put the old name back")).toBe(true);
    expect(saysTheName("change it back")).toBe(false);
  });
});

describe("the new name as it was said", () => {
  const names = { kinds: LISTS.spendingTypes.map((k) => k.name), accounts: LISTS.wallets };
  it("leaves out why, and takes a new spelling of the same letters", () => {
    expect(readSettingsAsk("rename the category food to meals please, it's misspelled", names)?.to).toBe("Meals");
    expect(readSettingsAsk("rename food to meals because it is wrong", names)?.to).toBe("Meals");
    expect(readSettingsAsk("rename food to FOOD", names)).toMatchObject({ act: "rename", name: "Food", to: "FOOD" });
    expect(readSettingsAsk("rename food to food", names)).toMatchObject({ act: "rename", name: "Food", to: "" });
  });
});
