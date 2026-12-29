/**
 * "How much do I owe?", "When is my Maya Credit due?", "How much does Father
 * owe me?": worked out by the app from the lines themselves, as safe to
 * spend is. All three fell to the month's summary when the model was away
 * (19 October 2026 audit), and with it they were left to the model's sums.
 */
import { namesPerson } from "./behalfFor";
import { sideAsked } from "./debtWords";
import { debtDue, positionsOf, type Debt } from "./debt";
import { formatMedium } from "./dates";
import { formatMoney, type Centavos } from "./money";
import type { IsoDate, Transaction } from "./types";

export interface DebtAsk {
  /** The line named, or null for all of them. */
  readonly debt: Debt | null;
  /** The words asked, for what to lead with. */
  readonly said?: string;
  /** Its movements asked for, as the Debt screen's history lists them: "show maya credit history". */
  readonly history?: boolean;
}

/*
 * A line's history asked for (21 December 2026 sweep): "show maya credit
 * history" went to the model, and with none ended "The AI model is not
 * working". Only with a line named: every row is the Database's.
 */
const HISTORY = /\b(?:history|movements?|transactions?|entries|records?|activity|kasaysayan)\b/i;
const SHOWS = /^\s*(?:please\s+|pls\s+|can\s+you\s+|could\s+you\s+)?(?:show|see|view|list|open|display|give|pull\s+up|check)\b|\?\s*$|^\s*(?:what|which|where)\b/i;

const ASKS =
  /\b(?:how much|magkano|ilan)\b[^?.!]*\b(?:owe|owes|owed|utang|debt|debts|due|hold(?:ing)?|held)\b|\bwho\s+(?:owes|still owes)\b|\bwhen\b[^?.!]*\b(?:due|pay|bayad)\b|\b(?:do|does|am)\s+(?:i|he|she|they|\w+)\s+(?:still\s+)?(?:owe|in debt)\b|\b(?:my|all my)\s+(?:debts?|utang|loans?)\b|^\s*(?:show|list)\s+(?:all\s+)?(?:debts|loans)\b|\butang\s+ko\b|\bnext\s+(?:due|payment)\b/i;

/** A debt question, never an entry: no figure, and asked rather than told. */
// "What's my balance on Maya Credit?": a debt's balance, only when a debt is named (27 October 2026 sweep).
const BALANCE_ON = /\b(?:balance|outstanding|natitira)\b[^?.!]{0,12}\b(?:on|of|for|sa|ng)\b|\b(?:how\s+much\s+is\s+left|what'?s\s+left)\s+(?:on|of|to\s+pay\s+on)\b/i;

const HAS_LOAN = /\b(?:i\s+have|i've\s+got|i\s+got|i\s+still\s+have|may)\s+(?:a\s+|an\s+|some\s+|pa\s*(?:ng|akong)?\s+|akong\s+)?(?:loans?|debts?|utang|balance|credit)\s+(?:(?:ako|ko|pa)\s+)?(?:in|on|with|from|at|to|sa)\b/i;

export function readDebtAsk(said: string, debts: readonly Debt[]): DebtAsk | null {
  // "And what do I owe" asks it the same way "what do I owe" does.
  const t = said.trim().replace(/^(?:(?:and|so|but|then|ok(?:ay)?|also)\s*,?\s+)+(?=(?:how|what|who|when|which|magkano|kailan|sino)\b)/i, "");
  const byBalance = !ASKS.test(t) && BALANCE_ON.test(t);
  /*
   * "pay off my maya credit", with no figure and no later day: what is owed
   * on it, so the payment can be said or nothing is due. It got the month's
   * summary when Maya Credit was paid off (3 November 2026 replay). A later
   * day ("next month") is a plan, read elsewhere.
   */
  const payOff = /^\s*(?:please\s+|pls\s+)?(?:pay\s+off|settle)\s+(?:my\s+|the\s+)?/i.test(t) && !/\b(?:next|tomorrow|later|on|by|in|before|until|plan|will)\b/i.test(t);
  const history = HISTORY.test(t) && SHOWS.test(t);
  /** "How much of Mom's money do I still have": an On behalf line of theirs, never the wallets. */
  const theirs = /^\s*(?:how|what|do|magkano)\b/i.test(t) && /\bmoney\b|\bpera\b/i.test(t) && /\b(?:have|hold|holding|left|with\s+me|keep|keeping|natira|hawak)\b/i.test(t)
    ? (debts.filter((d) => !d.archived && d.form === "pass-through" && namesPerson(t, d.counterparty.trim() || d.name)).sort((a, b) => Number(b.kind === "payable") - Number(a.kind === "payable"))[0] ?? null)
    : null;
  if (theirs && !/\d/.test(t)) return { debt: theirs, said: t };
  if ((!ASKS.test(t) && !byBalance && !HAS_LOAN.test(t) && !payOff && !history) || /\d/.test(t)) return null;
  // "I owe Ana, she lent it to me" tells; a question asks.
  const asked = /\?\s*$/.test(t) || /^\s*(?:how|what|when|who|which|do|does|is|am|magkano|ilan|kailan|sino|may)\b/i.test(t) ||
    // "Show my debts", "list my loans": asked with a verb, and nothing else in it (22 December 2026 sweep).
    /^\s*(?:please\s+|pls\s+|can\s+you\s+)?(?:show|list|view|see|display|check)\s+(?:me\s+)?(?:all\s+)?(?:my\s+|the\s+)?(?:debts?|utang|loans?)\s*[.!]*\s*$/i.test(t);
  /*
   * "I have loan in maya credit", with no figure: told, but nothing to add,
   * and what it holds is what they want to see (owner's chat, 1 November
   * 2026: it got the month's summary). Only with a line named.
   */
  const hasOne = HAS_LOAN.test(t);
  if (!asked && !hasOne && !payOff && !history) return null;
  // Someone with a line on each side: the side asked about.
  const side = sideAsked(t);
  const named = [...debts]
    .filter((d) => !d.archived || /\barchived\b/i.test(t))
    .sort((a, b) => b.name.length - a.name.length || Number(b.kind === side) - Number(a.kind === side))
    .find((d) =>
      [d.name.trim(), d.counterparty.trim()]
        .filter((w) => w.length >= 3)
        .some((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(t)),
    );
  if ((byBalance || (hasOne && !asked) || payOff || (history && !ASKS.test(t))) && !named) return null;
  return { debt: named ?? null, said: t, ...(history && named ? { history: true } : {}) };
}

export function debtAnswer(ask: DebtAsk, debts: readonly Debt[], transactions: readonly Transaction[], asOf: IsoDate): string {
  const money = (c: Centavos): string => formatMoney(c).replace(/^([−-]?)₱/, "$1PHP ");
  const lines = positionsOf(ask.debt ? [ask.debt] : debts.filter((d) => !d.archived), transactions, asOf);
  const who = (d: Debt): string => d.counterparty.trim() || d.name;
  const describe = (p: (typeof lines)[number]): string => {
    const d = p.debt;
    const owed = p.outstanding;
    if (d.form === "pass-through") {
      if (owed === 0) return `${who(d)}: nothing open, settled.`;
      if (d.kind === "receivable") return owed > 0 ? `${who(d)} owes you ${money(owed)} for what you paid for them.` : `${who(d)} gave you ${money(-owed)} more than you paid for them.`;
      return owed > 0 ? `You hold ${money(owed)} of ${who(d)}'s money, theirs to pass on.` : `You passed on ${money(-owed)} more than you held for ${who(d)}.`;
    }
    if (d.kind === "receivable") return owed > 0 ? `${who(d)} owes you ${money(owed)}.` : `${who(d)} owes you nothing.`;
    if (owed <= 0) return `${d.name}: you owe nothing, paid off.`;
    const due = debtDue(p, transactions, asOf);
    const when =
      due.nextDue && due.daysToDue !== undefined
        ? due.daysToDue < 0
          ? ` ${money(due.amountDue)} was due ${formatMedium(due.nextDue)}, ${-due.daysToDue} ${due.daysToDue === -1 ? "day" : "days"} late.`
          : due.daysToDue === 0
            ? ` ${money(due.amountDue)} is due today.`
            : ` Next due ${formatMedium(due.nextDue)}, in ${due.daysToDue} ${due.daysToDue === 1 ? "day" : "days"}: ${money(due.amountDue)}.`
        : " No due date is set for it.";
    const charged = p.charged > 0 ? ` That includes ${money(p.charged)} of fees and interest the lender added.` : "";
    return `You owe ${d.name} ${money(owed)}.${when}${charged}`;
  };
  /*
   * Money paid or held on someone's behalf, this year, movement by movement,
   * when that line is the one asked about. "How much of my own money went to
   * Globe Postpaid this year, and does my father still owe me anything?" was
   * handed "Father: nothing open, settled." alone, and the answer called
   * two of the payments the owner's own money, taking them for never paid
   * back, though he had paid back every one (10 November 2026).
   */
  const movements = (d: Debt): string => {
    if (d.form !== "pass-through") return "";
    const year = asOf.slice(0, 4);
    const rows = transactions.filter((t) => t.debtId === d.id && t.date.slice(0, 4) === year && t.date <= asOf).sort((a, b) => a.date.localeCompare(b.date));
    if (rows.length === 0) return "";
    const out = rows.filter((t) => t.debtEffect === "lend" || t.debtEffect === "draw");
    const back = rows.filter((t) => t.debtEffect === "collect" || t.debtEffect === "repay");
    const sum = (rs: readonly Transaction[]): Centavos => rs.reduce((s, t) => s + t.amount, 0);
    // The fee to send it is the owner's own, never part of what was theirs: ₱510.00 "passed on" of the ₱500.00 received (29 December 2026).
    const fees = rows.reduce((s, t) => s + t.fee, 0);
    const list = (rs: readonly Transaction[]): string => (rs.length > 0 ? ` (${rs.map((t) => `${money(t.amount)} on ${formatMedium(t.date)}`).join(", ")})` : "");
    const gone = sum(out) - sum(back);
    const notes = `${fees > 0 ? ` The ${money(fees)} of fees to send it was yours.` : ""}${d.notes.trim() ? ` What the line is for: ${d.notes.trim()}` : ""}`;
    return d.kind === "receivable"
      ? ` In ${year} you paid ${money(sum(out))} for ${who(d)}${list(out)}, and ${who(d)} gave back ${money(sum(back))}${list(back)}. ${gone <= 0 ? "So none of it was your own money in the end: everything you paid for them came back." : `So ${money(gone)} of your own money is still out, theirs to give back.`}${notes}`
      : ` In ${year} you received ${money(sum(out))} for ${who(d)}${list(out)}, and passed on ${money(sum(back))}${list(back)}.${notes}`;
  };
  if (ask.debt && ask.history) {
    // The Debt screen's history, newest first: what each did, as the Add form names it.
    const d = ask.debt;
    const payable = d.kind === "payable";
    const held = d.form === "pass-through";
    const did: Readonly<Record<string, string>> = {
      draw: held ? (payable ? "Received for them" : "Paid for them") : "Borrowed",
      charge: "Charge added",
      repay: held ? (payable ? "Given to them" : "Paid you back") : "Paid",
      interest: "Interest only",
      fee: "Fee",
      writeoff: held ? (payable ? "Kept as yours" : "Let it go") : payable ? "Waived" : "Given up",
      lend: held ? "Paid for them" : "Lent",
      collect: held ? "Paid you back" : "Paid back",
    };
    const rows = transactions.filter((t) => t.debtId === d.id && t.date <= asOf).sort((a, b) => b.date.localeCompare(a.date) || b.recordNumber - a.recordNumber);
    const shown = rows.slice(0, 10).map((t) => `${formatMedium(t.date)}: ${did[t.debtEffect ?? ""] ?? "Movement"} ${money(t.total)} (#${String(t.recordNumber).padStart(4, "0")})`);
    const more = rows.length > shown.length ? ` ${rows.length - shown.length} older ${rows.length - shown.length === 1 ? "one is" : "ones are"} on the Debt screen, under ${d.name}.` : "";
    return rows.length === 0
      ? `${describe(lines[0]!)} Nothing has been entered on ${d.name} yet: Record borrowing on the Debt screen, or tell me here, adds the first.`
      : `${describe(lines[0]!)} Its ${rows.length === 1 ? "one movement" : `${Math.min(rows.length, 10)} latest movements`}, newest first: ${shown.join("; ")}.${more}`;
  }
  if (ask.debt) {
    const d = ask.debt;
    const side = sideAsked(ask.said ?? "");
    /*
     * Every open line with that name. Someone can have what they owe, what is
     * owed to them, and money on their behalf, each on its own line: "how much
     * do I owe Ana" gave what Ana owes, and "Mom: nothing open" stood for a
     * settled On behalf line beside an open debt (24 December 2026).
     */
    const others = debts.filter((x) => x.id !== d.id && !x.archived && x.name.trim().toLowerCase() === d.name.trim().toLowerCase());
    const open = [lines[0]!, ...positionsOf(others, transactions, asOf)].filter((p) => p.outstanding !== 0);
    const [first] = open;
    if (!first) return `${describe(lines[0]!)}${movements(d)}`;
    if (open.length === 1) {
      // Asked of the side there is nothing on: that first, then how it stands.
      const turned = side !== null && side !== first.debt.kind && first.debt.form !== "pass-through" && first.outstanding > 0;
      if (turned) return `**${side === "payable" ? `You owe ${d.name} nothing` : `${d.name} owes you nothing`}.** It is the other way round: ${describe(first).replace(/^You /, "you ")}`;
      return `${describe(first)}${movements(first.debt)}`;
    }
    const all = [...open].sort((x, y) => Number(y.debt.kind === side) - Number(x.debt.kind === side)).map(describe).join(" ");
    // Money on their behalf is never set against a debt: it is not the owner's to spend.
    if (open.some((p) => p.debt.form === "pass-through")) return `${all} These are kept apart.`;
    const sum = (kind: Debt["kind"]): Centavos => open.filter((p) => p.debt.kind === kind).reduce((s, p) => s + p.outstanding, 0);
    const [theirs, yours] = [sum("receivable"), sum("payable")];
    const net = theirs - yours;
    if (theirs > 0 && yours > 0)
      return `${all} They are two lines, kept apart. ${net === 0 ? "Set against each other, they come out even." : `Set against each other, ${net > 0 ? `${d.name} owes you` : `you owe ${d.name}`} ${money(Math.abs(net))}.`}`;
    return `${all} That is **${money(theirs + yours)}** in all.`;
  }
  if (lines.length === 0) return "There are no debt or On behalf lines yet. The Debt screen adds one.";
  const youOwe = lines.filter((p) => p.debt.form !== "pass-through" && p.debt.kind === "payable").reduce((s, p) => s + Math.max(0, p.outstanding), 0);
  const owedYou = lines.filter((p) => p.debt.kind === "receivable").reduce((s, p) => s + Math.max(0, p.outstanding), 0);
  const held = lines.filter((p) => p.debt.form === "pass-through" && p.debt.kind === "payable").reduce((s, p) => s + Math.max(0, p.outstanding), 0);
  const open = lines.filter((p) => p.outstanding !== 0);
  // Led by what was asked: "how much do I hold for others" was answered "You owe PHP 0.00".
  const lead = /\b(?:hold|holding|held)\b/i.test(ask.said ?? "")
    ? `You hold **${money(held)}** for others${youOwe > 0 ? `; you owe ${money(youOwe)}` : ""}${owedYou > 0 ? `; owed to you: ${money(owedYou)}` : ""}.`
    : `You owe **${money(youOwe)}** in all${owedYou > 0 ? `; owed to you: ${money(owedYou)}` : ""}${held > 0 ? `; held for others: ${money(held)}` : ""}.`;
  // "Who owes me money?" is about the people, so what the owner owes is one line at the end, not the first five.
  const theirs = /\bowes?\s+me\b|\bowed\s+to\s+me\b|\bwho\s+owes\b/i.test(ask.said ?? "");
  if (theirs) {
    const owing = open.filter((p) => (p.debt.kind === "receivable") === p.outstanding > 0);
    if (owing.length === 0) return `Nobody owes you anything right now.${youOwe > 0 ? ` You owe ${money(youOwe)} in all.` : ""}`;
    return [
      ...(owing.length > 1 ? [`**${money(owedYou)}** in all, from ${owing.length} people.`] : []),
      ...owing.map(describe),
      ...(youOwe > 0 ? [`You owe ${money(youOwe)} yourself.`] : []),
    ].join(" ");
  }
  // One line and nothing else: its own sentence says it all ("You owe 500 in all. You owe Bank Loan 500." said it twice).
  if (open.length === 1 && youOwe > 0 && open[0]!.outstanding === youOwe && !/\b(?:hold|holding|held)\b/i.test(ask.said ?? "")) return describe(open[0]!);
  return [
    lead,
    ...(open.length > 0 ? open.map(describe) : ["Every debt is at PHP 0.00."]),
  ].join(" ");
}
