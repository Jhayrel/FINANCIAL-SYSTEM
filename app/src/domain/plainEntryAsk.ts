/**
 * Questions about entries as they are asked in passing, answered with the
 * entries themselves: "did I buy gas this month", "the last 3 things I
 * added", "transfers with a fee", "what did I borrow", "why is my food so
 * high", "compare my two biggest purchases".
 *
 * Each has an exact answer in the ledger, and each was left to the model,
 * which had no answer at all with the AI off (28 December 2026).
 */

import { addDays, formatMedium, MONTH_NAMES } from "./dates";
import { entryLine, newestFirst, PERIOD_WORDS, readLedgerSet } from "./ledgerList";
import { formatMoney, type Centavos } from "./money";
import { costOf } from "./totals";
import type { IsoDate, ReferenceLists, Transaction } from "./types";

export type PlainEntryAsk =
  | { readonly kind: "bought"; readonly what: string; readonly from: IsoDate; readonly to: IsoDate; readonly when: string }
  | { readonly kind: "recent"; readonly count: number }
  | { readonly kind: "borrowed" | "fees" | "bills"; readonly from: IsoDate; readonly to: IsoDate; readonly when: string }
  | { readonly kind: "topFee"; readonly from: IsoDate; readonly to: IsoDate; readonly when: string }
  | { readonly kind: "why"; readonly what: string; readonly from: IsoDate; readonly to: IsoDate; readonly when: string }
  | { readonly kind: "biggest"; readonly count: number; readonly from: IsoDate; readonly to: IsoDate; readonly when: string };

const NUMBERS: Readonly<Record<string, number>> = { two: 2, three: 3, four: 4, five: 5, six: 6, ten: 10 };
const N = String.raw`(\d{1,2}|two|three|four|five|six|ten)`;
const numberOf = (w: string): number => (/^\d/.test(w) ? Number(w) : (NUMBERS[w.toLowerCase()] ?? 0));
const POLITE = String.raw`^\s*(?:(?:ok(?:ay)?|so|and|hey|please|pls|can\s+you|could\s+you|tell\s+me|show(?:\s+me)?|see|view|list|give\s+me|check(?:\s+if)?)[\s,]+)*`;
const END = String.raw`\s*[?.!]*\s*$`;

const BOUGHT = new RegExp(`${POLITE}(?:did|have)\\s+i\\s+(?:already\\s+|ever\\s+)?(?:buy|bought|purchased?|get|gotten|pay|paid|spend|spent)\\s+(?:money\\s+)?(?:(?:for|on)\\s+)?(?:any\\s+|some\\s+|a\\s+|an\\s+|the\\s+|my\\s+)?(.{2,40}?)${END}`, "i");
const RECENT = new RegExp(`${POLITE}(?:what\\s+(?:were|are|was)\\s+)?(?:the\\s+|my\\s+)?(?:last|latest|newest|most\\s+recent)\\s+${N}\\s+(?:things?|stuff|items?|ones|entries|records|transactions)\\s+(?:that\\s+)?i\\s+(?:just\\s+)?(?:added|saved|recorded|entered|logged|put\\s+in|made)${END}`, "i");
const BORROWED = new RegExp(`${POLITE}(?:(?:what|when|how\\s+much)\\s+(?:did|have)\\s+i\\s+borrow(?:ed)?|(?:everything|what|all)\\s+i\\s+(?:have\\s+)?borrowed|my\\s+borrowings?)\\b(?:\\s+(?:money|so\\s+far))?${END}`, "i");
const FEES = new RegExp(`${POLITE}(?:(?:which|what|the|my|all|any)\\s+)*(?:transfers?|transactions?|entries)\\s+(?:that\\s+)?(?:with|had|have|has|charged|cost)\\s+(?:me\\s+)?(?:an?\\s+|the\\s+)?(?:transfer\\s+|transaction\\s+)?fees?${END}`, "i");
const TOP_FEE = new RegExp(`${POLITE}(?:(?:which|what)\\s+)?(?:(?:the|my|entry|transfer|transaction|one|with|had|has|was|is)\\s+)*(?:biggest|largest|highest|most\\s+expensive)\\s+(?:(?:transfer|transaction)\\s+)?fee(?:\\s+i\\s+(?:have\\s+)?(?:ever\\s+)?paid)?${END}`, "i");
const BILLS = new RegExp(`${POLITE}(?:(?:which|what)\\s+(?:bills?|subscriptions?)(?:\\s+(?:and|or)\\s+(?:bills?|subscriptions?))?\\s+(?:did|have)\\s+i\\s+(?:already\\s+)?(?:pay|paid)|(?:the\\s+|my\\s+)?bills?\\s+(?:that\\s+)?i\\s+(?:have\\s+|already\\s+)?paid)(?:\\s+(?:already|so\\s+far))?${END}`, "i");
const WHY = new RegExp(`${POLITE}(?:what\\s+(?:made|makes|pushed|caused)|why\\s+(?:is|was|are|were|did))\\s+(?:my\\s+|the\\s+)?(.{2,30}?)\\s+(?:spending|expenses?|costs?|bill)?\\s*(?:to\\s+be\\s+|get\\s+|go\\s+)?(?:so\\s+|this\\s+|that\\s+|too\\s+)?(?:high|big|large|much|expensive|up)${END}`, "i");
const BIGGEST = new RegExp(`${POLITE}compare\\s+(?:my\\s+|the\\s+)?${N}\\s+(?:biggest|largest|highest|most\\s+expensive)\\s+(?:purchases?|expenses?|spendings?|entries|things)${END}`, "i");

/** The period said, or this month (`said` false). The words without it come back too. */
export function periodOf(text: string, reference: ReferenceLists, asOf: IsoDate): { readonly from: IsoDate; readonly to: IsoDate; readonly when: string; readonly bare: string; readonly said: boolean } | null {
  const said = new RegExp(PERIOD_WORDS.source, PERIOD_WORDS.flags.replace("g", "")).exec(text)?.[0];
  const set = readLedgerSet(`spending entries ${said ? `in ${said}`.replace(/^in\s+(?=(?:this|last|the|on|today|yesterday|past)\b)/i, "") : "this month"}`, reference, asOf);
  if (!set?.from || !set.to) return null;
  const bare = said ? text.replace(said, " ").replace(/\s+(?:in|on|for|during|of|from)\s*(?=[?.!\s]*$)/i, " ").replace(/\s+/g, " ").trim() : text;
  return { from: set.from, to: set.to, when: (set.when ?? formatMedium(set.from)).replace(/,\s*today$/i, ""), bare, said: said !== undefined };
}

export function readPlainEntryAsk(text: string, reference: ReferenceLists, asOf: IsoDate): PlainEntryAsk | null {
  if (text.length > 140 || /\d{3,}/.test(text.replace(/\b20\d\d\b/g, " ")) || /\b(?:budget|limit|if|should|can\s+i|afford|debt|owe)\b/i.test(text)) return null;
  const recent = RECENT.exec(text);
  if (recent) return { kind: "recent", count: Math.min(20, numberOf(recent[1]!)) };
  const p = periodOf(text, reference, asOf);
  if (!p) return null;
  const { from, to, when, bare } = p;
  if (BORROWED.test(bare)) return { kind: "borrowed", from, to, when };
  if (TOP_FEE.test(bare)) return p.said ? { kind: "topFee", from, to, when } : { kind: "topFee", from: "2000-01-01" as IsoDate, to: asOf, when: "so far" };
  if (BILLS.test(bare)) return { kind: "bills", from, to, when };
  if (FEES.test(bare)) return { kind: "fees", from, to, when };
  const biggest = BIGGEST.exec(bare);
  if (biggest) return { kind: "biggest", count: Math.min(10, numberOf(biggest[1]!)), from, to, when };
  const kinds = [...reference.spendingTypes.map((k) => k.name), ...reference.bills, ...reference.subscriptions];
  const kindSaid = (words: string): string | undefined => kinds.find((k) => k.trim().toLowerCase() === words.trim().toLowerCase());
  const why = WHY.exec(bare);
  const about = why ? kindSaid(why[1]!) : undefined;
  if (about) return { kind: "why", what: about, from, to, when };
  const bought = BOUGHT.exec(bare);
  const what = bought?.[1]?.trim() ?? "";
  // "Did I pay Ana", "did I pay everything": a person or the bills, each with its own answer.
  if (what && !/\b(?:everything|anything|it|that|this|them|more|less|too|all|bills?|subscriptions?|back|much|well|same|than|yet|on\s+time)\b/i.test(what)) return { kind: "bought", what: kindSaid(what) ?? what, from, to, when };
  return null;
}

/** "Open the database for food this month": what of it they want to see. Null for the screen by itself. */
export function databaseFor(text: string): string | null {
  const m = new RegExp(`${POLITE}(?:open|go\\s+to|bring\\s+up|take\\s+me\\s+to|filter)\\s+(?:the\\s+|my\\s+)?database\\s+(?:screen\\s+)?(?:for|with|to|by|on|showing|filtered\\s+(?:by|to|for)|and\\s+(?:show|filter)(?:\\s+(?:me|by|to))?)\\s+(?:only\\s+|just\\s+)?(.{3,60}?)${END}`, "i").exec(text);
  return m?.[1] ?? null;
}

export interface PlainEntryWork {
  readonly rows: readonly Transaction[];
  /** The newest one outside the period, when the period has none. */
  readonly last: Transaction | null;
  /** "Why" only: what the month took, and its middle month of the three before. */
  readonly spent?: Centavos;
  readonly usual?: Centavos | null;
}

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

export function workPlainEntryAsk(ask: PlainEntryAsk, ledger: readonly Transaction[], figures: readonly Transaction[] = ledger): PlainEntryWork {
  if (ask.kind === "recent") return { rows: [...ledger].sort((a, b) => b.recordNumber - a.recordNumber).slice(0, ask.count), last: null };
  const within = (t: Transaction): boolean => t.date >= ask.from && t.date <= ask.to;
  const bySize = (rows: readonly Transaction[]): Transaction[] => [...rows].sort((a, b) => b.total - a.total || newestFirst(a, b));
  if (ask.kind === "biggest") return { rows: bySize(ledger.filter((t) => within(t) && t.type === "Spending")).slice(0, ask.count), last: null };
  if (ask.kind === "topFee") return { rows: ledger.filter((t) => within(t) && t.fee > 0).sort((a, b) => b.fee - a.fee || newestFirst(a, b)).slice(0, 3), last: null };
  const what = "what" in ask ? ask.what : "";
  const of =
    ask.kind === "borrowed"
      ? (t: Transaction): boolean => t.debtEffect === "draw"
      : ask.kind === "bills"
        ? (t: Transaction): boolean => t.category === "Bills" || t.category === "Subscriptions"
      : ask.kind === "fees"
        ? (t: Transaction): boolean => t.type === "Transfer" && t.fee > 0
        : (t: Transaction): boolean =>
            t.type === "Spending" && (same(t.item, what) || (ask.kind === "bought" && new RegExp(`(?<![a-z0-9])${what.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i").test(`${t.item} ${t.description}`)));
  const all = ledger.filter(of);
  const rows = all.filter(within);
  const last = rows.length === 0 ? ([...all].filter((t) => t.date < ask.from).sort(newestFirst)[0] ?? null) : null;
  if (ask.kind !== "why") return { rows: rows.sort(newestFirst), last };
  const sum = (from: IsoDate, to: IsoDate): Centavos => figures.reduce((s, t) => s + (t.type === "Spending" && same(t.item, what) && t.date >= from && t.date <= to ? costOf(t) : 0), 0);
  const before: Centavos[] = [];
  // Whole months only: a week has no usual month to be set against.
  if (ask.from.endsWith("-01") && ask.from.slice(0, 7) === ask.to.slice(0, 7)) {
    let end = addDays(ask.from, -1);
    for (let n = 0; n < 3; n += 1) {
      const start = `${end.slice(0, 7)}-01` as IsoDate;
      before.push(sum(start, end));
      end = addDays(start, -1);
    }
  }
  return { rows: bySize(rows), last, spent: sum(ask.from, ask.to), usual: before.length === 3 ? [...before].sort((a, b) => a - b)[1]! : null };
}

const MOST = 8;
const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

export function plainEntryWords(ask: PlainEntryAsk, w: PlainEntryWork): string {
  const list = (rows: readonly Transaction[], most = MOST): string => rows.slice(0, most).map(entryLine).join("\n");
  const sum = w.rows.reduce((s, t) => s + (ask.kind === "fees" ? t.fee : t.total), 0);
  const rest = (most = MOST): string => (w.rows.length > most ? `And ${w.rows.length - most} more, on the Database screen.` : "");
  if (ask.kind === "recent") return [w.rows.length === 0 ? "**There are no entries yet.**" : `**The last ${w.rows.length === 1 ? "one" : w.rows.length} you added, newest first:**`, list(w.rows, 20)].filter(Boolean).join("\n\n");
  const when = /^20\d\d$/.test(ask.when) || MONTH_NAMES.some((m) => ask.when.startsWith(m)) ? `in ${ask.when}` : /^(?:from|on|in|the|so\s+far|today|yesterday|this|last)\b/i.test(ask.when) ? ask.when : `on ${ask.when}`;
  if (w.rows.length === 0) {
    const none = { bought: `**No, nothing for ${"what" in ask ? ask.what : ""} ${when}.**`, borrowed: `**You borrowed nothing ${when}.**`, bills: `**No bill or subscription was paid ${when}.**`, fees: `**No transfer had a fee ${when}.**`, why: `**Nothing went to ${"what" in ask ? ask.what : ""} ${when}.**`, topFee: `**No fee was paid ${when}.**`, biggest: `**Nothing was spent ${when}.**` }[ask.kind];
    return [none + (w.last ? " The last one before that:" : ""), w.last ? entryLine(w.last) : ""].filter(Boolean).join("\n\n");
  }
  switch (ask.kind) {
    case "bought":
      return [`**Yes: ${w.rows.length === 1 ? "once" : `${w.rows.length} times`} ${when}, ${formatMoney(sum)}${w.rows.length === 1 ? "" : " in all"}.**`, list(w.rows), rest()].filter(Boolean).join("\n\n");
    case "borrowed":
      return [`**You borrowed ${formatMoney(sum)} ${when}, in ${plural(w.rows.length, "entry", "entries")}.**`, list(w.rows), rest()].filter(Boolean).join("\n\n");
    case "topFee":
      return [`**The largest fee ${when} is ${formatMoney(w.rows[0]!.fee)}**, on ${formatMedium(w.rows[0]!.date)}${w.rows.length > 1 ? ". It and the next" : ""}:`, w.rows.map((t) => `${entryLine(t)} · ${formatMoney(t.fee)} of it is the fee`).join("\n")].join("\n\n");
    case "bills":
      return [`**${w.rows.length === 1 ? "One bill or subscription" : `${w.rows.length} bills and subscriptions`} paid ${when}, ${formatMoney(sum)}${w.rows.length === 1 ? "" : " in all"}.**`, list(w.rows, 12), rest(12)].filter(Boolean).join("\n\n");
    case "fees":
      return [`**${plural(w.rows.length, "transfer")} had a fee ${when}: ${formatMoney(sum)} in fees.** Only the fee is spending: the rest is still yours.`, w.rows.slice(0, MOST).map((t) => `${entryLine(t)} · ${formatMoney(t.fee)} of it is the fee`).join("\n"), rest()].filter(Boolean).join("\n\n");
    case "biggest": {
      const [first, second] = w.rows;
      const gap = first && second ? `The first is ${formatMoney(first.total - second.total)} more than the second.` : "";
      return [`**The ${w.rows.length === 1 ? "only purchase" : `${w.rows.length} largest purchases`} ${when}, ${formatMoney(sum)}${w.rows.length === 1 ? "" : " together"}.**`, list(w.rows, 10), gap].filter(Boolean).join("\n\n");
    }
    case "why": {
      const spent = w.spent ?? sum;
      const by = w.usual == null ? null : spent - w.usual;
      const top = w.rows.slice(0, 5);
      const share = top.reduce((s, t) => s + t.total, 0);
      return [
        `**${ask.what} took ${formatMoney(spent)} ${when}, over ${plural(w.rows.length, "entry", "entries")}.** ${by === null ? "" : by > 0 ? `That is ${formatMoney(by)} more than its usual month, ${formatMoney(w.usual!)}.` : `That is not high: its usual month is ${formatMoney(w.usual!)}.`}`.trim(),
        w.rows.length === 1 ? "It is one entry:" : `${top.length === w.rows.length ? "Largest first" : `The ${top.length} largest, ${formatMoney(share)} of it`}:`,
        list(top),
      ].join("\n\n");
    }
  }
}
