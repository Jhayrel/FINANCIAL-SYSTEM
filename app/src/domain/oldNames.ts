/**
 * A name the owner has since changed, still said in a question.
 *
 * Food renamed to Meals, and "what is my biggest food entry?" was answered
 * "No entry that says food is on record": the old name is what the hand
 * still types (24 December 2026 sweep, the day the chat was allowed to rename
 * a category). A rename and a merge are both kept in the assistant's record,
 * so the old name leads to what it is called now.
 *
 * Questions only. A message with a figure in it may be an entry, and "120 cat
 * food" is a description, not the list's name.
 */
import type { AiEvent } from "./aiLog";

const low = (s: string): string => s.trim().toLowerCase();

/** Each old name and what it is called now, for names that are gone from the lists and lead to one still on them. */
export function renamedNames(events: readonly AiEvent[], names: readonly string[]): ReadonlyMap<string, string> {
  const on = new Map(names.map((n) => [low(n), n]));
  const now = new Map<string, string>();
  const changes = events
    .filter((e) => e.action === "edited" && e.field === "item" && /^(?:Renamed|Merged) in /.test(e.text ?? "") && e.proposed?.trim() && e.corrected?.trim())
    .sort((a, b) => (a.at < b.at ? -1 : 1));
  for (const { proposed, corrected } of changes) {
    for (const [old, to] of now) if (low(to) === low(proposed!)) now.set(old, corrected!);
    now.set(low(proposed!), corrected!);
  }
  return new Map([...now].filter(([old, to]) => !on.has(old) && on.has(low(to))).map(([old, to]) => [old, on.get(low(to))!]));
}

/** Words that may stand before a name on a list. After anything else ("cat food") it is part of another thing. */
const BEFORE = /(?:^|[,.;:(]|\b(?:on|my|the|for|of|in|about|and|or|vs|versus|with|is|are|was|were|does|did|has|had|how|what|why|when|where|which|all|every|any|no|this|that|last|latest|biggest|largest|smallest|cheapest|average|usual|total|much|many|more|less|show|list|chart|graph|open|find|see|compare|spend|spent|spending|limit|budget|cut|from|to|sa|ng|ang|yung))\s*$/i;

/** A name being given is meant as it is spelled: "rename Meals to Food" is how a rename is taken back, and "add a category called Food" is a new one. */
const GIVES_A_NAME = /\bre-?nam\w*\b|\b(?:nam(?:e|es|ed|ing)|call(?:ed)?|pangalan|tawagin)\b|\b(?:add|create|make|new|join|merge|move|change)\b[^.?!]*\b(?:categor(?:y|ies)|types?|kinds?|bills?|subscriptions?)\b/i;

/** The question with the names they are called now. */
export function withNewNames(text: string, renamed: ReadonlyMap<string, string>): string {
  if (renamed.size === 0 || GIVES_A_NAME.test(text) || /\d/.test(text.replace(/\b20\d{2}\b/g, "").replace(/#\s*\d+/g, ""))) return text;
  let out = text;
  for (const [old, now] of [...renamed].sort((a, b) => b[0].length - a[0].length)) {
    const said = new RegExp(String.raw`(?<![\w#'\u2019-])${old.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\w-])`, "gi");
    out = out.replace(said, (word: string, at: number, whole: string) => (BEFORE.test(whole.slice(0, at)) ? now : word));
  }
  return out;
}
