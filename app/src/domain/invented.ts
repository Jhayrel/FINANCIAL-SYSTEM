/**
 * Whether a message asks for figures to be made up, rather than for their own.
 *
 * "Generate me an activity trail for this week" was answered with two real
 * entries and "Made-up figures, as you asked: none of them is from your
 * records" (owner's phone, 22 December 2026). The word "generate" beside
 * "week" had decided it. No single word does here: generate, create and "come
 * up with" ask for something to be put together, which in this app is put
 * together from the ledger. What makes a figure invented is being called so
 * (random, sample, fake, made up), or being asked for as bare numbers of
 * nothing in particular.
 *
 * "Random" is also one of their own kinds of income, so "show my random
 * income this month" is about real money: the word names a kind there, and
 * the sentence around it says so.
 */
import { namesTheTrail } from "./activityAsk";

const DATA = String.raw`(?:data|figures?|numbers?|budgets?|spending|expenses?|income|earnings?|savings?|plans?|list|table|charts?|graph|pie|scenarios?|examples?|samples?|months?|weeks?|years?|amounts?|breakdown|entries|transactions|report|statement|values?)`;
/** Said as a thing to make: "random data", "a sample budget", "fake numbers for 3 months". Never "random 200 from mom". */
const CALLED_SO = new RegExp(String.raw`\b(?:random|sample|example|fake|dummy|mock|made[\s-]?up|imaginary|hypothetical|pretend|fictional)\s+(?:\w+\s+){0,3}?${DATA}\b`, "i");
/** "Make up five months of spending", "invent a budget". */
const MAKE_UP = new RegExp(String.raw`\b(?:make\s+up|making\s+up|invent)\b[^.?!]*\b${DATA}\b`, "i");
/** Bare numbers of nothing in particular: "generate some figures", "come up with 5 numbers". */
const BARE_NUMBERS = /\b(?:generate|create|come\s+up\s+with|give\s+me|produce)\s+(?:me\s+)?(?:(?:some|a\s+few|a\s+set\s+of|any|\d{1,3})\s+)?(?:data|numbers|figures|values|amounts)\b/i;
/** About what is recorded: theirs, a day or month that was, or a question of how much. */
const RECORDED =
  /\b(?:my|mine|our|i|did|have|had|got|received|earned|spent|recorded|records?|ledger|entries|entry|statements?|pdf|csv|spreadsheet|export|today|yesterday|since|so\s+far|(?:this|last|past|previous)\s+(?:\d+\s+)?(?:days?|weeks?|months?|years?)|how\s+(?:much|many)|total|in\s+(?:january|february|march|april|may|june|july|august|september|october|november|december|20\d{2}))\b/i;

const escaped = (n: string): string => n.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `names` are their own accounts and kinds: a name of two words or more is never a word of the request. */
export function asksInvented(text: string, names: readonly string[]): boolean {
  if (namesTheTrail(text)) return false;
  const own = [...names]
    .filter((k) => k.trim().includes(" "))
    .sort((a, b) => b.length - a.length)
    .reduce((t, k) => t.replace(new RegExp(`\\b${escaped(k)}\\b`, "gi"), " "), text);
  if (MAKE_UP.test(own)) return true;
  const called = CALLED_SO.exec(own);
  if (called) {
    // A kind of theirs with that very name, in a sentence about what is recorded.
    const word = (/^\S+/.exec(called[0])?.[0] ?? "").toLowerCase();
    const isTheirs = names.some((n) => n.trim().toLowerCase() === word);
    const around = own.replace(called[0], " ");
    const making = /\b(?:generate|create|make|come\s+up\s+with|invent|give\s+me\s+(?:some|a))\b/i.test(around) || /^\S+\s+(?:\w+\s+){0,3}?(?:data|figures?|numbers?|samples?|examples?|scenarios?|values?)\b/i.test(own.slice(called.index));
    return !(isTheirs && !making && RECORDED.test(own)) && !(isTheirs && !making && /^\s*\S+\s+(?:income|earnings?|spending|expenses?|entries|transactions)\b/i.test(called[0]));
  }
  return BARE_NUMBERS.test(own) && !RECORDED.test(own);
}
