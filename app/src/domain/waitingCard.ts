/**
 * A short reply to the card just shown: "not now", "no", "make it 2500",
 * "skip it", "and transport 1500".
 *
 * 23 December 2026 sweep, forty-two of them typed under every kind of card.
 * "Never mind" under an open budget card answered "Nothing is open, so
 * nothing changed". "Make it 2500" under a food limit made the whole month's
 * budget PHP 2,500.00. "Remove it" under a plan not yet saved asked which
 * entry to delete, and a plain "no" went to the model. Only the entry card
 * had readers of its own. A card on screen is what a short reply is about,
 * whichever card it is.
 *
 * What it says to do is read here and nothing else is: a reply that names
 * something of its own, or that asks anything, is left to the readers after
 * it. Nothing is ever saved by a reply (`press`): that stays the owner's
 * button.
 */
import { readMoney } from "./proposal";
import { takeFee } from "./cardFix";
import { dayFromWords, monthDayIn, withoutDate } from "./dayWords";
import { addDays, formatMedium } from "./dates";
import type { Debt } from "./debt";
import { debtWalletDirection, type Draft } from "./entry";
import { formatMoney, parseAmount, type Centavos } from "./money";
import type { IsoDate } from "./types";

export type CardReply =
  /** Put it away: "not now", "never mind", "cancel it". */
  | { readonly kind: "leave" }
  /** The card's own button, said: "skip it" on a card that skips a plan. */
  | { readonly kind: "press" }
  /** Not right, and not yet how: a plain "no", "that's wrong". */
  | { readonly kind: "wrong" }
  /** Another figure for it: "make it 2500", "actually 1500", or by how much more or less. */
  | { readonly kind: "figure"; readonly value: Centavos; readonly by?: 1 | -1 | undefined }
  /** The same for another kind: "and transport 1500", "same for gas". */
  | { readonly kind: "also"; readonly name: string; readonly value: Centavos | null }
  /** Other months for it: "only for september", "just this month". */
  | { readonly kind: "months"; readonly text: string };

const SOFT = String.raw`(?:(?:ok(?:ay)?|oh|ah|well|hm+|actually|sorry|oops|wait|please|pls|on\s+second\s+thoughts?|sige|ay|teka|then|so)\b[\s,.!]*)*`;
const NO = String.raw`(?:no+|nah+|nope|hindi(?:\s+(?:na|lang|po))*|(?:hu)?wag(?:\s+(?:na|lang|po))*|ayaw(?:\s+ko)?)`;
/** The card, pointed at: "it", "that one", "the plan". */
const IT = String.raw`(?:\s+(?:it|this|that|them|those|(?:this|that|the)\s+(?:one|card|plan|entry|change|budget|allocation|limit|category|file|draft|proposal)))`;
const DROP = "cancel|drop|discard|scrap|skip|remove|delete|close|dismiss|forget(?:\\s+about)?|ignore|reject|stop|trash|clear|erase";
const LATER = String.raw`(?:no\s+thanks?(?:\s+you)?|(?:hindi|(?:hu)?wag)\s+(?:na\s+)?muna|(?:ayoko|ayaw\s+ko)(?:\s+na)?|not\s+(?:now|yet|today|anymore)|maybe\s+(?:later|next\s+time|another\s+time)|later(?:\s+na(?:\s+lang)?)?|(?:next\s+time|bukas)(?:\s+na(?:\s+lang)?)?|never\s*mind(?:\s+(?:it|that|then))?|nvm|i\s+(?:have\s+)?changed?\s+my\s+mind|no\s+need(?:\s+na)?|hindi\s+na\s+kailangan|i\s+don'?t\s+(?:want|need)${IT}?(?:\s+(?:anymore|na))?)`;
const DONT = String.raw`(?:do\s*n[o']?t|don'?t|wag(?:\s+mo)?(?:\s+na)?)(?:\s+(?:bother|do|add|apply|save|change|set|make|put|delete|remove|bin|skip|cancel|record|log)(?:${IT}|\s+anything)?)?`;
const LEAVE = String.raw`(?:${LATER}|${DONT}|(?:${DROP})${IT}?(?:\s+(?:for\s+now|now|then|na(?:\s+lang)?|muna|po))?|leave${IT}(?:\s+(?:as\s+(?:is|it\s+is)|alone|there|be))?)`;
const END = String.raw`\s*[.!?]*$`;
const MONEY = String.raw`(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*(k)?(?:\s*(?:pesos?|php))?`;
const TAIL = String.raw`(?:\s+(?:instead|na\s*lang|lang|only|pala|then|please|pls|po|total|na))*`;

const money = (figure: string, k: string | undefined): Centavos | null => {
  const read = parseAmount(figure);
  return read === null || read <= 0 ? null : k ? read * 1000 : read;
};
const escaped = (n: string): string => n.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");

/** An act that puts something away: a plain "no" is its answer, and "keep it" says the same. */
const TAKES_AWAY = /^(?:skip|remove|cancel|delete|stop|close|clear|move\s+to\s+(?:the\s+)?bin|bin|end)\b/i;

/**
 * @param act the words on the card's own button: "Skip it", "Add to the planner", "Apply".
 * @param names the owner's categories, for "and transport 1500".
 */
export function readCardReply(said: string, act: string, names: readonly string[] = []): CardReply | null {
  const t = said.trim().replace(/[’`]/g, "'").replace(/\s+/g, " ");
  // Asked of it, "what about 3000?" is a figure to try; any other question is a question.
  const asked = /\?\s*$/.test(t);
  if (!t || t.length > 70 || /\n|^\s*\/\//.test(said) || (asked && !/^\s*(?:and\s+|or\s+)?(?:what|how)\s+about\s+(?:₱|php\s*)?\d/i.test(t))) return null;
  const whole = (body: string): RegExpExecArray | null => new RegExp(`^${SOFT}(?:${body})${END}`, "i").exec(t);
  const takesAway = TAKES_AWAY.test(act);

  // "Skip it" on a card that skips, "delete it" on one that bins: yes, and the press is theirs.
  const verb = /^([a-z]+)/i.exec(act)?.[1]?.toLowerCase() ?? "";
  if (takesAway) {
    const same = /bin/i.test(act) ? "delete|remove|bin|trash|erase|move" : verb;
    if (whole(String.raw`(?:yes|yeah|yep|oo|sure)?[\s,]*(?:${same})${IT}?(?:\s+(?:to\s+(?:the\s+)?bin|now|na|please|pls|po))*`)) return { kind: "press" };
  }
  const keeps = String.raw`keep${IT}?(?:\s+(?:as\s+(?:is|it\s+is)|there|open))?`;
  if (takesAway && (whole(`(?:${NO}[\\s,.!]+)?${keeps}`) || whole(NO))) return { kind: "leave" };
  if (whole(`(?:${NO}[\\s,.!]+)?${LEAVE}`)) return { kind: "leave" };
  if (whole(NO) || whole(String.raw`(?:${NO}[\s,.!]+)?(?:(?:that'?s|it'?s|that\s+is|it\s+is|this\s+is)\s+)?(?:wrong|incorrect|mali(?:\s+(?:yan|ito|iyan|po))?|not\s+(?:right|it|that|correct|this|what\s+i\s+(?:meant|said|want(?:ed)?)))(?:\s+(?:one|entry|card|amount))?`)) return { kind: "wrong" };

  // "Raise it by 500", "200 more", "lower it by 100".
  const by =
    whole(String.raw`(?:${NO}[\s,.!]+)?(raise|increase|bump(?:\s+up)?|add|up|lower|reduce|decrease|cut|drop|less|minus|plus)(?:${IT})?\s+(?:by\s+)?${MONEY}(?:\s+(?:more|less))?(?:\s+(?:to|on|from)${IT})?${TAIL}`) ??
    whole(String.raw`()${MONEY}\s+(more|less)${TAIL}`);
  if (by?.[2]) {
    const word = (by[1] || by[4] || "").toLowerCase();
    const value = money(by[2], by[3]);
    // "Raise it to 3000" is the figure itself, read below.
    if (value !== null && !/\bto\s+(?:₱|php\s*)?\d/i.test(t)) return { kind: "figure", value, by: /^(?:lower|reduce|decrease|cut|drop|less|minus)/.test(word) ? -1 : 1 };
  }
  const to = whole(
    String.raw`(?:${NO}[\s,.!]+)?(?:(?:can\s+(?:you|we)\s+)?(?:make|set|change|put|turn|raise|lower|increase|reduce|let'?s\s+(?:make|say|do)|gawin(?:g|\s+mong)?)(?:${IT})?\s+(?:to\s+|at\s+|into\s+)?|(?:it\s+|that\s+)?should\s+be\s+|i\s+meant?\s+|(?:it'?s|it\s+is|to|just|only|(?:and\s+|or\s+)?(?:what|how)\s+about|about|maybe|try|mga)\s+)*${MONEY}${TAIL}`,
  );
  if (to?.[1]) {
    const value = money(to[1], to[2]);
    if (value !== null) return { kind: "figure", value };
  }

  // "And transport 1500", "transport too", "same for gas".
  for (const name of [...names].filter((n) => n.trim().length > 1).sort((a, b) => b.length - a.length)) {
    const n = escaped(name);
    if (!new RegExp(`(?<![a-z0-9])${n}(?![a-z0-9])`, "i").test(t)) continue;
    const beside =
      whole(String.raw`(?:and|also|plus|then|as\s+well\s+as)[\s,]+(?:for\s+)?(?:my\s+|the\s+)?${n}(?:\s+(?:limit|budget|allocation))?(?:\s+(?:to|at|for|is|with))?\s+${MONEY}(?:\s+(?:too|also|as\s+well|naman|din|rin))*`) ??
      whole(String.raw`(?:and\s+|also\s+)?(?:for\s+)?(?:my\s+|the\s+)?${n}(?:\s+(?:to|at|for))?\s+${MONEY}\s+(?:too|also|as\s+well|naman|din|rin)`);
    if (beside?.[1]) {
      const value = money(beside[1], beside[2]);
      if (value !== null) return { kind: "also", name, value };
    }
    if (whole(String.raw`(?:and\s+|also\s+)?(?:(?:do\s+)?(?:the\s+)?same\s+(?:thing\s+|limit\s+|amount\s+)?(?:for|with|on|sa)\s+(?:my\s+|the\s+)?${n}|(?:for\s+)?(?:my\s+|the\s+)?${n}\s+(?:too|also|as\s+well|din|rin))(?:\s+(?:too|also|naman))?`)) return { kind: "also", name, value: null };
    return null;
  }

  const months = whole(
    String.raw`(?:(?:make|set|do|put)\s+(?:it|that)\s+|(?:it'?s|that'?s)\s+)?(?:(?:only|just|but\s+only|not\s+every\s+month,?\s*(?:only|just)?)\s+)?(?:for\s+|in\s+|from\s+|until\s+|starting\s+)?((?:this|next)\s+month|(?:the\s+)?(?:whole|rest\s+of\s+the)\s+year|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+20\d{2})?(?:\s*(?:to|until|-|and)\s*(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+20\d{2})?)?)(?:\s+(?:only|lang|instead|muna|please))*`,
  );
  if (months?.[1]) return { kind: "months", text: /\b(?:until|from|starting)\b/i.exec(t)?.[0].toLowerCase() === "until" ? `until ${months[1]}` : months[1] };
  return null;
}

/** A card of several, by the words on it and its amount. */
export interface CardNamed {
  readonly words: string;
  readonly amount: Centavos | null;
  /** The account or accounts on it. */
  readonly wallets?: string;
}

export type CardPick =
  /** Which of them go, by their place. Never all of them for "only the lunch". */
  | { readonly drop: readonly number[] }
  /** One was named that is not there: "remove the third" of two. */
  | { readonly say: string };

const NTH: readonly (readonly [string, (n: number) => readonly number[]])[] = [
  ["(?:first|1st|top|una(?:ng)?)", () => [0]],
  ["(?:second|2nd|pangalawa(?:ng)?|ikalawa(?:ng)?)", () => [1]],
  ["(?:third|3rd|pangatlo(?:ng)?|ikatlo(?:ng)?)", () => [2]],
  ["(?:fourth|4th)", () => [3]],
  ["(?:fifth|5th)", () => [4]],
  ["(?:last|bottom|huli(?:ng)?)", (n) => [n - 1]],
  ["(?:first|top)\\s+(?:two|2)", () => [0, 1]],
  ["(?:first|top)\\s+(?:three|3)", () => [0, 1, 2]],
  ["(?:last|bottom)\\s+(?:two|2)", (n) => [n - 2, n - 1]],
  ["(?:other|other\\s+one)", (n) => (n === 2 ? [1] : [])],
];

/**
 * "Remove the second one", "not the coffee", "only the lunch", said of the
 * cards one message made. It searched the ledger for an entry called "the
 * second one" (23 December 2026 sweep). Null when any word of it is not one
 * of theirs, so a saved entry asked for by name is still found.
 */
export function pickCards(said: string, cards: readonly CardNamed[]): CardPick | null {
  const t = said.trim().replace(/[’`]/g, "'").replace(/\s+/g, " ");
  if (cards.length < 2 || !t || t.length > 90 || /\?\s*$|\n|#\s*\d|\b(?:entry|entries|saved|ledger|database|bin)\b/i.test(t)) return null;
  const whole = (body: string): RegExpExecArray | null => new RegExp(`^${SOFT}(?:${body})${END}`, "i").exec(t);
  const THE = String.raw`(?:(?:the|that|this|my|ang|yung|mga)\s+)*`;
  const TAILS = String.raw`(?:\s+(?:out|off|from\s+(?:it|them|that|there|the\s+(?:list|cards))|please|pls|po|lang|na\s+lang|only|instead))*`;
  const out = whole(String.raw`(?:${NO}[\s,.!]+)?(?:${DROP}|take\s+(?:out|off)|leave\s+out|get\s+rid\s+of|exclude|minus|without|except(?:\s+for)?|not|(?:do\s*n[o']?t|don'?t|wag)\s+(?:add|save|include|record|put|log))\s+${THE}(.+?)${TAILS}`);
  const keep =
    whole(String.raw`(?:(?:only|just)(?:\s+(?:add|save|keep|record|log))?|(?:add|save|keep|record|log)\s+(?:only|just)|keep)\s+${THE}(.+?)${TAILS}`) ?? whole(String.raw`${THE}(.+?)\s+(?:only|lang)`);
  const phrase = out?.[1] ?? keep?.[1];
  if (!phrase) return null;
  const chosen = new Set<number>();
  for (const part of phrase.split(/\s*(?:,|\band\b|&|\bat\b)\s*/i).filter(Boolean)) {
    const bare = part.replace(/^(?:the|my|that)\s+/i, "").replace(/\s+(?:ones?|cards?)$/i, "").trim();
    if (!bare || /^(?:ones?|cards?|it|that|this|them|those|all|everything)$/i.test(bare)) return null;
    const nth = NTH.find(([w]) => new RegExp(`^${w}$`, "i").test(bare));
    const number = /^(?:(?:card|number|no\.?)\s*)(\d{1,2})$/i.exec(bare)?.[1];
    let at: readonly number[] = nth ? nth[1](cards.length) : number ? [Number(number) - 1] : [];
    if ((nth || number) && (at.length === 0 || at.some((i) => i < 0 || i >= cards.length))) return { say: `There are only ${cards.length} cards above, so there is no such one. Say "the first one", or what is on it.` };
    if (!nth && !number) {
      const figure = new RegExp(`^${MONEY}$`, "i").exec(bare);
      const value = figure?.[1] ? money(figure[1], figure[2]) : null;
      const words = value === null ? bare.toLowerCase().split(/[^a-z0-9ñ]+/).filter((w) => w && !/^(?:from|of|for|on|with|sa|ng)$/.test(w)) : [];
      at = cards.flatMap((c, i) => {
        if (value !== null) return c.amount === value ? [i] : [];
        const on = new Set(c.words.toLowerCase().split(/[^a-z0-9ñ]+/));
        return words.length > 0 && words.every((w) => on.has(w)) ? [i] : [];
      });
      if (at.length === 0) return null;
    }
    for (const i of at) chosen.add(i);
  }
  const drop = cards.map((_, i) => i).filter((i) => (out ? chosen.has(i) : !chosen.has(i)));
  // "Not food" of two food cards says nothing about which.
  if (drop.length === 0 || (!out && chosen.size === cards.length)) return null;
  return { drop };
}

/**
 * "Make the lunch 130", "the coffee was from cash", "the first one was
 * yesterday": which card is named, and what is said of it with "it" in the
 * name's place. The first made a third card called "make lunch" (23
 * December 2026 sweep). Null unless the words change something and name one
 * card and no other.
 */
export function fixesOne(said: string, cards: readonly CardNamed[]): { readonly at: number; readonly rest: string } | null {
  const t = said.trim().replace(/[’`]/g, "'").replace(/\s+/g, " ");
  if (cards.length === 0 || !t || t.length > 90 || /\?\s*$|\n|#\s*\d|\b(?:entry|entries|saved|ledger|database|bin|limit|budget|plan|allocat\w*)\b/i.test(t)) return null;
  const lead = String.raw`((?:(?:no|ok(?:ay)?|and|also|oops|sorry|wait|actually|please|pls)\b[\s,.!]*)*)`;
  const verb = String.raw`(?:make|set|change|put|move|switch|raise|lower|fix|update)`;
  const is = String.raw`(?:was|were|is|are|should\s+(?:be|have\s+been)|came|cost|'s)`;
  // "Make <the lunch> 130", "change <the coffee> to transport"; "<the lunch> was 130", "<the first one> should be from cash".
  const m = new RegExp(`^${lead}(${verb})\\s+(?:the\\s+|that\\s+|my\\s+)?(.+?)\\s+((?:to|from|into|under|on|by|at|as|in)\\s+.+|(?:₱|php\\s*)?\\d.*|yesterday|today)$`, "i").exec(t);
  const n = m ? null : new RegExp(`^${lead}(?:the\\s+|that\\s+|my\\s+)?(.+?)\\s*(?<!\\bit)(?<!\\bthat)\\s?\\b(${is})\\s+(.+)$`, "i").exec(t);
  const phrase = (m?.[3] ?? n?.[2] ?? "").replace(/\s+(?:one|card)$/i, "").trim().toLowerCase();
  if (!phrase || /^(?:it|that|this|them|those|these|all|both|everything|one|card|what|how|which|who|i|we|you|there|the)$/.test(phrase) || phrase.split(" ").length > 4) return null;
  const nth = NTH.find(([w]) => new RegExp(`^${w}$`, "i").test(phrase));
  let at: readonly number[];
  if (nth) at = nth[1](cards.length);
  else {
    const words = phrase.split(/[^a-z0-9ñ]+/).filter((w) => w && !/^(?:from|of|for|on|with|sa|ng)$/.test(w));
    at = cards.flatMap((c, i) => {
      const on = new Set(c.words.toLowerCase().split(/[^a-z0-9ñ]+/));
      return words.length > 0 && words.every((w) => on.has(w)) ? [i] : [];
    });
  }
  // "The Wallet B one was 50", "the 45 one": by its account or its sum, when only one card has it.
  if (at.length === 0 && /\b(?:one|card)\s*$/i.test((m?.[3] ?? n?.[2] ?? "").trim())) {
    const sum = readMoney(phrase);
    at = cards.flatMap((c, i) => ((sum !== null && sum > 0 ? c.amount === sum : c.wallets?.trim().toLowerCase() === phrase) ? [i] : []));
  }
  const one = at.length === 1 ? at[0] : undefined;
  if (one === undefined || one < 0 || one >= cards.length) return null;
  return { at: one, rest: m ? `${m[2]} it ${m[4]}` : `it ${n?.[3] === "'s" ? "is" : n?.[3]} ${n?.[4]}` };
}

/**
 * A card said again whole: "replace it with 90 snacks gcash", "change it to
 * 90 snacks", "no, snacks 90 gcash", "it was snacks 90". The words of what
 * the entry is to be, or null. The first made a second card called "replace
 * snacks" with the first still open, and "make it 90 snacks gcash" took the
 * 90 and dropped the rest without a word (from the owner's log, 23 December
 * 2026). One figure, and something beside it: a figure alone is the amount.
 */
export function saidAgain(said: string): string | null {
  const t = said.trim().replace(/[’`]/g, "'").replace(/\s+/g, " ").replace(/[.!]+$/, "");
  if (t.length > 90 || /[?;\n]|#\s*\d|\b(?:instead|rather|not|each|total|entry|entries|record|budgets?|limits?|plans?|allocat\w*|bin|fee|and|also|then|plus|more|less|another|half|double|times)\b/i.test(t)) return null;
  const sorry = String.raw`(?:(?:no|nope|oops|sorry|wait|actually|hindi|please|pls|i\s+mean)[\s,.]+)`;
  const m =
    new RegExp(String.raw`^${sorry}*(?:(?:change|make|replace|swap|edit|update|correct|set|turn)\s+(?:it|that|this)(?:\s+(?:one|card))?\s*(?:to|with|into|by|as|for|be)?|(?:it|that)(?:'s|\s+is|\s+was|\s+should\s+(?:be|have\s+been))|i\s+meant)\s+(.{4,70})$`, "i").exec(t) ??
    new RegExp(String.raw`^${sorry}+(.{4,70})$`, "i").exec(t);
  const rest = m?.[1]?.trim() ?? "";
  if (!rest || (rest.match(/(?:₱|php\s*)?\d[\d,]*(?:\.\d{1,2})?\s*k?\b/gi) ?? []).length !== 1) return null;
  const beside = rest.replace(/(?:₱|php\s*)?\d[\d,]*(?:\.\d{1,2})?\s*k?\b/gi, " ").replace(/\b(?:pesos?|php|only|lang|just|exactly|about|the|a|an|to|for|from|in|using|via)\b/gi, " ").trim();
  return /[a-z]{2,}/i.test(beside) ? rest : null;
}

/** What a question about the waiting card asks for. */
export type CardFact = "when" | "amount" | "wallet" | "kind" | "saved" | "what";

/**
 * "When was that", "from which wallet?", "is it saved?", straight after a
 * card. The model was asked, and off it nothing was said (23 December 2026
 * sweep), with the answer on the card above. Whole messages only.
 */
export function readCardAsk(said: string): CardFact | null {
  const t = said.trim().replace(/[’`]/g, "'").replace(/\s+/g, " ").replace(/[\s?.!]+$/, "");
  if (!t || t.length > 60 || /\n/.test(said)) return null;
  const whole = (body: string): boolean => new RegExp(`^${SOFT}(?:(?:and|but|hey|tell\\s+me|sorry)\\b[\\s,]*)*(?:${body})$`, "i").test(t);
  const THAT = String.raw`(?:it|that|this|yan|yun|iyan|iyon|ito|the\s+(?:card|entry|plan|one|change|limit|allocation|file|debt))`;
  const PAST = String.raw`(?:saved?|add(?:ed)?|record(?:ed)?|log(?:ged)?|appl(?:y|ied)|done|chang(?:e|ed)|set|enter(?:ed)?|book(?:ed)?)`;
  const NOW = String.raw`(?:\s+(?:already|yet|now|na|ba|po|there|in(?:\s+the\s+(?:ledger|database|planner))?))*`;
  if (
    whole(String.raw`(?:is|was|has|did)\s+${THAT}(?:\s+(?:get|been))?(?:\s+already)?\s+(?:${PAST}|in(?:\s+the\s+(?:ledger|database|planner))?|go\s+through)${NOW}`) ||
    whole(String.raw`(?:have|did)\s+you(?:\s+already)?\s+${PAST}\s+${THAT}${NOW}`) ||
    whole(String.raw`na-?\s?(?:save|add|record|log|lagay|apply)${NOW}`) ||
    (/\?\s*$/.test(said) && whole(String.raw`${PAST}${NOW}`))
  ) {
    return "saved";
  }
  if (whole(String.raw`(?:when|(?:for\s+)?(?:what|which)\s+(?:day|date)|kailan)(?:\s+(?:is|was)|'s)?\s+${THAT}(?:\s+(?:for|on|dated|due))?`) || whole(String.raw`(?:for\s+)?when(?:\s+again)?|(?:for\s+)?(?:what|which)\s+(?:day|date|months?)(?:\s+(?:is|was)\s+${THAT}(?:\s+for)?)?|(?:for\s+)?how\s+(?:long|many\s+months)(?:\s+(?:is|will)\s+${THAT}(?:\s+(?:for|last|run))?)?|until\s+when`)) return "when";
  if (whole(String.raw`(?:how\s+much|magkano)(?:\s+(?:is|was|are|were)|'s)?(?:\s+(?:${THAT}|they|those|all\s+of\s+(?:it|them)|the\s+total|lahat))?(?:\s+(?:in\s+(?:all|total)|altogether|again|total|all))*`)) return "amount";
  if (
    whole(String.raw`(?:from\s+)?(?:what|which)\s+(?:wallet|account)(?:\s+(?:is|was|did)\s+${THAT}(?:\s+(?:from|on|in|come\s+from|paid\s+(?:from|with)|using))?)?`) ||
    whole(String.raw`(?:where|saan)\s+(?:(?:is|was|did)\s+)?${THAT}\s+(?:come\s+from|from|paid\s+from|galing)`)
  ) {
    return "wallet";
  }
  if (whole(String.raw`(?:(?:what|which)\s+(?:category|kind|type|item)|(?:what|where)\s+(?:is|was)\s+${THAT}\s+(?:filed|booked|saved|under))(?:\s+(?:is|was)\s+${THAT})?(?:\s+(?:under|in|as))?`)) return "kind";
  if (whole(String.raw`what(?:\s+(?:is|was)|'s)\s+${THAT}(?:\s+(?:for|about|again))?`) || whole("(?:ano|para\\s+saan)\\s+(?:yan|yun|ito|iyan|iyon)")) return "what";
  return null;
}

/**
 * Whether a short reply only puts a card right: an amount, a day, a wallet
 * or a kind, and no word of anything else. "Lunch 120 cash" under a card
 * that changes an entry is a new entry; "160 and from Wallet B" is the card.
 */
export function onlyPutsRight(said: string, lists: { readonly wallets: readonly string[]; readonly names: readonly string[]; readonly asOf: IsoDate }): boolean {
  let t = ` ${said.trim().replace(/[’`]/g, "'").replace(/\s+/g, " ")} `;
  if (t.length > 90 || /\?\s*$|\n|#\s*\d/.test(said)) return false;
  const led = /^\s*(?:(?:no|actually|sorry|oops|wait|and|also|make|set|change|put|move|it|that|should|from|to|on|under|file|use|instead|raise|lower)\b[\s,]*)/i.test(t);
  const find = (names: readonly string[]): boolean => {
    let any = false;
    for (const name of [...names].filter((n) => n.trim().length > 1).sort((a, b) => b.length - a.length)) {
      const re = new RegExp(`(?<![a-z0-9])${escaped(name)}(?![a-z0-9])`, "i");
      if (re.test(t)) {
        any = true;
        t = t.replace(re, " ");
      }
    }
    return any;
  };
  const wallet = find(lists.wallets);
  const kind = find(lists.names);
  const dated = /\b(?:yesterday|kahapon|today|ngayon)\b|\b20\d{2}-\d{2}-\d{2}\b|\b\d{1,2}\/\d{1,2}\/20\d{2}\b/i.test(t) || dayFromWords(t, lists.asOf) !== null || monthDayIn(t, lists.asOf) !== null || /(?:^|\b(?:to|on|it|is|was|be))\s+may\s+\d{1,2}\s*$/i.test(t);
  if (dated) {
    t = ` ${withoutDate(t)} `
      .replace(/\b(?:yesterday|kahapon|today|ngayon|ago|last|this|noong|nung)\b/gi, " ")
      .replace(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|mon|tue|wed|thu|fri|sat|sun)[a-z]*\b(?:\s+\d{1,2}(?:st|nd|rd|th)?\b)?(?:,?\s+20\d{2}\b)?/gi, " ")
      .replace(/\b(?:\d{1,2}(?:st|nd|rd|th)|20\d{2}-\d{2}-\d{2})\b|\b(?:a|one|two|three|four|five|six|\d)\s+(?:days?|weeks?)\b/gi, " ");
  }
  const figure = new RegExp(`(?<![\\w.])${MONEY}(?![\\w%])`, "i").exec(t);
  if (figure) t = t.replace(figure[0], " ");
  if (!figure && !wallet && !kind && !dated) return false;
  // "Food 120 cash": a kind, a figure and a wallet with nothing said of changing is an entry of its own.
  if (!led && figure && kind) return false;
  const left = t
    .replace(/\b(?:ok(?:ay)?|no|it's|its|that's|thats|for|actually|sorry|oops|wait|please|pls|po|make|set|change|put|move|it|that|this|was|is|be|should|have|been|the|to|on|and|but|then|instead|lang|pala|also|too|dated|account|wallet|from|in|into|using|via|with|under|as|category|filed?|use|amount|date|day|raise|lower|by|entry|card|rather|not)\b|it's|that's/gi, " ")
    .replace(/[^a-z0-9ñ]+/gi, " ")
    .trim();
  return left === "";
}

/**
 * A debt's card put right by a short reply: "make it 600", "from Wallet B",
 * "yesterday", "it was Ana". "Make it 600" under one asked which saved entry
 * to change (23 December 2026 sweep). Null when any word is about something
 * else, so a new entry or a question typed under the card stays what it is.
 */
/** Words that start with a capital in a reply and are nobody's name. */
const NOT_A_PERSON = /^(?:yes|no|ok|okay|sure|thanks|thank you|cash|today|yesterday|tomorrow|add|save|discard|delete|cancel|never mind|wait|stop|undo|food|load|bill|bills|rent|gas|water|electricity|internet|jan\w*|feb\w*|mar\w*|apr\w*|may|jun\w*|jul\w*|aug\w*|sep\w*|oct\w*|nov\w*|dec\w*|mon\w*|tue\w*|wed\w*|thu\w*|fri\w*|sat\w*|sun\w*)$/i;

export function amendDebt(
  draft: Draft,
  said: string,
  figure: { readonly value: Centavos; readonly by?: 1 | -1 | undefined } | null,
  lists: { readonly debts: readonly Debt[]; readonly wallets: readonly string[]; readonly asOf: IsoDate },
): { readonly draft: Draft; readonly what: string; readonly newPerson?: string } | null {
  if (figure) {
    const amount = figure.by ? (draft.amount ?? 0) + figure.by * figure.value : figure.value;
    return amount > 0 ? { draft: { ...draft, amount }, what: formatMoney(amount) } : null;
  }
  let t = ` ${said.trim().replace(/[’`]/g, "'").replace(/\s+/g, " ")} `;
  if (t.length > 80 || /\?\s*$/.test(t)) return null;
  const what: string[] = [];
  let next = draft;
  /*
   * A name for someone not on the list: "his name is Dan", "it was for Dan",
   * "si Dan". Said of the person, or written as a name, never a word in small
   * letters: "it was for food" is what it bought (23 December 2026).
   */
  const named =
    /^\s*(?:(?:his|her|their|its|it's|the|my)\s+)?(?:[a-z]+(?:'s)?\s+)?(?:name|pangalan)(?:'s|\s+is|\s+niya)?\s+(?:is\s+)?([a-z]+(?:\s+[a-z]+){0,2})[\s.!]*$/i.exec(t)?.[1] ??
    /^\s*(?:(?:it's|its|it\s+was|it\s+is|i\s+meant?|for|si|kay|to)\s+){0,3}([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)[\s.!]*$/.exec(t)?.[1];
  if (named && !lists.debts.some((d) => d.name.toLowerCase() === named.toLowerCase()) && !lists.wallets.some((w) => w.toLowerCase().includes(named.toLowerCase())) && !NOT_A_PERSON.test(named)) {
    const person = named.replace(/\b[a-z]/g, (c) => c.toUpperCase());
    return { draft: { ...draft, debtId: undefined }, what: person, newPerson: person };
  }
  // What it was for: "it was for food", "food". Only on a card that has a line for it.
  const thing = draft.behalf ? /^\s*(?:it's|its|it\s+was|it\s+is|that\s+was)\s+for\s+(?:the\s+|a\s+|his\s+|her\s+|their\s+)?([a-z][a-z ]{1,40}?)[\s.!]*$/.exec(t)?.[1] : undefined;
  if (thing && !lists.debts.some((d) => new RegExp(`\\b${escaped(d.name)}\\b`, "i").test(thing)) && !lists.wallets.some((w) => w.toLowerCase().includes(thing))) {
    return { draft: { ...draft, description: thing }, what: thing };
  }
  const take = (names: readonly string[], before: string): string | null => {
    for (const name of [...names].filter((n) => n.trim().length > 1).sort((a, b) => b.length - a.length)) {
      const m = new RegExp(`${before}${escaped(name)}(?:'s)?(?![a-z0-9])`, "i").exec(t);
      if (!m) continue;
      t = `${t.slice(0, m.index)} ${t.slice(m.index + m[0].length)}`;
      return name;
    }
    return null;
  };
  // "Not Ben": said of the one on the card, and never picked.
  const now = lists.debts.find((d) => d.id === draft.debtId);
  if (now) t = t.replace(new RegExp(`\\bnot\\s+(?:my\\s+)?${escaped(now.name)}(?![a-z0-9])`, "i"), " ");
  const people = lists.debts.filter((d) => !d.archived);
  const who = take(people.map((d) => d.name), "(?<![a-z0-9])(?:(?:it\\s+was|it's|it\\s+is|i\\s+meant?|from|to|for|with|by|kay|si)\\s+)?(?:my\\s+)?");
  const debt = who ? people.find((d) => d.name === who) : undefined;
  if (debt && debt.id !== draft.debtId) {
    next = { ...next, debtId: debt.id };
    what.push(debt.name);
  }
  const wallet = take(lists.wallets, "(?<![a-z0-9])(?:(?:paid\\s+)?(?:from|to|into|in|via|using|through|with|sa)\\s+)?(?:my\\s+)?");
  if (wallet) {
    const side = debtWalletDirection(next.debtEffect);
    if (side === "none") return null;
    next = side === "in" ? { ...next, toWallet: wallet, fromWallet: "" } : { ...next, fromWallet: wallet, toWallet: "" };
    what.push(wallet);
  }
  const day = /\b(?:yesterday|kahapon)\b/i.test(t) ? addDays(lists.asOf, -1) : /\b(?:today|ngayon)\b/i.test(t) ? lists.asOf : (dayFromWords(t, lists.asOf) ?? monthDayIn(t, lists.asOf));
  if (day && day <= lists.asOf) {
    next = { ...next, date: day };
    what.push(formatMedium(day));
    t = ` ${withoutDate(t)} `.replace(/\b(?:yesterday|kahapon|today|ngayon|ago|last|noong|nung|on)\b/gi, " ");
  }
  // "700 yesterday", "15 fee, from cash": the fee and the figure said beside the rest. "Make it 700 yesterday" was taken for a saved entry (23 December 2026 sweep).
  const fee = takeFee(t);
  if (fee) {
    if (debtWalletDirection(next.debtEffect) !== "out" && fee.fee > 0) return null;
    next = { ...next, fee: fee.fee };
    what.push(fee.fee > 0 ? `a fee of ${formatMoney(fee.fee)}` : "no fee");
    t = fee.rest;
  }
  const figures = [...t.matchAll(new RegExp(`(?<![\\w.,])${MONEY}(?![\\w%])`, "gi"))];
  if (figures.length === 1) {
    const amount = money(figures[0]![1]!, figures[0]![2]);
    if (amount === null || amount <= 0) return null;
    next = { ...next, amount };
    what.push(formatMoney(amount));
    t = t.replace(figures[0]![0], " ");
  }
  const left = t.replace(/\b(?:ok(?:ay)?|no|actually|sorry|please|pls|po|make|set|change|put|it|that|this|was|is|the|to|and|but|then|instead|lang|move|dated|account|wallet)\b|it's/gi, " ").replace(/[^a-z0-9]+/gi, " ").trim();
  return left || what.length === 0 ? null : { draft: next, what: what.join(", ") };
}
