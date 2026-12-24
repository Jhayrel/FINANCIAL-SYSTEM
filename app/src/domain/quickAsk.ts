/**
 * Everyday questions about the month, answered from the app's own figures.
 *
 * The owner, 27 October 2026: "improve the ai and system ... make sure it
 * knows better like better reasoning. improve also the recognition". With
 * the model off, "what's my biggest expense this month?", "am i over
 * budget?", "how much is my savings?" and "how much did i save this month?"
 * were answered with the month's summary, and "magkano natitira sa budget
 * ko?" with next month's suggested budget. Each is a figure the Dashboard
 * and the Budget screen already show; they are said here from the same
 * figures (`monthPlan.ts`, `kinds.ts`), so the chat cannot disagree with
 * the screens, model or no model.
 */
import { namesWindow, percentOf, windowOf } from "./charts";
import { costByKind } from "./kinds";
import type { Debt, NetWorth } from "./debt";
import { addDays, formatMedium } from "./dates";
import { lastsWords, type MonthBrief } from "./monthPlan";
import type { Centavos } from "./money";
import { accountsIn } from "./betweenAccounts";
import { inPeriod } from "./pickAsk";
import { asksAfterBills } from "./safeAsk";
import { costOf, incomeOf } from "./totals";
import type { IsoDate, Transaction } from "./types";

export type QuickAsk =
  | {
      readonly kind: "biggest";
      readonly month: "this" | "last";
      readonly span?: "week" | "today" | undefined;
      readonly all?: boolean | undefined;
      /**
       * Any other period, as said: read with the charts' windows. "What did I
       * spend the most on in September" and "top spending this year" were
       * answered with November, and the AI was handed November's figures to
       * answer them with (4 November 2026 sweep).
       */
      readonly period?: string | undefined;
    }
  /** With the words that name a month gone by, when they do: "how much was left in my budget last month". */
  | { readonly kind: "budget"; readonly period?: string }
  | { readonly kind: "savings" }
  | { readonly kind: "saved" }
  /** "How much is in my gcash?", "magkano pera ko?": one wallet, or every account. */
  | {
      readonly kind: "balance";
      readonly wallet: string | null;
      /** The other accounts named beside it: "how much is in Cash and Savings Bank together" (23 December 2026 sweep: only one was answered). */
      readonly also?: readonly string[] | undefined;
      /** Asked which holds more, or by how much. */
      readonly against?: boolean | undefined;
    }
  | { readonly kind: "worth" }
  /** "How much did I receive this month?": money that came in, by source. */
  | { readonly kind: "received"; readonly month: "this" | "last" }
  /** "List my subscriptions", "what are my bills?": the lists, paid or still to pay this month. */
  | { readonly kind: "recurring"; readonly which: "bills" | "subscriptions" | "both" };

const BIGGEST =
  /\b(?:biggest|largest|highest|top|most)\b[^?.!]{0,30}\b(?:expenses?|spending|spend|costs?|gastos|categor(?:y|ies)|kinds?)\b|\bwhere\s+(?:(?:did|does|do)\s+)?(?:most\s+of\s+)?(?:all\s+)?my\s+money\s+(?:go|goes|went|is\s+going)\b|\bsaan\s+(?:napunta|nauubos)\b|\bwhat\s+(?:did|do)\s+i\s+spend\s+(?:the\s+)?most\s+on\b|\bpinaka\s*malaki\b[^?.!]{0,20}\bgastos\b/i;
const BREAKDOWN = /\b(?:breakdown|break\s*down|split)\b[^?.!]{0,30}\b(?:spending|spend|spent|expenses?|gastos)\b|\b(?:spending|expenses?)\s+(?:breakdown|by\s+(?:kind|category|item))\b/i;
const BUDGET =
  /\b(?:am\s+i|are\s+we|did\s+i\s+go|have\s+i\s+gone|is\s+my\s+spending)\s+(?:over|above|past|within|under)\s+(?:my\s+|the\s+)?budget\b|\bover\s+(?:my\s+|the\s+)?budget\s*\?|\blagpas\b[^?.!]{0,20}\bbudget\b|\b(?:how\s+much|magkano|what'?s|what\s+is)\b[^?.!]{0,30}\b(?:left|natitira|matitira|remaining|natira)\b[^?.!]{0,20}\bbudget\b|\bbudget\b[^?.!]{0,20}\b(?:left|natitira|remaining|natira)\b|\bhow\s+(?:is|'?s)\s+my\s+budget\b/i;
const SAVINGS = /\b(?:how\s+much|magkano|what'?s|what\s+is|show)\b[^?.!]{0,15}\b(?:is\s+|are\s+)?(?:my|aking)\s+(?:savings?|ipon)\b|\bmy\s+savings?\s+(?:balance|total)\b|\bmagkano\s+(?:na\s+)?(?:ang\s+)?(?:ipon|naipon)\b/i;
const SAVED = /\bhow\s+much\s+(?:did|have)\s+i\s+(?:save|saved|kept|keep)\b|\bmagkano\s+(?:ang\s+)?(?:na\s*)?ipon\s+ko\s+(?:this|ngayong)\b/i;

const WORTH = /\bnet\s*worth\b|\bhow\s+(?:rich|much\s+am\s+i\s+worth)\b|\bnetworth\b/i;
const MONEY_NOW = /\b(?:how\s+much|magkano|what'?s|what\s+is|show)\b[^?.!]{0,25}\b(?:money|pera|cash\s+on\s+hand|balance|balances)\b|\bmagkano\s+(?:ang\s+)?(?:pera|laman)\b|\bhow\s+much\s+(?:do\s+i\s+have|money\s+do\s+i\s+have)\b/i;
const RECEIVED = /\b(?:how\s+much|magkano|what|total)\b[^?.!]{0,25}\b(?:did\s+i\s+)?(?:receive|received|get|got|came\s+in|come\s+in|earn|earned|income|natanggap|kinita)\b[^?.!]{0,25}\b(?:this|last|ngayong|nakaraang)\s+(?:month|buwan)\b/i;
const RECURRING = /\b(?:list|show|what\s+are|what'?s|which\s+are|ano\s+ang)\b[^?.!]{0,15}\b(?:my\s+)?(bills\s+and\s+subscriptions|subscriptions?|subs|bills)\b(?![^?.!]*\b(?:due|to\s+pay|left|unpaid|budget)\b)/i;
// "What is my budget this month?" was answered with the month's summary with the AI off (2 November 2026).
const BUDGET_STATUS = /^\s*(?:show|see|check|view)\s+(?:me\s+)?(?:my\s+|the\s+)?budget\s*\??\s*$|\bwhy\s+(?:is|am)\s+(?:my\s+budget|i)\s+(?:over|under|short)\b|\bbudget\s+status\b|^\s*(?:what(?:'s|\s+is)|how\s+much\s+is)\s+(?:my\s+|the\s+)budget(?:\s+(?:this\s+month|for\s+this\s+month|now|right\s+now|today))?\s*\??\s*$/i;

/** The words that only ask for care or say what the answer is for. */
const withoutAsides = (t: string): string =>
  t
    .replace(/\b(?:and\s+)?(?:please\s+)?make\s+sure\s+(?:that\s+)?(?:it'?s|its|it\s+is|you'?re|you\s+are|the\s+\w+\s+(?:is|are))\s+(?:accurate|correct|right|exact|complete|detailed)\b/gi, " ")
    .replace(/\b(?:be\s+)?(?:accurate(?:ly)?|precise(?:ly)?)\s*(?:please|pls)?\b/gi, " ")
    .replace(/\bso\s+(?:that\s+)?(?:i|we)\s+can\s+(?:do\s+)?(?:my\s+|our\s+|a\s+)?(?:budget(?:ing)?|plan(?:ning)?)\b/gi, " ")
    .replace(/\b(?:please|pls|thanks?|thank\s+you|po)\b/gi, " ");

/** The question, or null. A kind of spending named ("food budget left") is a limit's question, not this. */
export function readQuickAsk(text: string, kinds: readonly string[] = [], wallets: readonly string[] = []): QuickAsk | null {
  const t = text.trim();
  /*
   * Counted without what only asks for care: "so I can do Budgeting. Make
   * sure its accurate" took a breakdown past 18 words, and the chart reader
   * answered it instead (owner's phone, 3 November 2026).
   */
  if (!t || withoutAsides(t).split(/\s+/).filter(Boolean).length > 18) return null;
  // Asked about, not entered: no figure in it ("how much is in my gcash", never "gcash 500").
  const noFigure = !/\d/.test(t.replace(/\b20\d{2}\b/g, ""));
  // "Show my wallets", "list my accounts": every account and what it holds (22 December 2026 sweep).
  if (/^\s*(?:please\s+|pls\s+|can\s+you\s+)?(?:show|list|view|see|display|what\s+are|check)\s+(?:me\s+)?(?:all\s+)?(?:of\s+)?(?:my\s+|the\s+)?(?:wallets?|accounts?)(?:\s+(?:balances?|and\s+(?:their\s+)?balances?))?\s*[?.!]*\s*$/i.test(t)) return { kind: "balance", wallet: null };
  if (noFigure && WORTH.test(t)) return { kind: "worth" };
  if (noFigure && RECEIVED.test(t)) return { kind: "received", month: /\blast\b|nakaraang/i.test(t) ? "last" : "this" };
  if (noFigure && RECURRING.test(t)) {
    const w = (RECURRING.exec(t)?.[1] ?? "").toLowerCase();
    return { kind: "recurring", which: w.startsWith("bills and") ? "both" : w.startsWith("bill") ? "bills" : "subscriptions" };
  }
  if (noFigure) {
    const every = accountsIn(t, wallets);
    const named = every[0];
    const asksIn = /\b(?:how\s+much|magkano|what'?s|what\s+is|balance|laman|left)\b/i.test(t) && /\b(?:in|on|sa|my|ng|balance|laman|left|have)\b/i.test(t);
    /*
     * What an account held in a time gone by is not what it holds now: "how
     * much did I have in Wallet B in july" was answered with today's balance
     * (23 December 2026 sweep). `balanceThen.ts` has the day's own.
     */
    const now = t.replace(/\b(?:this\s+(?:month|week|year)|(?:right\s+)?now|today|ngayon\w*|as\s+of\s+(?:now|today))\b/gi, " ");
    const gone = namesWindow(now) || /\b(?:yesterday|kahapon|ago|nakaraang)\b/i.test(now);
    // What was moved there is not what it holds: "how much did I transfer to Savings Bank" (`movedAsk.ts`).
    const didMove = /\b(?:did|have|has)\s+(?:i|we)\s+(?:\w+\s+)?(?:transfer\w*|mov\w+|deposit\w*|put|sen[dt]|withdr\w+|t(?:ake|ook|aken)|saved?|add(?:ed)?)\b|\bwent\s+(?:in)?to\b/i.test(t);
    // Nor what went out of it or came into it: "compare Wallet A and Wallet B spending this year" was told which holds more (24 December 2026 replay).
    const flows = /\b(?:spending|expenses?|income|earn\w*|receiv\w*|interest|cashback)\b/i.test(t);
    const against = every.length > 1 && /\b(?:which|compared?|more|less|higher|lower|bigger|smaller|difference|versus|vs\.?|than|or)\b/i.test(t);
    const together = every.length > 1 && /\b(?:total|sum|together|combined|altogether|added)\b/i.test(t);
    if (named && every.length > 1 && (asksIn || against || together) && !gone && !didMove && !flows && !/\b(?:spend|spent|gastos|nagastos|budget|limit|paid|pay|credit|loan|utang|fees?|from|transfers?|move|when|why)\b/i.test(t))
      return { kind: "balance", wallet: named, also: every.slice(1), ...(against ? { against: true } : {}) };
    if (named && every.length === 1 && asksIn && !gone && !didMove && !flows && !/\b(?:spend|spent|gastos|nagastos|budget|limit|paid|pay|credit|loan|utang)\b/i.test(t)) return { kind: "balance", wallet: named };
    /*
     * "Can you show me the flow where my money went this month" is where it
     * went, not what each account holds: it was answered with Balance by
     * account (owner, 24 November 2026).
     */
    const wentWhere = /\bwhere\b[^?.!]{0,25}\bmoney\s+(?:go|goes|went|is\s+going)\b|\bflow\b|\bnapunta\b|\bmoney\s+(?:went|goes|came|comes)\b/i.test(t);
    // "How much is in all my wallets together", "total of all my accounts".
    const everyAccount = !named && /\b(?:how\s+much|magkano|what'?s|what\s+is|total|sum)\b/i.test(t) && /\b(?:in|of|across|on|sa)\s+(?:all\s+(?:of\s+)?)?(?:my|the|our)?\s*(?:spending\s+)?(?:wallets|accounts)\b/i.test(t) && !didMove && !/\b(?:transfers?|move|entries|from)\b/i.test(t);
    if ((MONEY_NOW.test(t) || everyAccount) && !asksAfterBills(t) && !wentWhere && !gone && !/\b(?:spend|spent|gastos|nagastos|budget|save|saved|owe|debt|utang|need|credit|loan)\b/i.test(t)) return { kind: "balance", wallet: null };
  }
  if (BUDGET_STATUS.test(t)) return { kind: "budget" };
  const flat = ` ${t.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
  const namesKind = kinds.some((k) => {
    const w = k.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    return w.length > 2 && flat.includes(` ${w} `);
  });
  // Another month's saving is `savedAsk.ts`'s: "how much did I save in july" was answered with August.
  const anotherTime = namesWindow(t.replace(/\b(?:this\s+month|(?:right\s+)?now|today|ngayon\w*)\b/gi, " "));
  if (SAVED.test(t) && !anotherTime && !/\b(?:per|a|each)\s+month\s+for\b|\bto\s+(?:have|reach|buy)\b/i.test(t)) return { kind: "saved" };
  if (SAVINGS.test(t)) return { kind: "savings" };
  // "i need a breakdown of my spending this month": every kind, biggest first (owner's chat, 1 November 2026).
  const breakdown = BREAKDOWN.test(t) && !/\b(?:chart|graph|pie|bars?|trend)\b/i.test(t);
  if (BIGGEST.test(t) || breakdown) {
    // By wallet is the chart table's answer, which groups by wallet: this one lists kinds.
    if (/\b(?:by|per|each|every)\s+(?:wallets?|accounts?)\b/i.test(t)) return null;
    const span = /\bthis\s+week\b|\bngayong\s+linggo\b/i.test(t) ? "week" : /\btoday\b|\bngayon\b/i.test(t) ? "today" : undefined;
    const month = /\blast\s+month\b|\bnakaraang\s+buwan\b/i.test(t) ? "last" : "this";
    const plain = span !== undefined || month === "last" || /\bthis\s+month\b|\bngayong\s+buwan\b/i.test(t);
    const period = !plain && namesWindow(withoutAsides(t)) ? withoutAsides(t) : undefined;
    return { kind: "biggest", month, ...(span ? { span } : {}), ...(breakdown ? { all: true } : {}), ...(period ? { period } : {}) };
  }
  if (BUDGET.test(t) && !namesKind && !/\b(?:next\s+month|set|make|change|propose|recommend|suggest)\b/i.test(t)) {
    // Another month's budget is that month's: "last month" was answered with this one's (23 December 2026 sweep).
    const other = t.replace(/\b(?:this\s+(?:month|week|year)|(?:right\s+)?now|today|ngayon\w*)\b/gi, " ");
    return namesWindow(other) ? { kind: "budget", period: other } : { kind: "budget" };
  }
  return null;
}

export interface QuickFacts {
  readonly brief: MonthBrief;
  /** The month as a name: "October 2026". */
  readonly name: string;
  readonly transactions: readonly Transaction[];
  readonly debts: readonly Debt[];
  readonly asOf: IsoDate;
  /** Each savings account and what it holds. */
  readonly savings: readonly { readonly name: string; readonly holds: Centavos }[];
  /** What went into savings this month, by transfer. */
  readonly movedToSavings: Centavos;
  /** Every spending wallet and what it holds, for "how much is in my gcash". */
  readonly wallets?: readonly { readonly name: string; readonly holds: Centavos }[] | undefined;
  /** As the top bar shows it (`netWorth`). */
  readonly worth?: NetWorth | undefined;
  /** The month is over, so what is left of its budget is not left to spend. */
  readonly closed?: boolean | undefined;
}

export function quickAnswer(ask: QuickAsk, f: QuickFacts, money: (c: Centavos) => string): string {
  const { brief, name } = f;
  const t = brief.tracks;
  if (ask.kind === "balance") {
    const wallets = f.wallets ?? [];
    if (ask.wallet && ask.also?.length) {
      const held = [ask.wallet, ...ask.also].map((a) => ({ name: a, holds: [...wallets, ...f.savings].find((x) => x.name === a)?.holds ?? 0 }));
      const names = `${held.slice(0, -1).map((h) => h.name).join(", ")} and ${held[held.length - 1]?.name}`;
      const [top, next] = [...held].sort((a, b) => b.holds - a.holds);
      const under = held.filter((h) => h.holds < 0).map((h) => h.name);
      const lead =
        ask.against && top && next
          ? top.holds === next.holds && held.length === 2
            ? `**${names} hold the same: ${money(top.holds)} each**, going by your entries up to ${formatMedium(f.asOf)}.`
            : `**${top.name} holds ${held.length === 2 ? `${money(top.holds - next.holds)} more` : "the most"}**: ${money(top.holds)}${held.length === 2 ? `, against ${money(next.holds)} in ${next.name}` : ""}, going by your entries up to ${formatMedium(f.asOf)}.`
          : `**${names} hold ${money(held.reduce((s, h) => s + h.holds, 0))} together**, going by your entries up to ${formatMedium(f.asOf)}.`;
      return [
        lead,
        ...(ask.against && held.length === 2 ? [] : held.map((h) => `- ${h.name}: ${money(h.holds)}`)),
        under.length > 0 ? `${under.join(" and ")} ${under.length === 1 ? "is" : "are"} below zero, which ${ask.against ? "no account can be" : "lowers the total"}: an entry is missing or has the wrong wallet.` : "",
      ]
        .filter(Boolean)
        .join("\n");
    }
    if (ask.wallet) {
      const w = wallets.find((x) => x.name === ask.wallet) ?? f.savings.find((x) => x.name === ask.wallet);
      const holds = w?.holds ?? 0;
      return `**${ask.wallet} holds ${money(holds)}**, going by your entries up to ${formatMedium(f.asOf)}.${holds < 0 ? " Below zero: an entry is missing or has the wrong wallet. Check it against the app." : " If the app shows a different figure, an entry is missing or has the wrong wallet."}`;
    }
    const spending = wallets.reduce((s, x) => s + x.holds, 0);
    const saved = f.savings.reduce((s, x) => s + x.holds, 0);
    const safe = brief.safe ? Math.max(0, brief.safe.safe) : null;
    return [
      `**Your spending wallets hold ${money(spending)}.**`,
      ...wallets.map((x) => `- ${x.name}: ${money(x.holds)}`),
      f.savings.length > 0 ? `Savings, apart from them: ${money(saved)} (${f.savings.map((x) => `${x.name} ${money(x.holds)}`).join(", ")}).` : "",
      safe !== null && brief.safe ? `Safe to spend ${lastsWords(brief.safe, brief.month)} is ${money(safe)}, after the bills, debt payments and plans still to pay.` : "",
    ]
      .filter(Boolean)
      .join("\n");
  }
  if (ask.kind === "worth") {
    const w = f.worth;
    if (!w) return "Net worth is on the top bar of every screen.";
    return [
      `**Your net worth is ${money(w.total)}.**`,
      `- Spending wallets: ${money(w.wallets)}`,
      `- Savings: ${money(w.savings)}`,
      w.receivables > 0 ? `- Owed to you: ${money(w.receivables)}` : "",
      w.payables > 0 ? `- You owe: −${money(w.payables)}` : "",
      "It is everything you hold and are owed, less what you owe; it is not what you can spend.",
    ]
      .filter(Boolean)
      .join("\n");
  }
  if (ask.kind === "received") {
    const y = Number(f.asOf.slice(0, 4));
    const m = Number(f.asOf.slice(5, 7));
    const back = ask.month === "last" ? (m === 1 ? { y: y - 1, m: 12 } : { y, m: m - 1 }) : { y, m };
    const key = `${back.y}-${String(back.m).padStart(2, "0")}`;
    const when = ask.month === "last" ? "last month" : `${name} so far`;
    // Income as the Dashboard's "came in" counts it: opening balances and moves between your own accounts are not income.
    const rows = f.transactions.filter((r) => r.date.startsWith(key) && r.date <= f.asOf && incomeOf(r) > 0 && r.category !== "Opening");
    const total = rows.reduce((s, r) => s + incomeOf(r), 0);
    if (total <= 0) return `Nothing came in ${when}.`;
    const by = new Map<string, Centavos>();
    for (const r of rows) {
      const k = r.item.trim() || r.description.trim() || "Income";
      by.set(k, (by.get(k) ?? 0) + incomeOf(r));
    }
    const top = [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
    return [`**${money(total)} came in ${when}**, over ${rows.length} ${rows.length === 1 ? "entry" : "entries"}:`, ...top.map(([k, v]) => `- ${k}: ${money(v)}`)].join("\n");
  }
  if (ask.kind === "recurring") {
    const list = brief.bills.bills.filter((b) => ask.which === "both" || (ask.which === "bills" ? b.category === "Bills" : b.category === "Subscriptions"));
    const what = ask.which === "both" ? "bills and subscriptions" : ask.which;
    if (list.length === 0) return `You have no ${what} on your list. Add them in Settings, Categories, and each is expected every month.`;
    const lines = list.map((b) => `- ${b.item}: ${money(b.amount)}, ${b.state === "paid" ? `paid${b.paidOn ? ` ${formatMedium(b.paidOn)}` : ""}` : b.state === "late" ? `late${b.dueOn ? `, expected ${formatMedium(b.dueOn)}` : ""}` : b.dueOn ? `expected ${formatMedium(b.dueOn)}` : "still to pay"}`);
    const total = list.reduce((s, b) => s + b.amount, 0);
    return [`**Your ${what}, ${money(total)} a month:**`, ...lines, brief.bills.neverPaid.length > 0 ? `Never paid yet, so no amount to expect: ${brief.bills.neverPaid.join(", ")}.` : ""].filter(Boolean).join("\n");
  }
  if (ask.kind === "biggest") {
    const y = Number(f.asOf.slice(0, 4));
    const m = Number(f.asOf.slice(5, 7));
    const back = ask.month === "last" ? (m === 1 ? { y: y - 1, m: 12 } : { y, m: m - 1 }) : { y, m };
    const key = `${back.y}-${String(back.m).padStart(2, "0")}`;
    // This week runs from Monday; today is today (27 October 2026 sweep: "this week" got the month).
    const weekStart = addDays(f.asOf, -((new Date(`${f.asOf}T00:00:00Z`).getUTCDay() + 6) % 7));
    const from = ask.span === "week" ? weekStart : ask.span === "today" ? f.asOf : null;
    const win = ask.period ? windowOf(ask.period, f.asOf) : null;
    const rows = f.transactions.filter((r) => (win ? r.date >= win.from && r.date <= win.to : from ? r.date >= from : r.date.startsWith(key)) && r.date <= f.asOf);
    const kinds = costByKind(rows, f.debts).slice(0, ask.all ? 20 : 5);
    const spanName = win ? (win.from < "1000" ? "since your first entry" : `${inPeriod(win.name)}${win.to >= f.asOf && win.from <= f.asOf ? " so far" : ""}`) : ask.span === "week" ? `this week (since ${formatMedium(weekStart)})` : ask.span === "today" ? "today" : null;
    /*
     * The 1st of the month, nothing spent yet: "Show my highest spending in
     * chart" on November 1 was told only that (owner's chat, 1 November
     * 2026). Said, then last month's, which is what there is to show.
     */
    if (kinds.length === 0 && ask.month === "this" && !ask.span && !win) {
      const last = quickAnswer({ ...ask, month: "last" }, f, money);
      return /^Nothing was spent/.test(last) ? `Nothing was spent in ${name} yet, or last month.` : `Nothing was spent in ${name} yet, so here is last month.\n${last}`;
    }
    // "Yet" only of days still running: nothing more can be spent last week.
    if (kinds.length === 0) return `Nothing was spent ${spanName ?? (ask.month === "last" ? "last month" : `in ${name}`)}${(win && win.to < f.asOf) || (!win && !from && ask.month === "last") ? "" : " yet"}.`;
    const total = rows.reduce((s, r) => s + Math.max(0, costOf(r)), 0);
    // One entry over several days is one entry: its days' shares together (`covers.ts`).
    const entries = new Map<string, { row: Transaction; cost: Centavos }>();
    for (const r of rows) {
      if (costOf(r) <= 0) continue;
      const key = r.coveredBy ?? r.id;
      const at = entries.get(key);
      entries.set(key, at ? { row: r.date < at.row.date ? r : at.row, cost: at.cost + costOf(r) } : { row: r, cost: costOf(r) });
    }
    const biggest = [...entries.values()].sort((a, b) => b.cost - a.cost)[0];
    const top = biggest?.row;
    const topCost = biggest?.cost ?? 0;
    const said = top ? top.description.replace(/(?:,\s*)?day \d+ of \d+\s*$/i, "").replace(/[,\s]+$/, "").trim() : "";
    const when = spanName ?? (ask.month === "last" ? "last month" : `${name} so far`);
    return [
      `**${kinds[0]!.name} is the biggest, ${money(kinds[0]!.amount)}** of ${money(total)} spent ${when}.`,
      ...kinds.map((k) => `- ${k.name}: ${money(k.amount)}${total > 0 ? ` (${percentOf(k.amount, total)})` : ""}`),
      top ? `The largest single entry was #${String(top.recordNumber).padStart(4, "0")}, ${top.item || top.type} ${money(topCost)}${said ? ` (${said.slice(0, 50)})` : ""}.` : "",
    ]
      .filter(Boolean)
      .join("\n");
  }
  if (ask.kind === "budget") {
    if (t.combined.budget <= 0) return `${name} has no budget set, so nothing to be over or under. ${money(t.combined.spent)} ${f.closed ? "was spent" : "is spent so far"}. Set one on the Budget screen, or say "set my budget to 20000".`;
    const left = t.combined.remaining;
    const day = brief.safe?.budgetPerDay ?? null;
    const lines = [
      left < 0
        ? `**Over the budget by ${money(-left)}.** ${money(t.combined.spent)} spent of ${money(t.combined.budget)} in ${name}.`
        : `**Within the budget: ${money(left)} left** of ${money(t.combined.budget)} in ${name}, ${money(t.combined.spent)} spent.`,
      `- Spending: ${money(t.spending.spent)} of ${money(t.spending.budget)}, ${t.spending.remaining < 0 ? `${money(-t.spending.remaining)} over` : `${money(t.spending.remaining)} left`}${day !== null && t.spending.remaining > 0 && brief.daysLeft > 0 ? `, ${money(day)} a day for the ${brief.daysLeft} ${brief.daysLeft === 1 ? "day" : "days"} left` : ""}`,
      `- Bills and subscriptions: ${money(t.billsSubs.spent)} of ${money(t.billsSubs.budget)}, ${t.billsSubs.remaining < 0 ? `${money(-t.billsSubs.remaining)} over` : `${money(t.billsSubs.remaining)} left`}`,
    ];
    // The budget is the plan; the money decides what can be spent (`safeAsk.ts`).
    if (brief.safe && left > 0 && brief.safe.safe < t.spending.remaining) lines.push(`Your wallets cover less than that: safe to spend ${lastsWords(brief.safe, brief.month)} is ${money(Math.max(0, brief.safe.safe))}.`);
    return lines.join("\n");
  }
  if (ask.kind === "savings") {
    const total = f.savings.reduce((s, a) => s + a.holds, 0);
    if (f.savings.length === 0) return "You have no savings account on your list. Add one in Settings, Accounts.";
    return [`**Your savings hold ${money(total)}.**`, ...f.savings.map((a) => `- ${a.name}: ${money(a.holds)}`), f.movedToSavings > 0 ? `${money(f.movedToSavings)} went into them in ${name}.` : ""]
      .filter(Boolean)
      .join("\n");
  }
  // Saved this month: what came in less what went out, and what was moved into savings.
  const kept = brief.kept;
  return [
    kept >= 0 ? `**You kept ${money(kept)} in ${name} so far:** ${money(brief.cameIn)} came in and ${money(brief.wentOut)} went out.` : `**Nothing was kept in ${name} so far: ${money(-kept)} more went out than came in** (${money(brief.cameIn)} in, ${money(brief.wentOut)} out).`,
    f.movedToSavings > 0 ? `${money(f.movedToSavings)} was moved into savings this month.` : "Nothing was moved into savings this month.",
  ].join(" ");
}

/**
 * "Use ai", "ask the AI instead", "answer that with gemini": the answer just
 * written on this device, from the model. It was sent as a question of its
 * own and got "Sure, I'm here to help." (owner's phone, 3 November 2026).
 */
export function asksToUseAi(text: string): boolean {
  return /^\s*(?:(?:pls|please|ok(?:ay)?|then|so|just|now|can\s+you)\s+)*(?:use|ask|try|answer\s+(?:it\s+|that\s+|this\s+)?(?:with|using)|with|via)\s+(?:the\s+|an?\s+)?(?:ai|a\.i\.?|model|gemini|gpt)(?:\s+(?:please|pls|instead|po|for\s+(?:that|this|it)|on\s+(?:that|this|it)|to\s+answer(?:\s+(?:that|this|it))?))*\s*[.!?]*\s*$/i.test(text);
}
