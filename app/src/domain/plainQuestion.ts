/**
 * Questions about their money that no single figure on a screen answers:
 * "how much will I spend this month", "should I put my savings in crypto",
 * "how big should my emergency fund be", "if I spend it all tomorrow, how
 * will I survive", "how can I budget the 500 I have now", "that card, draw by
 * draw", "based on balance, not budget", "total income plus debt".
 *
 * The owner's notes hold each of them, and replayed on 24 December 2026 they
 * went to the model with nothing worked out, or got the safe to spend words,
 * which are about something else. Every figure here is from the ledger; the
 * one thing that is not, how risky a thing is, is said as a plain fact.
 */
import { walletBalance } from "./balances";
import { addDays, daysBetween, formatMedium, lastOfMonth, MONTH_NAMES } from "./dates";
import { movementsOf, outstandingOf, type Debt } from "./debt";
import { debtNamedIn } from "./debtTalk";
import { formatMoney, parseAmount, type Centavos } from "./money";
import { lastMonths } from "./monthlyRoom";
import type { SafeToSpend } from "./monthPlan";
import { saidAs } from "./nameSaid";
import { regularPay, type SaidGone } from "./regularPay";
import { setAsideFor } from "./setAside";
import { costOf, incomeOf } from "./totals";
import type { IsoDate, ReferenceLists, Transaction } from "./types";
import { usualMonthParts } from "./usualMonth";
import { budgetAdvice, monthsRead } from "./budgetAdvice";

export type PlainQuestion =
  | { readonly kind: "draws"; readonly debt: Debt }
  | { readonly kind: "monthEnd" }
  | { readonly kind: "risky"; readonly thing: string; readonly how: "bet" | "swings" | "slow" }
  | { readonly kind: "emergency" }
  | { readonly kind: "spendAll" }
  | { readonly kind: "splitHeld"; readonly pot: Centavos | null }
  | { readonly kind: "byBalance"; readonly item: string | null; readonly price: Centavos | null }
  | { readonly kind: "incomeAndDebt" };

export interface PlainData {
  /** Rows as the reports count them. */
  readonly rows: readonly Transaction[];
  /** The same as saved, for balances and debts. */
  readonly transactions: readonly Transaction[];
  readonly reference: ReferenceLists;
  readonly debts: readonly Debt[];
  readonly asOf: IsoDate;
  readonly safe: SafeToSpend | null;
  /** This month's whole budget, when one is set. */
  readonly budget: Centavos | null;
  /** Bills and subscriptions no longer paid, by name. */
  readonly stopped?: readonly { readonly name: string; readonly since: string }[] | undefined;
  /** Pay they said will not come. */
  readonly gone?: SaidGone | null | undefined;
}

export interface PlainAnswer {
  readonly words: string;
  readonly about: string;
  /** What can be done next, as buttons that send words. Nothing is saved by one. */
  readonly says?: readonly { readonly label: string; readonly words: string }[];
}

const flat = (s: string): string => s.trim().replace(/[’]/g, "'").replace(/\s+/g, " ").replace(/[?!.\s]+$/, "");
// Never from the middle of one: "the 1650.25 I have now" was read as 25.
const FIGURE = String.raw`(?:₱|php\s*)?(?<![\d.,])\d[\d,]*(?:\.\d{1,2})?`;

const DRAWS = /\bdraw\s+by\s+draw\b|\b(?:all|every|each|list|show|see|what\s+(?:are|were)|which)\b.{0,30}\b(?:draws?|borrowings?|times\s+i\s+borrowed)\b/i;
const MONTH_END =
  /\bhow\s+much\s+(?:will|would|do\s+you\s+think|am|are)\s+(?:i|we)\s+(?:will\s+)?(?:going\s+to\s+|likely\s+(?:to\s+)?)?(?:have\s+)?(?:spend|spent|be\s+spending)\b|\b(?:what|how\s+much)\s+will\s+my\s+(?:total\s+)?(?:spending|expenses?)\s+(?:be|come\s+to|reach)\b|\b(?:estimate|predict|project|forecast)\s+(?:my\s+)?(?:total\s+)?(?:spending|expenses?)\b/i;
const BET = /\b(gambl(?:e|ing)|bet(?:ting)?|casino|lottery|lotto|sugal|scatter|slots?)\b/i;
const SWINGS = /\b(crypto(?:currency|currencies)?|bitcoin|btc|ethereum|nfts?|meme\s*coins?|forex|day\s+trading)\b/i;
const SLOW = /\b(stocks?|shares|the\s+stock\s+market|mutual\s+funds?|etfs?|uitf|real\s+estate)\b/i;
const ASKS_ADVICE = /\b(?:should|shall|is|are|would|worth|good|safe|smart|wise|idea|okay|ok|can|could|dapat|pwede|think)\b/i;
const EMERGENCY = /\bemergency\s+(?:fund|savings?|money|budget)s?\b/i;
const ASKS_EMERGENCY = /\b(?:how|should|can|could|start|need|enough|big|higher|bigger|build|grow|much|do\s+i)\b/i;
const SPEND_ALL = /\b(?:if|what\s+if|suppose|say)\b.{0,24}\b(?:i|we)\s+(?:spend|spent|use|used|blow|finish)\s+(?:up\s+)?(?:it\s+)?(?:all|everything)\b(?!\s+(?:of\s+)?(?:the\s+|my\s+)?(?:budget|allocation|limit))/i;
const HELD_NOW = String.raw`(?:money|cash|balance|pera|funds?|${FIGURE}k?)\s+(?:that\s+)?(?:(?:i|we)\s+(?:currently\s+|still\s+)?(?:have|hold|got)|i'?ve\s+got|in\s+my\s+wallets?)(?:\s+(?:now|left|right\s+now|today|currently|on\s+hand))?`;
const SPLIT = new RegExp(String.raw`\b(?:budget|allocat\w*|allotment|split|divide|spread|stretch|where\s+(?:it|to|should\s+it)\s+(?:will\s+|should\s+)?go)\b.*\b(${HELD_NOW})\b|\b(${HELD_NOW})\b.*\b(?:budget|allocat\w*|split|divide|stretch)\b`, "i");
const BY_BALANCE = /^(?:(?:no|but|i\s+mean|ok(?:ay)?|so|just|please)[\s,]+)*(?:(?:base[ds]?|go|answer|check|judge)\s+)?(?:it\s+)?(?:on|by|from|using)\s+(?:my\s+|the\s+)?(?:actual\s+|real\s+|current\s+)?(?:balances?|wallets?|money\s+i\s+have)\b[\s,]*(?:(?:and\s+)?(?:not|instead\s+of|rather\s+than)\s+(?:on\s+|by\s+|the\s+|my\s+)*(?:budgets?|safe\s+to\s+spend|limits?))?(?:\s+(?:instead|please|only))?$/i;
const INCOME_AND_DEBT = /\b(?:total\s+)?(?:income|earnings?|money\s+(?:i\s+)?(?:received|in))\s*(?:\+|plus|and|with|&)\s*(?:my\s+|the\s+|total\s+)*(?:debts?|loans?|credits?|borrow(?:ed|ings?))\b/i;

const named = (t: string, names: readonly string[]): string | null =>
  [...names].filter((n) => n.trim().length > 2).sort((a, b) => b.length - a.length).find((n) => new RegExp(`\\b${saidAs(n)}\\b`, "i").test(t)) ?? null;

/** One of these questions, or null. `before` is what they sent just before it. */
export function readPlainQuestion(said: string, d: { readonly reference: ReferenceLists; readonly debts: readonly Debt[]; readonly asOf: IsoDate }, before = ""): PlainQuestion | null {
  const t = flat(said);
  if (!t || t.length > 260) return null;
  if (BY_BALANCE.test(t) && before.trim()) {
    const was = flat(before);
    const figure = new RegExp(FIGURE).exec(was)?.[0];
    return { kind: "byBalance", item: named(was, d.reference.spendingTypes.map((s) => s.name)), price: figure ? parseAmount(figure.replace(/^(?:₱|php\s*)/i, "")) : null };
  }
  if (DRAWS.test(t) && !/\d/.test(t)) {
    const debt = debtNamedIn(t, d.debts);
    if (debt) return { kind: "draws", debt };
  }
  if (SPEND_ALL.test(t) && !/\d/.test(t)) return { kind: "spendAll" };
  if (EMERGENCY.test(t) && ASKS_EMERGENCY.test(t) && !/\d/.test(t) && !/\b(?:spent|used|took|withdr\w+|transfer\w*|moved?)\b/i.test(t)) return { kind: "emergency" };
  const bet = BET.exec(t);
  const swings = SWINGS.exec(t);
  const slow = SLOW.exec(t);
  const risk = bet ?? swings ?? slow;
  if (risk && ASKS_ADVICE.test(t) && !/\b(?:bought|spent|lost|won|paid|earned|received|got|entry|chart|afford|how\s+much\s+(?:did|have))\b/i.test(t) && (/\?\s*$/.test(said.trim()) || /^(?:(?:so|and|but|ok(?:ay)?)\s+)*(?:should|shall|is|are|can|could|would|what|do|dapat|pwede)\b/i.test(t))) {
    return { kind: "risky", thing: (risk[1] ?? "").toLowerCase(), how: bet ? "bet" : swings ? "swings" : "slow" };
  }
  if (INCOME_AND_DEBT.test(t) && !/\b(?:chart|graph|trend|vs|versus|compare)\b/i.test(t) && t.split(" ").length <= 14) return { kind: "incomeAndDebt" };
  if (MONTH_END.test(t) && !/\bif\b|\bon\b|\bfor\s+(?!the\s+month|this\s+month)\w/i.test(t) && thisMonthSaid(t, d.asOf)) return { kind: "monthEnd" };
  const split = SPLIT.exec(t);
  if (split && !/\b(?:salary|sweldo|allowance|until|if|when|spent|received|recieved|expect\w*|borrow\w*|debt)\b/i.test(t)) {
    const figure = new RegExp(`${FIGURE}k?`, "i").exec(split[1] ?? split[2] ?? "")?.[0];
    const pot = figure ? parseAmount(figure.replace(/^(?:₱|php\s*)/i, "")) : null;
    return { kind: "splitHeld", pot: pot && pot > 0 ? pot : null };
  }
  return null;
}

/** This month by name, by "this month" or "the month", or none named at all; never another one. */
function thisMonthSaid(t: string, asOf: IsoDate): boolean {
  if (/\b(?:next|last|year|week|day|tomorrow|today|weekend)\b/i.test(t)) return false;
  const month = MONTH_NAMES.findIndex((n) => new RegExp(`\\b(?:${n}|${n.slice(0, 3)})\\b`, "i").test(t));
  if (month >= 0) return month + 1 === Number(asOf.slice(5, 7));
  return /\b(?:this\s+month|(?:the|this)\s+month'?s?\s+end|month\s*-?\s*end|end\s+of\s+(?:the|this)\s+month)\b/i.test(t);
}

/* ── The answers ─────────────────────────────────────────────────────────── */

const plain = (c: Centavos): string => formatMoney(c).replace(/^(?:PHP|₱)\s*/, "").replace(/\.00$/, "");
const list = (names: readonly string[]): string => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);
const days = (n: number): string => `${n} ${n === 1 ? "day" : "days"}`;
const heldIn = (accounts: readonly string[], d: PlainData): Centavos => accounts.reduce((s, a) => s + Math.max(0, walletBalance(d.transactions, a)), 0);

/** A usual month and a usual day, the same two every other answer and the budget card use: the middle month, never the average one big month lifts. */
function usually(d: PlainData): { readonly month: Centavos; readonly bills: Centavos; readonly span: string; readonly day: Centavos } {
  const input = { transactions: d.rows, asOf: d.asOf, stopped: d.stopped ?? [], debts: d.debts, spendingTypes: d.reference.spendingTypes };
  const a = budgetAdvice({ ...input, year: Number(d.asOf.slice(0, 4)), month: Number(d.asOf.slice(5, 7)) });
  const planned = (a.planned ?? []).reduce((s, l) => s + l.amount, 0);
  const day = setAsideFor(input, d.safe ?? { safe: 0, daysLeft: 1, lastsUntil: d.asOf }).usualDay;
  return { month: Math.max(0, a.spending - planned + a.billsSubs), bills: a.billsSubs, span: a.read.length > 0 ? `the middle of ${monthsRead(a.read)}` : "", day };
}

/** What falls due before the day the money has to last to: this month's share, then what comes after it. */
function dueAhead(d: PlainData): { readonly total: Centavos; readonly named: readonly string[]; readonly until: IsoDate } {
  const s = d.safe;
  const until = s?.lastsUntil ?? lastOfMonth(Number(d.asOf.slice(0, 4)), Number(d.asOf.slice(5, 7)));
  if (!s) return { total: 0, named: [], until };
  const month = [
    ...(s.reservedBills > 0 ? [`${formatMoney(s.reservedBills)} of bills still open this month`] : []),
    ...(s.reservedDebt > 0 ? [`${formatMoney(s.reservedDebt)} of debt payments due this month`] : []),
    ...(s.reservedPlans > 0 ? [`${formatMoney(s.reservedPlans)} for plans this month`] : []),
    ...((s.reservedAllocations ?? 0) > 0 ? [`${formatMoney(s.reservedAllocations ?? 0)} of allocations`] : []),
  ];
  const later = s.ahead.map((a) => `${a.name} ${formatMoney(a.amount)}${a.kind === "allocation" ? "" : ` on ${formatMedium(a.dueOn).replace(/, \d{4}$/, "")}`}`);
  return { total: s.reservedBills + s.reservedDebt + s.reservedPlans + (s.reservedAllocations ?? 0) + s.reservedAhead, named: [...month, ...later], until };
}

function drawsAnswer(debt: Debt, d: PlainData): PlainAnswer {
  const out = debt.kind === "receivable" ? "lend" : "draw";
  const rows = d.transactions.filter((t) => t.debtId === debt.id).sort((a, b) => (a.date === b.date ? a.recordNumber - b.recordNumber : a.date < b.date ? -1 : 1));
  const moves = movementsOf(rows).filter((m) => m.row.debtEffect === out);
  const about = `every time ${out === "lend" ? "they lent on" : "they borrowed on"} ${debt.name}`;
  if (moves.length === 0) return { words: `**${debt.name} has no ${out === "lend" ? "lending" : "draws"} recorded.** Say what was ${out === "lend" ? "lent" : "borrowed"}, like "${out === "lend" ? `lent 500 to ${debt.name}` : `borrowed 500 on ${debt.name}`}", and I make the card.`, about };
  const [sum, fees] = moves.reduce(([a, b], m) => [a + m.row.total, b + (m.part?.total ?? 0)], [0, 0]);
  const back = rows.filter((t) => t.debtEffect === (out === "lend" ? "collect" : "repay")).reduce((s, t) => s + t.amount, 0);
  const owed = outstandingOf(d.transactions, debt.id);
  const shown = [...moves].reverse().slice(0, 12);
  const older = moves.length - shown.length;
  const line = (m: (typeof moves)[number]): string =>
    `- ${formatMedium(m.row.date)} (#${String(m.row.recordNumber).padStart(4, "0")}): ${formatMoney(m.row.total)}${m.part ? ` + ${formatMoney(m.part.total)} in fees = ${formatMoney(m.total)}` : ""}${m.row.toWallet.trim() ? `, into ${m.row.toWallet}` : ""}`;
  return {
    words: [
      `**${debt.name}: ${moves.length} ${moves.length === 1 ? "draw" : "draws"}, ${formatMoney(sum)} ${out === "lend" ? "lent" : "borrowed"}${fees > 0 ? ` and ${formatMoney(fees)} of fees on ${moves.length === 1 ? "it" : "them"}` : ""}.** ${back > 0 ? `${formatMoney(back)} has been paid back` : "Nothing has been paid back yet"}, so ${formatMoney(Math.max(0, owed))} is still owed.`,
      `${older > 0 ? `The ${shown.length} newest, latest first:` : "Latest first:"}\n${shown.map(line).join("\n")}`,
      older > 0 ? `${older} older ${older === 1 ? "one comes" : "ones come"} to ${formatMoney(moves.slice(0, older).reduce((s, m) => s + m.total, 0))}. All of them are on the Debt screen.` : "",
    ]
      .filter(Boolean)
      .join("\n\n"),
    about,
  };
}

function monthEndAnswer(d: PlainData): PlainAnswer {
  const [y, m] = [Number(d.asOf.slice(0, 4)), Number(d.asOf.slice(5, 7))];
  const last = lastOfMonth(y, m);
  const soFar = d.rows.filter((t) => t.date.slice(0, 7) === d.asOf.slice(0, 7) && t.date <= d.asOf).reduce((s, t) => s + costOf(t), 0);
  const left = daysBetween(d.asOf, last);
  const usual = usually(d);
  const allocated = d.safe?.reservedAllocations ?? 0;
  const dues = d.safe ? d.safe.reservedBills + d.safe.reservedDebt + d.safe.reservedPlans : 0;
  const rest = usual.day * left;
  const total = soFar + rest + dues + allocated;
  return {
    words: [
      `**About ${formatMoney(total)} by ${formatMedium(last)}**, if the days left go like your usual ones.`,
      [
        `- Spent so far: ${formatMoney(soFar)}`,
        `- The ${days(left)} left, at a usual day of ${formatMoney(usual.day)}: ${formatMoney(rest)}`,
        allocated > 0 ? `- Still in your allocations: ${formatMoney(allocated)}` : "",
        dues > 0 ? `- Bills, debt payments and plans still due this month: ${formatMoney(dues)}` : "- No bill, debt payment or plan is still due this month.",
      ]
        .filter(Boolean)
        .join("\n"),
      d.budget !== null && d.budget > 0 ? `The budget is ${formatMoney(d.budget)}, so that ends ${total > d.budget ? `${formatMoney(total - d.budget)} over it. ${left > 0 && d.budget - soFar - dues - allocated > 0 ? `To stay inside it, keep to ${formatMoney(Math.floor((d.budget - soFar - dues - allocated) / left))} a day.` : d.budget > soFar ? `Only ${formatMoney(d.budget - soFar)} of it is left, less than what is still due or set aside.` : "It is used up already."}` : `${formatMoney(d.budget - total)} inside it.`}` : "",
      usual.month > 0 ? `A usual month of yours is ${formatMoney(usual.month)} (${usual.span}).` : "",
    ]
      .filter(Boolean)
      .join("\n\n"),
    about: "how much they will have spent by the end of this month",
  };
}

function riskyAnswer(q: Extract<PlainQuestion, { kind: "risky" }>, d: PlainData): PlainAnswer {
  const saved = heldIn(d.reference.savings, d);
  const each = usually(d).month;
  const owed = d.debts.filter((x) => x.kind === "payable" && x.form !== "pass-through").reduce((s, x) => s + Math.max(0, outstandingOf(d.transactions, x.id)), 0);
  const cushion = 3 * each;
  const enough = each > 0 && saved >= cushion && owed === 0;
  const why =
    q.how === "bet"
      ? "Betting is built so that players lose over time, so it is a way to spend money, never a place to keep it."
      : q.how === "swings"
        ? `${/^(?:nft|meme)/.test(q.thing) ? "Those" : q.thing === "forex" || q.thing === "day trading" ? "Trading like that" : "Crypto"} can lose half its value in weeks, so money you may need soon does not belong in it.`
        : "The value can stay down for years, so it suits money you will not need for at least five.";
  const lead = q.how === "bet" ? "**No.**" : enough ? "**A small part at most.**" : "**Not yet.**";
  const perDay = Math.round(each / 30);
  return {
    words: [
      `${lead} ${why}`,
      each > 0
        ? `Your savings hold ${formatMoney(saved)}${saved >= each ? `, about ${Math.floor((saved * 10) / each) / 10} usual months` : perDay > 0 ? `, about ${days(Math.round(saved / perDay))} of your usual spending` : ""}: a usual month of yours is ${formatMoney(each)}.${owed > 0 ? ` You also owe ${formatMoney(owed)}.` : ""}`
        : `Your savings hold ${formatMoney(saved)}.${owed > 0 ? ` You also owe ${formatMoney(owed)}.` : ""}`,
      q.how === "bet"
        ? ""
        : enough
          ? `Keep ${formatMoney(cushion)} (three usual months) where it is, and use only an amount you could lose whole.`
          : `First: ${[owed > 0 ? "what you owe paid down" : "", each > 0 ? `three usual months kept apart, ${formatMoney(cushion)}` : "a few months of spending kept apart"].filter(Boolean).join(", then ")}. After that, only an amount you could lose whole without touching a bill.`,
    ]
      .filter(Boolean)
      .join("\n\n"),
    about: `whether to put money into ${q.thing}, given what they hold and owe`,
  };
}

function emergencyAnswer(d: PlainData): PlainAnswer {
  const { month: each, bills, span } = usually(d);
  const saved = heldIn(d.reference.savings, d);
  const about = "how big an emergency fund of theirs should be, and how to start or grow it";
  if (each <= 0) return { words: `**Three to six months of what you usually spend.** There is no full month in your entries yet to work the figure out from. Your savings hold ${formatMoney(saved)} now.`, about };
  const months = lastMonths(d.rows, d.asOf);
  const perDay = Math.round(each / 30);
  const to = Math.max(0, each - saved);
  const reach = !months
    ? ""
    : months.kept > 0
      ? to > 0
        ? `Your last full months (${months.span}) kept ${formatMoney(months.kept)} a month. At that, the first usual month's worth takes ${Math.ceil(to / months.kept)} ${Math.ceil(to / months.kept) === 1 ? "month" : "months"}.`
        : `Your last full months (${months.span}) kept ${formatMoney(months.kept)} a month, so three usual months take ${Math.max(0, Math.ceil((3 * each - saved) / months.kept))} more.`
      : `Your last full months (${months.span}) spent ${formatMoney(-months.kept)} a month more than came in, so there is nothing left over to put in it yet. The first step is a month that ends above zero.`;
  const start = bills > 0 ? bills : each;
  return {
    words: [
      `**${formatMoney(3 * each)} to ${formatMoney(6 * each)}**: three to six usual months of yours, at ${formatMoney(each)} each (${span}).`,
      `Your savings hold ${formatMoney(saved)} now${saved > 0 && perDay > 0 ? `, about ${saved >= each ? `${Math.floor((saved * 10) / each) / 10} months` : days(Math.round(saved / perDay))} of it` : ""}. ${reach}`.trim(),
      saved < start ? `A first goal that already helps: ${formatMoney(start)}, ${bills > 0 ? "one month of your bills and subscriptions, the part that cannot wait" : "one usual month"}.` : "",
    ]
      .filter(Boolean)
      .join("\n\n"),
    about,
    ...(saved < start ? { says: [{ label: `Plan ${formatMoney(start)} for it`, words: `plan to save ${plain(start)} for an emergency fund` }] } : {}),
  };
}

function spendAllAnswer(d: PlainData): PlainAnswer {
  const wallets = heldIn(d.reference.wallets, d);
  const saved = heldIn(d.reference.savings, d);
  const pace = usually(d).day;
  const due = dueAhead(d);
  const pay = regularPay(d.transactions, d.asOf, d.gone ?? null);
  const wait = pay ? daysBetween(d.asOf, pay.next) : daysBetween(d.asOf, due.until);
  const live = pace * wait;
  return {
    words: [
      `**Your wallets would be at ₱0.00, and ${saved > 0 ? `only the ${formatMoney(saved)} in savings would carry you${pace > 0 ? `, about ${days(Math.round(saved / pace))} at your usual ${formatMoney(pace)} a day` : ""}` : "there is nothing in savings to carry you"}.** They hold ${formatMoney(wallets)} now.`,
      due.named.length > 0 ? `Still to pay by ${formatMedium(due.until)}, ${formatMoney(due.total)}:\n${due.named.slice(0, 8).map((n) => `- ${n}`).join("\n")}` : `Nothing is due by ${formatMedium(due.until)}.`,
      pay
        ? `The next regular income is ${pay.item}, about ${formatMoney(pay.amount)}, around ${formatMedium(pay.next)}: ${days(wait)} to get through${pace > 0 ? `, ${formatMoney(live)} at your usual pace` : ""}.`
        : d.gone
          ? `You said the ${d.gone.what} is not coming in ${MONTH_NAMES[d.gone.month.month - 1]!}, so nothing certain comes after it.`
          : "No regular income shows in your entries, so nothing certain comes after it.",
      due.total > 0 ? `So at the least, leave the ${formatMoney(due.total)} that falls due.` : "",
    ]
      .filter(Boolean)
      .join("\n\n"),
    about: "what would happen if they spent everything they hold",
  };
}

/**
 * With all of it spoken for: what could still be used until money that comes
 * every month is in, when it comes before what it would have to pay. Said as
 * an if, because money still to come is never counted as money held.
 */
function untilPay(pot: Centavos, others: Centavos, d: PlainData): string {
  const s = d.safe;
  const pay = regularPay(d.transactions, d.asOf, d.gone ?? null);
  if (!s || !pay || pay.late) return "";
  const before = s.reservedBills + s.reservedDebt + s.reservedPlans + (s.reservedAllocations ?? 0) + s.ahead.filter((a) => a.dueOn <= pay.next).reduce((x, a) => x + a.amount, 0);
  const after = s.ahead.filter((a) => a.dueOn > pay.next).reduce((x, a) => x + a.amount, 0);
  const open = pot - Math.max(0, before - others);
  const wait = Math.max(1, daysBetween(d.asOf, pay.next));
  if (after <= 0 || open <= 0 || pay.amount < after) return "";
  return `One way through: ${pay.item} usually brings about ${formatMoney(pay.amount)}, next around ${formatMedium(pay.next)}. If it comes, it can pay the ${formatMoney(after)} due after that day, and ${formatMoney(open)} of this could be used until then: ${formatMoney(Math.floor(open / wait))} a day for ${days(wait)}. If it is late, those bills are short.`;
}

function splitAnswer(q: Extract<PlainQuestion, { kind: "splitHeld" }>, d: PlainData): PlainAnswer {
  const wallets = heldIn(d.reference.wallets, d);
  const pot = q.pot ?? wallets;
  const due = dueAhead(d);
  // Money outside the sum they named pays what is due first.
  const others = q.pot === null ? 0 : Math.max(0, wallets - q.pot);
  const must = Math.max(0, due.total - others);
  const free = pot - must;
  const span = Math.max(1, daysBetween(d.asOf, due.until) + 1);
  const about = "how to split the money they hold now, what must be paid first";
  const first = due.total > 0 ? `**First, what is already due or set aside by ${formatMedium(due.until)}: ${formatMoney(due.total)}.**\n${due.named.slice(0, 8).map((n) => `- ${n}`).join("\n")}${others > 0 ? `\n\nYour other ${formatMoney(others)} pays ${others >= due.total ? "all of that" : `${formatMoney(due.total - must)} of it`}.` : ""}` : `**Nothing is due by ${formatMedium(due.until)}**, so all of it can be shared out.`;
  if (free <= 0) {
    return {
      words: [
        `**All of the ${formatMoney(pot)} is spoken for${free < 0 ? `, and it is ${formatMoney(-free)} short` : ""}.** So there is nothing free to share out until more comes in.`,
        first.replace(/^\*\*First, what/, "**What").replace(/\*\*\n/, "**\n"),
        untilPay(pot, others, d),
      ]
        .filter(Boolean)
        .join("\n\n"),
      about,
    };
  }
  const fixed = new Set([...d.reference.bills, ...d.reference.subscriptions, "Transfer fees"]);
  const usual = usualMonthParts(d.rows, d.asOf);
  const held = new Set((d.safe?.allocations?.lines ?? []).filter((l) => l.held > 0).map((l) => l.line.kind));
  const parts = (usual?.parts ?? []).filter((p) => !fixed.has(p.name) && !held.has(p.name) && p.times >= 2 && p.each > 0).slice(0, 5);
  const sum = parts.reduce((s, p) => s + p.each, 0);
  const shares = parts.map((p) => ({ name: p.name, amount: Math.floor((free * p.each) / sum) }));
  const lost = free - shares.reduce((s, p) => s + p.amount, 0);
  if (shares[0]) shares[0] = { ...shares[0], amount: shares[0].amount + lost };
  const pace = usually(d).day;
  const perDay = Math.floor(free / span);
  return {
    words: [
      first,
      `**Then ${formatMoney(free)} is left for ${days(span)}, ${formatMoney(perDay)} a day.**${pace > 0 ? ` A usual day of yours is ${formatMoney(pace)}, so ${perDay >= pace ? "it carries you" : "it has to be tighter than usual"}.` : ""}`,
      shares.length > 0 ? `Shared the way your usual months go:\n${shares.map((p) => `- ${p.name}: ${formatMoney(p.amount)}`).join("\n")}` : "",
      "Press one below and it comes back as a card to check. Nothing is set until you add it.",
    ]
      .filter(Boolean)
      .join("\n\n"),
    about,
    says: shares.slice(0, 2).map((p) => ({ label: `Allocate ${formatMoney(p.amount)} for ${p.name}`, words: `allocate ${plain(p.amount)} for ${p.name}` })),
  };
}

function byBalanceAnswer(q: Extract<PlainQuestion, { kind: "byBalance" }>, d: PlainData): PlainAnswer {
  const wallets = heldIn(d.reference.wallets, d);
  const each = d.reference.wallets.filter((w) => walletBalance(d.transactions, w) > 0).map((w) => `${w} ${formatMoney(walletBalance(d.transactions, w))}`);
  const from = addDays(d.asOf, -92);
  const same = q.item === null ? [] : d.rows.filter((t) => t.type === "Spending" && t.item === q.item && t.date >= from && t.date <= d.asOf && t.total > 0).map((t) => t.total).sort((a, b) => a - b);
  const usual = same.length > 0 ? (same[Math.floor((same.length - 1) / 2)] ?? 0) : 0;
  const price = q.price && q.price > 0 ? q.price : usual;
  const due = dueAhead(d);
  const left = wallets - price;
  const what = q.item ?? "it";
  return {
    words: [
      price > 0
        ? `**By balance alone, ${left >= 0 ? "yes" : "no"}.** ${q.price ? `At ${formatMoney(price)}` : `${what} usually takes ${formatMoney(price)} a time (the middle of your last ${same.length})`}, ${left >= 0 ? `so your wallets go from ${formatMoney(wallets)} to ${formatMoney(left)}` : `so your wallets' ${formatMoney(wallets)} are ${formatMoney(-left)} short`}.`
        : `**By balance alone, anything up to ${formatMoney(wallets)}.**`,
      `Held now: ${list(each) || "nothing in any wallet"}.`,
      due.total > 0 ? `The budget and safe to spend say less because ${formatMoney(due.total)} of it falls due or is set aside by ${formatMedium(due.until)}. Spending into that is possible, and has to be put back before then.` : "",
    ]
      .filter(Boolean)
      .join("\n\n"),
    about: "whether the thing they asked about just before fits what their wallets hold, leaving the budget out of it",
  };
}

function incomeAndDebtAnswer(d: PlainData): PlainAnswer {
  const year = d.asOf.slice(0, 4);
  const month = d.asOf.slice(0, 7);
  const payable = d.debts.filter((x) => x.kind === "payable" && x.form !== "pass-through");
  const ids = new Set(payable.map((x) => x.id));
  const span = (key: string): { readonly income: Centavos; readonly borrowed: Centavos } => {
    const rows = d.rows.filter((t) => t.date.startsWith(key) && t.date <= d.asOf);
    return { income: rows.reduce((s, t) => s + incomeOf(t), 0), borrowed: rows.filter((t) => t.debtId && ids.has(t.debtId) && t.debtEffect === "draw").reduce((s, t) => s + t.total, 0) };
  };
  const line = (name: string, s: { readonly income: Centavos; readonly borrowed: Centavos }): string => `| ${name} | ${formatMoney(s.income)} | ${formatMoney(s.borrowed)} | ${formatMoney(s.income + s.borrowed)} |`;
  const owed = payable.map((x) => ({ name: x.name, owed: outstandingOf(d.transactions, x.id) })).filter((x) => x.owed > 0);
  const [y, m] = [span(year), span(month)];
  return {
    words: [
      `**${formatMoney(m.income + m.borrowed)} came in this month, income and borrowed money together.**`,
      ["| | Income | Borrowed | Together |", "| --- | ---: | ---: | ---: |", line(`${MONTH_NAMES[Number(d.asOf.slice(5, 7)) - 1]} ${year} so far`, m), line(`${year} so far`, y)].join("\n"),
      owed.length > 0 ? `Still owed now: ${formatMoney(owed.reduce((s, x) => s + x.owed, 0))} (${owed.map((x) => `${x.name} ${formatMoney(x.owed)}`).join(", ")}). Borrowed money is not income: it goes back.` : "Nothing is owed now. Borrowed money is not income: it goes back.",
    ].join("\n\n"),
    about: "what came in as income and what was borrowed, together and apart",
  };
}

export function plainAnswer(q: PlainQuestion, d: PlainData): PlainAnswer {
  switch (q.kind) {
    case "draws":
      return drawsAnswer(q.debt, d);
    case "monthEnd":
      return monthEndAnswer(d);
    case "risky":
      return riskyAnswer(q, d);
    case "emergency":
      return emergencyAnswer(d);
    case "spendAll":
      return spendAllAnswer(d);
    case "splitHeld":
      return splitAnswer(q, d);
    case "byBalance":
      return byBalanceAnswer(q, d);
    case "incomeAndDebt":
      return incomeAndDebtAnswer(d);
  }
}
