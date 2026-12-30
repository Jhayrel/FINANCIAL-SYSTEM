/**
 * The papers the owner has taught, and what each one taught.
 *
 * ── Where the examples come from ──────────────────────────────────────────
 *
 *   - "train", "don't add", "for training" with pictures: each picture's
 *     card has Teach in place of Add to ledger, with the kind of paper on
 *     it to change. Teach keeps the example; nothing goes into the ledger.
 *   - Every picture card the owner adds teaches too: the paper, as read,
 *     filed the way they saved it.
 *
 * ── Where they are kept ───────────────────────────────────────────────────
 *
 * In the owner's own database, in the assistant's record (`users/{uid}/ai`),
 * as an "accepted" event with the field "paper": the reading in `text` and
 * what it taught in `entry`. That record is append only and private to the
 * owner, and its rules already allow exactly this shape, so nothing has to
 * be deployed. Never in the code: the owner's papers name them, their family
 * and their accounts. Long runs of digits (account and reference numbers)
 * are masked before anything is kept.
 *
 * ── What they are used for ────────────────────────────────────────────────
 *
 *   - Training the kind of paper (`paperKind.ts`), counted three times over
 *     the starter examples, because these are the papers this ledger sees.
 *   - The nearest one taught, when a new picture reads like it: its filing
 *     (kind, item, account, who it was for) and the model is shown it.
 */

import { aiEvent, type AiEvent } from "./aiLog";
import type { Draft } from "./entry";
import type { Centavos } from "./money";
import { PAPER_KINDS, paperTokens, trainPapers, type PaperExample, type PaperKind, type PaperModel } from "./paperKind";
import { PAPER_SEED } from "./paperSeed";

export interface TaughtPaper {
  readonly at: string;
  readonly kind: PaperKind;
  /** What the phone read off it, numbers masked. */
  readonly text: string;
  /** Whether it recorded a payment: a bill taught as unpaid says no. */
  readonly paid: boolean;
  readonly amount: Centavos | null;
  readonly flow: string;
  readonly category: string;
  readonly item: string;
  readonly fromWallet: string;
  readonly toWallet: string;
  /** The debt or On behalf line it was filed against, by its id, when it was. */
  readonly person: string;
  readonly description: string;
}

/** The field that marks an example among the assistant's events. */
export const PAPER_FIELD = "paper";

const MAX_TEXT = 1800;

/** Account, reference and card numbers masked: they teach nothing and they are private. Within one line, and never from the centavos of an amount: "250.00" over a number lost its end. */
export function maskNumbers(text: string): string {
  return text.replace(/(?<![\d.,])\d[\d \t-]{6,}\d/g, (run) => (run.replace(/\D/g, "").length >= 7 ? "#######" : run));
}

const PLACE = "[private]";
/**
 * What a picture may show that has nothing to do with the money on it: a
 * one-time PIN in a message at the top of a screenshot, an e-mail address,
 * the name on the account. It was kept in the assistant's record with the
 * rest of the reading (found in the owner's backup, 30 December 2026), and
 * none of it teaches anything.
 */
export function maskPrivate(text: string): string {
  const CODE = String.raw`(?:one[\s-]*time\s*(?:pin|password|passcode|code)?|otp|m?pin|passcode|password|verification\s+code|security\s+code|auth(?:entication|orization)?\s+code|cvv|cvc)`;
  return maskNumbers(text)
    .replace(/[\w.+-]+\s?@\s?[\w-]+(?:\s?\.\s?[a-z]{2,}){1,3}/gi, PLACE)
    // The code after its name ("Your OTP is 123456"), with whatever a reader put between them, and before it ("123456 is your one-time PIN").
    .replace(new RegExp(String.raw`(\b${CODE}\b[^\d\n]{0,40}(?:\n[^\d\n]{0,40})?)\d(?:[ \t-]?\d){3,7}\b`, "gi"), `$1${PLACE}`)
    .replace(new RegExp(String.raw`(?<![\d.,])\d(?:[ \t-]?\d){3,7}\b(?=[ \t]+(?:is|as)\s+(?:your|the)\s+(?:[\w-]+\s+){0,3}?${CODE}\b)`, "gi"), PLACE)
    .replace(/((?:account|card)\s*(?:holder'?s?|name)|registered\s+name|sender(?:'?s)?\s+name|name\s+of\s+(?:sender|account\s+holder))(\s*[:\-]?\s*\n?\s*)([^\n\d]{2,40})/gi, (_all, label: string, gap: string) => `${label}${gap}${PLACE}`)
    // "Hi Ana," and "Dear Ana Cruz," greet the owner of the phone.
    .replace(/\b([Hh]i|[Hh]ello|[Dd]ear|HI|HELLO|DEAR)\s+[A-Z][\w.'-]*(?:\s+[A-Z][\w.'-]*){0,3}(?=\s*[,!.])/g, `$1 ${PLACE}`);
}

const clean = (v: string): string => v.replace(/[;=|]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);

/** As an event for the assistant's record. */
export function paperEvent(paper: Omit<TaughtPaper, "at">): AiEvent {
  const entry = [
    `kind=${paper.kind}`,
    `paid=${paper.paid ? 1 : 0}`,
    `amount=${paper.amount ?? ""}`,
    `flow=${clean(paper.flow)}`,
    `category=${clean(paper.category)}`,
    `item=${clean(paper.item)}`,
    `from=${clean(paper.fromWallet)}`,
    `to=${clean(paper.toWallet)}`,
    `person=${clean(paper.person)}`,
    `about=${clean(paper.description)}`,
  ].join(";");
  return aiEvent("accepted", "add", { field: PAPER_FIELD, text: maskPrivate(paper.text).slice(0, MAX_TEXT), entry: entry.slice(0, 300) });
}

/** The examples among the assistant's events, oldest first. */
export function papersFrom(events: readonly AiEvent[]): TaughtPaper[] {
  const out: TaughtPaper[] = [];
  for (const e of events) {
    if (e.field !== PAPER_FIELD || !e.text || !e.entry) continue;
    const fields = new Map(e.entry.split(";").map((pair) => {
      const at = pair.indexOf("=");
      return [pair.slice(0, at), pair.slice(at + 1)] as const;
    }));
    const kind = fields.get("kind") as PaperKind | undefined;
    if (!kind || !PAPER_KINDS.includes(kind)) continue;
    const amount = Number(fields.get("amount"));
    out.push({
      at: e.at,
      kind,
      text: e.text,
      paid: fields.get("paid") !== "0",
      amount: fields.get("amount") && Number.isFinite(amount) ? amount : null,
      flow: fields.get("flow") ?? "",
      category: fields.get("category") ?? "",
      item: fields.get("item") ?? "",
      fromWallet: fields.get("from") ?? "",
      toWallet: fields.get("to") ?? "",
      person: fields.get("person") ?? "",
      description: fields.get("about") ?? "",
    });
  }
  return out.sort((a, b) => a.at.localeCompare(b.at));
}

/** As training for the kind of paper: the owner's own count three times. */
export function asExamples(papers: readonly TaughtPaper[]): PaperExample[] {
  return papers.map((p) => ({ text: p.text, kind: p.kind, weight: 3 }));
}

/**
 * How alike two papers read: the words they share over the words either
 * has (each word once). The same shop's receipt, or the same company's
 * bill, shares its heading, its labels and its footer, which is most of it.
 */
export function likeness(a: string, b: string): number {
  const x = new Set(paperTokens(a).filter((t) => !t.includes(" ")));
  const y = new Set(paperTokens(b).filter((t) => !t.includes(" ")));
  if (x.size === 0 || y.size === 0) return 0;
  let both = 0;
  for (const t of x) if (y.has(t)) both += 1;
  return both / (x.size + y.size - both);
}

/** The taught paper most like this one, when one is like it enough to go by. */
/**
 * Whether a figure is printed in a reading, the way a phone's reader prints
 * it: "426.00", "426,00", "2,475", "2.475", "2 ,475", "Tatal = 2 ,475".
 * Separators between digits are dropped, and a run of digits that starts
 * with the whole pesos and has at most two more (the centavos) holds it.
 */
export function printedIn(text: string, amount: number): boolean {
  const whole = String(Math.floor(Math.abs(amount) / 100));
  const runs = text.replace(/(\d)[\s,.'\u2019]+(?=\d)/g, "$1").match(/\d+/g) ?? [];
  return runs.some((run) => run.startsWith(whole) && run.length - whole.length <= 2);
}

/**
 * Whether an example can be trusted for how to file a paper like it: one
 * filed as paid at an amount its own reading does not show was filed
 * against another picture. 6 October 2026: a 7-Eleven card for ₱426.00 sent
 * beside a restaurant receipt was kept with the restaurant's reading, so
 * the next receipt from that restaurant would have been filed as ₱426.00
 * out of Maya. It still counts as an example of the kind of paper.
 */
export const filedOnItsOwn = (paper: TaughtPaper): boolean =>
  !paper.paid || paper.amount === null || printedIn(paper.text, paper.amount);

export function nearestTaught(text: string, papers: readonly TaughtPaper[], least = 0.35): { readonly paper: TaughtPaper; readonly likeness: number } | null {
  let best: { paper: TaughtPaper; likeness: number } | null = null;
  // The newest of two equally alike wins: the owner's latest word on it.
  for (const paper of papers) {
    if (!filedOnItsOwn(paper)) continue;
    const l = likeness(text, paper.text);
    if (l >= least && (!best || l >= best.likeness)) best = { paper, likeness: l };
  }
  return best;
}

/** The example taught from a card: the paper as read, filed as the owner left it. */
export function taughtFromCard(kind: PaperKind, text: string, draft: Draft, paid: boolean): Omit<TaughtPaper, "at"> {
  return {
    kind,
    text,
    paid,
    amount: draft.amount,
    flow: draft.flow,
    category: draft.category,
    item: draft.item,
    fromWallet: draft.fromWallet,
    toWallet: draft.toWallet,
    person: draft.debtId ?? "",
    description: draft.description,
  };
}

/** What the model is shown about the nearest example, beside the reading. */
export function taughtNote(near: { readonly paper: TaughtPaper; readonly likeness: number }): string {
  const p = near.paper;
  const filed = [
    p.flow ? `flow ${p.flow}` : "",
    p.category ? `category ${p.category}` : "",
    p.item ? `item ${p.item}` : "",
    p.fromWallet ? `fromWallet ${p.fromWallet}` : "",
    p.toWallet ? `toWallet ${p.toWallet}` : "",
  ].filter(Boolean);
  const how = near.likeness >= 0.6 ? "reads very like" : "reads like";
  return [
    `This paper ${how} one the owner taught (${Math.round(near.likeness * 100)}% of the words in common): ${p.kind === "receipt" ? "a receipt" : `a ${p.kind}`}, ${p.paid ? "paid" : "not paid, so it made no entry"}${p.description ? `, "${p.description}"` : ""}.`,
    p.paid && filed.length > 0 ? `They filed it as ${filed.join(", ")}. File this one the same way unless what is printed or what they said says otherwise.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/** The trained reader: the starter examples and the owner's own, and the owner's to compare against. */
export interface PaperTraining {
  readonly model: PaperModel;
  readonly taught: readonly TaughtPaper[];
}

let starter: PaperTraining | null = null;

/**
 * Trained on the starter set and what the owner taught. The starter set
 * alone is trained once; with what they taught, every time it is asked for,
 * which is a few milliseconds and once per change (the chat holds it).
 */
export function trainingFrom(taught: readonly TaughtPaper[] = []): PaperTraining {
  if (taught.length === 0) {
    starter ??= { model: trainPapers(PAPER_SEED), taught: [] };
    return starter;
  }
  return { model: trainPapers([...PAPER_SEED, ...asExamples(taught)]), taught };
}

/**
 * Pictures sent to teach rather than to add: "Training receipts. Dont add
 * this just train" (the owner, 4 October 2026), "train", "for training",
 * "don't save".
 */
export function wantsTraining(note: string): boolean {
  return /\b(?:train(?:ing)?|teach(?:ing)?|practi[cs]e|for (?:learning|training)|(?:don'?t|dont|do not|wag|huwag)\s+(?:add|save|record|i-?add|isave))\b/i.test(note);
}
