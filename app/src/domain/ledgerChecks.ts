/**
 * "Any duplicates?", "what did I forget to log", "audit my august", "double
 * check the last entry": the ledger looked over, in the chat.
 *
 * 22 December 2026 sweep: all of these went to the model, which cannot see
 * every entry, while the app's own checks already hold each answer. They
 * report and never change anything: a repeat is the owner's to judge, and a
 * bill not recorded may simply not be paid.
 */
import { learnPatterns } from "./allocation";
import { savedTwice } from "./alerts";
import { monthBills } from "./budgetView";
import { namesWindow, windowOf } from "./charts";
import { addDays, dayInWords, daysBetween, formatMedium } from "./dates";
import { flaggedRows } from "./integrity";
import { entryLine, newestFirst, sumsOf } from "./ledgerList";
import { formatMoney, type Centavos } from "./money";
import { costOf } from "./totals";
import type { IsoDate, ReferenceLists, Transaction } from "./types";

export type CheckAsk =
  | { readonly kind: "twice"; readonly remove: boolean }
  | { readonly kind: "forgot" }
  | { readonly kind: "last" }
  | { readonly kind: "audit"; readonly from: IsoDate; readonly to: IsoDate; readonly when: string };

const TWICE =
  /\b(?:duplicates?|duplicated|double\s+entr(?:y|ies)|repeated\s+entr(?:y|ies)|doble)\b|\b(?:enter(?:ed)?|sav(?:e|ed)|log(?:ged)?|record(?:ed)?|add(?:ed)?|put|input|encode[d]?)\b[^?.!]{0,30}\b(?:twice|two\s+times|double|2x)\b|\bsame\s+(?:entry|thing)\s+twice\b/i;
const FORGOT =
  /\b(?:what|which|anything|something|did|have)\b[^?.!]{0,25}\b(?:forg[eo]t(?:ten)?|miss(?:ed)?|not)\b[^?.!]{0,12}\b(?:to\s+)?(?:log|logged|record|recorded|enter|entered|add|added|input|encode|save|saved|write\s+down)\b|\bnakalimutan\b[^?.!]{0,20}\b(?:ilagay|ilista|isulat|i-?log|i-?record)\b/i;
const LAST = /^\s*(?:please\s+|pls\s+|can\s+you\s+)?(?:double[\s-]?check|check|review|look\s+(?:at|over)|verify)\s+(?:my\s+|the\s+)?(?:last|latest|newest|most\s+recent)\s+(?:entry|one|transaction|record|row)\s*[?.!]*\s*$/i;
const AUDIT =
  /^\s*(?:please\s+|pls\s+|can\s+you\s+|could\s+you\s+)?(?:audit|double[\s-]?check|go\s+over|look\s+over|review|check|verify)\s+(?:over\s+|all\s+)?(?:my\s+|the\s+)?(?:(?:entries|records|transactions|ledger|books?|data|logs?)\b.*|(?:this|last)\s+(?:week|month)\b.*|(?:january|february|march|april|may|june|july|august|september|october|november|december)\b.*|(?:today|yesterday)\s*)[?.!]*\s*$/i;

/** The check asked for, or null. Never one with a figure or a record number: that names an entry. */
export function readCheckAsk(said: string, asOf: IsoDate): CheckAsk | null {
  const t = said.trim();
  const words = t.split(/\s+/).length;
  if (!t || words > 14 || /#\s*\d|\n/.test(t) || /\d{3,}/.test(t.replace(/\b20\d{2}\b/g, ""))) return null;
  if (/\b(?:chart|graph|budget|card|allowance|allocation|plans?|tab|screen)\b/i.test(t)) return null;
  const remove = /^\s*(?:please\s+|pls\s+|can\s+you\s+|could\s+you\s+)?(?:delete|remove|bin|erase|clean\s+up|get\s+rid\s+of)\b/i.test(t);
  if (TWICE.test(t) && (remove || /\?|^\s*(?:any|what|which|where|are|is|did|do|have|has|check|find|show|look|list|scan|may|meron)\b/i.test(t) || words <= 2)) return { kind: "twice", remove };
  if (FORGOT.test(t) && !remove && !/\b(?:i\s+forgot\s+to\s+(?:log|add|record|enter)\s+(?:my|the|a|an)\b)/i.test(t)) return { kind: "forgot" };
  if (LAST.test(t)) return { kind: "last" };
  if (AUDIT.test(t) && namesWindow(t) && !/\b(?:spending|expenses|income|compare|versus|vs)\b/i.test(t)) {
    const w = windowOf(t, asOf);
    return { kind: "audit", from: w.from, to: w.to, when: w.name };
  }
  return null;
}

const no = (t: Transaction): string => `#${String(t.recordNumber).padStart(4, "0")}`;
const money = (c: Centavos): string => `PHP ${formatMoney(c).replace(/^[−-]?₱/, "")}`;
const within = (from: IsoDate, to: IsoDate) => (t: Transaction): boolean => t.date >= from && t.date <= to;

export interface TwiceAnswer {
  readonly words: string;
  /** The later one of each pair, which is the one to bin if the pair is a repeat. */
  readonly later: readonly Transaction[];
}

/** Asked outright, spending from PHP 50.00 is compared: the bell asks only from PHP 500.00, since small spending repeats on an ordinary day. */
const ASKED_FLOOR: Centavos = 5_000;

/** Entries alike in kind, amount, item and day, by the same check as the bell, looking lower because it was asked. */
export function twiceAnswer(transactions: readonly Transaction[], asOf: IsoDate): TwiceAnswer {
  const groups = savedTwice(transactions, asOf, ASKED_FLOOR);
  if (groups.length === 0) {
    return {
      words: "Nothing looks saved twice in the last 60 days: no two entries share the same day, kind, amount and item. Bills, spending under PHP 50.00 and small credits like interest are left out, since those repeat on their own. If you have one in mind, name its amount or day and I will find it.",
      later: [],
    };
  }
  const later = groups.flatMap((g) => [...g].sort((a, b) => a.recordNumber - b.recordNumber).slice(1));
  return {
    words: [
      `**${groups.length === 1 ? "One set looks" : `${groups.length} sets look`} saved twice**, the same day, kind, amount and item:`,
      ...groups.map((g) => `- ${g.map(no).join(" and ")}: ${g[0]!.item || g[0]!.type}, ${money(g[0]!.total)} on ${formatMedium(g[0]!.date)}`),
      "Only your own statement can say whether both happened. If one is a repeat, move the later one to the bin below. If both are real, say \"keep\" and its number, and it stops being asked.",
    ].join("\n"),
    later,
  };
}

/**
 * What a usual month would hold and this one does not yet: bills past their
 * day, regular spending gone quiet, and the days with nothing at all.
 * Worked out from the owner's own pattern, so it is said as a question.
 */
export function forgotAnswer(transactions: readonly Transaction[], reference: ReferenceLists, asOf: IsoDate): string {
  const bills = monthBills(transactions, reference, Number(asOf.slice(0, 4)), Number(asOf.slice(5, 7)), asOf).bills.filter((b) => b.state === "late");
  const names = new Set([...reference.bills, ...reference.subscriptions]);
  const quiet = learnPatterns(transactions, asOf)
    .filter((h) => h.isRecurring && !names.has(h.name))
    .map((h) => ({ name: h.name, last: h.lastDate, gap: Math.max(1, Math.round(h.averageGapDays)), away: daysBetween(h.lastDate, asOf) }))
    .filter((h) => h.away >= Math.max(4, h.gap * 2))
    .sort((a, b) => b.away / b.gap - a.away / a.gap)
    .slice(0, 4);
  const newest = [...transactions].filter((t) => t.date <= asOf).sort(newestFirst)[0];
  const silent = newest ? daysBetween(newest.date, asOf) : 0;
  const lines = [
    ...bills.map((b) => `- **${b.item}**: ${b.amount > 0 ? `usually ${money(b.amount)}, ` : ""}${b.dueOn ? `expected ${dayInWords(b.dueOn)}` : "not recorded this month"}, and not in the ledger yet`),
    ...quiet.map((h) => `- **${h.name}**: about every ${h.gap === 1 ? "day" : `${h.gap} days`} until now, last on ${formatMedium(h.last)}, ${h.away} days ago`),
  ];
  if (newest && silent >= 3) lines.push(`- **No entry at all since ${formatMedium(newest.date)}**, ${silent} days ago`);
  if (lines.length === 0) return "Nothing stands out: this month's bills are in or not due yet, and your regular spending is as recent as usual. I can only go by your own pattern, so a one-time purchase would not show here. Comparing each wallet with its app is the sure check.";
  return [
    "I can only go by your own pattern. Going by it, these may be missing:",
    ...lines,
    'If any of them happened, say it, like "food 120 cash yesterday", and I make the card. To be sure, give me what a wallet really holds and I will find the difference.',
  ].join("\n");
}

/** A period looked over: what is in it, what the checks flag, what repeats, and what has no description. */
export function auditAnswer(ask: { readonly from: IsoDate; readonly to: IsoDate; readonly when: string }, transactions: readonly Transaction[], reference: ReferenceLists, asOf: IsoDate): { readonly words: string; readonly flagged: readonly Transaction[] } {
  const here = within(ask.from, ask.to);
  const rows = transactions.filter(here);
  const title = ask.when.replace(/^./, (c) => c.toUpperCase());
  if (rows.length === 0) {
    const last = [...transactions].filter((t) => t.date <= asOf).sort(newestFirst)[0];
    return { words: `${title}: no entries, so there is nothing to check.${last ? ` The newest entry is:\n${entryLine(last)}` : ""}`, flagged: [] };
  }
  const flagged = flaggedRows(transactions, { wallets: [...reference.wallets, ...reference.savings] }).filter((f) => here(f.row)).map((f) => f.row);
  const twice = savedTwice(transactions, asOf, ASKED_FLOOR).filter((g) => g.some(here));
  const bare = rows.filter((t) => t.type === "Spending" && !t.description.trim());
  const top = [...rows].sort((a, b) => costOf(b) - costOf(a))[0];
  const oneMonth = ask.from.slice(0, 7) === ask.to.slice(0, 7) && ask.from.endsWith("-01") && ask.to >= addDays(ask.from, 27);
  const late = oneMonth ? monthBills(transactions, reference, Number(ask.from.slice(0, 4)), Number(ask.from.slice(5, 7)), asOf).bills.filter((b) => b.state === "late" || b.state === "missed") : [];
  const sums = sumsOf(rows);
  return {
    words: [
      `**${title}: ${rows.length} ${rows.length === 1 ? "entry" : "entries"}, ${flagged.length + twice.length === 0 ? "nothing wrong found" : `${flagged.length + twice.length} to look at`}.**`,
      sums ? `- In all: ${sums}` : "",
      flagged.length > 0 ? `- Flagged by the checks: ${flagged.map(no).join(", ")}` : "- Totals, wallets, items and categories: all in order",
      twice.length > 0 ? `- Alike on one day: ${twice.map((g) => g.map(no).join(" and ")).join("; ")}` : "- Saved twice: none",
      late.length > 0 ? `- Bills not recorded: ${late.map((b) => `${b.item} (${money(b.amount)})`).join(", ")}` : "",
      top && costOf(top) > 0 ? `- Largest: ${no(top)}, ${top.item || top.type}, ${money(costOf(top))}` : "",
      bare.length > 0 ? `- ${bare.length} spending ${bare.length === 1 ? "entry has" : "entries have"} no description. That is allowed, and a word on each makes them easier to find later` : "",
    ]
      .filter(Boolean)
      .join("\n"),
    flagged,
  };
}
