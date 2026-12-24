/**
 * "What did I save this month?", "how much did I put in savings last
 * month?", "magkano naipon ko this year": money moved into the savings
 * accounts in a period, by account, less what was taken back out, with
 * interest and income paid straight into savings said apart.
 *
 * With the AI off it got the month's summary instead (3 November 2026
 * replay): the answer was in the ledger all along.
 */
import { formatMedium, lastOfMonth, MONTH_NAMES } from "./dates";
import { stretchIn } from "./figureAsk";
import { formatMoney, type Centavos } from "./money";
import { rangeTotals } from "./totals";
import type { IsoDate, Transaction } from "./types";

export interface SavedAsk {
  readonly from: IsoDate;
  readonly to: IsoDate;
  readonly name: string;
}

const ASKS = /\b(?:what|how\s+much|magkano)\b[^?.!]{0,40}\b(?:did\s+i\s+|have\s+i\s+|i\s+|ko\s+)?(?:save|saved|saving|savings|ipon|naipon|deposit(?:ed)?|put\s+(?:in|into)\s+(?:my\s+)?savings?)\b/i;

export function readSavedAsk(text: string, asOf: IsoDate): SavedAsk | null {
  const t = text.trim();
  if (!ASKS.test(t) || /\b(?:plan|goal|need|should|to\s+save|can\s+i|will|would|could|for\s+a|(?:what\s+)?if\s+(?:i|we)|kung)\b/i.test(t) || /\d{3,}/.test(t.replace(/\b20\d{2}\b/g, ""))) return null;
  const y = Number(asOf.slice(0, 4));
  const mo = Number(asOf.slice(5, 7));
  // Any other period, as said: "how much did I save in july" was answered with August (23 December 2026 sweep).
  const said = stretchIn(t, asOf);
  if (said && !/\b(?:last\s+month|this\s+year|the\s+year|last\s+year|ytd)\b/i.test(t)) {
    if (said.from > asOf) return null;
    const running = said.to >= asOf && said.from < said.to && !/^(?:this|today|since)/i.test(said.name);
    return { from: said.from, to: said.to > asOf ? asOf : said.to, name: `${said.name}${running ? " so far" : ""}` };
  }
  const month = (yy: number, mm: number): SavedAsk => ({ from: `${yy}-${String(mm).padStart(2, "0")}-01`, to: lastOfMonth(yy, mm), name: `${MONTH_NAMES[mm - 1]} ${yy}` });
  if (/\blast\s+month\b/i.test(t)) return mo === 1 ? month(y - 1, 12) : month(y, mo - 1);
  if (/\b(?:this|the)\s+year\b|\bso\s+far\s+this\s+year\b|\bytd\b/i.test(t)) return { from: `${y}-01-01`, to: asOf, name: `${y} so far` };
  if (/\blast\s+year\b/i.test(t)) return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31`, name: String(y - 1) };
  return { ...month(y, mo), to: asOf, name: `${MONTH_NAMES[mo - 1]} ${y} so far` };
}

/** The answer, from the ledger: transfers into savings less out of them, and what landed there on its own. */
export function savedAnswer(ask: SavedAsk, transactions: readonly Transaction[], wallets: readonly string[], savings: readonly string[]): string {
  const spend = new Set(wallets);
  const save = new Set(savings);
  const inPeriod = transactions.filter((t) => t.date >= ask.from && t.date <= ask.to);
  const into = new Map<string, Centavos>();
  let moved = 0;
  let back = 0;
  let grew = 0;
  const numbers: string[] = [];
  for (const t of inPeriod) {
    if (t.type === "Transfer" && !save.has(t.fromWallet) && save.has(t.toWallet)) {
      moved += t.amount;
      into.set(t.toWallet, (into.get(t.toWallet) ?? 0) + t.amount);
      numbers.push(`#${String(t.recordNumber).padStart(4, "0")}`);
    } else if (t.type === "Transfer" && save.has(t.fromWallet) && spend.has(t.toWallet)) {
      back += t.amount;
    } else if (t.type === "Revenue" && save.has(t.toWallet)) {
      grew += t.amount;
    }
  }
  const net = moved - back;
  const where = [...into.entries()].sort((a, b) => b[1] - a[1]).map(([a, c]) => `${formatMoney(c)} into ${a}`);
  const lead =
    moved === 0
      ? `Nothing was moved into savings in ${ask.name}.`
      : `In ${ask.name} you moved ${formatMoney(moved)} into savings: ${where.join(", ")}${numbers.length <= 4 ? ` (${numbers.join(", ")})` : ""}.`;
  const out = back > 0 ? ` ${formatMoney(back)} was taken back out to your wallets, so savings grew by ${formatMoney(net)} from what you moved.` : moved > 0 ? " Nothing was taken back out." : "";
  const extra = grew > 0 ? ` On top of that, ${formatMoney(grew)} came straight into savings (interest and the like).` : "";
  const when = ask.to < ask.from ? "" : ` Counted from ${formatMedium(ask.from)} to ${formatMedium(ask.to)}.`;
  return `${lead}${out}${extra}${when}`;
}

/* -- Month by month ---------------------------------------------------------- */

const SAVE = String.raw`(?:sav(?:e|ed|ing|ings)|ipon|naipon|(?:put|set)\s+(?:aside|away)|put\s+(?:in|into)\s+(?:my\s+)?savings)`;

export interface SavedMonths {
  readonly year: number;
  /** Which month was asked for, when one was. */
  readonly end: "most" | "least" | null;
}

/** "Which month did I save the most", "how much do I save every month", "do I save anything every month". */
export function readSavedMonths(said: string, asOf: IsoDate): SavedMonths | null {
  const t = said.trim().replace(/\s+/g, " ").replace(/[?!.\s]+$/, "").replace(/^(?:(?:and|so|ok(?:ay)?|but|hey)\s*,?\s+)+/i, "");
  if (t.length > 90 || !new RegExp(String.raw`\b${SAVE}\b`, "i").test(t) || /\b(?:can|could|should|will|would|need|must|want|if|plan|goal|to\s+save|for\s+a)\b/i.test(t) || /\d/.test(t.replace(/\b20\d{2}\b/g, ""))) return null;
  const year = Number(/\b20\d{2}\b/.exec(t)?.[0] ?? (/\blast\s+year\b/i.test(t) ? Number(asOf.slice(0, 4)) - 1 : asOf.slice(0, 4)));
  const which = /^(?:which|what|in\s+(?:which|what)|anong|aling)\s+(?:is\s+the\s+)?months?\b/i.test(t);
  const end = /\b(?:most|more|best|highest|biggest)\b/i.test(t) ? "most" : /\b(?:least|less|worst|lowest|smallest)\b/i.test(t) ? "least" : null;
  if (which && end) return { year, end };
  return /\b(?:do|did|have|am|how\s+much|what)\b/i.test(t) && /\b(?:every|each|per|a|monthly)\s*(?:month)?\b/i.test(t) && /\bmonth(?:ly|s)?\b/i.test(t) && !/\b(?:this|last|next)\s+month\b/i.test(t) ? { year, end: null } : null;
}

/** Each month of the year: what went into savings, less what was taken back out, beside what the month left over. */
export function savedMonthsWords(ask: SavedMonths, input: { readonly rows: readonly Transaction[]; readonly transactions: readonly Transaction[]; readonly wallets: readonly string[]; readonly savings: readonly string[]; readonly asOf: IsoDate }): string {
  const [spend, save] = [new Set(input.wallets), new Set(input.savings)];
  const year = String(ask.year);
  const seen = input.transactions.filter((t) => t.date.startsWith(year) && t.date <= input.asOf);
  if (seen.length === 0) return `No entry is on record in ${year}, so there is nothing to work it out from.`;
  const first = seen.reduce((d, t) => (t.date < d ? t.date : d), seen[0]!.date);
  const until = input.asOf.startsWith(year) ? Number(input.asOf.slice(5, 7)) : 12;
  const months = Array.from({ length: until - Number(first.slice(5, 7)) + 1 }, (_, i) => {
    const m = Number(first.slice(5, 7)) + i;
    const ym = `${year}-${String(m).padStart(2, "0")}`;
    const own = seen.filter((t) => t.date.startsWith(ym) && t.type === "Transfer");
    const sum = (some: readonly Transaction[]): Centavos => some.reduce((v, t) => v + t.amount, 0);
    const end = lastOfMonth(ask.year, m);
    const totals = rangeTotals(input.rows, `${ym}-01`, end > input.asOf ? input.asOf : end);
    return {
      name: MONTH_NAMES[m - 1]!,
      running: end > input.asOf,
      into: sum(own.filter((t) => !save.has(t.fromWallet) && save.has(t.toWallet))),
      out: sum(own.filter((t) => save.has(t.fromWallet) && spend.has(t.toWallet))),
      left: totals.revenue - totals.total,
    };
  });
  const kept = (m: (typeof months)[number]): Centavos => m.into - m.out;
  const full = months.filter((m) => !m.running);
  const some = months.filter((m) => m.into > 0);
  const all = months.reduce((v, m) => v + kept(m), 0);
  const sorted = [...(full.length > 0 ? full : months)].sort((a, b) => (ask.end === "least" ? kept(a) - kept(b) : kept(b) - kept(a)));
  const top = sorted[0]!;
  // Two months or more at the same figure: none of them is the one (24 December 2026).
  const same = sorted.filter((m) => kept(m) === kept(top));
  const names = same.map((m) => m.name);
  const beside = (m: (typeof months)[number]): string => (m.left >= 0 ? `${formatMoney(m.left)} more came in than went out that month` : `${formatMoney(-m.left)} more went out than came in that month`);
  const lead =
    some.length === 0
      ? `**Nothing was moved into savings in ${year}${until < 12 ? " so far" : ""}.**`
      : ask.end && same.length > 1
        ? `**${same.length === sorted.length ? `No month stands out: every full month of ${year} was the same` : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]!} ${year} tie`}, ${formatMoney(Math.abs(kept(top)))} ${kept(top) < 0 ? "more out of savings than into them" : "into savings"}${same.length === sorted.length ? "" : " each"}.**`
      : ask.end
        ? `**${top.name} ${year} is the month you saved the ${ask.end}: ${kept(top) < 0 ? `${formatMoney(-kept(top))} more came out of savings than went in` : `${formatMoney(kept(top))} into savings`}**, and ${beside(top)}.`
        : some.length === months.length
          ? `**Yes: something went into savings in every month of ${year}${until < 12 ? " so far" : ""}**, about ${formatMoney(Math.round(all / months.length))} a month after what was taken back out.`
          : `**Not every month: money went into savings in ${some.length} of ${months.length} months of ${year}**, about ${formatMoney(Math.round(all / months.length))} a month after what was taken back out.`;
  const short = full.filter((m) => kept(m) > 0 && m.left < 0);
  const hollow = short.length > 0 ? `\n\nIn ${short.length === 1 ? `${short[0]!.name}, more went out than came in even so` : `${short.length} of them, more went out than came in even so`}: what was saved there came from money already in your wallets, not from that month's income.` : "";
  const table = `| Month | Into savings | Taken out | Left over |\n|---|---:|---:|---:|\n${months.map((m) => `| ${m.name}${m.running ? " so far" : ""} | ${formatMoney(m.into)} | ${formatMoney(m.out)} | ${m.left < 0 ? "\u2212" : ""}${formatMoney(Math.abs(m.left))} |`).join("\n")}`;
  return `${lead}\n\n${table}\n\nLeft over is what came in less what went out.${hollow}`;
}

/* -- Whether it was good ----------------------------------------------------- */

const GOOD = String.raw`(?:good|enough|ok(?:ay)?|bad|healthy|normal|a\s+lot|much|low|high|too\s+(?:low|little|much)|fine|great)`;

/** "Is that good", "is that enough", after what was saved: a question of its own, about those days. */
export function savedGoodAgain(said: string, was: SavedAsk): string | null {
  const t = said.trim().replace(/[?!.\s]+$/, "").replace(/^(?:(?:and|so|ok(?:ay)?|but)\s*,?\s+)+/i, "");
  if (!new RegExp(String.raw`^(?:is|was)\s+(?:that|it|this)\s+(?:a\s+)?${GOOD}(?:\s+(?:amount|for\s+me|or\s+(?:not|bad)|already|na))*$`, "i").test(t)) return null;
  return `is what I saved from ${formatMedium(was.from)} to ${formatMedium(was.to)} good`;
}

/** "Is what I saved this year good": the days it is about, or null. */
export function readSavedGood(said: string, asOf: IsoDate): SavedAsk | null {
  const t = said.trim().replace(/\s+/g, " ").replace(/[?!.\s]+$/, "");
  const days = /^is what i saved from (\w+ \d{1,2}, \d{4}) to (\w+ \d{1,2}, \d{4}) good$/i.exec(t);
  if (days) {
    const [from, to] = [days[1]!, days[2]!].map((d) => new Date(`${d} UTC`).toISOString().slice(0, 10));
    const whole = from!.slice(0, 7) === to!.slice(0, 7);
    const year = from!.endsWith("-01-01") && from!.slice(0, 4) === to!.slice(0, 4);
    return { from: from!, to: to!, name: whole && from!.endsWith("-01") ? `${MONTH_NAMES[Number(from!.slice(5, 7)) - 1]} ${from!.slice(0, 4)}` : year ? from!.slice(0, 4) : `the days from ${days[1]} to ${days[2]}` };
  }
  const own = new RegExp(String.raw`^(?:is|was)\s+(?:what\s+i(?:'ve|\s+have)?\s+saved|my\s+saving)\b(.*?)\s+${GOOD}$`, "i").exec(t);
  return own ? readSavedAsk(`how much did i save ${own[1] ?? ""}`.trim(), asOf) : null;
}

/** Whether it was good, by their own money: its share of what came in, and whether spending stayed under that. No outside rule is brought in. */
export function savedGoodWords(ask: SavedAsk, transactions: readonly Transaction[], wallets: readonly string[], savings: readonly string[]): string {
  const [spend, save] = [new Set(wallets), new Set(savings)];
  const rows = transactions.filter((t) => t.date >= ask.from && t.date <= ask.to);
  const net = rows.reduce((s, t) => s + (t.type !== "Transfer" ? 0 : !save.has(t.fromWallet) && save.has(t.toWallet) ? t.amount : save.has(t.fromWallet) && spend.has(t.toWallet) ? -t.amount : 0), 0);
  const { revenue: income, total: spending } = rangeTotals(transactions, ask.from, ask.to);
  if (income <= 0) return `Nothing came in during ${ask.name}, so there is nothing to measure it against. ${net > 0 ? `${formatMoney(net)} went into savings, and ${formatMoney(spending)} was spent.` : `${formatMoney(spending)} was spent.`}`;
  const share = Math.round((net * 1000) / income) / 10;
  const months = new Set(rows.map((t) => t.date.slice(0, 7))).size;
  const each = months > 1 && net > 0 ? ` That is ${formatMoney(Math.round(net / months))} a month on average.` : "";
  if (net <= 0) return `**Not yet.** Nothing was kept in savings in ${ask.name}: ${net < 0 ? `${formatMoney(-net)} more was taken out than put in. ` : ""}${formatMoney(income)} came in and ${formatMoney(spending)} was spent.`;
  if (spending > income) return `**Only partly.** ${formatMoney(net)} went into savings in ${ask.name}, ${share}% of the ${formatMoney(income)} that came in, but ${formatMoney(spending)} was spent: ${formatMoney(spending - income)} more than came in. So what was saved came out of money you already had.${each}`;
  return `**Yes, it came out of what you earned.** ${formatMoney(net)} went into savings in ${ask.name}, ${share}% of the ${formatMoney(income)} that came in, and spending stayed under that at ${formatMoney(spending)}.${each}`;
}
