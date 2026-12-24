/**
 * More about limits than what is set: "how much would be left of a 2500 food
 * limit", "am I over on anything", and what a usual month of a kind comes
 * to, for a limit that is not there yet.
 *
 * 23 December 2026 sweep: the first was answered about an allocation Food
 * does not have, the second went to the model, and "raise my food limit by
 * 500" with no limit set made one of ₱500.00.
 */
import { BUDGET_STEP, median } from "./budgetAdvice";
import { lastOfMonth, MONTH_NAMES } from "./dates";
import type { Debt } from "./debt";
import { spendingTrackByKind } from "./kinds";
import type { LimitLine } from "./limitAsk";
import { formatMoney, parseAmount, type Centavos } from "./money";
import type { MonthAllocations } from "./monthAllocation";
import type { IsoDate, Transaction } from "./types";

const monthStart = (y: number, m: number): IsoDate => `${y}-${String(m).padStart(2, "0")}-01`;

/** What a kind comes to in a usual month: the middle one of up to six full months before this one, or null with nothing to go by. */
export function usualMonthOf(kind: string, rows: readonly Transaction[], debts: readonly Debt[], asOf: IsoDate): { readonly value: Centavos; readonly months: number } | null {
  const first = rows.reduce<IsoDate>((d, t) => (t.date && t.date < d ? t.date : d), "9999-12-31").slice(0, 7);
  const totals: Centavos[] = [];
  for (let back = 1; back <= 6; back += 1) {
    const at = new Date(Date.UTC(Number(asOf.slice(0, 4)), Number(asOf.slice(5, 7)) - 1 - back, 1));
    const [y, m] = [at.getUTCFullYear(), at.getUTCMonth() + 1];
    if (monthStart(y, m).slice(0, 7) < first) break;
    totals.push(spendingTrackByKind(rows, { start: monthStart(y, m), end: lastOfMonth(y, m) }, debts).get(kind) ?? 0);
  }
  const value = median(totals);
  return totals.length > 0 && value > 0 ? { value, months: totals.length } : null;
}

export interface LimitOffer {
  /** Said after the answer: what a usual month is. */
  readonly words: string;
  readonly button: { readonly label: string; readonly words: string } | null;
}

/** A limit to set for a kind that has none, at its usual month rounded up to ₱50.00. Offered as a button, never set. */
export function limitOffer(kind: string, rows: readonly Transaction[], debts: readonly Debt[], asOf: IsoDate): LimitOffer {
  const usual = usualMonthOf(kind, rows, debts, asOf);
  if (!usual) return { words: "", button: null };
  const at = Math.ceil(usual.value / BUDGET_STEP) * BUDGET_STEP;
  return {
    words: `A usual month of ${kind} is ${formatMoney(usual.value)}, going by the last ${usual.months === 1 ? "full month" : `${usual.months} full months`}.`,
    button: { label: `Limit ${kind} to ${formatMoney(at)}`, words: `limit ${kind.toLowerCase()} to ${plain(at)}` },
  };
}
/** "4650" or "85.50": a sum as it is typed. */
const plain = (c: Centavos): string => (c % 100 === 0 ? String(c / 100) : `${Math.floor(c / 100)}.${String(c % 100).padStart(2, "0")}`);

/** A limit only supposed: the kind and the figure, or null. Setting one is `budgetAsk.ts`'s. */
export function readLimitIf(said: string, kinds: readonly string[]): { readonly kind: string; readonly limit: Centavos } | null {
  const t = said.trim().replace(/[’]/g, "'").replace(/\s+/g, " ").replace(/[?!.\s]+$/, "");
  if (!t || t.split(" ").length > 18 || /\n|#/.test(said)) return null;
  if (!/\b(?:limits?|cap|budget)\b/i.test(t)) return null;
  // Supposed, or asked of one that is not set: "would be left of a 2500 limit", "is a 2500 food limit enough", "what if my food limit was 2500".
  if (!/\b(?:would|if|suppose|say)\b/i.test(t) && !/^(?:is|was|will)\b.*\b(?:enough|ok(?:ay)?|good|realistic|too\s+(?:low|high|small|big|much|little))\b/i.test(t)) return null;
  const kind = [...kinds].filter((k) => k.trim().length > 1).sort((a, b) => b.length - a.length).find((k) => new RegExp(`(?<![a-z0-9])${k.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+")}(?:s|es)?(?![a-z0-9])`, "i").test(t));
  const figures = [...t.matchAll(/(?:₱|php\s*)?(?<![\d.])(\d[\d,]*(?:\.\d{1,2})?)\s*(k)?(?![\d.]|\s*(?:days?|weeks?|months?|times?|%))/gi)];
  if (!kind || figures.length !== 1) return null;
  const amount = parseAmount(figures[0]![1]!);
  if (amount === null || amount <= 0) return null;
  return { kind, limit: figures[0]![2] ? amount * 1000 : amount };
}

/** What a supposed limit would leave this month, held to what is spent and to a usual month. */
export function limitIfWords(ask: { readonly kind: string; readonly limit: Centavos }, f: { readonly spent: Centavos; readonly usual: { readonly value: Centavos; readonly months: number } | null; readonly set: Centavos | null; readonly asOf: IsoDate }): string {
  const month = `${MONTH_NAMES[Number(f.asOf.slice(5, 7)) - 1] ?? ""} ${f.asOf.slice(0, 4)}`;
  const left = ask.limit - f.spent;
  const lead =
    left < 0
      ? `**It would already be ${formatMoney(-left)} over.** ${ask.kind} is at ${formatMoney(f.spent)} in ${month} so far, against ${formatMoney(ask.limit)}.`
      : `**${formatMoney(left)} would be left.** ${ask.kind} is at ${formatMoney(f.spent)} in ${month} so far, of ${formatMoney(ask.limit)}.`;
  const usual = f.usual
    ? ask.limit < f.usual.value
      ? `A usual month of it is ${formatMoney(f.usual.value)}, so ${formatMoney(ask.limit)} means spending ${formatMoney(f.usual.value - ask.limit)} less a month.`
      : `A usual month of it is ${formatMoney(f.usual.value)}, so that limit holds one with ${formatMoney(ask.limit - f.usual.value)} to spare.`
    : "";
  return [lead, usual, f.set ? `The limit set now is ${formatMoney(f.set)}.` : "No limit is set on it now."].filter(Boolean).join(" ");
}

const esc = (w: string): string => w.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");

/** An order that sets a kind's limit, "limit food to 5000": the kind, and the figure when it names the whole of it. */
export function limitSetIn(said: string, kinds: readonly string[]): { readonly kind: string; readonly limit: Centavos | null } | null {
  const t = said.trim().replace(/\s+/g, " ").replace(/[?!.\s]+$/, "");
  if (!/^(?:(?:please|pls|ok(?:ay)?|now)\s+)*(?:set|limit|cap|put|make|change|raise|lower|increase|reduce)\b/i.test(t) || !/\b(?:limit|cap)\b/i.test(t) || /\n|#/.test(said)) return null;
  const named = kinds.filter((k) => k.trim().length > 1 && new RegExp(`(?<![a-z0-9])${esc(k)}(?:s|es)?(?![a-z0-9])`, "i").test(t));
  const figures = [...t.matchAll(/(?<![\d.])(\d[\d,]*(?:\.\d{1,2})?)\s*(k)?(?![\d.])/gi)];
  if (named.length !== 1 || figures.length !== 1) return null;
  const amount = parseAmount(figures[0]![1]!);
  return amount === null ? null : { kind: named[0]!, limit: /\bby\s/i.test(t) ? null : figures[0]![2] ? amount * 1000 : amount };
}

/** "How much is left of it", "am I over it", "is that enough", after a limit: a whole question, about the card's figure while it still waits. */
export function limitAgain(said: string, kind: string, waiting: Centavos | null): string | null {
  const t = said.trim().replace(/\s+/g, " ").replace(/[?!.\s]+$/, "").replace(/^(?:(?:so|and|ok(?:ay)?|but|then)\s*,?\s+)+/i, "");
  const left = /^(?:how\s+much|magkano|what)(?:'s|\s+(?:is|will\s+be|would\s+be|do\s+i\s+have))?(?:\s+(?:still|pa))?\s+(?:left|remaining|natitira)(?:\s+(?:of|on|in|for)\s+(?:it|that|this))?(?:\s+(?:now|then|this\s+month|so\s+far))*$/i.test(t);
  const over = /^(?:am\s+i|is\s+it|would\s+i\s+be|will\s+i\s+be|did\s+i\s+go)\s+(?:already\s+)?over(?:\s+(?:it|that))?(?:\s+(?:now|then|already|this\s+month))*$/i.test(t);
  const enough = /^(?:is|will|would)\s+(?:it|that|this)\s+(?:be\s+)?(?:enough|ok(?:ay)?|good|realistic|too\s+(?:low|high|small|big|much|little))(?:\s+(?:now|for\s+me|for\s+(?:a|the)\s+month))*$/i.test(t);
  if (!left && !over && !enough) return null;
  const name = kind.toLowerCase();
  if (waiting !== null) return enough ? `is a ${plain(waiting)} ${name} limit enough` : `how much would be left of a ${plain(waiting)} ${name} limit`;
  return enough ? `is my ${name} limit enough` : left ? `how much is left of my ${name} limit` : `am I over my ${name} limit`;
}

/** "Am I over on anything", "is anything over", "did I go over any limit": every line there is, at once. */
export function asksOverAnywhere(said: string): boolean {
  const t = said.trim().replace(/[’]/g, "'").replace(/\s+/g, " ").replace(/[?!.\s]+$/, "").replace(/^(?:(?:so|and|ok(?:ay)?|but|hey|now)\s*,?\s+)+/i, "");
  const ANY = String.raw`(?:any(?:thing|\s+(?:of\s+(?:them|my\s+\w+)|limits?|budgets?|allocations?|kinds?|categor(?:y|ies)|spending(?:\s+limit)?))?|something|somewhere|anywhere)`;
  const OVER = String.raw`(?:over(?:\s+(?:my\s+|the\s+|its\s+)?(?:budget|limit|spent))?|overspen(?:t|ding)|past\s+(?:my\s+|the\s+|its\s+)?(?:budget|limit)|above\s+(?:my\s+|the\s+|its\s+)?(?:budget|limit))`;
  const NOW = String.raw`(?:\s+(?:now|yet|already|this\s+month|so\s+far|right\s+now|today))*`;
  return new RegExp(
    String.raw`^(?:(?:how\s+much\s+)?(?:am\s+i|are\s+we)\s+${OVER}\s+(?:on\s+|in\s+|with\s+)?${ANY}|(?:is|are)\s+(?:there\s+)?${ANY}\s+${OVER}|(?:did|have)\s+(?:i|we)\s+(?:go(?:ne)?\s+)?${OVER}\s+(?:on\s+|in\s+|with\s+)?${ANY}|(?:which|what)(?:\s+(?:ones?|limits?|kinds?|categor(?:y|ies)|budgets?))?\s+(?:is|are|am\s+i|did\s+i\s+go)\s+${OVER}(?:\s+(?:on|in))?)${NOW}$`,
    "i",
  ).test(t);
}

/** Every line that is over, by how much, or that none is; then what there is to be over. */
export function overAnywhereWords(f: { readonly budget: Centavos; readonly spent: Centavos; readonly limits: readonly LimitLine[]; readonly allocations: MonthAllocations; readonly asOf: IsoDate; /** The budget's two halves, said when how much is asked. */ readonly halves?: string }): string {
  const month = `${MONTH_NAMES[Number(f.asOf.slice(5, 7)) - 1] ?? ""} ${f.asOf.slice(0, 4)}`;
  const over = [
    ...(f.budget > 0 && f.spent > f.budget ? [{ name: "The month's budget", by: f.spent - f.budget, of: `${formatMoney(f.spent)} of ${formatMoney(f.budget)}` }] : []),
    ...f.limits.filter((l) => l.spent > l.limit).map((l) => ({ name: `${l.kind}'s limit`, by: l.spent - l.limit, of: `${formatMoney(l.spent)} of ${formatMoney(l.limit)}` })),
    ...f.allocations.lines.filter((s) => s.left < 0).map((s) => ({ name: `The ${s.name} allocation`, by: -s.left, of: `${formatMoney(s.spent)} of ${formatMoney(s.line.amount)}` })),
  ].sort((a, b) => b.by - a.by);
  const near = f.limits.filter((l) => l.spent <= l.limit && l.spent * 10 >= l.limit * 9);
  const has = [f.budget > 0 ? "the month's budget" : "", f.limits.length > 0 ? `${f.limits.length} ${f.limits.length === 1 ? "limit" : "limits"}` : "", f.allocations.lines.length > 0 ? `${f.allocations.lines.length} ${f.allocations.lines.length === 1 ? "allocation" : "allocations"}` : ""].filter(Boolean);
  if (has.length === 0) return `Nothing is set for ${month} to go over: no budget, no limit on a kind of spending and no allocation. ${formatMoney(f.spent)} is spent so far. To set one, say "set my budget to 20000" or "limit food to 3000".`;
  const checked = `Checked: ${has.length < 2 ? has[0] : `${has.slice(0, -1).join(", ")} and ${has[has.length - 1]}`}.${f.budget > 0 ? "" : ` No budget is set for the month.`}`;
  if (over.length === 0) return [`**Nothing is over in ${month}.**`, near.length > 0 ? `Close to it: ${near.map((l) => `${l.kind}, ${formatMoney(l.limit - l.spent)} left of ${formatMoney(l.limit)}`).join("; ")}.` : "", checked].filter(Boolean).join(" ");
  if (over.length === 1 && f.halves !== undefined) return `**By ${formatMoney(over[0]!.by)}**: ${over[0]!.name.charAt(0).toLowerCase()}${over[0]!.name.slice(1)} in ${month}, ${over[0]!.of}.${over[0]!.name === "The month's budget" ? ` ${f.halves}` : ""}`;
  if (over.length === 1) return `**${over[0]!.name} is ${formatMoney(over[0]!.by)} over in ${month}**: ${over[0]!.of}. Nothing else is over. ${checked}`;
  return [`**${over.length} are over in ${month}:**`, ...over.map((o) => `- ${o.name}: ${formatMoney(o.by)} over, ${o.of}`), checked].join("\n");
}
