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
import type { Debt } from "./debt";
import { formatMoney, type Centavos } from "./money";
import { saidAs } from "./nameSaid";
import { billNamed } from "./billsAsk";
import { namesWindow, windowOf } from "./charts";
import { stretchIn } from "./figureAsk";
import { regularPay, type SaidGone } from "./regularPay";
import { costOf } from "./totals";
import type { IsoDate, ReferenceLists, Transaction } from "./types";
import { worthWhyQuestion } from "./worthWhy";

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
export function habitQuestion(said: string, lists: Pick<ReferenceLists, "spendingTypes" | "revenueCategories">): string | null {
  const t = flat(said);
  if (!t || t.length > 90 || /\d/.test(t)) return null;
  // How long ago a last one was: the last one's own answer says the days.
  const since = /^(?:(?:so|and|but|ok(?:ay)?)\s+)*how\s+(?:many\s+days|long)(?:\s+(?:has\s+it\s+been|is\s+it|ago))?\s+(?:since|was)\s+(.{3,60})$/i.exec(t)?.[1];
  const pay = lists.revenueCategories.find((c) => /\b(?:salary|sahod|wages?|pay|sweldo)\b/i.test(c)) ?? lists.revenueCategories.find((c) => /\ballowance\b/i.test(c));
  if (pay && /^(?:when\s+did\s+i\s+last\s+get\s+paid|when\s+was\s+(?:the\s+last\s+time\s+i\s+(?:got|was)\s+paid|my\s+last\s+pay(?:\s*day|\s*check)?)|kailan\s+(?:ako\s+)?huling\s+sumahod)$/i.test(since ? `when did ${since.replace(/^i\s+last\s+(?:got|was)\s+paid$/i, "i last get paid")}` : t)) return `when was my last ${pay.toLowerCase()}`;
  // More or less than before: what is held against what was held then, never what was spent.
  const held = /^(?:do\s+i\s+(?:now\s+)?have\s+(?:more|less)\s+(?:money|cash)|am\s+i\s+(?:doing\s+)?(?:better|worse|richer|poorer)(?:\s+off)?)(?:\s+(?:now|today))?(?:\s+than\s+(?:in\s+|at\s+|on\s+|i\s+(?:did|had|was)\s+)?(.{3,24}))?$/i.exec(t);
  if (held && !/\b(?:budget|limit|people|others|friends?|most|average)\b/i.test(held[1] ?? "")) return worthWhyQuestion(/^am/i.test(t) ? "worth" : "money", null, `since ${held[1] ?? "last month"}`);
  if (since && /^(?:my|the)\s+last\s+/i.test(since)) return `when was ${since}`;
  if (since && /^i\s+last\s+/i.test(since)) return `when did ${since}`;
  if (/^(?:(?:so|and|but|ok(?:ay)?)\s+)*do\s+i\s+(?:still\s+)?have\s+(?:enough|sufficient)(?:\s+(?:money|cash|left))*\s+(?:for|to\s+(?:pay|cover))\s+(?:all\s+)?(?:of\s+)?(?:my|the)\s+(?:monthly\s+)?bills(?:\s+this\s+month)?$/i.test(t)) return "can I pay my bills this month";
  if (/^(?:which|what)\s+bills?\s+(?:do\s+i\s+pay\s+(?:the\s+)?most(?:\s+for)?|costs?\s+(?:me\s+)?(?:the\s+)?most)$/i.test(t)) return "what is my biggest bill";
  if (!looksBack(t)) return null;
  const food = lists.spendingTypes.map((k) => k.name).find((n) => /^(?:food|eating|dining|meals?)\b/i.test(n)) ?? null;
  const kind = named(t, lists.spendingTypes.map((k) => k.name)) ?? (/\b(?:eat(?:ing)?|dine|dining|food|kain)\b/i.test(t) ? food : null);
  if (/\btoo\s+(?:much|many|often)\b/i.test(t)) return /\bfees?\b/i.test(t) ? "how much do I pay in fees every month" : kind ? `am I spending too much on ${kind.toLowerCase()}` : null;
  return kind && /^(?:where|what)\s+do\s+i\s+(?:usually\s+|mostly\s+)?(?:eat|spend|buy)\b/i.test(t) && !/\bweekends?\b/i.test(t) ? `break down my ${kind.toLowerCase()}` : null;
}

export type HabitFact =
  | { readonly kind: "came"; readonly from: IsoDate; readonly to: IsoDate; readonly name: string }
  | { readonly kind: "paidBack" }
  | { readonly kind: "lastFew"; readonly n: number }
  | { readonly kind: "bill"; readonly item: string }
  | { readonly kind: "payday" } | { readonly kind: "weekends"; readonly what: boolean; readonly when?: { readonly from: IsoDate; readonly to: IsoDate; readonly name: string } | undefined; readonly sum?: boolean | undefined; /** Weekends or weekdays: which of the two. */ readonly which?: boolean | undefined } | { readonly kind: "account"; readonly name: string };

/** A day, or a week, in the words of the question. A month has readers of its own. */
function shortSpan(t: string, asOf: IsoDate): { readonly from: IsoDate; readonly to: IsoDate; readonly name: string } | null {
  const monday = addDays(asOf, -((dayOfWeek(asOf) + 6) % 7));
  if (/\bthis\s+week\b/i.test(t)) return { from: monday, to: asOf, name: "this week" };
  if (/\b(?:last|past|previous)\s+week\b/i.test(t)) return { from: addDays(monday, -7), to: addDays(monday, -1), name: "last week" };
  const said = /\btoday\b/i.test(t) ? { from: asOf, to: asOf } : /\byesterday\b/i.test(t) ? { from: addDays(asOf, -1), to: addDays(asOf, -1) } : stretchIn(t, asOf);
  const day = said && said.from === said.to ? said.from : null;
  return day && day <= asOf ? { from: day, to: day, name: day === asOf ? "today" : day === addDays(asOf, -1) ? "yesterday" : `on ${formatMedium(day)}` } : null;
}

const CAME = /^(?:how\s+much|did|what|magkano|was\s+there|has|have)\b.*\b(?:earn(?:ed)?|receiv(?:e|ed)|(?:money|income|cash|pay|anything)\s+(?:i\s+(?:got|get)|(?:has\s+|have\s+)?(?:come?|came)(?:\s+in)?)|i\s+(?:got|get)\s+(?:any\s+)?(?:money|income|paid))\b/i;
const MOVED = String.raw`(?:(?:go|gone|went|going)\s+(?:up|down)|increas\w+|decreas\w+|ris(?:e|en|ing)|drop\w*|higher|lower|bigger|smaller|more\s+expensive|cheaper|more|less|normal|as\s+usual|the\s+same)`;

/** `lists` with the bills, for a bill held to its own past. `asOf` is today. */
export function readHabitFact(said: string, lists: Pick<ReferenceLists, "wallets" | "savings"> & Partial<Pick<ReferenceLists, "bills" | "subscriptions">>, asOf?: IsoDate): HabitFact | null {
  const t = flat(said);
  const few = /^(?:what(?:'s|\s+is|\s+was|\s+were|\s+are)?\s+the\s+(?:total|sum)\s+of|how\s+much\s+(?:were|was|are|is)|(?:total|sum|add\s+up)(?:\s+of)?)\s+(?:my\s+|the\s+)?(?:last|latest|most\s+recent)\s+(\d{1,2})\s+(?:entries|transactions|records)$/i.exec(t);
  if (few && Number(few[1]) > 1) return { kind: "lastFew", n: Number(few[1]) };
  if (/^(?:who(?:\s+has)?|(?:did|has)\s+any(?:one|body))\s+(?:already\s+)?(?:paid|pay)\s+me(?:\s+back)?(?:\s+(?:already|yet|so\s+far|this\s+year))?$/i.test(t)) return { kind: "paidBack" };
  if (asOf && t.length <= 90 && CAME.test(t) && !/\b(?:can|could|will|would|should|if|spend|spent|owe|borrow\w*|from)\b/i.test(t)) {
    const span = shortSpan(t, asOf);
    if (span) return { kind: "came", ...span };
  }
  const bills = [...(lists.bills ?? []), ...(lists.subscriptions ?? [])];
  const bill = /^(?:is|are|was|did|has|have|how\s+much\s+(?:did|has|is|was)|by\s+how\s+much\s+(?:did|has)|does)\s+(?:my|the)\s+/i.test(t) && new RegExp(String.raw`\b${MOVED}\b`, "i").test(t) && !/\b(?:budget|limit|than\s+(?:my|the))\b|\d/i.test(t)
    ? ([...bills].sort((a, b) => b.length - a.length).find((n) => new RegExp(String.raw`(?<![a-z0-9])${saidAs(n)}(?![a-z0-9])`, "i").test(t)) ?? billNamed(t, bills))
    : null;
  if (bill) return { kind: "bill", item: bill };
  if (!t || t.length > 90 || /\d/.test(t.replace(/\b\w+\s+\d\b/g, "")) || !/^(?:(?:so|and|but|ok(?:ay)?|hey)\s+)*(?:when|what|which|do|did|am|have|is|how|kailan)\b/i.test(t)) return null;
  if (/^(?:(?:so|and|but|ok(?:ay)?|hey)\s+)*(?:when|what\s+(?:day|date))(?:'s|\s+is|\s+does|\s+do|\s+will|\s+am)?\s+(?:i\s+)?(?:(?:usually|normally|always)\s+)?(?:get\s+paid|(?:my\s+)?(?:next\s+|usual\s+)?(?:pay\s*day|pay|salary|sahod|allowance)(?:\s+(?:usually\s+|normally\s+)?(?:comes?(?:\s+in)?|arrives?|due|next))?)$/i.test(t)) return { kind: "payday" };
  if (/\bweekends?\b/i.test(t) && /\b(?:do|did|am)\s+i\b/i.test(t) && /\b(?:spend\w*|spent|buy|bought|cost|more|less)\b/i.test(t) && !/\b(?:this|last|next)\s+weekend\b/i.test(t)) {
    // "On weekends in December": those days, and how much it was first. It was answered over the last ninety (1 January 2027).
    const w = asOf && namesWindow(t.replace(/\bweekends?\b/gi, " ")) ? windowOf(t.replace(/\b(?:on|during|over|every|the)\s+weekends?\b|\bweekends?\b/gi, " "), asOf) : null;
    const when = asOf && w && w.from <= asOf ? { from: w.from, to: w.to > asOf ? asOf : w.to, name: w.name } : undefined;
    return { kind: "weekends", what: /^(?:(?:so|and|but|ok(?:ay)?)\s+)*what\b/i.test(t), ...(when ? { when } : {}), ...(/^(?:(?:so|and|but|ok(?:ay)?)\s+)*how\s+much\b/i.test(t) ? { sum: true } : {}), ...(/\bweekdays?\b/i.test(t) && /\bor\b/i.test(t) ? { which: true } : {}) };
  }
  const account = named(t, [...lists.wallets, ...lists.savings]);
  if (account && /^(?:(?:so|and|but|ok(?:ay)?)\s+)*(?:do|did|have)\s+i\s+(?:(?:still|even|ever|really|actually)\s+)*(?:use|used)\b/i.test(t) && !/\bfor\b/i.test(t)) return { kind: "account", name: account };
  return null;
}

const ordinal = (n: number): string => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
const dayName = (d: IsoDate): string => `${MONTH_NAMES[Number(d.slice(5, 7)) - 1]!} ${Number(d.slice(8))}`;
const record = (t: Transaction): string => `#${String(t.recordNumber).padStart(4, "0")}`;
const list = (names: readonly string[]): string => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]!}`);
const weekend = (d: IsoDate): boolean => dayOfWeek(d) === 0 || dayOfWeek(d) === 6;

function paydayWords(rows: readonly Transaction[], asOf: IsoDate, gone: SaidGone | null): string {
  const pay = regularPay(rows, asOf);
  if (!pay) {
    const last = rows.filter((t) => t.type === "Revenue" && t.date <= asOf).sort((a, b) => b.date.localeCompare(a.date) || b.recordNumber - a.recordNumber)[0];
    return `No income comes on a regular day yet: nothing came three months in a row, about a month apart.${last ? ` The last that came in was ${formatMoney(last.amount)}, ${last.item || "income"}, on ${formatMedium(last.date)} (${record(last)}).` : ""}`;
  }
  const last = pay.dates[pay.dates.length - 1]!;
  const days = daysBetween(asOf, pay.next);
  const off = gone && regularPay(rows, asOf, gone)?.item !== pay.item;
  const next = off ? ` You said the ${gone.what} is not coming in ${MONTH_NAMES[gone.month.month - 1]!}, so it is not counted on then.` : pay.late ? ` Its usual day has just passed and it is not in yet.` : ` The next is about ${dayName(pay.next)}${days <= 0 ? ", which is today" : `, in ${days === 1 ? "1 day" : `${days} days`}`}.`;
  return `**${pay.item} usually comes around the ${ordinal(Number(last.slice(8)))}.** It came on ${list(pay.dates.map(dayName))}, ${formatMoney(pay.amount)} the last time.${next}`;
}

/** The last 90 days: a weekend is a habit, not one month's. */
const WINDOW = 90;

function weekendWords(fact: Extract<HabitFact, { kind: "weekends" }>, rows: readonly Transaction[], asOf: IsoDate): string {
  const what = fact.what;
  const first = rows.reduce<IsoDate | null>((d, t) => (d === null || t.date < d ? t.date : d), null);
  const start = fact.when?.from ?? addDays(asOf, -(WINDOW - 1));
  const end = fact.when?.to ?? asOf;
  const from = first !== null && first > start ? first : start;
  const span = daysBetween(from, end) + 1;
  const own = rows.filter((t) => t.type === "Spending" && t.category === "Spending" && t.date >= from && t.date <= end && costOf(t) > 0);
  if (fact.when && own.length === 0) return `No everyday spending is on record for ${fact.when.name}, on a weekend or a weekday.`;
  if (own.length === 0 || span < (fact.when ? 7 : 14)) return "There are too few days of everyday spending yet to tell weekends from weekdays.";
  const days = Array.from({ length: span }, (_, i) => addDays(from, i));
  const off = days.filter(weekend).length;
  const sum = (some: readonly Transaction[]): Centavos => some.reduce((s, t) => s + costOf(t), 0);
  const on = own.filter((t) => weekend(t.date));
  const [each, other] = [Math.round(sum(on) / off), Math.round(sum(own.filter((t) => !weekend(t.date))) / (span - off))];
  const near = Math.abs(each - other) * 10 <= Math.max(each, other);
  const beside = `**${formatMoney(each)} a day on weekends, against ${formatMoney(other)} on weekdays**, ${fact.when ? `in ${fact.when.name}` : `over the last ${span} days`}.`;
  const added = `**${formatMoney(sum(on))} on weekends ${fact.when ? `in ${fact.when.name}` : `over the last ${span} days`}**, over ${off} weekend days: ${formatMoney(each)} a day, against ${formatMoney(other)} on weekdays.`;
  // "On weekends or weekdays": more days are weekdays, so the sum and the rate can point two ways. Both are said.
  const onWeekdays = sum(own) - sum(on);
  const more = sum(on) > onWeekdays ? "weekends" : "weekdays";
  const faster = each > other ? "weekends" : "weekdays";
  const which = `**${more === "weekends" ? "Weekends" : "Weekdays"}: ${formatMoney(Math.max(sum(on), onWeekdays))}, against ${formatMoney(Math.min(sum(on), onWeekdays))} on ${more === "weekends" ? "weekdays" : "weekends"}**, ${fact.when ? `in ${fact.when.name}` : `over the last ${span} days`}. ${near ? `A day comes to about the same: ${formatMoney(each)} on a weekend day and ${formatMoney(other)} on a weekday.` : faster === more ? `A day comes to more then as well: ${formatMoney(Math.max(each, other))}, against ${formatMoney(Math.min(each, other))}.` : `There are ${span - off} weekdays and only ${off} weekend days, though: a ${faster === "weekends" ? "weekend day" : "weekday"} costs more, ${formatMoney(Math.max(each, other))} against ${formatMoney(Math.min(each, other))}.`}`;
  const by = new Map<string, Centavos>();
  for (const t of on) by.set(t.item || "No category", (by.get(t.item || "No category") ?? 0) + costOf(t));
  const top = [...by].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5);
  const biggest = [...on].sort((a, b) => costOf(b) - costOf(a))[0];
  const skew = biggest && costOf(biggest) * 3 > sum(on) ? ` One entry is a large part of it: ${formatMoney(costOf(biggest))} on ${biggest.item} on ${dayName(biggest.date)} (${record(biggest)}).` : "";
  const lead = what
    ? `On weekends it goes mostly to **${list(top.slice(0, 3).map(([k]) => k))}**. ${beside}`
    : fact.which
      ? which
      : fact.sum
      ? added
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

function cameWords(span: { readonly from: IsoDate; readonly to: IsoDate; readonly name: string }, rows: readonly Transaction[], asOf: IsoDate): string {
  const all = rows.filter((t) => t.date <= asOf).sort((a, b) => b.date.localeCompare(a.date) || b.recordNumber - a.recordNumber);
  const income = all.filter((t) => t.type === "Revenue");
  const own = income.filter((t) => t.date >= span.from && t.date <= span.to);
  const other = all.filter((t) => t.date >= span.from && t.date <= span.to && (t.debtEffect === "draw" || t.debtEffect === "collect"));
  const apart = other.length > 0 ? ` Another ${formatMoney(other.reduce((s, t) => s + t.amount, 0))} came in that is not income: borrowed, or paid back to you (${other.slice(0, 4).map(record).join(", ")}).` : "";
  const days = span.from === span.to ? "" : ` (${dayName(span.from)} to ${dayName(span.to)})`;
  if (own.length === 0) {
    const last = income[0];
    return `**No income came in ${span.name}${days}.**${apart}${last ? ` The last was ${formatMoney(last.amount)}, ${last.item || "income"}, on ${formatMedium(last.date)} (${record(last)}).` : ""}`;
  }
  const sum = own.reduce((s, t) => s + t.amount, 0);
  return `**${formatMoney(sum)} came in ${span.name}${days}**, over ${own.length === 1 ? "1 entry" : `${own.length} entries`}: ${own.slice(0, 6).map((t) => `${t.item || "income"} ${formatMoney(t.amount)} on ${dayName(t.date)} (${record(t)})`).join(", ")}${own.length > 6 ? ` and ${own.length - 6} more` : ""}.${apart}`;
}

function paidBackWords(rows: readonly Transaction[], debts: readonly Debt[], asOf: IsoDate): string {
  const year = asOf.slice(0, 4);
  const own = rows.filter((t) => t.debtEffect === "collect" && t.date.startsWith(year) && t.date <= asOf).sort((a, b) => b.date.localeCompare(a.date) || b.recordNumber - a.recordNumber);
  if (own.length === 0) return `Nobody has paid you back so far in ${year}: no entry is on record for it.`;
  const by = new Map<string, Transaction[]>();
  for (const t of own) {
    const name = debts.find((d) => d.id === t.debtId)?.counterparty ?? "Someone";
    by.set(name, [...(by.get(name) ?? []), t]);
  }
  const each = [...by].map(([name, some]) => ({ name, some, sum: some.reduce((s, t) => s + t.amount, 0) })).sort((a, b) => b.sum - a.sum);
  return `**${list(each.map((e) => e.name))} paid you back so far in ${year}, ${formatMoney(own.reduce((s, t) => s + t.amount, 0))} in all.**\n\n| From | Paid back | Last |\n|---|---:|---|\n${each.map((e) => `| ${e.name} | ${formatMoney(e.sum)} | ${formatMoney(e.some[0]!.amount)} on ${dayName(e.some[0]!.date)}, ${record(e.some[0]!)} |`).join("\n")}`;
}

function lastFewWords(n: number, rows: readonly Transaction[], asOf: IsoDate): string {
  const own = rows.filter((t) => t.date <= asOf).sort((a, b) => b.date.localeCompare(a.date) || b.recordNumber - a.recordNumber).slice(0, n);
  if (own.length === 0) return "There are no entries yet.";
  const sum = (type: Transaction["type"]): Centavos => own.filter((t) => t.type === type).reduce((s, t) => s + (type === "Spending" ? costOf(t) : t.amount), 0);
  const parts = [
    sum("Spending") > 0 ? `${formatMoney(sum("Spending"))} spent` : "",
    sum("Revenue") > 0 ? `${formatMoney(sum("Revenue"))} came in` : "",
    sum("Transfer") > 0 ? `${formatMoney(sum("Transfer"))} moved between your own accounts` : "",
    sum("Debt") > 0 ? `${formatMoney(sum("Debt"))} borrowed, lent or paid on debts` : "",
  ].filter(Boolean);
  return `**Your last ${own.length === 1 ? "entry" : `${own.length} entries`}: ${list(parts)}.** ${parts.length > 1 ? "They are kept apart, since they are not one kind of money. " : ""}\n\n| Entry | Date | What | Amount |\n|---|---|---|---:|\n${own.map((t) => `| ${record(t)} | ${dayName(t.date)} | ${t.item || t.type}${t.description.trim() && t.description.trim().toLowerCase() !== t.item.trim().toLowerCase() ? `, ${t.description.trim()}` : ""} | ${formatMoney(t.type === "Spending" ? costOf(t) : t.amount)} |`).join("\n")}`;
}

function billWords(item: string, rows: readonly Transaction[], asOf: IsoDate): string {
  const own = rows.filter((t) => t.type === "Spending" && t.item === item && t.date <= asOf).sort((a, b) => b.date.localeCompare(a.date) || b.recordNumber - a.recordNumber);
  const [last, before] = own;
  if (!last) return `No ${item} payment is on record yet, so there is nothing to hold it to.`;
  if (!before) return `${item} was paid once so far, ${formatMoney(costOf(last))} on ${formatMedium(last.date)} (${record(last)}), so there is nothing to hold it to yet.`;
  const past = own.slice(1, 7).map(costOf).sort((a, b) => a - b);
  const usual = past[Math.floor((past.length - 1) / 2)]!;
  const by = costOf(last) - costOf(before);
  const share = Math.round((Math.abs(by) * 100) / Math.max(1, costOf(before)));
  const lead = by === 0 ? `**${item} did not change: ${formatMoney(costOf(last))} both times**, on ${dayName(before.date)} and ${dayName(last.date)}.` : `**${item} went ${by > 0 ? "up" : "down"} by ${formatMoney(Math.abs(by))}${share > 0 ? `, ${share}%` : ""}:** ${formatMoney(costOf(before))} on ${dayName(before.date)}, ${formatMoney(costOf(last))} on ${dayName(last.date)}.`;
  const held = costOf(last) === usual ? "That is its usual amount" : `Its usual is ${formatMoney(usual)}, so the last one was ${formatMoney(Math.abs(costOf(last) - usual))} ${costOf(last) > usual ? "over" : "under"} it`;
  return `${lead} ${held}, going by the ${past.length === 1 ? "one" : past.length} before it.\n\n| Paid on | ${item} |\n|---|---:|\n${own.slice(0, 7).map((t) => `| ${formatMedium(t.date)}, ${record(t)} | ${formatMoney(costOf(t))} |`).join("\n")}`;
}

/** `rows` are the reports' rows for spending, `transactions` the ledger's own entries. */
export function habitFactWords(fact: HabitFact, input: { readonly rows: readonly Transaction[]; readonly transactions: readonly Transaction[]; readonly asOf: IsoDate; readonly debts?: readonly Debt[]; readonly gone?: SaidGone | null }): string {
  if (fact.kind === "came") return cameWords(fact, input.transactions, input.asOf);
  if (fact.kind === "paidBack") return paidBackWords(input.transactions, input.debts ?? [], input.asOf);
  if (fact.kind === "lastFew") return lastFewWords(fact.n, input.transactions, input.asOf);
  if (fact.kind === "bill") return billWords(fact.item, input.transactions, input.asOf);
  if (fact.kind === "payday") return paydayWords(input.transactions, input.asOf, input.gone ?? null);
  if (fact.kind === "weekends") return weekendWords(fact, input.rows, input.asOf);
  return accountWords(fact.name, input.transactions, input.asOf);
}
