/**
 * Changes said of entries by number that no single new value describes:
 * "swap the amounts of #0045 and #0046", "#0044 is the wrong way round",
 * "add 10% service charge to #0046".
 *
 * Asked for on 22 December 2026 ("Finish all like all"). Each one ends in the
 * edit card, checked the way the form checks an edit, and saves nothing by
 * itself. Two entries swap one thing at a time, and which thing is asked when
 * it is not said: guessing between their amounts and their days would change
 * the wrong balance.
 */
import { changeRow, type EditPlan, type EntryChange } from "./chatChanges";
import type { Debt } from "./debt";
import { entryNumber } from "./entryWords";
import { checkDraft, notEditable, transactionToDraft } from "./entry";
import { entryDay, recordNumbersIn } from "./ledgerList";
import { formatMoney, type Centavos } from "./money";
import { readMoney } from "./proposal";
import type { ReferenceLists, Transaction } from "./types";

export type SwapField = "amount" | "date" | "wallet" | "item" | "description";

export type RowsAsk =
  | { readonly kind: "swap"; readonly a: number; readonly b: number; readonly field: SwapField | "place" | null }
  /** A transfer's two sides, the other way round. `from` and `to` when they were said. */
  | { readonly kind: "flip"; readonly n: number; readonly from?: string | undefined; readonly to?: string | undefined }
  /** A percentage or a figure put on, or taken off, a saved amount. */
  | { readonly kind: "adjust"; readonly n: number; readonly sign: 1 | -1; readonly rate?: number | undefined; readonly amount?: Centavos | undefined; readonly what: string };

const FIELDS: readonly (readonly [RegExp, SwapField | "place"])[] = [
  [/\b(?:amounts?|prices?|figures?|totals?|costs?|values?|halaga)\b/i, "amount"],
  [/\b(?:dates?|days?|petsa)\b/i, "date"],
  [/\b(?:wallets?|accounts?|pitaka)\b/i, "wallet"],
  [/\b(?:categor(?:y|ies)|kinds?|types?|items?)\b/i, "item"],
  [/\b(?:descriptions?|names?|notes?)\b/i, "description"],
  [/\b(?:places?|positions?|orders?|numbers?)\b/i, "place"],
];
const fieldIn = (t: string): SwapField | "place" | null => FIELDS.find(([re]) => re.test(t))?.[1] ?? null;

const SWAP = /\b(?:swap|switch|exchange|interchange|trade|pagpalitin|ipagpalit)\b/i;
const MIXED = /\b(?:mixed\s+up|got\s+.{0,20}\s*(?:mixed|swapped)|are\s+swapped|were\s+swapped|baligtad)\b/i;
const FLIP = /\b(?:reverse|flip|invert|backwards?|wrong\s+way(?:\s+(?:round|around))?|other\s+way(?:\s+(?:round|around))?|baligtarin|baligtad)\b/i;
const QUESTION = /^\s*(?:what|which|why|how|when|where|did|does|do|is|are|was|were|if|should|would)\b|\bwhat\s+if\b/i;

/** The question asked when what to swap was not said, so "the amounts" after it is the answer. */
const ASKED = /^Swap what between #(\d+) and #(\d+)\?/;

export function readRowsAsk(said: string, lastAnswer: string | null, accounts: readonly string[]): RowsAsk | null {
  const t = said.trim();
  if (!t || t.length > 160 || QUESTION.test(t)) return null;

  const asked = lastAnswer ? ASKED.exec(lastAnswer) : null;
  if (asked && t.split(/\s+/).length <= 5 && !/\d/.test(t)) {
    const field = fieldIn(t);
    if (field) return { kind: "swap", a: Number(asked[1]), b: Number(asked[2]), field };
  }

  const numbers = recordNumbersIn(t);
  if (numbers.length === 2 && (SWAP.test(t) || MIXED.test(t))) {
    // "the numbers 44 and 45" names them; it does not ask for their numbers to change.
    const words = t.replace(/#\s*\d+/g, " ").replace(/\b(?:entr(?:y|ies)|records?|transactions?)\s+(?:nos?\.?|numbers?)\b/gi, " ");
    return { kind: "swap", a: numbers[0]!, b: numbers[1]!, field: fieldIn(words) };
  }
  if (numbers.length !== 1) return null;
  const n = numbers[0]!;

  const adjust =
    /\b(?:add|plus|put|charge|include|dagdag(?:an)?)\b/i.test(t) ? 1 : /\b(?:take|deduct|subtract|minus|less|bawas(?:an)?)\b/i.test(t) ? -1 : 0;
  if (adjust !== 0) {
    const without = t.replace(/#\s*\d+/g, " ").replace(/\b(?:entry|record|transaction)\s+(?:no\.?\s*|number\s*)?\d+/gi, " ");
    const m = /^\s*(?:please\s+|pls\s+|can\s+you\s+)?(?:add|plus|put|charge|include|take|deduct|subtract|minus|less|dagdag(?:an)?|bawas(?:an)?)\s+(?:an?\s+|another\s+|the\s+)?(?:(\d{1,2}(?:\.\d)?)\s*%|(?:₱|php\s*)?(\d[\d,]*(?:\.\d{1,2})?)(?:\s*pesos?)?)\s*(?:of\s+)?(service\s+charge|tip|vat|tax|discount|off)?\s*(?:(?:to|on|onto|from|off|for|in|sa)\s*)?(?:the\s+)?(?:amount\s*(?:of|on)?)?\s*[.!]*\s*$/i.exec(without);
    if (m && (m[1] || m[2])) {
      const what = (m[3] ?? "").toLowerCase().replace(/^off$/, "discount");
      const sign = what === "discount" ? -1 : adjust;
      if (m[1]) {
        const rate = Math.round(Number(m[1]) * 10);
        return rate > 0 ? { kind: "adjust", n, sign, rate, what } : null;
      }
      const amount = readMoney(m[2] ?? "");
      return amount ? { kind: "adjust", n, sign, amount, what } : null;
    }
  }

  if (FLIP.test(t) || (SWAP.test(t) && /\b(?:wallets?|accounts?|sides?|from\s+and\s+to|direction)\b/i.test(t))) {
    const names = [...accounts].sort((x, y) => y.length - x.length).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    const sides = names.length > 0 ? new RegExp(`\\bfrom\\s+(${names.join("|")})\\s+(?:to|into|papunta\\s+sa)\\s+(${names.join("|")})\\b`, "i").exec(t) : null;
    const own = (w: string | undefined): string | undefined => accounts.find((x) => x.toLowerCase() === w?.toLowerCase());
    return { kind: "flip", n, ...(sides ? { from: own(sides[1]), to: own(sides[2]) } : {}) };
  }
  return null;
}

export type RowsPlan = { readonly say: string } | { readonly plan: EditPlan; readonly title: string; readonly note: string };

const FIELD_WORDS: Record<SwapField, string> = { amount: "amounts", date: "dates", wallet: "wallets", item: "categories", description: "descriptions" };
const walletOf = (t: Transaction): string => t.fromWallet || t.toWallet;

/** What swapping would change on one row, or null when it has nothing of the kind. */
function given(field: SwapField, from: Transaction, to: Transaction): EntryChange | null {
  if (field === "amount") return { amount: from.amount };
  if (field === "date") return { date: from.date };
  if (field === "item") return from.item.trim() ? { item: from.item } : null;
  if (field === "description") return { description: from.description };
  return walletOf(from) && to.type !== "Transfer" && from.type !== "Transfer" ? { wallet: { to: walletOf(from) } } : null;
}

const same = (field: SwapField, a: Transaction, b: Transaction): boolean =>
  field === "amount" ? a.amount === b.amount : field === "date" ? a.date === b.date : field === "item" ? a.item === b.item : field === "description" ? a.description === b.description : walletOf(a) === walletOf(b);

const shown = (field: SwapField, t: Transaction): string =>
  field === "amount" ? formatMoney(t.amount) : field === "date" ? entryDay(t.date) : field === "item" ? t.item || "none" : field === "description" ? (t.description ? `"${t.description}"` : "none") : walletOf(t);

/** The card for it, or what to say when there is none to make. */
export function rowsPlan(ask: RowsAsk, transactions: readonly Transaction[], reference: ReferenceLists, debts: readonly Debt[]): RowsPlan {
  const find = (n: number): Transaction | undefined => transactions.find((t) => t.recordNumber === n);
  const no = (n: number): string => `#${String(n).padStart(4, "0")}`;
  const missing = (ask.kind === "swap" ? [ask.a, ask.b] : [ask.n]).filter((n) => !find(n));
  if (missing.length > 0) return { say: `${missing.map(no).join(" and ")} ${missing.length === 1 ? "is" : "are"} not in the ledger. Check the number on Database, or say what the entry was for.` };

  if (ask.kind === "swap") {
    const a = find(ask.a)!;
    const b = find(ask.b)!;
    if (a.id === b.id) return { say: `${no(ask.a)} is one entry, and a swap needs two.` };
    if (ask.field === "place") return { say: `Numbers stay with their entries, so ${no(ask.a)} and ${no(ask.b)} cannot trade them. The order on Database follows the date: say "swap the dates of ${no(ask.a)} and ${no(ask.b)}" for that.` };
    const fields = (Object.keys(FIELD_WORDS) as SwapField[]).filter((f) => !same(f, a, b) && given(f, a, b) !== null && given(f, b, a) !== null);
    const field = ask.field;
    if (field === null) {
      if (fields.length === 0) return { say: `${no(ask.a)} and ${no(ask.b)} have nothing that can be swapped: they already read the same, or one is a transfer and the other is not.` };
      return { say: `Swap what between ${no(ask.a)} and ${no(ask.b)}?\n${fields.map((f) => `- The ${FIELD_WORDS[f]}: ${shown(f, a)} and ${shown(f, b)}`).join("\n")}\n\nSay which one, like "the ${FIELD_WORDS[fields[0]!]}", and I make the card.` };
    }
    if (same(field, a, b)) return { say: `${no(ask.a)} and ${no(ask.b)} already have the same ${FIELD_WORDS[field].replace(/ies$/, "y").replace(/s$/, "")}: ${shown(field, a)}. There is nothing to swap.` };
    const toA = given(field, b, a);
    const toB = given(field, a, b);
    if (!toA || !toB) return { say: field === "wallet" ? `One of them is a transfer, which has two wallets. Say which side to change, like "change the wallet of ${no(ask.a)} to ${walletOf(b) || "Cash"}".` : `One of them has no ${FIELD_WORDS[field].replace(/ies$/, "y").replace(/s$/, "")} to give the other.` };
    const others = [
      { row: a, result: changeRow(a, toA, transactions, reference, debts) },
      { row: b, result: changeRow(b, toB, transactions, reference, debts) },
    ];
    // Half a swap is a wrong entry: both change, or neither does.
    const refused = others.flatMap((o) => ("reason" in o.result ? [`${entryNumber(o.row)}: ${o.result.reason}`] : []));
    if (refused.length > 0) return { say: `Not swapped, because both have to change together. ${refused.join(" ")}` };
    return {
      plan: { rows: others.map((o) => ({ before: o.row, after: o.result as Transaction })), refused: [] },
      title: `Swap the ${FIELD_WORDS[field]} of ${no(ask.a)} and ${no(ask.b)}`,
      note: "Both change together. Everything else on them stays.",
    };
  }

  const row = find(ask.n)!;
  if (ask.kind === "flip") {
    if (row.type !== "Transfer" || !row.fromWallet || !row.toWallet) {
      return { say: `${no(ask.n)} is ${row.type === "Transfer" ? "money sent out of your accounts" : row.type.toLowerCase()}, so it has one wallet and no second side to turn around. To change the wallet, say "change ${no(ask.n)} to" and its name. To take the entry out, say "delete ${no(ask.n)}".` };
    }
    const from = ask.from ?? row.toWallet;
    const to = ask.to ?? row.fromWallet;
    if (from === row.fromWallet && to === row.toWallet) return { say: `${no(ask.n)} already goes from ${from} to ${to}. There is nothing to turn around.` };
    if (from === to) return { say: `That would move money from ${from} to itself. Name two different accounts.` };
    const locked = notEditable(row);
    if (locked) return { say: locked };
    const after: Transaction = { ...row, fromWallet: from, toWallet: to };
    const check = checkDraft(transactionToDraft(after), transactions.filter((t) => t.id !== row.id), reference, debts, after.date);
    if (!check.ok) return { say: `${no(ask.n)} cannot go that way: ${check.errors.map((e) => e.message).join(" ")}` };
    return {
      plan: { rows: [{ before: row, after }], refused: [] },
      title: `Turn ${no(ask.n)} around`,
      note: `${formatMoney(row.amount)} goes from ${from} to ${to}.${row.fee > 0 ? ` The ${formatMoney(row.fee)} fee now comes out of ${from}.` : ""}`,
    };
  }

  const by = ask.rate !== undefined ? Math.round((row.amount * ask.rate) / 1000) : (ask.amount ?? 0);
  const next = row.amount + ask.sign * by;
  if (next <= 0) return { say: `Taking ${formatMoney(by)} off ${no(ask.n)} leaves nothing of its ${formatMoney(row.amount)}. To take the entry out, say "delete ${no(ask.n)}".` };
  const result = changeRow(row, { amount: next }, transactions, reference, debts);
  if ("reason" in result) return { say: `${no(ask.n)} was not changed. ${result.reason}` };
  const part = ask.rate !== undefined ? `${ask.rate % 10 === 0 ? ask.rate / 10 : (ask.rate / 10).toFixed(1)}%${ask.what ? ` ${ask.what}` : ""} (${formatMoney(by)})` : `${formatMoney(by)}${ask.what ? ` ${ask.what}` : ""}`;
  return {
    plan: { rows: [{ before: row, after: result }], refused: [] },
    title: `Edit ${no(ask.n)}`,
    note: `${formatMoney(row.amount)} ${ask.sign > 0 ? "plus" : "less"} ${part} is ${formatMoney(next)}. Leave it if that was in the amount already.`,
  };
}
