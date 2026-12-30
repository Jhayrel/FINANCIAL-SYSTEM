/**
 * What a question leaves out: "without bills", "except food and gas", "not
 * counting transfer fees", "take food out".
 *
 * 23 December 2026 sweep: "how much did I spend in August without bills" was
 * answered with what is safe to spend, and "without bills" said under a
 * chart drew the bills alone.
 */
import { billNamed } from "./billsAsk";
import { kindOf } from "./kinds";
import type { ReferenceLists, Transaction } from "./types";

const escaped = (w: string): string => w.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");

const OUT = String.raw`(?:(?:take|taking|leave|leaving|keep|keeping)\s+out|without(?:\s+(?:counting|including))?|except(?:\s+for)?|excluding|exclude|minus|not\s+(?:counting|including)|don'?t\s+(?:count|include)|apart\s+from|aside\s+from|other\s+than|besides|maliban\s+sa|hindi\s+kasama(?:\s+ang)?|(?:huwag|wag)\s+(?:mo\s+)?(?:isama|ibilang)(?:\s+ang)?)`;
/** "Take the bills out": the names are between the words. */
const AROUND = /\b(?:take|leave|keep)\s+((?:(?!\bout\b)[\w' ,&-]){2,60}?)\s+out\b/i;
const GAP = /^\s*(?:(?:,|&|\+|and|or|nor|pati)\s*)*(?:(?:my|the|any|all|of|on|for|ang|mga)\s+)*/i;
/** "Food expenses", "the water bill": words after a name that add nothing. */
const AFTER = /^\s+(?:expenses?|spending|entries|costs?|payments?|money|bills?|subscriptions?)\b/i;

export interface LeftOut {
  /** The question with those words taken out; its month stays. */
  readonly rest: string;
  /** Kinds as the lists name them, "Bills", "Subscriptions", "Transaction Fee" or "Money Send". */
  readonly but: readonly string[];
}

/** Null when nothing is left out, or when what is named is on no list. */
export function readLeftOut(said: string, reference: ReferenceLists): LeftOut | null {
  const around = AROUND.exec(said);
  const m = around ?? new RegExp(String.raw`\b${OUT}\b`, "i").exec(said);
  if (!m) return null;
  const names = [...reference.spendingTypes.map((k) => k.name), ...reference.bills, ...reference.subscriptions].filter((n) => n.trim().length > 1).sort((a, b) => b.length - a.length);
  const but: string[] = [];
  let tail = around ? around[1]! : said.slice(m.index + m[0].length);
  for (;;) {
    const after = tail.replace(GAP, "");
    const name = names.find((n) => new RegExp(`^${escaped(n)}(?:s|es)?(?![a-z0-9])`, "i").test(after));
    const group = /^(?:(bills?)|(subscriptions?|subs)|((?:transfer|transaction|bank|wallet)?\s*fees?)|(money\s+sen[dt]|what\s+i\s+sent))(?![a-z0-9])/i.exec(after);
    if (name) {
      but.push(name);
      tail = after.replace(new RegExp(`^${escaped(name)}(?:s|es)?`, "i"), "").replace(AFTER, "");
    } else if (group) {
      but.push(group[1] ? "Bills" : group[2] ? "Subscriptions" : group[3] ? "Transaction Fee" : "Money Send");
      tail = after.slice(group[0].length);
    } else {
      // "Without the internet": a bill goes by its own word too.
      const word = /^[a-z0-9]{4,}/i.exec(after)?.[0];
      const bill = word ? billNamed(word, [...reference.bills, ...reference.subscriptions]) : null;
      if (!word || !bill) break;
      but.push(bill);
      tail = after.slice(word.length).replace(AFTER, "");
    }
  }
  if (but.length === 0 || (around && tail.trim())) return null;
  const rest = around ? `${said.slice(0, m.index)} ${said.slice(m.index + m[0].length)}` : `${said.slice(0, m.index)} ${tail}`;
  return { rest: rest.replace(/\s+/g, " ").replace(/\s+([?!,]|\.(?!\d))/g, "$1").trim(), but: [...new Set(but)] };
}

/** Whether an entry is one of the kinds left out. */
export function isLeftOut(t: Transaction, but: readonly string[]): boolean {
  if (but.length === 0) return false;
  const kind = kindOf(t).trim().toLowerCase();
  return but.some((b) => (b === "Bills" || b === "Subscriptions" ? t.category === b : kind === b.trim().toLowerCase()));
}

const WORDS: Readonly<Record<string, string>> = { Bills: "bills", Subscriptions: "subscriptions", "Transaction Fee": "transfer fees", "Money Send": "money sent" };
/** "Bills", "Food and Gas", "bills, subscriptions and Food": what is left out, said. */
export function leftOutWords(but: readonly string[]): string {
  const said = but.map((b) => WORDS[b] ?? b);
  return said.length < 2 ? (said[0] ?? "") : `${said.slice(0, -1).join(", ")} and ${said[said.length - 1]}`;
}
/** Whether those words take "were": "bills were", "Food was". */
export const manyLeftOut = (but: readonly string[]): boolean => but.length > 1 || but.some((b) => b === "Bills" || b === "Subscriptions" || b === "Transaction Fee");
