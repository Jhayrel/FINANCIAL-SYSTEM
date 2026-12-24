/**
 * A category renamed from the chat, on a card to approve.
 *
 * ── Why ────────────────────────────────────────────────────────────────────
 *
 * "Rename food to meals" was read, and then sent to Settings with the change
 * filled in. The owner, 24 December 2026, asked whether the chat should also
 * rename one after a card is approved: "Allow renaming". So the card says
 * what takes the new name, and its button does what Save on Settings does:
 * the same check, the same rows, limits, plans and allocations, and the same
 * way back.
 *
 * A true rename only. Joining one category into another, moving one to
 * another list, taking one off, and anything about an account stay on
 * Settings, since those cannot be told apart again by a name.
 */
import { amendKindAdd } from "./kindAdd";
import { entriesWord, KIND_LIST_WORD, LIST_TITLE, listWords, namesOn, type KindImpact, type KindList } from "./kindRename";
import { tidyNewName } from "./settingsAsk";

export interface RenameKind {
  readonly list: KindList;
  readonly from: string;
  readonly to: string;
}

interface CardRow {
  readonly label: string;
  readonly value: string;
}

export interface RenameKindCard {
  readonly rows: readonly CardRow[];
  readonly words: string;
  readonly action: string;
  readonly rename: RenameKind;
}

type Lists = Parameters<typeof namesOn>[0];

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();
const LISTS = Object.keys(KIND_LIST_WORD) as KindList[];

/** The list a name is on. */
export const listHolding = (lists: Lists, name: string): KindList | null => LISTS.find((l) => namesOn(lists, l).some((n) => same(n, name))) ?? null;

export function renameKindCard(rename: RenameKind, impact: KindImpact): RenameKindCard {
  const { list, from, to } = rename;
  const none = impact.entries === 0 && impact.binned === 0;
  const follows = [...(impact.limitMonths > 0 ? [impact.limitMonths === 1 ? "its limit in 1 month" : `its limits in ${impact.limitMonths} months`] : []), ...impact.usedBy];
  const said = listWords(follows);
  return {
    rows: [
      { label: "Now", value: from },
      { label: "New", value: to },
      { label: "On", value: LIST_TITLE[list] },
      { label: "Entries", value: none ? "None use it yet" : impact.entries === 0 ? `${entriesWord(impact.binned)} in the bin` : `${entriesWord(impact.entries)}${impact.binned > 0 ? `, and ${impact.binned.toLocaleString()} in the bin` : ""}` },
      ...(said ? [{ label: "Also", value: `${said.charAt(0).toUpperCase()}${said.slice(1)}` }] : []),
    ],
    words: none ? "Only the name changes. It can be changed back." : "Every entry takes the new name. Amounts, dates and balances stay, and it can be changed back.",
    action: `Rename to ${to}`,
    rename,
  };
}

/** What a card said, read from its rows: a card kept in the record has no more than those. */
export function renameOf(rows: readonly CardRow[]): RenameKind | null {
  const at = (label: string): string => rows.find((r) => r.label === label)?.value ?? "";
  const list = LISTS.find((l) => LIST_TITLE[l] === at("On"));
  return list && at("Now") && at("New") ? { list, from: at("Now"), to: at("New") } : null;
}

const START = String.raw`^(?:(?:no|nope|wait|actually|sorry|oops|ok(?:ay)?|please|pls|can\s+you)\b[\s,]*)*`;
/** Said to the card, not a name for it. */
const NOT_A_NAME = /^(?:it|that|this|yes|yep|no|nope|ok(?:ay)?|sure|go|do|cancel|stop|undo|leave|keep|wait|never\s*mind|later|first|not|don'?t|add|show|delete|remove|edit|change|move|open|log|paid|bought|spent|why|what|how|when|where|who|is|are|will|does|thanks?|rename)\b/i;

/** "Call it Dining instead", "make it Meals", "no, Dining": the open card with another name. */
export function amendRename(message: string, open: RenameKind): string | null {
  const text = message.trim().replace(/\s+/g, " ");
  if (!text || text.length > 80 || /[?\n]|\d/.test(text)) return null;
  const read = [
    new RegExp(String.raw`${START}(?:(?:rename|change)\s+(?:it|that|the\s+(?:new\s+)?name)\s+to|call\s+(?:it|that)|name\s+(?:it|that)|make\s+(?:it|that)|(?:it|that|the\s+(?:new\s+)?name)\s+should\s+be(?:\s+(?:called|named))?)\s+(.+)$`, "i"),
    new RegExp(String.raw`${START}(?:to\s+)?(.+?)\s+(?:instead|na\s*lang)[\s.!]*$`, "i"),
    /^(?:no|nope|wait|actually|sorry)[\s,]+(?:to\s+)?(.+)$/i,
  ]
    .map((re) => re.exec(text)?.[1] ?? "")
    .find(Boolean);
  const name = read ? tidyNewName(read) : "";
  return name && !NOT_A_NAME.test(name) && name.split(" ").length <= 4 && name !== open.to ? name : null;
}

/** "Make it a bill" under the card: another list, which is a move, not a name. */
export function asksAnotherList(message: string, open: RenameKind): KindList | null {
  const read = amendKindAdd(message, { list: open.list, name: open.to });
  return read && read.name === open.to && read.list !== open.list ? read.list : null;
}

/** Said once it is done. */
export function kindRenamedWords(rename: RenameKind, impact: Pick<KindImpact, "entries" | "binned" | "limitMonths" | "usedBy">): string {
  const rows = impact.entries + impact.binned;
  const with_ = [...(rows > 0 ? [entriesWord(rows)] : []), ...(impact.limitMonths > 0 ? [impact.limitMonths === 1 ? "its limit" : "its limits"] : []), ...impact.usedBy];
  return `**${rename.from}** is **${rename.to}** now, on every screen${with_.length > 0 ? `: ${listWords(with_)} ${with_.length === 1 && rows === 1 ? "carries" : "carry"} the new name` : ""}. No amount, date or balance changed.`;
}

/** The words name the renaming itself, so it is the last one done here, whatever was done since. */
export const saysTheName = (message: string): boolean => /\bname\b|\brenam/i.test(message);

/** "Change it back", "put the old name back", "undo the rename" right after one. */
export const wantsOldName = (message: string): boolean =>
  /^\s*(?:(?:please|pls|ok(?:ay)?|no|wait|actually|sorry|can\s+you|could\s+you)[\s,]+)*(?:(?:change|put|turn|switch|rename|name|bring)\s+(?:it|that|this|the\s+(?:old\s+)?name)\s+back(?:\s+(?:to\s+)?(?:how|what|as)\s+it\s+was)?|(?:use|keep|bring\s+back|restore|i\s+want)\s+the\s+(?:old|first|previous|original)\s+(?:name|one)(?:\s+back)?|(?:undo|revert|reverse|cancel)\s+(?:the|that|this|my)\s+(?:rename|renaming|new\s+name|name\s+change))(?:\s+(?:please|pls|now|po))*[\s.!]*$/i.test(
    message,
  );
