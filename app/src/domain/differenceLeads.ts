/**
 * Which lead on a difference is the likeliest, and why.
 *
 * ── What was wrong ────────────────────────────────────────────────────────
 *
 * One known mistake at a time was planted in a real ledger, more than a
 * thousand of them, and `investigate` was told the true balance (1 January
 * 2027). Two entries that only looked alike were called "found" whatever the
 * difference was, and everything else was then worked out from what they left
 * over: a fee left out was never named, and an entry on the wrong account
 * was first in 7 of 100. The leads themselves came in the order they were
 * looked for, the newest first, so the one that fitted stood behind four
 * that did not.
 *
 * ── How they are weighed ──────────────────────────────────────────────────
 *
 * Every lead closes the difference to the centavo; that is why it is a lead.
 * What tells them apart is the rest of the ledger: what this kind usually
 * costs, which account usually pays it, which way it usually goes, what the
 * entry's own words say it was. Each is counted, never guessed, and the one
 * sentence of it that decided is said beside the lead. Nothing is changed by
 * any of this: a lead is a place to look.
 */

import type { Clue, Slip } from "./investigate";
import { walletDelta } from "./balances";
import { addDays, daysBetween, formatMedium } from "./dates";
import { KEPT_NOTE } from "./integrity";
import { formatMoney, parseAmount, type Centavos } from "./money";
import type { IsoDate, Transaction } from "./types";
import { median } from "./usualIncome";

const moved = (t: Transaction, account: string): Centavos => walletDelta(t, (w) => w === account);
const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Looked at once and kept: never brought up again as a copy. */
export const isKept = (t: Transaction): boolean => t.notes.includes(KEPT_NOTE);

/** What an entry is, to set it beside others like it: its kind, or the way the money went. */
const sortOf = (t: Transaction): string => (t.type === "Transfer" ? `${t.fromWallet} to ${t.toWallet}` : t.item.trim());

export interface LeadContext {
  readonly all: readonly Transaction[];
  readonly account: string;
  readonly asOf: IsoDate;
}

export interface Lead {
  readonly clue: Clue;
  readonly weight: number;
}

/** The others of the same sort in the year before, newest first. */
function othersLike(row: Transaction, c: LeadContext): Transaction[] {
  const sort = sortOf(row);
  if (!sort) return [];
  const from = addDays(c.asOf, -365);
  return c.all
    .filter((t) => t.id !== row.id && t.date >= from && t.type === row.type && same(sortOf(t), sort))
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** A figure written in the entry's own words: "1000 gas", "lunch 150". Null when there is none, or more than one. */
function figureInWords(t: Transaction): Centavos | null {
  const said = [...t.description.matchAll(/(?<![\d.,:/#-])(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d{2,7}(?:\.\d{1,2})?)(?![\d:/%-]|\s*(?:x\b|pcs?\b|pieces?\b|kg\b|km\b|am\b|pm\b|days?\b|weeks?\b|months?\b|st\b|nd\b|rd\b|th\b))/gi)]
    .map((m) => parseAmount(m[1]!))
    .filter((v): v is Centavos => v !== null && v > 0)
    // A year is not a price.
    .filter((v) => v < 200_000 || v > 210_000 || v % 100 !== 0);
  return said.length === 1 ? said[0]! : null;
}

interface Fit {
  readonly score: number;
  readonly because: string;
}

/** Whether another figure suits an entry better than the one it has, by its own words and by what its kind costs. */
function fitOf(row: Transaction, fixed: Centavos, c: LeadContext): Fit {
  const written = figureInWords(row);
  if (written !== null && written === fixed) return { score: 1, because: `Its own description says ${formatMoney(fixed)}.` };
  const against = written !== null && written === row.amount ? -0.5 : 0;
  const prices = othersLike(row, c).slice(0, 40).map((t) => t.amount);
  if (prices.length < 3) return { score: against, because: "" };
  const times = (v: Centavos): number => prices.filter((p) => p === v).length;
  const name = row.type === "Transfer" ? "A transfer this way" : row.item.trim();
  if (times(fixed) >= 2 && times(row.amount) === 0) return { score: 0.9 + against, because: `${name} was ${formatMoney(fixed)} ${times(fixed)} other times, and never ${formatMoney(row.amount)}.` };
  const mid = median(prices);
  const far = (v: Centavos): number => Math.abs(Math.log(v / mid));
  const nearer = Math.max(-1, Math.min(1, (far(row.amount) - far(fixed)) / 2)) + (times(row.amount) >= 2 ? -0.4 : 0) + against;
  return { score: nearer, because: nearer >= 0.4 ? `${name} is usually about ${formatMoney(mid)}.` : "" };
}

/** The share of an entry's kind that goes through an account, with enough of them to say. */
function usualAccount(row: Transaction, account: string, c: LeadContext): { share: number; of: number; here: number } | null {
  const like = othersLike(row, c).slice(0, 12);
  if (row.type === "Transfer" || like.length < 4) return null;
  const here = like.filter((t) => t.fromWallet === account || t.toWallet === account).length;
  return { share: here / like.length, of: like.length, here };
}

/** Which way a kind goes in every other entry: 1 when only this entry goes this way, 0 when it always does, null when there are too few. */
function oddWay(row: Transaction, c: LeadContext): number | null {
  if (row.type === "Transfer" || !row.item.trim()) return null;
  const like = c.all.filter((t) => t.id !== row.id && same(t.item, row.item) && (t.type === "Spending" || t.type === "Revenue"));
  if (like.length < 3) return null;
  return like.filter((t) => t.type !== row.type).length / like.length;
}

/** How likely one lead is, 0 to 1, with the sentence that says why when there is one. */
export function weigh(clue: Clue, left: Centavos, c: LeadContext): Lead {
  const as = (weight: number, because = ""): Lead => ({ clue: because ? { ...clue, because } : clue, weight });
  switch (clue.kind) {
    case "duplicate":
      // Said in the same words, or the same kind, on one day; the same thing a day later is often simply bought again.
      return as(clue.loose ? (clue.row.date === clue.twin.date ? (same(clue.row.item, clue.twin.item) ? 0.85 : 0.5) : 0.45) : 0.95);
    case "mistyped": {
      if (clue.how === "fee-in") return as(0.8);
      // Many figures are one a kind has had before; one digit away from it is a slip, further is a coincidence as often.
      if (clue.how === "seen") return as(oneDigit(clue.row.amount, clue.amount) ? 0.55 : 0, fitOf(clue.row, clue.amount, c).because);
      const fit = fitOf(clue.row, clue.amount, c);
      return as(Math.max(0.05, Math.min(0.97, 0.45 + 0.5 * fit.score)), fit.because);
    }
    case "backwards": {
      const odd = oddWay(clue.row, c);
      if (odd === null) return as(0.4);
      return odd >= 0.7 ? as(0.85, `${clue.row.item.trim()} is money ${clue.explains > 0 ? "out" : "in"} every other time.`) : as(odd <= 0.3 ? 0.15 : 0.4);
    }
    case "wrong-account": {
      // Cash out of a machine went into the wallet that holds cash: no other account could have had it.
      if (clue.row.toWallet === clue.other && /\b(?:atm|withdr[ae]w\w*|bancnet)\b/i.test(`${clue.row.description} ${clue.row.notes}`)) return as(0.05);
      const use = usualAccount(clue.row, c.account, c);
      if (!use) return as(0.35);
      return use.share >= 0.6 ? as(0.75, `${clue.row.item.trim()} usually goes through ${c.account}: ${use.here} of the last ${use.of}.`) : as(use.share <= 0.2 ? 0.12 : 0.35);
    }
    case "half":
      return as(clue.row.type === "Transfer" ? 0.8 : 0.6);
    case "fee-missing":
      return as(clue.often ? 0.85 : 0.45);
    case "fee-inside":
      return as(clue.explains === left ? 0.9 : 0.55);
    case "ahead":
      return as(clue.explains === left ? 0.9 : 0.5);
    case "estimate":
      // A guess is a round figure: it is not where a few centavos went.
      return as(Math.abs(left) < 100 ? 0.05 : 0.7);
    case "usual":
      return as(clue.every === "month" ? 0.6 : 0.4);
    case "several":
      return as(0.7);
    case "together": {
      if (clue.rows.length > 1) return as(0.2);
      const t = clue.rows[0]!;
      // A bill at its usual price was paid; it is not an entry that never happened.
      const price = othersLike(t, c).filter((o) => o.amount === t.amount).length;
      return as(price >= 3 ? 0.25 : 0.42);
    }
    case "unrecorded": {
      if (Math.abs(left) < 100) return as(0, "Under a peso is nearly always centavos left off one entry, or cashback or interest in centavos: look at the card and online ones first.");
      if (clue.direction !== "out" || left > 10_000) return as(0);
      const paid = c.all.filter((t) => t.fee === left && t.fromWallet === c.account && t.date >= addDays(c.asOf, -180)).length;
      return as(0, paid >= 2 ? `${formatMoney(left)} is a fee ${c.account} has paid ${paid} times in six months, so a payment saved with none may have had it.` : "");
    }
    default:
      return as(0);
  }
}

/** Two figures one digit apart, as a finger on the next key makes them. */
function oneDigit(a: Centavos, b: Centavos): boolean {
  const [x, y] = [String(a), String(b)];
  return x.length === y.length && [...x].filter((d, i) => d !== y[i]).length === 1;
}

/** The newest day among the entries a lead names. */
function newestDay(clue: Clue): IsoDate {
  const rows = "parts" in clue ? clue.parts.flatMap((p) => ("row" in p ? [p.row] : "rows" in p ? [...p.rows] : [])) : "row" in clue ? [clue.row] : "rows" in clue ? [...clue.rows] : [];
  return rows.reduce((d, t) => (t.date > d ? t.date : d), "");
}

/**
 * The last day this account was settled by hand: spending, or money in, "not
 * written down at the time", added to make the ledger match. What was wrong
 * before it went into that figure, so it is not in the difference there is now.
 */
export function settledOn(c: LeadContext): IsoDate | null {
  let day: IsoDate = "";
  for (const t of c.all) if (t.date > day && t.date <= c.asOf && /\b(?:not written down|unknown spending)\b/i.test(t.description) && moved(t, c.account) !== 0) day = t.date;
  return day || null;
}

/** The leads worth showing, the likeliest first. Money nobody wrote down stays last: it is the answer when none of them is. */
export function rankLeads(clues: readonly Clue[], left: Centavos, c: LeadContext, most = 5): Lead[] {
  const last: readonly Clue[] = clues.filter((k) => k.kind === "unrecorded" || k.kind === "cash");
  const settled = settledOn(c);
  const ranked = clues
    .filter((k) => !last.includes(k))
    .map((k) => weigh(k, left, c))
    // Before the day the account was last settled, whatever was wrong went into that estimate.
    .map((l) => (settled && l.clue.kind !== "estimate" && newestDay(l.clue) <= settled ? { ...l, weight: l.weight * 0.6 } : l))
    .sort((a, b) => b.weight - a.weight || newestDay(b.clue).localeCompare(newestDay(a.clue)));
  const best = ranked[0]?.weight ?? 0;
  // One entry, one lead: the strongest thing said of it.
  const said = new Set<string>();
  let weak = 0;
  const kept = ranked.filter((l) => {
    if (l.weight < Math.max(0.1, best - 0.5)) return false;
    // A round figure meets half a dozen entries by chance: the newest two of those say it as well as six do.
    if (l.weight < 0.45 && (weak += 1) > 2) return false;
    const id = "row" in l.clue ? l.clue.row.id : "rows" in l.clue && l.clue.rows.length === 1 ? l.clue.rows[0]!.id : null;
    if (id === null) return true;
    if (said.has(id)) return false;
    said.add(id);
    return true;
  });
  return [...kept.slice(0, most), ...last.map((clue) => weigh(clue, left, c))];
}

// ── Leads the ledger holds whatever the difference is ─────────────────────

/**
 * The same payment entered twice in other words: typed once, and added again
 * from its receipt. Only when it is the whole of what is left, since two
 * equal figures on one day are often two things.
 */
export function looseCopies(rows: readonly Transaction[], c: LeadContext, left: Centavos): Clue[] {
  const fits = rows.filter((t) => moved(t, c.account) === left && !isKept(t));
  const out: Clue[] = [];
  for (const row of fits) {
    const twin = c.all
      .filter((t) => t.id !== row.id && t.partOf !== row.id && row.partOf !== t.id && moved(t, c.account) === left && Math.abs(daysBetween(t.date, row.date)) <= 1)
      .filter((t) => t.recordNumber < row.recordNumber || (t.recordNumber === row.recordNumber && t.id < row.id))
      .sort((a, b) => Math.abs(daysBetween(a.date, row.date)) - Math.abs(daysBetween(b.date, row.date)) || Number(same(b.item, row.item)) - Number(same(a.item, row.item)))[0];
    if (twin) out.push({ kind: "duplicate", row, twin, explains: left, loose: true });
  }
  return out;
}

/** The fee a way of moving money usually costs, or the one of them that `fits`, and how often it costs one. */
function feeOf(from: string, to: string, all: readonly Transaction[], fits: (fee: Centavos) => boolean = () => true): { fee: Centavos; often: boolean } | null {
  const way = all.filter((t) => t.type === "Transfer" && t.fromWallet === from && t.toWallet === to).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 24);
  const costs = way.filter((t) => t.fee > 0).map((t) => t.fee);
  const usual = [...new Set(costs)].filter(fits).map((fee) => ({ fee, times: costs.filter((v) => v === fee).length })).sort((a, b) => b.times - a.times)[0];
  return usual && (usual.times >= 2 || costs.length >= 3) ? { fee: usual.fee, often: usual.times >= 2 && costs.length / way.length >= 0.6 } : null;
}

/** Transfers with no fee on a way that usually costs one, by the way: `n` of them make the difference. */
export function missingFees(rows: readonly Transaction[], c: LeadContext, left: Centavos): Clue[] {
  if (left <= 0 || left > 20_000) return [];
  const ways = new Map<string, Transaction[]>();
  for (const t of rows) if (t.type === "Transfer" && t.fromWallet === c.account && t.fee === 0) ways.set(t.toWallet, [...(ways.get(t.toWallet) ?? []), t]);
  const out: Clue[] = [];
  for (const [to, list] of ways) {
    const usual = feeOf(c.account, to, c.all, (fee) => left % fee === 0);
    if (!usual) continue;
    const n = left / usual.fee;
    const bare = [...list].sort((a, b) => b.date.localeCompare(a.date) || b.recordNumber - a.recordNumber);
    if (n > bare.length) continue;
    // Which of several it was is not something to guess: three at most are named, and it is said that it is one of them.
    if (n < bare.length && n > 1) continue;
    out.push({ kind: "fee-missing", rows: n === bare.length ? bare : bare.slice(0, 3), fee: usual.fee, explains: left, often: usual.often, ...(n < bare.length ? { oneOf: bare.length } : {}) });
  }
  return out;
}

/** An amount typed with the fee already in it, and the fee again in Fee: 518.00 and 18.00 for 500.00 moved. */
export function feesTwice(rows: readonly Transaction[], c: LeadContext, left: Centavos): Clue[] {
  return rows
    .filter((t) => t.fee > 0 && t.fee === -left && t.fromWallet === c.account && t.amount > t.fee && t.amount % 5_000 !== 0 && (t.amount - t.fee) % 5_000 === 0)
    .slice(0, 2)
    .map((row) => ({ kind: "mistyped", row, amount: row.amount - row.fee, how: "fee-in" as Slip, explains: left }));
}

/**
 * A move between two accounts saved on one side only: money that left
 * another account with nowhere named, or that arrived there from nowhere.
 */
export function halfTransfers(c: LeadContext, left: Centavos, from: IsoDate): Clue[] {
  const names = new RegExp(`\\b${c.account.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
  return c.all
    .filter((t) => t.date >= from && t.date <= c.asOf && t.amount === Math.abs(left) && moved(t, c.account) === 0 && !t.partOf)
    .filter((t) => {
      const words = `${t.description} ${t.notes}`;
      if (left < 0) return t.fromWallet !== "" && t.toWallet === "" && (t.type === "Transfer" || (t.type === "Spending" && (names.test(words) || /\b(?:transfer(?:red)?|withdr[ae]w\w*|cash\s*(?:in|out)|moved|top\s*up)\b/i.test(words))));
      return t.type === "Revenue" && t.toWallet !== "" && (names.test(words) || /\b(?:transfer(?:red)?|cash\s*in|moved|top\s*up)\b/i.test(words));
    })
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 2)
    .map((row) => ({ kind: "half", row, other: left < 0 ? row.fromWallet : row.toWallet, explains: left }));
}

/** An entry saved at another figure than its own description gives, or than its kind has taken every time. */
export function oddPrices(rows: readonly Transaction[], c: LeadContext): Clue[] {
  const out: Clue[] = [];
  for (const row of rows) {
    if (row.type === "Debt" || row.type === "Transfer" || row.fee > 0) continue;
    const effect = (amount: Centavos): Centavos => Math.sign(moved(row, c.account)) * (row.amount - amount);
    const written = figureInWords(row);
    if (written !== null && written !== row.amount && String(written).length <= String(row.amount).length + 1 && String(written).length + 1 >= String(row.amount).length) {
      out.push({ kind: "mistyped", row, amount: written, how: "words", explains: effect(written) });
      continue;
    }
    const before = othersLike(row, c).slice(0, 6).map((t) => t.amount);
    const steady = before[0];
    if (before.length >= 3 && steady !== undefined && before.every((v) => v === steady) && steady !== row.amount) out.push({ kind: "mistyped", row, amount: steady, how: "price", explains: effect(steady) });
  }
  return out;
}

/** An entry that, set at the one figure that closes the difference, is at a price its kind has had before, and now is at one it never had. */
export function seenPrices(rows: readonly Transaction[], c: LeadContext, left: Centavos): Clue[] {
  const byKind = new Map<string, Map<Centavos, number>>();
  for (const t of c.all) {
    if (t.type !== "Spending" && t.type !== "Revenue") continue;
    const k = `${t.type}|${t.item.trim().toLowerCase()}`;
    const seen = byKind.get(k) ?? new Map<Centavos, number>();
    seen.set(t.amount, (seen.get(t.amount) ?? 0) + 1);
    byKind.set(k, seen);
  }
  return rows.flatMap((row): Clue[] => {
    const seen = byKind.get(`${row.type}|${row.item.trim().toLowerCase()}`);
    const amount = row.amount - Math.sign(moved(row, c.account)) * left;
    if (!seen || !row.item.trim() || amount <= 0 || (seen.get(amount) ?? 0) < 2 || (seen.get(row.amount) ?? 0) > 1) return [];
    return [{ kind: "mistyped", row, amount, how: "seen", explains: left }];
  });
}

/**
 * Two or three of the things already odd in the ledger that make the whole
 * difference between them: a copy and a fee left out. Each has a reason of
 * its own, so a sum to the centavo is not the coincidence it is between any
 * two entries.
 */
export function addingUp(odd: readonly Clue[], left: Centavos): Clue | null {
  const list = odd.filter((k) => k.explains !== 0).slice(0, 16);
  const rowOf = (k: Clue): string => ("row" in k ? k.row.id : "rows" in k ? (k.rows[0]?.id ?? "") : "");
  for (let i = 0; i < list.length; i += 1)
    for (let j = i + 1; j < list.length; j += 1) {
      const two = [list[i]!, list[j]!];
      if (rowOf(two[0]!) === rowOf(two[1]!)) continue;
      if (two[0]!.explains + two[1]!.explains === left) return { kind: "several", parts: two, explains: left };
    }
  for (let i = 0; i < list.length; i += 1)
    for (let j = i + 1; j < list.length; j += 1)
      for (let k = j + 1; k < list.length; k += 1) {
        const three = [list[i]!, list[j]!, list[k]!];
        if (new Set(three.map(rowOf)).size < 3) continue;
        if (three.reduce((s, x) => s + x.explains, 0) === left) return { kind: "several", parts: three, explains: left };
      }
  return null;
}

/** Transfers with no fee, one by one, on a way that nearly always costs one: odd whatever the difference is. */
export function bareTransfers(rows: readonly Transaction[], c: LeadContext): Clue[] {
  return rows.flatMap((t): Clue[] => {
    if (t.type !== "Transfer" || t.fromWallet !== c.account || t.fee !== 0) return [];
    const usual = feeOf(c.account, t.toWallet, c.all);
    return usual?.often ? [{ kind: "fee-missing", rows: [t], fee: usual.fee, explains: usual.fee, often: true }] : [];
  });
}

/**
 * A line of the account's own history with no entry on this account, set
 * against the rest of the ledger before it is called missing.
 *
 * Moved here when it is plainly the same payment: the same words, a figure
 * nobody pays twice in a day, or a kind this account usually pays. A round
 * figure on the same day is as often another purchase, so that one stays
 * missing and the entry it might be is named beside it.
 */
export function lineElsewhere(line: { readonly date: IsoDate; readonly amount: Centavos; readonly description: string }, here: readonly Transaction[], c: LeadContext, taken: ReadonlySet<string>): Clue {
  const sum = Math.abs(line.amount);
  const explains = -line.amount;
  const missing: Clue = { kind: "missing", line, explains };
  const day = (t: Transaction): number => Math.abs(daysBetween(t.date, line.date));

  if (line.amount < 0 && sum <= 10_000 && (/\b(?:fee|charge|instapay|pesonet|service)\b/i.test(line.description) || c.all.filter((t) => t.fee === sum).length >= 3)) {
    const bare = here
      .filter((t) => t.fee === 0 && t.fromWallet === c.account && t.amount > sum && day(t) <= 1 && !taken.has(t.id) && (t.type === "Transfer" || t.type === "Spending" || t.type === "Debt"))
      .sort((a, b) => day(a) - day(b) || Number(b.type === "Transfer") - Number(a.type === "Transfer"));
    // One payment that day with no fee, or one transfer among them: any more and it is a guess.
    const one = bare.filter((t) => t.type === "Transfer" && day(t) === day(bare[0]!));
    const row = bare.length === 1 ? bare[0] : one.length === 1 ? one[0] : undefined;
    if (row) return { kind: "fee-missing", rows: [row], fee: sum, explains, line };
  }

  const fits = c.all
    .filter((t) => day(t) <= 2 && !taken.has(t.id) && !t.partOf && t.type !== "Debt" && moved(t, c.account) === 0 && (t.amount === sum || t.total === sum))
    .sort((a, b) => day(a) - day(b));
  const half = fits.find((t) => line.amount > 0 && t.type === "Transfer" && t.fromWallet !== "" && t.toWallet === "" && day(t) <= 1);
  if (half) return { kind: "half", row: half, other: half.fromWallet, explains, because: `The history shows it arriving on ${formatMedium(line.date)}.` };

  const row = fits.find((t) => [t.fromWallet, t.toWallet].some((w) => w !== "" && Math.sign(moved(t, w)) === Math.sign(line.amount)));
  if (!row) return missing;
  const other = [row.fromWallet, row.toWallet].find((w) => w !== "" && Math.sign(moved(row, w)) === Math.sign(line.amount))!;
  const words = (text: string): string[] => text.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);
  const its = new Set(words(`${row.item} ${row.description}`));
  const alike = words(line.description).some((w) => its.has(w));
  const use = usualAccount(row, c.account, c);
  const itsOwn = sum % 5_000 !== 0 && sum > 10_000;
  const shown = `The history shows it on ${formatMedium(line.date)}.`;
  if (day(row) <= 1 && (alike || itsOwn || (use !== null && use.share >= 0.6))) return { kind: "wrong-account", row, other, explains, because: shown };
  return { ...missing, because: `If it is ${`#${String(row.recordNumber).padStart(4, "0")}`}, filed on ${other} for the same amount, edit that one to this account instead of adding it again.` };
}
