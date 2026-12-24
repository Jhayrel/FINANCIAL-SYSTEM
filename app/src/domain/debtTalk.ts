/**
 * What else is asked about a debt, beyond what is owed: whether it is late,
 * whether it can be cleared now, how long it still takes, what was borrowed
 * and paid so far, and which one is the biggest.
 *
 * 23 December 2026 sweep: after "how much do I owe on Bank Loan", "when is it
 * due" listed every debt, "how much interest have I paid on it" added them all
 * up, "can I pay it off now" talked about buying something, and "is it late",
 * "which one is the biggest" and "how much did I borrow" had no answer without
 * a model.
 */
import { formatMedium } from "./dates";
import { debtDue, positionsOf, type Debt, type DebtPosition } from "./debt";
import { sideAsked } from "./debtWords";
import { inWhen, stretchIn, withoutStretch, type Stretch } from "./figureAsk";
import { formatMoney, type Centavos } from "./money";
import type { IsoDate, Transaction } from "./types";

export type DebtTalk =
  | { readonly kind: "payoff"; readonly debt: Debt }
  | { readonly kind: "until"; readonly debt: Debt }
  | { readonly kind: "late"; readonly debt: Debt | null }
  | { readonly kind: "so-far"; readonly debt: Debt; readonly what: "out" | "back"; readonly when: Stretch | null; /** Asked of the side they have no line on. */ readonly none?: true }
  | { readonly kind: "ranked"; readonly toMe: boolean; readonly least: boolean };

const esc = (w: string): string => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const LEAD = /^(?:(?:and|so|but|then|ok(?:ay)?|also|wait|hey|please|pls|e|eh)\s*,?\s+)+/i;
const flat = (said: string): string => said.trim().replace(/[’]/g, "'").replace(/\s+/g, " ").replace(/[?!.\s]+$/, "").replace(LEAD, "");

/** The debt a message names, by its own name or who it is with; the longest name wins. */
export function debtNamedIn(text: string, debts: readonly Debt[]): Debt | null {
  const at = (name: string): boolean => name.trim().length > 2 && new RegExp(String.raw`(?<![a-z0-9])${esc(name.trim()).replace(/\s+/g, "\\s+")}(?![a-z0-9])`, "i").test(text);
  // Someone with a line on each side is read by the side asked about: "how much do I owe Ana" is never what Ana owes.
  const side = sideAsked(text);
  const live = debts.filter((d) => !d.archived).sort((a, b) => b.name.length - a.name.length || Number(b.kind === side) - Number(a.kind === side));
  return live.find((d) => at(d.name)) ?? live.find((d) => at(d.counterparty)) ?? null;
}

const LATE = /\b(?:late|overdue|past\s+due|behind|delayed|missed)\b/i;
const CLEAR = /\b(?:pay\s*off|pay(?:ing)?\b.*\b(?:off|in\s+full|all\s+of\s+it|it\s+all|completely|fully)|clear|settle|close|finish(?:\s+paying)?|bayaran\s+(?:na|lahat))\b/i;

export function readDebtTalk(said: string, debts: readonly Debt[], asOf: IsoDate): DebtTalk | null {
  const t = flat(said);
  // A sum in it is a payment, a plan or a what-if: read elsewhere.
  if (!t || t.length > 110 || /\d/.test(withoutStretch(t))) return null;
  const debt = debtNamedIn(t, debts);
  const most = /\b(biggest|largest|highest|most|smallest|lowest|least)\b/i.exec(t)?.[1]?.toLowerCase();
  const least = most !== undefined && /^(?:smallest|lowest|least)$/.test(most);
  if (most && !debt) {
    if (/^who\s+(?:still\s+)?owes\s+me\s+(?:the\s+)?(?:most|least|biggest|smallest)$/i.test(t)) return { kind: "ranked", toMe: true, least };
    if (/^(?:which|what)(?:\s+(?:is|one|of|are))*\s+(?:my\s+|the\s+)?(?:debts?|loans?|utang|credits?)?\s*(?:is\s+|has\s+|are\s+)?(?:my\s+|the\s+)?(?:biggest|largest|highest|smallest|lowest)(?:\s+(?:debts?|loans?|utang))?(?:\s+(?:i\s+owe|i\s+have|right\s+now|now))?$/i.test(t) && /\b(?:debts?|loans?|utang|credits?|owe)\b/i.test(t)) return { kind: "ranked", toMe: false, least };
    if (/^(?:who|which(?:\s+(?:debt|loan|one))?|what)\s+do\s+i\s+owe\s+(?:the\s+)?(?:most|least)(?:\s+(?:to|on))?$/i.test(t)) return { kind: "ranked", toMe: false, least };
  }
  if (/^(?:is|are|am|was)\b/i.test(t) && LATE.test(t) && !/\b(?:bills?|subscriptions?|rent)\b/i.test(t)) {
    if (debt) return { kind: "late", debt };
    if (/\b(?:debts?|loans?|utang|payments?|credits?)\b/i.test(t)) return { kind: "late", debt: null };
  }
  // "Do I have any late payments on my debts", "which debts are overdue", "any late debt payments?".
  if (LATE.test(t) && /\b(?:debts?|loans?|utang|lenders?)\b/i.test(t) && !/\b(?:bills?|subscriptions?|rent)\b/i.test(t) && /^(?:do|have|did|which|what|any|may|show|list)\b/i.test(t)) return { kind: "late", debt };
  if (!debt) return null;
  if (debt.form === "pass-through") return null;
  /*
   * "Did Ana pay me this month", "have I paid Bank Loan yet": what is on
   * record, from the side asked about. Both were read as a payment to plan
   * ("How much will it cost to pay Ana?", 24 December 2026).
   */
  const paidYet = /^(?:did|has|have|does)\s+(i|we)?\b.*\b(?:pay|paid|repaid|repay|return(?:ed)?|gave|give|given|settled?)\b/i.exec(t);
  if (paidYet && !/\b(?:interest|fees?|bills?|enough|to\s+pay)\b/i.test(t) && (paidYet[1] || /\b(?:me|us|back)\b/i.test(t))) {
    const mine = Boolean(paidYet[1]);
    return { kind: "so-far", debt, what: "back", when: stretchIn(t, asOf), ...(mine === (debt.kind === "payable") ? {} : { none: true as const }) };
  }
  const soFar = /^(?:how\s+much|magkano|what)\b/i.test(t);
  if (/^(?:can|could|should|may)\s+i\b/i.test(t) && (CLEAR.test(t) || new RegExp(String.raw`^(?:can|could|should)\s+i\s+(?:already\s+|now\s+|just\s+)?pay\s+(?:back\s+)?(?:my\s+|the\s+)?${esc(debt.name)}(?:\s+(?:now|today|already|na|early))*$`, "i").test(t))) return { kind: "payoff", debt };
  if (/^(?:do\s+i\s+have|is\s+(?:my\s+money|it|this)|may)\b.*\benough\b/i.test(t) && /\b(?:pay|clear|settle|bayad)/i.test(t)) return { kind: "payoff", debt };
  if (soFar && /\b(?:to|need)\b/i.test(t) && CLEAR.test(t)) return { kind: "payoff", debt };
  if (/^(?:when|kailan)\b.*\b(?:paid(?:\s+(?:off|back|in\s+full))?|cleared|settled|finished?|done|over|matapos|tapos)\b/i.test(t) && /\b(?:will|can|would|is|be|matatapos)\b/i.test(t)) return { kind: "until", debt };
  if (/^how\s+(?:long|many\s+(?:more\s+)?(?:payments?|months?))\b/i.test(t) && /\b(?:paid|pay|clear(?:ed)?|settled?|done|finish(?:ed)?|left|more|until|before)\b/i.test(t)) return { kind: "until", debt };
  if (soFar && /\bhow\s+much\s+(?:money\s+)?(?:did|have|has)\b|\bmagkano\b/i.test(t) && !/\binterest|fees?\b/i.test(t)) {
    const theirs = debt.kind === "receivable";
    const when = stretchIn(t, asOf);
    if (/\b(?:borrow(?:ed)?|loan(?:ed)?|draw|drawn|utang|inutang|hiniram)\b/i.test(t) && !theirs) return { kind: "so-far", debt, what: "out", when };
    if (/\b(?:lend|lent|pinahiram)\b/i.test(t) && theirs) return { kind: "so-far", debt, what: "out", when };
    if (/\b(?:paid|pay|repaid|repay|return(?:ed)?|gave?|given|binayad|nabayaran)\b/i.test(t)) return { kind: "so-far", debt, what: "back", when };
  }
  return null;
}

/** The question said whole, as the reader above takes it. */
export function debtTalkQuestion(a: DebtTalk): string {
  switch (a.kind) {
    case "payoff":
      return `can I pay off ${a.debt.name} now`;
    case "until":
      return `when will ${a.debt.name} be paid off`;
    case "late":
      return a.debt ? `is ${a.debt.name} late` : "is any debt payment late";
    case "so-far":
      return `how much ${a.debt.kind === "receivable" ? (a.what === "out" ? `did I lend ${a.debt.name}` : `has ${a.debt.name} paid me back`) : a.what === "out" ? `did I borrow from ${a.debt.name}` : `have I paid on ${a.debt.name}`}${a.when ? ` ${inWhen(a.when)}` : ""}`;
    case "ranked":
      return a.toMe ? `who owes me the ${a.least ? "least" : "most"}` : `which debt is the ${a.least ? "smallest" : "biggest"}`;
  }
}

/**
 * "When is it due", "how much interest on it", "can I pay it off", "which one
 * is the biggest", after what is owed: the same question said whole, about the
 * debt just spoken of, or about all of them when all were. Null when it is a
 * question of its own.
 */
export function debtTalkAgain(said: string, last: { readonly person: string | null; readonly toMe: boolean }, debts: readonly Debt[], asOf: IsoDate): string | null {
  const t = flat(said);
  if (!t || t.split(" ").length > 12 || /\d/.test(withoutStretch(t))) return null;
  // The other side of the same question.
  if (/^(?:what|how\s+much)\s+(?:do|did)\s+i\s+(?:still\s+)?owe$/i.test(t)) return "how much do I owe";
  if (/^who\s+(?:still\s+)?owes\s+me(?:\s+(?:money|anything))?$/i.test(t) || /^(?:what|how\s+much)\s+(?:am\s+i|do\s+people|does\s+everyone)\s+owed?(?:\s+me)?$/i.test(t)) return "who owes me money";
  if (debtNamedIn(t, debts)) return null;
  const debt = last.person ? debtNamedIn(last.person, debts) : null;
  if (!debt) {
    const rank = /^(?:which|who)(?:\s+(?:one|of\s+them|debt|person))?\s+(?:is|owes\s+me|do\s+i\s+owe)?\s*(?:the\s+)?(biggest|largest|highest|most|smallest|lowest|least)$/i.exec(t)?.[1];
    if (rank) return debtTalkQuestion({ kind: "ranked", toMe: last.toMe, least: /^(?:smallest|lowest|least)$/i.test(rank) });
    if (/^(?:is|are)\s+(?:any(?:\s+of\s+(?:them|it))?|one\s+of\s+them|they|it|anything|some)\s+(?:late|overdue|past\s+due|behind)$/i.test(t)) return debtTalkQuestion({ kind: "late", debt: null });
    if (/^(?:how\s+much|magkano)\s+(?:is\s+(?:it|that)\s+|are\s+they\s+)?(?:in\s+(?:total|all)|altogether|all\s+together|lahat)$/i.test(t) || /^(?:the\s+)?total$/i.test(t)) return last.toMe ? "how much do people owe me in all" : "how much do I owe in all";
    return null;
  }
  const n = debt.name;
  const it = String.raw`(?:it|that(?:\s+one)?|this(?:\s+one)?|them|him|her)`;
  const on = String.raw`(?:\s+(?:on|for|of|from|to|in)\s+${it})?`;
  const is = (re: string): boolean => new RegExp(String.raw`^${re}$`, "i").test(t);
  if (is(String.raw`(?:when|kailan)\s+(?:is|was|do\s+i\s+(?:have\s+to\s+)?pay)\s*(?:${it}|the\s+(?:next\s+)?payment)?\s*(?:due|next)?`) || is(String.raw`(?:the\s+)?due\s+date`) || is(String.raw`what\s+is\s+(?:the|its)\s+due\s+date`)) return `when is ${n} due`;
  if (is(String.raw`(?:is|am\s+i|was)\s+(?:${it}\s+)?(?:late|overdue|past\s+due|behind)${on}`)) return debtTalkQuestion({ kind: "late", debt });
  if (is(String.raw`(?:(?:how\s+much|what)\s+)?(?:is\s+|was\s+)?(?:the\s+|in\s+)?(?:interest|fees?|charges?)(?:\s+(?:and|or)\s+(?:interest|fees?|charges?))?(?:\s+(?:have\s+i|did\s+i|i)\s+(?:paid?|been\s+charged))?(?:\s+so\s+far|\s+already)?${on}(?:\s+so\s+far|\s+already)?`)) return `how much interest have I paid on ${n}`;
  if (is(String.raw`(?:can|could|should)\s+i\s+(?:already\s+|just\s+)?(?:pay|clear|settle|finish|close)(?:\s+${it})?(?:\s+(?:off|back|in\s+full|all))*(?:\s+(?:now|today|already|na|early))*`)) return debtTalkQuestion({ kind: "payoff", debt });
  if (is(String.raw`(?:when|kailan)\s+(?:will|can)\s+(?:i\s+)?(?:${it}\s+)?(?:be\s+)?(?:paid?|clear(?:ed)?|settled?|done|finish(?:ed)?|over)(?:\s+${it})?(?:\s+(?:off|back|in\s+full))?`) || is(String.raw`how\s+(?:long|many\s+(?:more\s+)?(?:payments?|months?))(?:\s+(?:left|more|until|before|to|is|will|it|be|paid|pay|off|done|take|i|clear|cleared|does|that|for))*`)) return debtTalkQuestion({ kind: "until", debt });
  const when = stretchIn(t, asOf);
  const bare = withoutStretch(t).replace(/\s+/g, " ").trim();
  const past = new RegExp(String.raw`^how\s+much\s+(?:money\s+)?(?:did|have|has)\s+(?:i|he|she|they|we)\s+(?:already\s+|ever\s+)?(borrow(?:ed)?|lend|lent|paid|pay|repaid|repay|returned?)(?:\s+(?:back|me|off))*${on}(?:\s+(?:so\s+far|already|in\s+(?:all|total)|altogether))*$`, "i").exec(bare)?.[1];
  if (past) return debtTalkQuestion({ kind: "so-far", debt, what: /^(?:borrow|len[dt])/i.test(past) ? "out" : "back", when });
  if (is(String.raw`(?:show|list|see|view)\s+(?:me\s+)?(?:its|the|all\s+(?:its|the)|all)?\s*(?:history|movements?|payments?|entries)${on}`)) return `show the history of ${n}`;
  return null;
}

/** The debt a ranking puts first, for "can I pay it off" after it. */
export function firstRanked(ask: Extract<DebtTalk, { kind: "ranked" }>, debts: readonly Debt[], transactions: readonly Transaction[], asOf: IsoDate): string | null {
  const side = positionsOf(debts.filter((d) => !d.archived && d.form !== "pass-through" && (d.kind === "receivable") === ask.toMe), transactions, asOf).filter((p) => p.outstanding > 0);
  return side.sort((a, b) => (ask.least ? a.outstanding - b.outstanding : b.outstanding - a.outstanding))[0]?.debt.name ?? null;
}

export interface DebtTalkFacts {
  readonly debts: readonly Debt[];
  readonly transactions: readonly Transaction[];
  readonly asOf: IsoDate;
  readonly holds: (account: string) => Centavos;
  readonly wallets: readonly string[];
  /** What is safe to spend until `until`, with what falls due by then held back already. */
  readonly safe: Centavos;
  readonly until: IsoDate;
}

const joined = (l: readonly string[]): string => (l.length < 2 ? (l[0] ?? "") : `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}`);
const plain = (c: Centavos): string => (c % 100 === 0 ? String(c / 100) : `${Math.trunc(c / 100)}.${String(c % 100).padStart(2, "0")}`);
const days = (n: number): string => `${n} ${n === 1 ? "day" : "days"}`;
const number = (t: Transaction): string => `#${String(t.recordNumber).padStart(4, "0")}`;

export function debtTalkAnswer(ask: DebtTalk, f: DebtTalkFacts): { readonly words: string; readonly makes: readonly { readonly label: string; readonly words: string }[] } {
  const say = (...words: string[]): { words: string; makes: [] } => ({ words: words.filter(Boolean).join(" "), makes: [] });
  const live = positionsOf(f.debts.filter((d) => !d.archived && d.form !== "pass-through"), f.transactions, f.asOf);
  const due = (p: DebtPosition): string => {
    const d = debtDue(p, f.transactions, f.asOf);
    if (!d.nextDue || d.daysToDue === undefined) return "";
    if (d.daysToDue < 0) return `${formatMoney(d.amountDue)} was due ${formatMedium(d.nextDue)}, ${days(-d.daysToDue)} ago.`;
    return d.daysToDue === 0 ? `${formatMoney(d.amountDue)} is due today.` : `Next due ${formatMedium(d.nextDue)}, in ${days(d.daysToDue)}: ${formatMoney(d.amountDue)}.`;
  };

  if (ask.kind === "ranked") {
    const side = live.filter((p) => (p.debt.kind === "receivable") === ask.toMe && p.outstanding > 0).sort((a, b) => (ask.least ? a.outstanding - b.outstanding : b.outstanding - a.outstanding));
    const [first, ...rest] = side;
    if (!first) return say(ask.toMe ? "**Nobody owes you anything right now.**" : "**You owe nothing right now.**");
    const all = side.reduce((s, p) => s + p.outstanding, 0);
    if (rest.length === 0) return say(ask.toMe ? `**Only ${first.debt.name} owes you: ${formatMoney(first.outstanding)}.**` : `**${first.debt.name} is the only one: ${formatMoney(first.outstanding)}.**`, ask.toMe ? "" : due(first));
    const lead = ask.toMe ? `**${first.debt.name} owes you the ${ask.least ? "least" : "most"}: ${formatMoney(first.outstanding)}**` : `**${first.debt.name} is the ${ask.least ? "smallest" : "biggest"}: ${formatMoney(first.outstanding)}**`;
    return say(`${lead}, ${Math.round((first.outstanding / all) * 100)}% of the ${formatMoney(all)} ${ask.toMe ? "owed to you" : "you owe"}.`, `Then ${rest.slice(0, 4).map((p) => `${p.debt.name}, ${formatMoney(p.outstanding)}`).join("; ")}.`);
  }

  if (ask.kind === "late" && !ask.debt) {
    const open = live.filter((p) => p.debt.kind === "payable" && p.outstanding > 0).map((p) => ({ p, d: debtDue(p, f.transactions, f.asOf) }));
    const late = open.filter((x) => x.d.daysToDue !== undefined && x.d.daysToDue < 0).sort((a, b) => a.d.daysToDue! - b.d.daysToDue!);
    if (late.length > 0) return say(`**Yes, ${late.length === 1 ? "one is" : `${late.length} are`} late.**`, late.map((x) => `${x.p.debt.name}: ${formatMoney(x.d.amountDue)} was due ${formatMedium(x.d.nextDue!)}, ${days(-x.d.daysToDue!)} ago.`).join(" "));
    const next = open.filter((x) => x.d.nextDue).sort((a, b) => a.d.daysToDue! - b.d.daysToDue!)[0];
    return say(open.length === 0 ? "**No: you owe nothing right now.**" : "**No, none is late.**", next ? `${next.p.debt.name} is next: ${formatMoney(next.d.amountDue)} on ${formatMedium(next.d.nextDue!)}.` : "");
  }

  const debt = ask.debt!;
  const p = live.find((x) => x.debt.id === debt.id) ?? positionsOf([debt], f.transactions, f.asOf)[0]!;
  const owed = p.outstanding;
  const theirs = debt.kind === "receivable";
  const movements = f.transactions.filter((t) => t.debtId === debt.id && t.date <= f.asOf).sort((a, b) => b.date.localeCompare(a.date) || b.recordNumber - a.recordNumber);

  if (ask.kind === "so-far" && ask.none) {
    const standing = owed > 0 ? ` ${theirs ? `${debt.name} owes you` : `You owe ${debt.name}`} ${formatMoney(owed)}.` : "";
    return say(`**${theirs ? `You owe ${debt.name} nothing` : `${debt.name} owes you nothing`}**, so there is no payment ${theirs ? "of yours " : ""}to look for.${standing}`);
  }
  if (ask.kind === "so-far") {
    const back = theirs ? "collect" : "repay";
    const out = theirs ? "lend" : "draw";
    const inside = movements.filter((t) => !ask.when || (t.date >= ask.when.from && t.date <= ask.when.to));
    const rows = inside.filter((t) => t.debtEffect === (ask.what === "out" ? out : back));
    const total = rows.reduce((s, t) => s + t.amount, 0);
    const when = ask.when ? ` ${inWhen(ask.when)}` : " in all";
    const did = theirs ? (ask.what === "out" ? `You lent ${debt.name}` : `${debt.name} paid you back`) : ask.what === "out" ? `You borrowed` : `You paid`;
    const from = theirs ? "" : ask.what === "out" ? ` from ${debt.name}` : ` back on ${debt.name}`;
    const now = owed > 0 ? `${theirs ? `${debt.name} still owes you` : "You still owe"} ${formatMoney(owed)}.` : "Nothing is left on it.";
    if (rows.length === 0) return say(`**Nothing${ask.when ? when : ""}:** no ${ask.what === "out" ? (theirs ? "lending to" : "borrowing from") : theirs ? "payment from" : "payment on"} ${debt.name} is on record${ask.when ? " for those days" : ""}.`, now);
    const interest = !theirs && ask.what === "back" ? inside.filter((t) => t.debtEffect === "interest").reduce((s, t) => s + t.total, 0) : 0;
    return say(
      `**${did} ${formatMoney(total)}${from}${when}**, over ${rows.length} ${rows.length === 1 ? "entry" : "entries"}.`,
      `The last was ${formatMoney(rows[0]!.amount)} on ${formatMedium(rows[0]!.date)} (${number(rows[0]!)}).`,
      interest > 0 ? `Interest on top of that came to ${formatMoney(interest)}.` : "",
      now,
    );
  }

  if (theirs) {
    // A debt owed to the owner: late or not is theirs to settle, never the owner's to pay.
    const d = debtDue(p, f.transactions, f.asOf);
    if (owed <= 0) return say(`**${debt.name} owes you nothing right now.**`);
    if (ask.kind === "late" && d.daysToDue !== undefined) return say(d.daysToDue < 0 ? `**Yes, ${days(-d.daysToDue)} late.** ${debt.name} still owes you ${formatMoney(owed)}.` : `**No.** ${debt.name} owes you ${formatMoney(owed)}, due ${formatMedium(d.nextDue!)}.`);
    return say(`**${debt.name} owes you ${formatMoney(owed)}**, and no day to pay it back is set.`);
  }
  if (owed <= 0) return say(`**${debt.name} is paid off:** nothing is owed on it.`);
  const d = debtDue(p, f.transactions, f.asOf);

  if (ask.kind === "late") {
    if (d.daysToDue === undefined || !d.nextDue) return say(`**No due date is set for ${debt.name}**, so nothing says it is late. ${formatMoney(owed)} is owed.`);
    return d.daysToDue < 0
      ? say(`**Yes, ${days(-d.daysToDue)} late.** ${formatMoney(d.amountDue)} was due ${formatMedium(d.nextDue)}.`, owed !== d.amountDue ? `${formatMoney(owed)} is owed in all.` : "")
      : say(`**No.** ${d.daysToDue === 0 ? `${formatMoney(d.amountDue)} is due today.` : `Next due ${formatMedium(d.nextDue)}, in ${days(d.daysToDue)}: ${formatMoney(d.amountDue)}.`}`);
  }

  if (ask.kind === "until") {
    const paid = movements.filter((t) => t.debtEffect === "repay").slice(0, 3);
    if (paid.length === 0) return say(`**Nothing has been paid on ${debt.name} yet, so there is no pace to go by.** ${formatMoney(owed)} clears it.`, due(p));
    const usual = Math.round(paid.reduce((s, t) => s + t.amount, 0) / paid.length);
    const more = Math.max(1, Math.ceil(owed / Math.max(1, usual)));
    return say(`**About ${more} more ${more === 1 ? "payment" : "payments"}**, at the ${formatMoney(usual)} you usually pay (${paid.length === 1 ? "the last one" : `the last ${paid.length}`}).`, `${formatMoney(owed)} is still owed on ${debt.name}.`, due(p));
  }

  // Whether it can be cleared now: from which wallet, and what it does to the days ahead.
  const kept = d.nextDue && d.nextDue <= f.until ? Math.min(owed, d.amountDue) : 0;
  const after = f.safe - (owed - kept);
  const can = f.wallets.filter((w) => f.holds(w) >= owed);
  if (can.length === 0) {
    const best = [...f.wallets].sort((a, b) => f.holds(b) - f.holds(a))[0];
    return say(`**Not from one wallet: ${formatMoney(owed)} clears ${debt.name}**${best ? `, and the most is in ${best}, ${formatMoney(f.holds(best))}` : ""}.`, due(p));
  }
  const holders = `${joined(can.map((w) => `${w} (${formatMoney(f.holds(w))})`))} ${can.length === 1 ? "holds" : "each hold"} enough.`;
  const effect = kept === owed
    ? `Safe to spend keeps it back already, so it stays ${formatMoney(f.safe)} until ${formatMedium(f.until)}.`
    : `Safe to spend goes from ${formatMoney(f.safe)} to ${formatMoney(after)} until ${formatMedium(f.until)}.`;
  return {
    words: `${after < 0 ? `**It can be paid, but it is tight: ${formatMoney(owed)} clears ${debt.name}.**` : `**Yes: ${formatMoney(owed)} clears ${debt.name}.**`} ${holders} ${effect}${after < 0 ? ` ${due(p)}` : ""}`.trim(),
    makes: [{ label: "Pay it off", words: `paid ${plain(owed)} to ${debt.name}` }],
  };
}
