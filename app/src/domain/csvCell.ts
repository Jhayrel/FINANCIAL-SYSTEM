/**
 * One cell of a CSV file, and money in plain decimals, for every export.
 *
 * Three exports each quoted cells their own way, and none guarded a cell
 * that a spreadsheet reads as a formula. A description or note starting with
 * "=", "+", "-" or "@" runs as one when the file is opened in Excel or Google
 * Sheets; text read off a receipt or statement picture can start that way,
 * and a formula can fetch a web address or change what a cell shows (8
 * December 2026 review). Such text gets a leading apostrophe, which the
 * spreadsheet shows as plain text. A plain number such as "-12.50" is left
 * as it is, so money stays a number.
 *
 * Money is written from whole centavos with integer arithmetic only: no
 * division into a float and no rounding.
 */
import type { Centavos } from "./money";

const PLAIN_NUMBER = /^-?\d+(?:\.\d+)?$/;
const STARTS_FORMULA = /^[=+\-@\t\r]/;

/** RFC 4180 quoting, after the formula guard. */
export function csvCell(value: string | number): string {
  const raw = String(value);
  const s = STARTS_FORMULA.test(raw) && !PLAIN_NUMBER.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** "1234.50", "-0.05": pesos with two places, from centavos, never a symbol or separator. */
export function csvPesos(c: Centavos): string {
  const sign = c < 0 ? "-" : "";
  const abs = Math.abs(Math.trunc(c));
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}
