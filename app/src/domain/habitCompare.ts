/**
 * "If nothing changes and I have 30k now, compare it with if I change."
 *
 * The owner, 22 December 2026, asked whether a bigger income helps without
 * discipline, asked twice for the numbers, and got today's safe to spend:
 * "the reasoning i am looking for a proper comparison but it struggles".
 *
 * Both sides come from their own full months. The same habits: the share of
 * what came in that went out, on the new income. A change: the split they
 * set out in the conversation when there is one, or else spending held at
 * today's pesos with the rest kept on payday. Nothing here is a guess about
 * them, and nothing is entered or planned.
 */

import type { Chart, ChartRow } from "./charts";
import { MONTH_NAMES, addDays } from "./dates";
import type { IncomePlan } from "./incomePlan";
import type { Centavos } from "./money";
import { costOf, incomeOf } from "./totals";
import type { IsoDate, Transaction } from "./types";

const FIGURE = /(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k\b)?/gi;
const PAY = /\b(?:income|salary|sahod|sweldo|earn(?:ing|ed|s)?|pay|kita|allowance|raise[ds]?|per\s+month|a\s+month|monthly)\b/i;
const CHANGE =
  /\bnothing\b[^.?!]{0,25}\bchang|\b(?:do(?:es)?\s*n'?t|dont|not|never|if\s+i(?:\s+(?:will|would|do|did|really|finally|actually))?)\s+change\b|\b(?:same|current|old|present|usual)\s+(?:spending\s+)?habits?\b|\bdisciplin\w*\b|\bstay(?:s|ed)?\s+the\s+same\b|\bkeep\s+(?:my|the\s+same)\s+(?:habits?|spending|ways)\b|\bchang(?:e|ing)\s+my\s+(?:habits?|spending|ways)\b|\bmagbabago\b/i;
const COMPARES = /\b(?:compar\w+|analy[sz]\w*|versus|vs|difference|scenario|even\s+(?:if|with|though)|what\s+(?:will|would|happens?)|nothing)\b/i;
const FOLLOWS = /\b(?:detail\w*|analy[sz]\w*|numbers?|figures?|calculations?|comput\w*|math|break\s*down|table|graph|chart|visual\w*|compar\w*|explain|longer|years?|months?|show\s+me|side\s+by\s+side)\b/i;
/** A subject of its own: never carried on as this one. */
const OTHER_SUBJECT = /\b(?:budget|safe\s+to\s+spend|entr(?:y|ies)|wallets?|balance|cash|gcash|maya|debts?|loan|bills?|subscriptions?|plan(?:s|ner)?|allocations?|statement|pdf|csv|receipt|spent|bought|paid|today|yesterday|this\s+month|last\s+month|this\s+year)\b/i;

/** The income imagined: "30k", "an income of 30,000". Five thousand a month at least, and never a year or a price beside a thing. */
function incomeImagined(text: string, alone = false): Centavos | null {
  if (!alone && !PAY.test(text)) return null;
  const all = [...text.matchAll(FIGURE)]
    .map((m) => ({ n: Number((m[1] ?? "0").replace(/,/g, "")) * (m[2] ? 1000 : 1), k: Boolean(m[2]) }))
    .filter((x) => Number.isFinite(x.n) && x.n >= 5000 && x.n <= 5_000_000 && !(Number.isInteger(x.n) && x.n >= 1990 && x.n <= 2100 && !x.k));
  return all.length > 0 ? Math.round((all.find((x) => x.k) ?? all[0]!).n * 100) : null;
}

export interface HabitAsk {
  readonly income: Centavos;
  /** "A detailed analysis", "try putting numbers": their own months and every calculation, not the same answer again. */
  readonly detail: boolean;
}

/** Whether this message asks for it, by itself or as the next line of the same talk. `before`: their messages before it, newest first. */
export function readHabitCompare(text: string, before: readonly string[] = []): HabitAsk | null {
  const past = before.filter((t) => !/^\s*\/\//.test(t)).slice(0, 6);
  const opens = (t: string, at: number): Centavos | null => {
    if (!CHANGE.test(t)) return null;
    const here = incomeImagined(t);
    if (here !== null) return COMPARES.test(t) || /\b(?:if|kung|kapag|pag)\b/i.test(t) ? here : null;
    if (!(COMPARES.test(t) && /\b(?:if|kung|kapag|pag)\b/i.test(t))) return null;
    for (const p of past.slice(at)) {
      const said = incomeImagined(p);
      if (said !== null) return said;
    }
    return null;
  };
  const own = opens(text, 0);
  if (own !== null) return { income: own, detail: /\b(?:detail\w*|numbers?|figures?|calculations?|comput\w*|math|break\s*down)\b/i.test(text) };
  if (text.trim().split(/\s+/).length > 16 || OTHER_SUBJECT.test(text)) return null;
  const bare = /^\s*(?:and\s+|so\s+|how\s+about|what\s+about|what\s+if|if|at|with|make\s+it)*\s*(?:it'?s\s+|its\s+|i\s+(?:have|get|earn)\s+|only\s+|like\s+)*(?:₱|php\s*)?\d[\d,.]*\s*k?\s*(?:a\s+month|per\s+month|monthly|instead|only|pesos?)?[\s?.!]*$/i.test(text);
  if (!FOLLOWS.test(text) && !bare) return null;
  for (let i = 0; i < Math.min(past.length, 4); i += 1) {
    const t = past[i]!;
    const opened = opens(t, i + 1);
    if (opened !== null) return bare ? { income: incomeImagined(text, true) ?? opened, detail: false } : { income: opened, detail: true };
    if (OTHER_SUBJECT.test(t) || (!FOLLOWS.test(t) && t.trim().split(/\s+/).length > 6)) return null;
  }
  return null;
}

export interface PayGoal {
  readonly income: Centavos;
  readonly label: string;
  readonly price: Centavos;
}

const NUM = String.raw`(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k\b)?`;
const PAY_FIGURE = [
  new RegExp(String.raw`\b(?:earn(?:ing|ed|s)?|salary|income|sahod|sweldo|kita|allowance|making|paid|pay)\b(?!\s+(?:for|off)\b)[^.?!\d₱]{0,24}${NUM}(?!\s*(?:phone|laptop|car|months?|years?|days?)\b)`, "i"),
  new RegExp(String.raw`${NUM}\s*(?:pesos?\s*)?(?:(?:a|per|every|each|/)\s*(?:month|mo)\b|monthly\b|(?:na\s+)?(?:salary|income|sahod|sweldo)\b)`, "i"),
];
const BUYS = /\b(?:afford|buy|bilhin|makabili|get|reach|save(?:\s+up)?\s+for|how\s+long|when\s+(?:can|will)|kaya|able\s+to)\b/i;
const IMAGINED = /\b(?:if|once|when|kung|kapag|pag|suppose|assuming|start(?:ed|ing|s)?|with)\b/i;

const pesos = (n: string, k: string | undefined): Centavos => Math.round(Number(n.replace(/,/g, "")) * (k ? 1000 : 1) * 100);

/** The pay named in a sentence, and the sentence without it. */
function payIn(text: string): { readonly income: Centavos; readonly rest: string } | null {
  for (const re of PAY_FIGURE) {
    const m = re.exec(text);
    const income = m?.[1] ? pesos(m[1], m[2]) : 0;
    if (m && income >= 500_000) return { income, rest: `${text.slice(0, m.index)} , ${text.slice(m.index + m[0].length)}` };
  }
  return null;
}

/** "New camera worth 30k", "a 45k laptop", "a bike that costs 20,000": one thing and its price. */
function thingIn(text: string): { readonly label: string; readonly price: Centavos } | null {
  const name = String.raw`((?:[a-z][a-z0-9'-]*\s+){0,4}?[a-z][a-z0-9'-]*)`;
  const lead = String.raw`(?:afford|buy|get|reach|for|bilhin|about)\s+(?:to\s+(?:buy|get)\s+)?(?:ang|a|an|the|my|that|this)?\s*(?:brand\s+)?(?:new\s+)?`;
  const after = new RegExp(String.raw`\b${lead}${name}\s*(?:,\s*)?(?:worth|for|at|that\s+(?:is|costs?)|which\s+(?:is|costs?)|costing|costs?|is|na|=|\()\s*(?:around\s+|about\s+)?${NUM}`, "i").exec(text);
  const before = new RegExp(String.raw`\b(?:a|an|the|my|that|this|new|worth)?\s*${NUM}(?:\s*pesos?)?\s+(?:worth\s+of\s+)?(?!a\b|per\b|month|pesos?\b|if\b|in\b|with\b|and\b|or\b|to\b|when\b|once\b)([a-z][a-z0-9'-]*(?:\s+(?!if\b|when\b|once\b|with\b|in\b|a\b|and\b|by\b)[a-z][a-z0-9'-]*)?)`, "i").exec(text);
  const [label, price] = after?.[1] && after[2] ? [after[1], pesos(after[2], after[3])] : before?.[1] && before[3] ? [before[3], pesos(before[1], before[2])] : ["", 0];
  return label && price >= 50_000 ? { label: label.trim(), price } : null;
}

/**
 * "Can I afford a new phone worth 45k if I start earning 30k a month?": a
 * thing against a pay to come. It was answered from today's wallets (owner,
 * 22 December 2026). A follow-up may change only one of the two: "what if I
 * earn 40k", "what about a 20k tablet".
 */
export function readPayGoal(text: string, before: readonly string[] = []): PayGoal | null {
  const whole = (t: string): PayGoal | null => {
    if (!BUYS.test(t) || !IMAGINED.test(t)) return null;
    const pay = payIn(t);
    const thing = pay ? thingIn(pay.rest) : null;
    return pay && thing ? { income: pay.income, ...thing } : null;
  };
  const own = whole(text);
  if (own) return own;
  if (text.trim().split(/\s+/).length > 14 || !/^\s*(?:and|but|so|ok|okay|then|what|how|if|paano|kung)\b/i.test(text) || OTHER_SUBJECT.test(text)) return null;
  for (const t of before.slice(0, 3)) {
    const asked = whole(t);
    if (!asked) continue;
    const pay = payIn(text);
    if (pay) return { ...asked, income: pay.income };
    const thing = thingIn(text);
    return thing ? { income: asked.income, ...thing } : null;
  }
  return null;
}

/** A thing against a pay to come: when it is reached, both ways, and what stands today. */
export function payGoalWords(h: HabitCompare, goal: PayGoal, wallets: Centavos, money: (c: Centavos) => string): string {
  const thing = `${/^(?:a|an|the|my)\b/i.test(goal.label) ? "" : "the "}${goal.label}`;
  const months = (kept: Centavos): number => Math.ceil(goal.price / Math.max(1, kept));
  const said = (n: number): string => `${n} ${n === 1 ? "month" : "months"}`;
  const today = wallets >= goal.price ? `Your spending wallets hold ${money(wallets)} today, before what is due.` : `Today it cannot come from your spending wallets: they hold ${money(wallets)}.`;
  const habit = `Over ${span(h)}, ${percent(h.wentOut, h.cameIn)} of what came in went out, about ${money(h.usualOut)} a month on average, big one-off buys included.`;
  if (h.change.kept <= 0) {
    return [
      `**Not on ${money(goal.income)} a month, as you spend now.** An average month already costs ${money(h.usualOut)}, so nothing would be left for ${thing} at ${money(goal.price)}.`,
      "",
      `- ${habit}`,
      `- ${today}`,
      `- It starts to work only when a month costs less than ${money(goal.income)}. Keeping ${money(100_000)} a month would take ${said(months(100_000))}.`,
    ].join("\n");
  }
  const n = months(h.change.kept);
  return [
    `**Yes, on ${money(goal.income)} a month: about ${said(n)} after that pay starts, if your spending does not grow with it.**`,
    "",
    `| On ${money(goal.income)} a month | Same habits | You change |`,
    "| --- | ---: | ---: |",
    `| Goes out a month | ${money(h.same.out)} | ${money(h.change.out)} |`,
    `| Kept a month | ${money(h.same.kept)} | ${money(h.change.kept)} |`,
    `| Until ${money(goal.price)} | ${h.same.kept > 0 ? said(months(h.same.kept)) : "Never"} | ${said(n)} |`,
    "",
    `- ${habit}`,
    `- **You change** means ${h.change.by === "split" ? "the split you set out here, with its funds and savings put toward it" : "spending stays where it is now, and the rest is kept on payday"}.`,
    `- ${today}`,
  ].join("\n");
}

export interface HabitCompare {
  readonly income: Centavos;
  readonly from: IsoDate;
  readonly to: IsoDate;
  /** Their full months, oldest first: what the shares are read from. */
  readonly months: readonly { readonly name: string; readonly cameIn: Centavos; readonly wentOut: Centavos }[];
  readonly detail: boolean;
  readonly cameIn: Centavos;
  readonly wentOut: Centavos;
  /** What a usual month costs now. */
  readonly usualOut: Centavos;
  readonly same: { readonly out: Centavos; readonly kept: Centavos };
  readonly change: { readonly out: Centavos; readonly kept: Centavos; readonly by: "split" | "pesos" | "cut" };
  readonly goals: readonly { readonly label: string; readonly amount: Centavos }[];
  /** Where a usual month goes now, largest first. */
  readonly top: readonly { readonly label: string; readonly amount: Centavos }[];
}

const SAVED = /\b(?:set\s*aside|sav(?:e|ings?)|ipon|invest\w*|emergency|fund|aside|goal)\b/i;

/**
 * The full months kept without a break, newest first, up to a year of them:
 * what came in and what went out, one-off buys and all. Six were not enough:
 * money that arrives in one month pays for the ones after it, so a short run
 * read as spending a third more than ever came in.
 */
export function keptMonths(transactions: readonly Transaction[], asOf: IsoDate): { readonly month: string; readonly cameIn: Centavos; readonly wentOut: Centavos }[] {
  const byMonth = new Map<string, { in: Centavos; out: Centavos }>();
  const thisMonth = asOf.slice(0, 7);
  for (const t of transactions) {
    const m = t.date.slice(0, 7);
    if (m >= thisMonth) continue;
    const at = byMonth.get(m) ?? { in: 0, out: 0 };
    byMonth.set(m, { in: at.in + incomeOf(t), out: at.out + costOf(t) });
  }
  const used: { month: string; cameIn: Centavos; wentOut: Centavos }[] = [];
  for (let m = monthBefore(thisMonth); used.length < 12; m = monthBefore(m)) {
    const v = byMonth.get(m);
    if (!v || (v.in === 0 && v.out === 0)) break;
    used.push({ month: m, cameIn: v.in, wentOut: v.out });
  }
  return used;
}

export function habitCompare(ask: HabitAsk, transactions: readonly Transaction[], asOf: IsoDate, split: IncomePlan | null = null): HabitCompare | null {
  const thisMonth = asOf.slice(0, 7);
  const used = keptMonths(transactions, asOf).map((m): [string, { in: Centavos; out: Centavos }] => [m.month, { in: m.cameIn, out: m.wentOut }]);
  if (used.length < 2 || !used.some(([, v]) => v.in > 0)) return null;
  const cameIn = used.reduce((s, [, v]) => s + v.in, 0);
  const wentOut = used.reduce((s, [, v]) => s + v.out, 0);
  const keys = new Set(used.map(([m]) => m));
  const usualOut = Math.round(wentOut / used.length);
  // No more than all of it can go out month after month, whatever the share was.
  const sameOut = Math.min(ask.income, Math.round((ask.income * wentOut) / cameIn));
  const planned = split && split.income === ask.income && split.parts.length >= 2 ? split : null;
  const changeOut = planned ? planned.parts.filter((p) => !SAVED.test(p.label)).reduce((s, p) => s + p.amount, 0) : Math.min(usualOut, ask.income);
  const kinds = new Map<string, Centavos>();
  for (const t of transactions) {
    if (!keys.has(t.date.slice(0, 7))) continue;
    const cost = costOf(t);
    if (cost <= 0 || !t.item.trim()) continue;
    kinds.set(t.item, (kinds.get(t.item) ?? 0) + cost);
  }
  const first = used[used.length - 1]![0];
  return {
    income: ask.income,
    from: `${first}-01`,
    to: addDays(`${thisMonth}-01`, -1),
    months: [...used].reverse().map(([m, v]) => ({ name: `${MONTH_NAMES[Number(m.slice(5, 7)) - 1] ?? ""}${first.slice(0, 4) === thisMonth.slice(0, 4) ? "" : ` ${m.slice(0, 4)}`}`, cameIn: v.in, wentOut: v.out })),
    detail: ask.detail,
    cameIn,
    wentOut,
    usualOut,
    same: { out: sameOut, kept: ask.income - sameOut },
    change: { out: changeOut, kept: ask.income - changeOut, by: planned ? "split" : usualOut >= ask.income ? "cut" : "pesos" },
    goals: planned ? [...planned.goals].sort((a, b) => a.amount - b.amount) : [],
    top: [...kinds.entries()].map(([label, amount]) => ({ label, amount: Math.round(amount / used.length) })).sort((a, b) => b.amount - a.amount).slice(0, 4),
  };
}

function monthBefore(ym: string): string {
  return addDays(`${ym}-01`, -1).slice(0, 7);
}

const span = (h: HabitCompare): string => {
  const name = (d: IsoDate): string => MONTH_NAMES[Number(d.slice(5, 7)) - 1] ?? "";
  const [a, b] = [h.from.slice(0, 4), h.to.slice(0, 4)];
  return `${name(h.from)}${a === b ? "" : ` ${a}`} to ${name(h.to)} ${b}`;
};

const percent = (part: Centavos, whole: Centavos): string => `${Math.round((part * 1000) / Math.max(1, whole)) / 10}%`;

/** The comparison said and laid out: the answer when no model is on, and the figures the model explains. */
export function habitCompareWords(h: HabitCompare, money: (c: Centavos) => string): string {
  const gap = h.change.kept - h.same.kept;
  const row = (label: string, a: Centavos, b: Centavos): string => `| ${label} | ${money(a)} | ${money(b)} |`;
  const own = `Over ${span(h)}, ${money(h.cameIn)} came in and ${money(h.wentOut)} went out: **${percent(h.wentOut, h.cameIn)}** of it, about ${money(h.usualOut)} a month on average, big one-off buys included.${
    h.wentOut > h.cameIn ? " The part above what came in was paid from money you had kept, or borrowed." : ""
  }`;
  const months = [`**Your own months${h.months.some((m) => /\d/.test(m.name)) ? "" : `, ${h.to.slice(0, 4)}`}**`, "", "| Month | Came in | Went out | Left |", "| --- | ---: | ---: | ---: |", ...h.months.map((m) => `| ${m.name} | ${money(m.cameIn)} | ${money(m.wentOut)} | ${money(m.cameIn - m.wentOut)} |`), `| Together | ${money(h.cameIn)} | ${money(h.wentOut)} | ${money(h.cameIn - h.wentOut)} |`];
  if (h.change.by === "cut") {
    return [
      `**${money(h.income)} a month does not cover an average month now.** More than that already goes out, so on the same habits nothing is kept, and the change has to start with spending less.`,
      "",
      own,
      "",
      `- An average month costs ${money(h.usualOut)}, ${money(h.usualOut - h.income)} more than ${money(h.income)}`,
      "- Only what is cut past that is kept",
      ...(h.top.length > 0 ? ["", "**Where an average month goes now**, which is where the cut is", ...h.top.map((t) => `- ${t.label}: ${money(t.amount)}`)] : []),
      ...(h.detail ? ["", ...months] : []),
    ].join("\n");
  }
  const lead =
    h.same.kept <= Math.round(h.income / 10)
      ? `**${h.same.kept <= 0 ? "Nothing would be left" : "Almost nothing would change"} on more pay alone.** The difference is what you do with it: ${money(gap)} a month.`
      : `**More pay helps either way, and a change adds ${money(gap)} a month to it.**`;
  const out = [
    lead,
    "",
    own,
    "",
    `| On ${money(h.income)} a month | Same habits | You change |`,
    "| --- | ---: | ---: |",
    row("Goes out a month", h.same.out, h.change.out),
    row("Kept a month", h.same.kept, h.change.kept),
    row("After 3 months", h.same.kept * 3, h.change.kept * 3),
    row("After 6 months", h.same.kept * 6, h.change.kept * 6),
    row("After a year", h.same.kept * 12, h.change.kept * 12),
    "",
    `**Same habits** means ${h.wentOut >= h.cameIn ? "all" : percent(h.wentOut, h.cameIn)} of what comes in still goes out. **You change** means ${
      h.change.by === "split" ? "the split you set out here, with its funds and savings kept" : `spending stays at the ${money(h.usualOut)} a month it is now, and the rest is moved to savings on payday`
    }.`,
  ];
  if (h.detail) {
    out.push(
      "",
      ...months,
      "",
      "**How each figure is worked out**",
      `- The share that goes out: ${money(h.wentOut)} ÷ ${money(h.cameIn)} = ${percent(h.wentOut, h.cameIn)}`,
      `- An average month: ${money(h.wentOut)} ÷ ${h.months.length} months = ${money(h.usualOut)}`,
      `- Same habits: ${money(h.income)} − ${money(h.same.out)} = ${money(h.same.kept)} kept a month`,
      `- You change: ${money(h.income)} − ${money(h.change.out)} = ${money(h.change.kept)} kept a month, × 12 = ${money(h.change.kept * 12)} after a year`,
    );
  }
  if (h.goals.length > 0) {
    const howLong = (amount: Centavos, kept: Centavos): string => (kept > 0 ? `${Math.ceil(amount / kept)} ${Math.ceil(amount / kept) === 1 ? "month" : "months"}` : "never");
    out.push("", "**What you want to reach, one at a time**");
    for (const g of h.goals.slice(0, 6)) out.push(`- ${g.label}, ${money(g.amount)}: ${howLong(g.amount, h.change.kept)} if you change, ${howLong(g.amount, h.same.kept)} on the same habits`);
  }
  if (h.top.length > 0) {
    out.push("", "**Where an average month goes now**, which is where a change is made", ...h.top.map((t) => `- ${t.label}: ${money(t.amount)}`));
  }
  return out.join("\n");
}

export function habitCompareWorked(h: HabitCompare, money: (c: Centavos) => string): string {
  if (h.change.by === "cut") return `The comparison they asked for, worked out by the app from their own full months. Every figure is right: use them as they are, do no sums of your own, and add no Entry, Plan or Budget line. Never answer it with safe to spend or today's balance.\n\n${habitCompareWords(h, money)}`;
  return [
    `The comparison they asked for, worked out by the app from their own full months: an imagined ${money(h.income)} a month, on the same habits and with a change. Every figure is right: use them as they are, do no sums of your own, and add no Entry, Plan or Budget line.`,
    `Answer in this order: one sentence that answers them straight (does more pay change anything by itself); the table exactly as given${h.detail ? ", then their own months and how each figure is worked out, because they asked for the numbers" : ""}; what in their own months makes the difference, by name and amount; two or three things to do on payday, with the amounts given here. This is about months, so never answer it with safe to spend, today's balance or this month's budget. Be honest and kind: it is about their habits.`,
    "",
    habitCompareWords(h, money),
  ].join("\n");
}

/** What is kept after 3, 6 and 12 months, both ways side by side. */
export function habitCompareChart(h: HabitCompare, money: (c: Centavos) => string): Chart | null {
  if (h.change.kept <= 0) return null;
  const points = [3, 6, 12];
  const top = Math.max(1, ...points.flatMap((n) => [h.change.kept * n, h.same.kept * n]));
  const rows: ChartRow[] = points.map((n) => ({
    label: n === 12 ? "After a year" : `After ${n} months`,
    value: Math.max(0, h.change.kept * n),
    share: Math.max(0, h.change.kept * n) / top,
    count: 0,
    previous: Math.max(0, h.same.kept * n),
    previousShare: Math.max(0, h.same.kept * n) / top,
  })) as ChartRow[];
  return {
    title: `Kept on ${money(h.income)} a month`,
    // By what each row is, not by month: a chart over time is placed under any heading that says "months".
    by: "item",
    kind: "bars",
    rows,
    total: Math.max(0, h.change.kept * 12),
    othersCount: 0,
    direction: "revenue",
    fromAnswer: true,
    against: { name: "Same habits", now: "If you change, after a year", total: Math.max(0, h.same.kept * 12) },
  };
}
