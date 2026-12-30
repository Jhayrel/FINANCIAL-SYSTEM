/**
 * Money in, and money against money: when the next pay is, who pays most,
 * whether someone paid yet, what went out since the last pay, what a day may
 * cost until the next, what was kept, what is bought most often, the best
 * and worst month, and whether savings grow.
 *
 * Asked on 28 December 2026 and answered with something near them: "when is
 * my next income" drew December's income, "how much more did I earn than
 * spend" gave only the spending, "since I got paid" counted the whole month,
 * and "what did I buy the most" named the single largest entry.
 */

import { MONTH_NAMES, addDays, dayInWords, daysBetween, formatMedium } from "./dates";
import { inWhen, stretchIn, thisMonth, type Stretch } from "./figureAsk";
import { formatMoney, type Centavos } from "./money";
import type { RegularPay, SaidGone } from "./regularPay";
import { costOf, incomeOf } from "./totals";
import type { IsoDate, Transaction } from "./types";

export type MoneyNowAsk =
  | { readonly kind: "nextIncome" }
  | { readonly kind: "payers"; readonly over: Stretch }
  | { readonly kind: "didPay"; readonly who: string; readonly over: Stretch }
  | { readonly kind: "sincePaid"; /** One kind only: "on gas since payday". */ readonly item?: string }
  | { readonly kind: "lastPaid" }
  | { readonly kind: "usualFrom"; readonly who: string }
  | { readonly kind: "perDay" }
  | { readonly kind: "kept"; readonly over: Stretch }
  | { readonly kind: "oftenest"; readonly over: Stretch }
  | { readonly kind: "bestMonth"; readonly worst: boolean; readonly year: number }
  | { readonly kind: "savings" }
  | { readonly kind: "stopKind"; readonly item: string; readonly eating: boolean };

const PAID = String.raw`(?:pay\s?day|sahod|sweldo|salary|pay\s?check|(?:next|my)\s+(?:income|pay))`;
const esc = (w: string): string => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const has = (text: string, name: string): boolean => name.trim().length > 2 && new RegExp(`(?<![\\p{L}\\p{N}])${esc(name.trim()).replace(/\s+/g, "\\s+")}(?![\\p{L}\\p{N}])`, "iu").test(text);

export function readMoneyNow(note: string, asOf: IsoDate, lists: { readonly sources: readonly string[]; readonly kinds: readonly string[] }): MoneyNowAsk | null {
  const text = note.trim().replace(/\u2019/g, "'").replace(/\s+/g, " ").replace(/[?.!\s]+$/, "");
  if (!text || text.length > 120 || /[\u20b1#]/.test(text)) return null;
  const year = Number(asOf.slice(0, 4));
  const over = (): Stretch => stretchIn(text, asOf) ?? thisMonth(asOf);
  const overYear = (): Stretch => stretchIn(text, asOf) ?? { from: `${year}-01-01`, to: asOf, name: "this year" };

  if (/^(?:so\s+)?(?:when|kailan|what\s+day)\b/i.test(text) && (new RegExp(String.raw`\b${PAID}\b`, "i").test(text) || /\bget\s+paid\b|\bmoney\s+(?:come|coming)\b/i.test(text)) && !/\b(?:last|did|was)\b/i.test(text)) return { kind: "nextIncome" };
  if (/\bwho\s+(?:pays?|gives?|paid|gave|sends?|sent)\s+me\b.*\b(?:most|biggest|more|highest)\b|\b(?:biggest|main|top|largest|best)\s+(?:source|income)\b|\brank\b.*\b(?:income|sources?|payers?|pay)\b/i.test(text)) return { kind: "payers", over: overYear() };
  if (/^(?:did|has|have|is|was|nagbayad)\b/i.test(text) && /\b(?:pay|paid|give|given|gave|send|sent|come|came|arrive[d]?|in|received?)\b/i.test(text) && !/\bi\s+(?:pay|paid|give|gave|send|sent)\b/i.test(text) && !/\b(?:owe|debt|loan|back|bill)\b/i.test(text)) {
    const who = [...lists.sources].sort((a, b) => b.length - a.length).find((s) => has(text, s) || (s.includes(" ") && has(text, s.split(/\s+/)[0]!) && s.split(/\s+/)[0]!.length > 4));
    if (who && !lists.kinds.some((k) => has(text, k))) return { kind: "didPay", who, over: over() };
  }
  if (/\bsince\b.*\b(?:got\s+paid|was\s+paid|pay\s?day|last\s+(?:pay|income|salary|sahod)|sahod|sweldo|salary)\b/i.test(text) && /\b(?:spen[dt]|gone|cost|used|much|magkano|gastos|nagastos)\b/i.test(text)) {
    const item = [...lists.kinds].sort((a, b) => b.length - a.length).find((k) => has(text, k));
    return { kind: "sincePaid", ...(item ? { item } : {}) };
  }
  if (/^(?:when|what\s+day|kailan)\b/i.test(text) && /\b(?:last|latest)\b/i.test(text) && (/\bget\s+paid\b|\bwas\s+i\s+paid\b/i.test(text) || new RegExp(String.raw`\b${PAID}\b`, "i").test(text))) return { kind: "lastPaid" };
  if (/\b(?:usual(?:ly)?|average|normal(?:ly)?|typical(?:ly)?)\b/i.test(text) && /^(?:how\s+much|what|magkano)\b/i.test(text)) {
    const who = [...lists.sources].sort((a, b) => b.length - a.length).find((s) => has(text, s));
    if (who && !lists.kinds.some((k) => has(text, k))) return { kind: "usualFrom", who };
  }
  if (/\b(?:per|a|each|every)\s+day\b|\bdaily\b/i.test(text) && new RegExp(String.raw`\b(?:until|till|before|to\s+last|hanggang)\b.*\b(?:${PAID}|i\s+get\s+paid)\b`, "i").test(text)) return { kind: "perDay" };
  if (
    /\b(?:earn(?:ed|ing)?|came\s+in|income|made|make|receive[d]?|kita)\b/i.test(text) &&
    /\b(?:spen[dt](?:ing)?|went\s+out|expenses?|gastos|cost)\b/i.test(text) &&
    /\bmore\b|\bless\b|\bminus\b|\bdifference\b|\bversus\b|\bvs\.?\b|\bcompared?\b|\bthan\b/i.test(text) &&
    /^(?:so\s+)?(?:how\s+much|did|do|am|have|is|what|which|magkano)\b/i.test(text) &&
    !/\b(?:if|will|would|can|should|every\s+month|each\s+month|usual(?:ly)?|by\s+month|per\s+month)\b/i.test(text) &&
    !/^am\s+i\b/i.test(text) &&
    ![...lists.kinds, ...lists.sources].some((k) => has(text, k))
  )
    return { kind: "kept", over: over() };
  if (/\b(?:how\s+much\s+(?:did|have|do)\s+i\s+(?:keep|kept|really\s+keep))\b/i.test(text) && /\b(?:this|last)\s+year\b|\bin\s+20\d\d\b/i.test(text)) return { kind: "kept", over: overYear() };
  if (/^what\s+(?:did|do)\s+i\s+(?:buy|bought|get|purchase|order)\b.*\b(?:the\s+most|most\s+often|often|mostly)\b/i.test(text)) return { kind: "oftenest", over: overYear() };
  const best = /\b(?:what|which)\b.*\b(worst|best)\s+month\b|\bmonth\b.*\b(?:was|is)\s+(?:my\s+|the\s+)?(worst|best)\b/i.exec(text);
  if (best && !/\bsav(?:e[d]?|ings?)\b/i.test(text)) return { kind: "bestMonth", worst: (best[1] ?? best[2])!.toLowerCase() === "worst", year: /\blast\s+year\b/i.test(text) ? year - 1 : Number(/\b(20\d\d)\b/.exec(text)?.[1] ?? year) };
  if (/^(?:are|is|have|has|did|do)\b.*\b(?:my\s+)?savings?\b.*\b(?:grow\w*|go(?:ne|ing)?\s+up|grew|increas\w*|bigger|improv\w*|shrink\w*|going\s+down|decreas\w*)\b|\bhow\s+(?:is|are)\s+my\s+savings?\s+(?:doing|going|growing)\b/i.test(text)) return { kind: "savings" };
  if (/\bsave\b/i.test(text) && /\b(?:stop(?:ped)?|cut|quit|without|gave\s+up|give\s+up|no\s+more|skip(?:ped)?)\b/i.test(text) && /\b(?:how\s+much|what)\b/i.test(text) && !/\b(?:half|\d+\s*%|percent|cancel\w*|subscriptions?)\b/i.test(text)) {
    const named = [...lists.kinds].sort((a, b) => b.length - a.length).find((k) => has(text, k));
    if (named) return { kind: "stopKind", item: named, eating: false };
    const food = /\b(?:eat(?:ing)?|din(?:e|ing)|order(?:ing)?)\s+(?:out|in\s+restaurants?|food|delivery)\b|\b(?:food\s+delivery|takeouts?|take-outs?|fast\s?food|restaurants?)\b/i.test(text) ? lists.kinds.find((k) => /\b(?:food|dining|meals?|eating)\b/i.test(k)) : undefined;
    if (food) return { kind: "stopKind", item: food, eating: true };
  }
  return null;
}

export interface MoneyNowFacts {
  readonly asOf: IsoDate;
  /** The rows the reports read. */
  readonly rows: readonly Transaction[];
  readonly pay: RegularPay | null;
  /** Pay they said will not come: the reason there is none, when there usually is. */
  readonly off?: { readonly pay: RegularPay; readonly gone: SaidGone } | null | undefined;
  readonly wallets: Centavos;
  readonly held: Centavos;
  readonly dueBefore: (day: IsoDate) => readonly { readonly name: string; readonly amount: Centavos; readonly on: IsoDate }[];
  readonly usualDay: Centavos;
  /** Savings as they stood at the end of each of the last months, oldest first, today last. */
  readonly savings: readonly { readonly name: string; readonly amount: Centavos }[];
}

const m2 = (n: number): string => String(n).padStart(2, "0");
const lastDay = (ym: string): IsoDate => `${ym}-${m2(new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate())}`;
const cap = (w: string): string => w.charAt(0).toUpperCase() + w.slice(1);
const times = (n: number): string => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);
const days = (n: number): string => `${n} ${n === 1 ? "day" : "days"}`;
const incomeIn = (rows: readonly Transaction[], from: IsoDate, to: IsoDate): Transaction[] => rows.filter((t) => t.date >= from && t.date <= to && incomeOf(t) > 0);
const spentIn = (rows: readonly Transaction[], from: IsoDate, to: IsoDate): Transaction[] => rows.filter((t) => t.date >= from && t.date <= to && costOf(t) !== 0);
const total = (rows: readonly Transaction[], of: (t: Transaction) => Centavos): Centavos => rows.reduce((s, t) => s + of(t), 0);
const byItem = (rows: readonly Transaction[], of: (t: Transaction) => Centavos): { name: string; amount: Centavos; count: number }[] => {
  const map = new Map<string, { name: string; amount: Centavos; count: number }>();
  for (const t of rows) {
    const name = t.item.trim() || "No kind";
    const was = map.get(name) ?? { name, amount: 0, count: 0 };
    map.set(name, { name, amount: was.amount + of(t), count: was.count + 1 });
  }
  return [...map.values()].sort((a, b) => b.amount - a.amount);
};
const monthsBack = (asOf: IsoDate, back: number): string => {
  const at = Number(asOf.slice(0, 4)) * 12 + Number(asOf.slice(5, 7)) - 1 - back;
  return `${Math.floor(at / 12)}-${m2((at % 12) + 1)}`;
};

export function moneyNowAnswer(ask: MoneyNowAsk, f: MoneyNowFacts): string {
  const money = formatMoney;
  const { asOf, rows, pay } = f;
  const to = (w: Stretch): IsoDate => (w.to > asOf ? asOf : w.to);

  if (ask.kind === "nextIncome") {
    const came = incomeIn(rows, addDays(asOf, -92), asOf).filter((t) => t.type === "Revenue" && t.category !== "Opening");
    const others = byItem(came.filter((t) => t.item.trim() !== (pay ?? f.off?.pay)?.item), incomeOf).slice(0, 3);
    const rest = others.length > 0 ? `Also in the last three months, on no fixed day: ${others.map((o) => `${o.name} ${money(o.amount)}, ${times(o.count)}`).join("; ")}.` : "";
    if (!pay && f.off) {
      const { pay: usual, gone } = f.off;
      return [
        `**None that is sure.** ${usual.item} usually comes about ${dayInWords(usual.next)}, ${money(usual.amount)}, but you said the ${gone.what} is not coming in ${MONTH_NAMES[gone.month.month - 1]!}.`,
        rest,
        "If that has changed, say it, like \u201cthe salary is coming on January 5\u201d.",
      ]
        .filter(Boolean)
        .join("\n\n");
    }
    if (!pay) return [`**No pay comes on a regular day**, so no date can be given: nothing came in three months in a row, about the same amount, about a month apart.`, rest].filter(Boolean).join("\n\n");
    const n = daysBetween(asOf, pay.next);
    return [
      pay.late ? `**Any day now: ${money(pay.amount)} from ${pay.item}.** Its usual day has passed and it is not in yet.` : `**About ${dayInWords(pay.next)}, ${n === 1 ? "tomorrow" : `in ${days(n)}`}: ${money(pay.amount)} from ${pay.item}.**`,
      `It came on ${pay.dates.map((d) => formatMedium(d)).join(", ")}, so the date is read from those, not promised. It is counted once it is in.`,
      rest,
    ]
      .filter(Boolean)
      .join("\n\n");
  }

  if (ask.kind === "payers") {
    const list = byItem(incomeIn(rows, ask.over.from, to(ask.over)).filter((t) => t.category !== "Opening"), incomeOf);
    if (list.length === 0) return `Nothing came in ${inWhen(ask.over)}.`;
    const all = list.reduce((s, l) => s + l.amount, 0);
    const share = (a: Centavos): string => `${Math.round((a * 100) / all)}%`;
    return [`**${list[0]!.name}, ${money(list[0]!.amount)} ${inWhen(ask.over)}**: ${share(list[0]!.amount)} of the ${money(all)} that came in, over ${list[0]!.count} ${list[0]!.count === 1 ? "payment" : "payments"}.`, ["| From | Times | Amount | Share |", "| --- | ---: | ---: | ---: |", ...list.slice(0, 8).map((l) => `| ${l.name} | ${l.count} | ${money(l.amount)} | ${share(l.amount)} |`)].join("\n")].join("\n\n");
  }

  if (ask.kind === "didPay") {
    const own = rows.filter((t) => t.item.trim() === ask.who && incomeOf(t) > 0 && t.date <= asOf);
    const got = own.filter((t) => t.date >= ask.over.from && t.date <= to(ask.over));
    const last = [...own].sort((a, b) => b.date.localeCompare(a.date))[0];
    if (got.length === 0) return `**Not ${ask.over.name === "this month" || ask.over.to >= asOf ? "yet" : "then"}: nothing from ${ask.who} ${inWhen(ask.over)}.**${last ? ` It last came on ${dayInWords(last.date)}${last.date.slice(0, 4) === asOf.slice(0, 4) ? "" : `, ${last.date.slice(0, 4)}`}, ${money(incomeOf(last))}.` : ""}${pay?.item === ask.who ? ` It usually comes about ${formatMedium(pay.next)}.` : ""}`;
    return [
      `**Yes: ${money(total(got, incomeOf))} from ${ask.who} ${inWhen(ask.over)}**${got.length === 1 ? `, on ${dayInWords(got[0]!.date)}` : `, ${got.length} payments`}.${pay?.item === ask.who ? ` The next usually comes about ${formatMedium(pay.next)}.` : ""}`,
      [...got].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8).map((t) => `#${String(t.recordNumber).padStart(4, "0")}, ${formatMedium(t.date)}: ${money(incomeOf(t))}`).join("\n"),
    ].join("\n\n");
  }

  if (ask.kind === "sincePaid") {
    const came = incomeIn(rows, addDays(asOf, -62), asOf).filter((t) => t.type === "Revenue" && t.category !== "Opening").sort((a, b) => b.date.localeCompare(a.date) || b.recordNumber - a.recordNumber);
    const last = (pay ? came.find((t) => t.item.trim() === pay.item && Math.abs(incomeOf(t) - pay.amount) * 100 <= pay.amount * 15) : undefined) ?? came.find((t) => incomeOf(t) >= 100_000) ?? came[0];
    if (!last) return "No money came in over the last two months, so there is no pay to count from.";
    const spent = spentIn(rows, last.date, asOf).filter((t) => !ask.item || t.item.trim() === ask.item);
    const all = total(spent, costOf);
    const kinds = byItem(spent, costOf).slice(0, 5);
    const more = came.filter((t) => t.date > last.date);
    const n = daysBetween(last.date, asOf) + 1;
    if (ask.item)
      return spent.length === 0
        ? `**Nothing on ${ask.item} since ${dayInWords(last.date)}**, when ${money(incomeOf(last))} came from ${last.item.trim()}.`
        : [
            `**${money(all)} on ${ask.item} since ${dayInWords(last.date)}**, when ${money(incomeOf(last))} came from ${last.item.trim()}: ${spent.length} ${spent.length === 1 ? "entry" : "entries"}.`,
            [...spent].sort((a, b) => b.date.localeCompare(a.date) || b.recordNumber - a.recordNumber).slice(0, 8).map((t) => `#${String(t.recordNumber).padStart(4, "0")}, ${formatMedium(t.date)}: ${money(costOf(t))}`).join("\n"),
            spent.length > 8 ? `The newest 8 are here; ${spent.length - 8} more are in the Database.` : "",
          ]
            .filter(Boolean)
            .join("\n\n");
    return [
      `**${money(all)} since ${dayInWords(last.date)}**, when ${money(incomeOf(last))} came from ${last.item.trim()}. That is ${money(Math.round(all / n))} a day over ${days(n)}.`,
      kinds.length > 0 ? ["| Went to | Times | Amount |", "| --- | ---: | ---: |", ...kinds.map((k) => `| ${k.name} | ${k.count} | ${money(k.amount)} |`)].join("\n") : "",
      all > incomeOf(last) ? `That is ${money(all - incomeOf(last))} more than the pay itself${more.length > 0 ? `; ${money(total(more, incomeOf))} more came in after it` : ""}.` : `${money(incomeOf(last) - all)} of that pay is not spent yet${more.length > 0 ? `, and ${money(total(more, incomeOf))} more came in after it` : ""}.`,
    ]
      .filter(Boolean)
      .join("\n\n");
  }

  if (ask.kind === "lastPaid") {
    const came = incomeIn(rows, "0001-01-01", asOf).filter((t) => t.type === "Revenue" && t.category !== "Opening" && incomeOf(t) >= 50_000).sort((a, b) => b.date.localeCompare(a.date) || b.recordNumber - a.recordNumber);
    const last = (pay ? came.find((t) => t.item.trim() === pay.item) : undefined) ?? came[0];
    if (!last) return "No pay is on record yet.";
    const ago = daysBetween(last.date, asOf);
    const since = came.filter((t) => t.date > last.date);
    return [
      `**${dayInWords(last.date)}, ${ago === 0 ? "today" : ago === 1 ? "yesterday" : `${days(ago)} ago`}: ${money(incomeOf(last))} from ${last.item.trim()}** (#${String(last.recordNumber).padStart(4, "0")}).${pay && pay.item === last.item.trim() ? ` The next usually comes about ${formatMedium(pay.next)}.` : ""}`,
      since.length > 0 ? `Also in since then: ${since.slice(0, 4).map((t) => `${money(incomeOf(t))} from ${t.item.trim()} on ${formatMedium(t.date)}`).join("; ")}.` : "",
    ]
      .filter(Boolean)
      .join("\n\n");
  }

  if (ask.kind === "usualFrom") {
    const months = [6, 5, 4, 3, 2, 1].map((back) => monthsBack(asOf, back)).map((ym) => ({ name: `${MONTH_NAMES[Number(ym.slice(5, 7)) - 1]!} ${ym.slice(0, 4)}`, got: rows.filter((t) => t.date.startsWith(ym) && t.item.trim() === ask.who && incomeOf(t) > 0) }));
    const got = months.flatMap((m) => m.got);
    if (got.length === 0) return `Nothing came from ${ask.who} in the last six full months, so there is no usual amount to give.`;
    const all = total(got, incomeOf);
    const sizes = got.map(incomeOf).sort((a, b) => a - b);
    const middle = Math.round((sizes[Math.floor((sizes.length - 1) / 2)]! + sizes[Math.floor(sizes.length / 2)]!) / 2);
    const now = rows.filter((t) => t.date.startsWith(asOf.slice(0, 7)) && t.date <= asOf && t.item.trim() === ask.who);
    return [
      `**About ${money(middle)} each time, ${money(Math.round(all / 6))} a month on average**: ${times(got.length)} over the last six full months, ${money(all)} in all.`,
      ["| Month | Times | Amount |", "| --- | ---: | ---: |", ...months.map((m) => `| ${m.name} | ${m.got.length} | ${money(total(m.got, incomeOf))} |`)].join("\n"),
      `This month so far: ${money(total(now, incomeOf))}.`,
    ].join("\n\n");
  }

  if (ask.kind === "perDay") {
    if (!pay && f.off) return `**No day to stretch it to:** you said the ${f.off.gone.what} is not coming in ${MONTH_NAMES[f.off.gone.month.month - 1]!}. Say a day instead, like \u201chow much can I spend a day until ${dayInWords(addDays(asOf, 14))}\u201d.`;
    if (!pay) return "**No pay comes on a regular day**, so there is no day to stretch the money to. Say one instead, like \u201chow much can I spend a day until January 15\u201d.";
    const n = Math.max(1, daysBetween(asOf, pay.next));
    const due = f.dueBefore(addDays(pay.next, -1));
    const left = f.wallets - f.held - due.reduce((s, d) => s + d.amount, 0);
    const lines = [`| In your wallets | ${money(f.wallets)} |`, ...(f.held > 0 ? [`| Set aside in allocations | \u2212${money(f.held)} |`] : []), ...due.map((d) => `| ${d.name}, ${formatMedium(d.on)} | \u2212${money(d.amount)} |`), `| Left for ${days(n)} | ${money(left)} |`];
    const after = f.dueBefore(addDays(asOf, 30)).filter((d) => d.on >= pay.next);
    return [
      left <= 0 ? `**Nothing until ${dayInWords(pay.next)}.** What is held is ${money(-left)} short of what is due before then.` : `**${money(Math.floor(left / n))} a day until ${dayInWords(pay.next)}**, when ${money(pay.amount)} from ${pay.item} usually comes.${f.usualDay > 0 ? ` You usually spend ${money(f.usualDay)} a day${Math.floor(left / n) < f.usualDay ? ", so it means spending less than usual" : ""}.` : ""}`,
      ["| Until then | Amount |", "| --- | ---: |", ...lines].join("\n"),
      after.length > 0 ? `This leaves nothing for what is due after it: ${after.slice(0, 5).map((d) => `${d.name} ${money(d.amount)} on ${formatMedium(d.on)}`).join("; ")}. The pay has to cover ${after.length === 1 ? "that" : "those"}, which is why safe to spend is lower.` : "",
    ]
      .filter(Boolean)
      .join("\n\n");
  }

  if (ask.kind === "kept") {
    const cameIn = total(rows.filter((t) => t.date >= ask.over.from && t.date <= to(ask.over)), incomeOf);
    const wentOut = total(rows.filter((t) => t.date >= ask.over.from && t.date <= to(ask.over)), costOf);
    const kept = cameIn - wentOut;
    const top = byItem(incomeIn(rows, ask.over.from, to(ask.over)), incomeOf)[0];
    const out = byItem(spentIn(rows, ask.over.from, to(ask.over)), costOf)[0];
    if (cameIn === 0 && wentOut === 0) return `Nothing came in or went out ${inWhen(ask.over)}.`;
    return [
      kept === 0 ? `**You earned exactly what you spent ${inWhen(ask.over)}.**` : kept > 0 ? `**You earned ${money(kept)} more than you spent ${inWhen(ask.over)}.**` : `**You spent ${money(-kept)} more than you earned ${inWhen(ask.over)}.**`,
      [`| ${cap(ask.over.name)} | Amount |`, "| --- | ---: |", `| Came in | ${money(cameIn)} |`, `| Went out | \u2212${money(wentOut)} |`, `| Difference | ${money(kept)} |`].join("\n"),
      top && out ? `Most of what came in was ${top.name}, ${money(top.amount)}. The most went to ${out.name}, ${money(out.amount)}.` : "",
    ]
      .filter(Boolean)
      .join("\n\n");
  }

  if (ask.kind === "oftenest") {
    const spent = spentIn(rows, ask.over.from, to(ask.over)).filter((t) => t.type === "Spending");
    if (spent.length === 0) return `Nothing was bought ${inWhen(ask.over)}.`;
    const list = byItem(spent, costOf);
    const often = [...list].sort((a, b) => b.count - a.count || b.amount - a.amount);
    const [o, a] = [often[0]!, list[0]!];
    return [
      o.name === a.name ? `**${o.name}, by both counts: ${times(o.count)} and ${money(o.amount)} ${inWhen(ask.over)}.**` : `**Most often: ${o.name}, ${times(o.count)} (${money(o.amount)}). Most money: ${a.name}, ${money(a.amount)} (${times(a.count)}).** Both ${inWhen(ask.over)}.`,
      ["| Kind | Times | Amount | Each |", "| --- | ---: | ---: | ---: |", ...often.slice(0, 6).map((l) => `| ${l.name} | ${l.count} | ${money(l.amount)} | ${money(Math.round(l.amount / l.count))} |`)].join("\n"),
    ].join("\n\n");
  }

  if (ask.kind === "bestMonth") {
    const now = asOf.slice(0, 7);
    const months = Array.from({ length: 12 }, (_, i) => `${ask.year}-${m2(i + 1)}`)
      .filter((ym) => ym <= now && rows.some((t) => t.date.startsWith(ym)))
      .map((ym) => {
        const own = rows.filter((t) => t.date.startsWith(ym) && t.date <= asOf);
        const [cameIn, wentOut] = [total(own, incomeOf), total(own, costOf)];
        return { ym, name: MONTH_NAMES[Number(ym.slice(5, 7)) - 1]!, cameIn, wentOut, kept: cameIn - wentOut, running: ym === now && asOf < lastDay(ym) };
      });
    const done = months.filter((m) => !m.running);
    if (done.length === 0) return `No month of ${ask.year} is over yet, so none can be called the ${ask.worst ? "worst" : "best"}.`;
    const pick = [...done].sort((x, y) => (ask.worst ? x.kept - y.kept : y.kept - x.kept))[0]!;
    const biggest = byItem(spentIn(rows, `${pick.ym}-01`, lastDay(pick.ym)), costOf)[0];
    const most = [...done].sort((x, y) => (ask.worst ? y.wentOut - x.wentOut : x.wentOut - y.wentOut))[0]!;
    return [
      `**${pick.name} ${ask.year}**: ${pick.kept < 0 ? `${money(-pick.kept)} more went out than came in` : `${money(pick.kept)} was kept`}, ${money(pick.cameIn)} in against ${money(pick.wentOut)} out.${biggest ? ` The most went to ${biggest.name}, ${money(biggest.amount)}.` : ""}`,
      most.ym !== pick.ym ? `By spending alone it is ${most.name}, ${money(most.wentOut)}${most.cameIn >= most.wentOut ? `, though ${money(most.cameIn)} came in then` : ""}.` : "",
      ["| Month | In | Out | Kept |", "| --- | ---: | ---: | ---: |", ...months.map((m) => `| ${m.name.slice(0, 3)}${m.running ? ", so far" : ""} | ${money(m.cameIn)} | ${money(m.wentOut)} | ${money(m.kept)} |`)].join("\n"),
      "Best and worst go by what was left of each month's own money.",
    ]
      .filter(Boolean)
      .join("\n\n");
  }

  if (ask.kind === "savings") {
    const s = f.savings;
    const [first, now] = [s[0], s.at(-1)];
    if (!first || !now) return "No savings account is set up yet. Add one in Settings, Accounts, and what goes into it is followed from then.";
    const moved = now.amount - first.amount;
    const at = (name: string): string => (name === "today" ? "today" : `at the end of ${name}`);
    const low = s.reduce((x, y) => (y.amount < x.amount ? y : x));
    const high = s.reduce((x, y) => (y.amount > x.amount ? y : x));
    return [
      moved > 0 ? `**Yes, by ${money(moved)}** since the end of ${first.name}: ${money(first.amount)} then, ${money(now.amount)} now.` : moved < 0 ? `**No, down by ${money(-moved)}** since the end of ${first.name}: ${money(first.amount)} then, ${money(now.amount)} now.` : `**No, unchanged** since the end of ${first.name}: ${money(now.amount)}.`,
      ["| End of | Savings | Change |", "| --- | ---: | ---: |", ...s.map((p, i) => `| ${p.name} | ${money(p.amount)} | ${i === 0 ? "" : money(p.amount - s[i - 1]!.amount)} |`)].join("\n"),
      high.name !== low.name ? `Highest ${at(high.name)}, ${money(high.amount)}; lowest ${at(low.name)}, ${money(low.amount)}.` : "",
    ]
      .filter(Boolean)
      .join("\n\n");
  }

  const done = [3, 2, 1].map((back) => monthsBack(asOf, back)).map((ym) => ({ ym, name: `${MONTH_NAMES[Number(ym.slice(5, 7)) - 1]!}`, rows: rows.filter((t) => t.date.startsWith(ym) && t.item.trim() === ask.item && costOf(t) > 0) }));
  const all = done.reduce((s, m) => s + total(m.rows, costOf), 0);
  if (all === 0) return `Nothing went to ${ask.item} in the last three full months, so stopping it would save nothing.`;
  const each = Math.round(all / 3);
  return [
    `**About ${money(each)} a month**${ask.eating ? ` at the very most` : ""}, if nothing went to ${ask.item}: what it took on average from ${done[0]!.name} to ${done[2]!.name}. Over a year that is ${money(each * 12)}.`,
    ["| Month | Times | Amount |", "| --- | ---: | ---: |", ...done.map((m) => `| ${m.name} | ${m.rows.length} | ${money(total(m.rows, costOf))} |`)].join("\n"),
    ask.eating ? `${ask.item} holds every meal and grocery in one kind, so what eating out alone costs is not on record, and eating at home costs something too. Halving it would save about ${money(Math.round(each / 2))} a month.` : `Halving it instead would save about ${money(Math.round(each / 2))} a month.`,
  ].join("\n\n");
}
