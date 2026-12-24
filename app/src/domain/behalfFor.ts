/**
 * Money that is someone else's, known from the ledger rather than the words.
 *
 * The owner, 27 September 2026: "the globe postpaid thats my fathers
 * personal phone subscription but I am the one that paying but he gives
 * money so means its not technically my spending". Their payments for it
 * were filed On behalf of Father, and the next one would still have been
 * read as their own bill: "paid globe postpaid 599 gcash" came back as
 * Bills, "paid my father's globe postpaid" as paying back a debt they owe
 * him, and "papa gave me 600 for his globe postpaid" as their income.
 *
 * Nothing in those sentences says "on behalf". What says it is the ledger:
 * the latest rows about Globe Postpaid are movements with Father. So a
 * sentence about a thing is read as that person's when their rows are the
 * ones that name it now.
 *
 * Naming the person is not enough on its own. "papa gave me 1000 allowance"
 * is income, and so is every "Cash given by my father" already in the
 * ledger. Only the words ("he will pay me back", "not mine") or their own
 * thing make it theirs.
 */

import { owedChange } from "./debt";
import { PAID_FOR_ME, readBehalf } from "./debtSentence";
import { formatMoney } from "./money";
import type { Centavos } from "./money";
import type { BehalfPerson, DebtEffect, IsoDate, Transaction } from "./types";

export type { BehalfPerson };

/**
 * What the family calls each other, in English and Tagalog.
 *
 * Their Father is "papa" in half their sentences. "ate" is left out: it is
 * also the English past of eat, and "ate 200 lunch" names nobody.
 */
const KIN: readonly (readonly string[])[] = [
  ["father", "papa", "dad", "daddy", "tatay", "itay", "papi"],
  ["mother", "mama", "mom", "mommy", "mum", "nanay", "inay", "mami"],
  ["grandmother", "grandma", "lola"],
  ["grandfather", "grandpa", "lolo"],
  ["aunt", "auntie", "tita"],
  ["uncle", "tito"],
  ["brother", "kuya"],
];

const wordsOf = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/['’]s\b/g, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/** Every word that names this person: their name, and what the family calls them. */
function callsFor(name: string): Set<string> {
  const own = wordsOf(name).filter((w) => !NOT_A_NAME.has(w));
  const kin = KIN.find((group) => own.some((w) => group.includes(w)));
  return new Set([...own, ...(kin ?? [])]);
}

/**
 * Words in a person's entry that are not them.
 *
 * The owner's entry for their aunt is "Tita Joan's money", and "money" is in
 * half of every sentence about money: "my money" was read as naming her.
 */
const NOT_A_NAME = new Set(["money", "cash", "fund", "funds", "share", "the", "of", "for", "my", "and", "ni", "kay", "ng", "sa", "pera"]);

/** Whether the sentence names them. "my father's", "fathers", "papa" and "Father" all do. */
export function namesPerson(text: string, name: string): boolean {
  const calls = callsFor(name);
  const said = wordsOf(text);
  const own = wordsOf(name);
  // A name of several words is named whole; a family word on its own is enough.
  if (own.length > 1 && said.join(" ").includes(own.join(" "))) return true;
  return said.some((w) => calls.has(w) || (w.endsWith("s") && calls.has(w.slice(0, -1))));
}

/** Words that say nothing about what the money was for. */
const PLAIN = new Set([
  "paid", "pay", "pays", "paying", "payment", "payed", "bayad", "sent", "send", "gave", "give", "given", "gives",
  "bought", "buy", "transfer", "transferred", "received", "receive", "money", "cash", "from", "with", "this",
  "that", "their", "them", "they", "your", "mine", "month", "monthly", "today", "yesterday", "kanina", "para",
  "bill", "bills", "fee", "fees", "wallet", "balance", "amount", "account", "plan",
]);

/** Money coming to the owner: "papa gave me", "received from", "binigyan ako". */
const TOWARD_YOU =
  /\b(?:gave me|give me|gives me|given me|sent me|send me|sends me|paid me|pays me|transferred me|received|receive|got|natanggap|binigyan ako|nagbigay|bigay ni|padala ni|nagpadala sa akin)\b/i;
/** Money leaving the owner. */
const AWAY_FROM_YOU =
  /\b(?:paid|pay|payed|paying|sent|send|bought|buy|gave|give|transferred|transfer|loaded|returned?|spent|used|passed|handed|refunded|bayad|nagbayad|binayaran|binili|pinadala|binalik|sinauli|ginastos)\b/i;
/** Given up on by them: "Dan will not pay the rest", "he can't pay it anymore". "Not yet" and "this month" are only late. */
const WILL_NOT_PAY = /\b(?:will\s+not|won'?t|can'?t|cannot|can\s+not|never(?:\s+going\s+to)?|refuses?\s+to|is\s+not\s+going\s+to|isn'?t\s+going\s+to)\s+(?:be\s+able\s+to\s+)?(?:re)?pay\b|\bhindi\s+na\s+(?:siya\s+|sya\s+)?(?:mag)?babayad/i;
const ONLY_LATE = /\b(?:yet|until|till|today|tonight|tomorrow|this\s+(?:week|month)|now|muna|pa|if|kung|kapag|unless|maybe|might)\b/i;
/** Let go by the owner: "forget what Dan owes me". */
const LET_GO = /\b(?:forget|let\s+(?:it\s+|that\s+)?go|waive|write\s+(?:it\s+)?off|written\s+off|no\s+need\s+to\s+pay|libre\s+ko\s+na)\b/i;
/** Kept by the owner, with their say so: "I kept the 200 from mom". */
const KEPT = /\b(?:kept|keep|keeping)\b/i;

/** They said they will not pay, for good. */
export const wontPay = (text: string): boolean => WILL_NOT_PAY.test(text) && !ONLY_LATE.test(text);

/**
 * They are the one who paid: "Dan paid the rest", "mom returned 500". A name
 * and then the payment itself, so "papa paid meralco 1800" (his own bill,
 * paid by him) is not money coming back.
 */
function theyPaid(text: string, name: string): boolean {
  const m = /^\s*(?:ok(?:ay)?\s+|so\s+|yes\s+|and\s+|my\s+)*([a-z]+(?:\s+[a-z]+)?)\s+(?:already\s+|just\s+|finally\s+|now\s+|also\s+)?(?:(?:gave|sent|transferred)(?=(?:\s+me)?\s+back\b|\s+(?:₱|php\s*)?[\d,.]+k?\s+back\b)|(?:paid|payed|pays|returned|settled|reimbursed|refunded)\b)\s*(?:me\b|back\b|the\s+(?:rest|balance|full|whole|remaining)|in\s+full|everything|it\b|half|another|only|(?:his|her|their)\s+(?:share|part|half|debt|utang)|(?:₱|php\s*)?\d|$)/i.exec(text);
  return m !== null && !/^(?:i|we|she|he|they|you)$/i.test(m[1] ?? "") && namesPerson(m[1] ?? "", name);
}

/** Which way the money went, from the owner's side, or null when the words do not say. */
export function directionOf(text: string): "in" | "out" | null {
  if (TOWARD_YOU.test(text)) return "in";
  if (AWAY_FROM_YOU.test(text)) return "out";
  return null;
}

/** The effect a movement has on their side, from which way the money went. */
function effectFor(side: BehalfPerson["side"], direction: "in" | "out" | null): DebtEffect | undefined {
  if (direction === null) return undefined;
  if (side === "owed") return direction === "out" ? "lend" : "collect";
  return direction === "in" ? "draw" : "repay";
}

export interface BehalfRead {
  readonly person: BehalfPerson;
  /** Undefined when the words do not say which way the money went: the card asks. */
  readonly effect: DebtEffect | undefined;
  /** Why: shown on the card, so a wrong guess is visible. */
  readonly because: string;
}

/**
 * The person a sentence is about, and what happened, or null when it is the
 * owner's own money.
 *
 * `transactions` decide whose a thing is: a word from the sentence belongs
 * to a person when the latest row naming it is theirs, and at least half of
 * the year's rows naming it are. "load" bought once for Father yesterday
 * does not make every load his. And the amount has to be like theirs: a
 * postpaid plan of your own at twice his price is yours.
 */
export function behalfFor(
  text: string,
  transactions: readonly Transaction[],
  people: readonly BehalfPerson[],
  asOf: IsoDate,
  amount: Centavos | null,
  /** Wallet names and the like, which never say whose a thing is. */
  ignore: readonly string[] = [],
): BehalfRead | null {
  if (people.length === 0) return null;
  // "Mom paid my tuition, I will pay it back": Mom's money, spent on the owner. Never the owner's, spent for Mom.
  if (PAID_FOR_ME.test(text)) return null;
  const said = readBehalf(text);
  /** What stands on a line today: what they owe on one side, what is held for them on the other. */
  const standing = (id: string): Centavos => transactions.filter((t) => t.debtId === id && t.date <= asOf).reduce((sum, t) => sum + owedChange(t), 0);
  const direction = people.some((p) => theyPaid(text, p.name)) ? "in" : directionOf(text);
  /*
   * One person can have a line on each side: what they owe you, and what
   * you hold of theirs (the Add form starts the second when it is first
   * used). The words pick the side, so "gave mom back 200 of her money" is
   * the line that holds hers, not the one where she owes (21 December 2026
   * sweep). Money in for a thing of theirs is held for them.
   */
  const everyNamed = people.filter((p) => namesPerson(text, p.name));
  const forTheirThing = direction === "in" && /\b(?:for|to\s+(?:pay|cover|buy|settle)(?:\s+for)?)\s+(?:his|her|their)\s+[a-z]+|\bpara\s+(?:sa\s+)?[a-z]+\s+(?:niya|nila)\b/i.test(text);
  const wantSide = said?.side ?? (forTheirThing ? "held" : undefined);
  /*
   * One name, two lines: money paid for Mom and money held for her. Paying
   * her bill is from her own money while there is some, and what she gives
   * back is for what was paid for her (23 December 2026: "i paid moms
   * electricity 1800 cash", with 2,000 of hers in hand, was booked as the
   * owner's own bill and counted as spending).
   */
  const open = everyNamed.filter((p) => standing(p.id) > 0);
  const named =
    everyNamed.find((p) => p.side === wantSide && !(direction === "out" && wantSide === "held" && said?.effect === "draw")) ??
    (direction === "out" ? open.find((p) => p.side === "held") : direction === "in" ? open.find((p) => p.side === "owed") : undefined) ??
    everyNamed.find((p) => p.side === wantSide) ??
    everyNamed[0];

  // Let go, or kept, by name: the effect is in the words whichever verb came with them.
  const asked = /\?\s*$/.test(text);
  const owing = open.find((p) => p.side === "owed");
  if (owing && !asked && (wontPay(text) || (LET_GO.test(text) && /\bowes?\b|\bowed\b|\butang\b/i.test(text)))) {
    return { person: owing, effect: "writeoff", because: `${owing.name} still owes ${formatMoney(standing(owing.id))}.` };
  }
  if (owing && !asked && theyPaid(text, owing.name)) {
    return { person: owing, effect: "collect", because: `${owing.name} still owes ${formatMoney(standing(owing.id))}.` };
  }
  const holding = open.find((p) => p.side === "held");
  if (holding && !asked && KEPT.test(text) && direction !== "in") {
    return { person: holding, effect: "writeoff", because: `${formatMoney(standing(holding.id))} of ${holding.name}'s is still with you.` };
  }

  if (named && said) {
    return {
      person: named,
      // "Bought office supplies for boss" takes money out, whatever "for boss" says on its own.
      effect: said.side === named.side && !(said.effect === "draw" && direction === "out") ? said.effect : effectFor(named.side, direction),
      because: `${named.name} is on your On behalf list.`,
    };
  }

  /*
   * Money of theirs still held, and money going out to them: passing it on.
   * "I gave tita joan her 25000 from gcash" (27 September 2026) came back
   * as money sent away, with ₱25,000.00 of hers still showing as held. Only
   * on the held side: money coming in from someone who owes you can just as
   * well be an allowance, so that side waits for the words or the thing.
   */
  if (named && named.side === "held" && direction === "out") {
    const held = standing(named.id);
    if (held > 0) {
      return { person: named, effect: "repay", because: `${named.name}: ${formatMoney(held)} of theirs is still with you, so this passes it on.` };
    }
  }

  /*
   * Paid for them, said outright: "I paid 599 for my father's globe bill",
   * "paid father's load 100". The thing was theirs, whatever the owner's own
   * entries say about the word: it asked "What was it for?" because the
   * latest "globe" row was the owner's own Globe at Home bill (3 November
   * 2026, the owner's 13 October case replayed).
   */
  /*
   * Theirs, not a present: "father's globe", "for my father globe bill". A
   * gift for them ("a gift for my father", "birthday cake for papa") is the
   * owner's own spending and never comes back.
   */
  // "Dan's lunch 120 cash": theirs, and a price, with the paying left out.
  const theirThing = direction === null && amount !== null && !asked && /\b[a-z]+'?s\s+(?:globe|smart|dito|load|bill|bills|plan|wifi|internet|meralco|electric\w*|kuryente|water|tubig|rent|upa|lunch|dinner|breakfast|snacks?|food|tickets?|fare|medicine|gamot|share)\b/i.test(text);
  if (named && (direction === "out" || theirThing) && !/\b(?:gift|gifts|regalo|present|treat|libre|birthday|bday|pasalubong|christmas|pamasko|allowance|baon)\b/i.test(text)) {
    const calls = callsFor(named.name);
    const forThem = [
      ...text
        .toLowerCase()
        .matchAll(/\b([a-z]+)'s\b|\b([a-z]+?)s\s+(?:globe|smart|dito|load|bill|bills|plan|wifi|internet|meralco|electric\w*|kuryente|water|tubig|rent|upa|lunch|dinner|food|ticket|fare|medicine|gamot)\b|\b(?:for|para\s+(?:kay|kina|sa))\s+(?:my\s+|our\s+|si\s+|kay\s+)?([a-z]+)\s+(?:globe|smart|dito|tm|tnt|postpaid|prepaid|load|bill|bills|plan|wifi|internet|meralco|electric\w*|kuryente|water|tubig|rent|upa)\b/g),
    ].some((m) => calls.has(m[1] ?? m[2] ?? m[3] ?? ""));
    if (forThem) return { person: named, effect: effectFor(named.side, direction ?? "out"), because: `Paid for ${named.name}, as you said.` };
  }
  /*
   * Money they give you for their own thing: "father gave me 1000 for his
   * bill". It is theirs, on their line, never income; it was booked as
   * PHP 1,000.00 of Random income (3 November 2026 process test). "Papa gave
   * me 1000 for my birthday" is the owner's, and stays income.
   */
  if (named && forTheirThing) {
    return { person: named, effect: effectFor(named.side, direction), because: `Money from ${named.name} for their own bill is theirs, not income.` };
  }

  const skip = new Set([...PLAIN, ...ignore.flatMap(wordsOf), ...people.flatMap((p) => [...callsFor(p.name)])]);
  const words = [...new Set(wordsOf(text))].filter((w) => w.length >= 4 && !/^\d/.test(w) && !skip.has(w));
  if (words.length === 0) return null;

  const yearAgo = `${Number(asOf.slice(0, 4)) - 1}${asOf.slice(4)}`;
  const byPerson = new Map(people.map((p) => [p.id, p]));
  const rowWords = (t: Transaction): Set<string> => new Set(wordsOf(`${t.item} ${t.description}`));

  for (const word of words) {
    const naming = transactions.filter((t) => t.date <= asOf && rowWords(t).has(word));
    if (naming.length === 0) continue;
    const latest = naming.reduce((a, b) => (b.date > a.date || (b.date === a.date && b.recordNumber > a.recordNumber) ? b : a));
    const owner = latest.debtId ? byPerson.get(latest.debtId) : undefined;
    if (!owner) continue;
    if (named && named.id !== owner.id) continue;
    const recent = naming.filter((t) => t.date >= yearAgo);
    const theirs = recent.filter((t) => t.debtId === owner.id);
    if (theirs.length * 2 < recent.length) continue;
    if (amount !== null && theirs.length > 0) {
      const sorted = theirs.map((t) => t.amount).sort((a, b) => a - b);
      const usual = sorted[Math.floor(sorted.length / 2)] ?? 0;
      if (amount * 2 < usual || amount > usual * 2) continue;
    }
    return {
      person: owner,
      effect: effectFor(owner.side, direction),
      because: `Your latest rows about "${word}" were with ${owner.name}, On behalf.`,
    };
  }
  return null;
}

/**
 * One transfer that is part someone else's money and part the owner's.
 *
 * The owner, 27 September 2026: "30000 send to other bank ... that includes
 * the 5k too of my allowance and 25k of my tita's money". A sentence like
 * that names a person and the owner's own money, with two figures or more
 * besides the fee. It is two entries, and the card for one debt movement
 * would have filed all of it as the aunt's.
 */
export function splitsWhose(text: string): boolean {
  const figure = String.raw`(?:₱|php|p)?\s*\d[\d,]*(?:\.\d+)?\s*k?`;
  const withoutFee = text
    .replace(new RegExp(String.raw`\b(?:fee|charge)s?\s*(?:of\s*|is\s*|na\s*)?${figure}`, "gi"), " ")
    .replace(new RegExp(String.raw`${figure}\s*(?:pesos?\s*)?(?:fee|charge)s?\b`, "gi"), " ");
  const figures = new Set(
    (withoutFee.match(/\d[\d,]*(?:\.\d+)?\s*k?\b/gi) ?? [])
      .map((m) => {
        const k = /k\s*$/i.test(m);
        const v = Number(m.replace(/[^\d.]/g, ""));
        return k ? v * 1000 : v;
      })
      .filter((v) => Number.isFinite(v) && v >= 100),
  );
  const own = /\b(?:mine|my (?:own )?(?:allowance|money|share|part|savings|budget)|akin|sa akin|for me|for myself)\b/i.test(text);
  return figures.size >= 2 && own;
}
