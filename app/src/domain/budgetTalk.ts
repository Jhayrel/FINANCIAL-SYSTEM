/**
 * What is asked about a budget besides its figures: what the month started
 * with, whether and when it was raised, whether raising it moves safe to
 * spend, and the orders that need the budget as it is saved ("undo my last
 * budget change", "the same as this month", "exactly what I have spent").
 *
 * Fifteen such lines were sent as one list on 21 December 2026. Replayed one
 * by one a week later, "undo my last budget change" put up a card for a new
 * budget, "next month the same as this month" copied an unsaved card instead
 * of the budget that is set, and "did I raise my budget this month" read the
 * chart above it aloud.
 */

import { localDay, MONTH_NAMES } from "./dates";
import { formatMoney, type Centavos } from "./money";
import type { BudgetAsk } from "./budgetAsk";
import type { BudgetRevision, Budgets, IsoDate } from "./types";

export type BudgetTalk =
  | { readonly kind: "started"; readonly month: string }
  | { readonly kind: "raised"; readonly month: string }
  | { readonly kind: "safeMoves" }
  | { readonly kind: "most" }
  | { readonly kind: "hadWords" }
  | { readonly kind: "undo" }
  | { readonly kind: "asNow" }
  | { readonly kind: "asSpent" }
  | { readonly kind: "asUsual"; readonly month: string }
  | { readonly kind: "shift"; readonly amount: Centavos; readonly from: "spending" | "billsSubs" };

const BUDGET = /\bbudgets?\b/i;
const MONTH = new RegExp(String.raw`\b(${MONTH_NAMES.join("|")}|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\b(?:\s+(20\d{2}))?`, "i");
const FIGURE = /(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s*(k)?\b/i;

/** The month it names, as "2026-10"; the running one when it names none. One not reached yet is last year's. */
function monthSaid(text: string, asOf: IsoDate, ahead = false): string {
  const [year, now] = [Number(asOf.slice(0, 4)), Number(asOf.slice(5, 7))];
  const back = (n: number): string => {
    const at = year * 12 + now - 1 + n;
    return `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, "0")}`;
  };
  if (/\blast\s+month\b/i.test(text)) return back(-1);
  if (/\bnext\s+month\b/i.test(text)) return back(1);
  const said = MONTH.exec(text.replace(/\bmay\s+(?:i|we|it|be)\b/gi, " "));
  if (!said) return back(0);
  const month = MONTH_NAMES.findIndex((n) => n.toLowerCase().startsWith(said[1]!.toLowerCase().slice(0, 3))) + 1;
  const y = said[2] ? Number(said[2]) : ahead ? (month < now ? year + 1 : year) : month > now ? year - 1 : year;
  return `${y}-${String(month).padStart(2, "0")}`;
}

const amountIn = (text: string): Centavos | null => {
  const m = FIGURE.exec(text);
  if (!m) return null;
  const whole = Number(m[1]!.replace(/,/g, "")) * (m[3] ? 1000 : 1);
  return whole * 100 + (m[2] ? Number(m[2].padEnd(2, "0")) : 0);
};

export function readBudgetTalk(said: string, asOf: IsoDate): BudgetTalk | null {
  const text = said.trim();
  if (!BUDGET.test(text) || text.length > 200 || /\b(?:limit|allocation)s?\b/i.test(text)) return null;
  const figure = amountIn(text);
  const asks = /\?\s*$/.test(text) || /^(?:is|am|was|were|are|do|does|did|if|why|what|when|how|can|will|would|should|have|has)\b/i.test(text);

  if (!asks) {
    if (/^(?:please\s+|pls\s+)?(?:undo|revert|reverse|roll\s*back|take\s+back)\b.*\b(?:budget)\b/i.test(text) && figure === null) return { kind: "undo" };
    if (/^(?:please\s+|pls\s+)?(?:put|set|bring|change)\s+(?:my\s+|the\s+)?budget\s+back\b(?!.*\d)/i.test(text)) return { kind: "undo" };
    const sets = /^(?:please\s+|pls\s+)?(?:set|make|put|change|copy|use|lower|raise|adjust)\b/i.test(text);
    // "Next month", or its own name: "make my November budget the same as this month", in October.
    const ahead = text.replace(new RegExp(`\\b(?:${MONTH_NAMES[Number(asOf.slice(5, 7)) % 12]})\\b(?!\\s+20\\d{2})`, "gi"), "next month");
    if (sets && figure === null && /\bnext\s+month\b/i.test(ahead) && /\b(?:same|copy|equal|like)\b.*\bthis\s+month\b|\bthis\s+month\b.*\b(?:to|for)\s+next\s+month\b/i.test(ahead)) return { kind: "asNow" };
    if (sets && figure === null && /\b(?:(?:what|how\s+much|whatever)\s+(?:i|i've|we)\s*(?:have\s+|had\s+|'ve\s+)?(?:already\s+)?spen[dt]|(?:my\s+)?(?:actual|current)\s+spending(?:\s+so\s+far)?)\b/i.test(text)) return { kind: "asSpent" };
    if (sets && figure === null && /\bto\s+(?:be\s+)?(?:my|a|the)\s+(?:usual|normal|typical|average)\s+(?:month|spending)\b/i.test(text)) return { kind: "asUsual", month: monthSaid(text, asOf, true) };
    // "Lower my bills budget by 200 and add it to spending": moved from one to the other, the total the same.
    const both = /\bspending\b/i.test(text) && /\b(?:bills?|subscriptions?)\b/i.test(text);
    if (figure && both && /\b(?:and|then|,)\s*(?:add|put|move|give)\s+(?:it|that|them|the\s+\w+)\b|^(?:please\s+)?(?:move|shift|transfer)\b/i.test(text)) {
      const bills = text.search(/\b(?:bills?|subscriptions?)\b/i);
      return { kind: "shift", amount: figure, from: bills < text.search(/\bspending\b/i) ? "billsSubs" : "spending" };
    }
    return null;
  }

  if (/\b(?:against|to|with|than)\s+the\s+budget\s+it\s+had\b/i.test(text)) return { kind: "hadWords" };
  if (/\bsafe\s+to\s+spend\b/i.test(text) && /\b(?:rais\w*|increas\w*|higher|bigger|lower\w*|chang\w*|add\w*)\b/i.test(text) && /\b(?:does|do|will|would|is|if|go(?:es)?\s+up|change)\b/i.test(text)) return { kind: "safeMoves" };
  if (figure === null && /\b(?:started|began|original(?:ly)?|first\s+(?:set|budget|had)|at\s+the\s+start|beginning)\b/i.test(text)) return { kind: "started", month: monthSaid(text, asOf) };
  if (figure === null && /\b(?:the\s+)?(?:most|highest|max(?:imum)?|biggest)\b.*\bbudget\b|\bhow\s+(?:high|big|much)\s+can\s+(?:my\s+|the\s+)?budget\s+(?:be|go)\b/i.test(text) && /\b(?:can|could|be|breaking|money|afford)\b/i.test(text) && !/\b(?:spen[dt]|spending\s+on|over)\b/i.test(text)) return { kind: "most" };
  if (/\b(?:did|have|has|when|how\s+(?:many\s+times|often|much)|was|were)\b.*\b(?:rais(?:e|ed|ing)|increas(?:e|ed|ing)|lift(?:ed)?|bump(?:ed)?|lower(?:ed|ing)?|cut)\b/i.test(text) && figure === null) return { kind: "raised", month: monthSaid(text, asOf) };
  return null;
}

const nameOf = (month: string): string => `${MONTH_NAMES[Number(month.slice(5, 7)) - 1] ?? month} ${month.slice(0, 4)}`;

/** Both parts of a month's budget as they are set now. */
function nowOf(budgets: Budgets, month: string): { readonly spending: Centavos; readonly billsSubs: Centavos } {
  const plan = budgets[month.slice(0, 4)];
  const i = Number(month.slice(5, 7)) - 1;
  return { spending: plan?.spending[i] ?? 0, billsSubs: plan?.billsSubs[i] ?? 0 };
}

/** The changes to the two parts of a month's budget, oldest first. */
function trackChanges(budgets: Budgets, month: string): BudgetRevision[] {
  const list = budgets[month.slice(0, 4)]?.revisions?.[String(Number(month.slice(5, 7)))] ?? [];
  return [...list].filter((r) => r.what === "tracks").sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

/** What a month's budget was when the month began: the last set before the 1st, or the first set after it. Null when none ever was. */
export function startedWith(budgets: Budgets, month: string): { readonly spending: Centavos; readonly billsSubs: Centavos; readonly changed: boolean } | null {
  const now = nowOf(budgets, month);
  const list = trackChanges(budgets, month);
  if (list.length === 0) return now.spending + now.billsSubs > 0 ? { ...now, changed: false } : null;
  const inMonth = list.filter((r) => localDay(r.at) >= `${month}-01`);
  const first = inMonth[0];
  if (!first) return { ...now, changed: false };
  // Set for the first time after the 1st: what it was set to is what the month started with.
  const had = (first.wasSpending ?? 0) + (first.wasBillsSubs ?? 0) > 0;
  const spending = had ? (first.wasSpending ?? 0) : (first.spending ?? 0);
  const billsSubs = had ? (first.wasBillsSubs ?? 0) : (first.billsSubs ?? 0);
  return { spending, billsSubs, changed: spending !== now.spending || billsSubs !== now.billsSubs };
}

const dayWords = (at: string): string => {
  const day = localDay(at);
  return `${MONTH_NAMES[Number(day.slice(5, 7)) - 1] ?? ""} ${Number(day.slice(8, 10))}`;
};

/** Is the month within the budget it started with? `spent` is both parts together, as the Budget screen counts them. */
export function startedWords(budgets: Budgets, month: string, spent: Centavos): string {
  const start = startedWith(budgets, month);
  const name = nameOf(month);
  if (!start) return `No budget was ever set for ${name}, so there is nothing to hold it to.`;
  const total = start.spending + start.billsSubs;
  const now = nowOf(budgets, month);
  const against = (budget: Centavos): string => (spent <= budget ? `${formatMoney(budget - spent)} left` : `${formatMoney(spent - budget)} over`);
  const first = `**${spent <= total ? "Yes" : "No"}.** ${name} started with a budget of ${formatMoney(total)} (${formatMoney(start.spending)} spending, ${formatMoney(start.billsSubs)} bills and subscriptions). You have spent ${formatMoney(spent)}, so against that it is ${against(total)}.`;
  if (!start.changed) return `${first}\n\nIt has not been changed since.`;
  const nowTotal = now.spending + now.billsSubs;
  return `${first}\n\nThe budget now is ${formatMoney(nowTotal)}, ${nowTotal >= total ? `${formatMoney(nowTotal - total)} higher` : `${formatMoney(total - nowTotal)} lower`} than it started. Against that one it is ${against(nowTotal)}.`;
}

/** Whether, when and by how much a month's budget was raised, each change on its own line. */
export function raisedWords(budgets: Budgets, month: string): string {
  const name = nameOf(month);
  const moves = trackChanges(budgets, month).flatMap((r) => {
    const was = (r.wasSpending ?? 0) + (r.wasBillsSubs ?? 0);
    const to = (r.spending ?? r.wasSpending ?? 0) + (r.billsSubs ?? r.wasBillsSubs ?? 0);
    return [{ at: r.at, was, to }];
  });
  const set = moves.filter((m) => m.was === 0 && m.to > 0);
  const raised = moves.filter((m) => m.was > 0 && m.to > m.was);
  const lowered = moves.filter((m) => m.was > 0 && m.to < m.was);
  if (moves.length === 0) return `No change to ${name}'s budget is on record.`;
  const times = (n: number): string => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);
  const up = raised.reduce((s, m) => s + m.to - m.was, 0);
  const down = lowered.reduce((s, m) => s + m.was - m.to, 0);
  const head =
    raised.length === 0
      ? `**No.** ${name}'s budget was not raised${lowered.length > 0 ? `. It was lowered ${times(lowered.length)}, by ${formatMoney(down)} in all` : ""}.`
      : `**${name}'s budget was raised ${times(raised.length)}**, by ${formatMoney(up)} in all${lowered.length > 0 ? `, and lowered ${times(lowered.length)}, by ${formatMoney(down)}` : ""}.`;
  const line = (m: { at: string; was: Centavos; to: Centavos }): string =>
    m.was === 0
      ? `- ${dayWords(m.at)}: set to ${formatMoney(m.to)}`
      : m.to === m.was
        ? `- ${dayWords(m.at)}: moved between spending and bills, ${formatMoney(m.to)} the same in all`
        : `- ${dayWords(m.at)}: ${formatMoney(m.was)} to ${formatMoney(m.to)}, ${m.to > m.was ? "up" : "down"} ${formatMoney(Math.abs(m.to - m.was))}`;
  const now = nowOf(budgets, month);
  return [head, moves.map(line).join("\n"), `It stands at ${formatMoney(now.spending + now.billsSubs)}${set.length > 0 && raised.length + lowered.length === 0 ? ", as it was first set" : ""}.`].join("\n\n");
}

/** Raising the budget and safe to spend: two different things. */
export const SAFE_NOT_BUDGET =
  "**No.** Safe to spend is the money you hold, less what is due and set aside. A budget is the plan beside it, so raising it gives the plan more room and puts nothing in your wallets. Money coming in, a bill already paid, or an allocation let go is what raises safe to spend.";

/** "Against the budget it had", in plain words. */
export const HAD_WORDS =
  "It means the budget the month had before it was raised. When a budget is raised after most of it is spent, the month looks fine against the new figure. So the app also says how it did against the one before, and you can see both. It is only a note: a raise is never refused, and one that brings the budget up to a usual month, or that new money covers, is said as an ordinary change.";

/** The order as one the budget card is made from. A string is why there is none. */
export function talkedBudget(
  talk: BudgetTalk,
  budgets: Budgets,
  asOf: IsoDate,
  spent: Centavos,
): { readonly ask: BudgetAsk; readonly note: string } | string | null {
  const here = asOf.slice(0, 7);
  const at = (month: string): { year: number; month: number } => ({ year: Number(month.slice(0, 4)), month: Number(month.slice(5, 7)) });
  const now = nowOf(budgets, here);
  if (talk.kind === "asNow") {
    if (now.spending + now.billsSubs === 0) return `${nameOf(here)} has no budget to copy.`;
    const y = at(here);
    const next = y.month === 12 ? { year: y.year + 1, month: 1 } : { year: y.year, month: y.month + 1 };
    return { ask: { kind: "tracks", ...next, spending: now.spending, billsSubs: now.billsSubs, scope: "month" }, note: `The same as ${nameOf(here)}'s budget as it is set now.` };
  }
  if (talk.kind === "asSpent") return { ask: { kind: "tracks", ...at(here), spending: spent, billsSubs: now.billsSubs, scope: "month" }, note: `${formatMoney(spent)} is what your entries say was spent this month, bills and subscriptions apart. It leaves nothing more to spend.` };
  if (talk.kind === "shift") {
    const has = now[talk.from];
    if (talk.amount > has) return `${talk.from === "billsSubs" ? "Bills and subscriptions have" : "Spending has"} ${formatMoney(has)} set for ${nameOf(here)}, so ${formatMoney(talk.amount)} cannot come out of it.`;
    const sign = talk.from === "billsSubs" ? 1 : -1;
    return { ask: { kind: "tracks", ...at(here), spending: now.spending + sign * talk.amount, billsSubs: now.billsSubs - sign * talk.amount, scope: "month" }, note: `${formatMoney(talk.amount)} moved from ${talk.from === "billsSubs" ? "bills and subscriptions to spending" : "spending to bills and subscriptions"}. The total stays the same.` };
  }
  if (talk.kind === "undo") {
    const all = Object.entries(budgets).flatMap(([y, plan]) =>
      Object.entries(plan.revisions ?? {}).flatMap(([m, list]) => list.map((r) => ({ month: `${y}-${m.padStart(2, "0")}`, r }))),
    );
    const last = all.sort((a, b) => (a.r.at < b.r.at ? 1 : a.r.at > b.r.at ? -1 : 0))[0];
    if (!last) return "No budget or limit has been changed in the app yet, so there is nothing to undo.";
    if (last.r.what === "limit") {
      const name = last.r.name ?? "";
      const was = last.r.wasLimit ?? 0;
      return was > 0
        ? { ask: { kind: "limit", ...at(last.month), name, value: was, scope: "month" }, note: `Puts back the ${name} limit as it was before ${dayWords(last.r.at)}.` }
        : `The last change, on ${dayWords(last.r.at)}, was a new limit on ${name} for ${nameOf(last.month)}. To take it off, say "remove the ${name} limit".`;
    }
    const was = { spending: last.r.wasSpending ?? 0, billsSubs: last.r.wasBillsSubs ?? 0 };
    if (was.spending + was.billsSubs === 0) return `The last change, on ${dayWords(last.r.at)}, was the first budget set for ${nameOf(last.month)}. There is no earlier one to go back to.`;
    return { ask: { kind: "tracks", ...at(last.month), ...was, scope: "month" }, note: `Puts back ${nameOf(last.month)}'s budget as it was before the change on ${dayWords(last.r.at)}.` };
  }
  return null;
}
