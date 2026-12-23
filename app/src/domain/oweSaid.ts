/**
 * Who owes whom, said as a fact: "Ben owes me 200", "Ana still owes me 500
 * for lunch", "I owe Dan 300".
 *
 * It is a loan nobody entered, or one that is on record already, and only the
 * ledger can say which. It went to the model, or was asked what kind of
 * income it was (23 December 2026 sweep). So it is held to the record first:
 * the same figure needs nothing, another figure is told with the one step
 * that makes them agree, and none at all is the card for lending it.
 */
import { figuresIn, type Centavos } from "./money";

export interface OweSaid {
  /** The name as typed. */
  readonly who: string;
  /** "My brother owes me 500": someone of theirs, not a name. */
  readonly mine: boolean;
  readonly amount: Centavos;
  /** What it was for, when said. */
  readonly what: string;
  readonly side: "theirs" | "mine";
}

const NOT_A_PERSON =
  /^(?:who|what|how|when|where|why|which|if|does|do|did|is|are|was|has|have|he|she|they|it|this|that|someone|somebody|anyone|everyone|everybody|nobody|no\s+one|one|the|a|an|all|and|so|but|because|since|i|we|you|sino|magkano|kung|remember|note)\b/i;
const FIGURE = String.raw`((?:₱|php\s*)?\d[\d,]*(?:\.\d{1,2})?\s*k?)(?:\s*(?:pesos?|php))?`;

export function readOweSaid(message: string): OweSaid | null {
  const t = message.trim().replace(/\s+/g, " ").replace(/^(?:btw|by\s+the\s+way|also|and|fyi)[\s,]+/i, "");
  if (!t || t.length > 120 || /[?\n]/.test(t)) return null;
  const theirs = new RegExp(String.raw`^((?:my\s+)?)([a-z][\w'\u2019.-]*(?:\s+[a-z][\w'\u2019.-]*){0,2}?)\s+(?:(?:still|now|already|also|just)\s+)*owes?\s+me\s+${FIGURE}(?:\s+(?:for|from)\s+(.{2,50}?))?\s*[.!]*$`, "i").exec(t);
  const mine = theirs ? null : new RegExp(String.raw`^i\s+(?:(?:still|now|also|just)\s+)*owe\s+((?:my\s+)?)([a-z][\w'\u2019.-]*(?:\s+[a-z][\w'\u2019.-]*){0,2}?)\s+${FIGURE}\s*[.!]*$`, "i").exec(t);
  const m = theirs ?? mine;
  const who = m?.[2]?.trim() ?? "";
  const amount = m?.[3] ? figuresIn(m[3])[0] : undefined;
  if (!m || !who || NOT_A_PERSON.test(who) || !amount || amount <= 0) return null;
  return { who, mine: (m[1] ?? "") !== "", amount, what: theirs ? (m[4] ?? "").trim() : "", side: theirs ? "theirs" : "mine" };
}

export interface OweReply {
  /** What to say. */
  readonly words: string;
  /** What makes the record agree, each a button that says it. */
  readonly says: readonly string[];
  /** The message to read instead, when the card for it is what helps. */
  readonly card: string | null;
}

/** `held` is what the record says stands between them on that side; null when there is no such person on it. */
export function oweReply(said: OweSaid, held: { readonly name: string; readonly amount: Centavos } | null, money: (c: Centavos) => string): OweReply {
  const name = held?.name ?? (said.mine ? `your ${said.who}` : said.who.replace(/^[a-z]/, (c) => c.toUpperCase()));
  const typed = said.mine ? `my ${said.who}` : said.who;
  const theirs = said.side === "theirs";
  const owes = theirs ? `${name} owes you` : `You owe ${name}`;
  const plain = (c: Centavos): string => money(c).replace(/^₱|,|\.00$/g, "");
  if (held && held.amount === said.amount) return { words: `**Yes: ${owes.replace(/^You/, "you")} ${money(held.amount)}.** That is what is on record, so there is nothing to add.`, says: [], card: null };
  if (held && held.amount > 0) {
    const gap = said.amount - held.amount;
    return {
      words:
        gap > 0
          ? `**On record ${owes.replace(/^You/, "you")} ${money(held.amount)}**, ${money(gap)} less than that. If the rest is new, add it.`
          : `**On record ${owes.replace(/^You/, "you")} ${money(held.amount)}**, ${money(-gap)} more than that. If some was paid back, add it.`,
      says: [gap > 0 ? (theirs ? `Lent ${name} ${plain(gap)}` : `Borrowed ${plain(gap)} from ${name}`) : theirs ? `${name} paid me back ${plain(-gap)}` : `Paid ${name} back ${plain(-gap)}`],
      card: null,
    };
  }
  return {
    words: theirs ? `Nothing on record says ${name} owes you. If you lent it, this is the card: pick the account it came from.` : `Nothing on record says you owe ${name}. If you borrowed it, this is the card: pick the account it went into.`,
    says: [],
    card: theirs ? `lent ${typed} ${plain(said.amount)}${said.what ? ` for ${said.what}` : ""}` : `borrowed ${plain(said.amount)} from ${typed}`,
  };
}
