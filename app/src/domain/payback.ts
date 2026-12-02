/**
 * Cash got through someone: money sent to them, and the same amount handed
 * straight back, said in one message.
 *
 * "I sent (an amount) (a fee) fee to my friend gcash but I used my maya. Then
 * he gave me (the amount)" (owner, 2 December 2026) was read as the amount
 * and fee given away and the amount back as income: both totals wrong. It
 * was then read as On behalf, money fronted for the friend and paid back,
 * and the owner said what it was: "like I withdraw but instead of withdraw
 * from machine I give (the amount) to my friend and he have cash (the
 * amount) because my cash is 0 then he gave me (the amount)". A
 * withdrawal, with a friend for the machine.
 *
 * So it is one Transfer, from the account the money left to the one it came
 * back into, and only the fee is spending. Handed back with no account
 * named, it came as cash. Withdrawn when it came back as cash, as a machine
 * withdrawal is.
 *
 * Only for the same amount back, and only when the message says it came
 * back (gave me, paid me, returned, sent back, binayaran, ibinalik), or the
 * reading already holds both halves (the model's On behalf pair). Money
 * fronted for someone who pays later stays On behalf.
 */

import { emptyDraft, type Draft } from "./entry";
import { formatMoney } from "./money";
import type { Proposal } from "./proposal";

const CAME_BACK = /\b(?:gave|give|gives|paid|pay|pays|returned|return|sent|send|handed)\s+(?:it\s+|the\s+money\s+)?(?:me|back)\b|\b(?:binayaran|ibinalik|binalik|bayad\s+(?:niya|nya))\b/i;

const isSent = (d: Draft): boolean =>
  (d.amount ?? 0) > 0 &&
  d.fromWallet.trim() !== "" &&
  ((d.flow === "Transfer" && !d.toWallet.trim()) || (d.flow === "Debt" && d.behalf === "owed" && d.debtEffect === "lend"));

const isBack = (d: Draft, amount: number): boolean =>
  d.amount === amount && (d.flow === "Revenue" || (d.flow === "Debt" && d.behalf === "owed" && d.debtEffect === "collect"));

export interface CashedOut {
  /** The cards, with the two halves made one Transfer where the money was sent. */
  readonly proposals: Proposal[];
  /** Where the money was sent in the cards given, or -1 when nothing was joined. */
  readonly sentAt: number;
  /** Where the money handed back was in the cards given, now left out; -1 when nothing was joined. */
  readonly backAt: number;
}

export function cashedOut(proposals: readonly Proposal[], note: string, cashAccount: string): CashedOut {
  const none: CashedOut = { proposals: [...proposals], sentAt: -1, backAt: -1 };
  const sentAt = proposals.findIndex((p) => isSent(p.draft));
  const sent = proposals[sentAt];
  if (!sent) return none;
  const amount = sent.draft.amount ?? 0;
  const backAt = proposals.findIndex((p, i) => i !== sentAt && isBack(p.draft, amount));
  const back = proposals[backAt];
  if (!back) return none;
  // Both halves read as On behalf already say it came back; a transfer and an income need the words.
  const bothBehalf = sent.draft.flow === "Debt" && back.draft.flow === "Debt";
  if (!bothBehalf && !CAME_BACK.test(note)) return none;

  const to = back.draft.toWallet.trim() === "" ? cashAccount : back.draft.toWallet;
  if (!to || to === sent.draft.fromWallet) return none;
  // Into Cash with no cash said ("cash out" is not saying where it went): a guess, and the card says so.
  const handed = to === cashAccount && !/\bcash\b(?![- ]?out)/i.test(note);
  const fee = sent.draft.fee;
  const someone = /\b(?:friend|friends|kaibigan|tropa|barkada|classmate)\b/i.test(note) ? "a friend" : "someone";
  const transfer: Draft = {
    ...emptyDraft(sent.draft.date),
    flow: "Transfer",
    category: "Transfer",
    fromWallet: sent.draft.fromWallet,
    toWallet: to,
    amount,
    fee,
    description: `withdrawal through ${someone}`,
    status: to === cashAccount ? "Withdrawn" : "Transferred",
  };
  const joined: Proposal = {
    ...sent,
    draft: transfer,
    adjustments: [
      `Sent to ${someone} who handed the same ${formatMoney(amount)} straight back: a withdrawal through them, like one from a machine, so it is one entry, not money given away and income.${fee > 0 ? ` Only the ${formatMoney(fee)} fee is spending.` : ""}`,
      ...(handed ? [`Into ${to}: it was handed to you. Change it if it went to an account.`] : []),
    ],
  };
  const out = proposals.map((p, i) => (i === sentAt ? joined : p)).filter((_, i) => i !== backAt);
  return { proposals: out, sentAt, backAt };
}

/** The one transfer the two halves became, where `cashedOut` joined them. */
export function joinedCard(r: CashedOut): Proposal | undefined {
  if (r.backAt < 0 || r.sentAt < 0) return undefined;
  return r.proposals[r.backAt < r.sentAt ? r.sentAt - 1 : r.sentAt];
}
