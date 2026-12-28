import { describe, expect, it } from "vitest";

import { emptyDraft, type Draft } from "./entry";
import { formatMoney } from "./money";
import { whichPaid, whichPaidQuestion, type PaidCard } from "./whichPaid";

const spend = (cardId: string, amount: number, fromWallet: string, guessed = true, more: Partial<Draft> = {}): PaidCard => ({
  cardId,
  guessed,
  draft: { ...emptyDraft("2026-05-20"), flow: "Spending", category: "Spending", item: "Drinks", description: "drinks", amount: amount * 100, fromWallet, ...more },
});
const held: Readonly<Record<string, number>> = { Cash: 340_00, "Wallet A": 3000_00, "Wallet B": 500_00, Empty: 0 };
const wallets = Object.keys(held);
const balance = (w: string): number => held[w] ?? 0;

describe("which account paid", () => {
  it("is asked once for every card whose guess cannot hold them", () => {
    const got = whichPaid([spend("a", 150, "Cash", false), spend("b", 899, "Cash"), spend("c", 1000, "Cash")], wallets, balance);
    expect(got?.cardIds).toEqual(["b", "c"]);
    expect(got?.choices.map((c) => c.name)).toEqual(["Wallet A", "Cash"]);
    expect(whichPaidQuestion(got!, formatMoney)).toBe("Which account paid for these 2, ₱1,899.00 in all? You did not say, and Cash has only ₱340.00.");
  });

  it("names the one card when there is one", () => {
    const got = whichPaid([spend("b", 899, "Cash")], wallets, balance);
    expect(whichPaidQuestion(got!, formatMoney)).toBe("Which account paid the ₱899.00 for drinks? You did not say, and Cash has only ₱340.00.");
  });

  it("offers the accounts that could have paid, and any with money when none could", () => {
    expect(whichPaid([spend("a", 200, "Cash"), spend("b", 400, "Cash")], wallets, balance)?.choices.map((c) => c.name)).toEqual(["Wallet A", "Wallet B", "Cash"]);
    expect(whichPaid([spend("a", 9000, "Cash")], wallets, balance)?.choices.map((c) => c.name)).toEqual(["Wallet A", "Wallet B", "Cash"]);
  });

  it("is not asked when the account can hold them, when it was said, or when money comes in to cover it", () => {
    expect(whichPaid([spend("a", 150, "Cash"), spend("b", 100, "Cash")], wallets, balance)).toBeNull();
    expect(whichPaid([spend("a", 899, "Cash", false)], wallets, balance)).toBeNull();
    const pay: PaidCard = { cardId: "p", guessed: false, draft: { ...emptyDraft("2026-05-20"), flow: "Revenue", category: "Revenue", item: "Salary", amount: 2000_00, toWallet: "Cash" } };
    expect(whichPaid([pay, spend("a", 899, "Cash")], wallets, balance)).toBeNull();
    // With no other account holding anything, there is nothing to pick from.
    expect(whichPaid([spend("a", 899, "Cash")], ["Cash", "Empty"], balance)).toBeNull();
  });
});
