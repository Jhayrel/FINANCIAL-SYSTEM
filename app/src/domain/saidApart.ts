/**
 * One sentence that holds more than one movement, or one movement said with
 * a sum in it, written the way the readers after it already know.
 *
 * ── Why ───────────────────────────────────────────────────────────────────
 *
 * 1 January 2027 sweep, ten odd sentences at a time:
 *
 *   "got 500 from my mom, 200 of it i put in Wallet B and the rest in cash"
 *     made a transfer with no source;
 *   "got my salary 15000, 5000 to savings, rest in Wallet B" counted the
 *     5,000 as a second salary;
 *   "paid 999 for the internet but 500 came from my mom" asked which account
 *     "mom" is;
 *   "spent 1200 on shoes, half from cash half from Wallet B" took all of it
 *     out of Cash;
 *   "paid 250 yesterday and 80 today for food" asked what the 250 was for.
 *
 * Each is rewritten, one movement to a line. The figures always add up to
 * what was said: what moved on is a transfer and never income again, and two
 * halves are the whole to the centavo. A sentence that does not fit exactly
 * is left alone.
 */
import { figuresAt } from "./entryRuns";
import type { Centavos } from "./money";

type Named = (words: string) => string;

const FIG = String.raw`(?:₱\s*|php\s*)?\d[\d,]*(?:\.\d{1,2})?(?:\s*(?:pesos?|php))?`;
const CAME = /\b(?:got|received?|recieved|earned|was\s+(?:paid|given)|gave\s+me|sent\s+me|paid\s+me|nakatanggap|natanggap|binigyan\s+ako|sahod|sweldo|salary|allowance|bonus)\b/i;
const SPENT = /\b(?:paid|payed|bought|spent|ordered|purchased|bumili|binili|nagbayad|binayaran|gumastos)\b/i;
const PUT = String.raw`(?:(?:put|placed|moved|saved|kept|keep|deposited|stays?|stayed|went|goes|go|is|was|will\s+(?:go|be|stay))\s+)?`;
const DAY = String.raw`(?:yesterday|today|last\s+night|kahapon|kanina|ngayon|(?:on\s+|last\s+|noong\s+)?(?:mon|tues|wednes|thurs|fri|satur|sun)day|(?:on\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?)`;

const plain = (v: Centavos): string => (v % 100 === 0 ? String(v / 100) : `${Math.floor(v / 100)}.${String(v % 100).padStart(2, "0")}`);
const tidy = (s: string): string => s.replace(/\s+/g, " ").replace(/^[\s,;.]+|[\s,;]+$/g, "").trim();
const only = (text: string): { readonly at: number; readonly len: number; readonly value: Centavos } | null => {
  const found = figuresAt(text);
  return found.length === 1 && found[0] && found[0].value > 0 ? found[0] : null;
};

/** Money in, part of it put somewhere else and the rest left where it landed. */
function partPutAway(line: string, named: Named): string | null {
  const m = new RegExp(
    String.raw`^(.+?\d.*?)[\s,;]+(?:and\s+|then\s+|tapos\s+)?(?:i\s+)?${PUT}(${FIG})\s+(?:of\s+(?:it|that|which|them)\s+)?(?:i\s+)?${PUT}(?:to|in|into|sa|on)\s+([^,;\d]+?)[\s,;]+(?:and\s+|then\s+)?(?:the\s+)?(?:rest|remaining|remainder|others?|natira)\s+(?:of\s+(?:it|that)\s+)?(?:i\s+)?${PUT}(?:to|in|into|as|sa|on)\s+(?:my\s+)?([^,;\d]+)$`,
    "i",
  ).exec(line);
  if (!m) return null;
  const [head, sum, there, here] = [m[1]!, m[2]!, named(m[3]!), named(m[4]!)];
  const [whole, part] = [only(head), only(sum)];
  if (!CAME.test(head) || !whole || !part || part.value >= whole.value || !there || !here || there === here || named(head) !== "") return null;
  return `${tidy(head)} in ${here}\ntransferred ${plain(part.value)} from ${here} to ${there}`;
}

/** A purchase part of which someone else gave, or another account paid. */
function partCameFrom(line: string, named: Named): string | null {
  const m = new RegExp(String.raw`^(.+?\d.*?)[\s,;]+(?:but|and)\s+(?:the\s+)?(${FIG})\s+(?:of\s+(?:it|that|which)\s+)?(?:came|was\s+(?:given|from|paid|covered)|is)\s*(?:(?:from|by)\s+)?(?:my\s+)?([^,;\d]{2,40})$`, "i").exec(line);
  if (!m || !/\b(?:from|by)\b/i.test(line.slice(m[1]!.length))) return null;
  const [whole, part] = [only(m[1]!), only(m[2]!)];
  if (!SPENT.test(m[1]!) || !whole || !part || part.value >= whole.value) return null;
  const who = tidy(m[3]!);
  const account = named(who);
  if (!account) return `${tidy(m[1]!)}\nreceived ${plain(part.value)} from ${/^(?:mom|mama|dad|papa|brother|sister|boss|friend|cousin|lola|lolo|aunt|uncle)\b/i.test(who) ? "my " : ""}${who}`;
  if (named(m[1]!) === account) return null;
  const at = (v: Centavos): string => `${m[1]!.slice(0, whole.at)}${plain(v)} ${m[1]!.slice(whole.at + whole.len)}`;
  const bare = at(part.value).replace(/\s+(?:from|using|via|with|in|by)\s+(?:my\s+)?[^\d,;]{2,30}$/i, (w) => (named(w) ? "" : w));
  // The part with its account first: an account said last is read as said of every line above it. Which one the rest came out of was not said, so it is asked (`forgotWhere.ts`).
  const rest = tidy(at(whole.value - part.value));
  return `${tidy(bare)} from ${account}\n${rest}${named(m[1]!) ? "" : ", not sure which account"}`;
}

/** One price out of two accounts, half and half. */
function halfEach(line: string, named: Named): string | null {
  const by = String.raw`(?:(?:from|in|via|using|by|with|sa|on)\s+)?(?:my\s+)?`;
  const m = new RegExp(String.raw`^(.+?\d.*?)[\s,;:(]+half\s+(?:of\s+it\s+)?(?:was\s+)?(?:paid\s+)?${by}([^,;\d]+?)[\s,;]+(?:and\s+)?(?:the\s+)?(?:other\s+)?half\s+(?:was\s+)?(?:paid\s+)?${by}([^,;\d)]+)\)?$`, "i").exec(line);
  const whole = m ? only(m[1]!) : null;
  if (!m || !whole || CAME.test(m[1]!) || named(m[1]!) !== "") return null;
  const [a, b] = [named(m[2]!), named(m[3]!)];
  if (!a || !b || a === b) return null;
  // An odd centavo stays with the first, so the two are the whole.
  const second = Math.floor(whole.value / 2);
  const one = (v: Centavos, from: string): string => `${tidy(`${m[1]!.slice(0, whole.at)}${plain(v)} ${m[1]!.slice(whole.at + whole.len)}`)} from ${from}`;
  return `${one(whole.value - second, a)}\n${one(second, b)}`;
}

/** One price out of two accounts, the one sum said and the rest: "1000 for shoes, 300 from Cash the rest Wallet B". */
function restFrom(line: string, named: Named): string | null {
  const by = String.raw`(?:(?:was\s+|came\s+)?(?:from|in|via|using|by|with|sa|on|out\s+of)\s+)?(?:my\s+)?`;
  const m = new RegExp(String.raw`^(.+?\d.*?)[\s,;:(]+(${FIG})\s+(?:of\s+it\s+)?${by}([^,;\d]+?)[\s,;]+(?:and\s+|then\s+)?(?:the\s+)?(?:rest|remaining|remainder|balance|natira)\s+${by}([^,;\d)]+)\)?$`, "i").exec(line);
  const [whole, part] = m ? [only(m[1]!), only(m[2]!)] : [null, null];
  if (!m || !whole || !part || part.value >= whole.value || !SPENT.test(m[1]!) || CAME.test(m[1]!) || named(m[1]!) !== "") return null;
  const [a, b] = [named(m[3]!), named(m[4]!)];
  if (!a || !b || a === b) return null;
  const one = (v: Centavos, from: string): string => `${tidy(`${m[1]!.slice(0, whole.at)}${plain(v)} ${m[1]!.slice(whole.at + whole.len)}`)} from ${from}`;
  return `${one(part.value, a)}\n${one(whole.value - part.value, b)}`;
}

/** The same thing on more than one day: what it was for is said once, at the end. */
function sameOnDays(line: string): string | null {
  const each = String.raw`${FIG}\s+${DAY}`;
  const m = new RegExp(String.raw`^(?:i\s+)?(paid|spent|nagbayad|gumastos|gastos)\s+(${each}(?:(?:\s*,\s*(?:and\s+|then\s+)?|\s+(?:and|then|tapos)\s+)${each})+)\s+(?:for|on|sa)\s+(.+)$`, "i").exec(line);
  if (!m || figuresAt(m[3]!).length > 0) return null;
  const [what, how] = [/^(.*?)((?:\s*,\s*|\s+(?:from|using|via|in|by|with)\s+)[a-z ]+)?$/i.exec(m[3]!.trim())?.[1] ?? m[3]!, /(?:\s*,\s*|\s+(?:from|using|via|in|by|with)\s+)([a-z ]+)$/i.exec(m[3]!.trim())?.[1] ?? ""];
  const parts = [...m[2]!.matchAll(new RegExp(String.raw`(${FIG})\s+(${DAY})`, "gi"))];
  if (parts.length < 2) return null;
  return parts.map((p) => `paid ${p[1]!.trim()} for ${tidy(what)} ${p[2]!.trim()}${how ? ` from ${how.trim()}` : ""}`).join("\n");
}

/** "Spent 300 on gas and food, 200 was gas": the total of two things and how much one of them was. The other is the rest. */
function totalOfTwo(line: string): string | null {
  const m = new RegExp(String.raw`^(?:i\s+)?(spent|paid|used|gumastos|nagastos)\s+(?:a\s+total\s+of\s+|in\s+total\s+)?(${FIG})\s+(?:in\s+total\s+)?(?:on|for|sa)\s+(?:both\s+)?([a-z][a-z' -]*?)\s*(?:,|&|\band\b|\bat\b)\s*([a-z][a-z' -]*?)[\s,;.]+(?:(?:and|where|with|of\s+(?:which|that|it))\s+)*(?:(${FIG})\s+(?:of\s+(?:it|that|which)\s+)?(?:was|were|is|went\s+to|for|on|sa)\s+(?:for\s+|on\s+|the\s+)?([a-z][a-z' -]*?)|(?:the\s+)?([a-z][a-z' -]*?)\s+(?:was|is|cost)\s+(${FIG}))((?:\s*,\s*|\s+(?:all\s+|both\s+)?(?:from|using|via|in|by|with|sa)\s+|\s+)[a-z][a-z ]*)?$`, "i").exec(line);
  if (!m) return null;
  const [all, part] = [only(m[2]!), only(m[5] ?? m[8] ?? "")];
  const which = (m[6] ?? m[7] ?? "").toLowerCase().trim();
  if (!all || !part || part.value >= all.value || !which) return null;
  const of = (m[4] ?? "").trim();
  // The account may be said after the second thing, or at the very end.
  const same = (a: string): boolean => a.toLowerCase().startsWith(which) || which.startsWith(a.toLowerCase());
  const [first, second] = [m[3]!.trim(), of];
  if (same(first) === same(second)) return null;
  const how = tidy((m[9] ?? "").replace(/^\s*(?:all|both)\s+/i, " "));
  const tail = how ? (/^(?:from|using|via|in|by|with|sa)\b/i.test(how) ? ` ${how}` : ` from ${how}`) : "";
  const [one, two] = same(first) ? [first, second] : [second, first];
  return `spent ${plain(part.value)} on ${one}${tail}\nspent ${plain(all.value - part.value)} on ${two}${tail}`;
}

/** "Sent 1000 to Wallet A from Wallet B by mistake, sent it back": there and back again, two movements. */
function sentBack(line: string, named: Named): string | null {
  const m = new RegExp(String.raw`^(?:i\s+)?(?:accidentally\s+)?(?:sent|transferred|moved)\s+(${FIG})\s+(.+?)[\s,;]+(?:(?:and|but|then|so)\s+)*(?:i\s+)?(?:(?:sent|moved|transferred|put)\s+(?:it|them|that)(?:\s+(?:all|right))?\s+back|returned\s+it|reversed\s+it)(?:\s+(?:after|again|na|already))?$`, "i").exec(line);
  if (!m || figuresAt(m[2]!).length > 0) return null;
  const to = named(/\b(?:to|into)\s+(?:my\s+)?(.+?)(?=\s+(?:from|by)\b|$)/i.exec(m[2]!)?.[1] ?? "");
  const from = named(/\bfrom\s+(?:my\s+)?(.+?)(?=\s+(?:to|into|by)\b|$)/i.exec(m[2]!)?.[1] ?? "");
  if (!to || !from || to === from) return null;
  return `transferred ${m[1]!.trim()} from ${from} to ${to}\ntransferred ${m[1]!.trim()} from ${to} to ${from}`;
}

/** The message with one movement to a line, or as it was. `named` gives the account some words name, or "". */
export function saidApart(text: string, named: Named): string {
  const line = text.trim().replace(/[’]/g, "'").replace(/[.!\s]+$/, "");
  if (/[\n?#]/.test(line) || line.length > 240 || figuresAt(line).length === 0) return text;
  return totalOfTwo(line) ?? sameOnDays(line) ?? sentBack(line, named) ?? partPutAway(line, named) ?? halfEach(line, named) ?? restFrom(line, named) ?? partCameFrom(line, named) ?? text;
}
