import { parseAmount } from "./money";

/**
 * Money that came in and went straight out again: "withdrew 1000 from Wallet
 * A and spent it all on groceries", "borrowed 500 from Ana cash and spent it
 * on food". Two things happened and one card was made: "it" has no figure of
 * its own, so the spending was folded into the first entry's description and
 * nobody was told (24 December 2026, going through the owner's notes on
 * paying with borrowed money).
 *
 * The second one is said again with the figure and the account it came out
 * of: the account the first one landed in. Only when the first says one
 * figure besides a fee, and the second says none of its own.
 */
const CAME_IN =
  /\b(?:borrowed|received?|recieved|got|withdr[ae]w\w*|cash(?:ed)?[\s-]?out|took\s+out|transferr?ed|sent|moved|gave\s+me|lent\s+me|earned|won|found|collected|nanghiram|humiram|nakatanggap|natanggap)\b/i;
/** What joins the two: "and", "then", a comma or a full stop, and nobody else named as the one who did it ("and she used it"). */
const JOINED = String.raw`(?:[,;.]\s*|\s+(?=(?:and|then|so|but|tapos|at|i)\b))(?:(?:and|then|so|but|tapos|at)\s+)*(?:i\s+)?(?:(?:then|also|already|immediately|later|just|now)\s+)*`;
const IT = String.raw`(half\s+of\s+(?:it|that)|half|all\s+of\s+(?:it|that)|all|it|that|them|everything|the\s+(?:money|cash|whole\s+(?:amount|thing)|entire\s+(?:amount|thing)))(?:\s+all)?`;
/** Up to the end of its own clause: the next thing done is its own entry. */
const ON_WHAT = String.raw`([^.;,\n]+?)(?=\s+(?:and|then)\s+(?:then\s+)?(?:i\s+)?(?:paid|bought|spent|sent|got|received|gave|put|saved|withdrew)\b|[.;,\n]|$)`;
const SPENT_IT = new RegExp(String.raw`${JOINED}(?:spent|spend|used|use|ginastos|ginamit)\s+(?:ko\s+)?${IT}\s+(on|for|to\s+buy|to\s+pay\s+for|to\s+pay|buying|sa|para\s+sa)\s+${ON_WHAT}`, "i");
/** "And gave it to my mom", "then moved it to Wallet B". Handed on for its owner ("forwarded it to") is On behalf, and is left alone. */
const PASSED_IT = new RegExp(String.raw`${JOINED}(gave|sent|moved|transferred|deposited|put|binigay|pinadala)\s+${IT}\s+(to|into|in|kay|sa)\s+${ON_WHAT}`, "i");
const TAKEN_OUT = /\b(?:withdr[ae]w\w*|cash(?:ed)?[\s-]?out|took\s+out)\b/i;
const FEE = /(?:₱|php\s*)?\d[\d,]*(?:\.\d{1,2})?\s*(?:pesos?\s*)?(?:\w+\s+)?(?:fees?|charges?)\b|\b(?:fees?|charges?)\s*(?:of|is|was|:)?\s*(?:₱|php\s*)?\d[\d,]*(?:\.\d{1,2})?/gi;
const FIGURE = /(?<![\w.#])(?:₱\s*|php\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)(?![\w,]*\d)(?!\s*(?:%|days?|weeks?|months?|years?|times?|am|pm|(?:st|nd|rd|th)\b))/gi;
const DAYS = /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+20\d{2})?\b|\b20\d{2}-\d{2}-\d{2}\b|\b(?:in|of|since|year)\s+20\d{2}\b(?!\s*(?:pesos?|php|from|cash)\b)|\b\d{1,2}(?:st|nd|rd|th)\b/gi;

export function spentAfter(
  text: string,
  /** The account some words name, or "". */
  named: (words: string) => string,
  /** The account money taken out as cash lands in. */
  cash: string,
): string {
  const spent = SPENT_IT.exec(text);
  const passed = spent ? null : PASSED_IT.exec(text);
  const m = spent ?? passed;
  if (!m) return text;
  const [what, how, onWhat] = spent ? [m[1] ?? "", m[2] ?? "", m[3] ?? ""] : [m[2] ?? "", m[3] ?? "", m[4] ?? ""];
  if (/\d/.test(onWhat)) return text;
  const front = text.slice(0, m.index);
  // The one it came from is what was said just before: its own sentence, or its own line.
  const clause = front.split(/\n|(?<=[a-z)\d])\.\s+|\bthen\b/i).pop() ?? front;
  if (!CAME_IN.test(clause)) return text;
  const figures = [...clause.replace(DAYS, " ").replace(FEE, " ").matchAll(FIGURE)].map((f) => parseAmount(f[1] ?? "")).filter((c): c is number => c !== null && c > 0);
  if (figures.length !== 1) return text;
  const into = /\b(?:to|into|in|sa)\s+(?:my\s+|the\s+)?([^,.;]+)$/i.exec(clause)?.[1] ?? "";
  const landing = into ? named(into) : "";
  // Sent to somebody else, it is not there to be spent.
  if (/\b(?:sent|moved|transferr?ed)\b/i.test(clause) && !/\b(?:sent|transferr?ed)\s+(?:me|to\s+me)\b/i.test(clause) && !landing) return text;
  const landed = landing || (TAKEN_OUT.test(clause) ? cash : "") || (/\bfrom\b[^]*\bto\b/i.test(clause) ? "" : named(clause));
  const half = /^half/i.test(what);
  const whole = figures[0]!;
  if (half && whole % 2 !== 0) return text;
  const centavos = half ? whole / 2 : whole;
  const figure = centavos % 100 === 0 ? String(centavos / 100) : `${Math.floor(centavos / 100)}.${String(centavos % 100).padStart(2, "0")}`;
  const own = named(onWhat);
  const said = passed
    ? `${m[1]} ${figure} ${how} ${onWhat.trim()}${landed && landed !== own ? ` from ${landed}` : ""}`
    : `${/pay/i.test(how) ? `paid ${figure} for` : `spent ${figure} on`} ${onWhat.trim()}${!own && landed ? ` using ${landed}` : ""}`;
  return `${front} and then ${said}${text.slice(m.index + m[0].length)}`;
}
