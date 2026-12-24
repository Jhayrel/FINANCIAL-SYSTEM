/**
 * Whether a model's answer is one: not the question said back, and not the
 * opposite of what the figures say.
 *
 * 23 December 2026: "I want a full breakdown" was answered "I want a full
 * breakdown", and "would it be great?" was answered "Yes ... would be great,
 * but your current safe to spend is PHP 0.00" and, two lines later, "PHP
 * 267.70 short". The owner: "ai is error fix reasoning".
 */

const bare = (t: string): string[] => t.toLowerCase().replace(/\*\*|#+/g, " ").replace(/[^a-z0-9ñ\s]+/g, " ").split(/\s+/).filter(Boolean);

/** The question said back, with nothing added worth reading. */
export function echoes(question: string, answer: string): boolean {
  const q = bare(question);
  const a = bare(answer);
  if (a.length === 0 || q.length === 0) return false;
  if (q.join(" ") === a.join(" ")) return true;
  // A figure or two words of its own is an answer, however short.
  const asked = new Set(q);
  const own = a.filter((w) => !asked.has(w));
  if (own.some((w) => /\d/.test(w))) return false;
  return a.length >= 4 && a.length <= q.length + 4 && own.length <= 1 && a.length >= q.length * 0.7;
}

const YES = /^\W*(?:my\s+(?:view|verdict|call)\s*:?\s*)?(?:(?:the\s+)?(?:verdict|answer|call)\s*:?\s*)?(?:yes|yep|sure|go\s+ahead|definitely|absolutely)\b/i;
const NO = /^\W*(?:my\s+(?:view|verdict|call)\s*:?\s*)?(?:(?:the\s+)?(?:verdict|answer|call)\s*:?\s*)?(?:no|not|nope|don'?t|do\s+not)\b/i;

const callOf = (t: string): "yes" | "no" | null => (YES.test(t) ? "yes" : NO.test(t) ? "no" : null);

/** The first line of an answer that says something, past any heading over it. */
function opening(answer: string): string {
  const lines = answer.split("\n").map((l) => l.replace(/\*\*/g, "").trim()).filter(Boolean);
  const first = lines.find((l) => !/^#/.test(l) && !(l.split(/\s+/).length <= 5 && !/[.!?:,]$/.test(l) && !callOf(l)));
  return first ?? "";
}

/**
 * The call worked out by the app against the one the answer opens with: a
 * plain yes under a no, or the other way round. A call with a condition of
 * its own ("Yes, if you keep it to about") is only set against a flat no.
 */
export function contradicts(call: string, answer: string): boolean {
  const ours = callOf(call.replace(/\*\*/g, "").trim());
  const theirs = callOf(opening(answer));
  return ours !== null && theirs !== null && ours !== theirs;
}

/** "PHP 400.00 for #gas": a tag is nothing here, and a "#" is an entry's number. The word stays (24 December 2026). */
export const withoutTags = (text: string): string => text.replace(/(^|[\s(,])#(?=[A-Za-z][A-Za-z-]+)/g, "$1");

/** A heading written into the middle of a line ("... figures. ## **The Verdict**") put on a line of its own. */
export function headingsApart(text: string): string {
  return text
    .replace(/([^\n#])[ \t]+(#{2,4})[ \t]+(?=\S)/g, "$1\n\n$2 ")
    .replace(/^(#{2,4})[ \t]+\*\*([^*\n]+)\*\*[ \t]*(\S[^\n]*)?$/gm, (_, h: string, name: string, more?: string) => `${h} ${name.trim()}${more ? `\n${more}` : ""}`);
}
