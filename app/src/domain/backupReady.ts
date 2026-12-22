/**
 * How long a backup made for one more tap stays worth saving.
 *
 * ── Why ────────────────────────────────────────────────────────────────────
 *
 * Reading every record for a backup can outlast the tap that asked for it, so
 * the file is kept and the owner presses once more to save it. It was kept in
 * the Settings tab's own state, so moving to another tab and back threw it
 * away with no word: "when i switch tab and go back its gone again" (owner,
 * 21 December 2026). It is kept outside the screen now (`data/backupJob.ts`),
 * and this says when it stops being worth saving:
 *
 * - after a quarter of an hour, since a backup is meant to be the system as
 *   it stands, and an old one sitting ready is easy to save by mistake later;
 * - as soon as anything it holds changes (an entry added, edited or binned, a
 *   budget or a setting changed), because then it no longer is the system as
 *   it stands.
 *
 * Either way the file is let go and the owner is told to make it again,
 * never handed an out-of-date file without a word.
 */

/** A ready backup is offered for this long after it was made. */
export const READY_FOR_MS = 15 * 60_000;

/**
 * A short fingerprint of everything a backup holds that the owner can change
 * here: entries, the bin, budgets and settings. Equal fingerprints mean
 * nothing changed in between (FNV-1a over a compact reading of each).
 */
export function ledgerMark(parts: {
  readonly transactions: readonly { readonly id: string; readonly date: string; readonly item: string; readonly total: number; readonly fromWallet: string; readonly toWallet: string; readonly status?: string }[];
  readonly deleted: readonly { readonly id: string }[];
  readonly budgets: unknown;
  readonly settings: unknown;
}): string {
  let h = 0x811c9dc5;
  const add = (text: string): void => {
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  };
  for (const t of parts.transactions) add(`${t.id}|${t.date}|${t.item}|${t.total}|${t.fromWallet}|${t.toWallet}|${t.status ?? ""};`);
  add(`#${parts.deleted.length}:`);
  for (const t of parts.deleted) add(`${t.id};`);
  add(JSON.stringify(parts.budgets ?? null));
  add(JSON.stringify(parts.settings ?? null));
  return `${parts.transactions.length}-${h.toString(36)}`;
}

export type ReadyStanding =
  | { readonly kind: "fresh"; readonly until: number }
  | { readonly kind: "old" }
  | { readonly kind: "changed" };

/** Whether a backup made at `madeAt` from `mark` is still worth saving at `now`, with the system now at `markNow`. */
export function readyStanding(madeAt: number, mark: string, now: number, markNow: string): ReadyStanding {
  if (mark !== markNow) return { kind: "changed" };
  const until = madeAt + READY_FOR_MS;
  return now >= until ? { kind: "old" } : { kind: "fresh", until };
}

/** What the owner is told about a backup that stopped being worth saving. */
export function staleWords(standing: Exclude<ReadyStanding, { kind: "fresh" }>, madeAt: string): string {
  return standing.kind === "changed"
    ? `The one made at ${madeAt} was let go: something changed since, so it no longer holds the system as it stands. Press Download backup to make one that does.`
    : `The one made at ${madeAt} was let go after ${READY_FOR_MS / 60_000} minutes unsaved, so an old copy is not saved by mistake later. Press Download backup to make one as things stand now.`;
}
