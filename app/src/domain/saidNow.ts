/**
 * What someone did, said as if it were now: "my mother send me 500", "ana
 * give me 200", "kuya pay me 300".
 *
 * It is how a sentence is typed in a hurry, and the readers go by the past
 * tense: "give me" is how the app is asked for something, so a gift was sent
 * to the model as a question, and "send me" was a request for a file (29
 * December 2026). With somebody named ahead of it, it is what they did.
 */
const PAST: Readonly<Record<string, string>> = {
  send: "sent", sends: "sent", sended: "sent", give: "gave", gives: "gave", gived: "gave", pay: "paid", pays: "paid", payed: "paid",
  lend: "lent", lends: "lent", lended: "lent", transfer: "transferred", hand: "handed", deposit: "deposited", return: "returned",
};
const VERB = String.raw`(${Object.keys(PAST).join("|")})`;
/** Nobody, and the words that ask the app for it. */
const NOBODY =
  /^(?:i|we|you|me|us|please|pls|plz|kindly|just|now|then|and|also|so|but|ok|okay|hi|hey|hello|can|could|would|will|to|not|never|always|usually|who|what|that|it|this|if|kung|when|must|should|may|might|gonna|let|make|did|does|do|yes|no|today|yesterday|tomorrow|kanina|kahapon|money|cash|pera|payment|entry|add|record|log|hell|shell|theyll|hed|shed|theyd)$/i;
/** "He'll pay me back": still to come. */
const TO_COME = /['\u2019](?:ll|d)$/i;
const WHO = String.raw`((?:(?:my|our|his|her|their|the|a|an|si|yung|ang)\s+(?:[a-z][a-z'\u2019-]*\s+){1,3}?)|(?:[a-z][a-z'\u2019-]*\s+){1,2}?)`;
const DID = new RegExp(
  String.raw`(^\s*|[.,;:!?\n]\s*|\b(?:and|then|but|because|since|so|also|today|yesterday|kanina|kahapon|earlier)\s+)${WHO}((?:just|already|also|even|only)\s+)?${VERB}(?=\s+(?:me|us)\b|\s+(?:₱|php\s*|p)?\d[\d,.]*k?\s+(?:to|into|in|on)\s+(?:me|us|my)\b)`,
  "gi",
);
/** What happens again and again, or only if: not something that happened. */
const NOT_ONCE = /\b(?:if|kung|every|each|usually|always|sometimes|monthly|weekly|daily|supposed|will|would|gonna|going\s+to)\b/i;

/**
 * A loan asked to be added is the borrowing or the lending itself: "add a new
 * loan from Ana 2000 to Wallet A" is "I borrowed 2000 from Ana to Wallet A"
 * (30 December 2026: only the second was read).
 */
const ADD_LOAN = /^\s*(?:(?:please|pls|can\s+you|kindly)\s+)?(?:add|record|log|put|save)\s+(?:a\s+|an\s+|my\s+|the\s+)?(?:new\s+)?(?:loan|debt|utang|borrowing)\s+(?:of\s+)?((?:₱|php\s*)?\d[\d,]*(?:\.\d{1,2})?\s+)?(from|to)\s+([a-z][\w'-]*(?:\s+(?!to\b|from\b|in\b|into\b|via\b|for\b|on\b)[a-z][\w'-]*){0,2})\s*((?:₱|php\s*)?\d[\d,]*(?:\.\d{1,2})?)?(?=\s|$|[.,])/i;

function loanAsHappened(said: string): string {
  const m = ADD_LOAN.exec(said);
  const amount = (m?.[1] ?? m?.[4])?.trim();
  if (!m || !amount || (m[1] && m[4])) return said;
  const rest = said.slice(m[0].length);
  return m[2]!.toLowerCase() === "from" ? `I borrowed ${amount} from ${m[3]!.trim()}${rest}` : `I lent ${m[3]!.trim()} ${amount}${rest}`;
}

export function asHappened(told: string): string {
  if (!/\d/.test(told) || /\?\s*$/.test(told)) return told;
  const said = loanAsHappened(told);
  return said.replace(DID, (all, lead: string, who: string, adverb: string | undefined, verb: string, at: number) => {
    const words = who.trim().split(/\s+/);
    if (NOBODY.test(words[0]!) || NOBODY.test(words[words.length - 1]!) || words.some((w) => TO_COME.test(w))) return all;
    const sentence = `${said.slice(0, at).split(/[.!?\n]/).pop() ?? ""}${said.slice(at).split(/[.!?\n](?=\s|$)/)[0] ?? ""}`;
    if (NOT_ONCE.test(sentence)) return all;
    return `${lead}${who}${adverb ?? ""}${PAST[verb.toLowerCase()] ?? verb}`;
  });
}
