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

/**
 * "12 eggs 108 cash": twelve of them, and never PHP 12.00. Written with the
 * unit every reader already knows as a count. Only a plural, with one larger
 * figure straight after it and nothing bought after that, so "15 fries 60
 * burger" stays two things (1 January 2027 sweep).
 */
const COUNTED_THING = /(^\s*|[,;+]\s*|\band\s+|\b(?:bought|buy|got|ordered|ate|bumili(?:\s+ako)?(?:\s+ng)?|binili|paid\s+for|for)\s+)(\d{1,2})\s+(?!(?:pesos|days|weeks|months|years|hours|hrs|mins|minutes|times|fees|charges|kilos|kgs|grams|liters|litres|pcs|pieces|packs|points|others|friends|people|persons|entries|bills|items|things|percent|plus|less)\b)((?:[a-z]+\s+)?[a-z]{2,}s)\s+((?:(?:for|at|worth|total(?:\s+of)?)\s+)?(?:\u20b1|php\s*)?)(\d[\d,]*(?:\.\d{1,2})?)(?=\s*(?:$|[,;.!)]|(?:pesos?|php|cash|gcash|maya|card|from|using|via|thru|through|with|in|on|at|sa|gamit|yesterday|today|kanina|kahapon|last|this|and|plus|total|paid|fee)\b))(?!\s*(?:pesos?\s+)?(?:each|apiece|a\s+piece|per)\b)/gi;
function countsMarked(text: string): string {
  return text.replace(COUNTED_THING, (all: string, lead: string, n: string, thing: string, gap: string, figure: string) => (Number(n) > 1 && Number(n) < Number(figure.replace(/,/g, "")) ? `${lead}${n} pcs ${thing} ${gap}${figure}` : all));
}

export function amountsWritten(said: string): string {
  const short = said
    // Slips in the two words that carry no figure: "8 peosos", "200 cash unknon" (1 January 2027).
    .replace(/\b(?:peosos?|pesoss|pessos?|pesoos?|pesps|pesis|peaos|psesos?|pes0s?|psos)\b/gi, "pesos")
    .replace(/\b(?:unkno[nm]|unkow?n|unknow|uknown|unknwon|unkonwn|unkonw|unknonw|inknown)\b/gi, "unknown")
    // Slips in the word for what was done. Each has one meaning, and with it unread the chat asked for an account that was named.
    .replace(/\b(?:gve|giv|gav|gaev)\b/gi, "gave")
    .replace(/^(\s*(?:i\s+)?)pd\b(?=\s+(?:for\s+|my\s+)?[\d\u20b1a-z])/i, "$1paid")
    .replace(/\b(?:bougt|bougth|bouht|bouhgt|boght|buoght|bougjt|boguht)\b/gi, "bought")
    .replace(/\b(?:spnt|spetn|sepnt|spennt)\b/gi, "spent")
    .replace(/\b(?:recieved|recived|receved|recieve|receieved|recevied)\b/gi, "received")
    .replace(/\b(?:tranfer|trasnfer|transfr|tranfser|transfered|trasfer|tansfer|transferd)\b/gi, "transfer")
    .replace(/\b(?:witdrew|widrew|withrew|withdrawed|withdrawn|witdraw|widraw|withdaw|withdrew)\b/gi, "withdrew")
    .replace(/\b(?:borowed|borrwed|borroed|borrowd|borrowerd)\b/gi, "borrowed")
    .replace(/\b(?:yesteday|yestrday|ystrday|yesterdy|yeterday|yesturday|yesterdat)\b/gi, "yesterday")
    // "Add 3 entries: jeep 20, lunch 80": how many are coming, and no part of the first ("entries jeep", 1 January 2027 sweep).
    .replace(/^\s*(?:(?:please|pls|can\s+you|hi|hey|ok(?:ay)?)[\s,]+)*(?:add|log|record|save|enter|put\s+in|here(?:'s|\s+are)|i\s+have)?\s*(?:my\s+|these\s+|the\s+|all\s+)*(?:\d{1,2}\s+|two\s+|three\s+|four\s+|five\s+|six\s+)?(?:new\s+)?(?:entries|expenses|transactions|purchases|gastos)(?:\s+(?:today|for\s+today))?\s*[:\u2192-]\s*(?=\S)/i, (all: string) => (/\btoday\b/i.test(all) ? "today " : ""))
    // "My electric bill went from 800 to 1200": what it is now, never the price it was (1 January 2027 sweep).
    .replace(/\b(?:(?:has\s+|have\s+)?(?:went|gone|rose|risen|increased|jumped|dropped|fell|changed|tumaas|bumaba)(?:\s+(?:up|down))?)\s+(?:from|mula(?:\s+sa)?)\s+(?:₱|php\s*)?\d[\d,]*(?:\.\d{1,2})?\s*(?:pesos?\s*)?(?:to|sa|hanggang)\s+(?=(?:₱|php\s*)?\d)/gi, (all: string, at: number, from: string) => (/\b(?:why|how|did|what|balance|limit|budget|savings?)\b|\?\s*$/i.test(from) || from.slice(at + all.length).search(/^\S*\s*%/) === 0 ? all : ""))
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
  return countsMarked(moneyInFigures(short));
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
export function feeBeside(asSaid: string): string {
  // "Yesterday's dinner 180" is dinner, said of yesterday: the letter left behind made it "s dinner".
  const text = asSaid
    // "Withdrew 500 cash": what was drawn is the cash, and the account it came out of is what is not said. It asked where it went (1 January 2027 sweep).
    .replace(/\b(withdr[ae]w|withdrawn|took\s+out|pulled\s+out|cashed\s+out|nag-?withdraw(?:\s+(?:ako|ko))?)((?:\s+ng)?\s+(?:₱|php\s*)?\d[\d,]*(?:\.\d{1,2})?(?:\s*(?:pesos?|php))?)\s+(?:in\s+|na\s+|of\s+)?cash\b(?!\s*(?:and|,)?\s*(?:for|to|into|on|wallet)\b)/gi, (all: string, did: string, sum: string) => (/\b(?:from|out\s+of)\s+(?:my\s+)?cash\b/i.test(asSaid) ? all : `${did}${sum} to cash`))
    // "Load 30 pesos and 2 pesos fee": the fee of the 30, written with its own currency. It was cut at "and" into two entries (1 January 2027 replay).
    .replace(/(\d(?:\s*(?:pesos?|php|piso))?)\s+(?:and|plus|with|tapos|at)\s+(?:an?\s+)?((?:₱|php\s*)?\d[\d,]*(?:\.\d{1,2})?)\s*(?:pesos?|php|piso)?\s+((?:transaction|transfer|sending|service|load(?:ing)?)\s+)?(?:fee|charge)\b(?!\s+(?:for|at|sa|para)\b)/gi, "$1 + $2 fee")
    // "Gave 300 to my sister cash": out of their cash, never hers.
    .replace(/\b((?:gave|lent|handed|pinahiram|binigyan|nagbigay)\b[^\n,;]*?\b(?:to|kay|sa)\s+(?:my\s+)?[a-z]+(?:'s)?(?:\s+(?!from|in|on|using|with|via|by|to|for)[a-z]+)?)\s+cash(?=\s*$|\s*[,;.]|\s+(?:and|yesterday|today|kahapon|kanina)\b)/gi, "$1 from cash")
    .replace(/\b(yesterday|today|tonight|last\s+night|kahapon|kagabi|kanina|(?:mon|tues|wednes|thurs|fri|satur|sun)day)['\u2019]s(?=\s+[a-z])/gi, "$1");
  if (/#\s*\d|^\s*(?:change|edit|make|set|update|fix|correct)\b/i.test(text)) return text;
  const said = text.replace(FEE_AFTER, (all: string, before: string, joined: string, a: string | undefined, b: string | undefined) =>
    // "The entrance fee is 50" and "parking fee 50" name what was paid for: the fee has to follow the amount, or be said apart from it.
    !/[a-z,.]/i.test(joined) && /[a-z]\s*$/i.test(before) && b === undefined ? all : `${before.replace(/\s+(?:and|with|plus|but|tapos)$/i, "")} + ${a ?? b} fee`);
  // "Load 100 but it was 103 with the fee": the fee is what the two differ by. It was booked as 100 with no fee (1 January 2027 sweep).
  const withTotal = said.replace(FEE_IN_TOTAL, (all: string, amount: string, between: string, total: string) => {
    const [a, b] = [parseAmount(amount) ?? 0, parseAmount(total) ?? 0];
    const fee = b - a;
    return a > 0 && fee > 0 && fee < a ? `${amount}${between.replace(/[\s,]+$/, "")} + ${Math.floor(fee / 100)}${fee % 100 === 0 ? "" : `.${String(fee % 100).padStart(2, "0")}`} fee` : all;
  });
  if (withTotal !== said) return withTotal;
  /*
   * "Withdrew 2000 from Wallet A, the atm charged 18": cut at the comma, the
   * 18 was a purchase of its own that asked what it was for, and the
   * withdrawal had no fee (1 January 2027 sweep).
   */
  const charged = chargedOnTheMove(said);
  if (charged) {
    const at = said.indexOf(charged.clause);
    return `${said.slice(0, at).replace(/[\s,;]+$/, "")} + ${charged.figure} fee ${said.slice(at + charged.clause.length).replace(/^\s+(?=[,;])/, "").trim()}`.trim();
  }
  // "... so the total is 50.75" only adds the two up: said when it does, and left for the reader of totals when it does not.
  return said.replace(ADDED_UP, (all: string, amount: string, between: string, fee: string, total: string) => ((parseAmount(amount) ?? 0) + (parseAmount(fee) ?? 0) === parseAmount(total) ? `${amount}${between}+ ${fee} fee` : all));
}

const FEE_IN_TOTAL = /(?<![\w.,#])(\d[\d,]*(?:\.\d{1,2})?)(?!\s*(?:x|pcs|pieces)\b)([^\d\n;+]{0,50}?)[\s,]+(?:(?:but|and|so|kaya)\s+)?(?:it\s+(?:was|is|became|came\s+(?:out\s+)?to|cost(?:\s+me)?)|i\s+paid|(?:the\s+|my\s+)?total(?:\s+(?:was|is|of))?|(?:for\s+|making\s+)?a\s+total\s+of|naging)\s+(?:₱\s*|php\s*)?(\d[\d,]*(?:\.\d{1,2})?)\s*(?:pesos?\s+)?(?:with|including|because\s+of|counting|kasama(?:\s+ang)?)\s+(?:the\s+|a\s+|its\s+)?(?:service\s+|transfer\s+|convenience\s+|processing\s+)?(?:fees?|charges?)\b/gi;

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
  // With no other sum there is no movement here to put it on: "I was charged 15 by Wallet A for the transfer".
  const rest = m ? text.replace(m[0], " ") : "";
  if (!m?.[1] || !MOVED.test(rest) || !/\d/.test(rest)) return null;
  return { figure: m[1], clause: m[0] };
}
