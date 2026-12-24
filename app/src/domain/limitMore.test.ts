/** Limits beyond what is set (23 December 2026 sweep). */
import { describe, expect, it } from "vitest";

import { nothingToLower, readBudgetAsk } from "./budgetAsk";
import { carryOn } from "./carryOn";
import { asksOverAnywhere, limitAgain, limitIfWords, limitOffer, limitSetIn, overAnywhereWords, readLimitIf, usualMonthOf } from "./limitMore";
import { monthAllocations } from "./monthAllocation";
import { DEBTS, LISTS, ROWS, TODAY } from "./smallLedger.testkit";

const KINDS = LISTS.spendingTypes.map((k) => k.name);

describe("a limit only supposed", () => {
  it("reads the kind and the figure", () => {
    expect(readLimitIf("how much would be left of a 2500 food limit", KINDS)).toEqual({ kind: "Food", limit: 250_000 });
    expect(readLimitIf("what if my food limit was 2.5k?", KINDS)).toEqual({ kind: "Food", limit: 250_000 });
    expect(readLimitIf("if I limit self care to 300 how much is left", KINDS)).toEqual({ kind: "Self Care", limit: 30_000 });
    expect(readLimitIf("is a 3000 food budget enough", KINDS)).toEqual({ kind: "Food", limit: 300_000 });
  });
  it("leaves an order to set one, and a question with no figure or kind", () => {
    for (const said of ["limit food to 2500", "raise my food limit by 500", "how much is left of my food limit", "would a 2500 limit be enough", "should I limit food"]) expect(readLimitIf(said, KINDS), said).toBeNull();
  });
  it("is held to what is spent and to a usual month", () => {
    const usual = usualMonthOf("Food", ROWS, DEBTS, TODAY);
    // June 300.00 and July 561.00: the middle of the two.
    expect(usual).toEqual({ value: 43_050, months: 2 });
    expect(limitIfWords({ kind: "Food", limit: 10_000 }, { spent: 12_000, usual, set: null, asOf: TODAY })).toBe(
      "**It would already be ₱20.00 over.** Food is at ₱120.00 in August 2026 so far, against ₱100.00. A usual month of it is ₱430.50, so ₱100.00 means spending ₱330.50 less a month. No limit is set on it now.",
    );
    expect(limitIfWords({ kind: "Food", limit: 50_000 }, { spent: 12_000, usual, set: 60_000, asOf: TODAY })).toBe(
      "**₱380.00 would be left.** Food is at ₱120.00 in August 2026 so far, of ₱500.00. A usual month of it is ₱430.50, so that limit holds one with ₱69.50 to spare. The limit set now is ₱600.00.",
    );
  });
});

describe("a limit that is not there", () => {
  it("offers one at the usual month, and never sets it", () => {
    expect(limitOffer("Food", ROWS, DEBTS, TODAY)).toEqual({ words: "A usual month of Food is ₱430.50, going by the last 2 full months.", button: { label: "Limit Food to ₱450.00", words: "limit food to 450" } });
    expect(limitOffer("Pets", ROWS, DEBTS, TODAY)).toEqual({ words: "", button: null });
  });
  it("cannot be raised by a figure", () => {
    const read = (said: string) => readBudgetAsk(said, LISTS, TODAY, []);
    const raise = "raise my food limit by 500";
    expect(nothingToLower(read(raise)!, raise, {})).toBe('Food has no limit in August 2026, so there is nothing to raise. To set one, say "limit food to" and the figure.');
    for (const said of ["raise my food limit to 5000", "limit food to 500"]) expect(nothingToLower(read(said)!, said, {}), said).toBeNull();
  });
});

describe("whether anything is over", () => {
  it("hears it however it is said", () => {
    for (const said of ["am I over on anything", "is anything over", "did I go over any limit?", "am I over budget on anything", "which ones are over", "am I over anywhere this month", "is there anything over its limit"]) expect(asksOverAnywhere(said), said).toBe(true);
    for (const said of ["am I over budget", "is it over", "did I go over my food limit", "is anything due", "am I over 5000", "what is left over"]) expect(asksOverAnywhere(said), said).toBe(false);
  });
  it("names what is over and by how much, or that nothing is, and what was checked", () => {
    const allocations = monthAllocations(undefined, ROWS, "2026-08", TODAY);
    const say = (o: Partial<Parameters<typeof overAnywhereWords>[0]>): string => overAnywhereWords({ budget: 0, spent: 89_000, limits: [], allocations, asOf: TODAY, ...o });
    expect(say({})).toMatch(/^Nothing is set for August 2026 to go over/);
    expect(say({ budget: 100_000, limits: [{ kind: "Food", limit: 13_000, spent: 12_000 }] })).toBe("**Nothing is over in August 2026.** Close to it: Food, ₱10.00 left of ₱130.00. Checked: the month's budget and 1 limit.");
    expect(say({ budget: 100_000, limits: [{ kind: "Food", limit: 10_000, spent: 12_000 }] })).toBe("**Food's limit is ₱20.00 over in August 2026**: ₱120.00 of ₱100.00. Nothing else is over. Checked: the month's budget and 1 limit.");
    expect(say({ budget: 80_000, limits: [{ kind: "Food", limit: 10_000, spent: 12_000 }] })).toMatch(/^\*\*2 are over in August 2026:\*\*\n- The month's budget: ₱90\.00 over, ₱890\.00 of ₱800\.00\n- Food's limit: ₱20\.00 over/);
  });
});

describe("by how much", () => {
  it("is asked of whatever was over, and says what the budget's halves came to", () => {
    const ctx = { asOf: TODAY, reference: LISTS, transactions: ROWS, debts: DEBTS, plans: [], card: false };
    expect(carryOn("by how much?", ["am I over on anything"], ctx)).toEqual({ text: "how much am I over on anything" });
    expect(asksOverAnywhere("how much am I over on anything")).toBe(true);
    const allocations = monthAllocations(undefined, ROWS, "2026-08", TODAY);
    expect(overAnywhereWords({ budget: 80_000, spent: 89_000, limits: [], allocations, asOf: TODAY, halves: "Spending is up." })).toBe("**By \u20b190.00**: the month's budget in August 2026, \u20b1890.00 of \u20b1800.00. Spending is up.");
  });
  it("carries what was saved into whether it is good", () => {
    const ctx = { asOf: TODAY, reference: LISTS, transactions: ROWS, debts: DEBTS, plans: [], card: false };
    expect(carryOn("is that good", ["how much did I save this year"], ctx)).toEqual({ text: "is what I saved from January 1, 2026 to August 29, 2026 good" });
    expect(carryOn("and in july?", ["how much did I save this year"], ctx)).toEqual({ text: "how much did I save in July 2026" });
  });
});

describe("what is asked after a limit", () => {
  it("keeps the figure through a second question", () => {
    const ask = (said: string, before: readonly string[], card: boolean) => carryOn(said, before, { asOf: TODAY, reference: LISTS, transactions: ROWS, debts: DEBTS, plans: [], card });
    expect(ask("how much is left of it", ["limit food to 5000"], true)).toEqual({ text: "how much would be left of a 5000 food limit" });
    expect(ask("is that enough", ["limit food to 5000", "how much would be left of a 5000 food limit"], true)).toEqual({ text: "is a 5000 food limit enough" });
    expect(ask("is that enough", ["how much would be left of a 2500 food limit"], false)).toEqual({ text: "is a 2500 food limit enough" });
    expect(ask("how much is left of it now", ["limit food to 5000"], false)).toEqual({ text: "how much is left of my food limit" });
  });
  it("is about the card's figure while it waits, and about the limit set after that", () => {
    expect(limitSetIn("limit food to 5000", KINDS)).toEqual({ kind: "Food", limit: 500_000 });
    expect(limitSetIn("raise my food limit by 500", KINDS)).toEqual({ kind: "Food", limit: null });
    for (const said of ["how much is left of my food limit", "limit food to 5000 and gas to 1000", "food 500 cash"]) expect(limitSetIn(said, KINDS), said).toBeNull();
    expect(limitAgain("how much is left of it", "Food", 500_000)).toBe("how much would be left of a 5000 food limit");
    expect(limitAgain("how much is left of it now?", "Food", null)).toBe("how much is left of my food limit");
    expect(limitAgain("is that enough", "Food", 500_000)).toBe("is a 5000 food limit enough");
    expect(limitAgain("am I over it", "Food", null)).toBe("am I over my food limit");
    for (const said of ["how much is left", "am I over"]) expect(limitAgain(said, "Food", null), said).not.toBeNull();
    for (const said of ["how much did I spend", "make it 6000", "how much is left in cash", "is that right"]) expect(limitAgain(said, "Food", null), said).toBeNull();
  });
});
