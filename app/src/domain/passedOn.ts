/**
 * Money someone sent to be given to someone else, told as one story.
 *
 * "My mother sent me 800 in Wallet A for my grandmother's Christmas gift.
 * Sending it from there needs a fee, so I used my own money, Wallet B 800 +
 * 15 fee" (owner, 29 December 2026). The ledger holds it exactly, as two
 * On behalf movements: held for the mother into one account, passed on for
 * her out of another, with the fee the owner's own. The chat read "gift" and
 * offered a statement, or read the giving as a withdrawal.
 *
 * ── How ─────────────────────────────────────────────────────────────────────
 *
 * Read only when all three are said: who sent it, that it is for somebody
 * else, and that the owner passed it on. One of them missing is somebody
 * else's reading: money only held stays with `readBehalf`, a gift to the
 * owner is income, and money of their own given away is a Transfer.
 *
 * The account it came into and the one it left may differ. That is the point
 * of the story: the money that came in stays, and is theirs now, because
 * their own went in its place.
 */
import { namesPerson } from "./behalfFor";
import { accountPattern, accountsIn } from "./betweenAccounts";
import { addDays, MONTH_NAMES } from "./dates";
import { dayFromWords, monthDayIn, withoutDate } from "./dayWords";
import { figuresIn, type Centavos } from "./money";
import type { IsoDate } from "./types";

export interface PassedOn {
  /** Who sent it, as the owner calls them: "Mother", "Tita Ana". */
  readonly from: string;
  readonly to: string;
  /** The account it came into and the one it was given from. Blank when not said. */
  readonly into: string;
  readonly out: string;
  readonly amount: Centavos;
  readonly given: Centavos;
  /** The owner's own cost to send it. */
  readonly fee: Centavos;
  /** The sender's money covered the fee: 815 sent for an 800 gift and a 15 fee. */
  readonly feeTheirs: Centavos;
  /** What the owner put in of their own, on top of it. */
  readonly ownGift: Centavos;
  readonly occasion: string;
  readonly cameOn: IsoDate;
  readonly gaveOn: IsoDate;
  /** They asked whether it can be done, along with telling it. */
  readonly asked: boolean;
}

/** Several people under one word. Their money is one line: "Classmates". */
export const GROUP = "classmates|friends|cousins|siblings|kids|children|brothers|sisters|officemates|co-?workers|workmates|groupmates|teammates|roommates|housemates|neighbou?rs|members|students|customers|clients|parents|kapatid|barkada|tropa|kaklase|pinsan";
const KIN =
  "grandmother|grandma|granny|lola|grandfather|grandpa|lolo|mother|mommy|mama|mom|mum|nanay|inay|father|daddy|papa|dad|tatay|itay|auntie|aunt|tita|uncle|tito|brother|sister|kuya|ate|cousin|pinsan|niece|nephew|pamangkin|godmother|godfather|godchild|inaanak|ninang|ninong|kapatid|wife|husband|asawa|partner|girlfriend|boyfriend|friend|kaibigan|classmate|teacher|boss|client|neighbou?r|kapitbahay|parents?";
const KIN_ONLY = new RegExp(`^(?:${KIN}|${GROUP})$`, "i");
/** "My two younger siblings", "my 5 classmates". */
export const COUNT = "\\d{1,2}|two|three|four|five|six|seven|eight|nine|ten|both";
export const isKin = (who: string): boolean => KIN_ONLY.test(who.split(" ")[0] ?? "");
/** Words that stand where a name does and name nobody. */
const NOBODY =
  /^(?:i|me|my|mine|myself|we|us|he|she|they|it|them|him|her|you|who|which|that|this|the|a|an|and|then|so|but|because|since|when|if|also|just|already|now|earlier|yesterday|today|tomorrow|kanina|kahapon|someone|somebody|money|cash|gift|gcash|maya|bank|wallet|account|own|christmas|chrismas\w*|xmas|new|school|work|food|bills?|rent|birthday|load|gas|fare|payment|safekeeping|later|nothing|free|sale|fun|fee|fees|sending|transfer|to|for|from|of|in|on|with|back|will|would|might|did|didn|has|had|have|was|is|never|not|each|all|two|three|four|five|six|seven|eight|nine|ten|both|other|others|younger|older|elder|little|big|best|close|whole|same|rest|change|next|last|week|month|soon|again|right|tonight)$/i;

export const NAME = String.raw`[a-z][a-z'\u2019-]*(?:\s+[a-z][a-z'\u2019-]*)?`;
export const GAVE_ME = String.raw`(?:sent|send|sended|gave|give|gived|transferred|transfer|deposited|handed|entrusted|left|gcashed)`;
export const BEFORE_VERB = String.raw`(?:(?:just|already|also|has|had)\s+)*`;

const cap = (w: string): string => w.charAt(0).toUpperCase() + w.slice(1);

const TITLE = /^(?:auntie|aunt|tita|uncle|tito|ate|kuya|lola|lolo|ninang|ninong)$/i;
const ROLE = /^(?:friend|cousin|classmate|brother|sister|boss|client|teacher|neighbou?r|partner|girlfriend|boyfriend|wife|husband|kaibigan|pinsan|kapatid|kapitbahay|asawa|niece|nephew|pamangkin)$/i;

/** "my mother" → "Mother", "tita Ana" → "Tita Ana", "earlier dan" → "Dan". Null when it names nobody. */
export function person(raw: string | undefined, named = true, /** Nothing but a name can stand second here: "tita ana sent me". */ whole = false): string | null {
  // "Ben's birthday" is Ben's: whatever is theirs is not part of the name.
  const words = (raw ?? "").trim().replace(/['\u2019]s?(?=\s|$).*$/i, "").split(/\s+/).filter(Boolean);
  while (words.length > 0 && NOBODY.test(words[0]!)) words.shift();
  const [said, second] = words;
  // "My grandmothers gift", without the apostrophe.
  const first = said && /s$/i.test(said) && !KIN_ONLY.test(said) && KIN_ONLY.test(said.slice(0, -1)) ? said.slice(0, -1) : said;
  if (!first || first.length < 2) return null;
  const kin = KIN_ONLY.test(first);
  const capital = /^[A-Z]/.test(first) && !(MONTH_NAMES as readonly string[]).includes(first);
  if (!kin && !capital && !named) return null;
  // The second word is a name only when it is written as one: "tita Ana", never "mother christmas".
  if (!second || NOBODY.test(second) || !(/^[A-Z]/.test(second) || (whole && (TITLE.test(first) || ROLE.test(first))))) return cap(first.toLowerCase());
  // "My friend Dan" is Dan; "tita Ana" is what they are called.
  return ROLE.test(first) ? cap(second) : `${cap(first)} ${cap(second)}`;
}

/** Whether the app can do it, asked beside the story. The story is still what happened. */
const ASKS = /(?:^|[.?!\n])\s*(?:(?:like|so|ok|also|but)[\s,]+)*(?:can?|could|does|will|is|kaya(?:\s+ba)?|pwede(?:\s+ba)?)\s+(?:the\s+|this\s+|your?\s+|my\s+|ng\s+)?(?:system|app|ai|you|it|this)\b[^.?!:\n]*(?:[.?!:\n]|$)/gi;
const HOW_TO = /(?:^|[.?!\n,])\s*(?:so\s+|and\s+)?(?:how\s+(?:do|can|should|will|would)\s+(?:i|we|you)|paano(?:\s+ko)?)\b[^.?!:\n]*(?:[.?!:\n]|$)/gi;

export const FIG = String.raw`(?:₱|php\s*|p)?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)`;
const FEE_SAID = new RegExp(
  String.raw`(?:(?:\+|\bplus|\bwith|\band|\bmay)\s*(?:an?\s+|the\s+)?)?${FIG}\s*(?:pesos?\s+|php\s+)?(?:(?:transfer|transaction|sending|service|instapay)\s+)?(?:fees?|charge[sd]?(?:\s+me)?)\b|\b(?:fees?|charge[sd]?(?:\s+me)?)\s*(?:(?:of|is|was|na|ng|like|about|around|only|just|worth)\s+)*${FIG}(?:\s*(?:pesos?|php))?`,
  "i",
);
const PLUS = new RegExp(String.raw`(\d)\s*(?:\+|\bplus\b)\s*${FIG}`, "i");

/** The fee said, and the words without it. Null when none is said. */
export function feeIn(text: string): { readonly fee: Centavos | null; readonly rest: string } {
  const m = FEE_SAID.exec(text);
  const said = figuresIn(m?.[1] ?? m?.[2] ?? "")[0];
  if (m && said) return { fee: said, rest: `${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}` };
  const plus = PLUS.exec(text);
  const added = figuresIn(plus?.[2] ?? "")[0];
  if (plus && added) return { fee: added, rest: `${text.slice(0, plus.index)}${plus[1]} ${text.slice(plus.index + plus[0].length)}` };
  return { fee: null, rest: text };
}

export const amountIn = (text: string): Centavos | null => figuresIn(withoutDate(text).replace(/\b(?:in|of|since|year|[a-z]{3,9}\s+\d{1,2},?)\s+20[1-4]\d\b/gi, " "))[0] ?? null;

/** The owner's own act: "I used", "I sent", "pinadala ko". Never "if I send it", "I cannot send", "I will send". */
export const I_DID =
  /(?<!\b(?:if|when|once|before|until|kung|pag|kapag|can|could|should|must|did|do|may|shall|would)\s+)\bi\s+(?:(?:just|then|already|instead|also|have|had|decided\s+to|ended\s+up)\s+)*(used|use|using|sent|send|gave|give|gived|transferred|transfer|passed|pass|forwarded|forward|handed|paid|pay|withdrew|bought|buy|ordered|order|spent|settled|loaded|covered|shouldered|returned|added|did\s+(?:use|send|give|pay))\b|\b(?:ginamit|(?:i)?pinadala|binigay|inabot|(?:i)?pinasa|ibinigay)\s+ko\b|\bnagpadala\s+ako\b/gi;

/** Who it was for: "to give to my grandmother", "for my lola", "para kay Ana". */
export function meantFor(text: string): string | null {
  const theirs = String.raw`(?:(?:my|our|her|his|their|the|ang|ng)\s+)?(?:(?:${COUNT})\s+)?(?:(?:younger|older|elder|little|big|other|best)\s+)?`;
  const give = new RegExp(String.raw`\b(?:give|send|pass|hand|gift|forward|bring|deliver|ibigay|ipadala|iabot|ipasa)\s+(?:(?:it|this|that|them|on)\s+)*(?:${FIG}\s+)?(?:(?:to|kay|sa)\s+)?(?=${theirs}(${NAME}))`, "gi");
  for (const m of text.matchAll(give)) {
    const who = /^\s*me\b/i.test(m[2] ?? "") ? null : person(m[2]);
    if (who) return who;
  }
  const meant = new RegExp(String.raw`\b(?:for|para(?:\s+(?:kay|sa))?|to)\s+(?=${theirs}(${NAME}))`, "gi");
  for (const m of text.matchAll(meant)) {
    const who = person(m[1], false);
    if (who) return who;
  }
  return null;
}

/** The first message part that says someone sent the owner money, and who. */
export function sentToMe(text: string, accounts: string): { readonly at: number; readonly who: string } | null {
  const mine = `(?:me\\b|(?:[^.?!]{0,40}?\\b(?:to|in|into|sa)\\s+(?:my\\s+)?${accounts || "wallet"}))`;
  const patterns = [
    new RegExp(String.raw`(?:\bmy\s+|\bour\s+)?\b(${NAME})\s+${BEFORE_VERB}${GAVE_ME}\s+${mine}`, "gi"),
    new RegExp(String.raw`\bi\s+${BEFORE_VERB}(?:received|recieved|recived|receive|got)\b[^.?!]{0,40}?\bfrom\s+(?:my\s+|our\s+)?(${NAME})`, "gi"),
    new RegExp(String.raw`(?:\bmy\s+)?\b(${NAME})\s+(?:received|got)\s+(?:his|her|their)\b[^.?!]{0,40}?\b(?:through|thru|in|into|on|via|using|to|sa)\s+my\s+${accounts || "wallet"}`, "gi"),
    new RegExp(String.raw`(?:\bmy\s+)?\b(${NAME})\s+used\s+my\s+${accounts || "wallet"}`, "gi"),
    new RegExp(String.raw`\b(?:pinadalhan|binigyan|inabutan)\s+(?:niya\s+)?ako\s+ni\s+(${NAME})`, "gi"),
    new RegExp(String.raw`\b(?:nagpadala|nagbigay|nagsend)\s+(?:sa\s+akin\s+)?si\s+(${NAME})`, "gi"),
  ];
  for (const re of patterns) {
    for (const m of text.matchAll(re)) {
      if (/\b(?:will|would|might|did|if|when|once|can|could|should)\s*$/i.test(`${text.slice(0, m.index)} ${/\s(\S+)$/.exec(m[1] ?? "")?.[1] ?? ""}`)) continue;
      const who = person(m[1], true, true);
      if (who) return { at: m.index, who };
    }
  }
  // "My mother asked me to give 500 to my lola, she sent it to my Wallet A": asked by a name, sent by "she".
  const asked = new RegExp(String.raw`\b(${NAME})\s+${BEFORE_VERB}(?:asked|told|wants?|wanted|requested)\s+me\s+to\s+(?:give|send|pass|hand|bring)\b`, "i").exec(text);
  const who = asked ? person(asked[1]) : null;
  return asked && who && new RegExp(String.raw`\b(?:she|he|they|who|and)\s+${BEFORE_VERB}${GAVE_ME}\b`, "i").test(text.slice(asked.index)) ? { at: asked.index, who } : null;
}

/** The account it was given from: after "from" or "used" first, never the one it was sent to. */
export function gaveFrom(text: string, accounts: readonly string[]): string {
  const pattern = accountPattern(accounts);
  if (!pattern) return "";
  const own = text.replace(new RegExp(String.raw`\b(?:to|into|sa)\s+(?:(?:her|his|their|its|kay)\s+|(?:my\s+)?[a-z]+(?:'s|\u2019s)\s+)${pattern}(?![a-z0-9])`, "gi"), " ");
  const after = new RegExp(String.raw`\b(?:from|used?|using|with|via|through|like|galing)\s+(?:(?:my|own|the|money|in|from|sa|like|on|cash)\s+)*(${pattern})(?![a-z0-9])`, "i").exec(own);
  return (after ? accountsIn(after[1]!, accounts)[0] : undefined) ?? accountsIn(own, accounts)[0] ?? "";
}

export function occasionIn(text: string): string {
  if (/\b(?:chr?is\w*mas+|xmas|x-mas|pasko)\b/i.test(text)) return "Christmas gift";
  if (/\b(?:birthday|bday|kaarawan)\b/i.test(text)) return "birthday gift";
  if (/\bgraduation\b/i.test(text)) return "graduation gift";
  return /\b(?:gift|regalo|pamasko)\b/i.test(text) ? "gift" : "";
}

/** The story without "can the system do this" and "how do I", which are asked about it. */
export const storyText = (message: string): string => message.replace(ASKS, ". ").replace(HOW_TO, ". ").replace(/\s+/g, " ").trim();
export const asksIfItCan = (message: string): boolean => message.search(ASKS) >= 0;

/** The day a part of the story names. */
export const dayOf = (part: string, asOf: IsoDate): IsoDate | null =>
  /\b(?:yesterday|kahapon|kagabi|last\s+night)\b/i.test(part)
    ? addDays(asOf, -1)
    : /\b(?:today|kanina|ngayon|just\s+now|this\s+(?:morning|afternoon|evening))\b/i.test(part)
      ? asOf
      : (monthDayIn(part, asOf) ?? dayFromWords(part, asOf));

/** Money to somebody by name, and never the name of one of the owner's accounts taken for a person. */
export const withoutAccounts = (text: string, accounts: readonly string[]): string => {
  const pattern = accountPattern(accounts);
  return pattern ? text.replace(new RegExp(String.raw`\b(?:to|into|in|from|using|with|via|sa)\s+(?:my\s+)?${pattern}(?![a-z0-9])`, "gi"), " ") : text;
};

export function readPassedOn(message: string, accounts: readonly string[], asOf: IsoDate): PassedOn | null {
  const text = storyText(message);
  if (text.length > 700) return null;
  const pattern = accountPattern(accounts);
  const came = sentToMe(text, pattern);
  if (!came) return null;
  const mine = [...text.matchAll(I_DID)].filter((m) => !/\b(?:received|recieved|got|spent)\b/i.test(m[0]));
  const first = mine[0];
  if (!first) return null;
  const inFirst = came.at < first.index;
  const inText = inFirst ? text.slice(came.at, first.index) : text.slice(came.at);
  const outText = inFirst ? text.slice(first.index) : text.slice(first.index, came.at);
  const to = meantFor(withoutAccounts(inText, accounts)) ?? (/\b(?:her|his|their|my\s+\w+(?:'s|\u2019s))\s+money\b/i.test(inText) ? meantFor(outText) : null);
  if (!to || namesPerson(to, came.who)) return null;

  // Said to go elsewhere, or spent on something: another story.
  const reached = meantFor(withoutAccounts(outText, accounts));
  if (reached && !namesPerson(reached, to) && !namesPerson(to, reached)) return null;
  const used = /^(?:i\s+)?(?:\w+\s+)*?(?:use|used|using|paid|pay|withdrew)\b/i.test(first[0]) || /ginamit/i.test(first[0]);
  const { fee: outFee, rest: outRest } = feeIn(outText);
  const { fee: inFee, rest: inRest } = feeIn(inText);
  const received = amountIn(inRest);
  const gave = amountIn(outRest);
  if (used && !reached && !/\b(?:own|instead|her|him|them|it|that)\b/i.test(outText) && gave !== null && gave !== received) return null;

  // "With the fee" and no figure is the one said before; a fee only spoken of was not paid.
  const fee = /\b(?:no|without|walang|zero|free)\s+(?:any\s+)?(?:fee|charge)/i.test(outText) ? 0 : (outFee ?? (/\bfees?\b/i.test(outText) ? (inFee ?? 0) : 0));
  let amount = received ?? gave;
  let given = gave ?? received;
  if (amount === null || given === null) return null;
  let feeTheirs = 0;
  // "I sent 510 with the 10 fee": the fee is in it.
  if (fee > 0 && given === amount + fee) given = amount;
  else if (fee > 0 && amount === given + fee) feeTheirs = fee;
  // "I added 100 of my own", or more given than came: the difference is the owner's own gift.
  const added = figuresIn(new RegExp(String.raw`\b(?:added|dinagdagan(?:\s+ko)?(?:\s+ng)?)\s+(?:an?\s+)?(?:extra\s+|another\s+)?${FIG}`, "i").exec(outText)?.[1] ?? "")[0] ?? 0;
  if (added > 0 && given === added) given = amount;
  const ownGift = added > 0 ? added : Math.max(0, given - amount);
  if (given > amount) given = amount;
  amount = Math.max(amount, given);

  const day = (part: string): IsoDate | null => dayOf(part, asOf);
  const cameOn = day(inFirst ? text.slice(0, first.index) : inText) ?? day(text) ?? asOf;
  const into = accountsIn(inText.replace(/\b(?:cannot|can'?t|could\s*n[o']t|because|since)\b.*$/i, " "), accounts)[0] ?? "";
  const own = /\b(?:own|instead|sariling|sarili)\b/i.test(outText);
  return {
    from: came.who,
    to,
    into,
    out: gaveFrom(outText, accounts) || (own ? "" : into),
    amount,
    given: given + feeTheirs,
    fee: feeTheirs > 0 ? 0 : fee,
    feeTheirs,
    ownGift,
    occasion: occasionIn(text),
    cameOn,
    gaveOn: day(outText) ?? cameOn,
    asked: asksIfItCan(message),
  };
}

/** Someone's money the owner holds, or a card for it still open, and the words on what came in. */
export interface HeldFor {
  readonly key: string;
  readonly name: string;
  readonly amount: Centavos;
  readonly about: string;
  /** The account it came into. */
  readonly into: string;
  readonly cameOn: IsoDate;
}

/**
 * The second half told on its own, once the first is known: "I gave it to my
 * grandmother from Wallet B, 500 + 10 fee", with 500 held for Mother that is
 * for the grandmother, or "it was my mom's money". Null when no money held
 * fits, so a gift of their own stays one.
 */
export function readGivenOn(message: string, accounts: readonly string[], asOf: IsoDate, held: readonly HeldFor[]): { readonly key: string; readonly story: PassedOn } | null {
  const text = storyText(message);
  if (text.length > 300) return null;
  const first = [...text.matchAll(I_DID)][0];
  if (!first) return null;
  const out = text.slice(first.index);
  const to = meantFor(out) ?? meantFor(text) ?? new RegExp(String.raw`\b(?:gave|give|sent|send|handed)\s+(?:my\s+)?(${NAME})\s+(?:her|his|their|the|₱|php|\d)`, "i").exec(out)?.[1];
  const reached = to ? person(to) : null;
  const whose = [...text.matchAll(new RegExp(String.raw`\b(${NAME})['\u2019]s?\s+money\b|\bmoney\s+(?:of|from|ni)\s+(?:my\s+)?(${NAME})`, "gi"))].map((m) => person(m[1] ?? m[2])).filter((w): w is string => w !== null);
  const said = held.filter((h) => whose.some((w) => namesPerson(w, h.name)));
  // Whose money it was is said and none of it is on record: the giving alone, on their line.
  const gave = amountIn(feeIn(out).rest);
  if (said.length === 0 && whose[0] && reached && gave !== null && !namesPerson(reached, whose[0]) && !/^(?:my|his|her|their|own)$/i.test(whose[0])) {
    const on = dayOf(text, asOf) ?? asOf;
    return { key: "", story: { from: whose[0], to: reached, into: "", out: gaveFrom(out, accounts), amount: gave, given: gave, fee: feeIn(out).fee ?? 0, feeTheirs: 0, ownGift: 0, occasion: occasionIn(text), cameOn: on, gaveOn: on, asked: asksIfItCan(message) } };
  }
  const about = said.length > 0 || !reached ? said : held.filter((h) => namesPerson(h.about, reached) && !namesPerson(reached, h.name));
  // "I gave it to my lola" with one person's money held and nothing noted on whom it is for.
  const fits = about.length > 0 || held.length > 1 || !/\b(?:it|that)\b/i.test(out) ? about : held.filter((h) => !/\bfor\s+\p{Lu}/u.test(h.about));
  const one = fits.length === 1 ? fits[0] : undefined;
  if (!one || !reached || namesPerson(reached, one.name)) return null;
  const { fee: feeSaid, rest } = feeIn(out);
  const amount = amountIn(rest);
  // Another figure than what is held is another gift, unless they said whose money it was.
  if (amount !== null && amount > one.amount) return null;
  if (amount !== null && amount !== one.amount && said.length === 0 && !/\b(?:it|part|half|some)\b/i.test(out)) return null;
  const given = amount ?? one.amount;
  const gaveOn = /\b(?:yesterday|kahapon|kagabi|last\s+night)\b/i.test(text) ? addDays(asOf, -1) : (monthDayIn(text, asOf) ?? dayFromWords(text, asOf) ?? asOf);
  const own = /\b(?:own|instead|sarili(?:ng)?)\b/i.test(out);
  return {
    key: one.key,
    story: {
      from: one.name,
      to: reached,
      into: one.into,
      out: gaveFrom(out, accounts) || (own ? "" : one.into),
      amount: one.amount,
      given,
      fee: feeSaid ?? 0,
      feeTheirs: 0,
      ownGift: 0,
      occasion: occasionIn(`${text} ${one.about}`),
      cameOn: one.cameOn,
      gaveOn: gaveOn < one.cameOn ? one.cameOn : gaveOn,
      asked: message.search(ASKS) >= 0,
    },
  };
}
