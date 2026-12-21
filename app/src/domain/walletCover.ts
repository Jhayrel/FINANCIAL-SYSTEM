/**
 * "Can you break down what I can cover with my balances, per wallet": each
 * spending wallet, what it pays of what is due, and what it has left.
 *
 * The owner asked it on 21 December 2026 and got a chart of every account,
 * savings included, with a wallet below zero in it and no answer. Savings
 * are not counted here, as safe to spend does not count them.
 *
 * "Based on my transaction history": each thing due is paid from the wallet
 * that paid it last, when that wallet still has enough; otherwise from the
 * wallet with the most left that can take it. One no single wallet can take
 * is said as not covered, and whether moving money between wallets would
 * cover it. The same lists as `coverWith.ts`, so the chat, Insights and the
 * Dashboard never disagree about what is due.
 */
import type { Centavos } from "./money";
import { figuresIn } from "./money";
import type { IsoDate, Transaction } from "./types";
import type { DueThing } from "./coverWith";

export interface WalletPays {
  readonly name: string;
  readonly balance: Centavos;
  readonly pays: readonly DueThing[];
  /** What it has once its share is paid. Never below zero for a wallet that started at or above zero. */
  readonly left: Centavos;
}

export interface WalletCover {
  readonly wallets: readonly WalletPays[];
  /** Due things no one wallet had room for. */
  readonly short: readonly DueThing[];
  /** All spending wallets together, below-zero ones included. */
  readonly total: Centavos;
}

/** "what can I cover with my balances per wallet", "breakdown of what each wallet can pay". */
export function asksCoverByWallet(text: string): boolean {
  if (figuresIn(text).some((f) => f > 0)) return false;
  const covers = /\b(?:cover|pay(?:\s+for)?|settle|afford)\b/i.test(text);
  const wallets = /\b(?:per|each|every|by)\s+(?:wallet|account)s?\b|\bmy\s+(?:balances?|wallets?|accounts?)\b|\bwallets?\b[^?.!]*\bcover\b/i.test(text);
  const asks = /\?|\b(?:what|which|how|can|could|breakdown|break\s+down|show|tell)\b/i.test(text);
  return covers && wallets && asks;
}

/** The wallet that last paid a row of this item, among the spending wallets. */
export function lastPaidFrom(name: string, rows: readonly Transaction[], spending: ReadonlySet<string>): string | undefined {
  const key = name.trim().toLowerCase();
  if (!key) return undefined;
  let best: { date: IsoDate; wallet: string } | undefined;
  for (const t of rows) {
    if (!t.fromWallet || !spending.has(t.fromWallet)) continue;
    if (t.item.trim().toLowerCase() !== key && t.description.trim().toLowerCase() !== key) continue;
    if (!best || t.date > best.date) best = { date: t.date, wallet: t.fromWallet };
  }
  return best?.wallet;
}

export function walletCover(
  balances: readonly { readonly name: string; readonly balance: Centavos }[],
  things: readonly DueThing[],
  usual: (name: string) => string | undefined,
): WalletCover {
  const left = new Map(balances.map((b) => [b.name, Math.max(0, b.balance)]));
  const pays = new Map<string, DueThing[]>(balances.map((b) => [b.name, []]));
  const short: DueThing[] = [];
  for (const t of things) {
    const first = usual(t.name);
    let from = first !== undefined && (left.get(first) ?? -1) >= t.amount ? first : undefined;
    if (from === undefined) {
      const roomiest = [...left.entries()].filter(([, l]) => l >= t.amount).sort((a, b) => b[1] - a[1])[0];
      from = roomiest?.[0];
    }
    if (from === undefined) {
      short.push(t);
      continue;
    }
    left.set(from, (left.get(from) ?? 0) - t.amount);
    pays.get(from)?.push(t);
  }
  return {
    wallets: balances.map((b) => ({ name: b.name, balance: b.balance, pays: pays.get(b.name) ?? [], left: b.balance < 0 ? b.balance : (left.get(b.name) ?? 0) })),
    short,
    total: balances.reduce((s, b) => s + b.balance, 0),
  };
}

const KIND_WORD: Record<DueThing["kind"], string> = { bill: "bill", debt: "debt payment", ahead: "due early next month", plan: "plan", allocation: "allocation" };

export function walletCoverWords(c: WalletCover, money: (c: Centavos) => string, day: (d: IsoDate) => string): string {
  const thing = (t: DueThing): string => `${t.name} ${money(t.amount)} (${KIND_WORD[t.kind]}${t.dueOn ? `, ${day(t.dueOn)}` : ""})`;
  if (c.wallets.length === 0) return "No spending wallets are set up yet. Add one in Settings, and this can be worked out per wallet.";
  const parts: string[] = [`**Your spending wallets hold ${money(c.total)} together.** Savings are not counted. Each thing due is paid from the wallet that paid it last, when that wallet has enough:`];
  const lines: string[] = [];
  for (const w of c.wallets) {
    if (w.balance < 0) {
      lines.push(`- **${w.name} ${money(w.balance)}**: below zero, so it pays nothing. An entry may be missing; check its latest rows.`);
    } else if (w.balance === 0) {
      lines.push(`- **${w.name} ${money(0)}**: empty, nothing to pay with.`);
    } else if (w.pays.length === 0) {
      lines.push(`- **${w.name} ${money(w.balance)}**: nothing due from it, all ${money(w.left)} free.`);
    } else {
      lines.push(`- **${w.name} ${money(w.balance)}**: pays ${w.pays.map(thing).join(", ")}. ${money(w.left)} left.`);
    }
  }
  parts.push(lines.join("\n"));
  if (c.short.length > 0) {
    const owe = c.short.reduce((s, t) => s + t.amount, 0);
    const spare = c.wallets.reduce((s, w) => s + Math.max(0, w.left), 0);
    parts.push(`No one wallet has room for ${c.short.length === 1 ? "this" : "these"}, ${money(owe)} together:\n${c.short.map((t) => `- ${thing(t)}`).join("\n")}`);
    parts.push(
      spare >= owe
        ? `The wallets have ${money(spare)} left between them, so moving money from one to another covers ${c.short.length === 1 ? "it" : "them"}.`
        : `The wallets have ${money(spare)} left between them, ${money(owe - spare)} short even together.`,
    );
  } else {
    const spare = c.wallets.reduce((s, w) => s + Math.max(0, w.left), 0);
    parts.push(`**Everything due is covered**, with ${money(spare)} left across the wallets.`);
  }
  return parts.join("\n\n");
}
