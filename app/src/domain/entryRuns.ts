/**
 * Several things and their prices run together, with nothing between them.
 *
 * "lunch 60 jeep 15 water 20 cash" is three purchases. It was read as one,
 * the first price under the last kind named (₱60.00 of Travel, 23 December
 * 2026 sweep), and the other two were dropped without a word. The splitter
 * looked for a comma, a full stop or "and", and a list typed on a phone while
 * walking has none.
 *
 * What says where one ends is the shape: a thing and its figure, again and
 * again, or a figure and its thing. Anything that breaks the shape (a word
 * between that joins two figures, a unit, a fee, a size, a date) and the
 * message is left whole, as it always was. The caller keeps the pieces only
 * when they read as entries, so a wrong split costs a discarded guess.
 */
import { isJustName } from "./entryShared";
import { readMoney } from "./proposal";

/** The figures written in a text, dates and percentages apart, with where each one is. */
export function figuresAt(text: string): { readonly at: number; readonly len: number; readonly value: number }[] {
  const blank = (m: string): string => " ".repeat(m.length);
  const plain = text
    .replace(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?\b/gi, blank)
    .replace(/\b\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b/gi, blank)
    .replace(/\b\d{1,4}[/-]\d{1,2}(?:[/-]\d{2,4})?\b/g, blank);
  return [...plain.matchAll(/(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)(?![\d%])/gi)].map((m) => ({ at: m.index, len: m[0].length, value: readMoney(m[1] ?? "") ?? 0 }));
}

/** Words that say what a figure is, when it is not the price of the thing beside it. */
const NOT_ITS_PRICE =
  /^(?:liters?|litres?|l|kg|kgs|kilos?|g|grams?|pcs|pc|pieces?|pax|people|persons?|days?|weeks?|months?|years?|hours?|hrs?|mins?|minutes?|x|times|percent|am|pm|noon|km|kms|ml|mb|gb|inch(?:es)?|cm|fees?|charges?|interest|left|remaining|balance|change|sukli|discount|off|less|total|subtotal|each|per|apiece|back|extra|more|kulang|natira|down|downpayment|dp|deposit|installments?|size|number|no|unit|floor|room|page|batch|section|grade|phase|lot|block|route|gate|table|order|ref|version|model|type|age|points?)\b/i;

/** Words that join two figures or start a sentence of their own, so the shape is not a list. */
const JOINS_OR_ACTS =
  /\b(?:for|from|to|into|using|via|with|at|on|in|by|because|since|then|but|and|or|the|my|not|instead|is|was|were|are|be|if|until|hanggang|sa|ng|kay|para|paid|pay|bought|buy|got|get|sent|send|gave|give|spent|spend|received|borrowed|borrow|lent|lend|owes?|owed|transfer(?:red)?|withdrew|withdraw|moved|move|deposited|earned|sold|i|we|he|she|they|it|budget|limit|plan|goal|entry|record)\b/i;

/** A price each way: "jeep 15 papunta 15 pauwi" is the jeep twice. */
const EACH_WAY = /^(?:papunta|pauwi|pabalik|pag-?uwi|balik|going(?:\s+(?:there|back|home))?|there|home|return|pasok|uwi)$/i;

/** Where money is kept, by the names everybody uses, so the word after a price is known to belong to it. */
const HOW_PAID = /^(?:cash|gcash|g-cash|maya|paymaya|card|online)$/i;

/** The words a sentence opens with that are its verb and nothing bought. */
const VERB_FIRST =
  /^\s*(?:(?:i|we|also|then|just|today|yesterday|kanina|kahapon|already|ok|okay|so)\s+)*(?:paid|pay|bought|buy|spent|spend|ordered|purchased|got|sent|gave|received|earned|add|log|record|bumili(?:\s+ako)?(?:\s+ng)?|binili(?:\s+ko)?(?:\s+ang)?|nagbayad(?:\s+ako)?(?:\s+ng)?|gumastos(?:\s+ako)?(?:\s+ng)?|gastos)\b\s*(?:for\s+)?/i;

const wordsOf = (v: string): string[] => v.replace(/₱|\bpesos?\b|\bphp\b/gi, " ").replace(/^[\s+&/,-]+|[\s+&/,-]+$/g, "").split(/\s+/).filter(Boolean);

/** Words that number a thing rather than price it: "room 204", "size 42", "grade 10". */
const NUMBERS_IT = /(?:\b(?:room|rm|grade|batch|section|unit|size|no|number|level|lvl|phase|lot|block|blk|gate|table|order|ref|chapter|page|lesson|week|day|age|version|ver|route|line|apt|floor|bldg|building|year|term|sem|semester|part|episode|ep|season|volume|vol|jersey|class|entry|record|top|windows|office|form)|#)\.?\s*$/i;

/**
 * One piece of a message as the purchases run together in it, or itself.
 * `isMoney` says whether a figure is one: a model or a shop's number is not.
 */
export function splitRun(part: string, isMoney: (value: number) => boolean = () => true): string[] {
  const text = part.trim();
  // A figure of one digit is a count ("2 coffees 240"), so it stays with the words it counts.
  const found = figuresAt(text).filter((f) => /\d{2,}|\d\.\d/.test(text.slice(f.at, f.at + f.len)) && isMoney(f.value) && !NUMBERS_IT.test(text.slice(0, f.at)));
  if (found.length < 2 || found.length > 15 || found.some((f) => f.value <= 0)) return [part];
  const lead = text.slice(0, found[0]!.at);
  const verb = VERB_FIRST.exec(lead)?.[0] ?? "";
  const thingFirst = wordsOf(lead.slice(verb.length)).length > 0;
  const gaps = found.map((f, i) => text.slice(f.at + f.len, found[i + 1]?.at ?? text.length));
  const figure = (i: number): string => text.slice(found[i]!.at, found[i]!.at + found[i]!.len);
  // A count at the front of a thing is part of it: "2 coffees 240 1 cake 150".
  const plain = (words: readonly string[]): boolean =>
    words.length >= 1 && words.length <= 5 && words.every((w, i) => /^[a-z][a-z'-]*$/i.test(w) || (i === 0 && words.length > 1 && /^(?:\d|\dx|x\d)$/i.test(w))) && !JOINS_OR_ACTS.test(words.join(" ")) && !NOT_ITS_PRICE.test(words.join(" "));

  if (thingFirst) {
    const between = gaps.slice(0, -1).map(wordsOf);
    const tail = gaps[gaps.length - 1] ?? "";
    const opening = lead.slice(verb.length);
    if (JOINS_OR_ACTS.test(opening) || wordsOf(opening).length > 5) return [part];
    // The jeep there and the jeep back: the thing is said once, and each figure has its way.
    const ways = [...between, wordsOf(tail).slice(0, 1)];
    if (ways.every((w) => EACH_WAY.test(w.join(" ")))) return found.map((_, i) => `${lead}${figure(i)} ${gaps[i]!.trim()}`.trim());
    // "lunch 120 cash dinner 150 gcash": how the first was paid stays with it.
    const paid = between.map((w) => (w.length > 1 && HOW_PAID.test(w[0]!) ? w[0]! : ""));
    const things = between.map((w, i) => (paid[i] ? w.slice(1) : w));
    if (!things.every((w) => plain(w) && !(w.length === 1 && HOW_PAID.test(w[0]!)))) return [part];
    if (wordsOf(tail).length > 0 && NOT_ITS_PRICE.test(wordsOf(tail).join(" "))) return [part];
    return found.map((_, i) => {
      const thing = i === 0 ? lead.trim() : `${verb}${things[i - 1]!.join(" ")}`;
      const after = i === found.length - 1 ? tail : (paid[i] ?? "");
      return `${thing} ${figure(i)} ${after.trim()}`.replace(/\s+/g, " ").trim();
    });
  }

  // "100 food 50 drinks cash", "sent 500 ana 300 ben": a figure, then what it was for.
  const between = gaps.slice(0, -1).map(wordsOf);
  const last = wordsOf(gaps[gaps.length - 1] ?? "");
  if (!between.every(plain) || last.length === 0 || NOT_ITS_PRICE.test(last.join(" ")) || between.some((w) => w.length === 1 && HOW_PAID.test(w[0]!))) return [part];
  return found.map((_, i) => `${verb}${figure(i)} ${(gaps[i] ?? "").trim()}`.replace(/\s+/g, " ").trim());
}

/** What joins two halves of one payment: "300 gcash and 200 cash", "300 gcash + 200 cash". */
const TENDER_JOINT = /^\s*(?:,|\+|&|and|plus|at|tsaka|saka|then)?\s*(?:the\s+rest\s+)?$/i;
/** Between a figure and its account: "300 from gcash", "300 in cash". */
const TENDER_BY = /^\s*(?:pesos?\s+)?(?:(?:in|from|via|using|sa|through|thru|by|with|on|of)\s+)?(?:my\s+)?/i;
/** Money changing pockets, or a balance being told: two accounts there are two ends, not two halves. */
const NOT_A_PURCHASE = /\b(?:transfer\w*|moved?|deposit\w*|exchange\w*|swap\w*|have|has|had|left|remaining|balance|total|now|still|natira|only)\b/i;

/**
 * One purchase paid out of two accounts: "paid 300 gcash and 200 cash for
 * shoes", "shoes 500, 300 gcash 200 cash". Each account's part is an entry of
 * its own, because each account went down by its own part. It was one card for
 * the first figure and the other never left any account (23 December 2026
 * sweep). A total said with them has to be their sum. Null when the message is
 * not this shape.
 */
export function paidTwoWays(text: string, named: (words: string) => string, cash = "", comesIn: (part: string) => boolean = () => false): string[] | null {
  const line = text.trim();
  if (!line || NOT_A_PURCHASE.test(line) || /\?\s*$/.test(line)) return null;
  const found = figuresAt(line);
  if (found.length < 2 || found.length > 6) return null;
  const into = comesIn(line);
  const tenders: { readonly from: number; readonly to: number; readonly value: number; readonly words: string; readonly account: string }[] = [];
  for (const [i, f] of found.entries()) {
    const start = f.at + f.len;
    const gap = line.slice(start, found[i + 1]?.at ?? line.length);
    const by = TENDER_BY.exec(gap)?.[0].length ?? 0;
    const words = [...gap.slice(by).matchAll(/[^\s,()+&]+/g)];
    for (let n = 1; n <= Math.min(4, words.length); n += 1) {
      const end = words[n - 1]!.index + words[n - 1]![0].length;
      const said = gap.slice(by, by + end);
      if (!named(said) || !isJustName(said, named(said))) continue;
      tenders.push({ from: f.at, to: start + by + end, value: f.value, words: `${line.slice(f.at, start)} ${into ? "in" : "from"} ${said}`, account: named(said) });
      break;
    }
  }
  if (tenders.length < 2 || new Set(tenders.map((t) => t.account)).size !== tenders.length) return null;
  // Taken out as cash, the cash is where it went, not a second place it came from.
  if (/\b(?:withdr[ae]w\w*|cash(?:ed)?[- ]?out)\b/i.test(line) && cash !== "" && tenders.some((t) => t.account === cash)) return null;
  // Side by side, with only an "and" between them.
  if (tenders.some((t, i) => i > 0 && !TENDER_JOINT.test(line.slice(tenders[i - 1]!.to, t.from)))) return null;
  const others = found.filter((f) => !tenders.some((t) => t.from === f.at));
  const sum = tenders.reduce((s, t) => s + t.value, 0);
  if (others.length > 1 || (others[0] && (others[0].value !== sum || others[0].at > tenders[0]!.from))) return null;
  const total = others[0];
  const before = total ? `${line.slice(0, total.at)}${line.slice(total.at + total.len, tenders[0]!.from)}` : line.slice(0, tenders[0]!.from);
  const head = before.replace(/\bpesos?\b/gi, " ").replace(/[\s:,(=-]+$/, "").replace(/\s+(?:for|with|using|by|paid|at)$/i, "").trim();
  const tail = line.slice(tenders[tenders.length - 1]!.to).replace(/^[\s),.]+/, "").trim();
  return tenders.map((t) => `${head} ${t.words} ${tail}`.replace(/\s+/g, " ").trim());
}
