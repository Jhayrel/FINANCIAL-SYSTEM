/**
 * "Show me all bad things that happened this year, all bad financial
 * decisions": what went wrong with the money, each with what it cost.
 *
 * The owner, 24 December 2026, asked exactly that. "Bad" was taken for
 * wants, so a chart of needs and wants stood over words about the budget,
 * and they wrote "the charting is so random". A bad stretch is several
 * things, and the ledger holds a figure for each: months that went past
 * their budget, months that spent more than came in, what borrowing and
 * fees cost, and the largest things that were wants. They are counted here,
 * so the answer names them and the chart is of the first thing it says.
 *
 * Nothing is called a mistake that the entries do not show, and a good
 * stretch is said to be one.
 */
import { budgetForMonth } from "./budget";
import { namesWindow, windowOf } from "./charts";
import { MONTH_NAMES } from "./dates";
import type { Debt } from "./debt";
import type { Centavos } from "./money";
import { costOf, monthTotals, rangeTotals } from "./totals";
import type { Budgets, IsoDate, Transaction } from "./types";

const BAD =
  /\b(?:bad|wrong|worst|poor|terrible|stupid|foolish|careless|dumb|reckless)\s+(?:(?:financial|finance|money|spending|buying|budget(?:ing)?)\s+)?(?:decisions?|choices?|moves?|calls?|mistakes?)\b|\b(?:bad|worst|wrong)\s+(?:(?:financial|money)\s+)?(?:things?|stuff|parts?)\s+(?:that\s+|which\s+)?(?:happen\w*|i\s+(?:did|have\s+done|'?ve\s+done)|about\s+my\s+(?:money|spending|finances?|budget)|(?:in|with)\s+my\s+(?:money|spending|finances?|budget))\b|\b(?:financial|money|spending|budget(?:ing)?)\s+(?:mistakes?|regrets?|blunders?|failures?|red\s+flags?)\b|\bmistakes?\s+(?:did\s+i|have\s+i|i(?:'?ve)?)\s+(?:make|made|do|did|done)\b|\bwhat\s+(?:did|have)\s+i\s+(?:do|done|did)\s+wrong\b|\bwhere\s+did\s+i\s+go\s+wrong\b|\b(?:maling|masamang|pangit\s+na)\s+(?:desisyon|gastos|nangyari)\b|\bpagkakamali\s+ko\b|\b(?:biggest|worst|largest|most)\s+wastes?\s+of\s+(?:my\s+)?(?:money|cash|pera)\b|\b(?:what|where|how\s+much)\b[^?.!]{0,24}\b(?:did|do|have|am|was|is)\s+(?:i\s+)?(?:been\s+)?(?:just\s+)?(?:wast(?:e|ed|ing))\b(?!\s+(?:my|your|the)?\s*time\b)/i;
/**
 * The same worry, said of the spending and not of a decision: "why is my
 * spending always bad", "I spend in a bad way ever since I started". Two of
 * the owner's went to the model with nothing worked out (24 December 2026
 * replay). Only with why, always or since in it: "bad" alone is a word about
 * anything.
 */
const BADLY =
  /\b(?:spen[dt]\w*|money|budget\w*|financ\w+|gastos)\b[^.?!]{0,60}\b(?:in\s+a\s+(?:very\s+|really\s+|so\s+)?(?:bad|poor|terrible)\s+way|(?:is|are|was|has\s+been|its|it'?s)\s+(?:so\s+|really\s+|always\s+|very\s+|this\s+|that\s+)*(?:bad|poor|terrible|a\s+mess|messy|out\s+of\s+control)|(?:so|really|always|this|that)\s+(?:bad|badly|poorly))\b|\b(?:is|are|was|were)\s+my\s+(?:spending|money|budget\w*|finances?|gastos)\s+(?:so\s+|always\s+|really\s+|this\s+|that\s+)*(?:bad|poor|terrible|a\s+mess|messy|out\s+of\s+control)\b/i;
const ALWAYS = /\b(?:why|how\s+come|always|ever\s+since|since|overall|bakit|lagi|palagi|the\s+(?:whole|entire)\s+time)\b/i;
/** From the first entry on: "since I started", "since starting", "ever since", "from the beginning". */
export const SINCE_THE_START =
  /\b(?:ever\s+since\b(?!\s+(?:last|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|20\d\d|\d))|since\s+(?:i\s+|we\s+)?(?:first\s+)?(?:start(?:ed|ing)?|began|beginning)\b|(?:since|from)\s+(?:the\s+)?(?:very\s+)?(?:start|beginning|first\s+(?:entry|day))\b|mula\s+(?:nung?|noong)\s+(?:umpisa|simula))/i;
/** A mistake in the records, or of the app, is another question. */
const RECORDS = /\b(?:entry|entries|records?|ledger|data|duplicates?|typos?|encod\w*|app|system|ai|chat|you|your)\b|#\s*\d/i;

export interface Stretch {
  readonly from: IsoDate;
  readonly to: IsoDate;
  readonly name: string;
}

/** The days asked about, this year with none named; null for any other question. */
export function readMistakesAsk(text: string, asOf: IsoDate): Stretch | null {
  const said = text.trim();
  if (!said || said.startsWith("//") || said.length > 200 || !(BAD.test(said) || (BADLY.test(said) && ALWAYS.test(said))) || RECORDS.test(said.replace(/\b(?:can|could|will|would)\s+(?:you|u)\b/gi, " "))) return null;
  if (SINCE_THE_START.test(said)) return { from: "2000-01-01", to: asOf, name: "since you started" };
  const w = namesWindow(said) ? windowOf(said, asOf) : { from: `${asOf.slice(0, 4)}-01-01`, to: asOf, name: asOf.slice(0, 4) };
  return w.from > asOf ? null : { from: w.from, to: w.to > asOf ? asOf : w.to, name: w.name };
}

export interface BadMonth {
  readonly year: number;
  readonly month: number;
  readonly name: string;
  readonly spent: Centavos;
  readonly budget: Centavos;
  readonly cameIn: Centavos;
}

export interface Mistakes {
  readonly span: Stretch;
  /** Months read, and those of them with a budget set. */
  readonly months: number;
  readonly budgeted: number;
  readonly over: readonly BadMonth[];
  readonly overBy: Centavos;
  readonly short: readonly BadMonth[];
  readonly shortBy: Centavos;
  readonly interest: Centavos;
  readonly fees: Centavos;
  readonly borrowed: { readonly times: number; readonly sum: Centavos };
  readonly wants: { readonly sum: Centavos; readonly of: Centavos; readonly top: { readonly name: string; readonly sum: Centavos } | null; readonly largest: readonly Transaction[] };
}

export function mistakesIn(
  span: Stretch,
  input: { readonly transactions: readonly Transaction[]; readonly budgets: Budgets; readonly debts: readonly Debt[]; readonly wants: readonly string[] },
): Mistakes {
  const rows = input.transactions.filter((t) => t.date >= span.from && t.date <= span.to);
  const first = rows.reduce((v, t) => (t.date < v ? t.date : v), span.to);
  const months: BadMonth[] = [];
  let year = Number(first.slice(0, 4));
  let month = Number(first.slice(5, 7));
  while (year * 12 + month <= Number(span.to.slice(0, 4)) * 12 + Number(span.to.slice(5, 7))) {
    // Whole months, as the Budget screen counts them.
    const t = monthTotals(input.transactions, year, month);
    const plan = budgetForMonth(input.budgets, year, month);
    months.push({ year, month, name: `${MONTH_NAMES[month - 1]} ${year}`, spent: t.total, budget: plan.spending + plan.billsSubs, cameIn: t.revenue });
    month = month === 12 ? 1 : month + 1;
    if (month === 1) year += 1;
  }
  const over = months.filter((m) => m.budget > 0 && m.spent > m.budget);
  const short = months.filter((m) => m.spent > m.cameIn);
  const totals = rangeTotals(input.transactions, span.from, span.to);
  const own = new Set(input.debts.filter((d) => d.kind === "payable" && d.form !== "pass-through").map((d) => d.id));
  const drawn = rows.filter((t) => t.type === "Debt" && t.debtEffect === "draw" && t.debtId !== undefined && own.has(t.debtId));
  const marked = new Set(input.wants.map((n) => n.trim().toLowerCase()));
  const wants = rows.filter((t) => t.type === "Spending" && t.category === "Spending" && costOf(t) > 0 && marked.has(t.item.trim().toLowerCase()));
  const byKind = new Map<string, Centavos>();
  for (const t of wants) byKind.set(t.item.trim(), (byKind.get(t.item.trim()) ?? 0) + costOf(t));
  const top = [...byKind].sort((a, b) => b[1] - a[1])[0];
  return {
    span,
    months: months.length,
    budgeted: months.filter((m) => m.budget > 0).length,
    over,
    overBy: over.reduce((v, m) => v + m.spent - m.budget, 0),
    short,
    shortBy: short.reduce((v, m) => v + m.spent - m.cameIn, 0),
    interest: totals.interest,
    fees: totals.fees,
    borrowed: { times: drawn.length, sum: drawn.reduce((v, t) => v + t.amount, 0) },
    wants: {
      sum: wants.reduce((v, t) => v + costOf(t), 0),
      of: totals.total,
      top: top ? { name: top[0], sum: top[1] } : null,
      largest: [...wants].sort((a, b) => costOf(b) - costOf(a)).slice(0, 3),
    },
  };
}

type Money = (c: Centavos) => string;
const n = (count: number, one: string): string => `${count} ${one}${count === 1 ? "" : "s"}`;
const record = (t: Transaction): string => `#${String(t.recordNumber).padStart(4, "0")}`;

/** The app's own answer: what hurt the most first, each with its figure, then the one thing to change. */
export function mistakesWords(m: Mistakes, money: Money): string {
  const where = m.span.name.replace(/^(?=\d|[A-Z])/, "in ");
  const worst = [...m.over].sort((a, b) => b.spent - b.budget - (a.spent - a.budget));
  const dry = [...m.short].sort((a, b) => b.spent - b.cameIn - (a.spent - a.cameIn))[0];
  const one = m.months === 1;
  const share = m.wants.of > 0 ? Math.round((m.wants.sum / m.wants.of) * 100) : 0;
  const largest = m.wants.largest.map((t) => `${t.description.trim() || t.item.trim()} ${money(costOf(t))} (${record(t)})`).join(", ");
  const lines = [
    one && dry
      ? `**More went out than came in:** ${money(dry.spent)} against ${money(dry.cameIn)}, ${money(dry.spent - dry.cameIn)} more.`
      : m.short.length > 0 && dry
      ? `**More went out than came in:** ${n(m.short.length, "month")}, ${money(m.shortBy)} in all. ${m.short.length > 1 ? `The most was ${money(dry.spent - dry.cameIn)}, in ${dry.name}.` : `It was ${dry.name}.`}`
      : "",
    m.borrowed.times > 0 || m.interest > 0
      ? `**Borrowing:** ${m.borrowed.times > 0 ? `${money(m.borrowed.sum)} borrowed in ${n(m.borrowed.times, "entry").replace(/entrys$/, "entries")}` : "nothing new borrowed"}${m.interest > 0 ? `, and ${money(m.interest)} went to interest and charges` : ", with no interest paid"}.`
      : "",
    m.fees > 0 ? `**Fees:** ${money(m.fees)} on transfers and withdrawals.` : "",
    m.wants.sum > 0 ? `**Wants:** ${money(m.wants.sum)}, ${share}% of what was spent${m.wants.top ? `, the most on ${m.wants.top.name} (${money(m.wants.top.sum)})` : ""}. The largest: ${largest}.` : "",
  ].filter(Boolean);
  const lead =
    one && worst[0]
      ? `**${worst[0].name} went past its budget by ${money(worst[0].spent - worst[0].budget)}: ${money(worst[0].spent)} spent of ${money(worst[0].budget)}.**`
      : m.over.length > 0
      ? `**${m.over.length} of ${n(m.budgeted, "month")} ${where} with a budget went past it, ${money(m.overBy)} over in all.**`
      : m.budgeted > 0
        ? `**No month ${where} went past its budget.**`
        : `**No budget was set ${where}, so nothing can be called over it.**`;
  const table =
    worst.length > 0 && !one
      ? [
          "| Month | Budget | Spent | Over |",
          "|---|---:|---:|---:|",
          ...worst.slice(0, 5).map((b) => `| ${b.name} | ${money(b.budget)} | ${money(b.spent)} | ${money(b.spent - b.budget)} |`),
          ...(worst.length > 5 ? [`| ${worst.length - 5} more | | | ${money(worst.slice(5).reduce((v, b) => v + b.spent - b.budget, 0))} |`] : []),
        ].join("\n")
      : "";
  const costs = [
    { cost: m.interest + m.fees, words: `The part that bought nothing at all is interest and fees: ${money(m.interest + m.fees)}. Moving money less often and not borrowing for wants takes that away first.` },
    {
      cost: m.wants.top ? m.overBy : 0,
      words: m.wants.top
        ? `${m.wants.top.name}, the largest of the wants at ${money(m.wants.top.sum)}. ${m.wants.top.sum >= m.overBy ? "It alone is more than everything that went over budget" : `It alone is ${Math.round((m.wants.top.sum / m.overBy) * 100)}% of what went over budget`}, so a limit on it is the place to start.`
        : "",
    },
  ].filter((c) => c.cost > 0);
  const first = costs.sort((a, b) => b.cost - a.cost)[0]?.words ?? "";
  if (lines.length === 0 && m.over.length === 0) return `${lead} Nothing was borrowed and no fee was paid, so nothing in the entries ${where} stands out as a bad decision.`;
  return [lead, table, lines.length > 0 ? lines.map((l) => `- ${l}`).join("\n") : "", first ? `**What to change first:** ${first}` : ""].filter(Boolean).join("\n\n");
}

/** What the model is handed: the figures, and that they are the whole of it. */
export const mistakesWorked = (words: string): string =>
  `They asked for everything that went wrong with their money in this stretch, worked out by the app from the ledger. Go through all of it in the order below, plainly and without blame: what happened, what it cost, and what in the figures likely led to it. Keep every record number as it is written. End with the one change that would have saved the most. Add no other mistake, and do no sums of your own.\n\n${words}`;

/** The chart that says the same as the first line: each month against its budget. */
export const mistakesChartAsk = (span: Stretch): string => `spending against my budget by month ${span.name === "since you started" ? "all time" : span.name}`;
