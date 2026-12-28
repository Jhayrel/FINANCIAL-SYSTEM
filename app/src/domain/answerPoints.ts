/**
 * A list of points in an answer, each a name, its figure and what is said.
 *
 * "Just show 3 crucial" (the owner's phone, 28 December 2026) came back as
 * three sentences with the figures in the middle of them, and "add ui to
 * this". The same words, laid out: the name and its figure on one line, the
 * rest under it, and a way to the screen it is about when it has one.
 */

import type { GoPlace } from "./goAsk";
import { centavosIn } from "./verify";
import type { Segment } from "./richText";

export interface AnswerPoint {
  readonly name: string;
  /** Its one figure, or null when the figure said is part of a comparison and means nothing by itself. */
  readonly value: number | null;
  readonly words: string;
  readonly go: GoPlace | null;
}

const FIGURE = /(?:([\u2212-])\s?)?\u20b1\s?([\d,]+(?:\.\d{2})?)/;

/** The screen a point is about: a lender they have by name, or what the app calls its own parts. */
function placeOf(name: string, debts: readonly string[]): GoPlace | null {
  const has = (n: string): boolean => new RegExp(`(?<![a-z0-9])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z0-9])`, "i").test(name);
  if (debts.some((d) => d.trim().length > 2 && has(d)) || /\b(?:debts?|owed?|credit|loans?)\b/i.test(name)) return { screen: "debt", label: "Debt" };
  if (/\bsafe\s+to\s+spend\b|\bwallets?\b|\bnet\s+worth\b/i.test(name)) return { screen: "dashboard", label: "the Dashboard" };
  if (/\b(?:plans?|planned|planner|upcoming)\b/i.test(name)) return { screen: "planner", label: "the Planner" };
  if (/\bborrow\w*\b/i.test(name)) return { screen: "debt", label: "Debt" };
  if (/\b(?:running\s+low|(?:reached|below|at)\s+zero|minimum|is\s+due|overdue)\b/i.test(name)) return { screen: "dashboard", label: "the Dashboard" };
  if (/\bneed\w*\s+(?:a\s+)?(?:look|review|check\w*)\b/i.test(name)) return { screen: "database", label: "Needs review", review: true };
  if (/\b(?:duplicates?|twice)\b/i.test(name)) return { screen: "database", label: "the Database" };
  if (/\b(?:budgets?|spending|overspen\w*|allocations?|bills?|subscriptions?)\b/i.test(name)) return { screen: "budget", label: "Budget" };
  return null;
}

/** "₱100.00 spent of ₱80.00", "₱20.00 below your minimum": half of a comparison, never shown alone beside the name. */
const COMPARED = /^\s*(?:is\s+)?(?:spent\s+|used\s+|paid\s+)?(?:out\s+of|of|below|above|more|less|under|over|short|each|a|per|every)\b/i;

/**
 * Read from a list where every item opens with a short bold name, and has a
 * figure of its own or a screen it is about. Anything looser stays a list of
 * sentences.
 */
export function pointsOf(items: readonly (readonly Segment[])[], debts: readonly string[] = []): readonly AnswerPoint[] | null {
  if (items.length === 0 || items.length > 8) return null;
  const out: AnswerPoint[] = [];
  for (const spans of items) {
    const [first, ...rest] = spans.filter((s) => s.text.trim() !== "" || s.bold);
    const name = first?.bold ? first.text.replace(/[\s:.,]+$/, "").trim() : "";
    if (!name || name.length > 80 || name.split(/\s+/).length > 14 || /#/.test(name)) return null;
    const said = rest.map((s) => s.text).join("").replace(/^[\s:,.\u00b7-]+(?!\s?\u20b1)/, "").trim();
    // "₱80.00 spent of ₱50.00, over by ₱30.00": how far over is the figure of an "over" one.
    const past = /\bover\b/i.test(name) ? /\bover\s+by\s+(?=\u20b1)/i.exec(said) : null;
    const at = /\u20b1/.test(name) ? null : past ? FIGURE.exec(said.slice(past.index)) : FIGURE.exec(said);
    const amount = at && at.index <= 60 && (past !== null || !COMPARED.test(said.slice(at.index + at[0].length))) ? centavosIn(at[2] ?? "") : null;
    const go = placeOf(name, debts);
    if (amount === null && !go) return null;
    // "is over budget by ₱100.00" stands under its name as "Over budget by ₱100.00". A figure and nothing else is not said twice.
    const all = said.replace(/^(?:is|are|was|were)\s+(?:now\s+|currently\s+|at\s+)?/i, "");
    // The figure is beside the name already: it opens the words only where they need it ("₱340.00 left, below ...").
    const after = amount !== null && FIGURE.exec(all)?.index === 0 ? all.replace(FIGURE, "") : null;
    const words = after !== null && /^\s*(?:$|[.,:;(]|(?:as|with|because|since|due|to|on|by|for|from)\b)/i.test(after) ? after.replace(/^[\s.,:;-]+/, "") : all;
    out.push({ name, value: amount === null ? null : at?.[1] ? -amount : amount, words: words.charAt(0).toUpperCase() + words.slice(1), go });
  }
  return out.length > 1 || out[0]?.go ? out : null;
}
