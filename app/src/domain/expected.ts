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
import { daysInMonth, formatMedium, MONTH_NAMES } from "./dates";
import { parseAmount, type Centavos } from "./money";
import { aheadMonthIn } from "./plannedSpend";
import type { IsoDate, Transaction } from "./types";

export interface Expected {
  readonly amount: Centavos;
  /** The day it was said to come; absent when no day was said. */
  readonly on?: IsoDate | undefined;
  /** The month it was said to come in, when a month was all that was said: "in January". */
  readonly month?: { readonly year: number; readonly month: number } | undefined;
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
  // "On the 15th": the next one. "13th month pay" is no day.
  const nth = /\b(?:on\s+)?(?:the|sa|every)\s+(\d{1,2})(?:st|nd|rd|th)\b(?!\s*month)/.exec(t);
  if (nth && Number(nth[1]) >= 1 && Number(nth[1]) <= 28) {
    const day = `${saidOn.slice(0, 8)}${nth[1]!.padStart(2, "0")}`;
    if (day >= saidOn) return day;
    const at = Number(saidOn.slice(0, 4)) * 12 + Number(saidOn.slice(5, 7));
    return `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, "0")}-${nth[1]!.padStart(2, "0")}`;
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

const PAYS_ME = /^(?!\s*(?:if|what|kung|when|will|should|can|does|do)\b)[^?]*\b(?:will|gonna|is\s+going\s+to|'?ll)\s+(?:pay|give|send|return|refund)\s+me\s+(?:back\s+)?(?:the\s+|my\s+|about\s+|around\s+)?(?:₱\s*|php\s*)?(\d[\d,]*(?:\.\d{1,2})?)\b(?!\s*(?:%|percent|times|days|weeks))[^?]*$/i;
/** "Sold my charger to Ben for 500, he will pay next week": nothing has come in, and it is coming. */
const SOLD_LATER = /\bsold\b[^?\n]*?\b(?:for|at)\s+(?:₱\s*|php\s*)?(\d[\d,]*(?:\.\d{1,2})?)\b[^?\n]*\b(?:(?:he|she|they|ben|[a-z]+)\s*(?:will|'ll|gonna|is\s+going\s+to|are\s+going\s+to)\s+(?:only\s+)?pay|pays?\s+(?:me\s+)?(?:later|next|on|by|tomorrow)|to\s+be\s+paid|payment\s+(?:is\s+)?(?:next|on|later|tomorrow))\b/i;
const endOf = (m: { readonly year: number; readonly month: number }): IsoDate => `${m.year}-${String(m.month).padStart(2, "0")}-${String(daysInMonth(m.year, m.month)).padStart(2, "0")}`;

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
    // "Ben will pay me 500 on Friday" is money coming as much as a salary is.
    const paysMe = PAYS_ME.exec(m.text) ?? SOLD_LATER.exec(m.text);
    if (!paysMe && !/\b(?:expect\w*|will\s+(?:receive|get|have)|i'?ll\s+(?:receive|get|have)|getting|coming|arriv\w*|incoming|darating|matatanggap|makukuha)\b/i.test(m.text)) continue;
    const amount = expectedIncomeIn(m.text) ?? (paysMe ? parseAmount(paysMe[1] ?? "") : null);
    if (amount === null || amount <= 0 || out.has(amount)) continue;
    const on = dayIn(m.text, m.day);
    const month = on ? null : aheadMonthIn(m.text, m.day);
    out.set(amount, { amount, on, ...(month ? { month } : {}), saidOn: m.day, text: m.text });
  }
  return [...out.values()];
}

/** Whether each has come, by the revenue entries; never one entry for two. */
export function expectedState(expected: readonly Expected[], transactions: readonly Transaction[], asOf: IsoDate): ExpectedState[] {
  const used = new Set<string>();
  return expected.map((e) => {
    const by = e.on ?? (e.month ? endOf(e.month) : undefined);
    const until = shift(by ?? e.saidOn, 14);
    const target = by ?? e.saidOn;
    const fits = transactions
      .filter((t) => t.type === "Revenue" && t.category !== "Opening" && !used.has(t.id))
      .filter((t) => t.date >= shift(e.saidOn, -1) && t.date <= until)
      .filter((t) => t.total * 10 >= e.amount * 9 && t.total * 10 <= e.amount * 11)
      .sort((a, b) => Math.abs(apart(target, a.date)) - Math.abs(apart(target, b.date)) || Math.abs(a.total - e.amount) - Math.abs(b.total - e.amount));
    const arrived = fits[0];
    if (arrived) used.add(arrived.id);
    const late = !arrived && by && by < asOf ? apart(by, asOf) : 0;
    return { ...e, ...(arrived ? { arrived } : {}), late };
  });
}

/** One line each, for the model's pinned memory. */
export function expectedLines(states: readonly ExpectedState[], money: (c: Centavos) => string): string[] {
  return states.map((s) => {
    const said = `They said on ${s.saidOn} that ${money(s.amount)} is coming${s.on ? ` on ${s.on}` : s.month ? ` in ${MONTH_NAMES[s.month.month - 1]} ${s.month.year}` : ""} ("${s.text.replace(/\s+/g, " ").slice(0, 100)}")`;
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

const ASKS_COMING =
  /\b(?:how\s+much|what|which|magkano|ano(?:ng)?|list|show|any|is\s+there|do\s+i\s+have)\b[^.?!]{0,40}\b(?:(?:am\s+i|i'?m|i\s+am|do\s+i)\s+(?:still\s+)?(?:expect\w*|waiting\s+(?:for|on))|(?:is|are|still|money|income)\s+(?:still\s+)?(?:coming|to\s+come|incoming|darating)(?:\s+in)?|expected\s+(?:money|income)|darating|inaasahan)\b/i;

/** "How much money am I expecting?": what they said is coming, never what the wallets hold. A question of spending, a budget or a kind has readers of its own. */
export function asksWhatIsComing(text: string): boolean {
  const t = text.trim();
  return !/^\/\//.test(t) && t.length <= 120 && ASKS_COMING.test(t) && !/\b(?:bills?|subscriptions?|due|spend\w*|spent|budgets?|plans?|debts?|owe|entries|if|year|january|february|march|april|june|july|august|september|october|november|december)\b/i.test(t);
}

/** Whether a message only says that money is coming: no question, nothing bought, nothing to work out. */
export function onlySaysComing(text: string, asOf: IsoDate): Expected | null {
  const t = text.trim();
  if (/[?\n]/.test(t) || /^\/\//.test(t) || t.split(/\s+/).length > 18) return null;
  if (!SOLD_LATER.test(t) && /\b(?:budget|plan|spend\w*|spent|buy\w*|bought|paid|save|saving|calculat\w*|if|kung|should|can\s+i|add|log|record|enter|remind\w*|got|received|limit|allocate|help|how|what|owe[sd]?|borrow\w*|sold)\b/i.test(t)) return null;
  // A second figure is a second thing said ("... and my water bill is 800"): read whole, so neither is lost.
  const figures = t.replace(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:,?\s+20\d{2})?\b|\b\d{1,2}(?:st|nd|rd|th)\b|\b20\d{2}\b/gi, " ").match(/\d[\d,]*(?:\.\d+)?/g) ?? [];
  if (figures.length > 1) return null;
  const said = expectedSaid([{ text: t, day: asOf }], asOf)[0];
  return said && said.on !== asOf && (said.on !== undefined || said.month !== undefined || /\b(?:expect\w*|soon|coming)\b/i.test(t)) ? said : null;
}

const whenSaid = (e: Expected): string => (e.on ? formatMedium(e.on) : e.month ? `${MONTH_NAMES[e.month.month - 1]} ${e.month.year}` : "no day said");

/** What is still to come, with what others owe them beside it. */
export function comingWords(states: readonly ExpectedState[], owed: readonly { readonly name: string; readonly amount: Centavos }[], money: (c: Centavos) => string, just: Expected | null = null): string {
  const open = states.filter((s) => !s.arrived);
  const parts: string[] = [];
  if (just) parts.push(`**Noted: ${money(just.amount)} is coming${just.on ? ` on ${formatMedium(just.on)}` : just.month ? ` in ${whenSaid(just)}` : ""}.** It is not an entry yet, and it is in no balance and no budget until it arrives. Add it that day and I will match it to this.`);
  const total = open.reduce((sum, s) => sum + s.amount, 0);
  if (!just) parts.push(open.length === 0 ? "**You have not told me of any money still to come.** Say it with its day, like \"5000 allowance is coming on Friday\", and I will keep it in mind." : `**${money(total)} is still to come, in ${open.length === 1 ? "one sum" : `${open.length} sums`} you told me about.** None of it is in your wallets yet.`);
  if (open.length > (just ? 1 : 0)) {
    parts.push(["| Coming | When | Said on |", "| ---: | --- | --- |", ...open.map((s) => `| ${money(s.amount)} | ${whenSaid(s)}${s.late > 0 ? `, ${s.late} ${s.late === 1 ? "day" : "days"} late` : ""} | ${formatMedium(s.saidOn)} |`)].join("\n"));
  }
  if (!just && owed.length > 0) parts.push(`Owed to you besides: ${owed.map((o) => `${o.name} ${money(o.amount)}`).join(", ")}.`);
  if (open.some((s) => s.late > 0)) parts.push("If a late one has come, add it as an entry and it leaves this list.");
  return parts.join("\n\n");
}
