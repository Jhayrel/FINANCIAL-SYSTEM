/**
 * "What do you think about my spending habits", "is my spending getting
 * worse", "what should I cut", "how am I doing this month".
 *
 * An opinion is only as good as the figures under it. These went to the model
 * with the whole ledger's context and nothing worked out for the question, and
 * with no model answering they were the item chart said twice, or "The AI
 * model is not working" (23 December 2026 sweep; the owner: "make sure the
 * system work with or without ai"). The figures are worked out here and handed
 * to the model; with none answering, these words are the answer.
 */
import { namesWindow, narrowsToOne, windowOf, type Chart, type ChartRow } from "./charts";
import { daysInMonth, formatMedium, makeDate, MONTH_NAMES } from "./dates";
import { itemNamed } from "./lastTimeAsk";
import { figuresIn, withoutYears, type Centavos } from "./money";
import type { Span } from "./periodIn";
import { costOf, incomeOf } from "./totals";
import type { IsoDate, Transaction } from "./types";

export type HabitsKind = "review" | "month" | "worry" | "where" | "trend" | "cut" | "kind";

export interface HabitsAsk {
  readonly kind: HabitsKind;
  readonly span: Span;
  /** One kind of spending named: "what can I save on food". Only for a cut, a trend or a breakdown. */
  readonly item?: string | undefined;
  /** "Should I cut down on food": a yes or a no first, then where. "What do you think of my food": high, normal or low first. */
  readonly should?: true | "view" | undefined;
}

const MONEY = String.raw`(?:spending|spendings|expenses|finances?|money|budgeting|gastos)`;
const HABITS = String.raw`(?:${MONEY}\s+)?(?:habits?|patterns?|behaviou?rs?)`;
const REVIEW = new RegExp(
  String.raw`\b(?:review|analy[sz]e|assess|evaluate|judge|rate|check|look\s+at|study)\s+(?:all\s+)?(?:of\s+)?my\s+(?:whole\s+|entire\s+|overall\s+)?(?:${HABITS}|${MONEY})\b|\b(?:what|how)\s+(?:do|did|would)\s+(?:you|u)\s+(?:think|feel|say)\s+(?:about|of)\s+(?:the\s+way\s+i\s+spend|my\s+(?:${HABITS}|${MONEY}))\b|\b(?:what|how)(?:\s+(?:is|are)|'?s)\s+my\s+${HABITS}\b|\b(?:tell|explain|describe)\s+(?:me\s+)?(?:about\s+)?my\s+${HABITS}\b|\b(?:summar(?:y|i[sz]e)|recap)\b[^.?!]{0,40}\bmy\s+${HABITS}\b|\b(?:what|everything|all)\s+(?:do\s+)?(?:you|u)\s+know\s+about\s+my\s+(?:${HABITS}|${MONEY})\b|\bam\s+i\s+(?:good|bad|careful|responsible|wise|smart)\s+(?:with|at)\s+(?:my\s+)?(?:money|spending|budgeting|saving)\b`,
  "i",
);
const MONTH = /^\s*(?:so\s+|ok(?:ay)?\s+|hey\s+)?(?:how\s+(?:am|have)\s+i\s+(?:doing|been\s+doing|been)|how(?:'s|\s+is|\s+are|\s+was)\s+my\s+(?:month|finances?|money|spending)|how(?:'s|\s+is|\s+was|\s+has)\s+(?:this|the|last)\s+month(?:\s+been)?|how\s+(?:did|has)\s+(?:my|this|the|last)\s+month\s+(?:go|gone)|how\s+do\s+i\s+stand|what(?:'?s|\s+is)\s+my\s+(?:financial\s+|money\s+|current\s+|overall\s+)*(?:status|standing|situation|condition)|kumusta\s+(?:na\s+)?(?:ang\s+)?(?:pera|gastos|finances?)\s*(?:ko)?)(?:\s+(?:going|doing|looking|so\s+far|this\s+month|last\s+month|financially|with\s+(?:my\s+)?(?:money|spending|finances?|budget)|today|lately|now|in\s+[a-z]+(?:\s+\d{4})?|these\s+days))*\s*[?.!]*\s*$/i;
const WORRY = /^\s*(?:so\s+|ok(?:ay)?\s+)?(?:(?:should|must|do)\s+i\s+(?:need\s+to\s+|have\s+to\s+|really\s+)*(?:slow\s+down|hold\s+back|spend\s+less|stop\s+spending|be\s+(?:more\s+)?careful|tighten\s+(?:up|my\s+belt))|(?:am\s+i|did\s+i|have\s+i(?:\s+been)?)\s+(?:over\s*spen[dt]\w*|spen[dt]\w*\s+too\s+much)|should\s+i\s+(?:be\s+)?(?:worr(?:y|ied)|panic|concerned)|do\s+i\s+(?:need|have)\s+to\s+worry|am\s+i\s+(?:doing\s+)?(?:ok(?:ay)?|alright|fine|well|good|broke|in\s+trouble))(?:\s+(?:about|with|on)\s+(?:my\s+)?(?:money|spending|finances?|budget)|\s+(?:this\s+month|financially|now|right\s+now|so\s+far))*\s*[?.!]*\s*$/i;
const WHERE = /\bwhere\s+(?:is|are|does|do|did|has|have)\s+(?:all\s+)?(?:of\s+)?my\s+(?:money|cash|income|salary|pay)\s+(?:all\s+)?(?:go|goes|going|gone|went|disappear\w*)\b|\bsaan\s+(?:napupunta|pumupunta|napunta)\s+(?:ang\s+)?(?:pera|gastos)\b/i;
const TREND = new RegExp(
  String.raw`\b(?:is|are|has|have)\s+my\s+${MONEY}\s+(?:been\s+)?(?:getting\s+|going\s+|becoming\s+)?(?:worse|better|improv\w+|up|down|higher|lower|bigger|smaller|growing|increasing|decreasing|rising|falling|creeping\s+up)\b|\bam\s+i\s+(?:spending\s+more\s+and\s+more|getting\s+(?:better|worse)\s+(?:at|with)\s+(?:my\s+)?(?:money|spending|saving|budgeting)|improving)\b`,
  "i",
);
const CUT = new RegExp(
  String.raw`\b(?:what|where|which|how)\s+(?:(?:\d{1,2}|two|three|four|five|one)?\s*(?:items?|things?|kinds?|categor(?:y|ies)|parts?|expenses?|spending)\s+)?(?:(?:should|can|could|do|would)\s+(?:i|we|you)\s+)(?:start\s+to\s+|even\s+|first\s+)?(?:cut|cut\s+(?:down|back)|reduce|trim|lessen|stop\s+(?:buying|spending\s+on)|spend\s+less|save\s+(?:more|money|on|in|from)\b|tipid|lower\s+my\s+(?:spending|expenses))\b|\bwhat(?:\s+is|'?s|\s+are)\s+my\s+(?:worst|bad|biggest\s+bad)\s+(?:${MONEY}\s+)?habits?\b|\b(?:give|any|got|share|need)\b[^.?!]{0,20}\b(?:advice|tips?|suggestions?)\b(?!\s+(?:for|about|on)\s+(?!my\s+(?:money|spending|finances?|budget|saving)|saving|spending|money|how\s+to))|\bwhat\s+am\s+i\s+(?:wasting|overspending|spending\s+too\s+much)\b(?:\s+(?:my\s+)?money)?(?:\s+on)?\b|\bpaano\s+(?:ako\s+)?(?:makaka\w*|mag)\s*(?:tipid|save|ipon)\b`,
  "i",
);
/** One kind asked about by name: "is my food getting more expensive", "has gas gone up". */
const TREND_ONE =
  /\b(?:is|are|has|have|why\s+(?:is|are))\s+(?:my\s+|the\s+)?[a-z][a-z &]{1,24}?\s+(?:spending\s+|costs?\s+|expenses?\s+)?(?:been\s+|now\s+)?(?:(?:getting|going|becoming|gone|went|went\s+up)\s+(?:more\s+(?:expensive|costly)|cheaper|worse|better|up|down|higher|lower|bigger)|(?:growing|increasing|decreasing|rising|falling|creeping\s+up))\b|\bam\s+i\s+(?:spending|eating|buying)\s+more\s+(?:and\s+more\s+)?(?:on|for)\s+[a-z]/i;
/** "Should I cut down on food", "do I need to stop buying clothes": asked of one kind, a yes or a no first. */
const SHOULD_ONE =
  /^\s*(?:(?:so|and|but|ok(?:ay)?|then)\s+)*(?:should|must|do|can|could)\s+i\s+(?:(?:need|have)\s+to\s+|really\s+|start\s+to\s+)*(?:cut(?:\s+(?:down|back|off))?|reduce|lessen|slow\s+down|hold\s+back|spend\s+less|stop\s+(?:buying|spending|getting|eating))\b/i;
/** "What do you think of my food this month": how it stands first. It opened with "Only if you want the money for something else", the answer to another question (23 December 2026). */
const VIEW_ONE = /^\s*(?:(?:so|and|but|ok(?:ay)?|then)\s+)*(?:what|how)\s+(?:do|did|would)\s+(?:you|u)\s+(?:think|feel|say)\s+(?:about|of)\s+(?:my|the)\s+/i;
/**
 * One kind laid out in full: "break down my food this month", "a breakdown
 * of food", "my gas in detail". The first was read as an entry with its
 * amount missing, "How much was it?" (23 December 2026). By wallet or by day
 * is a chart's question, and a list of entries is a list.
 */
const PARTS = /\b(?:break(?:ing)?\s*-?\s*down|broken\s+down|in\s+(?:full\s+)?details?|detailed|full\s+(?:details?|picture|story|analysis)|everything\s+about|analy[sz]e|analysis\s+(?:of|on))\b/i;
const NOT_PARTS = /\bby\s+(?!(?:the\s+)?(?:now|today)\b)[a-z]+|\b(?:entry|entries|transactions?|list|receipts?|last\s+time|latest|income|salary|budget|balance|usual)\b|#\s*\d/i;
/** Another question with its own answer: a thing to buy, a file, a card, a debt, a picture asked for by name. */
const OTHER =
  /\b(?:pdf|csv|file|export|download|statement|set|make|create|add|record|log|delete|remove|move|change|edit|plan(?:s|ner)?|forecast|predict\w*|next\s+(?:week|month|year)|what\s+if|debts?|owe[ds]?|loan|credit|subscriptions?|bills?|goal|buy|afford|allocat\w*|colou?rs?|charts?|graphs?|draw|visuali\w*|compare|versus|vs)\b/i;

/** What is asked, and the days it is about, or null. */
export function readHabitsAsk(text: string, transactions: readonly Transaction[], asOf: IsoDate): HabitsAsk | null {
  // "I have 11 days left this month, what should I cut?": days to come, read as the last eleven (24 December 2026 replay).
  const said = text.trim().replace(/\s+/g, " ").replace(/\b(?:(?:i|we)(?:'ve|\s+have|\s+still\s+have|\s+only\s+have)?(?:\s+got)?\s+|there(?:'s|\s+are|\s+is)\s+)?(?:only\s+|still\s+)?\d{1,2}\s+(?:more\s+)?days?\s+(?:left|to\s+go|remaining)(?:\s+(?:in|of|this|before|until|till)\s+(?:the\s+|this\s+)?(?:month|end\s+of\s+(?:the\s+)?month))?\s*,?\s*/i, "");
  if (!said || said.length > 160 || said.startsWith("//") || /\n/.test(text.trim())) return null;
  const cuts = CUT.test(said) || SHOULD_ONE.test(said) || VIEW_ONE.test(said);
  const items = [...new Set(transactions.filter(cuts ? everyday : (t) => t.type === "Spending" && costOf(t) > 0).map((t) => t.item.trim()))].filter(Boolean);
  const item = itemNamed(said, items) ?? undefined;
  const should = CUT.test(said) || item === undefined ? undefined : SHOULD_ONE.test(said) ? (true as const) : VIEW_ONE.test(said) && !REVIEW.test(said) ? ("view" as const) : undefined;
  const kind: HabitsKind | null = CUT.test(said) || should ? "cut" : item && PARTS.test(said) && !NOT_PARTS.test(said) ? "kind" : TREND.test(said) || (item && TREND_ONE.test(said)) ? "trend" : REVIEW.test(said) ? "review" : WHERE.test(said) ? "where" : WORRY.test(said) ? "worry" : MONTH.test(said) ? "month" : null;
  if (!kind) return null;
  // Its own name out first: "Online Buy" is a kind, not something to buy.
  const rest = (item ? said.replace(new RegExp(item.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), " ") : said).replace(/\bstop\s+buying\b|\bget(?:ting)?\s+(?:better|worse)\b/gi, " ");
  if (OTHER.test(rest)) return null;
  // One amount named is about that amount, and one thing about that thing: a kind of spending can still be cut, or have grown.
  if (figuresIn(withoutYears(said)).some((f) => f >= 10_000)) return null;
  const one: { readonly item?: string; readonly should?: true | "view" } = item && (kind === "cut" || kind === "trend" || kind === "kind") && !narrowsToOne(kind === "kind" ? rest.replace(PARTS, " ") : rest, transactions) ? { item, ...(should ? { should } : {}) } : {};
  if ((kind === "kind" || should) && !one.item) return null;
  // The worry is the whole sentence, so nothing else is in it: "do I need to slow down" is not about needs.
  if (!one.item && kind !== "worry" && narrowsToOne(said, transactions)) return null;
  const month = { from: `${asOf.slice(0, 8)}01`, to: asOf, name: `${MONTH_NAMES[Number(asOf.slice(5, 7)) - 1]} ${asOf.slice(0, 4)}` };
  if (kind === "trend" || !namesWindow(said) || /\b(?:today|lately|these\s+days|now)\b/i.test(said)) return { kind, span: month, ...one };
  const w = windowOf(said, asOf);
  return w.from > asOf ? null : { kind, span: { ...w, to: w.to > asOf ? asOf : w.to }, ...one };
}

const back = (asOf: IsoDate, months: number): { year: number; month: number } => {
  const at = Number(asOf.slice(0, 4)) * 12 + Number(asOf.slice(5, 7)) - 1 - months;
  return { year: Math.floor(at / 12), month: (at % 12) + 1 };
};
const listed = (names: readonly string[]): string => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);
/** A note after an amount: "for a new controller", and as written when it already starts with one ("for the bike", "from the shop"). */
export const noteFor = (note: string): string => (/^(?:for|from|at|in|on|to|with|sa|para|kay|ng)\b/i.test(note.trim()) ? ` ${note.trim()}` : ` for ${note.trim()}`);
const everyday = (t: Transaction): boolean => t.type === "Spending" && t.category === "Spending" && t.item.trim() !== "" && costOf(t) > 0;
const sum = (rows: readonly Transaction[]): Centavos => rows.reduce((v, t) => v + costOf(t), 0);

/**
 * Whether spending is going up: the last three whole months against the three
 * before them. Null with fewer than four whole months on record, which is too
 * few to call a direction. The month running is never judged: it is not over.
 */
export function trendWords(transactions: readonly Transaction[], asOf: IsoDate, money: (c: Centavos) => string): string | null {
  const first = transactions.reduce((v, t) => (costOf(t) > 0 && t.date < v ? t.date : v), asOf);
  const months = [6, 5, 4, 3, 2, 1].map((n) => back(asOf, n)).filter((m) => makeDate(m.year, m.month, 1) >= `${first.slice(0, 8)}01` && (first.slice(8) === "01" || makeDate(m.year, m.month, 1) > first));
  if (months.length < 4) return null;
  const now = months.slice(-3);
  const was = months.slice(0, -3);
  const of = (set: typeof months): readonly Transaction[] => transactions.filter((t) => costOf(t) > 0 && set.some((m) => t.date.slice(0, 7) === `${m.year}-${String(m.month).padStart(2, "0")}`));
  const a = Math.round(sum(of(now)) / now.length);
  const b = Math.round(sum(of(was)) / was.length);
  if (b === 0) return null;
  const by = Math.round(((a - b) / b) * 100);
  const names = (set: typeof months): string => (set.length === 1 ? MONTH_NAMES[set[0]!.month - 1]! : `${MONTH_NAMES[set[0]!.month - 1]} to ${MONTH_NAMES[set[set.length - 1]!.month - 1]}`);
  const lead = by > 5 ? `**Yes, it is going up: ${by}% more a month.**` : by < -5 ? `**No, it is going down: ${-by}% less a month.**` : "**It is about level.**";
  const kindOf = (set: typeof months): Map<string, Centavos> => {
    const m = new Map<string, Centavos>();
    for (const t of of(set)) if (t.type === "Spending" && t.item.trim()) m.set(t.item.trim(), (m.get(t.item.trim()) ?? 0) + costOf(t) / set.length);
    return m;
  };
  const kNow = kindOf(now);
  const kWas = kindOf(was);
  const moves = [...new Set([...kNow.keys(), ...kWas.keys()])]
    .map((n) => ({ n, now: Math.round(kNow.get(n) ?? 0), was: Math.round(kWas.get(n) ?? 0) }))
    .map((m) => ({ ...m, by: m.now - m.was }))
    .filter((m) => Math.abs(m.by) >= 5_000)
    .sort((x, y) => (by < -5 ? x.by - y.by : y.by - x.by))
    .filter((m) => (by < -5 ? m.by < 0 : m.by > 0))
    .slice(0, 3);
  return [
    `${lead} ${money(a)} a month went out in ${names(now)}, against ${money(b)} in ${names(was)}.`,
    moves.length > 0 ? `${by < -5 ? "What fell the most" : "What grew the most"}, a month:\n${moves.map((m) => `- ${m.n}: ${money(m.now)}, was ${money(m.was)}`).join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** The whole months behind today on record, newest last, six at most. */
function monthsBehind(rows: readonly Transaction[], asOf: IsoDate): { year: number; month: number }[] {
  const first = rows.reduce((v, t) => (t.date < v ? t.date : v), asOf);
  return [6, 5, 4, 3, 2, 1].map((n) => back(asOf, n)).filter((m) => makeDate(m.year, m.month, 1) >= first || makeDate(m.year, m.month, 1).slice(0, 7) === first.slice(0, 7));
}
const inMonth = (rows: readonly Transaction[], m: { year: number; month: number }): Transaction[] => rows.filter((t) => t.date.slice(0, 7) === `${m.year}-${String(m.month).padStart(2, "0")}`);
const monthsNamed = (set: readonly { month: number }[]): string =>
  set.length === 1 ? MONTH_NAMES[set[0]!.month - 1]! : `${MONTH_NAMES[set[0]!.month - 1]} to ${MONTH_NAMES[set[set.length - 1]!.month - 1]}`;

/**
 * One kind, dearer or more often. Two different things to do something about:
 * a price that went up is not a habit that grew. Null with too few months.
 */
export function trendOneWords(transactions: readonly Transaction[], item: string, asOf: IsoDate, money: (c: Centavos) => string): string | null {
  // A bill too: "is water getting dearer" is a question about a price.
  const rows = transactions.filter((t) => t.type === "Spending" && costOf(t) > 0 && t.item.trim() === item);
  const months = monthsBehind(transactions.filter(everyday), asOf);
  if (months.length < 4) return null;
  const now = months.slice(-3);
  const was = months.slice(0, -3);
  const per = (set: typeof months): { a: Centavos; n: number; each: Centavos } => {
    const all = set.flatMap((m) => inMonth(rows, m));
    return { a: Math.round(sum(all) / set.length), n: Math.round(all.length / set.length), each: all.length > 0 ? Math.round(sum(all) / all.length) : 0 };
  };
  const [x, y] = [per(now), per(was)];
  if (x.a === 0 && y.a === 0) return null;
  const by = y.a === 0 ? 100 : Math.round(((x.a - y.a) / y.a) * 100);
  const lead = y.a === 0 ? `**Yes: ${item} is new.**` : by > 5 ? `**Yes, ${item} is going up: ${by}% more a month.**` : by < -5 ? `**No, ${item} is going down: ${-by}% less a month.**` : `**${item} is about level.**`;
  const times = (v: number): string => `${v} ${v === 1 ? "time" : "times"} a month`;
  const dearer = y.each === 0 ? 0 : (x.each - y.each) / y.each;
  const oftener = y.n === 0 ? 0 : (x.n - y.n) / y.n;
  const why =
    y.each === 0 || x.each === 0
      ? ""
      : Math.abs(dearer) < 0.05 && Math.abs(oftener) < 0.1
        ? `Both how often and what one costs are about the same: ${times(x.n)}, ${money(x.each)} each.`
        : `${Math.abs(oftener) < 0.1 ? `It is as often as before, ${times(x.n)}` : `It is ${oftener > 0 ? "more" : "less"} often, ${times(x.n)} and was ${y.n}`}. ${
            Math.abs(dearer) < 0.05 ? `One costs about the same, ${money(x.each)}` : `One costs ${dearer > 0 ? "more" : "less"}, ${money(x.each)} and was ${money(y.each)}`
          }.`;
  return [`${lead} ${money(x.a)} a month went to it in ${monthsNamed(now)}, against ${money(y.a)} in ${monthsNamed(was)}.`, why].filter(Boolean).join("\n\n");
}

/** Where one kind goes and what less of it gives back. Null when there is none of it in those days. */
export function cutOneWords(transactions: readonly Transaction[], item: string, span: Span, asOf: IsoDate, money: (c: Centavos) => string, should: boolean | "view" = false): string | null {
  const line = cutLines(transactions, span, { wants: [], needs: [] }).find((l) => l.name === item);
  if (!line) return null;
  const running = span.to === asOf;
  const rows = transactions.filter((t) => everyday(t) && t.item.trim() === item && t.date >= span.from && t.date <= span.to);
  const over = line.spent - line.usual;
  const beside =
    line.usual === 0
      ? "and there is none in a usual month"
      : isPast(line)
        ? `${money(over)} more than ${running ? "the same days usually take" : "a usual month"}`
        : -over >= Math.max(10_000, line.usual / 20)
          ? `${money(-over)} less than ${running ? "the same days usually take" : "a usual month"}`
          : `about what ${running ? "the same days usually take" : "a usual month takes"}`;
  const each = Math.round(line.spent / line.count);
  // What it goes on, as written on the entries, when the same words come back.
  const said = new Map<string, Transaction[]>();
  for (const t of rows) {
    const d = t.description.trim().toLowerCase();
    if (d && d !== item.toLowerCase()) said.set(d, [...(said.get(d) ?? []), t]);
  }
  const often = [...said].filter(([, ts]) => ts.length >= 2).sort((a, b) => sum(b[1]) - sum(a[1])).slice(0, 3);
  const big = [...rows].sort((a, b) => costOf(b) - costOf(a)).slice(0, 3).filter((t) => costOf(t) >= each * 1.5);
  const weekly = line.count >= 8;
  const low = -over >= Math.max(10_000, line.usual / 20);
  const view = line.usual === 0 ? "New for you." : isPast(line) ? (over >= line.usual / 4 ? "High for you." : "A little high for you.") : low ? "Low for you." : "Normal for you.";
  const call = !should ? "" : should === "view" ? `**${view}** ` : isPast(line) ? (over >= line.usual / 4 ? "**Yes.** " : "**A little.** ") : low ? "**No need to.** " : "**Only if you want the money for something else.** ";
  return [
    `${call}**${item} is ${money(line.spent)} ${running ? "so far this month" : `in ${span.name}`}**, ${beside}. ${line.count === 1 ? "It is one entry" : `It is ${line.count} entries, about ${money(each)} each`}.`,
    often.length > 0 ? `What comes back the most:\n${often.map(([d, ts]) => `- ${d}: ${money(sum(ts))}, ${ts.length} times`).join("\n")}` : "",
    big.length > 0 ? `The biggest ${big.length === 1 ? "one is" : "are"} ${listed(big.map((t) => `${money(costOf(t))}${t.description.trim() && t.description.trim().toLowerCase() !== item.toLowerCase() ? noteFor(t.description) : ""} (#${String(t.recordNumber).padStart(4, "0")})`))}.` : "",
    [
      weekly ? `One fewer a week is about ${money(each * 4)} a month, at what one costs now.` : "",
      isPast(line) && line.usual > 0 ? `Back at its usual, ${money(over)} would still be there.` : "",
    ]
      .filter(Boolean)
      .join(" "),
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** The same days of the three months before a stretch, or those whole months when it is a whole one. */
function sameDaysBefore(span: Span): { from: IsoDate; to: IsoDate }[] {
  const day = Number(span.to.slice(8));
  const whole = span.to === makeDate(Number(span.to.slice(0, 4)), Number(span.to.slice(5, 7)), daysInMonth(Number(span.to.slice(0, 4)), Number(span.to.slice(5, 7))));
  return [1, 2, 3].map((n) => back(span.from, n)).map((m) => {
    const last = daysInMonth(m.year, m.month);
    return { from: makeDate(m.year, m.month, 1), to: makeDate(m.year, m.month, whole ? last : Math.min(day, last)) };
  });
}

/** Entries few enough to be shown one by one rather than added up by what they were. */
const FEW = 8;

interface WhatFor {
  readonly name: string;
  readonly n: number;
  readonly sum: Centavos;
}
/** A kind's entries added up by what each says it was, the largest first. */
function whatFor(rows: readonly Transaction[], item: string): WhatFor[] {
  const groups = new Map<string, WhatFor>();
  for (const t of rows) {
    const said = t.description.trim();
    const own = said !== "" && said.toLowerCase() !== item.toLowerCase();
    const key = own ? said.toLowerCase() : "";
    const g = groups.get(key) ?? { name: own ? `${said.charAt(0).toUpperCase()}${said.slice(1)}` : BLANK, n: 0, sum: 0 };
    groups.set(key, { ...g, n: g.n + 1, sum: g.sum + costOf(t) });
  }
  return [...groups.values()].sort((a, b) => b.sum - a.sum);
}
const BLANK = "No description";
/** Most of it says nothing of what it was, so adding it up by that tells nothing. */
const mostlyBlank = (lines: readonly WhatFor[], total: Centavos): boolean => (lines.find((g) => g.name === BLANK)?.sum ?? 0) * 2 > total;
const ofKind = (transactions: readonly Transaction[], item: string, span: Span): Transaction[] =>
  transactions.filter((t) => t.type === "Spending" && costOf(t) > 0 && t.item.trim() === item && t.date >= span.from && t.date <= span.to);

/**
 * The one picture of a kind in full, and only one that is the answer itself:
 * what it went on, when that is more than can be read one by one. Two lines
 * of a chart, by day and by month, stood over three purchases when "what are
 * those?" was asked (owner, 24 December 2026: "the charting is so random
 * like it show random charts"). Null when the entries are few enough to be
 * shown themselves, or say too little to be told apart.
 */
export function kindChart(transactions: readonly Transaction[], item: string, span: Span): Chart | null {
  const rows = ofKind(transactions, item, span);
  const lines = whatFor(rows, item);
  if (rows.length <= FEW || lines.length < 3 || mostlyBlank(lines, sum(rows))) return null;
  const shown = lines.length > 10 ? lines.slice(0, 9) : lines;
  const rest = lines.slice(shown.length);
  const all = [...shown, ...(rest.length > 0 ? [{ name: `${rest.length} more`, n: rest.reduce((v, g) => v + g.n, 0), sum: rest.reduce((v, g) => v + g.sum, 0) }] : [])];
  const top = Math.max(1, ...all.map((g) => g.sum));
  return {
    title: `What ${item} went on, ${span.name}`,
    by: "item",
    kind: "bars",
    rows: all.map((g) => ({ label: g.name.length > 40 ? `${g.name.slice(0, 38).trim()}...` : g.name, value: g.sum, share: g.sum / top, count: g.n })),
    total: sum(rows),
    othersCount: 0,
    direction: "spending",
  };
}

/**
 * One kind in full: what it came to beside its usual, what it went on, the
 * days, the accounts and its limit. Null when there is none of it in those
 * days, which another answer says.
 */
/** What a longer answer about one kind adds: every entry of it, and the same kind month by month (24 December 2026: "I want a longer answer" got the same one). */
export function kindInFull(transactions: readonly Transaction[], item: string, span: Span, asOf: IsoDate, money: (c: Centavos) => string): string {
  const rows = [...ofKind(transactions, item, span)].sort((a, b) => a.date.localeCompare(b.date) || a.recordNumber - b.recordNumber);
  const most = 40;
  const oneYear = span.from.slice(0, 4) === span.to.slice(0, 4);
  const table =
    rows.length > FEW
      ? [
          `**Every entry**${rows.length > most ? `, the last ${most} of ${rows.length}` : ""}`,
          "",
          "| Entry | Day | What | Amount |",
          "|---|---|---|---:|",
          ...rows.slice(-most).map((t) => `| #${String(t.recordNumber).padStart(4, "0")} | ${MONTH_NAMES[Number(t.date.slice(5, 7)) - 1]!.slice(0, 3)} ${Number(t.date.slice(8))}${oneYear ? "" : `, ${t.date.slice(0, 4)}`} | ${(t.description.trim() || item).replace(/\|/g, "/").slice(0, 60)} | ${money(costOf(t))} |`),
        ].join("\n")
      : "";
  // Not asked "is it", so not answered with a yes or a no.
  const months = (trendOneWords(transactions, item, asOf, money) ?? "").replace(/^(\**)(?:Yes|No), (.)/, (_, b: string, c: string) => `${b}${c.toUpperCase()}`);
  return [table, months ? `**Month by month**\n\n${months}` : ""].filter(Boolean).join("\n\n");
}

export function kindWords(transactions: readonly Transaction[], item: string, span: Span, asOf: IsoDate, money: (c: Centavos) => string, limit: Centavos = 0, drawn = false): string | null {
  const all = transactions.filter((t) => t.type === "Spending" && costOf(t) > 0 && t.item.trim() === item);
  const rows = ofKind(transactions, item, span);
  if (rows.length === 0) return null;
  const total = sum(rows);
  const oneMonth = span.from.slice(0, 7) === span.to.slice(0, 7) && span.from.endsWith("-01");
  const before = oneMonth ? sameDaysBefore(span) : [];
  const usual = before.length > 0 ? Math.round(before.reduce((v, w) => v + sum(all.filter((t) => t.date >= w.from && t.date <= w.to)), 0) / before.length) : 0;
  const over = total - usual;
  const running = oneMonth && span.to === asOf;
  const beside = !oneMonth || usual === 0 ? "" : Math.abs(over) < Math.max(10_000, usual / 20) ? `, about what ${running ? "the same days usually take" : "a usual month takes"}` : `, ${money(Math.abs(over))} ${over > 0 ? "more" : "less"} than ${running ? "the same days usually take" : "a usual month"}`;
  const lines = whatFor(rows, item);
  const shown = lines.length > 8 ? lines.slice(0, 7) : lines;
  const rest = lines.slice(shown.length);
  const cell = (t: string): string => t.replace(/\|/g, "/").slice(0, 60);
  /*
   * "What are those?": the entries themselves, each by its number, when they
   * are few enough to read. Two lines of a chart by day and by month stood
   * over three purchases (24 December 2026: "the charting is so random").
   */
  const few = rows.length > 1 && rows.length <= FEW;
  const table = few || drawn || (rows.length > FEW && mostlyBlank(lines, total))
    ? [
        ...(few ? [] : ["The largest of them:", ""]),
        "| Entry | Day | What | Amount |",
        "|---|---|---|---:|",
        ...[...rows]
          .sort((a, b) => costOf(b) - costOf(a) || b.date.localeCompare(a.date))
          .slice(0, few ? FEW : 5)
          .map((t) => `| #${String(t.recordNumber).padStart(4, "0")} | ${MONTH_NAMES[Number(t.date.slice(5, 7)) - 1]!.slice(0, 3)} ${Number(t.date.slice(8))}${oneMonth ? "" : `, ${t.date.slice(0, 4)}`} | ${cell(t.description.trim() || "No description")} | ${money(costOf(t))} |`),
      ].join("\n")
    : lines.length < 2
      ? ""
      : [
          "| What | Times | Total |",
          "|---|---:|---:|",
          ...shown.map((g) => `| ${cell(g.name)} | ${g.n} | ${money(g.sum)} |`),
          ...(rest.length > 0 ? [`| ${rest.length} more | ${rest.reduce((v, g) => v + g.n, 0)} | ${money(rest.reduce((v, g) => v + g.sum, 0))} |`] : []),
        ].join("\n");
  const days = new Map<string, Centavos>();
  const paid = new Map<string, Centavos>();
  for (const t of rows) {
    days.set(t.date, (days.get(t.date) ?? 0) + costOf(t));
    if (t.fromWallet) paid.set(t.fromWallet, (paid.get(t.fromWallet) ?? 0) + costOf(t));
  }
  const top = [...days].sort((a, b) => b[1] - a[1])[0]!;
  const accounts = [...paid].sort((a, b) => b[1] - a[1]);
  const each = Math.round(total / rows.length);
  return [
    `**${item} is ${money(total)} ${running ? "so far this month" : `in ${span.name}`}**${beside}. ${rows.length === 1 ? "It is one entry" : `It is ${rows.length} entries on ${days.size} ${days.size === 1 ? "day" : "days"}, about ${money(each)} each`}.`,
    table,
    [
      rows.length > (few ? 4 : 2) && days.size > 1 ? `The most in one day is ${money(top[1])}, on ${formatMedium(top[0] as IsoDate)}.` : "",
      accounts.length > 1 ? `Paid from ${listed(accounts.map(([name, v]) => `${name} ${money(v)}`))}.` : accounts.length === 1 ? `All paid from ${accounts[0]![0]}.` : "",
      limit > 0 ? (total > limit ? `Its limit is ${money(limit)}: ${money(total - limit)} past it.` : `Its limit is ${money(limit)}: ${money(limit - total)} left.`) : "",
    ]
      .filter(Boolean)
      .join(" "),
  ]
    .filter(Boolean)
    .join("\n\n");
}

export interface CutLine {
  readonly name: string;
  readonly spent: Centavos;
  readonly count: number;
  /** What the same days of the three months before came to, on average. */
  readonly usual: Centavos;
  readonly want: boolean;
  readonly biggest: Transaction;
}

/** Which kinds are wants and which are needs, as the owner marked them on Settings. */
export interface Kinds {
  readonly wants: readonly string[];
  readonly needs: readonly string[];
}

/** The kinds of everyday spending a cut could start with, the best place first. Bills, subscriptions and what the owner calls a need are never here. */
export function cutLines(transactions: readonly Transaction[], span: Span, kinds: Kinds): CutLine[] {
  const before = sameDaysBefore(span);
  const rows = transactions.filter((t) => everyday(t) && t.date >= span.from && t.date <= span.to);
  const past = transactions.filter(everyday);
  const byKind = new Map<string, Transaction[]>();
  for (const t of rows) byKind.set(t.item.trim(), [...(byKind.get(t.item.trim()) ?? []), t]);
  const loose = new Set(kinds.wants.map((w) => w.trim().toLowerCase()));
  const kept = new Set(kinds.needs.map((w) => w.trim().toLowerCase()));
  return [...byKind]
    .filter(([name]) => !kept.has(name.toLowerCase()))
    .map(([name, ts]) => ({
      name,
      spent: sum(ts),
      count: ts.length,
      usual: Math.round(before.reduce((v, w) => v + sum(past.filter((t) => t.item.trim() === name && t.date >= w.from && t.date <= w.to)), 0) / before.length),
      want: loose.has(name.toLowerCase()),
      biggest: [...ts].sort((a, b) => costOf(b) - costOf(a))[0]!,
    }))
    // Past its usual first, a want counting double: it is the easier one to leave out.
    .sort((a, b) => weight(b) - weight(a));
}

/** Past its usual by enough to say so: a twentieth of it and a hundred pesos. */
const isPast = (l: CutLine): boolean => l.spent - l.usual >= Math.max(10_000, l.usual / 20);
/** What is past its usual comes before what is only frequent or a want, however large that is. */
const weight = (l: CutLine): number => (isPast(l) ? 1e12 + (l.spent - l.usual) * (l.want ? 2 : 1) : l.want ? l.spent : l.count >= 8 ? l.spent / 2 : 0);

/** Where to cut, in the device's own words. Null when there is no everyday spending in the days asked for. */
/** How many places to cut were asked for: "which 2 items should I cut first". Null when none was said. */
export function howManyCuts(text: string): number | null {
  const m = /\b(?:which|what)\s+(\d{1,2}|one|two|three|four|five)\s+(?:items?|things?|kinds?|categor(?:y|ies)|parts?|expenses?)\b/i.exec(text);
  if (!m?.[1]) return null;
  const n = /^\d/.test(m[1]) ? Number(m[1]) : ["one", "two", "three", "four", "five"].indexOf(m[1].toLowerCase()) + 1;
  return n >= 1 && n <= 8 ? n : null;
}

export function cutWords(transactions: readonly Transaction[], span: Span, asOf: IsoDate, kinds: Kinds, money: (c: Centavos) => string, most: number | null = null): string | null {
  const lines = cutLines(transactions, span, kinds);
  const total = lines.reduce((v, l) => v + l.spent, 0);
  if (lines.length === 0 || total === 0) return null;
  const running = span.to === asOf;
  const picked = lines.filter((l) => weight(l) > 0).slice(0, most ?? 4);
  const top = picked.length > 0 ? picked : lines.slice().sort((a, b) => b.spent - a.spent).slice(0, 3);
  const first = top[0]!;
  const overOf = (l: CutLine): Centavos => l.spent - l.usual;
  const say = (l: CutLine): string => {
    const over = overOf(l);
    const plain = l.biggest.description.trim() === "" || l.biggest.description.trim().toLowerCase() === l.name.toLowerCase();
    const why =
      l.count >= 8
        ? `${l.count} entries, about ${money(Math.round(l.spent / l.count))} each`
        : l.count === 1
          ? `one entry${plain ? "" : `, ${l.biggest.description.trim()}`} (#${String(l.biggest.recordNumber).padStart(4, "0")})`
          : `${l.count} entries, the biggest ${money(costOf(l.biggest))}${plain ? "" : noteFor(l.biggest.description)} (#${String(l.biggest.recordNumber).padStart(4, "0")})`;
    const beside = l.usual === 0 ? "not in a usual month" : over > 100 ? `${money(over)} more than usual` : over < -100 ? `${money(-over)} less than usual` : "about as usual";
    return `- **${l.name}**${l.want ? ", a want" : ""}: ${money(l.spent)}, ${beside}. ${why.charAt(0).toUpperCase()}${why.slice(1)}.`;
  };
  const past = top.filter(isPast);
  const back3 = past.reduce((v, l) => v + overOf(l), 0);
  const often = top.find((l) => l.count >= 8);
  const lead =
    isPast(first)
      ? `**Start with ${first.name}.** It is ${money(first.spent)} ${running ? "so far this month" : `in ${span.name}`}${first.usual > 0 ? `, ${money(overOf(first))} more than the same days usually take` : ", and a usual month has none"}.`
      : `**Nothing is past its usual.** ${first.name} is the easiest to steer: ${money(first.spent)} over ${first.count} ${first.count === 1 ? "entry" : "entries"}.`;
  return [
    lead,
    top.map(say).join("\n"),
    [
      past.length > 0 ? `${past.length > 1 ? `With ${listed(past.map((l) => l.name))} at their usual, ` : `With ${past[0]!.name} at its usual, `}${money(back3)} would still be there.` : "",
      often ? `One ${often.name} entry fewer a week is about ${money(Math.round(often.spent / often.count) * 4)} a month, at what one costs now.` : "",
    ]
      .filter(Boolean)
      .join(" "),
    `This is everyday spending, ${money(total)} from ${formatMedium(span.from)} to ${formatMedium(span.to)}. Bills and subscriptions are not in it.`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** The places to cut beside what those days usually take: the same figures the words name. */
export function cutChart(transactions: readonly Transaction[], span: Span, asOf: IsoDate, kinds: Kinds, most: number | null = null): Chart | null {
  const lines = cutLines(transactions, span, kinds).filter((l) => weight(l) > 0).slice(0, most ?? 4);
  if (lines.length < 2) return null;
  const top = Math.max(1, ...lines.flatMap((l) => [l.spent, l.usual]));
  const rows = lines.map((l) => ({ label: l.name, value: l.spent, share: l.spent / top, count: l.count, previous: l.usual, previousShare: l.usual / top })) as ChartRow[];
  return {
    title: `Where a cut could start, ${span.name}`,
    by: "item",
    kind: "bars",
    rows,
    total: lines.reduce((v, l) => v + l.spent, 0),
    othersCount: 0,
    direction: "spending",
    against: { name: span.to === asOf ? "a usual month by now" : "a usual month", now: span.to === asOf ? `${span.name} so far` : span.name, total: lines.reduce((v, l) => v + l.usual, 0) },
  };
}

/**
 * "Should I slow down", "am I overspending": yes or no first, and what says so.
 * The pace alone answered "About as usual" with the budget ₱3,021.00 past
 * and more going out than coming in.
 */
export function worryLead(
  at: { readonly transactions: readonly Transaction[]; readonly asOf: IsoDate; readonly past: Centavos; readonly set: Centavos; readonly pace: string },
  money: (c: Centavos) => string,
): string {
  const rows = at.transactions.filter((t) => t.date >= `${at.asOf.slice(0, 8)}01` && t.date <= at.asOf);
  const out = sum(rows);
  const into = rows.reduce((v, t) => v + incomeOf(t), 0);
  const fast = /^\*\*More than usual/.test(at.pace);
  const why = [
    at.past > 0 ? `spending is ${money(at.past)} past its ${money(at.set)} budget` : "",
    out > into ? `${money(out - into)} more went out than came in this month` : "",
    fast ? "it is running ahead of a usual month" : "",
  ].filter(Boolean);
  if (why.length === 0) return `**No.** ${at.set > 0 ? "It is inside the budget" : "It is not ahead of a usual month"}, and more came in than went out.`;
  return `**Yes, slow down.** ${listed(why).replace(/^./, (c) => c.toUpperCase())}.${fast ? "" : " The pace itself is a usual one, so what is tight is the money, not a new habit."}`;
}

/** The spending budget of the month running, in a sentence. Empty when none is set. */
export function budgetLine(set: Centavos, spent: Centavos, daysLeft: number, money: (c: Centavos) => string): string {
  if (set <= 0) return "";
  const left = set - spent;
  return left < 0
    ? `**Budget:** ${money(-left)} past the ${money(set)} set for spending.`
    : `**Budget:** ${money(spent)} of the ${money(set)} for spending is used, ${money(left)} left${daysLeft > 0 ? ` for ${daysLeft} ${daysLeft === 1 ? "day" : "days"}` : ""}.`;
}

/** What the model is handed, and how to answer it. */
export function habitsWorked(kind: HabitsKind, words: string): string {
  const how: Record<HabitsKind, string> = {
    review: "They asked what you think of their spending. Open with a straight verdict in one or two sentences, good or bad, and why. Then explain what is behind it from the figures below, and end with the one change that would matter most.",
    month: "They asked how they are doing. Open with a straight verdict in one or two sentences. Then the two or three figures below that decide it, and what to do for the rest of the month.",
    worry: "They asked whether to worry or slow down. Answer yes or no first, with the reason that weighs the most, then the one or two figures behind it and what to do for the rest of the month.",
    where: "They asked where their money goes. Name the few things that take the most and what is behind them: one big purchase or many small ones.",
    trend: "They asked whether it is getting better or worse. Answer yes or no first, with the two monthly figures, then what moved it.",
    kind: "They asked for one kind of spending in full. Open with the total beside its usual, keep the table as it is, then say in your own words what stands out in it.",
    cut: "They asked where to cut. Name the one place to start and why, then the others in order. Be practical: say what to skip or lower, and what it gives back.",
  };
  return [
    how[kind],
    "Every figure below is worked out by the app and right. Use only these for amounts, and keep any headings exactly as they are and in the same order. Never say that you are showing or drawing a chart.",
    "",
    words,
  ].join("\n");
}
