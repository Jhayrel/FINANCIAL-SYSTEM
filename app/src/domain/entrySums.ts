/**
 * A figure the sentence works out, worked out before the entry is read.
 *
 * ── Why ───────────────────────────────────────────────────────────────────
 *
 * The reader takes the first figure as the amount, which is right for "food
 * 150" and wrong for every sentence that does a sum in words (22 December
 * 2026 sweep): "3 x 45 rice meals" was booked as 45, "2 coffees at 85 each
 * plus 10 tip" was not read at all, "paid 500 for food and got 120 change"
 * was 500 of food and 120 of income, and "split a 900 dinner, my share is
 * 300" was two spends, 1,200 between them.
 *
 * The sentence is rewritten with the one figure it comes to, and the working
 * is kept for the card, so the owner sees the sum and not just its answer.
 * Integer centavos throughout. A sentence that does not fit exactly is left
 * alone: a wrong sum looks as ordinary as a right one.
 */
import { figuresAt as figures, splitRun } from "./entryRuns";
import { formatMoney } from "./money";
import { readMoney } from "./proposal";

export interface SaidSum {
  readonly text: string;
  /** The working, for the card. */
  readonly notes: readonly string[];
}

const FIG = String.raw`(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)(?![\d%,.]*\d)(?:\s*pesos?)?`;
const COUNT = String.raw`(\d{1,3}|two|three|four|five|six|seven|eight|nine|ten|dalawang|tatlong|apat na|limang)`;
const COUNTS: Readonly<Record<string, number>> = {
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, dalawang: 2, tatlong: 3, "apat na": 4, limang: 5,
};
const PART = String.raw`(tip|shipping|delivery|service charge)`;

const EACH = new RegExp(String.raw`\b${COUNT}(?:\s?(?:pcs?|pieces?|packs?|box(?:es)?|cups?|bottles?|cans?|sets?|pairs?|kilos?|kgs?)\b\.?(?:\s+of\b)?)?\s+((?:[a-z][a-z'-]*\s+){0,4})(?:at|for|@|worth)?\s*${FIG}\s*(?:each|apiece|per\s+(?:piece|pc|order|cup|kilo|pack|box|bottle|head|person|one)|(?:ang\s+|ka)?isa)\b`, "i");
const TIMES = new RegExp(String.raw`(?<![\d.,/])${FIG}\s*[x×*]\s*${FIG}`, "i");
const PLUS = new RegExp(String.raw`\s*(?:,\s*)?(?:plus|\+|and|with|&)\s+(?:an?\s+)?${FIG}\s+(?:for\s+(?:the\s+)?)?${PART}\b(?!\s*fee)`, "i");
/** "shoes 500 shipping 50": the part named first, its figure after. */
const PART_AFTER = new RegExp(String.raw`\s*(?:,\s*)?(?:(?:plus|\+|and|with|&)\s+)?(?:the\s+)?\b${PART}\s+(?:of\s+|was\s+)?${FIG}(?!\s*(?:for|to|from)\b)`, "i");
const PERCENT = /[\s,]*(?:\(?(?:with|less|minus|at|after|and)\s+)?(?:an?\s+)?(\d{1,2})\s*%\s*(?:off|discount(?:ed)?|less)\)?|[\s,]*\(?(?:less|minus|bawas)\s+(?:an?\s+|ng\s+)?(\d{1,2})\s*%\)?/i;
const LESS = new RegExp(String.raw`[\s,]*(?:(?:less|minus)\s+(?:an?\s+)?${FIG}(?!\s*%)(?:\s*(?:off|discount|voucher|coupon))?|(?:with|using)\s+(?:an?\s+)?${FIG}\s*(?:off|discount|voucher|coupon))\b`, "i");
const CHANGE = new RegExp(String.raw`[\s,]*(?:(?:and|with|then|but|tapos)\s+)?(?:i\s+)?(?:(?:got|received|had|gave\s+me|they\s+gave\s+me)\s+)?(?:back\s+)?(?:${FIG}\s*(?:back\s+)?(?:(?:in|as|of|na)\s+)?(?:change|sukli)|(?:the\s+)?(?:change|sukli)\s*(?:of|was|is|ay|ko)?\s*${FIG})(?:\s+back)?\b`, "i");
const SHARE = new RegExp(String.raw`[\s,;]*(?:(?:and|but|so)\s+)?(?:my|akin(?:g)?)\s+(?:own\s+)?(?:share|part|half|portion|hati)\s*(?:of\s+it\s+)?(?:is|was|came\s+to|ay|=|:)?\s*(?:only\s+)?${FIG}`, "i");
/** "split dinner 600 with 3 friends", "split the 900 bill 3 ways", "split lunch 300 with ana". */
const SPLIT_WITH = new RegExp(String.raw`\b(?:split|hati(?:an)?|naghati(?:an)?)\b[^.!?]*?\b(?:(?:with|between|among|by|kasama)\s+(?:my\s+)?${COUNT}\s*(friends?|people|persons?|others?|classmates?|officemates?|cousins?|kami|of\s+us)?|${COUNT.replace("(\\d{1,3}", "(?:\\d{1,3}")}\s+ways?|with\s+(?!my\s+share)(?:my\s+)?[a-z]+)\b`, "i");
/** "I paid 100 for food but Ana paid half of it": theirs is not the owner's spending. */
const HALF_THEIRS = /[\s,;]*(?:(?:but|and|then|tapos)\s+)?\b(?!i\b|we\b|you\b|they\b|it\b|have\b|only\b|just\b)([a-z][a-z'-]+)\s+(?:paid|covered|shouldered|split)\s+(?:for\s+)?(?:the\s+other\s+)?half(?:\s+of\s+(?:it|that|the\s+bill))?\b(?!\s+(?:of\s+)?(?:the\s+)?\d)/i;
const SPENT = /\b(?:paid|pay|bought|buy|spent|spend|ordered|purchased|split|bumili|binili|nagbayad|binayaran|gumastos)\b/i;

/** "... who paid me back 60", "ben gave me 60 back", "got 60 back": part of a price returned in the same breath, and no account named for it. */
const CAME_BACK = new RegExp(
  String.raw`[\s,;]*(?:\b(?:and|but|then|tapos)\s+)?(?:\b(he|she|they|who|[a-z][a-z'-]+)\s+(?:already\s+|just\s+)?(?:paid|gave|sent|handed|returned)\s+(?:to\s+)?me\s+(?:back\s+${FIG}|${FIG}\s+back)|\b(?:i\s+)?(?:got|received)\s+(?:back\s+)?${FIG}\s+back)(?=\s*(?:$|,\s*(?:cash|today|yesterday)\b|\s+(?:today|yesterday)\b))`,
  "i",
);
/** "... paid 500 down and the rest next month", "500 dp, balance later". */
const DOWN = new RegExp(String.raw`[\s,;]+(?:(?:and|but)\s+)?(?:i\s+)?(?:only\s+|just\s+)?(?:(?:paid|gave|put)\s+)?(?:a\s+)?${FIG}\s+(?:as\s+(?:an?\s+)?)?(?:down(?:\s*payment)?|dp|deposit|first|for\s+now|muna)\b((?:[\s,;]+(?:(?:and|then)\s+)?(?:the\s+)?(?:rest|balance|remaining|other\s+half)\b.*)?)$`, "i");

const c = (raw: string | undefined): number => readMoney(raw ?? "") ?? 0;
/** Written so the reader takes it back exactly: no commas, centavos only when there are any. */
const written = (v: number): string => (v % 100 === 0 ? String(v / 100) : `${Math.floor(v / 100)}.${String(v % 100).padStart(2, "0")}`);

/** "12o", "1oo", "15O": the letter o typed for a zero. "12o" was booked as 12 without a word. */
const LETTER_O = /(?<![\w.,])(\d[\d,]*)[oO]+(?![\w])/g;
const HALF_OF = new RegExp(String.raw`\b(?:half|kalahati)\s+(?:of|ng)\s+(?:the\s+|my\s+|his\s+|her\s+|their\s+|that\s+|ang\s+)?${FIG}`, "i");
const TWICE = new RegExp(String.raw`(?<![\d.,/])${FIG}\s*(?:,\s*)?(?:(twice)|(?:(\d{1,2})|two|three|four|five)\s+times)\b(?!\s+(?:a|an|per|every|each)\b)`, "i");

/** "... each but returned one": how many went back. */
const RETURNED = /^[\s,]*(?:(?:but|and|then)\s+)?(?:i\s+)?(?:returned|gave\s+back|refunded|sinauli|binalik)\s+(?:the\s+other\s+)?(one|isa|two|three|four|dalawa|tatlo|\d{1,2})\b(?:\s+(?:of\s+(?:them|it)|piece|pc))?/i;
/** "13 + 13 + 25": added up, never when the last one is a fee charged on top. */
const ADDED = new RegExp(String.raw`(?<![\d.,/])${FIG}(?:\s*\+\s*${FIG.replace("(\\d{1,3}", "(?:\\d{1,3}")})+(?!\s*(?:pesos?\s*)?(?:[a-z]+\s+)?(?:fees?|charges?|tip|shipping|delivery|interest|tax|service)\b)`, "i");
/** "100 cash x3", "85 x3 days": the count after the price and a word or two. */
const TIMES_AFTER = new RegExp(String.raw`(?<![\d.,/])${FIG}((?:\s+[a-z]+){1,2})\s+x\s?(\d{1,2})\b(?!\s*(?:a|an|per|every|each|\d)\b)`, "i");
const PLUS_PERCENT = /[\s,]*(?:plus|\+|with|and)\s+(?:an?\s+)?(\d{1,2})\s*%\s*(tip|service charge|vat|tax)\b/i;
/** "the bill was 950 but I paid 1000": what was paid is the entry. */
const BUT_PAID = new RegExp(String.raw`\bbut\s+(?:i|we)\s+(?:only\s+|actually\s+|just\s+)?(?:paid|gave)\s+${FIG}`, "i");

/** "coffee 150 wait no 115", "gas 200, sorry I mean 220": the figure they changed their mind to. */
const CHANGED_TO = new RegExp(
  String.raw`(?<![\d.,/#])${FIG}[\s,.]*\b(?:wait|no(?!\.\s*\d)|nope|oops|sorry|mali|ay|scratch\s+that|i\s+mean|i\s+meant|actually|rather)\b(?:[\s,.]+(?:wait|no|not|sorry|pala|that'?s|its|it'?s|it\s+was|i\s+mean|i\s+meant|actually|make\s+(?:it|that)|only))*[\s,.]+${FIG}`,
  "i",
);

/** The message with a figure taken back in the same breath left out, and the figure that stands. */
export function withFinalFigure(message: string): SaidSum {
  const m = CHANGED_TO.exec(message);
  const said = m?.[2];
  if (!m || !said) return { text: message, notes: [] };
  return { text: `${message.slice(0, m.index)}${said}${message.slice(m.index + m[0].length)}`, notes: [`Read as ${formatMoney(c(said))}, the amount you changed it to.`] };
}

export function workedEntry(asSaid: string): SaidSum {
  const final = withFinalFigure(asSaid);
  if (final.notes.length > 0) {
    const rest = workedEntry(final.text);
    return { text: rest.text, notes: [...final.notes, ...rest.notes] };
  }
  const message = asSaid;
  const typed = message.match(LETTER_O);
  if (!typed) return sumIn(message);
  const fixed = message.replace(LETTER_O, (w) => w.replace(/[oO]/g, "0"));
  const sum = sumIn(fixed);
  return { text: sum.text, notes: [`Read ${typed.map((w) => `"${w}"`).join(" and ")} with a zero for the letter o. Check the amount.`, ...sum.notes] };
}

function sumIn(message: string): SaidSum {
  const notes: string[] = [];
  let text = message;
  // A thousand said as k is written out first, so a sum over one is not read a thousand times too small.
  if (/\d\s*%|\beach\b|\bapiece\b|\bper\s+\w+|\bisa\b|\d\s*[x×*]\s*\d|\bplus\b|\+|\bless\b|\bminus\b|\boff\b|discount|voucher|coupon|\bchange\b|\bsukli\b|\bsplit\b|\bhatian?\b|\bnaghati|\bshare\b|\bpart\b|\bhati\b|\bhalf\b|\bbut\s+(?:i|we)\b|\bx\s?\d|\bkalahati\b|\btwice\b|\btimes\b|\btip\b|\bshipping\b|\bdelivery\b|\bservice charge\b/i.test(text)) {
    text = text.replace(/(\d+(?:\.\d+)?)k\b/gi, (_, n: string) => written(Math.round(Number(n) * 100_000)));
  } else if (!DOWN.test(text) && !CAME_BACK.test(text)) return { text: message, notes };

  /*
   * "Lunch 120 split with a friend who paid me back 60": ₱60.00 is what it
   * cost. It was a debt of ₱120.00 collected from somebody called Friend (1
   * January 2027 sweep). Only when the money came back the way it went: an
   * account named for it is a second movement.
   */
  const returned = CAME_BACK.exec(text);
  if (returned && !/\b(?:owe[sd]?|lent|loan|borrow\w*|debt|refund\w*)\b/i.test(text)) {
    const head = text.slice(0, returned.index);
    const paid = figures(head);
    const back = c(returned[2] ?? returned[3] ?? returned[4]);
    if (paid.length === 1 && paid[0] && back > 0 && back < paid[0].value && (SPENT.test(head) || /\bsplit\b/i.test(head) || /^\s*[a-z]/i.test(head)) && !/\b(?:sent|send|gave|transfer\w*|moved?|withdr[ae]w\w*|received|got)\b/i.test(head)) {
      const w = paid[0];
      const who = (returned[1] ?? "").trim();
      const them = who && !/^(?:he|she|they|who|it|friend)$/i.test(who) ? `${who.charAt(0).toUpperCase()}${who.slice(1)} gave back` : "that came back to you";
      const thing = head.replace(/\b(?:split|shared)\s+(?:it\s+)?with\s+(?:an?\s+|my\s+)?[a-z]+\s*$/i, "");
      notes.push(`${formatMoney(w.value - back)}: ${formatMoney(w.value)} paid, less ${formatMoney(back)} ${them}.`);
      return { text: `${thing.slice(0, w.at)}${written(w.value - back)}${thing.slice(w.at + w.len).replace(/[\s,]+$/, "")}${text.slice(returned.index + returned[0].length)}`, notes };
    }
  }

  // "Bought a fan 1500, paid 500 down and the rest next month": what left is the 500. It was two purchases, ₱2,000.00 between them.
  const down = DOWN.exec(text);
  if (down) {
    const head = text.slice(0, down.index);
    const whole = figures(head);
    const now = c(down[1]);
    if (whole.length === 1 && whole[0] && now > 0 && now < whole[0].value && SPENT.test(head)) {
      const w = whole[0];
      const thing = `${head.slice(0, w.at)} ${head.slice(w.at + w.len)}`.replace(SPENT, " ").replace(/\b(?:i|we|for|an?|the|my|worth|at|new)\b/gi, " ").replace(/[^a-z' -]/gi, " ").replace(/\s+/g, " ").trim();
      const when = /\b(next\s+(?:week|month)|tomorrow|on\s+[a-z]+(?:\s+\d{1,2})?)\b/i.exec(text.slice(down.index + down[0].length - (down[2] ?? "").length))?.[1] ?? "next month";
      notes.push(`${formatMoney(now)} is what you paid now. The other ${formatMoney(w.value - now)} of ${formatMoney(w.value)} is still to pay: say "plan to pay ${written(w.value - now)} for ${thing || "it"} ${when}" to keep it in the Planner.`);
      return { text: `${head.slice(0, w.at)}${written(now)}${head.slice(w.at + w.len).replace(/[\s,]+$/, "")} down payment`, notes };
    }
  }

  /*
   * "split dinner 600 with 3 friends": what was paid is the entry, and 600
   * may be the whole bill. Which it was is the owner's to say, so the card
   * keeps the figure and gives the share beside it.
   */
  const between = SPLIT_WITH.exec(text);
  if (between && !SHARE.test(text)) {
    const whole = figures(text).filter((f) => f.value >= 1000);
    const said = (between[1] ?? "").toLowerCase();
    const count = COUNTS[said] ?? (Number(said) || 0);
    const ways = between[1] ? (between[2] || /\b(?:with|kasama)\b/i.test(between[0]) ? count + (/\bof\s+us\b|\bways?\b|\bkami\b/i.test(between[0]) ? 0 : 1) : count) : 2;
    if (whole.length === 1 && whole[0] && ways > 1 && ways <= 30) {
      const mine = Math.round(whole[0].value / ways);
      // "Split a 600 bill with 2 friends, paid my share": only that left.
      const onlyMine = /[\s,;]*(?:(?:and|but|so)\s+)?(?:i\s+)?(?:only\s+|just\s+)?(?:paid|binayaran\s+ko)\s+(?:only\s+|just\s+)?(?:my|ang)\s+(?:own\s+)?(?:share|part|hati(?:\s+ko)?)\b/i.exec(text);
      if (onlyMine) {
        const w = whole[0];
        const cut = `${text.slice(0, w.at)}${written(mine)}${text.slice(w.at + w.len)}`.replace(onlyMine[0], " ").replace(/\bsplit\s+(?:an?\s+|the\s+)?/i, "paid ");
        notes.push(`${formatMoney(mine)}: your share of ${formatMoney(w.value)} between ${ways}${mine * ways === w.value ? "" : ", to the nearest centavo"}.`);
        return { text: cut.replace(/[ \t]+/g, " ").trim(), notes };
      }
      notes.push(`${formatMoney(whole[0].value)} is read as what you paid. If that was the whole bill for ${ways}, your share is ${mine * ways === whole[0].value ? "" : "about "}${formatMoney(mine)}: say "make it ${written(mine)}".`);
      return { text: message, notes };
    }
  }

  // "split a 900 dinner with two friends, my share is 300": what they spent is their share.
  const share = SHARE.exec(text);
  if (share && SPENT.test(text)) {
    const head = text.slice(0, share.index);
    const whole = figures(head);
    const mine = c(share[1]);
    if (whole.length === 1 && whole[0] && mine > 0 && mine < whole[0].value) {
      const w = whole[0];
      text = `${head.slice(0, w.at)}${written(mine)}${head.slice(w.at + w.len)}${text.slice(share.index + share[0].length)}`.replace(/\bsplit\s+(?:an?\s+|the\s+)?/i, "paid ");
      notes.push(`Your share of ${formatMoney(w.value)}. If you paid all of it, the other ${formatMoney(w.value - mine)} is money they owe you: say "I paid ${written(w.value - mine)} for" and who.`);
      return { text, notes };
    }
  }

  const theirs = HALF_THEIRS.exec(text);
  if (theirs?.[1] && (SPENT.test(text) || /\b(?:had|ate|watched|rode|kumain|took|lunch|dinner|breakfast|merienda|snacks?)\b/i.test(text))) {
    const w = figures(text);
    if (w.length === 1 && w[0] && w[0].at < theirs.index && w[0].value % 2 === 0 && w[0].value > 0) {
      const mine = w[0].value / 2;
      const head = text.slice(0, theirs.index);
      // "Lunch with ana 400, she paid half": the name said before it, never "She" as one.
      const named = /^(?:she|he|they|siya|sya|sila)$/i.test(theirs[1]) ? (/\b(?:with|kasama\s+si|and)\s+(?:my\s+)?([a-z][a-z'-]+)/i.exec(head)?.[1] ?? "") : theirs[1];
      const who = named ? `${named.charAt(0).toUpperCase()}${named.slice(1)}` : "the other person";
      notes.push(`${formatMoney(mine)} is your half of ${formatMoney(w[0].value)}: ${who} paid the other half. If ${who} still owes you it, say "I paid ${written(mine)} for ${who}" as well.`);
      return { text: `${head.slice(0, w[0].at)}${written(mine)}${head.slice(w[0].at + w[0].len)}${text.slice(theirs.index + theirs[0].length)}`, notes };
    }
  }

  // "5% discount on 200 pesos meal": the rate said first is the same as said after.
  const ahead = /\b(\d{1,2})\s*%\s*(?:off|discount)\s+(?:on|of|from|sa)\s+(?:an?\s+|the\s+|my\s+)?/i.exec(text);
  if (ahead && figures(text.slice(ahead.index + ahead[0].length)).length === 1) {
    const f = figures(text.slice(ahead.index + ahead[0].length))[0]!;
    const at = ahead.index + ahead[0].length + f.at + f.len;
    text = `${text.slice(0, ahead.index)}${text.slice(ahead.index + ahead[0].length, at)} less ${ahead[1]}%${text.slice(at)}`;
  }

  // "Eggs 120, paid 200, change 80": what was handed over and what came back are how it was paid, and no entries of their own.
  const handed = new RegExp(String.raw`[\s,;]+(?:(?:and|i|then)\s+)*(?:paid|gave|handed(?:\s+over)?|binigay(?:\s+ko)?)\s+(?:with\s+(?:an?\s+)?)?${FIG}[\s,;]+(?:(?:and|i|then|got|received|my|the)\s+)*(?:(?:change|sukli)\s*(?:was|is|of|ko|:|=)?\s*${FIG}|${FIG}\s*(?:change|sukli))`, "i").exec(text);
  if (handed) {
    const [given, back] = [c(handed[1]), c(handed[2] ?? handed[3])];
    const price = figures(text.slice(0, handed.index)).find((f) => f.value === given - back);
    if (price && back > 0) {
      notes.push(`${formatMoney(price.value)}: ${formatMoney(given)} handed over, less ${formatMoney(back)} of change.`);
      return { text: `${text.slice(0, handed.index)}${text.slice(handed.index + handed[0].length)}`, notes };
    }
  }

  // "paid 500 for food and got 120 change": the change never left.
  const change = CHANGE.exec(text);
  if (change && SPENT.test(text)) {
    const back = c(change[1] ?? change[2]);
    const others = figures(`${text.slice(0, change.index)}${" ".repeat(change[0].length)}${text.slice(change.index + change[0].length)}`);
    const cut = (t: string): string => `${t.slice(0, change.index)}${t.slice(change.index + change[0].length)}`;
    const paid = others[0];
    if (others.length === 1 && paid && back > 0 && back < paid.value && paid.at < change.index) {
      const rest = cut(text);
      text = `${rest.slice(0, paid.at)}${written(paid.value - back)}${rest.slice(paid.at + paid.len)}`;
      notes.push(`${formatMoney(paid.value - back)}: ${formatMoney(paid.value)} handed over, less ${formatMoney(back)} of change.`);
      return { text, notes };
    }
  }

  // "Ana paid me back half of the 200" is 100. An odd centavo is left for the card to ask about.
  const half = HALF_OF.exec(text);
  if (half) {
    const whole = c(half[1]);
    if (whole > 0 && whole % 2 === 0) {
      notes.push(`${formatMoney(whole / 2)}: half of ${formatMoney(whole)}.`);
      return { text: `${text.slice(0, half.index)}${written(whole / 2)}${text.slice(half.index + half[0].length)}`, notes };
    }
  }

  const paidInstead = BUT_PAID.exec(text);
  if (paidInstead) {
    const others = figures(text.slice(0, paidInstead.index));
    const first = others[0];
    const paid = c(paidInstead[1]);
    if (others.length === 1 && first && paid > 0 && paid !== first.value) {
      notes.push(`${formatMoney(paid)} is what you paid; ${formatMoney(first.value)} was the bill.`);
      const head = `${text.slice(0, first.at)}${text.slice(first.at + first.len, paidInstead.index)}`.trim().replace(/[\s,]+$/, "").replace(/\s+(?:was|is|came\s+to)$/i, "");
      return { text: `paid ${written(paid)} ${head}${text.slice(paidInstead.index + paidInstead[0].length)}`.replace(/[ \t]+/g, " "), notes };
    }
  }

  const working: string[] = [];
  let total: number | null = null;
  const put = (at: number, len: number, value: number, keep = ""): void => {
    total = value;
    text = `${text.slice(0, at)}${keep}${written(value)}${text.slice(at + len)}`;
  };

  const each = EACH.exec(text);
  const times = each ? null : TIMES.exec(text);
  if (each) {
    const n = COUNTS[(each[1] ?? "").toLowerCase()] ?? Number(each[1]);
    const price = c(each[3]);
    // "2 shirts at 350 each but returned one": what was kept is what it cost (1 January 2027 sweep).
    const back = RETURNED.exec(text.slice(each.index + each[0].length));
    const gone = back ? (COUNTS[(back[1] ?? "").toLowerCase()] ?? (/^(?:one|isa)$/i.test(back[1] ?? "") ? 1 : Number(back[1]))) : 0;
    if (back && n > 1 && gone > 0 && gone < n && price > 0) {
      const from = each.index + each[0].length;
      text = `${text.slice(0, from)}${text.slice(from).replace(back[0], "")}`;
      working.push(`${n} at ${formatMoney(price)}, less ${gone} given back`);
      put(each.index, each[0].length, (n - gone) * price, (each[2] ?? "").replace(/\b(?:at|for|worth)\s+$/i, ""));
    } else if (n > 1 && price > 0) {
      working.push(`${n} at ${formatMoney(price)}`);
      put(each.index, each[0].length, n * price, (each[2] ?? "").replace(/\b(?:at|for|worth)\s+$/i, ""));
    }
  } else if (times) {
    // The count is the smaller whole number: "3 x 45" and "45 x 3" are the same purchase.
    const a = c(times[1]);
    const b = c(times[2]);
    const [n, price] = a <= b ? [a, b] : [b, a];
    if (n % 100 === 0 && n > 0 && n <= 10_000 && price > 0) {
      working.push(`${n / 100} at ${formatMoney(price)}`);
      put(times.index, times[0].length, (n / 100) * price);
    }
  }

  // "13 pesos twice", "20 three times".
  const again = each || times ? null : TWICE.exec(text);
  if (again) {
    const price = c(again[1]);
    const word = /\b(two|three|four|five)\s+times$/i.exec(again[0])?.[1]?.toLowerCase();
    const n = again[2] ? 2 : again[3] ? Number(again[3]) : word ? (COUNTS[word] ?? 0) : 0;
    if (n > 1 && price > 0) {
      working.push(`${n} at ${formatMoney(price)}`);
      put(again.index, again[0].length, n * price);
    }
  }

  const after = each || times || again ? null : TIMES_AFTER.exec(text);
  if (after) {
    const price = c(after[1]);
    const n = Number(after[3]);
    if (n > 1 && price > 0) {
      working.push(`${n} at ${formatMoney(price)}`);
      put(after.index, after[0].length, n * price);
      text = `${text}`.replace(written(n * price), `${written(n * price)}${after[2] ?? ""}`);
    }
  }
  const added = each || times || again || after ? null : ADDED.exec(text);
  if (added) {
    const parts = figures(added[0]).map((f) => f.value);
    if (parts.length > 1) {
      working.push(parts.map((v) => formatMoney(v)).join(" + "));
      put(added.index, added[0].length, parts.reduce((s, v) => s + v, 0));
    }
  }

  // The price the rest is taken off or put on: the sum above, or the only other figure.
  const priceBefore = (index: number, length: number): { at: number; len: number; value: number } | null => {
    const others = figures(`${text.slice(0, index)}${" ".repeat(length)}${text.slice(index + length)}`);
    return others.length === 1 && others[0] && others[0].at < index ? others[0] : null;
  };
  const percent = PERCENT.exec(text);
  const less = percent ? null : LESS.exec(text);
  const off = percent ?? less;
  if (off) {
    const price = priceBefore(off.index, off[0].length);
    if (price) {
      const rate = percent ? Number(percent[1] ?? percent[2]) : 0;
      const taken = percent ? Math.round((price.value * rate) / 100) : c(less?.[1] ?? less?.[2]);
      if (taken > 0 && taken < price.value) {
        if (working.length === 0) working.push(formatMoney(price.value));
        working.push(percent ? `less ${rate}% (${formatMoney(taken)})` : `less ${formatMoney(taken)}`);
        text = `${text.slice(0, off.index)}${text.slice(off.index + off[0].length)}`;
        put(price.at, price.len, price.value - taken);
      }
    }
  }
  const plusRate = off ? null : PLUS_PERCENT.exec(text);
  if (plusRate) {
    const price = priceBefore(plusRate.index, plusRate[0].length);
    if (price) {
      const more = Math.round((price.value * Number(plusRate[1])) / 100);
      if (working.length === 0) working.push(formatMoney(price.value));
      working.push(`plus ${plusRate[1]}% ${(plusRate[2] ?? "").toLowerCase()} (${formatMoney(more)})`);
      text = `${text.slice(0, plusRate.index)}${text.slice(plusRate.index + plusRate[0].length)}`;
      put(price.at, price.len, price.value + more);
    }
  }
  /*
   * "shoes 500 plus 50 shipping gcash", "lunch 200 tip 20": the shipping is
   * part of what the shoes cost, with or without a verb. Never on money sent
   * or lent, where a figure beside it is a fee or another payment.
   */
  const plus = PLUS.exec(text) ?? PART_AFTER.exec(text);
  if (plus && (SPENT.test(text) || total !== null || !/\b(?:sent|send|transfer\w*|gave|give|lent|lend|borrow\w*|withdr[ae]w|deposit\w*|moved?|padala|nagpadala)\b/i.test(text))) {
    const price = priceBefore(plus!.index, plus![0].length);
    const partFirst = /^\D*$/.test(plus![1] ?? "");
    const more = c(partFirst ? plus![2] : plus![1]);
    const partName = ((partFirst ? plus![1] : plus![2]) ?? "").toLowerCase();
    if (price && more > 0) {
      if (working.length === 0) working.push(formatMoney(price.value));
      working.push(`plus ${formatMoney(more)} ${partName}`);
      text = `${text.slice(0, plus!.index)}${text.slice(plus!.index + plus![0].length)}`;
      put(price.at, price.len, price.value + more);
    }
  }

  if (total === null) return { text: message, notes: [] };
  notes.push(`${formatMoney(total)}: ${working.join(", ")}.${off ? " Change it if the figure you gave was already the lower price." : ""}`);
  return { text: text.replace(/[ \t]+/g, " ").trim(), notes };
}

/**
 * "spent 1000 today: 300 food, 200 transport, rest gas": the figure at the
 * front is the total of the list after it, never an entry of its own. It was
 * booked as 1,000 of Food (22 December 2026 sweep). The rest is worked out;
 * with no rest said, the list has to come to the total. Null otherwise, so
 * nothing that does not add up is rearranged.
 */
export function brokenDown(text: string): string[] | null {
  // "500 cash: 200 food 300 gas" too, with no verb: the list has to come to the figure either way.
  const m = new RegExp(String.raw`^\s*((?:i\s+|we\s+)?(?:spent|paid|used|gumastos|nagastos)(?:\s+ko)?(?:\s+(?:a\s+)?total(?:\s+of)?)?\s+|(?:total\s+(?:of\s+)?)?)${FIG}([^:\n]{0,50}):\s*(.+)$`, "i").exec(text);
  if (!m) return null;
  const total = c(m[2]);
  const context = (m[3] ?? "").trim();
  const items = (m[4] ?? "").split(/\s*(?:,|;)\s*(?:and\s+)?(?!\d{3}\b)|\s+and\s+(?=\d|(?:the\s+)?rest\b)/i).map((x) => x.trim().replace(/[.!]+$/, "")).filter(Boolean).flatMap((x) => splitRun(x));
  if (total <= 0 || items.length < 2 || items.length > 20) return null;
  let sum = 0;
  let restAt = -1;
  const named = items.map((item, i) => {
    const said = figures(item);
    if (said.length === 1 && said[0]) {
      sum += said[0].value;
      return item;
    }
    if (said.length === 0 && /^(?:the\s+)?(?:rest|remaining|natira|iba)\b/i.test(item) && restAt < 0) {
      restAt = i;
      return item.replace(/^(?:the\s+)?(?:rest|remaining|natira|iba)\s*(?:is\s+|was\s+|went\s+to\s+|for\s+|on\s+|to\s+|sa\s+)*/i, "");
    }
    return null;
  });
  if (named.some((n) => n === null || n.trim() === "")) return null;
  if (restAt >= 0 ? sum >= total : sum !== total) return null;
  // The day and the account said once, at the front, belong to every one.
  return named.map((n, i) => `spent ${i === restAt ? `${written(total - sum)} ` : ""}${n}${context ? ` ${context}` : ""}`);
}

/** A price in another currency: "$20 game", "20 usd". Null when none is named. */
const FOREIGN = /(?:(?:us)?\$|€|£|¥|₩)\s*\d[\d,]*(?:\.\d+)?|\b\d[\d,]*(?:\.\d+)?\s*(?:usd|dollars?|euros?|eur|yen|jpy|won|krw|sgd|hkd|aud|gbp)\b/i;

/** The sentence without its foreign figure, and that figure as written. The ledger is in pesos: no rate is ever assumed. */
export function withoutForeign(text: string): { readonly text: string; readonly said: string } {
  const m = FOREIGN.exec(text);
  return m ? { text: `${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}`.replace(/[ \t]+/g, " ").trim(), said: m[0].trim() } : { text, said: "" };
}

/**
 * "I paid 1200 for dinner, Ana will pay me back half": two entries, the half
 * that is theirs and the half that comes back. It was one card with the
 * whole figure owed. Null unless it halves, or the part coming back is said.
 */
export function partComesBack(text: string): { readonly mine: string; readonly theirs: string; readonly back: number; readonly kept: number } | null {
  const m = new RegExp(String.raw`[\s,;.]*(?:(?:and|but|so)\s+)?((?:my\s+)?[a-z][a-z'-]*)\s+(?:will|would|is\s+going\s+to|promised\s+to|owes)\s+(?:pay\s+)?(?:me\s+)?(?:back\s+)?(?:for\s+)?(?:(half)(?:\s+of\s+it)?|${FIG})(?:\s+(?:of\s+it\s+)?back)?(?:\s+(?:later|soon|next\s+\w+))?\s*[.!]?\s*$`, "i").exec(text);
  if (!m || !SPENT.test(text.slice(0, m.index)) || !/\bme\b/i.test(m[0])) return null;
  const head = text.slice(0, m.index);
  const found = figures(head);
  const whole = found[0];
  if (found.length !== 1 || !whole) return null;
  const back = m[2] ? (whole.value % 2 === 0 ? whole.value / 2 : 0) : c(m[3]);
  if (back <= 0 || back >= whole.value) return null;
  const withFigure = (v: number): string => `${head.slice(0, whole.at)}${written(v)}${head.slice(whole.at + whole.len)}`;
  return { mine: withFigure(whole.value - back), theirs: `${withFigure(back)}, ${m[1]} will pay me back`, back, kept: whole.value - back };
}

export interface SharedPayment {
  readonly mine: string;
  readonly theirs: string;
  readonly back: number;
  readonly kept: number;
  readonly who: string;
  /** How the owner's own part is made, when a fee was paid beside it. */
  readonly fee: number;
}

/**
 * "I paid 1,250 for dinner with Gcash plus a 45 delivery fee, but 500 of it
 * was for Ben who will pay me back on Friday": their own part and the fee is
 * spending, and Ben's part is money paid for them, out of the same account.
 * It was one spending card and a plan on the Planner for the 500, so the
 * account would have read 500 too much (the owner's test, 28 December 2026).
 */
export function readSharedPayment(text: string): SharedPayment | null {
  const part = new RegExp(String.raw`[\s,;.]*\b(?:but|and|though|although)\s+(?:(half)|${FIG})\s+(?:of\s+(?:it|that|which|this)\s+)?(?:was|were|is|are)\s+(?:for|(?:for\s+)?my)\s+((?:my\s+)?[A-Za-z][A-Za-z'-]*)(?:'s)?\b[^.?!]*`, "i").exec(text);
  if (!part) return null;
  const head = text.slice(0, part.index);
  if (!SPENT.test(head) || !/\b(?:pay|paying|paid|give|gives|return|returns|owes?)\b[^.?!]{0,20}\b(?:me|back)\b|\bbabayaran\b/i.test(part[0])) return null;
  const extra = new RegExp(String.raw`[\s,]*\b(?:plus|and|\+|with)\s+(?:an?\s+|the\s+)?${FIG}\s+(?:[a-z]+\s+){0,2}?(?:fee|charge|tip|delivery|shipping|service)\b(?:\s+(?:fee|charge))?`, "i").exec(head);
  const paid = extra ? `${head.slice(0, extra.index)}${head.slice(extra.index + extra[0].length)}` : head;
  const found = figures(paid);
  const whole = found[0];
  if (found.length !== 1 || !whole) return null;
  const fee = extra ? c(extra[1]) : 0;
  const back = part[1] ? (whole.value % 2 === 0 ? whole.value / 2 : 0) : c(part[2]);
  if (back <= 0 || back >= whole.value) return null;
  const kept = whole.value - back + fee;
  const withFigure = (v: number): string => `${paid.slice(0, whole.at)}${written(v)}${paid.slice(whole.at + whole.len)}`.trim();
  const who = part[3]!;
  return { mine: withFigure(kept), theirs: `${withFigure(back)}, ${who} will pay me back`, back, kept, who, fee };
}

/** Said not to have happened: "I did not buy food 100", "I almost bought a bag for 800". Forgetting to write it down is not this. */
const NOT_DONE =
  /^\s*(?:actually\s+|sorry\s+|but\s+)?(?:i|we)\s+(?:did\s*n[o']?t|didn'?t|never|almost|nearly|was\s+(?:about|going)\s+to|decided\s+not\s+to)\s+(?:actually\s+|really\s+|end\s+up\s+)?(?:buy|bought|buying|pay|paid|spend|spent|order|ordered|get|purchase|purchased)\b|^\s*(?:hindi|di)\s+(?:ako|ko|na\s+ako)\s+(?:bumili|binili|nagbayad|binayaran|gumastos)\b|^\s*muntik\s+(?:na\s+)?(?:ako(?:ng)?|ko(?:ng)?)\b/i;

export function didNotHappen(text: string): boolean {
  const m = NOT_DONE.exec(text);
  if (!m) return false;
  // "I didn't buy food, I bought drinks 50" has something that did happen after it.
  return !/\b(?:i|we|but|instead|then|so)\s+(?:just\s+|only\s+)?(?:bought|paid|spent|ordered|got|used|sent|bumili|nagbayad)\b|\binstead\b/i.test(text.slice(m[0].length));
}
