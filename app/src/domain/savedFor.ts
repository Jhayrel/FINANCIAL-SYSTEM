/**
 * A saved entry that was really for someone else, or paid by someone else.
 *
 * "The 200 gas on Monday was for Dan" made a second Gas entry, unlinked to
 * the one saved on Monday (30 December 2026). The sentence is about an entry
 * that is there: it is found, and what to do with it depends on something
 * only the owner knows, whether the money comes back. Nothing is changed
 * here. Pure.
 */
import type { Centavos } from "./money";
import { parseAmount } from "./money";
import { addDays, formatMedium, MONTH_NAMES } from "./dates";
import { dayFromWords } from "./dayWords";
import type { IsoDate, Transaction } from "./types";

export interface SavedFor {
  readonly row: Transaction;
  readonly who: string;
  /** "Was paid by my mom": the money was not the owner's to begin with. */
  readonly paidBy: boolean;
  /** They said it will be paid back. */
  readonly back: boolean;
}

const WHO = String.raw`((?:my\s+)?[a-z][a-z'-]*(?:\s+[A-Z][a-z'-]*)?)`;
const NOT_WHO = /^(?:the|a|an|my|me|myself|today|yesterday|tomorrow|now|this|that|it|work|school|home|food|gas|lunch|dinner|breakfast|snacks?|january|february|march|april|may|june|july|august|september|october|november|december|monday|tuesday|wednesday|thursday|friday|saturday|sunday|cash|both|us|all|sale|free|real)$/i;

/** "December 28", "28 dec": the latest one that has been. */
function datedIn(text: string, asOf: IsoDate): IsoDate | null {
  const names = MONTH_NAMES.map((m) => m.slice(0, 3).toLowerCase()).join("|");
  const m = new RegExp(String.raw`\b(?:(${names})[a-z]*\.?\s+(\d{1,2})|(\d{1,2})\s+(${names})[a-z]*)\b(?:,?\s+(20\d{2}))?`, "i").exec(text);
  if (!m) return null;
  const month = MONTH_NAMES.findIndex((n) => n.toLowerCase().startsWith((m[1] ?? m[4] ?? "").toLowerCase())) + 1;
  const day = Number(m[2] ?? m[3]);
  if (month < 1 || day < 1 || day > 31) return null;
  const on = (y: number): IsoDate => `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const year = Number(asOf.slice(0, 4));
  return m[5] ? on(Number(m[5])) : on(year) <= asOf ? on(year) : on(year - 1);
}

export function readSavedFor(text: string, transactions: readonly Transaction[], asOf: IsoDate, kinds: readonly string[]): SavedFor | null {
  const t = text.trim();
  if (!t || /^\s*\/\//.test(t) || /[?]\s*$/.test(t) || t.split(/\s+/).length > 26) return null;
  const said = new RegExp(String.raw`\b(?:was|were|is)\s+(?:actually\s+|really\s+|also\s+)?(?:not\s+(?:mine|for\s+me)[,\s]+(?:but\s+|it\s+(?:was|is)\s+)?)?(for|paid\s+by|bought\s+for)\s+${WHO}`, "i").exec(t);
  if (!said) return null;
  const who = said[2]!.replace(/\s+(?:and|he|she|they|it|not|will|but|so|who|as|because|since)$/i, "").trim();
  if (NOT_WHO.test(who) || NOT_WHO.test(who.replace(/^my\s+/i, "")) || kinds.some((k) => k.toLowerCase() === who.toLowerCase())) return null;
  const subject = t.slice(0, said.index);
  const live = transactions.filter((r) => r.type === "Spending" && !(r as Transaction & { deletedAt?: string }).deletedAt);
  const number = /(?:#|\b(?:entry|record|number|no\.?)\s*#?)(\d{1,6})\b/i.exec(subject);
  const known = (row: Transaction): SavedFor => ({ row, who, paidBy: /^paid/i.test(said[1]!), back: /\b(?:pay|paid|pays|paying|give|return)\w*\s+(?:me\s+|it\s+)*back\b|\bowes?\s+me\b|\bbabayaran\b/i.test(t) });
  if (number) {
    const row = live.find((r) => r.recordNumber === Number(number[1]));
    return row ? known(row) : null;
  }
  // Only what is spoken of as already there: "the 200 gas on Monday", "my food entry". "Gas 200 for Dan" is a new one.
  if (!/^\s*(?:(?:oh|wait|actually|btw|by\s+the\s+way|hey|also)[,\s]+)*(?:the|that|those|this|my|yung|'yung)\b/i.test(subject)) return null;
  const day = dayFromWords(subject, asOf) ?? datedIn(subject, asOf);
  if (!day || day > asOf) return null;
  const figure = /(?:₱|php\s*)?(\d[\d,]*(?:\.\d{1,2})?)(?!\s*(?:st|nd|rd|th)\b)/gi;
  // "December 29" is a day, never PHP 29.00.
  const priced = subject.replace(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}\b(?:,?\s+20\d{2})?|\b\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|\b\d+\s+(?:days?|weeks?)\s+ago\b/gi, " ");
  const amounts = [...priced.matchAll(figure)].map((m) => parseAmount(m[1]!)).filter((c): c is Centavos => c !== null && c > 0);
  const words = subject.toLowerCase().match(/[a-z]{3,}/g) ?? [];
  const about = (r: Transaction): boolean => {
    const own = `${r.item} ${r.description}`.toLowerCase();
    return words.some((w) => !/^(?:the|that|this|those|entry|entries|yung|yesterday|today|last|ago|days?|for|was|spent|paid|bought|january|february|march|april|may|june|july|august|september|october|november|december|(?:mon|tues|wednes|thurs|fri|satur|sun)day)$/.test(w) && new RegExp(`\\b${w}`).test(own));
  };
  const near = [day, addDays(day, -1), addDays(day, 1)];
  for (const at of near) {
    const that = live.filter((r) => r.date === at);
    const both = that.filter((r) => amounts.includes(r.total) && about(r));
    if (both.length === 1) return known(both[0]!);
    if (at !== day) continue;
    const one = amounts.length > 0 ? that.filter((r) => amounts.includes(r.total)) : that.filter(about);
    if (both.length === 0 && one.length === 1) return known(one[0]!);
  }
  return null;
}

export function savedForWords(s: SavedFor, money: (c: Centavos) => string): string {
  const { row } = s;
  const who = s.who.replace(/^my\s+/i, "your ").replace(/^[a-z]/, (c) => (s.who.startsWith("my ") || /^my\s/i.test(s.who) ? c : c.toUpperCase()));
  const Who = who.replace(/^./, (c) => c.toUpperCase());
  const id = `#${String(row.recordNumber).padStart(4, "0")}`;
  const head = `**${id} is that entry: ${money(row.total)} on ${row.item || "no kind"}, ${formatMedium(row.date)}, saved as your own spending.** Nothing is changed yet.`;
  const behalf = `press the entry, then Edit, and set it to On behalf, Paid for them, with ${who} as who it was for. It then stops counting as your spending and shows on the Dashboard, under On behalf, as ${money(row.total)} owed to you`;
  if (s.paidBy) {
    return [
      head,
      `- If ${who} paid the shop directly, it never left ${row.fromWallet || "your wallets"}: say "delete ${id}" and it goes to the bin, where it can be restored.\n- If you paid and ${who} gave you the money or will: ${behalf}.`,
    ].join("\n\n");
  }
  return [
    head,
    s.back
      ? `Since ${who} will pay you back, it is not your spending: ${behalf}. When the money comes, say "${who.replace(/^your\s+/, "my ")} paid me back ${(row.total / 100).toLocaleString("en-US")}".`
      : `- If ${who} will pay you back: ${behalf}.\n- If it was a gift, or it will not be paid back, leave it as it is: it is your spending, and it counts right.`,
    ...(s.back ? [] : [`${Who} is not on the entry yet. To keep the name without changing the money, say "add for ${who.replace(/^your\s+/, "my ")} to ${id}".`]),
  ].join("\n\n");
}
