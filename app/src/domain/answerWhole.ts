/**
 * A table the app worked out, put back when a model's answer left rows out.
 *
 * 24 December 2026: several months were over the budget, the answer named
 * only some of them. The app has every row, so a table asked for in full is in
 * the answer in full, whichever model wrote it.
 */
import { figuresIn } from "./aiFigures";

interface TableIn {
  readonly at: number;
  readonly end: number;
  readonly lines: readonly string[];
  readonly labels: readonly string[];
}

const plain = (s: string): string => s.replace(/\*\*|__|`/g, "").trim().toLowerCase();
const cells = (l: string): string[] => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

function tablesIn(lines: readonly string[]): TableIn[] {
  const out: TableIn[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (!/^\s*\|/.test(lines[i]!)) continue;
    let end = i;
    while (end + 1 < lines.length && /^\s*\|/.test(lines[end + 1]!)) end += 1;
    const own = lines.slice(i, end + 1);
    const ruled = own.findIndex((l) => /^\s*\|?[\s:|-]+\|?\s*$/.test(l) && l.includes("-"));
    out.push({ at: i, end, lines: own, labels: own.slice(ruled + 1).map((l) => plain(cells(l)[0] ?? "")).filter(Boolean) });
    i = end;
  }
  return out;
}

/**
 * The app's table, back in place of a list that spells the same rows out.
 *
 * "Treat: October ..., November ..., December ..." eight times over, two
 * lines each on a phone, stood where a table of three months had been handed
 * over (the owner's phone, 28 December 2026): right, and not comparable. Only
 * a table of three columns or more, and only a list that says every row with
 * that row's own figures and nothing else's. Null when there is none.
 */
function listAsTable(lines: readonly string[], whole: TableIn): string | null {
  const heads = cells(whole.lines[0] ?? "").map(plain);
  if (heads.length < 3 || whole.labels.length < 2) return null;
  const bare = (l: string): string => plain(l.replace(/^[\s>#*\u2022-]+|^\s*\d+[.)]\s+/g, ""));
  const opensWith = (l: string, w: string): boolean => bare(l).startsWith(w) && !/^[a-z0-9]/.test(bare(l).slice(w.length));
  const rowOf = (l: string): number => whole.labels.reduce((best, w, i) => (opensWith(l, w) && (best < 0 || w.length > whole.labels[best]!.length) ? i : best), -1);
  const own = whole.lines.slice(whole.lines.length - whole.labels.length).map((l) => figuresIn(l));
  const start = lines.findIndex((l) => rowOf(l) >= 0 && /^\s*(?:[*\u2022-]|\d+[.)])\s/.test(l));
  if (start < 0) return null;
  const said = new Map<number, number>();
  let [end, row] = [start, -1];
  for (let i = start; i < lines.length; i += 1) {
    const line = lines[i]!;
    if (!line.trim()) continue;
    const at = rowOf(line);
    // A month on a line of its own under its row.
    if (at < 0 && !(row >= 0 && heads.slice(1).some((h) => opensWith(line, h)))) break;
    if (at >= 0) row = at;
    const found = figuresIn(line);
    if (found.some((f) => !own[row]!.includes(f))) return null;
    said.set(row, (said.get(row) ?? 0) + found.length);
    end = i;
  }
  if (said.size !== whole.labels.length || [...said.values()].some((n) => n < 2)) return null;
  return [lines.slice(0, start).join("\n").trimEnd(), whole.lines.join("\n"), lines.slice(end + 1).join("\n").trim()].filter(Boolean).join("\n\n");
}

/** "A minus B equals C" as the sum it is, with its signs. Words round it stay. */
export function withSigns(text: string): string {
  const money = String.raw`(?:\*\*)?(?:[\u2212-]\s?)?(?:\u20b1|PHP\s?)[\d,]+(?:\.\d{1,2})?(?:\*\*)?`;
  return text.replace(new RegExp(String.raw`${money}(?:\s+(?:minus|plus|less)\s+${money})+\s+(?:equals?|is|makes|leaves)\s+${money}`, "gi"), (sum) =>
    sum.replace(/\s+(?:minus|less)\s+/gi, " \u2212 ").replace(/\s+plus\s+/gi, " + ").replace(/\s+(?:equals?|is|makes|leaves)\s+/i, " = "),
  );
}

/** What closes an answer: the table goes above it. */
const CLOSING = /^\W*(?:what\s+(?:would|will|could|can|to|you)\s+(?:\w+\s+)?(?:change|do|help)|next\s+steps?|how\s+to\s+(?:fix|change)|my\s+advice|moving\s+forward)\b/i;

/** The answer with the first table of `worked` whole: in place of its own short copy of it, else above its closing advice. */
export function withWholeTable(answer: string, worked: string): string {
  const whole = tablesIn(worked.split("\n"))[0];
  if (!whole || !answer.trim()) return answer;
  const lines = answer.split("\n");
  const back = tablesIn(lines).length === 0 ? listAsTable(lines, whole) : null;
  if (back !== null) return back;
  if (whole.labels.length < 4) return answer;
  // A row is said when a line opens with it: a month only named inside a sentence has none of its figures.
  const opens = lines.map((l) => plain(l.replace(/^[\s|>#*•-]+|^\s*\d+[.)]\s+/g, "")));
  const missing = whole.labels.filter((w) => !opens.some((l) => l === w || (l.startsWith(w) && !/^[a-z0-9]/.test(l.slice(w.length)))));
  if (missing.length === 0) return answer;
  const part = tablesIn(lines).find((t) => t.labels.length > 0 && t.labels.every((l) => whole.labels.some((w) => w === l || (l.length > 2 && w.startsWith(l)))));
  if (part) return [...lines.slice(0, part.at), ...whole.lines, ...lines.slice(part.end + 1)].join("\n");
  const close = lines.findIndex((l) => CLOSING.test(l));
  const put = close > 0 ? close : lines.length;
  return [lines.slice(0, put).join("\n").trimEnd(), whole.lines.join("\n"), lines.slice(put).join("\n").trim()].filter(Boolean).join("\n\n");
}

/** An entry on a line of a list, by its number. */
const entryAt = (line: string): number | null => {
  const m = /^\s*(?:[*\u2022-]|\d+[.)])\s+\**#(\d{3,6})\b/.exec(line);
  return m ? Number(m[1]) : null;
};

/**
 * The app's list of entries, whole again when the answer named only some.
 *
 * "Show me some over spending entry" was answered with one of them (28
 * December 2026). Only when the working has one list of entries: with several,
 * which of them a line belongs to is not known.
 */
export function withWholeEntries(answer: string, worked: string): string {
  const own = worked.split("\n");
  const from = own.findIndex((l) => entryAt(l) !== null);
  if (from < 0 || !answer.trim()) return answer;
  let to = from;
  while (to + 1 < own.length && entryAt(own[to + 1]!) !== null) to += 1;
  if (to === from || own.slice(to + 1).some((l) => entryAt(l) !== null)) return answer;
  const list = own.slice(from, to + 1);
  const lines = answer.split("\n");
  const said = new Set(lines.map(entryAt).filter((n) => n !== null));
  if (list.every((l) => said.has(entryAt(l) ?? -1))) return answer;
  const first = lines.findIndex((l) => entryAt(l) !== null);
  const kept = lines.filter((l) => entryAt(l) === null);
  // Where the first of them stood, else under the opening paragraph.
  const gap = kept.findIndex((l, i) => i > 0 && !l.trim());
  const put = first >= 0 ? first : gap > 0 ? gap : kept.length;
  // "Here is an entry" opens a list of several now.
  const opening = kept.slice(0, put).join("\n").trimEnd();
  // An opening with none of the working's figures says nothing of why: the app's own says it.
  const why = own.slice(0, from).join("\n").trim();
  const sums = why.match(/\u20b1[\d,]+\.\d{2}/g) ?? [];
  const lead = sums.length > 0 && !sums.some((f) => opening.includes(f)) ? why : opening.replace(/\bhere\s+is\s+(?:an?|one|the)\s+entry\b/i, "Here are the entries");
  return [lead, list.join("\n"), kept.slice(put).join("\n").trim()].filter(Boolean).join("\n\n");
}

/** "Enough" or "not enough" as first said, past "whether it is enough". Null when it is not said. */
function enoughSaid(text: string): boolean | null {
  for (const m of text.replace(/\*\*/g, "").matchAll(/([^.?!\n]{0,40})\benough\b/gi)) {
    const before = m[1] ?? "";
    if (/\b(?:if|whether|kung)\b/i.test(before)) continue;
    return !/(?:\bnot|n[\u2019']?t|\bnever|\bcannot|\bhindi)\b(?:\s+\w+){0,3}\s*$/i.test(before);
  }
  return null;
}

/**
 * Whether a model's answer left what was worked out for it, when every part
 * of the question was (`whole`).
 *
 * "Food cost the most, so you would have saved 5,000.00 and that is enough"
 * stood over the app's own table, which said another kind, another saving
 * and not enough (a made-up reply, 28 December 2026). Three things are held:
 * the verdict, every amount, and that at least one of the figures the answer
 * opens with is said. A figure rounded to the nearest hundred or ten stands,
 * and so does one step between two that are both written.
 */
export function offWhole(answer: string, worked: string): boolean {
  if (!worked.trim() || !answer.trim()) return false;
  const lead = worked.split(/\n\s*\n/)[0] ?? "";
  const [ours, theirs] = [enoughSaid(lead), enoughSaid(answer)];
  if (ours !== null && theirs !== null && ours !== theirs) return true;
  const known = [...new Set(figuresIn(worked).map(Math.abs))];
  if (known.length === 0) return false;
  const said = [...new Set(figuresIn(answer).map(Math.abs))];
  const written = said.filter((f) => known.includes(f));
  const rounded = (f: number): boolean => f % 1000 === 0 && known.some((k) => Math.abs(k - f) <= (f % 10_000 === 0 ? 5_000 : 500) && Math.abs(k - f) * 20 <= k);
  const step = (f: number): boolean => written.some((a) => written.some((b) => a !== b && (a + b === f || a - b === f)));
  if (said.some((f) => f !== 0 && !known.includes(f) && !rounded(f) && !step(f))) return true;
  const opening = figuresIn(lead).map(Math.abs).filter((f) => f !== 0);
  return opening.length >= 2 && !opening.some((f) => said.some((x) => x === f || (rounded(x) && Math.abs(x - f) <= 5_000)));
}
