/**
 * "The 10 questions I just asked are tests. Just forget those."
 *
 * The owner tried the chat with ten made-up questions, one of them "I expect
 * 7,000 to come in", and said straight after that they were tests (28
 * December 2026). Nothing was forgotten: two days later the made-up 7,000
 * was still pinned as money they expect, and a month was budgeted on it.
 *
 * What is forgotten is what was said, never anything saved: an entry, a
 * budget or a plan made from one of those messages stays as it is, and is
 * taken away where it is kept. The messages stay in the record too; they are
 * only left out of what the assistant goes by.
 */

const HOW_MANY: Readonly<Record<string, number>> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, twenty: 20, dalawa: 2, tatlo: 3, apat: 4, lima: 5, sampu: 10 };
const ASKED = String.raw`(?:questions?|messages?|msgs?|prompts?|chats?|tanong|(?:what|everything|all|those|the\s+ones?|things?)\s+(?:that\s+)?i\s+(?:have\s+|had\s+)?(?:just\s+)?(?:asked?|said|sent|typed|told\s+you))`;
/** Said to have been a trial: "are test", "that was only testing", "test lang yun". */
const A_TEST = new RegExp(
  String.raw`(?:\b(?:those|these|they|that|it|this|all|everything|ones?|${ASKED})\b[^.?!\n]{0,40}?(?:\b(?:is|are|was|were|been)|'?re|'?s)\s+(?:(?:just|only|all|lang|mga|an?|my|some)\s+){0,3}(?:tests?|testing|trials?|jokes?|kidding)\b(?!\s+(?:kit|fee|paper|result|drive|strip|booklet|bill|review|for|of))|^\s*(?:(?:it'?s|that'?s)\s+)?(?:just|only)\s+(?:an?\s+)?(?:tests?|testing)\b|\b(?:tests?|testing)\s+(?:lang|only)\b)`,
  "i",
);
/** Told to leave them out: "ignore my last three questions", "disregard what I said earlier". */
const LEAVE_OUT = new RegExp(String.raw`\b(?:forget|ignore|disregard|leave\s+out|don'?t\s+(?:count|use|mind)|do\s+not\s+(?:count|use|mind)|kalimutan)\b[^.?!\n]{0,40}?${ASKED}`, "i");
/** What is kept in the app is changed where it is kept, never by forgetting a message. */
const KEPT = /\b(?:entr(?:y|ies)|transactions?|allocat\w*|plans?|limits?|budgets?|debts?|loans?|bills?|subscriptions?|categor(?:y|ies)|receipts?|#\s*\d+|reminders?)\b/i;

export interface Forgotten {
  /** How many of their messages, or null for all of that sitting. */
  readonly count: number | null;
}

/** Whether a message says that what they said before it was not meant, and how much of it. */
export function forgetsSaid(text: string): Forgotten | null {
  const t = text.trim();
  if (!t || t.startsWith("//") || t.split(/\s+/).length > 28 || KEPT.test(t)) return null;
  if (/^\s*(?:if|kung|what\s+if)\b/i.test(t) || /₱|\bphp\b|\bpesos?\b/i.test(t)) return null;
  if (!A_TEST.test(t) && !LEAVE_OUT.test(t)) return null;
  // "Was that a test?" asks.
  if (/\?\s*$/.test(t) && !LEAVE_OUT.test(t)) return null;
  const said = /\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|twelve|twenty|dalawa|tatlo|apat|lima|sampu)(?:ng)?\s+(?:\w+\s+){0,2}?(?:questions?|messages?|msgs?|prompts?|tests?|ones|things|tanong)\b/i.exec(t)?.[1];
  const count = said ? (/\d/.test(said) ? Number(said) : (HOW_MANY[said.toLowerCase()] ?? null)) : null;
  if (count !== null && count > 0) return { count };
  if (/\b(?:last|previous|that|this)\s+(?:question|message|prompt|one)\b/i.test(t) || /^\s*(?:(?:ok(?:ay)?|no|sorry)[\s,]+)*(?:that|it|this)\s*(?:'?s|\s+is|\s+was)\b/i.test(t)) return { count: 1 };
  return { count: null };
}

interface Line {
  readonly role: "you" | "assistant";
  readonly text: string;
  readonly at?: string | undefined;
}

const SITTING = 45 * 60_000;
/** "Everything I said earlier" is the whole of that day's talk, not only what came after the last pause. */
const THE_DAY = 12 * 60 * 60_000;

/**
 * The conversation, oldest first, without the messages since said to be
 * tests, what was answered to them, and the saying of it.
 */
export function withoutForgotten<T extends Line>(lines: readonly T[]): T[] {
  if (!lines.some((l) => l.role === "you" && forgetsSaid(l.text) !== null)) return [...lines];
  let kept: T[] = [];
  let skipping = false;
  for (const l of lines) {
    if (l.role !== "you") {
      if (!skipping) kept.push(l);
      continue;
    }
    const gone = forgetsSaid(l.text);
    skipping = gone !== null;
    if (!gone) {
      kept.push(l);
      continue;
    }
    let left = gone.count ?? 30;
    const pause = /\b(?:everything|all\s+(?:of\s+)?(?:that|what|the)|lahat)\b/i.test(l.text) ? THE_DAY : SITTING;
    let from = kept.length;
    // The last thing said before it is always of the sitting they mean, however long ago that was.
    let after: string | undefined;
    for (let i = kept.length - 1; i >= 0 && left > 0; i -= 1) {
      const k = kept[i]!;
      // With no count it is this sitting: back to the first long pause.
      if (gone.count === null && k.at && after && Date.parse(after) - Date.parse(k.at) > pause) break;
      after = k.at ?? after;
      if (k.role !== "you" || k.text.trim().startsWith("//")) continue;
      from = i;
      left -= 1;
    }
    kept = kept.slice(0, from);
  }
  return kept;
}

/** Their own messages a "those were tests" just said leaves out, oldest first. */
export function forgottenNow(before: readonly Line[], text: string): string[] {
  const theirs = (ls: readonly Line[]): string[] => ls.filter((l) => l.role === "you" && !l.text.trim().startsWith("//")).map((l) => l.text);
  const had = theirs(withoutForgotten(before));
  return had.slice(theirs(withoutForgotten([...before, { role: "you", text, at: before[before.length - 1]?.at }])).length);
}
