/**
 * What they usually do, asked about themselves: "when do I usually get
 * paid", "do I eat out too much", "do I spend more on weekends", "do I use
 * Wallet B at all".
 *
 * Paying, eating and using are also the words of a decision, so each of
 * these was weighed as a purchase (24 December 2026: "It depends on the
 * price: up to about PHP 83,600.00 works"). A decision is about something to
 * do. These look back, and are answered from the entries: here, or in the
 * words a reader already knows (`habitQuestion`).
 */
import { addDays, dayOfWeek, daysBetween, formatMedium, MONTH_NAMES } from "./dates";
import { formatMoney, type Centavos } from "./money";
import { regularPay } from "./regularPay";
import { costOf } from "./totals";
import type { IsoDate, ReferenceLists, Transaction } from "./types";

const ABOUT_ME = /\b(?:do|did|have|am)\s+(?:i|we)\b/i;
const HABIT = /\b(?:usually|normally|often|always|ever|mostly|typically|(?:the|at)\s+(?:most|least)|too\s+(?:much|many|often)|at\s+all|every\s+(?:day|week|month|year|weekend)|on\s+weekends?|get\s+paid)\b/i;
const TO_DO = /\b(?:should|shall|can|could|may|afford|enough|tonight|today|tomorrow|now|if|buy\s+(?:it|this|that|one))\b|\d/i;

/** Asked about what they do as a rule, never whether to do something. */
export const looksBack = (text: string): boolean => ABOUT_ME.test(text) && HABIT.test(text) && !TO_DO.test(text);

const flat = (said: string): string => said.trim().replace(/[’]/g, "'").replace(/\s+/g, " ").replace(/[?!.\s]+$/, "");
const esc = (w: string): string => w.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
const named = (t: string, names: readonly string[]): string | null =>
  [...names].filter((n) => n.trim().length > 1).sort((a, b) => b.length - a.length).find((n) => new RegExp(String.raw`(?<![a-z0-9])${esc(n)}(?![a-z0-9])`, "i").test(t)) ?? null;

/** The same question in the words its own reader knows, or null. */
export function habitQuestion(said: string, lists: Pick<ReferenceLists, "spendingTypes">): string | null {
  const t = flat(said);
  if (!t || t.length > 90 || /\d/.test(t)) return null;
  if (/^(?:(?:so|and|but|ok(?:ay)?)\s+)*do\s+i\s+(?:still\s+)?have\s+(?:enough|sufficient)(?:\s+(?:money|cash|left))*\s+(?:for|to\s+(?:pay|cover))\s+(?:all\s+)?(?:of\s+)?(?:my|the)\s+(?:monthly\s+)?bills(?:\s+this\s+month)?$/i.test(t)) return "can I pay my bills this month";
  if (/^(?:which|what)\s+bills?\s+(?:do\s+i\s+pay\s+(?:the\s+)?most(?:\s+for)?|costs?\s+(?:me\s+)?(?:the\s+)?most)$/i.test(t)) return "what is my biggest bill";
  if (!looksBack(t)) return null;
  const food = lists.spendingTypes.map((k) => k.name).find((n) => /^(?:food|eating|dining|meals?)\b/i.test(n)) ?? null;
  const kind = named(t, lists.spendingTypes.map((k) => k.name)) ?? (/\b(?:eat(?:ing)?|dine|dining|food|kain)\b/i.test(t) ? food : null);
  if (/\btoo\s+(?:much|many|often)\b/i.test(t)) return /\bfees?\b/i.test(t) ? "how much do I pay in fees every month" : kind ? `am I spending too much on ${kind.toLowerCase()}` : null;
  return kind && /^(?:where|what)\s+do\s+i\s+(?:usually\s+|mostly\s+)?(?:eat|spend|buy)\b/i.test(t) && !/\bweekends?\b/i.test(t) ? `break down my ${kind.toLowerCase()}` : null;
}

export type HabitFact = { readonly kind: "payday" } | { readonly kind: "weekends"; readonly what: boolean } | { readonly kind: "account"; readonly name: string };

export function readHabitFact(said: string, lists: Pick<ReferenceLists, "wallets" | "savings">): HabitFact | null {
  const t = flat(said);
  if (!t || t.length > 90 || /\d/.test(t.replace(/\b\w+\s+\d\b/g, "")) || !/^(?:(?:so|and|but|ok(?:ay)?|hey)\s+)*(?:when|what|which|do|did|am|have|is|how|kailan)\b/i.test(t)) return null;
  if (/^(?:(?:so|and|but|ok(?:ay)?|hey)\s+)*(?:when|what\s+(?:day|date))(?:'s|\s+is|\s+does|\s+do|\s+will|\s+am)?\s+(?:i\s+)?(?:(?:usually|normally|always)\s+)?(?:get\s+paid|(?:my\s+)?(?:next\s+|usual\s+)?(?:pay\s*day|pay|salary|sahod|allowance)(?:\s+(?:usually\s+|normally\s+)?(?:comes?(?:\s+in)?|arrives?|due|next))?)$/i.test(t)) return { kind: "payday" };
  if (/\bweekends?\b/i.test(t) && /\b(?:do|did|am)\s+i\b/i.test(t) && /\b(?:spend\w*|spent|buy|bought|cost|more|less)\b/i.test(t) && !/\b(?:this|last|next)\s+weekend\b/i.test(t)) return { kind: "weekends", what: /^(?:(?:so|and|but|ok(?:ay)?)\s+)*what\b/i.test(t) };
  const account = named(t, [...lists.wallets, ...lists.savings]);
  if (account && /^(?:(?:so|and|but|ok(?:ay)?)\s+)*(?:do|did|have)\s+i\s+(?:(?:still|even|ever|really|actually)\s+)*(?:use|used)\b/i.test(t) && !/\bfor\b/i.test(t)) return { kind: "account", name: account };
  return null;
}

const ordinal = (n: number): string => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
const dayName = (d: IsoDate): string => `${MONTH_NAMES[Number(d.slice(5, 7)) - 1]!} ${Number(d.slice(8))}`;
const record = (t: Transaction): string => `#${String(t.recordNumber).padStart(4, "0")}`;
const list = (names: readonly string[]): string => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]!}`);
const weekend = (d: IsoDate): boolean => dayOfWeek(d) === 0 || dayOfWeek(d) === 6;

function paydayWords(rows: readonly Transaction[], asOf: IsoDate): string {
  const pay = regularPay(rows, asOf);
  if (!pay) {
    const last = rows.filter((t) => t.type === "Revenue" && t.date <= asOf).sort((a, b) => b.date.localeCompare(a.date) || b.recordNumber - a.recordNumber)[0];
    return `No income comes on a regular day yet: nothing came three months in a row, about a month apart.${last ? ` The last that came in was ${formatMoney(last.amount)}, ${last.item || "income"}, on ${formatMedium(last.date)} (${record(last)}).` : ""}`;
  }
  const last = pay.dates[pay.dates.length - 1]!;
  const days = daysBetween(asOf, pay.next);
  const next = pay.late ? ` Its usual day has just passed and it is not in yet.` : ` The next is about ${dayName(pay.next)}${days <= 0 ? ", which is today" : `, in ${days === 1 ? "1 day" : `${days} days`}`}.`;
  return `**${pay.item} usually comes around the ${ordinal(Number(last.slice(8)))}.** It came on ${list(pay.dates.map(dayName))}, ${formatMoney(pay.amount)} the last time.${next}`;
}

/** The last 90 days: a weekend is a habit, not one month's. */
const WINDOW = 90;

function weekendWords(what: boolean, rows: readonly Transaction[], asOf: IsoDate): string {
  const first = rows.reduce<IsoDate | null>((d, t) => (d === null || t.date < d ? t.date : d), null);
  const start = addDays(asOf, -(WINDOW - 1));
  const from = first !== null && first > start ? first : start;
  const span = daysBetween(from, asOf) + 1;
  const own = rows.filter((t) => t.type === "Spending" && t.category === "Spending" && t.date >= from && t.date <= asOf && costOf(t) > 0);
  if (own.length === 0 || span < 14) return "There are too few days of everyday spending yet to tell weekends from weekdays.";
  const days = Array.from({ length: span }, (_, i) => addDays(from, i));
  const off = days.filter(weekend).length;
  const sum = (some: readonly Transaction[]): Centavos => some.reduce((s, t) => s + costOf(t), 0);
  const on = own.filter((t) => weekend(t.date));
  const [each, other] = [Math.round(sum(on) / off), Math.round(sum(own.filter((t) => !weekend(t.date))) / (span - off))];
  const near = Math.abs(each - other) * 10 <= Math.max(each, other);
  const beside = `**${formatMoney(each)} a day on weekends, against ${formatMoney(other)} on weekdays**, over the last ${span} days.`;
  const by = new Map<string, Centavos>();
  for (const t of on) by.set(t.item || "No category", (by.get(t.item || "No category") ?? 0) + costOf(t));
  const top = [...by].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5);
  const biggest = [...on].sort((a, b) => costOf(b) - costOf(a))[0];
  const skew = biggest && costOf(biggest) * 3 > sum(on) ? ` One entry is a large part of it: ${formatMoney(costOf(biggest))} on ${biggest.item} on ${dayName(biggest.date)} (${record(biggest)}).` : "";
  const lead = what
    ? `On weekends it goes mostly to **${list(top.slice(0, 3).map(([k]) => k))}**. ${beside}`
    : `${near ? "About the same:" : each > other ? "Yes:" : "No:"} ${beside}`;
  const table = top.length > 0 ? `\n\n| On weekends | Spent | Share |\n|---|---:|---:|\n${top.map(([k, c]) => `| ${k} | ${formatMoney(c)} | ${Math.round((c * 100) / sum(on))}% |`).join("\n")}` : "";
  return `${lead}${skew} Bills and subscriptions are left out, since their day is not chosen.${table}`;
}

function accountWords(name: string, rows: readonly Transaction[], asOf: IsoDate): string {
  const all = rows.filter((t) => (t.fromWallet === name || t.toWallet === name) && t.date <= asOf).sort((a, b) => a.date.localeCompare(b.date) || a.recordNumber - b.recordNumber);
  const last = all[all.length - 1];
  if (!last) return `No: no entry has moved money in or out of ${name}.`;
  const year = asOf.slice(0, 4);
  const now = all.filter((t) => t.date.startsWith(year));
  const paid = now.filter((t) => t.type === "Spending" && t.fromWallet === name).reduce((s, t) => s + t.total, 0);
  const latest = ` The last was ${record(last)} on ${formatMedium(last.date)}: ${last.item || last.type}, ${formatMoney(last.total)}.`;
  return now.length === 0
    ? `**Not in ${year}.** No entry has moved money in or out of ${name} this year.${latest}`
    : `**Yes: ${now.length === 1 ? "1 entry" : `${now.length} entries`} so far in ${year} moved money in or out of ${name}.**${paid > 0 ? ` ${formatMoney(paid)} was paid from it.` : " Nothing was paid from it: it only holds or passes on money."}${latest}`;
}

/** `rows` are the reports' rows for spending, `transactions` the ledger's own entries. */
export function habitFactWords(fact: HabitFact, input: { readonly rows: readonly Transaction[]; readonly transactions: readonly Transaction[]; readonly asOf: IsoDate }): string {
  if (fact.kind === "payday") return paydayWords(input.transactions, input.asOf);
  if (fact.kind === "weekends") return weekendWords(fact.what, input.rows, input.asOf);
  return accountWords(fact.name, input.transactions, input.asOf);
}
