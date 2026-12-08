/**
 * What a backup costs of the day's free database reads, and whether to ask
 * first.
 *
 * A backup reads every record of what happened from the server: the chat,
 * the assistant's record and the activity trail, one read each. On 8
 * December 2026 that was about 11,300 reads, growing by about 3,300 a month,
 * against a free allowance of 50,000 a day. In about a year one backup would
 * have used the whole day's allowance, and everything after it, the ledger
 * included, would have been refused until midnight Pacific time. Counting
 * first costs one read per thousand records.
 */

/** Past this share of the day's allowance, the backup asks first. */
export const ASK_FROM_SHARE = 0.8;

export interface BackupCost {
  /** Records the backup reads. */
  readonly reads: number;
  /** Read today before it. */
  readonly usedToday: number;
  /** What is left of the day's allowance after it; below zero means over. */
  readonly leftAfter: number;
  /** Whether to ask before going ahead. */
  readonly ask: boolean;
}

export function backupCost(records: number, usedToday: number, allowance: number): BackupCost {
  const reads = Math.max(0, Math.round(records));
  const leftAfter = allowance - usedToday - reads;
  return { reads, usedToday, leftAfter, ask: usedToday + reads >= allowance * ASK_FROM_SHARE };
}

/** The question the backup asks, in plain words. */
export function backupCostWords(cost: BackupCost, allowance: number, resetsAt: string): { readonly title: string; readonly body: string } {
  const n = (x: number): string => Math.max(0, x).toLocaleString("en-US");
  const over = cost.leftAfter < 0;
  return {
    title: over ? "This backup would use up today's free database reads" : "This backup uses most of today's free database reads",
    body: [
      `It reads about ${n(cost.reads)} records of what happened (the chat, the assistant's record and Activity), one read each.`,
      `${n(cost.usedToday)} of the ${n(allowance)} free reads for today are used already.`,
      over
        ? `Going ahead now, the database would refuse reads until ${resetsAt}, and the app could not load anything new until then.`
        : `After it, about ${n(cost.leftAfter)} are left until ${resetsAt}.`,
      "Backing up after that time costs the same and leaves the day free.",
    ].join(" "),
  };
}
