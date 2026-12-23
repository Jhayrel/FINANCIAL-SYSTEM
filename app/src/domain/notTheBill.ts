/**
 * A bill named at a fraction of what it costs is not that bill.
 *
 * "Smart 50" is load and not a 1,500 internet plan, and "water 20" beside a
 * lunch is a bottle and not a 150 water bill. Filed as the bill, either would
 * mark the month's bill paid. It is filed by what the word means instead
 * (water by the bottle is food, a network's name with a small figure is
 * load), or asked about when the word says nothing. The card says which.
 */
import type { Draft } from "./entry";
import { kindForHint } from "./filipino";
import { formatMoney, type Centavos } from "./money";
import type { SpendingType } from "./types";

const DRINK = /\b(?:water|tubig)\b/i;
const NETWORK = /\b(?:globe|smart|tnt|tm|dito|sun|gomo|load|prepaid|data)\b/i;

/** The draft without the bill, and why. Null when the figure is near what the bill costs. */
export function notTheBill(
  draft: Draft,
  usual: Centavos | null,
  said: string,
  kinds: readonly Pick<SpendingType, "name" | "remark">[],
): { readonly draft: Draft; readonly note: string } | null {
  const bill = draft.category === "Bills";
  if ((!bill && draft.category !== "Subscriptions") || !draft.item.trim() || draft.amount === null || draft.amount <= 0) return null;
  if (usual === null || usual < draft.amount * 3) return null;
  // Said to be the bill, it is one: a small bill, or a part of it, is the owner's to say.
  const words = `${draft.item} ${said}`;
  const hint = DRINK.test(draft.item) ? "food" : NETWORK.test(words) ? "load" : "";
  const kind = /\bbills?\b/i.test(said) ? "" : kindForHint(hint, kinds);
  const low = `${formatMoney(draft.amount)} is far below what ${draft.item} costs (usually ${formatMoney(usual)})`;
  const which = bill ? "bill" : "subscription";
  return {
    draft: { ...draft, item: kind, category: "Spending" },
    note: kind
      ? `${low}, so it is filed as ${kind}, not as that ${which}. Change it if it was the ${which}.`
      : `${low}, so it was not filed as that ${which}. Say what it was for.`,
  };
}
