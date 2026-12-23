/**
 * Going to Custom from another statement carries what is on the screen: the
 * same rows and the same money, now with boxes to tick or untick.
 */

import { describe, expect, it } from "vitest";

import { DEBTS, LISTS, ROWS } from "./customLedger.testkit";
import { pickFrom, type StatementCut } from "./customFrom";
import { customContext, customName, customRows, EVERYTHING, whatWords, type CustomPick } from "./customStatement";
import { canFilter, filterChoices } from "./statementFilter";
import { buildStatementBetween, STATEMENT_TYPES, type StatementType } from "./statements";
import { buildSheet, type StatementSheet } from "./statementSheet";
import { cashWallet } from "./withdrawal";

const CTX = customContext(LISTS, DEBTS);
const FROM = "2026-05-01";
const TO = "2026-05-31";
/** What the pickers are given: the rows of May, a trip that runs into June with its May days only. */
const MAY = customRows(ROWS, { ...EVERYTHING, what: ["spending"] }, FROM, TO);

const sheet = (type: StatementType, over: StatementCut & { custom?: CustomPick } = {}): StatementSheet =>
  buildSheet(ROWS, { type, year: 2026, fromMonth: 5, toMonth: 5, wallet: over.wallet, debtId: over.debtId, only: over.only, custom: over.custom }, LISTS, DEBTS);
const carried = (type: StatementType, cut: StatementCut = {}): CustomPick | null => pickFrom(type, cut, MAY, CTX);

/** Every cut the Show picker offers on that statement, the whole of it first. */
function cuts(type: StatementType): string[] {
  if (!canFilter(type)) return [""];
  const rows = buildStatementBetween(ROWS, type, FROM, TO, LISTS, undefined, { debts: DEBTS }).rows.map((r) => r.transaction);
  return [...filterChoices(type, rows, new Set(LISTS.savings), cashWallet(LISTS.wallets), DEBTS).keyOf.values()];
}

describe("what is on the screen, carried over", () => {
  it("one account, one debt, the savings: the same rows and the same balances", () => {
    for (const wallet of ["Cash", "Wallet A", "Savings Bank"]) {
      const was = sheet("wallet", { wallet });
      const now = sheet("custom", { custom: carried("wallet", { wallet })! });
      expect(now.subject).toBe(wallet);
      expect([now.broughtForward, now.totalIn, now.totalOut, now.closing, now.lines.length], wallet).toEqual([was.broughtForward, was.totalIn, was.totalOut, was.closing, was.lines.length]);
    }
    for (const debtId of ["loan", "card", "ana", "held", "dan"]) {
      const was = sheet("debt", { debtId });
      const now = sheet("custom", { custom: carried("debt", { debtId })! });
      expect([now.broughtForward, now.closing, now.lines.length], debtId).toEqual([was.broughtForward, was.closing, was.lines.length]);
    }
    for (const type of ["borrowed", "credit", "lent"] as const) {
      const was = sheet(type);
      const now = sheet("custom", { custom: carried(type)! });
      expect([now.broughtForward, now.closing, now.lines.length], type).toEqual([was.broughtForward, was.closing, was.lines.length]);
    }
    const was = sheet("savings");
    const now = sheet("custom", { custom: carried("savings")! });
    expect(now.subject).toBe("Savings");
    expect([now.totalIn, now.totalOut, now.closing]).toEqual([was.totalIn, was.totalOut, was.closing]);
  });

  it("income, spending and bills: whole, and cut to any one thing the Show picker offers", () => {
    let compared = 0;
    for (const type of ["revenue", "expense", "bills"] as const) {
      for (const only of cuts(type)) {
        const was = sheet(type, { only });
        const custom = carried(type, { only })!;
        const now = sheet("custom", { custom });
        if (only === "kind:Transaction Fee") {
          // The sheet files the fee of a delivery under Food and the fee to send money under Money Send. "Transaction fees" is every fee there was.
          expect(now.totalOut - was.totalOut, "the 5.00 inside Food and the 10.00 inside money sent").toBe(1_500);
          continue;
        }
        expect(now.totalIn + now.totalOut, `${type} ${only || "whole"} as ${whatWords(custom)}`).toBe(was.totalIn + was.totalOut);
        expect(now.lines.length, `${type} ${only || "whole"}`).toBe(was.lines.length);
        compared += 1;
      }
    }
    // Two kinds of income, nine of spending with its fees and lenders, two bills and a subscription, and each statement whole.
    expect(compared).toBeGreaterThan(15);
  });

  it("moves between accounts, withdrawals and money sent: the same rows", () => {
    for (const only of cuts("transfers")) {
      const was = sheet("transfers", { only });
      const custom = carried("transfers", { only })!;
      const now = sheet("custom", { custom });
      expect(now.lines.map((l) => l.id).sort(), only || "whole").toEqual(was.lines.map((l) => l.id).sort());
    }
  });

  it("a name is read as what it is on that statement", () => {
    expect(whatWords(carried("expense", { only: "kind:Water" })!)).toBe("Water");
    expect(carried("expense", { only: "kind:Water" })).toEqual({ ...EVERYTHING, what: ["bill:Water"] });
    expect(carried("expense", { only: "kind:Transaction Fee" })).toEqual({ ...EVERYTHING, what: ["fees"] });
    expect(carried("expense", { only: "kind:Money Send" })).toEqual({ ...EVERYTHING, what: ["sent"] });
    expect(customName(carried("expense", { only: "kind:Interest and fees, Bank Loan" })!, CTX)).toBe("Charges added to debt and interest paid on debt, Bank Loan");
    expect(carried("revenue", { only: "kind:Salary" })).toEqual({ ...EVERYTHING, what: ["in:Salary"] });
  });

  it("nothing to carry from everything, from plans, or from an account not chosen yet", () => {
    for (const type of STATEMENT_TYPES) if (["account", "plans", "custom"].includes(type)) expect(carried(type)).toBeNull();
    expect(carried("wallet", { wallet: "" })).toBeNull();
    expect(carried("debt")).toBeNull();
    // Nothing lent to anyone: an empty list of debts would have meant every debt there is.
    expect(pickFrom("lent", {}, MAY, { ...CTX, debts: [] })).toBeNull();
    expect(pickFrom("savings", {}, MAY, { ...CTX, savings: [] })).toBeNull();
  });
});
