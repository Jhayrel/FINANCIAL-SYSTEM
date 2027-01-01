/**
 * "What did I change today?", "generate me an activity trail for this week",
 * "I want pdf", "only what the AI added": the activity trail, read out in the
 * chat and handed over as a file.
 *
 * The owner, 26 October 2026: "make sure ai can do it all like everything".
 * Activity was a screen the chat could not see, so the questions it answers
 * went to the month's headline. Read from the same trail the screen shows,
 * newest first, and never more than a screenful.
 *
 * 22 December 2026: "Generate me an activity trail for this week" was taken as
 * figures to make up, because of the word "generate", and "I want pdf" after
 * it was offered the year's account statement. So a message is read by what
 * it is about: the record of what was done in the app, and then who, what
 * kind, which days, what words and which file. A short message after it is
 * read the same way, on top of what was asked before.
 */
import { addDays, dayInWords, dayOfWeek, WEEKDAY_NAMES } from "./dates";
import type { Action, ActivityEvent } from "./activity";
import { eventDay, timeOfDay } from "./activityExport";
import { daysPeriod, matchesSearch } from "./activityFilter";
import { windowOf } from "./charts";
import { describeRange } from "./dayRange";
import { isOfKind, TRAIL_KINDS, whoWords, type TrailFilter, type TrailKind } from "./trailFilter";
import type { IsoDate } from "./types";

export interface ActivityAsk {
  /** The first and last day, both included; blank is no limit on that side. */
  readonly from: IsoDate;
  readonly to: IsoDate;
  /** In words, after a count: "today", "this week", "from December 1 to 15, 2026"; blank for any time. */
  readonly span: string;
  /** Only what the assistant did, or only what was typed by hand, when that is what was asked. */
  readonly by: "ai" | "owner" | null;
  /** The kinds of change; none is every kind. */
  readonly kinds: readonly TrailKind[];
  /** Words the changes have to mention: "food", "#0045". */
  readonly words: string;
  /** The file asked for by name, or null. */
  readonly file: "pdf" | "csv" | null;
  /** Asked to be made ("generate me", "a report of"): the answer comes with the file to save. */
  readonly made: boolean;
  /** "Show me the rest": every one of them, not the first screenful. */
  readonly all?: boolean;
}

const MONTH = String.raw`(?:january|february|march|april|may|june|july|august|september|sept|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec)`;
const WEEKDAY = `(?:${WEEKDAY_NAMES.join("|")})`;
const DAY_NO = String.raw`\d{1,2}(?:st|nd|rd|th)?(?!\d)`;
const POINT = String.raw`(?:20\d{2}-\d{2}-\d{2}|${MONTH}\.?\s+${DAY_NO}(?:,?\s+20\d{2})?|${DAY_NO}\s+(?:of\s+)?${MONTH}(?:,?\s+20\d{2})?|${MONTH}\.?,?\s+20\d{2}|the\s+\d{1,2}(?:st|nd|rd|th)|(?:(?:last|this|on)\s+)?${WEEKDAY}|today|yesterday|now|20\d{2}|${MONTH}(?![a-z]))`;
/** A time said, as one phrase, so the reading of it never sees the rest of the message. */
const WHEN = new RegExp(
  [
    String.raw`\b(?:(?:from|between|for|in|on|of|during)\s+)?${POINT}\s*(?:to|until|till|through|thru|and|[-\u2010-\u2015])\s*(?:${POINT}|${DAY_NO})(?![\w])`,
    String.raw`\bsince\s+(?:last\s+(?:week|month|year)|this\s+(?:week|month|year)|${POINT})`,
    String.raw`\b(?:this|last|past|previous|current|the\s+last|the\s+past|the\s+previous)\s+(?:\d{1,3}\s+)?(?:days?|weekend|weeks?|months?|years?|quarter)\b`,
    String.raw`\b(?:on|in|for|of|during)?\s*${POINT}`,
    String.raw`\b(?:tonight|this\s+(?:morning|afternoon|evening)|just\s+now|a\s+while\s+ago|earlier(?:\s+today)?)\b`,
    String.raw`\b(?:recent(?:ly)?|latest|lately)\b`,
  ].join("|"),
  "i",
);
/** Said to start again from the whole of it: every day, everyone, every kind. */
const WHOLE = /\b(?:everything|(?:the\s+)?(?:whole|entire|full|complete)\s+(?:activity\s+|audit\s+)?(?:trail|log|activity|history|record|thing|list))\b/i;
const ANY_TIME = /\b(?:all\s+time|any\s+time|anytime|ever\s+since|from\s+the\s+(?:start|beginning)|since\s+the\s+(?:start|beginning)|(?:the\s+)?(?:whole|entire|full|complete)(?=\s+(?:trail|log|activity|history|record|thing))|everything|ever)\b/i;

interface Span {
  readonly from: IsoDate;
  readonly to: IsoDate;
  readonly span: string;
}

const mondayOf = (day: IsoDate): IsoDate => addDays(day, -((dayOfWeek(day) + 6) % 7));

/** The days a phrase names, never past today, and how to say them after a count. */
function spanOf(phrase: string, asOf: IsoDate): Span {
  const p = phrase.trim().toLowerCase().replace(/^(?:on|in|for|of|during|between)\s+/, "");
  const days = (from: IsoDate, to: IsoDate, span: string): Span => ({ from, to: to > asOf && from <= asOf ? asOf : to, span });
  const monday = mondayOf(asOf);
  if (/^(?:recent|latest|lately)/.test(p)) return days(addDays(asOf, -6), asOf, "in the last seven days");
  if (/^(?:tonight|this\s+(?:morning|afternoon|evening)|just|a\s+while|earlier|today|now$)/.test(p) && !/\b(?:to|until|till|and)\b/.test(p)) return days(asOf, asOf, "today");
  if (p === "yesterday") return days(addDays(asOf, -1), addDays(asOf, -1), "yesterday");
  if (/^(?:this|current)\s+week$/.test(p)) return days(monday, asOf, "this week");
  if (/^(?:last|previous|the\s+last|the\s+previous)\s+week$/.test(p)) return days(addDays(monday, -7), addDays(monday, -1), "last week");
  if (/^(?:the\s+)?past\s+week$|^(?:the\s+)?(?:last|past)\s+7\s+days$/.test(p)) return days(addDays(asOf, -6), asOf, "in the last seven days");
  // A weekday on its own is the latest one there has been; "since monday" runs from it to today.
  const weekday = new RegExp(`^(since\\s+)?(?:(last|this|on)\\s+)?(${WEEKDAY})$`, "i").exec(p);
  if (weekday?.[3]) {
    const want = WEEKDAY_NAMES.findIndex((n) => n.toLowerCase() === weekday[3]!.toLowerCase());
    const back = (dayOfWeek(asOf) - want + 7) % 7;
    const day = addDays(asOf, -(back === 0 && weekday[2] === "last" ? 7 : back));
    return weekday[1] ? days(day, asOf, `since ${dayInWords(day)}`) : days(day, day, `on ${dayInWords(day)}`);
  }
  const nth = /^(since\s+)?the\s+(\d{1,2})(?:st|nd|rd|th)$/.exec(p);
  if (nth?.[2]) {
    const n = nth[2].padStart(2, "0");
    const here = `${asOf.slice(0, 7)}-${n}`;
    const was = addDays(`${asOf.slice(0, 7)}-01`, -1).slice(0, 7);
    const day = here <= asOf ? here : `${was}-${n}`;
    return nth[1] ? days(day, asOf, `since ${dayInWords(day).replace(/^\w+, /, "")}`) : days(day, day, `on ${dayInWords(day).replace(/^\w+, /, "")}`);
  }
  const sinceSpan = /^since\s+(?:last|this)\s+(week|month|year)$/.exec(p);
  const w = windowOf(sinceSpan ? p.replace(/^since\s+/, "") : p, asOf);
  if (sinceSpan) return days(w.from, asOf, `since ${describeRange({ start: w.from, end: w.from })}`);
  if (/^(?:this|current)\s+(?:month|year)$/.test(p)) return days(w.from, w.to, p.replace("current", "this"));
  if (/^(?:the\s+)?(?:last|previous|past)\s+(?:month|year)$/.test(p)) return days(w.from, w.to, `last ${p.endsWith("year") ? "year" : "month"}`);
  if (/\bdays?$|\bweeks?$/.test(p)) return days(w.from, w.to, `in ${w.name}`);
  const to = w.to > asOf && w.from <= asOf ? asOf : w.to;
  if (/^since\b/.test(p)) return days(w.from, asOf, `since ${describeRange({ start: w.from, end: w.from })}`);
  // A whole month or year is said by its name; anything else by its days.
  const whole = w.from.endsWith("-01") && addDays(w.to, 1).endsWith("-01");
  return days(w.from, to, whole ? `in ${w.name}` : w.from === to ? `on ${describeRange({ start: w.from, end: to })}` : `from ${describeRange({ start: w.from, end: to })}`);
}

/** The words for each kind said as what was done ("deleted", "deletions"), never as an order ("delete that"). */
const DONE: Readonly<Partial<Record<TrailKind, string>>> = {
  added: String.raw`added|additions?|adds|entered|recorded|logged|new\s+(?:entries|ones|records)`,
  changed: String.raw`edited|edits|corrected|corrections?|fixed|modified|modifications?|revised|revisions?|updated|updates`,
  binned: String.raw`deleted|deletions?|binned|removed|removals?|trashed|erased|(?:in|to)\s+the\s+bin`,
  restored: String.raw`restored|restorations?|brought\s+back|put\s+back|recovered`,
  budget: String.raw`budgets?|allocations?|limits`,
  planner: String.raw`planner|plans?`,
  settings: String.raw`settings?`,
  data: String.raw`backups?|backed\s+up|exports|exported|downloads|downloaded|uploads|uploaded`,
};
/** The same as asked with a doer before it: "did the AI add", "have I deleted". */
const DO: Readonly<Partial<Record<TrailKind, string>>> = {
  added: "add|enter|record|log",
  changed: "edit|correct|fix|modify|revise|update",
  binned: "delete|bin|remove|trash|erase",
  restored: String.raw`restore|recover|bring\s+back`,
};
const ALL_DONE = Object.values(DONE).join("|");
const ALL_DO = Object.values(DO).join("|");
const DOER = String.raw`\b(?:did|have|has|had|do|does|didn'?t|haven'?t|hasn'?t)\s+(?:i|you|we|it|anyone|(?:the\s+)?(?:ai|assistant|app|chat))(?:\s+(?:ever|just|even|also|already|actually))*`;
const JOIN = String.raw`\s*(?:,|and|or|&|\/)\s*(?:the\s+)?`;

/** The four kinds that are about entries, for "entries only". */
const ENTRY_KINDS: readonly TrailKind[] = ["added", "changed", "binned", "restored"];

const kindsIn = (said: string, words: Readonly<Partial<Record<TrailKind, string>>>): TrailKind[] =>
  (Object.entries(words) as [TrailKind, string][]).filter(([, w]) => new RegExp(String.raw`\b(?:${w})\b`, "i").test(said)).map(([k]) => k);

const BY_AI = new RegExp(
  [
    String.raw`\b(?:by|from|of)\s+(?:the\s+)?(?:ai|assistant|chat\s?bot|bot|chat|you)\b(?:'s)?`,
    String.raw`\b(?:did|have|has|had|do|does|didn'?t)\s+(?:you|(?:the\s+)?(?:ai|assistant|chat|bot))\b`,
    String.raw`(?<!\b(?:can|could|will|would|if)\s)\byou(?:'ve)?\s+(?:just\s+|have\s+)?(?:added|changed|edited|deleted|binned|removed|restored|entered|recorded|logged|created|made|did|touched|moved)\b`,
    String.raw`\byour\s+(?:own\s+)?(?:changes|edits|entries|work|additions|deletions)\b`,
    String.raw`\b(?:the\s+)?(?:ai|assistant|bot)(?:'s|s')?\b`,
  ].join("|"),
  "i",
);
/**
 * "What did I change today?" is every change: a card they pressed in the chat
 * is theirs as much as a form they filled in, and the list marks the ones the
 * assistant read. It was read as only what was typed, so a minute after
 * adding an entry from the chat it said nothing was changed (22 December 2026).
 */
const BY_ME = new RegExp(
  [
    String.raw`\bby\s+me\b`,
    String.raw`\b(?:did|have|had|do|didn'?t)\s+i\b`,
    String.raw`\bi(?:'ve)?\s+(?:just\s+|have\s+|had\s+)?(?:added|changed|edited|deleted|binned|removed|restored|entered|recorded|logged|created|made|did|done|touched|moved)\b`,
  ].join("|"),
  "i",
);
/** Said apart from the assistant's: typed on a screen, by hand. */
const BY_HAND = /\bby\s+(?:myself|hand|the\s+owner)\b|\b(?:mine|my\s+own|me\s+only|only\s+(?:me|i)|just\s+me|i\s+typed|typed(?:\s+by\s+hand)?|by\s+typing|manual(?:ly)?)\b/i;
const NOT_AI = /\b(?:without|except(?:\s+for)?|excluding|not|minus)\s+(?:the\s+)?(?:ai|assistant)(?:'s)?\b/i;
const NOT_ME = /\b(?:without|except(?:\s+for)?|excluding|not|minus)\s+(?:mine|me|my\s+own)\b/i;
const BOTH =
  /\b(?:everyone|everybody|both(?:\s+of\s+us)?|anyone|who\s*ever|by\s+all|(?:did\s+|have\s+|by\s+)?(?:the\s+)?(?:ai|assistant|you)\s+(?:and|or)\s+(?:i|me|myself)|(?:did\s+|have\s+|by\s+)?(?:i|me)\s+(?:and|or)\s+(?:the\s+)?(?:ai|assistant|you))\b/i;
const NOT_KIND = new RegExp(
  String.raw`\b(?:without|except(?:\s+for)?|excluding|not\s+including|not\s+(?:the|my)|leave\s+out|leaving\s+out|skip|ignore|hide|minus|other\s+than|but\s+not|no)\s+(?:the\s+|any\s+|my\s+|all\s+)*(?:${ALL_DONE})(?:${JOIN}(?:${ALL_DONE}))*(?:\s+(?:changes|ones|entries))?\b`,
  "i",
);

const CSV = /\b(?:csv|spread\s?sheets?|excel|xlsx?|google\s+sheets?)\b/i;
const PDF = /\b(?:pdfs?|pa-?pdf|printable)\b/i;
const FILE = /\b(?:export(?:able)?|download|print(?:ed|out)?|(?:a|the|as|in|save|send)\s+(?:a\s+)?(?:file|document|copy)|document|save\s+(?:it|that|this|them)|save(?=\s*$))\b/i;
const MADE = /\b(?:generate|create|make|produce|prepare|build|compile|draft|write|reports?|summari[sz]e|summary|gawa(?:n|in)?)\b/i;
const MORE = /\b(?:(?:show|see|give|list|view|display)\s+(?:me\s+)?)?(?:more|all(?=\s*[.!?]*\s*$)|all\s+of\s+(?:it|them)|the\s+(?:rest|others|other\s+(?:\d+|ones))|every\s+one(?:\s+of\s+them)?|all\s+(?:the\s+)?(?:\d+|changes))\b/i;

/** "#0045", "entry 45", "record no. 45". */
const ENTRY_NO = /(?:\b(?:entry|record|transaction)\s+(?:(?:no\.?|number)\s*)?)?#\s*\d{1,6}\b|\b(?:entry|record|transaction)\s+(?:(?:no\.?|number)\s*)?\d{1,6}\b/i;
/**
 * One entry's own story: "what happened to #0045", "who changed entry 45",
 * "when was #0045 added", "was #0045 edited?". When it was paid is the
 * entry's, not the trail's.
 */
const ONE_ENTRY = new RegExp(
  [
    String.raw`\b(?:what(?:'s|\s+has|\s+have)?\s+happened\s+(?:to|with)|history\s+(?:of|for)|(?:any\s+|all\s+|the\s+)?(?:changes?|edits?)\s+(?:made\s+|done\s+)?(?:to|on|of|in|for))\s+(?:the\s+|my\s+)?(?:${ENTRY_NO.source})`,
    String.raw`\bwho\s+(?:added|changed|edited|deleted|binned|removed|restored|entered|made|recorded|logged)\s+(?:the\s+)?(?:${ENTRY_NO.source})`,
    String.raw`\b(?:when|was|were|has|did)\b[^.?!]{0,24}(?:${ENTRY_NO.source})[^.?!]{0,16}\b(?:added|changed|edited|deleted|binned|removed|restored|entered|recorded|logged|touched)\b`,
    String.raw`\b(?:when|did|have|has)\s+(?:did\s+)?(?:i|you|we|the\s+ai|the\s+assistant)\s+(?:last\s+)?(?:add|change|edit|delete|bin|remove|restore|enter|record|log|added|changed|edited|deleted|touch(?:ed)?)\s+(?:the\s+)?(?:${ENTRY_NO.source})`,
    String.raw`(?:${ENTRY_NO.source})(?:'s)?\s+(?:history|changes|edits)\b`,
  ].join("|"),
  "i",
);

const escaped = (n: string): string => n.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

interface Pieces {
  readonly span: Span | null;
  readonly any: boolean;
  /** "Everything", "the whole trail": every filter let go of. */
  readonly whole: boolean;
  /** "me" is everyone there is, unless it follows a question about the assistant's own. */
  readonly by: "ai" | "owner" | "both" | "me" | null;
  readonly kinds: readonly TrailKind[];
  readonly without: readonly TrailKind[];
  readonly words: string;
  readonly file: "pdf" | "csv" | "any" | null;
  readonly made: boolean;
  readonly more: boolean;
  /** What is left once everything understood is taken out. */
  readonly rest: string;
}

/** The parts of the ask a message says, each taken out as it is read. */
function piecesOf(text: string, asOf: IsoDate, names: readonly string[]): Pieces {
  let left = ` ${text.replace(/[\u2018\u2019]/g, "'")} `;
  const take = (re: RegExp): string | null => {
    const m = re.exec(left);
    if (!m) return null;
    left = `${left.slice(0, m.index)} ${left.slice(m.index + m[0].length)}`;
    return m[0];
  };

  const quoted = /["\u201c]([^"\u201d]{2,60})["\u201d]/.exec(left);
  let words = quoted?.[1]?.trim() ?? "";
  if (quoted) left = left.replace(quoted[0], " ").replace(/\b(?:matching|containing|mentioning|with\s+the\s+words?|that\s+says?|saying)\s*$/i, " ");
  const number = take(ENTRY_NO);
  if (number) words = `#${(/\d+/.exec(number)?.[0] ?? "").padStart(4, "0")}`;

  const csv = take(CSV) !== null;
  const pdf = take(PDF) !== null;
  const file = csv ? "csv" : pdf ? "pdf" : take(FILE) !== null ? "any" : null;
  if (file) while (take(FILE) !== null || take(CSV) !== null || take(PDF) !== null);

  // "May I see": a verb, never the month.
  left = left.replace(/\bmay\s+(?=(?:i|you|we|be)\b)/gi, " ");
  const whole = WHOLE.test(left);
  const phrase = take(WHEN);
  const any = phrase === null && take(ANY_TIME) !== null;

  // "Which changes did I make": the verb of what was done, not a request to make something.
  left = left.replace(new RegExp(String.raw`(${DOER})\s+(?:make|do|create)\b`, "i"), "$1 ");
  const both0 = take(BOTH) !== null;
  const notAi = take(NOT_AI) !== null;
  const notMe = !notAi && take(NOT_ME) !== null;
  const without = kindsIn(take(NOT_KIND) ?? "", DONE);
  const asked = take(new RegExp(String.raw`${DOER}\s+(?:${ALL_DO})(?:${JOIN}(?:${ALL_DO}))*\b`, "i"));
  const kinds = new Set<TrailKind>(asked ? kindsIn(asked, DO) : []);
  const doerSaid = asked ?? "";
  const entriesOnly = take(/\b(?:only\s+(?:the\s+)?(?:entries|transactions|records)|(?:entries|transactions|records)\s+only)\b/i) !== null;

  const ai = notMe || BY_AI.test(doerSaid) || take(BY_AI) !== null;
  const hand = notAi || take(BY_HAND) !== null;
  const me = BY_ME.test(doerSaid) || (() => {
    const said = BY_ME.exec(left)?.[0] ?? "";
    // The verb in "I added" is also the kind: only the doer is taken out.
    if (said) left = left.replace(said, ` ${said.replace(/^(?:by\s+me|i(?:'ve)?|did\s+i|have\s+i|had\s+i|do\s+i|didn'?t\s+i)\b/i, " ")} `);
    return said !== "";
  })();
  const both = both0 || (ai && (hand || me) && !notAi && !notMe);
  for (let said = take(new RegExp(String.raw`\b(?:${ALL_DONE})\b`, "i")); said !== null; said = take(new RegExp(String.raw`\b(?:${ALL_DONE})\b`, "i"))) kindsIn(said, DONE).forEach((k) => kinds.add(k));
  // "The deleted entries only" is the deleted ones; "entries only" is all four things done to one.
  if (entriesOnly && kinds.size === 0) ENTRY_KINDS.forEach((k) => kinds.add(k));

  // A name of theirs said in it: an account, a kind of spending, a bill, a person.
  if (!words) {
    const named = [...names].filter((n) => n.trim().length >= 3).sort((a, b) => b.length - a.length).find((n) => new RegExp(String.raw`(?<![\w-])${escaped(n)}(?![\w-])`, "i").test(left));
    if (named) {
      words = named.trim();
      take(new RegExp(String.raw`(?:\b(?:about|for|on|of|in|from|with|to|matching|containing|mentioning|involving)\s+(?:the\s+|my\s+)?)?(?<![\w-])${escaped(named)}(?![\w-])`, "i"));
    }
  }
  if (!words) {
    const about = /\b(?:about|matching|containing|mentioning|involving|regarding|related\s+to|with\s+the\s+words?)\s+(?:the\s+|my\s+)?([a-z0-9][\w' -]{1,40}?)\s*(?=[.,?!]|$)/i.exec(left);
    const said = about?.[1]?.replace(/\b(?:only|please|pls|po|too|instead|and|as|in|a)\b/gi, " ").replace(/\s+/g, " ").trim() ?? "";
    if (about && said.length >= 2 && !/^(?:it|that|this|them|those|these|what|all|everything|changes?|activity|trail|log|me|i|you)$/i.test(said)) {
      words = said;
      left = left.replace(about[0], " ");
    }
  }

  const more = take(MORE) !== null;
  const made = take(MADE) !== null;
  return {
    span: phrase ? spanOf(phrase, asOf) : null,
    any,
    whole,
    by: both ? "both" : ai ? "ai" : hand ? "owner" : me ? "me" : null,
    kinds: [...kinds],
    without,
    words,
    file,
    made,
    more,
    rest: left,
  };
}

/** Every kind but these, which is what "without the settings" leaves. */
const allBut = (without: readonly TrailKind[]): TrailKind[] => TRAIL_KINDS.map((k) => k.id).filter((k) => !without.includes(k));

const EXPLICIT =
  /\b(?:activity|audit)\s+(?:trail|logs?|history|records?|reports?|list|feed|summary)\b|\btrail\b(?!\s+(?:mix|run\w*|shoes?|bike|hike\w*|snack\w*|food))|\bchange\s?logs?\b|\b(?:history|record|log|list|report|summary)\s+of\s+(?:the\s+|all\s+|my\s+|every\s+|any\s+)*(?:changes|edits|deletions|activit(?:y|ies)|what\s+(?:was\s+)?(?:changed|happened|done|i\s+did|you\s+did|the\s+ai\s+did))\b|\b(?:reports?|statement|list|record)\s+of\s+(?:my\s+|the\s+)?activity\b/i;
const LOOSE_NAME =
  /\b(?:my|the|our|recent|latest|all|today'?s|yesterday'?s|this\s+(?:week|month)'?s|last\s+(?:week|month)'?s)\s+(?:own\s+)?(?:activity|activities|changes|edits)\b|^\s*activity\b|(?<!\b(?:an?|school|family|outdoor|class|group|weekend)\s)\bactivity\s+(?:for|from|in|on|this|last|today|yesterday|since|between)\b|\bhow\s+active\s+(?:was|am|have|were|has)\s+(?:i|you|we|the\s+ai)\b|\bhow\s+many\s+(?:changes|edits|deletions)\b(?=[^.?!]*\b(?:did|have|were|was|made|today|yesterday|this|last)\b)|\blogs\b(?=[^.?!]*(?:\b(?:today|yesterday|week|month|year|only|pdf|csv)\b|$))/i;
const ASKS =
  /\b(?:everything|all|entries|ones|things|records|what)\b[^?.!]{0,14}\b(?:i|you|the\s+ai|the\s+assistant)(?:'ve|\s+have)?\s+(?:just\s+)?(?:added|changed|edited|deleted|binned|removed|restored|entered)\b|\bchanges?\b[^?.!]{0,16}\b(?:did|have)\s+(?:i|you|the\s+ai|the\s+assistant)\b|\b(?:were|are|was|is|have)\s+there\s+(?:been\s+)?any\s+(?:changes?|edits?|deletions?|activity)\b|\bany\s+(?:changes|edits|deletions|activity)\b(?=\s*(?:today|yesterday|this|last|since|lately|recently|\?|$))|\b(?:what|which|show|list|any|everything|all)\b[^?.!]{0,40}\b(?:did|have|has|had)\s+(?:i|you|the ai|the assistant|it|we)\b[^?.!]{0,30}\b(?:change[ds]?|add(?:ed)?|edit(?:ed)?|delet(?:ed|e)?|bin(?:ned)?|remove[d]?|restor(?:ed|e)?|enter(?:ed)?)\b|\bwhat\s+changed\b|\bwho\s+(?:added|changed|edited|deleted|entered)\b|\b(?:what|anything|something|(?:which|any)\s+(?:entries|ones|records|rows|transactions|changes))\b[^?.!]{0,12}\b(?:was|were|been|got|get)\b[^?.!]{0,12}\b(?:added|changed|edited|deleted|binned|removed|restored|entered)\b|\b(?:was|were|did|has|is|are)\s+(?:there\s+)?(?:anything|any\s+(?:entries|entry|changes?|edits?|deletions?))\b[^?.!]{0,20}\b(?:chang\w*|add\w*|edit\w*|delet\w*|bin\w*|remov\w*|restor\w*|made)\b|\bwhat\s+happened\b[^?.!]{0,30}\b(?:in|to|on)\s+(?:the\s+|my\s+)?(?:app|system|ledger|database|records?)\b/i;
/** About money, not about what was entered. */
const MONEY =
  /\b(?:spend|spends|spending|spent|buy|buying|bought|pay|pays|paying|paid|earn|earned|earning|receive|received|borrow\w*|owe|owed|lent|lend|how much|expenses?|cost|costs|income|revenue|balances?|net\s+worth|savings?|gastos|kita)\b/i;
/** "Who added the gas entry": the doer is what is asked, whatever it names. */
const WHO_DID = /^\s*(?:so\s+|and\s+)?who\s+(added|changed|edited|deleted|removed|binned|restored|entered)\s+(?:the\s+|my\s+)?(?!that\b|this\b|it\b|them\b|those\b|these\b)([a-z0-9#][\w' -]{1,40}?)(?:\s+(?:entry|one|entries|record))?\s*[?.!]*\s*$/i;
/** "What did I do today?", "what have you done this week": the days have to be said, or it is about the last thing alone. */
const DID_WHAT = /^\s*(?:so\s+|and\s+|ok\s+)?what\s+(?:all\s+)?(?:did|have|has)\s+(?:i|you|the\s+ai|the\s+assistant)\s+(?:do|done|been\s+doing)\b/i;
const COMPARED = /\b(?:compar\w*|vs\.?|versus|than|against|differen\w*)\b/i;
const PICTURE = /\b(?:chart|graph|pie|trend|draw|plot|screen\s?shots?|attach\w*)\b/i;
/** A figure that is money: not a day, a year, a count of days, or a record's number. */
const FIGURE = /\d/;
const withoutDates = (t: string): string =>
  t
    .replace(new RegExp(WHEN.source, "gi"), " ")
    .replace(new RegExp(ENTRY_NO.source, "gi"), " ")
    .replace(/["\u201c][^"\u201d]*["\u201d]/g, " ");

const read = (p: Pieces, whole: Span): ActivityAsk => ({
  ...(p.span ?? whole),
  by: p.by === "both" || p.by === "me" ? null : p.by,
  kinds: p.kinds.length > 0 ? p.kinds : p.without.length > 0 ? allBut(p.without) : [],
  words: p.words,
  file: p.file === "any" ? "pdf" : p.file,
  made: p.made || p.file !== null,
});

/** The days as said in Tagalog, in the words read here. */
const inEnglish = (t: string): string =>
  t
    .replace(/\bngayong\s+linggo\b/gi, "this week")
    .replace(/\b(?:nakaraang|noong)\s+linggo\b/gi, "last week")
    .replace(/\bngayong\s+buwan\b/gi, "this month")
    .replace(/\b(?:nakaraang|noong)\s+buwan\b/gi, "last month")
    .replace(/\bngayong\s+taon\b/gi, "this year")
    // "The whole month", "all week": this one.
    .replace(/\b(?:the\s+)?(?:whole|entire|full|all)\s+(?:of\s+)?(?:(?:this|the)\s+)?(week|month|year)\b(?!\s*(?:ly|s\b))/gi, "this $1")
    .replace(/\b(?:the\s+)?(?:whole|entire|all)\s+day\b/gi, "today")
    .replace(/\bkahapon\b/gi, "yesterday")
    .replace(/\bngayon(?:g\s+araw)?\b/gi, "today")
    .replace(/\bbinura\b/gi, "deleted")
    .replace(/\bdinagdag\b/gi, "added")
    .replace(/\binedit\b/gi, "edited");

/** The trail asked for by its own name ("activity trail", "audit log", "history of changes"): never anything else's question. */
export const namesTheTrail = (text: string): boolean => EXPLICIT.test(text);

/**
 * A question about the record of what was done, or null. `names` are the
 * owner's accounts, kinds, bills and people, so "activity trail for food" is
 * read as the changes that mention food.
 */
export function readActivityAsk(text: string, asOf: IsoDate, names: readonly string[] = []): ActivityAsk | null {
  const t = inEnglish(text.trim());
  const explicit = EXPLICIT.test(t);
  // "Open the activity trail" is the screen (`goAsk.ts`).
  if (/^\s*(?:please\s+|can\s+you\s+)?(?:open|go\s+to|take\s+me\s+to|switch\s+to)\b/i.test(t)) return null;
  const oneEntry = ONE_ENTRY.test(t);
  const whoDid = oneEntry ? null : WHO_DID.exec(t);
  const size = t.split(/\s+/).length;
  if (!t || size > (explicit ? 45 : 18)) return null;
  // An amount beside it is an entry: "trail mix 150 cash", "school activity 300".
  if (FIGURE.test(withoutDates(t))) return null;
  if (PICTURE.test(t)) return null;
  if (!explicit && !whoDid && !oneEntry) {
    const loose = LOOSE_NAME.test(t) || (DID_WHAT.test(t) && (WHEN.test(t) || /\b(?:in|on)\s+(?:the\s+|this\s+|my\s+)?(?:app|system|ledger)\b/i.test(t)));
    if (!loose && !ASKS.test(t)) return null;
    // About money, not about what was entered: "what did I spend", "what changed in my spending".
    if (MONEY.test(t) || COMPARED.test(t)) return null;
    // "Activity in my Wallet A", "what changed in food": the money in it, not the trail.
    const named = names.some((n) => n.trim().length >= 3 && new RegExp(String.raw`(?<![\w-])${escaped(n)}(?![\w-])`, "i").test(t));
    if (named && !/\b(?:did|have|has)\s+(?:i|you|the\s+ai|the\s+assistant)\b|\b(?:was|were)\b|\b(?:i|you|the\s+ai)\s+(?:added|changed|edited|deleted|removed|entered)\b/i.test(t)) return null;
  }
  const p = piecesOf(t, asOf, names);
  // With no days said: the last seven to read, everything kept in a file or for one thing named.
  if (whoDid) {
    const words = p.words || (whoDid[2] ?? "").replace(new RegExp(WHEN.source, "i"), " ").replace(/\s+/g, " ").trim();
    return { ...(p.span ?? { from: "", to: "", span: "" }), by: null, kinds: p.kinds, words, file: null, made: false };
  }
  const whole: Span = p.any || p.whole || p.made || p.file || p.more || oneEntry ? { from: "", to: "", span: "" } : { from: addDays(asOf, -6), to: asOf, span: "in the last seven days" };
  return read(p, whole);
}

/** What a follow-up may say around the parts read from it. */
const FILLER =
  /\b(?:only|just|the|a|an|my|me|i|it|its|that|this|those|these|them|ones?|what|whats|what's|which|about|how|and|also|then|now|please|pls|plz|po|naman|lang|nalang|instead|rather|too|of|for|in|on|from|by|with|to|as|at|show|give|gimme|list|see|view|want|wanna|need|like|would|can|could|you|will|do|did|get|have|has|had|let|lets|let's|activity|activities|trail|log|logs|record|history|audit|changes?|changed|entries|entry|same|but|ok|okay|yes|yeah|sure|so|file|files|version|copy|format|again|was|were|is|are|be|not|no|nope|wait|sorry|actually|mean|meant|i'd|i'll|im|i'm|filter(?:ed)?|limit(?:ed)?|narrow(?:ed)?|include|including|all|send|put|turn|into|out|use|try|version|po|nga|ko|mo|sa|ng|yung|ang|there|here|done)\b/gi;

const SMALL_TALK = /^\s*(?:(?:ok(?:ay)?|thanks?|thank\s+you|thx|ty|salamat|nice|great|good|cool|wow|perfect|got\s+it|i\s+see|hmm+|haha+|yes|yeah|yep|sige|noted)[\s,.!]*)+\s*$/i;

/**
 * A short message on top of a trail already asked for: "I want pdf", "as
 * excel", "only what the AI added", "last month instead", "without the
 * settings". Taken only when nothing is left once its parts are read: a
 * message with anything else in it is about something else.
 */
export function readTrailFollowUp(text: string, was: ActivityAsk, asOf: IsoDate, names: readonly string[] = []): ActivityAsk | null {
  const t = inEnglish(text.trim());
  if (!t || t.length > 120 || /\n/.test(t)) return null;
  // "How many?": the count leads the answer, so the same one again.
  if (/^\s*(?:so\s+|and\s+)?how\s+many(?:\s+(?:changes?|in\s+all|in\s+total|(?:was|were|are)\s+(?:there|that|those)|of\s+them|all\s+in\s+all))*\s*[?.!]*\s*$/i.test(t)) return { ...was, file: null, made: false };
  const p = piecesOf(t, asOf, names);
  const rest = p.rest.replace(/[^\w'#\s]/g, " ").replace(FILLER, " ").trim();
  if (/[a-z0-9]/i.test(rest)) return null;
  // Names of screens and of their own things are a filter only when said as one: "budget only", "just food".
  const narrowing = /\b(?:only|just|filter\w*|narrow\w*|limit\w*|without|except|excluding|changes|lang|instead)\b/i.test(t);
  const soft = p.kinds.length > 0 && p.kinds.every((k) => !ENTRY_KINDS.includes(k));
  if ((soft || (p.words !== "" && !/^#|["\u201c]/.test(p.words))) && !narrowing && !/^\s*(?:and\s+|what\s+about\s+|how\s+about\s+)?(?:about|for|with|on)\b/i.test(t)) return null;
  const said = p.span !== null || p.any || p.by !== null || p.kinds.length > 0 || p.without.length > 0 || p.words !== "" || p.file !== null || p.more;
  if (!said) return null;
  const file = p.file === "any" ? (was.file ?? "pdf") : (p.file ?? was.file);
  // "Show me everything": every filter let go of, then whatever else is said put on.
  const from = p.whole ? { ...was, from: "", to: "", span: "", by: null, kinds: [], words: "" } : was;
  // "Include mine too", "also the deleted ones", "and the deleted": on top of what is there, not in its place.
  const also = /\b(?:include|including|also|too|as\s+well|plus)\b|^\s*and\s+(?!(?:only|just)\b)/i.test(t);
  // "And what did I add?" after the assistant's: the ones typed by hand, set beside them.
  const mine = p.by === "me" ? (from.by === "ai" ? "owner" : from.by) : p.by;
  const by = mine === "both" ? null : mine === null ? from.by : also && from.by !== null && from.by !== mine && !/^\s*and\b/i.test(t) ? null : mine;
  return {
    ...(p.span ?? (p.any ? { from: "", to: "", span: "" } : { from: from.from, to: from.to, span: from.span })),
    by,
    kinds: p.kinds.length > 0 ? (also && from.kinds.length > 0 ? [...new Set([...from.kinds, ...p.kinds])] : p.kinds) : p.without.length > 0 ? (from.kinds.length > 0 ? from.kinds : allBut([])).filter((k) => !p.without.includes(k)) : from.kinds,
    words: p.words || from.words,
    file,
    made: was.made || p.made || p.file !== null,
    ...(p.more ? { all: true } : {}),
  };
}

/** Said to change what is showing rather than to ask afresh: "only what the AI added", "last month instead", "mine too". */
const NARROWS =
  /^\s*(?:(?:and|now|then|ok(?:ay)?|no|but|please|pls|sorry|wait|can\s+you|show(?:\s+me)?|give(?:\s+me)?|i\s+want)[\s,]+)*(?:only|just|without|except|excluding|also|include|not|leave\s+out|skip|minus|filter|narrow|limit)\b|\b(?:only|instead|lang|too|as\s+well)\s*[.!?]*\s*$/i;

/**
 * What a message asks of the trail: afresh, or the one being talked about
 * with something changed. "Only what the AI added" names a whole question of
 * its own and still means this week's, the one just shown; "I want the
 * activity trail as pdf" is the one just shown too, and "the full activity
 * trail as pdf" is all of it.
 */
export function nextTrail(text: string, on: ActivityAsk | null, asOf: IsoDate, names: readonly string[] = []): ActivityAsk | null {
  const fresh = readActivityAsk(text, asOf, names);
  if (!on) return fresh;
  const sameOne = fresh !== null && fresh.file !== null && !fresh.from && !fresh.to && fresh.by === null && fresh.kinds.length === 0 && !fresh.words && !WHOLE.test(text) && !ANY_TIME.test(text);
  // "What did the AI add?", then "and what did I add?": theirs beside the assistant's, so only what was typed.
  if (fresh && on.by === "ai" && fresh.by === null && BY_ME.test(text) && !BOTH.test(text)) return { ...fresh, by: "owner" };
  if (fresh && !sameOne && !NARROWS.test(text)) return fresh;
  return readTrailFollowUp(text, on, asOf, names) ?? fresh;
}

/**
 * The trail this conversation is on: the last one asked for, with every short
 * message after it read on top, or null when the talk has moved on. `said`
 * is what the owner typed, oldest first.
 */
export function trailInTalk(said: readonly string[], asOf: IsoDate, names: readonly string[] = []): ActivityAsk | null {
  let on: ActivityAsk | null = null;
  for (const text of said.slice(-12)) if (!on || !SMALL_TALK.test(text)) on = nextTrail(text, on, asOf, names);
  return on;
}

/** The ask as the filter the screen, the file and the export sheet hold. */
export function trailFilterOf(ask: ActivityAsk): TrailFilter {
  return { period: daysPeriod(ask.from, ask.to), who: ask.by ?? "all", kinds: ask.kinds, words: ask.words };
}

/** Plan events, in the tally of what changed: they were left out of it (3 November 2026). */
const PLAN_WORD: Readonly<Record<"plan.create" | "plan.update" | "plan.move" | "plan.paid" | "plan.skip" | "plan.remove" | "plan.restore", readonly [string, string]>> = {
  "plan.create": ["plan added", "plans added"],
  "plan.update": ["plan edited", "plans edited"],
  "plan.move": ["plan moved", "plans moved"],
  "plan.paid": ["plan payment", "plan payments"],
  "plan.skip": ["plan skipped", "plans skipped"],
  "plan.remove": ["plan removed", "plans removed"],
  "plan.restore": ["plan restored", "plans restored"],
};

/** "1 added, 2 plans moved, 1 backup taken". */
function tallyOf(events: readonly ActivityEvent[]): string[] {
  const counts = new Map<string, number>();
  for (const e of events) counts.set(e.action, (counts.get(e.action) ?? 0) + 1);
  // "1 plan added", "2 plans added": a word given as one and many reads right at either count.
  const part = (a: Action, word: string | readonly [string, string]): string => {
    const n = counts.get(a) ?? 0;
    return n > 0 ? `${n} ${typeof word === "string" ? word : n === 1 ? word[0] : word[1]}` : "";
  };
  return [
    part("transaction.create", "added"),
    part("transaction.update", "edited"),
    part("transaction.bin", "moved to the bin"),
    part("transaction.restore", "restored"),
    part("budget.update", ["budget change", "budget changes"]),
    part("allocation.create", ["allocation added", "allocations added"]),
    part("allocation.update", ["allocation changed", "allocations changed"]),
    part("allocation.remove", ["allocation removed", "allocations removed"]),
    part("allocation.restore", ["allocation restored", "allocations restored"]),
    part("allocation.copy", ["month of allocations copied", "months of allocations copied"]),
    part("settings.update", ["Settings change", "Settings changes"]),
    part("backup.restore", ["backup restored", "backups restored"]),
    ...(["plan.create", "plan.update", "plan.move", "plan.paid", "plan.skip", "plan.remove", "plan.restore"] as const).map((a) => part(a, PLAN_WORD[a])),
    part("data.backup", ["backup taken", "backups taken"]),
    part("data.export", ["file saved", "files saved"]),
    part("data.upload", ["upload", "uploads"]),
    part("transaction.purge", "deleted for good"),
  ].filter(Boolean);
}

/** The changes an ask is of, newest first. */
export function changesAsked(ask: ActivityAsk, events: readonly ActivityEvent[]): ActivityEvent[] {
  return events
    .filter((e) => ask.kinds.includes("cards") || !e.action.startsWith("ai."))
    .filter((e) => (!ask.from || eventDay(e.at) >= ask.from) && (!ask.to || eventDay(e.at) <= ask.to))
    .filter((e) => (ask.by ? e.actor === ask.by : true))
    .filter((e) => ask.kinds.length === 0 || ask.kinds.some((id) => isOfKind(id, e.action)))
    .filter((e) => matchesSearch(e, ask.words))
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : b.id.localeCompare(a.id)));
}

const SCREENFUL = 12;
const MANY = 60;

/**
 * The trail as asked, by whom and of what kind when said, newest first and at
 * most a screenful. `file` is true when a card under it saves the same changes.
 */
export function activityAnswer(ask: ActivityAsk, events: readonly ActivityEvent[], loaded: boolean, file = false): string {
  if (!loaded) return "The activity trail could not be read just now. Open Activity to see every change, or ask again in a moment.";
  const wanted = changesAsked(ask, events);
  const who = ask.by ? ` ${whoWords(ask.by)}` : "";
  const about = ask.words ? ` about ${/^#/.test(ask.words) ? ask.words : `"${ask.words}"`}` : "";
  const span = ask.span ? ` ${ask.span}` : "";
  const kinds = TRAIL_KINDS.filter((k) => ask.kinds.includes(k.id));
  /*
   * Asked for theirs, with others from their messages in the same days: said,
   * because an entry the assistant read and they pressed is theirs too, and
   * "Nothing was changed by you today" a minute after adding one is not true
   * to them.
   */
  const others = ask.by === "owner" ? changesAsked({ ...ask, by: "ai" }, events).length : 0;
  const approved = others > 0 ? `${others.toLocaleString("en-US")} ${wanted.length > 0 ? "more " : ""}came from your messages to the assistant, which you approved. Say "include the AI" to see ${others === 1 ? "it" : "them"} too.` : "";
  if (wanted.length === 0) {
    const first = [...events].sort((a, b) => (a.at < b.at ? -1 : 1))[0];
    const starts = first ? dayInWords(eventDay(first.at)).replace(/^\w+, /, "") : "";
    if (!first) return `Nothing is on the activity trail yet. Every change you make from here on is kept in it.${ask.file !== null ? " There is no file to make." : ""}`;
    /*
     * One entry's story, with nothing on the trail about it: older than the
     * trail, which says so. "Nothing was added about #0046" is not an answer
     * to "when was #0046 added".
     */
    if (/^#\d+$/.test(ask.words) && !ask.from) {
      const known = `The activity trail starts on ${starts}`;
      const [only] = kinds;
      if (kinds.length === 1 && only?.id === "added") return `${known}, and ${ask.words} was there before it, so the day it was entered is not kept.`;
      if (kinds.length === 1 && only && ENTRY_KINDS.includes(only.id)) return `No: ${ask.words} has not been ${only.words}${who} since the activity trail starts, on ${starts}.`;
      if (ask.kinds.length === 0) return `No change to ${ask.words}${who} is on the activity trail, which starts on ${starts}. It has not been edited, moved to the bin or restored since then.`;
    }
    const few = kinds.length > 1 && kinds.length <= 3;
    const one = kinds.length === 1 ? (kinds[0]?.none ?? "") : few && kinds.every((k) => ENTRY_KINDS.includes(k.id)) ? `Nothing was ${kinds.map((k) => k.words).join(" or ")}` : few ? `No ${kinds.map((k) => k.words).join(" or ")}` : "Nothing was changed";
    if (approved) return `${one}${about}${who}${span}. ${approved}`;
    // What was last, when there is one before it: an empty answer that stops there sends them looking.
    const last = changesAsked({ ...ask, from: "", to: ask.from ? addDays(ask.from, -1) : "" }, events)[0];
    const none = ask.file !== null ? " There is no file to make." : "";
    if (!ask.from && !ask.to) return `${one}${about}${who}, in every change kept.${none}`;
    return `${one}${about}${who}${span}.${none}${last ? ` The latest before that was on ${dayInWords(eventDay(last.at)).replace(/^\w+, /, "")}: ${last.summary}` : " Activity shows everything further back."}`;
  }
  const tally = tallyOf(wanted);
  const limit = ask.all ? MANY : SCREENFUL;
  const shown = wanted.slice(0, limit).map((e) => {
    const when = ask.from && ask.from === ask.to ? timeOfDay(e.at) : `${dayInWords(eventDay(e.at)).replace(/^\w+, /, "")}, ${timeOfDay(e.at)}`;
    // Whose it was, where both are listed: "Added #0049, Food, read by the assistant" says so already.
    return `- ${when}: ${e.summary}${ask.by || e.actor !== "ai" || /\bthe assistant\b/i.test(e.summary) ? "" : " (assistant)"}`;
  });
  const left = wanted.length - shown.length;
  // One kind said: "5 deleted", never "5 changes: 5 deleted".
  const head = `${wanted.length.toLocaleString("en-US")} ${wanted.length === 1 ? "change" : "changes"}${about}${who}${span || " in all"}`;
  const more = left > 0 ? `And ${left.toLocaleString("en-US")} more: ${file ? "the file has every one" : 'say "show the rest", or open Activity for every one'}.` : "";
  return [`**${head}**${tally.length > 0 && (tally.length > 1 || kinds.length > 0) ? `: ${tally.join(", ")}` : ""}.`, ...shown, more, approved].filter(Boolean).join("\n");
}

/**
 * Asked to make sense of the trail and not only to list it: "anything odd in
 * my activity?", "summarize what I did this week", "how active was I". The
 * model reads the changes themselves (`trailBrief`), and the list is what is
 * said when it is away.
 */
export const wantsTrailRead = (text: string): boolean =>
  /\b(?:explain|why|odd|unusual|strange|weird|suspicious|wrong|mistakes?|errors?|review|analy[sz]e|analysis|insights?|patterns?|habits?|what\s+do\s+you\s+think|your\s+(?:opinion|thoughts|take)|summari[sz]e|summary|busiest|most\s+(?:active|often)|usually|how\s+active|tell\s+me\s+about|anything\s+(?:off|i\s+should))\b/i.test(text);

/** One line about a file of the trail, before its card. */
export function trailFileWords(ask: ActivityAsk, events: readonly ActivityEvent[], format: "pdf" | "csv"): string {
  const n = changesAsked(ask, events).length;
  const who = ask.by ? ` ${whoWords(ask.by)}` : "";
  const about = ask.words ? ` about ${/^#/.test(ask.words) ? ask.words : `"${ask.words}"`}` : "";
  return `The activity trail${ask.span ? ` ${ask.span}` : ", everything kept"}, as ${format === "csv" ? "a spreadsheet" : "a PDF"}: ${n.toLocaleString("en-US")} ${n === 1 ? "change" : "changes"}${about}${who}. Change the filters on the card if you want less or more in it.`;
}

/**
 * The trail for the model, when a question is about what was done in the app
 * and wants more than the list: each change with its day, its time and whose
 * it was, so an answer is never made up out of the entries.
 */
export function trailBrief(events: readonly ActivityEvent[], ask: ActivityAsk, limit = 40): string {
  const wanted = changesAsked(ask, events);
  if (wanted.length === 0) return `The activity trail has no change${ask.span ? ` ${ask.span}` : ""} that fits.`;
  return [
    `The activity trail (every change made in the app, newest first)${ask.span ? `, ${ask.span}` : ""}: ${wanted.length} changes, ${tallyOf(wanted).join(", ")}.`,
    ...wanted.slice(0, limit).map((e) => `${eventDay(e.at)} ${timeOfDay(e.at)}, ${e.actor === "ai" ? "read by the assistant and approved by them" : "done by them"}: ${e.summary}`),
    wanted.length > limit ? `(${wanted.length - limit} older ones not listed)` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * "Undo everything I did today", "take back all my changes this week": more
 * than one change at once, as the question that lists them, or null. It was
 * looked up as an entry and answered "No entry matches that" (1 January 2027
 * sweep). Nothing is put back by the lot: each change is its own.
 */
export function undoesTheLot(text: string): string | null {
  const m = /^\s*(?:(?:please|pls|ok(?:ay)?|sige|can you|could you)[\s,]+)*(?:undo|revert|reverse|take\s+back|ibalik)\s+(?:all\s+of\s+(?:it|them)|everything|all|every\s+change|the\s+changes)\b(.*?)[\s.!?]*$/i.exec(text);
  const rest = (m?.[1] ?? "").trim().toLowerCase();
  if (!m || !/^(?:(?:that|which|what)\s+)?(?:(?:of\s+)?(?:my|the|these|those)\s+)?(?:changes?|edits?|things?)?\s*(?:(?:that\s+)?(?:i|we|you)(?:'ve|\s+have)?\s+(?:just\s+)?(?:did|done|do|made|changed|added|edited))?\s*(?:(?:from|in|on|for)\s+)?(?:today|yesterday|this\s+(?:week|month|morning|afternoon)|last\s+week|here|now)?$/.test(rest)) return null;
  const when = /\b(?:yesterday|this\s+(?:week|month)|last\s+week)\b/.exec(rest)?.[0] ?? "today";
  return `what did I change ${when}`;
}

/** "Undo", "undo that", "undo the last change", "revert what you did": the last thing done from this chat. */
export function asksUndoLast(text: string): boolean {
  return /^\s*(?:(?:please|pls|ok(?:ay)?|sige|can you|could you)[\s,]+)*(?:undo|revert|reverse|cancel|take back|ibalik)(?:\s+(?:it|that|this|the last(?: one| change| thing| entry| edit)?|what (?:you|i) (?:just )?(?:did|added|changed|deleted|made)|my last(?: change| entry| edit)?|the change|the last thing (?:you|i) did|that change|that entry))?(?:\s+(?:please|pls|now|po))*\s*[.!?]*\s*$/i.test(
    text,
  );
}
