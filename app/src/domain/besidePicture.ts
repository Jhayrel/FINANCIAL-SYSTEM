/**
 * Words typed beside a picture, against what the picture itself shows.
 *
 * 26 December 2026: two screenshots, with words that spoke loosely of one
 * row ("the 640 something is for this, not that category") and added a
 * purchase that was in neither. The figure said loosely came back as a card
 * of its own beside the row it was about, the purchase was put on the
 * screenshot's account without the owner naming one, and the credit line's
 * own balance, a fee more than was borrowed, was reported as something
 * missing. The next day's question about the balance then took the typed
 * purchase for a row of the screenshot and could not say it was the
 * difference.
 */
import type { Draft } from "./entry";
import { cardOutstanding } from "./checkPicture";
import { formatMoney, type Centavos } from "./money";
import type { Proposal } from "./proposal";
import { readEntry } from "./readEntry";
import { kindInstead } from "./saidUnder";
import { fromWords } from "./typedOnce";
import type { ReferenceLists, Transaction } from "./types";
import { clauseFor } from "./verify";

/** The part of the words about a row said loosely: "the 640 something" is ₱640.51. */
const loosely = (typed: Draft, row: Draft): boolean =>
  typed.flow === row.flow && typed.amount !== null && row.amount !== null && typed.amount % 100 === 0 && row.amount % 100 !== 0 && row.amount - typed.amount > 0 && row.amount - typed.amount < 100;

/** The words around a whole figure in the message, up to the next sentence. */
function wordsAbout(note: string, pesos: number): string {
  const at = note.search(new RegExp(`(?<![\\d.,])${String(pesos)}(?![\\d]|[.,]\\d)`));
  if (at < 0) return "";
  const from = Math.max(note.lastIndexOf(". ", at), note.lastIndexOf("\n", at)) + 1;
  const ends = [note.indexOf(". ", at), note.indexOf("\n", at)].filter((i) => i >= 0);
  return note.slice(from, ends.length > 0 ? Math.min(...ends) : undefined).trim();
}

const namesAny = (words: string, names: readonly string[]): boolean => {
  const said = ` ${words.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
  return names.some((n) => said.includes(` ${n.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `));
};

export function besidePicture(
  proposals: readonly Proposal[],
  note: string,
  transactions: readonly Transaction[],
  reference: ReferenceLists,
  asOf: string,
): Proposal[] {
  if (!note.trim()) return [...proposals];
  const shown = proposals.filter((p) => !fromWords(p));
  if (shown.length === 0) return [...proposals];
  const about = new Map<Proposal, string>();
  const kept = proposals.filter((p) => {
    if (!fromWords(p)) return true;
    const row = shown.find((r) => loosely(p.draft, r.draft));
    if (!row) return true;
    about.set(row, wordsAbout(note, (p.draft.amount ?? 0) / 100));
    return false;
  });
  // A figure said loosely that made no card of its own is still about its row.
  for (const row of shown) {
    if (about.has(row) || row.draft.amount === null || row.draft.amount % 100 === 0) continue;
    const words = wordsAbout(note, Math.floor(row.draft.amount / 100));
    if (words) about.set(row, words);
  }
  const accounts = [...reference.wallets, ...reference.savings, ...(reference.credits ?? [])];
  return kept.map((p) => {
    const words = about.get(p);
    if (words !== undefined) {
      const instead = kindInstead(words, reference);
      if (!instead) return p;
      const item = instead.name || (p.draft.item === instead.refused ? "" : p.draft.item);
      return item === p.draft.item ? p : { ...p, draft: { ...p.draft, item }, adjustments: [...p.adjustments, item ? `Filed as ${item}, as you said.` : `Not filed under ${instead.refused}, as you said.`] };
    }
    // A typed entry whose words name no account: the picture's account is not theirs to take.
    if (!fromWords(p) || (p.draft.flow !== "Spending" && p.draft.flow !== "Revenue")) return p;
    const clause = clauseFor(note, p.draft.amount, reference);
    if (!clause || namesAny(clause, accounts)) return p;
    const side = p.draft.flow === "Spending" ? "fromWallet" : "toWallet";
    const usual = readEntry(clause, transactions, reference, asOf);
    const account = usual.draft.flow === p.draft.flow ? usual.draft[side] : "";
    if (account === p.draft[side]) return p;
    const why = usual.because.find((b) => account !== "" && b.includes(account)) ?? "";
    return {
      ...p,
      draft: { ...p.draft, [side]: account },
      adjustments: [...p.adjustments, account ? why || `You did not say which account, so check it: ${account} is the usual one.` : "You did not say which account, so pick it."],
    };
  });
}

/**
 * What a credit line's own screen says is owed, less what was borrowed: the
 * lender's fee, on the card for the borrowing. Only when the borrowing is on
 * the same pictures, and only up to a fifth of it: more than that is a
 * movement the pictures do not show.
 */
export function feeFromOwed(
  proposals: readonly Proposal[],
  owed: readonly { readonly account: string; readonly amount: Centavos }[],
  transactions: readonly Transaction[],
): Proposal[] {
  return proposals.map((p) => {
    const d = p.draft;
    if (d.flow !== "Debt" || d.debtEffect !== "draw" || !d.debtId || (d.charges ?? 0) > 0 || !d.amount) return p;
    const screen = owed.filter((b) => b.account === d.item);
    if (screen.length !== 1) return p;
    const gap = screen[0]!.amount - cardOutstanding(proposals.map((q) => q.draft), d.debtId, transactions);
    if (gap <= 0 || gap > Math.floor(d.amount / 5)) return p;
    return {
      ...p,
      draft: { ...d, charges: gap },
      adjustments: [...p.adjustments, `Fees of ${formatMoney(gap)}: the screenshot says ${formatMoney(screen[0]!.amount)} is owed, ${formatMoney(gap)} more than what was borrowed.`],
    };
  });
}
