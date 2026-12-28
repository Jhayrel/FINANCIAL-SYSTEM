/**
 * A move between the owner's own accounts that is only being thought about:
 * "what if I move 5000 from Wallet B to savings", "how much will be left in
 * Wallet B if I send 1000 to cash", "can I transfer 3000 to savings".
 *
 * 23 December 2026 sweep: the first was answered "it fits" from all the
 * wallets together while Wallet B held PHP 3,917.26, and the others had no
 * answer without a model. The account it leaves is what decides; then, for
 * savings, whether the days ahead can spare it (`setAside.ts`).
 */
import { accountPattern } from "./betweenAccounts";
import { formatMedium } from "./dates";
import { formatMoney, type Centavos } from "./money";
import { readMovedAsk, type MovedLists, type MovedSide } from "./movedAsk";
import { sumIn } from "./plannerAsk";
import type { IsoDate } from "./types";

export interface IfMoved {
  readonly from: MovedSide | null;
  readonly to: MovedSide | null;
  readonly amount: Centavos;
  /** Asked for a yes or no ("can I", "is it ok to"), or only what it would come to. */
  readonly asks: "whether" | "what";
  /** The account the question is about, when it names one: "how much will Cash have". */
  readonly about: string | null;
}

const VERB = String.raw`(?:move|transfer|send|put|deposit|take|pull|add|withdraw)`;
const LEAD = String.raw`(?:(?:so|and|ok(?:ay)?|but|then|hey|hi)[\s,]+)*`;
const FEW = String.raw`(?:(?:still|safely|even|just|only|maybe)\s+)?`;
/** "Can I move", "should I transfer", "is it ok to send", "what if I put", "if I take", "after I transfer". */
const FRAMES = [
  new RegExp(String.raw`^${LEAD}(?:can|could|should|may)\s+(?:i|we)\s+${FEW}(?=${VERB}\b)`, "i"),
  new RegExp(String.raw`^${LEAD}(?:is|would|will)\s+(?:it|that)\s+(?:be\s+)?(?:still\s+)?(?:ok(?:ay)?|fine|safe|good|wise|smart|possible|alright|better|enough)\s+(?:to|if\s+(?:i|we))\s+${FEW}(?=${VERB}\b)`, "i"),
  new RegExp(String.raw`\b(?:what\s+if|if|when|once|after|kung|pag)\s+(?:i|we)\s+${FEW}(?=${VERB}\b)`, "i"),
];
/** What may stand around the move itself. Any other word, and it asks for something else. */
const AROUND = new Set(
  "what whats what's if how much many will would can could should i we be left remain remains remaining have has hold holds still enough is it that ok okay fine safe good wise in my the money to do does then after there a so and but by leave balance new kung magkano ba lang po happens happen total my of".split(" "),
);

/** The move, when the message only asks about one; null for an order, a past move, or anything else. */
export function readIfMoved(text: string, lists: MovedLists): IfMoved | null {
  const t = text.trim().replace(/\s+/g, " ").replace(/[?!.\s]+$/, "");
  if (!t || /\n|#\s*\d/.test(text) || t.split(" ").length > 28) return null;
  // Every month is the months ahead (`monthsAhead.ts`), not one move.
  if (/\b(?:every|each|per|a)\s+(?:day|week|month|year|payday)\b|\b(?:daily|weekly|monthly|yearly|regularly)\b/i.test(t)) return null;
  const hit = FRAMES.map((f) => f.exec(t)).find((m) => m !== null);
  if (!hit) return null;
  const start = hit.index + hit[0].length;
  // The move ends where the question goes on: "if I send 2000 to cash, how much will be left".
  const rest = t.slice(start);
  const stop = /\s*(?:(?<!\d),|,(?!\d))\s*|\s+(?=(?:how\s+much|what|will|would|is\s+(?:it|that)|do\s+i|does|can\s+i|magkano)\b)/i.exec(rest);
  const clause = stop ? rest.slice(0, stop.index) : rest;
  const figures = clause.match(/\d[\d,]*(?:\.\d+)?/g) ?? [];
  const amount = figures.length === 1 ? sumIn(clause) : null;
  if (amount === null) return null;
  const said = clause
    .replace(/(?:₱|php\s*|p(?=\d))?\s*\d[\d,]*(?:\.\d+)?\s*(?:k\b|pesos?\b|php\b)?/i, " ")
    .replace(/\b(?:now|today|tonight|tomorrow|right\s+away|again)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  const sides = readMovedAsk(`how much did i ${said}`, lists);
  if (!sides || sides.when || (!sides.from && !sides.to)) return null;

  const names = [...lists.wallets, ...lists.savings];
  const around = `${t.slice(0, start)} ${stop ? rest.slice(stop.index) : ""}`;
  const about = names.filter((n) => new RegExp(String.raw`(?<![a-z0-9])${accountPattern([n])}(?![a-z0-9])`, "i").test(around)).sort((a, b) => b.length - a.length)[0];
  const words = around.replace(new RegExp(String.raw`(?<![a-z0-9])${accountPattern(names)}(?![a-z0-9])`, "gi"), " ").replace(new RegExp(String.raw`\b${VERB}\b`, "gi"), " ").toLowerCase().replace(/[^a-z' ]+/g, " ").split(" ").filter(Boolean);
  if (words.some((w) => !AROUND.has(w))) return null;
  // "How much will be left in Wallet B if I send 1000 to cash": Wallet B is the one it leaves.
  const from = sides.from ?? (about && !sides.to?.accounts.includes(about) ? { name: about, accounts: [about] } : null);
  const whether = FRAMES[0]!.test(t) || FRAMES[1]!.test(t) || /\benough\b|\b(?:is|would|will)\s+(?:it|that)\s+(?:be\s+)?(?:ok(?:ay)?|fine|safe|good|wise)\b/i.test(t);
  return { from, to: sides.to, amount, asks: whether ? "whether" : "what", about: about ?? null };
}

/** The question said whole again, as the reader above takes it. */
export const ifMovedQuestion = (a: IfMoved): string => {
  const side = (s: MovedSide): string => (s.all === "wallets" ? "my wallets" : s.name);
  return `${a.asks === "whether" ? "can I" : "what if I"} transfer ${plain(a.amount)}${a.from ? ` from ${side(a.from)}` : ""}${a.to ? ` to ${side(a.to)}` : ""}`;
};

/** "From Wallet B?", "and 5000?", "to Reserve instead": the same move with one part of it changed. Null for anything else. */
export function ifMovedAgain(said: string, ask: IfMoved, lists: MovedLists): IfMoved | null {
  let t = said.trim().replace(/\s+/g, " ").replace(/[?!.\s]+$/, "").replace(/^(?:(?:and|or|but|so|ok(?:ay)?|then|what\s+(?:about|if)|how\s+about|if|it'?s|maybe|only|just|say)\s+)+/i, "").replace(/\s+(?:instead|then|only|nalang|na\s+lang)$/i, "");
  if (!t || t.length > 60) return null;
  let next = ask;
  const money = /^(?:₱|php\s*)?\d[\d,]*(?:\.\d+)?\s*k?(?:\s+pesos?)?(?=\s|$)/i.exec(t);
  if (money) {
    const amount = sumIn(money[0]);
    if (amount === null) return null;
    next = { ...next, amount };
    t = t.slice(money[0].length).trim();
  }
  const names = [...lists.wallets, ...lists.savings];
  const re = new RegExp(String.raw`^(?:(from|out\s+of|to|into|in)\s+)?(?:my\s+)?(${accountPattern(names)})(?![a-z0-9])\s*`, "i");
  while (t) {
    const m = re.exec(t);
    if (!m) return null;
    const name = names.filter((n) => new RegExp(String.raw`^${accountPattern([n])}$`, "i").test(m[2]!)).sort((a, b) => b.length - a.length)[0];
    if (!name) return null;
    const side: MovedSide = { name, accounts: [name] };
    // With no "from" or "to", an account is the one it would leave.
    next = /^(?:to|into|in)$/i.test(m[1] ?? "") ? { ...next, to: side } : { ...next, from: side };
    t = t.slice(m[0].length);
  }
  if (ifMovedQuestion(next) === ifMovedQuestion(ask) || (next.from && next.to && next.from.accounts.some((a) => next.to!.accounts.includes(a)))) return null;
  return { ...next, about: null };
}

export interface IfMovedFacts {
  readonly holds: (account: string) => Centavos;
  readonly wallets: readonly string[];
  readonly savings: readonly string[];
  /** Safe to spend now, and what of it can be set aside with a usual day kept for each day ahead. */
  readonly safe: Centavos;
  /** Below zero when the wallets are short of what is due. */
  readonly free?: Centavos | undefined;
  readonly spare: Centavos;
  readonly until: IsoDate;
  /** The fee the last move between the two had, when it had one. */
  readonly fee: Centavos;
}

const joined = (l: readonly string[]): string => (l.length < 2 ? (l[0] ?? "") : `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}`);

/** What it comes to, and a button for each way it can be made: one when both accounts are known, one for each account still to choose from. */
export function ifMovedWords(ask: IfMoved, f: IfMovedFacts): { readonly words: string; readonly makes: readonly { readonly label: string; readonly words: string }[] } {
  const { from, to, amount } = ask;
  const sum = formatMoney(amount);
  const isSaved = (side: MovedSide): boolean => side.accounts.every((a) => f.savings.includes(a));
  const source = from?.accounts.length === 1 ? from.accounts[0]! : null;
  const target = to?.accounts.length === 1 ? to.accounts[0]! : null;
  const intoSavings = to !== null && isSaved(to) && !(from && isSaved(from));
  const outOfSavings = from !== null && isSaved(from) && !(to && isSaved(to));

  /** What it does to the days ahead. A move between two wallets, or two savings accounts, changes nothing there. */
  const after = f.safe - amount;
  const days = formatMedium(f.until);
  const effect = intoSavings
    ? amount <= f.spare
      ? `The days until ${days} can take it: up to ${formatMoney(f.spare)} can be set aside and still leave a usual day for each. Safe to spend goes from ${formatMoney(f.safe)} to ${formatMoney(after)}.`
      : after >= 0
        ? `It makes the days until ${days} tighter than usual: safe to spend goes from ${formatMoney(f.safe)} to ${formatMoney(after)}, and only ${formatMoney(f.spare)} of it is spare.`
        : `What falls due until ${days} needs ${formatMoney(-after)} of it: safe to spend is ${formatMoney(f.safe)}.`
    : outOfSavings
      ? `It counts as money to spend from then on: safe to spend goes from ${formatMoney(f.safe)} to ${formatMoney(Math.max(0, (f.safe > 0 ? f.safe : (f.free ?? f.safe)) + amount))}.${f.safe <= 0 && (f.free ?? 0) < 0 ? ` Your wallets are ${formatMoney(-(f.free ?? 0))} short of what is due, so that is covered first.` : ""}`
      : from && to && isSaved(from)
        ? "It stays savings, so what is safe to spend stays the same."
        : to && !intoSavings
          ? `It stays yours to spend, so what is safe to spend stays the same: ${formatMoney(f.safe)}.`
          : "";
  const fee = f.fee > 0 && source && target ? `The last move from ${source} to ${target} had a ${formatMoney(f.fee)} fee, which comes out on top.` : "";
  const verdict = ask.asks === "what" ? "" : intoSavings && after < 0 ? "**Better not.** " : intoSavings && amount > f.spare ? "**You can, but it is tight.** " : "**Yes.** ";
  const waysFor = (froms: readonly string[]): { label: string; words: string }[] => {
    const tos = to?.accounts.filter((a) => !froms.includes(a)) ?? [];
    // Three to choose from is a row of buttons; more than that is a question better typed.
    if (froms.length * tos.length > 3 || (froms.length > 1 && tos.length > 1)) return [];
    return froms.flatMap((a) => tos.map((b) => ({ label: froms.length > 1 ? `From ${a}` : tos.length > 1 ? `To ${b}` : intoSavings && after < 0 ? "Make it anyway" : "Make this transfer", words: `transfer ${plain(amount)} from ${a} to ${b}` })));
  };
  const enough = (names: readonly string[]): string[] => names.filter((n) => f.holds(n) >= amount && !to?.accounts.includes(n));

  // No one account said to be the source: which of them could be.
  if (!source) {
    const pool = from ? from.accounts : intoSavings || !to ? f.wallets : [...f.wallets, ...f.savings];
    const can = enough(pool);
    if (can.length === 0) {
      const best = [...pool].filter((n) => !to?.accounts.includes(n)).sort((a, b) => f.holds(b) - f.holds(a))[0];
      return { words: `**No one account holds ${sum}.**${best ? ` The most is in ${best}: ${formatMoney(f.holds(best))}.` : ""}`, makes: [] };
    }
    const where = `${joined(can.map((n) => `${n} (${formatMoney(f.holds(n))})`))} ${can.length === 1 ? "holds" : "each hold"} enough for ${sum}.`;
    return { words: [`${verdict}${where}`, target ? `${target} would hold ${formatMoney(f.holds(target) + amount)}.` : "", intoSavings ? effect : ""].filter(Boolean).join(" "), makes: waysFor(can) };
  }

  const held = f.holds(source);
  if (held < amount) {
    const others = enough(isSaved(from!) ? f.savings : f.wallets).filter((n) => n !== source);
    return {
      words: [
        `**${ask.asks === "whether" ? "No: " : ""}${source} holds ${formatMoney(held)}, ${formatMoney(amount - held)} short of ${sum}.**`,
        held > 0 ? `The most that can leave it is ${formatMoney(held)}.` : "It is below zero or empty, so an entry may be missing or have the wrong wallet.",
        others.length > 0 ? `${joined(others.map((n) => `${n} (${formatMoney(f.holds(n))})`))} ${others.length === 1 ? "holds" : "each hold"} enough.` : "",
      ].filter(Boolean).join(" "),
      makes: [],
    };
  }
  // The one they asked about first.
  const each = [{ name: source, holds: held - amount }, ...(target ? [{ name: target, holds: f.holds(target) + amount }] : [])].sort((a, b) => Number(b.name === ask.about) - Number(a.name === ask.about));
  const first = `${each[0]!.name} would hold ${formatMoney(each[0]!.holds)}`;
  const lead = `${verdict ? first : `**${first}**`}${each[1] ? `, and ${each[1].name} ${formatMoney(each[1].holds)}` : ""}.`;
  return { words: [`${verdict}${lead}`, effect, fee].filter(Boolean).join(" "), makes: waysFor([source]) };
}

/** "3000" or "85.50", as it is typed. */
const plain = (c: Centavos): string => (c % 100 === 0 ? String(c / 100) : `${Math.trunc(c / 100)}.${String(c % 100).padStart(2, "0")}`);
