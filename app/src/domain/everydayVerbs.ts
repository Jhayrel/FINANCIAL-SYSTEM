/**
 * What a verb means once the thing after it is known.
 *
 * ── Why this exists ───────────────────────────────────────────────────────
 *
 * "Took a grab 180 cash" was read as money moved from one account to another,
 * and the chat asked which account it went into. "Got groceries 800" was read
 * as ₱800.00 of income (23 December 2026 sweep, both with the AI on and off:
 * the words of a typed sentence overrule the model). The reader looked at the
 * verb alone, and an everyday verb does not say which way money went:
 *
 *   took 500 from gcash        money moved
 *   took a jeep 15             a fare
 *   took my mom to lunch 400   a treat
 *   netflix took 149           a subscription paid
 *
 *   got 500 from mom           money in
 *   got groceries 800          a purchase
 *   got my bike fixed 200      a repair
 *   got 50 off                 nothing at all
 *
 * So the thing is read first. A sentence whose meaning is plain from what
 * follows the verb is put in the words the reader already knows ("paid for a
 * grab 180 cash"), and everything after that point is unchanged: the same
 * lists, the same history, the same checks. A sentence this file is not sure
 * of is returned exactly as it was written.
 *
 * ── What it never does ────────────────────────────────────────────────────
 *
 * Invent a figure, a kind or an account. It only ever rewrites the verb, or
 * the order two people are said in, and the card still shows the owner's own
 * words underneath.
 */
import { itemHintIn, RIDES, weakHintIn } from "./filipino";
import { accountPattern, saidAsTransfer } from "./betweenAccounts";
import { asHappened } from "./saidNow";

const FIGURE = String.raw`(?:₱|php\s*)?\d[\d,]*(?:\.\d+)?k?`;

/** A figure in the sentence that could be money: two digits or more, or one marked as pesos. */
const PRICED = /(?:₱|\bphp\s*)\s*\d|\d[\d,]*(?:\.\d+)?\s*(?:pesos?|php)\b|\d{2,}|\d\.\d|\b\d+k\b/i;

/** Money itself, or money coming in: with one of these the thing got is not a thing bought. */
const MONEY_WORDS =
  /\b(?:allowance|salary|sahod|sweldo|pay(?:check|slip|out)?|refund(?:ed)?|cash\s?back|rebate|bonus|commission|change|sukli|interest|money|pera|cash\s+gift|prize|payout|paid|loan|tip\s+from|income|revenue|credit)\b/i;

/** A person, as people are named in a sentence about money. */
const PERSON =
  String.raw`(?:friend|friends|bestfriend|bff|tropa|jowa|gf|bf|kaibigan|barkada|mother|mom|mommy|mama|nanay|father|dad|daddy|papa|tatay|sister|sis|brother|bro|kuya|ate|cousin|pinsan|tita|tito|aunt|auntie|uncle|lola|lolo|grandma|grandpa|classmates?|schoolmate|officemate|roommate|neighbou?r|girlfriend|boyfriend|wife|husband|partner|son|daughter|kids?|family|parents|team|crush|date|boss|niece|nephew|pamangkin|anak|inaanak|ninong|ninang)`;

/** Words that open a clause without being who did it: "yesterday transferred 300", "then paid". */
export const NOT_A_NAME = new Set(
  (
    "i we you me my our us ako ko kami kita tayo then and also just already today yesterday tonight earlier later now last this that it " +
    "kanina kahapon kagabi ngayon so ok okay oh hey hi hello please pls yes no not never still again total amount fee cash money pera " +
    "the a an of to from for in on at by with online bank payment entry record add log new another more some all both each every " +
    "monday tuesday wednesday thursday friday saturday sunday morning afternoon evening night noon salary allowance bonus refund income " +
    "was were is are been had has have did do does will would can could should may might must someone somebody nobody everyone " +
    "january february march april june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec " +
    "accidentally mistakenly finally recently manually automatically auto directly successfully"
  ).split(" "),
);

/** Kinds of person who pay the owner for something, so what they "paid" came in. */
const PAYER = String.raw`(?:client|customer|buyer|boss|employer|company|tenant|student|office|suki)`;

/** The front of a sentence, before its own verb: who did it, and when or how soon. */
const LEAD = String.raw`^(\s*(?:(?:i|we)\s+)?(?:(?:just|also|then|already|finally|so|and|ok|okay|today|yesterday|earlier|kanina|kahapon|kagabi|last\s+night|this\s+(?:morning|afternoon|evening))[,\s]+)*(?:(?:i|we)\s+)?(?:(?:just|also|then|already|finally)\s+)?)`;

const flat = (v: string): string => ` ${v.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;

/** The things a verb can take, up to the figure, an account, or the words that say where, when or how. */
const thingAfter = (rest: string): string =>
  (rest.split(/\s*(?:₱|\bphp\b|\d)|\s+(?:from|using|via|thru|through|with|at|in|on|for|to|sa|na|today|yesterday|last|this|kanina|kahapon|cash|and|then|tapos|because|while)\b|[,.;:!]/i)[0] ?? "").trim();

/**
 * The sentence with its everyday verb said as what happened, or as it was.
 *
 * `accounts` are the owner's wallets and savings, so "topped up my gcash" is
 * known to be an account and "topped up my beep card" is known not to be.
 * `isTheirs` says whether some words name one of the owner's own kinds, bills
 * or subscriptions; the everyday words for things are known without it.
 */
export function everydayVerbs(text: string, accounts: readonly string[] = [], isTheirs: (words: string) => boolean = () => false): string {
  // "Ana give me 200": what she did, said as if it were now.
  text = asHappened(text);
  const t = text.trim();
  if (!t || t.length > 400) return text;
  const priced = PRICED.test(t);
  // Nothing here is about a sentence with no money in it: "took a jeep today" is a story until a figure is said.
  if (!priced) return text;

  const account = accountPattern(accounts);
  const hintOf = (words: string): string => itemHintIn(words) || weakHintIn(words);
  const isThing = (words: string): boolean => words.trim() !== "" && (hintOf(words) !== "" || isTheirs(words));

  let out = t;
  const swap = (pattern: RegExp, to: string | ((...m: string[]) => string)): boolean => {
    const next = typeof to === "string" ? out.replace(pattern, to) : out.replace(pattern, to as (substring: string, ...args: string[]) => string);
    if (next === out) return false;
    out = next;
    return true;
  };

  // "500 cash to wallet b": between two of their accounts, with nothing else said, is a transfer.
  const between = saidAsTransfer(t, accounts);
  if (between) return between;

  /*
   * "Returned the shoes and got 800 back in cash" was PHP 800.00 of new
   * spending: a thing taken back to the shop is money in (30 December 2026
   * sweep).
   */
  if (swap(new RegExp(String.raw`^\s*(?:i\s+)?(?:just\s+)?returned\s+((?:the|my|an?|some)\s+[a-z][a-z' -]{1,40}?)\s*(?:,|and|then|so)?\s+(?:i\s+)?(?:got|received|was\s+given|they\s+gave(?:\s+me)?)\s+(?:back\s+)?(?:my\s+)?(${FIGURE})(?:\s*(?:pesos?|php))?(?:\s+back)?`, "i"), "received refund $2 for $1")) return out;

  /* ── Rides ─────────────────────────────────────────────────────────────
   * Took, got, hailed, rode, booked, caught: a jeep, a grab, the bus. There
   * is no way to take a jeep that is not riding it. */
  if (
    swap(
      new RegExp(String.raw`\b(?:took|take|taking|got|get|getting|hailed|hail|rode|ride|riding|booked|book|caught|catch|had|hopped\s+on|sumakay(?:\s+(?:ako|kami))?(?:\s+(?:ng|sa))?|nag[- ]?book(?:\s+(?:ako|kami))?(?:\s+ng)?)\s+((?:an?\s+|the\s+|my\s+|our\s+|some\s+|another\s+|ng\s+|(?:two|three|four|\d)\s+)?(?:[a-z]+\s+)?(?:${RIDES}))\b`, "i"),
      "paid for $1",
    )
  )
    return out;

  /* ── Somebody taken out ────────────────────────────────────────────────
   * "Took my mom to lunch 400" is a treat. "Took my mom's 400" is not this. */
  {
    const m = new RegExp(String.raw`\b(?:[Tt]ook|[Tt]ake|[Bb]rought)\s+((?:my|our|the|his|her)\s+(?:[a-z]+\s+)?${PERSON}|[A-Z][a-z]+|them|him|her)\s+(?=(?:out\b|to\s+|for\s+|sa\s+))`).exec(out);
    // "To lunch" and "to the dentist" say what was paid for; "out" says only that they treated somebody.
    if (m) return out.replace(m[0], hintOf(out.slice(m.index + m[0].length)) !== "" ? `paid for taking ${m[1]} ` : `treated ${m[1]} `);
  }

  /* ── Laundry, however it is said ───────────────────────────────────────*/
  if (
    swap(
      /\b(?:got|get|had|have)\s+(?:my|our|the)\s+(?:[a-z]+\s+){0,2}?(?:clothes|uniforms?|shirts?|bed\s?sheets?|blankets?|laundry)\s+(?:washed|cleaned|laundered|done|dry\s?cleaned)\b|\b(?:sent|dropped\s+off|brought|picked\s+up|did|washed)\s+(?:in\s+)?(?:my\s+|our\s+|the\s+)?(?:laundry|labada)\b/i,
      "paid for laundry",
    )
  )
    return out;

  /* ── A thing of theirs seen to ─────────────────────────────────────────
   * "Got my bike fixed", "had my clothes washed", "have my hair cut". */
  if (
    swap(
      /\b(?:got|get|had|have|having|getting)\s+((?:my|our|the|his|her)\s+(?:[a-z]+\s+){1,3}?(?:fixed|repaired|washed|cleaned|cut|trimmed|colou?red|checked|serviced|replaced|printed|laundered|dry\s?cleaned|tuned(?:\s+up)?|patched|altered|framed|delivered|installed|refilled|done))\b/i,
      "paid for $1",
    )
  )
    return out;

  /* ── Money lost, stolen or not money at all ────────────────────────────*/
  if (swap(/\b(?:i\s+)?(?:got|was|were|been)\s+(?:robbed|scammed|pickpocketed|mugged|snatched|short\s?changed)(?:\s+of)?\b/i, "lost")) return out;
  if (swap(/\b(?:someone|somebody|a\s+thief|they)\s+(?:stole|took|snatched)\s+(?:my\s+)?/i, "lost ")) return out;
  if (swap(/\b(?:nanakaw|ninakaw|nadukot|nahulog(?:an)?|nahulugan)\b(?:\s+(?:ko|ako|ang|ng|yung|sa\s+akin))*/i, "lost")) return out;
  // "Got charged 149 by netflix", "was billed 1500": money out, by the word "got" it was income.
  if (swap(/\b(?:i\s+)?(?:got|was|were|been|am)\s+(?:just\s+|auto[- ]?)?(?:charged|billed|debited|deducted|fined|taxed|invoiced)\b/i, "paid")) return out;
  // A discount is not money in: "got 50 off", "got a 20% discount".
  if (/\bgot\s+(?:an?\s+)?(?:₱|php\s*)?\d[\d,.]*\s*(?:%|percent|pesos?)?\s*(?:off|discount|cheaper|less)\b/i.test(out)) return out.replace(/\bgot\b/i, "had");

  /* ── A bill or an app that took it ─────────────────────────────────────
   * "Netflix took 149 from my gcash", "the bank took 10". Whose name is
   * first did the taking, and a taking by a bill is that bill paid. */
  {
    const m = new RegExp(String.raw`^\s*(?:(?:the|my|our)\s+)?([a-z][a-z0-9 &'-]{1,30}?)\s+(?:just\s+|already\s+|auto(?:matically)?\s+)?(?:took|takes|deducted|deducts|charged|charges|billed|debited|got)\s+(?:me\s+)?(${FIGURE})\b`, "i").exec(out);
    const who = m?.[1]?.trim() ?? "";
    const machine = /^(?:bank|atm|machine|7[\s-]?11|cashier|app)$/i.test(who);
    if (m && who && (machine || (!NOT_A_NAME.has(who.toLowerCase()) && !NOT_A_NAME.has(who.toLowerCase().split(" ")[0]!)))) {
      const wallet = account !== "" && new RegExp(`^${account}$`, "i").test(flat(who).trim());
      // A person named the same way ("ana took 200") is somebody taking money, and is left as it was.
      // A shop, an app or a ride takes a payment too: "shopee took 350", "the grab took 180".
      if (wallet || machine || isTheirs(who) || hintOf(who) !== "") {
        out = out.replace(m[0], wallet || machine ? `paid ${m[2]} for bank service` : `paid ${isTheirs(who) ? "" : "for "}${who} ${m[2]}`);
        // The account that charged it is the account it came out of.
        if (wallet && !new RegExp(String.raw`\b(?:from|using|via)\s+(?:my\s+)?${account}\b`, "i").test(out)) out = `${out.trim()} from ${who}`;
        return out;
      }
    }
  }

  // "Atm fee 18 maya", "bank charge 10 maya": a fee on its own is money out, not the fee of a transfer nobody named.
  if (swap(new RegExp(String.raw`^\s*(?:(?:the|an?)\s+)?(?:bank|atm|withdrawal|service|maintenance|sms|dormancy)\s+(?:fees?|charges?)\s+(?:of\s+|was\s+|is\s+)?(?=${FIGURE})`, "i"), "paid for bank service ")) return out;

  // "Binigyan ko si ana 100": I gave Ana. "Binigyan ako ni ana" is hers to me, and is read as it is.
  if (swap(/\bbinigyan\s+ko\s+(?:si|sina|ang|yung|'yung)?\s*(?!ng\b)([a-z][a-z'-]{1,20})/i, "gave my friend $1")) return out;

  /* ── Somebody else did the sending ─────────────────────────────────────
   * "Mom sent 500 to my gcash" asked which account of the owner's it came
   * out of. The first word is who sent it, so it came in. */
  if (account !== "") {
    const verb = String.raw`(?:sent|sends|transferred|transfered|transfers|deposited|deposits|gave|gives|gcashed|handed|paid|wired|dropped|put|moved|nagpadala|nagdeposit|naglagay|nagbigay)`;
    const who = String.raw`((?:my|our|the|his|her|si|sina)\s+(?:[a-z]+\s+)?${PERSON}|${PERSON}|[a-z][a-z'-]{1,20})`;
    const m = new RegExp(String.raw`^\s*${who}\s+(?:just\s+|already\s+|also\s+)?${verb}\s+(?:in\s+)?(${FIGURE})\s*(?:pesos?\s+|php\s+)?(?:to|into|in|on|sa)\s+(?:my\s+|our\s+)?(${account})\b`, "i").exec(out);
    const first = (m?.[1] ?? "").toLowerCase();
    const theirName = first !== "" && !NOT_A_NAME.has(first) && !new RegExp(`^${account}$`, "i").test(first);
    // "from maya" in the same breath is the owner's own money moving, whoever is named first.
    const ownSource = new RegExp(String.raw`\bfrom\s+(?:my\s+)?${account}\b`, "i").test(out);
    if (m && theirName && !ownSource) return out.replace(m[0], `${m[1]} sent me ${m[2]} to my ${m[3]}`);
  }
  // "Tita gave 500 cash", "mama handed me 500", "ana gcashed me 300".
  if (swap(new RegExp(String.raw`\b(?:handed|gcashed|slipped|gifted|tipped|awarded|wired|deposited|transferred|transfered|lent\s+me\s+as\s+a\s+gift)\s+me\b`, "i"), "gave me")) return out;
  if (swap(new RegExp(String.raw`^(\s*(?:(?:my|our)\s+)?(?:[a-z]+\s+)?${PERSON})\s+(?:gave|gives|sent)\s+(?=${FIGURE}(?!.*\b(?:to|kay)\b))`, "i"), "$1 gave me ")) return out;
  if (swap(new RegExp(String.raw`^(\s*(?:(?:my|our|the|a)\s+)?${PAYER})\s+(?:paid|pays|settled)\s+(?=${FIGURE})`, "i"), "$1 paid me ")) return out;
  // Somebody who bought a thing of the owner's paid them for it. "Someone bought my lunch" is a treat, not a sale.
  if (!/\b(?:lunch|dinner|breakfast|meal|food|coffee|drinks?|ticket|fare|merienda)\b/i.test(out) && swap(new RegExp(String.raw`^\s*(?:(?:my|our|the|a)\s+)?(?:customer|buyer|someone|somebody)\s+(?:bought|purchased)\s+my\b`, "i"), "sold my")) return out;
  // "Won't" is not winning, and neither is a price in won.
  if (swap(/(?<!\d\s?)\b(?:won|nanalo(?:\s+(?:ako|kami))?(?:\s+ng)?|napanalunan(?:\s+ko)?(?:\s+ang)?)\b(?!\s*['\u2019]t)/i, "received")) return out;

  /* ── Money given back to somebody ──────────────────────────────────────
   * "Refunded ana 200" was income, by the word "refunded". It went to Ana. */
  if (swap(new RegExp(String.raw`^(\s*(?:i\s+|we\s+)?(?:just\s+|already\s+)?)refunded\s+(?!me\b|my\b|by\b|to\b|from\b|in\b|on\b|the\b|an?\b|cash\b|${account || "#"}\b)([a-z][a-z' -]{1,30}?)\s+(?=${FIGURE})`, "i"), "$1sent my friend $2 ")) return out;

  /* ── One account filled from another ───────────────────────────────────*/
  if (account !== "") {
    // "Topped up my gcash 500 cash", "loaded my maya with 300 from gcash". The thing filled is an account, so money moved into it.
    const poured = new RegExp(String.raw`\b(?:topped\s+up|top\s+up|reloaded|loaded|funded)\s+(${FIGURE})(?:\s*pesos?)?\s+(?:to|into|sa)\s+(?:my\s+|the\s+|our\s+|aking\s+)?(${account})\b`, "i").exec(out);
    if (poured) return withSource(out.replace(poured[0], `transferred ${poured[1]} to ${poured[2]}`), account, poured[2]!);
    const fill = new RegExp(String.raw`\b(?:topped\s+up|top\s+up|reloaded|loaded|re-?load|load|funded|filled(?:\s+up)?|refilled|replenished|added\s+to)\s+(?:my\s+|the\s+|our\s+)?(${account})(?:\s+(?:account|wallet|balance))?\s*(?:with|by|for|of)?\s*(${FIGURE})(?:\s*pesos?)?`, "i").exec(out);
    if (fill) return withSource(out.replace(fill[0], `transferred ${fill[2]} to ${fill[1]}`), account, fill[1]!);
    // "Cash in 500 gcash", "cashed in 500 to maya from cash", "nag cash in ako 500 sa gcash".
    const cashIn = new RegExp(String.raw`\b(?:i\s+)?(?:nag[- ]?)?cash(?:ed)?[- ]?in(?:\s+(?:ako|kami|ko))?\s+(?:the\s+|that\s+|my\s+|those\s+)?(${FIGURE})(?:\s*pesos?)?\s*(?:to|into|in|on|sa|via)?\s*(?:my\s+|the\s+|aking\s+)?(${account})\b`, "i").exec(out);
    if (cashIn) return withSource(out.replace(cashIn[0], `transferred ${cashIn[1]} to ${cashIn[2]}`), account, cashIn[2]!);
    const cashInto = new RegExp(String.raw`\b(?:i\s+)?(?:nag[- ]?)?cash(?:ed)?[- ]?in(?:\s+(?:ako|kami|ko))?\s*(?:to|into|in|on|sa)?\s*(?:my\s+|the\s+)?(${account})\s+(?:of\s+|worth\s+)?(${FIGURE})`, "i").exec(out);
    if (cashInto) return withSource(out.replace(cashInto[0], `transferred ${cashInto[2]} to ${cashInto[1]}`), account, cashInto[1]!);
    // "Saved 500 to savings bank from maya", "set aside 500 into savings from gcash": put into an account of theirs, by name.
    // "Set aside 500 in gcash for shoes" stays where it is: that is an allocation, and nothing moves.
    const kept = new RegExp(String.raw`\b(?:i\s+)?(?:(?:set\s+aside|put\s+aside|itinabi(?:\s+ko)?(?:\s+ang)?)(?=\s.*\b(?:to|into|sa)\s)|saved|kept|stashed|parked|nag[- ]?ipon(?:\s+ako)?(?:\s+ng)?)\s+(${FIGURE})\s*(?:pesos?\s+)?((?:from|out\s+of|galing)\s+(?:my\s+)?${account}\s+)?(?:to|into|in|sa)\s+(?:my\s+|the\s+|aking\s+)?(${account}|savings?\b|ipon\b)`, "i").exec(out);
    if (kept) return out.replace(kept[0], `transferred ${kept[1]} ${kept[2] ?? ""}to ${kept[3]}`);
    // "Changed 500 gcash for cash", "converted 500 gcash to cash".
    const change = new RegExp(String.raw`\b(?:changed|converted|palit(?:an)?|pinalitan)\s+(?:my\s+)?(${FIGURE})\s*(?:pesos?\s+)?(?:of\s+|in\s+)?(${account})\s+(?:for|to|into|sa|ng)\s+(${account})\b`, "i").exec(out);
    if (change) return out.replace(change[0], `transferred ${change[1]} from ${change[2]} to ${change[3]}`);
  }

  // "Got ana a gift 500", "got my mom flowers 300": bought for somebody, where "got a gift 500" was given to them.
  {
    const m = new RegExp(String.raw`\bgot\s+((?:my|our|his|her|their)\s+(?:[a-z]+\s+)?${PERSON}|him|her|them|[a-z][a-z'-]{1,20})\s+((?:an?|some|his|her|their|new)\s+[a-z]|[a-z])`, "i").exec(out);
    const who = (m?.[1] ?? "").toLowerCase();
    const what = m ? thingAfter(out.slice(m.index + m[0].length - 1)) : "";
    const named = m !== null && (/\s|^(?:him|her|them)$/.test(who) || (!NOT_A_NAME.has(who) && /^(?:an?|some)\b/i.test(m[2]!)));
    if (m && named && hintOf(who) === "" && hintOf(what) !== "" && !MONEY_WORDS.test(what)) return out.replace(/\bgot\b/i, "bought");
  }

  /* ── Things got, taken or had ──────────────────────────────────────────
   * "Got groceries 800", "took lunch 120", "got shoes 2000". Only when the
   * words between the verb and the figure name a thing, and never when they
   * name money: "got food allowance 500", "got a gift 500". */
  {
    const m = /\b(?:i\s+)?(got|get|took|had|grabbed|picked\s+up|scored|copped|kumuha(?:\s+(?:ako|kami))?(?:\s+ng)?)\s+(?:me\s+|myself\s+|us\s+|ourselves\s+)?((?:some|an?|the|my|our|more|two|2|new)\s+)*/i.exec(out);
    if (m) {
      const rest = out.slice(m.index + m[0].length);
      const thing = thingAfter(rest);
      const hint = thing ? hintOf(thing) : "";
      // A gift is something got, unless it is said to be for somebody else.
      const gift = hint === "treat" && !/\b(?:for|para\s+(?:kay|sa))\s+(?!me\b|myself\b)[a-z]/i.test(rest);
      if (thing && isThing(thing) && !gift && !MONEY_WORDS.test(thing) && !/\b(?:paid|money|pera)\b/i.test(rest))
        return out.replace(m[0], m[0].replace(/\b(?:i\s+)?(?:got|get|took|had|grabbed|picked\s+up|scored|copped|kumuha(?:\s+(?:ako|kami))?(?:\s+ng)?)\b/i, "bought"));
    }
  }

  // "I have lunch 60 cash": a meal had, where "I have 60 cash" is a balance.
  if (swap(/^(\s*(?:i\s+)?)have\s+(?=(?:(?:my|a|the|some)\s+)?(?:lunch|dinner|breakfast|brunch|merienda|snacks?|coffee|milk\s?tea|supper|food)\s+(?:₱|php\s*)?\d)/i, "$1bought ")) return out;

  /* ── Paying, said another way ──────────────────────────────────────────
   * Each needs its figure (tested at the top) and none of them can be money
   * in. "Fixed", "played" and "rented" are money out once a price is said,
   * and only as the sentence's own verb: "moved 2000 to reserved fund" names
   * an account, and reserves nothing. */
  const own = (verbs: string, to: string): boolean => {
    const m = new RegExp(String.raw`${LEAD}(?:${verbs})`, "i").exec(out);
    if (!m) return false;
    out = `${m[1] ?? ""}${to.replace("$V", m[2] ?? "")}${out.slice(m[0].length)}`;
    return true;
  };
  if (own(String.raw`(gassed\s+up|fuel(?:l)?ed\s+up|filled\s+up\s+(?:the|my)\s+(?:tank|car|motor(?:cycle|bike)?|bike|van|scooter)|filled\s+(?:the|my)\s+tank|filled\s+up|nag[- ]?pa[- ]?gas(?:\s+(?:ako|kami))?|nag[- ]?pa[- ]?karga(?:\s+(?:ako|kami))?(?:\s+ng\s+gas(?:olina)?)?)\b`, "paid gas")) return out;
  if (own(String.raw`(went\s+(?:grocery\s+shopping|to\s+the\s+(?:market|grocery(?:\s+store)?|supermarket|palengke))|did\s+(?:some\s+|the\s+|my\s+)?groceries|namalengke|nag[- ]?groser(?:y|i)|nag[- ]?grocery)\b(?:\s+(?:ako|kami))?`, "bought groceries")) return out;
  if (own(String.raw`(went\s+shopping|shopped|did\s+(?:some\s+|the\s+)?shopping|namili)\b(?:\s+(?:ako|kami))?`, "bought shopping")) return out;
  if (own(String.raw`(tipped|tip(?=\s+(?:₱|php\s*)?\d))\b`, "paid tip")) return out;
  if (own(String.raw`(splurged|blew|wasted|shelled\s+out|forked\s+out|coughed\s+up|burned|swiped)\b`, "spent")) return out;
  if (own(String.raw`(chipped\s+in|pitched\s+in|contributed|nag[- ]?ambag(?:\s+(?:ako|kami))?(?:\s+ng)?|ambag|put\s+in\s+my\s+share)\b`, "paid contribution")) return out;
  if (own(String.raw`(dropped|offered|nag[- ]?offering(?:\s+(?:ako|kami))?|nag[- ]?alay(?:\s+(?:ako|kami))?(?:\s+ng)?)\b(?=\s+${FIGURE}.*\b(?:church|simbahan|mass|offering|donation|collection|basket|box|misa)\b)`, "donated")) return out;
  if (own(String.raw`(offering|donation|tithes?|limos|abuloy)(?=\s+${FIGURE})`, "donated")) return out;
  if (own(String.raw`(repaired|fixed|rented|hired|printed|photocopied|xeroxed|laminated|enrolled|registered|mailed|shipped|framed|watched|played|joined|booked|reserved|subscribed\s+to)\s+(?!me\b|it\b|that\b|this\b|the\s+(?:entry|entries|record|budget|amount|date|error|mistake|problem|category)\b|#)`, "paid for $V ")) return out;

  /* ── Filipino, where the verb is the thing ─────────────────────────────
   * "Nagpagupit", "nagkape", "nagjeep", "nagpa-print": nag-, nagpa- or
   * magpa- on the front of the thing itself. The owner's first message to
   * this app was one of these. */
  {
    const m = /\bnag[- ]?(?:pa[- ]?)?([a-z]{3,}(?:\s?(?:up|out))?)\b/i.exec(out);
    const stem = m?.[1] ?? "";
    const verbAlready = /^(?:bayad|padala|bigay|lipat|withdraw|withdrew|load|deposit|transfer|send|utang|donate|laga(?:y|ay)|palit|benta|tabi|ipon|hulog)$/i;
    if (m && stem && !verbAlready.test(stem) && isThing(stem)) return out.replace(m[0], `nagbayad ng ${stem}`);
  }
  return out;
}

/** The other account named, said as where it came from: "to gcash cash" is into GCash out of Cash. */
function withSource(text: string, account: string, into: string): string {
  if (/\b(?:from|using|via|galing)\b/i.test(text)) return text;
  const at = text.toLowerCase().indexOf(` to ${into.toLowerCase()}`);
  if (at < 0) return text;
  const cut = at + 4 + into.length;
  const tail = text.slice(cut);
  const other = new RegExp(String.raw`\b(${account})\b`, "i").exec(tail);
  if (!other || flat(other[1]!) === flat(into)) return text;
  return `${text.slice(0, cut)}${tail.slice(0, other.index)}from ${tail.slice(other.index)}`;
}

/**
 * "Paid back dan 200", "paid dan back 200", "paid 200 back to dan": money
 * handed to a person, by a name nothing here knows. It was asked "what was it
 * for?" as if Dan were a shop. Only for a name that is not one of their
 * debts: with one that is, the sentence is a payment on it and is read there.
 */
export function paidBackSomeone(text: string): { readonly text: string; readonly who: string } | null {
  const NAME = String.raw`(?:my\s+)?([a-z][a-z'-]{1,20})`;
  const shapes = [
    new RegExp(String.raw`\b(?:paid|payed|pay)\s+back\s+${NAME}(?=\s)`, "i"),
    new RegExp(String.raw`\b(?:paid|payed|pay)\s+${NAME}\s+back\b`, "i"),
    new RegExp(String.raw`\b(?:paid|payed|returned|gave)\s+(?:back\s+)?(?:₱|php\s*)?\d[\d,.]*k?\s*(?:pesos?\s+)?back\s+to\s+${NAME}\b`, "i"),
  ];
  for (const shape of shapes) {
    const m = shape.exec(text);
    const who = m?.[1] ?? "";
    if (!m || !who || NOT_A_NAME.has(who.toLowerCase()) || /^(?:him|her|them|half|what|part|some)$/i.test(who) || itemHintIn(who) || weakHintIn(who) || !/\d/.test(text)) continue;
    const figure = /\d[\d,.]*k?/.exec(m[0])?.[0] ?? "";
    return { text: text.replace(m[0], `sent my friend ${who}${figure ? ` ${figure}` : ""}`), who: `${who.charAt(0).toUpperCase()}${who.slice(1)}` };
  }
  return null;
}
