/**
 * A figure an answer calls safe to spend that is not the app's.
 *
 * 8 December 2026, asked "So did I do good this month?": "After accounting
 * for remaining bills, you have PHP (a figure) safe to spend in your wallets
 * for the rest of the month." The figure was the wallets less the bills, one
 * step from two given figures, so the figure check let it through. The
 * Dashboard's safe to spend also held back a plan and what falls due early
 * next month, and was PHP 0.00.
 *
 * Reported under the answer, never corrected, like every other check.
 */

import { figuresIn } from "./aiFigures";
import type { Centavos } from "./money";

/** "PHP 1,234.00 safe to spend", "PHP 1,234.00 is safe", "safe to spend is PHP 1,234.00", "safe to spend: PHP ...". */
const CALLED_SAFE: readonly RegExp[] = [
  /((?:php|₱)\s*-?[\d,]+(?:\.\d{1,2})?)\**\s+(?:(?:is|as)\s+)?(?:still\s+)?safe(?:\s+to\s+spend)?\b/gi,
  /\bsafe\s+to\s+spend(?:\s+(?:today|now|until\s+[a-z]+\s+\d{1,2}|for\s+the\s+rest\s+of\s+the\s+month|this\s+month))?\s*(?:is|of|at|:|=)\s*\**((?:php|₱)\s*-?[\d,]+(?:\.\d{1,2})?)/gi,
];

/** The figures called safe to spend that are none of the app's own, in centavos. */
export function safeSlips(answer: string, allowed: readonly Centavos[]): Centavos[] {
  const ok = new Set(allowed.map(Math.abs));
  const out: Centavos[] = [];
  for (const re of CALLED_SAFE) {
    for (const m of answer.matchAll(re)) {
      const f = figuresIn(m[1] ?? "")[0];
      if (f === undefined || ok.has(Math.abs(f)) || out.includes(f)) continue;
      out.push(f);
    }
  }
  return out;
}

/** The line under the answer, or "". */
export function safeNote(answer: string, allowed: readonly Centavos[], safe: Centavos, lasts: string, money: (c: Centavos) => string): string {
  const slips = safeSlips(answer, allowed);
  if (slips.length === 0) return "";
  return `${slips.map(money).join(", ")} is called safe to spend here, but the app's safe to spend is ${money(safe)} ${lasts}: it also holds back the bills, plans and allocations still to pay. The Dashboard has the figure.`;
}

/** Every figure on a line of the given data that speaks of safe to spend: what an answer may call safe. */
export function safeFiguresGiven(given: string): Centavos[] {
  return given
    .split("\n")
    .filter((line) => /\bsafe\b/i.test(line))
    .flatMap((line) => figuresIn(line));
}
