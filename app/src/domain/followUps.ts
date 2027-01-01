/**
 * What a short message means after what was just shown.
 *
 * The owner lists July's transport entries and then says "delete the first
 * one", "move all of them to Wallet B" or "how much in all?". Nothing kept
 * which entries those were: the first found a salary from May, the second
 * found nothing, the third went to the model (22 December 2026 sweep). A
 * wrong entry offered for the bin is the worst of them, because the card
 * looks as sure as a right one.
 *
 * The message is rewritten with the record numbers it means and then goes
 * the way it would if they had been typed, so every reader, card and check
 * stays the same one. Anything not understood is left as it was typed.
 */
import type { Chart, ChartRow } from "./charts";
import { formatMedium } from "./dates";
import { entryLine, newestFirst, pickedRows, readLedgerSet, readListAsk, rowsIn, setWords, sumsOf } from "./ledgerList";
import { formatMoney, parseAmount } from "./money";
import type { IsoDate, ReferenceLists, Transaction } from "./types";

export interface JustShown {
  /** The entries last listed, in the order they were on screen. */
  readonly rows: readonly Transaction[];
  /** Every entry the list was of, when it was too long to show. */
  readonly whole: readonly Transaction[];
  /** The one entry the last answer or card was about, when there is one: "the one before it". */
  readonly subject?: Transaction | undefined;
  /** That entry was the latest answer's one subject, so "that" is it and nothing else. */
  readonly subjectNow?: boolean | undefined;
  /** It was only named beside a total ("the largest was #0039"), so "make it 2500" is not surely about it. */
  readonly passing?: boolean | undefined;
  /** The whole ledger, to find what came before or after it. */
  readonly ledger?: readonly Transaction[] | undefined;
  /** The entries were named in an answer's sentences, not listed. */
  readonly told?: boolean | undefined;
  /** The list was in the latest answer, so "that" is the list. */
  readonly fresh: boolean;
  /** An open card that edits one entry, or bins some. */
  readonly card: { readonly kind: "change" | "bin" | "edit"; readonly records: readonly number[] } | null;
  /** The title of a chart, when a chart is what was last shown. */
  readonly chart: string | null;
  /** The list was drawn in the latest answer, so "as a pie" is that chart. */
  readonly drawn: boolean;
  /** What the list was asked with, as typed. */
  readonly listAsked: string;
  /** The message before this one, as typed. */
  readonly asked: string;
  /** Categories, bills and kinds of income, which name entries of their own. */
  readonly names: readonly string[];
  /** The last few messages, newest last: "and before that?" is of the kind they were about. */
  readonly recent?: readonly string[] | undefined;
  /** To read "only the ones over 350": the lists, and today. */
  readonly reference?: ReferenceLists | undefined;
  readonly asOf?: IsoDate | undefined;
}

export type FollowUp =
  | { readonly text: string; readonly replaces?: boolean }
  /** `whole`: every entry the answer is of, when it lists some, so "delete all of them" is never only those on screen. */
  | { readonly say: string; readonly chart?: Chart | undefined; readonly whole?: readonly Transaction[] | undefined; /** Buttons under it. */ readonly says?: readonly string[] | undefined };

const no = (n: number): string => `#${String(n).padStart(4, "0")}`;
const escaped = (n: string): string => n.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const joined = (list: readonly string[]): string => (list.length < 2 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`);

const tidyWords = (w: string): string => w.replace(/\s+/g, " ").trim();
const LEAD = String.raw`(?:(?:ok(?:ay)?|so|and|now|then|please|pls|can\s+you|could\s+you|also)\b[\s,]*)*`;
const BIN = "delete|remove|bin|trash|erase";
const VERB = String.raw`(?:${BIN}|edit|change|make|move|switch|set|rename|update|fix|show(?:\s+me)?|open|view|see|duplicate|copy|repeat|restore|bring\s+back|put|mark|same\s+as|what\s+(?:is|was)|what'?s|why\s+(?:is|was))`;
const ONE = String.raw`(?:\s+(?:one|entry|row|record|transaction)\b)?(?:\s+(?:on|in|of|from)\s+(?:the\s+|that\s+)?(?:list|them|those|these|that))?`;
const PLACES = "first|second|third|fourth|fifth|last|1st|2nd|3rd|4th|5th";
/**
 * "No, I mean the third one": the place in the list just shown, said again
 * after the wrong one. "The other one" names no place, so it is asked which
 * (28 December 2026: it was read as an entry for a bill called "Other ...").
 */
export function pointsAgain(text: string): { readonly place: string } | "which" | null {
  const m = new RegExp(String.raw`^\s*(?:(?:no+|nope|not\s+that(?:\s+one)?|wait|sorry|oops|but|actually)[\s,.!]+)*(?:(?:i\s+meant?|it'?s)\s+)?(?:the\s+)?(${PLACES}|other|another|next|previous)\s+(?:one|entry|row)\s*[.!?]*$`, "i").exec(text);
  if (!m) return null;
  if (/^(?:other|another)$/i.test(m[1]!)) return "which";
  return /^\s*(?:the\s+)?\S+\s+\S+\s*[.!?]*$/i.test(text) || /^(?:next|previous)$/i.test(m[1]!) ? null : { place: `the ${m[1]!.toLowerCase()} one` };
}

const ORDINALS: readonly (readonly [string, (r: readonly Transaction[]) => readonly Transaction[]])[] = [
  ["first|1st|top(?:most)?", (r) => r.slice(0, 1)],
  ["second|2nd", (r) => r.slice(1, 2)],
  ["third|3rd", (r) => r.slice(2, 3)],
  ["fourth|4th", (r) => r.slice(3, 4)],
  ["fifth|5th", (r) => r.slice(4, 5)],
  ["bottom", (r) => r.slice(-1)],
  ["highest|biggest|largest|(?:most\\s+)?expensive|dearest|pinakamahal", (r) => [...r].sort((a, b) => b.total - a.total).slice(0, 1)],
  ["lowest|smallest|cheapest|pinakamura", (r) => [...r].sort((a, b) => a.total - b.total).slice(0, 1)],
  ["oldest|earliest", (r) => [...r].sort((a, b) => a.date.localeCompare(b.date) || a.recordNumber - b.recordNumber).slice(0, 1)],
];
const AT = String.raw`(?=\s*(?:$|[?.!,])|\s+(?:to|from|into|as|with|should|is|was|on|by|again|please|pls|for)\b)`;
const ALL = /\b(?:all\s+(?:of\s+)?(?:them|those|these)(?:\s+(?:entries|ones))?|them\s+all|every\s+one\s+of\s+them|both(?:\s+of\s+(?:them|those|these))?|(?:those|these)(?:\s+(?:entries|ones))?|them)\b/i;
const FIG = String.raw`(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)(?:\s*(?:pesos?|php))?`;
const PERIOD = /^(?:(?:january|february|march|april|may|june|july|august|september|october|november|december)\s+)?20\d{2}$|^(?:this|last|the\s+last)\s/i;

/** How many lines an answer here lists. The rest are counted, and still meant by "all of them". */
const MOST = 12;
const listed = (head: string, rows: readonly Transaction[]): { readonly say: string; readonly whole: readonly Transaction[] } => {
  const sums = rows.length > 1 ? sumsOf(rows) : "";
  const more = rows.length - Math.min(MOST, rows.length);
  return { say: [`${head}${sums ? ` In all, ${sums}.` : ""}`, "", ...rows.slice(0, MOST).map(entryLine), ...(more > 0 ? [`\nAnd ${more} more.`] : [])].join("\n"), whole: rows };
};

/** "When was the last one?": the last of what was just asked about. It found "one" inside "Phone Plan" (23 December 2026). */
const LAST_ONE = new RegExp(String.raw`^${LEAD}when\s+(?:was|is|did\s+i\s+(?:do|have|make|get))\s+(?:the|my)\s+(?:last|latest|most\s+recent|previous)\s*(?:one|time|entry)?\s*[?.!]*$`, "i");
const SHOWS_IT = new RegExp(
  String.raw`^${LEAD}(?:(?:can|could|may)\s+(?:i|you)\s+)?(?:let\s+me\s+)?(?:show|see|view|open|check|look\s+at|pakita|patingin)(?:\s+me)?(?:\s+(?:it|that|this|them|those|these|ito|iyan))?(?:\s+(?:one|ones|entry|entries|record|records|first|again|here|please|pls|muna))*\s*[?.!]*$`,
  "i",
);

/** The list just shown, narrowed: "only the ones over 350", "just food", "which are from Cash?", "without transport". */
function narrowed(t: string, whole: readonly Transaction[], shown: JustShown): FollowUp | null {
  const { reference, asOf } = shown;
  if (!reference || !asOf) return null;
  const said =
    new RegExp(String.raw`^${LEAD}(?:(?:show|give|list|keep|filter)(?:\s+(?:me|it|them|by|to))*\s+)?(?:only|just)\s+(?:show\s+(?:me\s+)?|by\s+)?(?:the\s+)?(?:(?:ones?|those|them|entries)\s+)?(.+?)\s*[?.!]*$`, "i").exec(t) ??
    new RegExp(String.raw`^${LEAD}(?:(?:show|give|list|keep)(?:\s+me)?\s+)?(?:the\s+ones?|those|any(?:thing|\s+of\s+(?:them|those))?|(?:which|how\s+many|what)(?:\s+(?:ones?|of\s+(?:them|those|these)|entries))?\s+(?:are|is|were|was|came|did\s+i\s+pay))\s+(?!the\s+(?:biggest|largest|smallest|cheapest|highest|lowest|oldest|first|last)\b)(.+?)\s*[?.!]*$`, "i").exec(t) ??
    new RegExp(String.raw`^${LEAD}filter\s+(?:it\s+|them\s+)?(?:by|to|for|on)\s+(.+?)\s*[?.!]*$`, "i").exec(t);
  const not =
    new RegExp(String.raw`^${LEAD}(?:show\s+(?:me\s+)?)?(?:(?:all|everything|them|those)\s+)?(?:(?:but\s+)?(?:without|except(?:\s+for)?|excluding|minus|but\s+not|not)|(?:take\s+out|leave\s+out|exclude|remove\s+from\s+(?:the|that)\s+list|hide))\s+(?:the\s+)?(.+?)\s*[?.!]*$`, "i").exec(t);
  const phrase = not?.[1] ?? said?.[1];
  if (!phrase || phrase.split(/\s+/).length > 9) return null;
  // "Only wallet b": its name alone is that account's entries.
  // "Only the cash ones" as well: the word "ones" hid the name, and it went to the model (1 January 2027 sweep).
  const bareName = phrase.replace(/\s+(?:ones?|entries)$/i, "").replace(/^(?:the|my)\s+/i, "").trim().toLowerCase();
  const account = [...reference.wallets, ...reference.savings].find((a) => a.trim().toLowerCase() === bareName);
  const set = readLedgerSet(account ? `from ${account}` : phrase.replace(/\b(?:ones?|too|instead)\b/gi, " "), reference, asOf);
  if (!set || Object.values(set).every((v) => v === undefined)) return null;
  const keep = new Set(rowsIn(set, whole).map((r) => r.id));
  const rows = whole.filter((r) => keep.has(r.id) === !not);
  const words = setWords(set, true).replace(/^entries\s+/, "");
  if (rows.length === 0) return { say: `None of the ${whole.length} listed ${not ? "is left without" : "is"} ${not ? `the ${words}` : words.replace(/ entries$/, "")}.` };
  if (rows.length === whole.length) return { say: `${whole.length === 2 ? "Both" : `All ${whole.length}`} of them are ${not ? "still there: none is " : ""}${words.replace(/ entries$/, "")}.` };
  // The same rows asked for in full, when the list's own words take the change: the answer then says what it is a list of.
  const full = not ? null : `${shown.listAsked.replace(/[?.!\s]+$/, "")} ${phrase}`;
  const ask = full ? readListAsk(full, reference, asOf) : null;
  if (full && ask && ask.how === "list") {
    const got = ask.count === null ? rowsIn(ask.set, shown.ledger ?? whole) : pickedRows(ask, shown.ledger ?? whole);
    if (got.length === rows.length && got.every((r) => keep.has(r.id))) return { text: full };
  }
  return listed(`**${rows.length} of the ${whole.length} listed ${rows.length === 1 ? "is" : "are"} ${not ? "not " : ""}${rows.length === 1 ? words.replace(/ entries$/, "") : words}.**`, rows);
}

/** "Sort by amount", "biggest first", "oldest first": the same entries, in that order. */
function sorted(t: string, whole: readonly Transaction[]): FollowUp | null {
  const m = new RegExp(String.raw`^${LEAD}(?:(?:sort|order|arrange|rank|list|show|put)(?:\s+(?:them|it|those|these|me))?\s+)?(?:by\s+(amount|price|size|cost|date|day)|(?:from\s+)?(?:the\s+)?(biggest|largest|highest|most\s+expensive|cheapest|smallest|lowest|newest|latest|oldest|earliest)\s+(?:first|to\s+\w+))(?:\s+(?:please|first))?\s*[?.!]*$`, "i").exec(t);
  const word = (m?.[1] ?? m?.[2])?.toLowerCase();
  if (!word) return null;
  const up = /cheap|small|low/.test(word);
  const date = /date|day|new|latest|old|earl/.test(word);
  const old = /old|earl/.test(word);
  const rows = [...whole].sort(date ? (a, b) => (old ? -1 : 1) * newestFirst(a, b) : (a, b) => (up ? 1 : -1) * (a.total - b.total) || newestFirst(a, b));
  return listed(`**The ${rows.length} listed, ${date ? (old ? "oldest" : "newest") : up ? "smallest" : "largest"} first.**`, rows);
}

/** An answer given here about a list, as `readFollowUp` and the line under `listedChart` word it. */
export const ABOUT_LISTED = /^The \d+ entries listed\b|^(?:Spending|Money in) in the (?:entry|\d+ entries) listed\b/;

/** Kinds added to the chart on screen, or set beside it: "add gas", "include pets too", "compare it with gas". */
const WITH_IT =
  /^(?:(?:ok(?:ay)?|and|now|then|please|pls|can\s+you|could\s+you|also)\b[\s,]*)*(?:(?:add|include|plus|put)\s+(?:in\s+|also\s+)?(?:my\s+|the\s+)?(.+?)|compare\s+(?:it|that|this|them)\s+(?:with|to|and|vs\.?|versus|against)\s+(?:my\s+|the\s+)?(.+?))(?:\s+(?:to|in|on|into)\s+(?:it|that|this|them|the\s+(?:chart|graph|picture)))?(?:\s+(?:too|also|as\s+well|naman|rin|din))?\s*[?.!]*$/i;

/** The entries listed, as a chart: by kind, or by day when they are all of one kind. */
export function listedChart(rows: readonly Transaction[], pie: boolean): Chart | null {
  const out = rows.filter((t) => t.type === "Spending");
  const came = rows.filter((t) => t.type === "Revenue");
  const use = out.length > 0 ? out : came;
  if (use.length === 0) return null;
  const kinds = new Set(use.map((t) => t.item || t.type));
  const sums = new Map<string, { value: number; count: number }>();
  const oneKind = kinds.size === 1;
  for (const t of use) {
    const label = oneKind ? formatMedium(t.date) : t.item || t.type;
    const had = sums.get(label) ?? { value: 0, count: 0 };
    sums.set(label, { value: had.value + t.total, count: had.count + 1 });
  }
  const top = Math.max(1, ...[...sums.values()].map((s) => s.value));
  // Largest first, which is how the chart's own reading takes them.
  const list: ChartRow[] = [...sums].map(([label, s]) => ({ label, value: s.value, share: s.value / top, count: s.count })).sort((a, b) => b.value - a.value);
  const left = rows.length - use.length;
  return {
    title: `${out.length > 0 ? "Spending" : "Money in"} in the ${use.length === 1 ? "entry" : `${use.length} entries`} listed`,
    by: "item",
    kind: pie ? "pie" : "bars",
    rows: list,
    total: use.reduce((s, t) => s + t.total, 0),
    othersCount: 0,
    direction: out.length > 0 ? "spending" : "revenue",
    scope: `Only the entries listed above${left > 0 ? `. ${left} of them ${left === 1 ? "is" : "are"} ${out.length > 0 ? "not spending" : "not money in"}, so left out` : ""}.`,
  };
}

export function readFollowUp(said: string, shown: JustShown): FollowUp | null {
  const t = said.trim();
  if (!t || t.length > 90 || /\n/.test(t)) return null;
  const { rows, card } = shown;
  const whole = shown.whole.length > rows.length ? shown.whole : rows;

  // "No wait, #0046 instead": the message before it, with this number.
  const other = /^(?:(?:no|wait|oops|sorry|actually|not\s+that(?:\s+one)?|i\s+meant?)\b[\s,.!]*)*(?:i\s+meant?\s+)?(?:entry\s+)?#\s*(\d{1,6})(\s+instead|\s+pala)?\s*[.!]*$/i.exec(t);
  if (other?.[1] && (/^(?:no|wait|oops|sorry|actually|not|i)\b/i.test(t) || other[2])) {
    const were = [...shown.asked.matchAll(/#\s*\d{1,6}/g)];
    if (were.length === 1 && were[0]) return { text: shown.asked.replace(were[0][0], no(Number(other[1]))), replaces: true };
  }

  // "Actually 140", "no, 140": the figure on the card just shown.
  if ((card?.kind === "change" || card?.kind === "edit") && card.records.length === 1) {
    const fig = new RegExp(String.raw`^(?:(?:no|wait|oops|sorry|actually|i\s+meant?|make\s+(?:it|that)|should\s+be|it'?s|it\s+is|it\s+was)\b[\s,.!]*)+${FIG}(?:\s+(?:pala|instead))?\s*[.!]*$`, "i").exec(t) ?? new RegExp(String.raw`^${FIG}\s+(?:pala|instead)\s*[.!]*$`, "i").exec(t);
    // An entry put up to be edited, and only a figure said back: its new amount.
    const alone = card.kind === "edit" ? new RegExp(`^(?:to\\s+|amount\\s+(?:to\\s+)?)?${FIG}\\s*[.!]*$`, "i").exec(t) : null;
    if (alone?.[1]) return { text: `change ${no(card.records[0]!)} to ${alone[1]}` };
    if (fig?.[1]) return { text: `change ${no(card.records[0]!)} to ${fig[1]}`, replaces: true };
  }

  if (LAST_ONE.test(t)) {
    const about = shown.names.filter((n, i, all) => n.trim().length > 1 && all.indexOf(n) === i && [shown.asked, shown.listAsked].some((s) => new RegExp(String.raw`(?<![a-z0-9])${escaped(n)}(?![a-z0-9])`, "i").test(s)));
    if (about.length === 1) return { text: `when was the last ${about[0]!.toLowerCase()}` };
  }

  /*
   * "Delete the first", with nothing listed to be first of: which one, never
   * the oldest entry of all, which is the opening balance (23 December 2026
   * sweep). "My first entry" says what it is, and the last one is the last saved.
   */
  const bare = rows.length === 0 && !card && !shown.chart ? /^(?:(?:please|pls|now|then|and|ok(?:ay)?)\s+)*(delete|remove|bin|trash|edit|change|open|show|duplicate|copy)\s+(?:me\s+)?(?:the\s+)?(?:first|1st|second|2nd|third|3rd|fourth|4th|fifth|5th)(?:\s+one)?\s*[.!]*$/i.exec(t) : null;
  if (bare?.[1]) {
    const does = bare[1].toLowerCase();
    return { say: `Which one? Nothing is listed here to pick from. Say its record number, or what it was, such as "${does} my last food entry". "Show my food entries" lists them first.` };
  }

  /*
   * "Show it", "let me see it first" under a card that would bin or change an
   * entry: the entry itself, and the card stays as it is. It went to the
   * model, which has nothing to show (owner, 21 December 2026: "when delete
   * works, but when I ask it to show not working").
   */
  if (card && card.records.length > 0 && card.records.length <= 20 && SHOWS_IT.test(t)) return { text: `show ${joined(card.records.map(no))}` };

  /*
   * "Add gas", "include pets too", "compare it with gas" after a chart of
   * their own kinds: those together, for the same window. With no amount it
   * was an entry asked "How much was it?", and the comparison drew the first
   * kind alone again.
   */
  if (shown.chart) {
    const more = WITH_IT.exec(t);
    const title = /^(.*?)(?:\s+by\s+\w+)?,\s*([^,]+)$/i.exec(shown.chart);
    const named = (w: string): string | undefined => shown.names.find((n) => n.trim().toLowerCase() === w.trim().toLowerCase());
    const asked = (more?.[1] ?? more?.[2] ?? "").split(/\s*(?:,|&|\band\b)\s*/i).filter(Boolean);
    const kinds = asked.map(named).filter((n): n is string => n !== undefined);
    if (more && title?.[1] && title[2] && kinds.length > 0 && kinds.length === asked.length && PERIOD.test(title[2].trim())) {
      const head = title[1];
      const own = shown.names.filter((n, i, all) => n.trim().length > 1 && all.indexOf(n) === i && new RegExp(String.raw`(?<![a-z0-9])${escaped(n)}(?![a-z0-9])`, "i").test(head));
      const all = [...own, ...kinds.filter((k) => !own.includes(k))];
      if (own.length > 0) {
        if (all.length === own.length) return { say: `${kinds.join(" and ")} ${kinds.length === 1 ? "is" : "are"} in that chart already.` };
        const when = title[2].trim();
        const at = /^(?:this|last|the)\b/i.test(when) ? when : `in ${when}`;
        return { text: more[2] && all.length === 2 ? `compare my ${all[0]} with ${all[1]} ${at}` : `chart my ${all.slice(0, -1).join(", ")} and ${all[all.length - 1]} ${at}` };
      }
    }
  }

  // "Now transport" after a chart: the same window, that kind.
  if (shown.chart) {
    const next = new RegExp(String.raw`^(?:(?:ok(?:ay)?|and|now|then|next|how\s+about|what\s+about|same\s+(?:thing\s+)?(?:for|with)|do|try|for|just)\b[\s,]*)*(?:for\s+|with\s+)?(?:my\s+|the\s+)?(.+?)(\s+(?:instead|too|also|naman|next|now))?\s*[?.!]*$`, "i").exec(t);
    const lead = next?.[1] ? t.slice(0, t.toLowerCase().indexOf(next[1].toLowerCase())).trim() : "";
    const name = next?.[1] ? shown.names.find((n) => n.trim().toLowerCase() === next[1]!.trim().toLowerCase()) : undefined;
    const title = /^(.*?)(?:\s+by\s+(day|week|month|year))?,\s*([^,]+)$/i.exec(shown.chart);
    if (name && (lead || next?.[2]) && title?.[3] && PERIOD.test(title[3].trim())) {
      const when = title[3].trim();
      return { text: `chart my ${name}${title[2] ? ` by ${title[2]}` : ""} ${/^(?:this|last|the)\b/i.test(when) ? when : `in ${when}`}` };
    }
  }

  // "What about the one before that?", "delete the previous one": its neighbour, of the same kind when that is what was asked about.
  const side =
    /\b(?:the\s+)?(?:(?:one|entry)\s+(before|after)(?:\s+(?:that|it|this)(?:\s+one)?|(?=\s*[?.!]*$))|(previous|prior|next)\s+(?:one|entry))\b/i.exec(t) ??
    // "And before that?" straight after one entry: its neighbour.
    (shown.subjectNow ? new RegExp(String.raw`^${LEAD}(?:(?:what|how)\s+about\s+)?(before|after)\s+(?:that|it|this)()\s*[?.!]*$`, "i").exec(t) : null);
  if (side && shown.subject && shown.ledger && !/#\s*\d/.test(t) && t.split(/\s+/).length <= 14) {
    const it = shown.subject;
    const kind = it.item && [shown.asked, shown.listAsked, ...(shown.recent ?? [])].some((s) => new RegExp(String.raw`\b${escaped(it.item)}\b`, "i").test(s)) ? it.item : "";
    const line = shown.ledger.filter((x) => !x.partOf && (!kind || x.item === kind)).sort((a, b) => a.date.localeCompare(b.date) || a.recordNumber - b.recordNumber);
    const at = line.findIndex((x) => x.id === it.id);
    const earlier = /before|previous|prior/i.test(side[1] ?? side[2] ?? "");
    const next = at < 0 ? undefined : line[at + (earlier ? -1 : 1)];
    const of = kind ? `${kind} entry` : "entry";
    if (!next) return { say: `${no(it.recordNumber)} is the ${earlier ? "first" : "latest"} ${of}, so there is none ${earlier ? "before" : "after"} it.` };
    if (new RegExp(String.raw`^${LEAD}(?:${BIN}|edit|change|make|move|switch|set|rename|update|fix|duplicate|copy|repeat|explain)\b`, "i").test(t)) return { text: t.replace(side[0], no(next.recordNumber)) };
    // "No, the one before that" under a card that bins one: the card is for the other one (1 January 2027 sweep).
    if (card?.kind === "bin" && card.records.length === 1 && card.records[0] === it.recordNumber && !/\b(?:show|see|open|what|which)\b|\?\s*$/i.test(t)) return { text: `delete ${no(next.recordNumber)}`, replaces: true };
    return { say: `**The ${of} ${earlier ? "before" : "after"} ${no(it.recordNumber)}:**\n${entryLine(next)}` };
  }

  /*
   * "Delete it" under one entry opened on its own card ("show #0955", "the
   * biggest one"): that entry. Its card has the button, and the words asked
   * "Which entry?" (23 December 2026 sweep).
   */
  if (shown.subject && shown.subjectNow && !card && new RegExp(String.raw`^${LEAD}(?:${BIN}|duplicate|copy|repeat)\s+(?:it|that|this)(?:\s+(?:one|entry|record|transaction))?(?:\s+(?:please|pls|now|too|again))?\s*[?.!]*$`, "i").test(t)) {
    return { text: t.replace(/\b(?:it|that|this)(?:\s+(?:one|entry|record|transaction))?\b/i, no(shown.subject.recordNumber)) };
  }

  if (rows.length === 0) return null;
  /*
   * "Delete the burger one", "change the gas one to 200", of the entries just
   * listed: the one of them it says. It searched the whole ledger, and five
   * entries of other months were put up beside the two of that day (1
   * January 2027 sweep).
   */
  const byWord = rows.length > 1 && (shown.fresh || !shown.subjectNow) ? new RegExp(String.raw`^(${LEAD}(?:${BIN}|edit|change|make|move|switch|set|fix|show(?:\s+me)?|open|duplicate|copy)\s+)(?:the|that|yung|ung|ang)\s+((?!${PLACES}|other|same|big|small|old|new|cheap|high|low|wrong|right)[a-z][a-z' -]{1,24}?)\s+ones?\b(.*)$`, "i").exec(t) : null;
  // "And the gas one", after the card that bins another: that one too.
  const andThat = !byWord && rows.length > 1 && card?.kind === "bin" ? new RegExp(String.raw`^(?:and|also|plus|pati)\s+(?:also\s+)?(?:the|that|yung|ung|ang)\s+((?!${PLACES}|other|same|rest)[a-z][a-z' -]{1,24}?)\s+ones?(?:\s+(?:too|also|as\s+well|din|rin))?\s*[?.!]*$`, "i").exec(t) : null;
  const named = byWord ? { act: byWord[1]!, word: byWord[2]!, rest: byWord[3]! } : andThat ? { act: "delete ", word: andThat[1]!, rest: "" } : null;
  if (named) {
    const word = new RegExp(String.raw`(?<![a-z0-9])${escaped(named.word.toLowerCase().replace(/^(?:one\s+)?(?:from|for|at|in|on)\s+/, ""))}`, "i");
    const of = whole.filter((r) => word.test(`${r.item} ${r.description} ${r.notes ?? ""} ${r.fromWallet} ${r.toWallet}`));
    const bins = new RegExp(String.raw`^${LEAD}(?:${BIN})\b`, "i").test(named.act);
    if (of.length === 1 || (of.length > 1 && of.length <= 5 && (bins || /ones\b/i.test(t)))) return { text: tidyWords(`${named.act}${joined(of.map((r) => no(r.recordNumber)))}${named.rest}`) };
    if (of.length > 1) return { say: `${of.length} of the ${whole.length} listed fit that. Say which by its number, or press it here:\n${of.slice(0, 8).map(entryLine).join("\n")}` };
    // None of them: said, and never an entry called "make the food one".
    if (of.length === 0 && shown.fresh && !/\b(?:limit|budget|plan|card)\b/i.test(t)) return { say: `None of the ${whole.length} listed says "${named.word}". Say its record number, or say "show my ${named.word} entries" to pick from those.` };
  }
  // A kind, a number or an amount of its own says which entries it means.
  const own = shown.names.some((n) => n.trim().length > 1 && new RegExp(String.raw`^${LEAD}${VERB}\s+(?:all\s+|the\s+|my\s+|\w+\s+)?${escaped(n)}\b`, "i").test(t));
  if (own || /#\s*\d/.test(t)) return null;

  if (rows.length > 1 && shown.fresh) {
    if (new RegExp(String.raw`^${LEAD}(?:(?:how\s+much|what|magkano)(?:'s|\s+(?:is|are|was|were|do|did|does))?\s+)?(?:(?:that|those|these|they|it|all\s+of\s+(?:them|those)|the|lahat)\s+)*(?:(?:all|lahat|altogether)(?=\s*[?.!]*$)|(?:come|add\s*up|amount)s?\s+to|(?:in|the)\s+(?:all|total)|altogether|all\s+together|total(?:\s+of\s+(?:them|those|these))?|sum|lahat)(?:\s+in\s+(?:all|total))?\s*[?.!]*$`, "i").test(t) || /^(?:(?:total|sum)\s+(?:them|those|these)(?:\s+(?:all|up|together))*|add\s+(?:them|those|these)(?:\s+all)?\s+(?:up|together))\s*[?.!]*$/i.test(t)) {
      const sums = sumsOf(whole);
      const oneType = new Set(whole.map((x) => x.type)).size === 1;
      return { say: `The ${whole.length} entries listed${sums ? `: ${sums}` : ""}.${oneType ? ` That is ${formatMoney(Math.round(whole.reduce((s, x) => s + x.total, 0) / whole.length))} each on average.` : ""}` };
    }
    if (/^(?:(?:please|pls|can\s+you|could\s+you|and|now|then|ok(?:ay)?)\b[\s,]*)*(?:(?:chart|graph|plot|draw|visuali[sz]e)\s+(?:them|those|these|it|that|this|all\s+of\s+(?:them|those|these)|the\s+list)|(?:show|make|give|draw|put)\s+.{0,20}\b(?:them|those|these|the\s+list)\b.{0,12}\b(?:charts?|graph|pie|bars?)|(?:show|make|give|draw|put|see|let\s+me\s+see)\s+(?:me\s+)?(?:it|that|this|the\s+total)\s+(?:in|as|on|into|with)\s+(?:an?\s+|the\s+)?(?:(?:bar|pie|line)\s+)?(?:charts?|graph|pie|donut|bars?))(?:\s+(?:as|in|into|with)\s+(?:an?\s+)?(?:pie|bars?|charts?|graph|donut))?(?:\s+(?:please|pls|too))?\s*[?.!]*$/i.test(t) || (shown.drawn && /^(?:(?:now|and|ok(?:ay)?|make\s+(?:it|that|them)|show\s+(?:it|that|them)|instead)\b[\s,]*)*(?:(?:as|in|into)\s+)?(?:an?\s+)?(?:pie|donut|bars?)(?:\s+(?:chart|graph))?(?:\s+(?:please|pls|instead))?\s*[?.!]*$/i.test(t))) {
      const chart = listedChart(whole, /\b(?:pie|donut)\b/i.test(t));
      return chart ? { say: `${chart.title}: ${formatMoney(chart.total)}. ${chart.rows.length > 1 ? `The largest is ${[...chart.rows].sort((a, b) => b.value - a.value)[0]!.label}, ${formatMoney(Math.max(...chart.rows.map((r) => r.value)))}.` : ""}`.trim(), chart } : null;
    }
    const only = narrowed(t, whole, shown) ?? sorted(t, whole);
    if (only) return only;
    // "Now food" after a list of transport: the same list, of that kind.
    const swap = /^(?:(?:ok(?:ay)?|and|now|then|next|how\s+about|what\s+about|same\s+(?:thing\s+)?(?:for|with))\b[\s,]*)+(?:for\s+)?(?:my\s+|the\s+)?(.+?)(?:\s+(?:instead|too|entries))?\s*[?.!]*$/i.exec(t)?.[1];
    const named = swap ? shown.names.find((n) => n.trim().toLowerCase() === swap.trim().toLowerCase()) : undefined;
    const were = named ? shown.names.filter((n) => n.trim() && new RegExp(String.raw`\b${escaped(n)}\b`, "i").test(shown.listAsked)) : [];
    if (named && were.length === 1 && were[0] && were[0] !== named) return { text: shown.listAsked.replace(new RegExp(String.raw`\b${escaped(were[0])}\b`, "i"), named) };
    for (const [words, pick] of ORDINALS) {
      if (new RegExp(String.raw`^${LEAD}(?:which|what|alin)\s+(?:one\s+|entry\s+)?(?:is|was|'s|ang)?\s*(?:the\s+)?(?:${words})${ONE}\s*[?.!]*$`, "i").test(t)) {
        const row = pick(whole)[0];
        return row ? { say: `**Of the ${whole.length} listed, that is this one:**\n${entryLine(row)}` } : null;
      }
    }
  }

  // "The second one", "what about the third?": that entry, opened up.
  if (rows.length > 0) {
    const which = new RegExp(String.raw`^${LEAD}(?:(?:what|how)\s+about\s+|(?:i\s+meant?|it'?s)\s+)?(?:the\s+)?(.+?)\s*[?.!]*$`, "i").exec(t)?.[1] ?? "";
    const bare = [...ORDINALS, ["last", (r: readonly Transaction[]) => r.slice(-1)] as const].find(([words]) => new RegExp(String.raw`^(?:${words})(?:\s+(?:one|entry|row|record|transaction))(?:\s+(?:on|in|of|from)\s+(?:the\s+|that\s+)?(?:list|them|those|these|that))?$`, "i").test(which)) ?? (/^(?:and|so|then)\s+(?:(?:what|how)\s+about\s+)?the\b|\b(?:what|how)\s+about\s+the\b/i.test(t) && rows.length > 1 ? ORDINALS.find(([words]) => new RegExp(String.raw`^(?:${words})$`, "i").test(which)) : undefined);
    if (bare && (rows.length > 1 || /first|last|top/.test(bare[0]))) {
      const row = bare[1](/first|second|third|fourth|fifth|bottom|last/.test(bare[0]) ? rows : whole)[0];
      return row ? { text: `show ${no(row.recordNumber)}` } : { say: `The list above has only ${rows.length} entries, so there is no such one on it. Say its record number, or press the entry.` };
    }
  }

  // "The second one was 100", "the first one should be from Cash": put right with no verb.
  const states = rows.length > 1 && /^(?:(?:no|and|also|actually|oops|sorry|wait)\b[\s,]*)*the\s+\w+(?:\s+(?:one|entry|row))?\s+(?:was|is|should\s+(?:be|have\s+been))\s+(?!the\b|it\b|that\b|this\b|what\b|for\s+what\b)\S/i.test(t) && !/\?\s*$/.test(t);
  const order = states || new RegExp(String.raw`^${LEAD}${VERB}\b`, "i").test(t);
  if (!order || /\bmy\s+(?:first|last|biggest|highest|cheapest|oldest)\b/i.test(t)) return null;
  if (rows.length > 1) {
    for (const [words, pick] of ORDINALS) {
      const re = new RegExp(String.raw`\b(?:the\s+)?(?:${words})${ONE}${AT}`, "i");
      const row = re.test(t) ? pick(/first|second|third|fourth|fifth|bottom/.test(words) ? rows : whole)[0] : undefined;
      if (row) return { text: t.replace(re, no(row.recordNumber)) };
      if (re.test(t)) return { say: `The list above has only ${rows.length} entries, so there is no such one on it. Say its record number, or press the entry.` };
    }
    // The last on the list is the oldest, and the last one entered is on top: both are offered, and only the one pressed goes.
    const last = new RegExp(String.raw`^${LEAD}(?:${BIN})\s+(?:the\s+)?last(?:\s+(?:one|entry|row))?(\s+(?:on|in|of)\s+(?:the\s+|that\s+)?(?:list|them|those))?\s*[?.!]*$`, "i").exec(t);
    if (last) {
      const top = rows[0]!;
      const bottom = rows[rows.length - 1]!;
      return { text: last[1] ? `delete ${no(bottom.recordNumber)}` : `delete ${no(bottom.recordNumber)} and ${no(top.recordNumber)}` };
    }
  }
  // Not once one of them was opened: "delete them" then names more than what is on screen.
  if (ALL.test(t) && (shown.fresh || !shown.subjectNow) && !/\b(?:to|into|from|as|with)\s+(?:them|those|these)\b/i.test(t)) {
    if (/\bboth\b/i.test(t) && whole.length !== 2) return null;
    if (whole.length > 20) return { say: `That is ${whole.length} entries, more than I change on one card. Narrow the list first, by a month, a kind or a wallet, then say it again.` };
    return { text: t.replace(ALL, joined(whole.map((r) => no(r.recordNumber)))) };
  }
  /*
   * "Delete that" after an answer that spoke of several: which one is theirs
   * to say. Taking all of them, or searching the ledger for "that", offers
   * entries nobody meant.
   */
  if (rows.length > 1 && shown.fresh && new RegExp(String.raw`^${LEAD}${VERB}\s+(?:it|that|this)(?:\s+(?:one|entry))?\b`, "i").test(t)) {
    return { say: `Which one? ${shown.told ? "That answer was about" : "The list has"} ${whole.length} entries. Say "the first one" or its number, or press it here:\n${rows.slice(0, 5).map(entryLine).join("\n")}` };
  }
  // "Make it 2500" after "You spent ₱1,392.00 on Food. The largest was #0039": the total cannot change, and the entry may not be meant.
  if (rows.length === 1 && shown.passing) {
    const figure = new RegExp(String.raw`^${LEAD}(?:(?:no|actually|sorry)[\s,]+)*(?:make|set|change|raise|lower|increase|reduce|put)\s+(?:it|that|this)\s+(?:to\s+|at\s+)?${FIG}\s*[.!]*$`, "i").exec(t);
    if (figure?.[1]) return { say: `Make what ${formatMoney(parseAmount(figure[1]) ?? 0)}? The answer above is a total, worked out from your entries. To change the entry it names, say "change ${no(rows[0]!.recordNumber)} to ${figure[1]}". To hold a category to that figure, say "limit ${rows[0]!.item || "food"} to ${figure[1]}".` };
  }
  // "Delete it" after one entry was shown in an answer.
  if (rows.length === 1 && shown.fresh && /\b(?:it|that|this)(?:\s+(?:one|entry))?\b/i.test(t)) return { text: t.replace(/\b(?:it|that|this)(?:\s+(?:one|entry))?\b/i, no(rows[0]!.recordNumber)) };
  return null;
}
