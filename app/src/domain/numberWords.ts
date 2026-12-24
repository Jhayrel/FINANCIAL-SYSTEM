/**
 * Money written out in words.
 *
 * ── Why this exists ────────────────────────────────────────────────────────
 *
 * The owner writes properly when the message is long: "This morning I
 * withdrew a thousand pesos from my Maya account into cash, and the bank
 * charged me fifteen pesos for the withdrawal." Every figure in that sentence
 * is a word, and the reader on this device found none of them, so a message
 * that reads perfectly well to a person was worth nothing without a model.
 *
 * The model happens to handle these, which is exactly why it matters: the
 * reader here is what answers when the model is off, rate limited or refusing
 * the size of the request, and those are the moments when the owner least
 * wants to retype a paragraph.
 *
 * ── What it deliberately does not do ───────────────────────────────────────
 *
 * No fractions, no decimals in words, no "half". Money is centavos and a
 * guess at "two and a half thousand" is a wrong figure that looks right. It
 * reads what is unambiguous and leaves the rest alone.
 */

const UNITS: Readonly<Record<string, number>> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fourty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

const SCALES: Readonly<Record<string, number>> = {
  hundred: 100,
  thousand: 1_000,
  million: 1_000_000,
};

/** Words that can sit inside a written number without breaking it. */
const GLUE = new Set(["and", "a", "an"]);

const WORD = /[a-z]+/;

/**
 * Every number written in words, in the order they appear.
 *
 * "a thousand pesos ... fifteen pesos ... a hundred and twenty pesos" reads
 * as 1000, 15, 120. A run of words is one number: the run ends at anything
 * that is not part of one, which is what keeps "twenty pesos for thirty
 * minutes" from becoming a single figure.
 */
export function numbersInWords(text: string): number[] {
  const words = text.toLowerCase().split(/[^a-z]+/).filter((w) => WORD.test(w));
  const found: number[] = [];

  let total = 0;
  let current = 0;
  let open = false;
  /** "a" and "and" only count once something has started, or before a scale. */
  let pendingGlue = false;

  /** Only "one" so far: "a new one", "the last one" and "this one" name a thing. One peso is said with the peso. */
  let onlyOne = false;
  const close = (next = ""): void => {
    if (open) {
      const value = total + current;
      if (value > 0 && !(onlyOne && !/^(?:pesos?|piso|php)$/.test(next))) found.push(value);
    }
    total = 0;
    current = 0;
    open = false;
    pendingGlue = false;
  };

  for (const word of words) {
    const unit = UNITS[word];
    const scale = SCALES[word];

    if (unit !== undefined) {
      onlyOne = !open && word === "one";
      current += unit;
      open = true;
      pendingGlue = false;
      continue;
    }

    if (scale !== undefined) {
      /*
       * "a hundred" and "hundred" both mean one of them. Without this, "a
       * hundred and twenty" started at zero and came out as twenty.
       */
      const multiplier = current === 0 ? 1 : current;
      if (scale === 1_000 || scale === 1_000_000) {
        total = (total + multiplier) * scale;
        current = 0;
      } else {
        current = multiplier * scale;
      }
      onlyOne = false;
      open = true;
      pendingGlue = false;
      continue;
    }

    if (GLUE.has(word)) {
      // "a" before a scale is part of the number; anywhere else it ends it.
      if (word === "and" && open) continue;
      if ((word === "a" || word === "an") && !open) {
        pendingGlue = true;
        continue;
      }
      if (pendingGlue) continue;
      close(word);
      continue;
    }

    close(word);
  }

  close();
  return found;
}

/**
 * The first number written in words, as centavos, or null.
 *
 * Whole pesos only: a written number has no centavos in it, and inventing
 * some would be a figure nobody typed.
 */
export function centavosInWords(text: string): number | null {
  const [first] = numbersInWords(text);
  return first === undefined ? null : first * 100;
}

const ONES = "one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen";
const TENS = "twenty|thirty|forty|fourty|fifty|sixty|seventy|eighty|ninety";
const UNDER_100 = String.raw`(?:(?:${TENS})(?:[\s-]+(?:one|two|three|four|five|six|seven|eight|nine))?|${ONES})`;
const UNDER_1000 = String.raw`(?:(?:(?:${UNDER_100}|an?)\s+)?hundred(?:(?:\s+and)?\s+${UNDER_100})?|${UNDER_100})`;
const THOUSANDS = String.raw`(?:(?:${UNDER_1000}|an?)\s+)?thousand(?:(?:\s+and|\s*,)?\s+${UNDER_1000})?`;
const FIGURE = String.raw`(?:(?:(?:${UNDER_1000}|an?)\s+)?million(?:(?:\s+and|\s*,)?\s+(?:${THOUSANDS}|${UNDER_1000}))?|${THOUSANDS}|${UNDER_1000})`;

/** One written number, by its scales: "one million two hundred thousand" is 1,200,000. */
function valueOf(words: string): number {
  const w = words.toLowerCase().replace(/[-,]/g, " ").replace(/\s+/g, " ").trim();
  for (const [name, by] of [["million", 1_000_000], ["thousand", 1_000], ["hundred", 100]] as const) {
    const at = w.search(new RegExp(`\\b${name}\\b`));
    if (at < 0) continue;
    const front = w.slice(0, at).trim();
    const back = w.slice(at + name.length).replace(/^\s*and\b/, "").trim();
    return (front === "" || front === "a" || front === "an" ? 1 : valueOf(front)) * by + (back ? valueOf(back) : 0);
  }
  return w.split(" ").reduce((sum, x) => sum + (UNITS[x] ?? 0), 0);
}

const PESOS = new RegExp(String.raw`(?<![\w-])(${FIGURE})\s+(pesos?|piso|php)\b(?:\s+and\s+(${UNDER_100})\s+(?:centavos?|cents?))?`, "gi");
const SCALED = new RegExp(String.raw`(?<![\w-])(${FIGURE})(?![\w-])`, "gi");
/** What is counted or measured, never paid: "two hundred steps". */
const COUNTED = /^\s+(?:and\s+a\s+half|half|steps?|people|persons?|times|days?|weeks?|months?|years?|hours?|minutes?|seconds?|met(?:er|re)s?|km|kilomet\w*|kilos?|kg|grams?|words?|pages?|entries|records|percent|calories|reps?|items?|pieces?|pcs|units?|points?|followers?|views?|students?|guests?|friends?|miles?|feet|thousand|hundred|million)\b/i;
/** Money is what comes before it: "I spent two hundred and fifty more". */
const PAID = /\b(?:spent|spend|paid|pay|costs?|bought|buy|sent|send|gave|give|received?|got|withdr[ae]w|transferr?ed|transfer|moved?|put|earned?|owes?|borrowed|borrow|lent|lend|loaned|deposited|added?|worth|charged|fees?\s+of|amount\s+of|total\s+of|price\s+(?:is|was))\s+(?:me\s+|him\s+|her\s+|them\s+|my\s+\w+\s+|about\s+|around\s+|only\s+|just\s+|another\s+|an?\s+extra\s+|over\s+|almost\s+|nearly\s+|exactly\s+)*$/i;

/**
 * Money written out in words, as figures, where the sentence says it is money.
 *
 * A long message was read as if its written amounts were not there: "at lunch
 * I spent two hundred and fifty more" had no entry, and the "fifteen pesos"
 * the bank charged was no fee (the owner's own message, replayed 24 December
 * 2026). With the figure in its place every reader sees it. Before "pesos" any
 * number is money; with a hundred or a thousand in it, one that was paid, sent
 * or received. A count ("two hundred steps") and a half ("two and a half
 * thousand") are left as they are.
 */
export function moneyInFigures(text: string): string {
  return text
    .replace(PESOS, (all: string, words: string, peso: string, cents: string | undefined, at: number, from: string) => {
      if (/\b(?:half|point|quarter)\s+(?:a\s+|of\s+)?$/i.test(from.slice(0, at))) return all;
      return `${valueOf(words)}${cents ? `.${String(valueOf(cents)).padStart(2, "0")}` : ""} ${peso}`;
    })
    .replace(SCALED, (all: string, words: string, at: number, from: string) => {
      if (!/\b(?:hundred|thousand|million)\b/i.test(words) || COUNTED.test(from.slice(at + all.length)) || !PAID.test(from.slice(0, at))) return all;
      return String(valueOf(words));
    });
}
