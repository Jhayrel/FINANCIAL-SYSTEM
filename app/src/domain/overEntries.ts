/**
 * The entries that took a month over its budget.
 *
 * "Show me some over spending entry in database" (the owner's phone, 28
 * December 2026) was answered with one ₱330.00 meal, "part of the spending
 * that put December over". Which entries are over has an exact answer: the
 * budget runs out on one entry, and what is spent after it is past it. Bills
 * and subscriptions have a budget of their own and are left out.
 */

import { budgetForMonth } from "./budget";
import { formatMedium, MONTH_NAMES } from "./dates";
import { entryLine } from "./ledgerList";
import { formatMoney, type Centavos } from "./money";
import { costOf } from "./totals";
import type { Budgets, IsoDate, Transaction } from "./types";

export interface OverAsk {
  readonly year: number;
  readonly month: number;
}

const OVER =
  /\bover\s*-?\s*(?:spen[dt]\w*|budget\w*|(?:the|my)\s+(?:\w+\s+)?(?:budget|limit))\b|\b(?:went|go|goes|going|gone|put|puts|pushed|made|took|brought)\s+(?:\w+\s+){0,3}over\b|\b(?:exceed\w*|lumampas|lampas|sobra)\b/i;
const THINGS =
  /\b(?:entr(?:y|ies)|entrys|transactions?|records?|purchases?|rows?)\b|\bwhat\s+(?:did\s+i\s+(?:buy|spend\s+on)|(?:made|put|puts|pushed|took|caused|brought)\s+(?:me|it|us|my|the|this|december|november)\b)/i;
/** How often, which months or kinds, a budget to set, or a sum imagined: each has its own answer. */
const ELSE = /\b(?:if|how\s+(?:often|many\s+(?:times|months))|(?:which|what)\s+(?:months?|kinds?|categor\w*)|every\s+month|always|notify|remind|alert|warn|set|raise|lower|add|delete|remove|move|edit|change)\b/i;

export function readOverEntries(text: string, asOf: IsoDate, kinds: readonly string[] = []): OverAsk | null {
  const t = text.trim();
  if (t.length > 200 || !OVER.test(t) || !THINGS.test(t) || ELSE.test(t) || /\d{3,}/.test(t.replace(/\b20\d\d\b/g, " "))) return null;
  // "Entries over my food limit" is about that limit.
  if (/\blimit\b/i.test(t) || kinds.some((k) => k.length > 2 && new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(t))) return null;
  const [y, m] = [Number(asOf.slice(0, 4)), Number(asOf.slice(5, 7))];
  if (/\blast\s+month\b/i.test(t)) return m === 1 ? { year: y - 1, month: 12 } : { year: y, month: m - 1 };
  const at = MONTH_NAMES.findIndex((n) => new RegExp(n === "May" ? String.raw`\b(?:in|of|for|last)\s+may\b` : `\\b${n}\\b`, "i").test(t));
  if (at < 0) return { year: y, month: m };
  const said = /\b(20\d\d)\b/.exec(t)?.[1];
  return { year: said ? Number(said) : at + 1 > m ? y - 1 : y, month: at + 1 };
}

/** An entry as the ledger holds it, and how much of it is spending here: a trip's days in this month, or a borrowing's charge. */
export interface OverRow {
  readonly row: Transaction;
  readonly cost: Centavos;
}

export interface OverWork {
  readonly budget: Centavos;
  readonly spent: Centavos;
  readonly over: Centavos;
  /** The entry the budget ran out on, and how much of it was past the budget. */
  readonly ranOut: { readonly row: Transaction; readonly past: Centavos } | null;
  /** That entry and everything after it, largest first. */
  readonly past: readonly OverRow[];
  /** The largest of the month, for when nothing is over. */
  readonly largest: readonly OverRow[];
  /** What each kind took this month against its middle month of the three before. */
  readonly above: ReadonlyMap<string, Centavos>;
}

const kindOf = (t: Transaction): string => (t.type === "Spending" ? t.item.trim() || "No kind" : t.type === "Transfer" ? (t.toWallet ? "Transaction Fee" : "Money Send") : "Interest and fees");
const everyday = (t: Transaction): boolean => costOf(t) > 0 && t.category !== "Bills" && t.category !== "Subscriptions";

export function workOverEntries(ask: OverAsk, rows: readonly Transaction[], budgets: Budgets, ledger: readonly Transaction[] = rows): OverWork {
  const key = (y: number, m: number): string => `${m < 1 ? y - 1 : y}-${String(m < 1 ? m + 12 : m).padStart(2, "0")}`;
  const inMonth = (ym: string): Transaction[] => rows.filter((t) => t.date.startsWith(ym) && everyday(t));
  const own = inMonth(key(ask.year, ask.month)).sort((a, b) => (a.date === b.date ? a.recordNumber - b.recordNumber : a.date < b.date ? -1 : 1));
  const { spending: budget } = budgetForMonth(budgets, ask.year, ask.month);
  const spent = own.reduce((s, t) => s + costOf(t), 0);
  let run = 0;
  let at = -1;
  own.some((t, i) => {
    run += costOf(t);
    if (run > budget) at = i;
    return at >= 0;
  });
  const bySize = (list: readonly Transaction[]): OverRow[] => {
    const found = new Map<number, OverRow>();
    for (const t of list) {
      const had = found.get(t.recordNumber);
      found.set(t.recordNumber, had ? { row: had.row, cost: had.cost + costOf(t) } : { row: ledger.find((r) => r.recordNumber === t.recordNumber) ?? t, cost: costOf(t) });
    }
    return [...found.values()].sort((a, b) => b.cost - a.cost || b.row.recordNumber - a.row.recordNumber);
  };
  const before = [1, 2, 3].map((n) => inMonth(key(ask.year, ask.month - n)));
  const sumOf = (list: readonly Transaction[], kind: string): Centavos => list.reduce((s, t) => s + (kindOf(t) === kind ? costOf(t) : 0), 0);
  const above = new Map([...new Set(own.map(kindOf))].map((kind) => [kind, sumOf(own, kind) - (before.map((l) => sumOf(l, kind)).sort((a, b) => a - b)[1] ?? 0)] as const));
  return {
    budget,
    spent,
    over: spent - budget,
    ranOut: budget > 0 && at >= 0 ? { row: own[at]!, past: run - budget } : null,
    past: budget > 0 && at >= 0 ? bySize(own.slice(at)) : [],
    largest: bySize(own),
    above,
  };
}

const MOST = 6;
const number = (t: Transaction): string => `#${String(t.recordNumber).padStart(4, "0")}`;

export function overEntriesWords(ask: OverAsk, w: OverWork): string {
  const month = MONTH_NAMES[ask.month - 1] ?? "";
  const name = `${month} ${ask.year}`;
  /** Each entry on a line, with why its kind matters said once for each kind. */
  const list = (rows: readonly OverRow[]): string => {
    const told = new Set<string>();
    return rows
      .slice(0, MOST)
      .map(({ row: t, cost }) => {
        const kind = kindOf(t);
        const by = told.has(kind) ? 0 : (w.above.get(kind) ?? 0);
        told.add(kind);
        const part = cost === t.total ? "" : t.type === "Debt" ? ` · ${formatMoney(cost)} of it is a charge, which counts as spending` : ` · ${formatMoney(cost)} of it falls here`;
        return `${entryLine(t)}${part}${by > 0 ? ` · ${kind} is ${formatMoney(by)} above its usual month` : ""}`;
      })
      .join("\n");
  };
  if (w.largest.length === 0) return `**Nothing is spent in ${name} yet**, bills and subscriptions aside, so nothing is over.`;
  if (w.budget === 0) return [`**${name} has no spending budget, so no entry can be over it.** ${formatMoney(w.spent)} is spent, bills aside. The largest:`, list(w.largest)].join("\n\n");
  if (w.over <= 0 || !w.ranOut) return [`**No entry is over in ${name}.** ${formatMoney(w.spent)} is spent of the ${formatMoney(w.budget)} budget, bills aside: ${formatMoney(-w.over)} is left. The largest so far:`, list(w.largest)].join("\n\n");

  const { row, past } = w.ranOut;
  const rest = w.past.slice(MOST);
  const [top] = [...w.above].filter(([, by]) => by > 0).sort((a, b) => b[1] - a[1]);
  return [
    `**${name} is ${formatMoney(w.over)} over: ${formatMoney(w.spent)} spent of the ${formatMoney(w.budget)} spending budget, bills aside.** It ran out on ${formatMedium(row.date)}, on ${number(row)}: ${past === costOf(row) ? "all" : formatMoney(past)} of it was past the budget${w.past.length > 1 ? ", and so is everything after it" : ""}.`,
    `${w.past.length === 1 ? "That entry" : `The ${w.past.length > MOST ? `${MOST} largest of the ${w.past.length}` : w.past.length} entries from there on, largest first`}:`,
    list(w.past),
    rest.length > 0 ? `The other ${rest.length} are smaller: ${formatMoney(rest.reduce((s, t) => s + t.cost, 0))} together.` : "",
    top ? `**What would have helped most:** ${top[0]} at its usual month. It took ${formatMoney(top[1])} more than that, ${top[1] >= w.over ? "enough to stay inside the budget by itself" : `so you would be ${formatMoney(w.over - top[1])} over instead`}.` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}
