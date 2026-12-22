/**
 * "Bought a laptop 12000 in 6 monthly installments", "2000 a month for 6
 * months for a laptop": one plan for each payment, on one card.
 *
 * Asked for on 22 December 2026 ("Finish all like all"). Each payment is an
 * ordinary plan, so it is paid, moved or skipped by itself, and safe to spend
 * holds each one back in its own month. The money has not left, so nothing is
 * entered. No interest is ever worked out: a plan with interest is asked for
 * what is paid each month, which is the figure the shop gives.
 */
import { daysInMonth, MONTH_NAMES } from "./dates";
import { formatMoney, type Centavos } from "./money";
import { readMoney } from "./proposal";
import type { IsoDate } from "./types";

export type InstalmentAsk =
  | { readonly kind: "plan"; readonly title: string; readonly payments: readonly { readonly due: IsoDate; readonly amount: Centavos }[]; readonly total: Centavos; readonly down: Centavos; readonly firstSaid: boolean }
  | { readonly kind: "ask"; readonly text: string };

const COUNT_WORDS: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, eighteen: 18, "twenty-four": 24 };
const N = `(\\d{1,2}|${Object.keys(COUNT_WORDS).join("|")})`;
const FIG = "(?:₱|php\\s*)?(\\d[\\d,]*(?:\\.\\d{1,2})?k?)(?:\\s*pesos?)?";
const INSTAL = "(?:installments?|instalments?|hulugan|hulog)";
const count = (w: string | undefined): number => (w ? (COUNT_WORDS[w.toLowerCase()] ?? Number(w)) : 0);
/** More than this at once is a loan, which Debt keeps better. */
const MOST = 24;

const EACH = new RegExp(`${FIG}\\s*(?:a|per|every|each|/|kada|monthly)\\s*(?:month|buwan)?\\b[^.?!]{0,30}?\\b(?:for|over|x)\\s+${N}\\s*(?:months?|buwan|${INSTAL})\\b`, "i");
const OVER = [
  new RegExp(`\\b(?:in|over|for|on|via|by|with)\\s+(?:an?\\s+)?${N}[\\s-]*(?:months?[\\s-]*(?:of\\s+)?|monthly\\s+|equal\\s+(?:monthly\\s+)?)?(?:${INSTAL}|(?:monthly\\s+)?payments)\\b`, "i"),
  new RegExp(`\\b(?:payable|to\\s+pay|paying\\s+it|pay(?:ing)?\\s+off|spread|split|divided|${INSTAL})\\s+(?:monthly\\s+)?(?:in|over|for|across|into)\\s+${N}\\s*(?:months?|buwan)\\b`, "i"),
  new RegExp(`\\b${N}[\\s-]*(?:months?|buwan)\\s*(?:to\\s+pay|${INSTAL}|plan\\s+to\\s+pay)\\b`, "i"),
  new RegExp(`\\b${N}\\s+(?:monthly\\s+)?${INSTAL}\\b`, "i"),
];
const NOT_THIS =
  /\b(?:what\s+if|how\s+much|how\s+many|can\s+i|should\s+i|could\s+i|afford|better|worth|loan|loans|borrow\w*|lend|lent|lender|credit|utang|debt|owe[sd]?|salary|sweldo|income|earn\w*|receiv\w*|save|saving|savings|ipon|deposit|allocat\w*|budget|already\s+paid|last\s+(?:installment|instalment|payment)|(?:1st|2nd|3rd|\d+th|first|second|third|fourth|fifth|final)\s+(?:monthly\s+)?(?:installment|instalment|payment|hulog)\s+(?:of|for|on))\b/i;

const MONTH = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const START = new RegExp(`\\b(?:start(?:ing|s)?|from|beginning|begin(?:s)?|first\\s+(?:payment|one)(?:\\s+(?:is|on|in))?)\\s+(?:on\\s+|in\\s+|this\\s+|next\\s+)?(today|now|month|${MONTH})\\b\\.?(?:\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?!\\d))?`, "i");
const DAY = /\b(?:every|each|on)\s+(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)\b/i;

const on = (y: number, m: number, d: number): IsoDate => `${y}-${String(m).padStart(2, "0")}-${String(Math.min(d, daysInMonth(y, m))).padStart(2, "0")}`;

export function readInstalments(said: string, asOf: IsoDate, accounts: readonly string[] = []): InstalmentAsk | null {
  const t = said.trim();
  if (!t || /\n/.test(t) || t.split(/\s+/).length > 30 || /\?\s*$/.test(t) || NOT_THIS.test(t)) return null;

  const each = EACH.exec(t);
  const over = each ? null : (OVER.map((re) => re.exec(t)).find((m) => m !== null) ?? null);
  const hit = each ?? over;
  if (!hit) return null;
  const n = count(each ? each[2] : over?.[1]);
  if (n < 2) return null;
  let rest = `${t.slice(0, hit.index)} ${t.slice(hit.index + hit[0].length)}`;

  // The day it starts, and the day of the month: said, or the same day next month.
  const start = START.exec(rest);
  if (start) rest = rest.replace(start[0], " ");
  const dayOf = DAY.exec(rest);
  if (dayOf) rest = rest.replace(dayOf[0], " ");
  let y = Number(asOf.slice(0, 4));
  let m = Number(asOf.slice(5, 7));
  let d = Number(asOf.slice(8, 10));
  const word = start?.[1]?.toLowerCase();
  if (word && word !== "today" && word !== "now" && word !== "month") {
    const i = MONTH_NAMES.findIndex((name) => name.toLowerCase().startsWith(word.slice(0, 3))) + 1;
    if (i < m) y += 1;
    m = i;
  } else if (word === "month" ? /\bnext\b/i.test(start?.[0] ?? "") : word === undefined) {
    m += 1;
  }
  const dayWanted = Number(start?.[2] ?? dayOf?.[1] ?? 0);
  if (dayWanted >= 1 && dayWanted <= 31) d = dayWanted;
  // "Every 15th", with this month's 15th still ahead, starts this month.
  if (dayWanted && !start && dayWanted > Number(asOf.slice(8, 10))) m -= 1;

  const downM = new RegExp(`(?:\\b(?:with|and|plus|less|after)\\s+)?(?:an?\\s+)?${FIG}\\s+(?:as\\s+)?(?:down(?:\\s*payment)?|dp|upfront)\\b|\\b(?:down(?:\\s*payment)?|dp)\\s*(?:of|is|was|:)?\\s*${FIG}`, "i").exec(rest);
  if (downM) rest = rest.replace(downM[0], " ");
  const down = readMoney(downM?.[1] ?? downM?.[2] ?? "") ?? 0;

  const fig = new RegExp(FIG, "gi");
  const percent = /\d\s*%|\binterest\b|\badd[\s-]?on\b/i.test(rest);
  const figures = [...rest.replace(/\d+(?:\.\d+)?\s*%/g, " ").matchAll(fig)];
  if (each ? figures.length > 1 : figures.length > 1) return null;

  const title = titleOf(rest.replace(/\d+(?:\.\d+)?\s*%(?:\s*interest)?/g, " ").replace(fig, " "), accounts);
  const name = title || "It";
  if (percent && !each) return { kind: "ask", text: `How much is paid each month, with the interest in it? Say it like "${title ? title.toLowerCase() : "laptop"} 2,150 a month for ${n} months", and I make a plan for each payment. The rate alone does not say how the shop works it out, so I do not guess.` };
  if (n > MOST) return { kind: "ask", text: `${n} payments is more than the ${MOST} I plan at once. For something that long, keep it as a debt line: say "borrowed" with the amount and who from, and set its monthly payment on Debt.` };

  const monthly = each ? (readMoney(each[1] ?? "") ?? 0) : 0;
  const price = figures[0] ? (readMoney(figures[0][1] ?? "") ?? 0) : 0;
  if (!each && price === 0) return { kind: "ask", text: `How much is ${title ? `the ${title.toLowerCase()}` : "it"} in all? Say it like "${title ? title.toLowerCase() : "laptop"} 12,000 in ${n} installments".` };
  if (!title) return { kind: "ask", text: `What is it for? Say it like "laptop ${each ? `${formatMoney(monthly).replace(/[^\d.,]/g, "").replace(/\.00$/, "")} a month for ${n} months` : `${formatMoney(price).replace(/[^\d.,]/g, "").replace(/\.00$/, "")} in ${n} installments`}".` };
  if (!each && down >= price) return { kind: "ask", text: `${formatMoney(down)} down covers all of ${formatMoney(price)}, so nothing is left to plan. Which figure is the full price?` };
  // Both said: they must agree, or one of them is not what it looks like.
  if (each && price > 0 && price - down !== monthly * n) {
    return { kind: "ask", text: `${n} payments of ${formatMoney(monthly)} come to ${formatMoney(monthly * n)}, and you also said ${formatMoney(price)}. Which is right? Say only the monthly one, like "${name.toLowerCase()} ${monthly / 100} a month for ${n} months", if the difference is interest.` };
  }

  const owed = each ? monthly * n : price - down;
  const share = each ? monthly : Math.floor(owed / n);
  if (share <= 0) return null;
  const payments = Array.from({ length: n }, (_, i) => {
    const at = m - 1 + i;
    // An odd centavo goes on the last one, so the payments add up to exactly what is owed.
    return { due: on(y + Math.floor(at / 12), (at % 12) + 1, d), amount: i === n - 1 ? owed - share * (n - 1) : share };
  });
  return { kind: "plan", title, payments, total: owed, down, firstSaid: Boolean(start ?? dayOf) };
}

function titleOf(rest: string, accounts: readonly string[]): string {
  let t = ` ${rest} `;
  for (const a of [...accounts].sort((x, z) => z.length - x.length)) t = t.replace(new RegExp(`\\b(?:from|via|using|with|through|sa)\\s+(?:my\\s+)?${a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i"), " ");
  t = t
    .replace(/\b(?:i'?m|i'?ll|i'?ve|i|we|will|am|going\s+to|gonna|please|pls|plan(?:ned|ning)?|add|make|set\s+up|bought|buy(?:ing)?|got|get(?:ting)?|ordered|purchased?|paid|pay(?:ing|able)?|bumili|binili|bayad|it|worth|each|total|price|cost(?:s|ing)?|monthly|months?|today|now|(?:to|on)\s+the\s+planner)\b/gi, " ")
    .replace(new RegExp(`\\b${INSTAL}\\b`, "gi"), " ")
    .replace(/[₱,.:;!]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:(?:for|of|on|the|my|a|an|some|new\s+(?=a\s)|in|at|with|and|to)\s+)+/i, "")
    .replace(/(?:\s+(?:for|of|on|the|my|a|an|in|at|with|and|to|by|over))+$/i, "")
    .trim();
  if (/^(?:for|of|on|the|my|a|an|in|at|with|and|to|by|over)$/i.test(t)) t = "";
  return t ? t[0]!.toUpperCase() + t.slice(1) : "";
}

/** "Laptop, 2 of 6": which payment it is, in the plan's own name. */
export const paymentTitle = (title: string, i: number, n: number): string => `${title}, ${i + 1} of ${n}`;
