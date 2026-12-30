/**
 * "The wifi will not be paid this month", "I haven't paid the water yet".
 *
 * Read as a payment, because it names a bill and "paid": the card had the
 * bill's usual amount filled in, one press from being booked (30 December
 * 2026). It says the opposite, so it is answered with where that bill stands.
 */
import { itemNamed } from "./lastTimeAsk";

const NOT = String.raw`(?:will\s+not|won'?t|(?:am|is|are|was|were)\s+not|isn'?t|wasn'?t|not\s+going\s+to|can'?t|cannot|could\s+not|couldn'?t|did\s+not|didn'?t|have\s+not|haven'?t|has\s+not|hasn'?t|not\s+yet|hindi|di)`;
const PAY = String.raw`(?:pay|paid|paying|settled?|bayad\w*|nabayaran|mabayaran|nabayad\w*|magbabayad|binayaran)`;
const NOT_PAID = new RegExp(String.raw`\b${NOT}\b[^.?!\n]{0,24}\b${PAY}\b`, "i");

/** The bill or subscription it names, or null when it says no such thing. A figure in it makes it something else. */
export function readNotPaid(text: string, names: readonly string[]): string | null {
  const t = text.trim();
  if (/^\s*\/\//.test(t) || /[?\d]/.test(t) || t.split(/\s+/).length > 14 || !NOT_PAID.test(t)) return null;
  if (/\b(?:if|kung|why|what|how|but\s+i\s+paid|remind\w*|plan)\b/i.test(t)) return null;
  const whole = itemNamed(t, names);
  if (whole) return whole;
  // "The wifi" for "Acme Home Wifi": one word of the name that no other bill has.
  const words = new Set(t.toLowerCase().match(/[a-z]{4,}/g) ?? []);
  const hits = names.filter((n) => (n.toLowerCase().match(/[a-z]{4,}/g) ?? []).some((w) => words.has(w)));
  return hits.length === 1 ? hits[0]! : null;
}
