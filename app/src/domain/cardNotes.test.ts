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

describe("the changes said under a card are the ones it still has", () => {
  const card = { item: "Transport", date: "2026-08-28", fromWallet: "Cash", toWallet: "Wallet A", fee: 0 };

  it("says the last change to each part, and none that was changed again", () => {
    expect(currentNotes(["To Wallet B instead.", "From Wallet A to Cash instead.", "From Cash to Wallet A instead."], { ...card, item: "", flow: "Transfer" })).toEqual(["From Cash to Wallet A instead."]);
    expect(currentNotes(["Fee set to PHP 15.00.", "Fee taken off."], card)).toEqual(["Fee taken off."]);
    expect(currentNotes(["Dated August 27, 2026. From Wallet B instead.", "Dated August 28, 2026."], card)).toEqual(["Dated August 28, 2026."]);
  });

  it("leaves the figure to the line that says the old one and the new", () => {
    expect(currentNotes(["Dated August 28, 2026. Amount changed.", "Changed on the card from ₱120.00 to ₱150.00."], card)).toEqual(["Dated August 28, 2026.", "Changed on the card from ₱120.00 to ₱150.00."]);
  });

  it("drops a count of a kind it is no longer booked as", () => {
    expect(currentNotes(["Booked as Load, which you have used 41 times.", "Paid from Cash, which is where 22 of these came from.", "Transport instead."], card)).toEqual(["Transport instead."]);
    expect(currentNotes(["Booked as Transport, which you have used 41 times.", "Paid from Cash, which is where 22 of these came from."], card)).toHaveLength(2);
  });
});
