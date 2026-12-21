/**
 * "Why is my cash below zero?": the entry that first took the wallet under,
 * and what has left it since, from the ledger. Reported, never corrected.
 *
 * It went to the model, which cannot see every row (21 December 2026
 * sweep). A wallet cannot hold less than nothing, so a balance under zero
 * means an entry is missing or saved against the wrong wallet: the device
 * can point at where it happened, which is where to look.
 */
import type { Centavos } from "./money";
import type { IsoDate, Transaction } from "./types";
import { walletDelta } from "./balances";

export interface BelowZero {
  readonly wallet: string;
  readonly balance: Centavos;
  /** The row that first took it under zero, with the balance after it; null when it is not under now. */
  readonly first: { readonly row: Transaction; readonly after: Centavos } | null;
  /** The largest amounts that left it from that day on, biggest first. */
  readonly largest: readonly Transaction[];
  /** Money in since that day. */
  readonly inSince: Centavos;
}

/** The wallet asked about, or null when the message does not ask why one is under zero. */
export function asksWhyBelowZero(text: string, wallets: readonly string[]): string | null {
  if (!/\b(?:why|how\s+(?:come|did|is)|paano|bakit)\b/i.test(text)) return null;
  if (!/\b(?:below\s+zero|negative|minus|under\s+zero|less\s+than\s+(?:zero|nothing)|naka\s*minus)\b/i.test(text)) return null;
  const lower = text.toLowerCase();
  return [...wallets].sort((a, b) => b.length - a.length).find((w) => lower.includes(w.toLowerCase().replace(/\s*\(.*\)\s*$/, ""))) ?? null;
}

export function belowZero(wallet: string, transactions: readonly Transaction[], asOf: IsoDate): BelowZero {
  const counts = (w: string): boolean => w === wallet;
  const rows = transactions
    .filter((t) => t.date <= asOf && walletDelta(t, counts) !== 0)
    .sort((a, b) => a.date.localeCompare(b.date) || a.recordNumber - b.recordNumber);
  let balance = 0;
  let first: BelowZero["first"] = null;
  for (const t of rows) {
    const was = balance;
    balance += walletDelta(t, counts);
    // The last time it crossed from zero or above to under: the crossing that still stands.
    if (was >= 0 && balance < 0) first = { row: t, after: balance };
  }
  if (balance >= 0) first = null;
  const since = first ? rows.filter((t) => t.date >= first.row.date) : [];
  const largest = since
    .filter((t) => walletDelta(t, counts) < 0)
    .sort((a, b) => walletDelta(a, counts) - walletDelta(b, counts))
    .slice(0, 3);
  const inSince = since.reduce((s, t) => s + Math.max(0, walletDelta(t, counts)), 0);
  return { wallet, balance, first, largest, inSince };
}

export function belowZeroWords(z: BelowZero, money: (c: Centavos) => string, day: (d: IsoDate) => string): string {
  const no = (t: Transaction): string => `#${String(t.recordNumber).padStart(4, "0")}`;
  const line = (t: Transaction): string => `${no(t)}, ${day(t.date)}, ${t.item || t.type}${t.description ? ` (${t.description})` : ""}, ${money(t.total)}`;
  if (!z.first) return `${z.wallet} is not below zero: it holds ${money(z.balance)} by the ledger.`;
  const parts = [
    `**${z.wallet} is at ${money(z.balance)} by the ledger.** A wallet cannot hold less than nothing, so an entry is missing or saved against the wrong wallet.`,
    `It first went under with ${line(z.first.row)}, which left it at ${money(z.first.after)}, and it has not been back above zero since.`,
  ];
  if (z.largest.length > 0) parts.push(`The largest amounts out of it from then on:\n${z.largest.map((t) => `- ${line(t)}`).join("\n")}`);
  parts.push(
    `${z.inSince > 0 ? `Only ${money(z.inSince)} came into it in that time. ` : "Nothing came into it in that time. "}Check whether money put into ${z.wallet} was never added, or whether one of these was paid from another wallet. Edit that entry and the balance follows; nothing is changed from here.`,
  );
  return parts.join("\n\n");
}
