/**
 * One list of figures for a statement: over its rows, on the card the chat
 * offers, and in the reply (`sheetFigures.ts`).
 */
import { describe, expect, it } from "vitest";
import { fileFigures, readExportAsk, sheetRequestOf, withCut, withSheet } from "./exportAsk";
import type { MonthlyAmounts } from "./types";
import { DEBTS, LISTS, ROWS } from "./customLedger.testkit";
import { budgetFigures, sheetFigures } from "./sheetFigures";
import { statementBudget } from "./statementBudget";
import { buildSheet, type SheetRequest } from "./statementSheet";

const may = (over: Partial<SheetRequest>) => buildSheet(ROWS, { type: "account", year: 2026, fromMonth: 5, toMonth: 5, ...over }, LISTS, DEBTS);
const said = (over: Partial<SheetRequest>): string => sheetFigures(may(over)).map((f) => `${f.label} ${f.value}`).join(", ");

describe("the figures a statement ends on", () => {
  it("starts and closes where there is a balance to hold", () => {
    const s = may({});
    expect(s.broughtForward).toBe(2_480_000);
    expect(said({})).toBe(`Brought forward 2480000, Money in ${s.totalIn}, Money out ${s.totalOut}, Balance ${s.closing}`);
    expect(s.closing).toBe(2_480_000 + s.totalIn - s.totalOut);
  });

  it("does not say a total twice where the last column only adds up", () => {
    expect(said({ type: "expense" })).toBe("Expense 286400");
    expect(said({ type: "revenue" })).toBe("Income 1001575");
    expect(said({ type: "custom", custom: { what: ["fees"], accounts: [], debts: [] } })).toBe("Fees 6100");
  });

  it("says what was left where money in stands beside money out", () => {
    expect(said({ type: "custom", custom: { what: ["income", "spending"], accounts: [], debts: [] } })).toBe(`Income 1001575, Expense 286400, Net ${1_001_575 - 286_400}`);
  });

  it("is what the chat's card says", () => {
    const ask = withCut(readExportAsk("transaction fees only in may as a spreadsheet", "2026-08-29")!, ROWS, LISTS, DEBTS);
    const card = withSheet(ask, buildSheet(ROWS, sheetRequestOf(ask, "2026-08-29"), LISTS, DEBTS));
    expect(card.figures).toEqual(sheetFigures(may({ type: "custom", custom: { what: ["fees"], accounts: [], debts: [] } })));
    expect(fileFigures(card)).toBe("fees ₱61.00");
  });
});

describe("the budget's figures", () => {
  const every = (n: number): MonthlyAmounts => [n, n, n, n, n, n, n, n, n, n, n, n];
  const plan = (spending: number) => ({ 2026: { spending: every(spending), billsSubs: every(0) } });
  it("says what is left, or what it is over by, and neither with no budget set", () => {
    const labels = (spending: number): string => {
      const budget = statementBudget("expense", ROWS, plan(spending), "2026-05-01", "2026-05-31");
      return budget ? budgetFigures(budget).map((f) => f.label).join(", ") : "none";
    };
    expect(labels(500_000)).toBe("Budgeted, Spent, Left");
    expect(labels(1_000)).toBe("Budgeted, Spent, Over");
  });
});
