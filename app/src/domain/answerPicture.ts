/**
 * Where the pictures go in a long answer, and which of its lists are one.
 *
 * ── Why ────────────────────────────────────────────────────────────────────
 *
 * The owner, 22 December 2026, on a long answer about their spending and
 * earning: "mix like showing visualization in the chat it self like mix with
 * the ai responses ... make sure always show accurate and not just trigger by
 * a keyword". The charts were cards of their own above the words, and a list
 * of amounts was five lines of text.
 *
 * So a chart is placed under the part of the answer that speaks of it, and a
 * list of amounts that can be compared is drawn as bars in the list's own
 * place. What decides is what the answer holds, never the words the question
 * used. A bar is drawn only from figures the app traced to the ledger: one
 * that did not match leaves the whole list as text, because a picture of a
 * wrong figure looks more certain than the figure does.
 */
import type { Chart } from "./charts";
import type { Block, Segment } from "./richText";

const textOf = (spans: readonly Segment[]): string => spans.map((s) => s.text).join("");

/** The heading a chart's section is given, the same words the model is told to use. */
export function chartHeading(chart: Chart): string {
  const over = chart.by === "month" || chart.by === "year" || chart.by === "week" || chart.by === "day";
  switch (chart.measure) {
    case "flow":
      return "Money in and out";
    case "budget":
      return "Against your budget";
    case "balance":
      return "What you hold";
    case "owed":
      return "What you owe";
    case "moved":
      return "What you moved";
    case undefined:
      break;
    default:
      return chart.title.split(",")[0]?.trim() || chart.title;
  }
  if (chart.fromAnswer) return chart.title;
  if (chart.against) return chart.direction === "revenue" ? "What came in, side by side" : "Side by side";
  if (over) return chart.direction === "revenue" ? "How your income moved" : "How your spending moved";
  if (chart.by === "wallet") return chart.direction === "revenue" ? "Where it came in" : "Which wallets paid";
  return chart.direction === "revenue" ? "What came in" : "Where it went";
}

/**
 * The words under a chart that stands at the top of its answer. Its own
 * heading, when that is the first one, is not drawn: the opening and what it
 * says of the chart above read on as one part.
 */
export function underTop(blocks: readonly Block[], top: Chart): readonly Block[] {
  const at = blocks.findIndex((b) => b.kind === "paragraph" && b.heading);
  const first = blocks[at];
  const its = first?.kind === "paragraph" && textOf(first.spans).replace(/[:.\s]+$/, "").toLowerCase() === chartHeading(top).toLowerCase();
  return its ? blocks.filter((_, i) => i !== at) : blocks;
}

/** The words a part of an answer uses when it speaks of this chart. */
function speaksOf(chart: Chart): RegExp {
  if (chart.measure === "flow") return /\b(?:in and out|cash ?flow|income (?:and|vs|against) (?:spending|expenses)|kept|month by month|trend)\b/i;
  if (chart.measure === "budget") return /\bbudgets?\b/i;
  if (chart.measure === "owed") return /\b(?:owe[ds]?|debts?|borrow\w*|credit)\b/i;
  if (chart.measure === "moved") return /\b(?:mov(?:e|ed|es|ing)|transfers?|transferred)\b/i;
  if (chart.measure === "balance") return /\b(?:balances?|hold|wallets?|accounts?)\b/i;
  if (chart.by === "month" || chart.by === "week" || chart.by === "day" || chart.by === "year") return /\b(?:month by month|trends?|over time|moved|changed|yearly|context|months)\b/i;
  return chart.direction === "revenue" ? /\b(?:income|earn\w*|came in|revenue|sources?)\b/i : /\b(?:spend\w*|spent|went|habits?|patterns?|categor\w*|expenses?)\b/i;
}

/**
 * After which block each chart goes: its own heading, else a heading that
 * speaks of it, else a paragraph that does, else after the opening. Every
 * chart is placed once and none is dropped.
 */
export function placeCharts(blocks: readonly Block[], charts: readonly Chart[]): ReadonlyMap<number, readonly Chart[]> {
  const out = new Map<number, Chart[]>();
  const usedHeading = new Set<number>();
  const put = (at: number, c: Chart): void => {
    out.set(at, [...(out.get(at) ?? []), c]);
  };
  const headings = blocks.flatMap((b, i) => (b.kind === "paragraph" && b.heading ? [{ i, text: textOf(b.spans).replace(/[:.\s]+$/, "") }] : []));
  const first = blocks.findIndex((b) => b.kind === "paragraph" && !b.heading);
  for (const c of charts) {
    const named = headings.find((h) => !usedHeading.has(h.i) && h.text.toLowerCase() === chartHeading(c).toLowerCase());
    const said = named ?? headings.find((h) => !usedHeading.has(h.i) && speaksOf(c).test(h.text));
    if (said) {
      usedHeading.add(said.i);
      // Under the heading's own opening words, when it has them: words, then the picture, then the rest.
      const next = blocks[said.i + 1];
      put(next?.kind === "paragraph" && !next.heading ? said.i + 1 : said.i, c);
      continue;
    }
    const para = headings.length === 0 ? blocks.findIndex((b, i) => i !== first && b.kind === "paragraph" && speaksOf(c).test(textOf(b.spans)) && !out.has(i)) : -1;
    put(para >= 0 ? para : Math.max(0, first), c);
  }
  return out;
}

export interface AnswerBar {
  readonly label: string;
  readonly value: number;
  /** The other figure on the line, when every line has two (`AnswerBars.pair`). */
  readonly second?: number;
  /** What the line said after its amounts: its share, its entry, a remark. */
  readonly rest: readonly Segment[];
  /** Its length beside the largest, 0 to 1; beside its own whole when it is "₱600.00 of ₱1,200.00". */
  readonly share: number;
  readonly secondShare?: number;
}

export interface AnswerBars {
  readonly rows: readonly AnswerBar[];
  readonly tone: "spending" | "revenue" | "plain";
  /**
   * Two figures a line. "of": the first is part of the second. "flow": money
   * in beside money out. "vs": the same thing at two times, or two of it.
   * `names` says what each figure is, in the answer's own words.
   */
  readonly pair?: { readonly kind: "of" | "vs" | "flow"; readonly names: readonly [string, string] };
}

/** The names a list can be of, so an amount beside something else is never drawn as if it could be compared. */
export interface BarNames {
  readonly spending: readonly string[];
  readonly income: readonly string[];
  readonly accounts: readonly string[];
}

const MONTH = "(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\\.?";
const PERIOD_WORDS = `(?:${MONTH}(?:\\s+20\\d{2})?|20\\d{2}|week\\s+\\d{1,2})(?:\\s+so\\s+far)?`;
const PERIOD = new RegExp(`^${PERIOD_WORDS}$`, "i");
const REST_OF = /^(?:others?|other\s+(?:smaller\s+|usual\s+)?(?:items|kinds|categories|spending)|everything\s+else|the\s+rest|smaller\s+items|unknown|not\s+named)$/i;
/** A line that is not one of the things being compared: a total of them, or what is left after them. */
const NOT_A_ROW = /\b(?:total|altogether|in\s+all|left(?:over)?|remain\w*|balance|safe|free|budget|income|revenue|spending|spent|saved?|savings|surplus|short(?:fall)?|kept|due|needs?|limit|usual|average|wallets?|accounts?|debt|owed?)\b/i;
const PESO = "(?:₱|PHP\\s?)([\\d,]+(?:\\.\\d{1,2})?)(?!\\d|\\.\\d|,\\d)";
/** "Food: ₱120.00", "Food = ₱120.00", "Food (₱120.00)". */
const NAMED_FIRST = new RegExp(`^\\s*([^:₱]{1,60}?)\\s*(?::|=|\\()\\s*${PESO}\\)?`);
/** "₱120.00 for Food", "₱51.70 in November". */
const AMOUNT_FIRST = new RegExp(`^\\s*${PESO}\\s+(?:went\\s+to\\s+|was\\s+spent\\s+on\\s+|spent\\s+on\\s+|for\\s+|on\\s+|in\\s+|of\\s+|from\\s+|to\\s+)?(?:your\\s+)?`, "i");

const centavos = (raw: string): number => {
  const [pesos = "0", cents = ""] = raw.replace(/,/g, "").split(".");
  return Number(pesos) * 100 + Number(cents.padEnd(2, "0").slice(0, 2));
};

/** The spans after the first `skip` characters, bold kept where it was. */
function after(spans: readonly Segment[], skip: number): Segment[] {
  let left = skip;
  const out: Segment[] = [];
  for (const s of spans) {
    if (left >= s.text.length) {
      left -= s.text.length;
      continue;
    }
    out.push(left > 0 ? { ...s, text: s.text.slice(left) } : s);
    left = 0;
  }
  const head = out[0];
  if (head) out[0] = { ...head, text: head.text.replace(/^[\s,;.:]+/, "") };
  const tail = out[out.length - 1];
  if (tail) out[out.length - 1] = { ...tail, text: tail.text.replace(/[\s.]+$/, "") };
  return out.filter((s) => s.text !== "");
}

type Sort = "spending" | "income" | "account" | "period" | "rest" | "other";

/** What a line of the list is about, its amount, and where that amount ends. */
interface Read {
  readonly label: string;
  readonly value: number;
  readonly sort: Sort;
  readonly end: number;
}

function readLine(text: string, names: BarNames): Read | null {
  const has = (list: readonly string[], n: string): string | undefined => list.find((x) => x.trim().toLowerCase() === n.toLowerCase());
  const sortOf = (label: string): Sort =>
    PERIOD.test(label)
      ? "period"
      : has(names.accounts, label)
        ? "account"
        : has(names.spending, label)
          ? "spending"
          : has(names.income, label)
            ? "income"
            : REST_OF.test(label)
              ? "rest"
              : "other";
  const named = NAMED_FIRST.exec(text);
  if (named?.[1] && named[2]) return { label: named[1].trim(), value: centavos(named[2]), sort: sortOf(named[1].trim()), end: named[0].length };
  const every = [...names.spending, ...names.income, ...names.accounts].map((n) => n.trim()).filter(Boolean).sort((x, y) => y.length - x.length);
  // "Netflix ₱85.00": no mark between them, so only a name of theirs.
  const first = every.find((n) => text.toLowerCase().startsWith(n.toLowerCase()) && new RegExp(`^\\s+${PESO}`).test(text.slice(n.length)));
  if (first) {
    const m = new RegExp(`^\\s+${PESO}`).exec(text.slice(first.length));
    if (m?.[1]) return { label: first, value: centavos(m[1]), sort: sortOf(first), end: first.length + m[0].length };
  }
  const amount = AMOUNT_FIRST.exec(text);
  if (amount?.[1]) {
    const rest = text.slice(amount[0].length);
    const period = new RegExp(`^${PERIOD_WORDS}(?![A-Za-z])`, "i").exec(rest)?.[0];
    const name = every.find((n) => rest.toLowerCase().startsWith(n.toLowerCase()) && !/^[A-Za-z]/.test(rest.slice(n.length)));
    const label = period ?? name;
    if (label) return { label: label.trim(), value: centavos(amount[1]), sort: sortOf(label.trim()), end: amount[0].length + label.length };
  }
  return null;
}

const OF = new RegExp(`^\\s*(spent|used|paid|saved|left|remaining)?\\s*(?:out\\s+)?of\\s+(?:your\\s+|the\\s+|its\\s+|a\\s+)?${PESO}(?:\\s+(budget(?:ed)?|allocated|allocation|limit|goal|planned|set\\s+aside))?`, "i");
const FLOW = new RegExp(`^\\s*(?:came\\s+)?(?:in|earned|received|income)\\s*(?:,|and|but|vs\\.?|versus|against|\\/)*\\s*${PESO}\\s*(?:went\\s+)?(?:out|spent|spending)\\b`, "i");
const VERSUS = new RegExp(`^\\s*(?:(?:in|for|on|this|so\\s+far\\s+in)\\s+)?((?:this\\s+|last\\s+)?[A-Za-z0-9 ]{0,18}?)\\s*,?\\s*(?:vs\\.?|versus|against|compared\\s+(?:to|with)|(?:up|down)\\s+from)\\s+${PESO}(?:\\s+(?:in|for|on)?\\s*((?:last\\s+|the\\s+)?[A-Za-z0-9 ]{0,18}?))?(?=[.,;()]|$)`, "i");

/** The second figure of a line, when it has one that says how it stands beside the first. */
function secondOf(rest: string): { readonly kind: "of" | "vs" | "flow"; readonly value: number; readonly names: readonly [string, string]; readonly end: number } | null {
  const flow = FLOW.exec(rest);
  if (flow?.[1]) return { kind: "flow", value: centavos(flow[1]), names: ["Money in", "Money out"], end: flow[0].length };
  const of = OF.exec(rest);
  if (of?.[2]) return { kind: "of", value: centavos(of[2]), names: [(of[1] ?? "").toLowerCase(), (of[3] ?? "").toLowerCase()], end: of[0].length };
  const vs = VERSUS.exec(rest);
  if (vs?.[2]) return { kind: "vs", value: centavos(vs[2]), names: [(vs[1] ?? "").trim(), (vs[3] ?? "").trim()], end: vs[0].length };
  return null;
}

const titled = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * A list as bars, or null when it is not one: two or more lines, each a name
 * and an amount, all of one sort (kinds, accounts or periods), and every
 * amount one the app traced. A name the lists do not hold ("Buffer") may sit
 * among kinds of theirs, never a total or what is left. Lines with two
 * figures that stand in the same way to each other are drawn as pairs.
 * Numbered lists stay as they are: those are steps, or a ranking the words
 * argue for.
 */
export function barsOf(items: readonly (readonly Segment[])[], names: BarNames, loose: readonly number[]): AnswerBars | null {
  if (items.length < 2 || items.length > 20) return null;
  const read = items.map((spans) => readLine(textOf(spans), names));
  if (read.some((r) => r === null)) return null;
  const rows = read as Read[];
  const known = rows.filter((r) => r.sort !== "rest" && r.sort !== "other");
  const sorts = new Set(known.map((r) => r.sort));
  if (sorts.size !== 1 || known.length < 2 || known.length < rows.length * 0.6) return null;
  const sort = [...sorts][0] as Sort;
  // Months beside a name is two sorts of thing; so is an account beside one it does not know.
  if (rows.some((r) => r.sort === "other" && (sort === "period" || sort === "account" || NOT_A_ROW.test(r.label) || r.label.split(/\s+/).length > 6))) return null;
  if (new Set(rows.map((r) => r.label.toLowerCase())).size !== rows.length) return null;
  const untraced = (c: number): boolean => loose.some((l) => Math.abs(l) === c);
  const tone = sort === "spending" ? "spending" : sort === "income" ? "revenue" : "plain";

  const seconds = rows.map((r, i) => secondOf(textOf(items[i] ?? []).slice(r.end)));
  const lead = seconds[0];
  const paired =
    lead &&
    seconds.every((x) => x && x.kind === lead.kind && x.value > 0 === true && x.names[0].toLowerCase() === lead.names[0].toLowerCase() && x.names[1].toLowerCase() === lead.names[1].toLowerCase());
  if (lead && paired && !rows.some((r, i) => untraced(r.value) || untraced(seconds[i]?.value ?? 0))) {
    const largest = Math.max(...rows.map((r) => r.value), ...seconds.map((x) => x?.value ?? 0));
    return {
      rows: rows.map((r, i) => {
        const x = seconds[i] as NonNullable<(typeof seconds)[number]>;
        const whole = lead.kind === "of" ? x.value : largest;
        return { label: r.label, value: r.value, second: x.value, rest: after(items[i] ?? [], r.end + x.end), share: Math.min(1, r.value / whole), secondShare: Math.min(1, x.value / whole) };
      }),
      tone,
      pair: { kind: lead.kind, names: lead.kind === "vs" ? [titled(lead.names[0]) || "Now", titled(lead.names[1]) || "Before"] : lead.names },
    };
  }

  if (rows.some((r) => r.value <= 0 || untraced(r.value))) return null;
  // Four weeks of the same amount: a picture of nothing.
  if (new Set(rows.map((r) => r.value)).size === 1 && rows.length > 2) return null;
  const largest = Math.max(...rows.map((r) => r.value));
  return { rows: rows.map((r, i) => ({ label: r.label, value: r.value, rest: after(items[i] ?? [], r.end), share: r.value / largest })), tone };
}

/**
 * A table of names and one amount each, as the lines of a list, so it is
 * drawn as one is. Null for any other table: two amounts a row are a
 * comparison, and a table says that better than one bar would.
 */
export function tableItems(table: Extract<Block, { kind: "table" }>): readonly (readonly Segment[])[] | null {
  if (table.head.length !== 2) return null;
  return table.rows.map((r) => [{ text: `${textOf(r[0] ?? [])}: ${textOf(r[1] ?? [])}`, bold: false }]);
}

/** A cell that holds an amount, a share or a count: set to the right, as figures are. */
/** A column of figures keeps its side when one cell says "Never" or "6 months": it was turned into words, and every amount in it went to the left. */
export const figureColumn = (cells: readonly (readonly Segment[])[]): boolean => {
  const filled = cells.filter((c) => c.some((s) => s.text.trim() !== ""));
  const figures = filled.filter(figureCell).length;
  return figures > 0 && filled.every((c) => figureCell(c) || c.map((s) => s.text).join("").trim().length <= 12);
};

export const figureCell = (spans: readonly Segment[]): boolean => /^[\s+\u2212-]*(?:₱|PHP\s?)?\s*[\u2212-]?\s*[\d,]+(?:\.\d+)?\s*%?$/.test(textOf(spans).trim());

/** Whether a chart in the same answer already shows this list: the same rows are never drawn twice. */
export function shownByChart(bars: AnswerBars, charts: readonly Chart[]): boolean {
  return charts.some((c) => {
    const rows = new Map(c.rows.map((r) => [r.label.toLowerCase(), [r.value, r.previous]] as const));
    return bars.rows.filter((b) => rows.get(b.label.toLowerCase())?.includes(b.value)).length * 2 >= bars.rows.length;
  });
}
