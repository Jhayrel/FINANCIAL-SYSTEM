/**
 * A thing to buy by a day, under their own conditions: no borrowing, one
 * account left alone, one kind never cut, and what one missed income does.
 *
 * "A 45,000 laptop by the end of June without borrowing, without touching my
 * savings bank and without cutting food ... what happens if my pay skips one
 * month" (the owner's test, 28 December 2026) was answered with the savings
 * account counted in, by the reader of prices.
 */

import { daysInMonth, formatMedium, MONTH_NAMES } from "./dates";
import { formatMoney, parseAmount, type Centavos } from "./money";
import type { IsoDate } from "./types";

export interface GoalAsk {
  readonly what: string;
  readonly amount: Centavos;
  readonly by: IsoDate;
  readonly noBorrow: boolean;
  /** Accounts that stay as they are. */
  readonly keep: readonly string[];
  /** Kinds that are never cut. */
  readonly whole: readonly string[];
  /** The income that might skip a month. */
  readonly skips: string | null;
}

const escaped = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const NOT = String.raw`(?:without|not|never|no|don'?t|do\s+not|dont)`;

export function readGoalUnder(text: string, asOf: IsoDate, lists: { readonly accounts: readonly string[]; readonly kinds: readonly string[]; readonly incomes: readonly string[] }): GoalAsk | null {
  const noBorrow = new RegExp(String.raw`\b${NOT}\s+(?:any\s+)?(?:borrow(?:ing)?|loans?|debt|credit)\b`, "i").test(text);
  const spared = [...text.matchAll(new RegExp(String.raw`\b${NOT}\s+(?:touch(?:ing)?|us(?:e|ing)|cut(?:ting)?|reduc(?:e|ing)|spend(?:ing)?\s+less\s+on|mov(?:e|ing))\s+(?:my\s+|on\s+|down\s+on\s+)*([^,.?!]{2,40})`, "gi"))].map((m) => m[1] ?? "");
  // "Maya Bank" is the account "Maya Bank (Personal savings)": its own words, without what is in brackets.
  const bare = (name: string): string => name.replace(/\s*\([^)]*\)/g, "").trim();
  const inSpared = (name: string): boolean => name.length > 2 && spared.some((s) => new RegExp(`\\b${escaped(bare(name))}\\b`, "i").test(s));
  const accounts = lists.accounts.filter(inSpared);
  // The longest name that was said: "Maya Bank" spares the bank, not the wallet called Maya.
  const keep = accounts.filter((a) => !accounts.some((b) => b !== a && bare(b).toLowerCase().startsWith(`${bare(a).toLowerCase()} `)));
  const whole = lists.kinds.filter(inSpared);
  const skips = lists.incomes.find((n) => new RegExp(String.raw`\b${escaped((n.split(/\s+/)[0] ?? n).length > 3 ? n.split(/\s+/)[0]! : n)}\b[^,.?!]{0,24}\b(?:skips?|miss(?:es)?|does\s*n[o']?t\s+(?:pay|come)|is\s+(?:late|gone))\b`, "i").test(text)) ?? null;
  if ([noBorrow, keep.length > 0, whole.length > 0, skips !== null].filter(Boolean).length < 2) return null;
  const said = /(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d{4,}(?:\.\d{1,2})?|\d+(?=k\b))(k?)\b(?:\s*(?:pesos?|php))?(?:\s+(?:for\s+)?(?:an?\s+|the\s+|my\s+)?(?:new\s+)?([a-z][a-z-]{2,20}(?:\s+(?!by\b|before\b|in\b|until\b|without\b|on\b)[a-z]{3,16})?))?/i.exec(text);
  const read = said ? parseAmount(said[1]!) : null;
  if (!said || read === null) return null;
  const amount = /k/i.test(said[2] ?? "") ? read * 1000 : read;
  const at = MONTH_NAMES.findIndex((n, i) => new RegExp(i === 4 ? String.raw`\b(?:by|before|in|of|until)\s+may\b` : `\\b${n}\\b`, "i").test(text));
  if (at < 0 || amount <= 0) return null;
  const m = Number(asOf.slice(5, 7));
  const year = Number(/\b(20\d{2})\b/.exec(text.replace(said[0], " "))?.[1] ?? Number(asOf.slice(0, 4)) + (at + 1 <= m ? 1 : 0));
  const early = new RegExp(String.raw`\bbefore\s+${MONTH_NAMES[at]}\b`, "i").test(text);
  const [y, mm] = early ? (at === 0 ? [year - 1, 12] : [year, at]) : [year, at + 1];
  const by = `${y}-${String(mm).padStart(2, "0")}-${daysInMonth(y, mm)}` as IsoDate;
  return by <= asOf ? null : { what: said[3] && !/^(?:by|and|without|pesos?)$/i.test(said[3]) ? said[3].trim() : "it", amount, by, noBorrow, keep, whole, skips };
}

export interface GoalMonth {
  /** What really came in and went out, a month, over the last six whole months. */
  readonly income: Centavos;
  readonly costs: Centavos;
  /** What a month with nothing out of the ordinary leaves. */
  readonly calm: Centavos;
  /** Each kind at its average month, bills and debts left out: they cannot be cut. */
  readonly kinds: readonly { readonly name: string; readonly amount: Centavos; readonly want: boolean }[];
  /** What the income that might skip usually brings in a month. */
  readonly skipped: Centavos;
}

/** What to take from each kind so the month frees `gap`: a want can go to nothing, anything else to half at most, and a kind they said to leave whole is never touched. */
export function cutsFor(gap: Centavos, kinds: GoalMonth["kinds"], whole: readonly string[]): { readonly cuts: readonly { readonly name: string; readonly from: Centavos; readonly to: Centavos }[]; readonly still: Centavos } {
  let need = gap;
  const cuts: { name: string; from: Centavos; to: Centavos }[] = [];
  for (const k of [...kinds].filter((x) => x.amount > 0 && !whole.includes(x.name)).sort((a, b) => Number(b.want) - Number(a.want) || b.amount - a.amount)) {
    if (need <= 0) break;
    const off = Math.min(k.want ? k.amount : Math.floor(k.amount / 2), need);
    cuts.push({ name: k.name, from: k.amount, to: k.amount - off });
    need -= off;
  }
  return { cuts, still: Math.max(0, need) };
}

export function goalUnderWords(ask: GoalAsk, usual: GoalMonth, asOf: IsoDate, now: { readonly wallets: Centavos; readonly owed: Centavos }): string {
  const months = (Number(ask.by.slice(0, 4)) - Number(asOf.slice(0, 4))) * 12 + Number(ask.by.slice(5, 7)) - Number(asOf.slice(5, 7)) || 1;
  const each = Math.ceil(ask.amount / months);
  const spare = usual.income - usual.costs;
  const gap = Math.max(0, each - Math.max(0, spare)) + (spare < 0 ? -spare : 0);
  const { cuts, still } = cutsFor(gap, usual.kinds, ask.whole);
  const thing = ask.what === "it" ? "It" : `The ${ask.what}`;
  const head =
    gap === 0
      ? `**Yes, possible by ${formatMedium(ask.by)}, with nothing cut.** ${thing} takes ${formatMoney(each)} a month for ${months} ${months === 1 ? "month" : "months"}, and your last six months left ${formatMoney(spare)} each on average.`
      : still === 0
        ? `**Possible by ${formatMedium(ask.by)}, but only by spending ${formatMoney(gap)} a month less than you have been.** ${thing} takes ${formatMoney(each)} a month for ${months} ${months === 1 ? "month" : "months"}, and your last six months ${spare > 0 ? `left ${formatMoney(spare)} each on average` : spare < 0 ? `went over by ${formatMoney(-spare)} each on average` : "left nothing"}.`
        : `**Not by ${formatMedium(ask.by)} on what comes in now.** ${thing} takes ${formatMoney(each)} a month for ${months} ${months === 1 ? "month" : "months"}. ${spare < 0 ? `Your last six months went over by ${formatMoney(-spare)} each on average, and even with the cuts below` : "Even with the cuts below"}, ${formatMoney(still)} a month is still missing.`;
  const rules = [ask.noBorrow ? "no borrowing" : "", ...ask.keep.map((a) => `${a} left as it is`), ...ask.whole.map((k) => `${k} not cut`)].filter(Boolean);
  const table =
    cuts.length > 0
      ? ["| Kind | A month now | Cut to | Frees |", "|---|---:|---:|---:|", ...cuts.map((c) => `| ${c.name} | ${formatMoney(c.from)} | ${formatMoney(c.to)} | ${formatMoney(c.from - c.to)} |`)].join("\n")
      : "";
  const skip = ((): string => {
    if (!ask.skips) return "";
    if (usual.skipped <= 0) return `**If ${ask.skips} skips a month:** it does not come regularly enough to say by how much.`;
    const others = months - 1;
    const later = Math.ceil(usual.skipped / each);
    return `**If ${ask.skips} skips one month:** ${formatMoney(usual.skipped)} less comes in, so the plan falls that far behind. ${
      others > 0 ? `The other ${others} ${others === 1 ? "month" : "months"} would each have to put away ${formatMoney(each + Math.ceil(usual.skipped / others))} instead of ${formatMoney(each)}, or ` : "Then "
    }it is ready ${later} ${later === 1 ? "month" : "months"} later. What that month cannot pay has to wait too: its bills and debts come first.`;
  })();
  return [
    head,
    `- Each month: ${formatMoney(each)}\n- Your last six months, on average: ${formatMoney(usual.income)} in, ${formatMoney(usual.costs)} out, ${spare < 0 ? `\u2212${formatMoney(-spare)}` : formatMoney(spare)} left\n- Still to find: **${formatMoney(gap)} a month**${rules.length > 0 ? `\n- Kept to: ${rules.join(", ")}` : ""}`,
    table,
    cuts.length > 0 && still === 0 ? "Those come first because they are the ones easiest to do without; a little from each works as well, as long as it adds up to the same." : "",
    usual.calm > spare ? `A month with nothing out of the ordinary leaves about ${formatMoney(usual.calm)}, so what stands in the way is mostly the one-off buys.` : "",
    still > 0
      ? each - still > 0
        ? `What would make it: ${formatMoney(still)} more coming in each month, or a later day. With those cuts ${formatMoney(each - still)} a month can be put away, so it is ready in ${Math.ceil(ask.amount / (each - still))} months.`
        : `What would make it: ${formatMoney(still)} more coming in each month. With these cuts alone nothing can be put away yet.`
      : "",
    skip,
    now.owed > 0 ? `Not counted either: the ${formatMoney(now.owed)} you still owe. Paying it comes out of the same money.` : "",
    now.wallets > 0 ? `The ${formatMoney(now.wallets)} in your spending wallets now is not counted: this month's and next month's bills come out of it first.` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}
