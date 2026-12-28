/**
 * A budget looked at again while its month is running: raise it, keep it or
 * lower it, to what, and why.
 *
 * The owner, 22 December 2026, asked to "run a revised budget this December
 * and explain why raise". They were told a raise was possible because the
 * wallets held more than the plan had left, in the same breath as saying that
 * nearly all of it was for bills still to pay. The chat's own card then
 * offered the usual month's budget, thousands more than there was, and said
 * "the money is there".
 *
 * So a month that is running is answered from the money, by the rule the
 * Budget screen already keeps (`incomeBudget.ts`): the most the spending
 * budget can be is what is spent and what the wallets can still pay. A usual
 * month only says what the days left tend to take. Income still to come is
 * said, never counted.
 */
import { BUDGET_STEP, type BudgetAdvice } from "./budgetAdvice";
import { namesWindow, windowOf } from "./charts";
import { daysInMonth, formatMedium, MONTH_NAMES } from "./dates";
import type { IncomeBudget } from "./incomeBudget";
import { figuresIn, withoutYears, type Centavos } from "./money";
import { costOf } from "./totals";
import type { IsoDate, Transaction } from "./types";

const BUDGET = /\b(?:budgets?|buget|budjet|bugdet|budgt|budet|bujet)\b/i;
const REVISE = /\b(?:revis\w*|re-?work\w*|re-?plan\w*|re-?adjust\w*|adjust\w*|redo|re-?balance|re-?think|raise|raising|increase|increasing|higher|bigger|taasan|dagdagan|lower|lowering|reduce|reducing|cut|cutting|trim|bawasan)\b/i;
const ASKS_FOR_ONE = /\b(?:suggest\w*|recommend\w*|propose|give\s+me|make\s+(?:me\s+)?an?|run|set\s+up|create|realistic|what\s+should)\b/i;
/** Why or when a budget was changed before is its history, and another month is another question. */
const HISTORY = /\b(?:when|how\s+(?:many|often)|history|last\s+time|why\s+(?:did|was|is|were|has|have)|did\s+i)\b/i;
const OTHER = /\b(?:next|coming|following|last|previous)\s+(?:month|year|week)\b|\b(?:limits?|allocations?|savings?\s+goal|statement|pdf|csv|export|chart|graph)\b/i;

/**
 * Whether a message asks for the running month's budget to be looked at
 * again. "Should I raise my budget?", "run a revised budget this December",
 * "suggest a budget for this month" once the month is under way. A figure, a
 * kind ("my food budget") and another month have their own answers.
 */
export function readRunningBudget(text: string, asOf: IsoDate, kinds: readonly string[] = []): { readonly question: boolean } | null {
  const said = text.trim();
  if (!BUDGET.test(said) || said.length > 240 || said.startsWith("//") || HISTORY.test(said) || OTHER.test(said)) return null;
  if (figuresIn(withoutYears(said)).some((f) => f >= 10_000)) return null;
  const when = namesWindow(said) ? windowOf(said, asOf) : null;
  if (when && (when.from.slice(0, 7) !== asOf.slice(0, 7) || when.to.slice(0, 7) !== asOf.slice(0, 7))) return null;
  const lower = said.toLowerCase();
  if (kinds.some((k) => k.trim().length > 2 && new RegExp(`\\b${k.trim().toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(lower))) return null;
  // The first days of a month are for its plan, a usual month's: there is little spent to look at again.
  const underWay = Number(asOf.slice(8)) > 10;
  if (!REVISE.test(said) && !(underWay && when !== null && ASKS_FOR_ONE.test(said))) return null;
  return { question: /\?\s*$/.test(said) || /^\s*(?:should|can|could|may|do|does|is|would|will|dapat\s+ba|pwede\s+ba|kaya\s+ba)\b/i.test(said) };
}

export interface RunningBudget {
  readonly year: number;
  readonly month: number;
  readonly verdict: "raise" | "keep" | "lower" | "set";
  /** The spending budget to go by. */
  readonly spending: Centavos;
  readonly billsSubs: Centavos;
  /** What each is set at now. */
  readonly was: { readonly spending: Centavos; readonly billsSubs: Centavos };
  readonly spent: Centavos;
  readonly wallets: Centavos;
  /** Of the wallets, for bills and debt still to pay. */
  readonly spokenFor: Centavos;
  /** What is left of the wallets for spending. */
  readonly free: Centavos;
  /** Of what is free, already set aside for allocations and plans. */
  readonly setAside: Centavos;
  /** What the days left take at a usual month's pace. */
  readonly rest: Centavos;
  readonly daysLeft: number;
  /** The most the spending budget can be with the money held now. */
  readonly most: Centavos;
  /** A usual month's spending. */
  readonly usual: Centavos;
  /** What a usual month still brings after what has come in. */
  readonly toCome: Centavos;
  /** The kinds past their usual month already, the furthest first. */
  readonly past: readonly { readonly name: string; readonly spent: Centavos; readonly usual: Centavos }[];
  /** Every kind: what it has taken, and its usual share of the days left, as far as the money goes. */
  readonly split: readonly { readonly name: string; readonly spent: Centavos; readonly next: Centavos }[];
}

export function runningBudget(input: {
  readonly ib: IncomeBudget;
  readonly advice: BudgetAdvice;
  readonly transactions: readonly Transaction[];
  readonly wallets: Centavos;
  readonly asOf: IsoDate;
  /** Paid on bills and subscriptions this month, and still to pay on them. */
  readonly bills: { readonly paid: Centavos; readonly toPay: Centavos };
}): RunningBudget {
  const { ib, advice, asOf, bills } = input;
  const inMonth = daysInMonth(ib.year, ib.month);
  const daysLeft = inMonth - Number(asOf.slice(8)) + 1;
  const free = Math.max(0, ib.most - ib.spent);
  const rest = Math.round((advice.spending * daysLeft) / inMonth);
  const up = (c: Centavos): Centavos => Math.ceil(c / BUDGET_STEP) * BUDGET_STEP;
  const need = up(ib.spent + rest);
  const toCome = ib.toCome?.toCome ?? 0;
  const was = { spending: ib.budget, billsSubs: ib.billsBudget };
  const within = Math.min(need, ib.most);
  let verdict: RunningBudget["verdict"] = "keep";
  let spending = ib.budget;
  if (ib.budget <= 0) {
    verdict = "set";
    // Nothing set yet: the usual pace, as far as the money goes with what usually still comes in.
    spending = Math.min(need, Math.max(ib.spent, ib.most + toCome));
  } else if (within >= ib.budget + BUDGET_STEP && free >= BUDGET_STEP) {
    // With nothing free there is nothing to raise it with: raised to what is spent, it only hides the month went over (29 December 2026).
    verdict = "raise";
    spending = within;
  } else if (ib.over > toCome) {
    verdict = "lower";
    spending = ib.most;
  }
  const usualOf = new Map(advice.items.map((l) => [l.name.trim().toLowerCase(), l.amount]));
  const byKind = new Map<string, Centavos>();
  for (const t of input.transactions) {
    // The spending track alone, each kind as the usual month counts it (`budgetAdvice`).
    if (t.date.slice(0, 7) !== asOf.slice(0, 7) || t.date > asOf || t.category === "Bills" || t.category === "Subscriptions" || (t.type !== "Spending" && t.type !== "Transfer")) continue;
    const cost = costOf(t);
    const kind = t.type === "Transfer" ? (t.toWallet.trim() ? "" : "Money Send") : t.item.trim();
    if (cost > 0 && kind) byKind.set(kind, (byKind.get(kind) ?? 0) + cost);
  }
  const past = [...byKind]
    .map(([kind, spent]) => ({ name: kind, spent, usual: usualOf.get(kind.toLowerCase()) ?? 0 }))
    .filter((s) => s.spent - s.usual >= BUDGET_STEP)
    .sort((a, b) => b.spent - b.usual - (a.spent - a.usual));
  // The days left, shared as a usual month shares them, and never more in all than there is.
  const able = Math.min(rest, free);
  const share = (usual: Centavos): Centavos => (rest <= 0 ? 0 : Math.floor((usual * daysLeft * able) / (inMonth * rest) / 100) * 100);
  const spentOn = (kind: string): Centavos => [...byKind].find(([k]) => k.toLowerCase() === kind.toLowerCase())?.[1] ?? 0;
  const split = [
    ...advice.items.map((l) => ({ name: l.name, spent: spentOn(l.name), next: share(l.amount) })),
    ...[...byKind].filter(([k]) => !usualOf.has(k.toLowerCase())).map(([k, v]) => ({ name: k, spent: v, next: 0 })),
  ]
    .filter((x) => x.spent > 0 || x.next > 0)
    .sort((a, b) => b.spent + b.next - (a.spent + a.next));
  const needsBills = bills.paid + bills.toPay;
  return {
    year: ib.year,
    month: ib.month,
    verdict,
    spending,
    billsSubs: Math.max(was.billsSubs, needsBills) || advice.billsSubs,
    was,
    spent: ib.spent,
    wallets: input.wallets,
    spokenFor: Math.max(0, input.wallets - free),
    free,
    setAside: Math.max(0, Math.min(free, free - ib.safe)),
    rest,
    daysLeft,
    most: ib.most,
    usual: advice.spending,
    toCome,
    past,
    split,
  };
}

/** The answer in the device's own words: the verdict, the working, and why. */
export function runningBudgetWords(r: RunningBudget, money: (c: Centavos) => string): string {
  const name = MONTH_NAMES[r.month - 1] ?? "";
  const left = r.was.spending - r.spent;
  const days = `${r.daysLeft} ${r.daysLeft === 1 ? "day" : "days"} left`;
  const short = r.rest > r.free;
  const opening =
    r.verdict === "raise"
      ? `**Raise ${name}'s spending budget to ${money(r.spending)}, up ${money(r.spending - r.was.spending)}.** The money for it is in your wallets${short ? ", and that is as far as it goes" : ""}.`
      : r.verdict === "lower"
        ? `**Do not raise it: lower ${name}'s spending budget to ${money(r.spending)}, down ${money(r.was.spending - r.spending)}.** That is all your money covers.`
        : r.verdict === "set"
          ? `**Set ${name}'s spending budget at ${money(r.spending)}.**`
          : short && r.was.spending - r.spent < r.rest
            ? `**Do not raise it. Keep ${name}'s spending budget at ${money(r.was.spending)}.** ${r.free > 0 ? `Your wallets have only ${money(r.free)} for it until money comes in.` : "Your wallets have nothing more for it until money comes in."}`
            : `**Keep ${name}'s spending budget at ${money(r.was.spending)}.** What is left of it covers the ${days}.`;
  const lines = [
    `- Spent so far: ${money(r.spent)}${r.was.spending > 0 ? (left >= 0 ? `, with ${money(left)} left of the budget` : `, ${money(-left)} over the budget`) : ""}`,
    `- In your wallets: ${money(r.wallets)}${r.spokenFor > 0 ? `, ${money(r.spokenFor)} of it for bills and debt still to pay` : ""}`,
    `- Left for spending: ${money(r.free)}${r.setAside > 0 ? `, ${r.setAside >= r.free ? "all" : money(r.setAside)} of it set aside for allocations and plans` : ""}`,
    `- The ${days}, at a usual month's pace: about ${money(r.rest)}`,
    ...(r.billsSubs > r.was.billsSubs && r.was.billsSubs > 0 ? [`- Bills and subscriptions need ${money(r.billsSubs)}, ${money(r.billsSubs - r.was.billsSubs)} more than their budget`] : []),
  ];
  const why: string[] = [];
  if (r.verdict !== "raise" && r.verdict !== "set" && r.usual > r.was.spending && r.usual - r.spent > r.free) {
    why.push(`A raise changes the budget, not the money. At your usual month's ${money(r.usual)} it would say ${money(r.usual - r.spent)} is left to spend, and ${money(r.free)} is there.`);
  }
  if (r.verdict === "raise" && !short) why.push(`After the days left, about ${money(r.free - r.rest)} stays in your wallets.`);
  if (r.past.length > 0) {
    why.push([`What took ${name} here, past a usual month:`, ...r.past.slice(0, 3).map((p) => `- ${p.name}: ${money(p.spent)}${p.usual > 0 ? `, usually ${money(p.usual)}` : ", not in a usual month"}`)].join("\n"));
  }
  if (r.toCome > 0 && short) {
    why.push(`A usual month still brings about ${money(r.toCome)} after what has come in. It is not counted here. When it is in your wallets, raise the budget by the part that is for spending.`);
  }
  return [opening, lines.join("\n"), ...why].join("\n\n");
}

/** Less than this is too little to share out between kinds. */
const WORTH_SPLITTING: Centavos = 50_000;

/** The same budget kind by kind: "give me the breakdown" after it. */
export function runningSplitWords(r: RunningBudget, money: (c: Centavos) => string): string {
  const name = MONTH_NAMES[r.month - 1] ?? "";
  const able = Math.min(r.rest, r.free);
  const shared = able >= WORTH_SPLITTING;
  const kinds = shared ? r.split : r.split.filter((x) => x.spent > 0);
  const top = kinds.slice(0, 10);
  const more = kinds.slice(10);
  const row = (n: string, spent: Centavos, next: Centavos): string => (shared ? `| ${n} | ${money(spent)} | ${money(next)} |` : `| ${n} | ${money(spent)} |`);
  return [
    `**${name} by kind:** ${money(r.spent)} spent, and ${money(r.free)} left in your wallets for the ${r.daysLeft} ${r.daysLeft === 1 ? "day" : "days"} left.`,
    [
      shared ? "| Kind | Spent | For the days left |" : "| Kind | Spent |",
      shared ? "|---|---:|---:|" : "|---|---:|",
      ...top.map((x) => row(x.name, x.spent, x.next)),
      ...(more.length > 0 ? [row(`${more.length} more`, more.reduce((v, x) => v + x.spent, 0), more.reduce((v, x) => v + x.next, 0))] : []),
    ].join("\n"),
    shared
      ? `The days left are shared the way a usual month shares them${r.free < r.rest ? ", cut to the money there is" : ""}. Fees and debt interest are apart.`
      : `${money(r.free)} is too little to share out. Keep it for what cannot wait.`,
  ].join("\n\n");
}

/** What the model is handed with it. */
export const runningBudgetWorked = (r: RunningBudget, words: string): string =>
  [
    `They asked for ${MONTH_NAMES[r.month - 1]}'s budget to be looked at again while it is running. The app worked it out from the money: what is spent, what the wallets hold after the bills and debt still to pay, and what the days left usually take.`,
    `Open with the verdict exactly as it is: ${r.verdict === "keep" ? "keep it, do not raise it" : r.verdict === "raise" ? "raise it" : r.verdict === "lower" ? "lower it, do not raise it" : "set it"}, and to what. Then explain why in your own words, from the lines below. If they asked why it was raised or should be, and the verdict is not to raise it, say so plainly.`,
    "Every figure is right and is the only one to use. Money for bills and debt is never room for a raise, and money still to come is never counted as held.",
    words,
  ].join("\n");

/**
 * "Why is it that low?", of what is left: the kinds past their usual month
 * first, then the biggest entries, then how the days left look. Nothing past
 * a usual month is said as it is, with the kinds that took the most.
 */
export function budgetWhyWords(r: RunningBudget, transactions: readonly Transaction[], money: (c: Centavos) => string): string {
  const name = MONTH_NAMES[r.month - 1] ?? "";
  const start = `${r.year}-${String(r.month).padStart(2, "0")}-01`;
  const left = r.was.spending - r.spent;
  if (r.spent === 0 && r.was.spending > 0) return `**Nothing is spent in ${name} yet**, so all of the ${money(r.was.spending)} for spending is left.`;
  const lead =
    r.was.spending <= 0
      ? `**No spending budget is set for ${name}**, so nothing is held against one: ${money(r.spent)} is spent.`
      : left < 0
      ? `**${money(-left)} past the ${money(r.was.spending)} for spending**: ${money(r.spent)} is spent in ${name}.`
      : `**${money(r.spent)} of the ${money(r.was.spending)} for spending is used**, so ${money(left)} is left for the ${r.daysLeft} ${r.daysLeft === 1 ? "day" : "days"}.`;
  const kinds = r.split.filter((x) => x.spent > 0).slice(0, 4);
  const took =
    r.past.length > 0
      ? ["Past a usual month already:", ...r.past.slice(0, 4).map((p) => `- ${p.name}: ${money(p.spent)}${p.usual > 0 ? `, usually ${money(p.usual)}` : ", not in a usual month"}`)]
      : ["No kind is past its usual month. What took the most:", ...kinds.map((x) => `- ${x.name}: ${money(x.spent)}`)];
  const biggest = transactions
    .filter((t) => t.type === "Spending" && t.category === "Spending" && t.date >= start && t.date.slice(0, 7) === start.slice(0, 7) && costOf(t) > 0)
    .sort((a, b) => costOf(b) - costOf(a))
    .slice(0, 3);
  const entries = biggest.length > 1 ? ["The biggest entries:", ...biggest.map((t) => `- #${String(t.recordNumber).padStart(4, "0")} ${t.item || t.description}, ${money(costOf(t))} on ${formatMedium(t.date)}`)] : [];
  return [lead, took.join("\n"), entries.join("\n")].filter(Boolean).join("\n\n");
}
