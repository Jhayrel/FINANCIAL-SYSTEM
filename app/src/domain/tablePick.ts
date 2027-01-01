/**
 * "Pay the first one", "skip the second", "pay the last one from Wallet B",
 * straight after an answer that listed what is due: the line it names.
 *
 * 1 January 2027 sweep: after "what is due this week", "pay the first one"
 * was answered with what to pay first of everything, and "skip the first
 * one" went to the model. Only a table of things due is read, and only an
 * order that fits one: an entry on a list has its own reader (`followUps.ts`).
 */
const PLACES: readonly (readonly [RegExp, (n: number) => readonly number[]])[] = [
  [/^(?:first|1st|top|una(?:ng)?)\s+(?:two|2)$/i, () => [0, 1]],
  [/^(?:first|1st|top|una(?:ng)?)$/i, () => [0]],
  [/^(?:second|2nd|pangalawa(?:ng)?)$/i, () => [1]],
  [/^(?:third|3rd|pangatlo(?:ng)?)$/i, () => [2]],
  [/^(?:fourth|4th)$/i, () => [3]],
  [/^(?:fifth|5th)$/i, () => [4]],
  [/^(?:last|bottom|huli(?:ng)?)$/i, (n) => [n - 1]],
];

/** The names in the first column of a table of things due, in order; empty when the answer has none. */
export function dueNames(answer: string): string[] {
  const lines = answer.split("\n").map((l) => l.trim());
  const head = lines.findIndex((l, i) => /^\|.*\bdue\b.*\|$/i.test(l) && /^\|[\s|:-]+\|$/.test(lines[i + 1] ?? ""));
  if (head < 0) return [];
  const names: string[] = [];
  for (const line of lines.slice(head + 2)) {
    if (!line.startsWith("|")) break;
    const name = (line.split("|")[1] ?? "").replace(/\*\*/g, "").trim();
    if (name && !/^(?:total|in all|left)\b/i.test(name)) names.push(name);
  }
  return names;
}

/** The order with the line's own name in it, or what to say when there is no such line, or null when it is something else. */
export function picksDue(said: string, answer: string): { readonly text: string } | { readonly say: string } | null {
  const m = /^\s*(?:(?:ok(?:ay)?|please|pls|now|then|and|let'?s|can\s+you|i\s+(?:will|want\s+to|already|just)|i'?ll)[\s,]+)*(pay|paid|settle|skip|bayaran)\s+(?:mo\s+)?(?:the\s+|ang\s+|yung\s+)?(.+?)(?:\s+(?:one|ones|bill|due|na|now|please|pls))*((?:\s+(?:from|using|with|via|in)\s+(?:my\s+)?[a-z][a-z ()]*)?)\s*[.!]*$/i.exec(said);
  const place = m ? PLACES.find(([re]) => re.test(m[2]!.trim())) : undefined;
  if (!m || !place) return null;
  const names = dueNames(answer);
  if (names.length === 0) return null;
  const at = place[1](names.length);
  const picked = at.map((i) => names[i]).filter((n): n is string => Boolean(n));
  if (picked.length < at.length) return { say: `The list above has ${names.length === 1 ? "only one line" : `only ${names.length} lines`}: ${names.join(", ")}. Say the name of the one you mean.` };
  const verb = /^(?:settle|bayaran)$/i.test(m[1]!) ? "pay" : m[1]!.toLowerCase();
  return { text: `${verb} ${picked.join(" and ")}${m[3]!.trimEnd()}` };
}
