/**
 * What a card in the chat asks before its button acts.
 *
 * The owner, 28 December 2026: "Add validation to all buttons to avoid
 * accidentally clicking like everything in ai". A thumb that lands on Add,
 * Apply or Move to bin gets a question that names the thing, short enough to
 * be read rather than tapped past.
 */

import { formatMedium } from "./dates";
import { behalfLabel, discardedWords } from "./discarded";
import type { Draft } from "./entry";
import { formatMoney } from "./money";
import type { Transaction } from "./types";

export interface PressQuestion {
  readonly title: string;
  readonly body: string;
  readonly confirmLabel: string;
  readonly cancelLabel: string;
  readonly tone?: "danger";
}

const totalOf = (d: Draft): number => (d.amount ?? 0) + d.fee;
/** "Spending, Food, ₱120.00: from Cash, December 28, 2026." */
const lineOf = (d: Draft, who = ""): string => {
  const { what, detail } = discardedWords(d);
  return `${[what, who].filter(Boolean).join(", ")}${detail ? `: ${detail}` : ""}.`;
};

/** Adding one card, or every ready one at once. */
export function addQuestion(drafts: readonly Draft[], more: { readonly unusual?: string | undefined; readonly again?: boolean; readonly who?: string } = {}): PressQuestion {
  const [first] = drafts;
  if (drafts.length === 1 && first) {
    return {
      title: more.again ? "Add it a second time?" : `Add ${formatMoney(totalOf(first))}?`,
      body: [lineOf(first, more.who), more.again ? "One like it is there already." : "", more.unusual ?? ""].filter(Boolean).join(" "),
      confirmLabel: more.again ? "Add anyway" : "Add to ledger",
      cancelLabel: "Not yet",
    };
  }
  const named = drafts.slice(0, 3).map((d) => `${d.item || (d.behalf && d.debtEffect ? behalfLabel(d.behalf, d.debtEffect) : d.flow) || "Entry"} ${formatMoney(totalOf(d))}`);
  return {
    title: `Add ${drafts.length} entries?`,
    body: `${named.join(", ")}${drafts.length > 3 ? `, and ${drafts.length - 3} more` : ""}.`,
    confirmLabel: `Add ${drafts.length}`,
    cancelLabel: "Not yet",
  };
}

/** Throwing a card away. An entry's can be brought back where it was; what it was is said. */
export function discardQuestion(draft: Draft | null): PressQuestion {
  return { title: "Discard this card?", body: `${draft ? `${lineOf(draft)} ` : ""}Nothing on it is saved.`, confirmLabel: "Discard", cancelLabel: "Keep it" };
}

/** Skipping a copy of what is saved already: asked in the button's own word (owner, 28 December 2026: "I click skip it in chat and it say discard"). */
export function skipQuestion(draft: Draft | null): PressQuestion {
  return { title: "Skip this card?", body: `${draft ? `${lineOf(draft)} ` : ""}It is not added again. What is in the ledger already stays.`, confirmLabel: "Skip it", cancelLabel: "Keep it" };
}

export function binQuestion(rows: readonly Transaction[]): PressQuestion {
  const number = (t: Transaction): string => `#${String(t.recordNumber).padStart(4, "0")}`;
  const [first] = rows;
  const back = `You can restore ${rows.length === 1 ? "it" : "them"} from the Bin.`;
  if (rows.length === 1 && first) {
    return { title: `Move ${number(first)} to the bin?`, body: `${[first.item || first.type, formatMoney(first.total), formatMedium(first.date)].join(", ")}. ${back}`, confirmLabel: "Move to bin", cancelLabel: "Keep it", tone: "danger" };
  }
  return { title: `Move ${rows.length} entries to the bin?`, body: `${formatMoney(rows.reduce((s, t) => s + t.total, 0))} in all. ${back}`, confirmLabel: `Move ${rows.length} to bin`, cancelLabel: "Keep them", tone: "danger" };
}
