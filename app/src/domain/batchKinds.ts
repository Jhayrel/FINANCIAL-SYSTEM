/**
 * Each line of a typed list keeps its own kind of spending.
 *
 * ── Why ────────────────────────────────────────────────────────────────────
 *
 * The owner, 21 December 2026, typed seventeen lines in one message: lunch,
 * load, snacks, groceries, electricity, a motorcycle wash. Every spending
 * card came back from the model as Online Buy. A second list (lunch, coffee,
 * a jeepney fare, water, internet, load) came back as Food on every card.
 * The model had filed the whole message under the first kind it settled on.
 *
 * The device reads each line on its own, from the owner's words and history,
 * and had lunch as Food, the fare as Travel and load as what the owner always
 * files it under. So when the model gives one kind to every spending card in
 * a list of three or more, and the device reads a line differently, the
 * device's kind is used for that line and the card says so.
 *
 * Only that pattern. A model card whose kind differs from the device's in an
 * ordinary message is the model reading better, which is what it is for.
 */

/** Spending cards in a list this long or longer are checked. */
export const LIST_AT = 3;

export interface KindCard {
  readonly draft: { readonly flow: string; readonly item: string; readonly category: string };
  readonly adjustments: readonly string[];
}

/** The kind the device read for a card's own line, or null when it read none. */
export type LineKind = { readonly flow: string; readonly item: string; readonly category: string } | null;

/**
 * The cards, with a line's own kind put back where the model gave every
 * spending card the same one. `lineKind` is the device's reading of the line
 * the card came from.
 */
export function kindsByLine<T extends KindCard>(cards: readonly T[], lineKind: (card: T, index: number) => LineKind): T[] {
  const spending = cards.filter((c) => c.draft.flow === "Spending");
  if (spending.length < LIST_AT) return [...cards];
  const kinds = new Set(spending.map((c) => c.draft.item.trim()));
  if (kinds.size !== 1) return [...cards];
  const shared = [...kinds][0] ?? "";
  if (!shared) return [...cards];
  return cards.map((card, i) => {
    if (card.draft.flow !== "Spending") return card;
    const own = lineKind(card, i);
    if (!own || own.flow !== "Spending" || !own.item.trim() || own.item === shared) return card;
    return {
      ...card,
      draft: { ...card.draft, item: own.item, category: own.category || "Spending" },
      adjustments: [
        ...card.adjustments.filter((a) => !/^Booked as /.test(a)),
        `Booked as ${own.item}, read from this line. The model had filed every line of your list as ${shared}.`,
      ],
    } as T;
  });
}
