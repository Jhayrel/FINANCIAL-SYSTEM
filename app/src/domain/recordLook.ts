/**
 * The records looked over for what they ask: entries that look doubled,
 * dates that make no sense, fees with no transfer.
 *
 * "Don't trust my records. Find entries that look doubled, dates that don't
 * make sense, and fees with no transfer. Show each one so I can open it, and
 * don't change anything." (the owner's test, 28 December 2026): left to the
 * model, two entries of different amounts were called a double, and ordinary
 * dates were called wrong. Each is found here by a rule, listed by its number
 * so it opens, and nothing is changed: a check reports, it never corrects.
 */

import { savedTwice } from "./alerts";
import { daysBetween, formatMedium } from "./dates";
import { formatMoney, type Centavos } from "./money";
import type { IsoDate, Transaction } from "./types";

export interface LookAsk {
  readonly doubled: boolean;
  readonly dates: boolean;
  readonly fees: boolean;
}

export function readRecordLook(text: string): LookAsk | null {
  if (!/\b(?:find|check|look|show|list|search|scan|are\s+there|is\s+there|any)\b/i.test(text)) return null;
  const doubled = /\b(?:doubled?|doubles|duplicat\w+|twice|repeated)\b/i.test(text);
  const dates = /\bdates?\b[^.?!,]{0,30}\b(?:sense|wrong|odd|strange|weird|off|impossible|future|incorrect)\b|\b(?:wrong|odd|strange|weird|bad|impossible|future|incorrect)\s+dates?\b/i.test(text);
  const fees = /\bfees?\b[^.?!,]{0,20}\b(?:with\s+no|without|no|missing|lost|not)\b[^.?!,]{0,16}\b(?:transfer|sent|move)\w*/i.test(text);
  return [doubled, dates, fees].filter(Boolean).length >= 2 ? { doubled, dates, fees } : null;
}

const no = (t: Transaction): string => `#${String(t.recordNumber).padStart(4, "0")}`;
/** The smallest spending asked about outright, as the check for doubles uses (`ledgerChecks.ts`). */
const FLOOR: Centavos = 5_000;
const isFee = (t: Transaction): boolean => t.type === "Spending" && !t.partOf && !t.debtId && (/^(?:transaction|transfer|service|bank|withdrawal|atm|cash[\s-]?in|cash[\s-]?out)?\s*fees?$/i.test(t.item.trim()) || /\b(?:transfer|withdrawal|atm|cash[\s-]?in|cash[\s-]?out)\s+fees?\b/i.test(t.description));

export interface FeeFound {
  readonly fee: Transaction;
  /** A transfer that day that already holds the same fee: likely counted twice. */
  readonly heldBy: Transaction | null;
}

export function strayFees(rows: readonly Transaction[]): FeeFound[] {
  return rows.filter(isFee).flatMap((fee): FeeFound[] => {
    const moves = rows.filter((t) => t.date === fee.date && t.type === "Transfer");
    const held = moves.find((t) => t.fee > 0 && t.fee === fee.total) ?? null;
    return moves.length === 0 || held ? [{ fee, heldBy: held }] : [];
  });
}

/** Dated after today, or far from every other entry on either side of it. */
export function oddDates(rows: readonly Transaction[], asOf: IsoDate): { readonly row: Transaction; readonly why: string }[] {
  const sorted = [...rows].filter((t) => t.category !== "Opening").sort((a, b) => a.date.localeCompare(b.date));
  const ahead = sorted.filter((t) => t.date > asOf).map((row) => ({ row, why: "after today" }));
  const past = sorted.filter((t) => t.date <= asOf);
  const alone = past.flatMap((row, i) => {
    const before = past[i - 1];
    const after = past[i + 1];
    if (!after || daysBetween(row.date, after.date) < 60 || (before && daysBetween(before.date, row.date) < 60)) return [];
    return [{ row, why: `${daysBetween(row.date, after.date)} days before the next entry` }];
  });
  return [...ahead, ...alone];
}

export function recordLookWords(ask: LookAsk, rows: readonly Transaction[], asOf: IsoDate): string {
  const what = (t: Transaction): string => `${t.description || t.item || t.type}, ${formatMoney(t.total)}, ${formatMedium(t.date)}`;
  const parts: string[] = [];
  const counts: string[] = [];
  if (ask.doubled) {
    const groups = savedTwice(rows, asOf, FLOOR);
    counts.push(groups.length > 0 ? `${groups.length} ${groups.length === 1 ? "set" : "sets"} that look doubled` : "nothing doubled");
    parts.push(
      groups.length > 0
        ? ["**Look doubled**: the same day, kind, amount and item.", ...groups.map((g) => `- ${g.map(no).join(" and ")}: ${what(g[0]!)}`)].join("\n")
        : `**Look doubled**: none in the last 60 days. Two entries count only when the day, the kind, the amount and the item are all the same; bills and spending under ${formatMoney(FLOOR)} are left out.`,
    );
  }
  if (ask.dates) {
    const odd = oddDates(rows, asOf);
    counts.push(`${odd.length || "no"} odd ${odd.length === 1 ? "date" : "dates"}`);
    parts.push(
      odd.length > 0
        ? ["**Dates that look wrong**", ...odd.slice(0, 12).map((o) => `- ${no(o.row)}: ${what(o.row)}, ${o.why}`)].join("\n")
        : "**Dates that look wrong**: none. No entry is dated after today, and none stands alone, months from the others.",
    );
  }
  if (ask.fees) {
    const found = strayFees(rows).sort((a, b) => b.fee.date.localeCompare(a.fee.date));
    const twice = found.filter((f) => f.heldBy);
    const alone = found.filter((f) => !f.heldBy);
    counts.push(`${found.length || "no"} ${found.length === 1 ? "fee" : "fees"} to check`);
    const lines = [
      ...(twice.length > 0 ? ["**Fees likely counted twice**: a transfer that day already holds the same fee.", ...twice.slice(0, 10).map((f) => `- ${no(f.fee)}: ${what(f.fee)}. ${no(f.heldBy!)} already has a ${formatMoney(f.heldBy!.fee)} fee`)] : []),
      ...(twice.length > 0 && alone.length > 0 ? [""] : []),
      ...(alone.length > 0 ? ["**Fees with no transfer that day**", ...alone.slice(0, 10).map((f) => `- ${no(f.fee)}: ${what(f.fee)}`), ...(alone.length > 10 ? [`- And ${alone.length - 10} more, older than these`] : [])] : []),
    ];
    parts.push(lines.length > 0 ? lines.join("\n") : "**Fees with no transfer**: none. Every fee saved by itself has a transfer on its day.");
  }
  const total = counts.length > 1 ? `${counts.slice(0, -1).join(", ")} and ${counts[counts.length - 1]}` : counts[0];
  return [`**I found ${total}.** Press a number to open the entry. Nothing was changed.`, ...parts].join("\n\n");
}
