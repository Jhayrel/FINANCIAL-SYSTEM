/**
 * Paying a debt, asked as a decision: what is left after it, now or later,
 * whether there will be enough on its day, the least that can be paid, and
 * when it is gone.
 *
 * Asked on 28 December 2026: "will I have enough for my debt on January 6"
 * and "should I pay my debt now or later" were given the safe to spend
 * words, which never name the debt, and four others had no answer without a
 * model. Nothing here is guessed: a smallest payment or a rate the app does
 * not hold is said to be the lender's to give.
 */

import { addDays, dayInWords, daysBetween, formatMedium, monthName } from "./dates";
import type { Debt } from "./debt";
import { debtNamedIn } from "./debtTalk";
import { formatMoney, type Centavos } from "./money";
import type { RegularPay } from "./regularPay";
import type { IsoDate } from "./types";

export type DebtNowKind = "after" | "when" | "enough" | "least" | "free" | "orSave";
export interface DebtNowAsk {
  readonly kind: DebtNowKind;
  readonly debt: Debt | null;
}

const OWED = /\b(?:debts?|loans?|credit|utang|what\s+i\s+owe|owe)\b/i;

export function readDebtNow(note: string, debts: readonly Debt[]): DebtNowAsk | null {
  const text = note.trim();
  if (!text || text.length > 120 || /[\u20b1#]|\b\d{3,}\b/.test(text.replace(/\b20\d\d\b/g, ""))) return null;
  const owed = debts.filter((d) => !d.archived && d.kind === "payable" && d.form !== "pass-through");
  const debt = debtNamedIn(text, owed);
  if (!debt && !OWED.test(text) && !/\b(?:minimum|smallest)\s+(?:amount\s+)?(?:payment|due)\b/i.test(text)) return null;
  const of = (kind: DebtNowKind): DebtNowAsk => ({ kind, debt });
  // "Is it better to pay my credit or save the money": it was weighed as something to buy (1 January 2027).
  const save = String.raw`(?:sav(?:e|ing|ings)|keep(?:ing)?\s+(?:the|my)\s+money|ipon(?:in)?)`;
  if (new RegExp(String.raw`\b(?:pay(?:ing)?|settle|clear)\b.*\bor\b.*\b${save}\b|\b${save}\b.*\bor\b.*\b(?:pay(?:ing)?|settle|clear)\b`, "i").test(text)) return of("orSave");
  if (/\b(?:minimum|smallest|least|lowest)\b.*\b(?:pay(?:ment)?|amount|due)\b/i.test(text)) return of("least");
  if (/\bdebt[- ]?free\b|\b(?:when|how\s+long|kailan)\b.*\b(?:paid\s+off|pay(?:ing)?\s+(?:it\s+|them\s+|this\s+)?off|finish(?:ed)?\s+paying|clear(?:ed)?|gone|no\s+more\s+debt|matatapos|mababayaran)\b/i.test(text)) return of("free");
  if (/\b(?:now|today|early|earlier|early\s+or|right\s+away)\b.*\b(?:or|vs\.?|versus)\b.*\b(?:later|wait|due|january|february|payday|next)\b|\bbetter\b.*\bpay\b.*\b(?:now|early|earlier)\b|\b(?:should|must)\s+i\s+(?:already\s+)?pay\b.*\b(?:now|early|already|first)\b/i.test(text)) return of("when");
  if (/\bif\s+i\s+pay\b.*\b(?:left|remain\w*|have|after)\b|\bhow\s+much\b.*\b(?:left|remain\w*)\b.*\b(?:after|if)\b.*\bpay(?:ing)?\b/i.test(text)) return of("after");
  if (/\b(?:enough|cover|afford|able\s+to\s+pay|can\s+i\s+(?:still\s+)?pay|kaya)\b/i.test(text) && (/\bpay|\benough|\bcover|\bafford|\bkaya/i.test(text)) && !/\bif\b/i.test(text)) return of(/\b(?:now|today|ngayon)\b/i.test(text) ? "after" : "enough");
  return null;
}

export interface OwedLine {
  readonly name: string;
  readonly owed: Centavos;
  readonly due: IsoDate | null;
  readonly amountDue: Centavos;
  /** Added to it by the lender in the last 90 days: interest, tax, fees. */
  readonly charged90: Centavos;
  readonly borrowed90: Centavos;
  readonly paid90: Centavos;
  readonly lastPaid: { readonly date: IsoDate; readonly amount: Centavos } | null;
}

export interface DebtNowFacts {
  readonly asOf: IsoDate;
  readonly lines: readonly OwedLine[];
  readonly wallets: Centavos;
  /** Bills and dated plans due before a day, the debts themselves left out. */
  readonly othersBefore: (day: IsoDate) => readonly { readonly name: string; readonly amount: Centavos; readonly on: IsoDate }[];
  readonly usualDay: Centavos;
  readonly pay: RegularPay | null;
  /** What the savings accounts earned in the last 90 days. */
  readonly earned90?: Centavos | undefined;
}

const sum = (list: readonly { readonly amount: Centavos }[]): Centavos => list.reduce((s, l) => s + l.amount, 0);
const names = (list: readonly string[]): string => (list.length <= 1 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`);
const days = (n: number): string => `${n} ${n === 1 ? "day" : "days"}`;

export function debtNowAnswer(ask: DebtNowAsk, f: DebtNowFacts): string {
  const money = formatMoney;
  const { asOf } = f;
  const lines = f.lines.filter((l) => l.owed > 0 && (!ask.debt || l.name === ask.debt.name)).sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999"));
  if (lines.length === 0) return ask.debt ? `**You owe nothing on ${ask.debt.name}.** It is paid off.` : "**You owe nothing.** Every debt you keep here is paid off.";
  const owed = lines.reduce((s, l) => s + l.owed, 0);
  const who = names(lines.map((l) => l.name));
  const first = lines[0]!;

  if (ask.kind === "least") {
    return lines
      .map((l) =>
        [
          `**The app does not know the smallest payment on ${l.name}.** ${l.name} sets it, and shows it in its own app or on its bill.`,
          `What is known: ${money(l.owed)} is owed${l.due ? `, and ${money(l.amountDue)} is due ${formatMedium(l.due)}` : ""}.${l.lastPaid ? ` You last paid ${money(l.lastPaid.amount)}, on ${formatMedium(l.lastPaid.date)}.` : ""} Paying less than what is due usually lets the lender add interest or a late fee to the rest.`,
        ].join("\n\n"),
      )
      .join("\n\n");
  }

  if (ask.kind === "free") {
    const out: string[] = [];
    const dated = lines.filter((l) => l.due && l.amountDue >= l.owed);
    const lastDue = dated.length === lines.length ? dated.map((l) => l.due!).sort().at(-1)! : null;
    out.push(lastDue ? `**${monthName(Number(lastDue.slice(5, 7)))} ${Number(lastDue.slice(8, 10))}, ${lastDue.slice(0, 4)}, if you pay what is due in full and borrow nothing more.** You owe ${money(owed)} on ${who}.` : `**You owe ${money(owed)} on ${who}.**`);
    const added = lines.reduce((s, l) => s + l.borrowed90 + l.charged90, 0);
    const paid = lines.reduce((s, l) => s + l.paid90, 0);
    if (added > 0 || paid > 0) {
      const down = paid - added;
      const months = down > 0 ? Math.ceil(owed / (down / 3)) : 0;
      out.push(
        `In the last three months ${money(added)} was added${lines.some((l) => l.charged90 > 0) ? ` (${money(lines.reduce((s, l) => s + l.charged90, 0))} of it charges)` : ""} and ${money(paid)} was paid. ${
          down > 0 ? `The balance fell by ${money(down)}, so at that rate it takes about ${months} ${months === 1 ? "month" : "months"} more.` : down === 0 ? "So the balance did not move, and at that rate it never clears." : `So the balance grew by ${money(-down)}, and at that rate it never clears.`
        }`,
      );
      if (added > 0) out.push(`What keeps it open is borrowing again after paying: ${money(Math.round(added / 3))} a month lately.`);
    }
    return out.join("\n\n");
  }

  if (ask.kind === "after") {
    const left = f.wallets - owed;
    const out = [left >= 0 ? `**${money(left)} is left** if you pay ${who} in full now: ${money(f.wallets)} in your wallets less ${money(owed)}.` : `**It cannot all be paid now.** ${who} is ${money(owed)} and your wallets hold ${money(f.wallets)}, ${money(-left)} short.`];
    if (left < 0) {
      if (first.due) out.push(`${money(first.amountDue)} is due ${dayInWords(first.due)}, ${first.due < asOf ? `${days(daysBetween(first.due, asOf))} ago` : `in ${days(daysBetween(asOf, first.due))}`}.`);
      out.push(incomeLine(f, first.due) || "Nothing regular is expected before then, so part of it now and the rest when money comes in is what fits.");
      return out.filter(Boolean).join(" ");
    }
    const until = f.pay && f.pay.next > asOf ? f.pay.next : addDays(asOf, 30);
    const others = f.othersBefore(until);
    const span = Math.max(1, daysBetween(asOf, until));
    const after = left - sum(others);
    out.push(
      `Until ${formatMedium(until)}${f.pay && f.pay.next > asOf ? `, when ${f.pay.item} usually comes` : ""}, ${others.length > 0 ? `${names(others.map((o) => `${o.name} ${money(o.amount)}`))} also ${others.length === 1 ? "falls" : "fall"} due, so ` : "nothing else falls due, so "}${
        after >= 0 ? `${money(after)} has to last ${days(span)}: ${money(Math.floor(after / span))} a day${f.usualDay > 0 ? `, against the ${money(f.usualDay)} you usually spend` : ""}.` : `you would be ${money(-after)} short of ${others.length === 1 ? "it" : "them"}.`
      }`,
    );
    return out.join("\n\n");
  }

  // Enough on its day, or now against later: the next one due decides.
  const due = first.due && first.due > asOf ? first.due : null;
  const need = due ? first.amountDue : lines.reduce((s, l) => s + (l.due && l.due <= asOf ? l.amountDue : 0), 0) || owed;
  const others = due ? f.othersBefore(due) : [];
  const now = f.wallets - need;
  const then = f.wallets - sum(others) - need;
  const comes = due && f.pay && f.pay.next <= due ? f.pay : null;
  const span = due ? daysBetween(asOf, due) : 0;
  const daily = due && f.usualDay > 0 ? `A usual day of spending is ${money(f.usualDay)}, so the ${days(span)} until then would take about ${money(f.usualDay * span)}.` : "";

  if (ask.kind === "enough") {
    if (!due) {
      return now >= 0
        ? `**Yes, you have enough now.** ${names(lines.map((l) => `${l.name} ${money(l.owed)}`))}${first.due ? `, due ${formatMedium(first.due)}` : ", with no due date set"}. Your wallets hold ${money(f.wallets)}, so ${money(now)} is left after it.`
        : `**Not yet.** ${names(lines.map((l) => `${l.name} ${money(l.owed)}`))} against ${money(f.wallets)} in your wallets: ${money(-now)} short. ${incomeLine(f, null)}`.trim();
    }
    const withPay = comes ? then + comes.amount : then;
    const verdict =
      then >= 0
        ? `**Yes, on what you hold now**, as long as ${money(f.wallets - then)} of it is kept for it.`
        : comes && withPay >= 0
          ? `**Only if ${comes.item} pays before then.** On what you hold now you are ${money(-then)} short.`
          : `**Not on what you hold now: ${money(-then)} short.**${comes ? ` Even with ${money(comes.amount)} from ${comes.item} about ${formatMedium(comes.next)}, ${money(-withPay)} is missing.` : " Nothing regular is expected before it."}`;
    return [
      verdict,
      ["| Until " + formatMedium(due) + " | Amount |", "| --- | ---: |", `| In your wallets | ${money(f.wallets)} |`, ...others.map((o) => `| ${o.name}, ${formatMedium(o.on)} | \u2212${money(o.amount)} |`), `| ${first.name}, ${formatMedium(due)} | \u2212${money(need)} |`, `| Left | ${money(then)} |`, ...(comes ? [`| ${comes.item}, about ${formatMedium(comes.next)} | ${money(comes.amount)} |`, `| Left if it comes | ${money(withPay)} |`] : [])].join("\n"),
      daily ? `${daily} ${withPay - f.usualDay * span >= 0 ? `That still leaves ${money(withPay - f.usualDay * span)}.` : "That is more than what is left, so spend less than usual until it is paid."}` : "",
      lines.length > 1 ? `Also owed: ${names(lines.slice(1).map((l) => `${l.name} ${money(l.owed)}${l.due ? `, due ${formatMedium(l.due)}` : ""}`))}.` : "",
    ]
      .filter(Boolean)
      .join("\n\n");
  }

  if (ask.kind === "orSave") {
    const [cost, earned] = [lines.reduce((s, l) => s + l.charged90, 0), f.earned90 ?? 0];
    const part = Math.min(Math.max(0, f.wallets), owed);
    const held = `${names(lines.map((l) => `${l.name} ${money(l.owed)}${l.due ? `, due ${formatMedium(l.due)}` : ""}`))}. Your wallets hold ${money(f.wallets)}${f.wallets >= owed ? `, so paying all of it leaves ${money(f.wallets - owed)}` : `, ${money(owed - f.wallets)} short of all of it`}.`;
    if (cost > earned) {
      return [
        `**Pay it first.** ${lines.length === 1 ? who : "These debts"} added ${money(cost)} of charges in the last three months, and your savings earned ${money(earned)} in the same time: money that pays ${lines.length === 1 ? "it" : "them"} keeps more than money saved.`,
        held,
        part < owed ? "Pay what the other dues leave, then save once it is down. Keep a little in hand for what cannot wait." : "Save what is left after it.",
      ].join("\n\n");
    }
    return [`**Paying by the due date is enough, so you can save until then.** ${lines.length === 1 ? who : "These debts"} added ${cost > 0 ? money(cost) : "no charges"} in the last three months${earned > 0 ? `, and your savings earned ${money(earned)}` : ""}.`, held, `Keep ${money(owed)} apart for it before putting anything in savings: a late payment can add a charge.`].join("\n\n");
  }

  // Now or later.
  const charges = first.charged90 > 0 ? `${first.name} added ${money(first.charged90)} of charges in the last three months, and a balance paid by its due date is the way to add no more.` : `${first.name} added no charge in the last three months, so waiting until the due date has cost nothing.`;
  if (first.due && first.due <= asOf) return `**Now.** ${first.name} was due ${formatMedium(first.due)}, and ${money(need)} is still open. ${now >= 0 ? `Your wallets hold ${money(f.wallets)}, so ${money(now)} is left after it.` : `Your wallets hold ${money(f.wallets)}, ${money(-now)} short of it: pay part of it now and the rest when money comes in.`}\n\n${charges}`;
  if (!due) return `**When it suits you: ${first.name} has no due date here.** ${money(owed)} is owed. ${now >= 0 ? `Paying it now leaves ${money(now)}.` : `Your wallets hold ${money(f.wallets)}, ${money(-now)} short of it.`}\n\n${charges}`;
  const when = `${first.name}, ${money(need)}, is due ${dayInWords(due)}, in ${days(span)}.`;
  if (now < 0) return `**Later, by ${formatMedium(due)}: it cannot be paid in full now.** ${when} Your wallets hold ${money(f.wallets)}, ${money(-now)} short.${comes ? ` ${money(comes.amount)} from ${comes.item} usually comes about ${formatMedium(comes.next)}, before it is due: pay it that day.` : " Nothing regular is expected before it, so keep what you have for it and pay part of it on the day if nothing more comes in."}\n\n${charges}`;
  if (then < 0 || (f.usualDay > 0 && now < f.usualDay * Math.min(span, comes ? daysBetween(asOf, comes.next) : span)))
    return `**Later, by ${formatMedium(due)}.** ${when} You can pay it today, but only ${money(now)} would be left${others.length > 0 ? `, with ${names(others.map((o) => `${o.name} ${money(o.amount)}`))} due before it` : ""}.${comes ? ` ${money(comes.amount)} from ${comes.item} usually comes about ${formatMedium(comes.next)}: pay it then.` : ` Keep ${money(need)} apart until the day.`}\n\n${charges}`;
  return `**Now is fine.** ${when} Paying today leaves ${money(now)}${others.length > 0 ? `, and ${names(others.map((o) => `${o.name} ${money(o.amount)}`))} due before it is still covered` : ""}, and it can no longer be forgotten.\n\n${charges}`;
}

function incomeLine(f: DebtNowFacts, by: IsoDate | null): string {
  if (!f.pay) return "";
  return `${formatMoney(f.pay.amount)} from ${f.pay.item} usually comes about ${formatMedium(f.pay.next)}${by ? (f.pay.next <= by ? ", before it is due" : ", after it is due") : ""}.`;
}
