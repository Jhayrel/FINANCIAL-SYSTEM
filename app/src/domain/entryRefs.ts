/**
 * The entries an answer names, found in its words, so each can be opened.
 *
 * The owner, 22 December 2026: "when I ask for showing entry or a entry
 * number or any entry i want it to have ui that is clickable too". The words
 * are left exactly as they were written, by the app or the model: this only
 * says which part of them is an entry's number.
 *
 * A number is a link only when it reads as a record: "#0045", "#3899",
 * "entry 45". "#1 expense" is a ranking, so one or two digits need the word
 * beside them, and "#3,948 entries" is a count.
 */

export type RefPart = { readonly text: string } | { readonly text: string; readonly record: number };

const REF = /#(\d{3,6})(?![\d,]*\d|\.\d)|\b((?:entry|record)\s+(?:no\.?\s*|number\s+)?#?)(\d{1,6})\b(?![,.]\d|\s*(?:pesos?|entries|records|days?|times|months?)\b)/gi;

/** The words, cut where an entry is named. One part and no record when none is. */
export function refParts(text: string): RefPart[] {
  const out: RefPart[] = [];
  let at = 0;
  for (const m of text.matchAll(REF)) {
    const start = m.index;
    if (start > at) out.push({ text: text.slice(at, start) });
    out.push({ text: m[0], record: Number(m[1] ?? m[3]) });
    at = start + m[0].length;
  }
  if (at < text.length || out.length === 0) out.push({ text: text.slice(at) });
  return out;
}

/**
 * A line that is one entry and nothing else, as `entryLine` writes it:
 * "#0045 · Aug 2, 2026 · Water · ₱150.00". It is drawn as the entry's row.
 * Anything more than that is a sentence, and a sentence keeps its words.
 */
const LINE = /^#(\d{4,6}) · [A-Z][a-z]{2} \d{1,2}, \d{4} · .*?(?:₱|PHP )([\d,]+\.\d{2})$/;

export function entryOnLine(line: string): { readonly record: number; readonly saidTotal: number } | null {
  const m = LINE.exec(line.trim());
  if (!m?.[1] || !m[2]) return null;
  const [pesos, centavos] = m[2].replace(/,/g, "").split(".");
  return { record: Number(m[1]), saidTotal: Number(pesos) * 100 + Number(centavos) };
}
