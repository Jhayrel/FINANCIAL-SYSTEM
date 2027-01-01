/**
 * Questions that weigh one thing against another, answered in the first
 * sentence: how long the money lasts at so much a day, what late income
 * means, whether savings should pay a debt, a month against its budget, a
 * month in one sentence, the one kind that is a want, and the fees that
 * need not have been paid.
 *
 * 1 January 2027: each of these either went unanswered without a model, or
 * was read as something else. "Late on the 15th" was taken as 1 peso, and a
 * number of days was answered with "No". Every figure here comes from the
 * entries and the app's own sums; nothing is saved and no income is guessed.
 */
import { budgetForMonth } from "./budget";
import { comingDayIn } from "./comingDay";
import { addDays, daysBetween, formatMedium } from "./dates";
import { owedTotals, positionsOf, type Debt } from "./debt";
import { amountOver, isEverything, stretchIn, thingIn, thingWords, withoutStretch } from "./figureAsk";
import { figuresIn, parseAmount, type Centavos } from "./money";
import type { MonthNeeds } from "./monthNeeds";
import { dues, type Due } from "./payOrder";
import { costOf, incomeOf, rangeTotals } from "./totals";
import type { Budgets, IsoDate, ReferenceLists, Transaction } from "./types";
import { necessitySplit } from "./wantsAsk";
import { day, inWhen, list, many, pct, php, signed, sum, upTo } from "./weighedWords";
import { cashUseWords, goodMonthWords, thatDayWords, unusualWords } from "./lookBackAsk";
import { costOfWaitingWords, debtFreeWords, givenLeftWords, monthsToSaveWords, onceOrManyWords, severalPaidWords, severalStoppedWords } from "./whatIfSums";
import { brokeWords, cutForWords, debtTimesWords, enoughForWords, lastDebtWords, lastHeldWords, movedWords, oweHoldWords, partPaidWords } from "./weighedSums";

export interface WeighedFacts {
  readonly transactions: readonly Transaction[];
  /** The same with an entry over several days shared out, as the reports add them up. */
  readonly reportRows: readonly Transaction[];
  readonly reference: ReferenceLists;
  readonly budgets: Budgets;
  readonly debts: readonly Debt[];
  readonly asOf: IsoDate;
  readonly holds: (account: string) => Centavos;
  /** What the wallets have to pay soon. Worked out only when a question needs it. */
  readonly needs: () => MonthNeeds | null;
  /** What a usual month takes: bills, subscriptions, and day to day without the wants. */
  readonly usual: () => { readonly bills: readonly Line[]; readonly subscriptions: readonly Line[]; readonly everyday: Centavos };
}

interface Line {
  readonly name: string;
  readonly amount: Centavos;
}

export interface Weighed {
  readonly words: string;
  readonly screen: "dashboard" | "insights" | "budget" | "debt" | "settings";
  readonly label: string;
  /** What the model is told beside the figures. */
  readonly rules: string;
}

const flat = (said: string): string => said.trim().replace(/\u2019/g, "'").replace(/\s+/g, " ").replace(/[?.!\s]+$/, "").replace(/^(?:(?:so|and|but|ok(?:ay)?|hey|please|pls)\b[\s,]*)+/i, "");
const dated = (needs: MonthNeeds | null): (Due & { readonly due: IsoDate })[] => (needs ? dues(needs).filter((d): d is Due & { readonly due: IsoDate } => d.due !== null) : []);

// ── "what if my allowance comes late on the 15th" ───────────────────────
const INCOME = String.raw`(allowance|baon|salary|sahod|sweldo|suweldo|pay(?:\s?check)?|wages?|income|stipend|remittance|padala|money|pera)`;
const LATE_WORD = String.raw`(?:late|later|delay(?:ed|s)?|(?:ma|na)-?(?:late|delay|antala)|matagal(?:an)?|not\s+(?:come|arrive)(?:\s+on\s+time|\s+until|\s+till)|(?:does\s?n'?t|do\s?n'?t|wo\s?n'?t|did\s?n'?t)\s+(?:come|arrive)(?:\s+(?:on\s+time|until|till))?)`;
const LATE = new RegExp(String.raw`\b(?:if|kung|pag|kapag|when)\b.*(?:\b${INCOME}\b.*\b${LATE_WORD}\b|\b${LATE_WORD}\b.*\b${INCOME}\b)`, "i");

function lateWords(t: string, f: WeighedFacts): string | null {
  const m = LATE.exec(t);
  if (!m || figuresIn(t.replace(/\b\d{1,2}(?:st|nd|rd|th)\b|\b[a-z]{3,9}\.?\s+\d{1,2}\b|\b\d{1,2}\s+(?:days?|weeks?)\b/gi, " ")).length > 0) return null;
  const needs = f.needs();
  if (!needs) return null;
  const what = (m[1] ?? m[2])!.toLowerCase();
  const said = comingDayIn(t, f.asOf);
  const until = said && said > f.asOf ? (said > needs.lastsUntil ? needs.lastsUntil : said) : null;
  const all = dated(needs);
  // Before the day it comes: what falls on that day can still be paid from it.
  const due = until && until < needs.lastsUntil ? all.filter((d) => d.due < until) : all.filter((d) => d.due <= (until ?? needs.lastsUntil));
  const wallets = Math.max(0, needs.wallets);
  const left = wallets - sum(due);
  const by = until ?? needs.lastsUntil;
  const days = Math.max(1, daysBetween(f.asOf, by) + (until && until < needs.lastsUntil ? 0 : 1));
  const word = /^(?:money|pera|income)$/.test(what) ? null : what;
  const last = word ? f.transactions.filter((x) => x.type === "Revenue" && x.category !== "Opening" && x.date <= f.asOf && `${x.item} ${x.description}`.toLowerCase().includes(word)).sort((a, b) => b.date.localeCompare(a.date) || b.recordNumber - a.recordNumber)[0] : undefined;
  const order: { readonly d: Due; readonly paid: Centavos }[] = [];
  let hold = wallets;
  for (const d of due) {
    const paid = Math.min(hold, d.amount);
    order.push({ d, paid });
    hold -= paid;
  }
  const missed = order.find((o) => o.paid < o.d.amount);
  const lead =
    due.length === 0
      ? `**Nothing falls due before ${day(by)}**, so a late ${what} holds up no payment. Your wallets hold ${php(wallets)}: ${php(Math.floor(wallets / days))} a day until then.`
      : left >= 0
        ? `**You can still pay everything due ${until ? "before" : "by"} ${day(by)}.** It takes ${php(sum(due))} of the ${php(wallets)} in your wallets and leaves ${php(left)}: ${php(Math.floor(left / days))} a day until then.`
        : `**You would be ${php(-left)} short ${until ? "before it comes on" : "by"} ${day(by)}.** ${php(sum(due))} falls due ${until ? "before then" : "by then"} and your wallets hold ${php(wallets)}${missed ? `. The first they cannot cover is ${missed.d.name}, ${php(missed.d.amount)} on ${day(missed.d.due!)}` : ""}.`;
  return [
    lead,
    due.length > 0 ? [`| Due ${until ? "before" : "by"} ${day(by)} | On | Amount |`, "|---|---|---:|", ...due.map((d) => `| ${d.name} | ${day(d.due)} | ${php(d.amount)} |`), `| **Total** | | **${php(sum(due))}** |`].join("\n") : "",
    left < 0 ? "Ask the ones you cannot pay in time for a later day before they fall due, and hold every want until the money is in." : "",
    `How much comes in is not counted here${last ? `: your ${what} last brought ${php(last.amount)}, on ${formatMedium(last.date)}` : ""}. Nothing is saved.`,
  ].filter(Boolean).join("\n\n");
}

// ── "how many days can I last if I spend 150 a day" ─────────────────────
const LASTS = /^(?:how\s+(?:many\s+(?:more\s+)?days|long)|ilang\s+araw)\b.*\b(?:last|survive|live|left|tatagal|aabot|go\s+on)\b/i;
const A_DAY = /(?:₱|php\s*|p)?(\d[\d,]*(?:\.\d{1,2})?)\s*(?:pesos?\s+)?(?:a|per|each|every|kada|bawat|\/)\s*(?:day|araw)\b|\b(?:daily|everyday)\b[^\d]*?(\d[\d,]*(?:\.\d{1,2})?)/i;

function lastsWords(t: string, f: WeighedFacts): string | null {
  const said = LASTS.test(t) ? A_DAY.exec(t) : null;
  const each = said ? parseAmount(said[1] ?? said[2] ?? "") : null;
  const needs = each ? f.needs() : null;
  if (!each || !needs) return null;
  const wallets = Math.max(0, needs.wallets);
  const bare = Math.floor(wallets / each);
  if (bare === 0) return `**Not one day.** Your wallets hold ${php(wallets)}, less than the ${php(each)} you want to spend in a day.`;
  const due = dated(needs);
  let hold = wallets;
  let days = 0;
  let stopped: Due | null = null;
  for (let on = f.asOf; days < bare; on = addDays(on, 1)) {
    const today = due.filter((d) => d.due === on || (days === 0 && d.due < on));
    const unpaid = today.find((d) => (hold -= d.amount) < 0);
    if (unpaid) {
      stopped = unpaid;
      break;
    }
    if (hold < each) break;
    hold -= each;
    days += 1;
  }
  const until = (n: number): string => day(addDays(f.asOf, n - 1));
  const paying = due.filter((d) => d.due <= addDays(f.asOf, Math.max(0, bare - 1)));
  const plain = `${php(wallets)} at ${php(each)} a day`;
  const first =
    paying.length === 0
      ? `**${many(bare, "day")}, until ${until(bare)}:** ${plain}. Nothing falls due before then.`
      : days === bare
        ? `**${many(bare, "day")}, until ${until(bare)}:** ${plain}, and what falls due by then still fits.`
        : `**${many(bare, "day")}, until ${until(bare)}, if nothing else is paid:** ${plain}. **With what falls due paid as it comes, ${days === 0 ? "not one full day" : `${many(days, "day")}, until ${until(days)}`}**${stopped ? `: after that the ${php(stopped.amount)} for ${stopped.name} on ${day(stopped.due!)} cannot be covered` : ""}.`;
  return [
    first,
    paying.length > 0 ? [`| Due by ${until(bare)} | On | Amount |`, "|---|---|---:|", ...paying.map((d) => `| ${d.name} | ${day(d.due)} | ${php(d.amount)} |`)].join("\n") : "",
    `Today counts as the first day. Money that may still come in is not counted, nor is ${php(savingsOf(f))} in savings.`,
  ].filter(Boolean).join("\n\n");
}

const savingsOf = (f: WeighedFacts): Centavos => f.reference.savings.reduce((s, a) => s + Math.max(0, f.holds(a)), 0);

// ── "how much would I have if I never bought snacks in december" ────────
const NEVER = /\bif\s+i\s+(?:had\s+)?(?:never|not|had\s?n'?t|did\s?n'?t|have\s?n'?t)\s+(?:ever\s+)?(?:bought|buy|spen[dt]|paid|pay|gotten?|got|had|have|ordered)\s+(?:(?:money|anything|any)\s+)?(?:on\s+|for\s+|any\s+)?(.+)$/i;

function neverWords(t: string, f: WeighedFacts): string | null {
  // "If I never bought pets in july, how much would I have": the question may come after.
  const turned = /^(if\s+i\b.+?)[\s,]+((?:how\s+much|what|would|magkano)\b.*)$/i.exec(t);
  const asked = turned ? `${turned[2]!} ${turned[1]!}` : t;
  const m = /^(?:how\s+much|what|would|magkano)\b/i.test(asked) ? NEVER.exec(asked) : null;
  const when0 = m ? stretchIn(m[1]!, f.asOf) : null;
  if (!m || !when0 || when0.from > f.asOf) return null;
  const of = thingIn(withoutStretch(m[1]!).trim(), f.reference);
  if (!of || isEverything(of)) return null;
  const when = upTo(when0, f.asOf);
  const went = amountOver(of, f.transactions, when.from, when.to);
  const name = thingWords(of);
  if (went <= 0) return `**The same as now.** Nothing went on ${name} ${inWhen(when)}.`;
  const all = rangeTotals(f.reportRows, when.from, when.to).total;
  const wallets = f.reference.wallets.reduce((s, a) => s + f.holds(a), 0);
  const needs = f.needs();
  const short = needs ? sum(needs.parts) - Math.max(0, needs.wallets) : 0;
  return [
    `**${php(went)} more.** That is what went on ${name} ${inWhen(when)}${all > went ? `, ${pct(went, all)}% of everything you spent then` : ""}. Your wallets hold ${signed(wallets)} now, so they would hold ${signed(wallets + went)}.`,
    short > 0 && needs ? (went >= short ? `It would cover the ${php(short)} your wallets are short of what falls due by ${day(needs.lastsUntil)}.` : `Your wallets are ${php(short)} short of what falls due by ${day(needs.lastsUntil)}; it would bring that down to ${php(short - went)}.`) : "",
  ].filter(Boolean).join("\n\n");
}

// ── A month that is over, against its budget ────────────────────────────
const AGAINST_BUDGET = /\b(?:was|were|did|have|how)\b.*\b(?:(?:over|under|within|inside|past|above|below|beyond|on)\s+(?:my\s+|the\s+|its\s+)?(?:budget|limit)|(?:stay|stick|keep|kept|stuck|stayed|go|went|gone)\b.*\b(?:budget|limit)|(?:compare[sd]?|against|versus|vs\.?)\b.*\b(?:budget(?:ed)?|limit))\b/i;

function monthBudgetWords(t: string, f: WeighedFacts): string | null {
  if (!AGAINST_BUDGET.test(t) || /\b(?:why|set|change|make|should|often|times|months|year)\b/i.test(t)) return null;
  const when = stretchIn(t, f.asOf);
  if (!when || !when.from.endsWith("-01") || when.from.slice(0, 7) !== when.to.slice(0, 7) || when.from.slice(0, 7) >= f.asOf.slice(0, 7) || addDays(when.to, 1).slice(8) !== "01") return null;
  const plan = budgetForMonth(f.budgets, Number(when.from.slice(0, 4)), Number(when.from.slice(5, 7)));
  const spent = rangeTotals(f.reportRows, when.from, when.to);
  const budget = plan.spending + plan.billsSubs;
  if (budget <= 0) return `**No budget was set for ${when.name}**, so nothing can be called over it. You spent ${php(spent.total)}.`;
  const bills = spent.bills + spent.subscriptions;
  const rest = spent.total - bills;
  const diff = spent.total - budget;
  const line = (label: string, b: Centavos, s: Centavos): string => `| ${label} | ${php(b)} | ${php(s)} | ${s > b ? `${php(s - b)} over` : `${php(b - s)} left`} |`;
  const lead =
    diff > 0
      ? `**Over it by ${php(diff)}.** You spent ${php(spent.total)} in ${when.name}, against a budget of ${php(budget)}.`
      : `**Inside it, with ${php(-diff)} left.** You spent ${php(spent.total)} in ${when.name}, against a budget of ${php(budget)}.`;
  const apart = diff <= 0 && rest > plan.spending ? ` Day to day spending alone went ${php(rest - plan.spending)} past its part; the bills made room for it.` : diff > 0 && bills > plan.billsSubs && rest <= plan.spending ? " It was the bills and subscriptions that went over, not day to day spending." : "";
  const kinds = new Map<string, Centavos>();
  for (const x of f.reportRows) if (x.date >= when.from && x.date <= when.to && x.type === "Spending" && costOf(x) > 0) kinds.set(x.item.trim() || "No category", (kinds.get(x.item.trim() || "No category") ?? 0) + costOf(x));
  const top = [...kinds].sort((a, b) => b[1] - a[1]).slice(0, 3);
  return [
    `${lead}${apart}`,
    [`| ${when.name} | Budget | Spent | |`, "|---|---:|---:|---:|", line("Spending", plan.spending, rest), line("Bills and subscriptions", plan.billsSubs, bills), line("**Total**", budget, spent.total)].join("\n"),
    top.length > 0 ? `The most went to ${list(top.map(([k, v]) => `${k} (${php(v)})`))}.` : "",
  ].filter(Boolean).join("\n\n");
}

// ── "summary of december in one sentence" ───────────────────────────────
const ONE = /\b(?:in|into|with)\s+(?:just\s+|only\s+)?(?:one|1|a|a\s+single|isang)\s+(?:sentence|line|pangungusap)\b|\bone[\s-]?(?:sentence|liner)\b/i;

function oneSentence(t: string, f: WeighedFacts): string | null {
  if (!ONE.test(t) || figuresIn(t.replace(ONE, " ").replace(/\b20\d{2}\b/g, " ")).length > 0) return null;
  const rest = t.replace(ONE, " ");
  const said = stretchIn(rest, f.asOf);
  if (!said && !/\b(?:money|finances?|financial|situation|status|budget|spending|month)\b/i.test(rest)) return null;
  // One kind in one sentence is that kind's own question.
  const body = withoutStretch(rest).replace(/\b(?:explain|summar\w*|describe|sum\s+up|tell|give|show|me|my|the|a|an|of|about|how|what|was|is|did|i|do|can|you|please|finances?|financial|money|situation|status|spending|month|year|overall|whole|all|and|for|to|happened)\b/gi, " ").replace(/[^a-z0-9]+/gi, " ").trim();
  if (body) return null;
  if (!said) {
    const needs = f.needs();
    const owe = owedTotals(positionsOf(f.debts, f.transactions, f.asOf)).youOwe;
    if (!needs) return null;
    const all = sum(needs.parts);
    const left = Math.max(0, needs.wallets) - all;
    return `Your wallets hold ${php(Math.max(0, needs.wallets))}, ${php(all)} falls due by ${day(needs.lastsUntil)}, so you are ${left < 0 ? `${php(-left)} short` : `${php(left)} ahead`}${owe > 0 ? `, and you owe ${php(owe)} in all` : ""}.`;
  }
  const when = upTo(said, f.asOf);
  if (when.from > f.asOf) return null;
  const x = rangeTotals(f.reportRows, when.from, when.to);
  const kinds = new Map<string, Centavos>();
  for (const r of f.reportRows) if (r.date >= when.from && r.date <= when.to && r.type === "Spending" && costOf(r) > 0) kinds.set(r.item.trim() || "no category", (kinds.get(r.item.trim() || "no category") ?? 0) + costOf(r));
  const top = [...kinds].sort((a, b) => b[1] - a[1]).slice(0, 2);
  const kept = x.revenue - x.total;
  if (x.revenue === 0 && x.total === 0) return `Nothing came in and nothing was spent ${inWhen(when)}.`;
  return `${inWhen(when).replace(/^./, (c) => c.toUpperCase())}, ${php(x.revenue)} came in and ${php(x.total)} went out, so you ${kept >= 0 ? `kept ${php(kept)}` : `spent ${php(-kept)} more than came in`}${top.length > 0 ? `, and the most went to ${list(top.map(([k, v]) => `${k} (${php(v)})`))}` : ""}.`;
}

// ── Savings against a debt ──────────────────────────────────────────────
const FROM_SAVINGS = /\b(?:pay|repay|settle|clear|cover|bayad(?:an)?|pambayad)\b.*\b(?:from|with|using|out\s+of|sa|gamit)\s+(?:my\s+|the\s+|ang\s+)?(?:savings?|ipon)\b|\b(?:use|using|take|get|gamitin)\b.*\b(?:savings?|ipon)\b.*\b(?:pay|repay|settle|clear|cover|bayad\w*|pambayad)\b|\b(?:savings?|ipon)\b.*\b(?:pay|repay|settle|clear|cover)\b/i;

function savingsPayWords(t: string, f: WeighedFacts): string | null {
  if (!FROM_SAVINGS.test(t) || !/^(?:is|can|could|should|would|will|do|does|what|how|pwede|kaya|dapat|mas)\b/i.test(t) || figuresIn(t).length > 0) return null;
  const owed = positionsOf(f.debts, f.transactions, f.asOf).filter((p) => p.debt.kind === "payable" && p.debt.form !== "pass-through" && p.outstanding > 0);
  const low = t.toLowerCase();
  const named = owed.filter((p) => low.includes(p.debt.name.trim().toLowerCase()));
  const any = named.length > 0 ? named : /\b(?:debts?|loans?|credits?|owe|utang)\b/i.test(t) ? owed : [];
  if (any.length === 0) return null;
  const name = list(any.map((p) => p.debt.name));
  const owes = any.reduce((s, p) => s + p.outstanding, 0);
  const savings = savingsOf(f);
  const since = addDays(f.asOf, -89);
  const ids = new Set(any.map((p) => p.debt.id));
  const recent = f.transactions.filter((x) => x.date >= since && x.date <= f.asOf);
  const charged = recent.filter((x) => x.debtId !== undefined && ids.has(x.debtId) && (x.debtEffect === "charge" || x.debtEffect === "interest" || x.debtEffect === "fee")).reduce((s, x) => s + x.total, 0);
  const own = new Set(f.reference.savings);
  const earned = recent.filter((x) => x.type === "Revenue" && x.category !== "Opening" && (own.has(x.toWallet) || own.has(x.fromWallet)) && /\binterest\b/i.test(`${x.item} ${x.description}`)).reduce((s, x) => s + incomeOf(x), 0);
  const enough = savings >= owes;
  const next = dated(f.needs()).find((d) => d.part === "debt" && any.some((p) => p.debt.name === d.name));
  const weighs = charged > earned ? `Over the last 90 days ${name} added ${php(charged)} in fees and interest, while your savings earned ${php(earned)}: money left in savings costs you the difference.` : charged > 0 ? `Over the last 90 days ${name} added ${php(charged)} in fees and interest, and your savings earned ${php(earned)}, so there is no gain in moving it early.` : `${name} added no fee or interest in the last 90 days, so paying early saves nothing by itself.`;
  const lead = enough
    ? `**${charged > earned ? "Yes: paying it from savings costs you less" : "They can, but there is no hurry"}.** Your savings hold ${php(savings)} and you owe ${name} ${php(owes)}, so ${php(savings - owes)} would be left saved.`
    : savings <= 0
      ? `**No: there is nothing in savings to pay it with.** You owe ${name} ${php(owes)}.`
      : `**Only part of it.** Your savings hold ${php(savings)} and you owe ${name} ${php(owes)}, so ${php(owes - savings)} would still be owed and nothing would be left saved.`;
  const due = next ? `${next.amount >= owes ? "All of it" : `${php(next.amount)} of it`} falls due on ${day(next.due)}${savings > 0 ? `, which your savings ${savings >= next.amount ? "can cover by themselves" : `cover up to ${php(savings)}`}` : ""}.` : "";
  const worth = savings > 0 ? "Your net worth stays the same either way: what you hold and what you owe go down together." : "";
  return [lead, [weighs, due].filter(Boolean).join(" "), worth].filter(Boolean).join("\n\n");
}

// ── "what should I do with my last 800 pesos" ───────────────────────────
const MAKE_IT = /^(?:(?:what|how|give|ano|paano)\b.*|(?:help|tips?)\b.*)\b(?:survive|get\s+(?:by|through)|make\s+(?:it|(?:my|the)\s+(?:money|cash)\s+last)|stretch\s+(?:my|the)\s+(?:money|cash)|last|umabot|mabuhay|makaraos)\b.*\b(?:until|till|to|through|hanggang)\b/i;
const LAST_MONEY = /^(?:what\s+(?:should|can|do|could|will)\s+i\s+do|how\s+(?:should|can|do|could)\s+i\s+(?:use|spend|budget|stretch|divide|split)|ano(?:ng)?\s+gagawin\s+ko)\b.*\b(?:last|remaining|only|left|natitira(?:ng)?)\b/i;

function lastMoneyWords(t: string, f: WeighedFacts): string | null {
  // "The cheapest way to survive until january 15": the money is what the wallets hold, and the day is theirs.
  const goal = !LAST_MONEY.test(t) && MAKE_IT.test(t) && !A_DAY.test(t) ? comingDayIn(t, f.asOf) : null;
  const said = LAST_MONEY.test(t) ? figuresIn(t) : [];
  const needs = said.length === 1 || goal ? f.needs() : null;
  const have = goal ? Math.max(0, needs?.wallets ?? 0) : said[0];
  if (!needs || !have || have <= 0) return null;
  const end = goal && goal < needs.lastsUntil ? goal : needs.lastsUntil;
  const due = dated(needs).filter((d) => d.due <= end);
  const pays: Due[] = [];
  let left = have;
  let first: (Due & { readonly due: IsoDate }) | null = null;
  // In the order they fall due, and it stops at the first it cannot reach: a later small one is never paid in its place.
  for (const d of due) {
    if (d.amount > left) {
      first = d;
      break;
    }
    pays.push(d);
    left -= d.amount;
  }
  const until = first ? first.due : end;
  const days = Math.max(1, daysBetween(f.asOf, until) + (first ? 0 : 1));
  const all = sum(due);
  const lead =
    due.length === 0
      ? `**Nothing falls due by ${day(end)}, so the ${php(have)} is for living on:** ${php(Math.floor(have / days))} a day makes it last until then.`
      : pays.length === 0
        ? `**Keep it for ${first!.name}.** ${php(first!.amount)} falls due on ${day(first!.due)}, ${php(first!.amount - have)} more than the ${php(have)} you have.`
        : `**Pay ${pays.length === 1 ? pays[0]!.name : `these ${pays.length}`} first, ${php(sum(pays))}, and live on the other ${php(left)}:** ${php(Math.floor(left / days))} a day until ${day(until)}.`;
  return [
    lead,
    due.length > 0 ? [`| In the order they fall due | On | Amount | It pays |`, "|---|---|---:|---|", ...due.slice(0, 8).map((d) => `| ${d.name} | ${day(d.due!)} | ${php(d.amount)} | ${pays.includes(d) ? "Yes" : "Not yet"} |`)].join("\n") : "",
    all > have ? `Everything due by ${day(end)} comes to ${php(all)}, so ${php(all - have)} still has to come in. Hold every want until it does${first ? `, and ask ${first.name} about a later day before ${day(first.due)}` : ""}.` : "",
  ].filter(Boolean).join("\n\n");
}

// ── Bills and subscriptions, by what they cost ──────────────────────────
const WASTE = /\b(?:biggest|largest|worst|most(?:\s+of\s+a)?|least\s+worth)\b.*\b(?:waste|worth(?:\s+it)?|useless|wasteful)\b|\bwaste\b/i;
const BOTH = /^(?:what|which|show|list|how\s+much)\b.*\bbills?\s+(?:and|&|plus)\s+(?:my\s+)?subscriptions?\b/i;

function runningWords(t: string, f: WeighedFacts): string | null {
  const waste = WASTE.test(t) && /\b(?:bills?|subscriptions?|subs)\b/i.test(t) && /^(?:which|what|ano|alin)\b/i.test(t);
  const both = !waste && BOTH.test(t) && /\b(?:each|cost|are|have|list|every)\b/i.test(t) && !/\b(?:due|paid|pay|unpaid|left|spen[dt]|last|budget|next)\b/i.test(t) && stretchIn(t, f.asOf) === null;
  if (!waste && !both) return null;
  const only = waste && !/\bbills?\b/i.test(t) ? "subscriptions" : "both";
  const usual = f.usual();
  const rows = [...(only === "both" ? usual.bills.map((l) => ({ ...l, kind: "Bill" })) : []), ...usual.subscriptions.map((l) => ({ ...l, kind: "Subscription" }))].filter((l) => l.amount > 0).sort((a, b) => b.amount - a.amount);
  if (rows.length === 0) return null;
  const all = sum(rows);
  const top = rows[0]!;
  const sub = rows.find((r) => r.kind === "Subscription");
  const lead = waste
    ? `**${top.name} costs the most: ${php(top.amount)} a month, ${pct(top.amount, all)}% of all ${rows.length}.** How much you use each one is not on record, so the cost is all that can be compared here.${sub && sub !== top ? ` ${sub.name} is the largest subscription, ${php(sub.amount)} a month, and a subscription is the easier one to stop.` : ""}`
    : `**${many(rows.length, "bill or subscription", "bills and subscriptions")}, about ${php(all)} a month.** ${top.name} is the largest, ${pct(top.amount, all)}% of it.`;
  return [lead, ["| | Kind | A month | A year |", "|---|---|---:|---:|", ...rows.map((r) => `| ${r.name} | ${r.kind} | ${php(r.amount)} | ${php(r.amount * 12)} |`), `| **Total** | | **${php(all)}** | **${php(all * 12)}** |`].join("\n"), "Each is at its usual month, from your own payments."].join("\n\n");
}

// ── Net worth with every debt paid ──────────────────────────────────────
function paidWorthWords(t: string, f: WeighedFacts): string | null {
  if (!/\bnet\s*-?\s*worth\b/i.test(t) || !/\b(?:if|after|once|when)\b.*\b(?:pa(?:y|id|ying)|settled?|cleared?)\b.*\b(?:debts?|loans?|credits?|everything|all|owe)\b/i.test(t) || figuresIn(t).length > 0) return null;
  const owe = owedTotals(positionsOf(f.debts, f.transactions, f.asOf));
  const wallets = f.reference.wallets.reduce((s, a) => s + f.holds(a), 0);
  const savings = f.reference.savings.reduce((s, a) => s + f.holds(a), 0);
  const held = wallets + savings;
  if (owe.youOwe <= 0) return `**The same as now.** You owe nothing, so there is nothing to pay off.`;
  const gap = owe.youOwe - held;
  return [
    `**The same as it is now.** Paying a debt takes the same sum from what you hold and from what you owe, so net worth does not move.`,
    ["| | Now | With it all paid |", "|---|---:|---:|", `| Wallets and savings | ${signed(held)} | ${signed(held - owe.youOwe)} |`, `| You owe | ${php(owe.youOwe)} | ${php(0)} |`].join("\n"),
    gap > 0 ? `It cannot be done today: you hold ${php(Math.max(0, held))}, ${php(gap)} less than you owe. What paying does change is the fees and interest that stop.` : `You could do it today and still hold ${php(-gap)}. What paying does change is the fees and interest that stop.`,
  ].join("\n\n");
}

// ── "how much do I need to earn to not go negative" ─────────────────────
const EARN_TO = /^how\s+much\s+(?:more\s+)?(?:money\s+)?(?:do\s+i\s+(?:need|have)\s+to|should\s+i|must\s+i|would\s+i\s+need\s+to)\s+(?:earn|make|bring\s+in|receive|get)\b/i;
const TO_STAY = /\b(?:negative|below\s+zero|in\s+the\s+red|stay\s+positive|survive|get\s+(?:through|by)|short|stay\s+afloat|make\s+it|cover\s+(?:everything|it\s+all|all|my\s+(?:bills|dues))|pay\s+(?:everything|all))\b/i;

function earnWords(t: string, f: WeighedFacts): string | null {
  if (!EARN_TO.test(t) || !TO_STAY.test(t) || figuresIn(t).length > 0) return null;
  const needs = f.needs();
  if (!needs) return null;
  const all = sum(needs.parts);
  const wallets = Math.max(0, needs.wallets);
  const gap = all - wallets;
  const days = needs.windowDays;
  const living = Math.round((f.usual().everyday * days) / 30);
  const total = gap + living;
  const due = dated(needs);
  const next = (() => {
    let hold = wallets;
    return due.find((d) => (hold -= d.amount) < 0) ?? null;
  })();
  return [
    gap > 0
      ? `**${php(gap)} by ${day(needs.lastsUntil)}, just for what falls due.** That is ${php(all)} due, less the ${php(wallets)} in your wallets.`
      : `**Nothing more for what falls due.** Your wallets hold ${php(wallets)} and ${php(all)} falls due by ${day(needs.lastsUntil)}, which leaves ${php(-gap)}.`,
    living > 0 ? (total > 0 ? `**With everyday needs, about ${php(total)}.** Your usual food, transport and other needs take about ${php(living)} over those ${days} days, wants left out.` : `Your usual everyday needs take about ${php(living)} over those ${days} days, and that fits too.`) : "",
    next ? `The first your wallets cannot cover is ${next.name}, ${php(next.amount)} on ${day(next.due!)}, so some of it is needed before then.` : "",
  ].filter(Boolean).join("\n\n");
}

// ── How much of the spending was borrowed ───────────────────────────────
function borrowedShareWords(t: string, f: WeighedFacts): string | null {
  if (!/^(?:how\s+much|what\s+(?:part|share|percent\w*)|magkano)\b/i.test(t) || !/\b(?:spen[dt]\w*|expenses?|gastos)\b/i.test(t) || !/\b(?:borrowed|borrowing|loans?|credit|utang|debt)\b/i.test(t) || !/\b(?:from|with|using|came|paid\s+(?:by|for)|funded|on)\b/i.test(t) || /\b(?:interest|fees?|pay(?:ing)?|owe)\b/i.test(t)) return null;
  const said = stretchIn(t, f.asOf);
  if (!said || said.from > f.asOf) return null;
  const when = upTo(said, f.asOf);
  const own = new Map(f.debts.filter((d) => d.kind === "payable" && d.form !== "pass-through").map((d) => [d.id, d.name] as const));
  const draws = f.transactions.filter((x) => x.date >= when.from && x.date <= when.to && x.debtEffect === "draw" && x.debtId !== undefined && own.has(x.debtId));
  const borrowed = draws.reduce((s, x) => s + x.amount, 0);
  const x = rangeTotals(f.reportRows, when.from, when.to);
  if (borrowed === 0) return `**None of it.** You borrowed nothing ${inWhen(when)}; ${php(x.total)} was spent and ${php(x.revenue)} came in.`;
  const gap = Math.max(0, x.total - x.revenue);
  return [
    `**At most ${php(Math.min(borrowed, x.total))} of it, ${pct(Math.min(borrowed, x.total), x.total)}% of the ${php(x.total)} you spent.** You borrowed ${php(borrowed)} ${inWhen(when)}, in ${many(draws.length, "entry", "entries")} (${list([...new Set(draws.map((d) => own.get(d.debtId!)!))])}).`,
    gap > 0
      ? `Money is not marked once it is in a wallet, but ${php(x.revenue)} came in, ${php(gap)} less than you spent, so ${borrowed >= gap ? "at least that much had to come from borrowing or from what you already had" : "the rest came from what you already had"}.`
      : `${php(x.revenue)} came in, which covers the spending by itself: the borrowing went to debts, savings or what is still in your wallets.`,
  ].join("\n\n");
}

// ── Fees that need not have been paid ───────────────────────────────────
function avoidFeesWords(t: string, f: WeighedFacts): string | null {
  if (!/\bfees?\b/i.test(t) || !/\b(?:avoid|lower|lessen|reduce|cut|stop|save\s+on|less(?:en)?|iwas\w*|bawas\w*|tipid)\b/i.test(t) || !/\b(?:how|what|paano|ways?|tips?)\b/i.test(t) || /\b(?:loan|credit|interest|late)\b/i.test(t) || figuresIn(t.replace(/\b20\d{2}\b/g, " ")).length > 0) return null;
  const said = stretchIn(t, f.asOf);
  const when = said && said.from <= f.asOf ? upTo(said, f.asOf) : { from: addDays(f.asOf, -364), to: f.asOf, name: "the last 12 months" };
  const paid = f.transactions.filter((x) => x.date >= when.from && x.date <= when.to && x.fee > 0);
  const fees = paid.reduce((s, x) => s + x.fee, 0);
  if (paid.length === 0) return `**No transfer or withdrawal fee ${inWhen(when)}.** There is nothing to avoid.`;
  // Two or more charged on one day from one account: sent together, one fee would have done.
  const byDay = new Map<string, Transaction[]>();
  for (const x of paid) byDay.set(`${x.date} ${x.fromWallet}`, [...(byDay.get(`${x.date} ${x.fromWallet}`) ?? []), x]);
  const twice = [...byDay.values()].filter((rows) => rows.length > 1);
  const spare = twice.reduce((s, rows) => s + rows.reduce((v, x) => v + x.fee, 0) - Math.max(...rows.map((x) => x.fee)), 0);
  const small = paid.filter((x) => x.fee * 20 > x.amount);
  const by = new Map<string, { n: number; fee: Centavos }>();
  for (const x of paid) {
    const at = by.get(x.fromWallet || "No account") ?? { n: 0, fee: 0 };
    by.set(x.fromWallet || "No account", { n: at.n + 1, fee: at.fee + x.fee });
  }
  const tips = [
    twice.length > 0 ? `- **Send once a day, not twice.** On ${many(twice.length, "day")} one account was charged more than once. One transfer each time would have saved up to ${php(spare)}.` : "",
    small.length > 0 ? `- **Make each one larger.** ${many(small.length, "fee was", "fees were")} more than 5% of what was sent or withdrawn: ${php(small.reduce((s, x) => s + x.fee, 0))} in all. The fee is usually the same for a bigger sum.` : "",
    "- **Pay from the account that already holds the money.** A purchase paid straight from it has no transfer to pay for.",
  ].filter(Boolean);
  return [
    `**${php(fees)} in transfer and withdrawal fees ${inWhen(when)}**, over ${many(paid.length, "entry", "entries")}, about ${php(Math.round(fees / paid.length))} each.`,
    `How to pay less of it:\n${tips.join("\n")}`,
    by.size > 1 ? ["| From | Times | Fees |", "|---|---:|---:|", ...[...by].sort((a, b) => b[1].fee - a[1].fee).map(([name, v]) => `| ${name} | ${v.n} | ${php(v.fee)} |`)].join("\n") : "",
  ].filter(Boolean).join("\n\n");
}

// ── The biggest want ────────────────────────────────────────────────────
const TOP_WANT = /\b(?:biggest|largest|most|top|number\s+one|main|pinaka\w*)\b.*(?:\bwants?\b|\b(?:do\s?n'?t|did\s?n'?t|not|never)\s+(?:really\s+|actually\s+)?need(?:ed)?\b|\bunnecessary\b|\bdi\s+(?:ko\s+)?kailangan\b)|(?:\bwants?\b).*\b(?:most|biggest|largest)\b/i;

function wantWords(t: string, f: WeighedFacts): string | null {
  if (!TOP_WANT.test(t) || !/^(?:what|which|ano|alin|show)\b/i.test(t) || /\bi\s+want\b|\bwant\s+to\b/i.test(t) || figuresIn(t.replace(/\b20\d{2}\b/g, " ")).length > 0) return null;
  const marked = f.reference.spendingTypes.filter((k) => k.necessity === "discretionary");
  if (marked.length === 0) return "**No kind of spending is marked as a want yet.** Mark one Discretionary in Settings, Categories, and this can be answered.";
  const said = stretchIn(t, f.asOf);
  const early = !said && Number(f.asOf.slice(8)) <= 5;
  const when = said && said.from <= f.asOf ? upTo(said, f.asOf) : early ? { from: addDays(f.asOf, -29), to: f.asOf, name: "the last 30 days" } : { from: `${f.asOf.slice(0, 8)}01`, to: f.asOf, name: "this month" };
  const split = necessitySplit(f.reportRows, when.from, when.to, f.reference.spendingTypes);
  const wants = split.kinds.filter((k) => k.necessity === "discretionary").sort((a, b) => b.amount - a.amount);
  const where = when.name === "this month" ? "this month" : inWhen(when);
  if (wants.length === 0) return `**None ${where}.** Nothing was spent on the kinds marked as wants (${list(marked.map((k) => k.name))}).`;
  const day0 = split.needs + split.wants + split.emergency + split.unmarked;
  const top = wants[0]!;
  const largest = f.reportRows.filter((x) => x.date >= when.from && x.date <= when.to && x.type === "Spending" && x.category === "Spending" && x.item.trim().toLowerCase() === top.name.trim().toLowerCase()).sort((a, b) => costOf(b) - costOf(a))[0];
  return [
    `**${top.name}: ${php(top.amount)} ${where}**, ${pct(top.amount, day0)}% of your day to day spending.${largest ? ` The largest single one was ${php(costOf(largest))} on ${day(largest.date)}${largest.description.trim() ? `, ${largest.description.trim()}` : ""} (#${String(largest.recordNumber).padStart(4, "0")}).` : ""}`,
    wants.length > 1 ? ["| Wants | Spent | Share |", "|---|---:|---:|", ...wants.slice(0, 8).map((k) => `| ${k.name} | ${php(k.amount)} | ${pct(k.amount, split.wants)}% |`), `| **Total** | **${php(split.wants)}** | |`].join("\n") : "",
    "These are the kinds marked Discretionary in Settings, Categories.",
  ].filter(Boolean).join("\n\n");
}

const LEAD_FIRST = "Its first sentence is the answer: say it first, in your own words or as it is. Keep every table whole.";

/** The answer, or null when it is none of these questions. */
export function weighedAnswer(said: string, f: WeighedFacts): Weighed | null {
  const t = flat(said);
  if (!t || t.length > 160 || /\n|#\s*\d/.test(said)) return null;
  const tries: readonly (readonly [(t: string, f: WeighedFacts) => string | null, Weighed["screen"], string, string])[] = [
    [lateWords, "dashboard", "Dashboard", "They ask what happens if money comes late. Never say how much will come."],
    [lastsWords, "dashboard", "Dashboard", "They asked for a number of days: give the days first, both of them when there are two."],
    [savingsPayWords, "debt", "Debt", "They weigh paying a debt from savings. Give the verdict first, then the cost of waiting."],
    [neverWords, "insights", "Insights", ""],
    [paidWorthWords, "insights", "Insights", "Say plainly that net worth does not change, and why."],
    [monthBudgetWords, "budget", "Budget", "Say over or inside the budget first, with the sum."],
    [oneSentence, "insights", "Insights", "They asked for ONE sentence. Write exactly one sentence, no list, no table, nothing after it."],
    [lastMoneyWords, "dashboard", "Dashboard", "Tell them in order what to pay with it and what to live on."],
    [runningWords, "settings", "Settings, Categories", "Never call one of them a waste yourself: how much it is used is not on record."],
    [earnWords, "dashboard", "Dashboard", ""],
    [givenLeftWords, "dashboard", "Dashboard", "It is their own sum: give what is left, and nothing from the ledger."],
    [monthsToSaveWords, "insights", "Insights", "The number of months first."],
    [severalPaidWords, "dashboard", "Dashboard", "All of the bills they named are in it: never answer for one alone."],
    [severalStoppedWords, "settings", "Settings, Categories", "All of the ones they named are in it. Nothing is stopped: say so."],
    [costOfWaitingWords, "debt", "Debt", "Never give a rate or a sum for the late fee: none is on record."],
    [debtFreeWords, "debt", "Debt", "The number of months and the month first, then what could make it longer."],
    [onceOrManyWords, "insights", "Insights", ""],
    [goodMonthWords, "insights", "Insights", "The verdict first, then each check as it is."],
    [unusualWords, "insights", "Insights", "Keep the list whole. Never say why something was high unless it is written there."],
    [thatDayWords, "insights", "Insights", ""],
    [cashUseWords, "insights", "Insights", "Both halves of the question: what was withdrawn and what was paid in cash."],
    [partPaidWords, "debt", "Debt", "Say what would still be owed first."],
    [debtTimesWords, "debt", "Debt", "They asked how many times: the count first."],
    [lastDebtWords, "debt", "Debt", "The day first."],
    [oweHoldWords, "debt", "Debt", ""],
    [enoughForWords, "insights", "Insights", "Say yes or no first, held to what they usually spend on it."],
    [lastHeldWords, "insights", "Insights", "They asked for a day: the day first."],
    [cutForWords, "insights", "Insights", "Only the kinds listed are wants: never name another to cut."],
    [movedWords, "insights", "Insights", "Say the percent and the sum first."],
    [brokeWords, "insights", "Insights", "Keep the numbered list and its order, and be kind: these are facts, never a judgement."],
    [borrowedShareWords, "debt", "Debt", ""],
    [avoidFeesWords, "insights", "Insights", ""],
    [wantWords, "insights", "Insights", "Only the kinds listed are wants: never name another."],
  ];
  for (const [answer, screen, label, more] of tries) {
    const words = answer(t, f);
    if (words) return { words, screen, label, rules: `${LEAD_FIRST}${more ? ` ${more}` : ""}` };
  }
  return null;
}
