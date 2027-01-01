/**
 * "One was for Ana, she'll pay me back", "95 of it is Ben's", said under an
 * entry card: part of what was paid is someone else's to give back.
 *
 * 1 January 2027 sweep: it was answered "Money coming in is saved when it
 * arrives", and the card kept the whole sum as the owner's own spending.
 */
import { formatMoney, parseAmount, type Centavos } from "./money";

export interface CardShare {
  readonly who: string;
  readonly back: Centavos;
}

const WORDS: Readonly<Record<string, number>> = { one: 1, isa: 1, two: 2, dalawa: 2, three: 3, tatlo: 3 };

/** `each`: the price of one, when the card is "2 at PHP 95.00". */
export function readCardShare(said: string, amount: Centavos | null, each: Centavos | null): CardShare | null {
  const t = said.trim().replace(/[\u2018\u2019`]/g, "'").replace(/\s+/g, " ").replace(/[.!\s]+$/, "");
  if (amount === null || amount < 2 || !t || t.length > 110 || /[?\n#]/.test(t)) return null;
  const m = /^(?:(?:and|but|oh|also|wait|actually|ok(?:ay)?)[\s,]+)*(?:(half)|(one|isa|two|dalawa|three|tatlo)|(?:₱|php\s*)?(\d[\d,]*(?:\.\d{1,2})?))\s+(?:of\s+(?:it|them|that|those)\s+)?(?:was|were|is|are)\s+(?:for\s+)?(?:my\s+)?([a-z][a-z'-]*?)(?:'s)?\s*[,;]?\s+(?:and\s+|but\s+|so\s+|who\s+)?(?:(?:s?he|they|he)\s*(?:'ll|\s+will|'s\s+going\s+to|\s+is\s+going\s+to|\s+are\s+going\s+to)?|will|'ll)\s*(?:pay|give|return|send)(?:s|ing)?\s+(?:it\s+|me\s+|that\s+)*(?:back|later|for\s+it)(?:\s+(?:later|soon|tomorrow|on\s+\w+|next\s+\w+))?$/i.exec(t);
  if (!m) return null;
  const many = m[2] ? WORDS[m[2].toLowerCase()]! : 0;
  const back = m[1] ? (amount % 2 === 0 ? amount / 2 : 0) : many > 0 ? (each === null ? 0 : each * many) : (parseAmount(m[3]!) ?? 0);
  if (back <= 0 || back >= amount) return null;
  return { who: m[4]!.charAt(0).toUpperCase() + m[4]!.slice(1), back };
}

/** The whole purchase said again with the part that is someone else's, which `readSharedPayment` books as two. */
export const shareSaid = (what: string, amount: Centavos, account: string, share: CardShare): string =>
  `bought ${what.trim() || "something"} ${plain(amount)}${account ? ` ${account}` : ""}, ${plain(share.back)} of it was for ${share.who} who will pay me back`;

const plain = (v: Centavos): string => formatMoney(v).replace(/[^\d.]/g, "").replace(/\.00$/, "");
