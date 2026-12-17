/**
 * Money the owner said is coming, remembered until it comes, and matched to
 * the entry that brings it.
 *
 * The owner, 17 December 2026: "add a memory to ai like it will know our
 * conversations ... if serious like I expect 5000 it will know like 'you
 * mentioned last week' then 'the 5000 arrived in your account, this is the
 * things I can help you'". `keepInMind` already pinned the newest income
 * said, with no day and no way to tell it had come. Here each one said is
 * kept with its day, and the ledger says whether it has arrived.
 *
 * Only the owner's own words, and only money coming in. A match is a
 * revenue entry of about the same amount (a tenth either way), dated from
 * the day it was said to two weeks after the day it was expected.
 */
import { expectedIncomeIn } from "./budgetAdvice";
import type { Centavos } from "./money";
import type { IsoDate, Transaction } from "./types";

export interface Expected {
  readonly amount: Centavos;
  /** The day it was said to come; absent when no day was said. */
  readonly on?: IsoDate | undefined;
  /** The day it was said. */
  readonly saidOn: IsoDate;
  readonly text: string;
}

export interface ExpectedState extends Expected {
  /** The entry that brought it, when one has. */
  readonly arrived?: Transaction | undefined;
  /** Days past the day it was due, when it has not come. 0 when not late or no day was said. */
  readonly late: number;
}

const DAY_MS = 86_400_000;
const shift = (d: IsoDate, n: number): IsoDate => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const apart = (a: IsoDate, b: IsoDate): number => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** The day a message says money comes, read from the day it was said. */
export function dayIn(text: string, saidOn: IsoDate): IsoDate | undefined {
  const t = text.toLowerCase();
  if (/\btoday\b|\bngayon\b/.test(t)) return saidOn;
  if (/\btomorrow\b|\bbukas\b/.test(t)) return shift(saidOn, 1);
  if (/\bnext\s+week\b/.test(t)) return shift(saidOn, 7);
  const md = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})\b|\b(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/.exec(t);
  if (md) {
    const m = MONTHS.indexOf((md[1] ?? md[4] ?? "").slice(0, 3)) + 1;
    const d = Number(md[2] ?? md[3]);
    let y = Number(saidOn.slice(0, 4));
    let day = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    // "January 5", said in December, is next year's.
    if (apart(saidOn, day) < -60) {
      y += 1;
      day = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
    return Number.isNaN(Date.parse(`${day}T00:00:00Z`)) ? undefined : day;
  }
  const wd = /\b(?:on\s+|this\s+|next\s+|sa\s+)?(sun|mon|tue|wed|thu|fri|sat)(?:day|nesday|sday|rsday|urday)?\b/.exec(t);
  if (wd?.[1]) {
    const want = WEEKDAYS.indexOf(wd[1]);
    const dow = new Date(`${saidOn}T00:00:00Z`).getUTCDay();
    const ahead = (want - dow + 7) % 7;
    return shift(saidOn, ahead === 0 && /\bnext\s/.test(wd[0]) ? 7 : ahead);
  }
  return undefined;
}

/**
 * Each sum the owner said is coming, newest first, one per amount: the
 * latest saying of it wins. Only the last 45 days, and never a question
 * about money already in.
 */
export function expectedSaid(said: readonly { readonly text: string; readonly day: IsoDate }[], asOf: IsoDate): Expected[] {
  const out = new Map<number, Expected>();
  const newest = [...said].sort((a, b) => b.day.localeCompare(a.day));
  for (const m of newest) {
    if (apart(m.day, asOf) > 45) continue;
    if (!/\b(?:expect\w*|will\s+(?:receive|get|have)|i'?ll\s+(?:receive|get|have)|getting|coming|arriv\w*|incoming|darating|matatanggap|makukuha)\b/i.test(m.text)) continue;
    const amount = expectedIncomeIn(m.text);
    if (amount === null || out.has(amount)) continue;
    out.set(amount, { amount, on: dayIn(m.text, m.day), saidOn: m.day, text: m.text });
  }
  return [...out.values()];
}

/** Whether each has come, by the revenue entries; never one entry for two. */
export function expectedState(expected: readonly Expected[], transactions: readonly Transaction[], asOf: IsoDate): ExpectedState[] {
  const used = new Set<string>();
  return expected.map((e) => {
    const until = shift(e.on ?? e.saidOn, 14);
    const target = e.on ?? e.saidOn;
    const fits = transactions
      .filter((t) => t.type === "Revenue" && t.category !== "Opening" && !used.has(t.id))
      .filter((t) => t.date >= shift(e.saidOn, -1) && t.date <= until)
      .filter((t) => t.total * 10 >= e.amount * 9 && t.total * 10 <= e.amount * 11)
      .sort((a, b) => Math.abs(apart(target, a.date)) - Math.abs(apart(target, b.date)) || Math.abs(a.total - e.amount) - Math.abs(b.total - e.amount));
    const arrived = fits[0];
    if (arrived) used.add(arrived.id);
    const late = !arrived && e.on && e.on < asOf ? apart(e.on, asOf) : 0;
    return { ...e, ...(arrived ? { arrived } : {}), late };
  });
}

/** One line each, for the model's pinned memory. */
export function expectedLines(states: readonly ExpectedState[], money: (c: Centavos) => string): string[] {
  return states.map((s) => {
    const said = `They said on ${s.saidOn} that ${money(s.amount)} is coming${s.on ? ` on ${s.on}` : ""} ("${s.text.replace(/\s+/g, " ").slice(0, 100)}")`;
    if (s.arrived) {
      return `${said}. It has arrived: #${String(s.arrived.recordNumber).padStart(4, "0")}, ${money(s.arrived.total)} into ${s.arrived.toWallet || "a wallet"} on ${s.arrived.date}, and it is already in the wallets and in every figure. When it comes up, say so ("the ${money(s.amount)} you mentioned on ${s.saidOn} came in on ${s.arrived.date}") and never count it again.`;
    }
    if (s.late > 0) return `${said}. It has not come in: ${s.late} ${s.late === 1 ? "day" : "days"} past that day, and no revenue entry of that size is saved. It is not in any figure. Ask whether it came and was not entered, or is late.`;
    return `${said}. It has not come yet and is not in any figure: never spend it as if it were in the wallets.`;
  });
}

/**
 * What to say when an entry just saved brings money that was said to come:
 * the expectation it meets, or null.
 */
export function metBy(row: Transaction, states: readonly ExpectedState[]): ExpectedState | null {
  return states.find((s) => s.arrived?.id === row.id) ?? null;
}
