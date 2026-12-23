/**
 * What a statement already shows, as a choice of the custom one.
 *
 * Going to Custom from the expense sheet cut to Food starts with Food ticked,
 * and from one account's statement with that account: the owner is adding to
 * what is in front of them ("Food in cash only", 23 December 2026), not
 * starting over. The chat does the same when a card's statement is narrowed
 * twice ("only the food", then "from cash").
 */

import { EVERYTHING, type CustomContext, type CustomPick } from "./customStatement";
import { kindOf } from "./kinds";
import { debtInScope, type StatementType } from "./statements";
import type { Transaction } from "./types";

export interface StatementCut {
  readonly wallet?: string | undefined;
  readonly debtId?: string | undefined;
  /** The Show picker's key (`statementFilter.ts`). */
  readonly only?: string | undefined;
}

const what = (...keys: readonly string[]): CustomPick => ({ ...EVERYTHING, what: keys });

/** What each statement holds; null for one with nothing to carry over. */
function wholeOf(type: StatementType, at: StatementCut, ctx: CustomContext): CustomPick | null {
  switch (type) {
    case "wallet":
      return at.wallet ? { ...EVERYTHING, accounts: [at.wallet] } : null;
    case "savings":
      return ctx.savings.length > 0 ? { ...EVERYTHING, accounts: ctx.savings } : null;
    case "revenue":
      return what("income");
    case "expense":
      return what("spending");
    case "bills":
      return what("bills", "subscriptions");
    case "transfers":
      return what("between", "withdrawals", "sent");
    case "debt":
      return at.debtId ? { ...EVERYTHING, debts: [at.debtId] } : null;
    case "onbehalf":
      return what("behalf");
    case "borrowed":
    case "credit":
    case "lent": {
      // Every one of them, moved or not: what was owed before the period is part of what is owed after it.
      const debts = ctx.debts.filter((d) => debtInScope(d, type)).map((d) => d.id);
      return debts.length > 0 ? { ...EVERYTHING, debts } : null;
    }
    case "account":
    case "plans":
    case "custom":
      return null;
  }
}

/** A kind by its name on a sheet, as the choices that hold it: Water is a bill, "Interest and fees, Card" what Card charged. */
function kindsNamed(name: string, type: StatementType, rows: readonly Transaction[], ctx: CustomContext): CustomPick {
  if (type === "revenue") return what(`in:${name}`);
  if (name === "Transaction Fee") return what("fees");
  if (name === "Money Send") return what("sent");
  const lender = ctx.debts.find((d) => name === `Interest and fees, ${d.name}`);
  if (lender) return { ...what("charges", "interest-out"), debts: [lender.id] };
  const lists = new Set(rows.filter((t) => kindOf(t, ctx.debts) === name).map((t) => (t.category === "Bills" ? "bill" : t.category === "Subscriptions" ? "sub" : "kind")));
  return what(...(lists.size > 0 ? [...lists] : ["kind"]).map((l) => `${l}:${name}`));
}

/** The same statement as a choice. `rows` are the period's, for what a name on it is. */
export function pickFrom(type: StatementType, at: StatementCut, rows: readonly Transaction[], ctx: CustomContext): CustomPick | null {
  const whole = wholeOf(type, at, ctx);
  const only = at.only ?? "";
  if (!whole || !only) return whole;
  const colon = only.indexOf(":");
  const key = colon < 0 ? only : only.slice(0, colon);
  const value = colon < 0 ? "" : only.slice(colon + 1);
  switch (key) {
    case "kind":
      return kindsNamed(value, type, rows, ctx);
    case "cat":
      return what(value === "Bills" ? "bills" : value === "Subscriptions" ? "subscriptions" : "everyday");
    case "wallet":
    case "from":
    case "into":
      return { ...whole, accounts: [value] };
    case "debt":
      return { ...whole, debts: [value] };
    case "between":
      return what("between");
    case "out":
      return what("sent");
    case "withdrawals":
      return what("withdrawals");
    default:
      return whole;
  }
}
