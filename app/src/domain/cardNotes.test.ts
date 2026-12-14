/** The notes under a card follow what the card says now (`cardNotes.ts`). */
import { describe, expect, it } from "vitest";

import { currentNotes } from "./cardNotes";

describe("the notes under a card", () => {
  it("drops a wallet note once the card names another wallet", () => {
    const notes = ["Paid from Cash, which is where 13 of these came from.", "From Wallet B instead."];
    expect(currentNotes(notes, { item: "Food", fromWallet: "Wallet B" })).toEqual(["From Wallet B instead."]);
    expect(currentNotes(notes, { item: "Food", fromWallet: "Cash" })).toEqual(["Paid from Cash, which is where 13 of these came from."]);
  });

  it("drops an older change of wallet once a later one moves it again", () => {
    const notes = ["From Wallet B instead.", "From Cash instead."];
    expect(currentNotes(notes, { item: "Food", fromWallet: "Cash" })).toEqual(["From Cash instead."]);
  });

  it("drops a destination note once the card goes elsewhere, and keeps notes about other things", () => {
    const notes = ["Into Savings Bank: it took in ₱100.00 on another card here. Change it if that was other money.", "Into Wallet A instead.", "Dated today."];
    expect(currentNotes(notes, { item: "", toWallet: "Wallet A" })).toEqual(["Into Wallet A instead.", "Dated today."]);
  });
});
