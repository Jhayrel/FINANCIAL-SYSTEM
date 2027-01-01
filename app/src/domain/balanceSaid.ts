/**
 * A balance told the way people tell one, put in the words the reader of
 * differences knows.
 *
 * Fifty ways to say "this account does not hold what the app says" were put
 * to `readInvestigateAsk` (1 January 2027), and sixteen went past it to the
 * model: "Wallet A shows 812.40 why", "i only have 90 cash left", "90 nalang
 * cash ko", "kulang Wallet A ko ng 20", "correct my cash to 90". Each pattern
 * here is a whole message, from its first word to its last, so a sentence
 * that says anything more (bought, sent, for food) is never one of them.
 */

import type { Centavos } from "./money";

const FIG = String.raw`(?:₱|php\s*)?(\d[\d,]*(?:\.\d{1,2})?)\s*(?:pesos?|php)?`;
const esc = (w: string): string => w.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");

/** The names an account goes by in a sentence, the longest first: "Bank B (Savings)" is "Bank B" too. */
function namesOf(accounts: readonly string[]): { said: string; account: string }[] {
  const out = accounts.map((account) => ({ said: account, account }));
  for (const account of accounts) {
    const short = account.replace(/\s*\([^)]*\)\s*$/, "").trim();
    if (short && short !== account && !accounts.some((a) => a.toLowerCase() === short.toLowerCase())) out.push({ said: short, account });
  }
  return out.sort((a, b) => b.said.length - a.said.length);
}

/** The same message in plain words, or as it was said when it is not one of these. */
export function plainBalance(said: string, accounts: readonly string[], recorded: (account: string) => Centavos): string {
  // "Why" at the end asks for the reason, which is what looking for the difference gives.
  const text = said
    .trim()
    .replace(/[\s,;.!]*\b(?:but\s+)?(?:why(?:\s+(?:is\s+(?:that|it)|so))?|how\s+come|bakit(?:\s+ganun)?|what\s+happened)\s*[?.!]*$/i, "")
    .replace(/[\s?.!]+$/, "")
    .replace(/^(?:(?:hey|hi|ok(?:ay)?|so|wait|please|pls|bro|uy)[\s,]+)+/i, "");
  const asked = text.length < said.trim().replace(/[\s?.!]+$/, "").length;
  const names = namesOf(accounts);
  if (names.length === 0) return said;
  const A = `(${names.map((n) => esc(n.said)).join("|")})(?:\\s+(?:app|account|wallet))?`;
  const account = (name: string | undefined): string | null => names.find((n) => n.said.toLowerCase().replace(/\s+/g, " ") === (name ?? "").toLowerCase().replace(/\s+/g, " "))?.account ?? null;
  const MY = String.raw`(?:(?:my|the|ang|yung)\s+)?`;
  const LEFT = String.raw`(?:left|remaining|only|lang|na\s*lang|nalang|now|natira|na)`;
  const whole = (pattern: string): RegExpExecArray | null => new RegExp(`^${pattern}$`, "i").exec(text);
  const holds = (name: string | undefined, figure: string | undefined): string | null => {
    const a = account(name);
    return a && figure ? `${a} balance is ${figure}` : null;
  };

  // "My Wallet B limit is 40000", "Wallet A savings goal 4000": a figure of the account's, and not what it holds.
  if (/\b(?:limit|goal|target|maximum|max|minimum|fee|rate|credit|loan)\b/i.test(text)) return said;

  let m = whole(String.raw`(?:i|we)\s+(?:only\s+|just\s+|actually\s+|really\s+)*(?:have|has|got)\s+(?:only\s+|just\s+|about\s+)*${FIG}\s*(?:${LEFT}\s+)?(?:in\s+|on\s+|sa\s+|of\s+)?${MY}${A}(?:\s+${LEFT})*`);
  if (m) return holds(m[2], m[1]) ?? said;
  // "May 90 nalang ako sa cash", "90 nalang cash ko".
  m = whole(String.raw`(?:may\s+|meron\s+(?:akong\s+)?)?${FIG}\s*${LEFT}\s+(?:ako\s+|ang\s+|yung\s+)?(?:laman\s+(?:ng\s+)?|natira\s+)?(?:sa\s+|in\s+)?${MY}${A}(?:\s+ko)?(?:\s+${LEFT})*`);
  if (m) return holds(m[2], m[1]) ?? said;
  m = whole(String.raw`${MY}${A}(?:\s+ko)?\s+(?:is\s+|ay\s+|has\s+)?${FIG}\s*${LEFT}(?:\s+${LEFT})*`);
  if (m) return holds(m[1], m[2]) ?? said;
  // "Kulang Wallet A ko ng 20", "sobra cash ko ng 50".
  m = whole(String.raw`(kulang|sobra)\s+(?:ang\s+|yung\s+|sa\s+)?${A}(?:\s+ko)?\s+(?:ng\s+|by\s+)?${FIG}`);
  if (m) {
    const a = account(m[2]);
    return a ? (/^kulang/i.test(m[1]!) ? `${a} is short by ${m[3]}` : `there is ${m[3]} extra in ${a}`) : said;
  }
  // "Check my Wallet A its 700".
  m = whole(String.raw`(?:can\s+you\s+)?(?:check|verify|look\s+at|compare)\s+${MY}${A}[\s,:;]*(?:(?:it'?s|it\s+is|it\s+has|at|now|has|is|=)\s+)*${FIG}(?:\s+${LEFT})*`);
  if (m) return holds(m[1], m[2]) ?? said;
  // "Correct my cash to 90": a wallet is made right by finding what is wrong, never by writing over it.
  m = whole(String.raw`(?:correct|adjust|fix|set|update|ayusin|itama)\s+${MY}${A}\s+(?:balance\s+)?(?:to|at|into|sa|=)\s+${FIG}`);
  if (m) return holds(m[1], m[2]) ?? said;
  // "My Wallet A is wrong", "why doesn't my Wallet A match".
  m = whole(String.raw`(?:i\s+think\s+)?${MY}${A}\s+(?:is|looks|seems)\s+(?:wrong|off|incorrect|not\s+right|not\s+correct|mali)(?:\s+(?:here|in\s+the\s+app|in\s+here))?`) ?? whole(String.raw`(?:why\s+)?(?:doesn'?t|does\s+not|don'?t|is\s*n'?t|hindi)\s+${MY}${A}\s+(?:match(?:ing)?|tally(?:ing)?|add(?:ing)?\s+up|tugma)(?:\s+(?:here|the\s+app|with\s+(?:the\s+)?(?:app|system|ledger)))?`);
  if (m) {
    const a = account(m[1]);
    return a ? `${a} doesn't match` : said;
  }
  // "Why is my Wallet B zero i have 300 there".
  m = whole(String.raw`(?:why\s+is\s+|bakit\s+)?${MY}${A}\s+(?:is\s+)?(?:zero|empty|walang\s+laman|0(?:\.00)?)[\s,]+(?:(?:but|when|eh|pero)\s+)?(?:i\s+(?:still\s+)?have|there(?:'?s|\s+is)|may)\s+${FIG}\s*(?:there|in\s+it|here|doon|dun)?`);
  if (m) return holds(m[1], m[2]) ?? said;
  // "Wallet B should have 500 but it is 0", "bakit 805 lang dito eh 812 sa Wallet A": one of the two is the ledger's own.
  const two =
    whole(String.raw`${MY}${A}\s+(?:should|dapat)\s+(?:be|have)?\s*${FIG}[\s,]+(?:but|not|pero|eh|tapos)\s+(?:(?:it'?s|it\s+is|it\s+has|it\s+(?:says|shows)|here|only|shows|says|is)\s+)*${FIG}(?:\s+(?:here|lang|only))*`) ??
    (() => {
      const r = whole(String.raw`(?:why\s+is\s+it\s+|why\s+|bakit\s+)?${FIG}\s*(?:lang\s+|only\s+)?(?:dito|here)[\s,]+(?:but|eh|pero|tapos|when|while)\s+(?:it'?s\s+)?${FIG}\s*(?:sa|in|on)\s+${MY}${A}`);
      return r ? ([r[0], r[3], r[2], r[1]] as unknown as RegExpExecArray) : null;
    })();
  if (two) {
    const a = account(two[1]);
    const value = (t: string | undefined): Centavos => {
      const [pesos = "0", cents = ""] = (t ?? "").replace(/,/g, "").split(".");
      return Number(pesos) * 100 + Number((cents + "00").slice(0, 2));
    };
    if (a) {
      const own = (t: string | undefined): boolean => Math.abs(value(t) - recorded(a)) <= 100;
      if (own(two[3]) && !own(two[2])) return `${a} balance is ${two[2]}`;
      if (own(two[2]) && !own(two[3])) return `${a} balance is ${two[3]}`;
    }
  }
  return asked ? text : said;
}
