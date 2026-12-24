/**
 * The conversation, kept.
 *
 * ── What is stored, and what is not ───────────────────────────────────────
 *
 * What was said: your messages and the answers. Not the proposal cards. A
 * card is a decision in progress, and once it is decided the entry itself is
 * in the ledger and the fact that the assistant read it is in the activity
 * trail, both of which outlive any conversation. Storing a half-finished form
 * would mean a card that reappears tomorrow offering to add a row you already
 * added.
 *
 * ── Append only, like the activity trail ──────────────────────────────────
 *
 * `firestore.rules` denies update and delete. A conversation that can be
 * quietly rewritten is not a record of anything, and this one carries the
 * questions asked about real money.
 *
 * ── Redacted on the way in ────────────────────────────────────────────────
 *
 * A message is whatever you typed, and what you type sometimes turns out to
 * be an API key you meant to paste somewhere else. `aiRedact` runs before the
 * write, so it never lands at rest. The rules also refuse secret-shaped
 * field names, but a rule can only check keys, not values.
 */

import { redact } from "./aiRedact";
import { MAX_NOTE } from "./photoNote";

export interface ChatMessage {
  readonly id: string;
  /** ISO 8601, UTC. The sort key and the only clock this has. */
  readonly at: string;
  readonly role: "you" | "assistant";
  readonly text: string;
  /** Assistant only: which model, or that this device wrote it. */
  readonly from?: string;
  /**
   * What a photo said, kept in place of the photo.
   *
   * ── Why the picture goes and the words stay ───────────────────────────
   *
   * Photos are never stored: a picture is a megabyte, a document is capped
   * at one, and an image is the least useful byte in a financial database.
   * So on a refresh the picture was simply gone, and the message above it
   * read as a person saying nothing about nothing.
   *
   * A line each instead, in the owner's own words:
   *
   *   IMG_123.png, a receipt: Food, PHP 300.00
   *
   * That is the part worth keeping. It says which file produced which rows,
   * which is the only question anybody asks of a receipt afterwards, and it
   * is a few dozen bytes rather than a megabyte.
   */
  readonly files?: readonly string[];
  /**
   * A chart, as the figures it drew.
   *
   * ── Why a chart is kept and a card is not ─────────────────────────────
   *
   * A card is a decision in progress: storing one means it reappears
   * tomorrow offering to add a row that was already added. A chart is not a
   * decision, it is an answer. Asking to see the year by item and finding
   * the picture gone on the next visit is losing half the conversation,
   * and the half that was hardest to ask for.
   *
   * The figures are stored, not an image. A chart here is at most eight
   * rows of label and centavos, which is smaller than the sentence next to
   * it, and it redraws from the same renderer rather than being a picture
   * of one. Photos remain the one thing never kept: those are described in
   * the AI log and the bytes are thrown away.
   */
  readonly chart?: string;
  /**
   * A proposal card, as the entry it is offering.
   *
   * ── Why this is a change of mind ──────────────────────────────────────
   *
   * Cards were deliberately not stored, and the reasoning was sound at the
   * time: a card is a decision in progress, and one that came back tomorrow
   * would be offering to add a row that had already been added.
   *
   * Two things changed. The owner reads eight cards off a statement, gets
   * interrupted, and a refresh threw all eight away: that is not a stale
   * decision, it is lost work, and they asked for it to stop. And the thing
   * the old reasoning was afraid of now has its own guard: `duplicatesOf`
   * puts a warning on any card whose row is already in the ledger, naming
   * the record and the fields that agree. A card that comes back and would
   * duplicate something says so on its face.
   *
   * So a card is stored, and so is every change to it. The state is replayed
   * rather than updated, because this collection takes creates and refuses
   * updates: a settle writes a second message carrying the same card id and
   * the new state, and the last one wins on load. That keeps the record
   * append only, which is what makes it a record.
   */
  readonly card?: string;
}

/**
 * A card, as it goes into the record and as it comes back.
 *
 * Deliberately loose about the draft: it is stored and replayed, never
 * interpreted here, and pinning its shape in two places is how the two
 * drift apart.
 */
export interface StoredCard {
  readonly id: string;
  /**
   * An ordinary entry, the two-choice debt card, or one of the four cards
   * that act on what is already saved.
   *
   * ── Why the last four are kept now ─────────────────────────────────────
   *
   * A list of rows to bin, a change to saved entries, a budget change and a
   * file to save were never written, on the reasoning that what they did is
   * written as a message once it is done. So an open one was simply gone
   * after a refresh, and the line above it ("Here is the change. Apply it on
   * the card.") pointed at nothing. The owner, 26 September 2026: "some part
   * is disappearing, it should stay". They come back now, in the state they
   * ended in, like every other card.
   */
  readonly kind: "proposal" | "debt" | "found" | "change" | "budget" | "export" | "settle";
  readonly state: "open" | "added" | "used" | "discarded" | "settled" | "applied" | "taught";
  /** A card read off a picture: its kind of paper, and whether it was sent to train rather than to add. Never the picture. */
  readonly paper?: { readonly kind: string; readonly teach: boolean };
  readonly draft: Record<string, unknown>;
  readonly sourceRef?: string;
  readonly confidence?: string;
  readonly adjustments?: readonly string[];
  readonly said?: string;
  /**
   * Read from typed words rather than off a picture. Kept, because a card
   * that comes back from the record without it is checked as a picture's,
   * against two days either side: a typed ₱25.00 of water on 30 September
   * 2026 was called a copy of the day before's.
   */
  readonly typed?: boolean;
  /** The number the row was actually given, once it has one. */
  readonly recordNumber?: number;
  /**
   * What the four cards that act on saved rows need to come back.
   *
   * Row ids and the fields that change, never whole rows: the rows are in
   * the ledger already, and a copy of them here would be a second ledger
   * that goes stale the moment either is edited.
   */
  readonly data?: Record<string, unknown>;
}

/** A message is a sentence, not a document. */
export const MAX_TEXT = 4000;

/**
 * How long the line under a message may be, as stored.
 *
 * It said where the words came from, a model name or "this device", so 80
 * characters was plenty. It also carries why nothing answered, and on 20
 * September 2026 that read "Every model in the chain failed. Tried:
 * openai/gpt-oss-120b too large, then reje", cut mid-word, so this was
 * raised to 240.
 *
 * ── Why it is 80 again ────────────────────────────────────────────────────
 *
 * `firestore.rules` takes 80 (`validChatMessage`), and was never raised with
 * it. So every message whose line ran past 80 was refused at the database:
 * on screen for the session, and gone after a refresh, which is exactly the
 * failure message the owner most needed to see again. The whole reason stays
 * on screen for the session and in the AI log, which takes 120 for a model
 * name and 2,000 for text; the stored copy is shortened on a word.
 */
export const MAX_FROM = 80;

/** Cut on a word, never through one, and say that it was cut. */
function shorten(text: string, max: number): string {
  const clean = text.trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const at = cut.lastIndexOf(" ");
  return `${(at > max * 0.6 ? cut.slice(0, at) : cut).replace(/[,;:]$/, "")}…`;
}

let counter = 0;

/**
 * Time plus a counter, not a random string.
 *
 * A question and its answer can land in the same millisecond, and an id
 * collision in an append-only collection is a lost message rather than an
 * error anyone would see.
 */
function messageId(at: string): string {
  counter += 1;
  return `${at.replace(/[^0-9]/g, "")}-${counter.toString(36)}`;
}

export function said(
  role: ChatMessage["role"],
  text: string,
  from?: string,
  /**
   * What any attached photos turned out to be, one line each.
   *
   * Capped and redacted like everything else. Five, matching what one
   * message may carry, and never the bytes.
   */
  files?: readonly string[],
  /**
   * The app's working behind a model's answer ("See the figures behind this
   * answer"). It went with the session, so a refresh lost it (owner, 10 and
   * 11 November 2026: "is dissapearing when refresh ... save it all"). Kept
   * in the `chart` field as `{"working": ...}`: the figures behind an
   * answer, never an image, inside the bound the rules already set, so it
   * needs no change to them. Cut at a line, and said so, when too long.
   */
  working?: string,
  /** The buttons under it, so "press it here" still has something to press after a refresh. */
  next?: NextSteps,
): ChatMessage {
  const at = new Date().toISOString();
  const kept = workingRecord(working ? redact(working) : "", nextRecord(next));
  const described = (files ?? [])
    /**
     * Trimmed before the filter: `Boolean` keeps a line of spaces, which
     * then renders as an empty row in the container.
     *
     * `MAX_NOTE` rather than a figure typed here, because it is the length
     * `photoNote.ts` trims to, and two caps that disagree means the trimming
     * happens twice and the second one cuts mid-word.
     */
    .map((line) => redact(line).trim().slice(0, MAX_NOTE))
    .filter((line) => line.length > 0)
    .slice(0, 5);

  return {
    id: messageId(at),
    at,
    role,
    text: redact(text).slice(0, MAX_TEXT),
    ...(from ? { from: shorten(from, MAX_FROM) } : {}),
    ...(described.length > 0 ? { files: described } : {}),
    ...(kept ? { chart: kept } : {}),
  };
}

const CUT_NOTE = "(The rest was too long to keep.)";

/**
 * What stands under an answer: the screen it opens, and the buttons that say
 * something next. They went with the session, so after a refresh "Which one?
 * Press it here" had nothing to press (the owner's notes on what a refresh
 * loses, gone through again on 24 December 2026).
 */
export interface NextSteps {
  readonly go?: unknown;
  readonly says?: readonly (string | { readonly label: string; readonly words: string })[] | undefined;
}

/** Past this the buttons are left out: they never crowd out the figures. */
const MAX_NEXT = 1200;

function nextRecord(next: NextSteps | undefined): unknown {
  if (!next || (!next.go && !next.says?.length)) return null;
  const text = redact(JSON.stringify({ ...(next.go ? { go: next.go } : {}), ...(next.says?.length ? { says: next.says } : {}) }));
  if (text.length > MAX_NEXT) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/**
 * The working and the buttons as the `chart` field holds them, inside its
 * bound, or null when there is neither. `working` is always written, empty
 * or not: it is how a page still on the version before this one knows the
 * field holds no chart.
 */
function workingRecord(working: string, next: unknown): string | null {
  const text = working.trim();
  if (!text && next === null) return null;
  const record = (words: string): string => JSON.stringify({ working: words, ...(next === null ? {} : { next }) });
  const whole = record(text);
  if (whole.length <= MAX_TEXT) return whole;
  const lines = text.split("\n");
  while (lines.length > 1 && record(`${lines.join("\n")}\n${CUT_NOTE}`).length > MAX_TEXT) lines.pop();
  const cut = record(`${lines.join("\n")}\n${CUT_NOTE}`);
  return cut.length <= MAX_TEXT ? cut : null;
}

/** The buttons kept with an answer, or null. Anything not in their shape is left out. */
export function nextIn(message: ChatMessage): NextSteps | null {
  if (!message.chart || message.role !== "assistant") return null;
  try {
    const next = (JSON.parse(message.chart) as { next?: { go?: unknown; says?: unknown } | null } | null)?.next;
    if (!next || typeof next !== "object") return null;
    const go = next.go && typeof (next.go as { screen?: unknown }).screen === "string" && typeof (next.go as { label?: unknown }).label === "string" ? next.go : null;
    const says = (Array.isArray(next.says) ? next.says : []).filter(
      (b: unknown): b is string | { label: string; words: string } =>
        typeof b === "string" || (typeof b === "object" && b !== null && typeof (b as { label?: unknown }).label === "string" && typeof (b as { words?: unknown }).words === "string"),
    );
    return go || says.length > 0 ? { ...(go ? { go } : {}), ...(says.length > 0 ? { says } : {}) } : null;
  } catch {
    return null;
  }
}

/** The working kept with an answer, or null. */
export function workingIn(message: ChatMessage): string | null {
  if (!message.chart) return null;
  try {
    const value = JSON.parse(message.chart) as unknown;
    return value && typeof value === "object" && !Array.isArray(value) && typeof (value as { working?: unknown }).working === "string" ? (value as { working: string }).working : null;
  } catch {
    return null;
  }
}

/**
 * A chart, as a message.
 *
 * The `text` is what the chart says in words, so a reader that knows nothing
 * about charts still sees an answer rather than a blank line, and so the
 * model gets something meaningful when this turn goes back as history.
 *
 * Refuses anything too big to store rather than truncating it: half a chart
 * is a picture that lies, and the sentence still carries the answer.
 */
export function drew(chart: unknown, title: string, summary: string): ChatMessage {
  const at = new Date().toISOString();
  const encoded = JSON.stringify(chart);
  return {
    id: messageId(at),
    at,
    role: "assistant",
    text: redact(`${title}${summary ? `. ${summary}` : ""}`).slice(0, MAX_TEXT),
    from: "this device",
    ...(encoded.length <= MAX_TEXT ? { chart: encoded } : {}),
  };
}

/** The figures back out, or null when the message is not a chart. */
export function drawn(message: ChatMessage): unknown | null {
  if (!message.chart || workingIn(message) !== null) return null;
  try {
    return JSON.parse(message.chart) as unknown;
  } catch {
    return null;
  }
}

/** Oldest first, which is the only order a conversation reads in. */
export const byOldest = (a: ChatMessage, b: ChatMessage): number =>
  a.at < b.at ? -1 : a.at > b.at ? 1 : a.id.localeCompare(b.id);

/**
 * A card, as a message.
 *
 * The `text` says what the card holds in words, so history sent back to the
 * model is meaningful and a reader that ignores the encoded half still sees
 * an entry rather than a blank line.
 *
 * Refused rather than truncated when it will not fit, on the same reasoning
 * as a chart: half a draft is a form that lies about what it read.
 */
export function proposed(card: StoredCard, summary: string): ChatMessage {
  const at = new Date().toISOString();
  const encoded = JSON.stringify(card);
  return {
    id: messageId(at),
    at,
    role: "assistant",
    text: redact(summary).slice(0, MAX_TEXT),
    from: "this device",
    ...(encoded.length <= MAX_TEXT ? { card: encoded } : {}),
  };
}

/** The card back out, or null when the message is not one. */
export function carded(message: ChatMessage): StoredCard | null {
  if (!message.card) return null;
  try {
    const value = JSON.parse(message.card) as StoredCard;
    return value && typeof value.id === "string" && (value.draft || value.data) ? value : null;
  } catch {
    return null;
  }
}

/**
 * Every card in a conversation, in the state it ended in.
 *
 * Replayed rather than looked up: a settle writes a second message with the
 * same id, so the last one carrying an id is the truth about that card. That
 * is what lets the collection stay append only and still hold a card that
 * changed after it was written.
 */
export function cardsIn(messages: readonly ChatMessage[]): ReadonlyMap<string, StoredCard> {
  const byId = new Map<string, StoredCard>();
  for (const message of [...messages].sort(byOldest)) {
    const card = carded(message);
    if (card) byId.set(card.id, card);
  }
  return byId;
}
