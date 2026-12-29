/**
 * What an entry is called, which way its money went, and the wallets it
 * touched: one reading, for the Database's rows, the chat's rows and the
 * sheet an entry opens in, so no two of them name one entry two ways.
 */

import type { Debt } from "./debt";
import { partOf } from "./debt";
import { effectInline } from "./debtWords";
import { formatAmount } from "./money";
import { shortDays } from "./covers";
import type { Transaction } from "./types";

/** "#0045", as it is written everywhere. */
export const entryNumber = (t: Pick<Transaction, "recordNumber">): string => `#${String(t.recordNumber).padStart(4, "0")}`;

/** The item, else the description, else what kind of movement it was. Never "no description". */
export function rowTitle(t: Transaction, debts: readonly Debt[] = []): string {
  const line = t.type === "Debt" ? debts.find((d) => d.id === t.debtId) : undefined;
  return (
    t.item.trim() ||
    t.description.trim() ||
    (line ? [line.name, t.debtEffect ? effectInline(t.debtEffect, line) : ""].filter(Boolean).join(", ") : "") ||
    (t.type === "Transfer" ? (t.toWallet ? `To ${t.toWallet}` : "Sent to someone") : `${t.type}, no item`)
  );
}

/**
 * What stands in the Item column: the row's own item, or on a debt or On
 * behalf row the person or line it is with. Those rows are often saved with
 * no item, and the column was blank on a PC (the owner's two rows of 29
 * December 2026).
 */
export const itemShown = (t: Transaction, debts: readonly Debt[] = []): string =>
  t.item.trim() || (t.type === "Debt" ? (debts.find((d) => d.id === t.debtId)?.name.trim() ?? "") : "");

/**
 * Which way a row moved your money: into a wallet (+), out of one (−), or
 * between two of your own, or none at all, with no sign.
 *
 * Every row but income was signed minus, so money borrowed into a wallet
 * read "Shop credit, Borrowed, −₱500.00" and a loan released read
 * −₱10,000.00, the opposite of what happened to the wallet.
 */
export function flowSign(t: Transaction): 1 | -1 | 0 {
  if (t.type === "Revenue") return 1;
  const from = t.fromWallet.trim() !== "";
  const to = t.toWallet.trim() !== "";
  if (to && !from) return 1;
  if (from && !to) return -1;
  return 0;
}

/** The figure's colour is its flow's: a transfer is grey, debt amber (rule D3). */
export function toneOf(t: Transaction): string {
  return t.type === "Revenue"
    ? "var(--flow-revenue-text)"
    : t.type === "Transfer"
      ? "var(--ink-2)"
      : t.type === "Debt"
        ? "var(--flow-debt-text)"
        : "var(--flow-spending-text)";
}

/**
 * The wallets a row touches: "Wallet A → Wallet B", or the one it names.
 *
 * An arrow only appears when there are two of them, because that is the only
 * case where it says anything. A lone "→ Maya" was repeating what the Type
 * badge in the previous column already says, and it cost fourteen pixels of
 * the one column that runs out: "Maya Bank (Personal savings)" is a real
 * account name and it has to fit.
 */
export function walletPath(t: Transaction): string {
  if (t.fromWallet && t.toWallet) return `${t.fromWallet} → ${t.toWallet}`;
  return t.toWallet || t.fromWallet;
}

/**
 * The question before an entry goes to the bin, with the entry named as the
 * list names it, and the interest or fees that go with it said.
 */
export function binQuestion(t: Transaction, transactions: readonly Transaction[], debts: readonly Debt[]): { readonly title: string; readonly body: string } {
  const part = partOf(t, transactions);
  const title = rowTitle(t, debts);
  return {
    title: `Delete record ${entryNumber(t)}?`,
    body: `${[title, t.description.trim() && t.description.trim() !== title ? t.description.trim() : ""].filter(Boolean).join(", ")}, ₱${formatAmount(t.total)} on ${shortDays(t)}.${
      part
        ? ` Its ₱${formatAmount(part.total)} of ${t.debtEffect === "draw" ? "fees" : "interest"}, ${entryNumber(part)}, was part of the same ${t.debtEffect === "draw" ? "borrowing" : "payment"} and goes with it.`
        : ""
    } It moves to the bin, where you can restore it. Balances and totals update straight away.`,
  };
}
