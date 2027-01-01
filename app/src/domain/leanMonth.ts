/**
 * A month ahead worked out without money that is not coming.
 *
 * The owner, 30 December 2026: "Lets run estimated bills and subscription,
 * gas etc. Also I dont expect a salary of 9k on January so I will rely on
 * allowance. And also the left over money here. Lets run some
 * recalculations on the budget." They were given the same budget again, with
 * the salary still in it and an allowance figure nobody had said.
 *
 * So it is worked out here, from what is known: what the wallets will hold
 * when the month starts, what the source they name brings in a usual month,
 * read from the ledger and never guessed, then the debt due, the bills, and
 * what is planned. What is left is the most that month can spend, kind by
 * kind, with the wants giving way before the needs.
 */
import { asksRunway } from "./runwayAsk";
import { adviceMonthIn, asksBudgetAdvice, budgetAdvice, BUDGET_STEP, expectedIncomeIn, median, type AdviceInput, type BudgetAdvice } from "./budgetAdvice";
import { daysInMonth, MONTH_NAMES } from "./dates";
import { readIncomePlan } from "./incomeBudget";
import { itemNamed } from "./lastTimeAsk";
import type { Centavos } from "./money";
import { notComingIn, withoutNotComing, type NotComing } from "./notComing";
import { aheadMonthIn } from "./plannedSpend";
import { regularPay } from "./regularPay";
import { incomeOf } from "./totals";
import type { IsoDate, Transaction } from "./types";

type Money = (c: Centavos) => string;
type YearMonth = { readonly year: number; readonly month: number };

export interface LeanAsk {
  readonly missing: NotComing;
  /** The month to work out. */
  readonly month: YearMonth;
  /** The kind of income they will go by instead, as the ledger names it. */
  readonly rely: string | null;
  /** What they said that will bring, when they said. */
  readonly figure: Centavos | null;
}

const WORKS_OUT =
  /\bbudget\w*\b|\b(?:re-?\s*)?calculat\w*\b|\b(?:re-?\s*)?comput\w*\b|\bestimat\w*\b|\b(?:plan|adjust\w*|re-?\s*work|redo|survive|last|cut|allocate|make\s+it|kasya|kaya|kulang|short)\b|\bhow\s+much\b|\bwhat\s+(?:can|should|do|will|happens?)\b|\bhow\s+(?:can|should|do|will|am)\b|\brely\b|\b(?:magkano|gastusin|gagastusin|gumastos|gastos|gawa\w*|gawan)\b/i;

/**
 * A budget or a sum asked for beside money that is not coming. `standing` is
 * what they said before of a month still ahead, so "redo my budget based on
 * my income" after it goes by it too.
 */
export function readLeanAsk(text: string, asOf: IsoDate, sources: readonly string[], standing: NotComing | null = null, just: LeanAsk | null = null): LeanAsk | null {
  // "How many days can I survive with no income" asks for the days (`runwayAsk.ts`), and not for a budget.
  if (/^\s*\/\//.test(text) || asksRunway(text)) return null;
  // "My allowance will be 5000", "what if it is 8000", right under the answer: the same month with that figure.
  if (just && notComingIn(text, asOf) === null && text.trim().split(/\s+/).length <= 16) {
    const said = text.trim().replace(/^(?:(?:and|but|ok(?:ay)?|so|then|also|paano|pano)[\s,]+)*(?:what\s+)?(?:if|kung|about\s+if)\s+/i, "");
    const source = itemNamed(said, sources);
    const figure = expectedIncomeIn(said) ?? (source || /^(?:it|that|they|i)\b/i.test(said) ? expectedIncomeIn(`my ${(source ?? just.rely ?? "income").toLowerCase()} will be ${/(?:₱|php\s*)?(\d[\d,]*(?:\.\d{1,2})?k?)\b/i.exec(said)?.[1] ?? ""}`) : null);
    const spends = /\b(?:spend|spent|buy|bought|pay|paid|save|saved|limit|allocate|set|cost|costs|budget\s+(?:is|to))\b/i.test(said);
    if (figure !== null && !spends && (source === null || source.toLowerCase() !== just.missing.what)) return { ...just, rely: source ?? just.rely, figure };
  }
  const now = Number(asOf.slice(0, 4)) * 12 + Number(asOf.slice(5, 7));
  const next: YearMonth = now % 12 === 0 ? { year: now / 12, month: 1 } : { year: Math.floor(now / 12), month: (now % 12) + 1 };
  // "What if I don't get my salary in January?": worked out the same way, and never kept as something they said.
  const supposed = /^\s*(?:(?:so|and|but|ok(?:ay)?)[\s,]+)*(?:what\s+(?:happens\s+)?if|paano\s+kung|pa?no\s+kung|kung|if|suppose)\b[\s,]*/i.exec(text)?.[0] ?? "";
  const here = notComingIn(text.slice(supposed.length), asOf);
  const rest = withoutNotComing(text);
  let missing = here;
  if (!missing) {
    if (!standing || expectedIncomeIn(rest) !== null) return null;
    const plan = readIncomePlan(text);
    // "A budget for March" is March's, whatever is not coming in January.
    const named = aheadMonthIn(text, asOf) ?? adviceMonthIn(text, asOf);
    const of = standing.month ?? next;
    if (named && (named.year !== of.year || named.month !== of.month)) return null;
    const canSpend = named !== null && /\b(?:what|how\s+much|magkano)\b[^.?!]{0,30}\b(?:can|could|should|may|pwede\w*)\b[^.?!]{0,12}\b(?:spend|use|gastos\w*|gumastos)\b/i.test(text);
    if (!canSpend && !(plan && plan.income === null) && !(asksBudgetAdvice(text) && !/\b(?:this\s+month|next\s+year|year(?:ly)?|annual)\b/i.test(text))) return null;
    missing = standing;
  } else if (!supposed && !WORKS_OUT.test(rest)) return null;
  const month = missing.month ?? next;
  // The month running is worked from the wallets as they stand (`runningBudget.ts`).
  if (month.year * 12 + month.month <= now) return null;
  const rely = itemNamed(rest, sources);
  return { missing, month, rely: rely && rely.toLowerCase() !== missing.what ? rely : null, figure: expectedIncomeIn(rest) };
}

export interface Relied {
  /** "Allowance", or null for everything else that comes in. */
  readonly item: string | null;
  /** What it brings in the middle month of those read, or what they said. */
  readonly usual: Centavos;
  readonly said: boolean;
  readonly low: Centavos;
  readonly high: Centavos;
  /** In how many of the months read it came at all. */
  readonly came: number;
  readonly of: number;
}

export interface LeanMonth {
  readonly month: YearMonth;
  readonly name: string;
  readonly missing: NotComing;
  /** The source that is not coming, as the ledger names it. */
  readonly source: string | null;
  readonly carry: Centavos;
  readonly rely: Relied;
  /** What the month has in all: carried over, and what still comes in. */
  readonly has: Centavos;
  readonly debtDue: Centavos;
  readonly billsSubs: Centavos;
  readonly planned: readonly { readonly name: string; readonly amount: Centavos }[];
  /** The usual day to day month, before anything gives way. */
  readonly usualSpending: Centavos;
  /** The most the day to day spending can be. Never below zero. */
  readonly spending: Centavos;
  /** What the month needs past what it has, when even no spending at all is too much. */
  readonly short: Centavos;
  readonly kinds: readonly { readonly name: string; readonly usual: Centavos; readonly to: Centavos }[];
  /** The advice as a card reads it. */
  readonly advice: BudgetAdvice;
}

const back = (asOf: IsoDate, n: number): string => {
  const at = Number(asOf.slice(0, 4)) * 12 + Number(asOf.slice(5, 7)) - 1 - n;
  return `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, "0")}`;
};
const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** What a source brings in a month, over the last six: the running one counted once most of it has gone. */
export function sourceUsual(rows: readonly Transaction[], asOf: IsoDate, takes: (t: Transaction) => boolean): Omit<Relied, "item" | "said"> {
  const counts = Number(asOf.slice(8, 10)) * 4 >= daysInMonth(Number(asOf.slice(0, 4)), Number(asOf.slice(5, 7))) * 3;
  const first = rows.reduce((m, t) => (t.date.slice(0, 7) < m ? t.date.slice(0, 7) : m), "9999-12");
  const months = Array.from({ length: 6 }, (_, i) => back(asOf, i + (counts ? 0 : 1))).filter((k) => k >= first);
  const sums = months.map((k) => rows.filter((t) => t.date.startsWith(k) && takes(t)).reduce((s, t) => s + incomeOf(t), 0));
  const some = sums.filter((v) => v > 0);
  return { usual: median(sums), low: some.length > 0 ? Math.min(...some) : 0, high: some.length > 0 ? Math.max(...some) : 0, came: some.length, of: sums.length };
}

/** The source that will not come, by its name, by being the regular pay, or by its size. */
function sourceOf(ask: LeanAsk, rows: readonly Transaction[], asOf: IsoDate, sources: readonly string[]): string | null {
  const named = sources.find((s) => same(s, ask.missing.what));
  if (named) return named;
  const pay = regularPay(rows, asOf);
  if (pay && !(ask.rely && same(pay.item, ask.rely))) return pay.item;
  const amount = ask.missing.amount;
  if (!amount) return null;
  const near = rows.filter((t) => t.type === "Revenue" && t.date >= `${back(asOf, 6)}-01` && Math.abs(t.total - amount) * 10 <= amount && !(ask.rely && same(t.item, ask.rely)));
  return near.sort((a, b) => b.date.localeCompare(a.date))[0]?.item.trim() || null;
}

/** The month worked out. `carry` is what the wallets hold past this month's own bills and debt. */
export function leanMonth(ask: LeanAsk, input: Omit<AdviceInput, "year" | "month" | "income" | "keep">, carry: Centavos, sources: readonly string[]): LeanMonth {
  const { asOf } = input;
  const rows = input.transactions;
  const source = sourceOf(ask, rows, asOf, sources);
  const read = sourceUsual(rows, asOf, (t) => t.type === "Revenue" && t.category !== "Opening" && !/\binterest\b/i.test(t.item) && (ask.rely ? same(t.item, ask.rely) : !(source && same(t.item, source))));
  const rely: Relied = { item: ask.rely, said: ask.figure !== null, ...read, ...(ask.figure !== null ? { usual: ask.figure } : {}) };
  const given = { ...input, year: ask.month.year, month: ask.month.month };
  const plain = budgetAdvice(given);
  const planned = plain.planned ?? [];
  const plannedTotal = planned.reduce((s, l) => s + l.amount, 0);
  const has = Math.max(0, carry) + rely.usual;
  // What is due on a debt this month has its interest in it already, so the usual interest is not counted beside it.
  const interest = plain.debtDue > 0 ? 0 : plain.interest;
  const usualSpending = plain.spending - plannedTotal - (plain.interest - interest);
  const left = has - plain.debtDue - plain.billsSubs - plannedTotal;
  const room = Math.max(0, Math.floor(left / BUDGET_STEP) * BUDGET_STEP);
  const spending = Math.min(usualSpending, room);

  // The wants give way first, by the same share each; then the needs, the same way.
  const wants = new Set(plain.wants ?? []);
  const lines = [...plain.items, ...(plain.fees > 0 ? [{ name: "Transfer fees", amount: plain.fees }] : []), ...(interest > 0 ? [{ name: "Interest and charges", amount: interest }] : [])];
  const wanted = lines.filter((l) => wants.has(l.name)).reduce((s, l) => s + l.amount, 0);
  const needed = lines.reduce((s, l) => s + l.amount, 0) - wanted;
  const forWants = Math.max(0, spending - needed);
  const forNeeds = Math.min(needed, spending);
  const part = (amount: Centavos, whole: Centavos, share: Centavos): Centavos => (whole <= 0 ? 0 : share >= whole ? amount : Math.floor((amount * share) / whole / BUDGET_STEP) * BUDGET_STEP);
  const kinds = lines.map((l) => ({ name: l.name, usual: l.amount, to: wants.has(l.name) ? part(l.amount, wanted, forWants) : part(l.amount, needed, forNeeds) }));

  const { fit: _fit, ...rest } = plain;
  const advice: BudgetAdvice = { ...rest, spending: spending + plannedTotal, total: spending + plannedTotal + plain.billsSubs };
  return {
    month: ask.month,
    name: plain.name,
    missing: ask.missing,
    source,
    carry: Math.max(0, carry),
    rely,
    has,
    debtDue: plain.debtDue,
    billsSubs: plain.billsSubs,
    planned,
    usualSpending,
    spending,
    short: Math.max(0, -left),
    kinds,
    advice,
  };
}

const row = (what: string, amount: string): string => `| ${what} | ${amount} |`;

/** What the month has, what it must pay, what is left to spend, against the budget set, and what would keep that budget. */
export function leanWords(l: LeanMonth, set: { readonly spending: Centavos; readonly billsSubs: Centavos } | null, money: Money): string {
  const month = MONTH_NAMES[l.month.month - 1] ?? "";
  const plannedTotal = l.planned.reduce((s, p) => s + p.amount, 0);
  const minus = (c: Centavos): string => `\u2212${money(c)}`;
  const parts: string[] = [];
  const what = l.missing.what;
  const lead =
    l.short > 0
      ? `**Without the ${what}, ${month} is ${money(l.short)} short before any day to day spending.**`
      : l.spending >= l.usualSpending
        ? `**Without the ${what}, ${month} still covers your usual month: ${money(l.spending)} to spend and ${money(l.billsSubs)} for bills and subscriptions.**`
        : `**Without the ${what}, the most ${month} can spend is ${money(l.spending)}, and ${money(l.billsSubs)} for bills and subscriptions.** Your usual month spends ${money(l.usualSpending)}.`;
  parts.push(lead);
  // The card's spending has the plans in it, so the two figures are said together.
  if (l.short === 0 && plannedTotal > 0) parts.push(`With ${l.planned.length === 1 ? `the ${l.planned[0]!.name}` : "the plans"} of ${money(plannedTotal)} the spending budget is ${money(l.advice.spending)}.`);
  const relied = l.rely.item ?? "Everything else that comes in";
  parts.push(
    [
      `| ${l.name} | Amount |`,
      "| --- | ---: |",
      row(`Left in your wallets after this month's bills`, money(l.carry)),
      row(l.rely.said ? `${relied}, as you said` : `${relied}, a usual month`, money(l.rely.usual)),
      ...(l.debtDue > 0 ? [row("Debt due", minus(l.debtDue))] : []),
      row("Bills and subscriptions", minus(l.billsSubs)),
      ...l.planned.map((p) => row(`${p.name}, planned`, minus(p.amount))),
      row(l.short > 0 ? "**Short**" : "**Left for day to day**", l.short > 0 ? `**${minus(l.short)}**` : `**${money(l.has - l.debtDue - l.billsSubs - plannedTotal)}**`),
    ].join("\n"),
  );
  if (!l.rely.said) {
    parts.push(
      l.rely.came === 0
        ? `${l.rely.item ?? "Nothing else"} ${l.rely.item ? "brought nothing" : "came"} in the last ${l.rely.of} months, so it counts as nothing here. If you know what is coming, say it, like "my allowance will be 5000".`
        : `${l.rely.item ?? "Other money"} came in ${l.rely.came} of the last ${l.rely.of} months, from ${money(l.rely.low)} to ${money(l.rely.high)}. The middle month is used, and it is not a promise. If you know the figure, say it, like "my ${(l.rely.item ?? "allowance").toLowerCase()} will be 5000", and this is worked out again.`,
    );
  }
  if (l.short === 0) {
    const perDay = Math.floor(l.spending / daysInMonth(l.month.year, l.month.month) / 100) * 100;
    parts.push(`That is about ${money(perDay)} a day.`);
    const shown = l.kinds.filter((k) => k.usual > 0).slice(0, 12);
    if (shown.length > 0) {
      const cut = shown.some((k) => k.to < k.usual);
      parts.push(
        [
          cut ? "By kind, with the wants cut before the needs:" : "By kind, as in your usual month:",
          "",
          cut ? "| Kind | Usual month | In this budget |" : "| Kind | Usual month |",
          cut ? "| --- | ---: | ---: |" : "| --- | ---: |",
          ...shown.map((k) => (cut ? `| ${k.name} | ${money(k.usual)} | ${money(k.to)} |` : `| ${k.name} | ${money(k.usual)} |`)),
        ].join("\n"),
      );
    }
  }
  const bills = [...l.advice.bills, ...l.advice.subscriptions];
  if (bills.length > 0) parts.push(`The bills and subscriptions counted: ${bills.map((b) => `${b.name} ${money(b.amount)}`).join(", ")}.`);
  const setTotal = set ? set.spending + set.billsSubs : 0;
  if (set && setTotal > 0) {
    const need = setTotal + l.debtDue;
    parts.push(
      need > l.has
        ? `**The ${month} budget you have set, ${money(setTotal)}, is ${money(need - l.has)} more than ${month} will have.** To keep it, ${money(Math.max(0, need - l.carry))} has to come in during the month.`
        : `The ${month} budget you have set, ${money(setTotal)}, still fits, with ${money(l.has - need)} to spare.`,
    );
  }
  if (l.short > 0) parts.push(`Something has to move first: more has to come in, or something due has to wait.`);
  return parts.join("\n\n");
}
