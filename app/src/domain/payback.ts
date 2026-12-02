/**
 * Money sent for someone who gave it straight back, said in one message.
 *
 * "I sent (an amount) (a fee) fee to my friend gcash but I used my maya. Then
 * he gave me (the amount)" (owner, 2 December 2026) was read as the amount
 * and fee given away and the amount back as income: both totals wrong,
 * though the wallets came out near enough. It is money sent on someone's
 * behalf and paid back (spec 5.6.1, On behalf): neither spending nor
 * income, and only the fee, which the owner paid and did not get back,
 * counts as spending.
 *
 * Only when the message says it came back (gave me, paid me, returned, sent
 * back, binayaran, ibinalik), and only for the same amount that was sent.
 * Both cards still ask who it was with, as every On behalf card does.
 */

import { emptyDraft, withDebtEffect, type Draft } from "./entry";
import type { Proposal } from "./proposal";

const CAME_BACK = /\b(?:gave|give|gives|paid|pay|pays|returned|return|sent|send)\s+(?:it\s+|the\s+money\s+)?(?:me|back)\b|\b(?:binayaran|ibinalik|binalik|bayad\s+(?:niya|nya))\b/i;

export function pairPayback(proposals: readonly Proposal[], note: string): Proposal[] {
  if (!CAME_BACK.test(note)) return [...proposals];
  const out = [...proposals];
  const sentAt = out.findIndex((p) => p.draft.flow === "Transfer" && !p.draft.toWallet.trim() && p.draft.fromWallet.trim() !== "" && (p.draft.amount ?? 0) > 0);
  const sent = out[sentAt];
  if (!sent) return out;
  const backAt = out.findIndex((p, i) => i !== sentAt && p.draft.flow === "Revenue" && p.draft.amount === sent.draft.amount);
  const back = out[backAt];
  if (!back) return out;
  const fronted: Draft = withDebtEffect(
    { ...emptyDraft(sent.draft.date), flow: "Debt", amount: sent.draft.amount, fee: sent.draft.fee, fromWallet: sent.draft.fromWallet, description: sent.draft.description, behalf: "owed" },
    "lend",
  );
  const repaid: Draft = withDebtEffect(
    { ...emptyDraft(back.draft.date), flow: "Debt", amount: back.draft.amount, toWallet: back.draft.toWallet, description: back.draft.description, behalf: "owed" },
    "collect",
  );
  out[sentAt] = {
    ...sent,
    draft: fronted,
    adjustments: [
      ...sent.adjustments,
      `Sent for someone who paid it back, so neither spending nor income.${sent.draft.fee > 0 ? " The fee is yours, and counts as spending." : ""}`,
    ],
  };
  out[backAt] = {
    ...back,
    draft: repaid,
    adjustments: [...back.adjustments, "Their payment back, not income."],
  };
  return out;
}
