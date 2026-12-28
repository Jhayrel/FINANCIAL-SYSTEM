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

/** What closes an answer: the table goes above it. */
const CLOSING = /^\W*(?:what\s+(?:would|will|could|can|to|you)\s+(?:\w+\s+)?(?:change|do|help)|next\s+steps?|how\s+to\s+(?:fix|change)|my\s+advice|moving\s+forward)\b/i;

/** The answer with the first table of `worked` whole: in place of its own short copy of it, else above its closing advice. */
export function withWholeTable(answer: string, worked: string): string {
  const whole = tablesIn(worked.split("\n"))[0];
  if (!whole || whole.labels.length < 4 || !answer.trim()) return answer;
  const lines = answer.split("\n");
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
