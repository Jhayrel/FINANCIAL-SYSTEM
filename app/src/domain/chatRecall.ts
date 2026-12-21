/**
 * "Do you remember what we talked about yesterday?": read from the kept
 * conversation, never made up.
 *
 * The owner asked it on 21 December 2026 and the model, which is sent only
 * the last few turns, answered as if it remembered. The chat is kept in the
 * database (`chatStore.ts`), so the device can say what was asked that day,
 * in the owner's own words, and say plainly when nothing was.
 */
import type { IsoDate } from "./types";
import { addDays } from "./dates";

export interface Recalled {
  readonly day: IsoDate;
  /** What the owner typed that day, oldest first, with the local time. */
  readonly asked: readonly { readonly time: string; readonly text: string }[];
}

/** The day asked about, or null when the message is not asking what was said. */
export function asksRecall(text: string, today: IsoDate): IsoDate | null {
  const t = text.toLowerCase();
  const recall =
    /\b(?:remember|recall|forgot|forget)\b[^.?!]*\b(?:talk(?:ed)?|ask(?:ed)?|said|say|told|tell|chat(?:ted)?|conversation|discuss(?:ed)?|usap|pinag-?usapan)\b/.test(t) ||
    /\bwhat\s+(?:did|have)\s+(?:i|we)\s+(?:ask|asked|talk(?:ed)?|say|said|discuss(?:ed)?|chat(?:ted)?)\b/.test(t) ||
    /\b(?:our|my|the)\s+(?:chat|conversation|talk)\s+(?:from\s+|of\s+)?(?:yesterday|kahapon|last\s+night|today|earlier)\b/.test(t);
  if (!recall) return null;
  // "I forgot to tell you I spent 50 yesterday" is an entry, not a question about the chat.
  if (/\d/.test(t) && /\b(?:spent|paid|bought|received|got|sent|load(?:ed)?|transferr?ed|withdrew|deposited)\b/.test(t)) return null;
  if (!/\?/.test(t) && !/^\s*(?:do|did|can|could|what|remember|recall|naaalala)\b/.test(t)) return null;
  if (/\b(?:yesterday|kahapon|last\s+night)\b/.test(t)) return addDays(today, -1);
  const ago = /\b(\d{1,2}|two|three|four|five)\s+days?\s+ago\b/.exec(t);
  if (ago?.[1]) {
    const n = Number(ago[1]) || { two: 2, three: 3, four: 4, five: 5 }[ago[1]] || 0;
    if (n > 0) return addDays(today, -n);
  }
  return today;
}

export function recallFrom(
  messages: readonly { readonly at: string; readonly role: "you" | "assistant"; readonly text: string }[],
  day: IsoDate,
  dayOf: (at: string) => IsoDate,
  timeOf: (at: string) => string,
): Recalled {
  const asked = messages
    .filter((m) => m.role === "you" && m.text.trim() !== "" && dayOf(m.at) === day)
    .sort((a, b) => a.at.localeCompare(b.at))
    .map((m) => ({ time: timeOf(m.at), text: m.text.trim().split("\n(")[0]!.replace(/\s+/g, " ") }));
  return { day, asked };
}

const SHOWN = 10;
const clip = (s: string): string => (s.length > 120 ? `${s.slice(0, 117).trimEnd()}...` : s);

export function recallWords(r: Recalled, today: IsoDate, dayName: (d: IsoDate) => string): string {
  const when = r.day === today ? "today" : r.day === addDays(today, -1) ? `yesterday, ${dayName(r.day)}` : dayName(r.day);
  if (r.asked.length === 0) {
    return `Nothing was said in this chat ${r.day === today ? "earlier today" : `on ${when}`}, as far as the kept conversation goes. It keeps your last few hundred messages, so something older may be past it.`;
  }
  const lines = r.asked.slice(0, SHOWN).map((a) => `- ${a.time}: "${clip(a.text)}"`);
  const more = r.asked.length > SHOWN ? `\n\n${r.asked.length - SHOWN} more after these.` : "";
  return `**Yes, from the kept conversation.** ${when.charAt(0).toUpperCase()}${when.slice(1)} you asked ${r.asked.length === 1 ? "one thing" : `${r.asked.length} things`}:\n\n${lines.join("\n")}${more}\n\nAsk about any of them again and it is worked out fresh from the ledger as it is now.`;
}
