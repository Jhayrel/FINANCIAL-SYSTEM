/**
 * What the Activity trail says when a statement, a plan sheet or the trail
 * itself is saved as a file (owner, 17 December 2026: "add more like every
 * button press like export as pdf"). A copy of the money leaving the app is
 * the kind of thing a trail is for, so each one names what it held.
 */
import type { StatementSheet } from "./statementSheet";

export type SavedFormat = "pdf" | "csv";

const FORMAT: Record<SavedFormat, string> = { pdf: "a PDF", csv: "a CSV spreadsheet" };

const count = (n: number, one: string, many: string): string => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** Where the save was asked from, said at the end: "From the chat." */
export type SavedFrom = "screen" | "chat";

/**
 * "Saved the Account statement for Cash, January to March 2026, as a PDF: 12 entries."
 * `part` is which half of a statement with a budget view went out.
 */
export function sheetSavedNote(
  sheet: Pick<StatementSheet, "title" | "subject" | "period" | "lines">,
  format: SavedFormat,
  options: { readonly part?: "statement" | "budget" | "both"; readonly plans?: boolean; readonly from?: SavedFrom } = {},
): string {
  const what = options.part === "budget" ? `the budget view of the ${sheet.title}` : `the ${sheet.title}`;
  const subject = sheet.subject ? ` for ${sheet.subject}` : "";
  const n = sheet.lines.length;
  const held = options.part === "budget" ? "" : `: ${n === 0 ? "nothing in that period" : count(n, options.plans ? "plan" : "entry", options.plans ? "plans" : "entries")}`;
  const also = options.part === "both" ? ", with its budget view" : "";
  const chat = options.from === "chat" ? " Asked in the chat." : "";
  return `Saved ${what}${subject}, ${sheet.period}, as ${FORMAT[format]}${also}${held}.${chat}`;
}

/** "Saved the activity trail as a PDF: 42 changes (everyone, all changes, December 1 to 15, 2026)." */
export function trailSavedNote(changes: number, showing: string, from: SavedFrom = "screen", format: SavedFormat = "pdf"): string {
  const said = showing.trim();
  const shown = said ? ` (${said.charAt(0).toLowerCase()}${said.slice(1)})` : "";
  return `Saved the activity trail as ${format === "csv" ? "a spreadsheet" : "a PDF"}: ${count(changes, "change", "changes")}${shown}.${from === "chat" ? " Asked in the chat." : ""}`;
}
