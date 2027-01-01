/**
 * Looking back at a month or a day with a verdict: "was december a good
 * month", "what's unusual in my december", "how much did I spend on the day I
 * earned the most", "how much cash did I withdraw and how much of it did I
 * spend".
 *
 * 1 January 2027: the first two had no answer without a model, and the other
 * two answered half of what was asked as if it were all of it.
 */
import { budgetForMonth } from "./budget";
import { formatMedium } from "./dates";
import { stretchIn, type Stretch } from "./figureAsk";
import { figuresIn, type Centavos } from "./money";
import { costOf, incomeOf, rangeTotals } from "./totals";
import type { Transaction } from "./types";
import type { WeighedFacts } from "./weighedAsk";
import { capital, day, inWhen, list, live, many, monthsBefore, monthsSaid, pct, php, record, upTo } from "./weighedWords";
import { cashWallet, isWithdrawal } from "./withdrawal";

/** The one month the words name, or this one when they name none and say "month". */
function monthIn(t: string, f: WeighedFacts): Stretch | null {
  const said = stretchIn(t, f.asOf);
  if (!said || !said.from.endsWith("-01") || said.from.slice(0, 7) !== said.to.slice(0, 7) || said.from > f.asOf) return null;
  return upTo(said, f.asOf);
}
const noYears = (t: string): string => t.replace(/\b20\d{2}\b/g, " ");

const GOOD = /^(?:(?:was|is)\s+(?!.*\b(?:better|worse)\b).*\b(?:good|bad|great|terrible|ok(?:ay)?|healthy|successful)\b.*\b(?:month|one)\b|(?:was|is)\s+\S+(?:\s+20\d{2})?\s+(?:good|bad|great|terrible|ok(?:ay)?)$|how\s+(?:good|bad)\s+(?:was|is)\b|did\s+i\s+(?:do|have)\s+(?:a\s+)?(?:well|good|ok(?:ay)?|bad(?:ly)?)\b)/i;

export function goodMonthWords(t: string, f: WeighedFacts): string | null {
  if (!GOOD.test(t) || figuresIn(noYears(t)).length > 0 || /\b(?:idea|time|buy|budget|saving|investment|food|price)\b/i.test(t)) return null;
  const when = monthIn(t, f);
  if (!when) return null;
  const now = rangeTotals(f.reportRows, when.from, when.to);
  if (now.total === 0 && now.revenue === 0) return `**There is nothing to judge yet.** No income or spending is on record ${inWhen(when)}.`;
  const running = when.to === f.asOf;
  const before = monthsBefore(f, when.from, 3);
  const usual = before.length > 0 ? Math.round(before.reduce((s, m) => s + rangeTotals(f.reportRows, m.from, m.to).total, 0) / before.length) : 0;
  const plan = budgetForMonth(f.budgets, Number(when.from.slice(0, 4)), Number(when.from.slice(5, 7)));
  const budget = plan.spending + plan.billsSubs;
  const kept = now.revenue - now.total;
  const checks: { readonly good: boolean; readonly words: string }[] = [
    { good: kept >= 0, words: kept >= 0 ? `**Kept money:** ${php(now.revenue)} came in and ${php(now.total)} went out, ${php(kept)} kept.` : `**Spent more than came in:** ${php(now.total)} against ${php(now.revenue)}, ${php(-kept)} more.` },
  ];
  if (budget > 0) checks.push({ good: now.total <= budget, words: now.total <= budget ? `**Inside the budget** of ${php(budget)}, with ${php(budget - now.total)} left.` : `**Over the budget** of ${php(budget)} by ${php(now.total - budget)}.` });
  if (usual > 0 && !running) checks.push({ good: now.total <= usual, words: now.total <= usual ? `**Less than usual:** ${php(usual - now.total)} under the ${php(usual)} a month of ${monthsSaid(before)}.` : `**More than usual:** ${php(now.total - usual)} over the ${php(usual)} a month of ${monthsSaid(before)}.` });
  const good = checks.filter((c) => c.good).length;
  const verdict = good === checks.length ? "Yes, a good one" : good === 0 ? "No, a hard one" : "Mixed";
  const count = good === checks.length ? "every check came out well" : good === 0 ? "none of the checks came out well" : `${good} of ${checks.length} checks came out well`;
  return [`**${verdict}${running ? " so far" : ""}:** ${count}.`, checks.map((c) => `- ${c.words}`).join("\n")].join("\n\n");
}

const ODD = /\b(?:unusual|strange|odd|weird|abnormal|out\s+of\s+the\s+ordinary|not\s+normal|different|kakaiba|stands?\s+out|stood\s+out)\b/i;

export function unusualWords(t: string, f: WeighedFacts): string | null {
  if (!ODD.test(t) || !/^(?:what|anything|is|was|did|show|any|ano|may)\b/i.test(t) || figuresIn(noYears(t)).length > 0 || /\b(?:entry|entries|balance|find|match|than|from|between|wallet)\b/i.test(t)) return null;
  const when = monthIn(t, f);
  const before = when ? monthsBefore(f, when.from, 3) : [];
  if (!when || before.length === 0) return null;
  const kindsIn = (from: string, to: string): Map<string, Centavos> => {
    const out = new Map<string, Centavos>();
    for (const x of live(f.reportRows)) if (x.date >= from && x.date <= to && x.type === "Spending" && costOf(x) > 0) out.set(x.item.trim() || "No category", (out.get(x.item.trim() || "No category") ?? 0) + costOf(x));
    return out;
  };
  const now = kindsIn(when.from, when.to);
  const past = before.map((m) => kindsIn(m.from, m.to));
  const usual = (k: string): Centavos => Math.round(past.reduce((s, m) => s + (m.get(k) ?? 0), 0) / past.length);
  const names = new Set([...now.keys(), ...past.flatMap((m) => [...m.keys()])]);
  const LEAST = 30_000;
  const running = when.to === f.asOf;
  const found: { readonly by: Centavos; readonly words: string }[] = [];
  for (const k of names) {
    const [v, u] = [now.get(k) ?? 0, usual(k)];
    if (v > 0 && u === 0 && v >= LEAST) found.push({ by: v, words: `**${k}:** ${php(v)}, and nothing in the months before.` });
    else if (v * 2 >= u * 3 && v - u >= LEAST) found.push({ by: v - u, words: `**${k}:** ${php(v)}, against a usual ${php(u)}. That is ${php(v - u)} more.` });
    else if (!running && past.every((m) => (m.get(k) ?? 0) > 0) && v * 2 <= u && u - v >= LEAST) found.push({ by: u - v, words: v === 0 ? `**${k}:** nothing at all, against a usual ${php(u)}.` : `**${k}:** only ${php(v)}, against a usual ${php(u)}.` });
  }
  const all = [...now.values()].reduce((s, v) => s + v, 0);
  const large = live(f.reportRows).filter((x) => x.date >= when.from && x.date <= when.to && x.type === "Spending" && costOf(x) * 10 >= all && costOf(x) >= LEAST * 3).sort((a, b) => costOf(b) - costOf(a)).slice(0, 2);
  const [came, was] = [rangeTotals(f.reportRows, when.from, when.to).revenue, Math.round(before.reduce((s, m) => s + rangeTotals(f.reportRows, m.from, m.to).revenue, 0) / before.length)];
  if (!running && was > 0 && Math.abs(came - was) * 4 >= was) found.push({ by: Math.abs(came - was), words: `**What came in:** ${php(came)}, ${pct(Math.abs(came - was), was)}% ${came < was ? "less" : "more"} than a usual ${php(was)}.` });
  if (found.length === 0 && large.length === 0) return `**Nothing stands out ${inWhen(when)}.** Every kind of spending is near what it usually takes, going by ${monthsSaid(before)}.`;
  const shown = found.sort((a, b) => b.by - a.by).slice(0, 5);
  return [
    shown.length > 0 ? `**${many(shown.length, "thing")} stood out ${inWhen(when)}**, against a usual month of ${monthsSaid(before)}:` : `**No kind was far from usual ${inWhen(when)}**, going by ${monthsSaid(before)}.`,
    shown.map((x) => `- ${x.words}`).join("\n"),
    large.length > 0 ? `The largest single ${large.length === 1 ? "payment was" : "payments were"} ${list(large.map((x) => `${php(costOf(x))} for ${x.description.trim() || x.item.trim()} on ${day(x.date)} (${record(x)})`))}.` : "",
  ].filter(Boolean).join("\n\n");
}

/** "How much did I spend on the day I earned the most", and the other way round. */
export function thatDayWords(t: string, f: WeighedFacts): string | null {
  const m = /^(?:how\s+much|what|magkano)\s+(?:did\s+i\s+)?(spend|spent|buy|earn|receive|get)\b.*\b(?:on|in)\s+the\s+(?:same\s+)?day\s+(?:that\s+|when\s+)?i\s+(earned|received|got|made|spent|bought)\s+(?:the\s+)?(most|least)\b/i.exec(t);
  if (!m || /least/i.test(m[3]!)) return null;
  const IN = /^(?:earn|receive|get|got|made)/i;
  const [wantsIn, byIn] = [IN.test(m[1]!), IN.test(m[2]!)];
  if (wantsIn === byIn) return null;
  const said = stretchIn(t, f.asOf);
  const when: Stretch = said && said.from <= f.asOf ? upTo(said, f.asOf) : { from: "0001-01-01", to: f.asOf, name: "since your first entry" };
  const of = (x: Transaction, inward: boolean): Centavos => (inward ? incomeOf(x) : costOf(x));
  const days = new Map<string, Centavos>();
  const rows = live(f.transactions).filter((x) => x.date >= when.from && x.date <= when.to);
  for (const x of rows) if (of(x, byIn) > 0) days.set(x.date, (days.get(x.date) ?? 0) + of(x, byIn));
  const top = [...days].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0];
  if (!top) return `**There is no such day.** Nothing ${byIn ? "came in" : "was spent"} ${inWhen(when)}.`;
  const that = rows.filter((x) => x.date === top[0] && of(x, wantsIn) > 0).sort((a, b) => of(b, wantsIn) - of(a, wantsIn));
  const total = that.reduce((s, x) => s + of(x, wantsIn), 0);
  return [
    `**${total === 0 ? `Nothing was ${wantsIn ? "received" : "spent"}` : `${php(total)} ${wantsIn ? "came in" : "was spent"}`} on ${formatMedium(top[0])}**, the day the most ${byIn ? "came in" : "was spent"} ${inWhen(when)}: ${php(top[1])}.`,
    that.length > 0 ? ["| | Amount |", "|---|---:|", ...that.slice(0, 6).map((x) => `| ${record(x)} ${x.description.trim() || x.item.trim()} | ${php(of(x, wantsIn))} |`)].join("\n") : "",
  ].filter(Boolean).join("\n\n");
}

/** "How much cash did I withdraw and how much of it did I spend in december". */
export function cashUseWords(t: string, f: WeighedFacts): string | null {
  if (!/\bhow\s+much\b/i.test(t) || !/\b(?:withdr[ae]w\w*|cash(?:ed)?\s?out|took\s+out)\b/i.test(t) || !/\b(?:spen[dt]|used?|left|remain\w*)\b/i.test(t) || figuresIn(noYears(t)).length > 0) return null;
  const cash = cashWallet(f.reference.wallets);
  const said = stretchIn(t, f.asOf);
  if (!cash) return null;
  const when: Stretch = said && said.from <= f.asOf ? upTo(said, f.asOf) : { from: `${f.asOf.slice(0, 8)}01`, to: f.asOf, name: "this month" };
  const where = when.name === "this month" ? "this month" : inWhen(when);
  const rows = live(f.transactions).filter((x) => x.date >= when.from && x.date <= when.to);
  const taken = rows.filter((x) => isWithdrawal(x, cash));
  const out = taken.reduce((s, x) => s + x.amount, 0);
  const spent = rows.filter((x) => x.fromWallet === cash && costOf(x) > 0 && x.type === "Spending");
  const used = spent.reduce((s, x) => s + costOf(x), 0);
  const other = rows.filter((x) => x.type === "Revenue" && (x.toWallet === cash || (!x.toWallet && x.fromWallet === cash))).reduce((s, x) => s + x.total, 0);
  if (taken.length === 0 && spent.length === 0) return `**None of either ${where}.** No cash was withdrawn and nothing was paid in cash.`;
  return [
    `**${php(out)} was withdrawn ${where}, and ${php(used)} was paid in cash.**${out > 0 ? (used > out ? ` That is ${php(used - out)} more than you took out, so it also came from cash you already had${other > 0 ? " or received" : ""}.` : ` That is ${pct(used, out)}% of it.`) : ""}`,
    ["| | Times | Amount |", "|---|---:|---:|", `| Withdrawn | ${taken.length} | ${php(out)} |`, ...(other > 0 ? [`| Received in cash | | ${php(other)} |`] : []), `| Paid in cash | ${spent.length} | ${php(used)} |`].join("\n"),
    `${capital(cash)} holds ${php(f.holds(cash))} now. Cash is not marked by where it came from, so what was paid counts all of it.`,
  ].join("\n\n");
}
