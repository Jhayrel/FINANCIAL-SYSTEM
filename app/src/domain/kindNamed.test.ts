/**
 * A kind the owner names word for word beats the model's guess.
 *
 * "school contribution for thesis and ... for water bottled" came back as
 * two Food cards. The device read School and Food, but only a
 * lone card was ever checked against it (owner, 11 December 2026: "the
 * contribution said its food but school"). Invented figures throughout.
 */

import { describe, expect, it } from "vitest";

import { emptyDraft, type Draft } from "./entry";
import { readEntry, splitEntries } from "./readEntry";
import { kindAsSaid, partsForCards, reconcile } from "./reconcile";
import { kindNamed } from "./readEntry";
import type { ReferenceLists } from "./types";

const reference: ReferenceLists = {
  wallets: ["Gcash", "Maya", "Cash"],
  savings: [],
  bills: ["Globe at Home Wifi"],
  subscriptions: [],
  revenueCategories: ["Allowance"],
  spendingTypes: [
    { name: "Food", remark: "Meals, snacks, drinks" },
    { name: "School", remark: "Fees, projects, supplies" },
    { name: "Treat", remark: "Eating out" },
    { name: "Globe", remark: "Load" },
  ],
  credits: [],
};

const read = (text: string) => readEntry(text, [], reference, "2026-09-06");

const card = (amount: number, item: string): Draft => ({
  ...emptyDraft("2026-09-06"),
  flow: "Spending",
  category: "Spending",
  fromWallet: "Cash",
  item,
  amount,
});

describe("kindNamed", () => {
  it("finds the one kind a sentence names", () => {
    expect(kindNamed("I spent 40 cash school contribution for thesis", "Spending", reference)).toBe("School");
  });

  it("leaves two named kinds to the model", () => {
    expect(kindNamed("I spent 120 yesterday treat food cash", "Spending", reference)).toBe("");
  });

  it("takes the longer name over one inside it", () => {
    expect(kindNamed("paid globe at home wifi 700 from maya", "Spending", reference)).toBe("Globe at Home Wifi");
  });

  it("finds none in words that name no kind", () => {
    expect(kindNamed("I spent 15 for water bottled", "Spending", reference)).toBe("");
  });
});

describe("the model's cards, part by part", () => {
  const message = "I spent 40 cash school contribution for thesis and 15 for water bottled";

  it("puts School back on the card the model filed as Food", () => {
    const parts = splitEntries(message).map(read);
    const cards = [card(4000, "Food"), card(1500, "Food")];
    const paired = partsForCards(cards, parts);
    const fixed = cards.map((c, i) => {
      const notes: string[] = [];
      return { draft: kindAsSaid(c, paired[i]!, notes, reference), notes };
    });
    expect(fixed[0]!.draft.item).toBe("School");
    expect(fixed[0]!.notes).toEqual(["School rather than Food: that is the kind your message named."]);
    // Water names no kind, so the model's Food stands.
    expect(fixed[1]!.draft.item).toBe("Food");
    expect(fixed[1]!.notes).toEqual([]);
  });

  it("pairs two parts of the same figure in turn, and leaves an unmatched card alone", () => {
    const parts = [read("I spent 40 for school"), read("I spent 40 for food")];
    expect(partsForCards([card(4000, ""), card(4000, ""), card(999, "")], parts)).toEqual([parts[0], parts[1], null]);
  });

  it("files a named bill under Bills", () => {
    const notes: string[] = [];
    const fixed = kindAsSaid(card(70000, "Globe"), read("paid globe at home wifi 700 from maya"), notes, reference);
    expect(fixed.item).toBe("Globe at Home Wifi");
    expect(fixed.category).toBe("Bills");
  });
});

describe("one card, one sentence", () => {
  it("takes the kind named over the model's", () => {
    const agreed = reconcile(card(4000, "Food"), read("I spent 40 cash school contribution for thesis"), reference);
    expect(agreed.draft.item).toBe("School");
  });

  it("keeps the model's choice when the sentence names two", () => {
    const agreed = reconcile(card(12000, "Food"), read("I spent 120 yesterday treat food cash"), reference);
    expect(agreed.draft.item).toBe("Food");
  });
});
