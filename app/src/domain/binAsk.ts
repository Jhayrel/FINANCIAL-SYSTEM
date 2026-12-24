/**
 * The bin asked about in words: the plans, allocations and limits in it
 * beside the entries (owner, 22 December 2026: "all things removed or
 * deleted here ... sync it to every part of the system and ai").
 *
 * The chat listed deleted entries and nothing else, so "what did I remove
 * last week?" left out the plan removed an hour before it was asked, and
 * "restore everything" brought back everything but that. Which kinds are
 * asked about, which of them a name points at, and what is said above the
 * list are worked out here from the same list the Bin shows (`binItems.ts`).
 * `deletedAsk.ts` still decides whether a sentence is about the bin, and
 * lists the entries.
 */

import {
  allOf,
  BIN_KIND,
  countParts,
  countWords,
  nameOf,
  newestFirst,
  restoreEffect,
  restoreItems,
  restoreNotes,
  safeNow,
  type BinContext,
  type BinItem,
  type BinKind,
  type BinState,
} from "./binItems";
import { localDay } from "./dates";
import { deletedWindowIn, deletedWords, type DeletedRow, type DeletedWindow } from "./deletedAsk";
import { entryDay, lastCount, saysNewest } from "./ledgerList";
import { formatMoney } from "./money";
import type { IsoDate } from "./types";

/** Everything but entries, which are listed by their own rules (`deletedRows`). */
export const othersIn = (items: readonly BinItem[]): readonly BinItem[] => items.filter((i) => i.kind !== "entry");

/**
 * The kinds of thing a sentence about the bin names, or null when it names
 * none and means all of it. "The budget" is everything Budget holds, unless
 * an allocation or a limit is named with it ("my budget limit for food").
 */
export function binKindsIn(text: string): ReadonlySet<BinKind> | null {
  const kinds = new Set<BinKind>();
  if (/\b(?:entry|entries|transactions?|records?|rows?|expenses?|purchases?|payments?)\b/i.test(text)) kinds.add("entry");
  if (/\b(?:plans?|planned|planner)\b/i.test(text)) kinds.add("plan");
  if (/\ballocat(?:ions?|ed)\b/i.test(text)) kinds.add("allocation");
  if (/\blimits?\b/i.test(text)) kinds.add("limit");
  if (/\bbudget(?:s|ing)?\b/i.test(text) && !kinds.has("allocation") && !kinds.has("limit")) for (const k of ["allocation", "limit", "budget"] as const) kinds.add(k);
  return kinds.size > 0 ? kinds : null;
}

/** Removed on the days asked for. */
export const removedIn = (items: readonly BinItem[], window: DeletedWindow): readonly BinItem[] =>
  items.filter((i) => {
    const day = i.removedAt ? localDay(i.removedAt) : "";
    return day !== "" && day >= window.from && day <= window.to;
  });

/** Of these, the ones asked about: of the kinds named, and removed in the period named. Newest first, as the Bin lists them. */
export function othersAsked(items: readonly BinItem[], kinds: ReadonlySet<BinKind> | null, window: DeletedWindow | null): readonly BinItem[] {
  const others = othersIn(items).filter((i) => !kinds || kinds.has(i.kind));
  return window ? removedIn(others, window) : others;
}

/** Words that ask for something back rather than say what it is. */
const ASKING = new Set(
  "restore restored restoring bring brought put putting get getting give gimme back undelete recover unbin retrieve return undo ibalik mo ko ang yung ung sa na ng there here inside been has had have recently lately please pls po can could you u i want to need would like me my mine the a an it its them that those these this one ones thing things anything something any ever in from of for on at out bin trash recycle deleted delete removed remove binned show view open list again now just accidentally accident mistake by was were is are be and with plan plans planner planned allocation allocations allocated limit limits budget budgets budgeting entry entries transaction transactions record records month all every everything lahat what which how much happen happens yet still anymore would should safe safely ok okay oops whoops oh no ah ay hala naku sorry wait hey hmm actually shoot damn if when do does did don dont doesnt didnt wont cant whats ive im id lets not never suppose supposing kung paano spend affect change changes".split(
    " ",
  ),
);

/** "Don't", "what's" and "Carl's" are one word each, typed with the mark or without it. */
const tokens = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/['\u2019]/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/** Everything one of them could be called by: its name, its kind, its months, where it is from. */
const wordsOf = (i: BinItem): ReadonlySet<string> =>
  new Set(
    tokens(
      [
        i.title,
        i.detail,
        ...(i.kind === "plan" ? [i.plan.item, i.plan.wallet, i.plan.into ?? ""] : i.kind === "allocation" ? [i.line.kind, i.line.words, i.line.wallet] : i.kind === "entry" ? [] : [i.cut.name]),
      ].join(" "),
    ),
  );

/**
 * The plans, allocations and limits a request to restore names: "restore the
 * new phone plan", "bring back my fun limit", "restore gas".
 *
 * Every word that is not part of the asking has to be one of its own, so
 * "restore the gas from Tuesday" is an entry's and finds no allocation. A
 * kind said with no name ("restore my removed plans") is all of that kind.
 */
export function othersNamed(text: string, items: readonly BinItem[]): readonly BinItem[] {
  const kinds = binKindsIn(text);
  const pool = othersAsked(items, kinds, null);
  const said = tokens(text).filter((w) => !ASKING.has(w));
  if (said.length === 0) return kinds && !(kinds.size === 1 && kinds.has("entry")) ? pool : [];
  const hit = pool.filter((i) => {
    const own = wordsOf(i);
    return said.every((w) => own.has(w) || own.has(w.replace(/s$/, "")) || own.has(`${w}s`));
  });
  // Named in full: "restore gas" is Gas, not Gas and "Gas money for the trip" with it.
  const exact = hit.filter((i) => {
    const name = tokens(i.title).filter((w) => !ASKING.has(w));
    return name.length > 0 && name.every((w) => said.includes(w));
  });
  return exact.length > 0 ? exact : hit;
}

/** "Restore", "bring back", "put the trip plan back", "ibalik": something wanted back. */
const BACK = /\b(?:restore|undelete|recover|unbin|retrieve|reinstate|ibalik)\b|\b(?:bring|put|get|give|want|need|have)\b[^.?!,]{0,40}?\bback\b/i;

/** Asked about, supposed or held off, rather than told: "what if I restore it", "how do I", "don't put it back". */
const NOT_TOLD =
  /^\s*(?:what|which|why|how|when|where|who|did|do|does|is|are|was|were|should|would|if|suppose|kung|paano)\b|\b(?:what|kung)\s+(?:if|happens)\b|\b(?:don'?t|do\s+not|never|huwag|wag)\b/i;

/** A request to bring something back, as an order. */
export const wantsBack = (text: string): boolean => BACK.test(text) && !NOT_TOLD.test(text);

/** `a` went after `b` for sure: on a later day, or later on the same one when both kept the time. */
const wentAfter = (a: BinItem, b: BinItem): boolean => {
  const [x, y] = [localDay(a.removedAt), localDay(b.removedAt)];
  return x !== y ? x > y : a.removedAt.length > 10 && b.removedAt.length > 10 && a.removedAt > b.removedAt;
};

/**
 * "Restore the last one", "undelete the last two plans": the newest removed,
 * whatever kind each is. A plan and an allocation keep the day and no time,
 * so when one went the same day as an entry both are shown to choose from.
 * What surely went before that many others is not one of them.
 */
export function newestRemoved(items: readonly BinItem[], kinds: ReadonlySet<BinKind> | null, count: number): readonly BinItem[] {
  const sorted = items.filter((i) => i.removedAt && (!kinds || kinds.has(i.kind))).sort(newestFirst);
  // Nothing before the day of the `count`th can be one of them, so only what is that new is compared.
  const edge = sorted[count - 1];
  const near = edge ? sorted.filter((i) => localDay(i.removedAt) >= localDay(edge.removedAt)) : sorted;
  return near.filter((i) => near.reduce((n, j) => n + (wentAfter(j, i) ? 1 : 0), 0) < count);
}

/** What a message asks of the bin that the entry readers do not answer: a plan, an allocation or a limit in it. */
export type BinAsk =
  /** "What plans did I remove?" */
  | { readonly kind: "list"; readonly kinds: ReadonlySet<BinKind> }
  /** "Restore my fun limit": these, and the entries of the same words when no other kind was named. `newest` is all of the last removed, entries with them. */
  | { readonly kind: "restore"; readonly others: readonly BinItem[]; readonly entries: boolean; readonly newest?: readonly BinItem[] }
  /** "What happens if I restore the phone plan?" */
  | { readonly kind: "weigh"; readonly others: readonly BinItem[] }
  /** "Don't restore the phone plan": told to leave it, which is not asking what it would do. */
  | { readonly kind: "leave"; readonly others: readonly BinItem[] };

const ASKED = /\?|^\s*(?:what|which|why|how|when|where|if|would|should|is|are|can|could|kung|paano|ano)\b|\b(?:what|kung)\s+(?:if|happens)\b/i;
const HELD = /\b(?:don'?t|do\s+not|never|huwag|wag)\b/i;

/**
 * Read before the Planner, the allocations and the budget read the same
 * words, and only when it is sure: something in the bin has that name, or a
 * list of what was removed is asked for by its kind. Entries, a record
 * number and "restore everything" stay with the readers they have.
 */
export function readBinAsk(text: string, items: readonly BinItem[], count: number | null): BinAsk | null {
  if (/#\s*\d/.test(text) || text.trim().split(/\s+/).length > 24) return null;
  const kinds = binKindsIn(text);
  const others = kinds !== null && [...kinds].some((k) => k !== "entry");
  if (others && asksForRemoved(text)) return { kind: "list", kinds };
  if (!BACK.test(text)) return null;
  if (!wantsBack(text)) {
    const named = othersNamed(text, items);
    return named.length > 0 ? { kind: HELD.test(text) && !ASKED.test(text) ? "leave" : "weigh", others: named } : null;
  }
  if (count !== null) {
    const newest = newestRemoved(items, kinds, count);
    const others = othersIn(newest);
    return others.length > 0 ? { kind: "restore", others, entries: false, newest } : null;
  }
  const named = othersNamed(text, items);
  return named.length > 0 ? { kind: "restore", others: named, entries: kinds === null || kinds.has("entry") } : null;
}

/** "Restore it", "bring them all back", "restore both", said of the list just shown: the one on it, or all of them. Null when it says what. */
export function restoresShown(text: string): "one" | "all" | null {
  const t = text.trim().replace(/^(?:(?:yes|yep|yeah|ok|okay|sure|oo|sige|please|pls|can\s+you|could\s+you|just|then|and)[\s,]+)+/i, "").replace(/[\s.!?]*(?:please|pls|po)?[\s.!?]*$/i, "");
  if (/^(?:restore|recover|undelete|unbin|bring\s+back|put\s+back|ibalik\s+mo)(?:\s+(?:it|that|this|that\s+one|this\s+one|the\s+one))?$|^(?:put|bring|get)\s+(?:it|that|this)(?:\s+one)?\s+back$|^ibalik\s+mo\s+(?:yan|yun|iyan)$/i.test(t)) return "one";
  if (/^(?:restore|recover|undelete|unbin|bring\s+back|put\s+back)\s+(?:them|those|these|both|all|them\s+all|all\s+of\s+(?:them|those|these)|both\s+of\s+them|all\s+\d+)$|^(?:put|bring|get)\s+(?:them|those|these|both|them\s+all|both\s+of\s+them|all\s+of\s+them)\s+back$|^ibalik\s+mo\s+lahat$/i.test(t)) return "all";
  return null;
}

/** "Restoring the New phone plan takes safe to spend from ₱4,000.00 to ₱1,000.00.": what would happen, asked before it is done. */
export function ifRestoredWords(items: readonly BinItem[], state: BinState, ctx: BinContext): string {
  const before = safeNow(state, ctx);
  const weigh = (keys: readonly string[], what: string): string => {
    const done = restoreItems(keys, state, ctx, "");
    if (done.back.length === 0) return `${what.replace(/^t/, "T")} cannot come back as things are. ${done.refused[0]?.why ?? "It is not in the bin any more."}`;
    const { safe, wallets } = restoreEffect(done, state, ctx, before);
    const moves = [
      ...(safe ? [`safe to spend goes from ${formatMoney(safe.before)} to ${formatMoney(safe.after)}`] : []),
      ...wallets.map((w) => `${w.wallet} goes from ${formatMoney(w.before)} to ${formatMoney(w.after)}`),
    ];
    const notes = restoreNotes(done, state, ctx);
    return `If ${what} ${keys.length === 1 ? "is" : "are"} restored, ${moves.length > 0 ? allOf(moves) : "no balance moves and safe to spend stays as it is"}.${notes.length > 0 ? ` ${notes.join(" ")}` : ""}`;
  };
  const only = items[0];
  if (items.length === 1 && only) return `${weigh([only.key], nameOf(only))} Nothing is restored until you say so.`;
  return [...items.slice(0, 6).map((i) => `- ${weigh([i.key], nameOf(i))}`), ...(items.length > 6 ? [`- and ${items.length - 6} more in the bin`] : []), `All ${items.length} together: ${weigh(items.map((i) => i.key), "they").replace(/^If they are restored, /, "")} Nothing is restored until you say so.`].join("\n");
}

/**
 * "What plans did I remove?", "show my deleted limits", "which allocations
 * are in the bin?": a list asked for, of what was removed. Asked with a word
 * that asks, or as nothing but the thing itself ("my removed plans?"). "I
 * removed the gas allocation, what does that do to my budget?" and "my
 * deleted plan was the wrong price" are about something else, and are left
 * to whoever answers those. "Open my removed plans" opens the Bin on them
 * (`goAsk.ts`).
 */
export function asksForRemoved(text: string): boolean {
  const t = text.trim();
  if (t.split(/\s+/).length > 14 || BACK.test(t) || /^\s*(?:open|go\s+to|take\s+me)\b/i.test(t)) return false;
  const things = "(?:plans?|allocations?|limits?|budgets?|entries|entry|things?|items?|transactions?|records?|rows?)";
  const gone = "(?:deleted?|removed?|binned|bin|took\\s+off|taken\\s+off|take\\s+off|stopp?ed|stop|cancell?ed)";
  const ask = "(?:what|which|show|list|see|view|find|any|how\\s+many|how\\s+much\\s+(?:is|was|were)|ano|alin|anong|tingnan|ilang?)";
  const when = "(?:\\s+(?:today|yesterday|this\\s+\\w+|last\\s+\\w+|so\\s+far|please|pls|po|again))*";
  return (
    new RegExp(`\\b${ask}\\b[^.?!,]{0,40}\\b(?:did\\s+i|have\\s+i|i\\s+have|i'?ve|i)\\s+(?:just\\s+|ever\\s+|already\\s+)?${gone}\\b`, "i").test(t) ||
    new RegExp(`\\b${ask}\\b[^.?!,]{0,20}\\b(?:deleted|removed|binned|stopped)\\s+${things}\\b`, "i").test(t) ||
    new RegExp(`^\\s*(?:so\\s+|and\\s+)?(?:did|have)\\s+i\\s+(?:ever\\s+|just\\s+|already\\s+|also\\s+)?${gone}\\s+(?:any|some|a|an)\\s+(?:other\\s+|more\\s+)?${things}${when}\\s*[?.!]*\\s*$`, "i").test(t) ||
    new RegExp(`\\b${ask}\\b[^.?!,]{0,30}\\b(?:are|is|were|was|got)\\s+(?:deleted|removed|binned|stopped)\\b`, "i").test(t) ||
    new RegExp(`\\b${things}\\b[^.?!,]{0,24}\\b(?:in|from)\\s+(?:the|my)\\s+(?:recycle\\s+)?(?:bin|trash)\\b`, "i").test(t) ||
    new RegExp(`^\\s*(?:(?:my|the|all|and|just|only)\\s+)*(?:deleted|removed|binned|stopped)\\s+${things}${when}\\s*[?.!]*\\s*$`, "i").test(t)
  );
}

/** One thing looked for in the bin, by its own words. */
export interface BinLook {
  /** Asked with a yes or a no to give, or told that it went by mistake. */
  readonly said: "asked" | "mistake";
  /** What is left of the message once the asking, the kind and the day it went are out of it. Empty for "that", said of the last thing removed. */
  readonly phrase: string;
  readonly kinds: ReadonlySet<BinKind> | null;
  /** When it would have gone: "did I delete the water bill yesterday?". */
  readonly window: DeletedWindow | null;
}

const LEAD_IN = /^\s*(?:(?:so|and|but|wait|ok|okay|hey|please|pls)[\s,]+)*/i;
const IS_IT = /^(?:is|are|was|were|isn'?t|wasn'?t)\b(?=.*(?:\b(?:in|inside)\s+(?:the|my)\s+(?:recycle\s+)?(?:bin|trash)\b|\b(?:deleted|removed|binned)\b))/i;
const DID_I = /^(?:did|have|didn'?t|haven'?t)\s+i\b(?=.*\b(?:deleted?|removed?|bin|binned|trash(?:ed)?)\b)/i;
/** Asked about it, beyond whether it is there: when, why, by mistake, twice. */
const MORE_OF_IT = /\b(?:right|wrong|mistakes?|accident\w*|safe|ok|okay|twice|double|duplicate\w*|why|when|how|or|if|instead|total|equation|from\s+my\s+(?:budget|total|spending))\b/i;
const WENT =
  /\b(?:today|yesterday|ngayon|kahapon|(?:this|last|past|previous)\s+(?:week|month)|(?:last|past)\s+\d{1,3}\s+days?|\d{1,2}\s+(?:days?|weeks?)\s+ago|(?:last\s+|on\s+)?(?:sun|mon|tues|wednes|thurs|fri|satur)day|(?:(?:in|from|of|on|for|since)\s+)?(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|(?<=\b(?:in|from|of|on|for|since)\s)may|may(?=\s+\d))(?:\s+\d{1,2}(?:st|nd|rd|th)?(?!\d))?(?:,?\s+(?:19|20)\d{2})?)\b/i;

/**
 * "Is the salary entry in the bin?", "did I delete the water bill
 * yesterday?": yes or no, and the one meant, where the whole bin was listed
 * for the owner to look through (22 December 2026 sweep). Null when no one
 * thing is named, which is a list, or when more is asked of it.
 */
export function lookedFor(text: string, asOf: IsoDate): BinLook | null {
  const t = text.trim().replace(LEAD_IN, "");
  if (t.split(/\s+/).length > 16 || !(IS_IT.test(t) || DID_I.test(t)) || MORE_OF_IT.test(t) || BACK.test(t)) return null;
  const { phrase, window } = meantBy(t, asOf);
  return phrase ? { said: "asked", phrase, kinds: binKindsIn(t), window } : null;
}

/** What a message names, with the asking and the day it went taken out of it. */
function meantBy(t: string, asOf: IsoDate): { readonly phrase: string; readonly window: DeletedWindow | null } {
  const went = WENT.exec(t);
  const phrase = t
    .replace(WENT, " ")
    .replace(/[?!]+/g, " ")
    .split(/\s+/)
    .map((w) => w.replace(/^[^\p{L}\p{N}#\u20b1]+|[^\p{L}\p{N}%]+$/gu, ""))
    .filter((w) => w && !ASKING.has(w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")))
    .join(" ");
  return { phrase: /[\p{L}\p{N}]/u.test(phrase) ? phrase : "", window: went ? deletedWindowIn(went[0], asOf) : null };
}

const TOOK = "(?:deleted?|removed?|binned|bin|trashed?|erased?|took\\s+off|take\\s+off|cancell?ed|cancel)";
const BY_MISTAKE = "(?:by\\s+(?:accident|mistake|error)|accidentally|mistakenly|unintentionally|without\\s+meaning\\s+to|on\\s+accident)";
/** "I deleted the salary by accident", "the tyres plan got removed by mistake", "nabura ko yung sahod, di ko sinasadya". */
const SLIPPED = [
  new RegExp(`\\bi\\s+(?:think\\s+i\\s+)?(?:just\\s+|may\\s+have\\s+|might\\s+have\\s+|must\\s+have\\s+)?${BY_MISTAKE}\\s+(?:just\\s+)?${TOOK}\\b`, "i"),
  new RegExp(`\\bi\\b[^.?!,]{0,30}\\b${TOOK}\\b[^.?!]{0,60}\\b${BY_MISTAKE}`, "i"),
  new RegExp(`\\b(?:was|were|got|is|are|been)\\s+(?:${BY_MISTAKE}\\s+)?(?:deleted|removed|binned|trashed|erased)\\s+${BY_MISTAKE}|\\b(?:was|were|got)\\s+${BY_MISTAKE}\\s+(?:deleted|removed|binned|trashed|erased)\\b`, "i"),
  /\b(?:did\s*n'?t|did\s+not|never)\s+(?:mean|want|intend|plan)\s+to\s+(?:delete|remove|bin|trash|erase|take\s+off)\b/i,
  /\bshould\s*(?:n'?t|\s+not)\s+have\s+(?:deleted|removed|binned|trashed|erased|taken\s+off)\b/i,
  /\b(?:nabura|na-?delete|natanggal|nadelete)\b[^.?!]{0,60}\b(?:di|hindi)\s+(?:ko\s+)?sinasadya\b|\b(?:di|hindi)\s+ko\s+sinasadya(?:ng)?\b[^.?!]{0,30}\b(?:mabura|burahin|ma-?delete|matanggal)\b/i,
];
/** The words that say it went by mistake, which name nothing. */
const SLIP_WORDS =
  /\b(?:by\s+(?:accident|mistake|error)|on\s+accident|accident\w*|mistake\w*|unintentionally|without\s+meaning\s+to|did\s*n'?t|did\s+not|never|mean|meant|want|intend|think|may|might|must|got|gotten|been|just|shouldn'?t|have|erased?|trash(?:ed)?|took|taken|take|off|cancell?ed|cancel|help|nabura|na-?delete|nadelete|natanggal|mabura|burahin|ma-?delete|matanggal|di|hindi|sinasadya(?:ng)?|back)\b/gi;

/**
 * "I deleted the salary by accident", "oops, I didn't mean to remove the
 * phone plan", "I removed that by mistake": the one that went, with Restore
 * on it. The whole bin was listed for the first, the second was taken as a
 * plan to delete, and neither reader knew the other's things (22 December
 * 2026 sweep). "A wrong entry" names nothing, so it stays a list
 * (`asksAboutDeleted`), and money taken from a wallet is not a removal.
 */
export function goneByMistake(text: string, asOf: IsoDate): BinLook | null {
  const t = text.trim().replace(/[\u2019]/g, "'");
  if (t.split(/\s+/).length > 24 || !SLIPPED.some((r) => r.test(t))) return null;
  // Something else is asked with it, or it is an amount out of a wallet: "I removed 500 from savings by mistake".
  if (/\b(?:why|how|when|does|would|will|affect|budget\s+(?:is|goes|be))\b/i.test(t) || /\b(?:removed?|took|take|cancell?ed)\s+(?:\u20b1|php|p)?\s*\d[\d,.]*k?\b(?!\s*(?:entry|entries|plans?|allocations?|limits?))/i.test(t)) return null;
  const said = t.replace(BACK, " ").replace(SLIP_WORDS, " ");
  const { phrase, window } = meantBy(said, asOf);
  const kinds = binKindsIn(t);
  if (!phrase && !/\b(?:that|it|this|them|those|these|(?:the\s+)?last\s+one|yan|yun|iyon)\b/i.test(t)) return null;
  return { said: "mistake", phrase, kinds, window };
}

/** What in the bin that is. `entries` are the ids of the entries its words found (`findRows`). */
export function lookedUp(look: BinLook, items: readonly BinItem[], entries: ReadonlySet<string>): readonly BinItem[] {
  if (!look.phrase) return newestRemoved(look.window ? removedIn(items, look.window) : items, look.kinds, 1);
  const others = new Set(othersNamed(look.phrase, items).map((i) => i.key));
  const { window, kinds } = look;
  const then = (day: string): boolean => !window || (day !== "" && day >= window.from && day <= window.to);
  return items
    .filter((i) => (kinds === null || kinds.has(i.kind)) && (i.kind === "entry" ? entries.has(i.entry.id) : others.has(i.key)))
    .filter((i) => then(i.removedAt ? localDay(i.removedAt) : "") || (i.kind === "entry" && then(i.entry.date)))
    .sort(newestFirst);
}

/** The answer to it, over the card that shows them. `another` when the thing is there and went on another day than the one said. */
export function lookWords(found: readonly BinItem[], look: BinLook, all: readonly BinItem[], another = false): string {
  const only = found[0];
  if (another && look.window && only) {
    const what = found.length === 1 ? `${nameOf(only)} is in the bin, ${only.removedWords}` : `${countWords(found)} in the bin match that, the last one ${only.removedWords}`;
    return `Not ${look.window.name}: ${what}.`;
  }
  if (look.said === "mistake") {
    if (all.length === 0) return "The bin is empty, so nothing was removed that way.";
    if (found.length === 1 && only) return `${nameOf(only).replace(/^t/, "T")} is in the bin, ${only.removedWords}. **Restore** puts it back as it was, and shows first what it changes.`;
    if (found.length > 1) return `${countWords(found)} ${look.phrase ? "in the bin match that, the last one removed first" : "were removed last, on the same day, so any of them may be the one"}. **Restore** puts one back as it was, and shows first what it changes.`;
    return `Nothing in the bin matches that${look.window ? ` and was removed ${look.window.name}` : ""}. ${binHolds(all)}`;
  }
  if (found.length === 1 && only) return `Yes. ${nameOf(only).replace(/^t/, "T")} is in the bin, ${only.removedWords}.`;
  if (found.length > 1) return `Yes. ${countWords(found)} in the bin match that, the last one removed first.`;
  return `No. Nothing in the bin matches that${look.window ? ` and was removed ${look.window.name}` : ""}. ${binHolds(all)}`;
}

/** What a list of the bin was of: kinds, and a period it was removed in. Null for all of either. */
export interface BinList {
  readonly kinds: ReadonlySet<BinKind> | null;
  readonly window: DeletedWindow | null;
  /** Only the last so many: "what's the last thing I removed?". */
  readonly newest?: number | null;
}

/**
 * How many of the last removed a message asks for: "the last thing I
 * removed" is one, "my last 3 deleted entries" three. Null for a list with no
 * end to it ("my recent deleted entries"), and for a period ("last week").
 */
export function newestWanted(text: string): number | null {
  const count = lastCount(text);
  if (count !== null) return count;
  return (saysNewest(text) || /\bmost\s+recently\b/i.test(text)) && !/\b(?:entries|plans|allocations|limits|budgets|things|items|transactions|records|rows|ones)\b/i.test(text) ? 1 : null;
}

/** What is said above the last ones removed. */
export function newestWords(found: readonly BinItem[], count: number, window: DeletedWindow | null, all: readonly BinItem[]): string {
  const only = found[0];
  const then = window ? ` ${window.name}` : "";
  if (!only) return `Nothing in the bin was removed${then || " on a day it kept"}. ${binHolds(all)}`;
  if (found.length === 1) return `The last one removed${then} is ${nameOf(only)}, on ${entryDay(localDay(only.removedAt))}. **Restore** puts it back as it was, and shows first what it changes.`;
  if (found.length > count && count === 1) return `${countWords(found)} were removed last${then}, on the same day (${entryDay(localDay(only.removedAt))}), so any of them may be the last one. **Restore** puts one back as it was, and shows first what it changes.`;
  const more = found.length - count;
  return `The last ${Math.min(count, found.length)} removed${then}${more > 0 ? `, and ${more} more from the same day` : ""}: ${countWords(found)}. **Restore** puts one back as it was, and shows first what it changes.`;
}

/** What a short message about the list just shown may say around its kinds and its period. */
const AROUND =
  /\b(?:only|just|the|my|and|or|what|whats|what's|about|how|also|then|now|please|pls|po|lang|nalang|naman|show|me|list|see|give|ones?|things?|removed|deleted|binned|stopped|in|from|of|to|on|sa|ng|bin|there|that|those|instead|too|did|i|have|got|any|are|is|was|were|again|ok|okay|yes)\b/gi;

/**
 * A few words about the list just shown: "last month?", "only the plans",
 * "and the limits?", "plans last month", "all of it". What is not said again
 * stays as it was. Null when anything is left once its parts are read, or
 * when it asks for something back.
 */
export function binFollowUp(text: string, was: BinList, asOf: IsoDate): BinList | null {
  const t = text.trim().replace(/[?.!]+$/, "");
  if (!t || t.length > 60 || BACK.test(t) || /\d{3,}/.test(t.replace(/\b(?:19|20)\d{2}\b/g, ""))) return null;
  const whole = /\b(?:all(?:\s+of\s+(?:it|them))?|everything|lahat)\b/i;
  const kinds = binKindsIn(t);
  const window = deletedWindowIn(t, asOf);
  if (!kinds && !window && !whole.test(t)) return null;
  const rest = t
    .replace(/\b(?:entry|entries|transactions?|records?|rows?|expenses?|purchases?|payments?|plans?|planned|planner|allocat(?:ions?|ed)|limits?|budget(?:s|ing)?)\b/gi, " ")
    .replace(whole, " ")
    .replace(/\b(?:today|ngayon|yesterday|kahapon|this|last|past|previous|week|month|year|days?|noong|isang|nakaraang|linggo|buwan|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|\d+)\b/gi, " ")
    .replace(AROUND, " ")
    .replace(/[^\p{L}\p{N}]+/gu, "");
  if (rest) return null;
  return whole.test(t) && !window && !kinds ? { kinds: null, window: null } : { kinds: kinds ?? was.kinds, window: window ?? was.window };
}

/** "the bin holds 4 entries and 1 plan", for a reply that found nothing narrower. */
export const binHolds = (items: readonly BinItem[]): string => (items.length === 0 ? "The bin is empty." : `The bin holds ${countWords(items)}.`);

const KIND_WORD: Readonly<Record<BinKind, string>> = { entry: "entry", plan: "plan", allocation: "allocation", limit: "limit", budget: "budget" };

/** What is said above the list. Entries alone read as they always have (`deletedWords`). */
export function binListWords(found: readonly DeletedRow[], others: readonly BinItem[], all: readonly BinItem[], window: DeletedWindow | null, kinds: ReadonlySet<BinKind> | null): string {
  const entries = all.filter((i) => i.kind === "entry").length;
  if (entries === all.length && (kinds === null || kinds.has("entry"))) return deletedWords(found, entries, window);
  if (found.length === 0 && others.length === 0) {
    const what = kinds ? `No ${allOf([...kinds].map((k) => KIND_WORD[k])).replace(/ and ([^ ]+)$/, " or $1")}` : "Nothing";
    const none = kinds && all.every((i) => !kinds.has(i.kind)) ? `${what} is in the bin.` : `${what} in the bin was removed ${window ? window.name : "then"}${kinds === null || kinds.has("entry") ? ", or was for then" : ""}.`;
    return `${none} ${binHolds(all)}${window ? " Ask for another day, or open the Bin." : ""}`;
  }
  const n = found.length + others.length;
  const total = found.reduce((s, f) => s + f.row.total, 0);
  const parts = [...(found.length > 0 ? [`${found.length} ${found.length === 1 ? "entry" : "entries"} (${formatMoney(total)}${found.length === 1 ? "" : " in all"})`] : []), ...countParts(others)];
  const older = window || (kinds && !kinds.has("entry")) ? 0 : entries - found.length;
  const when = window ? `, removed ${window.name}${found.length > 0 ? " or dated then" : ""}` : "";
  return `${allOf(parts)} ${n === 1 ? "is" : "are"} in the bin${when}${n === 1 ? "" : parts.length > 1 ? ", by kind and the last one removed first" : ", the last one removed first"}. **Restore** puts ${n === 1 ? "it" : "one"} back as it was, and shows first what it changes.${
    older > 0 ? ` ${older} older ${older === 1 ? "entry is" : "entries are"} there too: name a day or a month, or say "restore everything".` : ""
  }`;
}

/** What putting back each plan, allocation and limit would do, for "which would be a mistake to put back?" (`binReview.ts`). */
export interface OtherVerdict {
  readonly item: BinItem;
  /** It cannot come back as things are, or there is something to look at first. */
  readonly mistake: boolean;
  readonly line: string;
}

export function reviewOthers(items: readonly BinItem[], state: BinState, ctx: BinContext): readonly OtherVerdict[] {
  const others = othersIn(items);
  if (others.length === 0) return [];
  const before = safeNow(state, ctx);
  return others.map((item) => {
    const what = `${nameOf(item).replace(/^t/, "T")}, ${formatMoney(item.amount)}${item.detail ? ` (${item.detail})` : ""}`;
    const done = restoreItems([item.key], state, ctx, "");
    const refused = done.refused[0];
    if (refused) return { item, mistake: true, line: `- ${what}: it cannot come back as things are. ${refused.why}` };
    const notes = restoreNotes(done, state, ctx);
    const { safe } = restoreEffect(done, state, ctx, before);
    const moves = safe ? `safe to spend ${safe.after < safe.before ? "down" : "up"} ${formatMoney(Math.abs(safe.after - safe.before))}, to ${formatMoney(safe.after)}` : "no balance moves, and safe to spend stays as it is";
    return { item, mistake: notes.length > 0, line: `- ${what}. Putting it back: ${moves}.${notes.length > 0 ? ` ${notes.join(" ")}` : ""}` };
  });
}

/** The rest of the bin for the model, under its entries. */
export function othersForModel(items: readonly BinItem[], most = 25): string[] {
  const others = othersIn(items);
  if (others.length === 0) return [];
  const shown = others.slice(0, most);
  return [
    `Also in the bin, restorable, holding no money while there: ${countWords(others)}.${others.length > shown.length ? ` The first ${shown.length}:` : ""}`,
    ...shown.map((i) => `${i.removedWords}: ${i.kind === "entry" ? "entry" : BIN_KIND[i.kind].toLowerCase()} "${i.title}" ${formatMoney(i.amount)}${i.detail ? `, ${i.detail}` : ""}${i.why ? `, because: ${i.why}` : ""}`),
  ];
}
