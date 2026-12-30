/**
 * Questions about a whole stretch of the ledger, answered from it.
 *
 * On 30 December 2026 these had nothing behind them, or the wrong
 * thing: "give me a summary of 2026" was one sentence, "compare 2026 and
 * 2025", "net worth now against last month", "which kind grew the most",
 * "how much did I borrow and what did it cost", "how many days did I spend
 * nothing" and "what can I cut the most" left the model with no figures of
 * their own, "gas per month this year" gave one total, and "how much did my
 * spending change from november" compared November with October.
 *
 * Every figure is `costOf` and `incomeOf`, the two definitions every screen
 * uses, so an answer here and a screen never disagree. Pure.
 */
import type { Centavos } from "./money";
import { addDays, daysBetween, formatMedium, lastOfMonth, MONTH_NAMES } from "./dates";
import { stretchIn, type Stretch } from "./figureAsk";
import { itemNamed } from "./lastTimeAsk";
import { costOf, incomeOf } from "./totals";
import type { IsoDate, Transaction } from "./types";

export type ReviewAsk =
  | { readonly kind: "year"; readonly year: number }
  | { readonly kind: "years"; readonly late: number; readonly early: number }
  | { readonly kind: "since"; readonly month: Stretch }
  | { readonly kind: "worthThen"; readonly day: IsoDate; readonly name: string }
  | { readonly kind: "worthGoal"; readonly target: Centavos; readonly by: IsoDate }
  | { readonly kind: "moved"; readonly down: boolean; readonly now: Stretch; readonly before: Stretch }
  | { readonly kind: "perMonth"; readonly item: string | null; readonly income: boolean; readonly when: Stretch }
  | { readonly kind: "quiet"; readonly when: Stretch }
  | { readonly kind: "keptIn"; readonly over: boolean; readonly when: Stretch }
  | { readonly kind: "cut" }
  | { readonly kind: "borrowed"; readonly when: Stretch }
  | { readonly kind: "given"; readonly when: Stretch; readonly who: string | null }
  | { readonly kind: "aYear"; readonly of: "Bills" | "Subscriptions" | null };

export interface ReviewLists {
  readonly kinds: readonly string[];
  readonly sources: readonly string[];
}

const yearOf = (d: IsoDate): number => Number(d.slice(0, 4));
const monthOf = (d: IsoDate): number => Number(d.slice(5, 7));
const wholeYear = (y: number): Stretch => ({ from: `${y}-01-01`, to: `${y}-12-31`, name: String(y) });
const wholeMonth = (y: number, m: number): Stretch => ({ from: `${y}-${String(m).padStart(2, "0")}-01`, to: lastOfMonth(y, m), name: `${MONTH_NAMES[m - 1]!} ${y}` });
const before = (y: number, m: number): Stretch => (m === 1 ? wholeMonth(y - 1, 12) : wholeMonth(y, m - 1));

const PERSON = String.raw`(?:mother|mom|mama|nanay|father|dad|papa|tatay|parents?|brother|sister|siblings?|kuya|ate|cousins?|aunt|uncle|tita|tito|grandma|grandmother|grandpa|grandfather|lola|lolo|family|friends?|classmates?|wife|husband|girlfriend|boyfriend|partner|son|daughter|kids?|child(?:ren)?)`;
const FAMILY = /\b(?:mother|mom|mama|nanay|father|dad|papa|tatay|parents?|brother|sister|siblings?|kuya|ate|cousins?|aunt|uncle|tita|tito|grandma|grandmother|grandpa|grandfather|lola|lolo|wife|husband|son|daughter|kids?|child(?:ren)?|family)s?\b/i;

/** "2026", "last year", "this year": a year and nothing smaller. */
function yearIn(text: string, asOf: IsoDate): number | null {
  if (/\blast\s+year\b|\bnakaraang\s+taon\b/i.test(text)) return yearOf(asOf) - 1;
  if (/\bthis\s+year\b|\bngayong\s+taon\b/i.test(text)) return yearOf(asOf);
  const said = /\b(20\d{2})\b/.exec(text);
  if (!said || new RegExp(String.raw`\b(?:${MONTH_NAMES.map((m) => m.slice(0, 3)).join("|")})[a-z]*\b`, "i").test(text)) return null;
  return Number(said[1]);
}

export function readReview(text: string, asOf: IsoDate, lists: ReviewLists): ReviewAsk | null {
  const t = text.trim().replace(/[?.!\s]+$/, "");
  if (!t || /^\s*\/\//.test(t) || t.split(/\s+/).length > 26) return null;
  if (/\b(?:chart|graph|plot|draw|pie|pdf|excel|csv|export|statement|budget|forecast|predict\w*|next\s+(?:year|month)|if)\b/i.test(t)) return null;
  const here = wholeMonth(yearOf(asOf), monthOf(asOf));

  // Net worth against another day, or taken to a figure by one.
  if (/\bnet\s*worth\b/i.test(t)) {
    // Why it moved is answered peso by peso (`worthWhy.ts`).
    if (/\b(?:why|how\s+come|what\s+happened|reason|bakit)\b/i.test(t)) return null;
    if (/\b(?:positive|above\s+zero|out\s+of\s+(?:the\s+)?(?:red|negative)|to\s+(?:₱|php\s*)?\d)/i.test(t) && /\b(?:by|before|until|this|in|on)\b/i.test(t)) {
      const month = new RegExp(String.raw`\b(?:by|before|until|in|end\s+of)\s+(?:the\s+end\s+of\s+)?(${MONTH_NAMES.join("|")})(?:\s+(20\d{2}))?\b`, "i").exec(t);
      const m = month ? MONTH_NAMES.findIndex((n) => n.toLowerCase() === month[1]!.toLowerCase()) + 1 : 0;
      const by = m > 0 ? lastOfMonth(month![2] ? Number(month![2]) : m < monthOf(asOf) ? yearOf(asOf) + 1 : yearOf(asOf), m) : /\bthis\s+month\b/i.test(t) ? here.to : /\bthis\s+year\b/i.test(t) ? `${yearOf(asOf)}-12-31` : null;
      const sum = /\bto\s+(?:₱|php\s*)?(\d[\d,]*)(\s*k)?\b/i.exec(t);
      if (by && by > asOf) return { kind: "worthGoal", target: sum ? Number(sum[1]!.replace(/,/g, "")) * (sum[2] ? 1000 : 1) * 100 : 0, by };
    }
    if (/\b(?:vs\.?|versus|compared?|against|than|change[ds]?|grow\w*|grew|difference|before|then)\b/i.test(t)) {
      const past = stretchIn(t.replace(/\b(?:now|today|right\s+now)\b/gi, " "), asOf);
      const y = /\byear\b|^\D*20\d{2}\D*$/i.test(t) ? yearIn(t, asOf) : null;
      if (y !== null) return y >= yearOf(asOf) ? { kind: "worthThen", day: `${y - 1}-12-31`, name: `the start of ${y}` } : { kind: "worthThen", day: `${y}-12-31`, name: `the start of ${y + 1}` };
      if (past && past.from <= asOf) {
        // "This month": since it began. A month past: how it ended.
        const day = past.to >= asOf ? addDays(past.from, -1) : past.to;
        return { kind: "worthThen", day, name: day.endsWith("-12-31") ? `the start of ${yearOf(day) + 1}` : addDays(day, 1).endsWith("-01") ? `the end of ${MONTH_NAMES[monthOf(day) - 1]!} ${yearOf(day)}` : formatMedium(day) };
      }
    }
    return null;
  }

  const years = [...t.matchAll(/\b20\d{2}\b/g)].map((m) => Number(m[0]));
  const versus = /\b(?:vs\.?|versus|compared?|against|than|and|to|from|difference)\b/i.test(t);
  if (versus && !itemNamed(t, [...lists.kinds, ...lists.sources])) {
    const pair = years.length === 2 ? years : /\bthis\s+year\b/i.test(t) && /\blast\s+year\b/i.test(t) ? [yearOf(asOf), yearOf(asOf) - 1] : null;
    if (pair && pair[0] !== pair[1] && /\b(?:compare\w*|vs\.?|versus|against|than|difference|change[ds]?|between)\b/i.test(t) && !new RegExp(String.raw`\b(?:${MONTH_NAMES.join("|")})\b`, "i").test(t)) {
      return { kind: "years", late: Math.max(...pair), early: Math.min(...pair) };
    }
  }

  // "How much did my spending change from november": now, against it.
  const from = /\b(?:spending|spend|expenses?)\b[^?]*\b(?:change[ds]?|differ\w*|move[ds]?|go(?:ne)?\s+(?:up|down))\b[^?]*\b(?:from|since|compared\s+(?:to|with)|against|vs\.?)\s+([\s\S]+)$/i.exec(t);
  // Why, or of one kind, is answered from that kind's own entries (`figureAsk.ts`).
  if (from && !/\b(?:to|and)\b/i.test(from[1]!) && !/\b(?:why|explain|how\s+come|bakit)\b/i.test(t) && !itemNamed(t, lists.kinds)) {
    const month = stretchIn(`in ${from[1]!}`, asOf);
    if (month && month.to < here.from && daysBetween(month.from, month.to) >= 27 && daysBetween(month.from, month.to) <= 30) return { kind: "since", month };
  }

  // Which kind went up, or down, the most.
  if (/\b(?:which|what)\b[^?]*\b(?:grew|grow\w*|increased?|rose|went\s+up|gone\s+up|dropped|decreased?|fell|went\s+down|shr[aiu]nk)\b[^?]*\b(?:most|biggest|largest|fastest)?\b/i.test(t) && /\b(?:categor(?:y|ies)|kinds?|items?|spending|expenses?|things?)\b/i.test(t) && !/\b(?:day|week|month\s+did|wallet|account)\b/i.test(t)) {
    const down = /\b(?:dropped|decreased?|fell|down|shr[aiu]nk)\b/i.test(t);
    const y = yearIn(t, asOf);
    if (y !== null) return { kind: "moved", down, now: wholeYear(y), before: wholeYear(y - 1) };
    const when = stretchIn(t, asOf);
    const now = when && daysBetween(when.from, when.to) <= 30 && daysBetween(when.from, when.to) >= 27 ? when : here;
    return { kind: "moved", down, now, before: before(yearOf(now.from), monthOf(now.from)) };
  }

  // One figure a month: "gas per month this year", "my income each month in 2026".
  if (/\b(?:per|each|every|by)\s+month\b|\bmonthly\b|\bmonth\s+by\s+month\b|\bkada\s+buwan\b/i.test(t) && !/\b(?:average|usual\w*|on\s+average|save|afford|pay\s+(?:back|off)|subscriptions?|bills?|should|can|limit)\b/i.test(t)) {
    const rest = t.replace(/\b(?:per|each|every|by)\s+month\b|\bmonthly\b|\bmonth\s+by\s+month\b/gi, " ");
    const when = stretchIn(rest, asOf);
    const income = /\b(?:income|earn\w*|receiv\w*|came\s+in|salary|sahod|sweldo)\b/i.test(t);
    const item = itemNamed(t, income ? lists.sources : lists.kinds);
    if (when && daysBetween(when.from, when.to) > 45 && when.from > "0001-01-01" && (item || income || /\b(?:spen[dt]\w*|expenses?|gastos)\b/i.test(t))) return { kind: "perMonth", item, income, when };
  }

  // "Which months did I save money", "how many months did I overspend this year".
  if (/\b(?:which|what|how\s+many|anong|ilang)\s+months?\b[^?]*\b(?:save[ds]?|saving|kept|keep|spen[dt]\s+(?:more|less)|overspen[dt]\w*|in\s+the\s+(?:red|green)|short)\b/i.test(t) && !/\b(?:will|would|until|before|to\s+save|budget)\b/i.test(t)) {
    const y = yearIn(t, asOf);
    return { kind: "keptIn", over: /\b(?:spen[dt]\s+more|overspen[dt]\w*|red|short)\b/i.test(t), when: y !== null ? wholeYear(y) : (stretchIn(t, asOf) ?? wholeYear(yearOf(asOf))) };
  }

  // Days with nothing spent.
  if (/\b(?:how\s+many|which|what|ilang)\s+(?:days?|araw)\b[^?]*\b(?:(?:did(?:n'?t|\s+not)|do\s+not|don'?t|not|without|no|zero|nothing|walang|hindi)\b[^?]*\b(?:spen[dt]\w*|buy|bought|gastos|gumastos|anything)|spen[dt]\w*\s+nothing)\b|\bno[\s-]spend(?:ing)?\s+days?\b/i.test(t)) {
    return { kind: "quiet", when: stretchIn(t, asOf) ?? here };
  }

  // What could be cut the most.
  if (/\b(?:which|what|where)\b[^?]*\b(?:can|could|should|do)\s+i\s+(?:cut|reduce|lower|lessen|trim|save)\b[^?]*\b(?:most|more|down|back|spending|expenses?|on)?\b/i.test(t) && /\b(?:cut|reduce|lower|lessen|trim)\b/i.test(t) && !/\d/.test(t) && !itemNamed(t, lists.kinds)) return { kind: "cut" };

  // Borrowed, and what it cost.
  if (/\bhow\s+much\b[^?]*\b(?:borrow(?:ed|ing)?|loans?|nautang|inutang)\b/i.test(t) && /\b(?:cost|this\s+year|last\s+year|20\d{2}|this\s+month|last\s+month|in\s+total|altogether|so\s+far|in\s+[a-z]+)\b/i.test(t) && !/\b(?:can|could|left|limit|should|more)\b/i.test(t)) {
    const y = yearIn(t, asOf);
    return { kind: "borrowed", when: y !== null ? wholeYear(y) : (stretchIn(t, asOf) ?? wholeYear(yearOf(asOf))) };
  }

  // Given or sent to people.
  if (/\bhow\s+much\b[^?]*\b(?:given|gave|give|sent|send)\b[^?]*\b(?:to|for)\b/i.test(t) && !/\b(?:can|could|should|will|must)\s+i\b/i.test(t)) {
    const who = new RegExp(String.raw`\bto\s+(?:my\s+|the\s+|other\s+)?(${PERSON}|people|others|someone)\b`, "i").exec(t);
    if (who) {
      const y = yearIn(t, asOf);
      return { kind: "given", when: y !== null ? wholeYear(y) : (stretchIn(t, asOf) ?? wholeYear(yearOf(asOf))), who: /^(?:people|others|someone)$/i.test(who[1]!) ? null : who[1]!.toLowerCase() };
    }
  }

  // What the bills or subscriptions come to in a year.
  if (/\b(?:subscriptions?|bills?)\b/i.test(t) && /\b(?:(?:per|a|each|every|in\s+a|for\s+a|whole)\s+year|yearly|annual\w*)\b/i.test(t) && !/\b(?:stop|cancel|pay|paid|save|budget)\b/i.test(t) && !itemNamed(t.replace(/\b(?:subscriptions?|bills?|year|list|total)\b/gi, " "), lists.kinds)) {
    return { kind: "aYear", of: /\bsubscriptions?\b/i.test(t) && /\bbills?\b/i.test(t) ? null : /\bsubscriptions?\b/i.test(t) ? "Subscriptions" : "Bills" };
  }

  // "Summary of 2026 food": that kind, month by month.
  {
    const item = itemNamed(t, [...lists.kinds, ...lists.sources]);
    const y = item && /\b(?:summar\w*|recap|review|overview|breakdown|analy[sz]e)\b/i.test(t) ? yearIn(t, asOf) : null;
    if (item && y !== null && y <= yearOf(asOf)) return { kind: "perMonth", item, income: !lists.kinds.includes(item), when: wholeYear(y) };
  }

  // A whole year, told.
  if (/\b(?:summar\w*|recap|review|wrap[\s-]?up|overview|how\s+(?:was|did|is)|how'?s|tell\s+me\s+about|breakdown|look\s+back|analy[sz]e|kumusta)\b/i.test(t) && !itemNamed(t, [...lists.kinds, ...lists.sources]) && !/\b(?:how\s+did\s+i\s+(?:pay|get)|debts?|borrow\w*|income|save[ds]?|savings?|subscriptions?|bills?|wallets?|entr(?:y|ies))\b/i.test(t)) {
    const y = yearIn(t, asOf);
    if (y !== null && years.length <= 1 && y <= yearOf(asOf)) return { kind: "year", year: y };
  }
  return null;
}

// ── The figures ─────────────────────────────────────────────────────────────

export interface ReviewData {
  /** Rows as the reports count them. */
  readonly rows: readonly Transaction[];
  readonly asOf: IsoDate;
  /** Net worth as it stood at the end of a day, by the same rule as every screen; `opened`, what the next year opened with (`worthThen.ts`). */
  readonly worthOn: (day: IsoDate, opened?: boolean) => Centavos;
  /** Debts that are the owner's own, never money held or advanced for someone. */
  readonly ownDebt: (id: string) => boolean;
  /** Kinds of spending that are wants, with what a usual month of each comes to. */
  readonly wants: readonly { readonly name: string; readonly amount: Centavos }[];
  /** Bills and subscriptions still running, with what each took last. */
  readonly running: readonly { readonly name: string; readonly amount: Centavos; readonly subscription: boolean }[];
}

type Money = (c: Centavos) => string;
const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
const table = (head: readonly string[], rows: readonly (readonly string[])[]): string => [`| ${head.join(" | ")} |`, `| --- |${head.slice(1).map(() => " ---: |").join("")}`, ...rows.map((r) => `| ${r.join(" | ")} |`)].join("\n");
const signed = (c: Centavos, money: Money): string => (c > 0 ? `+${money(c)}` : c < 0 ? `\u2212${money(-c)}` : money(0));
const record = (t: Transaction): string => `#${String(t.recordNumber).padStart(4, "0")}`;

function within(rows: readonly Transaction[], w: Pick<Stretch, "from" | "to">, asOf: IsoDate): Transaction[] {
  const to = w.to > asOf ? asOf : w.to;
  return rows.filter((t) => t.date >= w.from && t.date <= to);
}
const sum = (rows: readonly Transaction[], of: (t: Transaction) => Centavos): Centavos => rows.reduce((s, t) => s + of(t), 0);
const sum0 = (months: readonly { readonly in: Centavos; readonly out: Centavos }[]): Centavos => months.reduce((s, m) => s + m.in - m.out, 0);
const nameOf = (t: Transaction): string => (t.type === "Debt" ? "Borrowing costs" : t.type === "Transfer" && !/^money send$/i.test(t.item.trim()) ? "Transaction fees" : t.item.trim() || "No kind given");
function byKind(rows: readonly Transaction[]): Map<string, Centavos> {
  const out = new Map<string, Centavos>();
  for (const t of rows) {
    const c = costOf(t);
    if (c !== 0) out.set(nameOf(t), (out.get(nameOf(t)) ?? 0) + c);
  }
  return out;
}
/** The months of a stretch that have begun and that the ledger reaches. */
function monthsOf(w: Stretch, rows: readonly Transaction[], asOf: IsoDate): Stretch[] {
  const first = rows.reduce((d, t) => (t.date < d ? t.date : d), "9999-12-31");
  const out: Stretch[] = [];
  let [y, m] = [yearOf(w.from), monthOf(w.from)];
  for (let i = 0; i < 60; i += 1) {
    const month = wholeMonth(y, m);
    if (month.from > w.to || month.from > asOf) break;
    if (month.to >= first) out.push(month);
    [y, m] = m === 12 ? [y + 1, 1] : [y, m + 1];
  }
  return out;
}

function yearWords(year: number, d: ReviewData, money: Money): string {
  const { rows, asOf } = d;
  const w = wholeYear(year);
  const mine = within(rows, w, asOf);
  const running = w.to > asOf;
  if (mine.length === 0) {
    // The first days of a year: the one that just ended is what there is to tell.
    const last = running && within(rows, wholeYear(year - 1), asOf).length > 0;
    return last ? `**There are no entries in ${year} yet, so this is ${year - 1}.**\n\n${yearWords(year - 1, d, money)}` : `**There are no entries in ${year}${running ? " yet" : ""}.**`;
  }
  const [cameIn, spent] = [sum(mine, incomeOf), sum(mine, costOf)];
  const kept = cameIn - spent;
  const months = monthsOf(w, mine, asOf).filter((m) => within(mine, m, asOf).length > 0).map((m) => ({ ...m, in: sum(within(mine, m, asOf), incomeOf), out: sum(within(mine, m, asOf), costOf) }));
  const out: string[] = [];
  out.push(`**${year}${running ? " so far" : ""}: ${money(cameIn)} came in and ${money(spent)} was spent, so ${kept >= 0 ? `${money(kept)} was kept` : `${money(-kept)} more went out than came in`}.** That is ${money(Math.round(cameIn / months.length))} in and ${money(Math.round(spent / months.length))} out in an average month, over ${plural(mine.length, "entry", "entries")}.`);

  const [startDay, endDay] = [`${year - 1}-12-31`, running ? asOf : w.to];
  const [start, end] = [d.worthOn(startDay, true), d.worthOn(endDay)];
  if (rows.some((t) => t.date <= startDay)) out.push(`Net worth went from ${money(start)} to ${money(end)}, ${end === start ? "the same" : `${money(Math.abs(end - start))} ${end > start ? "up" : "down"}`}.${end - start === kept ? "" : ` ${money(Math.abs(end - start - kept))} of that is not income or spending: debts written off, or entries with no category.`}`);

  out.push(table(["Month", "Came in", "Spent", "Kept"], months.map((m) => [m.name.replace(` ${year}`, ""), money(m.in), money(m.out), signed(m.in - m.out, money)])));

  const most = [...months].sort((a, b) => b.out - a.out)[0]!;
  const best = [...months].sort((a, b) => b.in - b.out - (a.in - a.out))[0]!;
  const short = months.filter((m) => m.out > m.in).length;
  if (months.length > 1) out.push(`The most was spent in ${most.name.replace(` ${year}`, "")}, and ${best.name.replace(` ${year}`, "")} kept the most. ${short === 0 ? "No month spent more than came in." : `${short} of ${months.length} months spent more than came in.`}`);

  const kinds = [...byKind(mine)].sort((a, b) => b[1] - a[1]);
  if (kinds.length > 0) {
    out.push("**Where it went**");
    out.push(kinds.slice(0, 6).map(([n, c]) => `- ${n}: ${money(c)}, ${Math.round((c * 100) / Math.max(1, spent))}%`).join("\n"));
  }
  const big = mine.filter((t) => costOf(t) > 0).sort((a, b) => costOf(b) - costOf(a)).slice(0, 3);
  if (big.length > 0) out.push(`The largest: ${big.map((t) => `${record(t)}, ${money(costOf(t))} on ${formatMedium(t.date)}`).join("; ")}.`);

  const debt = borrowedIn(mine, d);
  if (debt.drawn > 0 || debt.cost > 0) out.push(`Borrowed ${money(debt.drawn)} and paid back ${money(debt.paid)}. Borrowing cost ${money(debt.cost)} in interest and fees.`);

  const last = within(rows, { from: `${year - 1}-01-01`, to: running ? `${year - 1}${asOf.slice(4)}` : `${year - 1}-12-31` }, asOf);
  if (last.length > 0) {
    const [li, lo] = [sum(last, incomeOf), sum(last, costOf)];
    out.push(`Against ${running ? `the same days of ${year - 1}` : year - 1}: ${money(Math.abs(cameIn - li))} ${cameIn >= li ? "more" : "less"} came in and ${money(Math.abs(spent - lo))} ${spent >= lo ? "more" : "less"} was spent.`);
  }
  return out.join("\n\n");
}

function borrowedIn(rows: readonly Transaction[], d: ReviewData): { readonly drawn: Centavos; readonly times: number; readonly paid: Centavos; readonly charges: Centavos; readonly interest: Centavos; readonly cost: Centavos } {
  const own = rows.filter((t) => t.debtId && d.ownDebt(t.debtId));
  const of = (...e: string[]): Transaction[] => own.filter((t) => e.includes(t.debtEffect ?? ""));
  const [draws, charges, interest] = [of("draw"), sum(of("charge"), (t) => t.amount), sum(of("interest", "fee"), (t) => t.amount)];
  return { drawn: sum(draws, (t) => t.amount), times: draws.length, paid: sum(of("repay"), (t) => t.amount), charges, interest, cost: charges + interest };
}

/** The kinds that moved the most between two sets of rows, largest first. */
function moves(now: readonly Transaction[], was: readonly Transaction[]): { readonly name: string; readonly now: Centavos; readonly was: Centavos; readonly by: Centavos }[] {
  const [a, b] = [byKind(now), byKind(was)];
  return [...new Set([...a.keys(), ...b.keys()])].map((n) => ({ name: n, now: a.get(n) ?? 0, was: b.get(n) ?? 0, by: (a.get(n) ?? 0) - (b.get(n) ?? 0) })).sort((x, y) => Math.abs(y.by) - Math.abs(x.by));
}
const moveTable = (list: readonly { readonly name: string; readonly now: Centavos; readonly was: Centavos; readonly by: Centavos }[], was: string, now: string, money: Money): string =>
  table(["Kind", was, now, "Change"], list.map((l) => [l.name, money(l.was), money(l.now), signed(l.by, money)]));

/** The same days of the stretch before, when the later one is still running. */
const sameDays = (now: Stretch, was: Stretch, asOf: IsoDate): Stretch => (now.to <= asOf ? was : { ...was, to: [addDays(was.from, daysBetween(now.from, asOf)), was.to].sort()[0]! });

export function reviewWords(ask: ReviewAsk, d: ReviewData, money: Money): string {
  const { rows, asOf } = d;
  if (ask.kind === "year") return yearWords(ask.year, d, money);

  if (ask.kind === "years") {
    const now = wholeYear(ask.late);
    const was = sameDays(now, wholeYear(ask.early), asOf);
    const [a, b] = [within(rows, now, asOf), within(rows, was, asOf)];
    if (a.length === 0 || b.length === 0) return `**There are no entries in ${a.length === 0 ? ask.late : ask.early}${a.length === 0 && now.to > asOf ? " yet" : ""}, so there is nothing to compare.**`;
    const first = rows.reduce((x, t) => (t.date < x ? t.date : x), "9999-12-31");
    const [ai, ao, bi, bo] = [sum(a, incomeOf), sum(a, costOf), sum(b, incomeOf), sum(b, costOf)];
    const same = now.to > asOf ? ` Both are counted to the same day, ${formatMedium(asOf).replace(/, \d{4}$/, "")}, because ${ask.late} is still running.` : "";
    const thin = first > `${ask.early}-01-31` ? ` The first entry is on ${formatMedium(first)}, so ${ask.early} is not a whole year.` : "";
    return [
      `**${ask.late} spent ${money(Math.abs(ao - bo))} ${ao >= bo ? "more" : "less"} than ${ask.early}, and ${money(Math.abs(ai - bi))} ${ai >= bi ? "more" : "less"} came in.**${same}${thin}`,
      table(["", String(ask.early), String(ask.late), "Change"], [["Came in", money(bi), money(ai), signed(ai - bi, money)], ["Spent", money(bo), money(ao), signed(ao - bo, money)], ["Kept", signed(bi - bo, money), signed(ai - ao, money), signed(ai - ao - (bi - bo), money)]]),
      "What moved the most:",
      moveTable(moves(a, b).slice(0, 6), String(ask.early), String(ask.late), money),
    ].join("\n\n");
  }

  if (ask.kind === "since" || ask.kind === "moved") {
    const now = ask.kind === "since" ? wholeMonth(yearOf(asOf), monthOf(asOf)) : ask.now;
    const whole = ask.kind === "since" ? ask.month : ask.before;
    const was = sameDays(now, whole, asOf);
    const [a, b] = [within(rows, now, asOf), within(rows, was, asOf)];
    const partial = now.to > asOf && was.to < whole.to;
    const when = partial ? `the same days of ${whole.name}` : whole.name;
    if (ask.kind === "since") {
      const [ao, bo, all] = [sum(a, costOf), sum(b, costOf), sum(within(rows, whole, asOf), costOf)];
      return [
        `**${ao === bo ? "The same" : `${money(Math.abs(ao - bo))} ${ao > bo ? "more" : "less"}`} than ${when}: ${money(ao)} in ${now.name}${now.to > asOf ? " so far" : ""}, against ${money(bo)}.**${partial ? ` All of ${whole.name} came to ${money(all)}.` : ""}`,
        moveTable(moves(a, b).slice(0, 6), whole.name.replace(/ \d{4}$/, ""), now.name.replace(/ \d{4}$/, ""), money),
      ].join("\n\n");
    }
    const list = moves(a, b).filter((m) => (ask.down ? m.by < 0 : m.by > 0));
    if (b.length === 0) return `**There is nothing in ${when} to compare ${now.name} with.**`;
    if (list.length === 0) return `**No kind of spending went ${ask.down ? "down" : "up"} in ${now.name}, against ${when}.**`;
    const top = list[0]!;
    return [
      `**${top.name} went ${ask.down ? "down" : "up"} the most: ${money(Math.abs(top.by))} ${ask.down ? "less" : "more"} in ${now.name}${now.to > asOf ? " so far" : ""} than in ${when}.** It was ${money(top.was)} and is ${money(top.now)}.`,
      moveTable(list.slice(0, 5), whole.name.replace(/^(\w+) \d{4}$/, "$1"), now.name.replace(/^(\w+) \d{4}$/, "$1"), money),
    ].join("\n\n");
  }

  if (ask.kind === "worthThen") {
    if (!rows.some((t) => t.date <= ask.day)) return `**There are no entries by ${formatMedium(ask.day)}, so there is no net worth to compare with.**`;
    const [then, now] = [d.worthOn(ask.day, true), d.worthOn(asOf)];
    const mine = within(rows, { from: addDays(ask.day, 1), to: asOf }, asOf);
    const [cameIn, spent] = [sum(mine, incomeOf), sum(mine, costOf)];
    return [
      `**Your net worth is ${money(now)}, ${now === then ? "the same as" : `${money(Math.abs(now - then))} ${now > then ? "more" : "less"} than`} at ${/^the (?:end|start)/.test(ask.name) ? ask.name : `the end of ${ask.name}`} (${money(then)}).**`,
      `Since then ${money(cameIn)} came in and ${money(spent)} was spent. Borrowing and paying back do not change net worth: only what is earned, spent and charged does.`,
    ].join("\n\n");
  }

  if (ask.kind === "worthGoal") {
    const worth = d.worthOn(asOf);
    const gap = ask.target - worth;
    if (gap <= 0) return `**It is already there: your net worth is ${money(worth)}.**`;
    const days = Math.max(1, daysBetween(asOf, ask.by));
    const months = Math.max(1, Math.round((days * 10) / 30.4) / 10);
    const full = Array.from({ length: 6 }, (_, i) => i + 1).map((n) => { const at = yearOf(asOf) * 12 + monthOf(asOf) - 1 - n; return wholeMonth(Math.floor(at / 12), (at % 12) + 1); }).map((m) => within(rows, m, asOf)).filter((r) => r.length > 0);
    const kept = full.length > 0 ? Math.round(full.reduce((s, r) => s + sum(r, incomeOf) - sum(r, costOf), 0) / full.length) : 0;
    const need = Math.ceil(gap / months / 100) * 100;
    const steps = d.wants.slice(0, 3).map((x) => `- ${x.name}: half of its usual ${money(x.amount)} a month is ${money(Math.round(x.amount / 2))}`);
    return [
      `**Keep ${money(gap)} more than you spend by ${formatMedium(ask.by)}: about ${money(need)} a month, or ${money(Math.ceil(gap / days))} a day.** Your net worth is ${money(worth)} now${ask.target > 0 ? `, and the goal is ${money(ask.target)}` : ", so that brings it to zero, and anything past it is positive"}.`,
      kept >= need ? `Your last ${plural(full.length, "full month")} kept ${money(kept)} a month on average, so it is within reach if they go the same way.` : `Your last ${plural(full.length, "full month")} ${kept >= 0 ? `kept ${money(kept)} a month on average, ${money(need - kept)} a month under that` : `spent ${money(-kept)} a month more than came in, on average`}, so something has to give.`,
      ...(steps.length > 0 ? [`What would do it, the wants first:\n${steps.join("\n")}`] : []),
      "Paying a debt does not raise net worth by itself. It stops new charges, which lower it.",
    ].join("\n\n");
  }

  if (ask.kind === "perMonth") {
    const months = monthsOf(ask.when, rows, asOf);
    const of = (t: Transaction): Centavos => (ask.item && t.item.trim().toLowerCase() !== ask.item.trim().toLowerCase() ? 0 : ask.income ? incomeOf(t) : costOf(t));
    const lines = months.map((m) => { const r = within(rows, m, asOf).filter((t) => of(t) > 0); return { m, total: sum(r, of), times: r.length }; });
    const total = lines.reduce((s, l) => s + l.total, 0);
    const what = ask.item ?? (ask.income ? "Income" : "Spending");
    if (total === 0) return `**Nothing ${ask.income ? "came in" : "was spent"}${ask.item ? ` ${ask.income ? "from" : "on"} ${ask.item}` : ""} in ${ask.when.name}.**`;
    const top = [...lines].sort((a, b) => b.total - a.total)[0]!;
    const oneYear = new Set(months.map((m) => m.name.slice(-4))).size === 1;
    return [
      `**${what} came to ${money(Math.round(total / lines.length))} a month on average in ${ask.when.name}: ${money(total)} over ${plural(lines.length, "month")}.** The most was ${money(top.total)} in ${top.m.name}.`,
      table(["Month", "Times", "Amount"], lines.map((l) => [oneYear ? l.m.name.slice(0, -5) : l.m.name, String(l.times), money(l.total)])),
    ].join("\n\n");
  }

  if (ask.kind === "keptIn") {
    const months = monthsOf(ask.when, rows, asOf)
      .map((m) => ({ m, r: within(rows, m, asOf) }))
      .filter((x) => x.r.length > 0)
      .map((x) => ({ name: x.m.name, in: sum(x.r, incomeOf), out: sum(x.r, costOf), running: x.m.to > asOf }));
    if (months.length === 0) return `**There are no entries in ${ask.when.name}${ask.when.to > asOf ? " yet" : ""}, so no month to name.**`;
    const [kept, over] = [months.filter((m) => m.in >= m.out), months.filter((m) => m.in < m.out)];
    const named = (list: typeof months): string => list.map((m) => `${m.name.replace(/ \d{4}$/, "")}${m.running ? " so far" : ""}`).join(", ");
    const [asked, rest] = ask.over ? [over, kept] : [kept, over];
    return [
      `**${asked.length === 0 ? "No month" : `${asked.length} of ${months.length} months`} ${ask.over ? "spent more than came in" : "kept money"} in ${ask.when.name}${asked.length > 0 ? `: ${named(asked)}` : ""}.**${rest.length > 0 && asked.length > 0 ? ` The other ${rest.length} ${ask.over ? "kept money" : "spent more than came in"}.` : ""}`,
      table(["Month", "Came in", "Spent", "Kept"], months.map((m) => [m.name, money(m.in), money(m.out), signed(m.in - m.out, money)])),
      `Over all of them, ${money(Math.abs(sum0(months)))} ${sum0(months) >= 0 ? "was kept" : "more went out than came in"}.`,
    ].join("\n\n");
  }

  if (ask.kind === "quiet") {
    const to = ask.when.to > asOf ? asOf : ask.when.to;
    const first = rows.reduce((x, t) => (t.date < x ? t.date : x), "9999-12-31");
    const from = ask.when.from < first ? first : ask.when.from;
    const spentOn = new Set(within(rows, { from, to }, asOf).filter((t) => costOf(t) > 0).map((t) => t.date));
    const days: IsoDate[] = [];
    let [run, best, bestEnd] = [0, 0, ""];
    const total = daysBetween(from, to) + 1;
    for (let day = from; day <= to; day = addDays(day, 1)) {
      if (spentOn.has(day)) run = 0;
      else {
        days.push(day);
        run += 1;
        if (run > best) [best, bestEnd] = [run, day];
      }
    }
    const list = days.length > 0 && days.length <= 16 ? ` They were ${days.map((x) => formatMedium(x).replace(/, \d{4}$/, "")).join(", ")}.` : "";
    return `**${days.length} of ${total} days had nothing spent in ${ask.when.name}${ask.when.to > asOf ? " so far" : ""}.**${list}${best > 1 ? ` The longest run was ${best} days, to ${formatMedium(bestEnd)}.` : ""} A day counts when no spending, fee or charge is entered on it.`;
  }

  if (ask.kind === "cut") {
    const months = Array.from({ length: 3 }, (_, i) => i + 1).map((n) => { const at = yearOf(asOf) * 12 + monthOf(asOf) - 1 - n; return wholeMonth(Math.floor(at / 12), (at % 12) + 1); });
    const now = wholeMonth(yearOf(asOf), monthOf(asOf));
    // A month nearly over says more about now than the one three back.
    const read = asOf.slice(8) >= "22" ? [now, months[0]!, months[1]!] : months;
    const all = byKind(read.flatMap((m) => within(rows, m, asOf)));
    const wanted = new Set(d.wants.map((w) => w.name.trim().toLowerCase()));
    const lines = [...all].filter(([n]) => wanted.has(n.trim().toLowerCase())).map(([name, c]) => ({ name, month: Math.round(c / read.length) })).sort((a, b) => b.month - a.month).slice(0, 5);
    const costs = Math.round((all.get("Borrowing costs") ?? 0) / read.length);
    if (lines.length === 0) return "**No wants show in the last three months, so there is nothing easy to cut.** Which kinds are wants is set in Settings, Categories.";
    const half = lines.reduce((s, l) => s + Math.round(l.month / 2), 0);
    return [
      `**${lines[0]!.name} is where the most can be cut: ${money(lines[0]!.month)} a month over ${read.map((m) => m.name.replace(/ \d{4}$/, "")).reverse().join(", ")}.** These are the wants, largest first. Needs and bills are left out.`,
      table(["Kind", "A month", "If halved"], lines.map((l) => [l.name, money(l.month), `\u2212${money(Math.round(l.month / 2))}`])),
      `Halving ${lines.length === 1 ? "it" : `all ${lines.length}`} keeps about ${money(half)} a month.${costs > 0 ? ` Borrowing also costs ${money(costs)} a month in interest and fees, which buys nothing: paying it off first saves all of it.` : ""}`,
    ].join("\n\n");
  }

  if (ask.kind === "borrowed") {
    const b = borrowedIn(within(rows, ask.when, asOf), d);
    const name = ask.when.name;
    if (b.drawn === 0 && b.cost === 0) return `**Nothing was borrowed in ${name}${ask.when.to > asOf ? " so far" : ""}, and borrowing cost nothing.**`;
    return [
      `**You borrowed ${money(b.drawn)} in ${name}${ask.when.to > asOf ? " so far" : ""}, ${b.times === 1 ? "once" : `${b.times} times`}, and it cost ${money(b.cost)}.**${b.drawn > 0 && b.cost > 0 ? ` That is ${money(Math.round((b.cost * 10_000) / b.drawn))} for every ${money(10_000)} borrowed.` : ""}`,
      table(["Part", "Amount"], [["Borrowed", money(b.drawn)], ["Paid back", money(b.paid)], ["Charges the lender added", money(b.charges)], ["Interest and fees paid", money(b.interest)]]),
      "The cost is spending. What was borrowed and paid back is neither spending nor income.",
    ].join("\n\n");
  }

  if (ask.kind === "given") {
    const sent = within(rows, ask.when, asOf).filter((t) => costOf(t) > 0 && ((t.type === "Transfer" && !t.toWallet.trim()) || /^money send$/i.test(t.item.trim()) || (t.type === "Spending" && /\b(?:g[ai]ve|given|sent|send)\b/i.test(t.description))));
    const said = (t: Transaction): string => `${t.description} ${t.notes ?? ""}`;
    const wantedOne = ask.who && !/^(?:family|parents?)$/.test(ask.who) ? new RegExp(String.raw`\b${ask.who.replace(/s$/, "")}(?:'?s)?\b`, "i") : null;
    const hits = ask.who ? sent.filter((t) => (wantedOne ?? FAMILY).test(said(t))) : sent;
    const rest = sent.filter((t) => !hits.includes(t));
    const who = ask.who ? `your ${ask.who}` : "others";
    if (hits.length === 0) return `**No entry in ${ask.when.name} says it was given or sent to ${who}.**${rest.length > 0 ? ` ${money(sum(rest, costOf))} was sent out over ${plural(rest.length, "entry", "entries")} that do not say to whom, or name someone else.` : ""}`;
    const top = [...hits].sort((a, b) => costOf(b) - costOf(a)).slice(0, 5);
    return [
      `**${money(sum(hits, costOf))} given or sent to ${who} in ${ask.when.name}${ask.when.to > asOf ? " so far" : ""}, over ${plural(hits.length, "entry", "entries")}.**`,
      `The largest:\n${top.map((t) => `- ${record(t)}, ${formatMedium(t.date)}: ${money(costOf(t))}`).join("\n")}`,
      ...(ask.who && rest.length > 0 ? [`Another ${money(sum(rest, costOf))} went out over ${plural(rest.length, "entry", "entries")} that do not say to whom, or name someone else. Money passed on for someone is not counted: it was never yours.`] : []),
    ].join("\n\n");
  }

  const list = d.running.filter((r) => ask.of === null || r.subscription === (ask.of === "Subscriptions")).sort((a, b) => b.amount - a.amount);
  const what = ask.of === null ? "bills and subscriptions" : ask.of.toLowerCase();
  if (list.length === 0) return `**No ${what} are running now.**`;
  const month = list.reduce((s, r) => s + r.amount, 0);
  return [
    `**Your ${what} come to ${money(month * 12)} a year, ${money(month)} a month.**`,
    table(["Name", "A month", "A year"], list.map((r) => [r.name, money(r.amount), money(r.amount * 12)])),
    "Each is what it took the last time it was paid, twelve times.",
  ].join("\n\n");
}
