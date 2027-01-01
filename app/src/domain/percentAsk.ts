/**
 * "How much is 15% of my December spending", "what is 10 percent of my
 * income last month", "20% of 4500": the part, worked out.
 *
 * 1 January 2027 sweep: it answered with the whole month's spending and
 * never the 15%.
 */
import { isEverything, stretchIn, thingIn, withoutStretch, type FigureLists, type Stretch, type Thing } from "./figureAsk";
import { formatMoney, parseAmount, type Centavos } from "./money";

export interface PercentAsk {
  readonly pct: number;
  /** A sum of its own, or what a kind, an account or everything came to over some days. */
  readonly of: { readonly kind: "sum"; readonly sum: Centavos } | { readonly kind: "figure"; readonly of: Thing; readonly when: Stretch; readonly income: boolean };
}

export function readPercentAsk(text: string, lists: FigureLists): PercentAsk | null {
  const t = text.trim().replace(/[?.!\s]+$/, "").replace(/\s+/g, " ");
  const m = /^(?:(?:so|and|ok|what|how\s+much|magkano)\b[\s']*(?:s\b|is|are|would\s+be|ang)?\s*)+(\d{1,3}(?:\.\d{1,2})?)\s*(?:%|percent)\s+(?:of|sa|ng)\s+(.+)$/i.exec(t);
  const pct = m ? Number(m[1]) : 0;
  if (!m || !(pct > 0 && pct <= 100)) return null;
  const rest = m[2]!;
  const bare = /^(?:₱|php\s*)?\d[\d,]*(?:\.\d{1,2})?(?:\s*pesos?)?$/i.test(rest) ? parseAmount(rest.replace(/^(?:₱|php\s*)|\s*pesos?$/gi, "")) : null;
  if (bare !== null && bare > 0) return { pct, of: { kind: "sum", sum: bare } };
  const when = stretchIn(rest, lists.asOf);
  // "December spending" says the month with no "in": read the same.
  if (!when || /\b(?:budget|limit|balance|savings?|debts?|owe)\b/i.test(rest)) return null;
  const income = /\b(?:income|earnings?|earned|salary|sahod|kita|came\s+in|received)\b/i.test(rest);
  const left = withoutStretch(rest).replace(/\b(?:income|earnings?|earned|came\s+in|received|what|total|all)\b/gi, " ");
  const of = thingIn(left, lists.reference);
  return of && !(income && !isEverything(of)) ? { pct, of: { kind: "figure", of, when, income } } : null;
}

/** The answer, from what the whole came to. */
export function percentWords(pct: number, whole: Centavos, named: string): string {
  const part = Math.round((whole * Math.round(pct * 100)) / 10_000);
  if (whole === 0) return `Nothing ${named}, so ${pct}% of it is ${formatMoney(0)}.`;
  return `**${pct}% of ${formatMoney(whole)} is ${formatMoney(part)}.**${named ? ` ${formatMoney(whole)} is what ${named}.` : ""} The rest is ${formatMoney(whole - part)}.`;
}
