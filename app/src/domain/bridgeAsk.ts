/**
 * "I expect 10k salary next month, but it comes on the 7th. Will I have money
 * the first week, should I loan? My loan is paid on the 6th": the money from
 * today to the day before the income arrives, worked out by the app.
 *
 * 19 October 2026: the model said "you have no cash on hand before the 7th"
 * beside wallets holding PHP 1,991.46, said a loan payment was due on the 6th
 * with nothing owed, then told the owner to cover the first week "using the
 * salary arriving on November 7". Today's safe to spend spreads the money to
 * the month's end only, so it never answered this; this does.
 */
import { budgetAdvice } from "./budgetAdvice";
import { monthBills } from "./budgetView";
import { debtDue, dueIfBorrowedOn, positionsOf, type Debt } from "./debt";
import { addDays, daysBetween, daysInMonth, formatMedium } from "./dates";
import { formatMoney, type Centavos } from "./money";
import { totalWalletBalance } from "./balances";
import type { IsoDate, ReferenceLists, Transaction } from "./types";

export interface BridgeAsk {
  /** The first money expected, and the day it arrives. */
  readonly arrives: IsoDate;
  readonly what: string;
  /** Any later money named: "allowance on the 15th". */
  readonly later: readonly { readonly what: string; readonly on: IsoDate }[];
  /** "should I loan", "borrow". */
  readonly asksLoan: boolean;
  /** The words asked, for the things they name. */
  readonly said?: string;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/*
 * "Pay" is income only as a noun: "my pay", "next pay", "the pay comes".
 * "If I pay my wifi ... can I still afford the [amount] keychains in
 * December" was read as pay arriving early in December, the day taken from
 * the first digit of the amount (owner's hard question, 10 November 2026),
 * and the model was handed money until a payday nobody named.
 */
const INCOME =
  /\b(salary|sahod|sweldo|allowance|income|payday|pay day|padala|remittance|payout|(?<!\b(?:i|we|you|they|to|will|can|could|should|must|and|also|then|or|just|still|already)\s)pay(?!\s+(?:my|the|for|it|off|back|a|an|this|that|them|him|her|bills?|rent|tuition|debt|loan|fees?|gcash|maya|cash|with)\b))\b/i;
const WORRY =
  /\b(first week|until|before|worried|worry|no money|wala(?:ng)? pera|loan|borrow|utang|enough|cover|survive|tide|kulang|hanggang|bridge|last me|make it|short)\b/i;

/** The day an income word is tied to: "salary ... on the 7th", "allowance on the 15th of November". */
function daysNamed(text: string, asOf: IsoDate): { what: string; on: IsoDate }[] {
  const lower = text.toLowerCase();
  const out: { what: string; on: IsoDate }[] = [];
  const year = Number(asOf.slice(0, 4));
  const month = Number(asOf.slice(5, 7));
  const nextMonth = /\bnext month\b|\bsusunod na buwan\b/.test(lower);
  for (const m of lower.matchAll(new RegExp(INCOME.source, "gi"))) {
    const at = m.index ?? 0;
    const near = lower.slice(at, at + 90);
    // A day of the month, never part of an amount: "2,000" is not the 2nd.
    const day = /\b(?:on\s+(?:the\s+)?|in\s+(?:the\s+)?|sa\s+)?(\d{1,2})(?![\d,.]\d)(?:st|nd|rd|th)?\b(?:\s+day)?/.exec(near.slice(m[0].length));
    if (!day?.[1]) continue;
    const d = Number(day[1]);
    if (d < 1 || d > 31) continue;
    const named = new RegExp(String.raw`\b(${MONTHS.join("|")})[a-z]*\b`).exec(near);
    let y = year;
    let mo = named?.[1] ? MONTHS.indexOf(named[1]) + 1 : nextMonth ? month + 1 : d > Number(asOf.slice(8, 10)) ? month : month + 1;
    if (mo > 12) {
      mo -= 12;
      y += 1;
    }
    if (named?.[1] && mo < month) y += 1;
    const on = `${y}-${String(mo).padStart(2, "0")}-${String(Math.min(d, daysInMonth(y, mo))).padStart(2, "0")}`;
    if (on > asOf) out.push({ what: m[1]!.toLowerCase() === "pay" ? "pay" : m[1]!.toLowerCase(), on });
  }
  return out.sort((a, b) => a.on.localeCompare(b.on));
}

export function readBridgeAsk(said: string, asOf: IsoDate): BridgeAsk | null {
  const t = said.trim();
  if (!INCOME.test(t) || !WORRY.test(t)) return null;
  // A record of money that came, not money expected.
  if (/\b(?:i\s+)?(?:received|got|natanggap)\b/i.test(t) && !/\b(?:expect|will|arriv|darating|coming|next)\b/i.test(t)) return null;
  const days = daysNamed(t, asOf);
  if (days.length === 0) return null;
  const [first, ...rest] = days;
  return { arrives: first!.on, what: first!.what, later: rest, asksLoan: /\b(loan|borrow|utang|mangutang|credit)\b/i.test(t), said: t };
}

export interface BridgeInput {
  readonly transactions: readonly Transaction[];
  readonly reference: ReferenceLists;
  readonly debts: readonly Debt[];
  readonly stopped?: readonly { readonly name: string; readonly since: IsoDate }[];
  readonly asOf: IsoDate;
  /**
   * This month's allocations, with what each still holds (`monthAllocations`):
   * money set aside for Gas or the gym is not money for anything else.
   */
  readonly allocations?: readonly { readonly name: string; readonly kind: string; readonly held: Centavos }[];
}

export interface DueThen {
  readonly name: string;
  readonly amount: Centavos;
  readonly on: IsoDate;
  readonly kind: "bill" | "subscription" | "debt";
  readonly debt: boolean;
}

/** Every bill, subscription and debt payment due from today to a day, on its own day. */
export function dueBetween(input: Pick<BridgeInput, "transactions" | "reference" | "debts" | "asOf">, lastDay: IsoDate): DueThen[] {
  const { transactions, reference, debts, asOf } = input;
  // Bills and subscriptions due before the money arrives, this month's still open and the next ones'.
  const due: DueThen[] = [];
  const seen = new Set<string>();
  for (let k = 0; k < 3; k += 1) {
    const at = new Date(`${asOf.slice(0, 7)}-01T00:00:00Z`);
    at.setUTCMonth(at.getUTCMonth() + k);
    const y = at.getUTCFullYear();
    const m = at.getUTCMonth() + 1;
    if (`${y}-${String(m).padStart(2, "0")}-01` > lastDay && k > 0) break;
    const ym = `${y}-${String(m).padStart(2, "0")}`;
    for (const b of monthBills(transactions, reference, y, m, asOf).bills) {
      if (b.state === "paid" || !b.dueOn) continue;
      /*
       * A later month's bill is due in that month, on its own day. While
       * November's wifi was unpaid, December's read "expected November 12"
       * as well, was taken for the same bill, and the December one before
       * the pay on the 15th was never counted (10 November 2026).
       */
      const dueOn = k > 0 && b.dueOn.slice(0, 7) < ym ? `${ym}-${String(Math.min(Number(b.dueOn.slice(8, 10)), daysInMonth(y, m))).padStart(2, "0")}` : b.dueOn;
      if (seen.has(`${b.item}|${dueOn}`)) continue;
      seen.add(`${b.item}|${dueOn}`);
      const on = dueOn < asOf ? asOf : dueOn;
      if (on <= lastDay) due.push({ name: b.item, amount: b.amount, on: dueOn, kind: reference.subscriptions.includes(b.item) ? "subscription" : "bill", debt: false });
    }
  }
  // Debt payments due before it.
  for (const p of positionsOf(debts.filter((d) => !d.archived && d.form !== "pass-through" && d.kind === "payable"), transactions, asOf)) {
    const d = debtDue(p, transactions, asOf);
    if (d.nextDue && d.nextDue <= lastDay && d.amountDue > 0) due.push({ name: p.debt.name, amount: d.amountDue, on: d.nextDue, kind: "debt", debt: true });
  }
  return due.sort((a, b) => a.on.localeCompare(b.on));
}

export function bridgeAnswer(ask: BridgeAsk, input: BridgeInput): string {
  const { transactions, reference, debts, asOf } = input;
  const money = (c: Centavos): string => formatMoney(c).replace(/^([−-]?)₱/, "$1PHP ");
  const lastDay = addDays(ask.arrives, -1);
  const days = daysBetween(asOf, ask.arrives);
  if (days <= 0) return `The ${ask.what} is due today or already here, so there is nothing to bridge.`;
  const wallets = totalWalletBalance(transactions, reference.wallets);

  const listed = dueBetween(input, lastDay);
  const due = listed.filter((d) => d.on <= lastDay);
  const sameDay = dueBetween(input, ask.arrives).filter((d) => d.on === ask.arrives && !d.debt);
  const dueTotal = due.reduce((s, d) => s + d.amount, 0);
  // What this month's allocations still hold is set aside already, as safe to spend counts it.
  const held = (input.allocations ?? []).filter((a) => a.held > 0);
  const heldTotal = held.reduce((s, a) => s + a.held, 0);
  const free = Math.max(0, wallets - dueTotal - heldTotal);
  const perDay = Math.floor(free / days);

  // A usual day, from the usual month the budget recommendation reads.
  const y = Number(ask.arrives.slice(0, 4));
  const m = Number(ask.arrives.slice(5, 7));
  const usual = budgetAdvice({ transactions, year: y, month: m, asOf, stopped: input.stopped ?? [], debts, spendingTypes: reference.spendingTypes });
  const usualDay = Math.floor(usual.spending / daysInMonth(y, m));
  // The everyday things: the ones the message names first ("gas and other stuff"), then food and getting around.
  const asked = (ask.said ?? "").toLowerCase();
  const daily = usual.items.filter((l) => !(usual.wants ?? []).includes(l.name));
  const picked = [
    ...daily.filter((l) => asked.includes(l.name.toLowerCase())),
    ...daily.filter((l) => /food|gas|fare|transport|grocer|rice|load|commute/i.test(l.name)),
  ].filter((l, i, all) => all.findIndex((x) => x.name === l.name) === i);
  const essentials = picked.slice(0, 3).map((l) => `${l.name} about ${money(Math.round((l.amount * days) / daysInMonth(y, m)))}`);

  const out: string[] = [];
  out.push(
    `**From today to ${formatMedium(lastDay)}, the day before your ${ask.what} on ${formatMedium(ask.arrives)}: ${days} ${days === 1 ? "day" : "days"}.** Your spending wallets hold ${money(wallets)}.`,
  );
  const heldWords = held.length > 0 ? ` Set aside in this month's allocations: ${held.map((a) => `${a.name} ${money(a.held)}`).join(", ")}, ${money(heldTotal)}.` : "";
  const need = dueTotal + heldTotal;
  const dueWords = due.length > 0 ? `Due before then: ${due.map((d) => `${d.name} ${money(d.amount)} (${formatMedium(d.on)})`).join(", ")}, ${money(dueTotal)} in all.` : "Nothing falls due before then.";
  out.push(
    need > wallets
      ? `${dueWords}${heldWords} Together that is ${money(need)}, **${money(need - wallets)} more than your spending wallets hold**, so nothing is left for anything else until the ${ask.what} comes.`
      : `${dueWords}${heldWords} That leaves **${money(free)}, ${money(perDay)} a day** until the ${ask.what} comes.`,
  );
  if (sameDay.length > 0) out.push(`${sameDay.map((d) => `${d.name} ${money(d.amount)}`).join(" and ")} ${sameDay.length === 1 ? "is" : "are"} due on ${formatMedium(ask.arrives)} itself, the day the money comes: pay ${sameDay.length === 1 ? "it" : "them"} from it.`);
  if (free > 0) {
    out.push(
      `Today's safe to spend spreads your money to the end of this month only; keeping to it leaves nothing for the days after. To reach ${formatMedium(ask.arrives)}, spend ${money(perDay)} a day from today instead.`,
    );
  }
  /*
   * The day it runs out at the usual pace, when it does: what the owner
   * asked ("on what day do I run out at my usual pace?"), which the model
   * had to work out itself (10 November 2026). Day by day from today: a
   * usual day's spending, Gas and the gym included at their usual pace, and
   * each bill on its own day.
   */
  if (usualDay > 0) {
    let left = wallets;
    let ranOut: IsoDate | null = null;
    for (let d = asOf; d < ask.arrives; d = addDays(d, 1)) {
      left -= usualDay;
      for (const b of due) if (b.on === d || (d === asOf && b.on < asOf)) left -= b.amount;
      if (left < 0) {
        ranOut = d;
        break;
      }
    }
    const one = held.length === 1;
    const also = held.length > 0 ? ` That counts ${held.map((a) => a.name).join(" and ")} at ${one ? "its" : "their"} usual pace too, out of the same money ${one ? "its allocation holds" : "their allocations hold"}.` : "";
    out.push(
      ranOut
        ? `At your usual pace, about ${money(usualDay)} a day, with each bill paid on its day, **the money runs out on ${formatMedium(ranOut)}**, ${daysBetween(ranOut, ask.arrives)} ${daysBetween(ranOut, ask.arrives) === 1 ? "day" : "days"} before the ${ask.what}.${also}`
        : `At your usual pace, about ${money(usualDay)} a day, with each bill paid on its day, the money lasts until the ${ask.what} comes.${also}`,
    );
  }
  if (usualDay > 0 && free > 0) {
    out.push(
      perDay >= usualDay
        ? `That is at or above a usual ${money(usualDay)} a day, so the money lasts without a loan.`
        : `A usual day is about ${money(usualDay)}, so these days have to be lighter than usual${essentials.length > 0 ? `. Over ${days} days your usual ${essentials.join(", ")}` : ""}. ${perDay * 2 >= usualDay ? "Kept to those, it lasts without a loan." : `${money(perDay)} a day covers less than half of a usual day: only the essentials fit.`}`,
    );
  }
  if (ask.asksLoan) {
    const lines = debts.filter((d) => !d.archived && d.form !== "pass-through" && d.kind === "payable");
    const said = lines
      .map((d) => {
        const owed = positionsOf([d], transactions, asOf)[0]?.outstanding ?? 0;
        const dueFirst = dueIfBorrowedOn(d, asOf);
        const dueLast = dueIfBorrowedOn(d, lastDay);
        if (!dueFirst || !dueLast) return "";
        const now = owed > 0 ? `You owe ${d.name} ${money(owed)} now.` : `You owe ${d.name} nothing now, so nothing is due on its next due day.`;
        const when =
          dueFirst === dueLast
            ? `Borrowed from it between today and ${formatMedium(lastDay)}, it is due ${formatMedium(dueFirst)}`
            : `Borrowed from it now it is due ${formatMedium(dueFirst)}; borrowed on ${formatMedium(lastDay)}, ${formatMedium(dueLast)}`;
        const after = dueFirst >= ask.arrives ? `, after the ${ask.what} arrives` : `, before the ${ask.what} arrives`;
        return `${now} ${when}${after}, and its fees cost extra.`;
      })
      .filter(Boolean);
    out.push(
      said.length > 0
        ? `${perDay * 2 >= usualDay ? "A loan is not needed if you keep to that. " : ""}If you do borrow: ${said.join(" ")}`
        : `${perDay * 2 >= usualDay ? "A loan is not needed if you keep to that." : "If you borrow, check when its first payment falls: before or after the money arrives."}`,
    );
  }
  if (ask.later.length > 0) out.push(`Then ${ask.later.map((l) => `the ${l.what} on ${formatMedium(l.on)}`).join(" and ")}.`);
  return out.join(" ");
}
