/**
 * A month gone through in date order: what comes in, what falls due, what is
 * left after each, and the first day it does not reach.
 *
 * "Go through January in date order, tell me the first day I run short, by
 * how much, and the one thing I should move or skip" (the owner's test, 28
 * December 2026) got the answer to another question: how long the money
 * lasts until a pay. The words then said January 1 beside figures that run
 * short on January 6, and to skip a plan that falls after it.
 *
 * Only what is written down is walked: money expected, bills, subscriptions,
 * debts and plans. Everyday spending has no day, so it is said beside it.
 */

import { addDays, daysInMonth, formatMedium, MONTH_NAMES } from "./dates";
import { formatMoney, parseAmount, type Centavos } from "./money";
import type { IsoDate, Transaction } from "./types";

export interface WalkAsk {
  readonly year: number;
  readonly month: number;
  /** Income as they said it: how much, and the day it is late until. */
  readonly incomes: readonly { readonly name: string; readonly amount: Centavos | null; readonly notBefore: number | null }[];
}

const escaped = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The month they name, this one or one ahead. Null when none is. */
function monthSaid(text: string, asOf: IsoDate): { year: number; month: number } | null {
  const [y, m] = [Number(asOf.slice(0, 4)), Number(asOf.slice(5, 7))];
  if (/\bnext\s+month\b/i.test(text)) return m === 12 ? { year: y + 1, month: 1 } : { year: y, month: m + 1 };
  const at = MONTH_NAMES.findIndex((n, i) => new RegExp(i === 4 ? String.raw`\b(?:in|this|of|through|for)\s+may\b` : `\\b${n}\\b`, "i").test(text));
  if (at >= 0) return { year: at + 1 < m ? y + 1 : y, month: at + 1 };
  return /\bthis\s+month\b/i.test(text) ? { year: y, month: m } : null;
}

export function readDayWalk(text: string, asOf: IsoDate, incomeNames: readonly string[]): WalkAsk | null {
  const ordered = /\b(?:in|by)\s+(?:date|day)\s+order\b|\bday\s+by\s+day\b|\bdate\s+by\s+date\b|\bby\s+date\b/i.test(text);
  const shortOn = /\b(?:first|what|which)\s+(?:day|date)\b[^.?!]{0,30}\b(?:run|go|am|fall|be|get)?\s*(?:short|out|negative|below\s+zero|broke)\b/i.test(text);
  if (!shortOn && !(ordered && /\b(?:short|run\s+out|enough|left|cover|bills?)\b/i.test(text))) return null;
  if (/\b(?:chart|graph|plot)\b/i.test(text)) return null;
  const at = monthSaid(text, asOf);
  if (!at) return null;
  const incomes = incomeNames.flatMap((name) => {
    const first = name.split(/\s+/)[0] ?? name;
    if (first.length < 4) return [];
    const m = new RegExp(String.raw`\b${escaped(first)}\b([^.;]{0,60})`, "i").exec(text);
    if (!m) return [];
    // Its own words end where the next thing is named.
    const near = (m[1] ?? "").split(/,(?!\d{3})/)[0] ?? "";
    const late = /\b(?:late|delayed?|until|till|by|on|after)\b[^\d]{0,16}(\d{1,2})(?:st|nd|rd|th)\b/i.exec(near);
    const figure = /(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d{3,}(?:\.\d{1,2})?)(k?)\b/i.exec(near.replace(late?.[0] ?? "\u0000", " "));
    const amount = figure ? parseAmount(figure[1]!) : null;
    return amount !== null || late ? [{ name, amount, notBefore: late ? Number(late[1]) : null }] : [];
  });
  return { ...at, incomes };
}

export interface WalkStep {
  readonly on: IsoDate;
  readonly name: string;
  /** In above zero, out below it. */
  readonly amount: Centavos;
  readonly kind: "income" | "plan" | "subscription" | "bill" | "debt" | "allocation";
  /** Why this day or this figure, when it was not given: "its usual day". */
  readonly note?: string;
}

/** What an income usually is in a month, and the day it usually comes, from the last six whole months. Null when it hardly comes. */
export function usualIncomeOf(name: string, rows: readonly Transaction[], asOf: IsoDate): { readonly amount: Centavos; readonly day: number; readonly steady: boolean } | null {
  const months = new Map<string, { total: Centavos; days: number[] }>();
  const here = asOf.slice(0, 7);
  const ago = Number(here.slice(0, 4)) * 12 + Number(here.slice(5, 7)) - 1 - 6;
  const back = `${Math.floor(ago / 12)}-${String((ago % 12) + 1).padStart(2, "0")}`;
  for (const t of rows) {
    const m = t.date.slice(0, 7);
    if (t.type !== "Revenue" || t.item !== name || t.category === "Opening" || m >= here || m < back) continue;
    const got = months.get(m) ?? { total: 0, days: [] };
    months.set(m, { total: got.total + t.total, days: [...got.days, Number(t.date.slice(8, 10))] });
  }
  if (months.size < 3) return null;
  const middle = (list: number[]): number => {
    const s = [...list].sort((a, b) => a - b);
    return Math.round(((s[Math.floor((s.length - 1) / 2)] ?? 0) + (s[Math.floor(s.length / 2)] ?? 0)) / 2);
  };
  const all = [...months.values()];
  const amount = middle(all.map((m) => m.total));
  // Near its middle in four of the six: money that can be counted on. Odd jobs come every month and never the same.
  const near = all.filter((m) => m.total >= amount * 0.5 && m.total <= amount * 1.5).length;
  return { amount, day: middle(all.map((m) => Math.min(...m.days))), steady: near >= 4 };
}

/** The order things happen in on one day: money in first, so a bill due on payday is paid by it. */
const inOrder = (steps: readonly WalkStep[]): WalkStep[] => [...steps].sort((a, b) => a.on.localeCompare(b.on) || b.amount - a.amount);

/** The first step after which nothing is left, and how far under it goes. */
export function firstShort(open: Centavos, steps: readonly WalkStep[]): { readonly at: WalkStep; readonly by: Centavos } | null {
  let left = open;
  for (const s of inOrder(steps)) {
    left += s.amount;
    if (left < 0) return { at: s, by: -left };
  }
  return null;
}

/** What is easiest to move, first: a plan is their own to place, a debt costs a charge when it is late. */
const EASE: Record<WalkStep["kind"], number> = { plan: 0, allocation: 1, subscription: 2, bill: 3, debt: 4, income: 9 };

export interface WalkMove {
  readonly step: WalkStep;
  readonly to: IsoDate | null;
  /** What is still short once it is moved; 0 when it settles the month. */
  readonly still: Centavos;
  readonly stillOn: IsoDate | null;
}

/** The one thing to move so the first short day is not short, the smallest and easiest that does it. */
export function moveToMake(open: Centavos, steps: readonly WalkStep[]): WalkMove | null {
  const short = firstShort(open, steps);
  if (!short) return null;
  // To a day money comes in, the first of them that settles it: a few pesos of interest settle nothing.
  const later = inOrder(steps).filter((s) => s.amount > 0 && s.on > short.at.on);
  const out = steps.filter((s) => s.amount < 0 && s.on <= short.at.on);
  const tried = out.flatMap((step): WalkMove[] => {
    const rest = steps.filter((s) => s !== step);
    const to = (on: IsoDate | null): WalkMove => {
      const after = firstShort(open, on ? [...rest, { ...step, on }] : rest);
      return { step, to: on, still: after?.by ?? 0, stillOn: after?.at.on ?? null };
    };
    return later.length > 0 ? later.map((s) => to(s.on)) : [to(null)];
  });
  return (
    tried
      // Later is better than sooner, none is best; then the easiest, then the smallest.
      .sort((a, b) => (b.stillOn ?? "9999").localeCompare(a.stillOn ?? "9999") || EASE[a.step.kind] - EASE[b.step.kind] || b.step.amount - a.step.amount || (a.to ?? "").localeCompare(b.to ?? ""))[0] ?? null
  );
}

/** The first day the money ends when a usual day's spending goes out too, from the day after today. */
export function shortWithDays(open: Centavos, steps: readonly WalkStep[], usualDay: Centavos, from: IsoDate, to: IsoDate): { readonly on: IsoDate; readonly by: Centavos } | null {
  if (usualDay <= 0) return null;
  let left = open;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    left += steps.filter((s) => s.on === d).reduce((sum, s) => sum + s.amount, 0) - (d === from ? 0 : usualDay);
    if (left < 0) return { on: d, by: -left };
  }
  return null;
}

/** "the 2nd", "the 11th". */
export const nthDay = (n: number): string => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

const minus = (c: Centavos): string => (c < 0 ? `\u2212${formatMoney(-c)}` : formatMoney(c));
const shortDay = (d: IsoDate): string => `${(MONTH_NAMES[Number(d.slice(5, 7)) - 1] ?? "").slice(0, 3)}\u00a0${Number(d.slice(8, 10))}`;

export function dayWalkWords(input: { readonly open: Centavos; readonly year: number; readonly month: number; readonly steps: readonly WalkStep[]; readonly usualDay: Centavos; readonly asOf: IsoDate; readonly left?: readonly string[] }): string {
  const { open, steps, usualDay, asOf } = input;
  const name = `${MONTH_NAMES[input.month - 1] ?? ""} ${input.year}`;
  const list = inOrder(steps);
  const short = firstShort(open, list);
  let left = open;
  const rows = list.map((s) => {
    left += s.amount;
    return `| ${shortDay(s.on)} | ${s.name} | ${s.amount > 0 ? "+" : ""}${minus(s.amount)} | ${minus(left)} |`;
  });
  const end = left;
  const head = short
    ? `**You first run short on ${formatMedium(short.at.on)}, by ${formatMoney(short.by)}**, when ${short.at.name} (${formatMoney(-short.at.amount)}) falls due.`
    : `**On what is written down, you do not run short in ${name}.** After everything on it, ${formatMoney(end)} is left.`;
  const move = moveToMake(open, list);
  const advice = !move
    ? ""
    : `**The one thing to move: ${move.step.name}, ${formatMoney(-move.step.amount)}**${move.to ? `, to ${formatMedium(move.to)}, when money comes in` : ", as nothing is expected in after it"}. ${
        move.still === 0
          ? `Then nothing is short in ${name}.`
          : `Then the first short day is ${formatMedium(move.stillOn!)}, by ${formatMoney(move.still)}, so that one needs moving or more coming in too.`
      }${move.step.kind === "debt" ? " Paying a debt late can add a charge, so pay what you can by its day first." : ""}`;
  const plans = short ? list.filter((s) => s.kind === "plan" && s.on > short.at.on) : [];
  const noted = list.filter((s) => s.note).map((s) => `${s.name}: ${s.note}`);
  const days = daysInMonth(input.year, input.month);
  const lastDay = `${input.year}-${String(input.month).padStart(2, "0")}-${days}` as IsoDate;
  const daily = shortWithDays(open, list, usualDay, asOf, lastDay);
  // What it rests on: the one income whose day nobody gave, should it come later.
  const leans = short
    ? null
    : (list
        .filter((s) => s.kind === "income")
        .map((s) => ({ s, then: firstShort(open, list.filter((x) => x !== s)) }))
        .find((x) => x.then !== null && x.then.at.on >= x.s.on) ?? null);
  const holds = leans ? moveToMake(open, list.filter((x) => x !== leans.s)) : null;
  return [
    head,
    daily && (!short || daily.on < short.at.on) ? `**With everyday spending it ends sooner: ${formatMedium(daily.on)}**, at a usual ${formatMoney(usualDay)} a day. That spending has no day of its own, so it is not in the table.` : "",
    [`| Day | What | Amount | Left |`, "|---|---|---:|---:|", `| ${shortDay(asOf)} | In your spending wallets | | ${minus(open)} |`, ...rows].join("\n"),
    advice,
    leans?.then ? `**It rests on the ${leans.s.name} coming before ${formatMedium(leans.then.at.on)}.** If it comes later, that is the first day you run short, by ${formatMoney(leans.then.by)}, when ${leans.then.at.name} falls due${holds ? `, and the one thing to move is ${holds.step.name} (${formatMoney(-holds.step.amount)})` : ""}.` : "",
    plans.length > 0 ? `Skipping ${plans.map((p) => `${p.name} (${formatMoney(-p.amount)}, ${shortDay(p.on)})`).join(" or ")} does not help that day: it falls after it.` : "",
    usualDay > 0 && !(daily && (!short || daily.on < short.at.on)) ? `Everyday spending is not in the table: at a usual ${formatMoney(usualDay)} a day it takes about ${formatMoney(usualDay * days)} over the month${daily ? "" : ", and the money still lasts it"}.` : "",
    noted.length > 0 ? `Taken as: ${noted.join("; ")}.` : "",
    input.left?.length ? `Not counted: ${input.left.join(", ")}, which comes in uneven amounts.` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}
