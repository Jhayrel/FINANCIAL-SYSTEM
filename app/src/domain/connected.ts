/**
 * What is connected to an account, a goal, a debt line or a person, and what
 * a rename or an archive of one does to it.
 *
 * 29 December 2026, the owner, on Settings, Credit and loans, with money
 * still owed on the line and Archive one press away: "FIX LOGIC HERE LIKE
 * ARCHIVING WITH STILL BALANCE OR SOMETHING AND RENAMING ETC ... IF I RENAME
 * WHAT WILL BE CONNECTED AND AFFEECTED". An account was never closed with
 * money in it (`canArchive`); a debt was, and left the Debt screen, the
 * reminders and the forecast while net worth still took it off.
 *
 * Nothing here saves. Every answer is worked out from the ledger and the
 * settings as they are, and shown before the owner presses.
 */

import { canArchive, type Account } from "./accounts";
import { outstandingOf, type Debt } from "./debt";
import type { DebtForm } from "./debtForms";
import { listWords } from "./kindRename";
import { formatMoney, type Centavos } from "./money";
import { covers, lineName, type AllocationLine } from "./monthAllocation";
import { isSave, type Plan } from "./planner";
import type { AppSettings } from "./settings";
import type { Transaction } from "./types";

const key = (s: string | undefined): string => (s ?? "").trim().toLowerCase();

/** One line of the list shown before a rename or an archive: what it is, and how many or which. */
export interface Connection {
  readonly what: string;
  readonly says: string;
}

export interface ConnectedTo {
  readonly live: readonly Transaction[];
  readonly binned: readonly Transaction[];
  readonly accounts: readonly Account[];
  readonly credits: readonly Debt[];
  readonly plans: readonly Plan[];
  readonly allocations: readonly AllocationLine[];
  readonly asOf: string;
}

const entries = (live: number, binned: number): Connection[] =>
  live + binned === 0 ? [] : [{ what: "Entries", says: `${live.toLocaleString()}${binned > 0 ? `, and ${binned.toLocaleString()} in the bin` : ""}` }];
const names = (what: string, list: readonly string[]): Connection[] => (list.length === 0 ? [] : [{ what, says: listWords([...new Set(list)]) }]);

/** The goals still open inside an account. */
export const goalsOpenInside = (account: Pick<Account, "id">, accounts: readonly Account[]): Account[] =>
  accounts.filter((a) => a.kind === "goal" && !a.archived && a.parentId === account.id);

/** Everything that names an account: what a rename takes with it. */
export function accountConnections(account: Account, d: ConnectedTo): Connection[] {
  const on = (t: Transaction): boolean => t.fromWallet === account.name || t.toWallet === account.name;
  const same = (w: string | undefined): boolean => key(w) === key(account.name);
  const month = d.asOf.slice(0, 7);
  return [
    ...entries(d.live.filter(on).length, d.binned.filter(on).length),
    ...names("Goals inside it", goalsOpenInside(account, d.accounts).map((a) => a.name)),
    ...names("Debts and people", d.credits.filter((c) => !c.archived && same(c.wallet)).map((c) => c.name)),
    ...names("Plans", d.plans.filter((p) => p.status === "open" && (same(p.wallet) || (isSave(p) && same(p.into)) || (p.goalId !== undefined && p.goalId === account.id))).map((p) => p.title)),
    ...names("Allocations", d.allocations.filter((l) => !l.removedOn && same(l.wallet) && (l.month >= month || covers(l, month))).map(lineName)),
  ];
}

/** Whether this line is a person rather than a bank or a lender. */
export const isPersonLine = (d: Pick<Debt, "form" | "counterpartyType">): boolean =>
  d.form === "pass-through" || d.form === "informal" || d.counterpartyType === "person";

/** The name a line goes by on the screens. */
export const whoOf = (d: Pick<Debt, "name" | "counterparty">): string => d.counterparty.trim() || d.name.trim();

/**
 * The lines a rename changes: the line itself, and for a person every other
 * line of theirs. One person can owe the owner and have money held for them,
 * and the form lists them once by name.
 */
export function linesRenamed(debt: Debt, credits: readonly Debt[]): Debt[] {
  if (!isPersonLine(debt)) return credits.filter((d) => d.id === debt.id);
  return credits.filter((d) => d.id === debt.id || (isPersonLine(d) && (key(whoOf(d)) === key(whoOf(debt)) || key(d.name) === key(debt.name))));
}

/** Everything filed against a debt line or a person. */
export function debtConnections(debt: Debt, d: ConnectedTo): Connection[] {
  const ids = new Set(linesRenamed(debt, d.credits).map((x) => x.id));
  const on = (t: Transaction): boolean => t.debtId !== undefined && ids.has(t.debtId);
  return [...entries(d.live.filter(on).length, d.binned.filter(on).length), ...names("Plans", d.plans.filter((p) => p.status === "open" && p.debtId !== undefined && ids.has(p.debtId)).map((p) => p.title))];
}

// ── Closing ────────────────────────────────────────────────────────────────

export type Closing =
  | { readonly ok: true }
  /** `reason` says what is still in the way, `fix` what to do first. */
  | { readonly ok: false; readonly balance: Centavos; readonly reason: string; readonly fix: string };

/**
 * Whether an account can be made inactive: not with money in it, not with a
 * goal still open inside it, and not the last one to spend from.
 */
export function accountClosing(account: Account, accounts: readonly Account[], transactions: readonly Transaction[]): Closing {
  const money = canArchive(account, transactions);
  if (!money.ok) return { ok: false, balance: money.balance, reason: money.reason ?? "", fix: money.fix ?? "" };
  const inside = goalsOpenInside(account, accounts);
  if (inside.length > 0) {
    return {
      ok: false,
      balance: 0,
      reason: `${listWords(inside.map((g) => g.name))} ${inside.length === 1 ? "is a goal" : "are goals"} kept inside ${account.name}.`,
      fix: `Close ${inside.length === 1 ? "it" : "them"}, or move ${inside.length === 1 ? "it" : "them"} to another account, on Goals first.`,
    };
  }
  if (account.kind === "spending" && !accounts.some((a) => a !== account && a.kind === "spending" && !a.archived)) {
    return { ok: false, balance: 0, reason: `${account.name} is the only account you spend from.`, fix: "Add another one first, or no entry could be saved." };
  }
  return { ok: true };
}

/**
 * Whether a debt line or a person can be archived: only once nothing is left
 * on it, either way. Archived, it leaves the Debt screen, the due dates, the
 * forecast and the chat's list of what is owed.
 */
export function debtClosing(debt: Debt, transactions: readonly Transaction[]): Closing {
  const left = outstandingOf(transactions, debt.id);
  if (left === 0) return { ok: true };
  const who = whoOf(debt);
  const say = (reason: string, fix: string): Closing => ({ ok: false, balance: left, reason, fix });
  const amount = formatMoney(Math.abs(left));
  if (debt.form === "pass-through") {
    if (left < 0) return debt.kind === "payable" ? say(`You gave ${who} ${amount} more than you held.`, "Record what they give back, or let it go.") : say(`${who} gave you ${amount} more than they owed.`, "Give it back, or keep it if they said so.");
    return debt.kind === "payable" ? say(`You still hold ${amount} for ${who}.`, "Give it to them, or keep it if they said so.") : say(`${who} still owes you ${amount}.`, "Record it paid back, or let it go.");
  }
  if (left < 0) return say(`${amount} more was paid on ${debt.name} than was owed.`, "Clear it, or edit the payment that is too much.");
  return debt.kind === "payable" ? say(`${amount} is still owed on ${debt.name}.`, "Record the payment, or what was waived.") : say(`${debt.name} still owes you ${amount}.`, "Record it paid back, or let it go.");
}

/** Archived lines with money still on them: archived before this was checked, or a payment on one binned or edited since. */
export const archivedStillOwing = (credits: readonly Debt[], transactions: readonly Transaction[]): { readonly debt: Debt; readonly left: Centavos }[] =>
  credits
    .filter((d) => d.archived)
    .map((debt) => ({ debt, left: outstandingOf(transactions, debt.id) }))
    .filter((x) => x.left !== 0);

/**
 * Archived lines a change to their entries leaves with money on them: a
 * payment moved to the bin, a loan brought back from it, an amount edited. A
 * line is archived only once nothing is left on it, so one with money on it
 * again is open again, as it is when a new entry is saved to it.
 */
export const reopenedBy = (credits: readonly Debt[], before: readonly Transaction[], after: readonly Transaction[]): Debt[] =>
  credits.filter((d) => d.archived && outstandingOf(before, d.id) === 0 && outstandingOf(after, d.id) !== 0);

// ── Renaming ───────────────────────────────────────────────────────────────

type Names = Pick<AppSettings, "accounts" | "credits" | "bills" | "subscriptions" | "revenueCategories" | "spendingTypes">;

const tidy = (s: string): string => s.trim().replace(/\s+/g, " ");
const kindCalled = (s: Names, name: string): string | undefined =>
  [...s.bills, ...s.subscriptions, ...s.revenueCategories, ...s.spendingTypes.map((t) => t.name)].find((n) => key(n) === key(name));

/** Why an account or goal cannot take a name, or null when it can. A balance belongs to a name, so two never share one. */
export function accountNameTaken(name: string, account: Account | null, s: Names): string | null {
  const now = tidy(name);
  if (!now) return "Type a name first.";
  if (now.length > 80) return "Keep the name under 80 characters.";
  const clash = s.accounts.find((a) => a !== account && key(a.name) === key(now));
  if (clash) return `"${clash.name}" is already ${clash.kind === "goal" ? "a goal" : "an account"}${clash.archived ? ", an inactive one" : ""}. Pick another name.`;
  const line = s.credits.find((d) => key(d.name) === key(now));
  if (line) return `"${line.name}" is ${isPersonLine(line) ? "someone on your list" : "one of your debts"}. Pick another name.`;
  const kind = kindCalled(s, now);
  if (kind) return `"${kind}" is one of your categories. Pick another name.`;
  return null;
}

/** Why a debt line or a person cannot take a name, or null when it can. */
export function debtNameTaken(name: string, debt: Debt | null, s: Names): string | null {
  const now = tidy(name);
  if (!now) return "Type a name first.";
  if (now.length > 80) return "Keep the name under 80 characters.";
  const own = new Set(debt ? linesRenamed(debt, s.credits).map((d) => d.id) : []);
  const clash = s.credits.find((d) => !own.has(d.id) && (key(d.name) === key(now) || (isPersonLine(d) && key(whoOf(d)) === key(now))));
  if (clash) return `"${clash.name}" is already on your list${clash.archived ? ", archived" : ""}. Pick another name, so their entries stay apart.`;
  const account = s.accounts.find((a) => key(a.name) === key(now));
  if (account) return `"${account.name}" is one of your accounts. Pick another name.`;
  const person = debt ? isPersonLine(debt) : false;
  const kind = person ? undefined : kindCalled(s, now);
  if (kind) return `"${kind}" is one of your categories. Pick another name.`;
  return null;
}

/** The lines after a rename. A person's name is on every line of theirs; a bank's own name on a credit line stays. */
export function renameDebt(credits: readonly Debt[], debt: Debt, to: string): Debt[] {
  const now = tidy(to);
  const ids = new Set(linesRenamed(debt, credits).map((d) => d.id));
  return credits.map((d) => (!ids.has(d.id) ? d : isPersonLine(d) ? { ...d, name: now, counterparty: now } : { ...d, name: now }));
}

/**
 * The rows of a renamed line that carry its old name as their item. Rows are
 * filed by the line's id, so no balance can move; only the name shown does.
 */
export function renameDebtRows<T extends Transaction>(rows: readonly T[], lines: readonly Debt[], to: string): T[] {
  const was = new Map(lines.map((d) => [d.id, new Set([key(d.name), key(whoOf(d))])]));
  const now = tidy(to);
  return rows.map((t) => (t.debtId && t.item.trim() && was.get(t.debtId)?.has(key(t.item)) && t.item !== now ? { ...t, item: now } : t));
}

// ── A name from before a rename ────────────────────────────────────────────

/**
 * What an account is called now, for a name it had before a rename.
 *
 * A card left open in the chat, a form half filled in, an Undo or a phone
 * that has not caught up can all still hold the old name, and a row saved
 * under it splits the balance in two. A name some account has now is that
 * account's, whoever had it before.
 */
export function nameNow(name: string, accounts: readonly Account[]): string {
  const said = name.trim();
  if (!said || accounts.some((a) => a.name.trim() === said)) return name;
  const now = accounts.find((a) => (a.formerNames ?? []).some((n) => n.trim() === said));
  return now ? now.name : name;
}

/** A row or a draft with its accounts under the names they have now; the same object back when nothing changed. */
export function underNamesNow<T extends { readonly fromWallet: string; readonly toWallet: string }>(row: T, accounts: readonly Account[]): T {
  const from = nameNow(row.fromWallet, accounts);
  const to = nameNow(row.toWallet, accounts);
  return from === row.fromWallet && to === row.toWallet ? row : { ...row, fromWallet: from, toWallet: to };
}

/** An id no account has: a renamed account keeps the id it was made with, so its old name is free but its id is not. */
export function freeId(base: string, taken: readonly { readonly id: string }[]): string {
  let id = base;
  for (let n = 2; taken.some((a) => a.id === id); n += 1) id = `${base}-${n}`;
  return id;
}

/**
 * Links a rename or a change of account broke before 29 December 2026, put
 * back as the settings load. No row and no amount is touched.
 *
 * Renaming an account gave it a new id, and the goals inside it kept
 * pointing at the old one. Changing the account a person's money moves
 * through wrote the account's name over the person's.
 */
export function mendLinks(accounts: readonly Account[], credits: readonly Debt[], slug: (name: string) => string): { readonly accounts: readonly Account[]; readonly credits: readonly Debt[] } {
  const ids = new Set(accounts.map((a) => a.id));
  const lost = (a: Account): boolean => a.kind === "goal" && Boolean(a.parentId) && !ids.has(a.parentId!);
  const mended = accounts.some(lost)
    ? accounts.map((a) => {
        if (!lost(a)) return a;
        const parent = accounts.find((p) => p.kind !== "goal" && (p.formerNames ?? []).some((n) => slug(n) === a.parentId));
        return parent ? { ...a, parentId: parent.id } : a;
      })
    : accounts;
  const called = new Set(accounts.flatMap((a) => [a.name, ...(a.formerNames ?? [])]).map(key));
  const wrong = (d: Debt): boolean => isPersonLine(d) && Boolean(d.name?.trim()) && key(d.counterparty) !== "" && key(d.counterparty) !== key(d.name) && called.has(key(d.counterparty));
  return { accounts: mended, credits: credits.some(wrong) ? credits.map((d) => (wrong(d) ? { ...d, counterparty: d.name } : d)) : credits };
}

/**
 * What a change of form does to the entries already on a line.
 *
 * Nothing in them is rewritten, but money written off or kept is counted by
 * the form it stands on: On behalf counts it as spending or income, a debt
 * counts it as neither (spec 5.6.1). So a move to or from On behalf changes
 * totals already read, and that is said before it is done.
 */
export function formChangeSays(debt: Debt, to: DebtForm, rows: readonly Transaction[]): string {
  const filed = rows.filter((t) => t.debtId === debt.id);
  if (filed.length === 0) return "";
  const kept = `Its ${filed.length === 1 ? "entry stays" : `${filed.length.toLocaleString()} entries stay`} as recorded.`;
  if ((debt.form === "pass-through") === (to === "pass-through")) return kept;
  const off = filed.filter((t) => t.debtEffect === "writeoff");
  if (off.length === 0) return kept;
  const total = off.reduce((sum, t) => sum + t.amount, 0);
  const many = off.length === 1 ? "1 of them" : `${off.length.toLocaleString()} of them`;
  return `${kept} ${many}, ${formatMoney(total as Centavos)} written off or kept, ${to === "pass-through" ? "will start to count as spending or income" : "will stop counting as spending or income"}, so past totals change.`;
}
