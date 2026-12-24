/**
 * "Since I started tracking I always exceed my budget. Is something wrong
 * with my discipline? Give me a breakdown and your verdict": every month held
 * to its budget, what pushed the ones that went over, and what that says.
 *
 * 24 December 2026: it drew the month's spending by item, named only some of
 * the months, and called it "a consistent numerical pattern". The verdict
 * is counted here, from the months themselves. Each month that went over has
 * one reason, read in this order:
 *
 *   low    they spent no more than usual, and the budget was set below that
 *   one    one payment alone is as big as the whole overrun
 *   daily  neither: the everyday spending itself ran higher
 *
 * No outside rule is brought in, and nothing is said of them as a person: a
 * month's reason is a count they can check on the Budget screen.
 */
import { gentle, budgetRaises } from "./budgetRaise";
import { budgetForMonth } from "./budget";
import { daysBetween, lastOfMonth, MONTH_NAMES } from "./dates";
import type { Centavos } from "./money";
import { costOf, monthTotals } from "./totals";
import type { Budgets, IsoDate, Transaction } from "./types";

/** One part of it asked for on its own: what pushed each over, the furthest or the closest month, which way it goes, or what to do. */
export type RecordPart = "why" | "worst" | "best" | "trend" | "step";

export interface BudgetRecordAsk {
  readonly part: RecordPart | null;
  /** One year asked for: "in 2026", "this year". Null for every month since they began. */
  readonly year: number | null;
  /** A breakdown asked for, so every month over is listed and not only the worst. */
  readonly each: boolean;
}

/** How much of the answer: the verdict alone, the furthest three months, every month, or everything known. */
export type RecordDepth = "verdict" | "short" | "each" | "full";

const BUDGET = /\b(?:budgets?|budgeting)\b/i;
const OVER = /\b(?:exceed\w*|over(?:\s*-?\s*(?:spen[dt]\w*|shoot\w*|shot))?|above|beyond|past|blow\w*|blew|break\w*|broke\w*|bust\w*|fail\w*|lampas\w*|lumampas|sobra\w*)\b/i;
const KEPT = /\b(?:stay\w*|stick\w*|stuck|keep\w*|kept|follow\w*|within|under|inside|me[e]?t|respect\w*|nasunod|sumunod)\b/i;
const OFTEN =
  /\b(?:al+ways|often|usually|every\s+(?:single\s+)?month|each\s+month|all\s+the\s+time|ever|never|constantly|consistently|keeps?\s+(?:on\s+)?\w+ing|again\s+and\s+again|lagi|palagi|parati|most\s+months|how\s+(?:often|many\s+(?:times|months))|(?:which|what)\s+months|track\s+record|since\s+i\s+(?:first\s+)?(?:started|began|start)|(?:this|last)\s+year|in\s+20\d\d|by\s+month|buwan[\s-]?buwan)\b/i;
const DISCIPLINE =
  /\b(?:un)?disciplin\w*|\bdisiplina\w*|\bself[\s-]?control\b|\b(?:am\s+i|i\s+am|i'?m)\s+(?:just\s+|really\s+|so\s+|that\s+)*(?:bad|good|terrible|poor|hopeless|(?:ir)?responsible)\s+(?:at|with|in)\s+(?:my\s+|handling\s+|managing\s+|keeping\s+)*(?:money|budgets?|budgeting|finances?|spending|saving)\b|\b(?:something|anything|what(?:'?s|\s+is)?)\s+wrong\s+with\s+(?:me|(?:how|the\s+way)\s+i\s+(?:handle|manage|spend|use|budget)|my\s+(?:budgeting|money\s+habits?|spending\s+habits?|habits?|finances?))\b/i;
const PARTS: readonly (readonly [RecordPart, RegExp])[] = [
  ["step", /\bhow\s+(?:do|can|could|should)\s+i\s+(?:stop|fix|avoid|change|improve|get\s+better|stay|stick|keep)\b/i],
  ["trend", /\b(?:getting|become|becoming|am\s+i|have\s+i|is\s+it)\s+(?:any\s+)?(?:better|worse|closer|further|improv\w*)\b|\bimproving\b/i],
  ["worst", /\b(?:worst|furthest|farthest|most\s+over|biggest\s+over\w*|over\s+the\s+most)\b/i],
  ["best", /\b(?:best|closest|nearest)\b/i],
  ["why", /\bwhat\s+(?:made|pushed|caused|makes)\b|\bwhy\s+(?:did\s+)?each\b/i],
];
const DOING = /\bhow\s+(?:well|good|bad|badly|am\s+i|have\s+i|did\s+i|do\s+i)\b/i;
const ELSE = /\b(?:notify|remind|alert|warn|what\s+(?:happens|if)|if\s+i|should\s+i|recommend|suggest|set\s+it)\b|\b(?:set|make|change|raise|lower|increase|put)\s+(?:my\s+|the\s+|a\s+)*(?:\w+\s+)?budget\b/i;

/** "So since starting I didn't have good budgeting?": the record, said as a verdict of their own. */
const VERDICT =
  /\b(?:good|bad|poor|terrible|great|proper|decent|better|any)\s+(?:at\s+)?budgeting\b|\bbudgeting\b[^.?!]{0,24}\b(?:good|bad|poor|terrible|great|proper|decent|well|badly)\b/i;
/** "Look at my budget 2026", "my budget in 2025": a year of it, looked at whole. */
const YEAR_OF_IT = /\b(?:look|check|see|view|show|review|open|analy[sz]e|summar\w+|how\s+(?:is|was|did))\b[^.?!]{0,24}\bbudgets?\b[^.?!]{0,16}\b20\d\d\b|\b20\d\d\s+budgets?\b/i;

/** How they have kept to their budgets, asked of more than one month. Null for one month, one kind's limit, or a budget to set. */
export function readBudgetRecord(said: string, asOf: IsoDate, kinds: readonly string[] = []): BudgetRecordAsk | null {
  const t = said.trim();
  if (!t || t.startsWith("//") || t.length > 340 || ELSE.test(t)) return null;
  // "Do I always go over my food limit" is that limit's.
  if (kinds.some((k) => k.trim().length > 2 && new RegExp(String.raw`(?<![a-z0-9])${k.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z0-9])`, "i").test(t))) return null;
  const asked = /\?/.test(t) || /^\s*(?:(?:so|and|but|ok(?:ay)?)\s+)*(?:do|did|am|is|are|have|has|how|why|which|what|when|was|were|lagi|bakit|ba)\b/i.test(t) || /\b(?:verdict|break\s*-?\s*down|review|tell\s+me|show\s+me|give\s+me|explain)\b/i.test(t);
  const held = OVER.test(t) || KEPT.test(t) || DOING.test(t);
  const part = PARTS.find(([, p]) => p.test(t))?.[0] ?? null;
  // "Which month was the furthest over", "am I getting better at budgeting", "how do I stop going over": one part of it, whichever words ask how often.
  const oneOf = part === "worst" || part === "best" ? /\b(?:which|what)\s+months?\b|\bmonths?\s+(?:was|were|is|came|went|did)\b/i.test(t) : part === "trend" || (part === "step" && held);
  const yearOf = YEAR_OF_IT.test(t) && !MONTH_NAMES.some((m) => new RegExp(String.raw`\b${m}\b`, "i").test(t)) && !/\d{3,}/.test(t.replace(/\b20\d\d\b/g, " "));
  const often = BUDGET.test(t) && ((held && OFTEN.test(t)) || oneOf || VERDICT.test(t) || yearOf);
  const discipline = DISCIPLINE.test(t) && (BUDGET.test(t) || /\b(?:money|spending|spend|finances?|financial\w*|saving|pera|gastos)\b/i.test(t) || /\bmy\s+(?:self[\s-]?)?(?:disciplin|control)/i.test(t));
  // "I always go over my budget", said and not asked, is answered the same: it is a worry, not an instruction.
  const worry = often && /\b(?:i|ako|kong|akong)\b/i.test(t) && !/\d/.test(t) && t.split(/\s+/).length <= 16;
  if (!(asked || worry || yearOf) || !(often || discipline)) return null;
  // One month, week or day of it, and nothing about how often: that time's own answer.
  if (/\b(?:this|last|next)\s+(?:month|week)\b|\b(?:today|yesterday|tonight)\b/i.test(t) && !OFTEN.test(t)) return null;
  const months = MONTH_NAMES.filter((m) => new RegExp(String.raw`\b(?:in|for|this|last)?\s*${m}\b`, "i").test(t) && !(m === "May" && !/\b(?:in|for|of|this|last)\s+may\b/i.test(t)));
  if (months.length === 1 && !OFTEN.test(t)) return null;
  const year = /\bin\s+(20\d\d)\b|\b(20\d\d)\b/.exec(t);
  const said4 = year ? Number(year[1] ?? year[2]) : /\bthis\s+year\b/i.test(t) ? Number(asOf.slice(0, 4)) : /\blast\s+year\b/i.test(t) ? Number(asOf.slice(0, 4)) - 1 : null;
  return { part, year: said4, each: yearOf || /\b(?:break\s*-?\s*down|breakdown|each|every|detail\w*|which|what\s+months|one\s+by\s+one|list|verdict)\b/i.test(t) };
}

/**
 * A short message under that answer, as the whole question it stands for:
 * "why", "which was the worst", "and in 2025?". "Why" alone opened one entry
 * the answer had named.
 */
export function recordFollow(said: string): string | null {
  const t = said.trim();
  if (!t || t.startsWith("//") || t.split(/\s+/).length > 9) return null;
  const year = /^\W*(?:(?:and|so|but|ok(?:ay)?|what|how|about|in|for|only|just)\s+)*(20\d\d|last\s+year|this\s+year)\W*$/i.exec(t);
  if (year) return `How often did I exceed my budget ${/^20/.test(year[1]!) ? `in ${year[1]!}` : year[1]!.toLowerCase()}?`;
  if (/\d/.test(t)) return null;
  if (/^\W*(?:(?:but|and|so|ok(?:ay)?)\s+)*(?:why|how\s+come|bakit)(?:\s+(?:is\s+)?(?:that|it|so|though|did\s+(?:that|it)\s+happen|always|naman|po))*\W*$|\bwhat\s+(?:made|pushed|caused)\s+(?:it|them|that|those|each)\b/i.test(t)) return "What pushed each month over my budget?";
  const month = /\b(?:which|what|when|the)\b/i.test(t) && !/\b(?:entry|entries|purchase|payment|categor\w*|item|wallet|day)\b/i.test(t);
  if (month && PARTS[2]![1].test(t)) return "Which month was the furthest over my budget?";
  if (month && PARTS[3]![1].test(t)) return "Which month came the closest to my budget?";
  if (PARTS[1]![1].test(t)) return "Am I getting closer to my budget every month?";
  if (/^\W*(?:(?:so|and|but|ok(?:ay)?|then)\s+)*(?:how\s+(?:do|can|could|should)\s+i\s+(?:stop|fix|avoid|change|improve)(?:\s+(?:it|that|this))?|what\s+(?:should|can|do|must)\s+i\s+(?:do|change|fix)(?:\s+(?:about\s+it|then|now|next))?)\W*$/i.test(t)) return "How do I stop going over my budget every month?";
  return null;
}

export type OverWhy = "low" | "one" | "daily";

export interface RecordMonth {
  /** "2026-05". */
  readonly ym: string;
  readonly budget: Centavos;
  readonly spent: Centavos;
  readonly cameIn: Centavos;
  /** What up to three full months before it took, on average; null with fewer than two. */
  readonly usual: Centavos | null;
  /** The largest single payment of the month, whole when it was spread over its days. */
  readonly biggest: { readonly row: Transaction; readonly cost: Centavos } | null;
  /** The kind that ran highest above what it took in the months before, and by how much. */
  readonly rose: { readonly kind: string; readonly by: Centavos } | null;
  readonly why: OverWhy | null;
  /** Its budget was raised when nearly used up, past a usual month and past what had come in (`budgetRaise.ts`). */
  readonly raised: boolean;
}

export interface BudgetRecord {
  /** Full months that had a budget, oldest first. */
  readonly full: readonly RecordMonth[];
  /** The month still running, when it has a budget. */
  readonly running: RecordMonth | null;
  readonly daysLeft: number;
  /** What the last full months took and brought in on average, up to three. */
  readonly lately: Centavos;
  readonly latelyIn: Centavos;
  readonly latelyOf: number;
}

/** The largest payment, its days added back together (`totals.ts` `spreadCovered`). */
const largestOf = (rows: readonly Transaction[]): RecordMonth["biggest"] => {
  const by = new Map<number, { row: Transaction; cost: Centavos }>();
  for (const t of rows) {
    const had = by.get(t.recordNumber);
    by.set(t.recordNumber, { row: had?.row ?? t, cost: (had?.cost ?? 0) + costOf(t) });
  }
  return [...by.values()].sort((a, b) => b.cost - a.cost || a.row.recordNumber - b.row.recordNumber)[0] ?? null;
};

const kindsOf = (rows: readonly Transaction[]): Map<string, Centavos> => {
  const by = new Map<string, Centavos>();
  for (const t of rows) if (t.type === "Spending" && t.category === "Spending" && t.item.trim()) by.set(t.item.trim(), (by.get(t.item.trim()) ?? 0) + costOf(t));
  return by;
};

/** Every month held to its budget. Null when no full month ever had one. `rows` are the reports' rows. */
export function budgetRecord(input: { readonly rows: readonly Transaction[]; readonly budgets: Budgets; readonly asOf: IsoDate; readonly year?: number | null }): BudgetRecord | null {
  const { rows, budgets, asOf } = input;
  const now = asOf.slice(0, 7);
  const first = Math.min(...Object.keys(budgets).map(Number).filter((y) => y > 1900), Number(asOf.slice(0, 4)));
  const months: { ym: string; y: number; m: number; spent: Centavos; cameIn: Centavos; own: Transaction[] }[] = [];
  for (let y = first; y <= Number(asOf.slice(0, 4)); y += 1) {
    for (let m = 1; m <= 12; m += 1) {
      const ym = `${y}-${String(m).padStart(2, "0")}`;
      if (ym > now) break;
      const t = monthTotals(rows, y, m);
      months.push({ ym, y, m, spent: t.total, cameIn: t.revenue, own: rows.filter((r) => r.date.startsWith(ym) && costOf(r) > 0) });
    }
  }
  const seen = (at: number): RecordMonth => {
    const { ym, y, m, spent, cameIn, own } = months[at]!;
    const plan = budgetForMonth(budgets, y, m);
    const budget = plan.spending + plan.billsSubs;
    const before = months.slice(Math.max(0, at - 3), at).filter((p) => p.spent > 0);
    const usual = before.length >= 2 ? Math.round(before.reduce((s, p) => s + p.spent, 0) / before.length) : null;
    const biggest = largestOf(own);
    const here = kindsOf(own);
    const then = before.map((p) => kindsOf(p.own));
    const rises = before.length < 2 ? [] : [...here].map(([kind, sum]) => ({ kind, by: sum - Math.round(then.reduce((s, k) => s + (k.get(kind) ?? 0), 0) / then.length) })).sort((a, b) => b.by - a.by || a.kind.localeCompare(b.kind));
    const over = spent - budget;
    // No more than usual: up to a tenth above the months before, with the budget under them.
    const why: OverWhy | null = over <= 0 ? null : usual !== null && budget < usual && spent <= Math.round((usual * 11) / 10) ? "low" : biggest && biggest.cost >= over ? "one" : "daily";
    const raised = budgetRaises({ plan: budgets[String(y)], year: y, month: m, transactions: rows }).some((t) => t.raises.some((r) => !gentle(r)));
    return { ym, budget, spent, cameIn, usual, biggest, rose: rises[0] && rises[0].by > 0 ? rises[0] : null, why, raised };
  };
  const held = months.map((_, i) => seen(i)).filter((r) => r.budget > 0 && (input.year == null || r.ym.startsWith(String(input.year))));
  const full = held.filter((r) => r.ym < now);
  if (full.length === 0) return null;
  const latest = months.filter((p) => p.ym < now && p.spent > 0).slice(-3);
  return {
    full,
    running: held.find((r) => r.ym === now) ?? null,
    daysLeft: daysBetween(asOf, lastOfMonth(Number(now.slice(0, 4)), Number(now.slice(5, 7)))) + 1,
    lately: latest.length > 0 ? Math.round(latest.reduce((s, p) => s + p.spent, 0) / latest.length) : 0,
    latelyIn: latest.length > 0 ? Math.round(latest.reduce((s, p) => s + p.cameIn, 0) / latest.length) : 0,
    latelyOf: latest.length,
  };
}

const list = (names: readonly string[]): string => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]!}`);
const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** No full month had a budget, so there is nothing to hold one to. */
export const noRecordWords = (year: number | null): string =>
  `No full month${year === null ? "" : ` of ${year}`} has had a budget, so none can be said to have gone over or stayed within it. Set one on Budget, and each month that ends is then counted here.`;

/**
 * The answer: yes or no with the count, the verdict and its reasons, the
 * months over with what pushed each, and what would change it. `drawn` when
 * the months are on a chart beside it, so their budget and spending are not
 * written out again.
 */
export function budgetRecordWords(r: BudgetRecord, rows: readonly Transaction[], money: (c: Centavos) => string, depth: RecordDepth = "short", drawn = false, only: RecordPart | null = null): string {
  const years = new Set([...r.full.map((m) => m.ym.slice(0, 4)), ...(r.running ? [r.running.ym.slice(0, 4)] : [])]);
  const name = (ym: string): string => `${MONTH_NAMES[Number(ym.slice(5, 7)) - 1]}${years.size > 1 ? ` ${ym.slice(0, 4)}` : ""}`;
  const names = (m: readonly RecordMonth[]): string => list(m.map((x) => name(x.ym)));
  const n = r.full.length;
  const over = r.full.filter((m) => m.spent > m.budget);
  const kept = r.full.filter((m) => m.spent <= m.budget);
  const k = over.length;
  const by = (m: RecordMonth): Centavos => m.spent - m.budget;
  const span = years.size === 1 ? ` of ${[...years][0]!}` : ` since ${name(r.full[0]!.ym)}`;
  const still = r.running
    ? ` ${name(r.running.ym)} is still running: ${by(r.running) > 0 ? `${money(by(r.running))} over already` : `${money(-by(r.running))} left`}, with ${count(r.daysLeft, "day")} to go.`
    : "";
  if (k === 0) {
    if (only === "worst") return `No full month${span} went over its budget.${still}`;
    const closest = [...r.full].sort((a, b) => by(b) - by(a))[0]!;
    return `**No. ${n === 1 ? "The one full month" : `All ${n} full months`}${span} stayed within the budget.**${still}\n\n${n === 1 ? "It" : `The closest was ${name(closest.ym)}: it`} ended with ${money(-by(closest))} left. Nothing here says there is anything wrong with your discipline.`;
  }

  const sorted = [...over].sort((a, b) => by(b) - by(a));
  const middle = over.map(by).sort((a, b) => a - b)[Math.floor((k - 1) / 2)]!;
  const typically = k > 2 ? `, typically by ${money(middle)}` : ` by ${list(over.map((m) => money(by(m))))}`;
  const opens =
    k === n
      ? `**Yes: ${n === 1 ? "the one full month" : `all ${n} full months`}${span} went over the budget${typically}.**`
      : k * 3 > n
        ? `**Yes, often: ${k} of ${count(n, "full month")}${span} went over the budget${typically}.**`
        : `**Not always: ${k} of ${count(n, "full month")}${span} went over the budget${typically}.**`;

  const of = (w: OverWhy): RecordMonth[] => over.filter((m) => m.why === w);
  const [low, one, daily] = [of("low"), of("one"), of("daily")];
  const part = (c: number): string => (k === 1 ? "that month" : c === k ? `all ${k}` : `${c} of the ${k}`);
  const reasons = ([
    ["low", low, `In ${part(low.length)}, you spent no more than you usually do. The budget was set below that (${names(low)}).`],
    ["one", one, `In ${part(one.length)}, one payment alone is as big as the whole overrun (${names(one)}).`],
    ["daily", daily, `In ${part(daily.length)}, no single payment explains it. The everyday spending itself ran higher (${names(daily)}).`],
  ] as [OverWhy, RecordMonth[], string][])
    .filter(([, m]) => m.length > 0)
    .sort((a, b) => b[1].length - a[1].length);
  const other = low.length + one.length;
  const cause = low.length > 0 && one.length > 0 ? "a budget set too low or one big payment" : low.length > 0 ? "a budget set too low" : "one big payment";
  const verdict =
    daily.length === 0
      ? `it is not your day-to-day discipline. ${k === 1 ? "That month comes" : `All ${k} come`} from ${cause}`
      : other > daily.length
        ? `mostly not discipline. ${other} of the ${k} come from ${cause}, and ${daily.length === 1 ? "only 1" : daily.length} from everyday spending`
        : other === daily.length
          ? `half of it is habit. ${daily.length} of the ${k} come from everyday spending, and the other ${other} from ${cause}`
          : `most of it is habit, in the small everyday spending. That is ${part(daily.length)}`;
  const raised = over.filter((m) => m.raised);
  const short = over.filter((m) => m.cameIn < m.spent);
  const habit = raised.length > 0 ? `\n- The habit to watch: in ${names(raised)}, the budget was raised when it was nearly used up. A budget raised to fit holds nothing back.` : "";
  const cost =
    short.length === 0
      ? `\n- It did not cost you savings: ${k === 1 ? "that month brought in more than it took" : "every one of those months brought in more than it took"}.`
      : `\n- What matters more than the budget: in ${part(short.length)}, more went out than came in${short.length === k ? "" : ` (${names(short)})`}. That came out of what you already had.`;

  const reason = (m: RecordMonth): string => {
    const what = m.biggest ? m.biggest.row.description.trim().replace(/,\s*day\s+\d+\s+of\s+\d+$/i, "") : "";
    const paid = m.biggest ? `${money(m.biggest.cost)} on ${m.biggest.row.item || "one entry"}${what && what.toLowerCase() !== m.biggest.row.item.toLowerCase() ? `, ${what}` : ""}, #${String(m.biggest.row.recordNumber).padStart(4, "0")}` : "";
    if (m.why === "low") return `Budget set under the ${money(m.usual!)} the months before averaged`;
    if (m.why === "one") return `One payment of ${paid}`;
    return m.rose ? `Everyday spending, ${m.rose.kind} most: ${money(m.rose.by)} above the months before` : `Everyday spending${paid ? `, the largest ${paid}` : ""}`;
  };
  const shown = depth === "short" ? sorted.slice(0, 3) : over;
  const table = drawn || depth === "short"
    ? ["| Month | What pushed it over | Over by |", "|---|---|---:|", ...shown.map((m) => `| ${name(m.ym)} | ${reason(m)} | ${money(by(m))} |`)]
    : ["| Month | Budget | Spent | Over by |", "|---|---:|---:|---:|", ...over.map((m) => `| ${name(m.ym)} | ${money(m.budget)} | ${money(m.spent)} | ${money(by(m))} |`)];
  const inside = kept.length > 0 ? `\n\nWithin it: ${list(kept.map((m) => `${name(m.ym)} (${money(-by(m))} left)`))}.` : "";

  const more: string[] = [];
  const pct = (some: readonly RecordMonth[]): number => {
    const b = some.reduce((s, m) => s + m.budget, 0);
    return Math.round(((some.reduce((s, m) => s + m.spent, 0) - b) * 100) / b);
  };
  const beside = (p: number): string => (p > 0 ? `${p}% over the budget` : p < 0 ? `${-p}% under the budget` : "right on the budget");
  const way = ((): string => {
    if (n < 6) return `There ${n === 1 ? "is only one full month" : `are only ${n} full months`} with a budget, too few to tell which way it goes: ${list(r.full.map((m) => `${name(m.ym)} came out ${beside(pct([m]))}`))}.`;
    const [then, now] = [pct(r.full.slice(0, 3)), pct(r.full.slice(-3))];
    return `${name(r.full[0]!.ym)} to ${name(r.full[2]!.ym)} came out ${beside(then)}, and the last three full months ${beside(now)}: ${now < then ? "you are getting closer to your budget" : now > then ? "you are getting further from your budget" : "no real change"}.`;
  })();
  if (depth !== "short" && !drawn) more.push(`**What pushed ${k === 1 ? "it" : "each"} over**\n${over.map((m) => `- ${name(m.ym)}: ${reason(m)}.`).join("\n")}`);
  if (depth === "full") {
    const sums = new Map<string, Centavos>();
    for (const m of over) for (const [kind, sum] of kindsOf(rows.filter((t) => t.date.startsWith(m.ym)))) sums.set(kind, (sums.get(kind) ?? 0) + sum);
    const all = over.reduce((s, m) => s + m.spent, 0);
    const most = [...sums].sort((a, b) => b[1] - a[1]).slice(0, 5);
    if (most.length > 0) more.push(`**Where the money went in ${k === 1 ? "that month" : `those ${k} months`}**\n\n| Category | Spent | Share |\n|---|---:|---:|\n${most.map(([kind, sum]) => `| ${kind} | ${money(sum)} | ${Math.round((sum * 100) / all)}% |`).join("\n")}`);
    more.push(`**Money in against money out**\n\n| Month | Came in | Went out | Kept |\n|---|---:|---:|---:|\n${over.map((m) => `| ${name(m.ym)} | ${money(m.cameIn)} | ${money(m.spent)} | ${money(m.cameIn - m.spent)} |`).join("\n")}`);
    if (n >= 6) more.push(`**Which way it is going**\n${way}`);
  }

  const took = `your last ${count(r.latelyOf, "full month")} took **${money(r.lately)}**${r.latelyOf > 1 ? " on average" : ""}`;
  const steps: string[] = [];
  if (low.length > 0 || r.lately > r.latelyIn)
    steps.push(
      r.latelyIn > 0 && r.lately > r.latelyIn
        ? `Set the budget by what comes in: ${took} and brought in **${money(r.latelyIn)}**. A budget above that is not paid for, so ${money(r.lately - r.latelyIn)} a month has to go.`
        : `Set the budget from what your months really cost: ${took}${r.latelyIn > 0 ? `, and ${money(r.latelyIn)} came in` : ""}. A month over that is then a real one, worth looking into.`,
    );
  if (one.length > 0) steps.push(`Put the big payments in the Planner as soon as you know of them, and count them in that month's budget before it starts. Then they are planned, not an overrun.`);
  if (daily.length > 0 && (daily.length >= other || steps.length === 0)) {
    const kinds = daily.flatMap((m) => (m.rose ? [m.rose.kind] : []));
    const first = [...new Set(kinds)].sort((a, b) => kinds.filter((x) => x === b).length - kinds.filter((x) => x === a).length)[0];
    if (first) steps.push(`Give ${first} a limit of its own: it ran highest above your other months, and a limit says so before the month is over.`);
  }
  if (raised.length > 0) steps.push(`When a budget is nearly used up, leave it as it is and let the month show over. That is the only way it tells you anything.`);
  const change = steps.length === 1 ? `**What would change it:** ${steps[0]!}` : `**What would change it**\n${steps.map((s) => `- ${s}`).join("\n")}`;

  if (only === "trend") return n < 6 ? way : `**${way.replace(/^(.*): (you are|no real)(.*)\.$/, (_, a: string, b: string, c: string) => `${b[0]!.toUpperCase()}${b.slice(1)}${c}.** ${a}.`)}${still}`;
  if (only === "step") return change;
  if (only === "worst") {
    const [first, ...next] = sorted;
    return `**${name(first!.ym)} was the furthest over, by ${money(by(first!))}.** ${money(first!.spent)} went out on a budget of ${money(first!.budget)}. ${reason(first!)}.${next.length > 0 ? ` After it ${next.length === 1 ? "is" : "are"} ${list(next.slice(0, 2).map((m) => `${name(m.ym)} (${money(by(m))} over)`))}.` : ""}`;
  }
  if (only === "best") {
    const best = [...r.full].sort((a, b) => by(a) - by(b))[0]!;
    return by(best) > 0
      ? `**${name(best.ym)} came the closest: over by only ${money(by(best))}.** ${money(best.spent)} went out on a budget of ${money(best.budget)}. No full month ended within it.`
      : `**${name(best.ym)} was the best: ${money(-by(best))} left.** ${money(best.spent)} went out on a budget of ${money(best.budget)}.`;
  }
  const verdictPart = `**My verdict: ${verdict}.**\n${reasons.map(([, , said]) => `- ${said}`).join("\n")}${habit}${cost}`;
  if (depth === "verdict") return [`${opens}${still}`, verdictPart, ...(steps.length > 0 ? [change] : [])].join("\n\n");
  return [
    `${opens}${still}`,
    verdictPart,
    `${depth === "short" && k > 3 ? "The three furthest over:\n\n" : ""}${table.join("\n")}${inside}`,
    ...more,
    ...(steps.length > 0 ? [change] : []),
  ].join("\n\n");
}
