/**
 * A message about one saved entry: "Ask about it" on its sheet, "explain
 * #0045", or "let me know about that" after one was shown.
 *
 * ── Why ────────────────────────────────────────────────────────────────────
 *
 * The owner pressed "Ask about it" on an entry and sent the words as they
 * came, "About #0045 (Food, ₱120.00, Aug 4, 2026):", with a chart above it.
 * The day in the brackets was read as a period for that chart, and "let me
 * know about that" after it drew another one (22 December 2026: "Too much
 * error"). An entry named by its number is what the message is about,
 * whatever is on screen, so it is read before anything looks for a chart, a
 * day or an amount in it.
 *
 * What is said is worked out here from the ledger. The assistant puts it in
 * its own words; with no assistant it is the answer.
 */
import { formatLong } from "./dates";
import { besideOthers, comparedWords, planPaidWith, savedWith } from "./entryStory";
import { entryNumber } from "./entryWords";
import { entryLine } from "./ledgerList";
import { formatMoney } from "./money";
import type { Debt } from "./debt";
import type { Plan } from "./planner";
import { costOf } from "./totals";
import type { Transaction } from "./types";

export type AboutEntry =
  /** Say what is known of these, answering `question` when there is one. */
  | { readonly kind: "explain"; readonly records: readonly number[]; readonly question: string; /** They asked for it to be checked: what the app's checks say is part of the answer. */ readonly checked?: true }
  /** Something to do with it: the same words, with its number where "it" was. */
  | { readonly kind: "rewrite"; readonly text: string };

const no = (n: number): string => `#${String(n).padStart(4, "0")}`;
const LEAD = String.raw`(?:(?:hi|hey|ok(?:ay)?|so|and|now|then|please|pls|also|like|just|can\s+you|could\s+you|would\s+you|i\s+want(?:\s+(?:you\s+)?to)?|i(?:'d|\s+would)\s+like\s+to)\b[\s,]*)*`;
/** The words that ask to be told about something, and nothing more. */
const TELL = String.raw`(?:let\s+me\s+know(?:\s+(?:more|everything|all))?(?:\s+(?:about|on))?|tell\s+me(?:\s+(?:more|everything|all))?(?:\s+(?:about|on))?|explain(?:\s+(?:to\s+me|me))?(?:\s+(?:about|more(?:\s+about)?))?|describe|(?:more|details?|info|information|the\s+story)(?:\s+(?:about|on|of))?|give\s+me\s+(?:more\s+)?(?:details?|info|information)(?:\s+(?:about|on|of))?|what\s+(?:is|was|about)|what'?s|how\s+about|about|know\s+(?:more\s+)?about)`;
/** "So I only spend 15 pesos?", "is that mine?": what of it was really theirs. */
const REALLY_MINE = /^(?:(?:did|do|does|is|was|are|were)\s+)?(?:i|it|that|this|the|my|only|just)\b.*\b(?:spen[dt]|spending|cost|lost|lose|mine|income|expense|gastos|nagastos)\b/i;
const ONLY = /\b(?:only|just|lang|really|actually|mine|technically|still)\b/i;
const OF_A_TIME = /\b(?:month|week|year|today|yesterday|day|days|budget|so\s+far|total|in\s+all|on\s+\w+|for\s+\w+|january|february|march|april|may|june|july|august|september|october|november|december)\b/i;
const DO = /^(?:delete|remove|bin|trash|erase|edit|change|make|move|switch|set|rename|update|fix|correct|duplicate|copy|repeat|add|log|record|restore|bring\s+back|put|mark|keep|split|undo|swap|cancel|refund)\b/i;
/** "Should be 150", "was from Wallet A": putting it right, said as a fact. */
const PUTS_RIGHT = /^(?:it\s+|that\s+|this\s+)?(?:should\s+(?:be|have\s+been)|was\s+(?:actually\s+|really\s+)?(?:from|paid\s+(?:with|from)|on)\b|is\s+(?:actually|really)\b|was\s+(?:actually|really)\b)/i;
const PRONOUN = /\b(?:it|that|this)(?:\s+(?:one|entry|record|transaction))?\b/i;
const ASKS = /^(?:is|are|was|were|does|do|did|has|have|had|what|what's|why|how|when|where|who|which|should|could|would|can|will|explain|tell|let|describe)\b/i;

/** "About #0045 (Food, ₱120.00, Aug 4, 2026): ", as "Ask about it" writes it. */
const SEEDED = /^\s*about\s+#\s*(\d{1,6})\s*(?:\((?:[^()]|\([^()]*\))*\))?\s*:\s*([\s\S]*)$/i;

/** What a message says about one entry or a few by number, or null when it is about something else. */
export function readAboutEntry(said: string): AboutEntry | null {
  const seeded = SEEDED.exec(said);
  if (seeded?.[1]) {
    const record = Number(seeded[1]);
    const rest = (seeded[2] ?? "").trim();
    const bare = rest.replace(new RegExp(`^${LEAD}`, "i"), "").trim();
    if (!/[a-z0-9]/i.test(bare)) return { kind: "explain", records: [record], question: "" };
    // Another entry named beside it: the message as it is, without the brackets.
    if (/#\s*\d/.test(bare)) return { kind: "rewrite", text: `${no(record)}: ${rest}` };
    if (PUTS_RIGHT.test(bare) && !/\?\s*$/.test(bare)) return { kind: "rewrite", text: `${no(record)} ${bare.replace(/^(?:it|that|this)\s+/i, "")}` };
    // "Can you delete it?" is asked for, not wondered about: its card still waits to be pressed.
    if (DO.test(bare)) {
      const verb = DO.exec(bare)?.[0] ?? "";
      const after = bare.slice(verb.length);
      return { kind: "rewrite", text: PRONOUN.test(after) ? `${verb}${after.replace(PRONOUN, no(record))}` : `${verb} ${no(record)}${after}` };
    }
    return { kind: "explain", records: [record], question: rest };
  }
  /*
   * "Can check the entry 1000", "look into entry 1000": that entry, looked at
   * and told (30 December 2026). It was answered "is not flagged", and "Like
   * look at it" after it went to the model with no entry at all.
   */
  const looked = new RegExp(String.raw`^${LEAD}(?:can\s+)?(?:check|look\s+(?:at|into|up)|inspect|read|go\s+(?:to|over))\s+(?:out\s+)?(?:(?:the|my|that|this)\s+)?(?:(?:entry|record|transaction)\s*(?:no\.?|number|num)?\s*#?|#)\s*(\d{1,6})(?:\s+(?:for\s+me|please|pls|po))*\s*[?.!]*$`, "i").exec(said.trim());
  if (looked?.[1]) return { kind: "explain", records: [Number(looked[1])], question: "", checked: true };
  const t = said.trim();
  if (!/#\s*\d/.test(t) || t.length > 120 || /\n/.test(t)) return null;
  // "Explain #0046 and #0045", "about #0046": the numbers and the asking, nothing else.
  const NUMBERS = String.raw`(?:(?:the|that|this|my)\s+)?(?:(?:entry|entries|record|records|transaction)\s+)?#\s*\d{1,6}(?:\s*(?:,|&|and|,\s*and)\s*(?:entry\s+)?#\s*\d{1,6}){0,4}`;
  // "So I only spend 15 pesos on #0045?", "is #0045 really mine?": what of it was theirs.
  const plainly = t.replace(new RegExp(`^${LEAD}`, "i"), "");
  if (/\?\s*$/.test(t) && !DO.test(plainly) && REALLY_MINE.test(plainly.replace(/#\s*\d+/, "that")) && ONLY.test(plainly) && [...t.matchAll(/#\s*\d/g)].length === 1) return { kind: "explain", records: [Number(/#\s*(\d{1,6})/.exec(t)![1])], question: t };
  const told = new RegExp(String.raw`^${LEAD}${TELL}\s+${NUMBERS}(?:\s+(?:all\s+)?(?:about|for|please|pls))*\s*[?.!]*$`, "i").test(t);
  if (!told) return null;
  const records = [...new Set([...t.matchAll(/#\s*(\d{1,6})/g)].map((m) => Number(m[1])))];
  return { kind: "explain", records, question: t };
}

/**
 * "Let me know about that", "why so high?", "is that normal?" straight after
 * one entry was shown or spoken of. Only when "that" can be nothing else: the
 * caller gives an entry only when it was the latest answer's one subject.
 */
export function asksAboutThat(said: string): boolean {
  const t = said.trim().replace(/[?.!\s]+$/, "");
  if (!t || t.length > 90 || t.split(/\s+/).length > 14 || /[\n#]/.test(t)) return false;
  const bare = t.replace(new RegExp(`^${LEAD}`, "i"), "").trim();
  if (DO.test(bare)) return false;
  // "Tell me more", "explain", "why?": nothing named, so it is what was just said.
  if (new RegExp(String.raw`^(?:${TELL}|why|why\s+(?:so|that|not)(?:\s+(?:high|much|low|expensive|big|cheap))?|what\s+for|what\s+happened)$`, "i").test(bare) && !/^(?:what\s+(?:is|was)|what'?s|how\s+about|about)$/i.test(bare)) return true;
  // "Which wallet?", "what day?", "how much?": one fact of it, with nothing else named (23 December 2026 sweep).
  if (/^(?:and\s+)?(?:(?:from\s+|in(?:to)?\s+|on\s+)?(?:which|what)\s+(?:wallet|account|card|day|date|category|kind|type)|when|how\s+much|magkano|kailan|saan(?:\s+galing)?|(?:from\s+)?where(?:\s+from)?)$/i.test(bare)) return true;
  if (REALLY_MINE.test(bare) && ONLY.test(bare) && !OF_A_TIME.test(bare) && t.split(/\s+/).length <= 10) return true;
  // "How much of it is my spending?": the part of it that was theirs.
  if (/^how\s+much\s+of\s+(?:it|that|this)\s+(?:is|was|did|do|went)\b/i.test(bare) && !OF_A_TIME.test(bare)) return true;
  // "Look at it", "check that one": the entry, told.
  if (/^(?:can\s+)?(?:check|look\s+(?:at|into)|see|view|open|inspect)\s+(?:it|that|this)(?:\s+(?:one|entry|record|transaction))?$/i.test(bare)) return true;
  if (/\bthat(?:'s|\s+is|\s+was)?\s+(?:all|it)\b/i.test(bare)) return false;
  // "What about the one before that?" is about its neighbour, never about it (followUps.ts; 23 December 2026 sweep).
  if (/\b(?:before|after)\s+(?:that|it|this)\b|\b(?:previous|prior|next)\s+(?:one|entry)\b/i.test(bare)) return false;
  if (new RegExp(String.raw`^${TELL}\s+(?:it|that|this)(?:\s+(?:one|entry|record|transaction))?(?:\s+(?:for|about|exactly|again|more))*$`, "i").test(bare)) return true;
  // A question with "it" or "that" standing alone, not "that trip" or "this month".
  return (
    ASKS.test(bare) &&
    /\b(?:it|that|this)\b(?:\s+(?:one|entry|record|transaction)\b)?(?=\s*(?:$|[,])|\s+(?:normal|usual|unusual|so|too|high|higher|low|lower|okay|ok|right|correct|wrong|for|from|about|expensive|cheap|again|counted|worth|necessary|needed|important|bad|good|really|more|less|than|compared?|a\s+(?:lot|waste|problem|mistake|duplicate|need|want|bill)|part|paid|recorded|saved|flagged|affect\w*|happen\w*|cost|come|go|compare|mean|count)\b)/i.test(bare)
  );
}

const share = (part: number, whole: number): string => {
  const pct = Math.round((part * 100) / whole);
  return pct === 0 ? "under 1%" : `${pct}%`;
};
const between = (a: string, b: string): number => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const daysWords = (n: number): string => (n === 0 ? "the same day" : n === 1 ? "1 day" : `${n} days`);

/** What one entry is, in one sentence: how the money moved, when, and what it was written as. */
function whatItIs(t: Transaction): string {
  const kind = t.item.trim();
  const from = t.fromWallet.trim();
  const to = t.toWallet.trim();
  const moved =
    t.type === "Revenue"
      ? `came in${to ? ` to ${to}` : ""}${kind ? ` as ${kind}` : ""}`
      : t.type === "Transfer"
        ? `${from && to ? `moved from ${from} to ${to}, still yours` : to ? `moved into ${to}` : `left ${from || "your accounts"}`}`
        : t.type === "Debt"
          ? `moved for a debt${from ? ` from ${from}` : ""}${to ? ` into ${to}` : ""}`
          : `went to ${kind || "something with no category yet"}${from ? ` from ${from}` : ""}`;
  const said = t.description.trim() && t.description.trim().toLowerCase() !== kind.toLowerCase() ? `, written as "${t.description.trim()}"` : "";
  return `**${formatMoney(t.total)} ${moved}** on ${formatLong(t.date)}${said}.${t.fee > 0 ? ` ${formatMoney(t.fee)} of it was the fee.` : ""}`;
}

/**
 * What an entry on a debt or On behalf line did, in full: what the money
 * was, the entries it goes with, and what of it is the owner's own spending.
 *
 * "So I only spend 15 pesos?", asked about someone else's money passed on
 * with a transfer fee (29 December 2026), had no answer: nothing here said
 * that the rest of it was never theirs.
 */
export function debtStory(t: Transaction, ledger: readonly Transaction[], debts: readonly Debt[]): string {
  const debt = t.debtId ? debts.find((d) => d.id === t.debtId) : undefined;
  if (!debt || !t.debtEffect) return "";
  const who = debt.name.trim() || debt.counterparty.trim() || "them";
  const others = ledger.filter((x) => x.debtId === t.debtId && x.id !== t.id && x.debtEffect);
  const near = (effect: string): Transaction | undefined =>
    others
      .filter((x) => x.debtEffect === effect && Math.abs(between(x.date, t.date)) <= 60)
      .sort((a, b) => Math.abs(a.amount - t.amount) - Math.abs(b.amount - t.amount) || Math.abs(between(a.date, t.date)) - Math.abs(between(b.date, t.date)))[0];
  const no_ = (x: Transaction): string => `${entryNumber(x)} (${formatMoney(x.amount)}, ${formatLong(x.date)}${x.toWallet || x.fromWallet ? `, ${x.toWallet ? `into ${x.toWallet}` : `from ${x.fromWallet}`}` : ""})`;
  const own = costOf(t);
  const fee = t.fee > 0 ? `The ${formatMoney(t.fee)} fee is yours, and it is the only spending in it.` : "None of it is your spending.";
  if (debt.form === "pass-through") {
    if (t.debtEffect === "draw") {
      const out = near("repay");
      return `It is ${who}'s money, held by you to pass on: it is in your wallet and it is not income. ${out ? `It was passed on with ${no_(out)}.` : "It has not been passed on yet, so it is not yours to spend."}`;
    }
    if (t.debtEffect === "repay") {
      const came = near("draw");
      const swapped = came && came.toWallet && t.fromWallet && came.toWallet !== t.fromWallet;
      return `It passed on ${who}'s money${came ? `, which came in with ${no_(came)}` : ""}. ${fee}${swapped ? ` You paid it from ${t.fromWallet} and theirs stayed in ${came.toWallet}, so that ${formatMoney(Math.min(t.amount, came.amount))} in ${came.toWallet} is now yours in place of what left ${t.fromWallet}.` : ""}`;
    }
    if (t.debtEffect === "lend") return `You paid it for ${who} with your own money, so they owe it to you. ${fee}${near("collect") ? ` It was paid back with ${no_(near("collect")!)}.` : " It has not been paid back yet."}`;
    if (t.debtEffect === "collect") return `${who} paid you back for something you paid for them, so it is not income.${near("lend") ? ` That was ${no_(near("lend")!)}.` : ""}`;
    return own > 0 ? `It was written off: ${formatMoney(own)} of it counts as your spending.` : "It was kept as yours, so it counts as income.";
  }
  const said: Record<string, string> = {
    draw: `You borrowed it on ${who}. It adds to what you owe and is not income.`,
    repay: `It paid down what you owe on ${who}. Paying a debt is not spending${t.fee > 0 ? `, but the ${formatMoney(t.fee)} fee is` : ""}.`,
    charge: `${who} added it to what you owe. It is spending on the day it was added.`,
    lend: `You lent it to ${who}. It is owed to you and is not spending${t.fee > 0 ? `, but the ${formatMoney(t.fee)} fee is` : ""}.`,
    collect: `${who} paid you back. It lowers what they owe you and is not income.`,
    interest: `It is the cost of borrowing on ${who}: spending, and it does not lower what you owe.`,
    writeoff: `It was written off, so it is no longer owed.`,
  };
  return said[t.debtEffect] ?? "";
}

export interface EntryFactsWith {
  readonly debts?: readonly Debt[] | undefined;
  readonly plans?: readonly Plan[] | undefined;
  /** What the app's checks found on it, in words, or "". */
  readonly flagged?: string | undefined;
}

/** Everything worth knowing about one entry, worked out from the ledger, its own line first so it can be pressed. */
export function entryFacts(t: Transaction, ledger: readonly Transaction[], with_: EntryFactsWith = {}): string {
  const out: string[] = [whatItIs(t)];
  const kind = t.item.trim();
  const onDebt = debtStory(t, ledger, with_.debts ?? []);
  if (onDebt) out.push(onDebt);
  if (t.type === "Spending" && kind && costOf(t) > 0) {
    out.push(comparedWords({ item: kind, amount: costOf(t), date: t.date, row: t }, ledger).replace(/\n\n/g, " ").replace(/\*\*/g, ""));
    const month = ledger.filter((x) => x.date.slice(0, 7) === t.date.slice(0, 7)).reduce((s, x) => s + costOf(x), 0);
    const day = ledger.filter((x) => x.date === t.date && costOf(x) > 0);
    const dayTotal = day.reduce((s, x) => s + costOf(x), 0);
    out.push(
      `It is ${share(costOf(t), month)} of the ${formatMoney(month)} spent that month${day.length > 1 ? `, and ${formatMoney(costOf(t))} of the ${formatMoney(dayTotal)} spent that day over ${day.length} entries` : ", and the only spending that day"}.`,
    );
  } else {
    const beside = besideOthers(t, ledger);
    if (beside) out.push(beside);
  }
  if (kind) {
    const before = ledger.filter((x) => x.id !== t.id && x.type === t.type && x.item === t.item && (x.date < t.date || (x.date === t.date && x.recordNumber < t.recordNumber))).sort((a, b) => b.date.localeCompare(a.date) || b.recordNumber - a.recordNumber)[0];
    if (before) {
      const gap = between(before.date, t.date);
      out.push(`The ${kind} entry before it is ${entryNumber(before)}, ${formatMoney(before.total)}, ${gap === 0 ? "on the same day" : `${daysWords(gap)} earlier`}.`);
    }
  }
  const plan = planPaidWith(t, with_.plans ?? []);
  if (plan) out.push(`It paid the plan "${plan.title}".`);
  const others = savedWith(t, ledger);
  if (others.length > 0) out.push(`Saved with it: ${others.map((x) => `${entryNumber(x)}, ${formatMoney(x.total)}`).join("; ")}.`);
  if (t.notes.trim()) out.push(`Its note says: ${t.notes.trim()}`);
  if (with_.flagged) out.push(`The app's checks: ${with_.flagged}`);
  return `${entryLine(t)}\n\n${out.join("\n\n")}`;
}
