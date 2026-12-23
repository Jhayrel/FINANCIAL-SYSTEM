/**
 * A what-if with a price and running costs, worked out by the app.
 *
 * The owner, 20 December 2026, in words like these (figures here
 * invented): "Lets run a scenario. If my wallets have 4 million each ...",
 * then "Example i want 2million pesos worth of car then gas is like 4k per
 * week and maintenance it per 3 or 6 months is 40k or 80k what will you
 * say? Based on the scenario were running". The answer used the real
 * wallets, not the money imagined; the message read again made two spending
 * cards, one of ₱1,000,000.00 ("2million" lost its 2); and locally every
 * figure was taken as a week ("The plan's ₱40,000.00 a week").
 *
 * Here each figure keeps its own period: a price paid once, a running cost
 * per day, week, month or year, or every few months, with "or" read as a
 * range. Money imagined ("if my wallets have 4 million each") is carried
 * from the messages before when the owner says they are still in it. The
 * figures are set against a usual month, so what it costs to keep is said
 * beside what it costs to buy. Integer centavos throughout.
 */
import type { Centavos } from "./money";

export interface CostLine {
  /** "car", "gas", "maintenance". */
  readonly label: string;
  readonly low: Centavos;
  readonly high: Centavos;
  /** A month's share, low and high: what it costs to keep. Absent for a price paid once. */
  readonly monthLow?: Centavos;
  readonly monthHigh?: Centavos;
  /** "a week", "every 3 to 6 months". Absent for a price paid once. */
  readonly per?: string;
}

export interface Scenario {
  readonly once: readonly CostLine[];
  readonly running: readonly CostLine[];
  /** Money imagined in each spending wallet, when the what-if says so. */
  readonly eachWallet: Centavos | null;
  /** Money imagined in all, when the what-if says a total. */
  readonly inAll: Centavos | null;
}

/** "4k", "40,000", "2million", "1.5 m", "80 thousand": one figure, in centavos. */
const FIGURE = /(?:₱|php\s*)?(\d+(?:,\d{3})*(?:\.\d+)?)\s*(k\b|thousand\b|libo\b|m\b|mil\b|million\b|milyon\b)?/gi;

function figure(n: string, unit: string | undefined): Centavos {
  const v = Number(n.replace(/,/g, ""));
  const u = (unit ?? "").toLowerCase();
  const times = /^(?:k|thousand|libo)$/.test(u) ? 1000 : /^(?:m|mil|million|milyon)$/.test(u) ? 1_000_000 : 1;
  return Math.round(v * times * 100);
}

const DAYS_A_MONTH_X12 = 365; // a month is 365/12 days

/** The period in a clause, as how many a month: weekly is 365/12/7. Null for none. */
function periodOf(clause: string): { lowMonths: number; highMonths: number; per: string } | null {
  const t = clause.toLowerCase();
  const every = /\b(?:per|every|each|kada)\s+(\d+)(?:\s*(?:or|to|-)\s*(\d+))?\s*(months?|mos?|weeks?|days?|years?|yrs?)\b/.exec(t);
  if (every) {
    const a = Number(every[1]);
    const b = every[2] ? Number(every[2]) : a;
    const unit = every[3] ?? "months";
    const inMonths = (n: number) => (/^w/.test(unit) ? (n * 7 * 12) / DAYS_A_MONTH_X12 : /^d/.test(unit) ? (n * 12) / DAYS_A_MONTH_X12 : /^y/.test(unit) ? n * 12 : n);
    const word = /^w/.test(unit) ? "weeks" : /^d/.test(unit) ? "days" : /^y/.test(unit) ? "years" : "months";
    return { lowMonths: inMonths(Math.min(a, b)), highMonths: inMonths(Math.max(a, b)), per: a === b ? `every ${a} ${word}` : `every ${Math.min(a, b)} to ${Math.max(a, b)} ${word}` };
  }
  if (/\b(?:per|a|an|each|every|kada|isang)\s+(?:week|linggo)\b|\bweekly\b/.test(t)) return { lowMonths: (7 * 12) / DAYS_A_MONTH_X12, highMonths: (7 * 12) / DAYS_A_MONTH_X12, per: "a week" };
  if (/\b(?:per|a|each|every|kada|isang)\s+(?:day|araw)\b|\bdaily\b/.test(t)) return { lowMonths: 12 / DAYS_A_MONTH_X12, highMonths: 12 / DAYS_A_MONTH_X12, per: "a day" };
  if (/\b(?:per|a|each|every|kada|isang)\s+(?:month|buwan)\b|\bmonthly\b/.test(t)) return { lowMonths: 1, highMonths: 1, per: "a month" };
  if (/\b(?:per|a|each|every|kada|isang)\s+(?:year|taon)\b|\byearly\b|\bannual(?:ly)?\b/.test(t)) return { lowMonths: 12, highMonths: 12, per: "a year" };
  return null;
}

const NOT_A_NAME = new Set(["i", "im", "i'm", "want", "wanted", "to", "buy", "get", "a", "an", "the", "my", "then", "and", "is", "are", "like", "it", "its", "it's", "example", "for", "of", "worth", "pesos", "peso", "php", "per", "every", "or", "what", "will", "you", "say", "be", "would", "about", "around", "maybe", "also", "plus", "cost", "costs", "costing", "price", "with", "if", "so", "lets", "let's", "say", "based", "on", "scenario", "were", "running", "we're", "how", "much", "do", "need"]);

function labelOf(clause: string): string {
  const worth = /\bworth\s+of\s+(?:a\s+|an\s+|the\s+)?([a-z][a-z-]*)/i.exec(clause);
  if (worth?.[1]) return worth[1].toLowerCase();
  const words = clause
    .toLowerCase()
    .replace(/[^a-z\s'-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !NOT_A_NAME.has(w) && !/^(?:k|m|million|milyon|thousand|months?|weeks?|days?|years?|mos?)$/.test(w));
  return words[0] ?? "it";
}

/** "If my wallets have 4 million each", "if I had 2 million": the money imagined. */
export function moneyImagined(text: string): { each: Centavos | null; all: Centavos | null } {
  const each = /\bif\s+(?:my|all\s+my)\s+(?:wallets?|accounts?)\s+(?:had|have|has|were|are)\s+(?:like\s+)?(?:₱|php\s*)?(\d+(?:,\d{3})*(?:\.\d+)?)\s*(k\b|thousand\b|m\b|million\b|milyon\b)?\s*(?:pesos?\s+)?each\b/i.exec(text);
  if (each?.[1]) return { each: figure(each[1], each[2]), all: null };
  const all = /\bif\s+(?:i|my\s+(?:wallets?|accounts?|balance|money))\s+(?:had|have|has|were|was|is|are)\s+(?:like\s+)?(?:₱|php\s*)?(\d+(?:,\d{3})*(?:\.\d+)?)\s*(k\b|thousand\b|m\b|million\b|milyon\b)?/i.exec(text);
  if (all?.[1]) return { each: null, all: figure(all[1], all[2]) };
  return { each: null, all: null };
}

/**
 * The what-if's figures. `before` is the owner's messages just before,
 * newest first: money imagined there carries on while this one says it is
 * the same scenario, or says no money of its own. Null with no figure.
 */
export function readScenario(text: string, before: readonly string[] = []): Scenario | null {
  const here = moneyImagined(text);
  const stillIn = /\b(?:scenario|same|still|based\s+on|that\s+balance|those?\s+(?:balances?|wallets?))\b/i.test(text);
  const carried = here.each === null && here.all === null && stillIn ? (before.map(moneyImagined).find((m) => m.each !== null || m.all !== null) ?? { each: null, all: null }) : here;
  // The money imagined is not a cost: taken out before the costs are read.
  const costs = text.replace(/\bif\s+(?:my|all\s+my|i)\b[^.?!]*?\b(?:each|had|have|has)\b[^.?!,]*?(?:\d[\d,.]*\s*(?:k|thousand|m|million|milyon)?\b(?:\s*(?:pesos?\s+)?each)?)/i, " ");
  const clauses = costs.split(/\bthen\b|\band\s+(?=[a-z]+\s+(?:is|are|costs?|at|of|would|will|maybe|like|it)\b)|\band\s+(?=(?:a\s+|an\s+)?(?:₱|php\s*)?\d)|\b(?:and|plus|then)\s+(?=(?:also\s+)?(?:pay|paying|spend|spending|add|adding)\b)|\bwith\s+(?=(?:a\s+)?(?:₱|php\s*)?\d)|;|,(?!\d{3}(?!\d))|\?\s|\.\s/i);
  const once: CostLine[] = [];
  const running: CostLine[] = [];
  for (const raw of clauses) {
    // Counts of months, weeks or days are periods, not money: "per 3 or 6 months".
    const clause = raw.replace(/\b\d+(?:\s*(?:or|to|-)\s*\d+)?\s*(?:months?|mos?|weeks?|days?|years?|yrs?)\b/gi, " ");
    const figs = [...clause.matchAll(FIGURE)].map((m) => figure(m[1] ?? "0", m[2])).filter((c) => c >= 1000);
    if (figs.length === 0) continue;
    const low = Math.min(...figs.slice(0, 2));
    const high = Math.max(...figs.slice(0, 2));
    const own = labelOf(raw);
    // "And pay 5,000 monthly for it": it is the thing just named.
    const label = own === "it" || own === "pay" || own === "paying" ? ((once[once.length - 1] ?? running[running.length - 1])?.label ?? own) : own;
    const p = periodOf(raw);
    if (!p) {
      once.push({ label, low, high });
      continue;
    }
    // A month's share: least at the low cost spread over the longest gap, most at the high cost over the shortest.
    running.push({ label, low, high, per: p.per, monthLow: Math.round(low / p.highMonths), monthHigh: Math.round(high / p.lowMonths) });
  }
  if (once.length === 0 && running.length === 0) return null;
  return { once, running, eachWallet: carried.each, inAll: carried.all };
}

export interface ScenarioFacts {
  /** The spending wallets as they are, and how many there are. */
  readonly wallets: Centavos;
  readonly walletCount: number;
  /** Savings, reserves and goals as they are. */
  readonly savings: Centavos;
  /** A usual month (`budgetAdvice.ts`): what usually comes in, and everything that usually goes out. */
  readonly usualIncome: Centavos;
  readonly usualOut: Centavos;
}

const range = (low: Centavos, high: Centavos, money: (c: Centavos) => string): string => (low === high ? money(low) : `${money(low)} to ${money(high)}`);

/** The what-if worked out, for the model to say and as the answer when none is on. */
export function scenarioWords(s: Scenario, f: ScenarioFacts, money: (c: Centavos) => string): string {
  const out: string[] = ["A what-if, worked out from your figures. Nothing is added or planned."];
  const imagined = s.eachWallet !== null ? s.eachWallet * Math.max(1, f.walletCount) : s.inAll;
  const have = imagined ?? f.wallets;
  out.push(
    imagined !== null
      ? s.eachWallet !== null
        ? `In this what-if your ${f.walletCount} spending ${f.walletCount === 1 ? "wallet holds" : "wallets hold"} ${money(s.eachWallet)} each: ${money(imagined)} in all.`
        : `In this what-if you have ${money(imagined)}.`
      : `Your spending wallets hold ${money(f.wallets)}${f.savings > 0 ? `, and savings ${money(f.savings)}` : ""}.`,
  );
  const price = s.once.reduce((t, l) => t + l.high, 0);
  for (const l of s.once) out.push(`The ${l.label}, once: ${range(l.low, l.high, money)}.`);
  let after = have;
  if (price > 0) {
    after = have - price;
    out.push(
      after >= 0
        ? `Paid from that, ${money(after)} is left.`
        : `That is ${money(-after)} more than ${imagined !== null ? "that money" : "your spending wallets hold"}${imagined === null && f.savings > 0 ? (f.wallets + f.savings >= price ? `; with savings too it is covered, leaving ${money(f.wallets + f.savings - price)}` : `, and ${money(price - f.wallets - f.savings)} more than wallets and savings together`) : ""}.`,
    );
  }
  const keepLow = s.running.reduce((t, l) => t + (l.monthLow ?? 0), 0);
  const keepHigh = s.running.reduce((t, l) => t + (l.monthHigh ?? 0), 0);
  for (const l of s.running) out.push(`The ${l.label}: ${range(l.low, l.high, money)} ${l.per}${l.per === "a month" ? "" : `, about ${range(l.monthLow ?? 0, l.monthHigh ?? 0, money)} a month`}.`);
  if (s.running.length > 1) out.push(`To keep, together: about ${range(keepLow, keepHigh, money)} a month, ${range(keepLow * 12, keepHigh * 12, money)} a year.`);
  const spare = f.usualIncome - f.usualOut;
  if (keepHigh > 0) {
    out.push(
      spare <= 0
        ? `A usual month brings in about ${money(f.usualIncome)} and spends ${money(f.usualOut)}, so nothing is spare for it: all of it would come out of the money you hold.`
        : keepHigh <= spare
          ? `A usual month brings in about ${money(f.usualIncome)} and spends ${money(f.usualOut)}, leaving ${money(spare)}: that covers it.`
          : keepLow <= spare
            ? `A usual month brings in about ${money(f.usualIncome)} and spends ${money(f.usualOut)}, leaving ${money(spare)}: enough at the low end, ${money(keepHigh - spare)} a month short at the high end.`
            : `A usual month brings in about ${money(f.usualIncome)} and spends ${money(f.usualOut)}, leaving ${money(spare)}: ${range(keepLow - spare, keepHigh - spare, money)} a month short.`,
    );
    const short = keepHigh - Math.max(0, spare);
    const months = short > 0 && after > 0 ? Math.floor(after / short) : 0;
    if (short > 0 && after > 0) out.push(months >= 1 ? `${price > 0 ? "What is left after buying" : "What you hold"} covers that shortfall for about ${months} ${months === 1 ? "month" : "months"}, with nothing else changed.` : `${price > 0 ? "What is left after buying" : "What you hold"} does not cover one month of that shortfall.`);
  }
  if (price > 0 && after < 0) {
    // What a usual month can put toward the price once the running costs, if any, are paid.
    const toward = spare - keepHigh;
    out.push(toward > 0 ? `Saving all of the ${money(toward)} a usual month leaves${keepHigh > 0 ? " after the running costs" : ""}, the price takes about ${Math.ceil(-after / toward)} months to reach.` : "A usual month leaves nothing to save toward it, so it needs more coming in, or less going out, first.");
  }
  const fits = (price === 0 || after >= 0) && keepHigh <= Math.max(0, spare);
  out.push(fits ? "Verdict: it fits, both to buy and to keep." : price > 0 && after < 0 ? "Verdict: not yet. The money does not reach the price." : "Verdict: it can be bought, but keeping it costs more than a usual month leaves, so it eats into what you hold.");
  return out.join("\n");
}
