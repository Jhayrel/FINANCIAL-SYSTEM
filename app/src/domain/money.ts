/**
 * Money: Philippine Peso, stored as integer centavos.
 *
 * The Excel system accumulated floating-point error in stored balances
 * (5795.740000000005, 155.7100000000064, 1527.5800000000027). Integers make
 * that impossible: parse once at the input boundary, format once at the render
 * boundary, and stay integral in between.
 *
 * Never use +, -, parseFloat or toFixed arithmetic on money elsewhere in the
 * app. Use the helpers here.
 */

/** An amount in integer centavos. 1 peso = 100 centavos. */
export type Centavos = number;

/**
 * The most any one money field takes: ₱1,000,000,000.00. Past it, a figure is
 * a slip of the thumb (extra zeros), not money: "99999999999" was taken as
 * ₱99,999,999,999.00 and would have swamped every balance, chart and budget
 * (stress test, 9 November 2026). Allocations already refused it.
 */
export const MAX_MONEY: Centavos = 100_000_000_000;

/** Largest amount we can represent without losing integer precision. */
const MAX_SAFE_CENTAVOS = Number.MAX_SAFE_INTEGER;

export const ZERO: Centavos = 0;

function assertValid(n: number, label: string): asserts n is Centavos {
  if (!Number.isFinite(n)) {
    throw new RangeError(`${label}: not a finite number (${n})`);
  }
  if (!Number.isInteger(n)) {
    throw new RangeError(`${label}: centavos must be an integer, got ${n}`);
  }
  if (Math.abs(n) > MAX_SAFE_CENTAVOS) {
    throw new RangeError(`${label}: amount out of safe integer range (${n})`);
  }
}

/**
 * Convert a peso value to centavos.
 *
 * Rounds half away from zero, so -0.005 -> -1 rather than 0, keeping negative
 * amounts symmetric with positive ones.
 */
export function toCentavos(pesos: number): Centavos {
  if (!Number.isFinite(pesos)) {
    throw new RangeError(`toCentavos: not a finite number (${pesos})`);
  }
  const scaled = pesos * 100;
  // Nudge past binary representation error (2.675 * 100 === 267.49999...)
  const rounded =
    scaled < 0
      ? -Math.round(Math.abs(scaled) + Number.EPSILON * Math.abs(scaled))
      : Math.round(scaled + Number.EPSILON * scaled);
  assertValid(rounded, "toCentavos");
  return rounded;
}

/** Convert centavos to a peso number. For display and charts only. */
export function toPesos(c: Centavos): number {
  assertValid(c, "toPesos");
  return c / 100;
}

/**
 * Parse user input into centavos.
 *
 * Accepts "1,234.56", "₱1234.56", "P 1234.56", "1234", " 1 234,56 " is *not*
 * supported (comma is a thousands separator here, matching PH convention).
 * Returns null for anything unparseable, so callers can show a field error
 * rather than silently recording zero.
 */
export function parseAmount(input: string | number | null | undefined): Centavos | null {
  if (input === null || input === undefined) return null;
  if (typeof input === "number") {
    return Number.isFinite(input) ? toCentavos(input) : null;
  }

  /*
   * A comma with a space after it, or digits with a space between, is a
   * list, never one figure: "999, 199, 239" came back as PHP 999,199,239.00
   * on a card that took it as the amount (16 November 2026 replay of the
   * owner's notes). Only a comma right before three digits groups thousands.
   */
  if (/\d\s*,\s+\d|\d\s+\d/.test(input)) return null;
  /*
   * A comma groups exactly three digits. "1,00" read as PHP 100.00 and
   * "1,0000" as PHP 10,000.00: a thumb's slip saved as ten times the money
   * (what-if review, 13 December 2026). Either is refused, so the field asks.
   */
  if (/,(?!\d{3}(?!\d))/.test(input.replace(/\s/g, ""))) return null;

  const cleaned = input
    .replace(/[₱P]/gi, "")
    /*
     * The app writes a real minus sign, U+2212, never a hyphen (style guide
     * 2.2). Until this line it could not read its own output back: a figure
     * copied off a screen and pasted into an amount field, or into "what it
     * really holds" on Insights, came back as nothing.
     *
     * The range takes the rest of the dash punctuation with it, U+2010 to
     * U+2015: the hyphen a phone keyboard offers, the non-breaking one a
     * bank statement uses, and the two long ones a word processor makes out
     * of a typed hyphen. Every one of them means a negative figure to the
     * person who pasted it, and none of them is a character this app writes.
     */
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/,/g, "")
    .replace(/\s/g, "")
    .trim();

  if (cleaned === "" || cleaned === "-" || cleaned === ".") return null;
  if (!/^-?\d*\.?\d*$/.test(cleaned)) return null;

  const n = Number(cleaned);
  if (!Number.isFinite(n)) return null;

  try {
    return toCentavos(n);
  } catch {
    return null;
  }
}

/**
 * Every separate figure in a piece of text.
 *
 * Asked how much the bills came to, the owner answered "999, 199, 239", and
 * the reply was read as PHP 999,199,239.00: `parseAmount` drops every comma,
 * because a comma is a thousands separator. It is one only when nothing but
 * three digits follows it. A comma followed by a space is a list. So this
 * finds the figures one at a time, and a reply with more than one is not a
 * single amount.
 */
export function figuresIn(text: string): Centavos[] {
  const out: Centavos[] = [];
  for (const match of text.matchAll(/\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?/g)) {
    const value = parseAmount(match[0]);
    if (value !== null && value > 0) out.push(value);
  }
  return out;
}

const PESO_FORMAT = new Intl.NumberFormat("en-PH", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const PESO_FORMAT_COMPACT = new Intl.NumberFormat("en-PH", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export interface FormatOptions {
  /** Prefix with "₱". Default true. */
  symbol?: boolean;
  /** Drop centavos when the amount is a whole peso. Default false. */
  compact?: boolean;
  /** Render negatives as "-₱1,234.56" rather than "₱-1,234.56". Default true. */
  signBeforeSymbol?: boolean;
}

/** Format centavos for display: 579574 -> "₱5,795.74" */
export function formatMoney(c: Centavos, options: FormatOptions = {}): string {
  const {
    symbol = true,
    compact = false,
    signBeforeSymbol = true,
  } = options;

  assertValid(c, "formatMoney");

  const negative = c < 0;
  const abs = Math.abs(c);
  const useCompact = compact && abs % 100 === 0;
  const body = (useCompact ? PESO_FORMAT_COMPACT : PESO_FORMAT).format(abs / 100);

  // U+2212 MINUS SIGN, never a hyphen: style guide §2.2.
  const MINUS = "−";
  const withSymbol = symbol ? `₱${body}` : body;
  if (!negative) return withSymbol;
  return signBeforeSymbol
    ? `${MINUS}${withSymbol}`
    : symbol
      ? `₱${MINUS}${body}`
      : `${MINUS}${body}`;
}

/**
 * "PHP 1,250.40" as the app writes money everywhere else, "₱1,250.40", with a
 * minus before the sign: "PHP −5.00" was shown as "₱−5.00" (23 December 2026).
 */
export const withPesoSigns = (text: string): string => text.replace(/\bPHP\s?([\u2212-]?)(?=\d)/g, (_, minus: string) => `${minus ? "−" : ""}₱`);

/** Format without the symbol: for table cells that carry it in the header. */
export function formatAmount(c: Centavos): string {
  return formatMoney(c, { symbol: false });
}

// ── arithmetic ─────────────────────────────────────────────────────────────
// Trivial, but named so money math is greppable and never mixes with
// dimensionless numbers by accident.

export function add(...amounts: Centavos[]): Centavos {
  let sum = 0;
  for (const a of amounts) sum += a;
  assertValid(sum, "add");
  return sum;
}

export function subtract(a: Centavos, b: Centavos): Centavos {
  const r = a - b;
  assertValid(r, "subtract");
  return r;
}

export function sum(amounts: readonly Centavos[]): Centavos {
  let total = 0;
  for (const a of amounts) total += a;
  assertValid(total, "sum");
  return total;
}

export function sumBy<T>(items: readonly T[], pick: (item: T) => Centavos): Centavos {
  let total = 0;
  for (const item of items) total += pick(item);
  assertValid(total, "sumBy");
  return total;
}

/** Multiply by a dimensionless factor (e.g. a 1.03 forecast buffer). */
export function scale(c: Centavos, factor: number): Centavos {
  if (!Number.isFinite(factor)) {
    throw new RangeError(`scale: factor must be finite, got ${factor}`);
  }
  const r = Math.round(c * factor);
  assertValid(r, "scale");
  return r;
}

/** Divide into n parts, returning the (rounded) size of one part. */
export function divide(c: Centavos, divisor: number): Centavos {
  if (!Number.isFinite(divisor) || divisor === 0) {
    throw new RangeError(`divide: bad divisor ${divisor}`);
  }
  const r = Math.round(c / divisor);
  assertValid(r, "divide");
  return r;
}

/** Round to the nearest whole peso multiple (Module10 rounds to nearest ₱10). */
export function roundToPesos(c: Centavos, nearestPesos: number): Centavos {
  const step = nearestPesos * 100;
  if (step <= 0) throw new RangeError(`roundToPesos: bad step ${nearestPesos}`);
  return Math.round(c / step) * step;
}

export function clamp(c: Centavos, min: Centavos, max: Centavos): Centavos {
  return Math.min(Math.max(c, min), max);
}

/** Ratio of two amounts as a plain number, safe when the denominator is zero. */
export function ratio(numerator: Centavos, denominator: Centavos): number {
  if (denominator === 0) return 0;
  return numerator / denominator;
}

export const isZero = (c: Centavos): boolean => c === 0;
export const isNegative = (c: Centavos): boolean => c < 0;
export const isPositive = (c: Centavos): boolean => c > 0;
export const abs = (c: Centavos): Centavos => Math.abs(c);

/** Convenience for tests and fixtures: pesos(5795.74) === 579574 */
export const pesos = toCentavos;

const MONTHS_NOT_MAY =
  "january|february|march|april|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec";

/**
 * A sentence with its dates taken out, so a day is not read as an amount.
 *
 * "I received maya cash back in September 13 2026 the amount is 4.25"
 * (27 September 2026) was read as PHP 13.00 on one side and checked against
 * "PHP 2,026.00" on the other, and the card said both. A day written with its
 * month is a date: "September 13", "13 September", "Sep 13th". "May" is a
 * month only with a year or an ordinal beside it, because in Tagalog "may 30
 * pa ako" is "I still have 30".
 */
/**
 * The text with its years taken out, and only its years: a day with its
 * month, a month with its year, a year after "in", "of", "since" and the
 * like, and an ISO date. A bare figure stays a figure.
 *
 * Every figure from 2000 to 2099 was dropped as a year, so "I'm planning to
 * spend 2000 today? Is it possible?" had no figure to work out, and the model
 * did the subtraction itself (backup of 7 October 2026).
 */
export function withoutYears(text: string): string {
  return withoutDays(text)
    .replace(/\b(?:19|20)\d{2}-\d{2}-\d{2}\b/g, " ")
    .replace(new RegExp(`\\b(?:${MONTHS_NOT_MAY}|may)\\.?,?\\s+(?:19|20)\\d{2}\\b`, "gi"), " ")
    .replace(/\b(?:in|of|since|until|till|during|year|back in|for the year|for year)\s+(?:19|20)\d{2}\b/gi, " ");
}

export function withoutDays(text: string): string {
  const day = "(?:[12]\\d|3[01]|0?[1-9])(?:st|nd|rd|th)?";
  return text
    .replace(new RegExp(`\\b(?:${MONTHS_NOT_MAY})\\.?\\s+${day}\\b(?:,?\\s+(?:19|20)\\d{2}\\b)?`, "gi"), " ")
    .replace(new RegExp(`\\b${day}\\s+(?:of\\s+)?(?:${MONTHS_NOT_MAY}|may)\\b\\.?(?:,?\\s+(?:19|20)\\d{2}\\b)?`, "gi"), " ")
    // "On may 7", "from may 7": a day, with the word before it to say so. "May 30 pa ako" has none.
    .replace(new RegExp(`\\b(?:on|from|since|until|till|before|after|last|dated|noong|nung)\\s+may\\s+${day}\\b(?:,?\\s+(?:19|20)\\d{2}\\b)?(?!\\s+(?:pa|na|ako|akong|pesos?|php|cash)\\b)`, "gi"), " ")
    .replace(new RegExp(`\\bmay\\s+(?:[12]\\d|3[01]|0?[1-9])(?:(?:st|nd|rd|th)\\b|,?\\s+(?:19|20)\\d{2}\\b)`, "gi"), " ");
}
