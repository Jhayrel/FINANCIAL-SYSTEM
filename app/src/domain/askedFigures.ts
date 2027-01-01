/**
 * Questions with one worked answer that no reader had: what is really
 * theirs, what a debt is made of, which plans safe to spend counts, income
 * and spending over two periods, why one kind went up or down, and whether a
 * figure for a kind is a lot by their own months.
 *
 * Each was in a note the owner left between September and December 2026.
 * Replayed on 28 December, each got a list of balances, one side of the
 * money, or no figure at all.
 */

import { comparedPeriods, type ComparedPeriods } from "./charts";
import type { Debt, DebtPosition } from "./debt";
import { MONTH_NAMES } from "./dates";
import { formatMoney, type Centavos } from "./money";
import { paysDebt, type PlanView } from "./planner";
import { costOf, incomeOf } from "./totals";
import type { IsoDate, Transaction } from "./types";

export type FigureAsk =
  | { readonly kind: "mine" }
  | { readonly kind: "debtMade"; readonly debt: Debt }
  | { readonly kind: "plansCounted" }
  | { readonly kind: "inAndOut"; readonly pair: ComparedPeriods }
  | { readonly kind: "kindChange"; readonly item: string; readonly pair: ComparedPeriods }
  | { readonly kind: "isMuch"; readonly item: string; readonly amount: Centavos }
  | { readonly kind: "today" }
  /** Whether the month running is worse, or only not over yet: `before` is the month it is held against. */
  | { readonly kind: "unfinished"; readonly before: string }
  | { readonly kind: "finishPlan"; readonly name: string; readonly by: IsoDate | null };

const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const naming = (text: string, names: readonly string[]): string[] =>
  names.filter((n) => n.trim().length > 1 && new RegExp(`(?<![\\w-])${esc(n.trim())}(?![\\w-])`, "i").test(text));

const INCOME = /\b(?:income|revenue|earn\w*|came\s+in|money\s+in|received|kita)\b/i;
const SPENT = /\b(?:spending|spent|spend|expenses?|went\s+out|money\s+out|gastos)\b/i;
const PERIOD_ONE = new RegExp(String.raw`\b(?:(?:this|last|previous|same)\s+(?:month|year|week)|(?:${MONTH_NAMES.join("|")})(?:\s+20\d{2})?)\b`, "i");
const PERIOD = new RegExp(PERIOD_ONE.source, "gi");
const REASON = /\b(?:explain|why|reason|what\s+chang\w*|what\s+made|what\s+caused|breakdown|difference)\b/i;
const MUCH = /^\s*(?:(?:and|so|but|ok(?:ay)?)\s+)*(?:is|was|would|are)\s+(?:it\s+(?:bad|ok|okay|normal)\s+(?:to\s+spend|if\s+i\s+spend)\s+)?(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s*(k)?\s+(?:pesos?\s+)?(?:on|for|of|in)\s+/i;
const JUDGED = /\b(?:bad|too\s+(?:much|high|big)|a\s+lot|much|high|normal|ok|okay|fine|good|reasonable|usual|excessive|overspending)\b/i;

export function readAskedFigure(said: string, ctx: { readonly asOf: IsoDate; readonly kinds: readonly string[]; readonly debts: readonly Debt[] }): FigureAsk | null {
  const text = said.trim();
  if (text.length > 220 || /\n/.test(text) || /^\s*\/\//.test(text)) return null;
  if (/\bmoney\b/i.test(text) && /\b(?:really|actually|truly)\s+mine\b|\bis\s+mine\b|\bmy\s+own\b/i.test(text) && /\?|^\s*how\b/i.test(text) && /\b(?:how\s+much|what)\b/i.test(text)) return { kind: "mine" };
  if (/\bplans?\b/i.test(text) && /\bsafe\s+to\s+spend\b/i.test(text) && /\b(?:which|what|are|is)\b/i.test(text) && /\b(?:count(?:ed|s)?|includ\w*|set\s+aside|held|part\s+of)\b/i.test(text)) return { kind: "plansCounted" };
  if (/\b(?:interest|charges?|fees?)\b/i.test(text) && /\bborrow\w*\b/i.test(text) && /\b(?:how\s+much|breakdown|split)\b/i.test(text) && !/\d/.test(text)) {
    const debt = [...ctx.debts].sort((a, b) => b.name.length - a.name.length).find((d) => d.kind === "payable" && naming(text, [d.name]).length > 0);
    if (debt) return { kind: "debtMade", debt };
  }
  // "How does today compare to a usual day": the same question, with no "higher" in it (28 December 2026).
  if (/\btoday\b[^.?]{0,20}\b(?:compared?|against|versus|vs\.?|next\s+to|beside)\b[^.?]{0,20}\b(?:usual|normal|average|typical|ordinary)\s+day\b/i.test(text)) return { kind: "today" };
  if (/\b(?:is|was|did|am)\b[^.?]*\btoday\b/i.test(text) && /\b(?:higher|lower|more|less|above|below|worse|better|different|normal)\b/i.test(text) && /\b(?:usual|normal|average|typical|ordinary)\s+(?:day|spending|daily)\b/i.test(text)) return { kind: "today" };
  if (new RegExp(String.raw`\b(?:this\s+month|${MONTH_NAMES[Number(ctx.asOf.slice(5, 7)) - 1] ?? "this month"})\b`, "i").test(text) && /\b(?:worse|bad|weak|low(?:er)?|behind|less|slow(?:er)?)\b/i.test(text) && /\b(?:not|isn'?t|still)\s+(?:just\s+)?(?:finished|over|done|complete|running|ended)\b/i.test(text)) {
    return { kind: "unfinished", before: monthAgainst(text, ctx.asOf) };
  }
  const finish = /\b(?:can|could|will)\s+(?:i|we)\s+(?:still\s+|be\s+able\s+to\s+)?(?:finish|complete|fund|cover|make|pay\s+for|pay|reach|do)\s+(?:my\s+|the\s+|that\s+)?(.{2,40}?)\s+plan\b/i.exec(text);
  if (finish) return { kind: "finishPlan", name: finish[1]!.trim(), by: byDay(text.slice(finish.index + finish[0].length), ctx.asOf) };
  const named = naming(text, ctx.kinds);
  const much = MUCH.exec(text);
  // A day or a meal is not held against whole months.
  if (much && JUDGED.test(text) && named.length === 1 && !/\b(?:today|tonight|yesterday|tomorrow|daily|per|each|every|a\s+(?:day|week|meal|kilo|liter|litre)|this\s+week|breakfast|lunch|dinner|snacks?|meal)\b/i.test(text)) {
    const amount = Number(much[1]!.replace(/,/g, "")) * (much[3] ? 1000 : 1) * 100 + (much[2] ? Number(much[2].padEnd(2, "0")) : 0);
    if (amount > 0) return { kind: "isMuch", item: named[0]!, amount };
  }
  if (INCOME.test(text) && SPENT.test(text) && named.length === 0) {
    // Two periods named, not two sides of one: "this month and last month", "this month and last year same month".
    const named = text.match(PERIOD)?.length ?? 0;
    const pair = named >= 2 ? (comparedPeriods(text, ctx.asOf) ?? comparedPeriods(`compare my spending ${text.slice(text.search(PERIOD_ONE))}`, ctx.asOf)) : null;
    if (pair) return { kind: "inAndOut", pair };
  }
  if (named.length === 1 && REASON.test(text) && !INCOME.test(text) && !/\b(?:budget|limit|allocation)\b/i.test(text)) {
    const pair = comparedPeriods(text, ctx.asOf);
    if (pair) return { kind: "kindChange", item: named[0]!, pair };
  }
  return null;
}

/** The month another one is held against: the one named beside it, else the month before. */
function monthAgainst(text: string, asOf: IsoDate): string {
  const here = Number(asOf.slice(5, 7)) - 1;
  const named = MONTH_NAMES.findIndex((m, i) => i !== here && new RegExp(`\\b${i === 4 ? "(?:vs\\.?|versus|and|with|than|to|against|in|of)\\s+may" : m}\\b`, "i").test(text));
  const [y, m] = named >= 0 ? [Number(asOf.slice(0, 4)) - (named > here ? 1 : 0), named + 1] : here === 0 ? [Number(asOf.slice(0, 4)) - 1, 12] : [Number(asOf.slice(0, 4)), here];
  return `${y}-${String(m).padStart(2, "0")}`;
}

/** "Before Christmas", "by January": the last day it can be done. Null when none is said. */
function byDay(text: string, asOf: IsoDate): IsoDate | null {
  const year = Number(asOf.slice(0, 4));
  if (/\b(?:christmas|pasko|xmas)\b/i.test(text)) return (asOf <= `${year}-12-25` ? `${year}-12-25` : `${year + 1}-12-25`) as IsoDate;
  const at = MONTH_NAMES.findIndex((m) => new RegExp(`\\b${m}\\b`, "i").test(text));
  if (at < 0) return null;
  const y = at + 1 > Number(asOf.slice(5, 7)) ? year : year + 1;
  // "Before January" is over by December 31; "by January" has all of January.
  const first = new Date(Date.UTC(y, /\bbefore\b/i.test(text) ? at : at + 1, 1));
  first.setUTCDate(0);
  return first.toISOString().slice(0, 10) as IsoDate;
}

/** What is left of what they hold once what is owed and what is other people's is taken out. */
export function mineWords(held: { readonly wallets: Centavos; readonly savings: Centavos }, positions: readonly DebtPosition[]): string {
  const all = held.wallets + held.savings;
  const owe = positions.filter((p) => p.debt.kind === "payable" && p.outstanding > 0);
  const theirs = positions.filter((p) => p.debt.kind !== "payable" && p.outstanding < 0);
  const passed = owe.filter((p) => p.debt.form === "pass-through");
  const borrowed = owe.filter((p) => !passed.includes(p)).reduce((s, p) => s + p.outstanding, 0);
  const forOthers = [...passed.map((p) => p.outstanding), ...theirs.map((p) => -p.outstanding)].reduce((s, v) => s + v, 0);
  const owed = positions.filter((p) => p.debt.kind !== "payable" && p.outstanding > 0).reduce((s, p) => s + p.outstanding, 0);
  const mine = all - borrowed - forOthers;
  const head =
    borrowed + forOthers === 0
      ? `**All of it: ${formatMoney(all)}.** You owe nothing and are holding nothing for anyone.`
      : mine > 0
        ? `**${formatMoney(mine)} of the ${formatMoney(all)} you hold is really yours.**`
        : `**None of it, once what you owe is taken out.** You hold ${formatMoney(all)} and ${formatMoney(borrowed + forOthers)} of it is owed or someone else's.`;
  return [
    head,
    [
      `- In your wallets: ${formatMoney(held.wallets)}`,
      `- In savings: ${formatMoney(held.savings)}`,
      ...(borrowed > 0 ? [`- Less what you owe: −${formatMoney(borrowed)} (${owe.filter((p) => !passed.includes(p)).slice(0, 4).map((p) => `${p.debt.name} ${formatMoney(p.outstanding)}`).join(", ")})`] : []),
      ...(forOthers > 0 ? [`- Less what you hold for others: −${formatMoney(forOthers)}`] : []),
    ].join("\n"),
    owed > 0 ? `${formatMoney(owed)} is also owed to you. It is not counted above, because it is not in your hands yet.` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** What a debt is made of: what was borrowed, and what borrowing it cost. */
export function debtMadeWords(p: DebtPosition): string {
  const cost = p.charged + p.interestPaid;
  const name = p.debt.name;
  if (p.drawn === 0 && cost === 0) return `Nothing has been borrowed on ${name} yet.`;
  const share = p.drawn > 0 ? Math.round((cost * 1000) / p.drawn) / 10 : 0;
  return [
    `**Since the first entry on ${name} you have borrowed ${formatMoney(p.drawn)}, and it has cost ${formatMoney(cost)} in interest and fees**${p.drawn > 0 ? `, ${share}% of what was borrowed` : ""}.`,
    [
      `- Borrowed: ${formatMoney(p.drawn)}`,
      `- Fees and interest the lender added to what you owe: ${formatMoney(p.charged)}`,
      `- Interest and fees you paid from a wallet: ${formatMoney(p.interestPaid)}`,
      `- Paid back: ${formatMoney(p.repaid)}`,
      ...(p.writtenOff > 0 ? [`- Waived: ${formatMoney(p.writtenOff)}`] : []),
    ].join("\n"),
    p.outstanding > 0 ? `You owe ${formatMoney(p.outstanding)} on it now.` : "You owe nothing on it now, so none of it is still to pay.",
  ].join("\n\n");
}

/** Which plans safe to spend holds money back for now, and which it does not, each with why. */
export function plansCountedWords(views: readonly PlanView[]): string {
  const open = views.filter((v) => v.state !== "paid" && v.state !== "skipped" && v.state !== "removed");
  if (open.length === 0) return "No plan is open, so none is counted in safe to spend.";
  const day = (v: PlanView): string => `${MONTH_NAMES[Number(v.plan.due.slice(5, 7)) - 1] ?? ""} ${v.plan.due.slice(0, 4)}`;
  const counted = open.filter((v) => v.counts);
  const not = open.filter((v) => !v.counts);
  const why = (v: PlanView): string => (paysDebt(v.plan) && !v.plan.setAside ? "the loan's own payment is held back already" : v.plan.dueKind === "none" || !/^20\d{2}/.test(v.plan.due) ? "it has no date yet" : v.goal && !v.goal.missing ? `it is saved in ${v.goal.name}` : v.left <= 0 ? "nothing is left to pay on it" : !v.plan.setAside ? "it is set to be left out" : `it is for ${day(v)}, so it counts from then`);
  return [
    counted.length === 0
      ? `**None of your ${open.length} open ${open.length === 1 ? "plan" : "plans"} is counted in safe to spend now.**`
      : `**${counted.length} of your ${open.length} open ${open.length === 1 ? "plan is" : "plans are"} counted, ${formatMoney(counted.reduce((s, v) => s + v.left, 0))} held back.**`,
    counted.length > 0 ? ["Counted:", ...counted.map((v) => `- ${v.plan.title}: ${formatMoney(v.left)}, ${v.words.charAt(0).toLowerCase()}${v.words.slice(1)}`)].join("\n") : "",
    not.length > 0 ? ["Not counted:", ...not.map((v) => `- ${v.plan.title}: ${formatMoney(v.left)}. ${why(v).charAt(0).toUpperCase()}${why(v).slice(1)}.`)].join("\n") : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

const within = (rows: readonly Transaction[], p: { readonly from: IsoDate; readonly to: IsoDate }): Transaction[] => rows.filter((t) => t.date >= p.from && t.date <= p.to);
const sumOf = (rows: readonly Transaction[], of: (t: Transaction) => Centavos): Centavos => rows.reduce((s, t) => s + of(t), 0);
const minus = (c: Centavos): string => (c < 0 ? `−${formatMoney(-c)}` : formatMoney(c));
const apart = (now: Centavos, was: Centavos): string => (now === was ? "the same" : `${formatMoney(Math.abs(now - was))} ${now > was ? "more" : "less"}`);

const signed = (c: Centavos): string => (c > 0 ? `+${formatMoney(c)}` : minus(c));
/** A period's name short enough to head a column on a phone. */
const head = (name: string): string => name.replace(/\s+so far,.*$/i, " so far").replace(/^the same days of (.+)$/i, "$1, same days");

/** What came in and what was spent, over two periods, one table. */
export function inAndOutWords(rows: readonly Transaction[], pair: ComparedPeriods): string {
  const [now, was] = [within(rows, pair.now), within(rows, pair.before)];
  const [inNow, inWas, outNow, outWas] = [sumOf(now, incomeOf), sumOf(was, incomeOf), sumOf(now, costOf), sumOf(was, costOf)];
  const empty = now.length === 0 ? pair.now.name : was.length === 0 ? pair.before.name : null;
  return [
    `**${pair.now.name.charAt(0).toUpperCase()}${pair.now.name.slice(1)}: ${formatMoney(inNow)} came in and ${formatMoney(outNow)} was spent**, ${inNow >= outNow ? `${formatMoney(inNow - outNow)} more in than out` : `${formatMoney(outNow - inNow)} more spent than came in`}.`,
    [
      `| | ${head(pair.now.name)} | ${head(pair.before.name)} | Change |`,
      "|---|---:|---:|---:|",
      `| Income | ${formatMoney(inNow)} | ${formatMoney(inWas)} | ${signed(inNow - inWas)} |`,
      `| Spent | ${formatMoney(outNow)} | ${formatMoney(outWas)} | ${signed(outNow - outWas)} |`,
      `| Left | ${minus(inNow - outNow)} | ${minus(inWas - outWas)} | ${signed(inNow - outNow - (inWas - outWas))} |`,
    ].join("\n"),
    empty ? `Nothing is recorded for ${empty}, so there is no real comparison: the gap is a gap in the records, not in the money.` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** One kind over two periods, and what made the difference: how many times, how much each time, and the largest. */
export function kindChangeWords(item: string, rows: readonly Transaction[], pair: ComparedPeriods): string {
  const of = (p: { from: IsoDate; to: IsoDate }): Transaction[] => within(rows, p).filter((t) => t.item.trim().toLowerCase() === item.trim().toLowerCase() && costOf(t) > 0);
  const [now, was] = [of(pair.now), of(pair.before)];
  const [a, b] = [sumOf(now, costOf), sumOf(was, costOf)];
  const head = `**${item} is ${apart(a, b)}**: ${formatMoney(a)} in ${pair.now.name}, against ${formatMoney(b)} in ${pair.before.name}.`;
  if (now.length === 0 || was.length === 0) return `${head}\n\n${now.length === 0 && was.length === 0 ? `Nothing was spent on ${item} in either.` : `There is nothing on ${item} in ${now.length === 0 ? pair.now.name : pair.before.name}.`}`;
  const [each, eachWas] = [Math.round(a / now.length), Math.round(b / was.length)];
  // The change split in two: how many times at the old price, and the price at the new count. The two add up to it.
  const byCount = (now.length - was.length) * eachWas;
  // A centavo lost to rounding the two averages is no change in price: the whole difference is how often.
  const samePrice = Math.abs(each - eachWas) <= 1 && now.length !== was.length;
  const byPrice = samePrice ? 0 : a - b - byCount;
  const byTimes = samePrice ? a - b : byCount;
  const biggest = (list: readonly Transaction[]): string =>
    [...list]
      .sort((x, y) => costOf(y) - costOf(x))
      .slice(0, 3)
      .map((t) => `${formatMoney(costOf(t))} on ${MONTH_NAMES[Number(t.date.slice(5, 7)) - 1]?.slice(0, 3) ?? ""} ${Number(t.date.slice(8, 10))}${t.description.trim() ? ` (${t.description.trim().slice(0, 40)})` : ""}`)
      .join("; ");
  const times = (n: number): string => (n === 1 ? "once" : `${n} times`);
  return [
    head,
    [
      `- How often: ${times(now.length)}, against ${times(was.length)}${byTimes === 0 ? "" : samePrice ? `. That is all of the ${formatMoney(Math.abs(byTimes))}` : `. That alone is ${formatMoney(Math.abs(byTimes))} ${byTimes > 0 ? "more" : "less"}`}`,
      `- Each time: ${formatMoney(each)} on average, ${samePrice ? "the same as before" : `against ${formatMoney(eachWas)}`}${byPrice === 0 ? "" : `. That is ${formatMoney(Math.abs(byPrice))} ${byPrice > 0 ? "more" : "less"}`}`,
      `- The largest now: ${biggest(now)}`,
      `- The largest then: ${biggest(was)}`,
    ].join("\n"),
    a === b ? "" : `${Math.abs(byCount) >= Math.abs(byPrice) ? `The main reason is how often: you bought it ${now.length > was.length ? "more" : "fewer"} times.` : `The main reason is the price each time: it was ${byPrice > 0 ? "higher" : "lower"}.`}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Whether a figure for a kind is a lot, by their own months and nobody else's. */
export function isMuchWords(item: string, amount: Centavos, rows: readonly Transaction[], asOf: IsoDate): string {
  const mine = rows.filter((t) => t.item.trim().toLowerCase() === item.trim().toLowerCase() && costOf(t) > 0);
  const here = asOf.slice(0, 7);
  const sofar = sumOf(mine.filter((t) => t.date.slice(0, 7) === here && t.date <= asOf), costOf);
  const at = Number(asOf.slice(0, 4)) * 12 + Number(asOf.slice(5, 7)) - 1;
  const months = [6, 5, 4, 3, 2, 1].map((back) => {
    const m = `${Math.floor((at - back) / 12)}-${String(((at - back) % 12) + 1).padStart(2, "0")}`;
    return { m, total: sumOf(mine.filter((t) => t.date.startsWith(m)), costOf) };
  });
  const name = (m: string): string => `${MONTH_NAMES[Number(m.slice(5, 7)) - 1] ?? ""} ${m.slice(0, 4)}`;
  const month = MONTH_NAMES[Number(here.slice(5, 7)) - 1] ?? "";
  const spent = months.filter((x) => x.total > 0);
  const recorded = sofar === amount ? "" : `Your entries have ${formatMoney(sofar)} of ${item} so far in ${month}, not ${formatMoney(amount)}.`;
  if (spent.length === 0) return [`Nothing was spent on ${item} in the six months before this one, so there is no usual month to hold ${formatMoney(amount)} against.`, recorded].filter(Boolean).join("\n\n");
  const sorted = [...months].sort((x, y) => x.total - y.total);
  const usual = Math.round((sorted[2]!.total + sorted[3]!.total) / 2);
  const top = sorted[5]!;
  const verdict =
    amount > top.total
      ? `**Yes, that is a lot for you.** ${formatMoney(amount)} on ${item} in a month is more than any of the last six months; the most was ${formatMoney(top.total)} in ${name(top.m)}.`
      : usual > 0 && amount * 100 > usual * 115
        ? `**It is on the high side.** ${formatMoney(amount)} on ${item} in a month is ${formatMoney(amount - usual)} more than a usual month, though ${name(top.m)} had ${formatMoney(top.total)}.`
        : `**No, that is about normal for you.** ${formatMoney(amount)} on ${item} in a month is within what your months usually take.`;
  return [
    verdict,
    `A usual month of ${item} is ${formatMoney(usual)}, the middle of ${name(months[0]!.m)} to ${name(months[5]!.m)}: ${months.map((x) => `${MONTH_NAMES[Number(x.m.slice(5, 7)) - 1]?.slice(0, 3) ?? ""} ${formatMoney(x.total)}`).join(", ")}.`,
    recorded,
  ]
    .filter(Boolean)
    .join("\n\n");
}

const BASED = /\b(?:based\s+(?:it|that|this|them)?\s*(?:on|from)|(?:which|what|the)\s+months?\s+(?:did\s+)?(?:you|it)\s+(?:used?|read|based)|where\s+(?:did|does)\s+(?:you\s+get\s+)?(?:that|this|it|the)\s*(?:number|figure|amount|estimate)?\s*(?:come\s+from)?|how\s+did\s+you\s+(?:get|compute|calculate|arrive|come\s+up))\b/i;
/** "Why that number? Show me the months you based it on": where an estimate came from. */
export const asksTheBasis = (said: string): boolean => said.length < 160 && !/\n/.test(said) && BASED.test(said) && /\b(?:months?|numbers?|figures?|amount|estimate|budget|that|this|it)\b/i.test(said);

/** What a month ahead is expected to cost, and what each part of it stands on. */
export interface Ahead {
  readonly name: string;
  readonly spending: Centavos;
  readonly billsSubs: Centavos;
  readonly total: Centavos;
  readonly low: Centavos;
  readonly high: Centavos;
  readonly income: Centavos;
  readonly debtDue: Centavos;
  readonly read: readonly string[];
}

const nameOf = (m: string): string => `${MONTH_NAMES[Number(m.slice(5, 7)) - 1] ?? ""} ${m.slice(0, 4)}`;

export function monthAheadWords(o: Ahead, planned: readonly { readonly title: string; readonly amount: Centavos }[]): string {
  const plans = planned.reduce((s, p) => s + p.amount, 0);
  const left = o.income - o.total - plans - o.debtDue;
  return [
    `**About ${formatMoney(o.total + plans)} in ${o.name}**${plans > 0 ? `, ${formatMoney(plans)} of it planned` : ""}.`,
    [
      `- Everyday spending: ${formatMoney(o.spending)}, a usual month${o.high > o.low ? `, and up to about ${formatMoney(o.high)} in a dear one` : ""}`,
      `- Bills and subscriptions: ${formatMoney(o.billsSubs)}`,
      ...planned.map((p) => `- ${p.title}, planned: ${formatMoney(p.amount)}`),
    ].join("\n"),
    `${o.debtDue > 0 ? `Debt payments of ${formatMoney(o.debtDue)} are due on top; they are not spending. ` : ""}A usual month brings in ${formatMoney(o.income)}, ${left >= 0 ? `which would leave about ${formatMoney(left)}` : `${formatMoney(-left)} short of all this`}.`,
    o.read.length > 0 ? `It is read from ${nameOf(o.read[0]!)} to ${nameOf(o.read[o.read.length - 1]!)}, each kind at its own usual month, so one odd month does not set it.` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** The months an estimate was read from, with what each one took. */
export function basisWords(o: Ahead, rows: readonly Transaction[]): string {
  if (o.read.length === 0) return `There are no whole months on record before ${o.name} yet, so nothing stands behind an estimate for it.`;
  const isBill = (t: Transaction): boolean => t.category === "Bills" || t.category === "Subscriptions";
  const table = o.read.map((m) => {
    const mine = rows.filter((t) => t.date.startsWith(m));
    const bills = sumOf(mine.filter(isBill), costOf);
    const all = sumOf(mine, costOf);
    return `| ${nameOf(m)} | ${formatMoney(all - bills)} | ${formatMoney(bills)} | ${formatMoney(sumOf(mine, incomeOf))} |`;
  });
  return [
    `**${o.name} is read from your own ${o.read.length === 1 ? "last whole month" : `last ${o.read.length} whole months`}**, ${nameOf(o.read[0]!)}${o.read.length > 1 ? ` to ${nameOf(o.read[o.read.length - 1]!)}` : ""}:`,
    ["| Month | Spending | Bills and subscriptions | Came in |", "|---|---:|---:|---:|", ...table].join("\n"),
    `From those, a usual month is ${formatMoney(o.spending)} of spending and ${formatMoney(o.billsSubs)} of bills and subscriptions: each kind at its middle month, so one odd month does not set it. What you planned or said is coming in is taken as you said it.`,
  ].join("\n\n");
}

/** "How much will I spend in January?", "what will next month cost me?". */
export const asksWhatAMonthTakes = (said: string): boolean =>
  said.length < 120 &&
  // "What do you think of my spending in November" is their view of a month, never what one will take.
  !/\bthink\s+(?:of|about)\b/i.test(said) &&
  !/\n|\d/.test(said.replace(/\b20\d{2}\b/g, "")) &&
  /^\s*(?:(?:so|and|ok(?:ay)?|then)[\s,]+)*(?:about\s+)?(?:how\s+much|what|magkano)\b[^.]{0,20}?\b(?:(?:will|would|am|might|do\s+you\s+think)\b[^.]{0,24}\b(?:spend|spending|cost)\b|magagastos)/i.test(said) &&
  !/\b(?:if|on|for\s+(?:my|the)|allocat\w*|limit|left|can\s+i|should)\b/i.test(said.replace(/\bon\s+(?:average|the\s+whole)\b/gi, ""));

const dayName = (d: IsoDate): string => `${MONTH_NAMES[Number(d.slice(5, 7)) - 1] ?? ""} ${Number(d.slice(8, 10))}, ${d.slice(0, 4)}`;

/** Today against a usual day. */
export function todayWords(rows: readonly Transaction[], asOf: IsoDate, usualDay: Centavos): string {
  const today = rows.filter((t) => t.date === asOf && costOf(t) > 0);
  const spent = sumOf(today, costOf);
  const month = rows.filter((t) => t.date.slice(0, 7) === asOf.slice(0, 7) && t.date <= asOf);
  const perDay = Math.round(sumOf(month, costOf) / Number(asOf.slice(8, 10)));
  const head =
    spent === 0
      ? `**Lower: nothing is spent today so far.** A usual day is about ${formatMoney(usualDay)}.`
      : `**${spent > usualDay ? "Higher" : spent < usualDay ? "Lower" : "The same"}: ${formatMoney(spent)} today so far, against about ${formatMoney(usualDay)} on a usual day**, ${apart(spent, usualDay)}.`;
  const list = [...today].sort((a, b) => costOf(b) - costOf(a)).slice(0, 4).map((t) => `- ${t.item || t.type}${t.description.trim() ? `, ${t.description.trim().slice(0, 40)}` : ""}: ${formatMoney(costOf(t))}`);
  return [head, list.length > 0 ? list.join("\n") : "", `This month has gone at ${formatMoney(perDay)} a day so far. Today is not over, so it can still rise.`].filter(Boolean).join("\n\n");
}

/** Whether a month still running is behind the one it is held against, day for day, and what the rest of it has to bring. */
export function unfinishedWords(rows: readonly Transaction[], asOf: IsoDate, before: string): string {
  const here = asOf.slice(0, 7);
  const day = asOf.slice(8, 10);
  const days = new Date(Date.UTC(Number(here.slice(0, 4)), Number(here.slice(5, 7)), 0)).getUTCDate();
  const now = rows.filter((t) => t.date.startsWith(here) && t.date <= asOf);
  const whole = rows.filter((t) => t.date.startsWith(before));
  const same = whole.filter((t) => t.date.slice(8, 10) <= day);
  const name = nameOf(before);
  const mine = MONTH_NAMES[Number(here.slice(5, 7)) - 1] ?? "This month";
  if (whole.length === 0) return `Nothing is recorded for ${name}, so ${mine} has nothing to be held against.`;
  const [inNow, inSame, inAll] = [sumOf(now, incomeOf), sumOf(same, incomeOf), sumOf(whole, incomeOf)];
  const left = days - Number(day);
  const behind = inNow < inSame;
  const head = left === 0
    ? `**${mine} is over, and ${inNow < inAll ? "it brought in less" : "it brought in no less"} than ${name}.**`
    : behind
      ? `**${mine}'s income is behind, not only unfinished.** By day ${Number(day)}, ${name} had brought in ${formatMoney(inSame)}; ${mine} has ${formatMoney(inNow)}, ${apart(inNow, inSame)}.`
      : inNow >= inAll
        ? `**No, ${mine} is not worse in income.** It has already brought in ${formatMoney(inNow)}, ${inNow === inAll ? "as much as" : `${formatMoney(inNow - inAll)} more than`} all of ${name}, with ${left} ${left === 1 ? "day" : "days"} to go.`
        : `**${mine} is just not finished yet, not worse.** By day ${Number(day)} it has ${formatMoney(inNow)}, ${inNow === inSame ? "the same as" : `${formatMoney(inNow - inSame)} more than`} ${name} had by then.`;
  return [
    head,
    [
      `| | ${mine} so far | ${name}, same days | All of ${name} |`,
      "|---|---:|---:|---:|",
      `| Income | ${formatMoney(inNow)} | ${formatMoney(inSame)} | ${formatMoney(inAll)} |`,
      `| Spent | ${formatMoney(sumOf(now, costOf))} | ${formatMoney(sumOf(same, costOf))} | ${formatMoney(sumOf(whole, costOf))} |`,
    ].join("\n"),
    left > 0 && inNow < inAll ? `There are ${left} ${left === 1 ? "day" : "days"} left. To match ${name}, ${formatMoney(inAll - inNow)} more has to come in.` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Whether a plan can still be paid by a day, from what is free now and what a usual month leaves. */
export function finishPlanWords(
  name: string,
  by: IsoDate | null,
  views: readonly PlanView[],
  asOf: IsoDate,
  money: { readonly free: Centavos; readonly income: Centavos; readonly costs: Centavos },
): string {
  const open = views.filter((v) => v.state !== "paid" && v.state !== "skipped" && v.state !== "removed");
  const plain = (s: string): string => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  const v = open.find((p) => plain(p.plan.title) === plain(name)) ?? open.find((p) => plain(p.plan.title).includes(plain(name)) || plain(name).includes(plain(p.plan.title)));
  if (!v) return `**There is no open ${name} plan on the Planner.** ${open.length > 0 ? `Open ones: ${open.slice(0, 6).map((p) => p.plan.title).join(", ")}.` : "Nothing is planned yet."} To plan it, say it with its amount and its day, such as "plan ${name.toLowerCase()} 1,500 by the 20th".`;
  const dated = /^20\d{2}/.test(v.plan.due) && v.plan.dueKind !== "none";
  const day = by ?? (dated ? v.plan.due : null);
  // The money held back for it already, when it counts now, is there for it.
  const free = Math.max(0, money.free) + (v.counts ? v.left : 0);
  const spare = money.income - money.costs;
  const lines = [`- Left to pay: ${formatMoney(v.left)}${v.paid > 0 ? `, after ${formatMoney(v.paid)} paid` : ""}`, `- Free to use now: ${formatMoney(free)}`, `- A usual month brings ${formatMoney(money.income)} and takes ${formatMoney(money.costs)}, ${spare >= 0 ? `leaving ${formatMoney(spare)}` : `${formatMoney(-spare)} short`}`];
  const until = day ? (Number(day.slice(0, 4)) - Number(asOf.slice(0, 4))) * 12 + Number(day.slice(5, 7)) - Number(asOf.slice(5, 7)) : 0;
  const reach = free + Math.max(0, spare) * Math.max(0, until);
  const need = v.left - free;
  const head =
    need <= 0
      ? `**Yes. ${v.plan.title} can be paid now**, with ${formatMoney(free - v.left)} to spare.`
      : reach >= v.left
        ? `**Yes, by ${dayName(day!)}, if the months go as usual.** It takes ${formatMoney(Math.ceil(need / Math.max(1, until)))} set aside in each of the ${until === 1 ? "month" : `${until} months`} before it.`
        : `**Not ${day ? `by ${dayName(day)}` : "from what is free now"}, as things stand.** It is ${formatMoney(v.left - reach)} short.`;
  const slow = need > 0 && reach < v.left && spare > 0 ? `At a usual month's ${formatMoney(spare)}, it takes ${Math.ceil(need / spare)} ${Math.ceil(need / spare) === 1 ? "month" : "months"} to have it. Money that comes in on top gets there sooner.` : "";
  return [head, lines.join("\n"), slow].filter(Boolean).join("\n\n");
}
