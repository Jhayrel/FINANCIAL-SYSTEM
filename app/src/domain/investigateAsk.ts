/**
 * Recognising a request to find a difference, in the owner's own words.
 *
 *   "my maya balance is 30000, where's the rest?"
 *   "maya app says 30,000 but here it says 50,000"
 *   "I counted my cash, I only have 2000"
 *   "where did my 20k in gcash go"
 *   "hindi match ang gcash, 4500 sa app"
 *
 * What it gives back is the account, and either what the account really
 * holds or how much is missing, whichever the sentence said. A sentence that
 * names neither an account nor a mismatch is left alone: "where did I spend
 * the most" is a question about spending, not an investigation.
 */

import { addDays } from "./dates";
import { plainBalance } from "./balanceSaid";
import { shortNameOf } from "./readEntry";
import type { Centavos } from "./money";
import type { IsoDate } from "./types";

export interface InvestigateAsk {
  /** The account named, or empty when the sentence named none. */
  readonly account: string;
  /** What the account really holds, when the sentence said. */
  readonly actual: Centavos | null;
  /** How much is missing, when that is what the sentence said instead. Below zero when it said there is more than recorded. */
  readonly gap: Centavos | null;
  /** "Off by 15" says how far and not which way: `gap` is then only the size. */
  readonly either?: boolean | undefined;
  /** The last day it matched, when the sentence said: "yesterday it matched". */
  readonly matchedOn?: IsoDate | null | undefined;
}

const MONTH_INDEX = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Dates and percentages, which are not money: "100% match 2 days ago", "on sep 15". */
const NOT_MONEY =
  /\b\d+(?:\.\d+)?\s*%|\b\d+\s+days?\s+ago\b|\b20\d{2}-\d{2}-\d{2}\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?\b(?!\s*(?:k|,\d{3}))/gi;

/** The day it last matched, when the sentence says one. */
export function matchedOnIn(text: string, asOf: IsoDate): IsoDate | null {
  if (!/\b(match|matched|matches|matching|agreed|same|correct|right|balanced|tugma|tama)\b/i.test(text)) return null;
  if (/\b(yesterday|kahapon|last night)\b/i.test(text)) return addDays(asOf, -1);
  const ago = /\b(\d+)\s+days?\s+ago\b/i.exec(text);
  if (ago?.[1]) return addDays(asOf, -Number(ago[1]));
  if (/\blast week\b/i.test(text)) return addDays(asOf, -7);
  if (/\b(this morning|earlier today)\b/i.test(text)) return addDays(asOf, -1);
  const iso = /\b(20\d{2}-\d{2}-\d{2})\b/.exec(text);
  if (iso?.[1] && iso[1] < asOf) return iso[1];
  const named = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})\b/i.exec(text);
  if (named?.[1] && named[2]) {
    const month = MONTH_INDEX.indexOf(named[1].slice(0, 3).toLowerCase()) + 1;
    const day = `${asOf.slice(0, 4)}-${String(month).padStart(2, "0")}-${named[2].padStart(2, "0")}`;
    if (day < asOf) return day;
  }
  return null;
}

/** Words that say the figures do not agree, or ask to check them. */
const MISMATCH =
  /\b(extra money|more money than|have extra|has extra|got extra|more than (?:the |my )?(?:system|app|ledger|tracker)|less than (?:the |my )?(?:system|app|ledger|tracker)|where('?s| is| are| did| does| do)? (the )?(rest|remaining|difference|missing|balance|it go|they go|my money)|where did (my|the|it)|where('?s| is) my|missing|nawawala|nasaan|doesn'?t match|don'?t match|not match(ing)?|hindi (match|tugma)|mismatch|discrepanc\w*|reconcile|reconciliation|investigate|investigation|find (the|my) (difference|missing)|balance is (off|wrong|different)|does(?:n'?t| not) balance|not balanced|off by|wrong balance|do(?:es)?(?:n'?t| not) (?:add up|tally)|(?:is|are)(?:n'?t| not) (?:adding up|tallying)|unaccounted|lost money|check my balance|different (from|than) (the )?(app|bank|system)|(fix|correct|adjust|update|ayusin|itama)\s+(my |the |ang )?([a-z]+ ){0,2}?(balance|balances)|balance (fix|correction)|my balance is (now )?(wrong|off|incorrect)|why (?:is |are )?(?:it'?s |its |it |my |the )?(?:\w+ )?(?:different|not the same|off)|not the same (?:as|with) (?:the )?(?:app|system|ledger|here)|bakit (?:iba|hindi|kulang|sobra)|di tugma|kulang (?:ng|ang)|sobra (?:ng|ang))\b/i;

/**
 * A balance said for an account: "my balance is", "the balance now", "check
 * my balance", and, with one figure and the account named, "balance maya
 * 6000", "maya is 6000 now", "I have 6000 left in maya" (5 October 2026: the
 * owner wants a balance told to be looked into however it is worded).
 */
const BALANCE_SAID =
  /\b(?:my|the)\b[^.]{0,40}\bbalance\b[^.]{0,40}?\b(?:is|now|are|=|should be)\b|\bbalance\b[^.]{0,30}\b(?:look|check|compare|see)\b|\b(?:look|check|compare)\b[^.]{0,40}\bbalance\b|\bbalance\s+(?:of\s+|in\s+|sa\s+|ng\s+)?[a-z][a-z ()]{1,30}?\s*(?:is\s+|=\s*|:\s*)?(?:₱|php\s*)?\d|\b(?:is|are|has|have|holds?)\s+(?:only\s+|just\s+)?(?:₱|php\s*)?\d[\d,.]*k?\s*(?:now|na lang|left|remaining|today)\b|\bnow\s+(?:has|have|holds?|is|at)\s+(?:only\s+|just\s+)?(?:₱|php\s*)?\d|\b(?:left|remaining)\s*(?:is\s+)?(?:₱|php\s*)?\d|\b(?:is|are|has|have|holds?)\s+(?:₱|php\s*)?\d[\d,.]*k?\s+(?:only|lang|na lang)\b|(?:₱|php\s*)?\d[\d,.]*k?\s+(?:lang|na lang)\s+(?:ang\s+)?(?:laman|natira|natitira|ang)\b|\bnasa\s+(?:₱|php\s*)?\d[\d,.]*k?\s+(?:lang|na lang)\b|\b(?:on|in)\s+hand\b[^.]{0,20}\d|\d[\d,.]*k?\s+(?:on|in)\s+hand\b/i;

/** Words saying a figure is what the account really holds. */
const REAL = /\b(balance|really|actual|actually|only have|i have|counted|count|in my (bank|account|wallet)|bank says|app says|sa app|on the app|in the app|left|remaining|holds|has)\b/i;

/** Words saying a figure is what this app shows. */
const HERE =
  /\b(here|this app|the system|my system|system(?=\s*(?:says?|shows?|is|has|:|=)?\s*(?:₱|php\s*)?\d)|tracking|tracker|ledger|database|in the system|it says here|you say|you show|app shows here)\b/i;

const MONTH = /\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\b/i;

const FIGURE = /(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*(k|m)?\b/gi;

function figuresIn(text: string): { value: Centavos; index: number; end: number }[] {
  const out: { value: Centavos; index: number; end: number }[] = [];
  for (const m of text.matchAll(FIGURE)) {
    const raw = m[1];
    if (!raw) continue;
    // A year beside a month, or after "in" or "since", is a date, not money.
    const before = text.slice(Math.max(0, (m.index ?? 0) - 12), m.index ?? 0);
    const dated = MONTH.test(text) || /\b(in|since|year|of)\s*$/i.test(before);
    if (/^(19|20)\d{2}$/.test(raw) && dated && !m[0].includes("₱") && !/php/i.test(m[0]) && !m[2]) continue;
    const [pesos = "0", cents = ""] = raw.replace(/,/g, "").split(".");
    let value = Number(pesos) * 100 + Number((cents + "00").slice(0, 2));
    if (m[2]?.toLowerCase() === "k") value *= 1_000;
    if (m[2]?.toLowerCase() === "m") value *= 1_000_000;
    if (value > 0) out.push({ value, index: m.index ?? 0, end: (m.index ?? 0) + m[0].length });
  }
  return out;
}

/**
 * A figure that is how far out the account is, and which way: "short by 15",
 * "kulang ng 15", "there is 180 extra in gcash". Read as what the account
 * holds, "wallet a is off by 15" was answered with an account holding
 * ₱15.00 (23 December 2026).
 *
 * Money short for something ("short by 200 for the rent"), money to be moved
 * ("add 500 more to maya") and one time set against another ("200 more than
 * july") are other subjects.
 */
function outBy(text: string, figure: { value: Centavos; index: number; end: number }): { gap: Centavos; either: boolean } | null {
  if (/^\s*(?:please\s+|pls\s+|can\s+you\s+)?(?:add|put|move|transfer|send|save|pay|spend|set|make|give|lend|borrow|withdraw|deposit|plan|remind)\b/i.test(text)) return null;
  if (/\bthan\s+(?:last|the\s+(?:last|previous|usual|month)|usual|normal|before|yesterday|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*)\b/i.test(text) || /\b(?:if|what\s+if)\b/i.test(text)) return null;
  const before = text.slice(Math.max(0, figure.index - 28), figure.index).replace(/(?:₱|php)\s*$/i, "");
  const after = text.slice(figure.end, figure.end + 40);
  if (/^\s*(?:pesos?|php)?\s*(?:short|more|less|extra|missing)?\s*(?:for|para|to\s+(?:pay|buy|cover|reach))\b/i.test(after)) return null;
  const by = String.raw`(?:\s+(?:by|of|ng|ang|na))?\s*$`;
  const than = String.raw`^\s*(?:pesos?|php)?\s*(?:ang\s+|na\s+)?`;
  const less = String.raw`(?:short|lacks?|lacking|kulang|missing|less|nawawala)`;
  const more = String.raw`(?:more|extra|over|excess|sobra|labis)`;
  const read = (pattern: string, where: string): boolean => new RegExp(pattern, "i").test(where);
  if (/\b(?:off|out|wrong|different|differs?|mali)\s+(?:by|ng)\s*$/i.test(before)) return { gap: figure.value, either: true };
  if (read(String.raw`\b${less}${by}`, before) || read(String.raw`${than}${less}\b`, after)) return { gap: figure.value, either: false };
  if (read(String.raw`\b${more}${by}`, before) || read(String.raw`${than}${more}\b`, after)) {
    const why = /\b(?:why|bakit|there(?:'?s|\s+is|\s+are)|may|extra|excess|sobra|labis)\b|\bthan\s+(?:the\s+|my\s+|it\s+)?(?:system|app|ledger|recorded|here|says)\b/i;
    // "Why did I spend 200 more in cash" is about the spending.
    if (/\b(?:spen[dt]|spending|paid|pay(?:ing)?|b[ou]y|bought|earn(?:ed)?|gumastos|nagastos)\b/i.test(text)) return null;
    return why.test(text) || MISMATCH.test(text) ? { gap: -figure.value, either: false } : null;
  }
  return null;
}

/** Words that only carry a balance told: nothing bought, nobody paid, nothing asked. */
const ONLY_TELLING =
  /^(?:my|the|ang|ng|sa|yung|is|are|it'?s|its|now|really|actually|only|just|has|have|holds?|got|should|supposed|dapat|to|be|in|on|at|of|for|app|bank|says?|shows?|showing|left|natira|lang|na|pa|ngayon|today|currently|current|actual|real|true|balance|pesos?|php|there|amount|hand|account|wallet|money|and|right)$/i;
const TELLS = /\b(?:is|has|holds?|says?|shows?|should|supposed|dapat|app|actual|actually|real|really|left|natira|only|lang|balance|on\s+hand)\b/i;

/** "gcash 145 in the app", "wallet a should be 1190": the account, one figure, and only words that tell a balance. */
function onlyTells(text: string, account: string, figure: { index: number; end: number }): boolean {
  if (/\?/.test(text) || !TELLS.test(text)) return false;
  const name = new Set(account.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
  const rest = `${text.slice(0, figure.index)} ${text.slice(figure.end)}`.toLowerCase().split(/[^a-z0-9']+/).filter(Boolean);
  return rest.every((w) => name.has(w) || ONLY_TELLING.test(w));
}

/** "my savings", "savings account", "ipon": the one account named for savings, when there is exactly one. */
export function savingsIn(text: string, accounts: readonly string[]): string {
  if (!/\b(?:savings?|ipon)\b/i.test(text)) return "";
  const saving = accounts.filter((a) => /\bsavings?\b/i.test(a));
  return saving.length === 1 ? saving[0]! : "";
}

/** "My real balance is 500", with nothing between that says what of: never a budget's, a debt's or a card's. */
const OWN_BALANCE =
  /^\s*(?:(?:wait|no|but|so|ok(?:ay)?|actually|hmm+|sorry)[\s,.!]+)*(?:my|the)\s+(?:(?:real|original|actual|current|new|true|right|correct|exact|latest)\s+)*(?:account\s+)?balance\s+(?:now\s+|today\s+)?(?:is|was|should\s+be|=)\s+(?:really\s+|actually\s+|only\s+|just\s+)?(?:₱|php\s*)?\d/i;

/** "In my real wallet", "sa pitaka ko": the one carried in a pocket is the cash one, when there is one. */
function pocketIn(text: string, accounts: readonly string[]): string {
  if (!/\b(?:in|inside|sa)\s+(?:my\s+|the\s+|aking\s+)?(?:(?:real|actual|physical|own)\s+wallet|pitaka|purse|pocket)\b/i.test(text)) return "";
  const cash = accounts.filter((a) => /^(?:cash|pera|cash on hand)$/i.test(a.trim()));
  return cash.length === 1 ? cash[0]! : "";
}

/** The account a sentence names: the longest name first, whole words only. */
function accountIn(text: string, accounts: readonly string[]): string {
  const own = new Set(accounts.map((a) => a.toLowerCase()));
  // "What I owe Wallet Credit" names the lender, never the wallet whose name it starts with.
  const flat = ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `.replace(/ ([a-z0-9]+) (?:credit|loan) /g, (all, word: string) => (own.has(word) && !own.has(all.trim()) ? " " : all));
  for (const name of [...accounts].sort((a, b) => b.length - a.length)) {
    const needle = name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (needle && flat.includes(` ${needle} `)) return name;
    // "maya bank" for "Maya Bank (Personal savings)", not the wallet "Maya" inside it.
    const short = shortNameOf(name, accounts);
    if (short && (flat.includes(` ${short} `) || flat.includes(` ${short}s `))) return name;
  }
  return "";
}

/**
 * "maya" names the wallet Maya, and is also the first word of "Maya Bank
 * (Personal savings)". The owner, 5 October 2026, three messages into talking
 * about interest in Maya Bank: "my real balance in my maya is" and a figure.
 * It was checked against the Maya wallet, two thousand pesos apart, with an
 * offer to book that as spending; Maya Bank held within a peso of it.
 *
 * So when the word is shared, the account the conversation is about wins,
 * and failing that the one whose recorded balance is nearest the figure.
 */
export function sharedWord(
  named: string,
  accounts: readonly string[],
  figure: Centavos | null,
  recorded: (account: string) => Centavos,
  inContext?: string,
): string {
  const word = ` ${named.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
  const rivals = accounts.filter((a) => a !== named && ` ${a.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `.includes(word));
  if (rivals.length === 0) return named;
  /*
   * The account talked about just before, unless the figure plainly says
   * otherwise: "My real maya balance is" a figure a little off what the Maya
   * wallet holds, straight after a balance told for Maya Bank, was checked
   * against Maya Bank, thousands away (owner, 30 November 2026). Plainly:
   * under half as far from the account named. A figure far from both stays
   * with the account talked about (7 October 2026).
   */
  const near = (a: string): number => (figure === null ? 0 : Math.abs(recorded(a) - figure));
  if (inContext && rivals.includes(inContext) && (figure === null || near(named) * 2 >= near(inContext))) return inContext;
  if (figure === null) return named;
  const off = (a: string): number => Math.abs(recorded(a) - figure);
  const nearest = rivals.reduce((best, a) => (off(a) < off(best) ? a : best), rivals[0] as string);
  /*
   * Only a clear winner: within a tenth of the named account's distance, and
   * near the figure itself. "My cash is 300" took "Extra Cash", holding
   * ₱0.00, over Cash: nearer, but nothing like the figure (9 November 2026).
   */
  return off(nearest) * 10 < off(named) && off(nearest) * 10 <= figure ? nearest : named;
}

/**
 * Read it, or return null when it is not a request to find a difference.
 *
 * `recorded` is what the ledger says each account holds, so that when a
 * sentence quotes both figures the one that matches the ledger is taken as
 * the ledger's and the other as the account's.
 */
export function readInvestigateAsk(
  said: string,
  accounts: readonly string[],
  recorded: (account: string) => Centavos,
  asOf?: IsoDate,
  /**
   * The account the conversation is about when the sentence names none: the
   * one a screenshot just read moved. "wait my original balance is 240.50",
   * straight after a Maya history, is Maya's (2 October 2026).
   */
  inContext?: string,
): InvestigateAsk | null {
  const text = plainBalance(said, accounts, recorded);
  // "My mom left 2000 cash with me" is her money, handed over: nobody counted a wallet (23 December 2026).
  if (/\b(?:left|entrusted)\b[^.?]{0,60}\b(?:with|to)\s+me\b/i.test(said)) return null;
  const matchedOn = asOf ? matchedOnIn(said, asOf) : null;
  const named = accountIn(text, accounts) || savingsIn(text, accounts) || pocketIn(text, accounts);
  const figuresSaid = figuresIn(text.replace(NOT_MONEY, (m) => " ".repeat(m.length)));
  const account = named
    ? sharedWord(named, accounts, figuresSaid.length === 1 ? (figuresSaid[0]?.value ?? null) : null, recorded, inContext)
    : inContext && accounts.includes(inContext) && figuresSaid.length === 1 && BALANCE_SAID.test(text)
      ? inContext
      : "";
  const figures = figuresSaid;
  const mismatch = MISMATCH.test(text);
  /*
   * Two figures and no account named ("my current balance in wallet is 1500
   * but here in the system its 4500"): the account is the one the ledger
   * holds one of them for, to the peso. The other is what it really holds.
   */
  if (!account && figures.length >= 2 && (mismatch || HERE.test(text))) {
    /*
     * A figure said to be the app's is the ledger's one, and only that one
     * says whose account it is: "my balance is 1200 but here in the system it
     * is 4500" was read off a savings account that happened to hold 1,200.00,
     * and the two figures changed places (24 December 2026 replay).
     */
    const appFigure = figures.find((f) => HERE.test(text.slice(Math.max(0, f.index - 30), f.index)));
    const owner = accounts.find((a) => (appFigure ? [appFigure] : figures).some((f) => Math.abs(recorded(a) - f.value) <= 100));
    if (owner) {
      const ledgerFigure = figures.find((f) => Math.abs(recorded(owner) - f.value) <= 100)!;
      const other = figures.find((f) => f !== ledgerFigure && f.value !== ledgerFigure.value);
      if (other) return { account: owner, actual: other.value, gap: null, ...(matchedOn ? { matchedOn } : {}) };
    }
    /*
     * No account holds either figure: the one not said to be the app's is
     * what the account holds, and which account it is gets asked next. It
     * was read as a spending entry for the first figure (9 November 2026).
     */
    const appSays = figures.find((f) => HERE.test(text.slice(Math.max(0, f.index - 30), f.index)));
    const told = figures.find((f) => f !== appSays && (!appSays || f.value !== appSays.value));
    if (appSays && told) return { account: "", actual: told.value, gap: null, ...(matchedOn ? { matchedOn } : {}) };
  }
  const when = matchedOn ? { matchedOn } : {};
  // "Wait, my original balance is 240.50", with no account said or talked about: which one is asked next (24 December 2026 replay).
  if (account === "" && figures.length === 1 && OWN_BALANCE.test(text) && text.trim().split(/\s+/).length <= 14) return { account: accounts.length === 1 ? accounts[0]! : "", actual: figures[0]!.value, gap: null, ...when };
  if (account !== "" && figures.length === 1) {
    const out = outBy(text, figures[0]!);
    if (out) return { account, actual: null, gap: out.gap, ...(out.either ? { either: true } : {}), ...when };
  }
  /*
   * "Cash on hand is 480 not 500", "it is not 500 but 480": the figure that
   * is not the ledger's own is what the account holds.
   */
  if (account !== "" && figures.length === 2) {
    const [one, two] = [figures[0]!, figures[1]!];
    const between = text.slice(one.end, two.index);
    const own = (f: { value: Centavos }): boolean => Math.abs(f.value - recorded(account)) <= 100;
    if (/^\s*(?:pesos?\s*)?,?\s*(?:and\s+|but\s+)?(?:not|hindi|instead\s+of|rather\s+than)\s*$/i.test(between) && own(two)) return { account, actual: one.value, gap: null, ...when };
    if (/\bnot\s*$/i.test(text.slice(0, one.index)) && /^\s*(?:pesos?\s*)?,?\s*(?:but|kundi|it'?s)\s*(?:only\s*)?$/i.test(between) && own(one)) return { account, actual: two.value, gap: null, ...when };
  }
  // "Don't count bills" leaves something out of a sum: nobody counted a wallet (28 December 2026).
  const counted = /\b(counted|count|bilang|binilang)\b/i.test(text.replace(/\b(?:don'?t|do\s+not|not|never|without|huwag|wag)\s+(?:mo\s+)?(?:counted|counting|count|bilang\w*)\b/gi, " ")) && account !== "";
  /*
   * "maya app says 30,000 but here it says 50,000": two figures set against
   * each other. Cash has no app of its own, so for cash "the app says" is
   * this one ("cash on hand 500 but app says 800").
   */
  const cashLike = /(^|[^a-z])cash([^a-z]|$)/i.test(account);
  const hereSaid = HERE.test(text) || (cashLike && /\b(?:the\s+)?app\s+(?:says|shows|has)\b/i.test(text));
  const contrasted = account !== "" && figures.length >= 2 && hereSaid && /\b(app|bank|says|shows|balance|only|but|hand|actual|actually|real|really)\b/i.test(text);

  /*
   * "My new balance in maya bank is 1533.83 can you look because there's
   * some interest added" (27 September 2026): a balance said for an account
   * is a request to compare it, with no word of a mismatch needed. It was
   * read as a debt movement of ₱1,533.83 on Maya Credit instead.
   */
  /*
   * "My cash is (a figure) how much I spent minus to the current balance" (owner, 1
   * December 2026): an account said to hold a figure, with no word for a
   * balance, went to the model, which said Cash matched the ledger.
   */
  // "My gcash limit is 50000": a figure of the account's, and not what it holds.
  const held = /\b(?:limit|goal|target|maximum|minimum)\b/i.test(text) ? null : /\b(?:my|the|ang)\s+([a-z][a-z ()]{1,30}?)\s+(?:is|are|has|holds?|=)\s+(?:now\s+|only\s+|just\s+|really\s+|actually\s+)?(?:₱|php\s*)?\d/i.exec(text);
  // And it is the account that holds it: "my salary is 14500 in wallet b" is pay, not a balance (23 December 2026).
  const heldSaid = held !== null && (accountIn(held[1]!, accounts) !== "" || /\b(?:wallet|account|bank|balance|money|pera|savings?|ipon)\b/i.test(held[1]!));
  const claimed = account !== "" && figures.length === 1 && (BALANCE_SAID.test(text) || heldSaid || onlyTells(text, account, figures[0]!));

  // "my wallet is 1500 only": a balance told for an account not named; which one is asked next.
  const unnamed =
    account === "" &&
    figures.length === 1 &&
    /\b(?:my|the|ang)\s+(?:wallet|e-?wallet|account|bank|pera)\b/i.test(text) &&
    (BALANCE_SAID.test(text) || /^\s*(?:my|the|ang)\s+(?:wallet|e-?wallet|account|bank|pera)\s+(?:only\s+)?(?:has|have|holds?|is)\s+(?:only\s+|just\s+)?(?:₱|php\s*)?\d[\d,.]*\s*[.!]*$/i.test(text));
  if (unnamed) return { account: "", actual: figures[0]!.value, gap: null, ...(matchedOn ? { matchedOn } : {}) };
  if (!mismatch && !counted && !contrasted && !claimed) return null;
  // "where did I spend the most" names no account and no figure: not this.
  // "fix my balance" (owner's chat, 1 November 2026) asks for it too: which account, and what it holds, come next.
  if (!account && figures.length === 0 && !/\b(reconcile|investigate|mismatch|discrepanc\w*|doesn'?t match|hindi match|(?:fix|correct|adjust|ayusin|itama)\s+(?:my |the |ang )?(?:[a-z]+ ){0,2}?balances?|balance is (?:now )?(?:wrong|off|incorrect))\b/i.test(text)) {
    return null;
  }

  if (figures.length === 0) return { account, actual: null, gap: null, ...(matchedOn ? { matchedOn } : {}) };

  if (figures.length >= 2 && account) {
    const ledger = recorded(account);
    // The figure that is the ledger's own, to the peso, is not the one the account holds.
    const ledgerFigure = figures.find((f) => Math.abs(f.value - ledger) <= 100);
    // Failing that, the one said to be this app's: "here it says 50,000", read before the figure only.
    const saysHere = (before: string): boolean => HERE.test(before) || (cashLike && /\bapp\s+(?:says|shows|has)\s*(?:₱|php\s*)?$/i.test(before.trimEnd()));
    const hereFigure = ledgerFigure ?? figures.find((f) => saysHere(text.slice(Math.max(0, f.index - 30), f.index)));
    /*
     * Of the rest, the one nearest the ledger's. A balance is near what the
     * ledger says; a difference is small. "₱6.25 interest was added
     * (1,533.83 - 1,527.58)" took ₱6.25 for the balance of the account.
     */
    const others = hereFigure ? figures.filter((f) => f !== hereFigure && f.value !== hereFigure.value) : [];
    const nearest =
      ledgerFigure && others.length > 1
        ? [...others].sort((a, b) => Math.abs(a.value - ledger) - Math.abs(b.value - ledger))[0]
        : others[0];
    const actual = nearest ?? figures[0]!;
    return { account, actual: actual.value, gap: null, ...(matchedOn ? { matchedOn } : {}) };
  }

  const only = figures[0]!;
  const around = text.slice(Math.max(0, only.index - 40), only.index + 30);
  // "where did my 20k go": the figure is what is missing, not what is there.
  if (/\bwhere\b/i.test(text) && !REAL.test(around) && account) {
    return { account, actual: null, gap: only.value, ...(matchedOn ? { matchedOn } : {}) };
  }
  if (/\bwhere did (my|the) \S+ (go|went)|\bmissing\b|nawawala/i.test(text) && !REAL.test(around)) {
    return { account, actual: null, gap: only.value, ...(matchedOn ? { matchedOn } : {}) };
  }
  return { account, actual: only.value, gap: null, ...(matchedOn ? { matchedOn } : {}) };
}

/**
 * Two balances set against each other in one message: "the balance here is
 * 5000 but in my real wallet is 4100, count how much I spent". The words after
 * it are how to put it right, never a question of their own: it was answered
 * with what was spent on one kind (24 December 2026 replay).
 */
export function setsBalancesApart(text: string): boolean {
  const figures = text.match(/(?:₱|php\s*)?\d[\d,]*(?:\.\d{1,2})?/gi) ?? [];
  return (
    figures.length >= 2 &&
    /\b(?:but|while|vs\.?|versus|instead\s+of|yet|however|pero)\b/i.test(text) &&
    /\b(?:balances?|system|app|ledger|here)\b/i.test(text) &&
    /\b(?:real|actual|actually|physical|in\s+my\s+(?:hand|wallet|pocket)|counted|bank\s+says)\b/i.test(text)
  );
}
