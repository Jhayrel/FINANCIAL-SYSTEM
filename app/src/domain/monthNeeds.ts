/**
 * What the month needs, and what the wallets leave once each part is kept
 * back: bills, subscriptions, debt payments, allocations, plans, and what
 * falls due early next month.
 *
 * The owner, 17 December 2026: "I want a real insight like how much money I
 * need to use to cover this month, with my recent or current balance how
 * much can I spend this month also, with allocation, without allocation,
 * with and without planning, with subscriptions". Safe to spend and Bills
 * only were two points on this line with nothing between them. Here every
 * part is its own step, and any of them can be left out to see the figure
 * without it.
 *
 * Built only from `SafeToSpend` and the month's bills, so every figure is
 * one the Dashboard already shows: with every part kept, the last step is
 * safe to spend to the centavo; with bills, subscriptions and debt only, it
 * is Bills only.
 */
import type { Centavos } from "./money";
import { comingDayIn } from "./comingDay";
import { figuresIn } from "./money";
import type { IsoDate } from "./types";
import type { MonthBrief } from "./monthPlan";
import { dayFigures, isOpenBill, onDayWords } from "./monthPlan";

export type NeedKey = "bills" | "subscriptions" | "debt" | "allocations" | "plans" | "ahead";

export const NEED_ORDER: readonly NeedKey[] = ["bills", "subscriptions", "debt", "allocations", "plans", "ahead"];

export interface NeedPart {
  readonly key: NeedKey;
  readonly label: string;
  /** The label inside a sentence: "debt payments", "what falls due by January 15". */
  readonly say: string;
  readonly amount: Centavos;
  /** What it is made of, with each amount: largest first, or due order for plans and early next month. */
  readonly names: readonly { readonly name: string; readonly amount: Centavos; /** The day it falls due; absent when it has none. */ readonly due?: IsoDate | undefined }[];
}

export interface NeedStep extends NeedPart {
  /** Kept back at this step; false when left out. */
  readonly kept: boolean;
  /** The wallets less every kept part to here. Negative when they cannot cover it. */
  readonly left: Centavos;
  /** Safe today at this step, today's spending counted the way the Dashboard counts it. */
  readonly today: Centavos;
  /** A day from tomorrow at this step. */
  readonly after: Centavos;
  /** The days `left` is spread over: the month's, or to `lastsUntil` once early next month is kept. */
  readonly days: number;
}

export interface MonthNeeds {
  readonly wallets: Centavos;
  /** Every part, whatever is left out. */
  readonly parts: readonly NeedPart[];
  /** This month's parts together, early next month apart: what the month needs. */
  readonly monthNeed: Centavos;
  readonly monthDaysLeft: number;
  readonly lastsUntil: IsoDate;
  readonly windowDays: number;
  readonly spentToday: Centavos;
  readonly allocationsCoveredToday: Centavos;
  readonly plansCoveredToday: Centavos;
}

const LABEL: Record<NeedKey, string> = {
  bills: "Bills",
  subscriptions: "Subscriptions",
  debt: "Debt payments",
  allocations: "Allocations",
  plans: "Plans",
  ahead: "Early next month",
};

/** Null for a month that is not this one: there is nothing still to keep back in a past month. */
export function monthNeeds(brief: Pick<MonthBrief, "bills" | "debts" | "safe">): MonthNeeds | null {
  const safe = brief.safe;
  if (!safe) return null;
  const open = brief.bills.bills.filter(isOpenBill).filter((b) => b.amount > 0);
  const named = (rows: readonly { name: string; amount: Centavos; due?: IsoDate | undefined }[]) => [...rows].sort((a, b) => b.amount - a.amount);
  const bills = open.filter((b) => b.category === "Bills").map((b) => ({ name: b.item, amount: b.amount, due: b.dueOn }));
  const subs = open.filter((b) => b.category === "Subscriptions").map((b) => ({ name: b.item, amount: b.amount, due: b.dueOn }));
  const debt = brief.debts.filter((d) => d.kind === "payable" && d.amount > 0).map((d) => ({ name: d.name, amount: d.amount, due: d.dueOn }));
  const allocations = (safe.allocations?.lines ?? []).filter((l) => l.held > 0).map((l) => ({ name: l.name, amount: l.held }));
  const plans = safe.plansDue.filter((p) => p.left > 0).map((p) => ({ name: p.title, amount: p.left, due: p.due }));
  const ahead = safe.ahead.filter((a) => a.amount > 0).map((a) => ({ name: a.name, amount: a.amount, due: a.dueOn }));
  const sum = (rows: readonly { amount: Centavos }[]) => rows.reduce((s, r) => s + r.amount, 0);
  /*
   * The parts are the safe-to-spend holds themselves, so they add up to
   * what it keeps back: bills and subscriptions to `reservedBills`, and the
   * rest one for one.
   */
  const parts: NeedPart[] = [
    { key: "bills", label: LABEL.bills, say: "bills", amount: sum(bills), names: named(bills) },
    { key: "subscriptions", label: LABEL.subscriptions, say: "subscriptions", amount: sum(subs), names: named(subs) },
    { key: "debt", label: LABEL.debt, say: "debt payments", amount: safe.reservedDebt, names: named(debt) },
    { key: "allocations", label: LABEL.allocations, say: "allocations", amount: safe.reservedAllocations ?? 0, names: named(allocations) },
    { key: "plans", label: LABEL.plans, say: "plans", amount: safe.reservedPlans, names: plans },
    { key: "ahead", label: `${LABEL.ahead}, by ${onDayWords(safe.lastsUntil)}`, say: `what falls due by ${onDayWords(safe.lastsUntil)}`, amount: safe.reservedAhead, names: ahead },
  ];
  return {
    wallets: safe.wallets,
    parts,
    monthNeed: parts.filter((p) => p.key !== "ahead").reduce((s, p) => s + p.amount, 0),
    monthDaysLeft: safe.monthDaysLeft,
    lastsUntil: safe.lastsUntil,
    windowDays: safe.daysLeft,
    spentToday: safe.spentToday,
    allocationsCoveredToday: safe.allocations?.coveredToday ?? 0,
    plansCoveredToday: safe.plansCoveredToday ?? 0,
  };
}

/**
 * Every step, each part kept unless left out. What an allocation or a plan
 * paid today was held back for it, so it is today's spending only while
 * that part is not kept, as on the Dashboard's Bills only.
 */
export function needSteps(needs: MonthNeeds, leftOut: ReadonlySet<NeedKey> = new Set()): NeedStep[] {
  const so = new Set<NeedKey>();
  let left = needs.wallets;
  return needs.parts.map((p) => {
    const kept = !leftOut.has(p.key);
    if (kept) {
      left -= p.amount;
      so.add(p.key);
    }
    // Kept so far, at this step: the steps before early next month are the month's days, as Bills only is.
    const spent = needs.spentToday + (so.has("allocations") ? 0 : needs.allocationsCoveredToday) + (so.has("plans") ? 0 : needs.plansCoveredToday);
    const days = so.has("ahead") ? needs.windowDays : needs.monthDaysLeft;
    const day = dayFigures(left, spent, days);
    return { ...p, kept, left, today: day.perDay, after: day.perDayAfter, days };
  });
}

/** What the steps end on: the figure with every part kept that is not left out. */
export function needsEnd(needs: MonthNeeds, leftOut: ReadonlySet<NeedKey> = new Set()): NeedStep | null {
  const steps = needSteps(needs, leftOut);
  return steps[steps.length - 1] ?? null;
}

/** "without allocations", "no plans", "excluding subscriptions": the parts a message leaves out. */
export function leftOutIn(text: string): Set<NeedKey> {
  const out = new Set<NeedKey>();
  const words: Record<NeedKey, RegExp> = {
    bills: /bills?/,
    subscriptions: /subscriptions?|subs/,
    debt: /debts?|loans?|debt\s+payments?/,
    allocations: /allocations?|allocs?/,
    plans: /plans?|planning|planner/,
    ahead: /next\s+month|january|early\s+next\s+month/,
  };
  for (const key of NEED_ORDER) {
    const re = new RegExp(`\\b(?:without|w\\/o|no|not|excluding|except|minus|leave\\s+out|leaving\\s+out|ignore|ignoring|skip|skipping)\\s+(?:the\\s+|my\\s+|any\\s+)?(?:${words[key].source})\\b`, "i");
    if (re.test(text)) out.add(key);
  }
  return out;
}

/** "How much do I need this month", "how much can I spend this month without allocations". */
export function asksMonthNeeds(text: string): boolean {
  // "How much do I need to add so the gas allocation lasts until the 31st" is that allocation's, never the whole month's (28 December 2026).
  if (/\ballo\w*ions?\b[^?.!]*\blasts?\b/i.test(text)) return false;
  return (
    /\bhow\s+much\b[^?.!]*\b(?:need|needed|needs)\b[^?.!]*\b(?:this\s+month|the\s+month|to\s+cover|for\s+the\s+month|until|till)\b/i.test(text) ||
    /\bhow\s+much\b[^?.!]*\bcan\s+i\s+spend\b[^?.!]*\b(?:without|w\/o|with|excluding|no)\s+(?:the\s+|my\s+)?(?:allocations?|plans?|planning|subscriptions?|bills?|debts?)\b/i.test(text) ||
    /\b(?:with|without)\s+(?:the\s+|my\s+)?(?:allocations?|plans?|planning)\b[^?.!]*\b(?:and|or|vs\.?|versus)\s+(?:with|without)\b/i.test(text) ||
    // "I need to know all things, what is paid and what needs to cover" drew a chart (owner, 18 December 2026).
    /\bwhat\b[^?.!]{0,30}\b(?:is|are|was|were|got|been|already)\s+paid\b[^?.!]*\b(?:needs?|left|still|cover)\b/i.test(text) ||
    /\bwhat\s+(?:i\s+)?(?:still\s+)?(?:needs?|have)\s+to\s+(?:be\s+)?(?:cover(?:ed)?|paid|pay)\b/i.test(text)
  );
}

/** The ladder as plain lines, for the chat and the model. */
export function needsWords(needs: MonthNeeds, money: (c: Centavos) => string, leftOut: ReadonlySet<NeedKey> = new Set(), monthName = "this month"): string {
  const steps = needSteps(needs, leftOut);
  const kept = steps.filter((s) => s.kept && s.amount > 0);
  const out = steps.filter((s) => !s.kept && s.amount > 0);
  const end = steps[steps.length - 1];
  const lines: string[] = [];
  const month = steps.filter((s) => s.key !== "ahead" && s.kept && s.amount > 0);
  const need = month.reduce((sum, s) => sum + s.amount, 0);
  const spare = needs.wallets - need;
  const list = month.map((s) => s.say);
  const kinds = list.length <= 1 ? (list[0] ?? "nothing") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
  lines.push(
    need === 0
      ? `**Nothing is still to pay in ${monthName}**${out.length > 0 ? " with those left out" : ""}. Your spending wallets hold ${money(needs.wallets)}.`
      : `**${monthName} still needs ${money(need)}** (${kinds}). Your spending wallets hold ${money(needs.wallets)}, ${
          spare >= 0 ? `so they cover it with ${money(spare)} to spare` : `${money(-spare)} short of it`
        }.`,
  );
  lines.push(
    [`In your wallets: ${money(needs.wallets)}`, ...kept.map((s) => `less ${s.say} ${money(s.amount)}: ${money(s.left)} left, ${money(s.today)} today, ${money(s.after)} a day after over ${s.days} days`)]
      .map((l) => `- ${l}`)
      .join("\n"),
  );
  if (out.length > 0) lines.push(`Left out, as asked: ${out.map((s) => `${s.say} ${money(s.amount)}`).join(", ")}. Spending those uses money they need.`);
  if (end) {
    lines.push(
      end.left < 0
        ? `With those kept back, nothing is safe to spend: they need ${money(-end.left)} more than the wallets hold.`
        : `**With those kept back: ${money(end.today)} today, then ${money(end.after)} a day**, ${money(end.left)} over ${end.days} days.`,
    );
  }
  return lines.join("\n\n");
}

/**
 * "I expect a 5000 allowance on Sunday, where will the 5000 go?": the money
 * coming in, set against what the wallets cannot already cover, part by
 * part in the ladder's order, and what is free after.
 *
 * The model, asked this on 17 December 2026, gave the month's bills and
 * allocations and called the rest spending money, leaving out the
 * ₱X due by January 15. The owner: "wrong you forget some parts".
 * Worked out here, every part counted.
 */
export interface Incoming {
  readonly amount: Centavos;
  /** The day it is expected; today when not said. */
  readonly on: IsoDate;
  /** What it pays, in order: each part's items the wallets could not already cover, partly when it runs out. */
  readonly pays: readonly { readonly part: NeedKey; readonly name: string; readonly amount: Centavos; readonly partly: boolean; readonly rest: boolean; readonly due?: IsoDate | undefined }[];
  /** What falls due before it comes and the wallets cannot cover by then: the part missing of each, in due order. */
  readonly early: readonly { readonly part: NeedKey; readonly name: string; readonly amount: Centavos; readonly due: IsoDate }[];
  /** What the wallets cover already, before it comes. */
  readonly walletsCover: Centavos;
  /** Left of it once everything is paid. 0 when it does not reach. */
  readonly free: Centavos;
  /** What everything still needs after it, when it does not reach. */
  readonly stillShort: Centavos;
  /** From the day it comes to the last day the money has to last, that day included. */
  readonly days: number;
  /** `free` spread over those days. */
  readonly perDay: Centavos;
}

export function whereIncomingGoes(needs: MonthNeeds, amount: Centavos, on: IsoDate): Incoming {
  let wallets = Math.max(0, needs.wallets);
  let money = amount;
  const pays: { part: NeedKey; name: string; amount: Centavos; partly: boolean; rest: boolean; due?: IsoDate | undefined }[] = [];
  const early: { part: NeedKey; name: string; amount: Centavos; due: IsoDate }[] = [];
  let need = 0;
  /*
   * Nearest due first, whatever kind of thing it is. It went kind by kind,
   * every bill before any debt, while the words said "nearest due first": a
   * credit payment due on the 6th came after a subscription due on the 20th
   * (1 January 2027). An allocation has no day of its own: it is for the
   * whole month, so it waits for the month's last day.
   */
  const monthEnd = shiftIso(needs.lastsUntil, needs.monthDaysLeft - needs.windowDays);
  const items = needs.parts
    .flatMap((part) =>
      // The part's own items, or the part whole when it has none named.
      (part.names.length > 0 && part.names.reduce((s, n) => s + n.amount, 0) === part.amount ? part.names : [{ name: part.label, amount: part.amount, due: undefined }]).map((n) => ({ part: part.key, name: n.name, amount: n.amount, due: n.due })),
    )
    .filter((i) => i.amount > 0)
    .map((i, at) => ({ ...i, at, on: i.due ?? (i.part === "ahead" ? needs.lastsUntil : monthEnd) }))
    .sort((a, b) => a.on.localeCompare(b.on) || a.at - b.at);
  for (const item of items) {
    need += item.amount;
    const fromWallets = Math.min(wallets, item.amount);
    wallets -= fromWallets;
    const rest = item.amount - fromWallets;
    if (rest <= 0) continue;
    if (item.due && item.due < on) early.push({ part: item.part, name: item.name, amount: rest, due: item.due });
    const fromIt = Math.min(money, rest);
    if (fromIt > 0) pays.push({ part: item.part, name: item.name, amount: fromIt, partly: fromIt < rest, rest: fromWallets > 0, due: item.due });
    money -= fromIt;
  }
  const last = needs.lastsUntil;
  const days = Math.max(1, Math.round((Date.parse(`${last}T00:00:00Z`) - Date.parse(`${on}T00:00:00Z`)) / 86_400_000) + 1);
  const free = money + wallets;
  const stillShort = Math.max(0, need - Math.max(0, needs.wallets) - amount);
  return { amount, on, pays, early, walletsCover: Math.max(0, needs.wallets) - wallets, free: stillShort > 0 ? 0 : free, stillShort, days, perDay: stillShort > 0 ? 0 : Math.floor(free / days) };
}

/** The money a message expects, and the day: "I expect a 5000 allowance on sunday, where will it go?". */
export function asksWhereIncomingGoes(text: string, asOf: IsoDate): { amount: Centavos; on: IsoDate } | null {
  const coming = /\b(?:expect\w*|will\s+(?:be\s+)?(?:receiv\w*|get(?:ting)?|have)|i'?ll\s+(?:receive|get|have)|getting|gonna\s+get|coming\s+in|comes?\s+in|arriv\w+|incoming|darating)\b/i.test(text) ||
    // "My pay is 5000 on the 10th": said of a day still to come.
    (/\b(?:my|the|ang)\s+(?:next\s+)?(?:pay|salary|sahod|sweldo|allowance|wages?|income|bonus)\b/i.test(text) && comingDayIn(text, asOf) !== null && !/\b(?:was|got|received|came|last|yesterday)\b/i.test(text));
  const asks = /\b(?:where|analys[ie]s|analy[sz]e|breakdown|break\s+down|split|divide|allocate|how\s+(?:should|will|would|do|can)\s+i\s+(?:use|spend|split|divide|budget)|what\s+(?:will|should|would|can)\s+(?:it|i|that|this)|go(?:es)?\s+to|(?:how|what|will|would|does|do|can)\b[^.?!]{0,30}\b(?:help|affect|effect|impact|change)\w*)\b/i.test(text);
  if (!coming || !asks) return null;
  const figures = figuresIn(text.replace(/\b\d{1,2}(?:st|nd|rd|th)\b|\bin\s+\d{1,2}\s+(?:days?|weeks?)\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}\b|\b\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b/gi, " ")).filter((f) => f > 0);
  // "a 5000 allowance ... where the 5000 will go": the same figure said twice is one.
  if (new Set(figures).size !== 1) return null;
  return { amount: figures[0] as Centavos, on: comingDayIn(text, asOf) ?? asOf };
}

function shiftIso(d: IsoDate, n: number): IsoDate {
  return new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

/** What falls due before the money is in: no order of paying makes those on time. */
export function earlyWords(inc: Incoming, money: (c: Centavos) => string, day: (d: IsoDate) => string): string {
  const all = inc.early.reduce((s, e) => s + e.amount, 0);
  const said = inc.early.map((e) => `${e.name} ${money(e.amount)} on ${day(e.due)}`);
  const debt = inc.early.some((e) => e.part === "debt");
  return `**Due before it comes on ${day(inc.on)}, and your wallets cannot cover it by then: ${said.length === 1 ? said[0] : `${said.slice(0, -1).join(", ")} and ${said[said.length - 1]}, ${money(all)} in all`}.** That part is late unless other money comes first.${debt ? " A late debt payment can add a charge, so pay that one the day the money is in, or ask the lender for more days." : ""}`;
}

export function incomingWords(inc: Incoming, money: (c: Centavos) => string, day: (d: IsoDate) => string, lastsUntil: IsoDate): string {
  const lines: string[] = [];
  const paid = inc.pays.reduce((s, p) => s + p.amount, 0);
  lines.push(
    inc.pays.length === 0
      ? `Your wallets already cover everything due by ${day(lastsUntil)}, so none of the ${money(inc.amount)} is needed for it.`
      : `**${money(paid)} of the ${money(inc.amount)} goes to what your wallets cannot cover yet**, in this order:`,
  );
  if (inc.pays.length > 0) lines.push(inc.pays.map((p) => `- ${p.name} ${money(p.amount)}${p.partly ? " (part of it)" : p.rest ? ` (the rest of it; your wallets pay the first part)` : ""}${p.due ? `, due ${day(p.due)}` : ""}`).join("\n"));
  if (inc.early.length > 0) lines.push(earlyWords(inc, money, day));
  lines.push(
    inc.stillShort > 0
      ? `It does not reach: ${money(inc.stillShort)} is still needed for what falls due by ${day(lastsUntil)}, so nothing is free to spend yet.`
      : `**${money(inc.free)} is free to spend once it is in**, the wallets' spare money with it: about ${money(inc.perDay)} a day from ${day(inc.on)} to ${day(lastsUntil)} (${inc.days} days), if nothing else is spent before it comes.`,
  );
  if (inc.walletsCover > 0) lines.push(inc.pays.length === 0 ? `Your wallets pay the ${money(inc.walletsCover)} that falls due.` : `Your wallets' ${money(inc.walletsCover)} already covers the rest, nearest due first.`);
  lines.push("This is kept in mind: when an entry of about that much is saved, the chat says it came and what it changes.");
  return lines.join("\n\n");
}

/** "wrong you forget some parts", "that's not right", "you missed something", "mali": the answer above was wrong. */
export function saysAnswerWasWrong(text: string): boolean {
  const t = text.trim();
  if (t.split(/\s+/).length > 12 || /\d/.test(t)) return false;
  return /^(?:no[,.!]?\s+)?(?:(?:that'?s|that\s+is|it'?s|its|this\s+is)\s+)?(?:wrong|incorrect|not\s+right|not\s+correct|mali)\b|\b(?:you|u)\s+(?:forg[eo]t|missed|left\s+out|skipped|did\s?n'?t\s+(?:count|include))\b|\b(?:forgot|missing|missed|left\s+out)\s+(?:some|a|the|other)?\s*(?:parts?|things?|bills?|figures?|items?|something)\b/i.test(t);
}
