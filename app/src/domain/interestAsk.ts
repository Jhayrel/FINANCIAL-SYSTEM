/**
 * "My Maya Bank is 3,500.42 now, I earned interest": the interest is what
 * the account holds less what the ledger has for it, never the balance.
 *
 * 7 October 2026: a sentence like that made a card for the whole balance as
 * Bank interest; the owner discarded it, then "look how much balance I have
 * in the system and compare" was asked which account it was. The interest
 * was under a peso. (Figures here invented.)
 */

import { savingsIn, sharedWord } from "./investigateAsk";
import { formatMedium } from "./dates";
import { formatMoney, parseAmount, type Centavos } from "./money";
import type { Transaction } from "./types";

export interface InterestFromBalance {
  readonly account: string;
  /** What the owner says the account holds. */
  readonly told: Centavos;
  /** What the ledger has for it. */
  readonly ledger: Centavos;
  /** told less ledger: the interest when it is above nothing. */
  readonly gap: Centavos;
}

// "how much it gain" (owner, 3 November 2026) went to the model, which summed the year's interest instead.
const EARNS = /\b(?:interest|interests|tubo|earn(?:ed|ing|s)?|kita|gain(?:ed|s)?|grew|grow(?:n|th)?|increased?|nadagdag|lumaki)\b/i;
/** The words that say growth plainly, with no balance needed. */
const SAYS_GROWTH = /\b(?:interest|interests|tubo|gain(?:ed|s)?|grew|grow(?:n|th)?|increased?|nadagdag|lumaki)\b/i;
/** A balance told: "my new balance", "holds", "is now 3500.42". */
const A_BALANCE = /\b(?:balance|holds?|now|naging)\b|\bis\s+(?:now\s+)?(?:₱|php\s*)?\d/i;
/** Money said to move, which makes "earned" income rather than a balance. */
const MONEY_MOVED = /\b(?:went|goes|go)\s+(?:to|into|sa)\b|\b(?:transferr?(?:ed)?|moved?|sent|send|withdr[ae]w\w*|paid|spent|bought|received|salary|sahod|allowance|half)\b/i;

/** The account a sentence names, the longest name first, a name's words before any part in brackets counting too ("maya bank"). */
export function accountIn(text: string, accounts: readonly string[]): string {
  const said = ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
  const words = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const ranked = accounts
    .flatMap((a) => [
      { a, w: words(a) },
      { a, w: words(a.replace(/\(.*\)/, "")) },
    ])
    .filter((x) => x.w.length > 0)
    .sort((x, y) => y.w.length - x.w.length);
  return ranked.find((x) => said.includes(` ${x.w} `))?.a ?? "";
}

export function interestFromBalance(
  text: string,
  accounts: readonly string[],
  balanceOf: (account: string) => Centavos,
  /** The account the last few messages were about. */
  inContext?: string,
): InterestFromBalance | null {
  if (!EARNS.test(text)) return null;
  /*
   * Interest paid on a loan is not a gain: "borrowed 3000 into my Wallet A,
   * paid back 1000, and 180 of that was interest rather than principal" was
   * answered as Wallet A really holding ₱3,000.00 (24 December 2026 replay).
   */
  if (/\b(?:borrow(?:ed|ing)?|lent|loan(?:ed|s)?|principal|repa(?:id|y)|(?:paid|pay|gave|give|returned)\s+(?:it\s+|them\s+|him\s+|her\s+)?back|what\s+i\s+(?:still\s+)?owe|utang)\b/i.test(text)) return null;
  /*
   * "Paid my Pay Later 1000 from Wallet A, 50 is interest" is a payment: it
   * was answered as Wallet A holding more than ₱1,000.00, "so there is no
   * interest to add", and the payment was never made into a card (1 January
   * 2027). Paid to them ("the bank paid me 3 interest") is still a gain.
   */
  if (/(?:^\s*(?:then\s+|today\s+|yesterday\s+)?|\b(?:i|we|ako)\s+)(?:just\s+|already\s+|also\s+)?(?:paid|pay|payed|settled|nagbayad|binayaran)\b(?!\s+me\b)/i.test(text)) return null;
  /*
   * "Earned" alone is income, not interest, unless a balance is told and no
   * money is said to move. "I earned 12000 from framelink on the 2nd, half
   * went to maya and half to gcash" was answered as Gcash really holding
   * PHP 12,000.00 (owner's "//" note of 5 September 2026, replayed on 16
   * November). Interest, tubo, a gain or growth still say it plainly.
   */
  if (!SAYS_GROWTH.test(text) && (!A_BALANCE.test(text) || MONEY_MOVED.test(text))) return null;
  /*
   * No account named ("its 3543.08 thats my new balance see how much i
   * earned", 20 October 2026): the one the conversation was about, else the
   * one account whose ledger balance the figure sits just above.
   */
  const told0 = Math.max(0, ...[...text.matchAll(/(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/gi)].map((m) => parseAmount(m[1] ?? "") ?? 0));
  const near = told0 > 0 ? accounts.filter((a) => { const l = balanceOf(a); return l > 0 && told0 >= l && told0 - l <= Math.max(10_000, Math.floor(l / 20)); }) : [];
  /*
   * "my savings is now (a figure) see how much interest it gained" (owner, 8
   * December 2026), straight after a cash entry: it was checked against Cash,
   * thousands away, not the savings account it plainly named. "Savings" names
   * the one account called that. The account talked about wins only when the
   * figure could be its balance; one other account the figure sits just above
   * comes first.
   */
  const balanceTold = /\b(?:balance|holds?|now)\b/i.test(text);
  const ctx = balanceTold && inContext && accounts.includes(inContext) ? inContext : "";
  const named =
    accountIn(text, accounts) ||
    savingsIn(text, accounts) ||
    (ctx && (near.length === 0 || near.includes(ctx)) ? ctx : "") ||
    (near.length === 1 && balanceTold ? near[0]! : "") ||
    ctx;
  if (!named) return null;
  // The balance said: a figure with centavos, or the biggest figure in the sentence.
  const figures = [...text.matchAll(/(?:₱|php\s*)?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/gi)]
    .map((m) => parseAmount(m[1] ?? ""))
    .filter((v): v is Centavos => v !== null && v > 0);
  if (figures.length === 0) return null;
  const told = Math.max(...figures);
  // "interest in my maya": Maya or Maya Bank, whichever the conversation or the figure points at.
  const account = sharedWord(named, accounts, told, balanceOf, inContext);
  const ledger = balanceOf(account);
  // A balance, not a credit: about what the ledger holds, not a few pesos.
  if (ledger <= 0 || told < ledger / 2) return null;
  return { account, told, ledger, gap: told - ledger };
}

/**
 * Asked what an account gained, and it holds far more than the ledger says:
 * the answer to that, before what else it could be. "Now see how much
 * interest it gained" was told only of a difference, and the interest was
 * never spoken of (from the owner's log, 23 December 2026). "" when interest
 * was not asked about, or nothing is over.
 */
export function gainedWords(asked: string, account: string, over: Centavos, rows: readonly Transaction[]): string {
  if (over <= 0 || !EARNS.test(asked)) return "";
  const earned = rows
    .filter((t) => t.type === "Revenue" && t.toWallet === account && /\binterest\b/i.test(`${t.item} ${t.description}`))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.recordNumber ?? 0) - (b.recordNumber ?? 0));
  const last = earned[earned.length - 1];
  if (!last) return `If all of it is interest, it gained ${formatMoney(over)}. No interest is recorded for ${account} yet, so check first for money put in and not written down.`;
  const most = Math.max(...earned.map((t) => t.amount));
  const since = `it gained ${formatMoney(over)} since #${String(last.recordNumber).padStart(4, "0")} on ${formatMedium(last.date)}`;
  return over > most * 2
    ? `If all of it is interest, ${since}. The most it has gained at once is ${formatMoney(most)}, so check first for money put in and not written down.`
    : `If all of it is interest, ${since}.`;
}
