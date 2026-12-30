/**
 * A budget for a whole year: the usual month twelve times, and beside it
 * what a usual month never shows, in the months it came.
 *
 * The owner asked, on 30 December 2026, for a budget for the next year with
 * school fees and the like in it. The answer was January alone, and the
 * school fees were a line saying they had been left out. A usual month is a
 * middle month, so a cost that comes a few times a year is in none of them:
 * over a year it can be the largest there is.
 *
 * So each kind's last twelve months are read whole. What a need took past
 * its usual month is put in the month it came, and what a want took past it
 * is named and left out, for the owner to add back. Nothing is guessed: each
 * figure is what was spent, and says so.
 */
import { budgetAdvice, BUDGET_STEP, type AdviceInput, type BudgetAdvice } from "./budgetAdvice";
import { daysInMonth, MONTH_NAMES } from "./dates";
import type { Centavos } from "./money";
import { incomeOf } from "./totals";
import type { IsoDate } from "./types";

type Money = (c: Centavos) => string;

const YEARLY = /\b(?:next|coming|whole|entire|full|this)\s+year\b|\byear(?:ly|-?long)\b|\bannual(?:ly)?\b|\b20\d{2}\b|\bsusunod\s+na\s+taon\b|\bbuong\s+taon\b/i;
const WANTED = /\b(?:propos\w*|recommend\w*|suggest\w*|make|create|build|give|set|plan|prepare|draft|work\s+out|need|want|gawa\w*|help|estimate\w*|what\s+(?:should|would|could)|how\s+(?:much|should|can|do))\b/i;
/** Looking back, or at one part of it: answered by their own readers. */
const NOT_THIS = /\b(?:last|previous|past)\s+year\b|\b(?:did|was|were|spent|compare\w*|versus|vs|history|so\s+far|left|remaining|chart|graph|export|pdf|download)\b|\bif\b/i;
const A_MONTH = /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|(?:this|next)\s+month)\b|\bmay\b(?!\s+(?:be|i|we|not))/i;

/** The year a whole year's budget is asked for, or null. Only a year with months still ahead. */
export function readYearBudget(text: string, asOf: IsoDate): number | null {
  if (/^\s*\/\//.test(text) || text.length > 320 || !/\bbudget\w*\b/i.test(text) || !YEARLY.test(text) || !WANTED.test(text) || NOT_THIS.test(text) || A_MONTH.test(text)) return null;
  // "Set next year's budget to 200,000" says the figure itself.
  if (/\d/.test(text.replace(/\b20\d{2}\b/g, " "))) return null;
  const now = Number(asOf.slice(0, 4));
  const named = /\b(20\d{2})\b/.exec(text)?.[1];
  const year = named ? Number(named) : /\bnext\s+year\b|\bcoming\s+year\b|\bsusunod\s+na\s+taon\b/i.test(text) || Number(asOf.slice(5, 7)) >= 11 ? now + 1 : now;
  return year >= now && year <= now + 1 && !(year === now && Number(asOf.slice(5, 7)) === 12) ? year : null;
}

export interface YearKind {
  readonly name: string;
  /** What it took in the twelve months read, past its usual month. */
  readonly extra: Centavos;
  /** The months it came in, the largest first, by month number. */
  readonly months: readonly { readonly month: number; readonly amount: Centavos }[];
}

export interface YearMonthBudget {
  readonly month: number;
  readonly name: string;
  readonly usual: Centavos;
  readonly billsSubs: Centavos;
  readonly extra: Centavos;
  readonly planned: Centavos;
  readonly debt: Centavos;
  readonly total: Centavos;
}

export interface YearBudget {
  readonly year: number;
  readonly months: readonly YearMonthBudget[];
  /** The needs that come in some months only, counted. */
  readonly needs: readonly YearKind[];
  /** The wants past a usual month, named and not counted. */
  readonly leftOut: readonly YearKind[];
  /** The ones they said to take out, of those. */
  readonly takenOut: readonly YearKind[];
  /** Put aside every month so the big months are ready. */
  readonly aside: Centavos;
  readonly total: Centavos;
  /** A usual month's income over the months budgeted, and what the last twelve really brought. */
  readonly income: Centavos;
  readonly lastTwelve: Centavos;
  /** One month, held to the income less what is put aside. */
  readonly base: BudgetAdvice;
}

export interface YearChange {
  readonly out: readonly string[];
  readonly back: readonly string[];
}

/**
 * "How about without the school fees", "travel was one time only", "include the
 * trip too", right under a year's budget: which of its kinds goes out or
 * comes back in. `named` finds a kind in their words, their plans' names
 * included. Null when no kind of it is named.
 */
export function readYearChange(text: string, y: YearBudget, was: YearChange, named: (words: string) => string | null): YearChange | null {
  const t = text.trim();
  if (/^\s*\/\//.test(t) || t.split(/\s+/).length > 16 || /\d/.test(t)) return null;
  const out = /\b(?:without|remove|take\s+(?:out|away|off)|leave\s+(?:out|off)|exclud\w*|drop|minus|except|not\s+includ\w*|don'?t\s+(?:count|include)|won'?t\s+(?:come|happen|repeat|need|be)|will\s+not|not\s+(?:going\s+to\s+)?(?:happen|come|repeat)|one[\s-]*time|wala\w*|tanggal\w*|wag|huwag)\b/i.test(t);
  const back = !out && /\b(?:with|includ\w*|add|put\s+back|count|keep|bring\s+back|isama|dagdag\w*)\b/i.test(t);
  if (!out && !back) return null;
  const kinds = [...y.needs, ...y.leftOut].map((k) => k.name);
  const kind = kinds.find((k) => t.toLowerCase().includes(k.toLowerCase())) ?? kinds.find((k) => k.toLowerCase() === (named(t) ?? "").toLowerCase());
  if (!kind) return null;
  const others = (names: readonly string[]): string[] => names.filter((n) => n !== kind);
  return out ? { out: [...others(was.out), kind], back: others(was.back) } : { out: others(was.out), back: [...others(was.back), kind] };
}

/** "Including school and travel", "without the repairs", in the asking itself: the kinds it names, in or out. */
export function yearChangeIn(text: string, kinds: readonly string[]): YearChange {
  const apart = /\b(?:without|except|excluding|not\s+including|minus|but\s+not|leave\s+out|wala\w*)\b([\s\S]*)$/i.exec(text);
  const named = (words: string): string[] => kinds.filter((k) => new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(words));
  const out = apart ? named(apart[1] ?? "") : [];
  return { out, back: named(apart ? text.slice(0, apart.index) : text).filter((k) => !out.includes(k)) };
}

const back = (asOf: IsoDate, n: number): string => {
  const at = Number(asOf.slice(0, 4)) * 12 + Number(asOf.slice(5, 7)) - 1 - n;
  return `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, "0")}`;
};
const SMALL: Centavos = 100_000;

/**
 * `planned` is what the Planner holds for a month of the year, with the kind
 * each is filed under, so school fees already planned is not counted twice.
 */
export function yearBudget(
  year: number,
  input: Omit<AdviceInput, "year" | "month" | "income" | "keep" | "planned" | "readBefore">,
  planned: (month: number) => readonly { readonly name: string; readonly amount: Centavos; readonly item?: string }[],
  /** What they took out of it or put back into it since (`readYearChange`). */
  said: YearChange = { out: [], back: [] },
): YearBudget {
  const { asOf, transactions: rows } = input;
  const now = Number(asOf.slice(0, 4)) * 12 + Number(asOf.slice(5, 7));
  const first = year * 12 + 1 > now ? 1 : now - year * 12 + 1;
  const upNext = now % 12 === 0 ? { year: now / 12, month: 1 } : { year: Math.floor(now / 12), month: (now % 12) + 1 };
  const given = { ...input, year, month: first, readBefore: upNext };
  const plain = budgetAdvice(given);
  const wants = new Set((plain.wants ?? []).map((w) => w.toLowerCase()));
  const marks = new Map((input.spendingTypes ?? []).map((t) => [t.name.trim().toLowerCase(), t.necessity]));
  const wanted = (name: string): boolean => {
    const mark = marks.get(name.toLowerCase());
    return mark ? mark === "discretionary" : wants.has(name.toLowerCase()) || /^(?:unknown|random|unnamed)?$/i.test(name.trim());
  };

  // The last twelve months, the running one counted once most of it has gone.
  const counts = Number(asOf.slice(8, 10)) * 4 >= daysInMonth(Number(asOf.slice(0, 4)), Number(asOf.slice(5, 7))) * 3;
  const read = Array.from({ length: 12 }, (_, i) => back(asOf, i + (counts ? 0 : 1)));
  const perKind = new Map<string, Map<number, Centavos>>();
  let lastTwelve = 0;
  for (const t of rows) {
    if (!read.includes(t.date.slice(0, 7))) continue;
    lastTwelve += incomeOf(t);
    if (t.type !== "Spending" || t.category === "Bills" || t.category === "Subscriptions" || t.category === "Opening" || !t.item.trim()) continue;
    const of = perKind.get(t.item.trim()) ?? new Map<number, Centavos>();
    const m = Number(t.date.slice(5, 7));
    of.set(m, (of.get(m) ?? 0) + t.total);
    perKind.set(t.item.trim(), of);
  }
  const usualOf = new Map(plain.items.map((l) => [l.name.toLowerCase(), l.amount]));
  const all: YearKind[] = [];
  for (const [name, byMonth] of perKind) {
    const usual = usualOf.get(name.toLowerCase()) ?? 0;
    // Only a month well past the usual one is an extra; the rest is the usual month going up and down.
    const months = [...byMonth].map(([month, amount]) => ({ month, amount: amount - usual })).filter((m) => m.amount >= Math.max(SMALL, usual)).sort((a, b) => b.amount - a.amount);
    const extra = months.reduce((s, m) => s + m.amount, 0);
    if (extra > 0) all.push({ name, extra, months });
  }
  all.sort((a, b) => b.extra - a.extra);
  const among = (names: readonly string[], k: YearKind): boolean => names.some((n) => n.toLowerCase() === k.name.toLowerCase());
  const counted = (k: YearKind): boolean => (among(said.out, k) ? false : among(said.back, k) || !wanted(k.name));
  const needs = all.filter(counted);
  const leftOut = all.filter((k) => !counted(k));

  const plansOf = Array.from({ length: 12 }, (_, i) => planned(i + 1));
  const plannedKind = new Map<string, Centavos>();
  for (const p of plansOf.flat()) if (p.item) plannedKind.set(p.item.toLowerCase(), (plannedKind.get(p.item.toLowerCase()) ?? 0) + p.amount);
  const extraIn = (month: number): Centavos =>
    needs.reduce((s, k) => {
      const amount = k.months.find((m) => m.month === month)?.amount ?? 0;
      // Already on the Planner for this year: the plan stands for it, in its own month.
      const share = plannedKind.get(k.name.toLowerCase()) ?? 0;
      return s + (share <= 0 ? amount : Math.max(0, amount - Math.round((share * amount) / Math.max(1, k.extra))));
    }, 0);

  const span = 12 - first + 1;
  const extras = Array.from({ length: span }, (_, i) => extraIn(first + i) + plansOf[first + i - 1]!.reduce((s, p) => s + p.amount, 0));
  const aside = Math.ceil(extras.reduce((s, v) => s + v, 0) / span / BUDGET_STEP) * BUDGET_STEP;
  const base = plain.typicalIncome > 0 ? budgetAdvice({ ...given, income: plain.typicalIncome, keep: aside }) : plain;
  const usual = base.fit && !base.fit.fits ? base.fit.spending : base.spending;
  const months = Array.from({ length: span }, (_, i): YearMonthBudget => {
    const month = first + i;
    const plansHere = plansOf[month - 1]!.reduce((s, p) => s + p.amount, 0);
    const debt = i === 0 ? plain.debtDue : 0;
    const extra = extraIn(month);
    return { month, name: MONTH_NAMES[month - 1] ?? "", usual, billsSubs: base.billsSubs, extra, planned: plansHere, debt, total: usual + base.billsSubs + extra + plansHere + debt };
  });
  return { year, months, needs, leftOut, takenOut: all.filter((k) => among(said.out, k)), aside, total: months.reduce((s, m) => s + m.total, 0), income: plain.typicalIncome * span, lastTwelve, base };
}

const monthsSaid = (k: YearKind, money: Money): string => k.months.slice(0, 5).map((m) => `${(MONTH_NAMES[m.month - 1] ?? "").slice(0, 3)} ${money(m.amount)}`).join(", ") + (k.months.length > 5 ? ` and ${k.months.length - 5} more` : "");

/** The year in words: the call, the months, what comes only in some of them, and what was left out. */
export function yearBudgetWords(y: YearBudget, money: Money, gone: { readonly what: string; readonly month: string } | null = null): string {
  const out: string[] = [];
  const span = y.months.length;
  const per = y.months[0]!;
  const gap = y.income - y.total;
  const extras = y.months.reduce((s, m) => s + m.extra + m.planned + m.debt, 0);
  out.push(
    `**${y.year} comes to ${money(y.total)}: ${money(per.usual + per.billsSubs)} in a usual month, and ${money(extras)} more for what comes only in some months.** A usual month is ${money(per.usual)} of day to day spending and ${money(per.billsSubs)} of bills and subscriptions. ${
      y.income <= 0
        ? "There is no usual income to set against it yet."
        : gap >= 0
          ? `Your usual month's income, ${money(Math.round(y.income / span))}, covers it with ${money(gap)} to spare over ${span === 12 ? "the year" : `the ${span} months`}.`
          : `Your usual month's income, ${money(Math.round(y.income / span))}, falls ${money(-gap)} short of it over ${span === 12 ? "the year" : `the ${span} months`}.`
    }`,
  );
  if (gone) out.push(`You said the ${gone.what} is not coming in ${gone.month}, so that month has less to meet this. Ask "what can I spend in ${gone.month}?" and it is worked out without it.`);
  // The usual month is the same twelve times and is said above, so a row is only what that month has on top of it.
  out.push(
    [
      "| Month | On top of a usual month | Total |",
      "| --- | ---: | ---: |",
      ...y.months.map((m) => `| ${m.name} | ${money(m.extra + m.planned + m.debt)} | ${money(m.total)} |`),
    ].join("\n"),
  );
  const owing = y.months.find((m) => m.debt > 0);
  if (owing) out.push(`${owing.name} has the ${money(owing.debt)} due on your debt in it. Later months count none, because nothing is due in them yet.`);
  if (y.aside > 0) out.push(`**Put ${money(y.aside)} aside every month** and the big months are paid for before they come.`);
  if (y.needs.length > 0) {
    out.push(`What comes only in some months, or ran past a usual month in them, over the last twelve:\n\n${y.needs.slice(0, 6).map((k) => `- **${k.name}**, ${money(k.extra)}: ${monthsSaid(k, money)}`).join("\n")}\n\nTell me which of these will not come again, like a one-time trip, and it comes out.`);
  }
  if (y.takenOut.length > 0) out.push(`Taken out, as you said: ${y.takenOut.map((k) => `${k.name} ${money(k.extra)}`).join(", ")}. Its usual month stays.`);
  const wantsOut = y.leftOut.filter((k) => !y.takenOut.includes(k));
  if (wantsOut.length > 0) out.push(`Left out, because they are wants and may not come again: ${wantsOut.slice(0, 5).map((k) => `${k.name} ${money(k.extra)}`).join(", ")}.`);
  const cuts = y.base.fit && !y.base.fit.fits ? y.base.fit.cuts.filter((c) => c.to < c.from) : [];
  if (cuts.length > 0) out.push(`To stay inside a usual month's income, these come down: ${cuts.slice(0, 5).map((c) => `${c.name} from ${money(c.from)} to ${money(c.to)}`).join(", ")}.`);
  if (y.base.fit && y.base.fit.short > 0) out.push(`Even then a month is ${money(y.base.fit.short)} short, so more has to come in or one of the yearly costs has to go.`);
  out.push("The income is the middle of your last months, not a promise. When you know a real school or trip figure, add it as a plan and its month counts that instead.");
  return out.join("\n\n");
}
