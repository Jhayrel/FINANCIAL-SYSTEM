/**
 * The backup being made, kept outside any screen.
 *
 * The Settings tab held it in its own state, so a backup still being read, or
 * one ready for its last tap, was lost the moment another tab opened (owner,
 * 21 December 2026). Here it outlives the screen: start it, leave, come back,
 * and it is still preparing, ready, saved or failed, as it was.
 *
 * When a ready one stops being worth saving is `domain/backupReady.ts`.
 */
import { useSyncExternalStore } from "react";
import type { BackupFile, BackupOutcome } from "../domain/backup";

export type BackupJob =
  | { readonly phase: "idle" }
  | { readonly phase: "preparing"; readonly startedAt: number }
  | { readonly phase: "ready"; readonly file: BackupFile; readonly madeAt: number; readonly mark: string }
  | { readonly phase: "saved"; readonly at: number; readonly name: string }
  | { readonly phase: "failed"; readonly at: number; readonly message: string }
  /** A ready one let go unsaved: when it was made and why it went. */
  | { readonly phase: "expired"; readonly madeAt: number; readonly why: "old" | "changed" };

let job: BackupJob = { phase: "idle" };
const listeners = new Set<() => void>();

const set = (next: BackupJob): void => {
  job = next;
  for (const listen of listeners) listen();
};

export const backupJob = (): BackupJob => job;

export function onBackupJob(listen: () => void): () => void {
  listeners.add(listen);
  return () => {
    listeners.delete(listen);
  };
}

/** The job, kept current in a component. */
export function useBackupJob(): BackupJob {
  return useSyncExternalStore(onBackupJob, backupJob, backupJob);
}

/**
 * Start a backup, unless one is already being made. `mark` is the system's
 * fingerprint now (`ledgerMark`), kept with the file so a change after it can
 * be told. A second press while preparing does nothing.
 */
export async function startBackup(run: () => Promise<BackupOutcome>, mark: string, now: () => number = Date.now): Promise<void> {
  if (job.phase === "preparing") return;
  set({ phase: "preparing", startedAt: now() });
  let outcome: BackupOutcome;
  try {
    outcome = await run();
  } catch (error) {
    outcome = { kind: "failed", message: `The backup could not be made: ${error instanceof Error ? error.message : String(error)}. Nothing was changed. Try again.` };
  }
  if (outcome.kind === "saved") set({ phase: "saved", at: now(), name: outcome.name ?? "" });
  else if (outcome.kind === "ready") set({ phase: "ready", file: outcome.file, madeAt: now(), mark });
  else set({ phase: "failed", at: now(), message: outcome.message });
}

/** The ready file saved by the owner's tap; it is let go once handed over. */
export function saveReadyBackup(save: (file: BackupFile) => "saved" | "waiting" | void, now: () => number = Date.now): void {
  if (job.phase !== "ready") return;
  const file = job.file;
  /*
   * Kept ready when the browser held the file for one more tap: "Saved at"
   * was said while the file still waited on the app's own notice.
   */
  if (save(file) === "waiting") return;
  set({ phase: "saved", at: now(), name: file.name });
}

/** A ready file that stopped being worth saving: let go, and why said. */
export function expireReadyBackup(why: "old" | "changed"): void {
  if (job.phase !== "ready") return;
  set({ phase: "expired", madeAt: job.madeAt, why });
}

/** Back to nothing, for a test or a sign-out. */
export function resetBackupJob(): void {
  set({ phase: "idle" });
}
