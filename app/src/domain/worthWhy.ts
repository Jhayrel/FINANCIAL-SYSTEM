/**
 * "Why did my net worth change since last month", "why did my savings go
 * down in July", "what happened to Wallet B this month": what stood there
 * before, what stands there after, and every peso between the two.
 *
 * The parts always add up to the change exactly. What a month's report
 * leaves out (an entry with no category, an opening balance, a debt written
 * off, an entry paid now for days in another month) is a line of its own,
 * never a difference left unsaid. 23 December 2026 sweep: this went to the
 * model with nothing worked out.
 */
import { accountsIn } from "./betweenAccounts";
import { walletBalance } from "./balances";
import { formatMedium, addDays, lastOfMonth } from "./dates";
import { netWorth, positionsOf, type Debt } from "./debt";
import { stretchIn, thisMonth, withoutStretch, type FigureAnswer } from "./figureAsk";
import { kindOf } from "./kinds";
import { formatMoney, type Centavos } from "./money";
import { costOf, incomeOf } from "./totals";
import type { IsoDate, ReferenceLists, Transaction } from "./types";

export interface WorthWhy {
  /** "money" is the spending wallets together. */
  readonly of: "worth" | "savings" | "money" | "account";
  readonly account: string | null;
  readonly from: IsoDate;
  readonly to: IsoDate;
  /** "in July 2026", "since July 31, 2026". */
  readonly when: string;
  /** Which way they take it to have gone. */
  readonly way: "up" | "down" | null;
}

const UP = String.raw`go(?:es|ing)?\s+up|went\s+up|gone\s+up|increas(?:e|es|ed|ing)|grow(?:s|n|ing)?|grew|r[io]se(?:s|n)?|rising|higher|more|bigger|better|high|big|tumaas|lumaki`;
const DOWN = String.raw`go(?:es|ing)?\s+down|went\s+down|gone\s+down|drop(?:s|ped|ping)?|f[ae]ll(?:s|en|ing)?|decreas(?:e|es|ed|ing)|shr[iau]nk(?:s|en|ing)?|lower|less|smaller|worse|low|small|disappear(?:ed|ing)?|gone|bumaba|nabawasan|lumiit`;
const TURNED = String.raw`chang(?:e|es|ed|ing)|mov(?:e|es|ed|ing)|different|nagbago|nag-?iba`;
const LEAD = /^\s*(?:(?:ok(?:ay)?|so|and|but|now|then|hey|wait|please|pls|can\s+you|tell\s+me|explain|do\s+you\s+know)\b[\s,]*)*/i;
const WHY = /^(?:why|bakit|how\s+come|what(?:'s|\s+is)?\s+(?:made|makes|caused|causes|behind|the\s+reason(?:\s+(?:for|why))?)|(?:the\s+)?reason(?:\s+why)?)\b/i;
const HAPPENED = /^(?:what(?:'s|\s+has|\s+had)?\s+(?:happened|happening|changed|moved)(?:\s+(?:to|with|in|on))?|ano(?:ng)?\s+nangyari(?:\s+sa)?)\b/i;
const LITTLE = /\b(?:my|the|a|an|is|are|was|were|did|do|does|has|have|had|it|its|so|too|that|this|much|by|a\s+lot|in|on|of|for|to|from|than|since|compared|with|vs|total|all|ang|ko|yung|ng|sa|na|then|there|now|really|even|over|and|again|like)\b/gi;

/** The question, or null. Below zero is `belowZero.ts`'s, and a sum in it is something else. */
export function readWorthWhy(said: string, reference: ReferenceLists, asOf: IsoDate): WorthWhy | null {
  const t = said.trim().replace(/[’]/g, "'").replace(/\s+/g, " ").replace(/[?!.\s]+$/, "").replace(LEAD, "");
  if (!t || t.split(" ").length > 16 || /\n|#/.test(said) || /\b(?:negative|below\s+zero|under\s+zero|minus)\b/i.test(t)) return null;
  const why = WHY.exec(t);
  const happened = why ? null : HAPPENED.exec(t);
  if (!why && !happened) return null;
  let left = ` ${t.slice((why ?? happened)![0].length)} `;
  if (/\d/.test(withoutStretch(left))) return null;

  // "Since last month", "than last month": from where it stood at the end of it. "Since July 5": from that day.
  const gone = /\b(?:than|since|compared\s+(?:to|with)|vs\.?)\s+(?:in\s+)?(?:the\s+)?((?:last|previous|past)\s+(?:month|week|year))\b/i.exec(left)?.[1];
  const against = gone !== undefined || /\b(?:than|compared\s+(?:to|with)|vs\.?)\s+/i.test(left);
  const said0 = stretchIn(gone ?? left, asOf);
  const span = !said0 ? thisMonth(asOf) : against && said0.to < asOf ? { from: addDays(said0.to, 1), to: asOf, name: "" } : said0;
  if (span.from <= "0001-01-01" || span.from > asOf) return null;
  left = withoutStretch(left);

  const accounts = [...reference.wallets, ...reference.savings];
  const named = accountsIn(left, accounts);
  if (named.length > 1) return null;
  const account = named[0] ?? null;
  if (account) left = left.replace(new RegExp(`(?<![a-z0-9])${account.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:'s)?(?![a-z0-9])`, "i"), " ");
  const WORTH = /\bnet\s*-?\s*worth\b/i;
  const SAVINGS = /\b(?:savings?(?:\s+accounts?)?|ipon)\b/i;
  const MONEY = /\b(?:(?:money|cash|balances?|wallets?|pera)(?:\s+(?:in\s+(?:all\s+)?(?:my\s+)?wallets|on\s+hand|balance))?)\b/i;
  const of: WorthWhy["of"] | null = WORTH.test(left) ? "worth" : account ? "account" : SAVINGS.test(left) ? "savings" : MONEY.test(left) ? "money" : null;
  if (!of) return null;
  left = left.replace(of === "worth" ? WORTH : of === "savings" ? SAVINGS : MONEY, " ").replace(/\b(?:balance|account|wallet)\b/i, " ");
  const up = new RegExp(String.raw`\b(?:${UP})\b`, "i").test(left);
  const down = new RegExp(String.raw`\b(?:${DOWN})\b`, "i").test(left);
  const turned = new RegExp(String.raw`\b(?:${TURNED})\b`, "i").test(left);
  if (why && !up && !down && !turned) return null;
  left = left.replace(new RegExp(String.raw`\b(?:${UP}|${DOWN}|${TURNED})\b`, "gi"), " ").replace(LITTLE, " ").replace(/[^a-z0-9ñ]+/gi, " ").trim();
  if (left) return null;

  const to = span.to > asOf ? asOf : span.to;
  const month = span.from.endsWith("-01") && span.from.slice(0, 7) === to.slice(0, 7);
  const last = lastOfMonth(Number(to.slice(0, 4)), Number(to.slice(5, 7)));
  const when =
    span.from === asOf
      ? "today"
      : month && (to === last || to === asOf)
      ? `in ${thisMonth(to).name.replace(/\s+so\s+far$/i, "")}${to < last ? " so far" : ""}`
      : to === asOf
        ? `since ${formatMedium(addDays(span.from, -1))}`
        : span.from === to && to !== asOf
          ? `on ${formatMedium(to)}`
          : `from ${formatMedium(span.from)} to ${formatMedium(to)}`;
  return { of, account, from: span.from, to, when, way: up === down ? null : up ? "up" : "down" };
}

/** The same question about the days since one that was asked about: "why" after "what was my net worth in June". */
export const worthWhyQuestion = (of: WorthWhy["of"], account: string | null, when: string): string =>
  `why did my ${of === "worth" ? "net worth" : of === "savings" ? "savings" : of === "money" ? "balance" : (account ?? "")} change${when ? ` ${when}` : ""}`;

export interface WorthFacts {
  /** Every row as saved, and the same with an entry over several days shared out (`covers.ts`), as the reports add them up. */
  readonly transactions: readonly Transaction[];
  readonly reportRows: readonly Transaction[];
  readonly reference: ReferenceLists;
  readonly debts: readonly Debt[];
  /** Accounts put away and empty now, which held money then (`worthThen.ts`). */
  readonly closed?: readonly string[];
}

interface Part {
  readonly what: string;
  readonly amount: Centavos;
}

const sumOf = (rows: readonly Transaction[], of: (t: Transaction) => Centavos): Centavos => rows.reduce((s, t) => s + of(t), 0);
const signed = (n: Centavos): string => (n < 0 ? `−${formatMoney(-n)}` : formatMoney(n));
const inARow = (l: readonly string[]): string => (l.length < 2 ? (l[0] ?? "") : `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}`);

/** What stood before, what stands after, and the parts between them, which add up to the change exactly. */
export function worthChange(ask: WorthWhy, f: WorthFacts): { readonly before: Centavos; readonly after: Centavos; readonly parts: readonly Part[] } {
  const live = f.transactions.filter((t) => !(t as Transaction & { deletedAt?: string }).deletedAt);
  const dated = (rows: readonly Transaction[]): Transaction[] => rows.filter((t) => t.date >= ask.from && t.date <= ask.to);
  const earlier = live.filter((t) => t.date < ask.from);
  const until = live.filter((t) => t.date <= ask.to);
  const inside = dated(live);
  const names = ask.of === "account" ? [ask.account!] : ask.of === "savings" ? f.reference.savings : ask.of === "money" ? f.reference.wallets : [...f.reference.wallets, ...f.reference.savings];
  const held = (rows: readonly Transaction[]): Centavos => names.reduce((s, a) => s + walletBalance(rows, a), 0);

  if (ask.of === "worth") {
    const at = (rows: readonly Transaction[], day: IsoDate): Centavos => {
      const of = (list: readonly string[]): Centavos => list.reduce((s, a) => s + walletBalance(rows, a), 0);
      return netWorth(of(f.reference.wallets), of([...f.reference.savings, ...(f.closed ?? [])]), positionsOf(f.debts, rows, day)).total;
    };
    const before = at(earlier, addDays(ask.from, -1));
    const after = at(until, ask.to);
    const reported = dated(f.reportRows.filter((t) => !(t as Transaction & { deletedAt?: string }).deletedAt));
    const came = sumOf(reported, incomeOf);
    const spent = sumOf(reported, costOf);
    // Paid on these days for others, or on others for these: the report shares it out, the wallet does not.
    const shared = sumOf(inside, incomeOf) - came - (sumOf(inside, costOf) - spent);
    // A year's accounts are closed and opened again by Opening rows, out and in.
    const opening = sumOf(inside, (t) => (t.category !== "Opening" ? 0 : t.type === "Revenue" ? t.total : t.type === "Spending" ? -t.total : 0));
    const unfiled = sumOf(inside, (t) => (t.type === "Spending" && t.category !== "Opening" && costOf(t) === 0 ? t.total : 0));
    const rest = after - before - (came - spent + shared + opening - unfiled);
    const parts: Part[] = [
      { what: "Came in", amount: came },
      { what: "Spent", amount: -spent },
      { what: shared < 0 ? "Paid then for days outside them" : "Counted then, paid on other days", amount: shared },
      { what: "Opening balances entered", amount: opening },
      { what: "Entries with no category, which no spending total counts", amount: -unfiled },
      { what: "Debts written off, and other changes to what is owed", amount: rest },
    ];
    return { before, after, parts: parts.filter((p, i) => i < 2 || p.amount !== 0) };
  }

  const before = held(earlier);
  const after = held(until);
  const sums = new Map<string, Centavos>();
  for (const t of inside) {
    const effect = held([t]);
    if (effect === 0) continue;
    const own = (a: string): boolean => names.includes(a);
    const what =
      t.type === "Revenue"
        ? t.category === "Opening" ? "Opening balance" : "Came in"
        : t.type === "Debt"
          ? effect > 0 ? "Borrowed, or paid back to you" : "Paid on debts, or lent"
          : t.type === "Transfer"
            ? own(t.fromWallet) && own(t.toWallet) ? "Transfer fees" : effect > 0 ? "Moved in from your other accounts" : t.toWallet.trim() ? "Moved out to your other accounts" : "Sent to someone else"
            : "Spent";
    sums.set(what, (sums.get(what) ?? 0) + effect);
  }
  const order = ["Came in", "Moved in from your other accounts", "Borrowed, or paid back to you", "Opening balance", "Spent", "Moved out to your other accounts", "Sent to someone else", "Paid on debts, or lent", "Transfer fees"];
  return { before, after, parts: order.flatMap((what) => (sums.has(what) ? [{ what, amount: sums.get(what)! }] : [])) };
}

/** Why it changed: the change first, then its parts, then what the spending went to. */
export function worthWhyAnswer(ask: WorthWhy, f: WorthFacts): FigureAnswer {
  const { before, after, parts } = worthChange(ask, f);
  const name = ask.of === "worth" ? "Your net worth" : ask.of === "savings" ? "Your savings" : ask.of === "money" ? "What your spending wallets hold" : ask.account!;
  const change = after - before;
  const from = `from ${signed(before)} to ${signed(after)}`;
  const lines = parts.map((p) => `- ${p.what}: ${signed(p.amount)}`);
  const biggest = [...parts].filter((p) => Math.sign(p.amount) === Math.sign(change)).sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount))[0];
  const cause =
    ask.of === "worth" && biggest && (biggest.what === "Spent" || biggest.what === "Came in")
      ? change < 0 ? "more was spent than came in" : "more came in than was spent"
      : biggest
        ? `the largest part is ${biggest.what.charAt(0).toLowerCase()}${biggest.what.slice(1)}, ${signed(biggest.amount)}`
        : "";
  if (change === 0 && parts.every((p) => p.amount === 0)) return { words: `**${name} did not change ${ask.when}**: ${signed(after)}, and nothing that touches ${ask.of === "savings" ? "them" : "it"} is dated then.` };
  const other = ask.way !== null && change !== 0 && (ask.way === "up") !== change > 0;
  const lead =
    change === 0
      ? `**${name} ended where ${ask.of === "savings" ? "they" : "it"} began ${ask.when}**, at ${signed(after)}: what came in and what went out are the same.`
      : `**${name} ${other ? `did not go ${ask.way}: ${ask.of === "savings" ? "they" : "it"} ` : ""}went ${change > 0 ? "up" : "down"} by ${formatMoney(Math.abs(change))} ${ask.when}**, ${from}${cause ? `: ${cause}` : ""}.`;
  // What the money went to, under the names the reports file it by.
  const names = ask.of === "account" ? [ask.account!] : ask.of === "savings" ? f.reference.savings : ask.of === "money" ? f.reference.wallets : null;
  const by = new Map<string, Centavos>();
  for (const t of f.reportRows) {
    const cost = costOf(t);
    if (cost <= 0 || t.date < ask.from || t.date > ask.to || (names && !names.includes(t.fromWallet))) continue;
    by.set(kindOf(t, f.debts), (by.get(kindOf(t, f.debts)) ?? 0) + cost);
  }
  const top = [...by].sort((a, b) => b[1] - a[1]).slice(0, 3);
  const went = top.length > 0 ? `The most was spent on ${inARow(top.map(([k, v]) => `${k} (${formatMoney(v)})`))}.` : "";
  return { words: [lead, ...lines, went].filter(Boolean).join("\n") };
}

/**
 * "What changed", after "what was my balance on Dec 25" and "and on Dec 31":
 * what moved it between the two days. It answered from the activity trail
 * (1 January 2027 sweep). Each said what it held at the end of its day, so
 * it is counted from the day after the first. `said` is oldest first.
 */
export function balancesApart(said: readonly string[], accounts: readonly string[], asOf: IsoDate): string | null {
  const held = (t: string): boolean => /\b(?:balance|money\s+did\s+i\s+have|did\s+i\s+have|wallets?\s+h[eo]ld|did\s+i\s+hold)\b/i.test(t) && !/\b(?:why|change[ds]?|limit|budget|owe|debt)\b/i.test(t);
  const dayOf = (t: string): IsoDate | null => {
    const s = stretchIn(t, asOf);
    return s && s.from > "0001-01-01" && s.to <= asOf ? s.to : null;
  };
  const last = said[said.length - 1]?.trim() ?? "";
  const short = /^(?:(?:and|what\s+about|how\s+about)\s+)*(?:on|in|at)?\s*(?:the\s+end\s+of\s+)?\S+(?:\s+\S+){0,3}[?.!]*$/i;
  const before = said[said.length - 2]?.trim() ?? "";
  const first = held(last) ? last : held(before) && short.test(last) && dayOf(last) ? before : null;
  if (!first) return null;
  const account = accounts.find((a) => first.toLowerCase().includes(a.trim().toLowerCase()));
  const days = [...new Set([held(before) || first === before ? dayOf(before) : null, dayOf(last)])].filter((d): d is IsoDate => d !== null).sort();
  if (days.length === 0 || (days.length === 1 && days[0]! >= asOf)) return null;
  const what = account ? `did my ${account} balance` : "did my balance";
  return days.length === 2 ? `why ${what} change from ${formatMedium(addDays(days[0]!, 1))} to ${formatMedium(days[1]!)}` : `why ${what} change since ${formatMedium(addDays(days[0]!, 1))}`;
}
