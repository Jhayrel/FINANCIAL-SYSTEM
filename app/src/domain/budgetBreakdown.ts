/**
 * "Show me my budget this month and where all it goes and give me a
 * breakdown of everything": the budget laid out whole.
 *
 * The owner, 24 December 2026, asked that and was told "Do not raise it":
 * "give me" beside "budget" and "this month" had been taken for a new budget
 * to suggest (`runningBudget.ts`). Asked where it goes, the answer is what
 * was set, what is used and left of each half, every kind it went to, what
 * is still set aside, and what a day has left. Nothing in it is advice to
 * change the budget.
 */
import { namesWindow, windowOf } from "./charts";
import { MONTH_NAMES } from "./dates";
import type { Centavos } from "./money";
import type { MonthBrief } from "./monthPlan";
import { figuresIn, withoutYears } from "./money";
import type { IsoDate } from "./types";

const BUDGET = /\b(?:budgets?|buget|budjet|bugdet|budgt|budet|bujet)\b/i;
const LAID_OUT =
  /\b(?:break(?:ing)?\s*-?\s*down|broken\s+down|in\s+(?:full\s+)?details?|detailed|full\s+(?:details?|picture|view)|everything|every\s+(?:part|item|kind))\b|\bwhere\b[^.?!]{0,40}\b(?:go(?:es|ing)?|went|gone|spent|used)\b|\bwhat\s+(?:did|does|is|has)\b[^.?!]{0,24}\bbudget\b[^.?!]{0,16}\b(?:go(?:es|ing)?|gone|spent|used)\b|\b(?:saan)\b[^.?!]{0,30}\b(?:napunta|napupunta|pumunta)\b/i;
/** Told to change it, asked for a new one, or about another part of the app. */
const OTHER =
  /\b(?:set|change|raise|raising|increase|lower|reduce|cut|adjust\w*|revis\w*|move|add|make|create|suggest\w*|recommend\w*|propose|help\s+me|should|plan|forecast|predict\w*|next|coming|following|limits?|pdf|csv|file|export|download|statement|history|compare|versus|vs|why|how\s+(?:do|should|can)\s+i|salary|income|if)\b/i;

/** The month whose budget is asked to be laid out, or null. */
export function readBudgetBreakdown(text: string, asOf: IsoDate, kinds: readonly string[] = []): { readonly year: number; readonly month: number } | null {
  const said = text.trim();
  if (!said || said.startsWith("//") || said.length > 200 || !BUDGET.test(said) || !LAID_OUT.test(said) || OTHER.test(said)) return null;
  if (figuresIn(withoutYears(said)).some((f) => f >= 10_000)) return null;
  const lower = said.toLowerCase();
  if (kinds.some((k) => k.trim().length > 2 && new RegExp(`\\b${k.trim().toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(lower))) return null;
  const w = namesWindow(said) ? windowOf(said, asOf) : null;
  if (w && (w.from.slice(0, 7) !== w.to.slice(0, 7) || w.from > asOf)) return null;
  const at = w ? w.from : asOf;
  return { year: Number(at.slice(0, 4)), month: Number(at.slice(5, 7)) };
}

type Money = (c: Centavos) => string;
const left = (of: Centavos, used: Centavos, money: Money): string => (of === 0 ? "none set" : money(of - used));

/**
 * The budget in words and tables. `drawn` says the kinds are in a chart
 * beside it, so they are not listed a second time.
 */
export function budgetBreakdownWords(brief: MonthBrief, asOf: IsoDate, money: Money, drawn = false): string {
  const name = `${MONTH_NAMES[brief.month - 1]} ${brief.year}`;
  const { combined, spending, billsSubs } = brief.tracks;
  const running = asOf.slice(0, 7) === `${brief.year}-${String(brief.month).padStart(2, "0")}`;
  const set = combined.budget;
  const over = combined.spent - set;
  const days = running ? brief.daysLeft : 0;
  const lead =
    set === 0
      ? `**No budget is set for ${name}.** ${money(combined.spent)} went out${running ? " so far" : ""}.`
      : `**${name}'s budget is ${money(set)}: ${money(combined.spent)} used, ${over > 0 ? `${money(over)} over it` : `${money(-over)} left`}${days > 0 && over <= 0 ? ` for ${days} ${days === 1 ? "day" : "days"}, today included` : ""}.**`;
  const parts = [
    "| Part | Budget | Used | Left |",
    "|---|---:|---:|---:|",
    `| Spending | ${money(spending.budget)} | ${money(spending.spent)} | ${left(spending.budget, spending.spent, money)} |`,
    `| Bills and subscriptions | ${money(billsSubs.budget)} | ${money(billsSubs.spent)} | ${left(billsSubs.budget, billsSubs.spent, money)} |`,
    `| All of it | ${money(set)} | ${money(combined.spent)} | ${left(set, combined.spent, money)} |`,
  ].join("\n");
  const kinds = brief.allKinds.filter((k) => k.amount > 0);
  const share = (c: Centavos): string => {
    const of = combined.spent > 0 ? Math.round((c / combined.spent) * 100) : 0;
    return of === 0 && c > 0 ? "under 1%" : `${of}%`;
  };
  const shown = kinds.length > 20 ? kinds.slice(0, 19) : kinds;
  const rest = kinds.slice(shown.length);
  const table =
    drawn || kinds.length === 0
      ? ""
      : [
          "| Where it went | Amount | Share |",
          "|---|---:|---:|",
          ...shown.map((k) => `| ${k.name.replace(/\|/g, "/")} | ${money(k.amount)} | ${share(k.amount)} |`),
          ...(rest.length > 0 ? [`| ${rest.length} more | ${money(rest.reduce((v, k) => v + k.amount, 0))} | ${share(rest.reduce((v, k) => v + k.amount, 0))} |`] : []),
        ].join("\n");
  const three = kinds.slice(0, 3);
  const top =
    three.length === 3 && kinds.length > 3
      ? `The three largest, ${three.map((k) => `${k.name} ${money(k.amount)}`).join(", ").replace(/, (?=[^,]*₱[^₱]*$)/, " and ")}, are ${share(three.reduce((v, k) => v + k.amount, 0))} of it.`
      : "";
  const aside = (brief.safe?.allocations?.lines ?? []).filter((l) => !l.twinOf && !l.done && l.left > 0);
  const held = running && aside.length > 0 ? `**Set aside and not used yet:** ${aside.map((l) => `${l.name} ${money(l.left)}`).join(", ")}.` : "";
  /*
   * One figure for a day, and what it is of. The budget is the plan and safe
   * to spend is the money, so when the money allows less, that is said, and
   * never as a second pace of the same thing.
   */
  const perDay = days > 0 && spending.budget > spending.spent ? Math.floor((spending.budget - spending.spent) / days) : 0;
  const day =
    !running || set === 0
      ? ""
      : perDay > 0
        ? `**A day from today:** ${money(perDay)} of the spending budget.${brief.safe && brief.safe.perDay < perDay ? ` The money allows less: safe to spend today is ${money(brief.safe.perDay)}, since the wallets hold ${money(brief.safe.wallets)} and what is due comes first.` : ""}`
        : spending.budget > 0
          ? "**A day from today:** nothing is left of the spending budget."
          : "";
  return [lead, parts, table, top, held, day].filter(Boolean).join("\n\n");
}

/** What the model is handed, and how to answer it. */
export const budgetBreakdownWorked = (words: string): string =>
  `They asked to see this month's budget laid out: what is set, where it goes and what is left, worked out by the app. Answer with all of it: the lead, the table of the two halves as given, then where it went with every kind and its figure (the chart beside the answer shows them, so then only what stands out), what is still set aside, and the figure for a day. They did not ask whether to raise or lower it, so do not say so. Do no sums of your own.\n\n${words}`;
