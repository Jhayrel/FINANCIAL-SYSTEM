/**
 * Which account paid, asked when it was not said and the guess cannot be right.
 *
 * An entry with no account said is filed under the one its kind usually
 * comes from. Three cards were filed under Cash that way with a small part
 * of it there: each said it would take Cash below zero, "Save anyway?", and
 * none asked the one thing that was not known (owner, 28 December 2026:
 * "where's the options where it ask me sometimes if unsure?").
 *
 * Asked once for all of them, with what each account holds. A guess the
 * account can cover is left as it is: it is on the card, and right nearly
 * every time.
 */
import type { Draft } from "./entry";
import type { Centavos } from "./money";

export interface PaidCard {
  readonly cardId: string;
  readonly draft: Draft;
  /** The account was filled in by the app: neither said, nor picked, nor read off a picture. */
  readonly guessed: boolean;
}

export interface WhichPaid {
  /** The cards the answer is for. */
  readonly cardIds: readonly string[];
  readonly wallet: string;
  readonly has: Centavos;
  readonly total: Centavos;
  /** One card's own words, when there is only one. */
  readonly what: string;
  /** The accounts to pick from, the ones that can cover it first, the guess last. */
  readonly choices: readonly { readonly name: string; readonly has: Centavos }[];
}

const MOST_CHOICES = 4;

export function whichPaid(cards: readonly PaidCard[], wallets: readonly string[], balanceOf: (wallet: string) => Centavos): WhichPaid | null {
  for (const wallet of new Set(cards.filter((c) => c.guessed).map((c) => c.draft.fromWallet))) {
    const has = balanceOf(wallet);
    const cost = (d: Draft): Centavos => (d.amount ?? 0) + d.fee;
    const out = cards.filter((c) => c.draft.fromWallet === wallet).reduce((sum, c) => sum + cost(c.draft), 0);
    const come = cards.filter((c) => c.draft.toWallet === wallet && c.draft.flow === "Revenue").reduce((sum, c) => sum + (c.draft.amount ?? 0), 0);
    if (has + come - out >= 0) continue;
    const mine = cards.filter((c) => c.guessed && c.draft.fromWallet === wallet);
    const total = mine.reduce((sum, c) => sum + cost(c.draft), 0);
    // One that could have paid at least one of them; failing that, any with money in it.
    const least = Math.min(...mine.map((c) => cost(c.draft)));
    const holding = wallets.filter((w) => w !== wallet).map((name) => ({ name, has: balanceOf(name) }));
    const others = (holding.some((w) => w.has >= least) ? holding.filter((w) => w.has >= least) : holding.filter((w) => w.has > 0))
      .sort((a, b) => Number(b.has >= total) - Number(a.has >= total) || b.has - a.has);
    if (others.length === 0) continue;
    const one = mine.length === 1 ? mine[0] : undefined;
    return {
      cardIds: mine.map((c) => c.cardId),
      wallet,
      has,
      total,
      what: one ? one.draft.description.trim() || one.draft.item.trim() : "",
      choices: [...others.slice(0, MOST_CHOICES - 1), { name: wallet, has }],
    };
  }
  return null;
}

export function whichPaidQuestion(w: WhichPaid, money: (c: Centavos) => string): string {
  const holds = w.has > 0 ? `has only ${money(w.has)}` : "has nothing in it";
  return w.cardIds.length === 1
    ? `Which account paid the ${money(w.total)}${w.what ? ` for ${w.what}` : ""}? You did not say, and ${w.wallet} ${holds}.`
    : `Which account paid for these ${w.cardIds.length}, ${money(w.total)} in all? You did not say, and ${w.wallet} ${holds}.`;
}
