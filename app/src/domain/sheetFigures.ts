/**
 * The figures a statement ends on: brought forward, each column's total, and
 * where it closes.
 *
 * Said in three places: over the rows on Statements, on the card the chat
 * offers, and in the reply. One list for all three, so none of them can say
 * another figure or call it another name (owner, 23 December 2026: "sync it
 * to the system to all even in ai ui system").
 */
import type { Centavos } from "./money";
import type { SheetBudget } from "./statementBudget";
import type { StatementSheet } from "./statementSheet";

export interface SheetFigure {
  readonly label: string;
  readonly value: Centavos;
  /** Where it stood before, a column's total, or what it comes to; "over" is a budget passed. */
  readonly of: "start" | "in" | "out" | "end" | "over";
}

export function sheetFigures(sheet: StatementSheet): readonly SheetFigure[] {
  const { headings } = sheet;
  const level = sheet.broughtForward !== null;
  return [
    ...(sheet.broughtForward !== null ? [{ label: "Brought forward", value: sheet.broughtForward, of: "start" as const }] : []),
    ...(headings.moneyIn ? [{ label: headings.moneyIn, value: sheet.totalIn, of: "in" as const }] : []),
    ...(headings.moneyOut ? [{ label: headings.moneyOut, value: sheet.totalOut, of: "out" as const }] : []),
    // "Total so far" ends on the total beside it: only what is held, owed, left to pay or left after both sides says more.
    ...(level || sheet.type === "plans" ? [{ label: headings.balance, value: sheet.closing, of: "end" as const }] : sheet.net ? [{ label: "Net", value: sheet.closing, of: "end" as const }] : []),
  ];
}

/** The budget's: the two tracks over the period, as the PDF totals them. A limit and an allocation are parts of one. */
export function budgetFigures(budget: SheetBudget): readonly SheetFigure[] {
  const tracks = budget.totals.filter((p) => p.kind === "spending" || p.kind === "bills");
  const budgeted = tracks.reduce((a, p) => a + p.budget, 0);
  const spent = tracks.reduce((a, p) => a + p.spent, 0);
  return [
    { label: "Budgeted", value: budgeted, of: "start" },
    { label: "Spent", value: spent, of: "end" },
    ...(budgeted > 0 ? [spent > budgeted ? { label: "Over", value: spent - budgeted, of: "over" as const } : { label: "Left", value: budgeted - spent, of: "end" as const }] : []),
  ];
}
