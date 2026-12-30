/**
 * One bill the owner paid that is partly other people's.
 *
 * "Split 600 dinner with Ana and Ben, I paid cash" was read as Ben's own
 * money passed on, and "I paid 120 for lunch but 60 of it is Dan's" as the
 * whole lunch owed back (30 December 2026). A shared bill is always the same
 * entries: the owner's own part, which is spending, and one for each person,
 * which is money that comes back and is not.
 *
 * Only when the owner paid the whole of it and the people are named. "Split
 * lunch 300 with Ana" says who was there and not who paid: their half is
 * what they spent (`workedEntry`), as before. Centavos throughout: what an
 * equal split leaves over stays with the owner, so the parts add up to the
 * bill exactly.
 */
import { figuresAt } from "./entryRuns";
import { readSharedPayment } from "./entrySums";
import type { Centavos } from "./money";

export interface SplitBill {
  /** The owner's own part, any fee they paid beside it included. */
  readonly kept: Centavos;
  readonly fee: Centavos;
  /** That part as a sentence the entry reader knows. */
  readonly mine: string;
  readonly shares: readonly { readonly who: string; readonly back: Centavos; readonly said: string }[];
  /** An equal split, and among how many. */
  readonly ways: number | null;
}

const NAME = String.raw`(?:my\s+)?[a-z][a-z'-]*`;
const NAMES = String.raw`(${NAME}(?:\s*(?:,\s*(?:and\s+|at\s+)?|\s+and\s+|\s+at\s+|\s*&\s*)${NAME})*)`;
const SPLIT = String.raw`(?:(?:we\s+|i\s+)?(?:split|share[ds]?|divided?|naghati(?:an)?|hati(?:\s*-?\s*hati)?|hinati)(?:\s+(?:it|the\s+bill|this|that|equally|evenly|kami|namin))*)`;
/** They paid all of it: "I paid", "ako nagbayad", or a sentence that opens with paying. */
const I_PAID = /\b(?:i|ako)\s+(?:(?:just|already|first|muna|ang|yung)\s+)*(?:paid|payed|covered|shouldered|nagbayad)\b(?:\s+(?:for\s+)?(?:it|all|everything|the\s+(?:whole\s+)?bill|first|muna))*/i;
const OPENS_PAID = /^\s*(?:paid|bought|spent|nagbayad|binayaran(?:\s+ko)?|ordered)\b/i;
/** Someone else did, or everyone their own. */
const NOT_ME = /\b(?:kkb|each\s+(?:of\s+us\s+)?paid|paid\s+(?:their|our|his|her)\s+own|kanya-?\s*kanya)\b/i;
const NOT_A_NAME = /^(?:me|i|us|we|ako|kami|myself|them|him|her|it|the|a|an|my|cash|friends?|others?|everyone|people|today|yesterday|later|half|and|at|equally|evenly|ways?|three|two|four|five|because|so|but|using|via|from|on|in|for|with)$/i;

const plain = (v: number): string => (v % 100 === 0 ? String(v / 100) : `${Math.floor(v / 100)}.${String(v % 100).padStart(2, "0")}`);
const tidy = (s: string): string => s.replace(/\s+/g, " ").replace(/\s+(,|\.(?!\d))/g, "$1").replace(/^[\s,;.]+|[\s,;.]+$/g, "").trim();

function peopleIn(list: string): string[] {
  const out = list
    .split(/\s*,\s*(?:and\s+|at\s+)?|\s+and\s+|\s+at\s+|\s*&\s*/i)
    .map((n) => n.replace(/^my\s+/i, "my ").replace(/'s$/i, "").trim())
    .filter((n) => n && !/^(?:me|i|ako|us|myself)$/i.test(n));
  return out.some((n) => NOT_A_NAME.test(n)) ? [] : [...new Set(out)];
}

/** The bill as said, with another figure in it: where the word for the split was taken out, the thing, the account and the day are left. */
function withFigure(head: string, at: { readonly at: number; readonly len: number }, v: number): string {
  const line = tidy(`${head.slice(0, at.at)}${plain(v)}${head.slice(at.at + at.len)}`);
  return /^(?:i\s+)?(?:paid|bought|spent|ordered|nagbayad|binayaran)\b/i.test(line) ? line : `paid ${line}`;
}

function made(head: string, shares: readonly { who: string; back: number }[], ways: number | null): SplitBill | null {
  const found = figuresAt(head);
  const whole = found[0];
  if (found.length !== 1 || !whole) return null;
  const back = shares.reduce((s, x) => s + x.back, 0);
  if (shares.length === 0 || shares.length > 12 || shares.some((s) => s.back <= 0) || back >= whole.value) return null;
  return {
    kept: (whole.value - back) as Centavos,
    fee: 0 as Centavos,
    mine: withFigure(head, whole, whole.value - back),
    shares: shares.map((s) => ({ who: s.who, back: s.back as Centavos, said: `${withFigure(head, whole, s.back)}, ${s.who} will pay me back` })),
    ways,
  };
}

export function readSplitBill(told: string): SplitBill | null {
  const text = told.replace(/[’]/g, "'").replace(/\s+/g, " ").trim();
  if (NOT_ME.test(text)) return null;

  // "... but 60 of it is Dan's", "... 200 of it is for Ana and 100 is Ben's": each part said.
  const PART = new RegExp(String.raw`[\s,;.]*(?:(?:but|and|though)\s+)?(?:the\s+)?(?:₱|php\s*)?(\d[\d,]*(?:\.\d{1,2})?)\s*(?:pesos?\s*)?(?:of\s+(?:it|that|this|which)\s+)?(?:is|was|are|were)\s+(?:(${NAME})'s(?:\s+(?:share|part|food|order))?|for\s+(${NAME}))\b`, "gi");
  const said = [...text.matchAll(PART)];
  const paysBack = /\b(?:pay|paying|paid|give|return|owes?)\b[^.?!]{0,20}\b(?:me|back)\b|\bbabayaran\b/i.test(text.slice(said[0]?.index ?? 0));
  const first = said[0];
  if (first && /\bof\s+(?:it|that|this|which)\b/i.test(first[0]) && said.every((m) => m[2] || paysBack)) {
    const shares = said.map((m) => ({ who: (m[2] ?? m[3] ?? "").trim(), back: figuresAt(m[1] ?? "")[0]?.value ?? 0 }));
    if (!shares.some((s) => NOT_A_NAME.test(s.who)) && /\b(?:paid|bought|spent|ordered|binili|nagbayad|binayaran)\b/i.test(text.slice(0, first.index))) return made(text.slice(0, first.index), shares, null);
  }

  // "... Ana and Ben owe me 200 each".
  const each = new RegExp(String.raw`[\s,;.]*(?:(?:and|but|so)\s+)?\b${NAMES}\s+(?:both\s+|each\s+)?(?:owes?|will\s+(?:pay|give)|should\s+(?:pay|give)|have\s+to\s+pay)\s+me\s+(?:back\s+)?(?:₱|php\s*)?(\d[\d,]*(?:\.\d{1,2})?)\s*(?:pesos?\s*)?each(?:\s+(?:later|soon|back))*\s*[.!]*$`, "i").exec(text);
  if (each && (I_PAID.test(text.slice(0, each.index)) || OPENS_PAID.test(text))) {
    const back = figuresAt(each[2] ?? "")[0]?.value ?? 0;
    // "for dinner, Ana and Ben owe me": the dinner is what it was for, not one of them.
    const before = text.slice(0, each.index);
    const thing = /\b(?:for|on|sa|of|at)$/i.test(before.trim()) ? /^[^,&]*?(?=\s*(?:,|&|\band\b))/i.exec(each[1] ?? "")?.[0] ?? "" : "";
    const names = (each[1] ?? "").slice(thing.length).replace(/^\s*(?:,|&|and\b)\s*(?:and\b)?/i, "");
    return made(tidy(`${before} ${thing}`), peopleIn(names).map((who) => ({ who, back })), null);
  }

  // "Split 600 dinner with Ana and Ben, I paid", "paid 600 for dinner, split with Ana".
  const iPaid = I_PAID.test(text) || OPENS_PAID.test(text);
  const withWhom = new RegExp(String.raw`\s*\b(?:with|between|among|kasama(?:\s+si|\s+sina)?|ni|nina|kay)\s+(?:me\s*(?:,|and)\s*)?${NAMES}`, "i").exec(text);
  if (!iPaid || !withWhom || !new RegExp(String.raw`\b${SPLIT}`, "i").test(text)) return null;
  // The list stops where the sentence goes on: "with Ana and Ben using Wallet A".
  const listed = (withWhom[1] ?? "").split(/\s+(?=(?:using|via|from|in|on|yesterday|today|then|cash)\b)|\s*,\s*(?=(?:i|ako|we|he|she|they)\b)/i)[0] ?? "";
  const people = peopleIn(listed);
  if (people.length === 0) return null;
  const count = /\b(\d{1,2})\s*(?:-\s*)?ways?\b/i.exec(text);
  const ways = people.length + 1;
  if (count && Number(count[1]) !== ways) return null;
  const head = tidy(
    `${text.slice(0, withWhom.index)} ${text.slice(withWhom.index + withWhom[0].indexOf(listed) + listed.length)}`
      .replace(count ? count[0] : /$^/, " ")
      .replace(new RegExp(String.raw`[\s,;.]*(?:and\s+|but\s+|then\s+)?${SPLIT}\b(?:\s+(?:the|a|an|our))?`, "i"), " ")
      .replace(/^\s*(?:i\s+)?(?:paid|bought|spent)\b/i, " ")
      .replace(new RegExp(String.raw`[\s,;.]*(?:and\s+|but\s+)?${I_PAID.source}`, "i"), " ")
      .replace(/\b(?:they|he|she)(?:'ll|\s+will)\s+pay\s+me(?:\s+back)?(?:\s+(?:later|soon))?/i, " "),
  );
  const whole = figuresAt(head)[0];
  if (!whole) return null;
  const share = Math.floor(whole.value / ways);
  return made(head, people.map((who) => ({ who, back: share })), ways);
}

/** Every shape of it, the one with a fee beside the bill included (`readSharedPayment`). */
export function billShared(text: string): SplitBill | null {
  const one = readSharedPayment(text);
  if (one) return { kept: one.kept as Centavos, fee: one.fee as Centavos, mine: one.mine, shares: [{ who: one.who, back: one.back as Centavos, said: one.theirs }], ways: null };
  return readSplitBill(text);
}
