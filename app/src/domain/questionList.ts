/**
 * A message that is a list of questions, and an answer that claims a change.
 *
 * ── Why ────────────────────────────────────────────────────────────────────
 *
 * The owner, 21 December 2026, pasted sixteen questions about safe to spend,
 * one per line. The device saw "How much can I save this month" in the
 * fifteenth and answered that one alone, from its own figures, and the
 * other fifteen were never sent anywhere. "Read it. You didn't even read
 * it." The same happened to a list of ten what-ifs a minute later.
 *
 * A list goes to the model whole, told how many questions it holds and to
 * answer each in order. The device's own answers are for one question.
 *
 * In the same session the model ended an answer with "I have updated your
 * plans and allocations as requested." Nothing had been: a plan or an
 * allocation changes only when the owner presses its card. The model is told
 * so, and still says it; the sentence is taken out here and the truth said.
 */

const ASKS = /\?\s*$|^\s*(?:how|what|why|when|where|which|who|whose|is|are|am|was|were|do|does|did|can|could|would|should|will|shall|have|has|if|suppose|pretend|explain|compare|show|summari[sz]e|tell)\b/i;

/** The lines of a message, when it is a list: at least two lines and at least two of them asking something. Else empty. */
export function questionLines(text: string): string[] {
  const lines = text.split(/\n+/).map((l) => l.trim()).filter((l) => l !== "" && !/^\s*\/\//.test(l));
  if (lines.length < 2) return [];
  const asking = lines.filter((l) => ASKS.test(l));
  return asking.length >= 2 ? lines : [];
}

/** True when the message is a list of two or more questions. */
export const isQuestionList = (text: string): boolean => questionLines(text).length > 0;

/** What the model is told about a list, above the figures. */
export function listWorked(lines: readonly string[]): string {
  return [
    `The message is a list of ${lines.length} lines. Answer every one, in the same order, numbered 1 to ${lines.length}, one to three sentences each, from the figures below.`,
    "A line that asks to add, set, plan, allocate, move, skip, edit or delete something: say in one sentence what card it makes, and write that card's line only when it is one of the forms you were given. Never say it is done.",
    "A line you cannot answer from the figures: say so in a few words and go on to the next. Never answer a line from an earlier message instead.",
    ...lines.map((l, i) => `${i + 1}. ${l}`),
  ].join("\n");
}

/*
 * "I have updated your plans and allocations as requested.", "I've added the
 * entry", "Your budget has been set to ...", "Done!": a change claimed.
 */
const CLAIM =
  /(?:^|(?<=[.!?]\s))[^.!?\n]*\b(?:(?:Added|Updated|Created|Applied|Removed|Skipped|Moved)\s+(?:the\s+|an?\s+|your\s+|this\s+)?(?:allocation|plan|budget|limit|entry|card)\b|I(?:'ve| have)\s+(?:now\s+|also\s+|already\s+|just\s+)?(?:updated|added|set|saved|created|changed|moved|skipped|removed|deleted|applied|recorded|logged|allocated|planned|raised|lowered)|(?:has|have)\s+(?:now\s+)?been\s+(?:updated|created|changed|moved|skipped|removed|applied|allocated|raised|lowered)|(?:is|are)\s+now\s+(?:set|updated|allocated|planned))\b[^.!?\n]*[.!?]?/gi;

/** The answer without a sentence claiming a change was made, and one saying how it is made, when one was taken out. */
export function withoutDoneClaims(text: string): string {
  let found = false;
  const out = text.replace(CLAIM, () => {
    found = true;
    return "";
  });
  if (!found) return text;
  const tidy = out.replace(/[ \t]{2,}/g, " ").replace(/\n{3,}/g, "\n\n").replace(/[ \t]+\n/g, "\n").trim();
  return `${tidy}\n\nNothing is changed yet: each change is made when you press the button on its card.`.trim();
}
