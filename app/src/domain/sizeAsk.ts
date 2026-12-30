/**
 * "Delete my biggest expense this month", "show my cheapest purchase last
 * month and edit it": one entry named by its size, and what to do with it.
 *
 * It drew the month's spending by kind (30 December 2026): "biggest expense"
 * beside a word that changes an entry can only be one entry. Without such a
 * word it stays the question it was.
 */
import { readListAsk, rowsIn } from "./ledgerList";
import type { IsoDate, ReferenceLists, Transaction } from "./types";

const SIZE = String.raw`(biggest|largest|highest|most\s+expensive|priciest|smallest|lowest|cheapest|least\s+expensive)`;
const NOUN = String.raw`(?:single\s+)?(expenses?|purchases?|buy|spending|payment|entry|transaction|record|income|deposit|transfer)`;
const DO = String.raw`(delete|remove|bin|trash|throw\s+away|edit|change|fix|update)`;
const WHEN = String.raw`(?:\s+((?:(?:in|of|for|from|on)\s+)?(?:this|last|today|yesterday|january|february|march|april|may|june|july|august|september|october|november|december)\b.*?))?`;
const DIRECT = new RegExp(String.raw`^(?:please\s+|pls\s+|can\s+you\s+)?${DO}\s+(?:my|the)\s+${SIZE}\s+${NOUN}${WHEN}$`, "i");
const THEN = new RegExp(String.raw`^(?:please\s+|pls\s+|can\s+you\s+)?(?:show|find|get|open|give|look\s+for)\s+(?:me\s+)?(?:my|the)\s+${SIZE}\s+${NOUN}${WHEN}\s*(?:,|and|then)+\s*(?:then\s+)?${DO}\s+(?:it|that|this)(?:\s+(?:please|for\s+me))?$`, "i");

export interface SizeAsk {
  readonly act: "delete" | "edit";
  readonly small: boolean;
  readonly type: "Spending" | "Revenue" | "Transfer" | null;
  readonly when: string;
}

export function readSizeAsk(said: string): SizeAsk | null {
  const text = said.trim().replace(/\s+/g, " ").replace(/[?.!\s]+$/, "");
  const a = DIRECT.exec(text);
  const b = a ? null : THEN.exec(text);
  const [act, size, noun, when] = a ? [a[1], a[2], a[3], a[4]] : b ? [b[4], b[1], b[2], b[3]] : [];
  if (!act || !size || !noun) return null;
  const n = noun.toLowerCase();
  return {
    act: /^(?:edit|change|fix|update)$/i.test(act) ? "edit" : "delete",
    small: /small|low|cheap|least/i.test(size),
    type: /^(?:income|deposit)$/.test(n) ? "Revenue" : n === "transfer" ? "Transfer" : /^(?:entry|transaction|record)$/.test(n) ? null : "Spending",
    when: (when ?? "").trim(),
  };
}

/** The entry it is, or null when there is none in the days said: this month when none are. */
export function sizeEntry(ask: SizeAsk, transactions: readonly Transaction[], reference: ReferenceLists, asOf: IsoDate): Transaction | null {
  const list = readListAsk(`show entries ${ask.when || "this month"}`, reference, asOf);
  if (!list) return null;
  const cost = (t: Transaction): number => t.amount + t.fee;
  const rows = rowsIn(list.set, transactions).filter((t) => t.date <= asOf && (ask.type === null || t.type === ask.type) && t.amount > 0);
  return [...rows].sort((a, b) => (ask.small ? cost(a) - cost(b) : cost(b) - cost(a)) || (a.date < b.date ? 1 : -1))[0] ?? null;
}
