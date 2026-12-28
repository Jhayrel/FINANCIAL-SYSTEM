/**
 * Which findings from the bell are news, and which the owner has put away.
 * Where a finding is on the screen it opens is `landing.ts`.
 *
 * ── Why ──────────────────────────────────────────────────────────────────
 *
 * The owner, 14 November 2026: "it just show the same thing everytime". A
 * finding could be cleared from then on, and came back when what it said
 * changed. What it said held "4 days left" and today's figures, so every one
 * of them had changed by the next morning, and all of them came back (28
 * December 2026: "even the notification fix it properly").
 *
 * News is a finding that is worse, not one worded again: more serious than
 * when it was cleared, about something else, a good deal bigger, or this
 * month's of what was last month's. A finding that went away and happens
 * again is news too, so what is no longer found is forgotten.
 */
import type { IsoDate } from "./types";

export interface Noted {
  readonly id: string;
  readonly level: "over" | "warn" | "info";
  readonly title: string;
  readonly detail: string;
  readonly area?: string | undefined;
  /** How much money it is about, when more is worse. */
  readonly size?: number | undefined;
}

export interface Hidden {
  /** The finding's id, and what was noted of it (`noteOf`) when it was put away or seen. */
  readonly [id: string]: string;
}

const RANK = { info: 0, warn: 1, over: 2 } as const;
/** The words of a title without its figures: "Loan is due in 5 days" and "in 4 days" are one thing said twice. */
const wordsOf = (title: string): string =>
  title
    .toLowerCase()
    .replace(/[\u2212-]?\u20b1?\d[\d,.]*/g, "#")
    .replace(/\b(day|week|month|bill|plan|row|entr|payment)(?:s|ies|y)\b/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
/** Said again each month, whatever became of last month's. */
const monthly = (f: Noted): boolean => f.area === "budget" && !/\d{4}-\d/.test(f.id);

/** What is kept of a finding when it is seen or put away: enough to tell later whether it is news. */
export const noteOf = (f: Noted, asOf: IsoDate): string => ["2", monthly(f) ? asOf.slice(0, 7) : "", f.level, f.size ?? "", wordsOf(f.title)].join("|");

/** Whether a finding says something the note does not: worse, another thing, a quarter more money, or a new month's. */
export function isNews(f: Noted, note: string | undefined, asOf: IsoDate): boolean {
  if (note === undefined) return true;
  const [version, month, level, size, ...words] = note.split("|");
  // Kept before 28 December 2026: the id alone when seen, or the title and the detail when cleared.
  if (version !== "2") return note !== "" && wordsOf(note.split("|")[0] ?? "") !== wordsOf(f.title);
  if (month && month !== asOf.slice(0, 7)) return true;
  if (RANK[f.level] > (RANK[level as keyof typeof RANK] ?? 0)) return true;
  if (words.join("|") !== wordsOf(f.title)) return true;
  const was = Number(size);
  return Boolean(size) && f.size !== undefined && f.size >= was + Math.max(10_000, Math.round(was / 4));
}

/** The findings to show, and those put away: one cleared comes back when it is news. */
export function splitHidden<F extends Noted>(findings: readonly F[], hidden: Hidden, asOf: IsoDate): { readonly shown: F[]; readonly away: F[] } {
  const shown: F[] = [];
  const away: F[] = [];
  // One that must stay is never away, whatever was cleared before it got that far.
  for (const f of findings) (!mustStay(f) && !isNews(f, hidden[f.id], asOf) ? away : shown).push(f);
  return { shown, away };
}

/**
 * The notes with only what still matters: a finding no longer there is
 * forgotten, so the same thing happening again is news. This month's budget
 * is remembered to its end, since its pace comes and goes from day to day.
 */
export function pruned(findings: readonly Noted[], notes: Hidden, asOf: IsoDate): Hidden {
  const live = new Map(findings.map((f) => [f.id, f]));
  return Object.fromEntries(
    Object.entries(notes).filter(([id, note]) => {
      const f = live.get(id);
      return f ? !isNews(f, note, asOf) : note.startsWith("2|") && note.split("|")[1] === asOf.slice(0, 7);
    }),
  );
}

/** The first thing a finding says, and the rest of it: a list is read by its first sentences, whole, never cut with dots. */
export function gistOf(detail: string): { readonly first: string; readonly rest: string } {
  const text = detail.trim();
  const end = /[.!?](?=\s+["\u201c]?[A-Z\u20b1\u2212\d])/.exec(text);
  if (!end) return { first: text, rest: "" };
  const at = end.index + 1;
  return { first: text.slice(0, at), rest: text.slice(at).trim() };
}

/**
 * A notification that stays until what it says is dealt with: it cannot be
 * cleared, only resolved, as a phone keeps an ongoing notification until the
 * app that posted it takes it away.
 *
 * The owner, 17 November 2026: "make it act like notification like it can be
 * clear or removed but if its important it canot". Money already gone wrong
 * or due today: a wallet below zero, a bill past due or due today, a debt
 * payment late, a plan past its date. Everything else is cleared with Clear,
 * and comes back only when it is news.
 */
export function mustStay(finding: { readonly id: string; readonly level: "over" | "warn" | "info" }): boolean {
  const id = finding.id;
  if (id === "bills-overdue" || id === "bills-today") return true;
  if (id.startsWith("negative-") || id.startsWith("plan-overdue-")) return true;
  // A spending wallet below zero is said by the low balance warning, under its own id.
  if (id.startsWith("low-")) return finding.level === "over";
  if (id.startsWith("debt-") && !id.startsWith("debt-below-zero-")) return finding.level === "over";
  return false;
}

/** New ones first, each part kept in its own order (worst first), so the one the badge counted is the first seen. */
export function newFirst<F extends { readonly id: string }>(findings: readonly F[], isNew: (f: F) => boolean): F[] {
  return [...findings.filter(isNew), ...findings.filter((f) => !isNew(f))];
}
