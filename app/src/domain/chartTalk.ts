/**
 * A short question about the chart just drawn: "what went up the most",
 * "why", "whats the top one", "which month was the highest", "show its
 * entries", "by how much".
 *
 * The owner, 21 December 2026: "Think of scenario like this like following
 * up with the current like an actual conversation", and 23 December: "ai is
 * forgetting about the topic". A sweep of such talks that day found the
 * ones about a chart wrong or without an answer: "why" under July against
 * August explained July against June, "whats the top one" under a month's
 * spending had nothing to say, and "what did I buy that month" after July
 * was named the dearest listed August.
 *
 * What is read here is the talk, never a word alone: only with a chart on
 * screen, only a short message that names nothing the chart does not hold,
 * and with what the messages since the chart have settled on (a kind, a
 * month, a day), so "why" and "show those" after "what went up the most"
 * are about that kind. The figures are the chart's own. A kind folded into
 * "Other" is worked out from the ledger, and only when the ledger adds up to
 * what the chart says; otherwise the rows drawn are all that is spoken of.
 *
 * What needs the entries themselves is put as a whole question ("show my
 * Food entries in August 2026"), which every reader already answers.
 */
import { namesWindow, overTime, percentOf, windowOf, type Chart, type ChartRow } from "./charts";
import { addDays, formatMedium, getYear, MONTH_NAMES, MONTH_NAMES_SHORT } from "./dates";
import { entryLine } from "./ledgerList";
import { formatMoney, type Centavos } from "./money";
import { inPeriod } from "./pickAsk";
import { costOf, incomeOf, writtenOffAsSpending } from "./totals";
import type { IsoDate, Transaction } from "./types";

export interface ChartTalkLists {
  readonly asOf: IsoDate;
  /** The rows every report reads: an entry that covers days, as its days (`spreadCovered`). */
  readonly transactions: readonly Transaction[];
  /** The entries as they were saved, for the ones named in an answer. */
  readonly saved: readonly Transaction[];
  /** The kinds, bills, subscriptions and income kinds: one the chart does not hold makes the message about something else. */
  readonly names: readonly string[];
}

export type ChartTalk =
  /** Worked out here, from the chart's own figures. */
  | { readonly kind: "say"; readonly words: string; /** It asks for a view, not only a figure. */ readonly view?: true }
  /** The same question, whole. */
  | { readonly kind: "ask"; readonly text: string }
  /** One question for each period of a comparison, in their order. */
  | { readonly kind: "asks"; readonly texts: readonly string[] };

/** A stretch of time, and how a question names it. */
interface Spot {
  readonly from: IsoDate;
  readonly to: IsoDate;
  readonly unit: "day" | "week" | "month" | "year" | "span";
}

/** What the messages since the chart have settled on. */
interface Focus {
  readonly row: string | null;
  readonly spot: Spot | null;
  /** Its entries were just listed: "the biggest one" is one of those now, never a row of the chart. */
  readonly listed: boolean;
  /** How the row was chosen, for "by how much". */
  readonly by: "moved" | "size" | null;
}

const NOWHERE: Focus = { row: null, spot: null, listed: false, by: null };

/* ── The chart, taken apart ─────────────────────────────────────────────── */

const isIncome = (c: Chart): boolean => (c.direction ?? (/^income\b/i.test(c.title) ? "revenue" : "spending")) === "revenue";
/** "Spending", "Income", "Food", "Transport and Food": what the chart is of. */
const subjectOf = (c: Chart): string => c.title.split(/ by (?:item|wallet|category|description|day|week|month|year)\b/)[0]!.trim();
const isWhole = (c: Chart): boolean => /^(?:spending|income)$/i.test(subjectOf(c));
/** "August 2026", "2026": the period in the title, the way the chart says it. */
const periodSaid = (c: Chart): string => {
  const at = / by (?:item|wallet|category|description|day|week|month|year)\b,?\s*/.exec(c.title);
  return at ? c.title.slice(at.index + at[0].length).trim() : "";
};
const periodOf = (c: Chart, asOf: IsoDate): { readonly from: IsoDate; readonly to: IsoDate } | null => {
  if (c.against?.periods) return c.against.periods.now;
  const said = periodSaid(c);
  if (!said || !namesWindow(said)) return null;
  const w = windowOf(said, asOf);
  return { from: w.from, to: w.to };
};

const endOfMonth = (d: IsoDate): IsoDate => addDays(`${addDays(`${d.slice(0, 7)}-28`, 4).slice(0, 7)}-01`, -1);
/** A stretch by what it is. One still running ends today, and is still that month or that year. */
const spotOf = (from: IsoDate, to: IsoDate, asOf: IsoDate): Spot => {
  if (from === to) return { from, to, unit: "day" };
  if (from.endsWith("-01") && from.slice(0, 7) === to.slice(0, 7) && (to === endOfMonth(from) || to === asOf)) return { from, to, unit: "month" };
  if (from.endsWith("-01-01") && from.slice(0, 4) === to.slice(0, 4) && (to.endsWith("-12-31") || to === asOf)) return { from, to, unit: "year" };
  return { from, to, unit: "span" };
};

/** "in July 2026", "on August 22, 2026", "from August 3 to August 9, 2026": read back by every reader. */
function when(s: Spot): string {
  if (s.unit === "day") return `on ${formatMedium(s.from)}`;
  if (s.unit === "month") return `in ${MONTH_NAMES[Number(s.from.slice(5, 7)) - 1]} ${s.from.slice(0, 4)}`;
  if (s.unit === "year") return `in ${s.from.slice(0, 4)}`;
  return `from ${s.from.slice(0, 4) === s.to.slice(0, 4) ? formatMedium(s.from).replace(/, \d{4}$/, "") : formatMedium(s.from)} to ${formatMedium(s.to)}`;
}

/** The days one row of a chart over time stands for. */
function spotOfRow(label: string, chart: Chart, asOf: IsoDate): Spot | null {
  const month = /^([A-Z][a-z]+) (20\d{2})$/.exec(label);
  if (month) {
    const at = MONTH_NAMES.indexOf(month[1] as (typeof MONTH_NAMES)[number]);
    if (at < 0) return null;
    const from = `${month[2]}-${String(at + 1).padStart(2, "0")}-01`;
    return { from, to: endOfMonth(from), unit: "month" };
  }
  if (/^20\d{2}$/.test(label)) return { from: `${label}-01-01`, to: `${label}-12-31`, unit: "year" };
  const day = /^(Week of )?([A-Z][a-z]{2}) (\d{1,2})$/.exec(label);
  const w = periodOf(chart, asOf);
  if (!day || !w) return null;
  const at = MONTH_NAMES_SHORT.findIndex((m) => m.slice(0, 3) === day[2]);
  if (at < 0) return null;
  // The year is the one that puts the day inside the chart: a chart from December to January holds two.
  for (const year of [getYear(w.from), getYear(w.to)]) {
    const d = `${year}-${String(at + 1).padStart(2, "0")}-${String(Number(day[3])).padStart(2, "0")}`;
    if (!day[1] && d >= w.from && d <= w.to) return { from: d, to: d, unit: "day" };
    // The first week of a month may begin in the month before, and only its days inside the chart are counted.
    if (day[1] && addDays(d, 6) >= w.from && d <= w.to) return { from: d < w.from ? w.from : d, to: addDays(d, 6) > w.to ? w.to : addDays(d, 6), unit: "week" };
  }
  return null;
}

interface Line {
  readonly label: string;
  readonly now: Centavos;
  readonly was: Centavos;
  readonly count: number;
  readonly countWas: number;
  readonly rows: readonly Transaction[];
}

const nameOf = (t: Transaction): string => t.item.trim() || (writtenOffAsSpending(t) ? "Money Send" : "(no item)");
const entriesOf = (rows: readonly Transaction[]): number => new Set(rows.map((t) => t.coveredBy ?? t.id)).size;

/**
 * Every row of a chart, the ones folded into "Other" too, with the period
 * before it when it is a comparison. From the ledger when the ledger adds up
 * to the chart; the rows drawn, when it does not (a chart narrowed in a way
 * that is not read back here).
 */
function linesOf(chart: Chart, lists: ChartTalkLists): readonly Line[] {
  const drawn = chart.rows
    .filter((r) => !/^Other\b/.test(r.label))
    .map((r): Line => ({ label: r.label, now: r.value, was: r.previous ?? 0, count: r.count, countWas: 0, rows: [] }));
  const now = periodOf(chart, lists.asOf);
  if (overTime(chart.by) || !now || !["item", "wallet", "category"].includes(chart.by)) return drawn;
  const income = isIncome(chart);
  const valueOf = income ? incomeOf : costOf;
  const key = (t: Transaction): string => (chart.by === "wallet" ? (income ? t.toWallet : t.fromWallet).trim() || "(none)" : chart.by === "category" ? t.category.trim() || "(none)" : nameOf(t));
  const only = isWhole(chart) ? null : new Set(drawn.map((l) => l.label));
  const add = (from: IsoDate, to: IsoDate): Map<string, Transaction[]> => {
    const out = new Map<string, Transaction[]>();
    for (const t of lists.transactions) {
      if (t.date < from || t.date > to || t.date > lists.asOf || valueOf(t) <= 0) continue;
      const k = key(t);
      if (only && !only.has(k)) continue;
      out.set(k, [...(out.get(k) ?? []), t]);
    }
    return out;
  };
  const a = add(now.from, now.to);
  const before = chart.against?.periods?.before;
  const b = before ? add(before.from, before.to) : new Map<string, Transaction[]>();
  const sum = (rows: readonly Transaction[] | undefined): Centavos => (rows ?? []).reduce((s, t) => s + valueOf(t), 0);
  const total = (m: Map<string, Transaction[]>): Centavos => [...m.values()].reduce((s, rows) => s + sum(rows), 0);
  if (total(a) !== chart.total || (before && total(b) !== chart.against?.total)) return drawn;
  return [...new Set([...a.keys(), ...b.keys()])]
    .map((label): Line => ({ label, now: sum(a.get(label)), was: sum(b.get(label)), count: entriesOf(a.get(label) ?? []), countWas: entriesOf(b.get(label) ?? []), rows: a.get(label) ?? [] }))
    .sort((x, y) => y.now - x.now || y.was - x.was || x.label.localeCompare(y.label));
}

/* ── The message, taken apart ───────────────────────────────────────────── */

const LEAD = /^(?:(?:and|so|ok(?:ay)?|then|but|now|wait|also|hmm+|oh|ah|well|please|pls|can\s+you|could\s+you|tell\s+me|just|(?:what|how)\s+about)\s+)+/;
const TAIL = /(?:\s+(?:please|pls|po|naman|ba|nga|then|though|tho|here|there|now|(?:in|on|from|of)\s+(?:it|that|this|there|them|those|these|all|(?:the|that|this)\s+(?:chart|graph|list|comparison))|between\s+(?:them|the\s+two)))+$/;

const plain = (said: string): string =>
  said
    .toLowerCase()
    .replace(/[‘’`]/g, "'")
    .replace(/[^a-z0-9'%\s]/g, " ")
    .replace(/\b(what|which|where|when|who|how|that)'?s\b/g, "$1 is")
    .replace(/\bit's\b/g, "it is")
    .replace(/\s+/g, " ")
    .trim()
    .replace(LEAD, "")
    .replace(TAIL, "")
    .trim();

const UP = String.raw`(?:up|increas\w*|r[oi]se\w*|risen|gr[eo]w\w*|grown|jump\w*|climb\w*|spik\w*|higher|tumaas|lumaki)`;
const DOWN = String.raw`(?:down|decreas\w*|dropp?\w*|f[ae]ll\w*|declin\w*|shr[aiu]nk\w*|lower|less|bumaba|lumiit|reduc\w*)`;
const MOVED = String.raw`(?:chang\w*|moved?|differ\w*|shift\w*)`;
/** "What went up the most", "which kind dropped", "anything that rose", "the biggest increase". */
const ASKS_MOVE = (way: string): RegExp =>
  new RegExp(
    String.raw`^(?:(?:show\s+(?:me\s+)?|list\s+(?:me\s+)?)?(?:which|what|where|anything|everything|alin|ano)\b(?:\s+(?!(?:is|was)\s+(?:the\s+)?(?:total|average))[a-z']+){0,6}?\s+${way}\b|did\s+(?:any(?:thing)?|it|they|something)\b(?:\s+[a-z']+){0,3}?\s+${way}\b|(?:(?:what|which)\s+(?:is|was)\s+)?(?:the\s+|my\s+)?(?:biggest|largest|highest|top|most|greatest)\s+${way}\b)`,
  );
const ASKS_UP = ASKS_MOVE(UP);
const ASKS_DOWN = ASKS_MOVE(DOWN);
const ASKS_CHANGE = ASKS_MOVE(MOVED);
const WENT_LOW = new RegExp(String.raw`\b(?:low\w*|${DOWN})\b`);
/** "Why it declines", "why did it drop", "why does food go up": the move itself, in any of its words. */
const WHY_MOVED = String.raw`^(?:but\s+)?(?:why|bakit|how\s+come)\s+(?:(?:is|was|did|does|do|has)\s+)?(?:it|that|this|the\s+(?:total|spending|amount)|my\s+spending)\s+(?:(?:so|suddenly|go|goes|went|is|was|got|get|really)\s+)*(?:${DOWN}|${UP})(?:\s+(?:so\s+(?:much|low|high)|a\s+lot|suddenly))?$`;
/** "Why", "why is it lower", "what made it go up", "what caused that", "explain the difference". */
const WHY_ASKED =
  /^(?:(?:but\s+)?(?:why|bakit|how\s+come)(?:\s+(?:is|was|did|does|are|were)\s+(?:it|that|this|the\s+(?:total|spending|difference|change|month|day))(?:\s+(?:so|too|that|go|went|going|get|got|happen(?:ed)?|much|higher|lower|high|low|big|small|bigger|smaller|less|more|up|down|different|expensive))*|\s+(?:so|the\s+(?:difference|change|drop|increase|rise))(?:\s+(?:much|high|low))?|\s+that)?|(?:what|ano)\s+(?:is|was)\s+(?:the\s+)?(?:reason|cause)(?:\s+(?:for|of)\s+(?:it|that))?|what\s+(?:happened|(?:caused|made|drove|explains)\s+(?:it|that|this|the\s+(?:difference|change|drop|increase))(?:\s+(?:go\s+)?(?:so\s+)?(?:up|down|higher|lower|high|low|happen))?)|explain(?:\s+(?:it|that|this|the\s+(?:difference|change)))?)$/;
const ASKS_WHY = new RegExp(`(?:${WHY_ASKED.source})|(?:${WHY_MOVED})`);
const MOST = String.raw`(?:top|biggest|bigger|largest|larger|highest|higher|most|more|greatest|greater|main|number\s+one|no\s+1|pinaka\s*mataas|pinaka\s*malaki|peak)`;
const LEAST = String.raw`(?:smallest|smaller|lowest|lower|least|less|cheapest|cheaper|tiniest|pinaka\s*mababa|pinaka\s*maliit)`;
const THING = String.raw`(?:one|kind|category|item|type|part|slice|bar|source|wallet|account|month|day|week|year|date|point|spending|expense|cost|income)`;
const ASKS_TOP = (rank: string): RegExp =>
  new RegExp(
    String.raw`^(?:(?:what|which|alin|ano|when|where)(?:\s+(${THING}))?(?:\s+(?:is|was|had|has|did\s+i\s+(?:spend|earn|get|receive)))?\s+(?:the\s+|my\s+|ang\s+)?${rank}(?:\s+(${THING}))?(?:\s+(?:is|was)\s+(?:it|that))?|(?:show\s+(?:me\s+)?)?(?:the\s+|my\s+)?${rank}(?:\s+(${THING}))?|(?:what|which)\s+(${THING})\s+(?:did\s+i\s+(?:spend|earn|get|receive)|(?:cost|took|has|had|is|was)(?:\s+me)?)\s+(?:the\s+)?${rank})$`,
  );
const TOP = ASKS_TOP(MOST);
const LOW = ASKS_TOP(LEAST);
/** Of a comparison: "which was higher", "which month is lower", "so august is less". */
const ASKS_SIDE = new RegExp(String.raw`^(?:which|what|alin)(?:\s+(?:one|month|week|year|period|of\s+(?:them|the\s+two)))?\s+(?:is|was)\s+(?:the\s+)?(?:${MOST}|${LEAST})(?:\s+one)?$`);
/** "And up?", "what about down", once what went the other way was said. */
const OTHER_WAY = /^(?:what\s+)?(?:(?:the\s+)?(?:ones?\s+)?(?:that\s+)?(?:went\s+)?)?(up|down|higher|lower|increases?|drops?|decreases?)$/;
/** "What's second", "and the next one", "the third". */
const ASKS_RANK = /^(?:(?:what|which)(?:\s+one)?\s+(?:is|was|comes|about)\s+)?(?:the\s+)?(second|2nd|next|third|3rd|fourth|4th|fifth|5th)(?:\s+(?:one|kind|biggest|largest|highest|item|category|month|day|week))?(?:\s+(?:is|was)\s+(?:it|that))?$/;
const ASKS_GAP = /^(?:by\s+how\s+much|how\s+much\s+(?:more|less|higher|lower|bigger|smaller|is\s+the\s+(?:difference|gap))(?:\s+(?:is|was)\s+(?:it|that))?|(?:what|how\s+much)\s+(?:is|was)\s+(?:the\s+)?(?:difference|gap|change)|(?:the\s+)?(?:difference|gap))$/;
/** The entries behind it: "show its entries", "show those", "list them", "open them", "what's in it". */
const ASKS_ROWS =
  /^(?:(?:show|list|see|view|open|give|let\s+me\s+see)\s+(?:me\s+)?(?:(?:all\s+)?(?:of\s+)?(?:it|its|that|the|those|these|them|their|this|my)(?:\s+(?:month|day|week|year|kind|category)(?:'?s)?)?\s*)?(?:all\s+)?(?:the\s+)?(?:entries|entry|transactions|records|ones|purchases|details?)?(?:\s+(?:for|of|in|from|on|under)\s+(?:it|that|those|them|this)(?:\s+(?:month|day|week|year|kind|category))?)?|(?:which|what)\s+(?:are\s+)?(?:the\s+)?(?:entries|transactions|purchases)(?:\s+(?:are\s+(?:they|those|these|in\s+it)|made\s+(?:it|that)(?:\s+up)?))?|what\s+(?:are|were)\s+(?:they|those|these)|what\s+(?:is|was)\s+(?:in\s+(?:it|that)|it\s+for))$/;
/** "What did I buy that month", "what did I spend on that day". */
const ASKS_BOUGHT = /^what\s+(?:did\s+i|have\s+i)\s+(?:buy|bought|get|pay(?:\s+for)?|spend(?:\s+(?:it|on))*|spent(?:\s+on)?|purchase)(?:\s+(?:in|on|during|for)?\s*(?:it|that|then)(?:\s+(?:month|day|week|year|one))?|\s+then)?$/;
/** "The biggest purchase", "what was the most expensive one": one entry, once a kind or a month is settled on. */
const ASKS_ENTRY = /^(?:(?:show\s+me|what\s+(?:is|was)|which\s+(?:is|was)|which\s+one\s+(?:is|was))\s+)?(?:the\s+|my\s+|its\s+)?(biggest|largest|highest|most\s+expensive|dearest|cheapest|smallest|lowest)(?:\s+(?:one|entry|purchase|expense|buy|payment|item|thing))?$/;
const ASKS_BREAK = /^(?:break\s+(?:it|that|this|them)(?:\s+(?:month|day|week|year))?\s+down|break\s*down\s+(?:it|that|this)(?:\s+(?:month|day|week|year))?|(?:full\s+|the\s+)?break\s*down|what\s+(?:is|was)\s+it\s+made\s+(?:of|up\s+of)|split\s+(?:it|that)(?:\s+(?:month|day|week|year))?)$/;
const ASKS_OTHER = /^(?:(?:what|which)\s+(?:is|are|kinds\s+are)\s+(?:in(?:side)?\s+)?|show\s+(?:me\s+)?|list\s+|open\s+|and\s+)?(?:the\s+)?(?:others?|rest|other\s+(?:ones?|kinds?|categories|\d+|\d+\s+kinds)|remaining(?:\s+ones?)?)$/;
const ASKS_SHARE = /^(?:(?:what|how\s+many|how\s+much)\s+(?:percent(?:age)?|%|share|part)(?:\s+(?:is|was)\s+(?:it|that|this))?(?:\s+of\s+(?:it|the\s+total|all|everything|my\s+(?:total\s+)?spending))?|(?:the\s+)?(?:percent(?:age)?|share))$/;
const ASKS_AVERAGE = /^(?:(?:what|how\s+much)\s+(?:is|was)\s+(?:the\s+|my\s+)?)?average(?:\s+(?:a|per|each)\s+(?:day|week|month|year))?$/;
const ASKS_TOTAL = /^(?:(?:how\s+much|what|magkano)\s+(?:is|was|are)\s+(?:the\s+|it\s+|that\s+|they\s+|those\s+)?(?:in\s+all|in\s+total|total|altogether|all\s+together|lahat)|(?:the\s+)?total|in\s+(?:all|total)|altogether)$/;
const ASKS_COUNT = /^how\s+many\s+(?:entries|times|purchases|transactions)(?:\s+(?:is|was|are|were)\s+(?:it|that|they|there|those))?$/;
const ASKS_VIEW =
  /^(?:(?:is|was)\s+(?:it|that|this)\s+(?:a\s+)?(?:good|bad|ok(?:ay)?|fine|normal|healthy|better|worse|improving|(?:good|bad)\s+(?:thing|sign|news))(?:\s+or\s+(?:bad|not|worse|good))?|(?:am\s+i|are\s+we)\s+(?:doing\s+)?(?:better|worse|well|ok(?:ay)?|good|improving|fine)|(?:good|bad)\s+(?:or|thing\s+or)\s+(?:bad|not)|(?:what|how)\s+do\s+you\s+(?:think|feel)(?:\s+(?:about|of)\s+(?:it|that|this))?|(?:any\s+)?(?:thoughts|opinion|verdict|advice)|your\s+(?:thoughts|opinion|verdict|take|say)|what\s+(?:is|are)\s+your\s+(?:thoughts|opinion|verdict|take|say)(?:\s+(?:about|on)\s+(?:it|that|this))?|should\s+i\s+(?:worry|be\s+(?:worried|concerned))|which(?:\s+(?:one|month|week|year))?\s+(?:is|was)\s+(?:better|worse))$/;

/** Which unit a question names: "which day was the highest" under a chart of kinds or of months. */
const unitIn = (t: string): "day" | "week" | "month" | "year" | null => /\b(day|week|month|year)\b/.exec(t)?.[1] as ("day" | "week" | "month" | "year") | undefined ?? (/\bdate\b/.test(t) ? "day" : null);

const NTH = ["second", "third", "fourth", "fifth"] as const;
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const many = (n: number, one: string, more: string): string => `${n} ${n === 1 ? one : more}`;
const entries = (n: number): string => many(n, "entry", "entries");
const listed = (parts: readonly string[]): string => (parts.length < 2 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`);
const byChange = (a: Line, b: Line): number => Math.abs(b.now - b.was) - Math.abs(a.now - a.was) || a.label.localeCompare(b.label);

/* ── The answer to one message ──────────────────────────────────────────── */

interface Step {
  readonly talk: ChartTalk;
  readonly focus: Focus;
}

const say = (words: string, focus: Focus, view = false): Step => ({ talk: { kind: "say", words, ...(view ? { view: true as const } : {}) }, focus });
const ask = (text: string, focus: Focus): Step => ({ talk: { kind: "ask", text: text.replace(/\s+/g, " ").trim() }, focus });

/** The names a chart's rows and the owner's lists hold, for what a message is about. */
function rowIn(t: string, lines: readonly Line[], names: readonly string[]): { readonly row: string | null; readonly rest: string; readonly other: boolean } {
  const flat = (n: string): string => n.toLowerCase().replace(/[^a-z0-9%]+/g, " ").trim();
  const has = (n: string): boolean => n.length > 1 && new RegExp(`(?:^| )${n.replace(/ /g, " +")}(?:'?s)?(?= |$)`).test(t);
  const found = [...lines.map((l) => l.label)].filter((l) => has(flat(l))).sort((a, b) => b.length - a.length);
  const row = found[0] ?? null;
  const rest = row ? t.replace(new RegExp(`(^| )(?:my |the )?${flat(row).replace(/ /g, " +")}(?:'?s)?(?= |$)`), "$1it").replace(/\s+/g, " ").trim() : t;
  const other = names.some((n) => flat(n) !== (row ? flat(row) : "") && !(row && flat(row).includes(flat(n))) && has(flat(n)));
  return { row, rest, other };
}

/** A comparison's two sides, the way a sentence says them. */
function sides(chart: Chart): { readonly now: string; readonly was: string; readonly other: string } {
  const now = (chart.against?.now ?? "").replace(/,.*$/, "").trim();
  const was = chart.against?.name ?? "";
  return { now: inPeriod(now), was: inPeriod(was), other: was };
}

function movedWords(lines: readonly Line[], chart: Chart, way: "up" | "down" | "change", focus: Focus): Step {
  const { now, was, other } = sides(chart);
  const change = (l: Line): Centavos => l.now - l.was;
  const picked = lines.filter((l) => (way === "up" ? change(l) > 0 : way === "down" ? change(l) < 0 : change(l) !== 0)).sort(byChange);
  const top = picked[0];
  if (!top) {
    const least = [...lines].filter((l) => change(l) !== 0).sort((a, b) => Math.abs(change(a)) - Math.abs(change(b)))[0];
    const none = way === "change" ? "**Nothing changed**" : `**Nothing went ${way}**`;
    return say(`${none}: ${way === "change" ? "every one is" : `every one is the same or ${way === "up" ? "less" : "more"}`} ${way === "change" ? `the same as ${other}` : `than ${other}`}.${least && way !== "change" ? ` The closest is ${least.label}, ${formatMoney(Math.abs(change(least)))} ${change(least) > 0 ? "more" : "less"}.` : ""}`, focus);
  }
  const by = formatMoney(Math.abs(change(top)));
  const head = way === "change" ? `**${top.label} changed the most, ${by} ${change(top) > 0 ? "more" : "less"}**` : `**${top.label} went ${way} the most, by ${by}**`;
  const next = picked.slice(1, 4).map((l) => `${l.label}, ${formatMoney(Math.abs(change(l)))} ${change(l) > 0 ? "more" : "less"}`);
  return say(
    `${head}: ${top.now === 0 ? `none ${now}` : `${formatMoney(top.now)} ${now}`}, against ${top.was === 0 ? "none" : formatMoney(top.was)} ${was}.${next.length > 0 ? ` Next: ${next.join("; ")}.` : ` Nothing else ${way === "change" ? "changed" : `went ${way}`}.`}`,
    { row: top.label, spot: null, listed: false, by: "moved" },
  );
}

/** Why a comparison came out as it did: what pulled it one way, and what pushed it the other. */
function whyApart(lines: readonly Line[], chart: Chart): string {
  const { now, other } = sides(chart);
  const before = chart.against!.total;
  const moved = chart.total - before;
  const up = lines.filter((l) => l.now > l.was).sort(byChange);
  const down = lines.filter((l) => l.now < l.was).sort(byChange);
  const part = (l: Line): string => `${l.label}, ${formatMoney(Math.abs(l.now - l.was))} ${l.now > l.was ? "more" : "less"}`;
  const rose = up.length > 0 ? `What went up: ${up.slice(0, 3).map(part).join("; ")}.` : "Nothing went up.";
  const fell = down.length > 0 ? `What went down: ${down.slice(0, 3).map(part).join("; ")}.` : "Nothing went down.";
  const sum = (ls: readonly Line[]): Centavos => ls.reduce((s, l) => s + Math.abs(l.now - l.was), 0);
  if (moved === 0) return `**The same in all as ${other}**, ${formatMoney(chart.total)}, though not the same things. ${rose} ${fell}`;
  const head = `**${formatMoney(Math.abs(moved))} ${moved > 0 ? "more" : "less"} than ${other}**: ${formatMoney(chart.total)} ${now}, against ${formatMoney(before)}.`;
  const both = up.length > 0 && down.length > 0 ? ` In all, ${formatMoney(sum(down))} came off and ${formatMoney(sum(up))} was added.` : "";
  return `${head} ${moved > 0 ? `${rose} ${fell}` : `${fell} ${rose}`}${both}`;
}

/** Why one row of a comparison moved: more or fewer entries, dearer ones, and the largest of them. */
function whyRow(l: Line, chart: Chart, saved: readonly Transaction[]): string {
  const { now, was } = sides(chart);
  const income = isIncome(chart);
  const change = l.now - l.was;
  const head = `**${l.label} is ${change === 0 ? "the same" : `${formatMoney(Math.abs(change))} ${change > 0 ? "more" : "less"}`}**: ${l.now === 0 ? `none ${now}` : `${formatMoney(l.now)} ${now}`}, against ${l.was === 0 ? "none" : formatMoney(l.was)} ${was}.`;
  if (l.rows.length === 0 && l.countWas === 0) return head;
  const out = [head];
  if (l.count > 0 && l.countWas > 0) {
    const each = Math.round(l.now / l.count);
    const eachWas = Math.round(l.was / l.countWas);
    const count = l.count === l.countWas ? `${entries(l.count)} in both` : `${entries(l.count)} against ${l.countWas}`;
    const price = Math.abs(each - eachWas) * 20 < eachWas ? "at about the same price each" : `each ${formatMoney(each)} on average, against ${formatMoney(eachWas)}`;
    out.push(`It was ${count}, ${price}.`);
  }
  const valueOf = income ? incomeOf : costOf;
  const top = [...l.rows].sort((a, b) => valueOf(b) - valueOf(a)).filter((t, i, all) => all.findIndex((x) => (x.coveredBy ?? x.id) === (t.coveredBy ?? t.id)) === i).slice(0, 3);
  // The entry as it was saved, not one day's part of it.
  const whole = (t: Transaction): Transaction => saved.find((x) => x.id === (t.coveredBy ?? t.id)) ?? t;
  if (top.length > 0) out.push(`${top.length === 1 ? "The entry" : `The ${top.length} largest ${now}`}:\n${top.map((t) => entryLine(whole(t))).join("\n")}`);
  return out.join(" ");
}

/** Which of the two periods was higher. */
function whichSide(chart: Chart): string {
  const { now, was, other } = sides(chart);
  const before = chart.against!.total;
  const apart = chart.total - before;
  if (apart === 0) return `**The same**: ${formatMoney(before)} each.`;
  const name = (chart.against?.now ?? "").replace(/,.*$/, "").trim();
  return apart > 0
    ? `**${cap(name)} is higher, by ${formatMoney(apart)}**: ${formatMoney(chart.total)}, against ${formatMoney(before)} ${was}.`
    : `**${cap(other)} ${/\bdays\b/.test(other) ? "were" : "was"} higher, by ${formatMoney(-apart)}**: ${formatMoney(before)}, against ${formatMoney(chart.total)} ${now}.`;
}

/** Whether a comparison came out better or worse, and what to look at. */
function viewApart(lines: readonly Line[], chart: Chart): string {
  const { other } = sides(chart);
  const before = chart.against!.total;
  const moved = chart.total - before;
  const income = isIncome(chart);
  const better = income ? moved > 0 : moved < 0;
  const near = before > 0 && Math.abs(moved) * 20 <= before;
  const up = lines.filter((l) => l.now > l.was).sort(byChange);
  const down = lines.filter((l) => l.now < l.was).sort(byChange);
  const apart = `${formatMoney(Math.abs(moved))} ${moved > 0 ? "more" : "less"} than ${other}${before > 0 && moved !== 0 ? `, ${percentOf(Math.abs(moved), before)}` : ""}`;
  const head = moved === 0 ? `**No better and no worse**: the same as ${other}` : near ? `**About level**: ${apart}` : `**${better ? "Better" : "Not as good"}**: ${apart}`;
  const [help, watch] = income ? [up, down] : [down, up];
  const part = (l: Line): string => `${l.label}, ${formatMoney(Math.abs(l.now - l.was))} ${l.now > l.was ? "more" : "less"}`;
  return [
    `${head} (${formatMoney(chart.total)} against ${formatMoney(before)}).`,
    help.length > 0 ? `What helped most is ${part(help[0]!)}.` : "",
    watch.length > 0 ? `The one to watch is ${part(watch[0]!)}${watch[1] ? `, then ${part(watch[1])}` : ""}.` : income ? "" : "Nothing rose.",
  ]
    .filter(Boolean)
    .join(" ");
}

/** A chart over time: its rows that are whole, so a period still running or begun partway is never the lowest. */
function wholeRows(chart: Chart): readonly ChartRow[] {
  const last = chart.rows.length - 1;
  return chart.rows.filter((r, i) => !(chart.running && i === last) && !(chart.partialFirst && i === 0 && r.label === chart.partialFirst.label) && !/^Other\b/.test(r.label));
}

function overTimeTop(chart: Chart, lists: ChartTalkLists, low: boolean, rank = 1): Step | null {
  const level = chart.measure === "balance" || chart.measure === "owed";
  const rows = chart.rows.filter((r) => !/^Other\b/.test(r.label));
  const whole = wholeRows(chart);
  // A level can stand anywhere, a sum of nothing is no lowest, and a period still running is no lowest either.
  const pool = low ? (level ? rows : whole.filter((r) => r.value > 0)) : rows.filter((r) => level || r.value > 0);
  const ranked = [...pool].sort((a, b) => (low ? a.value - b.value : b.value - a.value));
  const at = ranked[rank - 1];
  if (!at || pool.length < 2) return null;
  const running = chart.running ? chart.rows[chart.rows.length - 1] : undefined;
  const spot = spotOfRow(at.label, chart, lists.asOf);
  // Two periods are one against the other.
  if (rows.length === 2 && ranked.length === 2 && rank === 1) {
    const by = ranked[1]!;
    const apart = Math.abs(at.value - by.value);
    if (apart === 0) return say(`**The same**: ${formatMoney(at.value)} each.`, { row: null, spot, listed: false, by: "size" });
    return say(`**${at.label} is ${low ? "lower" : "higher"}, by ${formatMoney(apart)}**: ${formatMoney(at.value)}${at === running ? " so far" : ""}, against ${formatMoney(by.value)}${by === running ? " so far" : ""} for ${by.label}.`, { row: null, spot, listed: false, by: "size" });
  }
  // Every one alike has no highest: a steady amount each month.
  if (!level && whole.length > 2 && whole.every((r) => r.value === whole[0]!.value)) return say(`**They are all the same: ${formatMoney(whole[0]!.value)}** in each of the ${whole.length} whole ${chart.by}s.`, { row: null, spot: null, listed: false, by: "size" });
  const name = spot && spot.unit === "day" ? formatMedium(spot.from) : at.label.replace(/^Week of/, "The week of");
  const so = at === running ? " so far" : "";
  const next = ranked[rank];
  const income = isIncome(chart);
  const out = [
    rank === 1
      ? `**${name} is the ${low ? "lowest" : "highest"}: ${formatMoney(at.value)}${so}.**`
      : `**${name} is the ${NTH[rank - 2] ?? "next"} ${low ? "lowest" : "highest"}: ${formatMoney(at.value)}${so}**, ${formatMoney(Math.abs(at.value - ranked[rank - 2]!.value))} ${low ? "above" : "below"} ${ranked[rank - 2]!.label.replace(/^Week of/, "the week of")}.`,
  ];
  if (rank === 1 && next) out.push(`Then ${next.label.replace(/^Week of/, "the week of")}, ${formatMoney(next.value)}${next === running ? " so far" : ""}.`);
  if (running && at !== running && next !== running && !level) out.push(`${running.label.replace(/^Week of/, "The week of")} is still running, ${formatMoney(running.value)} so far.`);
  // What made it so, when the chart is of everything and the ledger says the same.
  if (!low && spot && !chart.measure && isWhole(chart)) {
    const valueOf = income ? incomeOf : costOf;
    const kinds = new Map<string, Centavos>();
    for (const t of lists.transactions) if (t.date >= spot.from && t.date <= spot.to && t.date <= lists.asOf && valueOf(t) > 0) kinds.set(nameOf(t), (kinds.get(nameOf(t)) ?? 0) + valueOf(t));
    const total = [...kinds.values()].reduce((s, v) => s + v, 0);
    const most = [...kinds].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 2).filter(([, v], i) => i === 0 || v * 5 >= total);
    if (total === at.value && most.length > 0) out.push(kinds.size === 1 ? `All of it was ${most[0]![0]}.` : `Most of it was ${most.map(([k, v]) => `${k} (${formatMoney(v)})`).join(" and ")}.`);
  }
  return say(out.join(" "), { row: null, spot, listed: false, by: "size" });
}

/**
 * "My Food entries in August 2026", in the words the list reader knows. All
 * of spending is asked for as every entry of the period: a transfer's fee is
 * spending too and is no spending entry, so a list of those alone added up
 * to less than the chart.
 */
function rowsAsk(chart: Chart, row: string | null, spot: Spot | null): string {
  const income = isIncome(chart);
  const span = spot ? ` ${when(spot)}` : periodSaid(chart) ? ` ${inPeriod(periodSaid(chart))}` : "";
  const named = isWhole(chart) ? null : subjectOf(chart);
  if (chart.by === "wallet" && row) return `show my ${named ? `${named} ` : income ? "income " : ""}entries ${income ? "into" : "from"} ${row}${span}`;
  return `show my ${row ?? named ?? (income ? "income" : "")} entries${span}`;
}

/** "Why did it drop in may" is about it and may, one thing: said once. */
const withoutTwice = (t: string): string => (/\b(?:it|that|this|spending|total|amount)\b.*\sit$/.test(t) ? t.replace(/\s+it$/, "") : t);

/** One message, read against the chart and what the talk had settled on. Null when it is about something else. */
function step(said: string, chart: Chart, focus: Focus, lists: ChartTalkLists, opening = false): Step | null {
  const t0 = plain(said);
  if (!t0 || chart.fromAnswer || t0.split(" ").length > (opening ? 24 : 12)) return null;
  const timed = overTime(chart.by);
  const period = periodOf(chart, lists.asOf);
  if (opening) {
    // The question the chart was drawn for may already name the month it is about: "which month did I spend the most this year".
    if (!timed || chart.against) return null;
    const unit = /\b(?:which|what|when)\b.*\b(?:day|week|month|year|date)\b|\bwhen\b/.test(t0);
    const least = new RegExp(String.raw`\b${LEAST}\b`).test(t0);
    return unit && (least || new RegExp(String.raw`\b${MOST}\b`).test(t0)) && (unitIn(t0) ?? chart.by) === chart.by ? overTimeTop(chart, lists, least) : null;
  }
  /*
   * "Why was july so high", "break march down": one of the chart's own
   * periods, named. Only for what cannot stand on its own ("what did I buy
   * in may" can, and is left whole).
   */
  if (timed && !chart.measure) {
    const at = chart.rows.flatMap((x) => {
      const m = /^([A-Z][a-z]+)(?: (20\d{2}))?$/.exec(x.label);
      const word = m ? new RegExp(String.raw`\b(?:in\s+)?(?:${m[1]!.toLowerCase()}|${m[1]!.slice(0, 3).toLowerCase()})(?:\s+${m[2] ?? ""})?(?:'?s)?\b`) : null;
      const spot = word?.test(t0) ? spotOfRow(x.label, chart, lists.asOf) : null;
      return spot && word ? [{ spot, rest: withoutTwice(t0.replace(word, "it").replace(/\s+/g, " ").trim()) }] : [];
    });
    const only = at.length === 1 ? at[0]! : null;
    if (only && (ASKS_WHY.test(only.rest) || ASKS_BREAK.test(only.rest) || /^(?:show|open|list|see)\s+(?:me\s+)?it(?:\s+(?:entries|transactions))?$/.test(only.rest))) return step(only.rest, chart, { ...focus, spot: only.spot, listed: false }, lists);
  }
  // A figure or a day of its own makes it a message about something else. "That month" is the talk's.
  const pointed = t0.replace(/\b(?:that|this|the\s+same)\s+(?:month|day|week|year)(?:'?s)?\b/g, "it");
  if (/\d{2,}/.test(t0) || (namesWindow(pointed) && unitIn(pointed) === null) || /\b(?:today|yesterday|tomorrow|last|this|next)\s+(?:month|day|week|year)\b|\b(?:today|yesterday|tomorrow)\b/.test(pointed)) return null;
  const lines = linesOf(chart, lists);
  const { row: named, rest: t, other } = rowIn(t0, timed ? [] : lines, lists.names);
  if (other) return null;
  const measured = chart.measure !== undefined;
  const row = named ?? focus.row;
  // "(none)" and "(no item)" are no name an entry could be asked for by.
  if (row?.startsWith("(") && ASKS_ROWS.test(t)) return null;
  const here = row ? lines.find((l) => l.label === row) : undefined;
  const now: Focus = named ? { row: named, spot: null, listed: false, by: null } : focus;
  const income = isIncome(chart);

  if (chart.against && !measured) {
    if (ASKS_VIEW.test(t)) return named ? null : say(viewApart(lines, chart), focus, true);
    if (ASKS_WHY.test(t) || (named && /^why\b/.test(t))) return here ? say(whyRow(here, chart, lists.saved), now) : say(whyApart(lines, chart), focus);
    const up = ASKS_UP.test(t);
    const down = ASKS_DOWN.test(t);
    // "What about food", "and food?": how that one moved.
    if (named && here && (t === "it" || up || down || ASKS_CHANGE.test(t) || /^(?:did|has|have|how\s+much\s+did)\s+it\b/.test(t))) return say(whyRow(here, chart, lists.saved), now);
    if (!named && ASKS_SIDE.test(t)) return say(whichSide(chart), focus);
    const turned = !named && focus.by === "moved" ? OTHER_WAY.exec(t)?.[1] : undefined;
    if (turned) return movedWords(lines, chart, /^(?:up|higher|incr)/.test(turned) ? "up" : "down", focus);
    if (!named && (up || down || ASKS_CHANGE.test(t))) return movedWords(lines, chart, up && !down ? "up" : down && !up ? "down" : "change", focus);
    if (ASKS_GAP.test(t)) return here ? say(whyRow(here, chart, lists.saved), now) : say(whyApart(lines, chart), focus);
    if (ASKS_ROWS.test(t)) {
      const periods = chart.against.periods;
      if (!periods) return null;
      // A period with none of it has no list to show.
      const held = here ? [here.was > 0, here.now > 0] : [true, true];
      const texts = [periods.before, periods.now].filter((_, i) => held[i]).map((p) => rowsAsk(chart, row, spotOf(p.from, p.to, lists.asOf)));
      if (texts.length === 0) return null;
      return texts.length === 1 ? ask(texts[0]!, { ...now, listed: true }) : { talk: { kind: "asks", texts }, focus: { ...now, listed: true } };
    }
  }
  // Its entries were listed: "the biggest one" and "how many" are about that list now (`followUps.ts`).
  if (focus.listed && !named && ![ASKS_WHY, ASKS_BREAK, ASKS_SHARE, ASKS_AVERAGE].some((r) => r.test(t))) return null;

  if (timed) {
    if (measured && chart.measure !== "balance" && chart.measure !== "owed" && chart.measure !== "moved") return null;
    const unit = unitIn(t);
    const top = TOP.test(t);
    const low = LOW.test(t);
    // Once a month is settled on, "the biggest one" is an entry in it; "which month" and "the highest" are still the chart's.
    const entry = focus.spot && !unit ? ASKS_ENTRY.exec(t) : null;
    if (entry?.[1] && !/^(?:highest|lowest)$/.test(entry[1]) && !measured) {
      const least = /cheap|small/.test(entry[1]);
      return ask(`${least ? "cheapest" : "biggest"} ${isWhole(chart) ? (income ? "income entry" : "purchase") : `${subjectOf(chart)} purchase`} ${when(focus.spot!)}`, { ...focus, listed: true });
    }
    if (top || low) {
      if (unit && unit !== chart.by) {
        if (measured || income || !(isWhole(chart) || !/ and /.test(subjectOf(chart)))) return null;
        const span = focus.spot ? when(focus.spot) : periodSaid(chart) ? inPeriod(periodSaid(chart)) : "";
        return ask(`which ${unit} did I spend the ${low ? "least" : "most"}${isWhole(chart) ? "" : ` on ${subjectOf(chart)}`} ${span}`, focus);
      }
      return overTimeTop(chart, lists, low);
    }
    const rank = ASKS_RANK.exec(t);
    if (rank?.[1] && focus.spot) return overTimeTop(chart, lists, false, /sec|2nd|next/.test(rank[1]) ? 2 : /th?ird|3rd/.test(rank[1]) ? 3 : /four|4th/.test(rank[1]) ? 4 : 5);
    if (ASKS_GAP.test(t) && focus.spot) {
      const at = chart.rows.find((r) => spotOfRow(r.label, chart, lists.asOf)?.from === focus.spot!.from);
      const others = wholeRows(chart).filter((r) => r !== at && r.value > 0).sort((a, b) => b.value - a.value);
      const near = others.find((r) => at && r.value <= at.value) ?? others[others.length - 1];
      const far = others[others.length - 1];
      if (!at || !near) return null;
      const apart = (r: ChartRow): string => `${formatMoney(Math.abs(at.value - r.value))} ${at.value >= r.value ? "above" : "below"} ${r.label.replace(/^Week of/, "the week of")} (${formatMoney(r.value)})`;
      return say(`**${at.label.replace(/^Week of/, "The week of")} is ${apart(near)}**${far && far !== near ? `, and ${apart(far)}, the lowest` : ""}.`, focus);
    }
    if (measured) return null;
    if (ASKS_WHY.test(t)) {
      // Nothing settled on yet: the highest is what stands out.
      const at = focus.spot ?? (overTimeTop(chart, lists, false)?.focus.spot || null);
      if (!at || (at.unit !== "month" && at.unit !== "day" && at.unit !== "week")) return null;
      if (income) {
        // Money in has no reader of its own for this: it is set against the period beside it on the chart, source by source.
        const i = chart.rows.findIndex((x) => spotOfRow(x.label, chart, lists.asOf)?.from === at.from);
        const one = chart.rows[i];
        const beside = chart.rows[i - 1] ?? chart.rows[i + 1];
        const other = beside && spotOfRow(beside.label, chart, lists.asOf);
        if (!one || !beside || !other || !isWhole(chart)) return null;
        const pair: Chart = {
          ...chart,
          title: `Income by item, ${one.label}, against ${beside.label}`,
          by: "item",
          kind: "bars",
          rows: [],
          total: one.value,
          running: undefined,
          partialFirst: undefined,
          against: { name: beside.label, total: beside.value, now: one.label, periods: { now: { from: at.from, to: at.to, name: one.label }, before: { from: other.from, to: other.to, name: beside.label } } },
        };
        const both = linesOf(pair, lists);
        return both.length > 0 ? say(whyApart(both, pair), { ...focus, spot: at }) : null;
      }
      return ask(`why was my ${isWhole(chart) ? "" : `${subjectOf(chart)} `}spending ${WENT_LOW.test(t) ? "low" : "high"} ${when(at)}`, { ...focus, spot: at });
    }
    if (ASKS_ROWS.test(t)) return ask(rowsAsk(chart, null, focus.spot), { ...focus, listed: true });
    if (ASKS_BOUGHT.test(t) && !income) return focus.spot ? ask(`what did I ${isWhole(chart) ? "buy" : `spend on ${subjectOf(chart)}`} ${when(focus.spot)}`, focus) : null;
    if (ASKS_BREAK.test(t)) {
      if (!focus.spot) return null;
      return ask(isWhole(chart) ? `break down my ${income ? "income" : "spending"} ${when(focus.spot)}` : `full breakdown of my ${subjectOf(chart)} ${when(focus.spot)}`, focus);
    }
    if (ASKS_AVERAGE.test(t)) {
      const whole = wholeRows(chart);
      if (whole.length < 2) return null;
      const average = Math.round(whole.reduce((s, r) => s + r.value, 0) / whole.length);
      const last = chart.running ? chart.rows[chart.rows.length - 1] : undefined;
      return say(`**${formatMoney(average)} a ${chart.by} on average**, over the ${whole.length} whole ${chart.by}s of the chart.${last ? ` ${last.label.replace(/^Week of/, "The week of")} is still running and left out: ${formatMoney(last.value)} so far.` : ""}`, focus);
    }
    if (ASKS_TOTAL.test(t) && !focus.spot) return say(`**${formatMoney(chart.total)} in all**${periodSaid(chart) ? ` ${inPeriod(periodSaid(chart))}` : ""}.`, focus);
    return null;
  }

  // The rest is about the parts of one period: kinds, wallets, groups.
  if (measured || !["item", "wallet", "category"].includes(chart.by)) return null;
  const inIt = chart.against ? sides(chart).now : periodSaid(chart) ? inPeriod(periodSaid(chart)) : "";
  const parts = lines.filter((l) => l.now > 0);
  const sizeWords = (l: Line): string => `${percentOf(l.now, chart.total)} of the ${formatMoney(chart.total)}${inIt ? ` ${inIt}` : ""}${l.count > 0 ? `, over ${entries(l.count)}` : ""}`;
  const unit = unitIn(t);
  const top = TOP.test(t);
  const low = LOW.test(t);
  if ((top || low) && unit) {
    if (income || !period || chart.by !== "item") return null;
    const of = row ?? (isWhole(chart) ? null : / and /.test(subjectOf(chart)) ? "" : subjectOf(chart));
    if (of === "") return null;
    // Under one month's chart, "which month" cannot be one of it.
    if (unit === "month" && spotOf(period.from, period.to, lists.asOf).unit !== "year" && spotOf(period.from, period.to, lists.asOf).unit !== "span") return null;
    return ask(`which ${unit} did I spend the ${low ? "least" : "most"}${of ? ` on ${of}` : ""} ${when(spotOf(period.from, period.to, lists.asOf))}`, now);
  }
  // One entry of the kind settled on: "the biggest purchase", "the most expensive one".
  const entry = ASKS_ENTRY.exec(t);
  if (entry?.[1] && row && chart.by === "item" && period && (/\b(?:entry|purchase|expense|buy|payment)\b/.test(t) || /expensive|dearest|cheapest/.test(entry[1]))) {
    return ask(`${/cheap|small|low/.test(entry[1]) ? "cheapest" : "biggest"} ${row} purchase ${when(spotOf(period.from, period.to, lists.asOf))}`, { ...now, listed: true });
  }
  if (named && !here) return null;
  // "Show me the bigger one", once it was named: what is in it.
  if (!named && (top || low) && focus.row && /^(?:show|list|open)\b/.test(t)) return ask(rowsAsk(chart, focus.row, period ? spotOf(period.from, period.to, lists.asOf) : null), { ...focus, listed: true });
  if (!named && (top || low) && parts.length > 1) {
    const ranked = low ? [...parts].reverse() : parts;
    const l = ranked[0]!;
    const picked: Focus = { row: l.label, spot: null, listed: false, by: "size" };
    if (ranked.length === 2) {
      const [one, two] = [l, ranked[1]!];
      const apart = Math.abs(one.now - two.now);
      if (apart === 0) return say(`**The same**: ${formatMoney(one.now)} each${inIt ? ` ${inIt}` : ""}.`, picked);
      return say(`**${one.label} is ${low ? "smaller" : "bigger"}, by ${formatMoney(apart)}**: ${formatMoney(one.now)} against ${formatMoney(two.now)} for ${two.label}${inIt ? ` ${inIt}` : ""}.`, picked);
    }
    const next = ranked.slice(1, 3).map((x) => `${x.label}, ${formatMoney(x.now)}`);
    return say(`**${l.label} is the ${low ? "smallest" : "largest"}: ${formatMoney(l.now)}**, ${sizeWords(l)}. ${low ? "Then" : "Next"}: ${next.join("; ")}.`, picked);
  }
  const rank = ASKS_RANK.exec(t);
  if (rank?.[1] && !named) {
    const from = /next/.test(rank[1]) && focus.row ? parts.findIndex((l) => l.label === focus.row) + 1 : /sec|2nd|next/.test(rank[1]) ? 1 : /third|3rd/.test(rank[1]) ? 2 : /four|4th/.test(rank[1]) ? 3 : 4;
    const l = parts[from];
    const above = parts[from - 1];
    if (!l || !above) return null;
    return say(`**${l.label} is next${from === 1 ? "" : `, number ${from + 1}`}: ${formatMoney(l.now)}**, ${sizeWords(l)}. That is ${formatMoney(above.now - l.now)} under ${above.label}.`, { row: l.label, spot: null, listed: false, by: "size" });
  }
  if (ASKS_GAP.test(t) && parts.length > 1) {
    const at = Math.max(0, here ? parts.indexOf(here) : 0);
    const l = parts[at]!;
    const against = parts[at + 1] ?? parts[at - 1]!;
    const more = l.now >= against.now;
    return say(`**${l.label} is ${formatMoney(Math.abs(l.now - against.now))} ${more ? "more" : "less"} than ${against.label}**: ${formatMoney(l.now)} against ${formatMoney(against.now)}${inIt ? ` ${inIt}` : ""}.`, now);
  }
  if (ASKS_SHARE.test(t) && here) return say(`**${here.label} is ${percentOf(here.now, chart.total)}** of the ${formatMoney(chart.total)}${inIt ? ` ${inIt}` : ""}: ${formatMoney(here.now)}.`, now);
  if (ASKS_OTHER.test(t)) {
    const shown = new Set(chart.rows.map((r) => r.label));
    const folded = parts.filter((l) => !shown.has(l.label));
    if (folded.length === 0) return null;
    const sum = folded.reduce((s, l) => s + l.now, 0);
    return say(`**The other ${folded.length} come to ${formatMoney(sum)}**, ${percentOf(sum, chart.total)} of it: ${listed(folded.map((l) => `${l.label} ${formatMoney(l.now)}`))}.`, focus);
  }
  if (ASKS_COUNT.test(t)) {
    const n = here ? here.count : parts.reduce((s, l) => s + l.count, 0);
    if (n === 0) return null;
    return say(`**${entries(n)}**${here ? ` for ${here.label}` : ""}${inIt ? ` ${inIt}` : ""}, ${formatMoney(here ? here.now : chart.total)} in all.`, now);
  }
  if (ASKS_TOTAL.test(t) && !here) return say(`**${formatMoney(chart.total)} in all**${inIt ? ` ${inIt}` : ""}, over ${parts.length} ${chart.by === "wallet" ? "accounts" : "kinds"}.`, focus);
  if (!period) return null;
  const span = spotOf(period.from, period.to, lists.asOf);
  if (ASKS_ROWS.test(t)) return ask(rowsAsk(chart, row, span), { ...now, listed: true });
  if ((ASKS_WHY.test(t) || (named && /^why\b/.test(t))) && here && !income && chart.by === "item") return ask(`why was my ${here.label} spending ${WENT_LOW.test(t) ? "low" : "high"} ${when(span)}`, now);
  if (ASKS_BREAK.test(t) && here && chart.by === "item") return ask(`full breakdown of my ${here.label} ${when(span)}`, now);
  return null;
}

/**
 * A message read with the chart above it, and with what was asked of that
 * chart since. `before` is the owner's messages from the one the chart
 * answered on, oldest first. Null when the message is not about the chart,
 * or when the talk has moved on from it.
 */
export function chartTalk(asSaid: string, chart: Chart, before: readonly string[], lists: ChartTalkLists): ChartTalk | null {
  // "Which week was the worst": the most, of spending, and the least, of income (1 January 2027 sweep).
  const said = asSaid.replace(/\b(?:the\s+)?worst\b/i, () => `the ${/\b(?:income|came\s+in|received|earned)\b/i.test(chart.title) ? "lowest" : "highest"}`);
  let focus = (before[0] !== undefined ? step(before[0], chart, NOWHERE, lists, true)?.focus : undefined) ?? NOWHERE;
  for (const m of before.slice(1)) {
    const at = step(m, chart, focus, lists);
    if (!at) return null;
    focus = at.focus;
  }
  return step(said, chart, focus, lists)?.talk ?? null;
}

/* ── "That month", after an answer named one ────────────────────────────── */

const POINTED = /\b(?:(in|on|during|for|of|from)\s+)?(?:that|the\s+same)\s+(month|day|week|year)((?:'?s)?)\b(?!\s+(?:before|after))/i;

/**
 * "What did I buy that month", after "July 2026 is the month you spent the
 * most": the month the answer opened with, whoever worded it. It was read as
 * the month of the question, and listed August (23 December 2026 sweep).
 */
export function withPeriodSpoken(said: string, answer: string, asOf: IsoDate): string | null {
  const at = POINTED.exec(said);
  if (!at?.[2] || said.trim().split(/\s+/).length > 14) return null;
  const unit = at[2].toLowerCase();
  const flat = answer.replace(/\s+/g, " ");
  // The part in bold is what the answer is; the first sentence, when nothing is.
  const opening = /\*\*(.+?)\*\*/.exec(flat)?.[1] ?? flat.split(/(?<=[.!?])\s/)[0] ?? "";
  const MONTH = `(${MONTH_NAMES.join("|")})`;
  const SHORT = `(${MONTH_NAMES_SHORT.map((m) => `${m.slice(0, 3)}[a-z]*`).join("|")})`;
  const number = (word: string): string => String(MONTH_NAMES.findIndex((m) => m.slice(0, 3).toLowerCase() === word.slice(0, 3).toLowerCase()) + 1).padStart(2, "0");
  let name = "";
  if (unit === "month") {
    const m = new RegExp(String.raw`\b${MONTH}(?:\s+(20\d{2}))?\b(?!\s+\d{1,2}\b(?!\d))`).exec(opening);
    if (m) name = `${m[1]} ${m[2] ?? (`${asOf.slice(0, 4)}-${number(m[1]!)}` > asOf.slice(0, 7) ? getYear(asOf) - 1 : getYear(asOf))}`;
  } else if (unit === "day") {
    const d = new RegExp(String.raw`\b${SHORT}\.?\s+(\d{1,2})(?:,?\s+(20\d{2}))?\b`).exec(opening);
    if (d) {
      const day = `${number(d[1]!)}-${d[2]!.padStart(2, "0")}`;
      const year = d[3] ?? (`${asOf.slice(0, 4)}-${day}` > asOf ? getYear(asOf) - 1 : getYear(asOf));
      name = formatMedium(`${year}-${day}`);
    }
  } else if (unit === "week") {
    // "The week of Dec 14 is the highest": its seven days (1 January 2027 sweep).
    const d = new RegExp(String.raw`\bweek\s+of\s+${SHORT}\.?\s+(\d{1,2})(?:,?\s+(20\d{2}))?\b`, "i").exec(opening);
    if (d) {
      const day = `${number(d[1]!)}-${d[2]!.padStart(2, "0")}`;
      const from = `${d[3] ?? (`${asOf.slice(0, 4)}-${day}` > asOf ? getYear(asOf) - 1 : getYear(asOf))}-${day}`;
      const last = addDays(from, 6);
      return cap(`${said.slice(0, at.index)}from ${formatMedium(from)} to ${formatMedium(last > asOf ? asOf : last)}${said.slice(at.index + at[0].length)}`.replace(/\s+/g, " ").trim());
    }
  } else if (unit === "year") {
    name = /\b20\d{2}\b/.exec(opening)?.[0] ?? "";
  }
  if (!name) return null;
  const owned = at[3] !== "" && at[1] === undefined;
  const word = owned ? name : `${at[1] ? at[1].toLowerCase() : unit === "day" ? "on" : "in"} ${name}`;
  return cap(`${said.slice(0, at.index)}${word}${said.slice(at.index + at[0].length)}`.replace(/\s+/g, " ").trim());
}
