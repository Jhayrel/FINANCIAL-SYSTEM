import { describe, expect, it } from "vitest";
import { cardEqualTo, pastedCard, pastedCardWords } from "./pastedCard";

const CARD = "Here is what you made\nOctober 2026\nNow\nNew\nSpending\n₱0.00\n₱9,000.00\nBills and subscriptions\n₱100.00\n₱1,200.00\nTotal\n₱100.00\n₱10,200.00\nUp ₱10,100.00";

describe("a card pasted back in", () => {
  it("is read as the card, by its own headings", () => {
    expect(pastedCard(CARD)).toEqual({ month: "2026-10", rows: [{ label: "Spending", now: 0, next: 900000 }, { label: "Bills and subscriptions", now: 10000, next: 120000 }, { label: "Total", now: 10000, next: 1020000 }] });
    expect(pastedCardWords(pastedCard(CARD)!).says).toEqual(["Set my total budget for October 2026 to 10200"]);
    expect(pastedCardWords(pastedCard(CARD)!).words).toContain("nothing was added to the ledger");
  });
  it("leaves entries on their lines alone", () => {
    expect(pastedCard("lunch 90 cash\nbus 20 cash\nwater 30\nnow\nsnack 15")).toBeNull();
    expect(pastedCard("Now I want a new budget for food 500")).toBeNull();
  });
  it("makes the budget card that is equal to a figure", () => {
    const card = pastedCard(CARD);
    expect(cardEqualTo("Make me a card equal to that 8000", card, "2026-11")).toBe("set my total budget for October 2026 to 8000");
    expect(cardEqualTo("make a budget card for 8k", null, "2026-11")).toBe("set my total budget for November 2026 to 8000");
    expect(cardEqualTo("make me a card for lunch 90", card, "2026-11")).toBeNull();
    expect(cardEqualTo("make me a card equal to 8000", null, "2026-11")).toBeNull();
  });
});
