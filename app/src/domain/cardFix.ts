/**
 * What a short reply changes on an open card, read as a whole.
 *
 * The reader before it took the first thing it knew and dropped the rest:
 * "make it 150 from wallet a yesterday" changed the day alone, "to wallet b"
 * on a transfer changed where it came FROM, "from wallet a to cash" left it
 * going from Wallet A to Wallet A, and "2 of them" made it PHP 2.00 (23
 * December 2026 sweep). Here every part of the reply is taken out as it is
 * read: the fee, the day, the accounts with their direction, the figure, the
 * kind. Anything left over means the reply says more than a change, and it is
 * read the ways it was before.
 *
 * One plain change that is not about a transfer is left to those too
 * (`amend` in `capture.ts`), so its words on the card stay the same.
 */

import { accountPattern } from "./betweenAccounts";
import type { Amendment } from "./capture";
import { addDays, formatMedium } from "./dates";
import { dayFromWords, monthDayIn, withoutDate } from "./dayWords";
import type { Draft } from "./entry";
import { formatMoney, type Centavos } from "./money";
import { matchExact, readMoney } from "./proposal";
import type { IsoDate, ReferenceLists } from "./types";

const N = String.raw`(?:₱\s*|php\s*)?\d[\d,]*(?:\.\d{1,2})?k?(?:\s*(?:pesos?|php)\b)?`;
const LEAD = String.raw`^\s*(?:(?:no|ok(?:ay)?|wait|actually|sorry|oops|please|pls|also|and|then|it'?s|it\s+(?:is|was|should\s+be|has\s+to\s+be)|make\s+it|change\s+(?:it|that)(?:\s+to)?|do\s+it|that'?s|should\s+be|i\s+mean(?:t)?)\b[\s,]*)*`;

/** Another message altogether, or one the older readers know better. */
const NOT_HERE =
  /[?\n#]|\b(?:desc(?:ription)?|notes?|call(?:ed)?|names?d?|title|rename|describe|delete|remove|discard|cancel|restore|undo|bring|bin|another|new|split|every|everything|all|both|them|they|why|how|what|when|who|which|where|show|find|if|because|budget|limit|plan|allocat\w*|balance|owe[sd]?|borrow\w*|lent|loan|debt|credit)\b/i;
/** A count of things, never money: "2 of them", "3 pcs". */
export const COUNTS = /(?<![\d.,])\d+\s*(?:of\s+(?:them|those|these|it)|pcs?|pieces?|people|persons?|pax|items?|orders?|cups?|sets?|packs?)\b/i;
const SWAP = new RegExp(String.raw`${LEAD}(?:the\s+)?(?:other\s+way(?:\s+(?:a?round))?|opposite|(?:reverse|swap|switch|flip)(?:ped|d|ed)?(?:\s+(?:it|that|them|both|the\s+(?:two|accounts|wallets)))?|vice\s+versa|baligtad(?:in\s+mo)?)\s*(?:please|pls|po)?\s*[.!]*$`, "i");
const FEE = new RegExp(String.raw`(?:[,+]\s*|\b(?:with|plus|and|add|has|had)\s+)*(?:an?\s+|the\s+)?(?:(${N})\s*(?:(?:transaction|transfer|service)\s+)?(?:fees?|charges?)|(?:(?:transaction|transfer|service)\s+)?(?:fees?|charges?)\s*(?:of|is|was|to|:|=)?\s*(${N})|\b(?:no|without|zero)\s+(?:a\s+)?(?:(?:transaction|transfer|service)\s+)?(?:fees?|charges?))\b`, "i");
const FILLER = /\b(?:no|ok(?:ay)?|wait|actually|sorry|oops|please|pls|po|also|and|then|but|it|it's|its|that|that's|this|is|was|be|been|should|make|makes|change|changed|set|put|i|mean|meant|to|the|a|an|my|on|at|as|of|lang|pala|nga|only|just|instead|rather|paid|pay|amount|price|cost|costs|total|date|dated|day|account|wallet|category|kind|item|under|for)\b/gi;

/**
 * Words that can only be a change to the entry card on screen, never a new
 * entry: a figure added or taken off with nothing bought, the accounts turned
 * around, a fee, "it was a transfer to Wallet B", "not Wallet B, Cash". "Add
 * 20" was asked which account it came out of, and the last put both open
 * cards away (23 December 2026 sweep).
 */
export function onlyAChange(said: string, accounts: readonly string[]): boolean {
  const t = said.trim().replace(/[\u2018\u2019`]/g, "'").replace(/\s+/g, " ");
  if (!t || t.length > 90 || NOT_HERE.test(t.replace(/\b(?:both|them)\b/gi, " ")) || COUNTS.test(t)) return false;
  if (SWAP.test(t) || new RegExp(String.raw`${LEAD}(?:${FEE.source})(?:\s+(?:pala|na|po|lang|nga|only|please|pls))*[\s.!]*$`, "i").test(t)) return true;
  const more = "(?:\\s+(?:to|on|from)\\s+(?:it|that))?(?:\\s+(?:more|extra|pa|only|lang|please|pls))*";
  if (new RegExp(String.raw`${LEAD}(?:(?:add|plus|minus|less|subtract|deduct|dagdagan(?:\s+(?:mo|ng))*|bawasan(?:\s+(?:mo|ng))*)\s+(?:an?\s+)?(?:extra\s+|another\s+)?|[+\u2212-]\s*)${N}${more}[\s.!]*$`, "i").test(t)) return true;
  if (new RegExp(String.raw`${LEAD}(?:double|halve|half|twice|x\s?2|2\s?x|kalahati)(?:\s+(?:of\s+)?(?:it|that|the\s+amount))?(?:\s+(?:only|lang|please|pls))*[\s.!]*$`, "i").test(t)) return true;
  if (CALLED.test(t)) return true;
  const account = accountPattern(accounts);
  if (!account) return false;
  const one = String.raw`(?:(?:from|in|into|to|using|with|on)\s+)?(?:my\s+|the\s+)?(?:${account})(?:\s+(?:account|wallet))?`;
  return (
    new RegExp(String.raw`${LEAD}not\s+${one}\s*(?:,|but|it'?s|it\s+was|instead)[\s,]*(?:(?:but|it'?s|it\s+was)\s+)?${one}[\s.!]*$`, "i").test(t) ||
    new RegExp(String.raw`${LEAD}(?:it\s+was\s+)?${one}[\s,]+(?:and\s+)?(?:not|instead\s+of|rather\s+than)\s+${one}[\s.!]*$`, "i").test(t) ||
    new RegExp(String.raw`^\s*(?:(?:no|ok(?:ay)?|wait|actually|sorry|oops)\b[\s,]*)*(?:it'?s|it\s+was|that\s+was|make\s+it|should\s+be)\s+(?:actually\s+)?(?:an?\s+)?(?:transfer(?:red)?|moved?|sent|deposit(?:ed)?)\s+(?:to|into|in)\s+(?:my\s+|the\s+)?(?:${account})(?:\s+from\s+(?:my\s+)?(?:${account}))?[\s.!]*$`, "i").test(t)
  );
}

/** "Wrong, it was tea", "no, it was for my brother's shoes": what the card was for. A day, an account or a kind said this way is read before it. */
export const CALLED = /^\s*(?:(?:no|nope|wrong|mali|oops|sorry|wait|actually)\b[\s,.!]*)+(?:it|that)(?:'?s|\s+(?:was|is|should\s+(?:be|have\s+been)))\s+(?:actually\s+|just\s+|for\s+)?(?:an?\s+|the\s+|my\s+|some\s+)?(?!(?:wrong|right|correct|fine|ok|okay|good|mine|not|for|from|in|on|with|already|paid|done|the\s+same|ben|me|him|her|them)\b)([a-z][a-z' -]{1,30}?)[\s.!]*$/i;

/** The account a reply says it was not: "cash" in "not cash, wallet b". */
export function accountDenied(said: string, accounts: readonly string[]): string {
  const account = accountPattern(accounts);
  if (!account) return "";
  const words = new RegExp(String.raw`\b(?:not|instead\s+of|rather\s+than)\s+(?:(?:from|in|into|to|using|with|on)\s+)?(?:my\s+|the\s+)?(${account})(?![\w])`, "i").exec(said)?.[1] ?? "";
  return words ? matchExact(words.replace(/[^A-Za-z0-9()]+/g, " ").trim(), accounts) || matchExact(words, accounts) : "";
}

/** The fee a reply names, and the reply without it: "fee 15", "15 fee and from cash", "no fee". */
export function takeFee(said: string): { readonly fee: Centavos; readonly rest: string } | null {
  const m = FEE.exec(said);
  if (!m) return null;
  const fee = m[1] || m[2] ? readMoney(m[1] ?? m[2] ?? "") : 0;
  return fee === null || fee < 0 ? null : { fee, rest: said.replace(m[0], " ") };
}

/** A kind of spending, a bill or a subscription of theirs, by its name in full. */
function kindNamed(said: string, reference: ReferenceLists): { readonly item: string; readonly category: "Spending" | "Bills" | "Subscriptions" } | null {
  const lists = [["Spending", reference.spendingTypes.map((k) => k.name)], ["Bills", reference.bills], ["Subscriptions", reference.subscriptions]] as const;
  for (const [category, names] of lists) {
    const item = matchExact(said.trim(), names);
    if (item) return { item, category };
  }
  return null;
}

const SPENT = new RegExp(String.raw`${LEAD}(?:(?:i|we)\s+)?(?:spent|paid|used|bought|spending|a\s+(?:purchase|payment|bill))\s*(?:it|that)?\s*(?:on|for|as)?\s+(?:my\s+|the\s+)?(.{2,40}?)[\s.!]*$`, "i");
const CAME_IN = new RegExp(String.raw`${LEAD}(?:(?:i|we)\s+)?(?:(?:an?\s+)?income|money\s+(?:that\s+)?(?:came\s+)?in|received|earned|got)\s*(?:it|that)?\s*(?:from|as|for|of)?\s+(?:my\s+|the\s+)?(.{2,40}?)[\s.!]*$`, "i");
const bareWord = (said: string): string => said.trim().replace(new RegExp(LEAD, "i"), "").replace(/^(?:for|on|as|a|the|my)\s+/i, "").replace(/[\s.!]+$/, "");

/**
 * A kind that belongs to another side of the ledger than the card: "gas" said
 * of a transfer, "gifts" said of pay, "salary" said of a purchase. With the
 * card open they were asked "How much was it?" (23 December 2026 sweep). The
 * card stays, and the words that would change its side are given; those
 * words, "it was spent on Gas", change it.
 */
function otherSide(draft: Draft, said: string, reference: ReferenceLists): Amendment | null {
  const incomeKind = (word: string): string => matchExact(word.trim(), reference.revenueCategories);
  if (draft.flow !== "Spending") {
    const spent = SPENT.exec(said)?.[1];
    const kind = spent ? kindNamed(spent, reference) : null;
    const from = draft.fromWallet || draft.toWallet;
    if (kind) return { draft: { ...draft, flow: "Spending", category: kind.category, item: kind.item, status: "Paid", fromWallet: from, toWallet: "", sentOut: false }, what: `Spent on ${kind.item} from ${from || "your account"} instead.` };
  }
  if (draft.flow !== "Revenue") {
    const got = CAME_IN.exec(said)?.[1];
    const kind = got ? incomeKind(got) : "";
    const into = draft.flow === "Transfer" ? draft.toWallet || draft.fromWallet : draft.fromWallet || draft.toWallet;
    if (kind) return { draft: { ...draft, flow: "Revenue", category: "Revenue", item: kind, status: "Received", fromWallet: "", toWallet: into, fee: 0, coversTo: undefined, sentOut: false }, what: `Income from ${kind} into ${into || "your account"} instead.` };
  }
  const word = bareWord(said);
  if (word.length < 2) return null;
  const kind = kindNamed(word, reference);
  const income = incomeKind(word);
  if (draft.flow === "Transfer" && kind) return { draft, what: `A transfer between your own accounts has no category, so nothing changed. If it was spent, say "it was spent on ${kind.item}".` };
  if (draft.flow === "Transfer" && income) return { draft, what: `A transfer between your own accounts has no category, so nothing changed. If it came in, say "it was income from ${income}".` };
  if (draft.flow === "Revenue" && kind && !income) return { draft, what: `${kind.item} is for money spent, and this is money that came in, so nothing changed. If it was spent, say "it was spent on ${kind.item}".` };
  if (draft.flow === "Spending" && income && !kind) return { draft, what: `${income} is for money that came in, and this is money spent, so nothing changed. If it came in, say "it was income from ${income}".` };
  return null;
}

/** Whether a reply is about the side of the ledger a card is on, as `otherSide` reads it. */
export function changesSide(draft: Draft, said: string, reference: ReferenceLists): boolean {
  return !NOT_HERE.test(said) && !/\d/.test(said) && said.length <= 90 && otherSide(draft, said.trim().replace(/\s+/g, " "), reference) !== null;
}

interface Named {
  readonly side: "from" | "to" | "";
  readonly name: string;
}

export function readCardFix(draft: Draft, text: string, reference: ReferenceLists, asOf: IsoDate, itemFor: (said: string) => string): Amendment | null {
  const said = text.trim().replace(/[\u2018\u2019`]/g, "'").replace(/\s+/g, " ");
  if (!said || said.length > 110 || COUNTS.test(said) || draft.debtId) return null;
  if (draft.flow !== "Spending" && draft.flow !== "Revenue" && draft.flow !== "Transfer") return null;
  const transfer = draft.flow === "Transfer";
  const both = transfer && draft.fromWallet.trim() !== "" && draft.toWallet.trim() !== "";
  const turned = { ...draft, fromWallet: draft.toWallet, toWallet: draft.fromWallet };
  if (SWAP.test(said)) return both ? { draft: turned, what: `From ${turned.fromWallet} to ${turned.toWallet} instead.` } : null;
  if (NOT_HERE.test(said)) return null;

  const accounts = [...reference.wallets, ...reference.savings];
  const account = accountPattern(accounts);
  const nameOf = (words: string): string => matchExact(words, accounts) || (accounts.find((a) => a.replace(/\([^)]*\)/g, " ").trim().toLowerCase() === words.trim().toLowerCase()) ?? "");
  let next: Draft = draft;
  const what: string[] = [];
  let kinds = 0;
  let rest = ` ${said} `;

  const side = otherSide(draft, said, reference);
  if (side) return side;

  /* "It was a transfer to Wallet A", on something read as bought. */
  if (draft.flow === "Spending" && account) {
    const moved = new RegExp(String.raw`${LEAD}(?:an?\s+)?(?:transfer(?:red)?|moved?|sent|deposit(?:ed)?)\s+(?:it\s+|that\s+)?(?:to|into|in)\s+(?:my\s+|the\s+)?(${account})(?:\s+from\s+(?:my\s+|the\s+)?(${account}))?\s*(?:please|pls)?\s*[.!]*$`, "i").exec(said);
    const to = nameOf(moved?.[1] ?? "");
    const from = moved?.[2] ? nameOf(moved[2]) : draft.fromWallet !== to ? draft.fromWallet : "";
    if (to && to !== from) return { draft: { ...draft, flow: "Transfer", category: "Transfer", item: "", status: "Transferred", fromWallet: from, toWallet: to }, what: `A transfer${from ? ` from ${from}` : ""} to ${to} instead.` };
  }

  // What it is not: said to be sure, and never a value to give it.
  const values = [account, draft.item.trim() ? draft.item.trim().replace(/[^A-Za-z0-9]+/g, "[^A-Za-z0-9]+") : "", N].filter(Boolean).join("|");
  const before = rest;
  rest = rest.replace(new RegExp(String.raw`,?\s*\b(?:(?:and|but)\s+)?(?:not|instead\s+of|rather\s+than|hindi)\s+(?:from\s+|in\s+|into\s+|to\s+|using\s+|with\s+)?(?:my\s+|the\s+)?(?:${values})(?![\w])`, "gi"), " ");

  // Said against what it is, so no other reader has to guess which of the two is meant.
  if (rest !== before) kinds += 1;
  const denied = accountDenied(said, accounts);

  // The fee.
  const fee = takeFee(rest);
  if (fee) {
    const value = fee.fee;
    if (draft.flow === "Revenue" && value > 0) return { draft, what: "Money that came in has no fee of its own here, so nothing changed. Put in what reached the account." };
    if (value === 0 && draft.fee === 0) what.push("It has no fee already.");
    else what.push(value > 0 ? `Fee set to PHP ${formatMoney(value).replace("₱", "")}.` : "Fee taken off.");
    next = { ...next, fee: value };
    rest = fee.rest;
    kinds += value === 0 ? 2 : 1;
  }

  // The day.
  const day = /\b(?:yesterday|kahapon)\b/i.test(rest) ? addDays(asOf, -1) : /\b(?:today|ngayon)\b/i.test(rest) ? asOf : (dayFromWords(rest, asOf) ?? monthDayIn(rest, asOf));
  if (day) {
    if (day > asOf) return null;
    next = { ...next, date: day };
    what.push(`Dated ${formatMedium(day)}.`);
    rest = withoutDate(rest).replace(/\b(?:yesterday|kahapon|today|ngayon|kanina|kagabi|noong|nung)\b/gi, " ");
    kinds += 1;
  }

  // The accounts, each with the side it was said on.
  const named: Named[] = [];
  if (account) {
    const at = new RegExp(String.raw`(?:\b(from|out\s+of|using|via|thru|through|with|by|galing(?:\s+sa)?|in|into|to|onto|on|papunta(?:\s+sa)?|papuntang)\s+)?(?:\b(?:my|the|own)\s+)*\b(${account})(?![\w])(?:\s+(?:account|wallet)\b)?`, "gi");
    rest = rest.replace(at, (whole: string, prep: string | undefined, words: string) => {
      const name = nameOf(words.replace(/[^A-Za-z0-9()]+/g, " ").trim()) || nameOf(words);
      if (!name) return whole;
      named.push({ name, side: !prep ? "" : /^(?:from|out|using|via|thru|through|with|by|galing)/i.test(prep) ? "from" : "to" });
      return " ";
    });
  }
  if (named.length > 2) return null;
  if (named.length > 0) {
    if (transfer) {
      let from = named.find((n) => n.side === "from")?.name ?? "";
      let to = named.find((n) => n.side === "to")?.name ?? "";
      const bare = named.filter((n) => n.side === "").map((n) => n.name);
      if (bare.length === 2) [from, to] = [bare[0]!, bare[1]!];
      else if (bare.length === 1) {
        if (named.length === 2 && to && !from) from = bare[0]!;
        else if (named.length === 2 && from && !to) to = bare[0]!;
        else if (named.length === 1 && ((draft.fromWallet.trim() && !draft.toWallet.trim()) || (denied && denied === draft.toWallet))) to = bare[0]!;
        else from = bare[0]!;
      }
      if (named.length === 2 && (!from || !to || from === to)) return null;
      const was = next;
      next = { ...next, ...(from ? { fromWallet: from } : {}), ...(to ? { toWallet: to, sentOut: false } : {}) };
      // "To cash" on one that is out of Cash is the same two, the other way.
      if (next.fromWallet === next.toWallet) next = { ...next, fromWallet: from ? from : was.toWallet, toWallet: to ? to : was.fromWallet };
      what.push(from && to ? `From ${from} to ${to} instead.` : next.fromWallet !== was.fromWallet && next.toWallet !== was.toWallet ? `From ${next.fromWallet} to ${next.toWallet} instead.` : from ? `From ${from} instead.` : `To ${to} instead.`);
      kinds += 2;
    } else {
      const now = draft.flow === "Revenue" ? draft.toWallet : draft.fromWallet;
      const others = [...new Set(named.map((n) => n.name))].filter((n) => n !== now);
      if (others.length > 1) return null;
      const name = others[0] ?? named[0]!.name;
      next = draft.flow === "Revenue" ? { ...next, toWallet: name } : { ...next, fromWallet: name };
      what.push(`${draft.flow === "Revenue" ? "Into" : "From"} ${name} instead.`);
      kinds += named.length > 1 ? 2 : 1;
    }
  }

  // The figure: said, added, taken off, doubled or halved.
  const amount: Centavos | null = draft.amount;
  const worked = (value: Centavos, how: string): boolean => {
    if (value <= 0) return false;
    next = { ...next, amount: value };
    what.push(how);
    kinds += 2;
    return true;
  };
  const twice = /\b(?:double(?:\s+(?:it|that))?|doubled|times\s+(?:2|two)|twice(?:\s+(?:it|that))?)\b|(?<!\w)(?:x\s?2|2\s?x)(?!\w)/i.exec(rest);
  const half = /\b(?:half(?:\s+of\s+(?:it|that))?|halve(?:\s+(?:it|that))?|divided?\s+(?:it\s+)?by\s+(?:2|two)|kalahati(?:\s+lang)?)\b/i.exec(rest);
  if (twice || half) {
    if (amount === null || (half && amount % 2 !== 0)) return null;
    const value = twice ? amount * 2 : amount / 2;
    if (!worked(value, `${twice ? "Doubled" : "Halved"}, from ${formatMoney(amount)} to ${formatMoney(value)}.`)) return null;
    rest = rest.replace((twice ?? half)![0], " ");
  } else {
    const up = new RegExp(String.raw`(?:\b(?:add|plus|increase(?:d)?\s+(?:it\s+)?by|dagdag(?:an)?(?:\s+(?:mo|ng|pa))*)\s+|\+\s*)(?:an?\s+)?(?:extra\s+)?(${N})(?:\s+(?:more|extra|pa))?|(${N})\s+(?:more|extra)\b`, "i").exec(rest);
    const down = up ? null : new RegExp(String.raw`(?:\b(?:minus|less|subtract|deduct|lower(?:ed)?\s+(?:it\s+)?by|bawas(?:an)?(?:\s+(?:mo|ng|pa))*|take\s+(?:off|away))\s+|(?<=\s)[-\u2212]\s*)(${N})|(${N})\s+(?:less|off)\b`, "i").exec(rest);
    const by = up ? readMoney(up[1] ?? up[2] ?? "") : down ? readMoney(down[1] ?? down[2] ?? "") : null;
    if ((up || down) && (by === null || amount === null)) return null;
    if (by !== null && amount !== null) {
      // "Add 50 load" is another thing bought.
      if (up && rest.replace(up[0], " ").replace(FILLER, " ").replace(/[^\p{L}\p{N}]+/gu, "") !== "") return null;
      const value = up ? amount + by : amount - by;
      if (!worked(value, `${formatMoney(by)} ${up ? "added" : "taken off"}, from ${formatMoney(amount)} to ${formatMoney(value)}.`)) return null;
      rest = rest.replace((up ?? down)![0], " ");
    } else {
      const figures = [...rest.matchAll(new RegExp(String.raw`(?<![\w.,])${N}(?![\w%]|\s*(?:st|nd|rd|th)\b)`, "gi"))];
      if (figures.length > 0) {
        const values = figures.map((f) => readMoney(f[0].trim()));
        if (values.some((v) => v === null || v <= 0)) return null;
        // "From 120 to 150": the one it is now, and the one it should be.
        const others = [...new Set(values as Centavos[])].filter((v) => v !== amount);
        if (others.length > 1 || (figures.length > 1 && others.length === values.length)) return null;
        const value = others[0] ?? (values[0] as Centavos);
        next = { ...next, amount: value };
        what.push("Amount changed.");
        for (const f of figures) rest = rest.replace(f[0], " ");
        if (figures.length > 1) rest = rest.replace(/\bfrom\b/i, " ");
        kinds += figures.length > 1 ? 2 : 1;
      }
    }
  }

  // The kind, and nothing after it.
  const left = rest.replace(FILLER, " ").replace(/[^\p{L}\p{N}&' -]+/gu, " ").replace(/\s+/g, " ").replace(/^[\s'-]+|[\s'-]+$/g, "");
  if (left) {
    const few = !transfer && left.split(" ").length <= 3;
    const item = few ? itemFor(left) : "";
    // "It was Water": a bill, or a subscription, moves the card to that list.
    const listed = few && !item && draft.flow === "Spending" ? kindNamed(left, reference) : null;
    if (listed && listed.category !== draft.category) {
      next = { ...next, category: listed.category, item: listed.item };
      what.push(`Item set to ${listed.item}, as a ${listed.category === "Bills" ? "bill" : listed.category === "Subscriptions" ? "subscription" : "kind of spending"}.`);
      return { draft: next, what: what.join(" ") };
    }
    if (!item) return null;
    const old = draft.description.trim().toLowerCase();
    next = { ...next, item, ...(old && old === draft.item.trim().toLowerCase() ? { description: left } : {}) };
    what.push(`${item} instead.`);
    kinds += 1;
  }
  return kinds > 1 ? { draft: next, what: what.join(" ") } : null;
}
