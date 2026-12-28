/**
 * "Is this already in?", asked of a picture.
 *
 * 28 September 2026, a Maya history screenshot sent with "Can you check only
 * if this is added?" came back as eight cards to add, one of them for
 * PHP 0.00. The owner wrote "//fix it I am asking not this". They were asking
 * a question about the picture, and the answer is in the ledger: which of its
 * rows are already there, by record number, and which are not. Cards are
 * offered for the missing ones only.
 */

import { walletDelta } from "./balances";
import { outstandingOf } from "./debt";
import { duplicatesOf, togetherAsOne, type Duplicate } from "./duplicates";
import type { Draft } from "./entry";
import { formatMoney, type Centavos } from "./money";
import type { ReadBalance } from "./proposal";
import type { Transaction } from "./types";

/** Asking whether rows are already recorded, rather than asking to add them. */
export function asksWhetherAdded(note: string): boolean {
  const text = note.trim();
  if (!text) return false;
  return (
    /\b(?:check|checking|see|verify|confirm|compare)\b[^.]*\b(?:added|recorded|saved|logged|entered|included|in\s+(?:the|my)\s+(?:ledger|database|records?|entries)|already|duplicates?|missing|there)\b/i.test(text) ||
    /\b(?:is|are|was|were|did\s+i|have\s+i)\b[^.]*\b(?:already\s+)?(?:added|recorded|saved|logged|entered|in\s+(?:the|my)\s+(?:ledger|database|records?))\b[^.]*\??/i.test(text) ||
    /\b(?:already\s+(?:added|in|recorded)|duplicates?|what(?:'s| is)\s+missing|which\s+(?:are|is)\s+(?:missing|new|not\s+(?:added|in)))\b/i.test(text)
  );
}

/**
 * Catching up from screenshots: "Help me catch up, I didn't log some
 * entries and now I am behind", "add only what is missing" (owner, 29
 * November 2026). The pictures are checked against the ledger first and only
 * what is missing is offered.
 */
export function asksCatchUp(note: string): boolean {
  return /\b(?:catch(?:ing)?\s*up|behind|back\s*-?\s*track\w*|backlog|did\s*n[o']?t\s+(?:log|add|record|enter)|have\s*n[o']?t\s+(?:logged|added|recorded)|not\s+(?:yet\s+)?(?:logged|added|recorded)|(?:only|just)\s+(?:add\s+)?(?:what(?:'s|\s+is)?\s+)?(?:missing|new|not\s+(?:there|in))|add\s+(?:only\s+)?(?:the\s+)?missing|what(?:'s|\s+is)\s+missing|leave\s+(?:out\s+)?what)\b/i.test(note);
}

export interface InLedger {
  /** Rows already in the ledger, with the record each one is. */
  readonly already: readonly { readonly index: number; readonly record: number }[];
  /** Rows not found, by their place in the list read off the picture. */
  readonly missing: readonly number[];
  /**
   * Rows the ledger has in another shape: the same money on another day, in
   * another account or as another kind, or the same day and account for a
   * slightly different amount. Reported for the owner to judge, never
   * changed, and not offered as cards, since adding one would count it twice.
   */
  readonly near: readonly { readonly index: number; readonly record: number; readonly why: readonly string[] }[];
  /** Ledger rows of the account the list is for, inside its days, that the list does not show. */
  readonly notShown: readonly number[];
  /** The answer, in the owner's words. */
  readonly words: string;
}

const pad = (n: number): string => `#${String(n).padStart(4, "0")}`;
const day = (iso: string): string => {
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
};
const label = (d: Draft): string =>
  `${formatMoney(d.amount ?? 0)} ${d.description.trim() || d.item.trim() || d.flow}, ${day(d.date)}`;

const daysApart = (a: string, b: string): number => Math.round(Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);
const walletOf = (d: { readonly fromWallet: string; readonly toWallet: string }, side: "in" | "out"): string => (side === "in" ? d.toWallet : d.fromWallet).trim();

/** What differs between a picture's row and the ledger row it is taken for: the day, the account, the kind. */
function differences(d: Draft, side: "in" | "out", t: Transaction): string[] {
  const wallet = walletOf(d, side);
  const theirs = walletOf(t, side) || walletOf(t, side === "in" ? "out" : "in");
  const why: string[] = [];
  if (t.date !== d.date) why.push(`the ledger has it on ${day(t.date)}, the picture on ${day(d.date)}`);
  if (wallet && theirs && theirs.toLowerCase() !== wallet.toLowerCase()) why.push(`the ledger has it in ${theirs}, the picture in ${wallet}`);
  // Money sent to someone, filed as what it paid for, is the same money either way.
  const sentFor = (d.flow === "Spending" && t.type === "Transfer" && !t.toWallet.trim()) || (d.flow === "Transfer" && !d.toWallet.trim() && t.type === "Spending");
  if (d.flow && t.type !== d.flow && !sentFor) why.push(`the ledger has it as ${t.type}, the picture reads as ${d.flow}`);
  return why;
}

/**
 * The ledger row a picture's row most likely is, when no row matches it
 * exactly, and what differs. The same amount within a week, or the same day
 * and account within a tenth of the amount. "Find a difference" (owner, 1
 * November 2026): "it can recognize everything wrong".
 */
function nearMiss(d: Draft, side: "in" | "out", transactions: readonly Transaction[], taken: ReadonlySet<string>): { row: Transaction; why: string[] } | null {
  const amount = d.amount ?? 0;
  const wallet = walletOf(d, side);
  let best: { row: Transaction; why: string[]; score: number } | null = null;
  for (const t of transactions) {
    if (taken.has(t.id) || (t as Transaction & { deletedAt?: string }).deletedAt) continue;
    const theirs = walletOf(t, side) || walletOf(t, side === "in" ? "out" : "in");
    const sameMoney = t.amount === amount || t.total === amount;
    const apart = daysApart(t.date, d.date);
    let why: string[] = [];
    let score = 0;
    if (sameMoney && apart <= 7) {
      why = differences(d, side, t);
      /*
       * Another account and another kind is not the same entry: Maya
       * Credit's borrowing into Maya was taken for an allowance of the same amount
       * into GCash (owner's catch-up, 29 November 2026).
       */
      if (why.some((w) => w.startsWith("the ledger has it in")) && why.some((w) => w.startsWith("the ledger has it as"))) continue;
      score = 100 - apart * 5 - why.length;
    } else if (apart === 0 && wallet && theirs.toLowerCase() === wallet.toLowerCase() && t.type === d.flow && Math.abs(t.amount - amount) <= Math.max(500, Math.round(amount / 10)) && t.amount !== amount) {
      why.push(`the ledger has ${formatMoney(t.amount)}, the picture ${formatMoney(amount)} (${formatMoney(Math.abs(t.amount - amount))} ${t.amount > amount ? "more in the ledger" : "less in the ledger"})`);
      score = 60 - Math.abs(t.amount - amount) / Math.max(1, amount);
    }
    if (why.length === 0) continue;
    if (!best || score > best.score) best = { row: t, why, score };
  }
  return best ? { row: best.row, why: best.why } : null;
}

/** Which rows a picture showed are already recorded. Rows with no amount are not rows. */
export function inLedgerOrNot(
  drafts: readonly Draft[],
  transactions: readonly Transaction[],
  /** Balances the pictures showed, checked once the missing rows are added (`balanceLines`). */
  balances: readonly ReadBalance[] = [],
): InLedger {
  const already: { index: number; record: number }[] = [];
  /** An entry found, but not the same in every part: what differs, by the picture row's place. */
  const differ = new Map<number, string[]>();
  /** Found a day off and nothing else: shown, not counted as one to edit. */
  const dayOnly = new Set<number>();
  const missing: number[] = [];
  const used = new Set<string>();
  const sideOf = (d: Draft): "in" | "out" => (d.flow === "Revenue" || (!d.fromWallet.trim() && d.toWallet.trim()) ? "in" : "out");
  /*
   * One ledger row answers for one picture row: two lunches of the same
   * price are two. A transfer has two ends, and each can appear once: GCash
   * showing ₱9,990.00 sent and Maya showing ₱9,980.00 received are the one
   * transfer #3830 (28 September 2026).
   */
  const keyOf = (d: Draft, t: Transaction): string => (t.type === "Transfer" ? `${t.id}|${sideOf(d)}` : t.id);
  /*
   * Best first, not in the order the rows were read. Maya's list shows
   * "Received money from Maya Credit" above "Received money from (their
   * own name)", the same amount each, and the borrowing, read first, took the
   * owner's own GCash transfer as its match: the transfer was then called
   * new and the borrowing called recorded (owner's catch-up, 29 November
   * 2026). The same kind of entry comes before another kind, a stronger
   * match before a weaker, a nearer day before a farther.
   */
  const sameKind = (d: Draft, t: Transaction): boolean => t.type === d.flow || (d.flow === "Spending" && t.type === "Transfer" && !t.toWallet.trim());
  const candidates: { index: number; match: Duplicate; rank: readonly number[] }[] = [];
  /*
   * A credit line's movement is the same movement only on that line, doing
   * the same thing, within a day. The owner's live catch-up of 30 November
   * matched Maya Credit's 26 November borrowing to their own GCash transfer
   * into Maya that day, and a borrowing ten days away by its wording alone,
   * so the borrowing that was missing was never offered.
   */
  const debtMatch = (d: Draft, t: Transaction): boolean =>
    d.flow !== "Debt" || (t.type === "Debt" && (!d.debtId || t.debtId === d.debtId) && (!d.debtEffect || t.debtEffect === d.debtEffect) && daysApart(t.date, d.date) <= 1);
  drafts.forEach((d, index) => {
    if (d.amount === null || d.amount === 0) return;
    duplicatesOf(d, transactions).forEach((match, order) => {
      if (!debtMatch(d, match.row)) return;
      candidates.push({ index, match, rank: [sameKind(d, match.row) ? 0 : 1, -match.score, daysApart(match.row.date, d.date), order] });
    });
  });
  candidates.sort((a, b) => {
    for (let k = 0; k < a.rank.length; k += 1) if ((a.rank[k] ?? 0) !== (b.rank[k] ?? 0)) return (a.rank[k] ?? 0) - (b.rank[k] ?? 0);
    return a.index - b.index;
  });
  const matched = new Map<number, Duplicate>();
  for (const c of candidates) {
    if (matched.has(c.index)) continue;
    const d = drafts[c.index] as Draft;
    const keys = [keyOf(d, c.match.row), ...(c.match.also ?? []).map((t) => keyOf(d, t))];
    if (keys.some((k) => used.has(k))) continue;
    for (const k of keys) used.add(k);
    matched.set(c.index, c.match);
  }
  drafts.forEach((d, index) => {
    if (d.amount === null || d.amount === 0) return;
    const match = matched.get(index);
    if (match) {
      already.push({ index, record: match.row.recordNumber });
      if (match.certainty !== "same" && !match.also?.length) {
        const why = differences(d, sideOf(d), match.row);
        if (why.length > 0) differ.set(index, why);
        /*
         * A day apart and nothing else is how a card purchase posts: Maya
         * lists "Purchased (Updated)" the day it settled. Shown, never asked
         * to be edited (owner's catch-up, 29 November 2026, where three such
         * rows were each marked to edit).
         */
        if (why.length === 1 && why[0]?.startsWith("the ledger has it on") && daysApart(match.row.date, d.date) <= 1) dayOnly.add(index);
      }
    } else {
      missing.push(index);
    }
  });

  /*
   * Rows the picture lists apart that are one row here: ₱204.00, ₱102.00 and
   * ₱102.00 of load were the ledger's ₱408.00 "Buy load" (2 October 2026),
   * and all three were called new (`togetherAsOne`).
   */
  const rowIds = new Set([...used].map((k) => k.split("|")[0] ?? k));
  const grouped = togetherAsOne(drafts, transactions, (i) => !missing.includes(i), rowIds);
  /** Each group once, as its record and the places of its rows. */
  const groups = new Map<number, number[]>();
  for (const [index, match] of grouped) {
    groups.set(match.row.recordNumber, [...(groups.get(match.row.recordNumber) ?? []), index]);
    already.push({ index, record: match.row.recordNumber });
  }
  for (let k = missing.length - 1; k >= 0; k -= 1) if (grouped.has(missing[k] as number)) missing.splice(k, 1);
  already.sort((a, b) => a.index - b.index);

  // Not found as it is: the ledger may have it in another shape.
  const takenIds = new Set([...rowIds, ...[...grouped.values()].map((m) => m.row.id)]);
  const near: { index: number; record: number; why: string[] }[] = [];
  for (let k = 0; k < missing.length; k += 1) {
    const index = missing[k] as number;
    const d = drafts[index] as Draft;
    const side = d.flow === "Revenue" || (!d.fromWallet.trim() && d.toWallet.trim()) ? "in" : "out";
    const miss = d.flow === "Debt" ? null : nearMiss(d, side, transactions, takenIds);
    if (!miss) continue;
    takenIds.add(miss.row.id);
    near.push({ index, record: miss.row.recordNumber, why: miss.why });
    missing.splice(k, 1);
    k -= 1;
  }

  /*
   * Each account's own list: rows the ledger has for it, inside the days the
   * list shows, that it does not. Only the days strictly between its first
   * and last, since a screenshot can cut a day off at either end. An account
   * has a list when at least three rows are its own: money out of it, money
   * into it as income or borrowing, or a credit line's movements. Cash is not
   * Maya's list because Maya's withdrawals land there.
   *
   * A row taken stands for every row of its record: a borrowing's fees are
   * saved beside it under the same number. Interest into savings is left out:
   * a list's daily interest is booked as one entry by the balance
   * (interestFold.ts), so the days it covers are never row for row.
   */
  const takenRecords = new Set(transactions.filter((t) => takenIds.has(t.id)).map((t) => t.recordNumber));
  const own = new Map<string, string[]>();
  const owns = (key: string, date: string): void => {
    if (!key) return;
    own.set(key, [...(own.get(key) ?? []), date]);
  };
  for (const d of drafts) {
    if ((d.amount ?? 0) <= 0) continue;
    if (d.flow === "Debt") owns(d.debtId ? `line:${d.debtId}` : "", d.date);
    if (d.flow === "Spending" || d.flow === "Transfer") owns(d.fromWallet.trim().toLowerCase(), d.date);
    if (d.flow === "Revenue" || (d.flow === "Debt" && d.debtEffect === "draw")) owns(d.toWallet.trim().toLowerCase(), d.date);
  }
  const notShown: number[] = [];
  const isInterest = (t: Transaction): boolean => t.type === "Revenue" && /interest/i.test(`${t.item} ${t.description}`);
  for (const [key, dates] of own) {
    if (dates.length < 3) continue;
    const sorted = [...dates].sort();
    const first = sorted[0] ?? "";
    const last = sorted[sorted.length - 1] ?? "";
    for (const t of transactions) {
      if (t.date <= first || t.date >= last || takenRecords.has(t.recordNumber) || notShown.includes(t.recordNumber) || isInterest(t)) continue;
      if ((t as Transaction & { deletedAt?: string }).deletedAt) continue;
      const touches = key.startsWith("line:") ? t.debtId === key.slice(5) : t.fromWallet.trim().toLowerCase() === key || t.toWallet.trim().toLowerCase() === key;
      if (touches) notShown.push(t.recordNumber);
    }
  }
  notShown.sort((a, b) => a - b);
  const amountsOf = (indexes: readonly number[]): string => {
    const figures = indexes.map((i) => formatMoney(drafts[i]?.amount ?? 0));
    return figures.length <= 1 ? (figures[0] ?? "") : `${figures.slice(0, -1).join(", ")} and ${figures[figures.length - 1]}`;
  };
  const shown = new Set<number>();
  /*
   * A long list's rows that match as they are, said as their numbers: a
   * catch-up of six screenshots listed seventeen of them one per line above
   * the four that were new (owner, 29 November 2026).
   */
  const plain = already.length > 8 ? already.filter((a) => (!differ.has(a.index) || dayOnly.has(a.index)) && !groups.has(a.record)) : [];
  const plainLine = plain.length > 0 ? [`- ${plain.length} as they are: ${[...new Set(plain.map((a) => a.record))].sort((x, y) => x - y).map(pad).join(", ")}`] : [];
  const alreadyLines = [...already.filter((a) => !plain.includes(a)).flatMap((a) => {
    const group = groups.get(a.record);
    const why = differ.get(a.index);
    if (!group || !group.includes(a.index)) return [`- ${label(drafts[a.index] as Draft)}: ${pad(a.record)}${why ? `, but ${why.join(", and ")}` : ""}`];
    if (shown.has(a.record)) return [];
    shown.add(a.record);
    const total = group.reduce((sum, i) => sum + (drafts[i]?.amount ?? 0), 0);
    const first = drafts[group[0] as number] as Draft;
    return [`- ${amountsOf(group)} ${first.description.trim() || first.item.trim() || first.flow}, ${day(first.date)}: together ${pad(a.record)}, ${formatMoney(total)} as one row`];
  }), ...plainLine];

  const nl = "\n";
  const counted = already.length + missing.length + near.length;
  const nearLines = near.length
    ? [
        `**${near.length}** ${near.length === 1 ? "looks like an entry" : "look like entries"} you have, with a difference to check. Edit the entry if the picture is right; nothing was changed:`,
        ...near.map((n) => `- ${label(drafts[n.index] as Draft)}: likely ${pad(n.record)}, but ${n.why.join(", and ")}`),
      ]
    : [];
  /** A record's rows: a borrowing and its fees share one number. */
  const rowsOf = (r: number): Transaction[] => transactions.filter((t) => t.recordNumber === r);
  /*
   * The same as a row the pictures did show: "this record is a second copy of
   * that one", which is what the owner needs to know to bin one of them.
   */
  const copyOf = (r: number): number | null => {
    const [t] = rowsOf(r);
    if (!t) return null;
    const twin = transactions.find(
      (x) => x.recordNumber !== r && takenRecords.has(x.recordNumber) && x.type === t.type && x.amount === t.amount && x.date === t.date && (x.debtId ?? "") === (t.debtId ?? "") && x.debtEffect === t.debtEffect,
    );
    return twin ? twin.recordNumber : null;
  };
  const shownLine = (r: number): string => {
    const rows = rowsOf(r);
    const [t] = rows;
    if (!t) return `- ${pad(r)}`;
    const total = rows.reduce((sum, x) => sum + x.total, 0);
    const twin = copyOf(r);
    return `- ${pad(r)}: ${formatMoney(total)} ${t.description.trim() || t.item.trim() || t.type}, ${day(t.date)}${twin ? `, the same as ${pad(twin)}, which the pictures do show` : ""}`;
  };
  const notShownLines = notShown.length
    ? [
        `**${notShown.length}** ${notShown.length === 1 ? "entry" : "entries"} in the ledger for those days ${notShown.length === 1 ? "is" : "are"} not in the picture. If the list is the whole of those days, check ${notShown.length === 1 ? "it" : "them"}: the wrong account, or a duplicate:`,
        ...notShown.slice(0, 12).map(shownLine),
        ...(notShown.length > 12 ? [`- and ${notShown.length - 12} more`] : []),
      ]
    : [];
  const checked = balanceLines(balances, missing.map((i) => drafts[i] as Draft), notShown, transactions, pad);
  const main =
    counted === 0
      ? "I could not read any rows with an amount in that picture, so there is nothing to check. A clearer screenshot of the list usually works."
      : missing.length === 0 && near.length === 0
        ? `All ${counted} ${counted === 1 ? "row is" : "rows are"} already in the ledger:${nl}${alreadyLines.join(nl)}`
        : already.length === 0 && near.length === 0
          ? `None of the ${counted} ${counted === 1 ? "row is" : "rows are"} in the ledger yet. ${counted === 1 ? "It is" : "Each is"} below as a card to add.`
          : [
              ...(already.length > 0 ? [`**${already.length} of ${counted}** ${already.length === 1 ? "is" : "are"} already in the ledger:`, ...alreadyLines] : []),
              ...nearLines,
              ...(missing.length > 0
                ? [`**${missing.length}** ${missing.length === 1 ? "is" : "are"} not, and ${missing.length === 1 ? "is" : "are"} below as ${missing.length === 1 ? "a card" : "cards"} to add:`, ...missing.map((i) => `- ${label(drafts[i] as Draft)}`)]
                : []),
            ].join(nl);
  const toEdit = [...differ.keys()].filter((i) => !dayOnly.has(i)).length;
  const differing = toEdit > 0 ? [`${toEdit === 1 ? "One entry differs" : `${toEdit} entries differ`} from the picture as marked above. Edit ${toEdit === 1 ? "it" : "them"} if the picture is right; nothing was changed.`] : [];
  const words = counted === 0 ? main : [main, ...differing, ...notShownLines, ...checked].join(nl);
  return { already, missing, near, notShown, words };
}

/** A balance screen on its own, against the ledger: "Maya Credit: (a figure) on the screenshot". Empty when there is nothing to say. */
export function balancesChecked(balances: readonly ReadBalance[], transactions: readonly Transaction[]): string {
  return balanceLines(balances, [], [], transactions, (n) => `#${String(n).padStart(4, "0")}`).join("\n");
}

/** What a card off a picture does to an account, as if saved. */
function draftDelta(d: Draft, account: string): Centavos {
  const amount = d.amount ?? 0;
  const t = { type: d.flow, fromWallet: d.fromWallet, toWallet: d.toWallet, amount, fee: d.fee, total: amount + d.fee } as unknown as Transaction;
  return walletDelta(t, (w) => w === account);
}

/** What a card off a picture adds to what a credit line is owed. */
function draftOwed(d: Draft, debtId: string): Centavos {
  if (d.flow !== "Debt" || d.debtId !== debtId) return 0;
  const amount = d.amount ?? 0;
  if (d.debtEffect === "draw") return amount + (d.charges ?? 0);
  if (d.debtEffect === "charge") return amount;
  if (d.debtEffect === "repay" || d.debtEffect === "writeoff") return -amount;
  return 0;
}

/** What a credit line is owed once these cards are added. */
export const cardOutstanding = (adding: readonly Draft[], debtId: string, transactions: readonly Transaction[]): Centavos =>
  outstandingOf(transactions, debtId) + adding.reduce((sum, d) => sum + draftOwed(d, debtId), 0);

/**
 * The balances the pictures showed, against the ledger once the missing rows
 * are added: the check that a catch-up is complete. The owner's 29 November
 * catch-up showed Maya's balance, what Maya Credit was owed and Maya
 * Savings' balance. When one differs, the ledger's rows the pictures do not show
 * are tried for a set that comes to exactly the difference, which is how a
 * second copy of a borrowing is found. Reported, never changed.
 */
function balanceLines(
  balances: readonly ReadBalance[],
  adding: readonly Draft[],
  notShown: readonly number[],
  transactions: readonly Transaction[],
  pad: (n: number) => string,
): string[] {
  if (balances.length === 0) return [];
  const lines: string[] = [];
  const seen = new Set<string>();
  for (const b of balances) {
    if (seen.has(b.account)) continue;
    seen.add(b.account);
    let ledger: Centavos;
    let added: Centavos;
    let effect: (r: number) => Centavos;
    if (b.owed) {
      const debtId = transactions.find((t) => t.type === "Debt" && t.item === b.account && t.debtId)?.debtId ?? adding.find((d) => d.flow === "Debt" && d.item === b.account && d.debtId)?.debtId ?? "";
      if (!debtId) continue;
      ledger = outstandingOf(transactions, debtId);
      added = adding.reduce((sum, d) => sum + draftOwed(d, debtId), 0);
      effect = (r) => outstandingOf(transactions.filter((t) => t.recordNumber === r), debtId);
    } else {
      ledger = transactions.reduce((sum, t) => sum + walletDelta(t, (w) => w === b.account), 0);
      added = adding.reduce((sum, d) => sum + draftDelta(d, b.account), 0);
      effect = (r) => transactions.filter((t) => t.recordNumber === r).reduce((sum, t) => sum + walletDelta(t, (w) => w === b.account), 0);
    }
    const after = ledger + added;
    const what = b.owed ? "owed" : "";
    const once = adding.length > 0 ? " once the cards below are added" : "";
    if (after === b.amount) {
      lines.push(`- ${b.account}: ${formatMoney(after)}${what ? ` ${what}` : ""}${once}, the same as the screenshot.`);
      continue;
    }
    const gap = after - b.amount;
    const more = `${formatMoney(Math.abs(gap))} ${gap > 0 ? "more" : "less"} here`;
    // Up to three of the rows the pictures do not show, coming to exactly the difference.
    const candidates = notShown.map((r) => ({ r, e: effect(r) })).filter((c) => c.e !== 0);
    let explains: number[] | null = null;
    for (let i = 0; i < candidates.length && !explains; i += 1) {
      const a = candidates[i]!;
      if (a.e === gap) explains = [a.r];
      for (let j = i + 1; j < candidates.length && !explains; j += 1) {
        const c = candidates[j]!;
        if (a.e + c.e === gap) explains = [a.r, c.r];
        for (let k = j + 1; k < candidates.length && !explains; k += 1) {
          const e = candidates[k]!;
          if (a.e + c.e + e.e === gap) explains = [a.r, c.r, e.r];
        }
      }
    }
    lines.push(
      `- ${b.account}: ${formatMoney(after)}${what ? ` ${what}` : ""} here${once}, ${formatMoney(b.amount)} on the screenshot: ${more}.` +
        (explains
          ? ` ${explains.map(pad).join(explains.length === 2 ? " and " : ", ")} ${explains.length === 1 ? "is" : "are"} in your ledger but not on the screenshots, and ${explains.length === 1 ? "is" : "together are"} exactly that. If ${explains.length === 1 ? "it is a copy or a mistake, bin it" : "they are copies or mistakes, bin them"}; nothing was changed.`
          : ` Something on days the screenshots do not show is missing or counted twice. Send the list for those days, or check them in Database.`),
    );
  }
  return lines.length > 0 ? ["**Checked against the balances on the screenshots:**", ...lines] : [];
}
