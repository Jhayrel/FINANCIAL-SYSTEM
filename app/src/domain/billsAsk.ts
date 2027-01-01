/**
 * "What bills are due?", "anything to pay this week?", "did I pay Globe this
 * month?", answered by the app from the Budget screen's own list.
 *
 * The owner, 26 October 2026: "fix more the ai capabilities like I want it to
 * do more". "What bills are due?" went to the model, which had the list but
 * not always the dates, and with the model off it got the month's headline
 * instead. The bills of a month are `monthBills` (what the Budget screen and
 * safe to spend set aside), and a bill's last payment is `billStatuses`.
 */
import { STOPPED_AFTER_DAYS, billStatuses } from "./bills";
import { monthBills } from "./budgetView";
import { addDays, dayInWords, daysBetween, formatMedium } from "./dates";
import type { Centavos } from "./money";
import type { IsoDate, ReferenceLists, Transaction } from "./types";

export interface BillsAsk {
  /** A bill or subscription named ("did I pay Globe"), as the owner's list names it. */
  readonly name: string | null;
  /** Only what falls due within seven days. */
  readonly week: boolean;
  /** The others named beside it. */
  readonly also?: readonly string[] | undefined;
  /** Asked for its day ("when is Water due"), rather than whether it is paid. */
  readonly when?: boolean | undefined;
}

const DUE =
  // "whats due this week", "what's due", "anything due", "my next bill" (27 October 2026 sweep).
  /\bwhat(?:'?s|s|\s+is|\s+are)\s+(?:still\s+)?due\b|\bdue\s+(?:this|next)\s+week\b|\bnext\s+(?:bill|payment|due)\b|\b(?:what|which|any|anything|are there|is there|list|show)\b[^?.!]*\b(?:bills?|subscriptions?|subs|payments?)\b[^?.!]*\b(?:due|to pay|left|upcoming|coming|pending|unpaid|still|next)\b|\b(?:anything|something|what)\s+(?:else\s+)?(?:to pay|due)\b|\b(?:upcoming|unpaid|pending)\s+(?:bills?|subscriptions?|payments?)\b|\bbills?\s+(?:due|this (?:week|month))\b/i;
/** The day of one bill: "when is water due", "is Netflix due", "water due date", "when is my next water bill". It got the debts (23 December 2026 sweep). */
const WHEN =
  /^\s*(?:(?:and|so|ok(?:ay)?|please|pls)[\s,]+)*(?:(?:when|what\s+(?:day|date)|kailan)\b(?!.*\b(?:last|did|was|were|paid|bought|start|end)\b).*\b(?:due|pay|bill|next|bayad(?:an)?|payment)\b|(?:is|are)\s+(?:my\s+|the\s+)?.{2,40}\s+(?:already\s+|still\s+)?(?:due|late|overdue)\b(?!.*\bto\b)|.{2,40}\s+due\s+(?:date|day)\s*[?.!]*$|(?:my\s+|the\s+)?next\s+.{2,40}\s+(?:bill|payment)\s*[?.!]*$)/i;
const PAID = /\b(?:did|have)\s+i\s+(?:already\s+)?(?:pay|paid)\b|\bis\s+[a-z ]+\s+paid\b|\balready\s+paid\b/i;

/** The question, or null. `names` is every bill and subscription on the owner's lists. */
/**
 * The bill or subscription a message names, by its whole name or any word of
 * it that is its own: "my wifi" is "Globe at Home Wifi", never by "home".
 */
export function billNamed(text: string, names: readonly string[]): string | null {
  const lower = text.toLowerCase();
  return (
    [...names]
      .filter((n) => n.trim().length > 2)
      .sort((a, b) => b.length - a.length)
      .find((n) => {
        const full = n.trim().toLowerCase();
        const own = full.split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !/^(?:home|bill|bills|plan|plans|monthly|service|payment|subscription|account|prepaid|postpaid)$/.test(w));
        return lower.includes(full) || own.some((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(lower));
      }) ?? null
  );
}

/**
 * "Skip Netflix", "skip the water bill this month": the bill, and the stretch
 * they said. It read as a payment and put up a card for the very money they
 * meant to keep (1 January 2027 sweep).
 */
export function skipsBill(text: string, names: readonly string[]): { readonly name: string; readonly when: string } | null {
  const m = /^\s*(?:(?:ok(?:ay)?|please|pls|can\s+(?:i|we|you)|could\s+(?:i|we|you)|i'?ll|i\s+(?:will|want\s+to|wanna)|let'?s|just|so)[\s,]+)*(?:skip|i-?skip)\s+(?:paying\s+(?:for\s+)?|(?:the\s+|my\s+)?payment\s+(?:of|for)\s+)?(?:my\s+|the\s+|ang\s+|yung\s+)?([a-z][\w &'.-]*?)(?:\s+(?:bill|payment|subscription|sub))?((?:\s+(?:for\s+)?(?:this|next)\s+(?:month|week|time|one)|\s+in\s+[a-z]+|\s+for\s+now|\s+muna|\s+today)?)\s*[?.!]*$/i.exec(text);
  const name = m ? billNamed(m[1]!, names) : null;
  return m && name ? { name, when: (m[2] ?? "").trim().toLowerCase() } : null;
}

export function readBillsAsk(text: string, names: readonly string[]): BillsAsk | null {
  const t = text.trim();
  if (!t || /\d/.test(t.replace(/\b20\d{2}\b/g, ""))) return null;
  // Setting or changing a budget is not this question ("set my bills budget").
  if (/\b(?:set|change|budget|limit|lower|raise|move|delete|remove|add)\b/i.test(t)) return null;
  const lower = t.toLowerCase();
  const name =
    [...names]
      .filter((n) => n.trim().length > 2)
      .sort((a, b) => b.length - a.length)
      .find((n) => {
        const full = n.trim().toLowerCase();
        /*
         * Any word of its name that is its own, not only the first: "did I
         * pay my wifi" is "Globe at Home Wifi" (9 November 2026 sweep).
         */
        const own = full.split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !/^(?:home|bill|bills|plan|plans|monthly|service|payment|subscription|account|prepaid|postpaid)$/.test(w));
        return lower.includes(full) || own.some((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(lower));
      }) ?? null;
  if (name && PAID.test(t)) {
    // "Have I paid Netflix and Water": both, never the first of them.
    const rest = t.replace(new RegExp(name.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "ig"), " ");
    const more = names.filter((n) => n !== name && new RegExp(`(?<![a-z0-9])${n.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z0-9])`, "i").test(rest));
    return { name, week: false, ...(more.length > 0 ? { also: more } : {}) };
  }
  if (name && WHEN.test(t)) return { name, week: false, when: true };
  // "What is my water bill this month" is that bill, never all of them: what it costs is read further on (`quickRead`).
  if (name && /^\s*(?:(?:so|and|ok(?:ay)?)\s+)*(?:what|how\s+much|magkano)\b/i.test(t) && !/\b(?:due|to\s+pay|unpaid|pending|upcoming)\b/i.test(t)) return null;
  if (!DUE.test(t)) return null;
  return { name: null, week: /\b(?:this|next)\s+week\b|\bwithin\s+(?:a|the)\s+week\b|\b7\s+days\b/i.test(t) };
}

/** 999 or 85.50, the way it would be typed. */
const typed = (c: Centavos): string => `${Math.floor(c / 100)}${c % 100 ? `.${String(c % 100).padStart(2, "0")}` : ""}`;

/** A plan still to pay, as the Planner has it, for "what's due". */
export interface DuePlan {
  readonly title: string;
  readonly left: Centavos;
  readonly due: IsoDate;
}

export function billsAnswer(
  ask: BillsAsk,
  input: {
    readonly transactions: readonly Transaction[];
    readonly reference: ReferenceLists;
    readonly asOf: IsoDate;
    /** Open plans with a day, so "what's due" names them beside the bills. */
    readonly plans?: readonly DuePlan[] | undefined;
  },
  money: (c: Centavos) => string,
): string {
  const { transactions, reference, asOf } = input;
  const year = Number(asOf.slice(0, 4));
  const month = Number(asOf.slice(5, 7));
  const when = (d: IsoDate | undefined): string => (d ? (d === asOf ? "today" : d === addDays(asOf, 1) ? "tomorrow" : dayInWords(d)) : "");

  if (ask.name && ask.also?.length) {
    return [ask.name, ...ask.also].map((name) => `- ${billsAnswer({ name, week: false }, input, money).replace(/ Say "paid .*$/, "").replace(/^Not yet this month\. (.*?) was last paid/, "**$1**: not yet this month. Last paid").replace(/^Yes: (.*?) is paid this month/, "**$1**: paid this month")}`).join("\n");
  }
  if (ask.name) {
    const status = billStatuses(transactions, reference, asOf).find((b) => b.item === ask.name);
    if (!status || status.timesPaid === 0) return `${ask.name} has no payment in your entries yet, so the app has no date or amount for it.`;
    if (status.paidThisMonth) {
      const paidOn = transactions
        .filter((t) => t.type === "Spending" && t.item === ask.name && t.date.startsWith(asOf.slice(0, 7)))
        .map((t) => t.date)
        .sort()
        .at(-1);
      if (ask.when) return `**About ${when(status.nextDue)}**: ${ask.name} is already paid this month, ${money(status.paidThisMonthAmount)}${paidOn ? ` on ${when(paidOn)}` : ""}, and the next one is expected a month after.`;
      return `Yes: ${ask.name} is paid this month, ${money(status.paidThisMonthAmount)}${paidOn ? ` on ${when(paidOn)}` : ""}.`;
    }
    /*
     * Stopped, or not paid for over three months: it has no next date, and
     * "is my electric bill paid" said "the next one is due about ." with the
     * day blank and the year of the last one unsaid (28 December 2026).
     */
    const away = status.lastPaid ? daysBetween(status.lastPaid, asOf) : 0;
    if (status.stopped || !status.nextDue || away > STOPPED_AFTER_DAYS) {
      const months = Math.floor(away / 30.4);
      return `**${ask.name} is not paid this month, and none is expected.** ${status.stopped ? `You stopped it on ${formatMedium(status.stopped)}.` : `Nothing has gone to it for ${months} ${months === 1 ? "month" : "months"}.`}${status.lastPaid ? ` It was last paid ${formatMedium(status.lastPaid)}, ${money(status.lastAmount)}.` : ""} If it is running again, say "paid ${ask.name.toLowerCase()} ${typed(status.lastAmount)}" and it is followed from that day.`;
    }
    const late = status.daysToDue !== undefined && status.daysToDue < 0;
    if (ask.when)
      return `**${ask.name} ${late ? `is late, since ${when(status.nextDue)}` : `is due about ${when(status.nextDue)}`}**${late ? ` (${-(status.daysToDue ?? 0)} ${status.daysToDue === -1 ? "day" : "days"})` : ""}: a month after it was last paid, ${when(status.lastPaid)}, ${money(status.lastAmount)}. Say "paid ${ask.name} ${typed(status.lastAmount)}" once it is, and the card is ready to add.`;
    return `Not yet this month. ${ask.name} was last paid ${when(status.lastPaid)}, ${money(status.lastAmount)}, so the next one is ${late ? "late since" : "due about"} ${when(status.nextDue)}${late ? ` (${-(status.daysToDue ?? 0)} days)` : ""}. Say "paid ${ask.name} ${typed(status.lastAmount)}" and the card is ready to add.`;
  }

  const bills = monthBills(transactions, reference, year, month, asOf);
  const open = bills.bills.filter((b) => b.state === "late" || b.state === "soon" || b.state === "due");
  const due = ask.week ? open.filter((b) => b.daysToDue === undefined || b.daysToDue <= 7) : open;
  const paid = bills.bills.filter((b) => b.state === "paid");
  const line = (b: (typeof open)[number]): string =>
    `- ${b.item}: ${money(b.amount)}, ${b.daysToDue !== undefined && b.daysToDue < 0 ? `late since ${when(b.dueOn)}` : `due ${when(b.dueOn)}`}`;

  const out: string[] = [];
  if (due.length === 0) {
    out.push(ask.week ? "Nothing falls due in the next seven days." : "Nothing is left to pay this month.");
  } else {
    out.push(`**Still to pay${ask.week ? " in the next seven days" : " this month"}: ${money(due.reduce((s, b) => s + b.amount, 0))}**`);
    out.push(...due.map(line));
  }
  if (paid.length > 0) {
    out.push(`Paid this month: ${paid.map((b) => `${b.item} ${money(b.amount)}${b.paidOn ? ` (${when(b.paidOn)})` : ""}`).join(", ")}, ${money(paid.reduce((s, b) => s + b.amount, 0))} in all.`);
  }
  if (bills.neverPaid.length > 0) {
    out.push(`${bills.neverPaid.join(", ")} ${bills.neverPaid.length === 1 ? "has" : "have"} no payment in your entries yet, so nothing is set aside for ${bills.neverPaid.length === 1 ? "it" : "them"}.`);
  }
  // Plans with a day in the same window, late ones first: what is due is not only bills (27 October 2026 sweep).
  const end = ask.week ? addDays(asOf, 7) : `${asOf.slice(0, 7)}-31`;
  const plans = [...(input.plans ?? [])].filter((p) => p.left > 0 && p.due <= end).sort((a, b) => a.due.localeCompare(b.due));
  if (plans.length > 0) {
    out.push(
      `Planned${ask.week ? " in the next seven days" : " this month"}: ${plans.map((p) => `${p.title} ${money(p.left)}, ${p.due < asOf ? `overdue since ${when(p.due)}` : `by ${when(p.due)}`}`).join("; ")}.`,
    );
  }
  // All paid: the next ones expected, so "when is my next bill" has a date (27 October 2026 sweep).
  if (due.length === 0) {
    const next = billStatuses(transactions, reference, asOf)
      .filter((s) => !s.stopped && s.nextDue !== undefined && s.nextDue > asOf && s.timesPaid > 0)
      .sort((a, b) => (a.nextDue ?? "").localeCompare(b.nextDue ?? ""))
      .slice(0, 3);
    if (next.length > 0) out.push(`Next expected: ${next.map((s) => `${s.item} about ${when(s.nextDue)}, ${money(s.lastAmount)}`).join("; ")}.`);
  }
  return out.join("\n");
}
