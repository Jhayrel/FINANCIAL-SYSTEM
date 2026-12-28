/**
 * How much room an answer deserves, decided on the device for each question.
 *
 * ── Why ───────────────────────────────────────────────────────────────────
 *
 * The owner, 21 December 2026, four times in one afternoon: "Can you make
 * your answer longer", "Can you provide a more detailed breakdown", "I want
 * more answers and really detailed and good estimation", "fix ai answers like
 * sometimes its too short". The prompt said "up to about two hundred words",
 * the default tone said "the figure and what it means, nothing around it",
 * and the chain took the quickest model to answer, which was the smallest.
 * Each rule on its own was reasonable; together they made every answer short,
 * including the ones that asked for a full analysis.
 *
 * A model asked to judge its own length from one line of guidance judges it
 * badly, so the device judges it and says so plainly. What it reads is the
 * shape of the ask, not a single keyword:
 *
 *   full:   an analysis, breakdown, plan, scenario or what-if, a comparison,
 *           several questions in one message, a request for more than the
 *           last answer gave, or a long message that sets out its own figures.
 *   short:  one figure asked for in a few words (how much is in gcash).
 *   normal: everything else, left to the prompt.
 *
 * `full` also lets the server wait longer for a stronger model
 * (`functions/api/ai.ts`, `DEPTH_HOLD_MS`), since a deep answer from a
 * small model is the thing being complained about.
 */

import { leansOn, putsRight } from "./topic";

export type AnswerDepth = "full" | "normal" | "short";

const ANALYSIS =
  /\b(?:analy[sz](?:e|is|ing)|analisis|break\s*(?:it\s+)?down|breakdown|breakingdown|in\s+detail|detailed|details|deep(?:er)?\s+(?:dive|look)|full\s+(?:breakdown|picture|review|analysis|summary)|overview|explain|compare|comparison|versus|\bvs\.?\b|forecast|projection|estimate|estimation|calculat(?:e|ion)|simulat(?:e|ion)|scenario|what\s+if|if\s+i\b|suppose|assuming|plan\s+(?:for|out|my)|strategy|roadmap|prioriti[sz]e|priority|recommend|advice|advise|verdict|assessment|evaluate|review\s+my|habits?|pattern|trend|summary\s+(?:of\s+)?all|everything|step\s+by\s+step|how\s+(?:can|do|should)\s+i\b|what\s+should\s+i\b|is\s+(?:this|it)\s+a\s+good\s+idea|would\s+(?:this|it)\s+be)/i;

const MORE =
  /\b(?:longer|more\s+(?:detail|details|detailed|answers?|info|information|depth|explanation)|elaborate|expand|go\s+deeper|deeper|in\s+depth|too\s+short|not\s+enough|full\s+breakdown|add\s+more|really\s+detailed|tell\s+me\s+more)\b/i;

const ONE_FIGURE =
  /^\s*(?:how\s+much|what(?:'s|\s+is)\s+(?:my|the)|magkano|balance|safe\s+to\s+spend)\b[^?.!]{0,48}[?.!]?\s*$/i;

/*
 * A question that turns on something: a condition, a choice, a cause, or a
 * time to come. It is worked through before it is answered, whatever length
 * the answer is.
 */
const TURNS_ON =
  /\b(?:afford|worth\s+it|enough|should\s+i|can\s+i|could\s+i|will\s+i|am\s+i|would\s+(?:i|it|that|this)|why|how\s+come|instead|without|unless|except|even\s+if|either|which\s+(?:is|one|should|would)|better|best|happens?|save\s+(?:up|for|more)|pay\s+off|catch\s+up|run\s+out|run\s+short|last\s+(?:me|until|till)|survive|budget\s+(?:my|for|the)|divide|split|allocate|set\s+aside|cut|reduce|risk|kaya\s+ko|kasya|bakit|dapat)\b|\bif\b/i;
/** A condition set on one figure: "how much can I spend without touching my savings" is not one figure asked plainly. */
const CONDITION = /\b(?:if|without|unless|except|even\s+if|instead|save|afford|by\s+(?:the\s+end|next|january|february|march|april|may|june|july|august|september|october|november|december))\b/i;

/**
 * Whether the question has to be worked through before it is answered. The
 * server gives such a question a model that thinks longer and more time for
 * the stronger one (`functions/api/ai.ts`, `think`); how much is written
 * stays `answerDepth`'s to say.
 */
export function needsThought(question: string, before: readonly string[] = []): boolean {
  const q = question.trim();
  if (q === "") return false;
  if (answerDepth(q, before) === "full" || TURNS_ON.test(q)) return true;
  // "Think again", "that makes no sense", "you forgot my bills": the question before, and harder this time.
  return before.length > 0 && (leansOn(q) !== null || putsRight(q));
}

/** The number of separate questions or asks in one message. */
export function asksIn(text: string): number {
  const lines = text
    .split(/\n+|(?<=[?])\s+/)
    .map((l) => l.trim())
    .filter((l) => l.length > 3);
  return lines.filter((l) => /\?\s*$/.test(l) || /^(?:how|what|which|when|where|why|is|are|can|could|do|does|did|should|will|would|show|give|list|tell)\b/i.test(l)).length;
}

/**
 * The depth for this question. `before` is what the owner said just before
 * it, newest last, so "more" and "longer" are read against the last ask.
 */
export function answerDepth(question: string, before: readonly string[] = []): AnswerDepth {
  const q = question.trim();
  if (q === "") return "normal";
  if (MORE.test(q)) return "full";
  if (asksIn(q) >= 3) return "full";
  const figures = (q.match(/\d[\d,]*(?:\.\d+)?\s*(?:k|m|million)?/gi) ?? []).length;
  if (q.length > 260 && (figures >= 3 || ANALYSIS.test(q))) return "full";
  if (ANALYSIS.test(q)) return "full";
  // A short follow-up to a deep question stays deep ("how about a car", "and the drone").
  const last = before.length > 0 ? (before[before.length - 1] ?? "") : "";
  if (q.length < 80 && /^(?:how\s+about|what\s+about|and\b|then\b|also\b|ok(?:ay)?\s+(?:and|but|now)|but\b|same\b)/i.test(q) && last && answerDepth(last) === "full") {
    return "full";
  }
  if (before.length > 0 && leansOn(q) === "simple") return "short";
  if (ONE_FIGURE.test(q) && q.length < 60 && !CONDITION.test(q)) return "short";
  return "normal";
}
