/**
 * A plan said in passing, sorted by when it is for: today's is a question
 * about today's money, a later one belongs on the Planner.
 *
 * The owner, 27 October 2026: "based on the database make sure it knows if I
 * want to plan something like 'I am planning a trip or etc or tuition etc'
 * make sure ai can do all. But be careful what if I said I plan to buy good
 * today at mall but what I meant is just a budget breakdown for today. Make
 * sure the system knows".
 *
 * Before this, "I plan to buy food today at the mall" and "I'm planning a
 * trip next month" both went to the model as a bare question; "we're
 * planning a birthday party for mama on nov 20, 2500" was made a PHP 2,500.00
 * spending entry dated November 20; "my plan today is to buy food at the
 * mall" asked "How much was it?"; and "I plan to pay my motor registration
 * on the 30th, 1800" was told no plan by that name existed.
 *
 * How it decides, in order:
 *
 *   1. Money that has moved ("I paid", "I bought") is an entry, not this.
 *      Income, saving towards a goal, a debt line and a bill already tracked
 *      are their own readers'.
 *   2. A day said decides it: today is today, any later day is the Planner.
 *   3. No day said: "tonight", "later", "for lunch", the mall or the market
 *      are today. So is a thing the ledger shows is bought every week or so
 *      (Food, eight times or more in sixty days): planning food is today's
 *      money. Anything else (a trip, tuition, a laptop) is the Planner.
 *
 * Nothing here saves anything. Today's answer is the afford answer with the
 * day's figures; a later one is a Planner card to press.
 */
import { plansBeside } from "./twoPlans";
import { AND_WALLET } from "./chatChanges";
import { readIncomePlan } from "./incomeBudget";
import { addDays, formatMedium, lastOfMonth, MONTH_NAMES } from "./dates";
import { formatMoney, withoutYears, type Centavos } from "./money";
import { aheadMonthIn, plannedSpendIn } from "./plannedSpend";
import type { PlanDebtLine } from "./planDebt";
import { dueFor, isRecurringKind, kindFromHistory, onlySharesAWord, NO_DATE, planKinds, savesOutOfSpending, type DueKind, type PlanInput } from "./planner";
import { allBillsAhead, billsAhead } from "./billsTalk";
import { monthBills } from "./budgetView";
import { capitalised, NO_DAY, sumIn, titleWords, whenFor } from "./plannerAsk";
import { protectModels } from "./modelNumbers";
import type { IsoDate, ReferenceLists, Transaction } from "./types";

export interface PlanContext {
  readonly reference: ReferenceLists;
  readonly transactions: readonly Transaction[];
  readonly asOf: IsoDate;
  /** Debt and On behalf line names: paying one is the debt readers'. */
  readonly debtNames?: readonly string[] | undefined;
  /** Settings' accounts: the goals a plan to save can go into, and which account is savings (P11). */
  readonly accounts?: readonly { readonly name: string; readonly kind: string; readonly archived?: boolean | undefined }[] | undefined;
  /** The loans and credit lines a plan can pay (`planDebt.ts`, P12). */
  readonly debtLines?: readonly PlanDebtLine[] | undefined;
}

export type PlanIntent =
  /** For today: answered from today's money, never saved as a plan or an entry. */
  | { readonly kind: "today"; readonly thing: string; readonly why: "day" | "words" | "often" }
  /**
   * A day already gone: "I'm planning a trip on October 10" on the 26th. Not
   * a plan for later, and not money moved either; the chat asks which it is,
   * naming an entry that looks like it (27 October 2026).
   */
  | { readonly kind: "past"; readonly title: string; readonly plan: PlanInput }
  /**
   * One of the owner's own bills or subscriptions, said ahead: "I need to pay
   * the electric bill on nov 5, around 1200". Safe to spend holds it back
   * every month already, so it is no plan; it was booked as a paid entry
   * dated November 5 (27 October 2026 sweep).
   */
  | { readonly kind: "bill"; readonly name: string; readonly amount: Centavos | null; readonly due: IsoDate | null; /** The others said with it: "pay Netflix and Water on friday". */ readonly also?: readonly string[] }
  /**
   * Money said to be coming in: "I will get my salary on the 30th", "my
   * friend will pay me 500 tomorrow". Booked when it arrives, never before;
   * it got the month's summary (27 October 2026 sweep).
   */
  | { readonly kind: "income"; readonly amount: Centavos | null; readonly due: IsoDate | null; readonly what: string }
  /**
   * Money to save or move, with nowhere said for it: "I want to save 3000
   * next week" with no savings account to put it in, or several (P11). The
   * chat asks where.
   */
  | { readonly kind: "saveWhere"; readonly amount: Centavos | null; readonly verb: string }
  /** For a later day: a Planner card, or a question for the amount when none was said. */
  | {
      readonly kind: "later";
      readonly plans: readonly PlanInput[];
      /** What it is for, as said: "Trip to Baguio". */
      readonly title: string;
      readonly amountSaid: boolean;
      readonly dueSaid: boolean;
      /** What the ledger says it cost before, for when no amount was said. */
      readonly hint: string;
      /** Asked as a question too ("how much do I need?"), so the question is answered first. */
      readonly asked: boolean;
    };

/** Said before it happens, about the owner's own spending. */
// "I'm getting a haircut tomorrow", "thinking of getting a laptop", "I want a ps5", "plan: dinner 1500 saturday" (27 October 2026 sweep).
const INTENT =
  /\b(?:i'?m|im|i\s+am|we'?re|we\s+are)\s+(?:planning|thinking\s+(?:of|about)|going\s+to|gonna|about\s+to|preparing\s+(?:to|for)|getting|buying|booking|ordering|paying\s+for|treating|celebrating|throwing|hosting)\b|^\s*(?:i'?m\s+|im\s+)?thinking\s+(?:of|about)\s+(?:getting|buying|paying|booking|ordering|a|an|my|the)\b|\b(?:i|we)\s+(?:want|need|would\s+like|wanna)\s+(?:a|an|some|(?:a\s+)?new)\s+(?!(?:budget|limit|summary|report|chart|breakdown|list|advice|tips?|help|plan|answer|refund|receipt|break|rest)\b)|^\s*plan\s*[:\-]\s*\S|\b(?:i|we)\s+(?:plan|intend|want|need|have|would\s+like|wanna)\s+(?:to|on)\b|\b(?:i|we)\s+(?:plan|intend)\s+(?:next|this|in|on|by|sa)\s+[^.?!]{1,25}?\bto\b|\b(?:i|we)\s*(?:will|'ll|shall)\s+(?:buy|pay|spend|get|book|order|go|have|purchase|renew|treat)\b|^\s*(?:planning|thinking\s+of|going)\s+(?:to|a|an|my|on|for)\b|\b(?:my|our)\s+plans?\s+(?:today|tonight|tomorrow|for|this|is|are|next)\b|\bbalak\s+(?:ko|kong|namin|naming)\b|\bplano\s+(?:ko|kong|namin|naming)\b/i;

/*
 * Said as a question about buying, with no "I plan" in it: "what do you think
 * about buying a ps5?", "is it a good idea to buy a ps5 next month?", "I might
 * buy a jacket next month, good idea?" (27 October 2026 sweep, each got the
 * month's summary with the AI off).
 */
const WOULD_BUY =
  /\b(?:i|we)\s+(?:might|may|could)\s+(?:buy|get|order|book|purchase|pay\s+for)\b|\bwhat\s+(?:do|would)\s+you\s+(?:think|say)\s+(?:about|of)\s+(?:me\s+)?(?:buying|getting|ordering|booking|purchasing)\b|\b(?:is\s+it|would\s+it\s+be|it'?s)\s+(?:a\s+)?(?:good|bad|smart|wise)\s+(?:idea|move|choice)\s+(?:to|if\s+i)\s+(?:buy|get|order|book|purchase)\b|\bworth\s+(?:it\s+)?(?:to\s+)?(?:buy|buying|getting)\b|^\s*(?:please\s+)?remind\s+me\s+to\s+(?:buy|pay|get|order|book|renew)\b/i;

/** "Should I buy a ps5 next month?": a plan asked about only with a later day said; today's is the afford question's. */
const SHOULD_BUY = /\bshould\s+(?:i|we)\s+(?:buy|get|order|book|purchase)\b/i;
/** "Can I afford a jacket ...", "kaya ko bang bilhin": a thing asked about. Read as a plan only with a later month said. */
const AFFORD_LATER = /\b(?:can|could|will)\s+(?:i|we)\s+(?:still\s+)?afford\s+(?!it\b|that\b|this\b|them\b)\S/i;

/**
 * A note with no verb, for later: "next week groceries 2000", "tuition next
 * month 9000". Only words that look ahead; "groceries saturday 2000" may be
 * last Saturday's, and the entry reader keeps it.
 */
const AHEAD = String.raw`(?:next\s+(?:week|weekend|month|(?:mon|tues|wednes|thurs|fri|satur|sun)day)|tomorrow|bukas|sa\s+susunod\s+na\s+(?:linggo|buwan))`;
const SUM = String.raw`(?:₱|php\s*)?\d[\d,]*(?:\.\d{1,2})?\s*k?`;
/*
 * The wallet it will come from, said as an entry says it: "lunch 150 cash
 * tomorrow" was read as later money and then as nothing, and fell to the
 * month's summary (2 November 2026, testing 31 December).
 */
const FROM = String.raw`(?:\s+(?:(?:from|in|using|via|with)\s+)?(?:cash|gcash|g-cash|maya|paymaya|bank|card|savings))?`;
const TERSE = new RegExp(String.raw`^\s*(?:${AHEAD}\s+[a-z][a-z' ]{1,40}?\s+${SUM}${FROM}|[a-z][a-z' ]{1,40}?\s+${AHEAD}\s+${SUM}${FROM}|[a-z][a-z' ]{1,40}?\s+${SUM}${FROM}\s+${AHEAD})\s*$`, "i");

/*
 * An order given now with a weekday beside it: "pay rent 5000 on friday" is
 * the Friday to come. It was read as paid last Friday (23 December 2026
 * sweep). "Paid", "bought" and "i pay" tell what happened, and stay entries.
 */
const ORDER_ON = /^\s*(?:(?:ok(?:ay)?|and|also|then|now|please|pls|paki|let'?s)[\s,]+)*(?:pay|buy|get|order|book|renew|purchase|settle)\s+.*\b(?:on|by|this|coming)\s+(?:(?:this\s+)?coming\s+)?(?:mon|tues?|wednes|thurs?|fri|satur|sun)day\b/i;

/** Money coming in, said ahead. */
const INCOME_AHEAD =
  /\b(?:i|we)\s*(?:will|'ll|am\s+going\s+to|'m\s+going\s+to|m\s+going\s+to)\s+(?:get|receive|recieve)\s+(?:my\s+|our\s+|the\s+)?(?:salary|sahod|sweldo|allowance|pay|paycheck|bonus|13th\s+month|refund|stipend)\b|\b(?:will|'ll|going\s+to|gonna)\s+(?:pay|send|give)\s+(?:me|us)\b|\b(?:my\s+)?(?:salary|sahod|sweldo|allowance|bonus|paycheck)\s+(?:is\s+)?(?:coming|comes|arrives?|due)\b/i;

/** It costs money: a verb of paying, or a thing that costs. */
const SPENDS =
  /\b(?:buy|buying|bili|bumili|pay|paying|bayad|bayaran|magbayad|spend|gastos|purchase|order|ordering|book|booking|renew|get\s+(?:a|an|my|new|some|the)|getting\s+(?:a|an|my|new|some|the)|treat|treating|trip|travel|vacation|outing|party|birthday|tuition|enrol\w*|mall|shopping|shop|groceries|grocery|market|palengke|eat|dinner|lunch|breakfast|merienda|food|haircut|repair\w*|registration|gift|regalo|concert|ticket|phone|laptop|shoes|clothes|uniform|books?|fees?|iphone|ipad|airpods|macbook|tablet|ps5|playstation|xbox|nintendo|console|gadget|camera|watch|bike|motorcycle|car)\b/i;

/** Already happened: an entry, read by the entry readers. */
const MOVED = /\b(?:spent|paid|bought|purchased|got\s+paid|nagbayad|binili|bumili\s+na|nabili|ginastos|nagastos)\b/i;

/** Money coming in, kept or saved: not a plan to spend. */
const NOT_SPENDING = /\b(?:salary|sahod|sweldo|allowance|income|receive|recieve|get\s+paid|getting\s+paid|paid\s+me|send\s+me|save|saving|savings|ipon|withdraw|transfer|lend|borrow|utang|loan|debt|credit)\b/i;

/** A budget to set, not a thing to buy. */
const SETS_BUDGET = /\b(?:set|make|change|adjust|raise|lower|plan)\b[^.?!]{0,20}\bbudget\b/i;

/** Today by its words. "Later this month" is not today. */
const TODAY =
  /\b(?:today|tonight|now|ngayon|mamaya|this\s+(?:morning|afternoon|evening|noon)|later(?!\s+(?:this|next|in)\s+(?:week|month|year))|for\s+(?:lunch|dinner|breakfast|merienda)|lunch|dinner|breakfast|merienda)\b/i;

/** Where a day's spending happens: the mall, the market, eating out. */
const DAYS_PLACES = /\b(?:mall|sm|grocer\w*|market|palengke|supermarket|eat\s+out|kain|snacks?|fast\s*food|jollibee|mcdo|7-?eleven)\b/i;

/** A question about it, answered before any card. */
// "let me know", "tell me", "what do you think": asked for a view, as a question mark is (27 October 2026).
const ASKED = /\?|^\s*(?:what|how|can|could|should|would|will|is|am|do|does)\b|\b(?:how\s+much|can\s+i|could\s+i|should\s+i|is\s+it\s+enough|enough|what\s+budget|afford|let\s+me\s+know|tell\s+me|what\s+do\s+you\s+think|advise|ano\s+sa\s+tingin\s+mo)\b/i;

// A new phone, a console, a gadget: a want unless said otherwise ("iphone 18 pro max" was marked a need, 27 October 2026).
const WANTS = /\b(?:want|treat|jacket|hoodie|sneakers|perfume|makeup|gadget|trip|travel|vacation|outing|concert|party|shopping|game|games|gaming|shoes|clothes|bag|iphone|ipad|airpods|macbook|apple\s+watch|ps5|playstation|xbox|nintendo|console|upgrade)\b/i;


export { dayFor, whenFor } from "./plannerAsk";

/** What it is for, from the words after the verb: "a trip to Baguio", "my motor registration". */
function thingIn(text: string, accounts: readonly string[] = []): string {
  // The thing is in the first clause: "my tuition next month but the date is unknown" is the tuition.
  // ", ok lang ba?", ", good idea?" are asked of it, not part of it ("Laptop ok ba", 27 October 2026 sweep).
  const pieces = text.split(/[?!;]|\.\s|,\s*(?:but|though|and\s+the|because|ok(?:ay)?|good\s+idea|worth|kaya|pwede|tama|right|ano|thoughts?)\b|\b(?:but|though|although|because|pero|kasi|how\s+much|what|can\s+you|can\s+i|could\s+you|could\s+i|is\s+it|will\s+it|should\s+i|do\s+i|and\s+(?:how|what|can|is)|ok(?:ay)?\s+lang\s+ba|good\s+idea|worth\s+it)\b/i);
  // "What do you think about buying a ps5": the thing is after the question words.
  const clause = pieces.find((p) => p.trim().split(/\s+/).length >= 2) ?? pieces[0] ?? text;
  const after =
    /^\s*plan\s*[:\-]\s*(.+)$/i.exec(clause) ??
    /\b(?:to\s+)?(?:buy(?:ing)?|afford(?!\s+(?:it|that|this|them)\b)|bili|bumili|get(?:ting)?|purchas(?:e|ing)|order(?:ing)?|pay(?:ing)?(?:\s+for)?|bayaran|magbayad\s+(?:ng|sa)?|book(?:ing)?|renew(?:ing)?|hav(?:e|ing)|treat\s+(?:myself|me)\s+to|go\s+(?:to|on)|spend\s+(?:(?:₱|php\s*)?[\d,.]+\s*k?\s+)?(?:on|for|sa))\s+(.+)$/i.exec(clause) ??
    /\b(?:planning|plan(?:ning)?\s+(?:on|for)|thinking\s+(?:of|about)|preparing\s+for|balak\s+(?:ko|kong)|plano\s+(?:ko|kong))\s+(.+)$/i.exec(clause) ??
    /\bmy\s+plans?\s+(?:today|tonight|tomorrow|is|are)\s+(?:is\s+|are\s+)?(?:to\s+)?(.+)$/i.exec(clause);
  // "I'll treat my friends" is a treat; "I want a ps5" is a PS5 (27 October 2026 sweep).
  const treat = /\btreat(?:ing)?\s+(?!(?:myself|me)\s+to\b)(.+)$/i.exec(clause);
  const wanted = /\b(?:i|we)\s+(?:want|need|would\s+like|wanna)\s+((?:a|an|some|new)\s+.+)$/i.exec(clause);
  // The short form's wallet is where it comes from, not part of its name ("lunch 150 cash tomorrow" is Lunch).
  let thing = after?.[1] ?? (treat ? `treat ${treat[1]}` : (wanted?.[1] ?? (TERSE.test(clause) ? clause.replace(/(\d[\d,]*(?:\.\d{1,2})?\s*k?)\s+(?:(?:from|in|using|via|with)\s+)?(?:cash|gcash|g-cash|maya|paymaya|bank|card|savings)\b/i, "$1") : "")));
  /*
   * What follows "like I want", "so I", "that costs" is how they feel about
   * it or what it costs, not what it is: "a trip on dec no date yet like i
   * want to spend 10k" is a trip, titled "Trip like i want to spend" until
   * this (owner, 27 October 2026).
   */
  thing =
    // "eat outside tomorrow I know I can afford it but should I ..." is eating out (owner, 1 November 2026).
    // "motor oil for my motorcycle my budget is 300": what it may cost is not its name (14 November 2026, titled "... my budget is").
    thing.split(/\s+(?:and\s+)?(?:my|the|our|with\s+a|on\s+a)\s+budget\b|\s+budget\s+(?:is|of|ko)\b|\s+(?:like\s+)?(?:i|we)\s+(?:want|wanna|need|think|guess|plan|will|would|might|hope|really|know|can|could|already|am|have)\b|\s+but\s+(?:i|we|should|is|it|maybe)\b|\s+like\s+(?:i|we|maybe|around|about|mga|siguro)\b|\s+so\s+(?:i|we|that)\b|\s+(?:which|that)\s+(?:i|we|will|would|costs?|is)\b|\s+(?:let\s+me\s+know|tell\s+me|what\s+do\s+you\s+think|any\s+(?:advice|thoughts?)|please|pls)\b/i)[0] ?? thing;
  // "iphone 18 pro max": the model number is the name, kept through the cleaning below and put back (`modelNumbers.ts`).
  const models = protectModels(thing);
  thing = models.text;
  // The owner's own account named as where it comes from is not part of its name: "rent 3000 from wallet b" is Rent, not "Rent b" (21 December 2026 sweep).
  for (const name of [...accounts].sort((a, b) => b.length - a.length)) {
    const escaped = name.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
    if (escaped) thing = thing.replace(new RegExp(String.raw`\b(?:from|using|with|via|in|sa|thru|through)\s+(?:my\s+|the\s+)?${escaped}\b`, "gi"), " ");
  }
  const months = String.raw`(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)`;
  thing = withoutYears(thing)
    .replace(/^\s*(?:to\s+)?(?:buy(?:ing)?|get(?:ting)?|pay(?:ing)?(?:\s+for)?|go\s+(?:to|on)|hav(?:e|ing))\s+/i, "")
    // "planning to eat outside": eating outside, not "To eat outside".
    .replace(/^\s*to\s+(?=[a-z])/i, "")
    .replace(new RegExp(String.raw`\b(?:on|by|for|in|until|before|this|next|sa)?\s*${months}\.?(?:\s+\d{1,2}(?:st|nd|rd|th)?)?(?:,?\s+20\d{2})?\b`, "gi"), " ")
    .replace(/\b(?:on|by|for|in|due|before|sa)?\s*(?:next\s+(?:month|week|year)|this\s+(?:month|week|weekend|year)|end\s+of\s+(?:the\s+|this\s+)?month|tomorrow|bukas|today|tonight|now|ngayon|mamaya|later|this\s+(?:morning|afternoon|evening|noon)|in\s+\w+\s+(?:days?|weeks?|months?)|(?:on\s+)?the\s+\d{1,2}(?:st|nd|rd|th)|(?:this\s+|next\s+|on\s+)?(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)|in\s+20\d{2}|christmas|pasko|some\s*time(?:\s+(?:soon|later))?|someday|some\s+day|eventually|soon|anytime|any\s+time)\b/gi, " ")
    .replace(/(?:₱|php\s*)?\d[\d,]*(?:\.\d{1,2})?\s*k?\b/gi, " ")
    .replace(/\b(?:from|using|with|via)\s+(?:my\s+)?(?:cash|gcash|maya|bank|card|wallet|savings)\b/gi, " ")
    .replace(new RegExp(NO_DAY.source, "gi"), " ")
    .replace(/\b(?:(?:the\s+day\s+before\s+)?yesterday|kahapon|last\s+week)\b/gi, " ")
    .replace(/\b(?:around|about|approximately|roughly|maybe|probably|worth|pesos?|php|for\s+it|for\s+now|na|po|lang|siguro)\b/gi, " ")
    .replace(/[,.:;!]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:a|an|the|my|our|some|ng|mga)\s+/i, "")
    .replace(/\s+(?:on|by|for|in|at|to|of|and|with|the|a|sa)$/i, "")
    .trim();
  thing = models.restore(thing).replace(/\s+/g, " ").trim();
  return thing.length > 60 ? thing.slice(0, 60).replace(/\s+\S*$/, "") : thing;
}

// "A new bag for 900 on january 5": with the price and the day taken out, the word that led to them stays behind ("New bag for").
const titleOf = (thing: string): string => capitalised(thing.replace(/(?:\s+(?:for|at|worth|on|by|in|of|to|with|from|sa|ng))+\s*$/i, ""));

/** The kind the words name outright: "food" is Food. */
function kindNamed(thing: string, ctx: PlanContext): string {
  const words = thing.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  return planKinds(ctx.reference).options.find((k) => words.includes(k.toLowerCase()) || thing.toLowerCase() === k.toLowerCase()) ?? "";
}

/** Everyday words for a kind, used only when that kind is on the owner's list: a trip is Travel. */
const KIND_WORDS: readonly (readonly [RegExp, string])[] = [
  [/\b(?:trip|travel|vacation|outing|getaway|bakasyon|lakad|flight|hotel)\b/i, "travel"],
  [/\b(?:tuition|enrol\w*|school|uniform|thesis|capstone)\b/i, "school"],
  [/\b(?:groceries|grocery|dinner|lunch|breakfast|meal|food)\b/i, "food"],
  [/\b(?:gifts?|regalo|present)\b/i, "gifts"],
  [/\b(?:haircut|salon|spa|skincare)\b/i, "self care"],
  [/\b(?:repairs?|fix|maintenance|change\s+oil|tune\s*up)\b/i, "repairs"],
];

/** The kind it would be filed under: one the words name ("food"), else what its entries were, else what the words usually mean. */
function kindOf(thing: string, ctx: PlanContext, amount: Centavos | null = null): string {
  const options = planKinds(ctx.reference).options;
  const usual = (): string => {
    const hit = KIND_WORDS.find(([words]) => words.test(thing));
    return hit ? (options.find((k) => k.toLowerCase() === hit[1]) ?? "") : "";
  };
  const named = kindNamed(thing, ctx);
  if (named && !(isRecurringKind(named, ctx.reference) && onlySharesAWord(named, thing, amount, ctx.transactions))) return named;
  return (kindFromHistory(thing, ctx.transactions, options, amount) ?? "") || usual();
}

/**
 * How many times in the last sixty days the ledger shows it bought. By the
 * kind only when the words name the kind ("food"); else by the thing's own
 * words, so a laptop filed under Online Buy is not everyday because Online
 * Buy is (27 October 2026, "I'm planning to buy a laptop" was answered as
 * today's spending).
 */
function timesBought(thing: string, ctx: PlanContext): number {
  const since = addDays(ctx.asOf, -60);
  const recent = ctx.transactions.filter((t) => t.type === "Spending" && t.date >= since && t.date <= ctx.asOf);
  const named = kindNamed(thing, ctx);
  if (named) return recent.filter((t) => t.item.trim().toLowerCase() === named.toLowerCase()).length;
  const words = thing.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
  if (words.length === 0) return 0;
  return recent.filter((t) => words.some((w) => ` ${t.item} ${t.description} `.toLowerCase().includes(w))).length;
}

/** Bought this often or more in sixty days, it is everyday spending: today's money, not a plan. */
export const EVERYDAY = 8;

const shortDay = (d: IsoDate): string => `${MONTH_NAMES[Number(d.slice(5, 7)) - 1] ?? ""} ${Number(d.slice(8, 10))}`;

/**
 * What it cost before, for a plan said with no amount: the last few entries
 * whose words name it, else of its kind when the kind is not everyday.
 */
export function costHint(thing: string, kind: string, ctx: PlanContext): string {
  const words = thing
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4 && !["with", "from", "that", "this", "there", "their"].includes(w));
  // The app's own carry-forward rows ("The 2025 records closed ...") are not purchases.
  const spending = ctx.transactions.filter((t) => t.type === "Spending" && t.date <= ctx.asOf && t.total > 0 && !/\brecords\s+(?:closed|opened)\b|\bcarried\s+(?:forward|over)\b/i.test(t.description));
  let rows = words.length > 0 ? spending.filter((t) => words.some((w) => t.description.toLowerCase().includes(w))) : [];
  if (rows.length === 0 && kind && timesBought(kind, ctx) < EVERYDAY) rows = spending.filter((t) => t.item.trim().toLowerCase() === kind.toLowerCase());
  /*
   * Small change beside the real thing is not what it cost: phone load is
   * not a phone. Of the five latest, those under a quarter of their middle
   * one, or a twentieth of the largest, are left out.
   */
  const latest = [...rows].sort((a, b) => b.date.localeCompare(a.date) || b.recordNumber - a.recordNumber).slice(0, 5);
  const sorted = latest.map((t) => t.total).sort((a, b) => a - b);
  const middle = sorted.length === 0 ? 0 : sorted.length % 2 === 1 ? sorted[(sorted.length - 1) / 2]! : (sorted[sorted.length / 2 - 1]! + sorted[sorted.length / 2]!) / 2;
  const most = sorted[sorted.length - 1] ?? 0;
  const last = latest.filter((t) => t.total * 4 >= middle && t.total * 20 >= most).slice(0, 3);
  if (last.length === 0) return "";
  return `What it cost before: ${last.map((t) => `${formatMoney(t.total)} on ${shortDay(t.date)}${t.date.slice(0, 4) !== ctx.asOf.slice(0, 4) ? `, ${t.date.slice(0, 4)}` : ""}${t.description.trim() ? ` (${t.description.trim().slice(0, 50)})` : ` (${t.item})`}`).join("; ")}.`;
}

/** The plan for one thing, filled in as the Planner's form would be. */
export function planInputFor(title: string, amount: Centavos | null, due: IsoDate, ctx: PlanContext, said = "", dueKind: DueKind = "day"): PlanInput {
  const kind = kindOf(title, ctx, amount);
  const esc = (w: string): string => w.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // "from gcash", or the short form's own "lunch 150 cash tomorrow": a wallet right after the amount.
  const wallet =
    [...ctx.reference.wallets, ...ctx.reference.savings].find((w) => new RegExp(`\\b(?:from|using|with|via)\\s+(?:my\\s+)?${esc(w)}\\b`, "i").test(said)) ??
    (TERSE.test(said) ? ctx.reference.wallets.find((w) => new RegExp(`\\d\\s*k?\\s+(?:(?:from|in|using|via|with)\\s+)?${esc(w)}\\b`, "i").test(said)) : undefined) ??
    "";
  return {
    title: titleOf(title),
    amount,
    due: dueFor(dueKind, due),
    dueKind,
    item: kind,
    wallet,
    need: !WANTS.test(`${title} ${said}`),
    // A bill's plan is held like any other; safe to spend holds it once (`monthPlan.ts`).
    setAside: true,
    notes: "",
  };
}

export { nextMonthEnd } from "./planner";

/*
 * Money to save or move later (P11; owner, 2 November 2026: "what if I plan
 * to save like to add an amount or deposit to bank or wallet or goal like on
 * next week I want to deposit 3000 to maya bank"). A verb of putting money
 * somewhere, one of the owner's own accounts or goals as where it goes, and a
 * time ahead or a plan said. Money already moved ("deposited", "saved",
 * "transferred") is an entry, and a person is not an account: "send 500 to
 * mama tomorrow" is not saving.
 */
// "magiipon", "iipunin": the Filipino future says the first syllable twice.
const SAVE_VERB = /\b(deposit|save|saving|put|transfer|move|send|top[\s-]?up|add|ipon|mag-?i?ipon|iipunin|itabi|itatabi|ilagay|ilalagay|ihulog|ihuhulog|hulog|set\s+aside|put\s+aside)\b/i;
const SAVE_DONE = /\b(?:deposited|saved|transferred|moved|sent|topped\s+up|added|naghulog|nag-?ipon|nilagay|inilagay|tinabi|itinabi)\b/i;
const SAVE_AHEAD = /\b(?:will|i'?ll|shall|going\s+to|gonna|plan(?:ning)?|want\s+to|wanna|need\s+to|have\s+to|balak|plano|next|tomorrow|bukas|later|mamaya|this\s+(?:week|weekend|month|friday|saturday|sunday)|on\s+(?:mon|tues|wednes|thurs|fri|satur|sun)day|by\s+\w+|sa\s+susunod)\b/i;

/** The account or goal a message names, longest name first: "maya bank" is Maya Bank (Personal savings), not the Maya wallet. */
function accountNamed(text: string, names: readonly string[], not: readonly string[] = []): string | null {
  const lower = ` ${text.toLowerCase().replace(/[^a-z0-9()]+/g, " ")} `;
  const keys = names.flatMap((n) => {
    const full = n.toLowerCase().replace(/[^a-z0-9()]+/g, " ").trim();
    const short = n.replace(/\s*\(.*\)\s*$/, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    return [...new Set([full, short])].filter((k) => k.length >= 3).map((k) => ({ n, k }));
  });
  const hit = keys.filter(({ n, k }) => lower.includes(` ${k} `) && !not.includes(n)).sort((a, b) => b.k.length - a.k.length)[0];
  return hit?.n ?? null;
}

export function readSaveIntent(text: string, ctx: PlanContext): PlanIntent | null {
  const t = text.trim();
  const verb = SAVE_VERB.exec(t)?.[1]?.toLowerCase();
  if (!verb || ASKED.test(t)) return null;
  if (SAVE_DONE.test(t) && !/\b(?:will|i'?ll|going\s+to|gonna|plan|want\s+to)\b/i.test(t)) return null;
  // "bukas" is tomorrow, as "tomorrow" is.
  const when = NO_DAY.test(t) ? null : (whenFor(t, ctx.asOf) ?? (/\bbukas\b/i.test(t) ? { due: addDays(ctx.asOf, 1), kind: "day" as const } : null));
  const ahead = aheadMonthIn(t, ctx.asOf);
  if (!SAVE_AHEAD.test(t) && !(when && when.due > ctx.asOf) && !ahead) return null;
  if (when && when.due < ctx.asOf) return null;
  const accounts = ctx.accounts ?? [];
  const goals = accounts.filter((a) => a.kind === "goal" && !a.archived).map((a) => a.name);
  const own = [...ctx.reference.savings, ...goals, ...ctx.reference.wallets];
  const fromSaid = /\bfrom\s+(?:my\s+)?([a-z][a-z0-9 ()-]{1,40}?)(?=\s+(?:to|into|in|sa|on|by|next|tomorrow|this)\b|[,.!?]|$)/i.exec(t)?.[1] ?? "";
  const from = fromSaid ? accountNamed(fromSaid, own) : null;
  let into = accountNamed(t.replace(/\bfrom\s+(?:my\s+)?[a-z][a-z0-9 ()-]{1,40}?(?=\s+(?:to|into|in|sa|on|by|next|tomorrow|this)\b|[,.!?]|$)/i, " "), own, from ? [from] : []);
  const amount = sumIn(t);
  // "Save 3000 next week", nowhere said: the one savings account there is, else asked.
  let guessed = false;
  if (!into) {
    if (!/\b(?:deposit|save|saving|ipon|mag-?i?ipon|iipunin|itabi|itatabi|set\s+aside|put\s+aside)\b/i.test(t)) return null;
    // "Save on food" is spending less, not putting money away.
    if (/\bsav(?:e|ing)\s+(?:on|for)\b/i.test(t) && !/\b(?:account|bank|goal|savings)\b/i.test(t)) return null;
    const savings = accounts.filter((a) => a.kind === "savings" && !a.archived).map((a) => a.name);
    if (savings.length === 1) {
      into = savings[0]!;
      guessed = true;
    } else return { kind: "saveWhere", amount, verb };
  }
  const due = when?.due ?? (ahead ? dueFor("month", `${ahead.year}-${String(ahead.month).padStart(2, "0")}-01`) : NO_DATE);
  const dueKind: DueKind = when ? when.kind : ahead ? "month" : "none";
  const short = into.replace(/\s*\(.*\)\s*$/, "");
  const title = /deposit|hulog/.test(verb) ? `Deposit to ${short}` : /transfer|move|send|top|add|ilagay|ilalagay/.test(verb) ? `Move to ${short}` : `Save into ${short}`;
  const wallet = from ?? "";
  // "From my salary": out of money still to come, so no wallet now; said on the card.
  const fromIncome = /\b(?:from|out\s+of|when)\s+(?:my\s+)?(salary|sahod|sweldo|allowance|income|pay(?:check)?)\b/i.exec(t)?.[1]?.toLowerCase();
  const notes = [guessed ? `Into ${into}, the savings account; change it if it goes elsewhere.` : "", fromIncome ? `From your ${fromIncome} when it comes in.` : ""].filter(Boolean).join(" ");
  const plan: PlanInput = { title, amount, due, dueKind, item: "", wallet, into, need: true, setAside: savesOutOfSpending({ into, wallet }, ctx.reference.wallets), notes };
  return { kind: "later", plans: [plan], title, amountSaid: amount !== null, dueSaid: dueKind !== "none", hint: "", asked: false };
}

/** The bills and subscriptions not paid yet this month, for "pay all my bills on friday". */
function stillOpen(ctx: PlanContext): readonly string[] | null {
  const open = monthBills(ctx.transactions, ctx.reference, Number(ctx.asOf.slice(0, 4)), Number(ctx.asOf.slice(5, 7)), ctx.asOf).bills.filter((b) => b.state !== "paid" && b.amount > 0).map((b) => b.item);
  return open.length > 0 ? open : null;
}

export function readPlanIntent(text: string, ctx: PlanContext): PlanIntent | null {
  // "Plan to buy shoes 2000 on Feb 14" is said of themselves, as "I plan to buy" is.
  const t = text.trim().replace(/^(?=(?:plan|planning)\s+to\s+(?:buy|get|order|book)\b)/i, "I ").replace(/^I planning/i, "I'm planning");
  if (!t || t.split(/\s+/).length > 45) return null;
  // "Base my budget next month on my income, save 10%" is the budget: the 10% is what it keeps, not a plan (28 December 2026).
  if (readIncomePlan(t)) return null;
  // "Move all gas in december to repairs and set the wallet to Wallet A" changes saved entries: it asked how much to move there (1 January 2027 sweep).
  if (sumIn(t) === null && AND_WALLET.test(t) && !/\b(?:money|cash|balance)\b/i.test(t.slice(0, AND_WALLET.exec(t)?.index ?? 0))) return null;
  // Money to save or move into one of their own accounts or goals (P11), before anything reads it as spending.
  const saved = readSaveIntent(t, ctx);
  if (saved) return saved;
  // A payment planned on a loan or credit line (P12), before the debt guard below sends it to the debt readers.
  const repay = readDebtPlanIntent(t, ctx);
  if (repay) return repay;
  // "Pay water on friday", "plan Netflix and Water for friday": the owner's own bills, on a day still to come.
  const theirs = billsAhead(t, [...ctx.reference.bills, ...ctx.reference.subscriptions]) ?? (allBillsAhead(t) ? stillOpen(ctx) : null);
  const billsOn = theirs ? whenFor(t, ctx.asOf) : null;
  if (theirs && billsOn && billsOn.due > ctx.asOf && !(sumIn(t) !== null && /^\s*(?:please\s+|pls\s+)?(?:plan|schedule)\b/i.test(t)))
    return { kind: "bill", name: theirs[0]!, amount: theirs.length === 1 ? sumIn(t) : null, due: billsOn.due, ...(theirs.length > 1 ? { also: theirs.slice(1) } : {}) };
  const lower = t.toLowerCase();
  const owed = (ctx.debtNames ?? []).some((d) => d.trim() && lower.includes(d.trim().toLowerCase()));
  if (INCOME_AHEAD.test(t) && !ASKED.test(t) && !MOVED.test(t) && !owed) {
    const when = whenFor(t, ctx.asOf);
    const what = /\b(salary|sahod|sweldo|allowance|bonus|paycheck|stipend|refund|13th\s+month)\b/i.exec(t)?.[1]?.toLowerCase() ?? "";
    return { kind: "income", amount: sumIn(t), due: when?.due ?? null, what };
  }
  const should = SHOULD_BUY.test(t) && !INTENT.test(t) && !WOULD_BUY.test(t);
  /*
   * "Can I afford a 2000 jacket next month?": a thing for a later month,
   * asked about, is that month's question. It was answered from today's
   * wallets and November's budget, "No ... PHP 0.00 free" (3 November 2026).
   * Today's or no time said stays today's money (`affordAsk.ts`).
   */
  const monthEnd = lastOfMonth(Number(ctx.asOf.slice(0, 4)), Number(ctx.asOf.slice(5, 7)));
  const affordLater = AFFORD_LATER.test(t) && !/\b(?:bills?|subscriptions?|budget)\b/i.test(t) && ((whenFor(t, ctx.asOf)?.due ?? "") > monthEnd || aheadMonthIn(t, ctx.asOf) !== null);
  if (!(((INTENT.test(t) || WOULD_BUY.test(t) || should) && SPENDS.test(t)) || TERSE.test(t) || ORDER_ON.test(t) || affordLater)) return null;
  if (MOVED.test(t) || NOT_SPENDING.test(t) || SETS_BUDGET.test(t)) return null;
  if (owed) return null;
  // "Should I buy a ps5?" with no later day is about today's money; with one, it is a plan asked about.
  if (should && (whenFor(t, ctx.asOf)?.due ?? "") <= ctx.asOf && aheadMonthIn(t, ctx.asOf) === null) return null;

  const thing = thingIn(t, [...ctx.reference.wallets, ...ctx.reference.savings]);
  const kind = kindOf(thing || t, ctx, plannedSpendIn(t)[0]?.amount ?? sumIn(t));
  // A bill or subscription is set aside every month already: said back as one, never a plan or an entry.
  if (kind && isRecurringKind(kind, ctx.reference)) {
    const when = whenFor(t, ctx.asOf);
    return { kind: "bill", name: kind, amount: plannedSpendIn(t)[0]?.amount ?? sumIn(t), due: when?.due ?? null };
  }

  /*
   * "The date is unknown", "not sure when", "no exact date yet": a month may
   * be said, but no day. The card says so rather than passing its own pick
   * off as theirs (owner, 27 October 2026: "I plan to pay my tuition next
   * month but the date is unknown").
   */
  const noDay = NO_DAY.test(t);
  const when = whenFor(t, ctx.asOf);
  const due = when?.due ?? null;
  // A day already gone is not a plan for later: paid already (an entry), or still to pay (a new day).
  if (due !== null && due < ctx.asOf) {
    if (!thing) return null;
    return { kind: "past", title: titleOf(thing), plan: planInputFor(thing, plannedSpendIn(t)[0]?.amount ?? sumIn(t), due, ctx, t, when?.kind ?? "day") };
  }
  if (due === ctx.asOf && when?.kind === "day") return { kind: "today", thing, why: "day" };
  if (due === null && !noDay) {
    if (TODAY.test(t) || DAYS_PLACES.test(t)) return { kind: "today", thing, why: "words" };
    if (timesBought(thing || t, ctx) >= EVERYDAY) return { kind: "today", thing, why: "often" };
  }
  if (!thing) return null;

  const asked = ASKED.test(t);
  /*
   * The day, month or year said; else the month a question names; else no
   * date at all. Nothing is given a day nobody said (owner, 27 October 2026:
   * "LIKE NO DATE LIKE NO IDEA WHEN").
   */
  const ahead = aheadMonthIn(t, ctx.asOf);
  const dueKind: DueKind = when ? when.kind : ahead ? "month" : "none";
  const payBy = due ?? (ahead ? dueFor("month", `${ahead.year}-${String(ahead.month).padStart(2, "0")}-01`) : NO_DATE);
  // "Buy shoes 2000 on Feb 14 and a bag 1500 in March": two plans, each with its own day. The bag was dropped (1 January 2027 sweep).
  const beside = asked ? null : plansBeside(t);
  if (beside) {
    const [one, two] = [readPlanIntent(beside[0], ctx), readPlanIntent(beside[1], ctx)];
    if (one?.kind === "later" && two?.kind === "later" && one.plans.length === 1 && two.plans.length === 1 && one.amountSaid && two.amountSaid) {
      // A day said once, at the end, is for both.
      const first = one.dueSaid || !two.dueSaid ? one.plans[0]! : { ...one.plans[0]!, due: two.plans[0]!.due, dueKind: two.plans[0]!.dueKind };
      return { ...one, plans: [first, two.plans[0]!], dueSaid: one.dueSaid || two.dueSaid };
    }
  }
  const sums = plannedSpendIn(t);
  if (sums.length > 1) {
    return {
      kind: "later",
      plans: sums.map((s) => planInputFor(s.name, s.amount, payBy, ctx, t, dueKind)),
      title: titleOf(thing),
      amountSaid: true,
      dueSaid: dueKind !== "none",
      hint: "",
      asked,
    };
  }
  const amount = sums[0]?.amount ?? sumIn(t);
  /*
   * Asked whether to buy it ("I might buy a jacket, good idea?"): a want,
   * unless it is plainly a need. It was "marked a need" (27 October 2026 sweep).
   */
  const one = planInputFor(thing, amount, payBy, ctx, t, dueKind);
  const wondering = (WOULD_BUY.test(t) || should) && !/\b(?:tuition|school|rent|bills?|medicine|medical|hospital|repairs?|fare|uniform|books?|enrol\w*|groceries)\b/i.test(t);
  return {
    kind: "later",
    plans: [wondering ? { ...one, need: false } : one],
    title: titleOf(thing),
    amountSaid: amount !== null,
    dueSaid: dueKind !== "none",
    hint: amount === null ? costHint(thing, kind, ctx) : "",
    asked,
  };
}

/**
 * "Add it as a plan", "can you add it to my planner", "put the tuition on
 * the planner", "plan it": asking for something already said to go on the
 * Planner. "Set a plan" alone is a budget (4 October 2026), so not this.
 *
 * The owner, 27 October 2026: "If I have 9k in tuition pending how much do i
 * need including my budget to survive next month? Can you add it as a plan
 * for now", answered with a Budget change card, because "plan" was read as
 * "set a budget".
 */
export function asksToPlan(text: string): boolean {
  return (
    /\b(?:add|put|save|make|turn|set|include|log|list|record)\s+(?:it|that|this|them|those|these|(?:the|my|our)\s+[a-z]+(?:\s+[a-z]+)?)\s+(?:as|into|in|on|to)\s+(?:a\s+|my\s+|the\s+)?(?:plan|planner|plans)\b/i.test(text) ||
    /\b(?:to|in|into|on)\s+(?:my|the)\s+planner\b/i.test(text) ||
    /\bas\s+a\s+plan\b/i.test(text) ||
    /\b(?:plan|schedule)\s+(?:it|that|this|them)\b/i.test(text) ||
    /\bmake\s+(?:it|that|this)\s+a\s+plan\b/i.test(text) ||
    /\badd\s+(?:a\s+)?plan\s+for\s+(?:it|that|this|the|my)\b/i.test(text) ||
    /\bilagay\s+(?:mo\s+)?(?:sa|ito\s+sa)\s+planner\b/i.test(text)
  );
}

/**
 * Whether their words want a plan made, so the answer's Plan line may open a
 * card. "Can I afford a new laptop worth 90k? Like if I started earning 30k"
 * is a question, and got a card on the Planner (owner, 22 December 2026:
 * "Dont setup anything. I'm just asking"). A question gets the plan as a
 * quiet button under its answer.
 */
export function wantsPlanCard(text: string): boolean {
  if (asksToPlan(text) || /\b(?:make|create|set|give|build|draft|add|put|start|write)\b[^.?!]{0,40}\bplan\b/i.test(text)) return true;
  const asks = /\?/.test(text) || /^\s*(?:so\s+|ok(?:ay)?[\s,]+|and\s+|but\s+)?(?:can|could|should|would|will|is|are|am|do|does|did|what|when|how|which|who|why|kaya|pwede|magkano|like\s+if|if)\b/i.test(text);
  if (asks || /\b(?:afford|worth\s+it|kaya\s+ko|thinking\s+(?:of|about)|just\s+asking|curious)\b/i.test(text)) return false;
  return /\b(?:plan(?:ning)?|schedule|set\s+aside|save\s+(?:up\s+)?for|remind\s+me|(?:i\s+)?(?:want|need|have|going|gonna|will)(?:\s+to)?|i'?ll|balak|plano|gusto|bibili)\b/i.test(text);
}

/** The thing "add the tuition as a plan" names, when it names one; "" for "add it as a plan". */
export function thingToPlan(text: string): string {
  const m = /\b(?:add|put|save|make|include|log|list|record)\s+(?:the|my|our|a|an)\s+(.+?)\s+(?:as|into|in|on|to)\s+(?:a\s+|my\s+|the\s+)?(?:plan|planner|plans)\b/i.exec(text);
  // "Put the tyres back on the planner": back is where it goes, not part of its name.
  const thing = (m?.[1] ?? "").replace(/(?:₱|php\s*)?\d[\d,]*(?:\.\d{1,2})?\s*k?\b/gi, " ").replace(/\s+/g, " ").trim().replace(/\s+back$/i, "");
  return /^(?:it|that|this|them|those|these)$/i.test(thing) ? "" : thing;
}

/** Words naming which of several, when said ("add the tuition as a plan"): checked against each name. */
export function namesIt(text: string, name: string): boolean {
  // Its naming words: "Buy blazer" is not named by "buy shoes", nor "New phone" by "a new laptop" (`titleWords`).
  const words = titleWords(name);
  const said = ` ${text.toLowerCase().replace(/[^a-z0-9\s]/g, " ")} `;
  return words.some((w) => said.includes(` ${w} `) || said.includes(` ${w}s `));
}

/** "How much will it be?": the question when a plan was said with no amount, with what it cost before. */
/** A plan named by what is done, not by a thing: "visit Ana", "fix the roof". */
const TO_DO_FIRST = /^(?:treat|buy|pay|visit|watch|eat|go|get|travel|celebrate|give|help|fix|repair|book|order|upgrade|replace|renew|join|attend|surprise|enrol+)\s+[a-z]/i;

export function askAmountWords(title: string, hint: string, _due: IsoDate, dueSaid: boolean): string {
  return [
    // "PS5" and "iPhone" keep their capitals: only a plain word is lowered ("the pS5", 27 October 2026 sweep).
    `How much will ${TO_DO_FIRST.test(title) ? `it cost to ${title.charAt(0).toLowerCase()}${title.slice(1).replace(/\bmy\b/gi, "your")}` : title.toLowerCase().startsWith("my ") ? `${title} be` : `the ${/^[A-Z][a-z]/.test(title) ? `${title.charAt(0).toLowerCase()}${title.slice(1)}` : title} be`}? Say the amount${dueSaid ? "" : ", and when if you know it"}, like "5000"${dueSaid ? "" : ', "5000 by December 20" or "5000 in December"'}.${dueSaid ? "" : " With no date it is kept on the Planner and counted nowhere until it has one."} It comes back as a card to press; nothing is saved until you press it.`,
    hint,
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * The plan a model's answer worked out, on its own line: "Plan: Tuition, PHP
 * 9,000.00, by 2026-11-15". The chat is told to end such an answer with one
 * (ai.ts), and the panel offers it as a Planner card, as it does an "Entry:"
 * line.
 */
export function planLineIn(text: string): string {
  const found = /^\s*(?:[-*]\s*)?\**plan\**\s*:\s*(.+?)\s*$/im.exec(text);
  return found?.[1]?.replace(/\*\*/g, "").trim() ?? "";
}

/** Every "Plan:" line in an answer, in order. */
export function planLinesIn(text: string): string[] {
  return [...text.matchAll(/^\s*(?:[-*]\s*)?\**plan\**\s*:\s*(.+?)\s*$/gim)].map((m) => (m[1] ?? "").replace(/\*\*/g, "").trim()).filter(Boolean);
}

/** A "Plan:" line read into the Planner's form: what, how much, by when. Null when it says too little. */
export function readPlanLine(raw: string, ctx: PlanContext): PlanInput | null {
  /*
   * ", into Maya Bank (Personal savings)" at the end: a plan to save into one
   * of their own accounts or goals (P11). Kept only when the account is
   * theirs; the rest of the line is read as before.
   */
  const intoSaid = /,\s*into\s+([^,]+?)\s*\.?\s*$/i.exec(raw)?.[1]?.trim() ?? "";
  const own = [...ctx.reference.savings, ...(ctx.accounts ?? []).filter((a) => a.kind === "goal" && !a.archived).map((a) => a.name), ...ctx.reference.wallets];
  /*
   * Or said in its name: "Plan: Save into Maya Bank, PHP 1,500.00, in
   * November 2026" with no ", into" made a plan to spend called a saving, the
   * fault that booked ₱1,500.00 of spending on 3 November 2026.
   */
  const titleInto = intoSaid ? "" : (/^\s*(?:save|saving|savings|deposit|move|transfer|put|ipon)\b[^,]*?\b(?:into|to|in|sa)\s+(?:my\s+|the\s+)?([^,]+?)\s*(?:,|$)/i.exec(raw)?.[1]?.trim() ?? "");
  const into = intoSaid ? (own.find((a) => a.toLowerCase() === intoSaid.toLowerCase()) ?? accountNamed(intoSaid, own)) : titleInto ? (own.find((a) => a.toLowerCase() === titleInto.toLowerCase()) ?? accountNamed(titleInto, own)) : null;
  const line = intoSaid ? raw.replace(/,\s*into\s+[^,]+?\s*\.?\s*$/i, "") : raw;
  const read = readSpendLine(line, ctx);
  if (!read || !into) return read;
  return { ...read, into, item: "", goalId: undefined, need: true, setAside: savesOutOfSpending({ into, wallet: read.wallet }, ctx.reference.wallets) };
}

function readSpendLine(line: string, ctx: PlanContext): PlanInput | null {
  // "by 2026-11-15", "in November 2026", "in 2027", "no date yet".
  const iso = /\b(20\d{2}-\d{2}-\d{2})\b/.exec(line)?.[1];
  const when = iso ? { due: iso, kind: "day" as const } : NO_DAY.test(line) ? null : whenFor(line, ctx.asOf);
  const kind: DueKind = when ? when.kind : "none";
  const due = when ? when.due : NO_DATE;
  const amount = sumIn(line.replace(/\b20\d{2}-\d{2}-\d{2}\b/g, " ").replace(/\b(?:in|by|of)\s+20\d{2}\b/gi, " "));
  // "iPhone 18 Pro Max, PHP 100,000.00": the model number is the name, never where the price starts ("iPhone", 27 October 2026).
  const models = protectModels(line);
  const title = models.restore((models.text.split(/,|\s+(?:php|₱)\s*\d|\s+\d/i)[0] ?? "").replace(/^\s*(?:a|an|the|my)\s+/i, "").trim());
  if (!title || amount === null || due < ctx.asOf) return null;
  const wallet = /\bfrom\s+([^,]+?)\s*(?:,|$)/i.exec(line)?.[1]?.trim() ?? "";
  const input = planInputFor(title, amount, due, ctx, line, kind);
  return { ...input, wallet: [...ctx.reference.wallets, ...ctx.reference.savings].find((w) => w.toLowerCase() === wallet.toLowerCase()) ?? input.wallet };
}

/**
 * A payment planned on a loan or credit line (P12; owner, 3 November 2026:
 * "what about if I want to pay a loan"): "I plan to pay my Maya Credit 1075
 * on Dec 5", "I'll pay off my loan next month", "balak kong bayaran ang
 * maya credit sa december". It needs a later day or month: "paid maya
 * credit 1000" is a payment made, and "pay maya credit 1000" today is an
 * entry, both the debt readers'.
 */
export function readDebtPlanIntent(text: string, ctx: PlanContext): PlanIntent | null {
  const lines = (ctx.debtLines ?? []).filter((d) => !d.archived);
  if (lines.length === 0) return null;
  const t = text.trim();
  if (/\b(?:paid|nagbayad|binayaran)\b/i.test(t)) return null;
  const plans = /\b(?:plan(?:ning)?\s+(?:to\s+|on\s+)?(?:pay|settle)|(?:i|we)\s*(?:will|'ll|am\s+going\s+to|'m\s+going\s+to|need\s+to|have\s+to|want\s+to|intend\s+to)\s+(?:pay|settle)|(?:pay|settle)(?:\s+off)?\b[^.?!]{0,50}\b(?:next|on|by|this|in|sa)\b|balak\s+(?:ko\s+|kong\s+)?(?:na\s+)?(?:bayaran|magbayad))/i.test(t);
  if (!plans) return null;
  const lower = ` ${t.toLowerCase().replace(/[^a-z0-9 ]+/g, " ")} `;
  const line = [...lines].sort((a, b) => b.name.length - a.name.length).find((d) => lower.includes(` ${d.name.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").trim()} `)) ?? (lines.length === 1 && /\b(?:loan|utang|credit|debt)\b/i.test(t) ? lines[0] : undefined);
  if (!line) return null;
  const when = whenFor(t, ctx.asOf);
  const ahead = aheadMonthIn(t, ctx.asOf);
  if (!when && !ahead) return null;
  if (when && when.due < ctx.asOf) return null;
  const dueKind: DueKind = when ? when.kind : "month";
  const due = when ? when.due : dueFor("month", `${ahead!.year}-${String(ahead!.month).padStart(2, "0")}-01`);
  // "pay off" with no figure is all that is owed; else the figure said, else asked for.
  const said = sumIn(withoutYears(t).replace(new RegExp(`\\b${line.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i"), " "));
  const amount = said ?? (/\bpay\s+(?:it\s+)?off\b|\bin\s+full\b|\blahat\b/i.test(t) && line.owed > 0 ? line.owed : null);
  const wallet = [...ctx.reference.wallets, ...ctx.reference.savings].find((w) => new RegExp(`\\bfrom\\s+(?:my\\s+)?${w.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(t)) ?? "";
  const plan: PlanInput = {
    title: `Pay ${line.name}`,
    amount,
    due,
    dueKind,
    item: "",
    wallet,
    debtId: line.id,
    need: true,
    // Its own payment is held back already when the line has a due day (`planDebt.ts`).
    setAside: !line.scheduled,
    notes: "",
  };
  const hint = `Owed on ${line.name} now: ${formatMoney(line.owed)}${line.scheduled ? `; its next payment, ${formatMoney(line.scheduled.amount)}, is due ${formatMedium(line.scheduled.on)}` : ""}.`;
  return { kind: "later", plans: [plan], title: plan.title, amountSaid: amount !== null, dueSaid: true, hint, asked: ASKED.test(t) };
}
