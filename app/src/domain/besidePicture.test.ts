import { describe, expect, it } from "vitest";
import { besidePicture, feeFromOwed } from "./besidePicture";
import { emptyDraft, type Draft } from "./entry";
import type { Proposal } from "./proposal";
import { readEntry } from "./readEntry";
import { kindInstead } from "./saidUnder";
import { LISTS, ROWS, TODAY } from "./smallLedger.testkit";

const LISTS2 = { ...LISTS, spendingTypes: [...LISTS.spendingTypes, { name: "Random needs", remark: "" }] };
const card = (over: Partial<Draft>, sourceRef: string): Proposal => ({ draft: { ...emptyDraft(TODAY), flow: "Spending", category: "Spending", ...over }, confidence: "high", sourceRef, adjustments: [] });
const NOTE = "The Bank Loan is in the other photo. Also the 640 something is what i used for gas but dont use the category gas use other needs. Also i gas 250 today in my motorcycle";

describe("words typed beside a picture", () => {
  const cards = [
    card({ amount: 64_000, item: "Gas", fromWallet: "Wallet B" }, "one.jpg, user message"),
    card({ amount: 25_000, item: "Gas", fromWallet: "Wallet A", description: "motorcycle" }, "two.jpg, user message"),
    card({ amount: 64_051, item: "Gas", fromWallet: "Wallet A", description: "Station" }, "two.jpg line 2"),
  ];
  const out = besidePicture(cards, NOTE, ROWS, LISTS2, TODAY);

  it("a figure said loosely is the picture's row, not a second card", () => {
    expect(out.map((p) => p.draft.amount)).toEqual([25_000, 64_051]);
  });

  it("the row takes the kind asked for, never the one refused", () => {
    expect(out[1]!.draft.item).toBe("Random needs");
    expect(out[1]!.adjustments).toContain("Filed as Random needs, as you said.");
  });

  it("a typed entry that names no account does not take the picture's", () => {
    const usual = readEntry("i gas 250 today in my motorcycle", ROWS, LISTS2, TODAY).draft.fromWallet;
    expect(out[0]!.draft.fromWallet).toBe(usual);
    expect(out[0]!.draft.fromWallet).not.toBe("Wallet A");
  });

  it("an account the words do name stays", () => {
    const one = besidePicture([cards[1]!, cards[2]!], "i gas 250 today wallet a", ROWS, LISTS2, TODAY);
    expect(one[0]!.draft.fromWallet).toBe("Wallet A");
  });

  it("two different amounts are two entries", () => {
    const two = besidePicture([card({ amount: 45_000, item: "Gas" }, "one.jpg, user message"), cards[2]!], "gas 450 cash", ROWS, LISTS2, TODAY);
    expect(two).toHaveLength(2);
  });
});

describe("the lender's fee, from what its screen says is owed", () => {
  const draw = card({ flow: "Debt", item: "Pay Later", debtId: "later", debtEffect: "draw", amount: 200_000, toWallet: "Wallet A", category: "" }, "two.jpg line 4");
  const owed = (amount: number) => [{ account: "Pay Later", amount }];
  it("goes on the borrowing's card, and says where it came from", () => {
    const [p] = feeFromOwed([draw], owed(215_000), ROWS);
    expect(p!.draft.charges).toBe(15_000);
    expect(p!.adjustments[0]).toContain("₱150.00");
  });
  it("is left alone when it agrees, is less, or is too much to be a fee", () => {
    for (const amount of [200_000, 180_000, 300_000]) expect(feeFromOwed([draw], owed(amount), ROWS)[0]!.draft.charges ?? 0).toBe(0);
  });
});

describe("the kind they refused", () => {
  it.each([
    ["used it as gas but dont use the category gas use repairs", "Gas", "Repairs"],
    ["300 on the bike, not gas but repairs", "Gas", "Repairs"],
    ["don't file it under Food, put it in Pets", "Food", "Pets"],
    ["don't use the category gas", "Gas", ""],
  ])("%s", (said, refused, name) => {
    expect(kindInstead(said, LISTS2)).toMatchObject({ refused, name });
  });
  it.each(["don't use my card", "i did not eat food today", "do not forget the gas", "not sure about food"])("%s refuses no kind", (said) => {
    expect(kindInstead(said, LISTS2)).toBeNull();
  });
  it("is followed for a typed entry too", () => {
    expect(readEntry("i spent 300 for my motorcycle cash but dont use the category gas use repairs", ROWS, LISTS2, TODAY).draft).toMatchObject({ item: "Repairs", amount: 30_000, fromWallet: "Cash" });
    expect(readEntry("250 gas cash dont use gas", ROWS, LISTS2, TODAY).draft.item).not.toBe("Gas");
  });
});
