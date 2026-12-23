/**
 * What part of the activity trail is meant: the days, who did it, what kinds
 * of change and what words.
 *
 * The owner, 22 December 2026: "the activity the export to pdf like adding
 * filter to export etc. But make sure ai too". The screen had one filter of
 * each sort, the PDF followed the screen, and the chat could name only the
 * days. This is the one filter all of them hold: the list on the screen, the
 * sheet that makes a file, and what is asked for in the chat, so the same
 * words always mean the same changes and the same file.
 *
 * Who did it is you or the assistant, and "Everyone" is both. The owner had
 * it taken out as a word for other people, then had it put back the same day
 * ("I was wrong with everyone in the activty trail"): it is the one way to
 * see only what came through the chat, or only what was typed.
 */
import type { ActivityEvent, Actor } from "./activity";
import { changesOf, entryAmount, eventDay, kindOf, timeOfDay, trailSummary, VIA_WORDS, type TrailSummary } from "./activityExport";
import { chosenDays, daysPeriod, inPeriod, matchesSearch, periodDays, periodWords, type Period } from "./activityFilter";
import { readRow } from "./activityRead";
import { csvCell, csvPesos } from "./csvCell";
import { parseAmount } from "./money";

export type TrailWho = "all" | Actor;

/** Whose change it was, in the order it is shown. */
export const TRAIL_WHO: readonly {
  readonly id: TrailWho;
  readonly label: string;
  /** In a sentence: "Nothing was added by the assistant". */
  readonly words: string;
}[] = [
  { id: "all", label: "Everyone", words: "" },
  { id: "owner", label: "You", words: "by you" },
  { id: "ai", label: "Assistant", words: "by the assistant" },
];

export type TrailKind = "added" | "changed" | "binned" | "restored" | "budget" | "planner" | "settings" | "data" | "cards";

/** Each kind of change, in the order they are shown. Every action is in exactly one, so the counts add up to the whole. */
export const TRAIL_KINDS: readonly {
  readonly id: TrailKind;
  readonly label: string;
  /** In a sentence: "added", "budget changes". */
  readonly words: string;
  /** One of them: "1 budget change". */
  readonly one: string;
  /** Said when there is none: "Nothing was added". */
  readonly none: string;
  readonly test: (action: string) => boolean;
  /**
   * Changes of another kind that belong to this one too. A plan or an
   * allocation removed is in the Bin with the entries (22 December 2026), so
   * "what did I delete?" lists it, and it is still a Planner or Budget change.
   */
  readonly also?: (action: string) => boolean;
}[] = [
  { id: "added", label: "Added", words: "added", one: "added", none: "Nothing was added", test: (a) => a === "transaction.create" },
  { id: "changed", label: "Edited", words: "edited", one: "edited", none: "Nothing was edited", test: (a) => a === "transaction.update" },
  // Deleted for good is here too: "what was deleted" means both.
  { id: "binned", label: "Deleted", words: "moved to the bin", one: "moved to the bin", none: "Nothing was moved to the bin", test: (a) => a === "transaction.bin" || a === "transaction.purge", also: (a) => a === "plan.remove" || a === "allocation.remove" },
  { id: "restored", label: "Restored", words: "restored", one: "restored", none: "Nothing was restored", test: (a) => a === "transaction.restore", also: (a) => a === "plan.restore" || a === "allocation.restore" },
  { id: "budget", label: "Budget", words: "budget and allocation changes", one: "budget or allocation change", none: "No budget or allocation was changed", test: (a) => a === "budget.update" || a.startsWith("allocation.") },
  { id: "planner", label: "Planner", words: "Planner changes", one: "Planner change", none: "Nothing was changed in the Planner", test: (a) => a.startsWith("plan.") },
  { id: "settings", label: "Settings", words: "Settings changes", one: "Settings change", none: "Nothing was changed in Settings", test: (a) => a.startsWith("settings.") },
  // Copies taken or sent, and a backup brought back (3 November 2026).
  { id: "data", label: "Files and backups", words: "files and backups", one: "file or backup", none: "No backup, export or upload was made", test: (a) => a.startsWith("data.") || a === "backup.restore" },
  // Written before 2026-10: a card kept or thrown away was an event of its own.
  { id: "cards", label: "Chat cards", words: "chat cards", one: "chat card", none: "No chat card was decided", test: (a) => a.startsWith("ai.") },
];

/** Whether a change answers for a kind: its own, or one it belongs to as well. */
export const isOfKind = (id: TrailKind, action: string): boolean => {
  const kind = TRAIL_KINDS.find((k) => k.id === id);
  return Boolean(kind && (kind.test(action) || kind.also?.(action)));
};

/** The one kind a change is counted under when each is counted once. */
export function kindIdOf(action: string): TrailKind | null {
  return TRAIL_KINDS.find((k) => k.test(action))?.id ?? null;
}

export interface TrailFilter {
  readonly period: Period;
  readonly who: TrailWho;
  /** The kinds picked; none picked is every kind. */
  readonly kinds: readonly TrailKind[];
  /** Words, an amount or a record number, as the screen's search reads them. */
  readonly words: string;
}

export const WHOLE_TRAIL: TrailFilter = { period: "all", who: "all", kinds: [], words: "" };

export const narrowsTrail = (f: TrailFilter): boolean => f.period !== "all" || f.who !== "all" || f.kinds.length > 0 || f.words.trim() !== "";

/** Whether one change is in what is asked for. */
export function inTrail(e: ActivityEvent, f: TrailFilter, now: Date): boolean {
  if (f.who !== "all" && e.actor !== f.who) return false;
  if (f.kinds.length > 0 && !f.kinds.some((id) => isOfKind(id, e.action))) return false;
  return inPeriod(e, f.period, now) && matchesSearch(e, f.words);
}

/** The changes asked for, newest first. */
export function pickTrail(events: readonly ActivityEvent[], f: TrailFilter, now: Date): ActivityEvent[] {
  return events.filter((e) => inTrail(e, f, now)).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : b.id.localeCompare(a.id)));
}

/** How many of each kind, the kinds picked aside: what each choice would show. */
export function trailCounts(events: readonly ActivityEvent[], f: TrailFilter, now: Date): Readonly<Record<TrailKind, number>> {
  const counts = Object.fromEntries(TRAIL_KINDS.map((k) => [k.id, 0])) as Record<TrailKind, number>;
  for (const e of events) {
    if (!inTrail(e, { ...f, kinds: [] }, now)) continue;
    for (const k of TRAIL_KINDS) if (isOfKind(k.id, e.action)) counts[k.id] += 1;
  }
  return counts;
}

/** How many each did, who aside: what each choice would show. */
export function whoCounts(events: readonly ActivityEvent[], f: TrailFilter, now: Date): Readonly<Record<TrailWho, number>> {
  const all = events.filter((e) => inTrail(e, { ...f, who: "all" }, now));
  const ai = all.filter((e) => e.actor === "ai").length;
  return { all: all.length, owner: all.length - ai, ai };
}

/**
 * Whether changes older than the ones read could still belong to it. The
 * newest few hundred are read at first; reading the rest costs one read each,
 * so it is done only when the days asked for reach back that far.
 */
export function reachesPast(f: TrailFilter, events: readonly ActivityEvent[], now: Date): boolean {
  const oldest = events.length > 0 ? eventDay([...events].sort((a, b) => (a.at < b.at ? -1 : 1))[0]!.at) : "";
  const span = periodDays(f.period, now);
  return !oldest || !span || !span.from || span.from <= oldest;
}

const joined = (list: readonly string[]): string => (list.length < 2 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`);

/** "by the assistant", "by you", or nothing for both. */
export const whoWords = (who: TrailWho): string => TRAIL_WHO.find((w) => w.id === who)?.words ?? "";

/** "You", "Assistant": on a row, in the PDF and in the spreadsheet. */
export const doerOf = (e: Pick<ActivityEvent, "actor">): string => TRAIL_WHO.find((w) => w.id === e.actor)?.label ?? "You";

/** "all changes", "added, edited", "budget and allocation changes". */
export function kindWords(kinds: readonly TrailKind[]): string {
  if (kinds.length === 0) return "all changes";
  const picked = TRAIL_KINDS.filter((k) => kinds.includes(k.id));
  // All but one or two: shorter said by what is left out.
  const left = TRAIL_KINDS.filter((k) => k.id !== "cards" && !kinds.includes(k.id));
  if (left.length > 0 && left.length <= 2 && picked.length > 3) return `everything but ${joined(left.map((k) => k.label.toLowerCase()))}`;
  return joined(picked.map((k) => (picked.length === 1 ? k.words : k.label.toLowerCase())));
}

/**
 * The filters in words, for the file and the note on the trail: "Assistant,
 * added, December 21 to 22, 2026, matching "food"", in the order the filters
 * stand on the screen. Days are written out: "this week" in a file opened
 * next year says nothing.
 */
export function trailWords(f: TrailFilter, now: Date): string {
  const span = periodDays(f.period, now);
  return [TRAIL_WHO.find((w) => w.id === f.who)?.label ?? "Everyone", kindWords(f.kinds), span ? periodWords(daysPeriod(span.from, span.to)).label : "", f.words.trim() ? `matching "${f.words.trim()}"` : ""].filter(Boolean).join(", ");
}

/** The same filter with its days written out, for a card or a file kept longer than today. */
export function fixedDays(f: TrailFilter, now: Date): TrailFilter {
  if (chosenDays(f.period)) return f;
  const span = periodDays(f.period, now);
  return span ? { ...f, period: daysPeriod(span.from, span.to) } : f;
}

/** "42 changes on 6 days: 30 added, 8 edited and 4 deleted"; of one kind alone, "30 added on 6 days". */
export function trailTally(events: readonly ActivityEvent[]): string {
  if (events.length === 0) return "No changes";
  const days = new Set(events.map((e) => eventDay(e.at))).size;
  const parts = TRAIL_KINDS.map((k) => ({ n: events.filter((e) => k.test(e.action)).length, k }))
    .filter((p) => p.n > 0)
    .map((p) => `${p.n.toLocaleString("en-US")} ${p.k.id === "added" || p.k.id === "changed" || p.k.id === "binned" || p.k.id === "restored" ? p.k.label.toLowerCase() : p.n === 1 ? p.k.one : p.k.words}`);
  const onDays = days > 1 ? ` on ${days.toLocaleString("en-US")} days` : "";
  if (parts.length === 1) return `${parts[0] ?? ""}${onDays}`;
  return `${events.length.toLocaleString("en-US")} ${events.length === 1 ? "change" : "changes"}${onDays}: ${joined(parts)}`;
}

/** How much of each change a file holds: every detail, or one line. */
export type TrailDetail = "full" | "short";

const pesosOf = (written: string): string => {
  const c = parseAmount(written.replace(/^PHP\s*/, ""));
  return c === null ? "" : csvPesos(c);
};

/**
 * The trail as a spreadsheet: a row for each change, newest first, the entry
 * it was about in columns of its own, so it can be sorted and filtered there.
 */
export function trailCsv(events: readonly ActivityEvent[], detail: TrailDetail = "full"): string {
  const head =
    detail === "short"
      ? ["Date", "Time", "Who", "Kind", "What happened", "Amount"]
      : ["Date", "Time", "Who", "How", "Kind", "What happened", "Amount", "Entry", "Entry date", "Type", "Item", "From", "To", "Fee", "Status", "What changed", "Before", "After", "Read by"];
  const rows = events.map((e) => {
    const facts = readRow(e.after ?? e.before);
    const amount = entryAmount(e);
    const start = [eventDay(e.at), timeOfDay(e.at), doerOf(e)];
    const money = amount === null ? "" : csvPesos(amount);
    if (detail === "short") return [...start, kindOf(e.action), e.summary, money];
    const edits = changesOf(e);
    return [
      ...start,
      VIA_WORDS[e.via] ?? e.via,
      kindOf(e.action),
      e.summary,
      money,
      e.recordNumber !== undefined ? String(e.recordNumber).padStart(4, "0") : "",
      facts?.date ?? "",
      facts?.type ?? "",
      facts?.item ?? "",
      facts?.from ?? "",
      facts?.to ?? "",
      facts?.fee ? pesosOf(facts.fee) : "",
      facts?.status ?? "",
      edits.map((c) => `${c.label}: ${c.before || "blank"} to ${c.after || "blank"}`).join("; "),
      // A budget or a setting keeps its before and after as plain words.
      facts ? "" : (e.before ?? ""),
      facts ? "" : (e.after ?? ""),
      e.model ?? "",
    ];
  });
  return `${[head, ...rows].map((r) => r.map((v) => csvCell(v)).join(",")).join("\r\n")}\r\n`;
}

/** What the file covers: the days asked for when there are any, else the first and last change in it. */
export function trailSpan(events: readonly ActivityEvent[], f: TrailFilter, now: Date): TrailSummary {
  const s = trailSummary(events);
  const span = periodDays(f.period, now);
  const today = eventDay(now.toISOString());
  if (!span) return s;
  const to = span.to && span.to < today ? span.to : today;
  return { ...s, from: span.from || s.from || to, to: span.from && span.from > to ? span.from : to };
}
