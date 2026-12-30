import { parseAmount } from "./money";
import { moneyInFigures } from "./numberWords";

/**
 * Amounts written short, as the figure they stand for: "10k", "1.5m", "100
 * million", "20 thousand".
 *
 * Each reader of the chat had its own idea of a figure. A pay "expected 9k"
 * was laid out as ₱9.00, and "is my money enough for an 80m house" was
 * answered "yes, ₱80.00 works" (the owner's notes, replayed 24 December
 * 2026). One place turns the short form into the whole one, before any of
 * them reads the sentence. What is shown and stored stays as it was typed.
 *
 * A thing measured is not money: "a 4k monitor", "a 10k run", "60k km", "100m
 * of cable" and "30m away" keep their letter.
 */
const NOT_MONEY_K =
  /^\s*(?:monitor|tv|video|videos|resolution|display|camera|screen|run|race|marathon|jog|walk|steps?|km|kms|kilomet\w*|miles?|views?|followers?|subscribers?|likes?|gold|karat|rpm|mah|ohms?|words?|people)\b/i;
const NOT_MONEY_M =
  /^\s*(?:run|race|dash|sprint|walk|swim|jog|away|far|long|wide|deep|tall|high|cable|wire|rope|hose|pipe|road|from|people|views?|followers?|subscribers?)\b|^\s*of\s+(?:cable|wire|rope|hose|pipe|road|ribbon|cloth|tela)\b/i;

/** A whole figure from its digits and how many zeros stand behind it, without a fraction ever being multiplied. */
function whole(digits: string, zeros: number): string {
  const [front = "0", back = ""] = digits.replace(/,/g, "").split(".");
  const moved = (back + "0".repeat(zeros)).slice(0, zeros);
  const rest = back.slice(zeros);
  const figure = `${front}${moved}`.replace(/^0+(?=\d)/, "");
  return rest ? `${figure}.${rest.slice(0, 2)}` : figure;
}

export function amountsWritten(said: string): string {
  const short = said
    // "The fee is .75": seventy five centavos. It was read as PHP 75.00, and the note under it said so (30 December 2026).
    .replace(/(^|[\s(₱])\.(\d{1,2})(?=$|[\s,;)!?]|\.(?!\d))/g, "$10.$2")
    .replace(/(?<![\w.,#])(₱\s*|php\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s*(million|mil(?=\s*(?:pesos?|php)\b)|thousand|thou|libo)\b/gi, (_all, peso: string | undefined, n: string, word: string) =>
      `${peso ?? ""}${whole(n, /^mil/i.test(word) ? 6 : 3)}`)
    .replace(/(?<![\w.,#])(₱\s*|php\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s?([km])\b(?![-'])/gi, (all: string, peso: string | undefined, n: string, letter: string, at: number, from: string) => {
      const after = from.slice(at + all.length);
      const k = letter.toLowerCase() === "k";
      if ((k ? NOT_MONEY_K : NOT_MONEY_M).test(after)) return all;
      // "Ran 5k this morning", "biked 40k": how far, never how much.
      if (/\b(?:ran|run|running|jog(?:ged|ging)?|walk(?:ed|ing)?|bik(?:ed|ing)|cycled|swam|drove|driven|hiked)\s+(?:an?\s+|about\s+|for\s+)?$/i.test(from.slice(0, at))) return all;
      // "5 m" with a gap is a length, and "100 k" may be a slip: money is written together ("5m", "100k").
      if (/\s[km]$/i.test(all)) return all;
      return `${peso ?? ""}${whole(n, k ? 3 : 6)}`;
    });
  // And the ones written out: "a hundred and twenty pesos" (`numberWords.ts`).
  return moneyInFigures(short);
}

const OWN_FEE = String.raw`(?:(?:service|transaction|transfer|transferring|convenience|sending|withdrawal|bank|processing)\s+)?(?:fee|charge)`;
const FEE_AFTER = new RegExp(
  String.raw`(\d[\d,]*(?:\.\d{1,2})?(?![\d.])[^\d\n;+]{0,70}?)((?:\s*[,.]\s*|\s+)(?:(?:and|with|plus|but|tapos)\s+)?(?:(?:the|its|a|an|my|may)\s+)?)(?:${OWN_FEE}\s*(?:is|was|of|:|=)\s*(?:only\s+|just\s+)?(?:₱\s*|php\s*)?(\d[\d,]*(?:\.\d{1,2})?)(?:\s*(?:pesos?|php)\b)?|there\s+(?:is|was)\s+(?:an?\s+)?(?:₱\s*|php\s*)?(\d[\d,]*(?:\.\d{1,2})?)\s*(?:pesos?\s+|php\s+)?(?:fee|charge))(?=$|[\s,;.!)])`,
  "gi",
);

const ADDED_UP = /(\d[\d,]*(?:\.\d{1,2})?)([^\d\n;]{0,70}?)\+ (\d[\d,]*(?:\.\d{1,2})?) fee[\s,.]+(?:(?:so|and|kaya|for\s+a|making)\s+)*(?:(?:the|a|its|my)\s+)?total(?:\s+(?:is|was|of|ay))?\s*[:=]?\s*(?:₱\s*|php\s*)?(\d[\d,]*(?:\.\d{1,2})?)(?:\s*pesos?)?(?!\.?\d)/gi;

/**
 * "Buy load 50 and the fee is 0.75 so the total is 50.75": the fee is part of
 * the 50, written after it. It was cut at "and" into a purchase of its own
 * with no kind (30 December 2026). Said the way every reader knows it: "buy
 * load 50 + 0.75 fee". A school fee or a parking fee is a price, not this.
 */
export function feeBeside(text: string): string {
  if (/#\s*\d|^\s*(?:change|edit|make|set|update|fix|correct)\b/i.test(text)) return text;
  const said = text.replace(FEE_AFTER, (all: string, before: string, joined: string, a: string | undefined, b: string | undefined) =>
    // "The entrance fee is 50" and "parking fee 50" name what was paid for: the fee has to follow the amount, or be said apart from it.
    !/[a-z,.]/i.test(joined) && /[a-z]\s*$/i.test(before) && b === undefined ? all : `${before.replace(/\s+(?:and|with|plus|but|tapos)$/i, "")} + ${a ?? b} fee`);
  // "... so the total is 50.75" only adds the two up: said when it does, and left for the reader of totals when it does not.
  return said.replace(ADDED_UP, (all: string, amount: string, between: string, fee: string, total: string) => ((parseAmount(amount) ?? 0) + (parseAmount(fee) ?? 0) === parseAmount(total) ? `${amount}${between}+ ${fee} fee` : all));
}

const CHARGED = String.raw`(?:[\s,;]*(?:and|but|plus|with)\s+)?(?:(?:the|my|your)\s+)?(?:(?:bank|atm|machine|app|they|it|he|she|teller|[a-z][\w-]*)\s+)?(?:has\s+|have\s+|had\s+)?(?:also\s+)?charged\s+(?:me\s+|us\s+)?(?:an?\s+(?:extra|additional)\s+|another\s+|extra\s+|only\s+)?(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*(?:pesos?\b)?(?:\s+(?:extra|more))?(?:\s+(?:for|on|to)\s+(?:(?:the|that|this|my|each)\s+)?(?:withdraw(?:al|ing)?|transfer(?:ring)?|send(?:ing)?|transaction|cash[\s-]?(?:out|in)|it|that|this)\b(?:\s+it\b)?)?`;
const MOVED = /\b(?:withdr[ae]w\w*|transferr?\w*|cash(?:ed)?[\s-]?(?:out|in)|sent|moved|deposited)\b/i;

/**
 * "Withdrew 1000 from Wallet A, and the bank charged me 15 pesos for the
 * withdrawal": the 15 is that movement's fee, and the clause says nothing of
 * what it was for. The card said Fee ₱0.00 (the owner's own message, replayed
 * 24 December 2026). Only beside money moved: "the barber charged me 150" is
 * a price.
 */
export function chargedOnTheMove(text: string): { readonly figure: string; readonly clause: string } | null {
  const m = new RegExp(CHARGED, "i").exec(text);
  if (!m?.[1] || !MOVED.test(text.replace(m[0], " "))) return null;
  return { figure: m[1], clause: m[0] };
}
