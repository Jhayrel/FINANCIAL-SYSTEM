/**
 * A list of requests in one message, one to a line.
 *
 * ── Why ─────────────────────────────────────────────────────────────────
 *
 * The owner keeps lists of things to try and sends them whole: thirteen
 * lines about allocations and plans, twelve about debt, nine edits. Every
 * reader took the message as one request, so the first that knew a word of
 * it answered for all: thirteen lines came back as one plan that added every
 * figure in them together. Replayed on 28 December 2026 with every note they
 * had left since August.
 *
 * Each line is sent as if it was typed by itself, in the order written, with
 * its own answer under it. Only a list: a story told over a few lines, a card
 * or a table copied back, and entries one to a line (which have a reader of
 * their own) stay whole.
 */

import { readKindStep } from "./kindTalk";
import { lineKind } from "./messageParts";

const MOST = 25;
const LONGEST = 4000;

/** "1. ", "- ", "a) ", "•": the mark of a list, not of the request. */
const MARK = /^\s*(?:[-*•‣·]+|\(?(?:\d{1,2}|[a-z])[.)])\s+/i;

const ORDER =
  /^(?:please\s+|pls\s+|now\s+|then\s+|also\s+|and\s+)*(?:set(?:\s+aside)?|allocate|plan|move|skip|copy|remove|delete|undo|restore|recover|forget|write\s+off|edit|change|raise|lower|increase|decrease|limit|cap|pay|borrow|lend|mark|add|log|record|show|list|export|generate|open|compare|explain|draw|chart|summari[sz]e|find|search|rename|give\s+me|tell\s+me|split|convert|clear|make|create|put|fix|check|cancel|close|stop|unlink|link|connect|transfer|withdraw|deposit)\b/i;

/** Something that happened, with its money: "I borrowed 1000", "my friend owes me 300", "Mom paid me back the 1000". */
const TOLD =
  /^(?:(?:i|we)\s+(?:(?:also|just|already|have|am|was|'m)\s+)*|i'm\s+|(?:my\s+|the\s+)?[a-zñ][\wñ'-]*(?:\s+[a-zñ][\wñ'-]*){0,2}\s+)(?:already\s+)?(?:paid|gave|sent|lent|borrowed|added|charged|owes?|holding|received|recieved|got|bought|spent|withdrew|transferred|returned|earned)\b/i;

/** Leans on the line before it: "also in gcash", "the date is yesterday", "but only for food". */
const LEANS = /^(?:but|because|since|so\s+that|which|the\s+(?:date|amount|wallet|fee|rest)\s+(?:is|was)|only\b|with\b|from\b|in\b|on\b|for\b|→|=>)/i;

const ends = (t: string): boolean => /\?\s*(?:["')\]]\s*)?$/.test(t);
const words = (t: string): number => t.split(/\s+/).filter(Boolean).length;

type LineRead = "question" | "order" | "told" | "entry" | null;

function readLine(line: string, accounts: readonly string[]): LineRead {
  if (words(line) < 2 || words(line) > 80) return null;
  if (ends(line)) return "question";
  if (LEANS.test(line)) return null;
  // "If the gym increase is safe, prepare the change for me": an order with its condition.
  if (/^if\b[^,]{4,90},\s*(?:please\s+|then\s+)?(?:prepare|make|create|give|show|set|add|plan|allocate|tell|lower|raise|draw)\b/i.test(line)) return "order";
  const kind = lineKind(line, accounts);
  if (kind === "question") return "question";
  if (kind === "entry") return "entry";
  if (kind !== null) return "order";
  // "Total 1,200.00", "Spending ₱0.00": a line off a card, whatever word it opens with.
  if (/^[\w\s]{1,24}(?:₱|php\s*)[\d,.]+$/i.test(line)) return null;
  if (ORDER.test(line)) return "order";
  return TOLD.test(line) ? "told" : null;
}

/** The requests in it, each to be sent by itself. Null when it is one message after all. */
export function lineAsks(said: string, accounts: readonly string[] = []): string[] | null {
  const text = said.trim();
  if (text.length > LONGEST || /^\s*\/\//.test(text)) return null;
  const lines = text
    .split(/\n+/)
    .map((l) => l.replace(MARK, "").trim())
    .filter(Boolean);
  if (lines.length < 2) return sentenceAsks(text, accounts);
  if (lines.length > MOST) return null;
  // "The second one, show it by month" stands on the line before it, so only after the first.
  const read = lines.map((l, i) => readLine(l, accounts) ?? (i > 0 && readKindStep(l, 0) !== null ? "question" : null));
  const loose = read.filter((r) => r === null).length;
  if (loose > 0) return null;
  const asks = read.filter((r) => r === "question" || r === "order").length;
  // Two lines are often one thought. Two questions are not.
  if (lines.length === 2) return read.every((r) => r === "question") ? lines : null;
  // A question with what it stands on told under it ("budget my January", "I got 5000 from mom"): one request.
  const toldUnder = read.filter((r) => r === "told" || r === "entry").length;
  if (asks === 0 || (asks === 1 && toldUnder > 0)) return null;
  return lines;
}

/** Opens a look at the books: nothing here is saved or changed. */
const LOOKS = /^(?:how|what|which|who|when|where|compare|list|show|did|do|does|is|are|was|were|will)\b/i;
/** Stands on the sentence before it, on a condition, or on a picture of it: "is that a lot", "if I skip it", "show it as a chart". */
const STANDS_ON =
  /\b(?:if|it|its|that|them|they|those|these|he|she|him|her|instead|same|there|both|above|too|also|else|other|others|rest|difference|chart|graph|pie|trend|bars?)\b|\bthis\b(?!\s+(?:month|week|year|day|december|november|october|january))|\bthe\s+(?:one|first|second|last|biggest|largest|highest|lowest|total)\b|^(?:what|how)\s+about\b/i;

/**
 * "Compare October and November. How does today compare to a usual day? List
 * the bills still due." (28 December 2026): the reader for the last sentence
 * took all three, and two were never answered. Two to four plain questions,
 * each whole by itself, are answered one by one like a list.
 */
function plainAsks(sentences: readonly string[]): string[] | null {
  if (sentences.length < 2 || sentences.length > 4) return null;
  const bare = sentences.map((s) => s.replace(/^(?:first|second|third|then|next|now|lastly|finally|and|okay|ok|so)\b[\s,:]*/i, ""));
  const whole = bare.every((s) => words(s) >= 3 && words(s) <= 24 && LOOKS.test(s) && !STANDS_ON.test(s));
  // "How much in November?" is short for the question before it.
  return whole && bare.slice(1).every((s) => words(s) >= 5) ? bare.map((s) => s.charAt(0).toUpperCase() + s.slice(1)) : null;
}

/**
 * The same said as one paragraph: "First, compare ... Then compare ... Is
 * today higher than usual? Now the gym: how many ...". Long ones only, and
 * only when nearly every sentence asks for something.
 */
function sentenceAsks(text: string, accounts: readonly string[]): string[] | null {
  const sentences = (text.match(/[^.?!]+(?:[.?!](?!\s|$)[^.?!]*)*[.?!]*/g) ?? []).map((s) => s.trim()).filter(Boolean);
  if (sentences.length < 5) return plainAsks(sentences);
  if (text.length < 260) return null;
  const read = sentences.map((s) => readLine(s.replace(/^(?:first|second|third|then|next|now|lastly|finally|separately|also|and|okay|ok|so)\b[\s,:]*(?:the\s+)?/i, ""), accounts));
  if (read.filter((r) => r === "question").length < 3) return null;
  const out: string[] = [];
  let loose = 0;
  sentences.forEach((s, i) => {
    if (read[i] === "question" || read[i] === "order") {
      out.push(s.replace(/^(?:first|second|third|then|next|lastly|finally|separately|okay|ok)\b[\s,:]*/i, ""));
      return;
    }
    // "Okay, I need the full picture before I decide anything." opens it and asks nothing by itself.
    if (i === 0) return;
    loose += 1;
    if (out.length > 0) out[out.length - 1] += ` ${s}`;
  });
  return loose <= 1 && out.length >= 4 ? out : null;
}
