/**
 * A card out of this chat, pasted back in: "Here is what you made", then
 * the card's own lines, one under the other. Every line with a figure was
 * read as money moved, and one budget card came back as seven transfers
 * (owner's note of November 2026, replayed on 28 December).
 *
 * A card is told by its own headings: a line that is only "Now" and one that
 * is only "New", with figures under them. It is never an entry.
 */

import { MONTH_NAMES } from "./dates";
import { formatMoney, parseAmount, type Centavos } from "./money";

export interface PastedCard {
  /** "2026-11", when the card names its month. */
  readonly month: string | null;
  readonly rows: readonly { readonly label: string; readonly now: Centavos; readonly next: Centavos }[];
}

const figure = (line: string): Centavos | null => (/^(?:₱|php\s*)?\d[\d,]*(?:\.\d{1,2})?$/i.test(line) ? parseAmount(line.replace(/^(?:₱|php\s*)/i, "")) : null);

export function pastedCard(said: string): PastedCard | null {
  const lines = said.split(/\n+/).flatMap((l) => l.split("\t")).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 5) return null;
  if (!lines.some((l) => /^now$/i.test(l)) || !lines.some((l) => /^new$/i.test(l))) return null;
  const rows: { label: string; now: Centavos; next: Centavos }[] = [];
  for (let i = 0; i + 2 < lines.length; i += 1) {
    const [label, now, next] = [lines[i]!, figure(lines[i + 1]!), figure(lines[i + 2]!)];
    if (figure(label) === null && now !== null && next !== null) rows.push({ label, now, next });
  }
  if (rows.length === 0) return null;
  const at = lines.map((l) => new RegExp(`\\b(${MONTH_NAMES.join("|")})\\s+(20\\d{2})\\b`, "i").exec(l)).find(Boolean);
  const month = at ? `${at[2]}-${String(MONTH_NAMES.findIndex((m) => m.toLowerCase() === at[1]!.toLowerCase()) + 1).padStart(2, "0")}` : null;
  return { month, rows };
}

const monthName = (ym: string): string => `${MONTH_NAMES[Number(ym.slice(5, 7)) - 1] ?? ""} ${ym.slice(0, 4)}`;
const total = (card: PastedCard): Centavos => card.rows.find((r) => /^total$/i.test(r.label))?.next ?? card.rows.reduce((s, r) => s + r.next, 0);

/** What the card said, and how to have it again. */
export function pastedCardWords(card: PastedCard): { readonly words: string; readonly says: readonly string[] } {
  const when = card.month ? ` for ${monthName(card.month)}` : "";
  return {
    words: [
      `**That is a budget card${when}, so nothing was added to the ledger.** It would have made:`,
      card.rows.map((r) => `- ${r.label}: ${formatMoney(r.now)} to ${formatMoney(r.next)}`).join("\n"),
      'Say what the total should be instead, such as "make me a card equal to 8000", and the card comes back with it.',
    ].join("\n\n"),
    says: card.month ? [`Set my total budget for ${monthName(card.month)} to ${total(card) / 100}`] : [],
  };
}

/** "Make me a card equal to that 8000", after a card was pasted: the budget it asks for, in words the budget reader takes. */
export function cardEqualTo(said: string, before: PastedCard | null, thisMonth: string): string | null {
  const m = /^\s*(?:(?:ok(?:ay)?|so|then|now|please|pls|can\s+you)[\s,]+)*(?:make|give|create|show)\s+(?:me\s+)?(?:a|the|that|another)?\s*(?:budget\s+)?card\s+(?:equal(?:s)?\s+to|that\s+(?:is|equals)|with\s+a\s+total\s+of|totall?ing|worth|for|of|at)\s+(?:that\s+|the\s+|a\s+total\s+of\s+)?(?:₱|php\s*)?(\d[\d,]*(?:\.\d{1,2})?)\s*(k)?\s*(?:pesos?)?\s*[.!]*$/i.exec(said);
  if (!m || (!before && !/\bbudget\b/i.test(said))) return null;
  return `set my total budget for ${monthName(before?.month ?? thisMonth)} to ${m[1]!.replace(/,/g, "")}${m[2] ? "000" : ""}`;
}
