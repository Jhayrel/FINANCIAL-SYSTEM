/**
 * The assistant learns from cards the owner corrects and then saves.
 *
 * Settings said "Nothing yet" after weeks of corrections, because a change
 * made on the card or in the form was never kept, and a wallet correction
 * was kept against the wallet's own name and thrown away on reading.
 */

import { describe, expect, it } from "vitest";

import { correctionsFrom, taughtFor } from "./aiLog";
import { emptyDraft, type Draft } from "./entry";
import { REFERENCE } from "./eval/corpus";
import { describedAs, lessonKey, lessonsFrom } from "./learning";

const card = (over: Partial<Draft>): Draft => ({ ...emptyDraft("2026-09-10"), flow: "Spending", category: "Spending", amount: 28500, ...over });
const items = [...REFERENCE.spendingTypes.map((s) => s.name), ...REFERENCE.bills, ...REFERENCE.subscriptions, ...REFERENCE.revenueCategories];
const wallets = [...REFERENCE.wallets, ...REFERENCE.savings];

describe("what a saved correction teaches", () => {
  it("keys a lesson on the words that name the thing, not the figure, the day or the wallet", () => {
    expect(lessonKey("jollibee 285 today using gcash", REFERENCE)).toBe("jollibee");
    expect(lessonKey("I paid 500 yesterday from maya", REFERENCE)).toBe("");
    // How it was said is not what it was (3 November 2026).
    expect(lessonKey("I deposited 1500 to my maya already", REFERENCE)).toBe("");
    expect(lessonKey("paid 100 for food na", REFERENCE)).toBe("food");
  });

  it("learns an item changed on the card, and uses it on the next sentence with those words", () => {
    const lessons = lessonsFrom(card({ item: "Treat", fromWallet: "Gcash" }), card({ item: "Food", fromWallet: "Gcash" }), "jollibee 285 today using gcash", REFERENCE);
    expect(lessons).toHaveLength(1);
    expect(lessons[0]).toMatchObject({ action: "edited", field: "item", proposed: "jollibee", corrected: "Food" });
    const learned = correctionsFrom(lessons, "item", items);
    expect(taughtFor("jollibee 350 cash", learned)).toBe("Food");
  });

  it("learns a wallet, which the old record threw away", () => {
    const lessons = lessonsFrom(card({ item: "Food", fromWallet: "Maya" }), card({ item: "Food", fromWallet: "Gcash" }), "lunch at the canteen 120", REFERENCE);
    const learned = correctionsFrom(lessons, "fromWallet", wallets);
    expect(taughtFor("canteen lunch 95", learned)).toBe("Gcash");
  });

  it("learns nothing from a card saved as it was read, or from a sentence that is only an item's own name", () => {
    expect(lessonsFrom(card({ item: "Food" }), card({ item: "Food" }), "jollibee 285", REFERENCE)).toEqual([]);
    expect(lessonsFrom(card({ item: "Treat" }), card({ item: "Food" }), "food 285", REFERENCE)).toEqual([]);
  });
});

describe("lessonKey drops a whole account name (14 December 2026 chat run)", () => {
  const ref = { ...REFERENCE, wallets: ["Cash", "Wallet B"], savings: [], credits: [] };
  it("leaves no one-letter part of a wallet behind", () => {
    expect(lessonKey("received 2000 salary wallet b", ref)).toBe("salary");
    expect(lessonKey("transfer 500 from wallet b to cash fee 15", ref)).not.toMatch(/\bb\b/);
  });
});

describe("a card's description leaves out the words of the telling (21 December 2026 chat run)", () => {
  it("keeps the thing and drops how it was told", () => {
    expect(describedAs("forgot to tell you snacks 40 cash", REFERENCE)).toBe("snacks");
    expect(describedAs("spnt foood 50", REFERENCE)).toBe("foood");
    expect(describedAs("put 200 in savings", REFERENCE)).toBe("");
    expect(describedAs("pls add 30 load", REFERENCE)).toBe("load");
  });

  it("keeps the small words between the ones it keeps, and a name's capital", () => {
    expect(describedAs("90 snacks from cash for the kids at the big park", REFERENCE)).toBe("snacks for the kids at the big park");
    expect(describedAs("Lunch with Ana 200 from cash yesterday", REFERENCE)).toBe("lunch with Ana");
    expect(describedAs("bought shoes for 500 for my kid from cash", REFERENCE)).toBe("shoes for my kid");
    expect(describedAs("snacks at 7 eleven 80 cash", REFERENCE)).toBe("snacks at 7-Eleven");
    expect(describedAs("spent 340 on snacks for my grandma's birthday", REFERENCE)).toBe("snacks for my grandma's birthday");
    expect(describedAs("purchased a scented candle today 109 cash", REFERENCE)).toBe("scented candle");
    // Nothing of the account, the figure or the day comes with them.
    expect(describedAs("milk tea 120 from cash on aug 12", REFERENCE)).toBe("milk tea");
  });

  it("leaves the lesson key alone, so what was learned still matches", () => {
    expect(lessonKey("forgot to tell you snacks 40 cash", REFERENCE)).toBe("forgot tell you snacks");
  });
});
