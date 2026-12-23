/**
 * Money between two of the owner's own accounts, however short it is typed.
 *
 * "500 cash to wallet b", "wallet a > savings 300 fee 15": two of their
 * accounts, one figure and nothing else said is a transfer. It took the word
 * "transfer" to be read as one, so the shortest way to type it got no card
 * when no model answered, and beside a purchase it lent its accounts to it:
 * "lunch 120 cash and 500 wallet a to wallet b" was two lunches (23 December
 * 2026 sweep). Read here by what is said, never by a verb.
 */

import { withoutDate } from "./dayWords";

const FIGURE = String.raw`(?:₱|php\s*)?\d[\d,]*(?:\.\d+)?k?`;
const FIGURES = new RegExp(String.raw`${FIGURE}(?:\s*(?:pesos?|php)\b)?`, "gi");

const FEE = String.raw`(?:(?:an?\s+)?${FIGURE}\s*(?:pesos?\s+)?(?:(?:transaction|transfer|service)\s+)?(?:fees?|charges?)|(?:an?\s+)?(?:(?:transaction|transfer|service)\s+)?(?:fees?|charges?)\s*(?:of|is|was|:)?\s*${FIGURE}|no\s+fees?)`;
const FEES = new RegExp(String.raw`(?:[,+]\s*|\b(?:with|plus|and)\s+)?\b${FEE}(?![\w%])`, "gi");
const FEE_ALONE = new RegExp(String.raw`^\s*(?:(?:with|plus|and|may)\s+)?${FEE}\s*[.!]*\s*$`, "i");

const DAY = String.raw`(?:today|yesterday|kanina|kahapon|kagabi|ngayon|earlier|just\s+now|this\s+(?:morning|afternoon|evening)|last\s+night)`;
const DAYS = new RegExp(String.raw`\b${DAY}\b`, "gi");
const MOVING = /^\s*(?:(?:i|we|ako)\s+)?(?:(?:just|also|then|already)\s+)*(?:transfer(?:red)?|moved?|withdr[ae]w|deposit(?:ed)?|sent|send|nilipat|lipat|put)\s+/i;
const TO = String.raw`\s*(?:\b(?:to|into|papuntang|papunta\s+sa)\b|-*>|=>|→)\s*`;

const flat = (v: string): string => ` ${v.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;

/** One of these names, as it may be typed. Empty when there is none. */
export function accountPattern(accounts: readonly string[]): string {
  const names = [...accounts]
    .flatMap((a) => [flat(a).trim(), flat(a.replace(/\([^)]*\)/g, " ")).trim()])
    .filter((n) => n.length > 1)
    .sort((a, b) => b.length - a.length);
  return names.length > 0 ? `(?:${names.map((n) => n.replace(/ /g, "[^a-z0-9]+")).join("|")})` : "";
}

/** Every account a message names, in the order said. The longest name wins: "Savings Bank" is one account, never also "Savings". */
export function accountsIn(text: string, accounts: readonly string[]): string[] {
  const pattern = accountPattern(accounts);
  if (!pattern) return [];
  const short = (a: string): string => flat(a.replace(/\([^)]*\)/g, " ")).trim();
  const found = [...text.matchAll(new RegExp(String.raw`(?<![a-z0-9])${pattern}(?![a-z0-9])`, "gi"))].flatMap((m) => {
    const said = flat(m[0]).trim();
    return accounts.find((a) => flat(a).trim() === said) ?? accounts.find((a) => short(a) === said) ?? [];
  });
  return [...new Set(found)];
}

/** The words left once the figure, the fee, the day and the polite words are out. */
function bareWords(text: string): { readonly words: string; readonly figures: number } {
  const bare = withoutDate(text.replace(FEES, " "))
    .replace(DAYS, " ")
    // What it was for is its description: "500 cash to wallet a for the trip".
    .replace(/[\s,]*\bfor\s+(?:(?:the|my|our)\s+)?[a-z][a-z' ]{1,40}\s*[.!]*\s*$/i, " ")
    .replace(/^\s*(?:(?:ok(?:ay)?|also|and|then|so|from)\b[\s,]*)+/i, " ")
    .replace(/(?:\s+(?:please|pls|po|lang|only|all|both|on|noong|nung))+\s*[.!]*\s*$/i, " ");
  return { figures: (bare.match(FIGURES) ?? []).length, words: bare.replace(FIGURES, " ").replace(/[,;.]+/g, " ").replace(/\s+/g, " ").trim() };
}

export interface Between {
  /** Where it came from, as typed. Empty when it is put in savings and nothing says. */
  readonly from: string;
  readonly to: string;
}

/** The two accounts of a message that is a transfer between them and nothing else. */
export function betweenAccounts(text: string, accounts: readonly string[]): Between | null {
  const account = accountPattern(accounts);
  if (!account || text.length > 120 || /[?\n]/.test(text)) return null;
  const { words, figures } = bareWords(text.replace(MOVING, " "));
  if (figures !== 1) return null;
  const one = String.raw`(?:my\s+|the\s+)?(${account})(?:\s+(?:account|wallet))?`;
  const there = new RegExp(String.raw`^(?:from\s+)?${one}${TO}${one}$`, "i").exec(words);
  const back = there ? null : new RegExp(String.raw`^(?:to|into)\s+${one}\s+from\s+${one}$`, "i").exec(words);
  const from = there?.[1] ?? back?.[2] ?? "";
  const to = there?.[2] ?? back?.[1] ?? "";
  if (from && to) return flat(from) === flat(to) ? null : { from, to };
  // To savings alone, it is put there, and where it came from is asked.
  const saved = new RegExp(String.raw`^(?:to|into)\s+${one}$`, "i").exec(words)?.[1] ?? "";
  return /\b(?:savings?|reserve|emergency|goal|fund|time\s+deposit)\b/i.test(saved) ? { from: "", to: saved } : null;
}

/** The same, with its verb said. Null when it is not one, or says it already. */
export function saidAsTransfer(text: string, accounts: readonly string[]): string | null {
  if (MOVING.test(text) || !betweenAccounts(text, accounts)) return null;
  return `transfer ${text.trim().replace(/\s*(?:-*>|=>|→)\s*/, " to ")}`;
}

const CUT = /(\s*(?:,(?!\d{3}\b)|;|\n|&|\.(?=\s+[a-z₱\d])|\b(?:and|then|tapos)\b)\s*(?:(?:and|then|tapos|also)\b\s*)*)/i;

/**
 * A message of several entries with a transfer among them, cut so that each
 * keeps its own accounts. Null when there is no transfer in it, or when a
 * part of it cannot stand alone.
 *
 * `cameInto` says which account a part's money came into, for "salary 9000
 * wallet b then 2000 to savings": the 2,000 is out of that.
 */
export function movesApart(text: string, accounts: readonly string[], cameInto: (part: string) => string): readonly { readonly text: string; readonly moves: boolean }[] | null {
  const account = accountPattern(accounts);
  if (!account || text.length > 400) return null;
  const bits = text.split(CUT);
  const pieces = bits.filter((_b, i) => i % 2 === 0).map((b) => b.trim());
  if (pieces.length < 2 || pieces.some((p) => !p)) return null;

  const out: { text: string; moves: boolean; source: string }[] = [];
  const onlyTo = new RegExp(String.raw`^(?:to|into)\s+(?:my\s+|the\s+)?(${account})(?:\s+(?:account|wallet))?$`, "i");
  const drawn = new RegExp(String.raw`^\s*(?:(?:i|we)\s+)?(?:(?:just|also|then)\s+)*((?:withdr[ae]w|nag-?withdraw)\b).*?\b(${account})\s*(?:${DAY})?\s*[.!]*$`, "i");
  const onlyFrom = new RegExp(String.raw`^(?:from\s+)?(?:my\s+|the\s+)?(${account})(?:\s+(?:account|wallet))?$`, "i");
  let moved = false;
  let drew = "";
  for (const [i, piece] of pieces.entries()) {
    const last = out[out.length - 1];
    if (FEE_ALONE.test(piece)) {
      // "…, 15 fee" is the transfer's before it.
      if (!last?.moves) return null;
      last.text = `${last.text} with ${piece.replace(/^\s*(?:with|plus|and|may)\s+/i, "")}`;
      continue;
    }
    const both = betweenAccounts(piece, accounts);
    const to = both ? null : (onlyTo.exec(bareWords(piece.replace(MOVING, " ")).words)?.[1] ?? null);
    const source = both?.from || last?.source || "";
    if ((both || to) && bareWords(piece).figures === 1 && (both?.from || to || both?.to)) {
      const into = both?.to ?? to ?? "";
      if (to && !source) return null;
      const lent = !both?.from && source && flat(source) !== flat(into) ? ` from ${source}` : "";
      out.push({ text: `${MOVING.test(piece) ? piece : `transfer ${piece.replace(/\s*(?:-*>|=>|→)\s*/, " to ")}`}${lent}`, moves: true, source });
      moved = true;
      continue;
    }
    const { words, figures } = bareWords(piece);
    const taken = figures === 1 ? drawn.exec(piece) : null;
    // "Withdrew 1000 wallet a and 2000 wallet b": the second is withdrawn too.
    if (taken || (drew && figures === 1 && onlyFrom.test(words))) {
      drew = taken?.[1] ?? drew;
      out.push({ text: taken ? piece : `${drew} ${piece}`, moves: true, source: "" });
      moved = true;
      continue;
    }
    drew = "";
    // Anything else has to say how much of its own, or be more words of the one before it that is no transfer.
    if (!/\d/.test(piece)) {
      if (!last || (last.moves && !/^for\s/i.test(piece))) return null;
      last.text = last.moves ? `${last.text} ${piece}` : `${last.text}${bits[i * 2 - 1] ?? ", "}${piece}`;
      continue;
    }
    if (last && !last.moves) {
      last.text = `${last.text}${bits[i * 2 - 1] ?? ", "}${piece}`;
      last.source = cameInto(piece) || last.source;
    } else out.push({ text: piece, moves: false, source: cameInto(piece) });
  }
  if (!moved || out.length < 2) return null;

  // A day said first, or last, is said of all of them.
  const dayOf = (part: string): string => new RegExp(String.raw`\b${DAY}\b`, "i").exec(part)?.[0] ?? "";
  const shared = new RegExp(String.raw`^\s*(${DAY})\b`, "i").exec(text)?.[1] ?? new RegExp(String.raw`\b(${DAY})\s*[.!]*\s*$`, "i").exec(text)?.[1] ?? "";
  return out.map((part) => ({ moves: part.moves, text: shared && !dayOf(part.text) ? `${part.text} ${shared}` : part.text }));
}
