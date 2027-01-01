/**
 * One flagged entry, asked about by its number: "what's wrong with #3831?",
 * "why is 3831 flagged?", "keep #3831 as it is".
 *
 * The owner, 26 October 2026: "make sure ai can do it all like everything".
 * The Database's "i" says what a flag means and Keep marks the entry checked
 * without moving money (`reviewExplain.ts`); from the chat, the same question
 * was answered with the month's headline. The answer here is the "i"'s own
 * words, and Keep is a card, the same note and nothing else.
 */
import { checkIntegrity, KEPT_NOTE, type Issue } from "./integrity";
import { explainFlag, keptAsIs, type FlagExplained } from "./reviewExplain";
import { apartWhy, savedTwice } from "./alerts";
import { formatMedium } from "./dates";
import type { IsoDate, Transaction } from "./types";

export interface ReviewRowAsk {
  readonly recordNumber: number;
  /** Keep it as it is, rather than say what is wrong. */
  readonly keep: boolean;
}

/*
 * "No." with its point, or "no #", is a number; a bare "no" before a figure
 * is "there is no": "There's no 5650 there check it again", about a card
 * the picture did not show, was answered "There is no #5650 in the ledger"
 * (owner, 16 November 2026).
 */
const NUMBER = /#\s?(\d{1,5})\b|\b(?:record|entry|row|number|no\.|no\s*#)\s*#?\s?(\d{1,5})\b/i;

export function readReviewRowAsk(text: string): ReviewRowAsk | null {
  const t = text.trim();
  if (t.split(/\s+/).length > 16) return null;
  const m = NUMBER.exec(t) ?? /^\s*(?:what'?s|what is|why is)\s+(?:wrong\s+with\s+)?(\d{3,5})\b/i.exec(t);
  const n = Number(m?.[1] ?? m?.[2] ?? NaN);
  if (!Number.isInteger(n) || n <= 0) return null;
  // Changing a figure is an edit, read by the edit finder: "change #3831 to 200".
  if (/\b(?:change|edit|set|make|move|delete|bin|remove|restore)\b/i.test(t) && !/\bkeep\b/i.test(t)) return null;
  // "#0045 is wrong, it should be 900": what is right is in it, so it is the change and not a question.
  if (/\b(?:should|must)\s+(?:be|have\s+been)\b|\bsupposed\s+to\s+be\b|\bit\s+(?:was|is)\s+(?:actually\s+|really\s+|only\s+)?(?:₱|php\s*)?\d/i.test(t) && !/\?\s*$|^\s*(?:why|what|how|should|is)\b/i.test(t)) return null;
  // "Is #0045 right?" asks for the check; "#0045 is right" says to keep it.
  const asks = /^\s*(?:is|are|does|do)\b/i.test(t) && /\b(?:right|correct|ok(?:ay)?|fine|good|tama)\b/i.test(t);
  const keep =
    !asks &&
    (/\bkeep\b|\b(?:is|it'?s|looks)\s+(?:correct|right|fine|ok(?:ay)?|good)\b|\bmark\b[^.?!]{0,20}\b(?:checked|reviewed|correct|ok(?:ay)?|fine)\b|\b(?:leave|ignore)\s+(?:it|this|that)\b|\bdismiss\b/i.test(t));
  const why = asks || /\bwrong\b|\bwhy\b|\bflag\w*\b|\bproblem\b|\bissue\b|\bexplain\b|\bwhat(?:'s| is)\s+(?:the\s+)?(?:matter|up)\b|\breview\b|\bcheck\b|\bano(?:ng)?\s+(?:mali|problema)\b/i.test(t);
  if (!keep && !why) return null;
  return { recordNumber: n, keep };
}

export interface ReviewRowAnswer {
  readonly words: string;
  /** Whether Needs review lists it, so the answer offers that list only then. */
  readonly flagged: boolean;
  /** The keep card's rows, before and after, when a keep was asked and it can be kept. */
  readonly keep?: { readonly rows: readonly { readonly before: Transaction; readonly after: Transaction }[]; readonly note: string };
}

const no = (t: Transaction): string => `#${String(t.recordNumber).padStart(4, "0")}`;

/** "#3831", "#3831 and #3823", "#3831, #3823 and #3824". */
export const numbersInWords = (rows: readonly Transaction[]): string => {
  const all = rows.map(no);
  return all.length <= 1 ? (all[0] ?? "") : `${all.slice(0, -1).join(", ")} and ${all[all.length - 1] ?? ""}`;
};

/** What is wrong with the entry and what to do, or the keep card, from the Database's own checks. */
export function reviewRowAnswer(
  ask: ReviewRowAsk,
  transactions: readonly Transaction[],
  context: { readonly wallets: readonly string[]; readonly asOf: IsoDate },
): ReviewRowAnswer {
  const row = transactions.find((t) => t.recordNumber === ask.recordNumber);
  if (!row) return { flagged: false, words: `There is no #${String(ask.recordNumber).padStart(4, "0")} in the ledger. If it was deleted, it is in the bin.` };
  const issues: Issue[] = checkIntegrity(transactions, { wallets: context.wallets }).filter((i) => i.severity !== "info" && i.ids.includes(row.id));
  /*
   * Saved twice on one day, as the bell says (`savedTwice`): "keep #N as it
   * is" marks it real and the warning ends. It said "is not flagged" and
   * the bell kept asking (owner, 4 December 2026).
   */
  const twins = issues.length === 0 ? savedTwice(transactions, context.asOf).find((g) => g.some((r) => r.id === row.id)) : undefined;
  if (twins) {
    const on = formatMedium(row.date);
    if (!ask.keep) {
      return {
        flagged: false,
        words: [
          `**${no(row)} looks saved twice.** ${numbersInWords(twins)} are the same kind, amount and item on ${on}.`,
          `Only your own statement can say whether both happened: check it for ${on}.`,
          `**If one is a repeat:** move that one to the bin.`,
          `**If each is real:** say "keep ${no(row)} as it is" and they stop being called saved twice.`,
        ].join("\n"),
      };
    }
    return {
      flagged: false,
      words: `${no(row)} is marked real with one press, and ${numbersInWords(twins)} stop being called saved twice. Check your statement for ${on} first: if it shows each of them, this is the right choice.`,
      keep: { rows: [{ before: row, after: keptAsIs(row) }], note: `Marked real: your statement shows each of ${numbersInWords(twins)}. Only a note is added; no amount changes.` },
    };
  }
  /*
   * Alike another entry that day, but shown apart by the ledger itself
   * (`apartWhy`): said, so "why is it not flagged" has its answer (owner,
   * 17 December 2026: "they are legit").
   */
  const twin = issues.length === 0 ? transactions.find((t) => t.id !== row.id && !t.partOf && t.date === row.date && t.type === row.type && t.total === row.total && t.item.trim().toLowerCase() === row.item.trim().toLowerCase() && (t.debtId ?? "") === (row.debtId ?? "") && (t.debtEffect ?? "") === (row.debtEffect ?? "")) : undefined;
  const apart = twin ? apartWhy(row, twin) : null;
  if (twin && apart && !ask.keep) {
    return {
      flagged: false,
      words: `${no(row)} is not flagged. It matches ${no(twin)} in kind, amount and day, but ${apart.charAt(0).toLowerCase()}${apart.slice(1)} So the app counts both as real. If one was a repeat after all, move it to the bin.`,
    };
  }
  if (issues.length === 0) {
    const kept = row.notes.includes(KEPT_NOTE);
    return {
      flagged: false,
      words: kept
        ? `${no(row)} was checked and kept as it is, so Needs review no longer lists it. Nothing about it needs doing.`
        : `${no(row)} is not flagged: the app's checks find nothing wrong with it. If something about it looks wrong to you, say what ("${no(row)} should be 200", "${no(row)} was from ${context.wallets.find((w) => w !== row.fromWallet) ?? "another wallet"}") and I will make the change card.`,
    };
  }
  const explained: FlagExplained = explainFlag(row, issues, transactions, context);
  const what = explained.problems.map((p) => `- ${p.what} ${p.why}`);
  if (!ask.keep) {
    return {
      flagged: true,
      words: [
        `**${no(row)} is in Needs review.**`,
        ...what,
        `**To fix it:** ${explained.fix}`,
        `**To keep it as it is:** ${explained.keep}${explained.kept.length > 0 ? ` Say "keep ${no(row)} as it is".` : ""}`,
      ].join("\n"),
    };
  }
  if (explained.kept.length === 0) return { flagged: true, words: explained.keep };
  const rows = explained.keepRows.map((before, i) => ({ before, after: explained.kept[i] ?? before }));
  return {
    flagged: true,
    words: `${explained.keepRows.length > 1 ? `${numbersInWords(explained.keepRows)} are` : `${no(row)} is`} kept as ${explained.keepRows.length > 1 ? "they are" : "it is"} with one press. Check your wallets first: if they already show the right amounts, this is the right choice.`,
    keep: { rows, note: explained.keep },
  };
}
