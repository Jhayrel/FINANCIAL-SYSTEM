/**
 * What happened, when, and who did it.
 *
 * ── Why this exists ───────────────────────────────────────────────────────
 *
 * Two rows in the ledger look identical whether they were typed or read off a
 * receipt, and once the assistant can fill a form that stops being acceptable.
 * The question "where did this row come from" needs an answer that survives
 * the row being edited later, so the answer lives beside the ledger rather
 * than inside it.
 *
 * ── Append only, and why that is the whole point ──────────────────────────
 *
 * `firestore.rules` denies `update` and `delete` on this collection. Not by
 * convention, at the database: an event cannot be revised after the fact by
 * this app, by the console, or by anything holding the owner's credentials.
 * A log that can be edited is not a log, it is a note.
 *
 * That is also why the events are small and flat. Everything here is a string,
 * an integer, or absent, because a rule can check those and cannot check a
 * nested object of unknown depth.
 *
 * ── What `actor` does and does not prove ──────────────────────────────────
 *
 * It is written by this app, so it records rather than enforces. The thing
 * that actually stops the assistant writing is that it has no writer: it
 * returns JSON, and the only path into the ledger is the Add button. `actor`
 * is how you find out afterwards, not what makes it true.
 */

import type { Centavos } from "./money";
import type { Transaction } from "./types";
import type { Debt } from "./debt";
import { effectInline } from "./debtWords";
import { KEPT_NOTE } from "./integrity";

/** Who. `ai` means a row the assistant proposed and the owner approved. */
export type Actor = "owner" | "ai";

/** How it arrived. */
export type Via = "manual" | "ai_chat" | "ai_image" | "csv_import" | "migration" | "restore" | "system";

export type Action =
  | "transaction.create"
  | "transaction.update"
  | "transaction.bin"
  | "transaction.restore"
  | "settings.update"
  | "budget.update"
  | "backup.restore"
  | "ai.proposal.accepted"
  | "ai.proposal.discarded"
  /** The Planner (docs/16-PLANNER.md): a plan added, edited, moved, paid, skipped, removed or put back. */
  | "plan.create"
  | "plan.update"
  | "plan.move"
  | "plan.paid"
  | "plan.skip"
  | "plan.remove"
  | "plan.restore"
  /** Allocations (docs/17-ALLOCATIONS.md): a line added, changed, removed or put back, or a month copied from the one before. */
  | "allocation.create"
  | "allocation.update"
  | "allocation.remove"
  | "allocation.restore"
  | "allocation.copy"
  /** Deleted for good from the bin (offline only: the cloud keeps the bin). */
  | "transaction.purge"
  /** The whole system taken out of the app, or sent up to the cloud: who took a copy, and when (3 November 2026). */
  | "data.backup"
  | "data.export"
  | "data.upload";

export interface ActivityEvent {
  readonly id: string;
  /** ISO 8601, UTC. Sorting key and the only clock this log has. */
  readonly at: string;
  readonly actor: Actor;
  readonly via: Via;
  readonly action: Action;
  /** One line a person can read, following the writing rules. */
  readonly summary: string;
  readonly targetId?: string;
  readonly recordNumber?: number;
  /** The model that proposed it, when `actor` is ai. */
  readonly model?: string;
  readonly amount?: Centavos;
  /** For an edit: the fields that changed, as one short line each. */
  readonly before?: string;
  readonly after?: string;
}

/** Where a write came from, carried down to whatever writes the event. */
export interface Provenance {
  readonly actor: Actor;
  readonly via: Via;
  readonly model?: string;
}

/** The default: someone typed it into the form. */
export const BY_OWNER: Provenance = { actor: "owner", via: "manual" };

let counter = 0;

/**
 * Ids are time plus a counter, not a random string.
 *
 * Two rows added from one screenshot happen in the same millisecond, and an
 * id collision in an append-only collection is a lost event rather than an
 * error anyone would see.
 */
function eventId(at: string): string {
  counter += 1;
  return `${at.replace(/[^0-9]/g, "")}-${counter.toString(36)}`;
}

const money = (centavos: Centavos): string =>
  `PHP ${(centavos / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** The debt lines, for naming a debt movement by its line: only what the name needs. */
export type DebtNames = readonly Pick<Debt, "id" | "name" | "kind" | "form">[];

/**
 * What an entry is, in a word or two, for a line in the trail.
 *
 * A debt movement is its line and what happened ("Maya Credit, borrowed"),
 * and a transfer is where the money went ("Gcash to Maya"). They were "Debt"
 * for a borrowing and its repayment alike, and "Transaction Fee" for a
 * ₱200.00 move, which is the kind the row kept from the workbook (heavy
 * test on the owner's data, 9 November 2026).
 */
function nameOf(t: Transaction, debts?: DebtNames): string {
  if (t.type === "Debt") {
    const line = debts?.find((d) => d.id === t.debtId);
    const name = line?.name.trim() || t.item.trim() || t.description.trim();
    const what = t.debtEffect ? effectInline(t.debtEffect, line) : "debt";
    return name ? `${name}, ${what}` : what;
  }
  if (t.type === "Transfer") return `${t.fromWallet.trim() || "money"} to ${t.toWallet.trim() || "someone else"}`;
  return t.item.trim() || t.description.trim() || t.type;
}

/** The money in a line: a transfer's amount and its fee apart, since the fee is not part of what moved. */
const moneyOf = (t: Transaction): string => (t.type === "Transfer" && t.fee > 0 ? `${money(t.amount)} and a ${money(t.fee)} fee` : money(t.total));

const numbered = (t: Transaction): string => `#${String(t.recordNumber).padStart(4, "0")}`;

/**
 * A row's fields as one short line.
 *
 * Kept to the fields that change meaning. A rule caps `before` and `after` at
 * 600 characters, and a truncated audit line is worse than a brief one.
 */
export function describeRow(t: Transaction): string {
  const parts = [
    // An entry over several days records both ends.
    t.coversTo && t.coversTo > t.date ? `${t.date} to ${t.coversTo}` : t.date,
    t.type,
    t.fromWallet || "-",
    t.toWallet || "-",
    t.item || "-",
    money(t.amount),
  ];
  if (t.fee > 0) parts.push(`fee ${money(t.fee)}`);
  if (t.status) parts.push(t.status);
  return parts.join(" | ").slice(0, 600);
}

/**
 * A row as an edit is recorded: the line above, and the words that changed.
 *
 * "Changed #4180: description." said a name was changed and not from what to
 * what, while an item changed in the same edit showed both (owner, 28
 * December 2026). Only the fields the line does not hold, and only when they
 * changed, so a line stays short and an old one still reads the same.
 */
export function describeEdit(t: Transaction, changed: readonly string[]): string {
  const words = (label: string, said: string): string => ` | ${label}: ${said.replace(/\s+/g, " ").replace(/\s\|\s/g, " / ").trim().slice(0, 160)}`;
  return `${describeRow(t).slice(0, 240)}${changed.includes("category") ? words("category", t.category) : ""}${changed.includes("description") ? words("description", t.description) : ""}${changed.includes("notes") ? words("notes", t.notes) : ""}`.slice(0, 600);
}

/** Which fields differ, for the summary line of an edit. */
/** The owner's words for a field, in the trail: "days covered", never "coversTo" (12 October 2026 audit). */
const FIELD_WORDS: Readonly<Record<string, string>> = {
  coversTo: "days covered",
  fromWallet: "wallet",
  toWallet: "destination",
  debtId: "debt",
  debtEffect: "debt movement",
  recordNumber: "record number",
};

export function changedFields(before: Transaction, after: Transaction): string[] {
  const keys = [
    "date",
    "coversTo",
    "type",
    "fromWallet",
    "toWallet",
    "category",
    "item",
    "description",
    "amount",
    "fee",
    // The saved total alone: "open it in Edit and save" put #3818's right and was skipped as unchanged (20 October 2026).
    "total",
    "notes",
    "status",
  ] as const;
  return keys.filter((k) => before[k] !== after[k]);
}

function build(
  action: Action,
  by: Provenance,
  summary: string,
  extra: Partial<ActivityEvent> = {},
): ActivityEvent {
  const at = new Date().toISOString();
  return {
    id: eventId(at),
    at,
    actor: by.actor,
    via: by.via,
    action,
    /**
     * Capped here rather than at each call site.
     *
     * `validActivity()` caps `summary` at 300 characters, and a document the
     * rule refuses is not an error the owner would ever see: the ledger write
     * succeeds, the audit write fails, and the trail quietly has a hole in it.
     * The one place every event is built is the one place to be sure.
     */
    summary: summary.slice(0, 300),
    ...(by.model ? { model: by.model } : {}),
    ...extra,
  };
}

export function created(row: Transaction, by: Provenance = BY_OWNER, debts?: DebtNames): ActivityEvent {
  return build(
    "transaction.create",
    by,
    `Added ${numbered(row)}, ${nameOf(row, debts)}, ${moneyOf(row)}${by.actor === "ai" ? ", read by the assistant" : ""}.`,
    { targetId: row.id, recordNumber: row.recordNumber, amount: row.total, after: describeRow(row) },
  );
}

export function updated(
  before: Transaction,
  after: Transaction,
  by: Provenance = BY_OWNER,
): ActivityEvent {
  // The total is named only when it changed alone: beside the amount or fee it says nothing new.
  const all = changedFields(before, after);
  const changed = all.includes("amount") || all.includes("fee") ? all.filter((f) => f !== "total") : all;
  /*
   * Kept as it is from Needs review, or put back on it by Undo: said as what
   * it was, not "Changed #3831: notes" (26 October 2026: every part of the
   * system says the same thing about one action).
   */
  const onlyNotes = changed.length === 1 && changed[0] === "notes";
  const kept = onlyNotes && after.notes.includes(KEPT_NOTE) && !before.notes.includes(KEPT_NOTE);
  const unkept = onlyNotes && before.notes.includes(KEPT_NOTE) && !after.notes.includes(KEPT_NOTE);
  return build(
    "transaction.update",
    by,
    kept
      ? `Checked ${numbered(after)} in Needs review and kept it as it is: nothing moved.`
      : unkept
        ? `Put ${numbered(after)} back in Needs review: the kept note was taken off, nothing moved.`
        : changed.length > 0
      ? `Changed ${numbered(after)}: ${changed.map((f) => FIELD_WORDS[f] ?? f).join(", ")}.`
      : `Saved ${numbered(after)} with no change.`,
    {
      targetId: after.id,
      recordNumber: after.recordNumber,
      amount: after.total,
      before: describeEdit(before, changed),
      after: describeEdit(after, changed),
    },
  );
}

export function binned(row: Transaction, by: Provenance = BY_OWNER, debts?: DebtNames): ActivityEvent {
  return build("transaction.bin", by, `Moved ${numbered(row)}, ${nameOf(row, debts)}, to the bin.`, {
    targetId: row.id,
    recordNumber: row.recordNumber,
    amount: row.total,
    before: describeRow(row),
  });
}

export function restored(row: Transaction, by: Provenance = BY_OWNER, debts?: DebtNames): ActivityEvent {
  return build("transaction.restore", by, `Restored ${numbered(row)}, ${nameOf(row, debts)}.`, {
    targetId: row.id,
    recordNumber: row.recordNumber,
    amount: row.total,
    after: describeRow(row),
  });
}

/** A row deleted for good from the bin. */
export function purged(row: Transaction, by: Provenance = BY_OWNER, debts?: DebtNames): ActivityEvent {
  return build("transaction.purge", by, `Deleted ${numbered(row)}, ${nameOf(row, debts)}, for good from the bin.`, {
    targetId: row.id,
    recordNumber: row.recordNumber,
    amount: row.total,
    before: describeRow(row),
  });
}

/**
 * A copy of the system taken or sent: a backup file, a CSV export, an
 * upload to the cloud. Nothing in the app changes, but the owner asked that
 * every part be on the trail (3 November 2026), and a copy of their money
 * leaving the app is the kind of thing a trail is for.
 */
export function dataTaken(action: "data.backup" | "data.export" | "data.upload", summary: string, by: Provenance = BY_OWNER): ActivityEvent {
  return build(action, by, summary);
}

/** A backup file put back: merged into what is here, or in place of it. */
export function backupRestored(what: string, by: Provenance = BY_OWNER): ActivityEvent {
  return build("backup.restore", by, what.slice(0, 300));
}

export function settingsChanged(what: string, by: Provenance = BY_OWNER): ActivityEvent {
  return build("settings.update", by, what);
}

/**
 * A budget or a limit set, changed, corrected once its month closed, or undone.
 * The summary names the month and says what moved (`revisionSummary`).
 */
/** A plan in the Planner changed. The amount, when there is one, is the plan's or the payment's. */
export function planChanged(
  action: "plan.create" | "plan.update" | "plan.move" | "plan.paid" | "plan.skip" | "plan.remove" | "plan.restore",
  summary: string,
  by: Provenance = BY_OWNER,
  extra: { readonly amount?: Centavos; readonly targetId?: string; readonly before?: string; readonly after?: string } = {},
): ActivityEvent {
  return build(action, by, summary, extra);
}

/** An allocation changed. The amount is the line's, or the copied month's total. */
export function allocationChanged(
  action: "allocation.create" | "allocation.update" | "allocation.remove" | "allocation.restore" | "allocation.copy",
  summary: string,
  by: Provenance = BY_OWNER,
  extra: { readonly amount?: Centavos; readonly targetId?: string; readonly before?: string; readonly after?: string } = {},
): ActivityEvent {
  return build(action, by, summary, extra);
}

export function budgetChanged(summary: string, by: Provenance = BY_OWNER): ActivityEvent {
  return build("budget.update", by, summary);
}

export function proposalDiscarded(what: string, model?: string): ActivityEvent {
  return build(
    "ai.proposal.discarded",
    { actor: "ai", via: "ai_chat", ...(model ? { model } : {}) },
    `Discarded a suggested entry: ${what}.`,
  );
}

/** Newest first, which is the only order this is ever read in. */
export const byNewest = (a: ActivityEvent, b: ActivityEvent): number =>
  a.at < b.at ? 1 : a.at > b.at ? -1 : b.id.localeCompare(a.id);

/**
 * The database's own limits on an event (firestore.rules, `validActivity`),
 * kept before writing. A save in Settings that changed many things wrote
 * every change into `after`, and past 600 characters the database refused
 * the whole event: that save left no trace in Activity (3 November 2026).
 */
export function withinLimits<T extends Partial<Omit<ActivityEvent, "id">>>(event: T): T {
  const cut = (s: string | undefined, n: number): string | undefined => (s === undefined || s.length <= n ? s : `${s.slice(0, n - 3)}...`);
  return {
    ...event,
    ...(event.summary !== undefined ? { summary: cut(event.summary, 300) } : {}),
    ...(event.before !== undefined ? { before: cut(event.before, 600) } : {}),
    ...(event.after !== undefined ? { after: cut(event.after, 600) } : {}),
    ...(event.model !== undefined ? { model: cut(event.model, 120) } : {}),
    ...(event.targetId !== undefined ? { targetId: event.targetId.slice(0, 80) } : {}),
  };
}
