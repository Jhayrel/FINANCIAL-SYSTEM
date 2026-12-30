/**
 * "A friend will be here today, should I treat them?", "I'm really hungry,
 * can I afford burgers tonight?", and everything said after it: "maybe
 * 1000 or 3000", "if we exclude January?", "or use credit?", "what can you
 * recommend?", "so no going out?".
 *
 * 22 and 23 December 2026: the first question got a figure ("today's figure
 * is used up, so no") and every reply after it reached the model with
 * nothing worked out, so it said "safe to spend is PHP 0.00" seven times over
 * and, once, answered a question about tonight with January's budget. The
 * owner: "fix this the reasoning", "I'm asking what can it recommend as for
 * tonight situation".
 *
 * So the decision is worked out here, and stays with the conversation: what
 * is held back and when it is due, when money usually comes, what the days
 * until then need, what the thing usually costs, what each amount named
 * leaves, and the most it can be. The money counted is only what is in the
 * wallets; money still to come only decides whether next month's bills have
 * to be kept out of today's.
 */
import { amountsWritten } from "./shorthand";
import { looksBack } from "./habitFact";
import { isAffordQuestion, pricesOf, readAffordAsk, usualCost } from "./affordAsk";
import { addDays, daysBetween, MONTH_NAMES } from "./dates";
import { positionsOf, type Debt } from "./debt";
import { creditRoom } from "./creditLimit";
import { everydayPrices } from "./dayFit";
import { mealPrice, readEatOutAsk } from "./eatOutAsk";
import { figuresIn, withoutYears, type Centavos } from "./money";
import { monthBrief, onDayWords } from "./monthPlan";
import { regularPay, type RegularPay, type SaidGone } from "./regularPay";
import { leansOn, readDropped } from "./topic";
import { totalWalletBalance, walletBalance } from "./balances";
import type { Budgets, IsoDate, ReferenceLists, Transaction } from "./types";

// ── The conversation ───────────────────────────────────────────────────────

/** Asking leave: whether to, or whether it is all right to. */
const ASKS_LEAVE =
  /\b(?:should|shall|can|could|may|do|must)\s+(?:i|we)\b|\b(?:is|would)\s+(?:it|that)\s+(?:be\s+)?(?:a\s+)?(?:ok|okay|fine|wise|good|great|better|bad|risky|safe|worth|smart|reasonable|practical|alright|all\s+right|possible)\b|\b(?:ok|okay)\s+(?:lang\s+)?ba\b|\b(?:pwede|puwede|pede)\s+(?:ba|bang|ko|kong|ako|akong|kami|kaming|naman)\b|\bkaya\s+(?:ko|ba|bang|pa|kong)\b|\bdapat\s+ba\b|\bworth\s+it\b/i;
/** Something done with the app itself, or about the money's own upkeep: never whether to spend on something. */
const SYSTEM_ACT =
  /\b(?:should|shall|can|could|may|do|must|pwede|puwede|kaya)\s+(?:i|we|ba|ko|ako|akong|ba\s+akong)\s+(?:still\s+|also\s+|just\s+|now\s+)?(?:add|record|log|enter|type|edit|change|delete|remove|export|download|save|see|view|check|find|search|set|make|create|rename|move|transfer|restore|undo|ask|trust|open|turn|use\s+(?:the|this|my)\s+(?:app|system|ai)|lend|invest|pay\s+(?:off|back|my\s+(?:debt|loan)))\b/i;
/** A subject of its own, so the decision before it is not what it is about. */
const OWN_SUBJECT =
  /\b(?:budget\w*|salary|sahod|sweldo|earn\w*|debts?|utang|statements?|pdf|csv|export|spreadsheet|backup|categor(?:y|ies)|charts?|graphs?|trends?|pie|planner|limits?|allocations?|insights?|dashboard|settings?|net\s+worth)\b|\bhow\s+much\s+(?:did|have|has|was|were|is\s+my|do\s+i\s+(?:owe|have))\b|\b(?:last|previous)\s+(?:week|month|year)\b/i;

/** Something done that costs money, so leave asked for a list or a look is not one. */
const COSTS =
  /\b(?:buy|get|order|purchase|spend|pay|treat|go(?:ing)?|eat(?:ing)?|dine|drink|join|attend|give|donate|travel|visit|watch|play|upgrade|subscribe|rent|hire|splurge|celebrate|party|date|have|use|borrow|loan|hiram\w*|humiram|bili\w*|bumili|bilhin|mag\s*-?(?:shopping|gala|travel|grab|kain|lakad|date)|gastos\w*|gumastos|kain|kumain|punta|pumunta|sumama|gumala|libre|ilibre|manlibre)\b/i;
/** "Which wallets do I have", "do I have a food category": having something already, never getting it (24 December 2026). */
const HOLDING = /\b(?:do|did|does)\s+(?:i|we)\s+(?:(?:still|even|already|actually|really|currently|now)\s+)*have\b(?!\s+(?:to\b|enough\b|₱|php\b|\d|anything\b|something\b|(?:any\s+|the\s+|some\s+|a\s+)?(?:money|cash|budget|pera|extra|room|space|funds?)\b))/gi;
const costs = (t: string): boolean => COSTS.test(t.replace(HOLDING, " "));
/** Asked for the call itself, about something they say they want: "I want to spend 300 on food tonight. Whats your say?" */
const ASKS_CALL =
  /\b(?:your|ur)\s+(?:say|verdict|take|opinion|thoughts?|call|view|advi[cs]e|decision)\b|\bwhat\s+(?:do|would)\s+(?:you|u)\s+(?:think|say|suggest|recommend|advise)\b|\bwhat\s+say\s+you\b/i;
const SOON = /\b(?:today|tonight|now|later|tomorrow|this\s+(?:morning|afternoon|evening|week(?:end)?)|mamaya|ngayon|bukas)\b/i;
/** The records themselves, which cost nothing to look at. */
const RECORDS = /\b(?:totals?|lists?|summar(?:y|ies)|reports?|breakdown|details?|entr(?:y|ies)|records?|transactions?|figures?|overview|copy|history|screen|page|tab)\b/i;

/** "Which wallet do I use the most", "what accounts do I have": about their own accounts, never a thing to buy. "Which should I use" still is one. */
const WHICH_ACCOUNT = /^\W*(?:(?:so|and|but|ok(?:ay)?|hey|now)\s+)*(?:which|what|alin(?:g)?)(?:'s|\s+is)?\s+(?:of\s+)?(?:my\s+)?(?:(?:most|least)[\s-]+used\s+)?(?:wallets?|accounts?|banks?)\b(?!\s+(?:should|shall|can|could|would|must|to)\b)/i;

/** A question whether to go ahead with something that costs money, with or without a figure. */
export function opensDecision(text: string): boolean {
  const t = text.trim();
  if (!t || t.startsWith("//") || SYSTEM_ACT.test(t) || WHICH_ACCOUNT.test(t) || looksBack(t)) return false;
  if (/\bhow\s+(?:much|many)\b|\bwhat\s+can\s+i\b/i.test(t) && !readEatOutAsk(t)) return false;
  if (/\bafford\b/i.test(t) || readEatOutAsk(t) !== null) return true;
  // Money held for later, to be let go of and used now: it names allocations or bills, and is still a decision.
  if (leavesOut(t) && costs(t) && (ASKS_LEAVE.test(t) || ASKS_CALL.test(t) || /\?\s*$|\bwhat\s+(?:if|happens?|will|would)\b/i.test(t))) return true;
  if (ASKS_CALL.test(t) && costs(t) && (sums(t).length > 0 || SOON.test(t)) && !OWN_SUBJECT.test(t) && !RECORDS.test(t)) return true;
  return (isAffordQuestion(t) || (ASKS_LEAVE.test(t) && costs(t))) && !OWN_SUBJECT.test(t) && !RECORDS.test(t);
}

export interface DecisionTalk {
  /** The message that opened it. */
  readonly opened: string;
  /** What they said after it, oldest first, this message last. */
  readonly since: readonly string[];
}

/** How many of their messages a decision stays open for. */
const STAYS = 12;

/** Asking for the call itself: "whats your verdict?", "what can you recommend?", "yes or no". */
const CALLS_FOR_IT =
  /\b(?:verdict|decisions?|decide|(?:your|ur)\s+(?:say|view|call|answer|take|opinion|thoughts?)|final\s+answer|rec+om+end\w*|suggest\w*|advi[cs]e|what\s+(?:should|can|do|would|could)\s+(?:i|you|yo[a-z]|we)|yes\s+or\s+no|or\s+not|options?|alternatives?|choices?|situation|ano\s+(?:ba\s+)?(?:dapat|gagawin|maganda\w*|mas))\b/i;
/** The whole message leans on what was said: "why?", "thats a question", "just do something". */
const CARRIES_ON =
  /^\s*(?:(?:but|and|so|then|ok(?:ay)?|well|hmm+|no|yes|wait|pero|eh|edi|please)[\s,]+)*(?:why(?:\s+(?:not|so|though|is\s+that|no|yes))?|how(?:\s+(?:so|come))?|bakit|really|(?:are\s+you\s+)?sure|explain(?:\s+(?:it|that|more|why))?|(?:that|it|this)\s*'?i?s\s+a\s+question|i'?\s?a?m\s+(?:just\s+)?asking|just\s+(?:asking|do\s+(?:something|it)|answer(?:\s+(?:it|me))?|tell\s+me|decide)|do\s+something|help(?:\s+me)?|tell\s+me(?:\s+more)?|what\s+(?:now|then|else)|even\s+(?:a\s+)?(?:little|small|bit))[^a-z]*$/i;
/** "Or should I use my credit card?": where the money comes from, for the same thing. */
const HOW_TO_PAY = /\b(?:should|can|could|may)\s+(?:i|we)\s+(?:just\s+)?(?:use|pay\s+(?:it\s+)?(?:with|by|from|on|using)|put\s+it\s+on|take\s+it\s+from|charge\s+it)\b/i;
/** Something else in its place: "what about pizza", "how about 300 lang", "paano kung bukas". */
const ALTERNATIVE = /^\s*(?:(?:so|and|but|or|then)\s+)*(?:(?:what|how)\s+(?:about|if)|paano\s+(?:kung|naman)|kung|kahit|even)\b/i;
/** Told to do something, or telling what was done: an entry or a card, never a thought about the decision. */
const DOES =
  /^\s*(?:(?:please|pls|ok(?:ay)?|then|so|and|now)[\s,]+)*(?:add|log|record|enter|save|put|set|make|create|plan|remind|delete|remove|edit|change|move|transfer|show|open|export|download|undo|restore|cancel)\b|\b(?:paid|bought|spent|gave|sent|received|got|nagbayad|binili|ginastos|binayad\w*)\b/i;
const ANOTHER_DAY = /\b(?:tomorrow|tmrw|bukas|tonight|later|mamaya|weekend|saturday|sunday|after\s+(?:my\s+)?pay\w*|when\s+i\s+get\s+paid)\b/i;
const GOING = /\b(?:go|goes|going|out|outside|gala|lakad|outing|trip|date|party|stay\s+home)\b/i;

/**
 * What the thing would do to the budget, said of the thing: "that will break
 * my budget literally, so work out on what I already have". It names the
 * budget and is still the groceries being weighed; it was answered with the
 * money that came in since the budget was set (24 December 2026).
 */
const BREAKS_IT = /\b(?:that|this|it|which)\b[^.?!]{0,20}\b(?:break|breaks|blow|blows|ruin|ruins|wreck|wrecks|hurt|hurts|exceed|exceeds|go(?:es)?\s+(?:over|past)|sira)\b[^.?!]{0,16}\bbudget\b/i;
/** Held to the money there is: "on what I already have", "with what I have now". */
const WITH_WHAT_IS_HELD = /\b(?:on|with|from|using|within|out\s+of)\s+(?:just\s+|only\s+)?(?:what|the\s+money)\s+(?:that\s+)?i\s+(?:al{1,2}r?e{0,2}a?dy\s+|still\s+|currently\s+|only\s+)*(?:have|got|hold)\b/i;
/** Only part of it this time: "just some missing ingredients", "kulang na lang". */
const ONLY_PART = /\b(?:just|only|some|few|couple)\b[^.?!]{0,24}\b(?:missing|lacking|left\s+to\s+(?:buy|get)|ingredients?|kulang)\b|\bkulang\s+na\s+lang\b|\btop[\s-]?up\s+(?:only|lang)\b/i;
const saysMore = (t: string): boolean => BREAKS_IT.test(t) || WITH_WHAT_IS_HELD.test(t);

/**
 * Whether a reply is about the decision before it, by what it says: a
 * figure, the call, where the money comes from, what to leave out, another
 * day, or the thing itself. "Why 18 is red?", asked after one, is none of
 * these, and was answered "No, not today, because your safe to spend is
 * PHP 0.00" (23 December 2026).
 */
function belongs(reply: string, opened: string): boolean {
  const t = reply.trim();
  // "Forget the 500k, that was just a scenario", "thats not the question": still this decision, whatever words they use.
  if (readDropped(t, [opened]) || /\b(?:just|only)\s+(?:a\s+)?(?:scenario|example)\b/i.test(t) || leansOn(t)) return true;
  if (leavesOut(t) && !sums(t).some((c) => c > 5_000_000)) return true;
  // The budget named for what this would do to it, or the money there is: the same thing, whatever else is said.
  if (saysMore(t) && !SYSTEM_ACT.test(t)) return true;
  if (OWN_SUBJECT.test(t) || SYSTEM_ACT.test(t) || DOES.test(t) || t.split(/\s+/).length > 14) return false;
  const shares = [GOING, MEAL_OUT, TREAT].some((re) => re.test(t) && re.test(opened));
  const words = (s: string): string[] => (s.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter((w) => !COMMON.has(w));
  const about = new Set(words(opened));
  // "Should I buy shoes for 800?" after one about a visitor is another decision; "can I afford 1000 then?" is the same.
  if (opensDecision(t) && !shares) return HOW_TO_PAY.test(t) || words(t).every((w) => about.has(w));
  if (sums(t).length > 0 || CALLS_FOR_IT.test(t) || CARRIES_ON.test(t) || ALTERNATIVE.test(t) || leavesOut(t) || ON_CREDIT.test(t) || FROM_SAVINGS.test(t) || ANOTHER_DAY.test(t)) return true;
  return shares || words(t).some((w) => about.has(w));
}
const COMMON = new Set("this that these those with from what when where which would could should shall will have been them they were want need like just also into then than today tonight tomorrow later really possible about please money here there someone something planning province other because after before afford spend spending still even okay good fine".split(" "));

/**
 * The decision this message is part of, or null.
 *
 * `said` is what they typed before it in this conversation, oldest first.
 * It stays open while each message since has been about it.
 */
export function decisionTalk(said: readonly string[], now: string): DecisionTalk | null {
  const before = said.filter((s) => s.trim() && !s.trim().startsWith("//")).slice(-STAYS);
  const open = (at: number): boolean => [...before.slice(at + 1), now].every((s) => belongs(s, before[at]!));
  // "Can I go out then?" is the same decision asked again: the earliest one that everything since is about says what it is.
  let at = -1;
  for (let i = before.length - 1; i >= 0; i -= 1) {
    if (!opensDecision(before[i]!)) continue;
    if (!open(i)) break;
    at = i;
  }
  if (at >= 0) return { opened: before[at]!, since: [...before.slice(at + 1), now] };
  return opensDecision(now) ? { opened: now, since: [] } : null;
}

/**
 * Weighed before any other reader gets the message: money held for later let
 * go of, a view asked for on something they want now, and what follows
 * either. "I want to spend 300 to 500 on food today ... whats your say about
 * letting go the next years allocations" became a card to allocate PHP 300.00
 * for Food, and "forget the 500k" a purchase (23 December 2026).
 */
export function weighsFirst(said: readonly string[], now: string): boolean {
  const talk = decisionTalk(said, now);
  if (!talk) return false;
  if (readDropped(now, said)) return talk.since.length > 0;
  if (leavesOut(now)) return true;
  if (talk.since.length === 0) return ASKS_CALL.test(now) && !/\bafford\b/i.test(now);
  return leansOn(now) !== null || ASKS_CALL.test(now) || saysMore(now) || (ALTERNATIVE.test(now) && sums(now).length > 0);
}

const DID_IT = /\b(bought|got|ordered|purchased|paid(?:\s+for)?|watched|rented|booked)\s+(?:it|that|one|them|those)\b/i;
const THE_THING =
  /\b(?:buy|get|order|purchase|pay\s+for|watch|rent|book|afford|bumili\s+ng|bilhin\s+(?:ang|yung))\s+(?:(?:a|an|the|some|this|that|my|new\s+pair\s+of|pair\s+of)\s+)*([a-z][a-z0-9' -]{1,40}?)(?=\s+(?:for|worth|at|on|from|with|today|tonight|tomorrow|this|next|now|even|if|or|using|later)\b|\s*[\d₱?.,!]|\s*$)/i;

/**
 * "Ok I bought it, 700 cash" after "should I buy a new bag for 700?": the
 * bag, said by name, so the entry knows what it was for. It was asked "What
 * was it for?" (23 December 2026). Null when nothing being weighed says.
 */
export function withTheThing(said: readonly string[], now: string): string | null {
  if (!DID_IT.test(now)) return null;
  const before = said.filter((s) => s.trim() && !s.trim().startsWith("//")).slice(-STAYS);
  for (let i = before.length - 1; i >= 0; i -= 1) {
    if (/\b(?:paid|bought|spent|add|log)\b[^?]*\d/i.test(before[i]!)) return null;
    if (!opensDecision(before[i]!)) continue;
    const thing = THE_THING.exec(before[i]!)?.[1]?.trim();
    if (!thing || /^(?:it|that|them|one|out|something|anything)$/i.test(thing)) return null;
    return now.replace(/^\s*(?:(?:ok(?:ay)?|so|well|yes|yep|yeah|sige|and|then)[\s,]+)+/i, "").replace(DID_IT, (_, did: string) => `${did} ${thing}`);
  }
  return null;
}

// ── The figures ────────────────────────────────────────────────────────────

export interface DecisionInput {
  readonly transactions: readonly Transaction[];
  readonly reference: ReferenceLists;
  readonly budgets: Budgets;
  readonly debts: readonly Debt[];
  readonly asOf: IsoDate;
  /** Money they said is coming, with its day (`expected.ts`), when it is sooner than what usually comes. */
  readonly expected?: { readonly amount: Centavos; readonly on: IsoDate } | null | undefined;
  /** Pay they said will not come: it is never one of the days waited for. */
  readonly gone?: SaidGone | null | undefined;
}

export interface AmountRead {
  readonly amount: Centavos;
  /** What is left of the money until `until`; below zero when it is not there. */
  readonly leaves: Centavos;
  /** That, a day over the days after today. */
  readonly perDay: Centavos;
  readonly fit: "yes" | "tight" | "no";
}

export interface DecisionRead {
  readonly talk: DecisionTalk;
  readonly wallets: Centavos;
  /** Each wallet with something in it, so the paying is from a real one. */
  readonly held: readonly { readonly name: string; readonly balance: Centavos }[];
  /** Bills, debt payments and plans still due this month, and what its allocations hold. */
  readonly heldThisMonth: Centavos;
  /** What of it is allocations, each with what it still holds. */
  readonly allocations: readonly { readonly name: string; readonly left: Centavos }[];
  /** What falls due after the month, and what of it is kept back for this. */
  readonly ahead: readonly { readonly name: string; readonly amount: Centavos; readonly on: IsoDate }[];
  readonly aheadTotal: Centavos;
  readonly aheadKept: Centavos;
  /** They asked to leave next month's bills out. */
  readonly leftOut: boolean;
  readonly safeToday: Centavos;
  readonly pay: RegularPay | null;
  /** Its usual day has passed and it is not in: it is never waited for, only said. */
  readonly late: RegularPay | null;
  readonly expected: { readonly amount: Centavos; readonly on: IsoDate } | null;
  /** The last day the money is measured to, and the days to it after today. */
  readonly until: IsoDate;
  readonly daysAfter: number;
  /** What can be used until then, and what the days after today need for food. */
  readonly room: Centavos;
  readonly food: { readonly name: string; readonly perDay: Centavos } | null;
  /** The most it can be with the days after it still fed, in round figures. */
  readonly most: Centavos;
  /** What it usually costs them. */
  readonly usual: { readonly name: string; readonly amount: Centavos } | null;
  readonly amounts: readonly AmountRead[];
  readonly budgetLeft: Centavos | null;
  /** Asked about: paying on credit, or from savings. */
  readonly credit: readonly { readonly name: string; readonly owed: Centavos; readonly room: Centavos | null }[] | null;
  /** Asked whether to borrow, and what someone named still owes them. */
  readonly borrowing: boolean;
  readonly owesThem: readonly { readonly name: string; readonly amount: Centavos }[];
  readonly savings: Centavos | null;
  /** What costs nothing but the way there: "the ocean", "the park". */
  readonly places: readonly string[];
  readonly asOf: IsoDate;
  /** What it has cost before: the least and the most, and how many times. With one price or none, null. */
  readonly past: { readonly count: number; readonly low: Centavos; readonly high: Centavos } | null;
  /** Held to what the budget has left as well as the money: only part of it is wanted, or it was said to break the budget. */
  readonly insideBudget: boolean;
}

const LATER = String.raw`(?:next\s+(?:month|year)|${MONTH_NAMES.join("|")}|(?:the\s+)?(?:future|upcoming|coming)(?:\s+(?:month|year))?)(?:'?s)?`;
const HELD = String.raw`(?:allocat\w*|bills?|subscriptions?|money|budget|funds?|payments?|dues?|obligations?)`;
/**
 * Money held for later, let go of so it can be used now: "letting go of next
 * year's allocations", "use January's bill money tonight", "set aside next
 * years allocation and spend the money today" (23 December 2026, answered
 * "Yes ... would be great, but your safe to spend is PHP 0.00"). Keeping
 * money for later is the other way round, and is not this.
 */
const LETS_GO = new RegExp(
  String.raw`\b(?:let(?:ting)?\s+go|giv(?:e|ing)\s+up|drop(?:ping)?|releas\w*|free(?:ing)?\s+up|not\s+(?:keep|hold|set)\w*|stop\s+(?:keeping|holding|setting)|borrow(?:ing)?\s+from)\b[^.?!]{0,30}\b${LATER}\b[^.?!]{0,24}\b${HELD}\b|\b(?:set(?:ting)?|put(?:ting)?|leav(?:e|ing))\s+(?:aside\b[^.?!]{0,20}\b${LATER}|(?:the\s+)?${LATER}\b[^.?!]{0,30}\baside)\b[^.?!]{0,60}\b(?:and|then|so|to)\b[^.?!]{0,16}\b(?:spend|use|buy|eat)\b`,
  "i",
);
/** "Use January's bill money tonight": used now, or it is only next month's spending asked about. */
const USES_NOW = new RegExp(String.raw`\b(?:us(?:e|ing)|spend(?:ing)?|tak(?:e|ing))\b[^.?!]{0,30}\b${LATER}\b[^.?!]{0,24}\b(?:allocat\w*|money|budget|funds?)\b`, "i");
export const leavesOut = (text: string): boolean => LEAVE_OUT.test(text) || LETS_GO.test(text) || (USES_NOW.test(text) && (SOON.test(text) || /\binstead\b/i.test(text)));

const LEAVE_OUT = new RegExp(
  String.raw`\b(?:exclud\w*|without|ignor\w*|not\s+count\w*|don'?t\s+count|leav\w*\s+out|forget|except|skip|aside\s+from|huwag\s+isama|wag\s+isama|hindi\s+kasama)\b[^.?!]{0,30}\b(?:next\s+(?:month|year)\w*|bills?|${MONTH_NAMES.join("|")})\b`,
  "i",
);
const ON_CREDIT = /\b(?:credit|utangin|uutangin|paylater|pay\s+later|spay\w*|gcredit|gloan|loan|borrow\w*)\b/i;
const FROM_SAVINGS = /\b(?:savings?|ipon|emergency\s+(?:fund|money|reserve))\b/i;
const PLACES: readonly (readonly [RegExp, string])[] = [
  [/\b(?:ocean|sea|beach|dagat|seaside|baywalk)\b/i, "the sea"],
  [/\b(?:parks?|plaza|parke|luneta)\b/i, "the park"],
  [/\b(?:walk|jog|hike|stroll|mountain|bundok|falls)\b/i, "a walk"],
];
const TREAT = /\b(?:treat\w*|libre|ilibre|manlibre|nilibre|blowout)\b/i;
const MEAL_OUT = /\b(?:eat\w*|dine|dining|dinner|lunch|breakfast|snacks?|merienda|restaurant|resto|fast\s*food|food|kain|kumain|hungry|gutom)\b/i;
const WITH_SOMEONE = /\b(?:them|cousins?|friends?|family|girlfriend|boyfriend|brother|sister|mom|mama|dad|papa|classmates?|visitors?|guests?|we|us|pinsan|kaibigan|kapatid)\b/i;

/** What the figures in a message are, money only: never a day, a year or a time, nor a scenario being taken back. */
function sums(text: string): Centavos[] {
  if (/\b(?:forget|ignore|never\s*mind|disregard)\b[^.?!]{0,24}\d|\b(?:just|only)\s+(?:a\s+)?(?:scenario|example)\b/i.test(text)) return [];
  return figuresIn(
    withoutYears(amountsWritten(text))
      .replace(/\b\d{1,2}(?::\d{2})?\s*(?:am|pm|o'?clock|st|nd|rd|th|days?|weeks?|months?|people|persons?|pax|of\s+us)\b/gi, " "),
  ).filter((c) => c >= 5_000);
}

/** Down to a figure someone would say: whole fifties, or tens when it is small. */
const roundDown = (c: Centavos): Centavos => {
  const step = c >= 20_000 ? 5_000 : 1_000;
  return Math.max(0, Math.floor(c / step) * step);
};

export function readDecision(talk: DecisionTalk, input: DecisionInput): DecisionRead | null {
  const { transactions, reference, budgets, debts, asOf } = input;
  const year = Number(asOf.slice(0, 4));
  const month = Number(asOf.slice(5, 7));
  const safe = monthBrief({ transactions, reference, budgets, debts, year, month, asOf }).safe;
  if (!safe) return null;
  const all = [talk.opened, ...talk.since].join("\n");
  const later = talk.since.join("\n");

  const asked = readAffordAsk(all, transactions, reference, asOf);
  // A bill is kept back already, and paying it is `affordAsk.ts`'s to answer.
  if (asked.items.some((i) => reference.bills.includes(i) || reference.subscriptions.includes(i))) return null;
  // The newest amounts they named. A sum saved for over months is another question (`affordAsk.ts`, `goalAsk.ts`).
  const named = talk.since.reduce<readonly Centavos[]>((so, s) => {
    const more = sums(s);
    if (more.length === 0) return so;
    // "It's 350", "and popcorn 200": PHP 550.00 in all.
    return so.length === 1 && more.length === 1 && /^\s*(?:and|plus|also|with|pati|tapos|then)\b/i.test(s) ? [so[0]! + more[0]!] : more;
  }, sums(talk.opened));
  if (named.some((c) => c > Math.max(safe.wallets * 3, 500_000))) return null;

  const heldThisMonth = safe.reservedBills + safe.reservedDebt + safe.reservedPlans + (safe.reservedAllocations ?? 0);
  const ahead = safe.ahead.map((a) => ({ name: a.name, amount: a.amount, on: a.dueOn }));
  const aheadTotal = safe.reservedAhead;
  const usualPay = regularPay(transactions, asOf, input.gone ?? null);
  const pay = usualPay && !usualPay.late ? usualPay : null;
  const expected = input.expected && input.expected.on > asOf && input.expected.on <= addDays(asOf, 45) ? input.expected : null;
  const comes = [pay?.next, expected?.on].filter((d): d is IsoDate => !!d && d > asOf).sort()[0] ?? null;
  const leftOut = leavesOut(all);
  const monthEnd = addDays(asOf, safe.monthDaysLeft - 1);

  /*
   * How far the money in the wallets has to go: to the day before money
   * usually comes, with only what is due before it kept back; to the month's
   * end when they ask for next month to be left out; and with neither, as
   * far as safe to spend goes.
   */
  const until = comes ? addDays(comes, -1) : leftOut ? monthEnd : safe.lastsUntil;
  const aheadKept = comes ? ahead.filter((a) => a.on <= until).reduce((s, a) => s + a.amount, 0) : leftOut ? 0 : aheadTotal;
  const daysAfter = Math.max(0, daysBetween(asOf, until));
  const room = safe.wallets - heldThisMonth - aheadKept;

  const prices = everydayPrices(transactions, asOf);
  const meal = mealPrice(prices);
  const lines = (safe.allocations?.lines ?? []).filter((l) => !l.twinOf && !l.done);
  const foodHeld = meal ? lines.some((l) => l.name.toLowerCase() === meal.name.toLowerCase() || l.line.kind.toLowerCase() === meal.name.toLowerCase()) : false;
  // What food takes a day: the usual price as often as it is bought. Held in an allocation, it is kept back already.
  const food = meal && !foodHeld ? { name: meal.name, perDay: Math.round((meal.usual * meal.count) / 60) } : null;
  const most = roundDown(room - (food?.perDay ?? 0) * daysAfter);

  // What it usually costs: treating someone, else the thing named, else a meal out for the people going.
  const treat = reference.spendingTypes.find((t) => TREAT.test(t.name))?.name ?? null;
  const thing = asked.items.filter((i) => !(treat && i === treat));
  const usual = ((): DecisionRead["usual"] => {
    if (treat && TREAT.test(all)) {
      const cost = usualCost(transactions, treat, asOf);
      if (cost !== null) return { name: treat, amount: cost };
    }
    const priced = thing.map((name) => ({ name, amount: usualCost(transactions, name, asOf) })).filter((x): x is { name: string; amount: Centavos } => x.amount !== null);
    const special = priced.filter((x) => !meal || x.name !== meal.name).sort((a, b) => b.amount - a.amount)[0];
    // As they wrote it, capitals and all.
    const written = special ? new RegExp(String.raw`\b${special.name.replace(/[^a-z0-9 ]/gi, ".")}(?:['\u2019]?s)?\b`, "i").exec(all)?.[0] : undefined;
    if (special) return { ...special, name: written && /^[A-Z]/.test(written) ? written : special.name };
    if (meal && (MEAL_OUT.test(all) || priced.length > 0)) return WITH_SOMEONE.test(all) ? { name: `${meal.name} for two`, amount: meal.usual * 2 } : { name: meal.name, amount: meal.usual };
    return null;
  })();

  // A meal is priced by the meal; anything else by what it has cost each time.
  const costs = usual && usual.name !== meal?.name ? pricesOf(transactions, usual.name, asOf) : [];
  const past = costs.length > 1 && costs[0] !== costs[costs.length - 1] ? { count: costs.length, low: costs[0]!, high: costs[costs.length - 1]! } : null;
  const insideBudget = named.length === 0 && talk.since.some((t) => saysMore(t) || ONLY_PART.test(t));

  const amounts = [...new Set(named)].slice(0, 4).map((amount): AmountRead => {
    const leaves = room - amount;
    return { amount, leaves, perDay: daysAfter > 0 ? Math.floor(Math.max(0, leaves) / daysAfter) : Math.max(0, leaves), fit: amount <= most ? "yes" : leaves >= 0 ? "tight" : "no" };
  });

  const lately = later || all;
  const borrowing = /\b(?:borrow\w*|loan|hiram\w*|humiram|mangutang|umutang)\b/i.test(lately);
  const onCredit = ON_CREDIT.test(lately);
  const open = onCredit ? positionsOf(debts, transactions, asOf).filter((p) => p.debt.form !== "pass-through" && !p.debt.archived) : [];
  const isNamed = (name: string): boolean => name.trim().length > 1 && ` ${all.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `.includes(` ${name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `);
  const credit = onCredit
    ? open
        .filter((p) => p.debt.kind === "payable" && (isNamed(p.debt.name) || isNamed(p.debt.counterparty) || /credit|card|line|paylater/i.test(`${p.debt.form} ${p.debt.name}`)))
        .map((p) => ({ name: p.debt.name, owed: p.outstanding, room: creditRoom(p.debt, transactions, asOf)?.available ?? null }))
    : null;
  /** Someone asked for a loan who still owes them: that comes back first. */
  const owesThem = open.filter((p) => p.debt.kind === "receivable" && p.outstanding > 0 && (isNamed(p.debt.name) || isNamed(p.debt.counterparty))).map((p) => ({ name: p.debt.counterparty.trim() || p.debt.name, amount: p.outstanding }));

  return {
    talk,
    wallets: safe.wallets,
    held: reference.wallets.map((name) => ({ name, balance: walletBalance(transactions, name) })).filter((w) => w.balance !== 0),
    heldThisMonth,
    allocations: lines.filter((l) => l.left > 0).map((l) => ({ name: l.name, left: l.left })),
    ahead,
    aheadTotal,
    aheadKept,
    leftOut,
    safeToday: safe.perDay,
    pay,
    late: usualPay?.late ? usualPay : null,
    expected,
    until,
    daysAfter,
    room,
    food,
    most,
    usual,
    past,
    insideBudget,
    amounts,
    budgetLeft: safe.budgetLeft,
    credit,
    borrowing,
    owesThem,
    savings: FROM_SAVINGS.test(later || all) ? reference.savings.reduce((s, a) => s + totalWalletBalance(transactions, [a]), 0) : null,
    places: PLACES.filter(([re]) => re.test(all)).map(([, name]) => name),
    asOf,
  };
}

// ── The words ──────────────────────────────────────────────────────────────

type Money = (c: Centavos) => string;

const list = (parts: readonly string[], join = "and"): string => (parts.length <= 1 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} ${join} ${parts[parts.length - 1]}`);
const monthOf = (d: IsoDate): string => MONTH_NAMES[Number(d.slice(5, 7)) - 1] ?? "";
const goingOut = (d: DecisionRead): boolean => {
  const all = [d.talk.opened, ...d.talk.since].join("\n");
  return d.places.length > 0 || TREAT.test(all) || MEAL_OUT.test(all) || /\b(?:go(?:ing)?|gala|lakad|outing|trip|date|party)\b/i.test(all);
};
/** Enough for something: less than a meal is not a treat. */
const worthwhile = (d: DecisionRead): boolean => d.most >= Math.max(10_000, d.usual ? Math.min(d.usual.amount, 20_000) : 0);

/** "groceries usually come to PHP 1,200.00", "gas usually comes to PHP 300.00". */
const usually = (name: string, sum: string): string =>
  `${/^(?:[A-Z]{2,}|i[A-Z])/.test(name) ? name : `${name.charAt(0).toLowerCase()}${name.slice(1)}`} usually ${/ies$|(?:shoes|clothes|treats|snacks|drinks|ingredients|repairs|needs|things|supplies)$/i.test(name) ? "come" : "comes"} to ${sum}`;

/** The call in one sentence, and the figure it goes by. */
function theCall(d: DecisionRead, money: Money): { readonly words: string; readonly spend: Centavos } {
  const got = callOn(d, money);
  if (d.borrowing) {
    const sum = d.amounts[0]?.amount ?? 0;
    if (sum > 0 && sum <= d.most) return { words: `No need to borrow: ${money(sum)} is in your wallets.`, spend: sum };
    /*
     * "Can I afford groceries today ... or do I just loan?" named a thing and
     * no figure, and got the line about loans with no price in it (24
     * December 2026). What the thing usually costs is the figure.
     */
    if (sum === 0 && d.usual) {
      if (d.usual.amount <= d.most) return { words: `Yes, and with no need to borrow: ${usually(d.usual.name, money(d.usual.amount))}, and that is in your wallets.`, spend: d.usual.amount };
      if (worthwhile(d)) return { words: `A smaller one, yes, and without borrowing: up to about ${money(d.most)}. ${usually(d.usual.name, money(d.usual.amount)).replace(/^./, (c) => c.toUpperCase())}, which is more than there is.`, spend: d.most };
      return { words: `Not from what you hold: ${usually(d.usual.name, money(d.usual.amount))}. Borrow only if it cannot wait.`, spend: 0 };
    }
    return { words: `Only if it cannot wait: ${sum > 0 ? money(sum) : "what you borrow"} is owed back out of next month's money.`, spend: 0 };
  }
  if (!d.credit || got.spend === 0) return got;
  return { ...got, words: `${got.words.replace(/\.$/, "")}, out of your wallets and not on credit.` };
}

function callOn(d: DecisionRead, money: Money): { readonly words: string; readonly spend: Centavos } {
  const go = goingOut(d);
  const yes = d.amounts.filter((a) => a.fit === "yes").sort((a, b) => b.amount - a.amount)[0];
  const no = d.amounts.filter((a) => a.fit !== "yes").map((a) => money(a.amount));
  if (yes) return { words: `Yes, ${money(yes.amount)} works${no.length > 0 ? `, but not ${list(no, "or")}` : ""}.`, spend: yes.amount };
  if (d.amounts.length > 0) {
    if (worthwhile(d)) return { words: `Not ${list(no, "or")}, but ${go ? "you can still go: " : ""}${go ? "keep it to about" : "up to about"} ${money(d.most)}${go ? "" : " works"}.`, spend: d.most };
    return { words: `No, not ${list(no, "or")}.`, spend: 0 };
  }
  if (d.insideBudget) {
    const inside = d.budgetLeft === null ? d.most : Math.min(d.most, roundDown(Math.max(0, d.budgetLeft)));
    if (inside >= 5_000) return { words: `Yes, for what is missing: up to about ${money(inside)}${d.budgetLeft === null ? "" : ` stays inside ${monthOf(d.asOf)}'s budget`}, and it is money you already hold.`, spend: inside };
    if (d.most >= 5_000) return { words: `Only what cannot wait: about ${money(d.most)} is in hand, and ${monthOf(d.asOf)}'s spending budget has nothing left.`, spend: d.most };
    return { words: "Not today: nothing is free until the next money comes.", spend: 0 };
  }
  if (d.usual && d.usual.amount <= d.most) return { words: `Yes${go ? ", go" : ""}: ${d.usual.name} usually comes to ${money(d.usual.amount)}, and that fits.`, spend: d.usual.amount };
  if (d.leftOut && worthwhile(d)) return { words: `Yes, if you keep it to about ${money(d.most)}.`, spend: d.most };
  // Nothing says what it costs, so the figure is the limit and not a yes.
  if (worthwhile(d)) return { words: go ? `Yes, go, and keep it to about ${money(d.most)}.` : `It depends on the price: up to about ${money(d.most)} works.`, spend: d.most };
  return { words: d.places.length > 0 ? `Go to ${list(d.places)}, but not for a paid meal today.` : "Not today.", spend: 0 };
}

/** What there is, and until when. */
function stands(d: DecisionRead, money: Money): string {
  if (d.room <= 0) {
    const held = d.heldThisMonth + d.aheadKept;
    const comes = d.pay ? ` ${money(d.pay.amount)} from ${d.pay.item} usually comes about ${onDayWords(d.pay.next)}.` : "";
    return `Your wallets hold ${money(d.wallets)}, and ${money(held)} is still due or set aside until ${onDayWords(d.until)}, so nothing is free.${comes}`;
  }
  const set = d.allocations.length > 0 ? `, with ${list(d.allocations.map((a) => `${money(a.left)} for ${a.name}`))} set aside` : "";
  return `You have ${money(Math.max(0, d.room))} to last until ${onDayWords(d.until)}${set}.`;
}

/** What the money in the wallets has to do until `until`, and why safe to spend says less. */
function why(d: DecisionRead, money: Money): string {
  if (d.room <= 0) return stands(d, money);
  const kept = d.aheadTotal - d.aheadKept;
  const first = d.ahead.find((a) => a.on > d.until) ?? d.ahead[0];
  if (kept > 0 && first) {
    const back = `Safe to spend says ${money(d.safeToday)} because it keeps ${money(d.aheadTotal)} back for ${monthOf(first.on)}'s first bills, due from ${onDayWords(first.on)}, in case nothing comes in.`;
    if (d.leftOut && !d.pay && !d.expected) return `With ${monthOf(first.on)} left out: ${stands(d, money).replace(/^You/, "you")} ${back}`;
    const comes = d.expected && (!d.pay || d.expected.on <= d.pay.next) ? `You said ${money(d.expected.amount)} is coming on ${onDayWords(d.expected.on)}` : d.pay ? `${money(d.pay.amount)} from ${d.pay.item} came on ${list(d.pay.dates.map(onDayWords))}, so the next is usually about ${onDayWords(d.pay.next)}` : "";
    const before = d.aheadKept === 0 ? ", before any of them" : "";
    return `${d.leftOut ? `${monthOf(first.on)} can wait. ` : ""}${back} ${comes}${before}. ${stands(d, money)}`;
  }
  return stands(d, money).replace(/\.$/, ", and everything due by then is kept back.");
}

/** One line for each figure: what it leaves, a day, against what food takes. */
function leavesLine(amount: Centavos, d: DecisionRead, money: Money): string {
  const leaves = d.room - amount;
  if (leaves < 0) return `${money(amount)}: ${money(-leaves)} more than there is until ${onDayWords(d.until)}.`;
  if (d.daysAfter === 0) return `${money(amount)}: leaves ${money(leaves)}.`;
  const perDay = Math.floor(leaves / d.daysAfter);
  const against = d.food ? (perDay >= d.food.perDay ? `; your food usually takes ${money(d.food.perDay)}` : `, less than the ${money(d.food.perDay)} your food usually takes`) : "";
  return `${money(amount)}: leaves ${money(leaves)}, ${money(perDay)} a day until ${onDayWords(d.until)}${against}.`;
}

/** Next month's bills, when what is spent now and a late pay leave them short. */
function ifLate(d: DecisionRead, spend: Centavos, money: Money): string {
  const kept = d.aheadTotal - d.aheadKept;
  const short = kept - Math.max(0, d.room - spend);
  if (d.room <= 0 || kept <= 0 || short <= 0 || (!d.pay && !d.expected)) return "";
  const first = d.ahead.find((a) => a.on > d.until) ?? d.ahead[0];
  return `If that money comes late, ${first ? monthOf(first.on) : "next month"}'s first bills are ${money(short)} short.`;
}

const lateLine = (d: DecisionRead, money: Money): string =>
  d.late ? `${money(d.late.amount)} from ${d.late.item} usually comes by now (${list(d.late.dates.map(onDayWords))}) and is not in yet. It is not counted here, and it changes this once it is in.` : "";

function creditLines(d: DecisionRead, spend: Centavos, money: Money): string[] {
  if (!d.credit) return [];
  const owed = d.owesThem.map((o) => `${o.name} still owes you ${money(o.amount)}: ask for that first.`);
  if (d.credit.length === 0) return owed.length > 0 || d.borrowing ? owed : ["On credit: no credit line is on your Debt screen, and a loan for this is paid back out of next month's money."];
  return [...owed, ...d.credit.map((c) => `On ${c.name}: ${c.owed > 0 ? `it already owes ${money(c.owed)}` : "it owes nothing now"}${c.room !== null ? `, with ${money(c.room)} left to borrow${spend <= 0 ? "" : spend > c.room ? `, so ${money(spend)} does not fit: it is ${money(spend - c.room)} past that` : `, so ${money(spend)} fits and leaves ${money(c.room - spend)}`}` : ", with no limit set"}. ${spend > 0 ? money(spend) : "Whatever you put"} on it is paid back out of next month's money, with its interest: only for something that cannot wait.`)];
}

/** The plan, said once when what is spent goes past it. */
const budgetLine = (d: DecisionRead, spend: Centavos, money: Money): string =>
  d.budgetLeft !== null && spend > Math.max(0, d.budgetLeft) ? `${monthOf(d.asOf)}'s spending budget has ${money(Math.max(0, d.budgetLeft))} left, so ${money(spend)} goes ${money(spend - Math.max(0, d.budgetLeft))} past it.` : "";

/** What is let go of for now, bill by bill, so it is chosen and not forgotten. */
const letGoLine = (d: DecisionRead, money: Money): string =>
  d.leftOut && d.ahead.length > 0 ? `Left for later: ${list(d.ahead.slice(0, 6).map((a) => `${a.name} ${money(a.amount)} on ${onDayWords(a.on)}`))}${d.ahead.length > 6 ? ` and ${d.ahead.length - 6} more` : ""}.` : "";

/** The figures worth setting side by side: the ones they named, or with none named and a usual price that does not fit, what it has cost at the least, the most there is, and the usual. */
const choicesOf = (d: DecisionRead, spend: Centavos = 0): Centavos[] =>
  d.insideBudget && spend > 0 ? [...new Set([...(d.past && d.past.low < d.most ? [d.past.low] : []), spend, d.most])] :
  d.amounts.length > 0 || !d.usual || !d.past || d.usual.amount <= d.most ? d.amounts.map((a) => a.amount) : [...new Set([d.past.low, ...(d.most > 0 ? [d.most] : []), d.usual.amount])];
/** What it has cost before, in one line. */
const pastLine = (d: DecisionRead, money: Money): string =>
  d.usual && d.past && d.amounts.length === 0 && (d.borrowing || d.insideBudget || d.usual.amount > d.most) ? `From your own entries, ${usually(d.usual.name, money(d.usual.amount))}: ${d.past.count} of them, from ${money(d.past.low)} to ${money(d.past.high)}.` : "";

/** Two or more figures side by side, as a table: what each leaves, in all and a day. */
function choicesTable(d: DecisionRead, spend: Centavos, money: Money): string {
  const options = choicesOf(d, spend);
  if (d.room <= 0 || options.length < 2) return "";
  const row = (amount: Centavos): string => {
    const left = d.room - amount;
    const a = amount === 0 ? "Nothing" : money(amount);
    if (left < 0) return `| ${a} | ${money(-left)} short | |`;
    return `| ${a} | ${money(left)} | ${d.daysAfter > 0 ? money(Math.floor(left / d.daysAfter)) : money(left)} |`;
  };
  const rows = [0, ...[...options].sort((a, b) => a - b)];
  return [`| You spend | Leaves | A day until ${onDayWords(d.until)} |`, "|---|---|---|", ...rows.map(row)].join("\n");
}

const placeLine = (d: DecisionRead, money: Money): string => {
  if (d.places.length === 0) return "";
  const ride = d.allocations.find((a) => /\b(?:gas|fuel|transport\w*|fare|commute|pamasahe)\b/i.test(a.name));
  const names = list(d.places);
  return `${names.charAt(0).toUpperCase()}${names.slice(1)} cost${d.places.length === 1 ? "s" : ""} only the ride there${ride ? `, and ${money(ride.left)} is still set aside for ${ride.name}` : ""}: the food is the part to keep small.`;
};

/** The app's own answer, said when no model does. A reply that adds nothing new gets the call again, briefly. */
export function decisionWords(d: DecisionRead, money: Money): string {
  const last = d.talk.since[d.talk.since.length - 1] ?? "";
  const adds = sums(last).length > 0 || ON_CREDIT.test(last) || leavesOut(last) || FROM_SAVINGS.test(last) || saysMore(last);
  const { words: call, spend } = theCall(d, money);
  const lean = last ? leansOn(last) : null;
  const dropped = last ? readDropped(last, [d.talk.opened, ...d.talk.since.slice(0, -1)]) : null;
  const words = lean === "opinion" ? `My view: ${call.charAt(0).toLowerCase()}${call.slice(1)}` : call;
  // Asked again because the answer missed it, or with a scenario taken back: the question said back, then the whole answer.
  if (dropped || lean === "missed") {
    const asked = d.talk.opened.replace(/\s+/g, " ").trim();
    const back = dropped ? `${dropped.figures.length > 0 ? `${list(dropped.figures.map(money))} is` : "That scenario is"} left out from here on.` : "";
    return [[back, `You asked: "${asked.length > 160 ? `${asked.slice(0, 157)}...` : asked}"`].filter(Boolean).join(" "), `**${call}** ${why(d, money)}`, budgetLine(d, spend, money), ifLate(d, spend, money)].filter(Boolean).join("\n\n");
  }
  if (last && !adds) {
    // "Why?" is asking for the reason, not the call again.
    if (spend === 0 || /\b(?:why|how|explain|bakit|paano)\b/i.test(last)) return [`**${words}** ${why(d, money)}`, spend > 0 ? leavesLine(spend, d, money) : "", ifLate(d, spend, money)].filter(Boolean).join("\n\n");
    if (lean === "opinion") return [`**${words}** ${[leavesLine(spend, d, money), placeLine(d, money)].filter(Boolean).join(" ")}`, budgetLine(d, spend, money), ifLate(d, spend, money)].filter(Boolean).join("\n\n");
    return `**${words}** ${leavesLine(spend, d, money)}${d.places.length > 0 ? ` ${placeLine(d, money)}` : ""}`;
  }
  const table = choicesTable(d, spend, money);
  const lines = [
    ...(d.room > 0 && !table ? d.amounts.map((a) => leavesLine(a.amount, d, money)) : []),
    ...(table && d.food && d.daysAfter > 0 ? [`Your ${d.food.name.toLowerCase()} usually takes ${money(d.food.perDay)} a day.`] : []),
    ...(spend > 0 && !d.amounts.some((a) => a.amount === spend) && !(table && choicesOf(d, spend).includes(spend)) ? [leavesLine(spend, d, money)] : []),
    ...(d.usual && spend > 0 && d.usual.amount > spend && !d.past ? [`${d.usual.name} usually comes to ${money(d.usual.amount)}, so this is a smaller one than usual.`] : []),
    pastLine(d, money),
    ...(d.insideBudget && d.budgetLeft !== null && spend > 0 && d.most > spend ? [`If it must be more, about ${money(d.most)} is in hand, and that goes ${money(d.most - Math.max(0, d.budgetLeft))} past the budget.`] : []),
    placeLine(d, money),
    ...creditLines(d, spend, money),
    budgetLine(d, spend, money),
    letGoLine(d, money),
    ...(d.savings !== null ? [`From savings: they hold ${money(d.savings)} in all, and what is taken for this has to be put back.`] : []),
    lateLine(d, money),
  ].filter(Boolean);
  const late = ifLate(d, spend, money);
  // The whole reason once; after that, what there is until when.
  const told = d.talk.since.length > 0 && !leavesOut(last);
  return [`**${words}** ${told ? stands(d, money) : why(d, money)}`, table, lines.map((l) => `- ${l}`).join("\n"), late].filter(Boolean).join("\n\n");
}

/** What the model is handed: the decision, all its figures, and how to answer it. */
export function decisionWorked(d: DecisionRead, money: Money): string {
  const { words, spend } = theCall(d, money);
  const said = d.talk.since;
  const lines = [
    `The call, going by the figures under it: ${words}`,
    why(d, money),
    `In the wallets now: ${money(d.wallets)}${d.held.length > 0 ? ` (${d.held.map((w) => `${w.name} ${money(w.balance)}`).join(", ")})` : ""}.`,
    ...(d.room > 0 ? [`The most it can be with the days after it still fed: ${leavesLine(d.most, d, money)}`, ...d.amounts.map((a) => `They named ${leavesLine(a.amount, d, money)}`)] : []),
    d.usual ? pastLine(d, money) || `${d.usual.name} usually comes to ${money(d.usual.amount)}, going by their own entries.` : "",
    ...(d.amounts.length === 0 && choicesOf(d, spend).length > 1 && d.room > 0 ? [`The choices, worked out, to be shown as this table:\n${choicesTable(d, spend, money)}`] : []),
    ...(d.insideBudget && d.budgetLeft !== null && spend > 0 && d.most > spend ? [`If it must be more, about ${money(d.most)} is in hand, and that goes ${money(d.most - Math.max(0, d.budgetLeft))} past the budget.`] : []),
    placeLine(d, money),
    letGoLine(d, money),
    ...creditLines(d, spend, money),
    d.savings !== null ? `Their savings hold ${money(d.savings)} in all.` : "",
    d.budgetLeft !== null ? `The spending budget has ${money(d.budgetLeft)} left this month${spend > d.budgetLeft ? `, so ${money(spend)} goes ${money(spend - Math.max(0, d.budgetLeft))} past it` : ""}. The budget is the plan, not the money: say it once, after the call.` : "",
    lateLine(d, money),
    ifLate(d, spend, money),
  ].filter(Boolean);
  return [
    `A decision they are weighing, worked out by the app from their ledger. It began with: "${d.talk.opened.replace(/\s+/g, " ").slice(0, 300)}".${said.length > 0 ? ` Since then they said: ${said.map((s) => `"${s.replace(/\s+/g, " ").slice(0, 160)}"`).join(", ")}. The last of these is this message: answer it as part of that decision, unless it is plainly about something else, and then leave all of this out.` : ""}`,
    ...lines.map((l) => `- ${l}`),
    "How to answer: the call first, in one plain sentence. Then why, in two or three sentences of your own: what is kept back and when it is due, when money usually comes, and what the days until then need. Then their choices as a short list, each with its figure and what it leaves. End with the one thing to do. Reason it through as a careful friend would: weigh what it is for against what it leaves, and say what would change the answer. They know safe to spend is zero: never give that as the whole reason, and never ask what it will cost when the usual price is here. Do not repeat your last answer. Do no arithmetic: every figure you need is above. Write no Entry, Plan or Budget line.",
  ].join("\n");
}
