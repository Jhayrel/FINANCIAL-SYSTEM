/**
 * What the chat does not do itself, answered with where it is done and what
 * it can do instead. 22 December 2026 sweep: "merge Fun into Food" asked
 * "How much was it?", "lock my budget" made a budget card, "clear my bin"
 * searched the ledger, and "notify me when cash is low" went to the model.
 */
import { GRACE_DAYS } from "./budgetLock";
import type { GoPlace } from "./goAsk";

export interface Pointer {
  readonly words: string;
  readonly go?: GoPlace | undefined;
}

const POLITE = String.raw`^\s*(?:please\s+|pls\s+|can\s+you\s+|could\s+you\s+)?`;
const kindOf = (said: string, kinds: readonly string[]): string | null => {
  const s = said.trim().replace(/\s+(?:categor(?:y|ies)|kind|item|spending\s+type)$/i, "").toLowerCase();
  return kinds.find((k) => k.trim().toLowerCase() === s) ?? null;
};

/** "Merge Fun into Food", "combine Fun and Food": two of the owner's kinds, the first joining the second. */
export function readMergeAsk(said: string, kinds: readonly string[]): { readonly from: string; readonly to: string } | null {
  const m = new RegExp(`${POLITE}(?:merge|combine|join|fold)\\s+(?:the\\s+|my\\s+)?(.+?)\\s+(?:into|with|and|to|in)\\s+(?:the\\s+|my\\s+)?(.+?)\\s*[.!?]*\\s*$`, "i").exec(said);
  const from = m?.[1] ? kindOf(m[1], kinds) : null;
  const to = m?.[2] ? kindOf(m[2], kinds) : null;
  return from && to && from !== to ? { from, to } : null;
}

/** `binned`: how many things are in the bin, and `binWords` what they are ("3 entries and 1 plan"), entries when it is not said. */
export function readPointer(said: string, lists: { readonly kinds: readonly string[]; readonly recurring: readonly string[]; readonly binned: number; readonly binWords?: string }): Pointer | null {
  const t = said.trim();
  if (!t || t.split(/\s+/).length > 14 || /\n/.test(t)) return null;
  const how = /^\s*(?:how|what|why|when|is|does|do)\b/i.test(t);

  if (/\b(?:lock|unlock|freeze|finali[sz]e|close|reopen)\s+(?:up\s+)?(?:my\s+|the\s+|this\s+month'?s\s+|\w+'s\s+)?(?:\w+\s+)?budgets?\b/i.test(t) && !/\d/.test(t)) {
    return {
      words: `A month's budget locks on its own, ${GRACE_DAYS} days after the month ends, so there is no lock to press. Until then it can be changed, and every change is kept with its date beside it. After that it can only be edited on the Budget screen, with a reason that stays with it.`,
      go: { screen: "budget", label: "Budget" },
    };
  }
  if (new RegExp(`${POLITE}(?:clear|empty|wipe|clean(?:\\s+out)?|purge)\\s+(?:out\\s+)?(?:my\\s+|the\\s+)?(?:recycle\\s+)?(?:bin|trash)\\b`, "i").test(t)) {
    return {
      words:
        lists.binned === 0
          ? "The bin is already empty: nothing has been deleted."
          : `The bin holds ${lists.binWords ?? (lists.binned === 1 ? "1 entry" : `${lists.binned} entries`)}, and I do not empty it. Nothing in it counts in a balance, a total or a budget, so it can wait there as long as you like, and any of it can be restored.`,
      go: { screen: "bin", label: "Bin" },
    };
  }
  if (/\b(?:notify|alert|warn|tell|remind|message|text)\s+me\s+(?:when|if|once|whenever)\b[^?.!]*\b(?:low|below|under|less\s+than|runs?\s+out|running\s+out|empty|ubos)\b/i.test(t)) {
    return {
      words: "That is the low balance warning, in Settings, Alerts: set the amount there, and any spending wallet that falls below it is on the bell and the Dashboard. It shows inside the app, not as a phone message.",
      go: { screen: "settings", tab: "alerts", label: "Settings, Alerts" },
    };
  }
  // "Remove the category Fun": the name itself. It removed an allocation that counted the same word (22 December 2026 sweep).
  const kindOff =
    new RegExp(`${POLITE}(?:remove|delete|get\\s+rid\\s+of|take\\s+off|drop)\\s+(?:the\\s+|my\\s+)?(?:categor(?:y|ies)|kind|spending\\s+type|item)\\s+(?:called\\s+|named\\s+)?["“]?(.+?)["”]?\\s*[.!]*\\s*$`, "i").exec(t) ??
    new RegExp(`${POLITE}(?:remove|delete|get\\s+rid\\s+of|take\\s+off|drop)\\s+(?:the\\s+|my\\s+)?["“]?(.+?)["”]?\\s+(?:categor(?:y|ies)|kind|spending\\s+type)\\s*[.!]*\\s*$`, "i").exec(t);
  if (kindOff?.[1]) {
    const named = kindOf(kindOff[1], lists.kinds);
    const go: GoPlace = { screen: "settings", tab: "categories", label: "Settings, Categories" };
    if (!named) return { words: `${kindOff[1].trim()} is not one of your categories, so there is nothing to remove. Your lists are in Settings, Categories.`, go };
    return {
      words: lists.recurring.includes(named)
        ? `Press Stop beside ${named} in Settings, Categories: it is no longer expected, safe to spend stops holding money for it, and what was paid stays. I do not remove a name from here.`
        : `Taking ${named} off your list is done in Settings, Categories: press Remove beside it. Its entries stay as they are, so no total changes. To file them under something else first, say "merge ${named} into" and the other category.`,
      go,
    };
  }
  const move = new RegExp(`${POLITE}(?:move|put|transfer|change)\\s+(?:the\\s+|my\\s+)?(.+?)\\s+(?:in)?to\\s+(?:the\\s+|my\\s+)?(bills?|subscriptions?|spending(?:\\s+types?)?)(?:\\s+(?:list|instead))?\\s*[.!]*\\s*$`, "i").exec(t);
  const moved = !how && move?.[1] ? kindOf(move[1], lists.kinds) : null;
  if (moved && move?.[2]) {
    const list = /^b/i.test(move[2]) ? "Bills" : /^su/i.test(move[2]) ? "Subscriptions" : "Spending";
    const isRecurring = lists.recurring.includes(moved);
    return {
      words:
        list === "Spending"
          ? isRecurring
            ? `${moved} is a bill or a subscription, and it stays one: turned into everyday spending, the months already paid would change with it. If you no longer pay it, press Stop beside it in Settings, Categories.`
            : `${moved} is already a kind of everyday spending.`
          : isRecurring
            ? `Press Move beside ${moved} in Settings, Categories. It says first how many entries follow it to ${list}, and nothing changes until you confirm it there.`
            : `${moved} is everyday spending. To make it one of your ${list.toLowerCase()}, add it by name under ${list} in Settings, Categories: it notices ${moved} is already used and asks before bringing its entries over.`,
      go: { screen: "settings", tab: "categories", label: "Settings, Categories" },
    };
  }
  const split = /^\s*(?:please\s+|pls\s+|can\s+you\s+)?(?:split|divide|break)\s+(?:entry\s+)?#\s*(\d{1,5})\b(?!.*\d{2,}.*\band\b)/i.exec(t);
  if (split?.[1]) {
    const n = `#${split[1].padStart(4, "0")}`;
    return {
      words: `Two steps keep the total right. First lower ${n} to the part that stays, like "change ${n} to 100". Then say the other part as its own entry, with the same day and wallet. Each is a card to check, so nothing is counted twice in between.`,
    };
  }
  return null;
}

/** "Email me my statement", "send it to my gmail": the app makes the file and never sends it. */
export function asksToSendFile(said: string): boolean {
  return /\b(?:e-?mail|gmail|messenger|viber|whatsapp|telegram)\b/i.test(said) && /\b(?:send|e-?mail|forward|share)\b/i.test(said) && !/\bmy\s+e-?mail\s+(?:is|address)\b/i.test(said);
}
export const CANNOT_SEND = "I cannot send email or messages: nothing leaves this app on its own. Here is the file to save, and you attach it yourself.";
