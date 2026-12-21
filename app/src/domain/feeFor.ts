/**
 * A fee said on its own, for a transfer already in the ledger.
 *
 * "I spent 18 pesos gcash use that as fee to a transaction" was saved as
 * ₱18.00 of Unknown spending, beside a withdrawal the same day that already
 * carried an ₱18.00 fee (owner, 18 December 2026). The same happened with a
 * ₱10.00 fee the next day. A fee belongs on the transfer it was charged on:
 * there it is spending once, and the wallet it came out of is the transfer's.
 *
 * So the transfer is found first. One that already carries that fee means
 * the fee is counted, and adding it again counts it twice. One with no fee
 * is the one to edit. Nothing is changed here: the owner edits.
 */
import { addDays } from "./dates";
import type { Centavos } from "./money";
import type { IsoDate, Transaction } from "./types";

const SAYS_FEE_FOR = /\b(?:use|used|count|book|put|add|record)\s+(?:that|it|this)\s+(?:as|for)\s+(?:a\s+|the\s+)?(?:transfer\s+|transaction\s+|withdrawal\s+|cash[\s-]?out\s+)?fee\b|\b(?:as|is|was|for)\s+(?:a\s+|the\s+|my\s+)?(?:transfer|transaction|withdrawal|cash[\s-]?out)\s+fee\b|\bfee\s+(?:to|for|of|on)\s+(?:a\s+|the\s+|my\s+)?(?:transaction|transfer|withdraw\w*|cash[\s-]?out)\b/i;

/** The fee said, in centavos, when the message says it is a fee for a transfer. */
export function feeForTransferSaid(text: string): Centavos | null {
  if (!SAYS_FEE_FOR.test(text)) return null;
  const m = /(?:₱|php\s*)?(\d{1,6}(?:\.\d{1,2})?)\s*(?:pesos?|php)?/i.exec(text);
  if (!m?.[1]) return null;
  const c = Math.round(Number(m[1]) * 100);
  return c > 0 ? c : null;
}

export interface FeeHome {
  /** A transfer that already carries this fee: counted once already. */
  readonly counted?: Transaction;
  /** A transfer with no fee: the one to edit. */
  readonly bare?: Transaction;
}

/** The transfers of today and yesterday, newest first, read for where the fee belongs. */
export function feeHome(rows: readonly Transaction[], fee: Centavos, asOf: IsoDate): FeeHome {
  const since = addDays(asOf, -1);
  const transfers = rows
    .filter((t) => t.type === "Transfer" && t.date >= since && t.date <= asOf)
    .sort((a, b) => (a.date === b.date ? b.recordNumber - a.recordNumber : a.date < b.date ? 1 : -1));
  const counted = transfers.find((t) => t.fee === fee);
  if (counted) return { counted };
  const bare = transfers.find((t) => t.fee === 0);
  return bare ? { bare } : {};
}

const no = (t: Transaction): string => `#${String(t.recordNumber).padStart(4, "0")}`;

export function feeHomeWords(fee: Centavos, home: FeeHome, money: (c: Centavos) => string, day: (d: IsoDate) => string): string | null {
  if (home.counted) {
    const t = home.counted;
    return `${no(t)}, ${t.fromWallet} to ${t.toWallet} ${money(t.amount)} on ${day(t.date)}, already carries a ${money(fee)} fee, so it is counted once. Adding ${money(fee)} again would count it twice, so nothing was added. If the fee came out of another wallet than ${t.fromWallet}, edit ${no(t)} below: set its fee to ${money(0)}, then say the fee again.`;
  }
  if (home.bare) {
    const t = home.bare;
    return `A fee belongs on the transfer it was charged on: ${no(t)}, ${t.fromWallet} to ${t.toWallet} ${money(t.amount)} on ${day(t.date)}, has none. Edit it below and set its fee to ${money(fee)}, so it is spending once, beside its transfer. Nothing was added.`;
  }
  return null;
}

/**
 * No transfer of today or yesterday to put the fee on. Asked "What was it
 * for?" instead, it read as a purchase to name (replayed 21 December 2026).
 */
export function noFeeHomeWords(fee: Centavos, money: (c: Centavos) => string): string {
  return `There is no transfer from today or yesterday to put a ${money(fee)} fee on, so nothing was added. A fee is saved in the fee box of the transfer it was charged on: add that transfer with its fee, or edit it if it is older. If the ${money(fee)} was not for a transfer, say what it was for.`;
}
