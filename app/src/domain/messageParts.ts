/**
 * One message that asks for more than one thing, cut into its parts.
 *
 * ── Why ────────────────────────────────────────────────────────────────────
 *
 * The owner, 22 December 2026: "Overthink more scenarios because sometimes
 * that can be mix with ai or explanations with entry or something". Every
 * reader takes a message whole and the first one that knows it answers, so
 * half of a mixed one was lost without a word: "food 100 cash and delete
 * #0045" binned and never entered, "paid 150 water cash. how much on water
 * this year?" answered and never entered, and "change #0046 to 130 and #0045
 * to 160" put 130 on both.
 *
 * Each part is answered as if it was sent by itself, in the order said, with
 * the questions last so they come under the cards they may be about. It cuts
 * only where both sides stand on their own: a list of entries, a story of
 * one day, and a run of questions each have a reader of their own and stay
 * whole.
 */

import { namesTheTrail } from "./activityAsk";
import { readAddKindAsk } from "./kindAdd";

export type PartKind = "entry" | "edit" | "bin" | "restore" | "kind" | "plan" | "limit" | "swap" | "trail" | "question";

export interface MessagePart {
  readonly text: string;
  readonly kind: PartKind;
  /** A question about what the part before it named: "is that too much?". */
  readonly about?: "it" | undefined;
  /** "Delete #0045 and add 160 water instead": the new one stands in for the one going. */
  readonly inPlaceOf?: number | undefined;
}

const POLITE = /^(?:(?:and|then|also|so|but|now|next|after\s+that|tapos|at)\b[\s,]*)*(?:(?:please|pls|paki|kindly|(?:can|could|would|will)\s+(?:you|u)(?:\s+please)?|i\s+(?:want|need|would\s+like)\s+you\s+to|help\s+me(?:\s+to)?|let'?s)\s+)*(?:also\s+)?/i;
const NUM = /#\s*\d{1,6}|\b(?:entry|record)\s+(?:no\.?\s*|number\s+)?\d{1,6}\b/i;
const NUM_AT = new RegExp(`^(?:the\\s+|my\\s+)?(?:${NUM.source})`, "i");
const AMOUNT = /(?:₱|php\s*)?\d[\d,]*(?:\.\d{1,2})?k?\b/i;
const VALUE = /\b(?:to|into|as|from|with|should|is|was|by|under|=)\b\s*\S|\b(?:backwards?|wrong\s+way)\b/i;
const EDIT_VERB = /^(?:change|edit|make|set|update|fix|correct|rename|move|switch|file|refile|mark|put|palitan|baguhin|ilipat)\b/i;
const IT = /\b(?:it|that|this|that\s+one|this\s+one)\b/i;

const WH = /^(?:what|what'?s|which|why|how|hows|how'?s|when|where|who|whose|is|are|am|was|were|do|does|did|have|has|had|should|can\s+(?:i|we|it|my)|could\s+(?:i|we|it|my)|will|would|any|magkano|ano|bakit|ilan|kailan|saan|okay\s+(?:ba|lang)|ok\s+(?:ba|lang)|kaya\s+(?:ko|ba)|too\s+much|masyado)\b/i;
const SHOW = /^(?:(?:make|create|build|do)\s+(?:me\s+)?(?:an?\s+|the\s+)?(?:\w+\s+)?(?:chart|graph|pie|table|breakdown|summary|report)|show|list|tell|give|explain|compare|draw|graph|chart|plot|analy[sz]e|review|check|see|view|find|search|summari[sz]e|break\s*down|look)\b/i;
const HYPO = /^(?:if|what\s+if|suppose|supposing|imagine|assume|assuming|example|for\s+example|let'?s\s+say|say\s+i|kung|kunwari)\b|\b(?:what\s+if|kung\s+sakali)\b/i;
const KIND = /^(?:add|create|make|start)\s+(?:an?\s+|the\s+)?(?:new\s+)?(?:(?:spending|income|expense|revenue|bills?|subscriptions?)\s+)?(?:categor(?:y|ies)|kind|spending\s+type|bill|subscription)\b(?!\s+(?:of\s+)?(?:₱|php)?\s*\d)/i;
const BIN = /^(?:delete|remove|bin|trash|erase|burahin|tanggalin)\b/i;
const LAST = /^\w+\s+(?:the\s+|my\s+)?(?:last|latest|newest)\s+(?:one|entry|record|transaction)\b/i;
const RESTORE = /^(?:restore|recover|undelete|bring\s+back|put\s+back)\b/i;
const SWAP = /^(?:swap|switch|exchange|interchange|reverse|flip)\b/i;
/** "Same as #0046 but 90": a new entry made from a saved one, whatever number it names. */
const AGAIN = /^(?:same\s+as|repeat|duplicate|copy|(?:add|enter|log|record)\s+(?:again\s+)?(?:the\s+same\s+as\s+)?)\s*(?:entry\s+)?#\s*\d/i;
const PLAN = /^(?:plan\b|(?:add|make|create|put)\s+(?:an?\s+|the\s+|new\s+)*(?:[\w'-]+\s+){0,4}plan\b|i\s+(?:plan|am\s+planning|'m\s+planning)\s+to\b|(?:move|skip|remove|delete|push|postpone)\s+(?:the\s+|my\s+)?(?:[\w'-]+\s+){1,4}plan\b)/i;
const LIMIT = /^(?:set|raise|lower|increase|decrease|make|change|cut|put|add|allocate|remove|delete)\b.*\b(?:budget|limit|allocations?|allocate)\b|^allocate\b/i;
/** A list of entries asked for whole, with what narrows it: it stands by itself after another question. */
const LISTS = /^(?:show|list|give|see|view)\b.*\b(?:entries|transactions|records)\b.*\b(?:over|under|above|below|between|in|on|from|this|last|today|yesterday)\b/i;
/** "Chart them" after a list. */
export const CHARTS_THEM = /^(?:chart|graph|plot|draw|visuali[sz]e)\s+(?:them|those|these|it)\b(?:\s+(?:as|in|into)\s+(?:an?\s+)?(?:pie|bars?|donut|chart|graph))?[\s?.!]*$/i;
const HAPPENED = /^(?:(?:i|we)\s+(?:also\s+|just\s+|already\s+)?)?(?:paid|bought|spent|ate|ordered|received|got|earned|sent|gave|lent|borrowed|withdrew|transferred|deposited|treated|loaded|topped\s+up|nagbayad|bumili|gumastos|nakatanggap)\b/i;
const ADDS = /^(?:add|record|log|enter|put|book|save|idagdag|ilagay)\s+(?:an?\s+|the\s+|my\s+)?(?:entry\s+(?:of|for)\s+)?/i;
/**
 * Money talked about, not money that moved: expected, needed, owed, saved up,
 * a budget, a balance, or a stretch of time rather than a day. Replayed over
 * the owner's own messages, these were the ones a figure made look like an
 * entry: "I have 900 saved and the ticket is 700", "I only expect 400".
 */
const TALK = /\b(?:expect\w*|need\w*|want\w*|plan\w*|will|would|gonna|going\s+to|should|could|have|has|had|saved|owe[sd]?|budget|worth|says?|safe|per\s+day|a\s+day|only|not|never|always|usually|every|(?:this|last|next)\s+(?:month|year)|by\s+the)\b/i;
const BARE = /^(?!(?:i|we|my|its?|it'?s|the|this|that|there|like|but|actually|about|around|only|also|just|maybe|because|so|if|for|of|to|in|on|at|from|with|his|her|their|she|he|they|you)\b)[a-zñ][a-zñ'-]*(?:\s+[a-zñ][a-zñ'-]*){0,3}\s+(?:₱|php\s*)?\d[\d,.]*k?(?:\s+(?!is\b|was\b|are\b)[a-zñ][a-zñ0-9'-]*){0,5}$/i;
/** A figure that is a measure, a day, a time or a share, never an amount on its own. */
const MEASURED = /\b(?:20\d{2}|\d{1,2}(?:st|nd|rd|th|am|pm)|\d{1,3}\s*(?:%|days?|weeks?|months?|years?|hours?|minutes?|am|pm|times|km|kg|entries|payments?|installments?)|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2})\b/gi;
/** Asks for a balance to be worked out, or tells of one: read whole by its own reader. */
const WHOLE = /\b(?:my\s+(?:real|current|new|actual)\s+balance|balance\s+(?:is|was|of|now|in)|in\s+my\s+(?:real\s+)?wallet|whats?\s+left\s+of|interest|summary\s*:|undo|instead\s+of\s+that)\b/i;

/** "100 food cash": the figure first is an entry only when one of their accounts is named with it. */
const FIGURE_FIRST = (t: string, accounts: readonly string[]): boolean =>
  /^(?:₱|php\s*)?\d[\d,.]*k?(?:\s+[a-zñ][a-zñ0-9'-]*){2,6}$/i.test(t) && accounts.some((a) => new RegExp(`\\b${a.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(t));

const hasAmount = (t: string): boolean => AMOUNT.test(t.replace(new RegExp(NUM.source, "gi"), " ").replace(MEASURED, " "));

function kindOf(raw: string, accounts: readonly string[] = []): { readonly kind: PartKind | null; readonly whole: boolean } {
  const t = raw.replace(POLITE, "").trim();
  const numbered = NUM.test(t);
  const none = { kind: null, whole: true } as const;
  if (!t || HYPO.test(t)) return none;
  if (KIND.test(t)) return { kind: "kind", whole: true };
  // The record of what was done has a reader and a file of its own (activityAsk.ts).
  if (namesTheTrail(t)) return { kind: "trail", whole: true };
  if (AGAIN.test(t)) return { kind: "entry", whole: true };
  if (SWAP.test(t) && numbered) return { kind: "swap", whole: true };
  if (BIN.test(t) && (numbered || LAST.test(t)) && !/\bdescription|notes?|fee\b/i.test(t)) return { kind: "bin", whole: true };
  if (RESTORE.test(t) && numbered) return { kind: "restore", whole: true };
  if (PLAN.test(t) && (hasAmount(t) || /^(?:move|skip|remove|delete|push|postpone)/i.test(t))) return { kind: "plan", whole: true };
  if (LIMIT.test(t) && !numbered) return { kind: "limit", whole: hasAmount(t) || /^(?:remove|delete)/i.test(t) };
  if (WH.test(t) && !(EDIT_VERB.test(t) || ADDS.test(t))) return { kind: "question", whole: true };
  if (EDIT_VERB.test(t) && (numbered || (IT.test(t) && VALUE.test(t)) || /^(?:make|change)\s+(?:it|that)\s+\S/i.test(t))) {
    const after = numbered ? t.slice((NUM.exec(t)?.index ?? 0) + (NUM.exec(t)?.[0].length ?? 0)) : t;
    // "Change #0045" has nothing to change it to yet: what follows belongs to it.
    return { kind: "edit", whole: VALUE.test(after) || /^\s*\S+/.test(after.replace(/^\s*(?:and|,)?\s*$/, "")) };
  }
  if (NUM_AT.test(t) && VALUE.test(t.replace(NUM, " "))) return { kind: "edit", whole: true };
  if (SHOW.test(t)) return { kind: "question", whole: true };
  const plain = t.replace(/[.!]+$/, "");
  if (!numbered && hasAmount(t) && !/^\s*but\b/i.test(raw) && !TALK.test(plain) && (HAPPENED.test(t) || ADDS.test(t) || BARE.test(plain) || FIGURE_FIRST(plain, accounts))) return { kind: "entry", whole: true };
  return none;
}

interface Atom {
  text: string;
  /** What joined it to the one before. */
  joint: string;
  /** Starts a sentence. */
  opens: boolean;
}

/** Cut at every place a new request may start. */
function atomsOf(text: string): Atom[] {
  const out: Atom[] = [];
  const cut = /(\s*[.;!?]+(?=\s)\s+|\s*\n+\s*|\s*,\s*(?:(?:and|then|also|but|so|tapos)\s+)*|\s+(?:and|then|also|but|tapos)\s+(?:(?:then|also|and)\s+)*|\s+saka\s+)/gi;
  let at = 0;
  let joint = "";
  let opens = true;
  for (const m of text.matchAll(cut)) {
    // A comma inside a figure or a date is not a pause.
    if (/^,/.test(m[0]) && /\d$/.test(text.slice(0, m.index)) && /^\d/.test(text.slice(m.index + m[0].length)) && !/\s/.test(m[0])) continue;
    const piece = text.slice(at, m.index);
    const mark = /[?!.]/.exec(m[0])?.[0] ?? "";
    if (piece.trim()) out.push({ text: `${piece.trim()}${mark === "?" ? "?" : ""}`, joint, opens });
    joint = m[0].replace(/^\s*\?+/, "");
    opens = /[.;!?\n]/.test(m[0]);
    at = m.index + m[0].length;
  }
  if (text.slice(at).trim()) out.push({ text: text.slice(at).trim(), joint, opens });
  return out;
}

const DESCRIBES = /\b(?:description|descriptions|notes?|name)\b|\bdescribed\b/i;

export interface PartsContext {
  readonly accounts?: readonly string[];
  /** A card is waiting to be added, so "make it yesterday" has something to be about. */
  readonly open?: boolean;
}

export function messageParts(said: string, { accounts = [], open = false }: PartsContext = {}): MessagePart[] | null {
  const text = said.trim();
  if (text.length < 12 || text.length > 400 || /^\s*\/\//.test(text) || WHOLE.test(text) || /["“”]/.test(text)) return null;
  // "Add a category called Pets and log 250 pet food cash": the entry waits for the category, so it can be filed under it.
  if (readAddKindAsk(text)?.then) return null;
  const atoms = atomsOf(text);
  if (atoms.length < 2 || atoms.length > 14) return null;

  /** Words that say nothing by themselves, taken along with a part: a few explain it, many are a talk of their own. */
  let loose = 0;
  const parts: { text: string; kind: PartKind | null; whole: boolean; describes: boolean }[] = [];
  let lastNumber: string | null = null;
  for (const a of atoms) {
    const before = parts[parts.length - 1];
    const read = kindOf(a.text, accounts);
    const bare = a.text.replace(POLITE, "").trim();
    const explicit = ADDS.test(bare) || HAPPENED.test(bare);
    let kind = read.kind;

    // Inside a question, only an order said as one starts something new: "can I afford 500 for food and 200 for gas?".
    if (before?.kind === "question" && !a.opens && kind === "entry" && !ADDS.test(bare)) kind = null;
    // "Described as lunch 120 and snacks 50": the words are the description's until something is plainly ordered.
    if (before?.describes && !a.opens && kind === "entry" && !explicit) kind = null;
    // Still waiting for its new value: "change #0045 and #0046 to 130".
    if (before && !before.whole) {
      before.text += a.joint + a.text;
      before.whole = read.whole || hasAmount(a.text);
      continue;
    }
    if (kind === null && before?.kind !== "question") loose += bare.split(/\s+/).length;
    const listed = kind === "question" && before?.kind === "question" && !(CHARTS_THEM.test(bare) && !LISTS.test(before.text.replace(POLITE, ""))) && (LISTS.test(bare) || LISTS.test(before.text.replace(POLITE, ""))) && SHOW.test(bare) && SHOW.test(before.text.replace(POLITE, ""));
    // "Show my activity trail and summarize it", "and save it as pdf": the same one, still being asked for.
    if (before?.kind === "trail" && !NUM.test(bare) && bare.split(/\s+/).length <= 9 && /\b(?:it|that|them|those|this(?!\s+(?:week|month|year|day|morning|afternoon|quarter)))\b/i.test(bare)) kind = null;
    // "Show my biggest food entry and delete it": one request, about the entry it describes.
    if (before?.kind === "question" && parts.length === 1 && !NUM.test(before.text) && /^(?:delete|remove|bin|trash|edit)\s+(?:it|that|this(?:\s+one)?|that\s+one)\s*[.!]*$/i.test(bare) && /\b(?:entry|transaction|record)\b/i.test(before.text) && SHOW.test(before.text.replace(POLITE, ""))) {
      const what = before.text.replace(POLITE, "").replace(SHOW, "").replace(/^\s*(?:me|us)\b/i, "").replace(/[?.!]+$/, "").trim();
      return atoms.length === 2 ? [{ text: `${/^\w+/.exec(bare)?.[0] ?? "delete"} ${what}`, kind: "bin" }] : null;
    }
    if (kind === null || (!listed && kind === before?.kind && kind !== "edit" && kind !== "bin" && kind !== "kind" && kind !== "swap")) {
      if (before) before.text += a.joint + a.text;
      else parts.push({ text: a.text, kind, whole: read.whole, describes: false });
      continue;
    }
    // Words before the first request that say nothing by themselves go with it.
    let whole = bare;
    if (before && before.kind === null) {
      parts.pop();
      whole = `${before.text}${a.joint}${a.text}`;
    }
    if (kind === "edit") {
      const own = NUM.exec(whole)?.[0] ?? null;
      if (!own && lastNumber) whole = whole.replace(IT, lastNumber);
      else if (!own && (!open || whole.split(/\s+/).length > 7)) return null;
      // "and #0045 to 160" carries on from the change before it.
      if (own && !EDIT_VERB.test(whole) && /^\S+(?:\s+\d+)?\s+(?:to|into|as)\b/i.test(whole)) whole = `change ${whole}`;
    }
    const n = NUM.exec(whole)?.[0];
    if (n) lastNumber = `#${/\d+/.exec(n)?.[0].padStart(4, "0") ?? ""}`;
    parts.push({ text: whole, kind, whole: read.whole, describes: kind === "edit" && DESCRIBES.test(whole) });
  }

  if (loose > 9 || parts.length < 2 || parts.length > 6 || parts.some((p) => p.kind === null || !p.whole)) return null;
  const kinds = new Set(parts.map((p) => p.kind));
  // Entries and a plan have a reader that keeps them together; so do limits, and questions.
  // "List the entries over 400 and chart them": the chart is of that list, so it stays a part of its own.
  const lists = parts.every((p) => p.kind === "question") && parts.some((p) => LISTS.test(p.text.replace(POLITE, "")));
  if (kinds.size === 1 && ((kinds.has("question") && !lists) || kinds.has("entry") || kinds.has("plan") || kinds.has("limit"))) return null;
  if (kinds.size === 2 && kinds.has("entry") && kinds.has("plan") && parts[0]?.kind === "entry") return null;

  const done = parts.map((p, i): MessagePart => {
    const from = parts[i - 1];
    const about = p.kind === "question" && from && from.kind !== "question" && /^(?:is|was|are)\s+(?:it|that|this)\b|\b(?:that|this|it)\b[^?]{0,20}\b(?:too\s+much|expensive|normal|usual|okay|ok|worth|a\s+lot|high|sulit|mahal)\b|^(?:(?:okay|ok)\s+(?:ba|lang)|too\s+much|masyado)\b/i.test(p.text);
    return { text: p.kind === "entry" ? p.text.replace(/\s+instead\s*[.!]*$/i, "") : p.text, kind: p.kind!, ...(about ? { about: "it" as const } : {}), ...(p.kind === "entry" && from?.kind === "bin" && /\binstead\b/i.test(p.text) && NUM.test(from.text) ? { inPlaceOf: Number(/\d+/.exec(NUM.exec(from.text)?.[0] ?? "")?.[0] ?? 0) } : {}) };
  });
  return [...done.filter((p) => p.kind !== "question"), ...done.filter((p) => p.kind === "question")];
}

/** "Is that too much?", "how is #0040 compared to my usual?": this amount against their own. */
export const asksIfMuch = (text: string): boolean =>
  /\b(?:too\s+much|too\s+(?:high|big|expensive|pricey)|expensive|a\s+lot|normal|usual(?:ly)?|reasonable|sulit|mahal|okay|ok|worth(?:\s+it)?)\b/i.test(text) && (/\?|^\s*(?:is|was|are|how|ok|okay|does|do)\b/i.test(text));
