/**
 * What falls due in the time that was said, and what was missed.
 *
 * Asked on 28 December 2026: "what's due tomorrow", "this week" and "before
 * new year" each listed every open plan, one of them with no date at all;
 * "how much are my bills in January" gave last January's; "when is my next
 * bill due" opened with "nothing is left to pay this month"; "which bills
 * did I miss" drew the ones that were paid. The days asked about decide what
 * is listed, and nothing else is.
 */

import { addDays, dayInWords, daysBetween, formatMedium, monthName } from "./dates";
import { figuresIn, formatMoney, type Centavos } from "./money";
import { aheadIn } from "./periodIn";
import type { RegularPay } from "./regularPay";
import type { IsoDate } from "./types";

export interface DueLine {
  readonly name: string;
  readonly amount: Centavos;
  readonly on: IsoDate;
  readonly kind: "bill" | "subscription" | "debt" | "plan";
  /** Planned for the month, on no day of it. */
  readonly someDay?: boolean | undefined;
}

export type DueOnly = "bills" | "subscriptions" | "debts" | "plans" | null;

export type DueAsk =
  | { readonly kind: "between"; readonly from: IsoDate; readonly to: IsoDate; readonly said: string; readonly only: DueOnly; /** "Can I pay ...": whether the wallets cover it leads. */ readonly can?: boolean }
  | { readonly kind: "next"; readonly only: "bills" | "debts" | null }
  /** "What should I pay first": everything due, in order, with what is left after each. */
  | { readonly kind: "first" }
  /** The biggest of the bills that are running, not the biggest one ever paid. */
  | { readonly kind: "biggest"; readonly only: "bills" | "subscriptions" }
  | { readonly kind: "missed" };

/** How far the bills are worked out from here: what is paid monthly repeats, and three months of it is known. */
export const DUE_REACH = 62;

const DUE = /\bdue\b|\b(?:need|have|got|supposed)\s+to\s+pay\b|\bmust\s+i\s+pay\b|\bleft\s+to\s+pay\b|\bto\s+be\s+paid\b|\b(?:may|ano(?:ng)?)\s+(?:mga\s+)?bayad(?:an|in|arin)?\b|\bdapat\s+bayaran\b|\bpayments?\s+(?:coming|ahead|are\s+there)\b/i;
const BILLS = /\bbills?\b|\bsubscriptions?\b|\bsubs\b/i;
const DEBTS = /\bdebts?\b|\bloans?\b|\bcredit\b|\butang\b|\bowe\b/i;
const DONE = /\b(?:paid|spent|spend|did|was|were|last|previous|usual(?:ly)?|average|budget|afford|cancel|stop|add|record|log|set|change|move|edit|delete|remove|if)\b|\bhow\s+many\b/i;

export function readDueAsk(note: string, asOf: IsoDate, named: readonly string[]): DueAsk | null {
  const text = note.trim().replace(/[?.!\s]+$/, "");
  if (!text || text.length > 110 || /[\u20b1#]/.test(text)) return null;
  if (/\b(?:bills?|payments?|subscriptions?|dues?)\b.*\b(?:miss(?:ed)?|overdue|late|forg[eo]t(?:ten)?|behind)\b|\b(?:miss(?:ed)?|overdue|late|forg[eo]t(?:ten)?|behind)\b.*\b(?:bills?|payments?|subscriptions?|dues?)\b/i.test(text) && /^(?:which|what|any|do|did|have|am|is|are|show|list|may)\b/i.test(text)) return { kind: "missed" };
  // One bill by its name is its own question (`billsAsk.ts`).
  if (named.some((n) => n.trim().length > 2 && new RegExp(`(?<![\\p{L}\\p{N}])${n.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "iu").test(text))) return null;
  if (/^(?:what|which)\b.*\b(?:biggest|largest|highest|most\s+expensive)\s+(?:monthly\s+)?(?:bills?|subscriptions?)$|^(?:what|which)(?:\s+of\s+my)?\s+(?:bills?|subscriptions?)\s+(?:is|are)\s+(?:my\s+|the\s+)?(?:biggest|largest|highest|priciest|most\s+expensive)(?:\s+one)?$/i.test(text)) return { kind: "biggest", only: /\bsubscriptions?\b/i.test(text) ? "subscriptions" : "bills" };
  if (/^(?:what|which(?:\s+(?:one|bill|debt))?|who)\s+(?:should|do|must)\s+i\s+pay\s+(?:off\s+)?(?:first|now)\b/i.test(text)) return { kind: "first" };
  const can = /^(?:can|could|will)\s+i\s+(?:be\s+able\s+to\s+|still\s+)?(?:pay|cover|afford)\b.*\b(?:bills?|subscriptions?|dues?|everything)\b/i.test(text) && !/\bif\b/i.test(text);
  if (DONE.test(text) && !can) return null;
  // "I need to pay 300 for a book tomorrow": one payment of theirs, with its amount, never a question about what is due.
  if (/^(?:i|we)\s+(?:need|have|got|must)\b/i.test(text) && figuresIn(text.replace(/\b\d{1,2}(?:st|nd|rd|th)\b|\b\d{1,2}\s+(?:days?|weeks?|months?)\b|\b20\d{2}\b/gi, " ")).length > 0) return null;
  const only = /\bsubscriptions?\b|\bsubs\b/i.test(text) && !/\bbills?\b/i.test(text) ? ("subscriptions" as const) : BILLS.test(text) ? ("bills" as const) : DEBTS.test(text) ? ("debts" as const) : null;
  if (/\b(?:when|what|which|kailan|how\s+much)\b.*\bnext\s+(?:debt\s+|loan\s+|credit\s+|bill\s+)?(?:bill|payment|due|dues|subscription)\b/i.test(text)) return { kind: "next", only: only === "subscriptions" ? "bills" : (only ?? (/\bbill\b/i.test(text) ? "bills" : null)) };
  const coming = /\b(?:bills?|subscriptions?)\b.*\b(?:coming|ahead|in|for|this|next|before|until|by)\b/i.test(text) && /^(?:what|which|how\s+much|show|list|magkano|ano)\b/i.test(text);
  const plans = /\b(?:my|the|any)\s+plans?\b/i.test(text) && /^(?:what|which|show|list|do\s+i\s+have|any)\b/i.test(text);
  if (!DUE.test(text) && !coming && !plans && !can) return null;
  const newYear = /\b(?:before|by|until|till)\s+(?:the\s+)?new\s+year(?:'?s)?\b/i.test(text);
  const monthEnd = /\b(?:before|by|until|till)\s+(?:the\s+)?(?:month(?:'?s)?\s+end|end\s+of\s+(?:the\s+|this\s+)?month|month\s+ends)\b/i.test(text);
  const span = newYear ? { from: asOf, to: `${asOf.slice(0, 4)}-12-31` as IsoDate } : monthEnd ? { from: asOf, to: lastOf(asOf) } : aheadIn(text, asOf);
  if (!span) return null;
  const from = span.from < asOf ? asOf : span.from;
  // This month's bills, paid and unpaid, have an answer of their own.
  if (span.to < asOf || daysBetween(asOf, span.to) > DUE_REACH || (coming && !DUE.test(text) && span.from.slice(0, 7) === asOf.slice(0, 7) && span.to === lastOf(asOf))) return null;
  return { kind: "between", from, to: span.to, said: newYear ? "before the new year" : saidOf(from, span.to, asOf, text), only: plans ? "plans" : only, ...(can ? { can: true } : {}) };
}

const lastOf = (d: IsoDate): IsoDate => {
  const at = new Date(`${d.slice(0, 7)}-01T00:00:00Z`);
  at.setUTCMonth(at.getUTCMonth() + 1);
  at.setUTCDate(0);
  return at.toISOString().slice(0, 10);
};

function saidOf(from: IsoDate, to: IsoDate, asOf: IsoDate, text: string): string {
  if (from === to) return from === asOf ? "today" : from === addDays(asOf, 1) ? "tomorrow" : `on ${formatMedium(from)}`;
  if (/\bthis\s+week\b/i.test(text)) return "this week";
  if (/\bnext\s+week\b/i.test(text)) return "next week";
  if (/\bthis\s+weekend\b/i.test(text)) return "this weekend";
  if (from.endsWith("-01") && to === lastOf(from)) return `in ${monthName(Number(from.slice(5, 7)))} ${from.slice(0, 4)}`;
  return from === asOf ? `by ${formatMedium(to)}` : `from ${formatMedium(from)} to ${formatMedium(to)}`;
}

export interface DueFacts {
  readonly asOf: IsoDate;
  /** Everything with a day, late ones on the day they were due, oldest first. */
  readonly lines: readonly DueLine[];
  /** Plans with no day and no month: in no answer about days, only named. */
  readonly undated: readonly { readonly name: string; readonly amount: Centavos }[];
  readonly wallets: Centavos;
  readonly pay: RegularPay | null;
  /** Every bill and subscription still being paid, and what it last cost. */
  readonly running?: readonly { readonly name: string; readonly amount: Centavos; readonly subscription: boolean }[] | undefined;
}

const onWords = (l: DueLine, asOf: IsoDate): string => (l.someDay ? `some day in ${monthName(Number(l.on.slice(5, 7)))}` : l.on < asOf ? `late since ${formatMedium(l.on)}` : formatMedium(l.on));
const total = (list: readonly { readonly amount: Centavos }[]): Centavos => list.reduce((s, l) => s + l.amount, 0);
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const WHAT = { bills: "bill", subscriptions: "subscription", debts: "debt payment", plans: "plan" } as const;
const ofOnly = (l: DueLine, only: DueOnly): boolean =>
  only === null || (only === "subscriptions" ? l.kind === "subscription" : only === "bills" ? l.kind === "bill" || l.kind === "subscription" : only === "debts" ? l.kind === "debt" : l.kind === "plan");

const table = (lines: readonly DueLine[], asOf: IsoDate): string[] => ["| Due | Date | Amount |", "| --- | --- | ---: |", ...lines.map((l) => `| ${l.name} | ${onWords(l, asOf)} | ${formatMoney(l.amount)} |`)];

export function dueAnswer(ask: Exclude<DueAsk, { kind: "missed" }>, f: DueFacts): string {
  const { asOf } = f;
  const ahead = f.lines.filter((l) => l.on >= asOf || l.someDay);
  const nextOne = (only: DueOnly, after?: IsoDate): DueLine | undefined => ahead.find((l) => ofOnly(l, only) && (after === undefined || l.on > after));

  if (ask.kind === "biggest") {
    const all = f.running ?? [];
    const list = [...(ask.only === "subscriptions" ? all.filter((b) => b.subscription) : all)].sort((a, b) => b.amount - a.amount);
    if (list.length === 0) return `No ${ask.only === "subscriptions" ? "subscription" : "bill"} is running now: none was paid in the last three months.`;
    return [`**${list[0]!.name}, ${formatMoney(list[0]!.amount)}**, the last time it was paid. ${list.length === 1 ? "It is the only one running." : `All ${list.length} together are ${formatMoney(total(list))}.`}`, list.length > 1 ? [`| ${ask.only === "subscriptions" ? "Subscription" : "Bill"} | Amount |`, "| --- | ---: |", ...list.map((b) => `| ${b.name} | ${formatMoney(b.amount)} |`)].join("\n") : ""].filter(Boolean).join("\n\n");
  }

  if (ask.kind === "first") {
    const order = f.lines.filter((l, i) => l.kind !== "plan" && f.lines.findIndex((o) => o.name === l.name) === i).slice(0, 6);
    if (order.length === 0) return "**Nothing has to be paid.** No bill, subscription or debt payment has a date ahead.";
    let left = f.wallets;
    const rows = order.map((l) => {
      left -= l.amount;
      return `| ${l.name} | ${onWords(l, asOf)} | ${formatMoney(l.amount)} | ${formatMoney(left)} |`;
    });
    const one = order[0]!;
    let held = f.wallets;
    const shortAt = order.find((l) => (held -= l.amount) < 0);
    return [
      `**${one.name} first, ${formatMoney(one.amount)}**, ${one.on < asOf ? `late since ${formatMedium(one.on)}` : `due ${dayInWords(one.on)}`}. Then in the order they fall due:`,
      ["| Pay | Due | Amount | Left after |", "| --- | --- | ---: | ---: |", ...rows].join("\n"),
      shortAt
        ? `Your wallets hold ${formatMoney(f.wallets)}, which runs out at ${shortAt.name}.${f.pay && f.pay.next <= shortAt.on ? ` ${formatMoney(f.pay.amount)} from ${f.pay.item} usually comes about ${formatMedium(f.pay.next)}, before it is due; it is not counted until it is in.` : " Nothing regular is expected before it, so keep money for it first."}`
        : `Your wallets hold ${formatMoney(f.wallets)}, enough for all of them.`,
    ].join("\n\n");
  }

  if (ask.kind === "next") {
    const late = f.lines.filter((l) => l.on < asOf && !l.someDay && ofOnly(l, ask.only));
    const first = nextOne(ask.only);
    if (!first && late.length === 0) return ask.only === "debts" ? "**No debt payment is due.** You owe nothing with a payment date." : "**Nothing is expected.** No bill, subscription or debt payment has a next date yet: one is worked out once it has been paid.";
    const out: string[] = [];
    if (late.length > 0) out.push(`**${late.length === 1 ? `${late[0]!.name} is late` : `${late.length} are late`}: ${late.map((l) => `${late.length === 1 ? "" : `${l.name} `}${formatMoney(l.amount)}, since ${formatMedium(l.on)}`).join("; ")}.**`);
    if (first) {
      const days = daysBetween(asOf, first.on);
      out.push(`**${late.length > 0 ? "After that comes" : "Next is"} ${first.name}, ${formatMoney(first.amount)}, ${first.kind === "debt" ? "on" : "about"} ${dayInWords(first.on)}**, ${days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`}.`);
    }
    const then = ahead.filter((l) => l !== first && ofOnly(l, ask.only)).slice(0, 3);
    if (then.length > 0) out.push(["Then:", ...then.map((l) => `- ${l.name}: ${formatMoney(l.amount)}, ${onWords(l, asOf)}`)].join("\n"));
    if (first) out.push(f.wallets >= first.amount ? `Your wallets hold ${formatMoney(f.wallets)}, which covers it.` : `Your wallets hold ${formatMoney(f.wallets)}, ${formatMoney(first.amount - f.wallets)} less than it.`);
    return out.join("\n\n");
  }

  const inside = (l: DueLine): boolean => l.on <= ask.to && (l.on >= ask.from || (l.on < asOf && ask.from <= addDays(asOf, 1)));
  const all = f.lines.filter((l) => inside(l) && !(l.someDay && ask.to < l.on));
  const mine = all.filter((l) => ofOnly(l, ask.only));
  const others = all.filter((l) => !ofOnly(l, ask.only));
  const what = ask.only ? WHAT[ask.only] : "payment";
  const undated = f.undated.length > 0 && (ask.only === null || ask.only === "plans") ? `${f.undated.length === 1 ? `${f.undated[0]!.name} (${formatMoney(f.undated[0]!.amount)}) has` : `${f.undated.length} plans (${formatMoney(total(f.undated))}) have`} no date yet, so ${f.undated.length === 1 ? "it is" : "they are"} not counted here.` : "";
  const besides = others.length > 0 ? `Also due then: ${others.map((l) => `${l.name} ${formatMoney(l.amount)}, ${onWords(l, asOf)}`).join("; ")}.` : "";
  if (mine.length === 0) {
    const next = nextOne(ask.only, ask.to);
    const said = ask.only === "plans" ? `**Nothing is planned ${ask.said}.**` : `**${ask.only ? `No ${what} is due` : "Nothing is due"} ${ask.said}.**`;
    return [[said, next ? `The next ${ask.only ? `${what} ` : ""}is ${next.name}, ${formatMoney(next.amount)}, ${next.someDay ? onWords(next, asOf) : `on ${dayInWords(next.on)}`}.` : ""].filter(Boolean).join(" "), besides, undated].filter(Boolean).join("\n\n");
  }
  const sum = total(mine);
  const left = f.wallets - total(all);
  const covered = left >= 0 ? `Your wallets hold ${formatMoney(f.wallets)}, so ${formatMoney(left)} is left after ${all.length === 1 ? "it" : "them"}.` : `Your wallets hold ${formatMoney(f.wallets)}, ${formatMoney(-left)} short of ${all.length === 1 ? "it" : others.length > 0 ? "all of that" : "them"}.`;
  const comes = left < 0 && f.pay && f.pay.next <= ask.to ? ` ${formatMoney(f.pay.amount)} from ${f.pay.item} usually comes about ${formatMedium(f.pay.next)}; it is not counted until it is in.` : "";
  const verdict = ask.can ? (left >= 0 ? "**Yes, on what you hold now.** " : comes && left + f.pay!.amount >= 0 ? `**Only once ${f.pay!.item} pays.** ` : `**Not on what you hold now: ${formatMoney(-left)} short.** `) : "";
  return [
    `${verdict}**${formatMoney(sum)} is ${ask.only === "plans" ? "planned" : "due"} ${ask.said}**, ${mine.length === 1 ? `one ${what}` : `${mine.length} ${what}s`}.`,
    table(mine, asOf).join("\n"),
    besides,
    `${covered}${comes}`,
    undated,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export interface MissedFacts {
  readonly asOf: IsoDate;
  readonly late: readonly DueLine[];
  readonly paid: readonly { readonly name: string; readonly amount: Centavos }[];
  readonly toCome: readonly DueLine[];
  /** Paid for a while, then nothing for three months: no longer expected. */
  readonly lapsed: readonly { readonly name: string; readonly last: IsoDate; readonly amount: Centavos }[];
}

export function missedAnswer(f: MissedFacts): string {
  const month = monthName(Number(f.asOf.slice(5, 7)));
  return [
    f.late.length === 0 ? "**You have not missed any.** Nothing that is expected is past its day." : `**${cap(f.late.length === 1 ? "one is" : `${f.late.length} are`)} past due, ${formatMoney(total(f.late))} in all:**`,
    f.late.length > 0 ? f.late.map((l) => `- ${l.name}: ${formatMoney(l.amount)}, ${onWords(l, f.asOf)}`).join("\n") : "",
    f.paid.length > 0 ? `Paid in ${month}: ${f.paid.map((p) => `${p.name} ${formatMoney(p.amount)}`).join(", ")}.` : "",
    f.toCome.length > 0 ? `Still to come in ${month}: ${f.toCome.map((l) => `${l.name} ${formatMoney(l.amount)}, ${formatMedium(l.on)}`).join("; ")}.` : "",
    f.lapsed.length > 0 ? `Not paid for over three months, so no longer expected: ${f.lapsed.map((l) => `${l.name}, last ${formatMoney(l.amount)} on ${formatMedium(l.last)}`).join("; ")}. If one is still running, record its payment and it is followed again.` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}
