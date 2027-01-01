/**
 * "Split it half Cash half Wallet B", "100 from Cash and the rest Wallet B",
 * "split it in two", said of the entry card on screen: the card in parts.
 *
 * 1 January 2027 sweep: with a PHP 90.00 coffee card open, "split it half
 * Cash half Wallet B" moved all of it to Wallet B without a word, so one
 * account was charged for both. The parts always add up to the card to the
 * centavo, an odd one staying with the first. Null for anything that is not
 * said exactly, and for a card that cannot be halved.
 */
import { figuresAt } from "./entryRuns";
import { formatMoney, type Centavos } from "./money";

/** The line under each part, and how one is told from a card said twice. */
export const splitNote = (whole: Centavos): string => `Part of ${formatMoney(whole)}, split as you said.`;
export const SPLIT_NOTE = /^Part of .+, split as you said\.$/;

export interface CardPart {
  readonly amount: Centavos;
  /** The account said for it, or "" to keep the card's own. */
  readonly account: string;
}

const LEAD = String.raw`^\s*(?:(?:ok(?:ay)?|no|wait|actually|and|then|please|pls|can\s+you|could\s+you|oh|also|i|we)\b[\s,]*)*`;
const SPLIT = String.raw`(?:split|divide|break|hati(?:in)?|cut|pay|paid|put|make|it\s+was|it'?s|that\s+was)`;
const IT = String.raw`(?:\s+(?:it|that|this|the\s+(?:amount|entry|card|payment)|all\s+of\s+it))?(?:\s+up)?`;
const BY = String.raw`(?:(?:from|in|into|on|using|via|by|with|to|out\s+of|sa)\s+)?(?:my\s+)?`;
const COUNT: Readonly<Record<string, number>> = { two: 2, half: 2, halves: 2, three: 3, four: 4, "2": 2, "3": 3, "4": 4 };

const even = (amount: Centavos, accounts: readonly string[]): readonly CardPart[] => {
  const each = Math.floor(amount / accounts.length);
  return accounts.map((account, i) => ({ account, amount: i === 0 ? amount - each * (accounts.length - 1) : each }));
};

/** The card's parts as said, or null. `named` gives the account some words name, or "". */
export function splitsCard(said: string, amount: Centavos | null, named: (words: string) => string): readonly CardPart[] | null {
  const t = said.trim().replace(/[\u2018\u2019`]/g, "'").replace(/\s+/g, " ").replace(/[.!\s]+$/, "");
  if (amount === null || amount < 2 || !t || t.length > 100 || /[?\n#]/.test(t)) return null;
  const two = (a: string, b: string): readonly [string, string] | null => {
    const [x, y] = [named(a), named(b)];
    return x && y && x !== y ? [x, y] : null;
  };

  // "Half Cash half Wallet B", "split it half from Cash and half from Wallet B".
  const halves = new RegExp(`${LEAD}(?:${SPLIT}${IT}[\\s,:]+)?half\\s+(?:of\\s+it\\s+)?${BY}(.+?)[\\s,]+(?:and\\s+)?(?:the\\s+)?(?:other\\s+)?half\\s+${BY}(.+)$`, "i").exec(t);
  if (halves) {
    const pair = two(halves[1]!, halves[2]!);
    return pair ? even(amount, pair) : null;
  }

  // "Split it between Cash and Wallet B".
  const between = new RegExp(`${LEAD}(?:split|divide|hati(?:in)?)${IT}\\s+(?:evenly\\s+|equally\\s+|in\\s+half\\s+)?(?:between|across|among)\\s+(?:my\\s+)?(.+?)\\s+(?:and|&)\\s+(?:my\\s+)?(.+)$`, "i").exec(t);
  if (between) {
    const pair = two(between[1]!, between[2]!);
    return pair ? even(amount, pair) : null;
  }

  // "Split it in two", "split it into 3".
  const count = new RegExp(`${LEAD}(?:split|divide|break|hati(?:in)?|cut)${IT}\\s+(?:(?:in|into)\\s+)?(two|three|four|half|halves|[234])(?:\\s+(?:parts?|entries|cards|equal\\s+parts?))?$`, "i").exec(t);
  const parts = count ? COUNT[count[1]!.toLowerCase()] : undefined;
  if (parts) return amount >= parts ? even(amount, Array.from({ length: parts }, () => "")) : null;

  // "100 from Cash and the rest Wallet B", "100 Cash and 200 Wallet B".
  const figures = figuresAt(t);
  const sums = new RegExp(`${LEAD}(?:${SPLIT}${IT}[\\s,:]+)?(?:₱\\s*|php\\s*)?\\d[\\d,.]*\\s*(?:pesos?\\s+|php\\s+)?${BY}(.+?)[\\s,]+(?:and\\s+)?(?:(?:the\\s+)?(rest|remaining|balance|natira)|(?:₱\\s*|php\\s*)?\\d[\\d,.]*(?:\\s*(?:pesos?|php))?)\\s+${BY}(.+)$`, "i").exec(t);
  const pair = sums ? two(sums[1]!, sums[3]!) : null;
  const first = figures[0]?.value ?? 0;
  if (!sums || !pair || first <= 0 || first >= amount) return null;
  const second = sums[2] ? amount - first : (figures[1]?.value ?? 0);
  if (figures.length !== (sums[2] ? 1 : 2) || first + second !== amount) return null;
  return [
    { amount: first, account: pair[0] },
    { amount: second, account: pair[1] },
  ];
}
