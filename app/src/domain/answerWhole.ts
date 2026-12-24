/**
 * A table the app worked out, put back when a model's answer left rows out.
 *
 * 24 December 2026: several months were over the budget, the answer named
 * only some of them. The app has every row, so a table asked for in full is in
 * the answer in full, whichever model wrote it.
 */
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
