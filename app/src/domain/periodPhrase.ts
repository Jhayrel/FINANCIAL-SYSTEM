/**
 * "Last month's food", "july's spending", "today's transfers": a question
 * with its period said as an owner, put the plain way round, "food last
 * month", so every reader that knows the one knows the other. "How much was
 * last month's food" went to the model, and "what was july's spending" did
 * not (23 December 2026 sweep).
 *
 * Only a question or a request to see something. An entry keeps its words:
 * "paid last month's internet 1500" was paid today, not last month.
 */
import { MONTH_NAMES } from "./dates";

const MONTH = `(?:${MONTH_NAMES.join("|")}|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)(?:\\s+20\\d{2})?`;
const WHEN = String.raw`(?:(?:last|this|next|previous)\s+(?:month|week|weekend|year)|${MONTH}|today|yesterday|(?:last\s+)?(?:sun|mon|tues|wednes|thurs|fri|satur)day|20\d{2})`;
/** Words that end the thing owned: "this month's food compared with last month's". */
const ENDS = "with|to|and|or|vs|versus|than|was|were|is|are|be|in|from|for|by|as|so|but|if|when|because|compared?|against|please|pls|po|only|again|on|at|go|went|do|did|does|have|has|had";
const OWNED = new RegExp(String.raw`\b(?:the\s+)?(${WHEN})['\u2019]s\s+((?:(?!(?:${ENDS})\b)[a-z][\w&'\u2019-]*(?:\s+|(?=[?.!,]|$))){1,5})`, "gi");
const ASKS = /^\s*(?:(?:ok(?:ay)?|so|and|hey|hi|please|pls|now|then|also|can\s+you|could\s+you|i\s+(?:want|need)\s+to\s+(?:see|know))\b[\s,]*)*(?:how|what(?:'?s)?|which|when|where|why|who|did|do|does|is|are|was|were|show|list|see|view|give|tell|compare|chart|graph|plot|draw|summari[sz]e|break|explain|analy[sz]e|review|export|check|total|magkano|ilan|ano|alin|bakit)\b/i;

/** The same question with the period after the thing, or null when there is nothing to turn round. */
export function periodLast(text: string): string | null {
  const t = text.trim();
  if (!t || /\n/.test(t) || t.split(/\s+/).length > 24 || !(ASKS.test(t) || /\?\s*$/.test(t))) return null;
  // "Today's safe to spend" is one name: turned round it read "safe today to spend", and nothing knew it (28 December 2026).
  const turned = t.replace(/\bsafe\s+to\s+spend\b/gi, "safe-to-spend").replace(OWNED, (_all, when: string, thing: string) => {
    const gap = /\s+$/.test(thing) ? " " : "";
    const at = /^(?:last|this|next|previous|today|yesterday)\b/i.test(when) ? when : /day$/i.test(when) ? `on ${when}` : `in ${when}`;
    return `${thing.trim()} ${at}${gap}`;
  });
  const said = turned.replace(/\bsafe-to-spend\b/g, "safe to spend");
  return said === t || said.toLowerCase() === t.toLowerCase() ? null : said;
}
