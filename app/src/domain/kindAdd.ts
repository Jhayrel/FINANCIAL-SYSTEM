/**
 * A category asked for in the chat: "add a category called Pets", "add
 * Disney to my subscriptions", "new income category Freelance".
 *
 * Settings stayed the owner's alone until 22 December 2026, when they allowed
 * this one part of it: a new category, from the chat, "with approval". So this
 * reads the request and prepares a card. Nothing is added until its button is
 * pressed, and App runs the same check Settings does (`checkAdd`) again then.
 * One is renamed the same way since 24 December 2026 (`kindRenameCard.ts`).
 * Moving and removing one stay on Settings.
 */

import { checkAdd, KIND_LIST_WORD, LIST_TITLE, namesOn, type KindList } from "./kindRename";
import type { Transaction } from "./types";

export interface AddKindAsk {
  /** Blank when they asked for one and gave no name. */
  readonly name: string;
  readonly list: KindList;
  /** They said which list; otherwise a category is taken as a kind of spending, and the card says so. */
  readonly listSaid: boolean;
  /** An entry said in the same breath, to be sent once the category is there. */
  readonly then: string;
}

export interface AddKindCard {
  readonly rows: readonly { readonly label: string; readonly value: string }[];
  readonly words: string;
  readonly action: string;
  readonly add: { readonly list: KindList; readonly name: string };
}

const ASK = String.raw`(?:(?:please|pls|can\s+you|could\s+you|hey|ok(?:ay)?|then|also|and)[\s,]+)*(?:i\s+(?:want|need|would\s+like|'?d\s+like)\s+(?:you\s+)?(?:to\s+)?)?`;
const MAKE = String.raw`(?:add|create|make|set\s+up|gawa(?:\s+ka)?(?:\s+ng)?|gumawa(?:\s+ka)?(?:\s+ng)?|magdagdag(?:\s+ka)?(?:\s+ng)?|dagdagan(?:\s+mo)?(?:\s+ng)?)`;
const SORT = String.raw`(?:(spending|expense|income|revenue)\s+)?(category|categories|type|kind)(?:\s+of\s+(spending|expenses?|income|revenue))?`;
const CALLED = String.raw`(?:\s+(?:called|named|name|for|na|para\s+sa)\s+|\s*:\s*|\s+(?=["'\u201c]))`;
const PLAIN = String.raw`\s+`;
/** A list named at the end: "to my bills", "as a subscription", "as an income category". */
const LIST_AT_END = String.raw`(?:to|in|into|on|under|as|sa)\s+(?:(?:my|the|a|an|new|list\s+of|mga)\s+)*(bills?|subscriptions?|subs|(?:(?:spending|expense|income|revenue)\s+)?(?:categor(?:y|ies)|types?|kinds?)(?:\s+of\s+(?:spending|expenses?|income|revenue))?)(?:\s+list)?`;

/** Words for something else that is added in this app: never a category's name. */
const NOT_A_NAME = /\b(?:plans?|entry|entries|budgets?|limits?|allocations?|payments?|transactions?|amount|fees?|interest|charges?|cards?|goals?|accounts?|wallets?|reminders?|charts?|income\s+of|expense\s+of)\b/i;
const POINTS_BACK = /^(?:it|this|that|these|those|them|one|another|a\s+new\s+one|something|more|new|some|to|the|a|an|my|ito|iyan|iyon)$/i;

const listOf = (said: string): KindList =>
  /\bsub/i.test(said) ? "subscriptions" : /\bbill/i.test(said) ? "bills" : /\b(?:income|revenue)\b/i.test(said) ? "revenueCategories" : "spendingTypes";

/** One entry by its number, with its category named or not: "#0045", "#0045's category", "the category of #0045". */
const ONE_NUMBER = String.raw`(?:the\s+category\s+(?:of|for|on)\s+)?#\s*\d{1,6}(?:['\u2019]?s)?(?:\s+category)?`;

/** The name as a list keeps one: no quotes, no closing words, a capital first. */
function tidyName(raw: string): string {
  const name = raw
    .trim()
    .replace(/[.!?]+$/, "")
    .replace(/(?:[\s,]+(?:please|pls|po|now|too|also|thanks|thank\s+you))+$/i, "")
    .replace(/^["'\u201c\u2018]+|["'\u201d\u2019]+$/g, "")
    .replace(/^(?:my|the|a|an)\s+/i, "")
    .replace(/\s+/g, " ")
    .trim();
  return name && name === name.toLowerCase() ? name.charAt(0).toUpperCase() + name.slice(1) : name;
}

function good(name: string): boolean {
  if (!name || name.length > 40 || name.split(" ").length > 4) return false;
  // A figure in it is an entry: "add rent 5000 to my bills".
  return !/\d{2,}|₱/.test(name) && !NOT_A_NAME.test(name) && !POINTS_BACK.test(name);
}

export function readAddKindAsk(message: string): AddKindAsk | null {
  let text = message.trim().replace(/\s+/g, " ");
  if (!text || text.length > 160) return null;
  /*
   * "Add a category called Pets and log 500 dog food cash": the entry waits.
   * Cut only where a command or a figure follows, so "Arts and crafts" is a name.
   */
  let then = "";
  const cut = /[\s,]+(?:and\s+then|and|then|tapos|,)\s+((?:i\s+)?(?:log|add|record|enter|put|spent|bought|paid|file)\b.*\d.*)$/i.exec(text);
  if (cut?.index) {
    then = (cut[1] ?? "").trim();
    text = text.slice(0, cut.index).replace(/,$/, "");
  }

  // "Move #0046 to a new category called Snacks": the category first, then the entry filed under it.
  const into = new RegExp(String.raw`^${ASK}(?:move|change|put|file|set|switch)\s+((?:(?:entry|entries|and|,)\s*|#\s*\d{1,6}\s*)+?)\s*(?:to|into|under|in|as)\s+(?:a\s+|an\s+)?(?:new|another)\s+(category|kind|type|bill|subscription)(?:\s+(?:called|named|na)\s+|\s*:\s*|\s+)(.+)$`, "i").exec(text);
  if (into && /#/.test(into[1] ?? "")) {
    const name = tidyName(into[3] ?? "");
    if (good(name)) return { name, list: listOf(into[2] ?? ""), listSaid: /bill|sub/i.test(into[2] ?? ""), then: `change ${(into[1] ?? "").trim()} to ${name}` };
  }

  // "Move my last food entry to a new category called Pets", "change it to a new category called Pets".
  const onto1 = new RegExp(String.raw`^${ASK}((?:change|move|put|file|set|switch)\s+(?:.*\b(?:entry|entries|last|latest|it|its|that|this|them|those|their)\b.*?|${ONE_NUMBER}|\S+))\s+(?:to|into|under|in|as)\s+(?:a\s+|an\s+)?(?:brand\s+)?new\s+${SORT}\s+(?:called|named|na)\s+(.+)$`, "i").exec(text);
  if (onto1) {
    const name = tidyName(onto1[5] ?? "");
    const said = onto1[2] ?? onto1[4] ?? "";
    if (good(name)) return { name, list: listOf(said), listSaid: said !== "", then: `${(onto1[1] ?? "").trim()} to ${name}` };
  }

  // Asked for with no name yet, or how it is done.
  if (new RegExp(String.raw`^${ASK}(?:how\s+(?:do|can|to)\s+(?:i\s+)?)?${MAKE}\s+(?:a\s+|an\s+|another\s+|new\s+|my\s+|own\s+)*${SORT}(?:\s+(?:here|from\s+here|please|pls|for\s+me))*\s*[.?!]*$`, "i").test(text)) {
    return { name: "", list: listOf(text), listSaid: /\b(?:income|revenue|spending|expense)/i.test(text), then };
  }

  // "add a category called Pets", "new spending type: Pets", "category na Pets".
  const called = new RegExp(String.raw`^${ASK}(?:${MAKE}\s+)?(?:a\s+|an\s+|another\s+)?(new\s+)?${SORT}(${CALLED}|${PLAIN})(.+)$`, "i").exec(text);
  if (called) {
    const made = new RegExp(String.raw`^${ASK}(?:${MAKE}|(?:a\s+)?new)\b`, "i").test(text);
    const name = tidyName(called[6] ?? "");
    // Without "called", only a bare name: "add category pets", never "add category for the last entry".
    const bare = !/\S/.test((called[5] ?? "").replace(/["'\u201c]/g, ""));
    const said = called[2] ?? called[4] ?? "";
    const plural = /^categories$/i.test(called[3] ?? "");
    if (made && !plural && good(name) && !(bare && /\b(?:to|of|on|in|from|is|are|was|with|and)\b/i.test(name)) && !/^(?:last|this|that|latest)\b/i.test(name)) {
      return { name, list: listOf(said), listSaid: said !== "", then };
    }
  }

  // "add a bill called Rent", "new subscription: Disney". "Add a bill for water" may be a payment, so it is not read.
  const monthly = new RegExp(String.raw`^${ASK}(?:${MAKE}\s+)?(?:a\s+|an\s+|another\s+)?(?:new\s+)?(bill|subscription)(?:\s+(?:called|named|na)\s+|\s*:\s*)(.+)$`, "i").exec(text);
  if (monthly) {
    const name = tidyName(monthly[2] ?? "");
    if (good(name)) return { name, list: listOf(monthly[1] ?? ""), listSaid: true, then };
  }

  // "add Disney to my subscriptions", "add Pets as a category".
  const onto = new RegExp(String.raw`^${ASK}(?:add|put|create|make|idagdag(?:\s+mo)?(?:\s+ang)?|ilagay(?:\s+mo)?(?:\s+ang)?)\s+(.+?)\s+${LIST_AT_END}\s*(?:please|pls|po)?\s*[.!?]*$`, "i").exec(text);
  if (onto) {
    const name = tidyName(onto[1] ?? "");
    const said = onto[2] ?? "";
    if (good(name)) return { name, list: listOf(said), listSaid: /\b(?:bill|sub|income|revenue|spending|expense)/i.test(said), then };
  }
  return null;
}

/**
 * "Change my last food entry category to a new one", "move it to a new
 * category": what to do once there is a name, with the name still to ask for.
 * The words said ahead of it are kept, and the name is put after them
 * (23 December 2026 sweep: it became an entry of one peso).
 */
export function readNamelessKind(message: string): string | null {
  const text = message.trim().replace(/\s+/g, " ");
  if (!text || text.length > 160 || !/\b(?:categor(?:y|ies)|kind|type|entr(?:y|ies)|purchases?)\b|#\s*\d/i.test(text)) return null;
  const m = new RegExp(String.raw`^${ASK}((?:change|move|put|file|set|switch|edit|update|transfer)\s+\S.*?)\s+(?:to|into|under|in|as|with)\s+(?:a\s+|an\s+|some\s+)?(?:brand\s+)?new\s+(?:one|(?:spending\s+|income\s+)?(?:category|kind|type)|name)(?:\s+(?:please|pls|po|instead))*\s*[.?!]*$`, "i").exec(text);
  const what = m?.[1]?.trim() ?? "";
  // "Change the food category to a new name" is the category's own name, which is changed on Settings, and a new wallet is a wallet.
  return what && !/\bnew\s+name\b|\b(?:wallet|account|date|amount|description|note|fee|budget|limit|plan)\b/i.test(text) ? what : null;
}

/** Words that say another thing changes: a day, a status, a kind of money. */
const NOT_A_KIND =
  /^(?:paid|unpaid|pending|done|cancelled|today|yesterday|tomorrow|spending|expenses?|income|revenue|transfers?|withdraw(?:al|n)?|cash\s*-?\s*out|(?:a\s+)?transfer\b.*|debts?|bills?|subscriptions?|borrowed|lent|cash|card|the\s+bin|bin|trash|planner|on\s+behalf|(?:mon|tues|wednes|thurs|fri|satur|sun)day|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+\d.*)?|same.*|next.*|last.*)$/i;

/**
 * "Change all food entries in August to Camping", "move #0045 to Pets", with no
 * such category: which entries, and the name. It was read as an entry of its
 * own and asked "How much was it?" (23 December 2026 sweep). `known` is every
 * name the change could mean instead.
 */
export function readMoveToUnknown(message: string, known: readonly string[]): { readonly what: string; readonly name: string } | null {
  const text = message.trim().replace(/\s+/g, " ");
  if (!text || text.length > 160 || /[?\n]/.test(text)) return null;
  const m = new RegExp(
    String.raw`^${ASK}((?:change|move|put|file|switch|convert|re-?categori[sz]e)\s+(?:(?:all|both|every|the|my|these|those|last|latest)\b.*\b(?:entry|entries|transactions?|purchases?|ones?|last|latest)\b.*?|#\s*\d{1,6}(?:\s*(?:,|and)\s*#?\s*\d{1,6})+|${ONE_NUMBER}))\s+(?:to|into|under|as)\s+(?:(?:the|my|a|an)\s+)?(?:category\s+)?(["'\u201c]?[a-z][\w &'\u2019-]{1,30}?["'\u201d]?)(?:\s+category)?(?:\s+(?:please|pls|po|instead|now))*\s*[.!]*$`,
    "i",
  ).exec(text);
  const name = tidyName(m?.[2] ?? "");
  if (!m || !good(name) || name.split(" ").length > 3 || NOT_A_KIND.test(name) || /\b(?:amount|date|fee|description|note|wallet|account|status|name)\b/i.test(m[1] ?? "")) return null;
  const lower = name.toLowerCase();
  return known.some((k) => k.trim().toLowerCase() === lower || k.trim().toLowerCase().split(" ").includes(lower)) ? null : { what: (m[1] ?? "").trim(), name };
}

/** "Yes", "add it", "add Camping as a category" after being told Camping is not one: the name to add, or null. */
export function addsIt(message: string, name: string | undefined): string | null {
  if (!name) return null;
  const t = message.trim().replace(/[.!\s]+$/, "").toLowerCase();
  return /^(?:yes|yep|yeah|ok(?:ay)?|sure|oo|opo|sige)?[\s,]*(?:please|pls)?[\s,]*(?:add\s+(?:it|that|a\s+new\s+one)|make\s+it|create\s+it)?(?:\s+(?:please|pls|then))?$/.test(t) && t !== "" ? name : t === `add ${name.toLowerCase()} as a category` ? name : null;
}

/** The name given when asked for one: "Pets", "call it Pets", "Pets please". Null when it is anything else. */
export function kindNameIn(message: string): string | null {
  const said = message.trim().replace(/\s+/g, " ").replace(/^(?:ok(?:ay)?|yes|sure)[\s,]+/i, "").replace(/^(?:call\s+it|name\s+it|it'?s|make\s+it|let'?s\s+call\s+it)\s+/i, "");
  const name = tidyName(said);
  return name && !/[?]/.test(message) && name.split(" ").length <= 3 && good(name) && !new RegExp(String.raw`^(?:no|nope|never\s*mind|cancel|stop|undo|wait|why|how|what|when|show|open|add|delete|remove|log|record|thanks?)\b`, "i").test(name) ? name : null;
}

/** "Rename it to Animals", "no, call it Animals", "make it a bill" of a category card still waiting. */
export function amendKindAdd(message: string, open: { readonly list: KindList; readonly name: string }): AddKindAsk | null {
  const text = message.trim().replace(/\s+/g, " ");
  const START = String.raw`^(?:(?:no|wait|actually|sorry|oops|ok(?:ay)?|please|pls|can\s+you)\b[\s,]*)*`;
  const list = new RegExp(String.raw`${START}(?:make|put|add|move|set)\s+(?:it|that)\s+(?:(?:as|to|in|into|on|under)\s+)?(?:(?:my|the|a|an)\s+)?(bills?|subscriptions?|subs|(?:spending|expense|income|revenue)(?:\s+(?:category|type|kind))?)(?:\s+(?:instead|list))?\s*[.!]*$`, "i").exec(text);
  // "As a bill", "no, a subscription", "under bills": the card itself says to say it so.
  const bare = new RegExp(String.raw`${START}(?:(?:as|to|in|into|on|under|sa)\s+(?:(?:my|the|a|an)\s+)?|(?:it'?s|it\s+is|it\s+should\s+be)\s+(?:(?:my|the|a|an)\s+)?|(?:a|an)\s+)(bills?|subscriptions?|subs|(?:spending|expense|income|revenue)(?:\s+(?:category|type|kind))?)(?:\s+(?:instead|list|please|pls|po))*\s*[.!]*$`, "i").exec(text);
  const onto = list?.[1] ?? bare?.[1];
  if (onto) return { name: open.name, list: listOf(onto), listSaid: true, then: "" };
  const named = new RegExp(String.raw`${START}(?:(?:rename|change)\s+(?:it|that|the\s+name|its\s+name)\s+to|call\s+(?:it|that)|name\s+(?:it|that)|(?:it|the\s+name)\s+should\s+be(?:\s+(?:called|named))?)\s+(.+)$`, "i").exec(text);
  const name = named?.[1] ? tidyName(named[1].replace(/\s+instead\s*[.!]*$/i, "")) : "";
  return name && good(name) ? { name, list: open.list, listSaid: true, then: "" } : null;
}

/** What was asked for with a new category, once it exists: the entry named under it, unless it says a category itself. */
export const underNewKind = (then: string, name: string): string =>
  !then || new RegExp(String.raw`\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\b`, "i").test(then) ? then : `${then.replace(/[\s.!]+$/, "")} under ${name}`;

/** Near enough to be the same thing: "Foods" beside Food, "Self-care" beside Self Care. */
const plain = (n: string): string => n.toLowerCase().replace(/[^a-z0-9]+/g, "").replace(/(?:ies)$/, "y").replace(/s$/, "");

type Lists = Parameters<typeof checkAdd>[0];
type Others = Parameters<typeof checkAdd>[3];

/** The card for it, or why it cannot be added, in Settings' own words. */
export function addKindCard(ask: AddKindAsk, lists: Lists, others: Others, rows: readonly Transaction[]): AddKindCard | { readonly refused: string } {
  const check = checkAdd(lists, ask.list, ask.name, others, rows);
  // "This list" is the one on screen in Settings; here it is named.
  if (!check.ok) return { refused: check.reason.replace(/ is on this list already\.$/, ` is one of your ${KIND_LIST_WORD[ask.list]} already.`) };
  const all: readonly KindList[] = ["spendingTypes", "bills", "subscriptions", "revenueCategories"];
  const near = all.flatMap((l) => namesOn(lists, l)).find((n) => plain(n) === plain(check.name));
  const words = [
    near ? `You already have ${near}, which is close to it: two names for one thing split its total.` : "",
    ask.list === "bills" || ask.list === "subscriptions" ? "It is expected every month once a payment is recorded under it." : "",
    ask.listSaid ? "" : `Taken as a kind of spending. For another list, say "add ${check.name} as a bill", "as a subscription" or "as an income category".`,
    "No entry and no balance changes.",
  ].filter(Boolean);
  return {
    rows: [
      { label: "Name", value: check.name },
      { label: "Goes on", value: LIST_TITLE[ask.list] },
      ...(check.entries > 0 ? [{ label: "Already carry this name", value: `${check.entries} ${check.entries === 1 ? "entry" : "entries"}, which will count under it` }] : []),
    ],
    words: words.join(" "),
    action: `Add ${check.name}`,
    add: { list: ask.list, name: check.name },
  };
}

/** Said once it is there. */
export const kindAddedWords = (name: string, list: KindList, then = ""): string =>
  `**${name}** is one of your ${KIND_LIST_WORD[list]} now, on every screen.${then ? ` Next, what you asked for with it: "${then}".` : " Name it in an entry and it is filed there."}`;
