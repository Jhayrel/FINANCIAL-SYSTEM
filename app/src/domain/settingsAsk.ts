/**
 * A category, a bill, a kind of income or an account itself, changed by what
 * is said of it: its name, its place on a list, whether it is on one at all.
 *
 * ── Why ────────────────────────────────────────────────────────────────────
 *
 * The owner, 22 December 2026: "Edit the food in settings lets changes the
 * name" was answered with five food entries to edit. "Edit" and "food" were
 * both there, and neither says what is being edited. What tells them apart
 * is the thing: a name, a category or Settings is the list's, and a number,
 * an amount, a day or "entry" is the ledger's. So this reads the thing and
 * the act apart, and takes a message only when the two agree.
 *
 * Nothing is changed from here. The chat opens Settings on that very row with
 * the change filled in, and the dialog there says what it does and asks.
 */
import { isPersonLine } from "./connected";
import type { Debt } from "./debt";
import { kindsNamed } from "./readEntry";

export type SettingsAct = "rename" | "remove" | "show";

export interface SettingsAsk {
  readonly act: SettingsAct;
  /** The kind or account as it is spelled on the list, or "" when none was named. */
  readonly name: string;
  readonly what: "kind" | "account";
  /** The new name, when it was said. */
  readonly to: string;
  /** A name they gave that is on no list. */
  readonly unknown?: string;
}

interface Lists {
  readonly kinds: readonly string[];
  readonly accounts: readonly string[];
  /** An entry or a card is what was just talked about, so "category" may be that entry's. */
  readonly entryOpen?: boolean;
}

const LEAD = String.raw`^(?:(?:ok(?:ay)?|so|and|also|hey|hi|then|now|please|pls|kindly|can|could|would|will|you|we|i|i'd|like|want|wanna|need|to|let'?s|help|me|just|actually|pwede|paki)\b[\s,]*)*`;
const CAT = String.raw`(?:cat[aeg]g?[a-z]*r(?:y|ies|ys)|categ|kinds?|(?:spending\s+)?types?|tags?|labels?)`;
const ACCT = String.raw`(?:accounts?|wallets?)`;
const EDIT = /\b(?:edit|chang(?:e|es|ing)|chnage|fix|updat(?:e|ing)|modify|adjust|correct|redo|replace|palitan|baguhin|ayusin)\b/i;
const NAMING = /\b(?:re-?nam(?:e|ed|ing)|nam(?:e|es|ed)|call(?:ed)?|spell(?:ing|ed)|mis-?spell(?:ed|ing)?|typo|pangalan|tawagin)\b/i;
const OFF = /\b(?:remov(?:e|ing)|delet(?:e|ing)|get\s+rid\s+of|take\s+(?:it\s+|out\s+|off\s+)?|drop|erase|tanggalin|alisin|(?:do\s*n'?t|do\s+not|no\s+longer|never)\s+(?:need|use|want))\b/i;
/** The ledger's own things. Any of these and it is an entry, a plan or a figure being changed, not a list. */
const LEDGER = /#\s*\d|\b(?:entry|entries|records?|transactions?|descriptions?|notes?|amounts?|receipts?|rows?|yesterday|today|kahapon|kanina|last\s+(?:one|night|week|month)|this\s+(?:one|week|month)|budgets?|limits?|allocations?|plans?|goals?|charts?|graphs?|statements?|fees?)\b|₱|\b(?:php|pesos?)\b|\d{2,}/i;
const ASKS = /^\s*(?:how\s+(?:much|many|often|come)|what|why|when|which|where|who|did|does|do\s+i|is|are|was|were|has|have|magkano|bakit|kailan|ano)\b/i;
const VAGUE = /^(?:something(?:\s+else)?|another(?:\s+(?:name|one))?|a?\s*(?:new|different|better|other)(?:\s+(?:name|one|word))?|it|that|this|else|one)$/i;

const esc = (n: string): string => n.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The new name as they would write it on the list. */
export function tidyNewName(raw: string): string {
  const name = raw
    .trim()
    .replace(/[.!?,\s]+$/, "")
    // "Meals please, it's misspelled", "Meals because it is wrong": why is not part of the name.
    .replace(/(?:[\s,]+(?:please|pls))?\s*[,;]\s*(?:it'?s|it\s+is|its|that|the|i|so|kasi|para)\b.*$/i, "")
    .replace(/\s+(?:because|since|coz|cause|kasi)\b.*$/i, "")
    .replace(/(?:[\s,]+(?:instead|please|pls|po|now|na\s+lang|nalang|in\s+(?:the\s+)?settings?|for\s+me|ok(?:ay)?|thanks|thank\s+you))+$/i, "")
    .replace(/^(?:just\s+|be\s+|be\s+called\s+|["'\u201c\u2018])+/i, "")
    .replace(/["'\u201d\u2019]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!name || name.length > 60 || name.split(" ").length > 6 || VAGUE.test(name)) return "";
  return name === name.toLowerCase() ? name.charAt(0).toUpperCase() + name.slice(1) : name;
}

export function readSettingsAsk(said: string, { kinds, accounts, entryOpen = false }: Lists): SettingsAsk | null {
  const t = said.trim().replace(/\s+/g, " ");
  if (!t || /\n/.test(said.trim()) || t.split(" ").length > 24) return null;
  if (ASKS.test(t)) return null;
  const how = /^\s*how\s+(?:do|can|to|would)\b/i.test(t);

  // Accounts first where the message says account or wallet; kinds otherwise.
  const whole = (names: readonly string[]): string[] =>
    [...names].filter((n) => n.trim() && new RegExp(String.raw`(?<![\w])${esc(n)}(?![\w])`, "i").test(t)).sort((a, b) => t.toLowerCase().indexOf(a.trim().toLowerCase()) - t.toLowerCase().indexOf(b.trim().toLowerCase()) || b.length - a.length);
  const saysAccount = new RegExp(String.raw`\b${ACCT}\b`, "i").test(t);
  const kindHits = kindsNamed(t, kinds).map((k) => k.name);
  const acctHits = whole(accounts);
  const first = (n: string): number => { const at = t.toLowerCase().indexOf(n.trim().toLowerCase()); return at < 0 ? 999 : at; };
  let what: "kind" | "account" = saysAccount && acctHits.length > 0 ? "account" : kindHits.length === 0 && acctHits.length > 0 ? "account" : "kind";
  if (!saysAccount && kindHits[0] && acctHits[0] && first(acctHits[0]) < first(kindHits[0])) what = "account";
  const name = (what === "account" ? acctHits[0] : kindHits[0]) ?? "";

  const inSettings = /\b(?:in|on|from|sa|under|at)\s+(?:my\s+|the\s+)?settings?\b|\bsettings?\s*(?:,|:|>)/i.test(t);
  const noun = what === "account" || (name === "" && saysAccount) ? ACCT : CAT;
  // "The food category", "category food", "category called food": the list's own thing, side by side.
  const beside = name !== "" && new RegExp(String.raw`(?:\b${esc(name)}\s+(?:${noun})\b)|(?:\b(?:${noun})\s*(?:called\s+|named\s+|name\s+|of\s+|na\s+|,\s*|:\s*)?["'\u201c]?${esc(name)}(?!\w))`, "i").test(t);
  const saysCat = new RegExp(String.raw`\b(?:${noun})\b`, "i").test(t);
  const naming = NAMING.test(t);
  const ledger = LEDGER.test(name ? t.replace(new RegExp(esc(name), "ig"), " ") : t);

  /* The new name. Each shape says where the old one ends and the new one begins. */
  const newName = (): string => {
    const n = esc(name);
    const tail = String.raw`["'\u201c]?(.+)$`;
    const shapes = [
      String.raw`\bfrom\s+(?:the\s+)?${n}\s+(?:to|into)\s+${tail}`,
      String.raw`\bcall(?:ed)?\s+(?:the\s+|my\s+)?${n}(?:\s+(?:${noun}))?\s+(?:as\s+)?(?!to\b|in\b|instead\b)${tail}`,
      String.raw`${n}.*?\b(?:should|must|shall|to|be)\s+(?:be\s+)?(?:re)?(?:called|named)\s+(?:as\s+|to\s+)?${tail}`,
      String.raw`\b(?:call|name|rename)\s+it\s+(?:to\s+|as\s+)?${tail}`,
      String.raw`${n}.*?\b(?:to|into|as|with|=>|->)\s+(?:be\s+)?${tail}`,
      String.raw`${n}.*?\b(?:make|should\s+be|must\s+be)\s+(?:it\s+)?${tail}`,
    ];
    for (const s of shapes) {
      const m = new RegExp(s, "i").exec(t);
      const got = m?.[1] ? tidyNewName(m[1].replace(/^(?:be\s+(?:called|named)\s+)/i, "")) : "";
      // The same letters spelled another way ("Food to FOOD") are a new spelling, not the name repeated.
      if (got && got !== name.trim() && (got.toLowerCase() !== name.trim().toLowerCase() || /[A-Z]/.test(m?.[1] ?? ""))) return got;
    }
    return "";
  };
  const directs = EDIT.test(t) || /\bre-?nam(?:e|ing)\b|\blet'?s\b|\bshould\b|\bmake\b|\bwant\b|\bcall\s+(?:it|the|my)?\s*/i.test(t) || how;

  if (name) {
    const named = naming || (EDIT.test(t) && beside);
    const to = named ? newName() : "";
    // "Rename the description of the food entry", "change the food entry's name": the ledger's.
    if (ledger && !(beside && /\bre-?nam(?:e|ing)\b/i.test(t))) return null;
    if (naming && directs) {
      // "Call Ana about food" and "I called for food": calling someone, not naming something.
      if (/\bcall(?:ed)?\b/i.test(t) && !/\bnam(?:e|es|ed|ing)\b|\brename/i.test(t) && !to) return null;
      if (/\bcall\b/i.test(t) && !/\bname|\brename|\bcalled\b/i.test(t) && !new RegExp(String.raw`\bcall\s+(?:it|(?:the\s+|my\s+)?${esc(name)})\b`, "i").test(t)) return null;
      return { act: "rename", name, what, to };
    }
    if (OFF.test(t) && (beside || inSettings) && !new RegExp(String.raw`\b(?:from|under|in)\s+(?:the\s+|my\s+)?${esc(name)}\b`, "i").test(t)) return { act: "remove", name, what, to: "" };
    // "Change the food category to Meals": a name that is on no list yet. One that is on a list may be the open entry's new category.
    if (EDIT.test(t) && beside && to) {
      const known = kinds.some((k) => k.trim().toLowerCase() === to.toLowerCase());
      return known && entryOpen ? null : { act: "rename", name, what, to };
    }
    // "Edit the food category", "edit food in settings". "Change the category to food" is an entry's.
    if ((EDIT.test(t) || (inSettings && /\b(?:open|show|go|find|see|view)\b/i.test(t))) && (beside || inSettings) && !new RegExp(String.raw`\b(?:to|into|as)\s+(?:the\s+|my\s+)?${esc(name)}\b`, "i").test(t)) return { act: "show", name, what, to: "" };
    return null;
  }

  if (ledger) return null;
  // No name on a list. "Rename a category", or one that is not theirs.
  const act: SettingsAct | null = /\bre-?nam(?:e|ing)\b/i.test(t) || (EDIT.test(t) && naming) ? "rename" : OFF.test(t) ? "remove" : EDIT.test(t) ? "show" : null;
  if (!act || !(saysCat || saysAccount)) return null;
  const filler = new RegExp(String.raw`^(?:(?:an?|the|my|some|one|any|all|of|name|names|spending|edit|change|rename|remove|delete|fix|update|list|in|on|settings?|please|pls|to|called|its?|this|that)\b\s*)*$`, "i");
  // Each place a name can stand, and the first that is one: "the snacks category name" was asked "Which category?" with Snacks said.
  const places = [
    new RegExp(String.raw`${LEAD}(?:\w+\s+){0,3}?(?:the\s+(?:name\s+of\s+(?:the\s+)?)?|my\s+|a\s+)?["'\u201c]?([\w&' -]{2,30}?)["'\u201d]?\s+(?:${noun})\b(?!\s+(?:called|named))`, "i"),
    new RegExp(String.raw`\b(?:${noun})\s+(?:called|named|name)?\s*["'\u201c]?([\w&' -]{2,30}?)["'\u201d]?(?:\s+(?:to|into|as|from|in)\b.*)?\s*[.!?]*$`, "i"),
  ].map((re) => re.exec(t)?.[1]?.trim() ?? "");
  // What it becomes ("its category to a new one", "to snacks") is not the one meant.
  const given = places.find((w) => w && !filler.test(w) && !/^(?:to|into|as|from|in|on)\b/i.test(w)) ?? "";
  const unknown = given.replace(/^(?:(?:edit|change|rename|remove|delete|fix|update|the|my|a|name|of)\s+)+/i, "").trim();
  // "Change the category" with an entry open is that entry's category.
  if (!unknown && entryOpen && act !== "rename") return null;
  return { act, name: "", what: saysAccount && !new RegExp(String.raw`\b${CAT}\b`, "i").test(t) ? "account" : "kind", to: "", ...(unknown ? { unknown } : {}) };
}

/** The reply to "What should Food be called?" or "Which one?". */
export function readSettingsReply(said: string, open: { readonly name: string; readonly what: "kind" | "account" }, lists: Lists): SettingsAsk | "drop" | null {
  const t = said.trim();
  if (/^(?:(?:no|nah|nope|never\s*mind|nvm|cancel|stop|forget\s+it|leave\s+it|wag\s+na|hayaan\s+mo\s+na)\b[\s,.!]*)+(?:thanks|thank\s+you|it|that)?[\s.!]*$/i.test(t)) return "drop";
  const names = open.what === "account" ? lists.accounts : lists.kinds;
  if (!open.name) {
    const [from, to] = t.split(/\s+(?:to|into|->|=>)\s+/i);
    const bare = (from ?? "").replace(/^(?:the|my)\s+/i, "").replace(new RegExp(String.raw`\s+(?:${CAT}|${ACCT})$`, "i"), "").trim().toLowerCase().replace(/[.!]+$/, "");
    const name = names.find((n) => n.trim().toLowerCase() === bare);
    return name ? { act: "rename", name, what: open.what, to: to ? tidyNewName(to) : "" } : null;
  }
  if (/\?\s*$/.test(t) || ASKS.test(t) || LEDGER.test(t) || /\n/.test(t)) return null;
  const cut = t.replace(/^(?:(?:to|make\s+it|call\s+it|name\s+it|rename\s+(?:it\s+)?to|change\s+(?:it\s+)?to|it\s+should\s+be|should\s+be|i\s+want(?:\s+it)?(?:\s+to\s+be)?|let'?s\s+(?:call\s+it|use|go\s+with)|maybe|just|use|yes|ok(?:ay)?)\b[\s,:]*)+/i, "");
  const to = tidyNewName(cut);
  if (!to || to.split(" ").length > 4) return null;
  // A sentence of its own is another request, not a name.
  if (/^(?:add|show|delete|remove|edit|change|open|go|list|chart|paid|bought|spent|i|we|you|can|could|please|undo|help|thanks?|hello|hi)\b/i.test(to)) return null;
  return { act: "rename", name: open.name, what: open.what, to };
}

// ── A debt line or a person ────────────────────────────────────────────────

export interface LineAsk {
  /** `account`: "move my Pay Later to Wallet B", the account a line uses. */
  readonly act: "rename" | "archive" | "reopen" | "remove" | "account";
  readonly debt: Debt;
  /** The new name, when it was said. */
  readonly to: string;
}

// The bank a line is from is never the line: "rename Acme" is an account of that name, or nothing.
const LINE_ACTS: readonly (readonly [LineAsk["act"], string])[] = [
  ["reopen", String.raw`re-?open|un-?archive|bring\s+back|restore|(?:undo|reverse|cancel)\s+(?:the\s+)?archiv(?:e|ing)\s+(?:of|on|for)`],
  ["archive", String.raw`archiv(?:e|ing)|clos(?:e|ing)|deactivat(?:e|ing)|put\s+away|hide`],
  ["remove", String.raw`remov(?:e|ing)|delet(?:e|ing)|get\s+rid\s+of`],
  ["rename", String.raw`re-?nam(?:e|ing)|(?:chang(?:e|ing)|edit|fix|correct)\s+(?:the\s+)?name\s+of`],
];

/**
 * "Archive my Pay Later", "rename Dan to Ben Cruz", "change Dan's name": the
 * line itself, on Credit and loans, never an entry on it (30 December 2026).
 * The name has to stand right after the word that acts on it, so "delete
 * Dan's 500" and "close the gap with Dan" are not this.
 */
export function readLineAsk(said: string, credits: readonly Debt[], entryOpen = false, accounts: readonly string[] = []): LineAsk | null {
  const t = said.trim().replace(/\s+/g, " ");
  if (!t || /\n/.test(said.trim()) || /\d/.test(t) || ASKS.test(t) || t.split(" ").length > 18) return null;
  const called = [...credits]
    .flatMap((debt) => [debt.name, isPersonLine(debt) ? debt.counterparty : ""].filter((n) => n.trim().length > 1).map((n) => ({ debt, n: esc(n) })))
    .sort((a, b) => b.n.length - a.n.length);
  const lead = String.raw`(?:(?:my|the|our)\s+)?(?:(?:debt|loan|line|credit\s+line|person)\s+)?["'\u201c]?`;
  const end = String.raw`["'\u201d]?(?=$|[\s.,!?])(?!\s+(?:${"entry|entries|payment|payments|record|records|transaction|transactions|budget|limit|plan|bill|chart|card"})\b)`;
  const find = (act: LineAsk["act"], shape: (n: string) => string): Debt | null => {
    const hits = called.filter(({ n }) => new RegExp(shape(n), "i").test(t)).map((h) => h.debt);
    // An open line before an archived one of the same person, the other way round to open one again.
    return hits.find((d) => d.archived === (act === "reopen")) ?? hits[0] ?? null;
  };
  const to = (): string => {
    const m = /\b(?:to|into|as)\s+["'\u201c]?(.+)$/i.exec(t);
    return m?.[1] ? tidyNewName(m[1]) : "";
  };
  for (const [act, verb] of LINE_ACTS) {
    if (act === "remove" && entryOpen) continue;
    const debt = find(act, (n) => String.raw`\b(?:${verb})\s+${lead}${n}${end}`);
    // "Restore Dan" of an open line is about entries in the bin.
    if (debt && act === "reopen" && /\brestore\b/i.test(t) && !debt.archived) return null;
    if (debt) return { act, debt, to: act === "rename" ? to() : "" };
  }
  // A lender's line and one of the accounts, and nothing else: which account it uses.
  const places = accounts.filter((a) => a.trim()).sort((a, b) => b.length - a.length).map(esc).join("|");
  const moved = places && !entryOpen ? find("account", (n) => String.raw`^${LEAD.slice(1)}(?:mov(?:e|ing)|switch|chang(?:e|ing)|link|connect|put)\s+${lead}${n}["'\u201d]?\s+(?:to|into|under|with)\s+(?:my\s+)?(?:${places})(?:\s+(?:account|wallet))?[\s.!]*$`) : null;
  if (moved && moved.counterpartyType === "institution") {
    const place = accounts.filter((a) => new RegExp(String.raw`\b(?:to|into|under|with)\s+(?:my\s+)?${esc(a)}(?:\s+(?:account|wallet))?[\s.!]*$`, "i").test(t)).sort((a, b) => b.length - a.length)[0];
    if (place) return { act: "account", debt: moved, to: place };
  }
  const own = find("rename", (n) => String.raw`\b(?:chang(?:e|ing)|edit|fix|correct)\s+${lead}${n}(?:'s|\u2019s|s)?\s+name\b`);
  return own ? { act: "rename", debt: own, to: to() } : null;
}
