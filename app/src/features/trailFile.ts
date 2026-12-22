/**
 * The activity trail made into a file, for every place that offers one: the
 * Activity screen, its export sheet, and a card in the chat (22 December
 * 2026: "adding filter to export etc. But make sure ai too"). One function,
 * so the same filters always make the same file.
 */
import { ACTIVITY_PAGE, activityStore } from "../data/activityStore";
import { saveFile } from "../data/download";
import type { ActivityEvent } from "../domain/activity";
import { trailFilename } from "../domain/activityExport";
import { pickTrail, reachesPast, trailCsv, trailSpan, trailWords, type TrailDetail, type TrailFilter } from "../domain/trailFilter";

/** Older ones exist, and are not read, when the newest page came back full. */
export const mayGoFurther = (read: readonly ActivityEvent[]): boolean => read.length >= ACTIVITY_PAGE;

/**
 * The whole trail once read, kept while the app is open. It is only ever
 * added to, so what was read stays right: the newest page read again and
 * joined to it is the whole trail now, for one page of reads.
 */
let whole: { readonly uid: string; readonly events: readonly ActivityEvent[] } | null = null;

const joined = (recent: readonly ActivityEvent[], older: readonly ActivityEvent[]): ActivityEvent[] => {
  const seen = new Set(recent.map((e) => e.id));
  return [...recent, ...older.filter((e) => !seen.has(e.id))].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
};

export async function wholeTrail(uid: string | null, recent: readonly ActivityEvent[]): Promise<readonly ActivityEvent[]> {
  const oldest = recent[recent.length - 1]?.id;
  if (uid && whole?.uid === uid && oldest !== undefined && whole.events.some((e) => e.id === oldest)) return joined(recent, whole.events);
  const events = await activityStore(uid).everything();
  if (uid) whole = { uid, events };
  return joined(recent, events);
}

/**
 * Every change the filters could match. What is read already does when it
 * goes back far enough; else the whole trail is read.
 */
export async function trailFor(uid: string | null, f: TrailFilter, read: readonly ActivityEvent[] | null, now: Date): Promise<readonly ActivityEvent[]> {
  const recent = read ?? (await activityStore(uid).recent());
  return mayGoFurther(recent) && reachesPast(f, recent, now) ? wholeTrail(uid, recent) : recent;
}

export interface TrailFile {
  readonly outcome: "saved" | "waiting" | "empty";
  readonly count: number;
}

export async function saveTrail(o: {
  readonly events: readonly ActivityEvent[];
  readonly filter: TrailFilter;
  readonly format: "pdf" | "csv";
  readonly detail: TrailDetail;
  readonly ownerName: string;
  readonly now: Date;
  readonly from: "screen" | "chat";
}): Promise<TrailFile> {
  const { trailSavedNote } = await import("../domain/savedNote");
  const chosen = pickTrail(o.events, o.filter, o.now);
  if (chosen.length === 0) return { outcome: "empty", count: 0 };
  const span = trailSpan(chosen, o.filter, o.now);
  const note = trailSavedNote(chosen.length, trailWords(o.filter, o.now), o.from, o.format);
  if (o.format === "csv") return { outcome: saveFile(trailFilename(span, "csv"), trailCsv(chosen, o.detail), "text/csv;charset=utf-8", note), count: chosen.length };
  const { activityPdf } = await import("../pdf/activityPdf");
  // The days are beside the title already, so the line under it holds the rest of the filters.
  const bytes = await activityPdf({
    events: chosen,
    showing: trailWords({ ...o.filter, period: "all" }, o.now),
    span,
    detail: o.detail,
    issuedTo: o.ownerName,
    issuedAt: o.now,
  });
  return { outcome: saveFile(trailFilename(span), bytes as BlobPart, "application/pdf", note), count: chosen.length };
}
