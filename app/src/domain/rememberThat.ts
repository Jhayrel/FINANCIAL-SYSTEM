/**
 * "Thanks, please remember that."
 *
 * The owner, 22 December 2026, pasted a whole monthly budget,
 * had it worked through, and said "Thanks, please remember that". The model
 * answered that it would, and what was kept for it was the sentence itself:
 * "Asked you to remember: Thanks, please remember that". Nothing of the budget.
 *
 * So "that" is found: the message before it, and the answer it got. Both are
 * read from the chat's own record every time (`memory.ts`), so nothing new is
 * stored, and "forget that" takes the newest one out again.
 */

import type { ChatMessage } from "./chat";
import { localDay } from "./dates";
import { withoutForgotten } from "./forgetSaid";

const POLITE = String.raw`(?:(?:thanks?|thank\s+you|ty|ok(?:ay)?|great|nice|good|perfect|cool|yes|sure|salamat|sige|please|pls|plz|po|can\s+you|could\s+you|so|and|always|just|now|then)[\s,.!]+)*`;

/** "Please remember that", "keep this in mind", "take note of it": what to keep is what was said before it. */
export function pointsToRemember(text: string): boolean {
  return new RegExp(
    String.raw`^\s*${POLITE}(?:(?:remember|tandaan|memorize|note|take\s+note\s+of)\s+(?:all\s+(?:of\s+)?)?(?:that|this|it|these|those|everything|what\s+i\s+(?:just\s+)?(?:said|sent|told\s+you)|mo\s+(?:yan|ito|iyan)|yan|ito)|keep\s+(?:all\s+(?:of\s+)?)?(?:that|this|it|these|those)\s+in\s+mind)\b[\s,]*(?:please|pls|po|for\s+next\s+time|for\s+later|from\s+now\s+on|always|ha|okay|ok|thanks|thank\s+you|in\s+mind)*[\s.!?]*$`,
    "i",
  ).test(text);
}

/** "Forget that", said straight after, or about what was kept. */
export function forgetsIt(text: string): boolean {
  return new RegExp(String.raw`^\s*${POLITE}(?:forget|don'?t\s+(?:keep|remember)|do\s+not\s+(?:keep|remember)|stop\s+remembering|kalimutan)\s+(?:about\s+)?(?:(?:that|this|it|these|those|everything|mo\s+(?:na\s+)?yan|yan)(?:\s+(?:in\s+mind|please|po|na|anymore|now))*|what\s+(?:i|you)\s+(?:just\s+)?(?:told|asked|said|kept|remember(?:ed)?)[^.?!]*)[\s.!]*$`, "i").test(text);
}

/** "What do you remember about me?", "what are you keeping in mind". */
export function asksWhatIsKept(text: string): boolean {
  return /^\s*(?:so\s+|and\s+|ok(?:ay)?[\s,]+)?(?:what|ano)\s+(?:do|did|are|have|ang)\s+(?:you|mo|naaalala)?\s*(?:still\s+)?(?:remember(?:ed|ing)?|keep(?:ing)?|kept|know|naaalala\s+mo)\b(?!.*\b(?:yesterday|ago|last|talk(?:ed)?|discuss(?:ed)?)\b)[^.?!]{0,30}\b(?:about\s+me|in\s+mind|of\s+mine|for\s+me|from\s+me|sa\s+akin)\b[\s?.!]*$/i.test(text);
}

export interface Kept {
  /** Their own words, whole. */
  readonly text: string;
  /** What the assistant answered to it, when they pointed at both. */
  readonly answer: string;
  readonly day: string;
}

interface Line {
  readonly role: "you" | "assistant";
  readonly text: string;
  readonly day: string;
}

const isNote = (t: string): boolean => /^\s*\/\//.test(t);

/** Everything they asked to be kept, newest first, with what "that" was. */
export function keptIn(saved: readonly ChatMessage[], onScreen: readonly { readonly role: "you" | "assistant"; readonly text: string }[]): Kept[] {
  const seen = new Set(saved.map((m) => m.text.trim()));
  const lines: Line[] = [
    ...withoutForgotten([...saved].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))).map((m) => ({ role: m.role, text: m.text, day: localDay(m.at) })),
    ...onScreen.filter((t) => !seen.has(t.text.trim())).map((t) => ({ role: t.role, text: t.text, day: "today" })),
  ].filter((l) => l.text.trim() !== "" && !isNote(l.text));

  const kept: Kept[] = [];
  let pointedAt = -9;
  lines.forEach((l, i) => {
    if (l.role !== "you") return;
    if (forgetsIt(l.text)) {
      // Plain "forget that" is about what was kept only straight after it; anything longer names it.
      const nearby = lines.slice(pointedAt + 1, i).filter((x) => x.role === "you").length === 0;
      if (nearby || /remember|told|kept|in\s+mind|everything/i.test(l.text)) {
        if (/everything/i.test(l.text)) kept.length = 0;
        else kept.shift();
      }
      return;
    }
    // The list of what is kept was just read out: "forget that" after it is about the list.
    if (asksWhatIsKept(l.text) && kept.length > 0) pointedAt = i;
    if (!pointsToRemember(l.text)) return;
    let at = i - 1;
    while (at >= 0 && !(lines[at]!.role === "you" && !pointsToRemember(lines[at]!.text) && !forgetsIt(lines[at]!.text) && lines[at]!.text.trim().split(/\s+/).length >= 3)) at -= 1;
    const said = lines[at];
    if (!said) return;
    const answer = lines.slice(at + 1, i).find((x) => x.role === "assistant" && x.text.trim().length > 60)?.text ?? "";
    pointedAt = i;
    if (kept.some((k) => k.text === said.text)) return;
    kept.unshift({ text: said.text, answer, day: said.day });
  });
  return kept;
}
