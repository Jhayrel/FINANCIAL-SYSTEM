/**
 * Net worth on a day that has been, by the rule every screen uses today.
 *
 * Two things made a past figure wrong (30 December 2026). An account put away
 * since held money then, and only the accounts in use were added up: a year
 * that kept money read as one that lost it. And each imported year closes
 * its accounts and opens them again with Opening rows, so the last day of
 * one year is not what the next began with: a year's start is after them.
 *
 * An archived account that still holds something is left out then as it is
 * left out now, so the two days are always counted alike. Pure.
 */
import type { Centavos } from "./money";
import { walletBalance } from "./balances";
import { netWorth, positionsOf, type Debt } from "./debt";
import type { Account } from "./accounts";
import type { IsoDate, ReferenceLists, Transaction } from "./types";

/** Accounts put away and empty now: they held money on days that have been. */
export function emptiedSince(accounts: readonly Account[], transactions: readonly Transaction[]): string[] {
  return accounts.filter((a) => a.archived && walletBalance(transactions, a.name) === 0).map((a) => a.name);
}

export interface WorthThenFacts {
  readonly transactions: readonly Transaction[];
  readonly reference: Pick<ReferenceLists, "wallets" | "savings">;
  readonly accounts: readonly Account[];
  readonly debts: readonly Debt[];
}

/** Net worth at the end of a day; with `opened`, at the end of a year, what the next year opens with. */
export function worthOn(day: IsoDate, f: WorthThenFacts, opened = false): Centavos {
  const next = opened && day.endsWith("-12-31") ? String(Number(day.slice(0, 4)) + 1) : "";
  const rows = f.transactions.filter((t) => !(t as Transaction & { deletedAt?: string }).deletedAt && (t.date <= day || (next !== "" && t.category === "Opening" && t.date.startsWith(next))));
  const held = (names: readonly string[]): Centavos => names.reduce((s, n) => s + walletBalance(rows, n), 0);
  return netWorth(held(f.reference.wallets), held([...f.reference.savings, ...emptiedSince(f.accounts, f.transactions)]), positionsOf(f.debts, rows, next === "" ? day : `${next}-12-31`)).total;
}
