/**
 * "I don't have money left, what should I do?", "how do I last until the 2nd?"
 *
 * Each way of saying it went somewhere else: read as a purchase ("it depends
 * on the price"), as a budget for next month, as a year's forecast (30
 * December 2026). It is one question: what is really left, what has to be paid
 * out of it and when, how many days of the needs it covers, and what would
 * make room. Money that only usually comes is said as that, never counted.
 */
import type { Centavos } from "./money";
import { addDays, daysBetween, formatMedium } from "./dates";
import { dayFor } from "./plannerAsk";
import type { IsoDate } from "./types";

const NOW = String.raw`(?:so|really|already|now|completely|totally|nearly|almost|literally)`;
const OUT_OF_IT = new RegExp(
  [
    String.raw`\b(?:i'?m|i\s+am|am\s+i|im)\s+(?:${NOW}\s+)*(?:broke|penniless|(?:out\s+of|short\s+on|running\s+out\s+of|low\s+on)\s+(?:money|cash|funds?))\b`,
    String.raw`\b(?:don'?t|do\s+not)\s+have\s+(?:any\s+)?(?:more\s+)?(?:money|cash|pera|funds?)(?:\s+(?:left|anymore|now|na))?(?=\s*(?:$|[,.;!?]|\b(?:so|what|how|and|until|till)\b))`,
    String.raw`\b(?:have|got|there'?s|there\s+is|with)\s+no\s+(?:more\s+)?(?:money|cash|funds?)\b`,
    String.raw`\bno\s+(?:more\s+)?(?:money|cash)\s+left\b`,
    String.raw`\b(?:money|cash|pera)\s+(?:is|has)\s+(?:all\s+)?(?:gone|run\s+out|finished)\b`,
    String.raw`\bubos\s+na\s+(?:ang\s+|yung\s+)?(?:pera|budget)\b|\bwala(?:ng)?\s+(?:na\s+)?(?:akong\s+|kong\s+|na\s+)?pera\b`,
  ].join("|"),
  "i",
);
const LAST = /\b(?:how|paano|pano)\s+(?:do|can|will|would|should|could|am|ako|ba)\s*(?:i\s+)?(?:going\s+to\s+|gonna\s+)?(?:survive|last|get\s+by|make\s+it|manage|cope|makaka\w+|mabubuhay|aabot)\b/i;
const ASKS = /\b(?:what|how|should|can|help|advi[cs]e|suggest\w*|recommend\w*|ano|anong|paano|pano)\b/i;
/** Something to buy, a bill, a budget or a loan named: that is what is asked about. */
const OF_ANOTHER = /\b(?:buy|afford|purchase|order|budget|loan|borrow|utang|chart|graph|entry|entries|record\w*|if)\b|\bfor\s+(?:a|the|my)\b/i;

export interface HardUpAsk {
  /** The day they need to last until, when they named one. */
  readonly until: IsoDate | null;
}

export function readHardUp(text: string, asOf: IsoDate): HardUpAsk | null {
  const t = text.trim();
  if (/^\s*\/\//.test(t) || t.split(/\s+/).length > 24) return null;
  const out = OUT_OF_IT.test(t);
  if (!(LAST.test(t) && (out || /\b(?:until|till|hanggang|this\s+(?:week|month)|the\s+month)\b/i.test(t))) && !(out && ASKS.test(t))) return null;
  if (OF_ANOTHER.test(t.replace(/\b(?:don'?t|do\s+not)\s+have\b/gi, " "))) return null;
  // A sum in it is a price or a payment, unless it is the day.
  const day = dayFor(t, asOf);
  if (/\d{3,}/.test(t.replace(/\b20\d{2}\b/g, " "))) return null;
  return { until: day && day > asOf ? day : null };
}

export interface HardUpData {
  readonly asOf: IsoDate;
  readonly wallets: Centavos;
  readonly savings: Centavos;
  /** Set aside in this month's allocations and not used yet. */
  readonly held: Centavos;
  /** What falls due from today on, soonest first. */
  readonly due: readonly { readonly name: string; readonly amount: Centavos; readonly on: IsoDate }[];
  /** What the needs usually take in a day, and which they are. */
  readonly needsDay: Centavos;
  readonly needs: readonly string[];
  /** The wants of a usual month, largest first. */
  readonly wants: readonly { readonly name: string; readonly amount: Centavos }[];
  /** Money they said is coming on a day, and pay that comes round, whichever is sooner. */
  readonly comes: { readonly what: string; readonly amount: Centavos; readonly on: IsoDate; readonly said: boolean } | null;
  /** Pay they said will not come. */
  readonly gone: string | null;
  /** Other money that comes in most months, on no fixed day. */
  readonly loose: { readonly what: string; readonly usual: Centavos; readonly came: number; readonly of: number } | null;
  /** What others owe them. */
  readonly owedToYou: readonly { readonly name: string; readonly amount: Centavos }[];
}

export function hardUpWords(ask: HardUpAsk, d: HardUpData, money: (c: Centavos) => string): string {
  const until = ask.until ?? d.comes?.on ?? null;
  const days = until ? Math.max(1, daysBetween(d.asOf, until)) : null;
  const lasts = d.needsDay > 0 ? Math.floor(d.wallets / d.needsDay) : null;
  const named = d.needs.length > 0 ? d.needs.map((n) => n.toLowerCase()).join(" and ") : "the needs";
  const by = until ?? addDays(d.asOf, 30);
  const due = d.due.filter((x) => (until ? x.on < until : x.on <= by));
  const dueTotal = due.reduce((s, x) => s + x.amount, 0);
  const left = d.wallets - dueTotal;
  const out: string[] = [];

  const lead = d.wallets <= 0 ? "**Your spending wallets are empty.**" : `**You still have ${money(d.wallets)} in your spending wallets.**`;
  const span = until
    ? ` It has to last ${days === 1 ? "1 day" : `${days} days`}, until ${formatMedium(until)}${!ask.until && d.comes ? `, when ${d.comes.said ? `the ${money(d.comes.amount)} you said is coming arrives` : `${d.comes.what} usually comes`}` : ""}.`
    : "";
  // With a day to reach, the bills due before it come out of the same money; with none, the days are of the needs alone, and it says so.
  const needed = days !== null ? d.needsDay * days : 0;
  const reach =
    d.wallets <= 0 || lasts === null
      ? ""
      : days !== null && d.wallets >= needed + dueTotal
        ? ` It does with only ${named}, about ${money(d.needsDay)} a day: ${money(needed)}${dueTotal > 0 ? ` and the ${money(dueTotal)} due` : ""}, which leaves ${money(d.wallets - needed - dueTotal)}.`
        : days !== null && d.wallets >= needed
          ? ` It covers only ${named}, about ${money(d.needsDay)} a day, ${money(needed)} in all, but not the ${money(dueTotal)} due as well: that is ${money(needed + dueTotal - d.wallets)} short.`
          : ` With only ${named}, about ${money(d.needsDay)} a day${dueTotal > 0 ? " and nothing due paid" : ""}, it covers ${lasts === 0 ? "less than a day" : lasts === 1 ? "1 day" : `${lasts} days`}, to about ${formatMedium(addDays(d.asOf, Math.max(0, lasts - 1)))}.`;
  out.push(`${lead}${span}${reach}`);

  if (due.length > 0) {
    const list = due.slice(0, 6).map((x) => `- ${x.name}: ${money(x.amount)}, ${x.on < d.asOf ? "past due" : `due ${formatMedium(x.on)}`}`);
    out.push(
      `**${until ? "Due before then" : `Due by ${formatMedium(by)}`}: ${money(dueTotal)}${left < 0 ? `, ${money(-left)} more than you hold` : ""}.**\n${list.join("\n")}${due.length > 6 ? `\n- and ${due.length - 6} more` : ""}`,
    );
  } else if (until) out.push("Nothing falls due before then.");

  if (d.gone) out.push(`You said the ${d.gone} is not coming, so it is not counted on here.`);
  const notFixed = d.loose ? ` ${d.loose.what} came in ${d.loose.came} of the last ${d.loose.of} months, usually ${money(d.loose.usual)} in a month, on no fixed day: a chance, not a plan.` : "";
  if (!d.comes) out.push(`No money is sure to come on a day the app knows.${notFixed} If you know one, say it, like "5000 is coming on the 5th", and this is worked out to that day.`);

  const steps: string[] = [];
  if (d.wants.length > 0) steps.push(`Stop the wants first: ${d.wants.slice(0, 3).map((w) => `${w.name} (usually ${money(w.amount)} a month)`).join(", ")}.`);
  const first = due[0];
  if (left < 0 && due.length > 1 && first) steps.push(`Pay in the order they fall due, starting with ${first.name}. For what the money does not reach, ask for a later day before it is late.`);
  if (d.held > 0) steps.push(`${money(d.held)} is still set aside in this month's allocations. It is yours to use, if what it was for can wait.`);
  if (d.owedToYou.length > 0) steps.push(`Ask for what others owe you: ${d.owedToYou.slice(0, 3).map((o) => `${o.name} ${money(o.amount)}`).join(", ")}.`);
  if (d.savings > 0) steps.push(`Your savings hold ${money(d.savings)}. Use them for needs or something due, not for wants.`);
  if (steps.length > 0) out.push(`**What to do, in order:**\n${steps.map((s, i) => `${i + 1}. ${s}`).join("\n")}`);
  return out.join("\n\n");
}
