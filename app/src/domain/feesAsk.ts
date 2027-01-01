/**
 * Fees, interest, debt charges and cash withdrawals, asked for as one figure:
 * "how much did I pay in transaction fees this year", "interest earned this
 * year", "charges on my debts", "how much did I withdraw in july".
 *
 * None of them is a kind of spending with a name, so the readers that look
 * for one went past them: the fees of a year were answered with everything
 * spent in it, and interest with all income (23 December 2026 sweep). They
 * are the choices of a custom statement, so they are read and added up by it
 * (`customAsk.ts`, `customStatement.ts`): the chat and the statement cannot
 * disagree, and the button under the answer opens that statement.
 */
import { namesWindow, windowOf } from "./charts";
import { readChoice, type ChoiceLists } from "./customAsk";
import { customContext, customName, customReader, customRows, type CustomPick } from "./customStatement";
import { formatMedium, MONTH_NAMES } from "./dates";
import { figuresIn, formatMoney, withoutYears, type Centavos } from "./money";
import { cashWallet, feeInside } from "./withdrawal";
import type { MonthSpan } from "./statementPeriod";
import type { IsoDate, Transaction } from "./types";

const ABOUT = /\b(?:fees?|charges?|interest|withdr[ae]w(?:als?|n)?|cash(?:ed)?[\s-]?outs?)\b/i;
const ASKS = /\b(?:how\s+much|magkano|total|sum|how\s+many\s+times|what\s+(?:were|are|was|is|did))\b/i;
/** A bare name of the thing with its days is a question too: "interest earned this year". */
const NAMED = /^\s*(?:(?:show|give|tell)\s+me\s+|see\s+)?(?:(?:my|the|all|any)\s+)*(?:(?:transaction|transfer|bank|service|debt|loan|credit)\s+)?(?:fees?|charges?|interest|withdrawals?)\b/i;
/** Something to do, something supposed, or a rate: each is read elsewhere. */
const NOT_THIS =
  /\b(?:add|set|change|edit|remove|delete|record|log|put|move|if|would|will|gonna|going\s+to|could|should|can|rate|percent|per\s+(?:year|annum)|statement|pdf|csv|export|download|print|chart|graph|draw|plot|why|avoid|reduce|lower|cheaper|compare|vs|versus|what\s+(?:is|are)\s+(?:a\s+|an\s+)?(?:interest|fees?|charges?)\s*\??$)\b|%/i;
/** "Pay the fees", "withdraw 500": something to do now. "How much did I pay in fees" is not. */
const TO_DO = /^\s*(?:please\s+|pls\s+)?(?:pay|withdraw|cash\s*out)\b/i;
/** A figure that is an amount: "fees over the last 30 days" has none. */
const amountSaid = (text: string): boolean => figuresIn(withoutYears(text.replace(/\b(?:last|past|next|first)\s+\d+\s+(?:days?|weeks?|months?|years?)\b/gi, " "))).length > 0;
const KEYS = ["fees", "interest-in", "interest-out", "charges", "withdrawals"];

export interface FeesAsk {
  readonly pick: CustomPick;
  readonly from: IsoDate;
  readonly to: IsoDate;
  /** "2026", "July 2026", or "" for every day there is. */
  readonly name: string;
  readonly times: boolean;
}

export function readFeesAsk(said: string, lists: ChoiceLists, asOf: IsoDate): FeesAsk | null {
  const text = said.trim();
  if (!ABOUT.test(text) || text.length > 160 || NOT_THIS.test(text) || !(ASKS.test(text) || NAMED.test(text))) return null;
  if (TO_DO.test(text) || amountSaid(text) || /\b(?:i|we)\s+(?:just\s+|already\s+)?(?:paid|withdrew|got|received|earned)\b/i.test(text) && !ASKS.test(text)) return null;
  const { pick } = readChoice(text, lists);
  if (pick.what.length === 0 || !pick.what.every((k) => KEYS.includes(k))) return null;
  const first = lists.transactions.reduce<IsoDate>((d, t) => (t.date < d ? t.date : d), asOf);
  const w = namesWindow(text) ? windowOf(text, asOf) : null;
  if (w && w.from > asOf) return null;
  return { pick, from: w ? w.from : first, to: w && w.to < asOf ? w.to : asOf, name: w ? w.name : "", times: /\bhow\s+(?:many\s+times|often)\b/i.test(text) };
}

/** The months the statement behind it opens on. */
export const feesSpan = (ask: FeesAsk): MonthSpan => ({ year: Number(ask.from.slice(0, 4)), from: Number(ask.from.slice(5, 7)), toYear: Number(ask.to.slice(0, 4)), to: Number(ask.to.slice(5, 7)) });

const many = (n: number, one: string, more = `${one}s`): string => `${n.toLocaleString("en-US")} ${n === 1 ? one : more}`;
const monthOf = (d: IsoDate): string => `${MONTH_NAMES[Number(d.slice(5, 7)) - 1] ?? ""} ${d.slice(0, 4)}`;

/** What each choice did, for the first line. */
const DID: Readonly<Record<string, string>> = {
  fees: "in transaction fees",
  "interest-in": "of interest earned",
  "interest-out": "of interest paid on debt",
  charges: "of charges added to debt",
  withdrawals: "withdrawn as cash",
};

/** The same when there was none: "no interest was paid", never "nothing of interest". */
const NONE: Readonly<Record<string, string>> = {
  fees: "No transaction fees",
  "interest-in": "No interest was earned",
  "interest-out": "No interest was paid",
  charges: "No charges were added to debt",
  withdrawals: "No cash was withdrawn",
};

export interface FeesAnswer {
  readonly words: string;
  readonly total: Centavos;
  readonly count: number;
}

export function feesAnswer(ask: FeesAsk, lists: ChoiceLists): FeesAnswer {
  const ctx = customContext(lists.reference, lists.debts);
  const read = customReader(ask.pick, ctx);
  const counted = (from: IsoDate, to: IsoDate): { t: Transaction; value: Centavos }[] =>
    customRows(lists.transactions, ask.pick, from, to).flatMap((t) => {
      const c = read(t);
      const value = c ? Math.max(c.in, c.out) : 0;
      return value > 0 ? [{ t, value }] : [];
    });
  const rows = counted(ask.from, ask.to);
  const total = rows.reduce((v, r) => v + r.value, 0);
  const what = ask.pick.what.length === 1 ? DID[ask.pick.what[0] ?? ""] ?? "" : `of ${customName({ ...ask.pick, accounts: [], debts: [] }, ctx).toLowerCase()}`;
  // "Cash" in "how much cash did I withdraw" is the thing taken out, never the account it was done with.
  const ofCash = ask.pick.what.length === 1 && ask.pick.what[0] === "withdrawals" && ask.pick.accounts.length === 1 && /\bcash\b/i.test(ask.pick.accounts[0]!);
  const where = ofCash ? "" : ask.pick.accounts.length > 0 ? ` with ${ask.pick.accounts.join(", ")}` : ask.pick.debts.length > 0 ? ` on ${ask.pick.debts.map((id) => lists.debts.find((d) => d.id === id)?.name ?? id).join(", ")}` : "";
  const when = ask.name ? (/^\d{4}$|^[A-Z][a-z]+ \d{4}/.test(ask.name) ? `in ${ask.name}` : ask.name) : `since your first entry on ${formatMedium(ask.from)}`;
  if (rows.length === 0) {
    // What the lender put on the balance is interest too, only not paid yet: said, or "nothing" reads as free.
    const added = ask.pick.what.length === 1 && ask.pick.what[0] === "interest-out" ? lists.transactions.filter((t) => t.debtEffect === "charge" && t.date >= ask.from && t.date <= ask.to && (ask.pick.debts.length === 0 || ask.pick.debts.includes(t.debtId ?? ""))).reduce((s, t) => s + t.total, 0) : 0;
    return { words: `**${(ask.pick.what.length === 1 ? NONE[ask.pick.what[0] ?? ""] : undefined) ?? `Nothing ${what}`}${where} ${when}.**${added > 0 ? ` ${formatMoney(added)} of interest and fees was added to what you owe instead, and counts as spending from the day it was added.` : ""}`, total: 0, count: 0 };
  }
  const one = ask.pick.what[0] === "withdrawals" ? "withdrawal" : ask.pick.what[0] === "interest-in" ? "credit" : "entry";
  const n = many(rows.length, one, one === "entry" ? "entries" : undefined);
  const lines = [
    ask.times
      ? `**${many(rows.length, "time")} ${when}**, ${formatMoney(total)} ${what}${where}.`
      : `**${formatMoney(total)} ${what}${where} ${when}**, over ${n}${rows.length > 1 ? `, about ${formatMoney(Math.round(total / rows.length))} each` : ""}.`,
  ];
  // What it is made of: by debt or by account, then by month, whichever has more than one to tell.
  const group = (of: (t: Transaction) => string): [string, Centavos][] => {
    const by = new Map<string, Centavos>();
    for (const r of rows) by.set(of(r.t) || "No account", (by.get(of(r.t) || "No account") ?? 0) + r.value);
    return [...by].sort((a, b) => b[1] - a[1]);
  };
  const ofDebt = ask.pick.what.some((k) => k === "charges" || k === "interest-out");
  const by = group((t) => (ofDebt ? lists.debts.find((d) => d.id === t.debtId)?.name ?? "" : ask.pick.what[0] === "interest-in" ? t.toWallet : t.fromWallet));
  if (by.length > 1) lines.push(["By " + (ofDebt ? "debt:" : "account:"), ...by.slice(0, by.length > 6 ? 5 : 6).map(([name, v]) => `- ${name}: ${formatMoney(v)}`), ...(by.length > 6 ? [`- ${by.length - 5} more: ${formatMoney(by.slice(5).reduce((s, [, v]) => s + v, 0))}`] : [])].join("\n"));
  // A machine's fee saved inside the cash: the statement takes it out of "Cash withdrawn", so the two figures are told apart.
  if (ask.pick.what.length === 1 && ask.pick.what[0] === "withdrawals") {
    const inside = rows.flatMap((r) => { const f = feeInside(r.t, cashWallet(lists.reference.wallets)); return f ? [f.fee] : []; });
    const fees = inside.reduce((s, f) => s + f, 0);
    if (fees > 0) lines.push(`${formatMoney(fees)} of it looks like the machine's fee, saved inside ${many(inside.length, "withdrawal")} with no fee of ${inside.length === 1 ? "its" : "their"} own, so the cash itself was ${formatMoney(total - fees)}: the figure on your statement.`);
  }
  const months = group((t) => monthOf(t.date));
  if (months.length > 2) lines.push(`The most was in ${months[0]![0]}, ${formatMoney(months[0]![1])}.`);
  const last = rows.reduce((a, b) => (b.t.date > a.t.date || (b.t.date === a.t.date && b.t.recordNumber > a.t.recordNumber) ? b : a));
  lines.push(`The last was ${formatMoney(last.value)} on ${formatMedium(last.t.date)} (#${String(last.t.recordNumber).padStart(4, "0")}).`);
  // What the lender put on the balance is a cost of borrowing as well, kept apart: said, or the interest reads as all of it.
  if (ask.pick.what.length === 1 && ask.pick.what[0] === "interest-out") {
    const charges = lists.transactions.filter((t) => t.debtEffect === "charge" && t.date >= ask.from && t.date <= ask.to && (ask.pick.debts.length === 0 || ask.pick.debts.includes(t.debtId ?? "")));
    const added = charges.reduce((v, t) => v + t.amount, 0);
    if (added > 0) lines.push(`Apart from that, ${formatMoney(added)} of interest and charges was added to the balance by the lender, over ${many(charges.length, "entry", "entries")}. With it, borrowing has cost ${formatMoney(total + added)}.`);
  }
  return { words: lines.join("\n\n"), total, count: rows.length };
}
