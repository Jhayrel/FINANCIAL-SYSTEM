/**
 * What a list says once and means for every thing on it: the day and the
 * account.
 *
 * "yesterday lunch 60, jeep 15 cash" is two purchases, both yesterday and
 * both from Cash, because nobody says the day twice. Cut into its pieces, the
 * jeep was booked today and the lunch had no account (23 December 2026
 * sweep). The verb and "from maya" at the end were already lent to the pieces
 * that lack them (`splitEntries`); this does the same for a day, for a plain
 * account at the end ("... 20 cash"), and for either one said as a heading
 * ("Aug 5:" or "gcash:" above a list).
 *
 * Only ever into a piece that says none of its own, so "lunch 60 cash, dinner
 * 150 gcash" keeps both, and only between pieces that go the same way: the
 * cash a lunch was paid from says nothing about where a salary came in.
 */
const MONTHS = String.raw`(?:jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)[a-z]*\.?`;
const DATE = String.raw`${MONTHS}\s+\d{1,2}(?:st|nd|rd|th)?(?!\d)(?:,?\s+20\d{2})?|\d{1,2}(?:st|nd|rd|th)?\s+${MONTHS}(?:,?\s+20\d{2})?|20\d{2}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?`;
const WEEKDAY = String.raw`(?:mon|tues|wednes|thurs|fri|satur|sun)day|lunes|martes|miyerkules|huwebes|biyernes|sabado`;
/** A day that is not today: said once, it is said for the whole list. */
const DAY = String.raw`(?:(?:on|last|noong|nung|nitong)\s+)?(?:yesterday(?:\s+(?:morning|afternoon|evening|night))?|kahapon|kagabi|last\s+night|(?:the\s+)?(?:other\s+day|day\s+before\s+yesterday)|\d{1,2}\s+days?\s+ago|${WEEKDAY}|${DATE})`;
const ANY_DAY = new RegExp(String.raw`\b(?:${DAY}|today|tonight|this\s+(?:morning|afternoon|evening|noon)|earlier|kanina|ngayon|now|tomorrow|bukas|mamaya)\b`, "i");
const OPENS_WITH_DAY = new RegExp(String.raw`^\s*(?:(?:so|ok|okay|and|then)[\s,]+)?(${DAY})(?=\s|[:,.-])\s*[:,-]?\s*(?=\S)`, "i");
const ENDS_WITH_DAY = new RegExp(String.raw`\s(${DAY})\s*$`, "i");
const ONLY_DAY = new RegExp(String.raw`^\s*[-*•]?\s*(${DAY})\s*[:.-]?\s*$`, "i");
const FIGURE = /\d{2,}|\d\.\d/;
/** A figure that belongs to the piece before it. */
const A_FEE = /^\s*(?:(?:with|a|the|plus|and)\s+)?(?:(?:₱|php\s*)?\d[\d,.]*\s*(?:pesos?\s*)?(?:service\s+)?(?:fees?|charges?|interest|tax)|(?:service\s+)?(?:fees?|charges?|interest|tax)\b)/i;

/** An account by any name the owner uses for it, or "". */
export type NamesAccount = (words: string) => string;
/** Which way a piece of a message moves money: "Revenue", "Transfer", "Spending", and so on. */
export type WayOf = (part: string) => string;

const takes = (part: string): boolean => FIGURE.test(part) && !A_FEE.test(part);

/**
 * Whether some words are an account's name and nothing more: "cash for shoes"
 * names Cash, and is not its name. Run together ("mayabank") counts.
 */
export const isJustName = (words: string, account: string): boolean => {
  const flat = (v: string): string[] => v.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const own = flat(account);
  const joined = own.join("");
  return flat(words).every((w) => own.includes(w) || own.includes(w.replace(/s$/, "")) || own.includes(`${w}s`) || (w.length >= 4 && joined.includes(w)));
};

/** One sentence's pieces, each with the day that was said once: at the front, or at the end of a list. */
export function oneDay(parts: readonly string[], hasOwnVerb: (part: string) => boolean): string[] {
  if (parts.length < 2) return [...parts];
  const front = OPENS_WITH_DAY.exec(parts[0] ?? "")?.[1];
  if (front) return parts.map((p, i) => (i === 0 || ANY_DAY.test(p) || !takes(p) ? p : `${p} ${front}`));
  const last = parts[parts.length - 1] ?? "";
  // "... and paid the internet yesterday": a verb of its own, so the day is that one's alone.
  if (hasOwnVerb(last) || parts.slice(0, -1).some((p) => ANY_DAY.test(p))) return [...parts];
  // The day may have the account after it: "water 20 yesterday cash".
  const words = last.trim().replace(/[).!,;]+$/, "").split(/\s+/);
  for (let cut = 0; cut <= 4 && words.length - cut >= 3; cut += 1) {
    const said = ENDS_WITH_DAY.exec(words.slice(0, words.length - cut).join(" "))?.[1];
    if (said && !/\d/.test(words.slice(words.length - cut).join(" "))) return parts.map((p, i) => (i === parts.length - 1 || !takes(p) ? p : `${p} ${said}`));
  }
  return [...parts];
}

const CONNECTS = /(?:^|\s|\()((?:(?:both|all|everything|lahat|puro|each)\s+)?(?:(?:of\s+(?:them|it))\s+)?(?:(?:were|was|are|is)\s+)?(?:paid\s+)?(?:(?:in|from|using|via|with|by|through|thru|sa|out\s+of|gamit(?:\s+ang)?)\s+)?(?:my\s+|the\s+)?)$/i;
const OF_ALL = /\b(?:both|all|everything|lahat|puro|each)\b/i;

/** A sentence without the day it opens with, so its verb is the first thing in it: "on aug 5 i paid 500" lends "i paid", never "on aug". */
export const withoutOpeningDay = (part: string): string => {
  const m = OPENS_WITH_DAY.exec(part);
  return m ? part.slice(m[0].length) : part;
};

/** The account a piece ends with, where its words start, and whether it was said of all of them. Null when it ends with none, or with somebody else's. */
export function accountAtEnd(part: string, named: NamesAccount): { readonly account: string; readonly at: number; readonly ofAll: boolean; readonly after: string } | null {
  const whole = part.replace(/[\s).!,;]+$/, "");
  // "... 20 cash yesterday": the day after it is not part of its name.
  const after = ENDS_WITH_DAY.exec(whole)?.[0] ?? "";
  const bare = whole.slice(0, whole.length - after.length).trimEnd();
  const words = [...bare.matchAll(/[^\s(]+/g)];
  for (let n = 1; n <= Math.min(5, words.length - 1); n += 1) {
    const from = words[words.length - n]!.index;
    const account = named(bare.slice(from));
    if (!account || !isJustName(bare.slice(from), account)) continue;
    const before = bare.slice(0, from);
    const connects = CONNECTS.exec(before)?.[1] ?? "";
    const head = before.slice(0, before.length - connects.length);
    // "to gcash" is where it went, and "my mom's gcash" is hers.
    if (/(?:\b(?:to|into|on|for|kay|papunta|his|her|their|your)|['’]s?)\s*$/i.test(head.trimEnd())) return null;
    return { account, at: head.length, ofAll: OF_ALL.test(connects), after: after.trim() };
  }
  return null;
}

/** The account a message opens with, said of everything after it: "gcash: lunch 60, jeep 15", "using gcash i paid ...". */
function accountAtFront(part: string, named: NamesAccount): string {
  const m = /^\s*(?:(?:from|using|via|with|in|out\s+of|sa|gamit(?:\s+ang)?)\s+)?(?:my\s+|the\s+)?/i.exec(part);
  const rest = part.slice(m?.[0].length ?? 0);
  const words = [...rest.matchAll(/[^\s:,]+/g)];
  for (let n = 1; n <= Math.min(5, words.length - 1); n += 1) {
    const last = words[n - 1]!;
    const end = last.index + last[0].length;
    if (!/^\s*[:,-]\s*\S|^\s+(?:i|we)\b/i.test(rest.slice(end))) continue;
    const said = rest.slice(0, end);
    if (!/\d/.test(said) && named(said) && isJustName(said, named(said))) return said;
  }
  return "";
}

/** The pieces of a message, each with the account that was said once for them all. */
export function oneAccount(parts: readonly string[], named: NamesAccount, wayOf: WayOf): string[] {
  if (parts.length < 2) return [...parts];
  /*
   * "106 in food and 30 in carwash all in cash and 20 in load gcash": said of
   * the ones before it, and what follows has its own. The food was put on
   * Gcash, the last account named, and the car wash was called "carwash all"
   * (from the owner's log, 23 December 2026).
   */
  const mid = parts.findIndex((p, i) => i > 0 && i < parts.length - 1 && accountAtEnd(p, named)?.ofAll === true);
  if (mid > 0) return [...oneAccount(parts.slice(0, mid + 1), named, wayOf), ...oneAccount(parts.slice(mid + 1), named, wayOf)];
  const out = [...parts];
  const end = accountAtEnd(out[out.length - 1] ?? "", named);
  const front = end ? "" : accountAtFront(out[0] ?? "", named);
  if (!end && !front) return out;
  const way = wayOf(end ? (out[out.length - 1] ?? "") : (out[0] ?? ""));
  const words = end ? (out[out.length - 1] ?? "").slice(end.at).replace(end.after, " ").replace(/[()]/g, " ").replace(OF_ALL, " ").replace(/\b(?:of\s+(?:them|it)|were|was|are|is|paid|in|from|using|via|with|by|through|thru|sa|out\s+of|gamit(?:\s+ang)?|my|the)\b/gi, " ").replace(/[.!,;]+$/, "").replace(/\s+/g, " ").trim() : front;
  if (!words) return out;
  const lent = out.map((p, i) => {
    if (end ? i === out.length - 1 : i === 0) return p;
    if (!takes(p) || named(p) !== "" || wayOf(p) !== way) return p;
    return `${p} ${way === "Revenue" ? "in" : "from"} ${words}`;
  });
  // "both cash": the account stays on the last one, without the word that was about the list.
  if (end?.ofAll) lent[lent.length - 1] = `${(out[out.length - 1] ?? "").slice(0, end.at).replace(/[\s(,]+$/, "")} ${words}${end.after ? ` ${end.after}` : ""}`;
  return lent;
}

/**
 * A heading over a list, one to a line: "Aug 5:" or "gcash", and the lines
 * under it. The day goes on the front of each line that has a figure and no
 * day of its own, the account on the end, until the next heading.
 */
export function underHeadings(text: string, named: NamesAccount): string {
  const lines = text.split("\n");
  if (lines.length < 2) return text;
  let day = "";
  let account = "";
  let headed = false;
  const out: string[] = [];
  lines.forEach((line, i) => {
    const rest = lines.slice(i + 1);
    const next = rest.find((l) => l.trim() !== "") ?? "";
    const words = line.trim().replace(/^[-*•]\s*/, "").replace(/\s*[:.-]\s*$/, "");
    const over = FIGURE.test(next.replace(new RegExp(DAY, "gi"), " "));
    const onlyDay = ONLY_DAY.exec(line)?.[1];
    if (onlyDay && over) {
      day = onlyDay;
      account = "";
      headed = true;
      return;
    }
    const asDay = new RegExp(String.raw`^(${DAY})[\s,(-]+(.+?)\)?$`, "i").exec(words);
    const wallet = (asDay?.[2] ?? words).trim();
    if (over && wallet !== "" && !/\d/.test(wallet) && wallet.split(/\s+/).length <= 5 && accountAtEnd(`x ${wallet}`, named)?.at === 2) {
      if (asDay?.[1]) day = asDay[1];
      account = wallet.replace(/^(?:in|from|using|via|with|my|sa)\s+/i, "");
      headed = true;
      return;
    }
    if (!headed || line.trim() === "" || !FIGURE.test(line)) {
      out.push(line);
      return;
    }
    out.push(`${day && !ANY_DAY.test(line) ? `${day} ` : ""}${line.trim().replace(/^[-*•]\s*/, "")}${account && named(line) === "" ? ` from ${account}` : ""}`);
  });
  return headed ? out.join("\n") : text;
}
