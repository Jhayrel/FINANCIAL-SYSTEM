/**
 * "Pay my credit card", "pay off the bank loan from Wallet B": a payment on
 * a line they owe, asked for without its sum.
 *
 * 1 January 2027 sweep: with its sum it made a card, and without it nothing
 * on this device answered, though what is due is known to the centavo. The
 * sum is what is due next, or all of it when they say so; the card shows it
 * and nothing is saved until it is pressed. A minimum is never worked out:
 * the lender sets it, and no line here holds one.
 */
import type { Debt } from "./debt";

export interface PayLine {
  readonly debt: Debt;
  /** What is due next, all that is owed, or the lender's minimum, which is asked for. */
  readonly how: "due" | "all" | "minimum";
  /** " from Wallet B", as they said it, or "". */
  readonly from: string;
}

const esc = (w: string): string => w.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");

export function readPayLine(text: string, debts: readonly Debt[], accounts: readonly string[]): PayLine | null {
  const t = text.trim().replace(/[?.!\s]+$/, "").replace(/\s+/g, " ");
  if (!t || t.length > 90 || /\d|\n/.test(t)) return null;
  const lines = debts.filter((d) => !d.archived && d.kind === "payable" && d.form !== "pass-through");
  const from = accounts.length > 0 ? String.raw`((?:\s+(?:from|using|with|via|through|out\s+of)\s+(?:my\s+)?(?:${[...accounts].sort((a, b) => b.length - a.length).map(esc).join("|")}))?)` : "()";
  const found = lines.flatMap((debt): PayLine[] => {
    const names = [debt.name, debt.counterparty ?? ""].filter((n) => n.trim().length > 2).map(esc).join("|");
    const m = new RegExp(
      String.raw`^(?:(?:ok(?:ay)?|now|then|and|please|pls|let'?s|let\s+me|i'?ll|i\s+(?:will|want\s+to|wanna|need\s+to|have\s+to)|can\s+(?:you|i|we)|time\s+to)[\s,]+)*(?:(pay\s*off|clear\s+off|settle|clear)|pay|bayaran)\s+(?:(?:the|my)\s+)?(?:(minimum|min)\s+(?:due\s+|payment\s+)?(?:on|for|of)\s+|(full|whole|entire)\s+(?:balance|amount)\s+(?:on|for|of)\s+|(?:what'?s?\s+(?:is\s+)?)?due\s+(?:on|for)\s+)?(?:(?:the|my)\s+)?(?:${names})(?:\s+(?:bill|balance|loan|debt|card|dues?|credit|payment))?(\s+(?:off|in\s+full|fully|full|all\s+of\s+it|the\s+(?:full|whole)\s+(?:amount|balance)))?${from}(?:\s+(?:now|today|na|please|pls))?$`,
      "i",
    ).exec(t);
    if (!m) return [];
    const how = m[2] ? "minimum" : m[1] || m[3] || m[4] ? "all" : "due";
    return [{ debt, how, from: m[5] ?? "" }];
  });
  return found.length === 1 ? found[0]! : null;
}
