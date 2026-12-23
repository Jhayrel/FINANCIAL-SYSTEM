import type { SheetFigure } from "../domain/sheetFigures";
import type { SheetMode } from "../domain/statementSheet";

/*
 * Colour says which way the money went (rule D3), and nothing else does: a move
 * between your own wallets is grey, what is borrowed amber, and a plan has not
 * moved anything yet. The same on the Statements screen and on the card the
 * chat offers a statement with.
 */
export const SHEET_TONES: Readonly<Record<SheetMode, { readonly inTone: string; readonly outTone: string }>> = {
  held: { inTone: "var(--flow-revenue-text)", outTone: "var(--flow-spending-text)" },
  income: { inTone: "var(--flow-revenue-text)", outTone: "var(--ink)" },
  cost: { inTone: "var(--ink)", outTone: "var(--flow-spending-text)" },
  bills: { inTone: "var(--ink)", outTone: "var(--flow-spending-text)" },
  transfers: { inTone: "var(--flow-transfer-text)", outTone: "var(--flow-spending-text)" },
  owed: { inTone: "var(--flow-debt-text)", outTone: "var(--ink)" },
  plans: { inTone: "var(--ink)", outTone: "var(--ink)" },
};

export function figureTone(figure: Pick<SheetFigure, "of">, mode: SheetMode): string | undefined {
  return figure.of === "in" ? SHEET_TONES[mode].inTone : figure.of === "out" ? SHEET_TONES[mode].outTone : figure.of === "over" ? "var(--over)" : undefined;
}
