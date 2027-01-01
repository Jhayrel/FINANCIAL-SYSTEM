/**
 * What a sentence about a debt says outright: the interest inside a payment,
 * and, when the words leave no doubt, whether it was a payment or borrowing.
 *
 * ── The question this answers ─────────────────────────────────────────────
 *
 * The owner asked how "I paid 1000 including its interest" could ever be
 * recorded right. The ₱1,000.00 is easy. How much of it was interest is not
 * in the ledger and cannot be worked out: every lender counts interest its
 * own way, so no rate is assumed anywhere. What a sentence can do is give the
 * figure ("120 of it interest"), or say there was interest without one, and
 * the card then asks for the figure off the bill.
 *
 * ── Including, or on top ──────────────────────────────────────────────────
 *
 *   "paid 1000 including 120 interest"     ₱1,000.00 paid, 120 of it interest
 *   "paid 1000, 120 of it was interest"    the same
 *   "interest is 120, paid 1000"           the same
 *   "paid 1000 plus 120 interest"          ₱1,120.00 paid, 120 of it interest
 *   "paid 880 principal and 120 interest"  ₱1,000.00 paid, 120 of it interest
 *
 * "with 120 interest" is read as including: the other figure is what was
 * paid. The card shows both figures and what each does before anything is
 * saved, so a sentence meant the other way is one number to change.
 *
 * ── Charges the lender adds ───────────────────────────────────────────────
 *
 * Lenders charge in different ways and no single formula fits them, so none
 * is used. What a sentence or a statement line says is read as it is:
 *
 *   "borrowed 1050 on maya credit, service fee 78.64 and dst 0.65"
 *        a borrowing of ₱1,050.00 with ₱79.29 of fees added to what is owed
 *   "maya credit late fee 150"
 *        a charge of ₱150.00 added to what is owed, with no money moving
 *
 * Every fee figure in the sentence is added up, whatever it is called: a
 * service or processing fee, documentary stamp tax, a penalty, a finance
 * charge, or interest added when the money was taken.
 *
 * ── Paid or borrowed ──────────────────────────────────────────────────────
 *
 * Which credit line and what the movement does are picked on the card,
 * because a sentence usually does not carry them and reading the effect
 * wrong turns borrowing into income. Some sentences carry it beyond doubt:
 * "I paid my Maya Credit" is a payment. "I paid with Maya Credit" is not, it
 * is buying on credit, so a payment verb counts only when the credit line is
 * not what was paid with, and that sentence is left for the owner to pick.
 * A sentence with both a payment and a borrowing in it is left alone too.
 */

import type { Debt, DebtEffect, OwedParts } from "./debt";
import type { Draft } from "./entry";
import { formatMoney, type Centavos } from "./money";
import { behalfBrief, behalfSaid, effectLabel, effectMeaning } from "./debtWords";

export interface DebtSentence {
  /** The effect the words state beyond doubt, or undefined to leave it for the owner. */
  readonly effect?: "repay" | "draw" | "interest" | "charge" | "lend" | "collect" | "writeoff" | undefined;
  /** A borrowing's fees, added on top of what was received. */
  readonly charges: Centavos | null;
  /** Everything paid. The sentence's own figure unless it built the payment out of parts. */
  readonly amount: Centavos | null;
  /** The interest inside the payment, as a figure the sentence gave. */
  readonly interest: Centavos | null;
  /** The interest is part of the amount here: said as "of it", "including", or added into it already. */
  readonly interestInside?: boolean | undefined;
  /** It says the payment included interest and gives no figure for it. */
  readonly interestUnstated: boolean;
  /**
   * Bought with the credit line: "I paid 500 for food using maya credit".
   * The effect is a draw, and the purchase it paid for is a spend beside it
   * (owner, 20 November 2026: "if i pay using credit add it like paying
   * using credit").
   */
  readonly bought?: boolean | undefined;
}

const MONEY = String.raw`(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)(?:\s*(?:pesos?|php))?`;
const INTEREST = String.raw`(?:interest|interes|intrest|intereset|tubo)`;

/** "and 120 interest", "plus 120 in interest", "+ 120 interest": added to the other figure. */
const ON_TOP = new RegExp(
  String.raw`(?:\bplus|\band|\+)\s*${MONEY}\s*(?:in\s+|of\s+|for\s+)?${INTEREST}\b`,
  "i",
);

/** "120 interest", "120 of it interest", "120 of that was interest", "120 pesos in interest". */
const FIGURE_THEN_INTEREST = new RegExp(
  String.raw`${MONEY}\s*(?:of\s+(?:it|that|which|this)\s+)?(?:is\s+|was\s+|are\s+|were\s+|went\s+to\s+|for\s+|as\s+|in\s+)?(?:the\s+)?${INTEREST}\b`,
  "i",
);

/** Said to be part of the payment: "50 of it was interest", "including 50 interest". */
const PART_OF_IT = /\bof\s+(?:it|that|which|this)\b|\b(?:includ(?:ing|es|ed)|inclusive|inside|kasama)\b/i;

/** "interest 120", "interest is 120", "interest of 120", "interest: 120". */
const INTEREST_THEN_FIGURE = new RegExp(
  String.raw`\b${INTEREST}\s*(?:is\s+|was\s+|of\s+|na\s+|ay\s+|:\s*|=\s*|-\s*)?${MONEY}`,
  "i",
);

/** "880 principal", the other part named. */
const PRINCIPAL = new RegExp(String.raw`${MONEY}\s*(?:is\s+|was\s+|for\s+|as\s+)?(?:the\s+)?(?:principal|capital)\b`, "i");

/** Interest said, with no figure beside it. */
const INTEREST_SAID = new RegExp(
  String.raw`\b(?:includ\w*|inclusive\s+of|with|plus|and|incl)\s+(?:the\s+|its\s+|it's\s+|my\s+|the\s+)?${INTEREST}\b`,
  "i",
);

/** A payment made to the debt. */
const PAY_VERB =
  /\b(?:paid|pay|payed|paying|repaid|repay|settled|settle|cleared|bayad|nagbayad|binayaran|magbayad|hulog|naghulog|inihulog)\b/i;

/** Paying with a credit line rather than paying it off: buying on credit. */
const PAID_WITH =
  /\b(?:with|using|via|thru|through|gamit|by)\s+(?:my\s+|the\s+|ang\s+)?(?:[a-z]+\s+){0,2}(?:credit|loan|spaylater|paylater)\b/i;

/** The one acting is someone else: a name or a pronoun at the front, never "I", a day, or a word about when. */
const OTHER = String.raw`^\s*(?:then\s+|and\s+|also\s+)?(?:my\s+)?(?!(?:i|we|ako|kami|tayo|just|also|then|today|yesterday|earlier|already|last|this|kanina|kahapon|borrowed|money|cash|cashier|store|shop|seller|vendor|driver|merchant|restaurant|bank|shopee|lazada|grab|gcash|maya|system|app|record|add|log|not|never|and|on|had|have|re|finally|fully|partially|partly|recently|completely|immediately|actually|accidentally|personally|previously|eventually|directly|only|mostly|nearly|almost|half|now|later|tonight|so|ok|okay|yes|did|was|who|what)\b)[a-z][a-z'-]*\s+(?:just\s+|already\s+|also\s+|has\s+)?`;
/** "Ana borrowed 300", never "Ana borrowed 300 from Ben" nor "borrowed 300 from Ana". */
const THEY_BORROWED = new RegExp(String.raw`${OTHER}(?:borrowed|borrows|nangutang|umutang|hiniram|nanghiram)\b(?![^.]*\bfrom\s+(?!me\b|my\b))`, "i");
const THEY_GAVE_BACK = new RegExp(String.raw`${OTHER}(?:(?:gave|paid|returned|sent)\s+(?:me\s+)?back|(?:gave|paid|returned|sent)\s+(?:me\s+)?(?:it|(?:₱|php\s*)?[\d,.]+k?(?:\s*pesos?)?)\s+back|returned\s+(?:₱|php\s*)?\d)\b`, "i");
/**
 * "Ana paid me 100", "nagbayad si Ana ng 100": the one named is paying, so
 * it is money coming in. Only "paid me back" was known, and the rest was
 * read as paying Ana: money out, on a second line of what the owner owes
 * Ana (24 December 2026).
 */
const THEY_PAID_ME = new RegExp(String.raw`${OTHER}(?:paid|payed|settled|remitted|repaid)\s+(?:up\s+|back\s+)?(?:to\s+)?(?:me|us)\b|\bnagbayad\s+(?:na\s+|po\s+|din\s+|rin\s+)*(?:si|sina)\s+[a-z]`, "i");
/**
 * Who is paying, in "Ana paid 100": the name before the verb, when a sum
 * follows it and nothing it was for. Null for "I paid", and for a payment
 * told by its lender ("Bank Loan paid 480").
 */
export function whoPaid(text: string): string | null {
  const m = new RegExp(String.raw`^\s*(?:then\s+|and\s+|also\s+)?(?:my\s+)?([a-z][a-z'-]*)\s+(?:just\s+|already\s+|also\s+|has\s+)?(?:paid|payed|repaid)\s+(?:back\s+|(?:his|her|their)\s+(?:debt|loan|utang|balance|share)\s+(?:of\s+)?)?(?:₱|php\s*)?\d(?![^.]*\b(?:for|to|kay)\b)`, "i").exec(text);
  return m && new RegExp(`${OTHER}(?:paid|payed|repaid)\\b`, "i").test(text) ? m[1]! : null;
}
/** "Ana paid for my lunch 120": theirs to cover, so nothing left a wallet and it is owed to them. It was read as paying Ana (24 December 2026). */
const COVERED_ME = new RegExp(String.raw`${OTHER}(?:paid|covered|shouldered)\s+(?:(?:₱|php\s*)?[\d,.]+k?\s*(?:pesos?\s+)?)?(?:for\s+(?:me|us)\b|(?:for\s+)?(?:my|our)\s+(?!\d|money\b|share\b|(?:[a-z]+\s+){0,3}(?:loans?|credit|cards?|debts?|utang|balance|installments?|hulog)\b))`, "i");
/** Money handed to the owner by whoever is named, a person or a lender: "Bank Loan paid me 5000", "Ana Cruz paid me 100". */
export const PAID_TO_ME = /^(?!\s*(?:i|we|ako|kami)\b).*\b(?:paid|payed)\s+(?:(?:₱|php\s*)?[\d,.]+k?\s*(?:pesos?\s+)?)?(?:to\s+)?(?:me|us)\b(?!\s+back)/i;
/**
 * Someone paid for something of the owner's, and is owed for it: "Dan paid
 * for my lunch 120, I will pay him later", "I owe Dan 300 for lunch". No
 * wallet moved: it is borrowed from them and spent at once, the same two
 * cards as buying with a credit line. It asked which wallet it came out of.
 */
export const PAID_FOR_ME = /^\s*(?:my\s+)?(?!i\b|we\b)[a-z][a-z'-]*\s+(?:just\s+|already\s+)?(?:paid|covered|shouldered)\s+(?:(?:₱|php\s*)?[\d,.]+k?\s*(?:pesos?\s+)?)?(?:for\s+)?(?:my|me|our)\b[^.]*\b(?:i(?:'ll|\s+will|\s+need\s+to|\s+have\s+to|\s+must|\s+should)?\s+(?:pay|repay|owe)|i'?ll\s+(?:pay|repay))\b/i;
const OWE_FOR = /^\s*i\s+(?:now\s+|still\s+)?owe\s+(?:my\s+)?[a-z][a-z'-]*\s+(?:₱|php\s*)?[\d,.]+k?\s*(?:pesos?\s+)?for\s+(?!(?:him|her|them)\b)[a-z]/i;
/**
 * Who paid for something of the owner's, told on its own: "my mom paid my
 * tuition 5000", "Dan covered my ride 150". It was a Spending card out of
 * Cash, though nothing left it. Null when an account of theirs is named,
 * when it says it is owed back (that is a debt), and with more than the one
 * thing in it.
 */
export function coveredBy(text: string, accounts: readonly string[]): string | null {
  if (!COVERED_ME.test(text) || PAID_FOR_ME.test(text)) return null;
  const said = text.trim().replace(/^(?:then|and|also)\s+/i, "");
  if ((said.match(/\d[\d,.]*/g) ?? []).length !== 1 || /[?;]|\b(?:and|then|tapos|saka|but|owe|owes|utang|back)\b/i.test(said)) return null;
  const flat = ` ${said.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
  if (accounts.some((a) => a.trim() && flat.includes(` ${a.trim().toLowerCase().replace(/[^a-z0-9]+/g, " ")} `))) return null;
  const [, my, name] = /^(my\s+)?([a-z][a-z'-]*)/i.exec(said)!;
  return my ? `Your ${name!.toLowerCase()}` : name!.charAt(0).toUpperCase() + name!.slice(1);
}
/** Read as debt by who acts, where no debt word says so. */
export const actsAsDebt = (text: string): boolean => PAID_FOR_ME.test(text) || THEY_GAVE_BACK.test(text);

/** Money lent to someone: "I lent 500 to Juan", "pinautang". */
const LEND_VERB = /\b(lent|lend|lending|loaned (?:it |the money )?to|pinautang|nagpautang|pautang|inutangan|gave \S+ (?:a )?loan)\b/i;

/** Money lent coming back: "Juan paid me back 200", "ibinalik". */
const COLLECT_VERB =
  /\b(paid me back|paid back to me|gave (?:it |the money |my money )?back|returned (?:the |my )?(?:money|loan|utang)|collected|nagbayad sa akin|binayaran (?:ako|niya|nya)|ibinalik)\b/i;

/**
 * Money taken from a credit line or a lender.
 *
 * Also as the owner says it (17 November 2026): "i credit 1000 today then
 * paid then credited again", and "I acquire a debt at maya credit 5000",
 * which was read as paying it because of "to be paid soon". And money
 * received from a credit line: "I recieved 2000 from maya credit", "I
 * recived it in maya and the credit is from maya credit" left what it does
 * to pick.
 */
const BORROW_VERB =
  /\b(?:borrowed|borrow|borrowing|loaned|nangutang|umutang|inutang|took\s+(?:out\s+)?(?:a\s+)?(?:(?:₱|php\s*)?[\d,.]+k?\s+)?(?:peso\s+|pesos\s+)?loan|took\s+out|drew\s+from|acquired?\s+(?:a\s+|the\s+)?(?:debt|loan|credit)|got\s+(?:a\s+)?(?:loan|credit)|availed(?:\s+of)?|(?:i|ako)\s+(?:just\s+|already\s+|also\s+)?credit(?:ed)?(?=\s+(?:again\b|(?:₱|php\s*)?\d))|credited\s+(?:again\s+)?(?:₱|php\s*)?\d|(?:received|recieved|recived|receive|got)\b[^.]{0,40}?\bfrom\s+(?:my\s+|the\s+)?(?:[a-z]+\s+)?(?:credit|loan|paylater|spaylater)\b|\bthe\s+credit\s+(?:is|was|came)\s+from\b)/i;

/**
 * What is owed, let go: the lender waives a fee, a friend says forget it, or
 * money lent will never come back. The Add form's Waived, Given up and Let
 * it go. None of it was read before (owner, 21 December 2026: "all this ...
 * ai can do it all types of scenario"): "maya waived the 50 late fee" went
 * to the model, and "ana will never pay the 200, let it go" became a
 * payment back from Ana, the opposite of what happened.
 */
export const WAIVE =
  /\b(?:waived?|waives|waiving|forgave|forgiven|forgives?|condoned|written\s+off|wrote\s+(?:it\s+|that\s+|this\s+)?off|write\s+(?:it\s+|that\s+|this\s+)?off|(?<!\b(?:don'?t|do\s+not|never)\s+)forget\s+(?:about\s+)?(?:the|it|that|this|my|his|her|their)\b|let\s+(?:it|that|this|them|him|her)\s+go|let\s+(?:the\s+)?(?:₱|php\s*)?[\d,.]+\s+go|(?:never|won'?t|will\s+not|isn'?t\s+going\s+to|is\s+not\s+going\s+to|not\s+going\s+to)\s+(?:re)?pay\b(?!\s+(?:late|on\s+time|again|anymore|early|bills?\b))|no\s+(?:need|longer\s+need)\s+to\s+pay|don'?t\s+(?:need\s+to\s+|have\s+to\s+)?pay\s+(?:it\s+|him\s+|her\s+|them\s+)?back|cancel+ed\s+(?:the\s+|my\s+)?(?:debt|loan|utang|fee|charge|penalty)|hindi\s+na\s+(?:babayaran|singilin|sisingilin|kailangan\s+bayaran))/i;

/**
 * An entry asked for by the Add form's option names, with no verb of its own
 * (21 December 2026 sweep): "record a payment to maya credit" and "add a
 * charge on maya credit" read as a debt with what it does left to pick.
 * A payment still due is not one made.
 */
const PAYMENT_NAMED = /\b(?:record|add|log|enter|put\s+in|note)\w*\s+(?:a\s+|the\s+|my\s+|an\s+)?(?:re)?payments?\b(?!\s+(?:is\s+|was\s+)?due)/i;
const CHARGE_NAMED = /\b(?:record|add|log|enter|put\s+in|note)\w*\s+(?:a\s+|the\s+|an\s+)?(?:new\s+)?(?:charges?|fees?|penalty|penalties|late\s+fees?|service\s+fees?)\b|\bcharge\s+added\b/i;

/** Paying said as what comes later, not as done: "to be paid soon", "to pay next month". */
const PAY_LATER =
  /\b(?:to\s+be\s+paid|to\s+pay(?:\s+it)?(?:\s+back)?\s+(?:later|soon|next\s+\w+|on\s+\w+|by\s+\w+)|will\s+(?:be\s+)?pa(?:y|id)(?:\s+back)?(?:\s+(?:later|soon|next\s+\w+|on\s+\w+|by\s+\w+))?|payable)\b/gi;

/** A fee the lender adds, by any of the names lenders give them. */
const FEE_WORD = String.raw`(?:service\s+fees?|processing\s+fees?|convenience\s+fees?|late\s+(?:payment\s+)?(?:fees?|charges?)|finance\s+charges?|documentary\s+stamp\s+tax|stamp\s+tax|dst|penalty|penalties|fees?|charges?)`;

/** "service fee 78.64", "dst: 0.65", "penalty of 150". */
const FEE_THEN_FIGURE = new RegExp(String.raw`\b${FEE_WORD}\s*(?:is\s+|was\s+|of\s+|na\s+|:\s*|=\s*|-\s*)?${MONEY}`, "gi");

/** "78.64 service fee", "150 in penalties". */
const FIGURE_THEN_FEE = new RegExp(String.raw`${MONEY}\s*(?:in\s+|of\s+|as\s+|for\s+)?(?:the\s+)?${FEE_WORD}\b`, "gi");

/** Every fee figure in a sentence, added up, and the sentence without them. */
function feesIn(
  text: string,
  readFigure: (raw: string) => Centavos | null,
): { readonly total: Centavos | null; readonly without: string } {
  const taken: { start: number; end: number; value: Centavos }[] = [];
  const overlaps = (start: number, end: number): boolean => taken.some((t) => start < t.end && end > t.start);
  for (const pattern of [FEE_THEN_FIGURE, FIGURE_THEN_FEE]) {
    pattern.lastIndex = 0;
    for (const m of text.matchAll(pattern)) {
      const start = m.index ?? 0;
      const end = start + m[0].length;
      const value = m[1] ? readFigure(m[1]) : null;
      if (value === null || overlaps(start, end)) continue;
      taken.push({ start, end, value });
    }
  }
  if (taken.length === 0) return { total: null, without: text };
  let without = text;
  for (const t of [...taken].sort((a, b) => b.start - a.start)) {
    without = `${without.slice(0, t.start)} ${without.slice(t.end)}`;
  }
  return { total: taken.reduce((sum, t) => sum + t.value, 0), without };
}

/** The lender's doing, on the balance: "added 45 interest", "charged me interest", "45 interest was added". */
const LENDER_ADDS = /\b(?:added|adds|charged|charges|billed|put|dinagdag(?:an)?|nadagdag(?:an)?|siningil|nagcharge|nag-charge)\b|^\s*(?:please\s+|pls\s+)?add\b[^.]*\b(?:to|on|sa)\b/i;

/** Paying the charge alone, with nothing against the balance. */
const INTEREST_ONLY = new RegExp(
  String.raw`\b(?:only\s+(?:the\s+)?${INTEREST}|${INTEREST}\s+only|just\s+(?:the\s+)?${INTEREST})\b`,
  "i",
);

/**
 * Read it.
 *
 * `amountOf` is the general reader's own figure finder, so this agrees with
 * it about dates, years and names with digits in them. It is asked twice:
 * of the whole sentence, and of the sentence with the interest phrase taken
 * out, which is how "interest is 120, paid 1000" finds the 1000.
 */
export function readDebtSentence(
  text: string,
  amountOf: (text: string) => Centavos | null,
  readFigure: (raw: string) => Centavos | null,
): DebtSentence {
  // Money you lent, going out and coming back. Checked first: "paid me back" is not you paying.
  /*
   * Who acts decides the direction (19 October 2026 audit): "I gave back the
   * 500 I borrowed from Ana" was money coming in, "Ana borrowed 500 from me"
   * was borrowing, "she lent it to me" was lending. Read before the verbs
   * alone.
   */
  const plain = (effect: "repay" | "lend" | "draw" | "writeoff" | "collect"): DebtSentence => ({ effect, amount: amountOf(text), charges: null, interest: null, interestUnstated: false });
  // Let go, by either side: read first, since "will never pay" holds a payment verb.
  if (WAIVE.test(text) || RETAIN.test(text)) return plain("writeoff");
  if (!/\b(?:me\s+back|back\s+to\s+me|sa\s+akin)\b/i.test(text) && /(?:^\s*|\b(?:i|ako)\s+)(?:already\s+|just\s+)?(?:gave|returned|paid|sent|ibinalik|binalik)\b[^.]*\b(?:back|i\s+borrowed|i\s+owe|utang\s+ko|hiniram\s+ko)\b/i.test(text)) return plain("repay");
  // Someone else did the borrowing or the giving back: "Ana borrowed 300" is lending, and "she gave back 100" is money coming in (22 December 2026 sweep).
  if (THEY_BORROWED.test(text)) return plain("lend");
  if (THEY_GAVE_BACK.test(text) || (THEY_PAID_ME.test(text) && !PAID_FOR_ME.test(text))) return plain("collect");
  if (PAID_FOR_ME.test(text) || OWE_FOR.test(text) || COVERED_ME.test(text)) return { ...plain("draw"), bought: true };
  if (/\bborrow(?:ed|s)?\b[^.]{0,30}\bfrom\s+me\b|\b(?:nangutang|umutang)\s+sa\s+akin\b|\butang\s+(?:niya|nya|nila)\s+sa\s+akin\b/i.test(text)) return plain("lend");
  if (/\b(?:lent|loaned|lend)\s+(?:it\s+|the\s+money\s+|(?:₱|php\s*)?[\d,.]+k?\s+)?(?:to\s+)?me\b|\b(?:pinahiram|pinautang)\s+(?:niya\s+|nya\s+|nila\s+)?(?:ako|sa\s+akin)\b|\blets?\s+me\s+borrow\b/i.test(text)) return plain("draw");
  if (COLLECT_VERB.test(text)) {
    return { effect: "collect", amount: amountOf(text), charges: null, interest: null, interestUnstated: false };
  }
  if (LEND_VERB.test(text) && !BORROW_VERB.test(text)) {
    return { effect: "lend", amount: amountOf(text), charges: null, interest: null, interestUnstated: false };
  }
  // Paid for someone who will pay it back: lending, whatever the payment verb says.
  if (FRONTED.test(text) || THEY_WILL_PAY.test(text) || NAME_WILL_PAY.test(text)) return plain("lend");
  // Fees first, so their figures are never mistaken for the amount.
  const fees = feesIn(text, readFigure);
  const body = fees.without;

  const onTop = ON_TOP.exec(body);
  const match = onTop ?? FIGURE_THEN_INTEREST.exec(body) ?? INTEREST_THEN_FIGURE.exec(body);
  const stated = match?.[1] ? readFigure(match[1]) : null;

  const without = match ? `${body.slice(0, match.index)} ${body.slice(match.index + match[0].length)}` : body;
  const principalMatch = PRINCIPAL.exec(without);
  const principal = principalMatch?.[1] ? readFigure(principalMatch[1]) : null;
  const rest = amountOf(without);

  const borrowing = BORROW_VERB.test(text);
  /*
   * Paying for something with the line, not paying the line: a draw, and
   * the purchase beside it. "paid my maya credit" is a repayment and has no
   * "with/using/via" before the line's name.
   */
  if (!borrowing && PAID_WITH.test(text) && /\b(?:paid|pay|payed|bought|buy|purchased?|spent|spend|ordered|order|binili|bumili)\b/i.test(text)) {
    return { effect: "draw", amount: rest, charges: fees.total, interest: null, interestUnstated: false, bought: true };
  }
  // Paying still to come is not paying: only with a borrowing, so "will pay 500" alone stays a payment.
  const payWords = borrowing ? text.replace(PAY_LATER, " ") : text;
  const paying = PAY_VERB.test(payWords) && !PAID_WITH.test(payWords);

  /*
   * A borrowing with fees or interest named beside it: the money received,
   * and everything named as added to what is owed.
   */
  if (borrowing && !PAY_VERB.test(payWords)) {
    const added = (fees.total ?? 0) + (stated ?? 0);
    return {
      effect: "draw",
      amount: rest,
      charges: added > 0 ? added : null,
      interest: null,
      interestUnstated: false,
    };
  }

  /*
   * Fees named with no payment and no borrowing: the lender added a charge.
   * "maya credit late fee 150" moved no money. A figure left over besides
   * the fees is not the charge, so it is left for the owner to look at.
   */
  if (!paying && !borrowing && fees.total !== null) {
    return {
      effect: "charge",
      amount: fees.total + (stated ?? 0),
      charges: null,
      interest: null,
      interestUnstated: false,
    };
  }

  // With a payment, fees named are paid in it, the same as interest.
  const inside = stated !== null || fees.total !== null ? (stated ?? 0) + (fees.total ?? 0) : null;

  let amount: Centavos | null;
  if (inside === null) amount = rest;
  else if (principal !== null) amount = principal + inside;
  else if (onTop && rest !== null) amount = rest + inside;
  else amount = rest ?? inside;

  /** The interest or fee figure is the only figure: the whole payment was that. */
  const allInterest = inside !== null && rest === null;

  /*
   * "Maya credit added 45 interest": the lender put it on the balance and no
   * wallet moved, so it is a charge. It was read as interest paid from one.
   */
  if (allInterest && !paying && !borrowing && LENDER_ADDS.test(text)) {
    return { effect: "charge", amount: inside, charges: null, interest: null, interestUnstated: false };
  }

  let effect: DebtSentence["effect"];
  if ((INTEREST_ONLY.test(text) || allInterest) && !borrowing) effect = "interest";
  else if (paying && !borrowing) effect = "repay";
  // The Add form's own option, asked for by name: "record a payment to maya credit", "add a charge on maya credit".
  else if (!borrowing && PAYMENT_NAMED.test(text)) effect = "repay";
  else if (!borrowing && CHARGE_NAMED.test(text)) return { effect: "charge", amount, charges: null, interest: null, interestUnstated: false };

  // All of it interest: one "Interest only" row, with no part of it to state.
  if (effect === "interest") {
    return { effect, amount, charges: null, interest: null, interestUnstated: false };
  }

  const interest = inside !== null && amount !== null && inside <= amount ? inside : null;
  return {
    effect,
    amount,
    charges: null,
    interest,
    interestInside: interest !== null && (onTop !== null || principal !== null || PART_OF_IT.test(text)),
    interestUnstated: interest === null && INTEREST_SAID.test(text),
  };
}

/**
 * Short forms written out, for the readings below: "he'll pay me back", "hes
 * gonna pay me later" and "they're going to pay" are all "will pay". "Hes
 * gonna pay me later" was read only by its last two words (23 December 2026).
 */
const spelledOut = (text: string): string =>
  text
    .replace(/\b([a-z]+)['\u2019]ll\b/gi, "$1 will")
    .replace(/\b(he|she|it|[A-Z][a-z]+)['\u2019]?s\s+(?:gonna|going\s+to)\b/g, "$1 is going to")
    .replace(/\bthey(?:['\u2019]?re|\s+are)?\s+(?:gonna|going\s+to)\b/gi, "they are going to")
    .replace(/\bi(?:['\u2019]?m|\s+am)\s+(?:gonna|going\s+to)\b/gi, "i am going to")
    .replace(/\b(?:is\s+)?gonna\b/gi, "is going to");

/** Money sent for someone who pays it back: "she will pay me back", "inabonohan". */
const FRONTED =
  /\b(will pay me back|pays me back|going to pay me back|to pay me back|pay me back later|will pay (it|this) back|give (it|me|the money|the cash)? ?back|will give (me )?(it|the money|cash|the cash)|return(s)? (it|the money)|reimburse\w*|abono|abonohan|inabonohan|inabonuhan|nag ?abono|babayaran (ako|niya|nya)|bayaran (ako|niya|nya))\b/i;

/** Money received that belongs to someone else: "for the company, I'll pass it on". */
/** Money left in the owner's hands: "my mom left 2000 cash with me for the electricity". */
const LEFT_WITH_ME = /\b(?:left|leaves|leaving|iniwan|entrusted)\b[^.?]{0,60}\b(?:with|to)\s+me\b|\biniwan(?:an)?\s+(?:ako|sa\s+akin)\b/i;

/** Work money, given to buy or pay something with. A relative's "to buy food" can be a gift, so only work is read this way. */
const WORK_MONEY =
  /\b(?:boss|client|company|office|employer|manager|supervisor|teacher|professor|customer|treasurer|amo)\b[^.?]{0,20}\b(?:gave|sent|handed|transferred|binigyan)\s+me\b[^.?]{0,40}\b(?:to|for)\s+(?:buy|pay|get|purchase|order|print|the\s+(?:supplies|materials|event|project))\b/i;

const HELD =
  /\b(not mine|hindi akin|to pass (it )?on|pass (it|this) on|passing it on|forward (it|this) to|ipapasa|ipasa|remit (it|this) to|hand (it|this) over|hold(ing)? it for|for (the |my |our )?(company|client|boss|office|employer)|(client|company|boss)('s)? (payment|money))\b/i;

/**
 * Money that arrived with an instruction attached.
 *
 * The owner, 20 September 2026: "My mom send 1000 in my gcash and ask me
 * to send it to someone to my aunt for medical help". Their note under it
 * reads "wrong that should be recived and on behalf", and they were right:
 * it came back as a plain transfer with no destination, which books the
 * whole thousand as money they spent.
 *
 * None of the phrases above fit it. What marks this one is the
 * instruction: someone gave you money and asked you to move it on to a
 * third person. It is theirs the whole way through.
 *
 * Or the purpose, with someone else as the one sending: "My mom sent 14800
 * to my gcash to give to my aunt" asked which wallet it came out of
 * (16 November 2026 robot). Never when the owner sends it: "I sent 500 to
 * my mom to give to my aunt" is their own money going out.
 */
const ASKED_TO_PASS =
  /\b(?:mom|mother|mama|nanay|inay|papa|dad|daddy|father|tatay|itay|kuya|ate|tita|tito|lola|lolo|aunt|auntie|uncle|brother|sister|friend|boss|client|si\s+[a-z]+)\b[^.]{0,20}?\b(?:sent|send|sends|gave|gives|transferred|transfers|deposited|padala|nagpadala)\b[^.]{0,50}?\bto\s+(?:give|send|pass|deliver|hand|remit|forward|ibigay|ipadala)\s+(?:it\s+|this\s+|them\s+)?(?:to|sa|kay)\b|\b(?:ask(?:ed|s)?|told|wants?|sabi|pakiusap|requested)\b[^.]{0,30}?\bme\b[^.]{0,30}?\bto\s+(?:send|give|transfer|pass|deliver|remit|forward|ipadala|ibigay|hatid)\b|\b(?:send|give|transfer|pass|remit|forward)\s+(?:it|this|the money|the cash|ito|iyon|yun)\s+to\b|\b(?:sabi|utos|bilin|pakiusap)\b[^.]{0,40}?\b(?:ipadala|ibigay|ipasa|iabot|hatid)\b|\b(?:ipadala|ibigay|ipasa|iabot)\s+ko\s+(?:sa|kay)\b/i;

/** Somebody other than the owner will pay: "he will repay me later", "my mother will pay for it". */
const THEY_WILL_PAY =
  /\b(he|she|they|his|her|mama|mom|mother|nanay|papa|dad|father|tatay|kuya|ate|tita|tito|lola|lolo|friend|freind|client|boss|brother|sister|bro|sis)\b[^.]{0,24}?\b(will|would|is going to|are going to|promised to|said (?:he|she|they)(?:'ll| will))\s+(?:re)?pay\b|\b(?:repay me|pay me (?:back )?later|will repay)\b/i;

/** The same, with a name: "Stephen will repay me". Case matters here, so a name is told from "I". */
const NAME_WILL_PAY = /\b[A-Z][a-z]+\s+(?:will|would|is going to|promised to)\s+(?:re)?pay\b/;

/** They will not: written off, which counts as spending. */
const WRITE_OFF =
  /\b(write (?:it |this |that )?off|written off|writeoff|count (?:it )?as (?:spending|expense)|consider (?:it )?(?:as )?(?:spending|expense)|no longer expect\w*)\b|\b(?:he|she|they|mama|mom|mother|papa|dad|kuya|ate|tita|tito|friend|freind|client|boss|brother|sister)\b[^.]{0,20}?\b(?:won'?t|will not|didn'?t|did not|never|refuses? to|is not going to)\s+(?:re)?pay\b/i;
const NAME_WONT_PAY = /\b[A-Z][a-z]+\s+(?:won'?t|will not|didn'?t|did not|never|refuses to|is not going to)\s+(?:re)?pay\b/;

/** They let the owner keep it: retained, which counts as income. */
const RETAIN =
  /\b(let me keep|lets me keep|told me to keep|said (?:i can |to )?keep|you can keep|i can keep|keep the (?:money|change|rest)|it'?s mine now|akin (?:na|daw))\b/i;

/**
 * Their money passed on: "gave my boss his 5000", "remitted it to the company".
 *
 * The person comes between the verb and "his": "gave her 200 in cash" is a
 * gift of the owner's own money, and "her" there is who got it.
 */
const RELEASE =
  /\b(?:gave|give|handed|passed|sent|forwarded|returned)\s+(?:to\s+)?(?:my |the |our )?(?:[a-z]+\s+){1,3}(?:his|her|their)\s+(?:money|share|payment|cash|funds?|₱|php|\d)|\b(?:remitted|forwarded|handed over|passed on|turned over)\b|\b(?:gave|give|handed|sent|returned)\b[^.]{0,30}?\b(?:back\s+)?(?:(?:₱|php\s*)?[\d,.]+\s+)?of\s+(?:his|her|their)\s+(?:money|cash|funds?|share)\b/i;

/**
 * Money that came in and is someone else's, said after the fact: "received
 * 700 into wallet a, it's mom's", "got 500 for my mom". Asked "What was it
 * for?" as if it were income (21 December 2026 sweep).
 */
const THEIRS_IN =
  /\b(?:received|recieved|got|collected|natanggap|came\s+in)\b[^.]{0,60}?\b(?:for\s+(?:my\s+|our\s+)?(?:mom|mother|mama|nanay|dad|father|papa|tatay|tita|tito|aunt|auntie|uncle|lola|lolo|brother|sister|kuya|boss|client)\b|(?:it'?s|its|it\s+is|that'?s|this\s+is)\s+(?:my\s+)?[a-z]+'s\b(?!\s+(?:salary|allowance|gift|pay))|not\s+mine\b)/i;

/** Their money given to the owner to pay something of theirs: "mom gave me 1000 to pay her bill". */
const FOR_THEIR_THING =
  /\b(?:gave|give|gives|sent|send|sends|transferred|deposited|padala)\s+(?:me|sa\s+akin)\b[^.]{0,40}?\b(?:to\s+(?:pay|cover|buy|settle)(?:\s+for)?|for)\s+(?:his|her|their)\s+[a-z]+/i;

/** A debt between two people let go: "forget the 100 mom owes me", "she won't pay me back". Which side it is on comes from who owes whom. */
const OWED_TO_ME = /\bowes?\s+me\b|\bowed\s+me\b|\butang\s+(?:niya|nya|nila)\b|\bpay\s+me\s+back\b|\bpay\s+(?:the\s+)?(?:₱|php\s*)?[\d,.]+\b/i;
const I_OWE = /\bi\s+owe\b|\butang\s+ko\b/i;

/**
 * Who is let off, in "forget the 250 my friend owes me, write it off": the
 * name as said, or null. Held to the record before a card is made: with
 * nobody of that name on it, the card said "after this you hold 250 for
 * Friend" (28 December 2026).
 */
export function letOff(text: string): string | null {
  if (!WRITE_OFF.test(text) && !WAIVE.test(text)) return null;
  const m = /\b(?:my\s+)?([a-z][\w'-]{1,20})\s+owes?\s+me\b/i.exec(text);
  return m && !/^(?:he|she|they|it|who|that|still|also|and|you)$/i.test(m[1]!) ? m[1]! : null;
}

/** They owe it because the owner paid for something of theirs. */
export const paidAndOwed = (text: string): boolean =>
  /\bowes?\s+me\b/i.test(text) && /\bi\s+(?:just\s+|already\s+|have\s+)?(?:paid|covered|bought|shouldered|treated|advanced|fronted|got|ordered)\b/i.test(text) && !/\?\s*$/.test(text);

/** Holding someone's money: "I hold 1000 for my brother", "keeping 500 for mama". */
const HOLDING = /\b(?:hold|holding|safekeep\w*|keeping|itinatago)\b[^.]{0,30}?\bfor\s+(?:my |her |his |the |our )?[a-z]+/i;

/**
 * On someone's behalf, said in so many words, and what happened.
 *
 * The owner's scenarios, 2026-09-17: paying for a friend's meal who repays
 * later, sending money a mother pays back, holding money for someone, and a
 * friend who never pays, which becomes spending. Checked in that order of
 * certainty: keeping it and writing it off are the most explicit, holding
 * the least. A payment back ("paid me back") is left to the person named,
 * because it reads the same for a loan.
 */
export function readBehalf(said: string): { side: "owed" | "held"; effect: DebtEffect } | null {
  const text = spelledOut(said);
  // Paid for the owner, who will pay it back: owed to them, and never money paid for them ("will pay it back" read alone says that).
  if (PAID_FOR_ME.test(text)) return null;
  if (RETAIN.test(text)) return { side: "held", effect: "writeoff" };
  if (WRITE_OFF.test(text) || NAME_WONT_PAY.test(text)) return { side: "owed", effect: "writeoff" };
  // Let go between two people: only when the words say who owes whom, so a lender waiving a fee is never On behalf.
  if (WAIVE.test(text) && I_OWE.test(text)) return { side: "held", effect: "writeoff" };
  if (WAIVE.test(text) && OWED_TO_ME.test(text)) return { side: "owed", effect: "writeoff" };
  if (COLLECT_VERB.test(text)) return null;
  // Theirs, on its way back: "someone sent me 3000 by mistake, I will return it" was read as money they owe.
  if (/\b(?:sent|send|gave|transferred|deposited|padala)\s+(?:me|sa\s+akin)\b|\b(?:received|recieved|got|natanggap)\b/i.test(text) && /\bi\s+(?:will|have\s+to|need\s+to|should|must|am\s+going\s+to)\s+(?:return|give|send|pay)\s+(?:it|them|that|the\s+money)(?:\s+back)?\b|\b(?:by|on)\s+(?:mistake|accident)\b|\bibabalik\s+ko\b/i.test(text)) return { side: "held", effect: "draw" };
  // "Ben owes me 250, I paid his lunch": paid for them, and they owe it. It was read as a payment on the owner's credit line (28 December 2026).
  if (paidAndOwed(text)) return { side: "owed", effect: "lend" };
  // "I lent 300 to Ben and he will pay on Friday" is a loan, as "lent Ben 300" alone is: only money paid for them is on their behalf.
  if (LEND_VERB.test(text) && !/\b(?:paid|bought|covered|shouldered|binayaran)\b/i.test(text)) return null;
  if (FRONTED.test(text) || THEY_WILL_PAY.test(text) || NAME_WILL_PAY.test(text)) return { side: "owed", effect: "lend" };
  if (RELEASE.test(text)) return { side: "held", effect: "repay" };
  // "Bought office supplies 3200 for the office" is paid for them; "received 5000 for the client" is theirs.
  if (/^\s*(?:i\s+)?(?:just\s+|already\s+)?(?:bought|paid|spent|covered|ordered|printed)\b[^.?]*\bfor\s+(?:the\s+|my\s+|our\s+)?(?:company|client|boss|office|employer)\b/i.test(text)) return { side: "owed", effect: "lend" };
  if (LEFT_WITH_ME.test(text) || WORK_MONEY.test(text) || HELD.test(text) || HOLDING.test(text) || ASKED_TO_PASS.test(text) || THEIRS_IN.test(text) || FOR_THEIR_THING.test(text)) return { side: "held", effect: "draw" };
  return null;
}

/** Where the sentence starts saying how it comes back, so the wallet is read from before it. */
export function payBackClauseAt(text: string): number {
  /*
   * From the word before "will pay", not from the person named earlier:
   * "i paid my friend food 180 cash and he will pay me back" paid from Cash,
   * and cutting at "friend" threw the wallet away with the clause.
   */
  const clause =
    /(?:\b(?:and|but|so)\s+)?\b[a-z]+(?:['\u2019](?:ll|s|re)|\s+(?:will|would|is|are|promised))?\s+(?:(?:gonna|going\s+to|to)\s+)?(?:re)?pay\s+(?:me|it|this|the)\b|(?:\b(?:and|but|so)\s+)?\b[a-z]+\s+(?:will|would|is going to|are going to|promised to)\s+(?:re)?pay\b|\b(?:repay me|pay me (?:back )?later|ba?bayaran\s+(?:ako|niya|nya|nila))\b/i;
  const found = [FRONTED, clause]
    .map((re) => re.exec(text)?.index ?? -1)
    .filter((i) => i >= 0);
  return found.length > 0 ? Math.min(...found) : text.length;
}

/**
 * Money that only passes through, said in so many words.
 *
 * The owner's own examples, 2026-09-17: their mother asks them to send money
 * to family and pays it back in cash, or a client's payment lands in their
 * personal account for someone else. Neither is income or spending. Only
 * read when the words say it: a payment back, or money that is not theirs.
 */
export function readPassThrough(text: string): "held" | "fronted" | null {
  const said = readBehalf(text);
  if (said?.side === "owed" && said.effect === "lend") return "fronted";
  if (said?.side === "held" && said.effect === "draw") return "held";
  return null;
}

/**
 * What the chat says above a debt card: what it read, and what is left.
 *
 * It used to say "pick which credit line and what it does" whatever the
 * sentence had said, so "I paid my Maya Credit 1000" was answered as if the
 * line and the payment had not been named. And "including its interest" was
 * passed over in silence, when it is the one figure the card cannot know.
 */
export function debtCardIntro(
  draft: Draft,
  interestUnstated: boolean,
  debts: readonly Debt[],
  passThrough?: "held" | "fronted" | null,
  /** What the line is owed, in its parts (`owedParts`), so a payment is broken down rather than asked about. */
  owed?: OwedParts,
  /** Where the line stands before this entry, signed: an On behalf line below zero holds their money (`effectMeaning`). */
  standing?: Centavos,
  /** The name read for someone not on the list yet. */
  who?: string,
): string {
  const line = debts.find((d) => d.id === draft.debtId)?.name;
  if (draft.behalf) {
    const shape = { kind: draft.behalf === "owed" ? ("receivable" as const) : ("payable" as const), form: "pass-through" as const };
    /*
     * What was read, in one sentence, and what it counts as. It was the
     * whole explanation of the movement, said again on the card and once
     * more under it, with "food" and "my friend" nowhere (owner, 23 December
     * 2026: "fix the logic and entry of on behalf").
     */
    const person = line ?? who ?? "";
    // A line below zero holds their own money, so what is paid from it is not owed back (`effectMeaning`).
    const over = draft.behalf === "owed" && (standing ?? 0) < 0;
    const parts = [
      draft.debtEffect
        ? over
          ? `On behalf: **${effectLabel(draft.debtEffect, shape)}**${person ? ` with **${person}**` : ""}. ${effectMeaning(draft.debtEffect, shape, standing)}`
          : `On behalf: ${behalfSaid(draft.behalf, draft.debtEffect, person, draft.amount)}${draft.description.trim() ? ` (${draft.description.trim()})` : ""}. ${behalfBrief(draft.behalf, draft.debtEffect)}`
        : `On behalf${person ? `, with **${person}**` : ""}. Pick what happened on the card.`,
    ];
    if (draft.debtEffect === "writeoff" && !draft.item && draft.behalf === "held") parts.push("Pick what kind of income it is on the card.");
    parts.push("Check the card, then add it.");
    return parts.join(" ");
  }
  if (passThrough) {
    const who = line ? ` for **${line}**` : "";
    const parts = [
      passThrough === "fronted"
        ? `That reads as money you sent${who} that comes back to you. None of it is spending, and their payment back is not income.`
        : `That reads as money you are holding${who}, to pass on. None of it is income, and passing it on is not spending.`,
    ];
    if (!line) {
      parts.push(
        debts.some((d) => d.form === "pass-through")
          ? "Pick who it is for on the card."
          : "Open it in the form and add who it is for under Someone new: they are kept, so what they owe you or what you hold for them adds up.",
      );
    }
    parts.push("If a fee was charged to send it and you paid it yourself, add the fee as its own spending.");
    return parts.join(" ");
  }
  const what =
    draft.debtEffect === "lend"
      ? "money you lent"
      : draft.debtEffect === "collect"
        ? "money paid back to you"
        : draft.debtEffect === "repay"
      ? "a payment"
      : draft.debtEffect === "draw"
        ? "borrowing"
        : draft.debtEffect === "charge"
          ? "a charge the lender added"
          : draft.debtEffect === "interest"
            ? "interest paid on its own"
            : draft.debtEffect === "writeoff"
              ? debts.find((d) => d.id === draft.debtId)?.kind === "receivable"
                ? "a debt to you, given up,"
                : "a debt waived"
              : "debt";
  const with_ = draft.debtEffect === "lend" ? "to" : draft.debtEffect === "collect" ? "from" : "on";
  const parts = [`That reads as ${what}${line ? ` ${with_} **${line}**` : ""}.`];
  const toYou = draft.debtEffect === "lend" || draft.debtEffect === "collect";
  const missing = [!line ? (toYou ? "who it is" : "which debt") : "", !draft.debtEffect ? "what it does" : ""].filter(Boolean);
  if (missing.length > 0) {
    parts.push(
      `Pick ${missing.join(" and ")} on the card: ${missing.length === 2 ? "those are" : "that is"} not something to guess with money that is owed.`,
    );
  }
  if (draft.debtEffect === "draw" && (draft.charges ?? 0) > 0 && draft.amount !== null) {
    parts.push(
      `**${formatMoney(draft.charges ?? 0)}** of fees was added on top, so what you owe goes up by **${formatMoney(
        draft.amount + (draft.charges ?? 0),
      )}**, and the fees count as spending today.`,
    );
  } else if (draft.debtEffect === "writeoff" && draft.amount !== null) {
    /*
     * What letting it go does, said before it is added: a waived fee or a
     * forgiven loan lowers what is owed with no money moving; a loan to a
     * friend given up stops being owed to you. Neither is income or spending
     * (rule 5.6.2: a write-off counts as neither).
     */
    parts.push(
      debts.find((d) => d.id === draft.debtId)?.kind === "receivable"
        ? `No money moves: **${formatMoney(draft.amount)}** stops being owed to you.`
        : `No money moves: what you owe goes down by **${formatMoney(draft.amount)}**.`,
    );
  } else if (draft.debtEffect === "charge" && draft.amount !== null) {
    parts.push(`No money moved: what you owe goes up by **${formatMoney(draft.amount)}**, and it counts as spending today.`);
  } else if (draft.debtEffect === "repay" && owed && owed.fees > 0 && line) {
    /*
     * The interest and fees are already in what is owed, so they are known:
     * said, never asked for. The owner, 27 September 2026, after being told
     * to put the interest in by hand: "the ai doesnt know what is the
     * interest and the amount need to pay ... thats should be 4000 and
     * others".
     */
    const lender = debts.find((d) => d.id === draft.debtId)?.counterparty || line;
    parts.push(
      owed.borrowed > 0
        ? `**${line}** is owed **${formatMoney(owed.owed)}**: **${formatMoney(owed.borrowed)}** you borrowed and **${formatMoney(owed.fees)}** of interest and fees ${lender} already added.`
        : `**${line}** is owed **${formatMoney(owed.owed)}**, all of it interest and fees ${lender} already added.`,
    );
    const paid = draft.amount ?? 0;
    const stated = draft.interest ?? 0;
    if (stated > 0 && stated <= owed.fees) {
      const total = paid + stated <= owed.owed ? paid + stated : paid;
      parts.push(
        `The card has **${formatMoney(total - stated)}** off what you borrowed and **${formatMoney(stated)}** of interest and fees: one payment of **${formatMoney(total)}**, the interest and fees counted once. ${
          total >= owed.owed ? `It clears ${line}.` : `${formatMoney(owed.owed - total)} is still owed after it.`
        }`,
      );
    } else if (paid >= owed.owed) {
      parts.push(`Paying **${formatMoney(paid)}** clears ${owed.borrowed > 0 ? "both" : "it"}. The ${formatMoney(owed.fees)} is already counted as interest and fees, so it is not added again.`);
    } else if (paid === owed.borrowed) {
      parts.push(`The card has ${formatMoney(paid)}, what you borrowed. Put the ${formatMoney(owed.fees)} of interest and fees beside it and it is one payment of **${formatMoney(owed.owed)}**: the card offers it in one tap.`);
    } else if (paid > 0) {
      const fees = Math.min(paid, owed.fees);
      parts.push(`It covers ${formatMoney(fees)} of interest and fees first${paid > fees ? `, then ${formatMoney(paid - fees)} of what you borrowed` : ""}, and ${formatMoney(owed.owed - paid)} is still owed after it.`);
    }
  } else if (draft.debtEffect === "repay" && (draft.interest ?? null) !== null) {
    parts.push(`**${formatMoney(draft.interest ?? 0)}** of it is interest, so only the rest lowers what you owe.`);
  } else if (interestUnstated) {
    parts.push(
      "You said it includes interest. Put how much in **Interest included**: it is on the bill or in the lender's app. No rate is assumed, since every lender counts it differently.",
    );
  }
  parts.push("Check the card, then add it.");
  return parts.join(" ");
}
