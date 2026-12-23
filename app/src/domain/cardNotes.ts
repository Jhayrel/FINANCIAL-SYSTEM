/**
 * The notes under a card, as the card reads now.
 *
 * A card keeps every note made while it was read and changed. One that names
 * what the card no longer says is out of date: "Thats online buy load" made
 * a Random necessities card Online Buy, and "Booked as Random necessities,
 * which you have used 767 times" stayed under it (owner, 27 October 2026:
 * "Its struggling in editing"). The same happens when the form changes the
 * kind with Edit first. Shown notes follow what the card says; the record of
 * what was read keeps them all.
 */
import { formatMedium } from "./dates";
import type { Draft } from "./entry";
import { formatMoney } from "./money";

const BOOKED = /^Booked as ([^,:.]+?)(?:,| which| as |:|\.)/;

/** What a "Still needs" note names, and whether the card still lacks it. */
const STILL: readonly [RegExp, (d: Partial<Draft>) => boolean][] = [
  [/the amount/, (d) => d.amount === undefined || d.amount === null || d.amount <= 0],
  [/the wallet it came from/, (d) => d.fromWallet === undefined || d.fromWallet.trim() === ""],
  [/the wallet it went to/, (d) => d.sentOut !== true && (d.toWallet === undefined || d.toWallet.trim() === "")],
  [/the date/, (d) => d.date === undefined || d.date === ""],
];

/*
 * A card answered "Sent to someone" became money sent out of the accounts
 * and still said "Still needs one thing: the wallet it went to" and "Say
 * what it was for, or sent to someone" under it, so it read as unanswered
 * and was thrown away (owner, 15 November 2026). Those notes go once the
 * card says what they asked for.
 */
function stillTrue(note: string, draft: Partial<Draft>): boolean {
  if (/^Still needs\b/.test(note)) {
    const named = STILL.filter(([re]) => re.test(note));
    return named.length === 0 || named.some(([, lacks]) => lacks(draft));
  }
  if (/\bSay what it was for, or "sent to someone"/.test(note)) return draft.sentOut !== true && draft.flow !== "Transfer" && !(draft.item ?? "").trim();
  return true;
}

/*
 * A wallet note names the wallet the card had when it was written: "Paid
 * from Cash, which is where 13 of these came from" stayed under a card
 * moved to another wallet, beside "From Wallet B instead." (14 December 2026
 * chat run). A note naming a wallet the card no longer has is out of date.
 */
const PAID_FROM = /^Paid from (.+?)(?:, which|: )/;
const PAID_INTO = /^Into (.+?): /;

function walletStillSo(note: string, draft: Partial<Draft>): boolean {
  const named = PAID_FROM.exec(note)?.[1];
  if (named !== undefined && draft.fromWallet !== undefined && draft.fromWallet.trim() !== named.trim()) return false;
  const into = PAID_INTO.exec(note)?.[1];
  if (into !== undefined && draft.toWallet !== undefined && draft.toWallet.trim() !== into.trim()) return false;
  return true;
}

/** The changes a reply made (`capture.ts`, `cardFix.ts`), one sentence each. Several may stand in one note. */
type Field = "from" | "to" | "both" | "date" | "fee" | "item" | "amount";
const CHANGES: readonly [Field, RegExp, (m: RegExpExecArray, d: Partial<Draft>) => boolean][] = [
  ["both", /^(?:A transfer from|From) (.+?) to (.+?) instead\./, (m, d) => same(m[1], d.fromWallet) && same(m[2], d.toWallet)],
  ["to", /^(?:A transfer to|To|Into) (.+?) instead\./, (m, d) => same(m[1], d.toWallet)],
  ["from", /^From (.+?) instead\./, (m, d) => same(m[1], d.fromWallet)],
  ["date", /^Dated ([A-Z][a-z]+ \d{1,2}, \d{4})(?:, as you said)?\./, (m, d) => !d.date || m[1] === formatMedium(d.date)],
  ["fee", /^Fee set to (?:PHP |₱)?([\d,]+(?:\.\d\d)?)\./, (m, d) => d.fee === undefined || same(m[1], formatMoney(d.fee).replace("₱", ""))],
  ["fee", /^(?:Fee taken off|It has no fee already)\./, (_, d) => !d.fee],
  ["amount", /^(?:Amount changed|\S+ (?:added|taken off), from \S+ to \S+|(?:Doubled|Halved), from \S+ to \S+)\./, () => true],
  ["item", /^(?:Item set to|Filed as) (.+?)(?:, as (?:a bill|a subscription|a kind of spending|you said))?\./, (m, d) => same(m[1], d.item)],
  ["item", /^([^.]{1,40}?) instead\./, (m, d) => same(m[1], d.item)],
];

function same(a: string | undefined, b: string | undefined): boolean {
  return b === undefined || (a ?? "").trim().toLowerCase() === b.trim().toLowerCase();
}

/** A note as the changes it is made of, or null when any of it is something else. */
function changesOf(note: string): { readonly field: Field; readonly text: string; readonly so: (d: Partial<Draft>) => boolean }[] | null {
  const out: { field: Field; text: string; so: (d: Partial<Draft>) => boolean }[] = [];
  let rest = note.trim();
  while (rest) {
    const hit = CHANGES.map(([field, re, so]) => ({ field, so, m: re.exec(rest) })).find((c) => c.m !== null);
    if (!hit?.m) return null;
    const m = hit.m;
    out.push({ field: hit.field, text: m[0], so: (d) => hit.so(m, d) });
    rest = rest.slice(m[0].length).trim();
  }
  return out;
}

/*
 * "The other way around" left "To Wallet A instead." on a transfer now going
 * to Cash, and a day changed twice was said twice (23 December 2026 sweep).
 * Of the changes made by replies, the last one to each part of the card is
 * said, and only while it is what the card says.
 */
function onlyLast(notes: readonly string[], draft: Partial<Draft>): string[] {
  const told = new Set<Field>(notes.some((n) => /^Changed on the card from /.test(n)) ? ["amount"] : []);
  const out: string[] = [];
  for (const note of [...notes].reverse()) {
    const changes = changesOf(note);
    if (!changes) {
      out.push(note);
      continue;
    }
    const kept = [...changes].reverse().filter((c) => {
      if (told.has(c.field) || ((c.field === "from" || c.field === "to") && told.has("both")) || !c.so(draft)) return false;
      told.add(c.field);
      return true;
    });
    if (kept.length > 0) out.push(kept.reverse().map((c) => c.text).join(" "));
  }
  return out.reverse();
}

export function currentNotes(all: readonly string[], draft: Pick<Draft, "item"> & Partial<Draft>): string[] {
  const item = draft.item.trim().toLowerCase();
  // "Which is where 22 of these came from" counts the kind it was booked as, not the one it is now.
  const rebooked = all.some((n) => ((b) => b !== undefined && item !== "" && b.trim().toLowerCase() !== item)(BOOKED.exec(n)?.[1]));
  return onlyLast(all, draft).filter((note) => {
    if (rebooked && /^Paid from .+, which is where \d+ of these came from\.?$/.test(note)) return false;
    if (!stillTrue(note, draft) || !walletStillSo(note, draft)) return false;
    const booked = BOOKED.exec(note)?.[1]?.trim().toLowerCase();
    // Borrowing, money sent and transfers say what kind of row it is, not a kind of spending.
    if (!booked || /^(?:borrowing|money sent|a transfer)\b/.test(booked)) return true;
    // A kind of spending under a card that is now a transfer or a debt says what it no longer is.
    if (draft.flow === "Transfer" || draft.flow === "Debt") return false;
    return !item || booked === item;
  });
}
