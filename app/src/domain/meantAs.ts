/**
 * The same question in other words: ones the app answers in full, asked in
 * a way no reader knew.
 *
 * Asked on 28 December 2026: "how much is in my savings" got what could be
 * set aside, "did my spending go down" drew "Spending on Down", "3 tips to
 * save money" was read as a goal of ₱3.00, and "what happens if I spend 500
 * today" said "The happens, once". Each is a question answered well in its
 * plain form, so the plain form is what is asked; their own words stay in
 * the chat. Only whole questions are read: one word never decides it.
 */

import { askedInFilipino } from "./filipinoAsk";
import { figuresAt } from "./entryRuns";
import { workedEntry } from "./entrySums";
import { withoutLeftOver } from "./saidNow";

const esc = (w: string): string => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const FIG = String.raw`((?:₱|php\s*)?\d[\d,]*(?:\.\d{1,2})?\s*k?)(?:\s*pesos?)?`;
const COMING_DAY = String.raw`(?:(?:on|this|next|by|in|sa|every)\s+\S.*|tomorrow|bukas|later|soon|tonight|mamaya)`;
/** Not an entry with a price: what is planned, limited or owed has its own place to be changed. */
const NOT_AN_ENTRY = /\b(?:budget|limit|allocation|ceiling|cap|goal|target|plan|balance|due|deadline|loan|debt|credit|wallet|account|total|date|day|name|title)\b/i;

/** Change from a payment, said after it: what was paid, what for, and what came back. It asked what kind of income the change was. */
export function changeBack(said: string): { readonly paid: string; readonly what: string; readonly back: string } | null {
  const text = said.trim().replace(/\s+/g, " ").replace(/[.!\s]+$/, "");
  const after = new RegExp(String.raw`^(?:i\s+)?(?:got|received|was\s+given|they\s+gave\s+me)\s+${FIG}\s*(?:(?:in|as|of)\s+)?(?:change|sukli)?\s*(?:back\s+)?(?:from|out\s+of|on)\s+(?:the|my)\s+${FIG}\s*(?:that\s+)?(?:i\s+)?(?:paid|gave|used|spent)\s+(?:for|on|sa)\s+(?:the\s+|my\s+)?([a-z][a-z ]{1,30})$`, "i").exec(text);
  if (after) return { paid: after[2]!.trim(), what: after[3]!.trim(), back: after[1]!.trim() };
  const inOrder = new RegExp(String.raw`^(?:i\s+)?(?:paid|gave)\s+${FIG}\s+(?:for|sa)\s+(?:the\s+|my\s+)?([a-z][a-z ]{1,30}?)\s*,?\s+(?:(?:and|then|but)\s+)?(?:i\s+)?(?:got|received|they\s+gave\s+me)\s+${FIG}\s+back$`, "i").exec(text);
  return inOrder ? { paid: inOrder[1]!.trim(), what: inOrder[2]!.trim(), back: inOrder[3]!.trim() } : null;
}

/**
 * Something told rather than asked, in a form no reader knew (30 December
 * 2026): "I will be paid 3000 on Friday" asked which account it came out
 * of, "my salary 5000 will arrive on Friday" made a card dated the Friday
 * before, and "the lunch I added yesterday should be 95 not 85" added a
 * second lunch.
 */
function toldAs(text: string, accounts: readonly string[]): string | null {
  const day = new RegExp(String.raw`^(?:i|we)\s*(?:will|'ll|(?:am|'m|are|'re)\s+(?:going\s+to|gonna)|gonna)\s+(?:be|get)\s+paid\s+${FIG}\s*(${COMING_DAY})?$`, "i").exec(text);
  if (day) return `i will receive ${day[1]!.trim()}${day[2] ? ` ${day[2]}` : ""}`;
  const comes = new RegExp(String.raw`^(?:(?:my|the)\s+)([a-z][a-z ]{1,24}?)\s+(?:of\s+)?${FIG}\s+(?:will\s+(?:arrive|come(?:\s+in)?|be\s+(?:here|in|sent|released|given))|is\s+(?:coming|arriving|due\s+to\s+arrive)|comes(?:\s+in)?|arrives|darating)\s+(${COMING_DAY})$`, "i").exec(text);
  if (comes && !NOT_AN_ENTRY.test(comes[1]!)) return `i will receive my ${comes[1]!.trim()} ${comes[2]!.trim()} ${comes[3]}`;

  // "Had lunch with Ana 400, she paid half": bought, as "bought lunch with Ana 400, she paid half" is read.
  const ate = /^(?:(?:i|we)\s+)?(?:just\s+)?had\s+((?:an?\s+|some\s+|our\s+)?[a-z][^?]*\d[^?]*?\b[a-z]+\s+(?:paid|covered)\s+(?:for\s+)?half\b.*)$/i.exec(text);
  if (ate && !/\bhad\s+(?:to|no|been)\b/i.test(text)) return `bought ${ate[1]!.trim()}`;

  // "I was charged 15 by Wallet A for the transfer": a fee that left Wallet A. It made a plan to move PHP 15.00 (1 January 2027 sweep).
  const by = new RegExp(String.raw`^(?:i\s+(?:was|got)\s+|was\s+|got\s+|na-?)charged\s+(?:an?\s+(?:extra\s+)?)?${FIG}(\s+(?:twice|again))?\s+(?:by|from|sa|ng)\s+(?:my\s+)?(.+?)\s+(?:for|sa|as)\s+(?:the\s+|a\s+|my\s+)?(?:bank\s+|money\s+)?(transfer|withdrawal|withdraw|cash[\s-]?(?:in|out)|sending|transaction)(?:\s+fee)?((?:\s+(?:yesterday|today|on\s+.+))?)$`, "i").exec(text);
  const charger = by ? accounts.find((a) => a.trim().toLowerCase() === by[3]!.trim().toLowerCase()) : undefined;
  if (by && charger) return `paid ${by[1]!.trim()}${by[2] && /twice/i.test(by[2]) ? " twice" : ""} ${/withdraw/i.test(by[4]!) ? "withdrawal" : "transfer"} fee from ${charger}${by[5] ?? ""}`;

  // "I used my Pay Later to buy medicine 450": bought with it. It opened a debt card asking what the 450 did.
  const used = /^(?:i\s+)?(?:just\s+)?used\s+(my\s+)?([a-z][a-z ]{0,24}?\s*(?:credit(?:\s+(?:card|line))?|card|loan|paylater|pay\s+later))\s+(?:to\s+(?:buy|pay\s+for|pay|get|order)|for|on|in\s+buying|in\s+paying)\s+(?:the\s+|my\s+|some\s+)?(.*\d.*)$/i.exec(text) ?? /^(?:i\s+)?(?:just\s+)?used\s+(my\s+)(credit)\s+(?:to\s+(?:buy|pay\s+for|pay|get|order)|for|on)\s+(?:the\s+|my\s+|some\s+)?(.*\d.*)$/i.exec(text);
  if (used && !/\b(?:debts?|loan|credit|utang)\b/i.test(used[3]!)) return `bought ${used[3]!.trim()} using ${used[1] ? "my " : ""}${used[2]!.trim()}`;

  // "Returned the shoes and got 1200 back in Wallet B": a refund, called by what was returned.
  const back0 = new RegExp(String.raw`^(?:i\s+)?(?:returned|sent\s+back|refunded|cancelled|canceled)\s+(?:the\s+|my\s+|a\s+)?([a-z][a-z ]{1,30}?)\s*,?\s+(?:and\s+|then\s+|so\s+(?:i\s+)?)?(?:i\s+)?(?:got|received|was\s+(?:refunded|given)|they\s+(?:gave|refunded|sent|returned)(?:\s+me)?)\s+(?:back\s+)?${FIG}\s*(?:back|refund(?:ed)?)?\b\s*(.*)$`, "i").exec(text);
  if (back0 && !/\d/.test(back0[3] ?? "")) return `got ${back0[2]!.trim()} refund for ${back0[1]!.trim()}${back0[3]?.trim() ? ` ${back0[3].trim()}` : ""}`;

  // Part of what is owed, given back: "Dan gave me 400 of the 1000 he owes me", "I gave Dan 400 of the 1000 I owe him".
  const theirs = new RegExp(String.raw`^((?:my\s+)?[a-z][a-z'-]*(?:\s+[a-z][a-z'-]*)?)\s+(?:just\s+|already\s+)?(?:gave|paid|sent|handed|returned|gcashed)\s+(?:me\s+)?(?:back\s+)?${FIG}\s+(?:out\s+)?(?:of|from)\s+(?:the|his|her|their|my)\s+${FIG}\s+(?:that\s+)?(?:(?:he|she|they)\s+(?:still\s+)?(?:owes?|owed|borrowed)(?:\s+(?:to\s+|from\s+)?me)?|(?:debt|utang|loan))(\s+.*)?$`, "i").exec(text);
  if (theirs && !/^(?:i|we|it|he|she|they)\b/i.test(theirs[1]!)) return `${theirs[1]!.trim()} paid me back ${theirs[2]!.trim()}${theirs[4] ? ` ${theirs[4].trim()}` : ""}`;
  const mine = new RegExp(String.raw`^i\s+(?:just\s+|already\s+)?(?:gave|paid|sent|handed|returned|gcashed)\s+((?:my\s+)?[a-z][a-z'-]*)\s+(?:back\s+)?${FIG}\s+(?:out\s+)?(?:of|from)\s+(?:the|my)\s+${FIG}\s+(?:that\s+)?i\s+(?:still\s+)?(?:owe|owed|borrowed)(?:\s+(?:to\s+|from\s+)?(?:him|her|them))?(\s+.*)?$`, "i").exec(text);
  if (mine) return `i paid ${mine[1]!.trim()} back ${mine[2]!.trim()}${mine[4] ? ` ${mine[4].trim()}` : ""}`;

  // "Food 120, no wait make it 150 cash": one new entry with its last figure. It offered to change a food entry of 120 from months before.
  const last = new RegExp(String.raw`^(?!(?:please\s+|pls\s+)?(?:change|edit|update|fix|set|make|correct|delete|remove|move)\b)([^#]*?[a-z][^#]*?)[\s,.;]+(?:no\s+wait|wait\s+no|wait|i\s+mean|sorry|oops|scratch\s+that|actually|ay)[\s,.]+(?:no[\s,.]+)?(?:make\s+(?:it|that)|change\s+(?:it|that)\s+to|(?:it|that)(?:'s|\s+(?:was|is|should\s+be)))\s+${FIG}(?:\s+.*)?$`, "i").exec(text);
  if (last && figuresAt(last[1]!).length === 1) {
    const one = workedEntry(text);
    if (one.notes.length > 0 && figuresAt(one.text).length === 1) return one.text;
  }

  // Change that came back: "got 200 change back from the 500 I paid for lunch".
  const back = changeBack(text);
  if (back) return `paid ${back.paid} for ${back.what}, got ${back.back} change`;

  // What it holds, against what the app says it does.
  const app = String.raw`(?:the\s+|your\s+|this\s+)?(?:app|system|ledger|website|site|record|here|you)(?:\s+(?:here|still|only))*`;
  const holds = new RegExp(String.raw`^(?:my\s+|the\s+)?(.+?)(?:\s+(?:balance|account|wallet|app))*\s+(?:is|says|has|shows)\s+(?:only\s+|really\s+|actually\s+)?${FIG}\s*,?\s*(?:but|while|and|yet)\s+(?:in\s+|on\s+)?${app}\s*,?\s*(?:it\s+)?(?:says?|shows?|has|is|thinks?|recorded)\s+(?:it\s+is\s+|it\s+has\s+)?${FIG}$`, "i").exec(text);
  const other = holds ? null : new RegExp(String.raw`^(?:in\s+|on\s+)?${app}\s*,?\s*(?:it\s+)?(?:says?|shows?|has|thinks?)\s+${FIG}\s*,?\s*(?:but|while|and|yet)\s+(?:my\s+|the\s+)?(.+?)(?:\s+(?:balance|account|wallet))*\s+(?:is|says|has|shows)\s+(?:only\s+|really\s+|actually\s+)?${FIG}$`, "i").exec(text);
  const named = (holds?.[1] ?? other?.[2] ?? "").trim().toLowerCase();
  const account = named ? accounts.find((a) => a.toLowerCase() === named) : undefined;
  if (account) return `${account} says ${(holds?.[2] ?? other?.[3] ?? "").trim()}`;

  // A saved entry put right with no verb. A price "not" another, or one said to be added, is an entry; "the budget should be 500" is not.
  const right = new RegExp(String.raw`^(?:the|my|that|yung|ung)\s+(.+?)\s+(?:(?:that\s+)?i\s+(?:just\s+|have\s+)?(added|entered|recorded|logged|saved|put(?:\s+in)?|typed)\s+)?((?:last\s+\w+|yesterday|today|earlier|kanina|kahapon|(?:on|from|this)\s+\S+(?:\s+\d{1,2})?)\s+)?(?:should\s+(?:be|have\s+been)|must\s+be|was\s+(?:really|actually|supposed\s+to\s+be)|dapat)\s+(?:only\s+)?${FIG}(?:\s*,?\s*(?:and\s+)?(?:not|instead\s+of|rather\s+than|hindi)\s+${FIG})?$`, "i").exec(text);
  if (right && (right[2] || right[5]) && !NOT_AN_ENTRY.test(right[1]!) && !/[#\d]/.test(right[1]!)) return `change the ${right[1]!.trim()}${right[5] ? ` ${right[5].trim()}` : ""}${right[3] ? ` ${right[3].trim()}` : ""} to ${right[4]!.trim()}`;

  // "Sorry wrong amount, it was 120": the one just talked about.
  const wrong = new RegExp(String.raw`^(?:(?:sorry|oops|wait|no|ay|hala)[\s,.!]*)*(?:(?:that'?s|that\s+(?:is|was)|i\s+(?:put|typed|entered)|mali|it'?s)\s+)?(?:the\s+|a\s+|an\s+|ang\s+)?(?:wrong|incorrect|mali(?:\s+(?:ang|yung))?)\s*(?:amount|price|figure|number|total)?[\s,.:;]+(?:(?:it|that)(?:'s|\s+(?:was|is|should\s+be|should\s+have\s+been))|should\s+be|dapat)\s+(?:only\s+|really\s+|actually\s+)?${FIG}$`, "i").exec(text);
  if (wrong) return `it should be ${wrong[1]!.trim()}`;

  // "Bought rice 250 and still have 100": what is still in hand is no part of the entry.
  const bare = withoutLeftOver(text);
  if (bare !== text) return bare;
  return null;
}

const MONTH_SAID = String.raw`(?:(?:in\s+|last\s+|this\s+)?(?:january|february|march|april|may|june|july|august|september|october|november|december|month|year)(?:\s+20\d{2})?)`;

/**
 * Wordings whose plain form already has an answer (1 January 2027): each was
 * left to the model, or read as something else. "How much more did I spend in
 * November than December" added the two up, and "10% of my income" in "if I
 * had saved 10% of my income" was taken as 10 pesos coming in.
 */
function askedPlainly(text: string, kinds: readonly string[], asOf: string): string | null {
  // "If I had saved 10% of my income in 2026 how much would I have": that part of it.
  const saved = /\bif\s+i\s+(?:had\s+|have\s+)?(?:saved|kept|put\s+away|set\s+aside|invested|save|keep)\s+(\d{1,3}(?:\.\d+)?)\s*(?:%|percent|porsyento)\s+of\s+(?:all\s+)?(?:my\s+|the\s+)?(income|salary|earnings|money\s+in|allowance|pay)((?:\s+(?:in|last|this|since|during|for|every|each)\s+[a-z0-9 ]+?)?)(?:\s*,|\s+how\s+much|\s+what|$)/i.exec(text);
  const over = saved ? (saved[3]?.trim() || /\b(?:in\s+20\d{2}|last\s+(?:year|month)|this\s+(?:year|month))\b/i.exec(text)?.[0] || "") : "";
  if (saved && /\b(?:how\s+much|what)\b/i.test(text) && !/\b(?:every|each)\b/i.test(over)) return `how much is ${saved[1]}% of my income ${over || "this year"}`;

  // "Did I spend more this december than last december": that month of two years.
  const MONTHS = "january february march april may june july august september october november december".split(" ");
  const twice = new RegExp(String.raw`\b(?:this\s+|in\s+)?(${MONTHS.join("|")})\s+(?:this\s+year\s+)?(?:than|vs\.?|versus|against|compared\s+(?:to|with)|and|with|or)\s+(?:in\s+)?(?:last\s+\1|\1\s+(?:of\s+)?last\s+year|last\s+year(?:'s)?(?:\s+\1)?)\b`, "i").exec(text);
  if (twice && asOf && !/\b20\d{2}\b/.test(text) && /\b(?:spen[dt]\w*|expenses?|earn\w*|income|compare|better|gastos|more|less)\b/i.test(text)) {
    const at = MONTHS.indexOf(twice[1]!.toLowerCase()) + 1;
    const year = at > Number(asOf.slice(5, 7)) ? Number(asOf.slice(0, 4)) - 1 : Number(asOf.slice(0, 4));
    return `compare my ${/\b(?:earn\w*|income)\b/i.test(text) ? "income" : "spending"} in ${twice[1]!.toLowerCase()} ${year} with ${twice[1]!.toLowerCase()} ${year - 1}`;
  }

  // "How much more did I spend in november than december (and why)": the two beside each other.
  const than = new RegExp(String.raw`^(?:how\s+much\s+(?:more|less)|did|why|by\s+how\s+much)\b.*?\b(?:i\s+)?(?:spen[dt]|spending)(?:\s+(?:more|less))?(?:\s+on\s+([a-z][a-z ]*?))?\s+(${MONTH_SAID})\s+(?:than|compared\s+(?:to|with)|vs\.?|versus|against)\s+(?:i\s+did\s+|it\s+was\s+)?(${MONTH_SAID})(?:\s+and\s+why|\s*,\s*why)?$`, "i").exec(text);
  const bare = (w: string): string => w.replace(/^in\s+/i, "").trim();
  if (than) {
    const kind = than[1] ? kinds.find((k) => k.trim().toLowerCase() === than[1]!.trim().toLowerCase()) : undefined;
    // One kind this month and last is already asked in a plainer form further down.
    if (!than[1] || (kind && !/^(?:this|last)\s/i.test(bare(than[2]!)))) return `compare my ${kind ? `${kind} ` : ""}spending in ${bare(than[2]!)} with ${bare(than[3]!)}`;
  }

  // "How much did I lose to interest in 2026": what borrowing cost, never the interest savings earned.
  const lost = /^(?:how\s+much|magkano)\s+(?:money\s+)?(?:(?:did|have|has)\s+i\s+(?:los[et]|wast(?:e|ed)|burn(?:ed)?|throw\s+away)\s+(?:to|on|in|from|because\s+of)|(?:did|has|have)\s+(?:my\s+)?(?:debts?|loans?|credit|borrowing)\s+cost(?:ed)?\s+me\s+in)\s+(?:all\s+)?(?:the\s+|my\s+)?(?:debt\s+|loan\s+|credit\s+)?interest\b(.*)$/i.exec(text);
  if (lost) return `how much did borrowing cost me${lost[1]?.trim() ? ` ${lost[1].trim()}` : " this year"}`;

  // "Can I pay everything if Acme pays me 12000": what that sum would cover.
  const paidBy = /^(?:can|could|will|would)\s+i\s+(?:be\s+able\s+to\s+)?(?:pay|cover|afford|settle)\s+(?:for\s+)?(?:everything|it\s+all|all(?:\s+(?:of\s+)?(?:my|the)\s+(?:bills|dues|debts?))?|my\s+(?:bills|dues)|what'?s?\s+(?:is\s+)?due)\s+if\s+(?:i\s+(?:get|receive|earn)|.{2,40}?\s+(?:pays?|gives?|sends?|paid|gave|sent)(?:\s+me)?)\s+((?:\u20b1|php\s*)?\d[\d,]*(?:\.\d{1,2})?\s*k?)(?:\s+pesos?)?$/i.exec(text);
  if (paidBy) return `what if i get ${paidBy[1]!.trim()} more this month`;

  // "What's my biggest mistake in 2026": what hurt the most, never a word to look for.
  const mistake = /^(?:what(?:'s|\s+is|\s+was|\s+were|\s+are)?|show)\s+(?:me\s+)?(?:my|the)\s+(?:biggest|worst|largest|top)\s+(?:money\s+|financial\s+)?(?:mistakes?|regrets?|blunders?)(?:\s+i\s+(?:made|did))?((?:\s+(?:in|this|last|since)\b.*)?)$/i.exec(text);
  if (mistake) return `what did i do wrong${mistake[1]?.trim() ? ` ${mistake[1].trim()}` : " this year"}`;

  // "Did my income cover my spending in december".
  const covered = /^(?:did|does|has)\s+(?:my|the)\s+(?:income|salary|earnings|pay|allowance|money\s+in)\s+(?:cover(?:ed)?|pay\s+for|reach|keep\s+up\s+with)\s+(?:all\s+)?(?:of\s+)?(?:my|the)\s+(?:spending|expenses?|costs?|gastos)\b(.*)$/i.exec(text);
  if (covered) return `did i spend more than i earned${covered[1]?.trim() ? ` ${covered[1].trim()}` : " this month"}`;

  // "What did food cost (me) in december": what went on it.
  const cost = /^(?:what|how\s+much)\s+(?:did|has|have|does)\s+(?:my\s+|the\s+)?(.+?)\s+cost(?:ed|s)?(?:\s+(?:me|us))?((?:\s+(?:per|a|each|every)\s+(?:day|week|month))?)\s+((?:in|last|this|on|from|during|since)\b.+)$/i.exec(text);
  const costKind = cost ? kinds.find((k) => k.trim().toLowerCase() === cost[1]!.trim().toLowerCase()) : undefined;
  if (cost && costKind) return `how much did i spend on ${costKind}${cost[2] ?? ""} ${cost[3]!}`;

  // "The average price of my gas fill up": each entry of it, on average.
  const price = /^(?:what(?:'s|\s+is|\s+was)?|how\s+much(?:\s+is|\s+was)?)\s+(?:the\s+|my\s+)?(?:average|usual|typical|normal)\s+(?:price|cost|amount|size|total)\s+(?:of|for)\s+(?:a\s+|an\s+|one\s+|my\s+|each\s+)?(.+?)(?:\s+(?:fill[\s-]?ups?|refills?|rides?|trips?|meals?|purchases?|orders?|entry|entries|buys?|visits?))?((?:\s+(?:in|last|this|since|during)\b.+)?)$/i.exec(text);
  const priced = price ? [...kinds].sort((a, b) => b.length - a.length).find((k) => k.trim().toLowerCase() === price[1]!.trim().toLowerCase()) : undefined;
  if (price && priced) return `average ${priced} entry${price[2] ?? ""}`;

  // "Am I richer than last year": net worth, now against then.
  const richer = /^(?:am\s+i|have\s+i\s+(?:become|gotten|got))\s+(?:now\s+)?(?:any\s+|actually\s+|really\s+)?(?:richer|poorer|wealthier|better\s+off|worse\s+off|financially\s+(?:better|worse))(?:\s+off)?(?:\s+(?:now|today))?\s+(?:than|compared\s+(?:to|with))\s+(?:i\s+was\s+)?(?:(last|a)\s+(year|month)(?:\s+ago)?)$/i.exec(text);
  if (richer && asOf) {
    const [y, m, d] = [Number(asOf.slice(0, 4)), Number(asOf.slice(5, 7)), Number(asOf.slice(8))];
    const then = richer[2]!.toLowerCase() === "year" ? [y - 1, m] : m === 1 ? [y - 1, 12] : [y, m - 1];
    const last = new Date(Date.UTC(then[0]!, then[1]!, 0)).getUTCDate();
    const named = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"][then[1]! - 1]!;
    return `what happened to my net worth since ${named} ${Math.min(d, last)} ${then[0]}`;
  }

  // "What if I get a part time job that pays 300 a day for 20 days": what it comes to, on top of what already comes in.
  const job = /^(?:what\s+(?:if|happens\s+if|would\s+happen\s+if)|if)\s+i\s+(?:get|got|take|took|find|found|had|have|do|did|start|started|work|worked)\b(?!.*\b(?:spend|spent|pay\s+for|save)\b).*?(?:\u20b1|php\s*)?(\d[\d,]*)\s*(?:pesos?\s+)?(?:a|per|each|every|\/)\s*(day|hour|week|shift)\b.*?\bfor\s+(\d{1,3})\s+(days?|hours?|weeks?|shifts?)\b/i.exec(text);
  if (job && job[4]!.toLowerCase().startsWith(job[2]!.toLowerCase())) {
    const all = Number(job[1]!.replace(/,/g, "")) * Number(job[3]);
    if (Number.isSafeInteger(all) && all > 0) return `what if i get ${all} more this month`;
  }
  return null;
}

export function meantAs(note: string, kinds: readonly string[], asOf = "", accounts: readonly string[] = []): string | null {
  const text = note.trim().replace(/\u2019/g, "'").replace(/\s+/g, " ").replace(/[?.!\s]+$/, "").replace(/^(?:so|and|ok(?:ay)?|hey|please|pls)\s*,?\s+/i, "");
  if (!text || text.length > 110) return null;
  // "Magkano nagastos ko sa pagkain nung december": the same question in English (`filipinoAsk.ts`).
  const filipino = askedInFilipino(text, kinds);
  if (filipino) return filipino;
  // "How many times did I eat out": the times food was bought, when they have a kind for it.
  const ateOut = /^(how\s+(?:many\s+times|often))\s+(did|do|have)\s+i\s+(?:eat|eaten|ate|dine|dined)\s+(?:out|outside)\b(.*)$/i.exec(text);
  const food = ateOut ? kinds.find((k) => /^food\b/i.test(k.trim())) : undefined;
  if (ateOut && food) return `${ateOut[1]} ${ateOut[2]} i buy ${food.toLowerCase()}${ateOut[3]}`;

  const told = /\?\s*$/.test(note) ? null : toldAs(text, accounts);
  if (told) return told;
  const plainer = askedPlainly(text, kinds, asOf);
  if (plainer) return plainer;

  /*
   * "How much did I spend this weekend", asked on a weekday: the one that
   * was, never the one to come. It said "between January 2 and December 28".
   */
  const weekday = asOf ? new Date(`${asOf}T00:00:00Z`).getUTCDay() : 0;
  if (weekday >= 1 && weekday <= 5 && /\bthis\s+weekend\b/i.test(text) && /\b(?:did|spent|bought|was|were|earned|came|went)\b/i.test(text)) return text.replace(/\bthis\s+weekend\b/i, "last weekend");
  // "What did I spend on Christmas": the day, unless a kind of theirs has that name.
  if (/\bon\s+christmas(?:\s+day)?$/i.test(text) && /\b(?:did|spent)\b/i.test(text) && !kinds.some((k) => /christmas/i.test(k))) return text.replace(/\bon\s+christmas(?:\s+day)?$/i, "on december 25").replace(/^what\s+did/i, "how much did");
  if (/^(?:how\s+much|what)\b.*\bleft\b.*\b(?:after|once|when)\b.*\bpa(?:y|ys|id|ying)\s+(?:for\s+)?(?:everything|it\s+all|all\s+of\s+(?:it|them)|all(?:\s+(?:my|the)\s+(?:bills|dues))?|what'?s?\s+(?:is\s+)?due)$/i.test(text)) return "how much is my shortfall";
  if (/^(?:am\s+i\s+sav(?:ing|ed)|did\s+i\s+save|have\s+i\s+saved)\s+enough(?:\s+this\s+month)?$/i.test(text)) return "is what i saved this month good";
  if (/^(?:what|which)\s+day\s+(?:do|does)\s+(?:i|my)\b.*\bspend(?:ing)?\b.*\bmost\b/i.test(text)) return "which day of the week do i spend the most";

  // "What was my worst week last year": the one that took the most.
  const worst = /^(?:what|which)\s+(?:was|were|is)\s+(?:my|the)\s+(?:worst|heaviest|most\s+expensive|costliest)\s+(day|week|month|year)(?:\s+(?:for\s+spending|of\s+spending))?(?:\s+((?:in|of|this|last|so\s+far)\b.*|ever))?$/i.exec(text);
  if (worst) return `which ${worst[1]!.toLowerCase()} did i spend the most${worst[2] ? ` ${worst[2].replace(/^of\s+(?=\d)/i, "in ")}` : ""}`;
  // "Where can I save money": what can be cut, and never what is free to set aside.
  if (/^(?:where|what|how\s+and\s+where)\s+(?:can|could|should|do)\s+i\s+save(?:\s+(?:more\s+)?(?:money|more))?(?:\s+on)?$/i.test(text) && !/^what.*save$/i.test(text)) return "where can i cut my spending";
  // "Who did I give money to in December": what went to other people.
  const gave = /^(?:who(?:m)?|how\s+much|what)\s+(?:money\s+|cash\s+)?(?:did|have)\s+i\s+(?:give[n]?|send|sent|hand(?:ed)?)(?:\s+(?:any\s+)?(?:money|cash))?(?:\s+to)?(?:\s+(?:people|others?|other\s+people|anyone|someone|family))?((?:\s+(?:in|this|last|since|on|from|during|for|today|yesterday)\b.*)?)$/i.exec(text);
  if (gave && !/\bfrom\b.*\bto\b/i.test(gave[1] ?? "") && /\b(?:who|people|others?|anyone|someone|family)\b/i.test(text)) return `how much did i send to other people${gave[1] ?? ""}`;
  // "How much cash did I use in December": what was spent from that wallet.
  const useOf = /^(?:how\s+much|magkano)\s+(.{2,40}?)\s+(?:did|have)\s+i\s+(?:use[d]?|spen[dt])((?:\s+(?:in|this|last|since|on|from|during|for|today|yesterday)\b.*)?)$/i.exec(text);
  const usedOf = useOf ? accounts.find((a) => a.trim().toLowerCase() === useOf[1]!.trim().toLowerCase()) : undefined;
  if (useOf && usedOf) return `how much did i spend from ${usedOf}${useOf[2] ?? ""}`;
  // "Am I on track this month", "how is my month going": the month against its budget.
  if (/^(?:am\s+i\s+(?:still\s+)?(?:on\s+track|doing\s+(?:ok(?:ay)?|good|well|fine))|how(?:'s|\s+is)\s+(?:my|the|this)\s+month(?:\s+(?:going|looking|so\s+far|doing))?|how\s+am\s+i\s+doing)(?:\s+(?:for\s+|with\s+(?:my\s+)?(?:budget|spending|money)\s*)?(?:this\s+month|so\s+far)?)*$/i.test(text)) return "am i over budget this month";
  // "Which is cheaper per month, my wifi or my food": which takes more.
  const cheaper = /^which\s+(?:one\s+)?(?:is|was|costs?)\s+(?:the\s+)?(?:cheaper|less|more\s+expensive|dearer|bigger|higher|lower|smaller|more)(?:\s+(?:per|a|each|every)\s+month)?\s*[,:]?\s+(?:my\s+|the\s+)?([a-z][^,?]*?)\s+or\s+(?:my\s+|the\s+)?([a-z][^,?]*?)(\s+(?:in|this|last|since)\b.*)?$/i.exec(text);
  if (cheaper) return `did i spend more on ${cheaper[1]} or ${cheaper[2]}${cheaper[3] ?? ""}`;
  // "Show what I bought last friday": the same as asking it.
  const shown = /^(?:show|list|tell)\s+(?:me\s+)?what\s+i\s+(bought|spent|paid\s+for)\s+(.+)$/i.exec(text);
  if (shown) return `what did i ${/^b/i.test(shown[1]!) ? "buy" : /^s/i.test(shown[1]!) ? "spend" : "pay for"} ${shown[2]}`;

  // "How much did my old car cost me so far": all that went on it, since the first entry.
  const costed = /^how\s+much\s+(?:did|has|have)\s+(?:my|the|our)\s+([a-z][a-z' -]{2,24}?)\s+costs?(?:ed)?\s+(?:me|us)(?:\s+(?:so\s+far|in\s+(?:total|all)|altogether|overall|to\s+date|until\s+now|since\s+.+))?$/i.exec(text)?.[1];
  if (costed && !/\b(?:debts?|loans?|credit|borrow\w*|bank|cards?|fees?)\b/i.test(costed)) return `how much have i spent on ${costed} since the beginning`;

  // What is in the savings now.
  if (/^(?:how\s+much|magkano)\s+(?:money\s+)?(?:(?:is|are|do\s+i\s+have|have\s+i\s+got|do\s+i\s+hold)\s+)?(?:left\s+)?(?:(?:in|on|sa)\s+)?(?:my\s+|the\s+)?savings?(?:\s+accounts?)?(?:\s+(?:do\s+i\s+have|have\s+i\s+got|right\s+now|now|today))*$/i.test(text) || /^(?:what(?:'s| is)?\s+)?(?:in\s+)?my\s+savings?\s+(?:balance|total|amount)(?:\s+(?:now|today))?$/i.test(text)) return "what are my savings";

  // Up or down, against the month before.
  if (/^(?:did|is|has|was|are)\s+(?:my\s+|the\s+)?(?:spending|expenses?|gastos)\s+(?:(?:go(?:ne|ing)?|went|been)\s+)?(?:up|down|higher|lower|increas\w*|decreas\w*|ris\w+|drop\w*|fall\w*|better|worse)(?:\s+or\s+(?:down|up|lower|higher|worse|better|decreas\w*))?(?:\s+(?:this|last)\s+month)?(?:\s+(?:than|vs\.?|versus|compared\s+(?:to|with)|from)\s+(?:the\s+)?(?:last|previous)\s+month)?$/i.test(text) && !/^\w+\s+\w+\s+\w+\s+(?:up|down)?\s*last\s+month$/i.test(text))
    return "compare my spending this month and last month";

  // One kind, this month against last.
  const against = /^(?:how\s+much\s+(?:more\s+|less\s+)?(?:did|do|have)\s+i\s+(?:spen[dt]|spending)|(?:did|do|have)\s+i\s+spen[dt]\s+(?:more|less)|(?:what|how)\s+(?:is|about)\s+my\s+spending)\s+on\s+(.+?)\s+(?:this\s+month\s+)?(?:vs\.?|versus|compared\s+(?:to|with)|than|against)\s+(?:the\s+)?(?:last|previous)\s+month$/i.exec(text)?.[1];
  const kind = against ? [...kinds].sort((a, b) => b.length - a.length).find((k) => new RegExp(`^(?:my\\s+|the\\s+)?${esc(k.trim())}s?$`, "i").test(against.trim())) : undefined;
  if (kind) return `compare ${kind} this month and last month`;

  const most = /^(?:which|what)\s+(?:kinds?|types?|categor(?:y|ies)|things?)\s+(?:did|do|have)\s+i\s+(?:spen[dt]|spending)\s+(?:the\s+)?most(?:\s+(?:money\s+)?(?:on|in|for))?\b(.*)$/i.exec(text);
  if (most) return `what did i spend the most on${most[1]!.trim() ? ` ${most[1]!.trim()}` : " this month"}`;

  if (/^(?:explain|describe|tell\s+me\s+about|walk\s+me\s+through)\s+(?:to\s+me\s+)?my\s+budget(?:\s+(?:this\s+month|to\s+me|now|please))*$/i.test(text)) return "what is my budget this month";

  // "3 tips to save money": where a cut could start, never a goal of 3.
  if (/\b(?:tips?|ways?|ideas?|advice|suggestions?|steps?|paraan)\b.*\b(?:sav(?:e|ing)|spend\s+less|cut|tipid|makatipid)\b/i.test(text) && !/\b(?:for\s+(?:a|an|my|the)\s+\w+|by\s+\w+\s+\d|₱|php)\b/i.test(text) && !/\d{3,}/.test(text)) return "where can i cut back";

  const spend = /^what\s+(?:happens?|will\s+happen|would\s+happen|if)\s*(?:if\s+)?i\s+(?:just\s+)?(?:spen[dt]|use[d]?)\s+((?:₱|php\s*|p)?\d[\d,]*(?:\.\d{1,2})?\s*k?)(?:\s+pesos)?(?:\s+(today|now|tonight|right\s+now))?$/i.exec(text);
  if (spend) return `can i afford ${spend[1]!.trim()} today`;
  return null;
}
