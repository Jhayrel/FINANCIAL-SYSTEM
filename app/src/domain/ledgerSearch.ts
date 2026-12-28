/**
 * "Can you search Framelink Media": the ledger searched, in the chat.
 *
 * 13 October 2026, answered "I'm not able to perform searches": the model
 * cannot, the app can. Every entry whose words hold every word asked for,
 * with what came in and went out and the newest few. "Find the difference"
 * and "find where" are their own readers and are left alone.
 */
import { formatMedium } from "./dates";
import { entryLine, recordNumbersIn } from "./ledgerList";
import { formatMoney, parseAmount, type Centavos } from "./money";
import { costOf, incomeOf } from "./totals";
import type { IsoDate, Transaction } from "./types";

const ASK = /^\s*(?:(?:can|could) you\s+|please\s+|pls\s+)?(?:search|look up|lookup|find)\s+(?:for\s+|me\s+)?(?:all\s+|my\s+|the\s+)*(?:entries\s+(?:for|with|about)\s+)?(.{3,60}?)\s*[?.!]*\s*$/i;
/*
 * "Show all entry that is related to burgr palace", "list my transactions about
 * noodles": a search said with show (owner, 21 December 2026). The model
 * answered it from memory instead.
 */
const SHOW_ASK = /^\s*(?:(?:can|could) you\s+|please\s+|pls\s+)?(?:show|list|give|pull up|display)\s+(?:me\s+)?(?:all\s+|every\s+|my\s+|the\s+)*(?:entry|entries|transactions?|records?)\s+(?:that\s+(?:is|are)\s+|which\s+(?:is|are)\s+)?(?:related\s+to|about|for|with|mentioning|from|at|of)\s+(.{2,60}?)\s*[?.!]*\s*$/i;
const NOT_THIS = /\b(?:difference|where|why|out|missing|gap|duplicate|twins?|cheaper|best|online|internet|google|deleted|bin|restore|remove|undo|delete)\b/i;
const SMALL = new Set(["the", "and", "for", "with", "all", "my", "entries", "entry", "in", "on", "of", "a"]);

export function readLedgerSearch(said: string): string | null {
  const m = ASK.exec(said) ?? SHOW_ASK.exec(said);
  if (!m?.[1] || NOT_THIS.test(said)) return null;
  /*
   * What to look for, without the words around it: "Find a Burger Palace's
   * entry" searched for "a Burger Palace's entry" (21 December 2026).
   */
  const phrase = m[1]
    .trim()
    .replace(/^(?:an?|the|my|all|any|some)\s+/i, "")
    .replace(/\s+(?:entry|entries|transactions?|records?|purchases?|spending|ones?)\s*$/i, "")
    .replace(/['\u2019]s\b/gi, "")
    .trim();
  return phrase.length >= 2 ? phrase : null;
}

/**
 * "Open 0238", "show #0238 and #0231", "Open 0238, 0231 the data": the
 * entries themselves, by record number. The model said it was "opening the
 * Database screen" and nothing opened (owner, 21 December 2026: "when
 * delete works, but when I ask it to show not working").
 */
export function readRecordsShown(said: string): number[] | null {
  const t = said.trim();
  /*
   * "Show me entry 40", "what was #0045", "see entries 40 and 41": a small
   * number is a record when "entry" or "#" says so (22 December 2026 sweep).
   */
  const asked = /^\s*(?:(?:can|could) you\s+|please\s+|pls\s+)?(?:open|show|view|see|display|pull up|look at|check|find|how\s+much\s+(?:did\s+i\s+(?:spend|pay)|was|is)(?:\s+(?:on|for|in))?|what(?:'s| is| was| are| were)|details?\s+(?:of|for|on))\s+(?:me\s+)?(?:in\s+)?(?:the\s+|my\s+)?(?:details?\s+(?:of|for|on)\s+)?/i.exec(t);
  // "Entry 40", "#0046": only the entry, so it is asked to be seen.
  if (!asked && /^(?:(?:entry|record|transaction)\s*(?:nos?\.?|number)?\s*#?\d{1,5}|#\s*\d{1,5})\s*[?.!]*$/i.test(t)) return recordNumbersIn(t);
  const direct = asked ? recordNumbersIn(t.slice(asked[0].length)) : [];
  if (direct.length > 0 && /^(?:the\s+)?(?:(?:entry|entries|records?|transactions?|rows?)\s*(?:nos?\.?|numbers?)?\s*)?[#\d\s,&+and]*(?:entry\s*)?[#\d\s]*(?:about|for|please|pls|again)?\s*[?.!]*$/i.test(t.slice(asked?.[0].length ?? 0))) return direct;
  const m = /^\s*(?:(?:can|could) you\s+|please\s+|pls\s+)?(?:open|show|view|see|display|pull up|look at|check)\s+(?:me\s+)?(?:the\s+)?(?:entry|entries|record|records|transaction|transactions|no\.?|number)?\s*((?:#?\d{1,5}(?:\s*(?:,|and|&|\+)\s*|\s+))*#?\d{1,5})\b(?:\s+(?:the\s+)?(?:data|details?|entry|entries|record|records|please|pls|in\s+(?:the\s+)?database))*\s*[?.!]*\s*$/i.exec(t);
  if (!m?.[1]) return null;
  const numbers = [...m[1].matchAll(/\d{1,5}/g)].map((x) => Number(x[0]));
  // A bare small number is not a record ("show 3"); a record number is said with #, or with three digits or more ("0012").
  if (!/#/.test(m[1]) && [...m[1].matchAll(/\d{1,5}/g)].some((x) => x[0].length < 3)) return null;
  return numbers.length > 0 && numbers.length <= 20 ? [...new Set(numbers)] : null;
}

/** The distance between two words, letters added, dropped or changed. */
function apart(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i];
    for (let j = 1; j <= b.length; j += 1) cur.push(Math.min((prev[j] ?? 0) + 1, (cur[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1)));
    prev = cur;
  }
  return prev[b.length] ?? 3;
}

export function searchLedger(phrase: string, transactions: readonly Transaction[], within: { readonly from: IsoDate; readonly to: IsoDate; readonly when: string } | null = null): string {
  const words = phrase.toLowerCase().split(/[^a-z0-9ñ]+/).filter((w) => w.length >= 2 && !SMALL.has(w));
  if (words.length === 0) return `Say what to search for: a name, an item or a word from the description.`;
  const live = transactions.filter((t) => !(t as Transaction & { deletedAt?: string }).deletedAt);
  const find = (ws: readonly string[]): Transaction[] =>
    live.filter((t) => {
      const text = [t.item, t.description, t.notes, t.category, t.fromWallet, t.toWallet].join(" ").toLowerCase();
      return ws.every((w) => text.includes(w));
    });
  /*
   * Every word first; then fewer, dropping from the end: "framelink media"
   * where the entries say "Framelink" found nothing (13 October 2026).
   */
  let hits = find(words);
  let asked = phrase;
  /*
   * A figure is looked for in the amounts as well as the words: "find 723"
   * found nothing while an entry of that amount was there (28 December 2026).
   * Said without centavos it is any amount of that many pesos.
   */
  const figure = /^\s*(?:₱|php\s*)?(\d[\d,]*(?:\.\d{1,2})?)\s*(?:pesos)?\s*$/i.exec(phrase)?.[1];
  const amount = figure ? parseAmount(figure) : null;
  if (figure && amount !== null && amount > 0) {
    const pesos = !figure.includes(".");
    const same = (c: Centavos): boolean => (pesos ? c >= amount && c < amount + 100 : c === amount);
    const paid = live.filter((t) => same(t.total) || same(t.amount));
    if (paid.length > 0) {
      hits = [...new Set([...paid, ...hits])];
      const newest = [...hits].sort((a, b) => b.date.localeCompare(a.date) || b.recordNumber - a.recordNumber);
      return [
        `**${hits.length} ${hits.length === 1 ? "entry is" : "entries are"} for ${formatMoney(amount)}${pesos && hits.some((t) => !(t.total === amount || t.amount === amount)) ? ", or mention it" : ""}**${hits.length > 8 ? ", the newest 8 here" : ""}.`,
        newest.slice(0, 8).map(entryLine).join("\n"),
      ].join("\n\n");
    }
  }
  for (let keep = words.length - 1; hits.length === 0 && keep >= 1; keep -= 1) {
    const fewer = words.slice(0, keep);
    if (fewer.every((w) => w.length < 4)) break;
    hits = find(fewer);
    asked = fewer.join(" ");
  }
  /*
   * A word spelled another way: "burgr" for Burger Palace found nothing
   * (21 December 2026). The nearest word the entries use, one or two letters
   * apart, is searched instead, and the answer says so.
   */
  let spelled = "";
  if (hits.length === 0) {
    const vocabulary = new Map<string, number>();
    for (const t of live) for (const w of [t.item, t.description, t.notes].join(" ").toLowerCase().split(/[^a-z0-9ñ]+/)) if (w.length >= 4) vocabulary.set(w, (vocabulary.get(w) ?? 0) + 1);
    const fixed = words.map((w) => {
      if (w.length < 4 || vocabulary.has(w)) return w;
      let best = "";
      let score = 3;
      for (const [v, n] of vocabulary) {
        const d = apart(w, v);
        if (d < score || (d === score && n > (vocabulary.get(best) ?? 0))) {
          best = v;
          score = d;
        }
      }
      return best && score <= (w.length >= 6 ? 2 : 1) ? best : w;
    });
    if (fixed.join(" ") !== words.join(" ")) {
      hits = find(fixed);
      if (hits.length > 0) {
        spelled = fixed.join(" ");
        asked = spelled;
      }
    }
  }
  if (hits.length === 0) return `No entry mentions "${phrase}". Try one word of it, or the item's name as the entries spell it.`;
  if (!spelled) phrase = asked;
  // "Entries from Burger Palace this month" listed three years of them (28 December 2026).
  if (within) {
    const inside = hits.filter((t) => t.date >= within.from && t.date <= within.to);
    if (inside.length === 0) {
      const newest = hits.reduce((a, b) => (b.date > a.date || (b.date === a.date && b.recordNumber > a.recordNumber) ? b : a));
      return `**No entry mentions "${phrase}" in that time (${within.when}).** ${hits.length === 1 ? "There is one in all" : `There are ${hits.length} in all, the newest`}:\n\n${entryLine(newest)}`;
    }
    hits = inside;
  }
  const money = (c: Centavos): string => `PHP ${formatMoney(c).replace(/^[−-]?₱/, "")}`;
  const came: Centavos = hits.reduce((s, t) => s + incomeOf(t), 0);
  const went: Centavos = hits.reduce((s, t) => s + costOf(t), 0);
  const sorted = [...hits].sort((a, b) => b.date.localeCompare(a.date) || b.recordNumber - a.recordNumber);
  const first = sorted[sorted.length - 1]!;
  const shown = sorted.slice(0, 8);
  const head = `**${hits.length} ${hits.length === 1 ? "entry mentions" : "entries mention"} "${phrase}"**${spelled ? ` (searched as "${spelled}", the way the entries spell it)` : ""}, ${hits.length === 1 ? `on ${formatMedium(first.date)}` : `from ${formatMedium(first.date)} to ${formatMedium(sorted[0]!.date)}`}.`;
  const sums = [came > 0 ? `came in **${money(came)}**` : "", went > 0 ? `went out as spending **${money(went)}**` : ""].filter(Boolean).join(", ");
  return [
    head,
    sums ? `In all, ${sums}.` : "",
    "",
    hits.length > shown.length ? `The newest ${shown.length}:` : "",
    ...shown.map(entryLine),
    hits.length > shown.length ? `\nThe Database screen lists all ${hits.length} when you search "${phrase}" there.` : "",
  ]
    .filter((l, i, all) => l !== "" || (i > 0 && all[i - 1] !== ""))
    .join("\n")
    .trim();
}
