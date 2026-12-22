/**
 * What an answer says about its figures, held to the ledger.
 *
 * ── Why ────────────────────────────────────────────────────────────────────
 *
 * The figure check (`aiFigures.ts`) asks one thing: did the app work this
 * figure out? Every figure can pass and the answer still be wrong: Food given
 * Transport's total, an entry given another one's amount or day, a share that
 * does not fit its amount, a count of entries that is not the count. The
 * owner, 22 December 2026: "can you make sure its really accurate and like
 * make sure ai really know".
 *
 * Only claims that can be settled from the ledger are read, and only in the
 * shapes that leave no doubt what the figure is said to be: beside an entry's
 * number, or on a list line of its own after a name. A sentence it cannot
 * read is left alone. A false alarm would teach the owner to ignore the line.
 */
import { formatMedium } from "./dates";
import { formatMoney } from "./money";
import { costOf, incomeOf } from "./totals";
import type { IsoDate, Transaction } from "./types";

const FIG = String.raw`(?:₱|PHP\s?)(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)(?!\d|,\d|\.\d)`;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const cents = (raw: string): number => {
  const [p = "0", c = ""] = raw.replace(/,/g, "").split(".");
  return Number(p) * 100 + Number(c.padEnd(2, "0").slice(0, 2));
};
const no = (n: number): string => `#${String(n).padStart(4, "0")}`;

export interface ClaimContext {
  readonly transactions: readonly Transaction[];
  /** Record numbers in the bin: real, though not in the ledger. */
  readonly binned?: readonly number[] | undefined;
  readonly spending: readonly string[];
  readonly income: readonly string[];
  readonly asOf: IsoDate;
}

/** An entry's number with an amount or a day right beside it. */
function entryClaims(text: string, ctx: ClaimContext): string[] {
  const out: string[] = [];
  const byNumber = new Map<number, Transaction[]>();
  for (const t of ctx.transactions) byNumber.set(t.recordNumber, [...(byNumber.get(t.recordNumber) ?? []), t]);
  const one = (n: number): Transaction | undefined => {
    const all = byNumber.get(n);
    return all?.length === 1 ? all[0] : undefined;
  };
  const seen = new Set<string>();
  const say = (key: string, words: string): void => {
    if (!seen.has(key)) out.push(words);
    seen.add(key);
  };
  for (const m of text.matchAll(/#(\d{3,6})(?![\d,]*\d|\.\d)/g)) {
    const n = Number(m[1]);
    // "There is no #0999" is the answer saying so itself.
    if (/\b(?:no|not|isn'?t|without|called|numbered)\s+(?:entry\s+|record\s+)?$/i.test(text.slice(Math.max(0, (m.index ?? 0) - 24), m.index))) continue;
    if (!byNumber.has(n) && !(ctx.binned ?? []).includes(n)) say(`none${n}`, `There is no ${no(n)} in your entries.`);
  }
  // "₱120.00 more than", "to ₱150.00": a difference or a change, not what the entry is.
  const NOT_ITS = /^\s*(?:(?:to|into|instead|→)\s|(?:more|less|above|below|higher|lower|over|under|short|a\s+(?:day|week|month|year)|(?:is\s+)?(?:left|kept|in\s+all|total|of\s+(?:it|which|that)))\b)/i;
  const amounts = [
    ...[...text.matchAll(new RegExp(String.raw`#(\d{3,6})(?:\s*[,:(]\s*|\s+(?:for|at|of|was|is|cost)\s+|\s+)(?:for\s+|at\s+|of\s+)?${FIG}`, "g"))].map((m) => ({ n: Number(m[1]), c: cents(m[2] ?? ""), rest: text.slice((m.index ?? 0) + m[0].length) })),
    ...[...text.matchAll(new RegExp(String.raw`${FIG}\s*\(?\s*#(\d{3,6})\b`, "g"))].map((m) => ({ n: Number(m[2]), c: cents(m[1] ?? ""), rest: "" })),
  ];
  for (const { n, c, rest } of amounts) {
    const t = one(n);
    if (!t || NOT_ITS.test(rest) || [t.total, t.amount, t.fee].includes(c)) continue;
    say(`amt${n}`, `${no(n)} is ${formatMoney(t.total)}, not ${formatMoney(c)}.`);
  }
  for (const m of text.matchAll(/#(\d{3,6})(?:\s*[,(]\s*|\s+)(?:on\s+)?([A-Z][a-z]{2})[a-z]*\.?\s+(\d{1,2})(?!\d)/g)) {
    const t = one(Number(m[1]));
    const month = MONTHS.indexOf((m[2] ?? "").toLowerCase()) + 1;
    if (!t || month === 0) continue;
    const days = [t.date, t.coversTo ?? ""].filter(Boolean);
    if (!days.some((d) => Number(d.slice(5, 7)) === month && Number(d.slice(8, 10)) === Number(m[3])) && !(t.coversTo && t.coversTo > t.date)) say(`day${t.recordNumber}`, `${no(t.recordNumber)} is dated ${formatMedium(t.date)}.`);
  }
  return out;
}

interface Line {
  readonly name: string;
  readonly amount: number;
  readonly percent: number | null;
  readonly entries: number | null;
}

/** Runs of "Name: ₱amount" lines, one after another. */
function listsIn(text: string): Line[][] {
  const lists: Line[][] = [];
  let run: Line[] = [];
  const close = (): void => {
    if (run.length > 0) lists.push(run);
    run = [];
  };
  const LINE = new RegExp(String.raw`^\s*(?:[-•*+]\s+|\d{1,2}[.)]\s+)?([A-Za-z][^:₱]{0,40}?)\s*:\s*${FIG}(.*)$`);
  for (const raw of text.split("\n")) {
    const m = LINE.exec(raw);
    if (!m?.[1] || !m[2]) {
      if (raw.trim()) close();
      continue;
    }
    const rest = m[3] ?? "";
    const pct = /^\s*[(,]?\s*(\d{1,3}(?:\.\d+)?)\s*%/.exec(rest)?.[1];
    const count = /^[^.;]{0,24}?\b(\d{1,4})\s+entr(?:y|ies)\b/.exec(rest)?.[1];
    run.push({ name: m[1].trim(), amount: cents(m[2]), percent: pct ? Number(pct) : null, entries: count ? Number(count) : null });
  }
  close();
  return lists;
}

/** The periods an answer gives totals for, most looked at first. */
function periods(asOf: IsoDate, transactions: readonly Transaction[]): { readonly name: string; readonly has: (d: IsoDate) => boolean }[] {
  const months = [...new Set(transactions.map((t) => t.date.slice(0, 7)))].sort().reverse().slice(0, 24);
  const years = [...new Set(transactions.map((t) => t.date.slice(0, 4)))].sort().reverse();
  const label = (ym: string): string => `${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][Number(ym.slice(5, 7)) - 1] ?? ""} ${ym.slice(0, 4)}`;
  void asOf;
  return [
    ...months.map((ym) => ({ name: label(ym), has: (d: IsoDate) => d.startsWith(ym) })),
    ...years.map((y) => ({ name: y, has: (d: IsoDate) => d.startsWith(y) })),
    { name: "all of your records", has: () => true },
  ];
}

function listClaims(text: string, ctx: ClaimContext): string[] {
  const out: string[] = [];
  const known = new Map<string, string>([...ctx.spending, ...ctx.income].map((n) => [n.trim().toLowerCase(), n] as const));
  const lists = listsIn(text).map((l) => l.filter((x) => known.has(x.name.toLowerCase())));
  const spans = periods(ctx.asOf, ctx.transactions);
  for (const list of lists) {
    // Shares: every amount over its percentage points at one whole. Two that cannot share a whole are not shares of it.
    const shares = list.filter((l) => l.percent !== null && l.percent > 0 && l.percent < 100);
    if (shares.length >= 2) {
      const lo = Math.max(...shares.map((l) => l.amount / (((l.percent as number) + 0.6) / 100)));
      const hi = Math.min(...shares.map((l) => l.amount / (Math.max((l.percent as number) - 0.6, 0.05) / 100)));
      if (lo > hi) out.push("The percentages in a list above do not fit its amounts: go by the amounts.");
    }
    const wrong: Line[] = [];
    for (const line of list) {
      const name = known.get(line.name.toLowerCase()) as string;
      const income = ctx.income.includes(name) && !ctx.spending.includes(name);
      const worth = income ? incomeOf : costOf;
      const rows = ctx.transactions.filter((t) => worth(t) > 0);
      const mine = rows.filter((t) => t.item === name);
      const whole = spans.map((s) => ({ name: s.name, rows: mine.filter((t) => s.has(t.date)) })).find((s) => s.rows.length > 0 && s.rows.reduce((a, t) => a + worth(t), 0) === line.amount);
      if (whole) {
        if (line.entries !== null && line.entries !== whole.rows.length) out.push(`${name} in ${whole.name} is ${whole.rows.length} ${whole.rows.length === 1 ? "entry" : "entries"}, not ${line.entries}.`);
        continue;
      }
      wrong.push(line);
    }
    if (wrong.length === 0) continue;
    /*
     * Another listed kind's total under this name: the two were swapped, or
     * one was read off the wrong row. Said only when the rest of the list is
     * plainly that period's totals, or when the two hold each other's. A
     * proposed budget of ₱900.00 for one kind that happened to be what
     * another cost in October is neither (found by replaying old answers).
     */
    const totalIn = (name: string, has: (d: IsoDate) => boolean): number => {
      const income = ctx.income.includes(name) && !ctx.spending.includes(name);
      const worth = income ? incomeOf : costOf;
      return ctx.transactions.filter((t) => t.item === name && has(t.date)).reduce((a, t) => a + Math.max(0, worth(t)), 0);
    };
    const named = list.map((l) => ({ line: l, name: known.get(l.name.toLowerCase()) as string }));
    const bySpan = spans.map((s) => {
      const totals = named.map((n) => totalIn(n.name, s.has));
      return { s, totals, own: named.filter((n, i) => totals[i] !== 0 && totals[i] === n.line.amount).length };
    });
    const most = Math.max(...bySpan.map((x) => x.own));
    for (const line of wrong) {
      const at = list.indexOf(line);
      const me = named[at];
      if (!me) continue;
      for (const { s, totals, own } of bySpan) {
        const j = totals.findIndex((v, i) => i !== at && v !== 0 && v === line.amount);
        const other = named[j];
        if (!other || other.name === me.name) continue;
        const swapped = other.line.amount === totals[at] && totals[at] !== 0;
        const amongTotals = own > 0 && own === most && line.amount % 10_000 !== 0;
        if (!swapped && !amongTotals) continue;
        const mine = totals[at] ?? 0;
        out.push(`${formatMoney(line.amount)} is ${other.name} in ${s.name}, not ${me.name}${mine > 0 ? `, which is ${formatMoney(mine)}` : ""}.`);
        break;
      }
    }
  }
  return [...new Set(out)];
}

/** What does not fit the ledger, a line each, at most four; "" when all of it does. */
export function claimNote(answer: string, ctx: ClaimContext): string {
  const text = answer.replace(/\*\*|__/g, "").replace(/\u00a0/g, " ");
  return [...entryClaims(text, ctx), ...listClaims(text, ctx)].slice(0, 4).join("\n");
}
