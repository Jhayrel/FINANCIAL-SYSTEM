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

/** "ATM withdrawal 2000 from Wallet A fee 18, then gave mom 500": the noun is the act. Read as nothing, its figure went to what came after it (30 December 2026). */
const WITHDRAWAL = /(^\s*|[.,;\n]\s*|\b(?:and|then|tapos|also)\s+)(?:an?\s+)?(?:(?:atm|cash|bank|over\s+the\s+counter)\s+)?withdrawal\s+(?:of\s+)?(?=(?:₱|php\s*)?\d)/gi;
/**
 * "Nagpadala si mama ng 2000 sa Wallet A", "binigyan ako ni Dan ng 500": the
 * one after "si", "ni" is who gave, so it came in. Both were asked which of
 * the owner's accounts it went out of. "Nagpadala ako kay mama" is the
 * owner's own and is left as it is.
 */
const GAVE_ME = /\b(?:nag-?\s?(?:padala|bigay|send|transfer|abot)|pinadalhan\s+ako|binigyan\s+ako|inabutan\s+ako)\s+(?:sa\s+akin\s+)?(?:si|ni|sina|nina)\s+([a-z][a-z'-]*(?:\s+(?!ng\b|nang\b|sa\b|php\b)[a-z][a-z'-]*)?)\s+(?:sa\s+akin\s+)?(?:ng\s+|nang\s+)?((?:₱|php\s*)?\d[\d,]*(?:\.\d{1,2})?k?(?:\s*pesos?)?)(?:\s+sa\s+akin)?/gi;

/** "Nag withdraw ako", "nag bayad ako": the Tagalog verb typed apart. The "nag" was kept as what the money was for. */
const NAG = /\bnag[\s-]+(?=(?:withdraw|deposit|transfer|send|pay|load|cash\s*in|cash\s*out|order|grocery|bayad|padala|hulog)\b)/gi;

/** "... and still have 350", "i have 200 left": what is over after the entry. It became a card of its own, spending money still in hand. */
const STILL_HAVE = /^(.*\d.*?)[\s,;.]+(?:(?:and|so|but|then|kaya)\s+)?(?:i\s+)?(?:(?:still|now)\s+(?:only\s+)?(?:have|got|hold)\s+(?:only\s+)?(?:₱|php\s*)?\d[\d,]*(?:\.\d{1,2})?(?:\s*pesos?)?(?:\s+(?:left|remaining|over|more|natira|pa))?|(?:only\s+)?have\s+(?:only\s+)?(?:₱|php\s*)?\d[\d,]*(?:\.\d{1,2})?(?:\s*pesos?)?\s+(?:left|remaining|natira|pa))[\s.!]*$/i;

/**
 * "Borrowed 500 from Carl, then paid 300 back": who it went back to is in the
 * part before. Alone, "paid 300 back" was a ₱300.00 purchase called "back".
 */
export function withWhoBefore(parts: readonly string[]): string[] {
  const from = /\b(?:borrowed|loaned|hiniram)\b.*?\bfrom\s+(?:my\s+)?([a-z][a-z'-]*)|\b([a-z][a-z'-]*)\s+(?:lent|loaned)\s+me\b/i;
  const back = /^((?:then\s+|and\s+|later\s+)?(?:i\s+)?(?:already\s+|just\s+)?)(paid|gave|returned|sent)\s+((?:₱|php\s*)?\d[\d,]*(?:\.\d{1,2})?(?:\s*pesos?)?)\s+back\b/i;
  // The other way: "lent Dan 500, he paid back 200".
  const gave = /\b(?:lent|loaned|pinahiram(?:\s+ko)?(?:\s+si)?)\s+(?:my\s+)?(?!me\b)([a-z][a-z'-]*)\s/i;
  const returned = /^((?:then|and|later|but)\s+)?(?:he|she|they)\s+(?:already\s+|just\s+|then\s+)?(?:paid|gave|returned|sent)\s+(?:me\s+)?(?:back\s+)?(?:me\s+)?((?:₱|php\s*)?\d[\d,]*(?:\.\d{1,2})?(?:\s*pesos?)?)(?:\s+back)?\b/i;
  let who = "";
  let owes = "";
  return parts.map((part) => {
    const lent = from.exec(part);
    if (lent) who = lent[1] ?? lent[2] ?? "";
    else owes = gave.exec(part)?.[1] ?? owes;
    if (owes && returned.test(part)) return part.replace(returned, (_, _lead: string, much: string) => `${owes} paid me back ${much}`);
    return who && back.test(part) ? part.replace(back, (_, lead: string, _verb: string, much: string) => `${lead}paid my debt to ${who} ${much}`) : part;
  });
}

/** "Got my salary 15000, 5000 to savings, rest in Wallet B" says where the rest of it went, not what is over: taken off, the 5,000 was a second salary (1 January 2027 sweep). */
const REST_PUT = /\d[^.?!]*\b(?:to|in|into|sa)\b[^.?!]*[\s,]+(?:and\s+)?(?:the\s+)?(?:rest|remaining|remainder|natira)\s+(?:\w+\s+){0,3}(?:in|to|into|sa)\s+[a-z]/i;

export const withoutLeftOver = (told: string): string => (REST_PUT.test(told) ? told : (STILL_HAVE.exec(told)?.[1] ?? told));

export function asHappened(asTold: string): string {
  if (!/\d/.test(asTold) || /\?\s*$/.test(asTold)) return asTold;
  const told = withoutLeftOver(asTold);
  const said = loanAsHappened(told.replace(GAVE_ME, (_, who: string, much: string) => `${who} gave me ${much}`)).replace(WITHDRAWAL, "$1withdrew ").replace(NAG, (all, at: number, whole: string) => (/^(?:bayad|padala|hulog)/i.test(whole.slice(at + all.length)) ? "nag" : ""));
  return said.replace(DID, (all, lead: string, who: string, adverb: string | undefined, verb: string, at: number) => {
    const words = who.trim().split(/\s+/);
    if (NOBODY.test(words[0]!) || NOBODY.test(words[words.length - 1]!) || words.some((w) => TO_COME.test(w))) return all;
    const sentence = `${said.slice(0, at).split(/[.!?\n]/).pop() ?? ""}${said.slice(at).split(/[.!?\n](?=\s|$)/)[0] ?? ""}`;
    if (NOT_ONCE.test(sentence)) return all;
    return `${lead}${who}${adverb ?? ""}${PAST[verb.toLowerCase()] ?? verb}`;
  });
}
