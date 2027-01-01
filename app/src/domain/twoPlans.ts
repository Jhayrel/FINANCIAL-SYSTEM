/**
 * "Plan to buy shoes 2000 on Feb 14 and a bag 1500 in March": two plans in
 * one sentence, each with its own sum and its own day. One was made, called
 * "Shoes and a bag", for the first sum only (1 January 2027 sweep).
 */
const BESIDE = /^(.*?[a-z].*?\d[\d,]*(?:\.\d{1,2})?k?\b.*?)[\s,]+(?:and|at|plus)\s+(?:(?:to\s+)?(?:buy|get|pay(?:\s+for)?)\s+)?((?:an?|the|my|some|new)\s+[a-z][^\d?]*?\d[\d,]*(?:\.\d{1,2})?k?\b[^?]*)$/i;

/** The sentence as two, the second said as a plan of its own; null when it is one, or more than two. */
export function plansBeside(text: string): readonly [string, string] | null {
  const m = BESIDE.exec(text.trim());
  if (!m || /\b(?:and|plus)\b.*\d.*\b(?:and|plus)\b.*\d/i.test(m[2]!) || /\?\s*$/.test(text)) return null;
  // The first has a sum of its own, and not only a day: "on February 14 and a bag 1500".
  const sum = m[1]!.replace(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}\b(?:,?\s+20\d{2})?|\b\d{1,2}(?:st|nd|rd|th)\b|\bin\s+20\d{2}\b/gi, " ");
  return /\d/.test(sum) ? [m[1]!.trim(), `plan to buy ${m[2]!.trim()}`] : null;
}
