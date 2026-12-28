/**
 * A month laid out on the money that is expected in it.
 *
 * Asked for on 24 December 2026: help with a month that has no salary in it,
 * only an allowance and the same again for tuition. One figure was read, the
 * tuition was left out, and the picture was of a usual month nobody could
 * pay for. It took six more messages to get to where the money goes. So the
 * money said to be coming is read part by part, everything already due in
 * that month is taken off it in the order it is due, and what is left is
 * given to what the owner needs first.
 *
 * Nothing here is set or saved: the figures are the app's own bills, debts,
 * plans and usual month, and the incomes are the ones the owner said.
 */
import type { BudgetAdvice } from "./budgetAdvice";
import type { Budgets, IsoDate, ReferenceLists, Transaction } from "./types";
import type { Debt } from "./debt";
import { daysBetween, daysInMonth, firstOfMonth, formatMedium, lastOfMonth, MONTH_NAMES } from "./dates";
import { formatMoney, type Centavos } from "./money";
import { allocatedIn, monthAllocations } from "./monthAllocation";
import { isOpenBill, monthBrief } from "./monthPlan";
import { viewOf } from "./planner";
import type { Chart } from "./charts";

export interface MoneyIn {
  readonly label: string;
  readonly amount: Centavos;
  /** Taken as the same figure again ("and for the tuition too"), so it is said back. */
  readonly assumed?: boolean;
}

export interface MoneyOut {
  readonly label: string;
  readonly amount: Centavos;
  readonly on: IsoDate;
  readonly kind: "bill" | "subscription" | "debt" | "plan" | "allocation";
  /** The spending kind it is of, so the usual month does not count it again. */
  readonly item?: string;
}

export interface MonthMoney {
  readonly year: number;
  readonly month: number;
  readonly name: string;
  readonly days: number;
  readonly running: boolean;
  readonly incomes: readonly MoneyIn[];
  /** The month running: what the spending wallets hold. One ahead: what is left of them after this month's own bills, said and not counted. */
  readonly wallets: Centavos;
  readonly inAll: Centavos;
  readonly outs: readonly MoneyOut[];
  readonly outAll: Centavos;
  /** After everything already due. Negative when it does not reach. */
  readonly left: Centavos;
  readonly perDay: Centavos;
  /** What a usual month takes apart from what is due, needs first. */
  readonly usual: readonly { readonly name: string; readonly amount: Centavos; readonly need: boolean; readonly given: Centavos }[];
  readonly usualAll: Centavos;
  readonly spare: Centavos;
}

const NUM = String.raw`(?:₱|php\s*|p(?=\d))?\s*(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*(k)?\b(?!\s*(?:days?|weeks?|months?|years?|%|percent|am|pm)\b)`;
const COMING = /\b(?:expect\w*|receiv\w*|recieve?\w*|get|getting|earn\w*|coming|have|income|allowance|salary|sahod|baon|pay(?:check|day)?|bonus|gift|refund|give\w*|from\s+my|matatanggap)\b/i;
const NONE_OF_IT = /\b(?:do\s*n[o'’]?t|dont|won'?t|will\s+not|no|not|without|walang?|zero)\b[^,.;\n]{0,24}\b(?:expect\w*|receiv\w*|recieve?\w*|get|have|any|salary|income|allowance|sahod|pay)\b/i;
const GOING_OUT = /\b(?:pay(?:ing)?\s+(?:for|my|the|off)|need\s+to\s+pay|have\s+to\s+pay|spend\w*|spent|buy\w*|bought|cost\w*|owe\w*|bayad\w*|gastos)\b/i;
const SAME_AGAIN = /\b(?:another|again|also|too|same|as\s+well|isa\s+pa|din|rin)\b/i;
const FILLER = /\b(?:i|i'm|im|me|my|the|a|an|any|only|just|also|too|another|again|same|as|well|about|around|maybe|like|please|this|that|will|be|is|are|of|on|for|from|in|to|and|or|month|week|year|next|expect\w*|receiv\w*|recieve?\w*|get|getting|have|coming|cash|pesos?|php|money|mean|no|yes|one|it|with|if|then|so|budget\w*|jan\w*|feb\w*|mar(?:ch)?|apr\w*|may|june?|july?|aug\w*|sep\w*|oct\w*|nov\w*|dec\w*)\b/gi;

const cents = (whole: string, k: string | undefined): Centavos => {
  const [w = "0", d = ""] = whole.replace(/,/g, "").split(".");
  const base = Number(w) * 100 + Number((d + "00").slice(0, 2));
  return k ? base * 1000 : base;
};

const labelOf = (words: string): string => {
  const left = words
    .replace(/[^a-z' ]+/gi, " ")
    .replace(FILLER, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .slice(0, 3)
    .join(" ");
  return left ? left.charAt(0).toUpperCase() + left.slice(1).toLowerCase() : "";
};

/** The money a message says is coming, part by part: "3k on allowance and for the course too" is two of 3,000. */
export function incomesSaid(text: string): MoneyIn[] {
  if (!COMING.test(text)) return [];
  const out: MoneyIn[] = [];
  const parts = text
    // The "no" of "no, I mean 5k" answers the reply before it, and is no "no salary".
    .replace(/^\s*(?:(?:no|nope|not\s+that|wait|hindi)\b[\s,.!]*)+(?=(?:i|its?|it's|there|the|what|my|\d)\b)/i, "")
    .replace(/[“”"]/g, " ")
    .split(/\n+|[;?!]|,(?!\d{3})|\.(?!\d)|\b(?:and|plus|but|pero|tapos|at\s+saka)\b/i)
    .map((p) => p.trim())
    .filter(Boolean);
  for (const part of parts) {
    if (NONE_OF_IT.test(part)) continue;
    if (GOING_OUT.test(part)) continue;
    const m = new RegExp(NUM, "i").exec(part);
    if (!m) {
      // "... and another for tuition", "... and for the tuition too": the same figure again.
      const last = out[out.length - 1];
      const label = labelOf(part);
      if (last && label && (SAME_AGAIN.test(part) || /^\s*(?:for|from)\b/i.test(part)) && part.split(/\s+/).length <= 7 && label.toLowerCase() !== last.label.toLowerCase()) out.push({ label, amount: last.amount, assumed: true });
      continue;
    }
    // "2k" is written out as 2000 before it gets here, so only the years anybody plans are years.
    if (/^20[2-4]\d$/.test(m[1]!) && !m[2]) continue;
    const amount = cents(m[1]!, m[2]);
    if (amount < 10_000) continue;
    const after = part.slice((m.index ?? 0) + m[0].length);
    const label = labelOf(after) || labelOf(part.slice(0, m.index));
    out.push({ label: label || "Money coming in", amount });
  }
  return out;
}

export interface MonthMoneyInput {
  readonly transactions: readonly Transaction[];
  readonly reference: ReferenceLists;
  readonly budgets: Budgets;
  readonly debts: readonly Debt[];
  readonly asOf: IsoDate;
}

/** Everything already due in a month: open bills and subscriptions, debt payments, plans that count, allocations. In due order. */
export function dueIn(input: MonthMoneyInput, year: number, month: number): MoneyOut[] {
  const running = year === Number(input.asOf.slice(0, 4)) && month === Number(input.asOf.slice(5, 7));
  const first = firstOfMonth(year, month);
  const end = lastOfMonth(year, month);
  const key = first.slice(0, 7);
  const brief = monthBrief({ ...input, year, month, asOf: running ? input.asOf : first });
  const plans = (input.reference.plans ?? [])
    .map((p) => viewOf(p, { transactions: input.transactions, accounts: [], asOf: input.asOf }))
    .filter((v) => v.plan.setAside && !v.plan.goalId && v.plan.due.slice(0, 7) === key && v.left > 0 && v.state !== "paid" && v.state !== "skipped" && v.state !== "removed");
  const allocations =
    allocatedIn(input.reference.allocations, key) > 0
      ? monthAllocations(input.reference.allocations, input.transactions, key, running ? input.asOf : first, plans.map((v) => ({ id: v.plan.id, title: v.plan.title, item: v.plan.item, notes: v.plan.notes, left: v.left, counts: true })))
      : null;
  // One still open from the month before has this month's own on the same day of it: that other one is the running month's to pay.
  const dueThen = (on: IsoDate | null | undefined): IsoDate => (!on ? end : running || on >= first ? on : (`${key}-${String(Math.min(Number(on.slice(8, 10)), Number(end.slice(8, 10)))).padStart(2, "0")}` as IsoDate));
  const outs: MoneyOut[] = [
    ...brief.bills.bills.filter(isOpenBill).map((b) => ({ label: b.item, amount: b.amount, on: dueThen(b.dueOn), kind: b.category === "Bills" ? ("bill" as const) : ("subscription" as const) })),
    ...brief.debts.filter((d) => d.kind === "payable" && d.dueOn >= first && d.dueOn <= end).map((d) => ({ label: d.name, amount: d.amount, on: d.dueOn, kind: "debt" as const })),
    ...plans.filter((v) => !allocations?.plansInside.has(v.plan.id)).map((v) => ({ label: v.plan.title, amount: v.left, on: v.plan.due, kind: "plan" as const, item: v.plan.item })),
    ...(allocations?.lines ?? []).filter((l) => l.held > 0 && !l.twinOf).map((l) => ({ label: l.name, amount: l.held, on: end, kind: "allocation" as const, item: l.line.kind })),
  ];
  return outs.filter((o) => o.amount > 0).sort((a, b) => (a.on === b.on ? b.amount - a.amount : a.on < b.on ? -1 : 1));
}

/** Food first, then getting around, then the rest of the needs largest first; wants share what is left after them. */
const orderOf = (name: string): number => (/\b(?:food|grocer\w*|meals?|pagkain)\b/i.test(name) ? 0 : /\b(?:gas|fuel|transpo\w*|commute|fare|travel)\b/i.test(name) ? 1 : /\b(?:health|medic\w*|emergency)\b/i.test(name) ? 2 : 3);

const down = (c: Centavos, step = 1_000): Centavos => Math.floor(c / step) * step;

export function monthMoney(input: MonthMoneyInput, year: number, month: number, incomes: readonly MoneyIn[], advice: Pick<BudgetAdvice, "items" | "wants">, wallets: Centavos): MonthMoney {
  const running = year === Number(input.asOf.slice(0, 4)) && month === Number(input.asOf.slice(5, 7));
  const outs = dueIn(input, year, month);
  const inAll = incomes.reduce((s, i) => s + i.amount, 0) + (running ? Math.max(0, wallets) : 0);
  const outAll = outs.reduce((s, o) => s + o.amount, 0);
  const left = inAll - outAll;
  const days = running ? daysBetween(input.asOf, lastOfMonth(year, month)) + 1 : daysInMonth(year, month);
  const share = running ? days / daysInMonth(year, month) : 1;
  // A kind already covered by a plan or an allocation is not asked for twice.
  const covered = new Map<string, Centavos>();
  for (const o of outs) if (o.item) covered.set(o.item, (covered.get(o.item) ?? 0) + o.amount);
  const wants = new Set(advice.wants ?? []);
  const kinds = advice.items
    .map((i) => ({ name: i.name, amount: down(Math.max(0, Math.round(i.amount * share) - (covered.get(i.name) ?? 0))), need: !wants.has(i.name) }))
    .filter((k) => k.amount > 0)
    .sort((a, b) => (a.need !== b.need ? (a.need ? -1 : 1) : a.need ? orderOf(a.name) - orderOf(b.name) || b.amount - a.amount : b.amount - a.amount));
  let money = Math.max(0, left);
  const given = new Map<string, Centavos>();
  for (const k of kinds.filter((x) => x.need)) {
    const g = Math.min(money, k.amount);
    given.set(k.name, g);
    money -= g;
  }
  const wantKinds = kinds.filter((x) => !x.need);
  const wantAll = wantKinds.reduce((s, k) => s + k.amount, 0);
  if (wantAll > 0 && money > 0) {
    const pot = Math.min(money, wantAll);
    for (const k of wantKinds) {
      const g = pot === wantAll ? k.amount : down(Math.floor((pot * k.amount) / wantAll));
      given.set(k.name, g);
      money -= g;
    }
  }
  const usual = kinds.map((k) => ({ ...k, given: given.get(k.name) ?? 0 }));
  return {
    year,
    month,
    name: `${MONTH_NAMES[month - 1]} ${year}`,
    days,
    running,
    incomes,
    wallets,
    inAll,
    outs,
    outAll,
    left,
    perDay: left > 0 ? Math.floor(left / days) : 0,
    usual,
    usualAll: usual.reduce((s, k) => s + k.amount, 0),
    spare: money,
  };
}

/** What is given to spending and to bills when this is set as the month's budget: plans, allocations and the split; then bills and subscriptions. */
export function budgetOf(m: MonthMoney): { readonly spending: Centavos; readonly billsSubs: Centavos } {
  const billsSubs = m.outs.filter((o) => o.kind === "bill" || o.kind === "subscription").reduce((s, o) => s + o.amount, 0);
  const planned = m.outs.filter((o) => o.kind === "plan" || o.kind === "allocation").reduce((s, o) => s + o.amount, 0);
  return { spending: planned + m.usual.reduce((s, k) => s + k.given, 0), billsSubs };
}

const list = (names: readonly string[]): string => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]!}`);
const matches = (i: MoneyIn, o: MoneyOut): boolean => o.label.toLowerCase().split(/\W+/).some((w) => w.length > 3 && i.label.toLowerCase().includes(w));

/** Where the month's money goes, said whole: what comes in, what is due in order with what is left after each, and what the rest covers. */
export function monthMoneyWords(m: MonthMoney, options: { readonly full?: boolean; readonly asOf: IsoDate } ): string {
  const month = m.name.split(" ")[0]!;
  const out: string[] = [];
  const from = m.incomes.length > 0 ? `on ${formatMoney(m.incomes.reduce((s, i) => s + i.amount, 0))}` : "with nothing new coming in";
  out.push(
    m.left >= 0
      ? `**${m.name} ${from}**: ${m.outs.length > 0 ? `${formatMoney(m.outAll)} of it is already spoken for, which leaves **${formatMoney(m.left)}** for everything else, about ${formatMoney(m.perDay)} a day for ${m.days} days.` : `nothing is due in it yet, so all of it is free: about ${formatMoney(m.perDay)} a day for ${m.days} days.`}`
      : `**${m.name} ${from}** does not reach: ${formatMoney(m.outAll)} is already due in it, **${formatMoney(-m.left)} more** than what you have for it.`,
  );
  const assumed = m.incomes.filter((i) => i.assumed);
  if (assumed.length > 0) out.push(`I read it as ${list(m.incomes.map((i) => `${formatMoney(i.amount)} for ${i.label.toLowerCase()}`))}. If ${assumed.length + 1 === 2 ? "that is one amount for both" : "those are one amount"}, tell me.`);
  const ins = [...m.incomes.map((i) => `- ${i.label}: ${formatMoney(i.amount)}`), ...(m.running ? [`- In your wallets now: ${formatMoney(m.wallets)}`] : [])];
  if (ins.length > 1) out.push(["**What comes in**", ...ins].join("\n"));
  if (m.outs.length > 0) {
    let have = m.inAll;
    const rows = m.outs.map((o) => {
      have -= o.amount;
      return `| ${o.label} | ${formatMedium(o.on).replace(/, \d{4}$/, "")} | ${formatMoney(o.amount)} | ${formatMoney(have)} |`;
    });
    out.push([`**What it pays, in the order it is due**`, "", "| What | Due | Amount | Left after |", "| :-- | :-- | --: | --: |", ...rows].join("\n"));
    const paired = m.incomes.flatMap((i) => m.outs.filter((o) => matches(i, o)).slice(0, 1).map((o) => ({ i, o })));
    for (const { i, o } of paired) {
      const rest = m.inAll - i.amount - (m.outAll - o.amount);
      if (i.amount >= o.amount)
        out.push(
          `The ${formatMoney(i.amount)} for ${i.label.toLowerCase()} pays ${o.label} whole${i.amount > o.amount ? `, with ${formatMoney(i.amount - o.amount)} over` : ""}, so keep it apart until ${formatMedium(o.on)}. That leaves ${formatMoney(m.inAll - i.amount)} for the other ${m.outs.length - 1 === 1 ? "one" : m.outs.length - 1}, and ${rest >= 0 ? `${formatMoney(rest)} after them` : `${formatMoney(-rest)} short of them`}.`,
        );
    }
  }
  const needs = m.usual.filter((k) => k.need);
  const wants = m.usual.filter((k) => !k.need);
  const needAll = needs.reduce((s, k) => s + k.amount, 0);
  if (m.usual.length > 0 && m.left > 0) {
    const given = m.usual.filter((k) => k.given > 0);
    if (m.left >= m.usualAll) {
      out.push(
        [`**What is left covers your usual month** (${formatMoney(m.usualAll)}), with ${formatMoney(m.spare)} to keep:`, ...m.usual.map((k) => `- ${k.name}: ${formatMoney(k.given)}`), `- To keep or save: ${formatMoney(m.spare)}`].join("\n"),
      );
    } else {
      out.push(
        [
          `**How I would use the ${formatMoney(m.left)}**, needs before wants:`,
          ...(options.full ? m.usual : given).map((k) => `- ${k.name}: ${formatMoney(k.given)}${k.given < k.amount ? ` (usually ${formatMoney(k.amount)})` : ""}`),
          ...(m.spare > 0 ? [`- Not given to anything: ${formatMoney(m.spare)}`] : []),
        ].join("\n"),
      );
      const short = m.usualAll - m.left;
      out.push(
        m.left < needAll
          ? `Your needs alone usually take ${formatMoney(needAll)} (${list(needs.map((k) => k.name))}), so ${month} is ${formatMoney(needAll - m.left)} short of them, and nothing is left for ${list(wants.slice(0, 3).map((k) => k.name)) || "wants"}. That much more has to come in, or one of the parts above has to move.`
          : `That covers your needs whole. The wants are cut by ${formatMoney(short)} to fit.`,
      );
    }
  } else if (m.left <= 0 && needAll > 0) {
    out.push(`Nothing is left for the month itself, and your needs usually take ${formatMoney(needAll)} (${list(needs.map((k) => k.name))}). ${month} needs ${formatMoney(needAll - m.left)} more than this to be paid for.`);
  }
  if (options.full && m.left > 0) out.push(`Week by week: about ${formatMoney(m.perDay * 7)} for ${m.days >= 28 ? "each of the four weeks" : "every seven days"}, once everything in the table is kept apart.`);
  if (!m.running && m.wallets > 0) out.push(`Not counted: the ${formatMoney(m.wallets)} your wallets have after this month's own bills. Whatever is still there on ${month} 1 comes on top.`);
  return out.join("\n\n");
}

/** Where the month's money goes, drawn: each part of what is expected, the everyday money as one bar. */
/**
 * The same month as a calculation, line by line, and what would close the
 * gap: said when the month was already laid out and it is asked for again,
 * so the same answer never comes twice.
 */
export function monthMoneyWorking(m: MonthMoney): string {
  const month = m.name.split(" ")[0]!;
  const php = formatMoney;
  const signed = (c: Centavos): string => (c < 0 ? `\u2212${php(-c)}` : php(c));
  const needs = m.usual.filter((k) => k.need);
  const needAll = needs.reduce((s, k) => s + k.amount, 0);
  const after = m.left - needAll;
  const carried = m.running ? 0 : Math.max(0, m.wallets);
  const end = after + carried;
  const sum = (amounts: readonly Centavos[]): string => (amounts.length > 1 ? `${amounts.map((a) => php(a)).join(" + ")} = ` : "");
  const lines = [
    `1. What comes in: ${sum([...m.incomes.map((i) => i.amount), ...(m.running ? [m.wallets] : [])])}**${php(m.inAll)}**`,
    ...(m.outs.length > 0 ? [`2. Less everything due: ${sum(m.outs.map((o) => o.amount))}**${php(m.outAll)}**, which leaves **${signed(m.left)}**`] : []),
    ...(needAll > 0 ? [`${m.outs.length > 0 ? 3 : 2}. Less your usual needs (${list(needs.map((k) => k.name))}): ${php(needAll)}, which leaves **${signed(after)}**`] : []),
    ...(carried > 0 ? [`${(m.outs.length > 0 ? 3 : 2) + (needAll > 0 ? 1 : 0)}. Plus what this month is likely to leave you: ${php(carried)}, which makes it **${signed(end)}**`] : []),
  ];
  const out = [`**${month}, worked out step by step**`, lines.join("\n")];
  if (end >= 0) {
    out.push(`So ${month} holds, with ${php(end)} for wants and savings. Spend it after the last payment in ${month}, not before.`);
    return out.join("\n\n");
  }
  const ways: string[] = [];
  let gap = -end;
  // The largest first: one that can wait does more than ten small cuts.
  for (const o of m.outs.filter((x) => x.kind === "plan" || x.kind === "allocation").sort((a, b) => b.amount - a.amount).slice(0, 2)) {
    gap = Math.max(0, gap - o.amount);
    ways.push(`- ${o.label} (${php(o.amount)}) moved to a later month: ${gap === 0 ? "that closes it" : `${php(gap)} still missing`}`);
    if (gap === 0) break;
  }
  if (gap > 0) ways.push(`- ${ways.length > 0 ? "Then " : ""}${php(gap)} more coming in before the end of ${month}, about ${php(Math.ceil(gap / m.days))} a day`);
  out.push([`**${php(-end)} is missing. What would close it:**`, ...ways].join("\n"));
  const last = m.outs.filter((o) => o.kind === "debt")[0];
  if (last) out.push(`Keep ${last.label} on time whatever else moves: paying it late can add a charge.`);
  return out.join("\n\n");
}

export function monthMoneyChart(m: MonthMoney): Chart | null {
  const rows = [...m.outs.map((o) => ({ label: o.kind === "plan" ? `${o.label} (plan)` : o.label, value: o.amount })), ...(m.left > 0 ? [{ label: "Everything else", value: m.left }] : [])].sort((a, b) => b.value - a.value);
  if (rows.length < 2) return null;
  const top = Math.max(1, ...rows.map((r) => r.value));
  const short = m.left < 0 ? ` It is ${formatMoney(-m.left).replace("₱", "PHP ")} more than what comes in.` : "";
  return {
    title: `Where ${m.name}'s money goes`,
    by: "item",
    kind: "bars",
    rows: rows.map((r) => ({ label: r.label, value: r.value, share: r.value / top, count: 0 })),
    total: rows.reduce((s, r) => s + r.value, 0),
    othersCount: 0,
    direction: "spending",
    scope: `${m.incomes.length > 0 ? `On the ${formatMoney(m.inAll).replace("₱", "PHP ")} expected.` : "What is due in it."}${short} Nothing is entered or set.`,
    fromAnswer: true,
  };
}

// ── What a message asks of it ──────────────────────────────────────────────

const ABOUT_PLANNING = /\b(?:budget\w*|plan(?:ning)?|allocat\w*|divide|split|manage|survive|enough|fit|make\s+it|break\s*(?:it\s+)?down|where\b[^.?!]{0,30}\bgo(?:es|ing)?|hati\w*|pagkasya\w*)\b/i;
/** Changing a budget the app keeps, which has its own card. */
const SETS_ONE = /^\s*(?:(?:please|pls|ok(?:ay)?|can\s+you|could\s+you)[\s,]+)*(?:set|change|update|apply|raise|lower|increase|decrease|copy|reset)\b/i;

/** "Help me budget my March, I only expect 3k allowance": the incomes, when a month is being planned on them. */
export function asksMonthMoney(text: string): MoneyIn[] | null {
  if (text.length > 600 || SETS_ONE.test(text) || !ABOUT_PLANNING.test(text)) return null;
  if (/\b(?:every|each|per|a)\s+month\b|\bmonthly\b/i.test(text)) return null;
  // "How will that affect January's budget": what money does to a month, not a month planned on that money alone.
  if (/\b(?:affects?|effects?|impacts?|changes?|happens?|helps?\s+(?:my|with|january))\b/i.test(text)) return null;
  const incomes = incomesSaid(text);
  return incomes.length > 0 && /\b(?:expect\w*|receiv\w*|recieve?\w*|get(?:ting)?|coming|will\s+have|only\s+have|allowance|salary|sahod|baon|income)\b/i.test(text) ? incomes : null;
}

/** Said after such a plan: the incomes put right, more detail asked for, or the same thing asked again. */
export function followsMonthMoney(text: string): { readonly incomes: readonly MoneyIn[] | null; readonly full: boolean } | null {
  const t = text.trim();
  if (!t || t.length > 300 || t.startsWith("//") || SETS_ONE.test(t)) return null;
  const incomes = incomesSaid(t);
  if (incomes.length > 0 && !/\b(?:spent|bought|paid|sent|received|recieved|got)\b/i.test(t) && (/^\s*(?:no|nope|i\s+mean|wait|actually|hindi)\b/i.test(t) || /\b(?:i\s+(?:mean|meant)|expect\w*)\b/i.test(t))) return { incomes, full: false };
  if (/\d/.test(t)) return null;
  if (/\b(?:full|detailed|complete|whole|more)\b[^.?!]{0,20}\b(?:break\s*down|details?)\b|\bbreak\s*(?:it\s+|that\s+)?down\b|\bbreakdown\b|\bwhere\b[^.?!]{0,30}\b(?:money|it|that|those)\b[^.?!]{0,16}\bgo\b|\bin\s+detail\b/i.test(t) && t.split(/\s+/).length <= 14) return { incomes: null, full: true };
  return null;
}

/**
 * The month being planned and the money said to be coming in it, from what
 * the owner said, oldest first. "No, I mean 5k allowance and another for
 * tuition" puts the incomes right, and names no month of its own. `ago` is
 * how many messages have passed since anything was said of it.
 */
export function monthTalkFrom(
  said: readonly string[],
  asOf: IsoDate,
  monthNamed: (text: string) => { readonly year: number; readonly month: number } | null,
): { readonly year: number; readonly month: number; readonly incomes: readonly MoneyIn[]; readonly ago: number } | null {
  let held: { year: number; month: number; incomes: readonly MoneyIn[]; at: number } | null = null;
  said.forEach((text, at) => {
    const incomes = asksMonthMoney(text);
    const month = incomes ? monthNamed(text) : null;
    if (incomes && month) held = { ...month, incomes, at };
    else if (held && at - held.at <= 6) {
      const follow = followsMonthMoney(text);
      if (follow) held = { ...held, incomes: follow.incomes ?? held.incomes, at };
    }
  });
  const last = held as { year: number; month: number; incomes: readonly MoneyIn[]; at: number } | null;
  if (!last || last.year * 12 + last.month < Number(asOf.slice(0, 4)) * 12 + Number(asOf.slice(5, 7))) return null;
  return { year: last.year, month: last.month, incomes: last.incomes, ago: said.length - 1 - last.at };
}
