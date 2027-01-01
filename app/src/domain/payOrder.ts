/**
 * Two questions about what is due and what there is to pay it with.
 *
 * "Should I pay the credit first or the school fees", "what should I pay first":
 * by the day each falls due, and what waiting costs. "I need 2000 by January
 * 10, how do I get it": what is held, less what falls due by that day, and
 * what could make up the rest.
 *
 * The first was answered about the credit alone; the second with where the
 * month would end (1 January 2027). Every item is one of the parts safe to
 * spend already keeps back (`monthNeeds.ts`), so no figure here is new.
 */
import { comingDayIn } from "./comingDay";
import { daysBetween, formatMedium } from "./dates";
import { figuresIn, type Centavos } from "./money";
import type { MonthNeeds, NeedKey } from "./monthNeeds";
import type { IsoDate } from "./types";

type Money = (c: Centavos) => string;
export interface Due {
  readonly part: NeedKey;
  readonly name: string;
  readonly amount: Centavos;
  readonly due: IsoDate | null;
}

const day = (d: IsoDate): string => formatMedium(d).replace(/, \d{4}$/, "");
const list = (l: readonly string[]): string => (l.length < 2 ? (l[0] ?? "") : `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}`);

/** Everything still to pay, nearest due first. What has no day of its own (an allocation) comes last. */
export function dues(needs: MonthNeeds): Due[] {
  return needs.parts
    .flatMap((p) => p.names.map((n) => ({ part: p.key, name: n.name, amount: n.amount, due: n.due ?? null })))
    .filter((d) => d.part !== "allocations" && d.amount > 0)
    .sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999") || b.amount - a.amount);
}

const FIRST = /\b(?:pay|settle|clear|cover|unahin|bayaran)\b[^?]*\b(?:first|next|before|muna|priorit\w*)\b|\b(?:which|what|ano(?:ng)?)\b[^?]*\b(?:first|priorit\w*|unahin)\b[^?]*\b(?:pay|bills?|debts?|due|bayar\w*)\b|\bpriorit\w*\b[^?]*\b(?:pay\w*|bills?|debts?)\b|\buna(?:hin)?\b[^?]*\bbayar\w*\b/i;
const NOT_FIRST = /\b(?:budget|limit|entry|entries|list|last\s+(?:month|year|week)|paid|did|had|was|were|if|once|when)\b|#\s*\d/i;

export interface PayOrderAsk {
  /** The ones named; empty for all of them. One alone is held to everything else due. */
  readonly named: readonly string[];
}

/** Which of the dues a message names: by any word of its name that no other one shares. */
function namedIn(text: string, all: readonly Due[]): string[] {
  const t = ` ${text.toLowerCase().replace(/[^a-z0-9\u00f1]+/g, " ")} `;
  const words = (n: string): string[] => n.toLowerCase().split(/[^a-z0-9\u00f1]+/).filter((w) => w.length > 3 && !/^(?:payment|monthly|home|bill|bills|loan|money)$/.test(w));
  const at = (n: string): number => {
    const own = words(n).filter((w) => all.every((o) => o.name === n || !words(o.name).includes(w)));
    const hits = own.map((w) => t.search(new RegExp(` ${w}s? `))).filter((i) => i >= 0);
    return hits.length > 0 ? Math.min(...hits) : -1;
  };
  const debts = all.filter((d) => d.part === "debt");
  const found = [...new Set(all.map((d) => d.name))].map((name) => ({ name, at: at(name) }));
  // "The credit", "my loan": the one debt there is.
  const only = debts.length === 1 && !found.some((f) => f.name === debts[0]!.name && f.at >= 0) ? t.search(/ (?:credit|loan|debt|utang) /) : -1;
  return found
    .map((f) => (only >= 0 && f.name === debts[0]!.name ? { ...f, at: only } : f))
    .filter((f) => f.at >= 0)
    .sort((a, b) => a.at - b.at)
    .map((f) => f.name);
}

export function readPayOrder(said: string, needs: MonthNeeds): PayOrderAsk | null {
  const t = said.trim();
  if (t.length > 140 || /\n/.test(t) || !FIRST.test(t) || NOT_FIRST.test(t) || figuresIn(t.replace(/\b20\d{2}\b/g, "")).length > 0) return null;
  const named = namedIn(t, dues(needs));
  return { named };
}

/** What waiting costs, for the two kinds the app knows it of. */
const waits = (d: Due): string => (d.part === "debt" ? "paid late, the lender can add a charge" : d.part === "plans" ? "its day can be moved on the Planner" : "");

export function payOrderWords(ask: PayOrderAsk, needs: MonthNeeds, asOf: IsoDate, money: Money): string {
  const all = dues(needs);
  const one = ask.named.length === 1 ? all.find((d) => d.name === ask.named[0]) : undefined;
  if (one) {
    const sooner = all.filter((d) => d !== one && d.due !== null && (one.due === null || d.due < one.due));
    const owed = sooner.reduce((s, d) => s + d.amount, 0);
    const wallets = Math.max(0, needs.wallets);
    const on = one.due ? `due ${day(one.due)}` : "with no day set";
    if (one.amount > wallets) return `**Not in full now: ${one.name} is ${money(one.amount)}, ${on}, and your wallets hold ${money(wallets)}, ${money(one.amount - wallets)} short.**${sooner.length > 0 ? ` ${list(sooner.map((d) => `${d.name} (${money(d.amount)}, ${day(d.due!)})`))} ${sooner.length === 1 ? "is" : "are"} due before it.` : ""}`;
    if (sooner.length === 0) return `**Yes: ${one.name}, ${money(one.amount)}, is the next one due${one.due ? `, on ${day(one.due)}` : ""}.** Paying it leaves ${money(wallets - one.amount)} in your wallets.`;
    return [
      `**It can go first, but it is not the nearest: ${one.name}, ${money(one.amount)}, is ${on}.** ${list(sooner.map((d) => `${d.name} (${money(d.amount)}, ${day(d.due!)})`))} ${sooner.length === 1 ? "is" : "are"} due before it.`,
      `Paying it now leaves ${money(wallets - one.amount)} in your wallets, ${wallets - one.amount >= owed ? `enough for the ${money(owed)} due before it` : `${money(owed - wallets + one.amount)} short of the ${money(owed)} due before it${wallets >= owed ? ", which they could pay now" : ""}`}.`,
    ].join("\n\n");
  }
  const mine = ask.named.length > 0 ? all.filter((d) => ask.named.includes(d.name)) : all;
  if (mine.length === 0) return `**Nothing is waiting to be paid by ${day(needs.lastsUntil)}.** Your wallets hold ${money(needs.wallets)}.`;
  const [first, ...rest] = mine;
  const when = (d: Due): string => (d.due === null ? "no day set" : d.due < asOf ? `due ${day(d.due)}, ${daysBetween(d.due, asOf)} days ago` : d.due === asOf ? "due today" : `due ${day(d.due)}`);
  let left = Math.max(0, needs.wallets);
  const rows = mine.map((d) => {
    const pays = Math.min(left, d.amount);
    left -= pays;
    return { d, pays };
  });
  const short = mine.reduce((s, d) => s + d.amount, 0) - Math.max(0, needs.wallets);
  const before = ask.named.length > 0 && first!.due ? all.filter((d) => !ask.named.includes(d.name) && d.due !== null && d.due < first!.due!) : [];
  return [
    `**${first!.name} first: ${money(first!.amount)}, ${when(first!)}.**${rest[0] ? ` ${ask.named.length > 0 ? `${list(rest.map((r) => `${r.name} is ${when(r)}`))}.` : `Then ${rest[0].name}, ${when(rest[0])}.`}` : ""} ${waits(first!) ? `${first!.name}: ${waits(first!)}.` : ""}`.trim(),
    ["| In this order | Due | Amount | Your wallets pay |", "| --- | --- | ---: | ---: |", ...rows.map(({ d, pays }) => `| ${d.name} | ${d.due ? day(d.due).replace(/^([A-Z][a-z]{2})[a-z]*/, "$1") : "No day set"} | ${money(d.amount)} | ${pays === d.amount ? "All of it" : pays > 0 ? money(pays) : "None yet"} |`)].join("\n"),
    short > 0
      ? `Your wallets hold ${money(needs.wallets)}, ${money(short)} short of ${ask.named.length > 0 ? (mine.length === 2 ? "both" : "all of these") : "all of it"}.${rest.some((r) => r.part === "plans") ? ` ${list(rest.filter((r) => r.part === "plans").map((r) => r.name))} can wait: ${rest.filter((r) => r.part === "plans").length === 1 ? "its day" : "their days"} can be moved on the Planner.` : ""}`
      : `Your wallets hold ${money(needs.wallets)}, enough for ${mine.length === 1 ? "it" : mine.length === 2 ? "both" : "all of them"}, with ${money(-short)} left.`,
    before.length > 0 ? `${list(before.map((d) => `${d.name} (${money(d.amount)}, ${when(d)})`))} ${before.length === 1 ? "comes" : "come"} before ${ask.named.length === 2 ? "either" : "any of these"}.` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export interface NeedByAsk {
  readonly amount: Centavos;
  readonly by: IsoDate;
}

/** "I need 2000 by january 10, how do I get it". A thing to buy by then is a plan, and says what it is. */
export function readNeedBy(said: string, asOf: IsoDate): NeedByAsk | null {
  const t = said.trim();
  if (t.length > 140 || /\n/.test(t) || !/\b(?:i|we)\s+(?:will\s+|really\s+|still\s+)?need\s+(?:to\s+have\s+|about\s+|around\s+|at\s+least\s+|another\s+|an?\s+(?:extra\s+)?)?(?:\u20b1|php\s*|p)?\d/i.test(t)) return null;
  if (!/\b(?:how|can\s+i|where|paano|saan|possible|enough|will\s+i)\b/i.test(t) || /\b(?:add|plan\s+it|remind|buy|budget|limit|goal)\b/i.test(t)) return null;
  const by = comingDayIn(t, asOf);
  const sums = figuresIn(t.replace(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}\b|\b\d{1,2}(?:st|nd|rd|th)\b|\b\d{1,2}\s+(?:days?|weeks?|jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b/gi, " ")).filter((f) => f > 0);
  return by && by > asOf && sums.length === 1 ? { amount: sums[0]!, by } : null;
}

export interface NeedByFacts {
  readonly needs: MonthNeeds;
  readonly savings: Centavos;
  /** What a usual day of everyday spending takes. */
  readonly usualDay: Centavos;
  /** Money that comes on a regular day before then, or null. */
  readonly pay: { readonly item: string; readonly amount: Centavos; readonly on: IsoDate } | null;
}

export function needByWords(ask: NeedByAsk, f: NeedByFacts, asOf: IsoDate, money: Money): string {
  const due = dues(f.needs).filter((d) => d.due !== null && d.due <= ask.by);
  const owed = due.reduce((s, d) => s + d.amount, 0);
  const wallets = Math.max(0, f.needs.wallets);
  const days = daysBetween(asOf, ask.by);
  const coming = f.pay && f.pay.on <= ask.by ? f.pay.amount : 0;
  const have = wallets - owed + coming;
  const gap = ask.amount - have;
  const head = [
    `| By ${day(ask.by)} | Amount |`,
    "| --- | ---: |",
    `| In your wallets | ${money(wallets)} |`,
    ...(f.pay && coming > 0 ? [`| ${f.pay.item}, usually about ${day(f.pay.on)} | ${money(coming)} |`] : []),
    ...due.map((d) => `| ${d.name}, due ${day(d.due!)} | \u2212${money(d.amount)} |`),
    `| Left for the ${money(ask.amount)} | ${have < 0 ? `\u2212${money(-have)}` : money(have)} |`,
  ].join("\n");
  if (gap <= 0) {
    return [
      `**You have it: after what falls due by ${day(ask.by)}, ${money(have)} is left, ${money(-gap)} more than the ${money(ask.amount)}.**`,
      head,
      f.usualDay > 0 ? `That is before everyday spending, which is usually about ${money(f.usualDay)} a day: keep it under ${money(Math.max(0, Math.floor(-gap / Math.max(1, days))))} a day until then.` : "",
    ].filter(Boolean).join("\n\n");
  }
  const plans = due.filter((d) => d.part === "plans");
  const ways = [
    ...plans.map((p) => `Move ${p.name} to a day after ${day(ask.by)}: ${money(p.amount)}`),
    f.savings > 0 ? `Take it from savings, which hold ${money(f.savings)}: ${f.savings >= gap ? "enough for all of it" : `all of that leaves ${money(gap - f.savings)} still to find`}` : "",
    f.usualDay > 0 ? `Spend nothing on everyday things until then: that only keeps the gap from growing by about ${money(f.usualDay)} a day` : "",
    `New money: ${money(gap)} more coming in by ${day(ask.by)}, about ${money(Math.ceil(gap / Math.max(1, days) / 100) * 100)} a day`,
  ].filter(Boolean);
  const without = ask.amount - wallets - coming;
  return [
    `**You are ${money(gap)} short of it by ${day(ask.by)}**, once what falls due before then is paid.${without <= 0 ? ` Your wallets hold enough only if ${list(due.map((d) => d.name))} ${due.length === 1 ? "waits" : "wait"}.` : ""}`,
    head,
    `What could make it up:\n${ways.map((w) => `- ${w}`).join("\n")}`,
    due.some((d) => d.part === "debt") ? "Paying the debt late to have it can add a charge, so that is the last thing to move." : "",
  ].filter(Boolean).join("\n\n");
}

export interface DailyAsk {
  readonly day: Centavos;
  readonly until: IsoDate;
  /** The ones named; empty for all that falls due by then. */
  readonly named: readonly string[];
}

/** "If I spend 300 a day until january 15 will I still be able to pay the credit". */
export function readDailyAsk(said: string, needs: MonthNeeds, asOf: IsoDate): DailyAsk | null {
  const t = said.trim();
  if (t.length > 160 || /\n|#\s*\d/.test(t) || !/\b(?:if|kung|can\s+i|what\s+if|will|would)\b/i.test(t) || !/\b(?:pay|afford|cover|enough|left|last|short|bayad\w*|kasya|sapat|kaya)\b/i.test(t)) return null;
  const rate = /\b(?:spend(?:ing)?|use|using|eat(?:ing)?|gumastos|gastos)\b[^\d?]{0,20}((?:\u20b1|php\s*)?\d[\d,]*(?:\.\d{1,2})?)\s*(?:pesos?\s+)?(?:a|per|each|every|kada|araw-?araw)\s*(?:day|araw)\b/i.exec(t);
  const day = rate ? figuresIn(rate[1]!)[0] : undefined;
  if (!rate || !day || day <= 0) return null;
  const rest = t.replace(rate[0], " ");
  // Another sum beside it is another question.
  if (figuresIn(rest.replace(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}\b|\b\d{1,2}(?:st|nd|rd|th)\b|\b\d{1,2}\s+(?:days?|weeks?)\b/gi, " ")).length > 0) return null;
  const until = comingDayIn(rest, asOf) ?? needs.lastsUntil;
  return { day, until: until > needs.lastsUntil ? needs.lastsUntil : until, named: namedIn(rest, dues(needs)) };
}

export function dailyWords(ask: DailyAsk, needs: MonthNeeds, asOf: IsoDate, money: Money): string {
  const all = dues(needs).filter((d) => d.due !== null);
  const wallets = Math.max(0, needs.wallets);
  const goal = ask.named.length > 0 ? all.filter((d) => ask.named.includes(d.name)) : all.filter((d) => d.due! <= ask.until);
  const last = goal.reduce((d, g) => (g.due! > d ? g.due! : d), ask.named.length > 0 ? asOf : ask.until);
  const by = ask.named.length > 0 ? last : ask.until;
  // The days spent from today to that day, never past the day they said they would stop.
  const days = daysBetween(asOf, by < ask.until ? by : ask.until) + 1;
  const spend = ask.day * days;
  const due = all.filter((d) => d.due! <= by);
  const owed = due.reduce((s, d) => s + d.amount, 0);
  const left = wallets - owed - spend;
  const most = Math.floor((wallets - owed) / Math.max(1, days));
  const what = ask.named.length > 0 ? `${list(goal.map((g) => `${g.name}, ${money(g.amount)} on ${day(g.due!)}`))}` : `what falls due by ${day(by)}`;
  return [
    left >= 0
      ? `**Yes: at ${money(ask.day)} a day you can still pay ${what}**, with ${money(left)} left on that day.`
      : `**No: at ${money(ask.day)} a day you would be ${money(-left)} short of ${what}.** ${most > 0 ? `The most a day that still pays it is about ${money(Math.floor(most / 100) * 100)}.` : `Even with nothing spent you are ${money(owed - wallets)} short, so it needs money coming in.`}`,
    [
      `| By ${day(by)} | Amount |`,
      "| --- | ---: |",
      `| In your wallets | ${money(wallets)} |`,
      `| ${days} ${days === 1 ? "day" : "days"} at ${money(ask.day)} | \u2212${money(spend)} |`,
      ...due.map((d) => `| ${d.name}, due ${day(d.due!)} | \u2212${money(d.amount)} |`),
      `| Left | ${left < 0 ? `\u2212${money(-left)}` : money(left)} |`,
    ].join("\n"),
    "Money that may come in before then is not counted.",
  ].join("\n\n");
}
