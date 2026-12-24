/**
 * Money moved between the owner's own accounts, asked about: "how much did I
 * move to savings this month", "how much went into Savings Bank in July",
 * "how many times did I transfer from Wallet A to Wallet B", "when did I
 * last transfer to savings", "chart my transfers this year".
 *
 * These had no reader of their own, so whichever word matched first
 * answered: what the account holds today, this month's savings for a
 * question about July, what is safe to set aside, "nothing was spent"
 * (23 December 2026 sweep). Spending, money given away, cash withdrawals and
 * what could still be moved keep their own readers.
 */
import { accountPattern } from "./betweenAccounts";
import type { Chart, ChartRow } from "./charts";
import { addDays, daysBetween, formatMedium, lastOfMonth, MONTH_NAMES } from "./dates";
import { inWhen, stretchIn, withoutStretch, type Stretch } from "./figureAsk";
import { entryLine, newestFirst } from "./ledgerList";
import { formatMoney, type Centavos } from "./money";
import type { IsoDate, Transaction } from "./types";

/** One side of a move, as said: an account or two, every savings account, or every wallet. */
export interface MovedSide {
  readonly name: string;
  readonly accounts: readonly string[];
  readonly all?: "savings" | "wallets" | undefined;
}

export interface MovedAsk {
  readonly kind: "sum" | "times" | "last" | "list" | "chart";
  readonly from: MovedSide | null;
  readonly to: MovedSide | null;
  readonly when: Stretch | null;
  /** "How much do I move each month": the usual month, then the months. */
  readonly monthly: boolean;
  /** The chart asked for by what went where, not over time. */
  readonly byRoute?: boolean | undefined;
}

export interface MovedLists {
  readonly wallets: readonly string[];
  readonly savings: readonly string[];
  /** Kinds, bills and income: named, the question is about those. */
  readonly kinds: readonly string[];
  readonly asOf: IsoDate;
}

const flat = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** A question about something else that happens to say "move" or "put": what could be done, what it cost, or an order. */
const NOT_THIS =
  /\b(?:can|could|should|would|will|may|might|need|able|afford|plan(?:s|ned|ning)?|goal|want|wanna|gonna|going|if|enough|spen[dt]\w*|gastos|nagastos|paid|pay\w*|bayad\w*|buy|bought|owe\w*|utang|borrow\w*|lend|lent|loan\w*|debts?|credit|interest|income|earn\w*|salary|sahod|fees?|charges?|edit|change|delete|remove|undo|restore|fix|wrong|mistake|missing|duplicate|pdf|export|statement|csv|excel|you|budget|limit|allocat\w*)\b/i;
const ASKS = /\b(?:how\s+(?:much|many|often)|magkano|ilan(?:g)?|total|sum|what|when|kailan|which|show|list|see|view|chart|graph|draw|plot|visuali[sz]e|trend)\b/i;
const MOVES = /\b(?:transfer(?:red|ring|s)?|mov(?:e|ed|es|ing)|deposit(?:ed|s|ing)?|put|placed|sent|send|sending|went|gone|goes|go|add(?:ed)?|t(?:ook|ake|aken|aking)|pull(?:ed)?|withdr(?:aw|ew|awn|awals?)|saved?|nilipat|inilipat|naglipat|nilagay|hinulog|dineposit)\b/i;
/** Money coming out of the account named, whatever word stands before its name: "withdraw in savings bank". */
const TAKES = /\b(?:t(?:ook|ake|aken|aking)|pull(?:ed)?|withdr(?:aw|ew|awn|awals?))\b/i;
const NOUN = /\btransfers?\b/i;
const CHARTS = /\b(?:chart|graph|draw|plot|visuali[sz]e|trend|pie|bars?)\b/i;
const MONTHLY = /\b(?:each|every|per|a)\s+month\b|\bmonthly\b|\bmonth\s+by\s+month\b/i;

/** The only other words such a question is made of. One that is not here means it asks for something else. */
const PLAIN = new Set(
  "how much many often what whats what's is was were are am the a an total sum amount of money cash funds pera i ive i've we ko ako ba na ang mga did do does have has had been my mine our own all in so far already now yet overall altogether together times time ever ilan ilang beses magkano kailan nang ng transfer transfers transferred transferring move moves moved moving deposit deposits deposited depositing put placed sent send sending went gone goes go added add withdraw withdrew withdrawn withdrawal withdrawals take took taken taking pull pulled out back save saved between account accounts wallet wallets and or also then tell show me please pls give list see view only just actual actually exactly when last latest recent recently which ones one by month monthly each every per chart graph draw plot visualize visualise trend pie bar bars line as over on into to from entries entry usual usually average on".split(
    " ",
  ),
);

export function readMovedAsk(text: string, lists: MovedLists): MovedAsk | null {
  const typed = text.trim().replace(/\s+/g, " ").replace(/[?!.\s]+$/, "");
  if (!typed || /\n|#\s*\d/.test(text) || typed.split(" ").length > 22 || !ASKS.test(typed)) return null;
  const names = [...lists.wallets, ...lists.savings];
  const pattern = accountPattern(names);
  if (!pattern) return null;
  // Its accounts taken out first: one of them may be called "Pay Later" or "Pay".
  const bare = typed.replace(new RegExp(String.raw`(?<![a-z0-9])${pattern}(?![a-z0-9])`, "gi"), " @ ");
  if (NOT_THIS.test(bare) || !MOVES.test(bare)) return null;
  const lower = ` ${flat(bare)} `;
  // "To savings" and "Cash out" may be on the lists too, and are these very moves.
  const ofMoves = (k: string): boolean => k.split(" ").every((w) => PLAIN.has(w) || /^savings?$/.test(w));
  if (lists.kinds.map(flat).some((k) => k.length > 2 && !ofMoves(k) && lower.includes(` ${k} `))) return null;

  const savings = String.raw`(?:(?:my|the|our|any|all(?:\s+my)?)\s+)?(?:savings?(?:\s+accounts?)?|ipon)`;
  const wallets = String.raw`(?:(?:my|the|our|any|all(?:\s+my)?)\s+)?(?:spending\s+)?wallets?`;
  const one = String.raw`(?:(?:(?:my|the|our)\s+)?${pattern}|${savings}|${wallets})`;
  const several = String.raw`(${one}(?:\s*(?:,|and|&)\s*${one})*)(?![a-z0-9])`;
  let left = withoutStretch(typed);
  const side = (words: string): MovedSide | null => {
    const re = new RegExp(String.raw`\b(?:${words})\s+${several}`, "i");
    const said = re.exec(left)?.[1];
    if (!said) return null;
    left = left.replace(re, " ");
    const accounts = names.filter((n) => new RegExp(String.raw`(?<![a-z0-9])${accountPattern([n])}(?![a-z0-9])`, "i").test(said));
    // The longest name wins: "Savings Bank" is one account, never also "Savings".
    const own = accounts.filter((n) => !accounts.some((m) => m !== n && flat(m).includes(flat(n))));
    if (own.length > 0) return { name: own.join(" and "), accounts: own };
    return new RegExp(wallets, "i").test(said) && !new RegExp(savings, "i").test(said) ? { name: "your wallets", accounts: lists.wallets, all: "wallets" } : { name: "savings", accounts: lists.savings, all: "savings" };
  };
  const between = new RegExp(String.raw`\bbetween\s+(${one})\s+and\s+(${one})(?![a-z0-9])`, "i").exec(left);
  if (between) left = left.replace(between[0], ` from ${between[1]} to ${between[2]} `);
  let from = side(String.raw`from|out\s+of|mula(?:\s+sa)?|galing(?:\s+sa)?`);
  let to = side(String.raw`into|in\s+to|to|onto|papunta(?:\s+sa)?|papuntang`);
  const loose = side(String.raw`in|inside|sa|at`);
  if (loose && TAKES.test(bare) && !from) from = loose;
  else if (loose && !to) to = loose;
  else if (loose) return null;
  // "Money taken out" is a withdrawal unless a savings account is named, and that has its own answer.
  if (/\bwithdr\w+/i.test(bare) && !(from && from.accounts.every((a) => lists.savings.includes(a)))) return null;
  if (TAKES.test(bare) && !from) return null;
  if (from && to && from.accounts.some((a) => to?.accounts.includes(a))) return null;
  if (left.toLowerCase().replace(/[^a-z0-9'ñ ]+/g, " ").split(" ").filter(Boolean).some((w) => !PLAIN.has(w))) return null;
  const all = !from && !to;
  // With no account in it, only the word itself says it is about moves: "what did I put", "how much went".
  if (all && !NOUN.test(typed) && !/\b(?:transferr(?:ed|ing)|moved?|nilipat|naglipat)\b/i.test(typed)) return null;

  const asked = stretchIn(typed, lists.asOf);
  const when = asked && asked.from > lists.asOf ? null : asked;
  if (asked && !when) return null;
  const base = { from, to, when, monthly: MONTHLY.test(typed) };
  if (CHARTS.test(typed) && !/\btrend\w*\s+(?:up|down)\b/i.test(typed)) return { ...base, kind: "chart", byRoute: /\bpie\b|\bby\s+(?:account|wallet|route)s?\b/i.test(typed) };
  if (/^(?:(?:and|so|ok)\s+)*(?:when|kailan)\b/i.test(typed)) return /\b(?:last|latest|recent(?:ly)?|huli(?:ng)?)\b/i.test(typed) && !asked ? { ...base, kind: "last" } : null;
  if (/\b(?:how\s+(?:many|often)|ilan(?:g)?)\b/i.test(typed)) return { ...base, kind: "times" };
  if (/\b(?:how\s+much|magkano|total|sum)\b/i.test(typed)) return { ...base, kind: "sum" };
  // "What did I move to savings", "show my transfers from Wallet A to Wallet B". A plain "show my transfers" is a list of its own.
  if (all) return null;
  if (/\b(?:last|latest)\b/i.test(typed) && !asked) return { ...base, kind: "last" };
  return /^(?:(?:and|so|ok|please|pls|can|could)\s+)*(?:show|list|see|view|which|give)\b/i.test(typed) || NOUN.test(typed) ? { ...base, kind: "list" } : { ...base, kind: "sum" };
}

/** The question said whole again, as the reader above takes it: a follow-up in another month or for another account. */
export function movedQuestion(ask: MovedAsk, when: string): string {
  const from = ask.from ? ` from ${ask.from.name.replace(/^your /, "my ")}` : "";
  const to = ask.to ? ` to ${ask.to.name.replace(/^your /, "my ")}` : "";
  const said =
    ask.kind === "chart"
      ? `chart my transfers${from}${to}${when}${ask.byRoute ? " by account" : ""}`
      : ask.kind === "times"
        ? `how many times did I transfer${from}${to}${when}`
        : ask.kind === "last"
          ? `when did I last transfer${from}${to}`
          : ask.kind === "list"
            ? `show my transfers${from}${to}${when}`
            : `how much did I transfer${from}${to}${ask.monthly ? " each month" : ""}${when}`;
  return said.replace(/\s+/g, " ").trim();
}

const LEAD_IN = /^(?:(?:and|ok(?:ay)?|so|but|also|then|now|what\s+about|how\s+about|paano(?:\s+naman)?)\b[\s,]*)+/i;

/**
 * A short message under an answer about moves: "and last month?", "from
 * Cash?", "how many times?", "which ones?", "chart it", "and the other way?".
 * The same question with that one part changed, or null.
 */
export function movedAgain(said: string, ask: MovedAsk, lists: MovedLists): MovedAsk | null {
  const t = said.trim().replace(/\s+/g, " ").replace(/[?!.\s]+$/, "");
  if (!t || t.split(" ").length > 9 || /\n|#\s*\d/.test(said)) return null;
  const rest = t.replace(LEAD_IN, "").replace(/(?:[\s,]+(?:naman|too|also|instead|please|pls|po|ba|then|only))+$/i, "");
  const of = { from: ask.from, to: ask.to, when: ask.when, monthly: false };
  if (/^(?:(?:please|pls|can\s+you)\s+)?(?:chart|graph|plot|draw|visuali[sz]e|show)\b(?:\s+(?:me|it|that|this|them|those|a|as|in|on|the|chart|graph|by|month|account|accounts|pie|bars?))*$/i.test(rest) && /\b(?:chart|graph|plot|draw|visuali[sz]e)\b/i.test(rest)) {
    // "By month", after one month of it: the year's months.
    const oneMonth = ask.when !== null && ask.when.from.slice(0, 7) === ask.when.to.slice(0, 7);
    return { ...of, when: /\bby\s+month\b/i.test(rest) && oneMonth ? null : ask.when, kind: "chart", byRoute: /\bpie\b|\bby\s+accounts?\b/i.test(rest) };
  }
  if (/^(?:when\s+(?:was|is)\s+(?:the|my)\s+last(?:\s+(?:one|time|transfer))?|(?:the\s+)?last\s+(?:one|time)|when\s+did\s+i\s+last(?:\s+(?:do\s+(?:it|that|so)|move|transfer)(?:\s+(?:it|there|any))?)?)$/i.test(rest)) return { ...of, when: null, kind: "last" };
  if (/^(?:how\s+many(?:\s+(?:times|transfers|was\s+that|were\s+(?:they|there)))?|how\s+often|ilang\s+beses)$/i.test(rest)) return { ...of, kind: "times" };
  if (/^(?:how\s+much\s+)?(?:(?:is|was)\s+that\s+)?(?:(?:each|every|per|a)\s+month|monthly|on\s+average)$/i.test(rest)) return { ...of, when: null, kind: "sum", monthly: true };
  if (/^(?:(?:please|pls|can\s+you)\s+)?(?:(?:show|list|give|see|view)\s+(?:me\s+)?(?:(?:all\s+(?:of\s+)?)?(?:the\s+|those\s+|these\s+)?(?:entries|transfers|transactions|records|list)|them(?:\s+all)?|those|these|all\s+of\s+them)|(?:which|what)\s+(?:ones|entries|transfers)(?:\s+(?:were|are)\s+(?:they|those))?|(?:what|which)\s+(?:were|are)\s+they)$/i.test(rest)) return { ...of, kind: "list" };
  if ((ask.from || ask.to) && /^(?:(?:the\s+)?(?:other\s+way(?:\s+a?round)?|opposite|reverse|back)|(?:how\s+much\s+)?(?:came|went|did\s+i\s+(?:take|move|transfer))\s+(?:it\s+)?back(?:\s+out)?)$/i.test(rest)) return { ...of, from: ask.to, to: ask.from, kind: "sum" };
  if (/^(?:which|what)\s+month\b.*\b(?:highest|most|biggest|largest|lowest|least|smallest)\b/i.test(rest)) return { ...of, when: ask.when && ask.when.from.slice(0, 7) !== ask.when.to.slice(0, 7) ? ask.when : null, kind: "chart", byRoute: false };
  // A question of its own is never the tail of this one: "how much is in Savings Bank?".
  if (/^(?:how|what|when|which|who|where|why|is|are|was|were|do|does|did|can|could|should|will|show|list|total|magkano|ilan\w*|bakit|kailan|alin)\b/i.test(rest)) return null;
  const read = (words: string): MovedAsk | null => readMovedAsk(`how much did i transfer ${words}`, lists);
  const named = new RegExp(String.raw`^(?:(?:my|the)\s+)?${accountPattern([...lists.wallets, ...lists.savings])}(?![a-z0-9])`, "i").test(rest);
  const next = read(named ? `${ask.from && !ask.to ? "from" : "to"} ${rest}` : rest);
  if (!next || (!next.from && !next.to && !next.when)) return null;
  const clash = (a: MovedSide | null, b: MovedSide | null): boolean => Boolean(a && b && a.accounts.some((x) => b.accounts.includes(x)));
  const from = next.from ?? (clash(next.to, ask.from) ? null : ask.from);
  const to = next.to ?? (clash(next.from, ask.to) ? null : ask.to);
  const when = next.when ?? ask.when;
  return { from, to, when, monthly: ask.monthly, kind: ask.kind === "last" && next.when ? "sum" : ask.kind, byRoute: ask.byRoute };
}

/**
 * "How much can I move from Wallet B to Savings Bank?": what the account
 * holds is the most that can leave it, whatever else is spare. The sides
 * alone, for the figures the caller works out.
 */
export function readCanMove(text: string, lists: MovedLists): { readonly from: MovedSide | null; readonly to: MovedSide | null } | null {
  const m = /^(?:(?:so|and|ok(?:ay)?|but)\s+)*(?:how\s+much|magkano|what'?s?\s+the\s+most)\s+(?:more\s+)?(?:money\s+)?(?:can|could|should|may)\s+(?:i|we)\s+(?:still\s+|safely\s+|even\s+)?(?=(?:move|transfer|put|send|deposit|take|pull|add)\b)/i.exec(text.trim());
  if (!m) return null;
  const read = readMovedAsk(`how much did i ${text.trim().slice(m[0].length)}`, lists);
  return read && (read.from || read.to) && !read.when ? { from: read.from, to: read.to } : null;
}

/** What can leave the account named: no more than it holds, and into savings no more than the days ahead can spare (`setAside.ts`). */
export function canMoveWords(
  sides: { readonly from: MovedSide; readonly to: MovedSide | null },
  facts: { readonly holds: Centavos; readonly spare: Centavos; readonly until: IsoDate; readonly savings: readonly string[] },
): string {
  const { from, to } = sides;
  const { holds, spare } = facts;
  if (holds <= 0) return `**Nothing can leave ${from.name} now:** your entries put it at ${formatMoney(holds)}. If the app shows money there, an entry is missing or has the wrong wallet.`;
  const isSaved = (side: MovedSide): boolean => side.accounts.every((a) => facts.savings.includes(a));
  if (isSaved(from)) return `**Up to ${formatMoney(holds)}**, all that ${from.name} holds.${to && !isSaved(to) ? ` In ${to.name} it counts as money to spend, no longer as savings.` : ""}`;
  if (!to || !isSaved(to)) return `**Up to ${formatMoney(holds)}**, all that ${from.name} holds.${to ? ` It is still yours to spend in ${to.name}, so what is safe to spend stays the same.` : ""} If the transfer has a fee, leave that much behind.`;
  if (spare <= 0) return `${from.name} holds ${formatMoney(holds)}, and **nothing is spare to save** until ${formatMedium(facts.until)}: every day ahead is already lighter than a usual day. Anything moved to ${to.name} now comes out of those days.`;
  return holds <= spare
    ? `**Up to ${formatMoney(holds)}**, all that ${from.name} holds. Across your spending wallets ${formatMoney(spare)} is spare until ${formatMedium(facts.until)}, so the days ahead can take it. If the transfer has a fee, leave that much behind.`
    : `**Up to ${formatMoney(spare)} from ${from.name}** without making the days until ${formatMedium(facts.until)} tighter than usual. It holds ${formatMoney(holds)}, so more can be moved, and it would come out of those days.`;
}

export interface MovedAnswer {
  readonly words: string;
  /** Every move the answer is of, newest first. */
  readonly rows: readonly Transaction[];
  readonly chart?: Chart | undefined;
}

const LISTS_AT_MOST = 6;
const sum = (rows: readonly Transaction[]): Centavos => rows.reduce((s, t) => s + t.amount, 0);
const no = (t: Transaction): string => `#${String(t.recordNumber).padStart(4, "0")}`;
const many = (n: number): string => `${n.toLocaleString()} ${n === 1 ? "transfer" : "transfers"}`;
/** Every month that came to a figure: "February, May and August 2026" when it is a tie, which named only the first (24 December 2026). */
const monthsAt = (months: readonly { readonly key: string; readonly value: Centavos }[], value: Centavos): string => {
  const keys = months.filter((m) => m.value === value).map((m) => m.key).sort();
  const last = keys[keys.length - 1] ?? "";
  if (keys.length > 3) return `${keys.length} months, ${monthName(last)} the latest`;
  const said = keys.map((k) => (k !== last && k.slice(0, 4) === last.slice(0, 4) ? monthName(k).slice(0, -5) : monthName(k)));
  return said.length < 2 ? (said[0] ?? "") : `${said.slice(0, -1).join(", ")} and ${said[said.length - 1]!}`;
};
const monthName = (key: string): string => `${MONTH_NAMES[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;
const nextMonth = (key: string): string => addDays(lastOfMonth(Number(key.slice(0, 4)), Number(key.slice(5, 7))), 1).slice(0, 7);
const route = (t: Transaction): string => `${t.fromWallet} to ${t.toWallet}`;

/** The moves a question is of, newest first. Between two savings accounts is not into savings, nor out of it. */
function movesOf(ask: MovedAsk, rows: readonly Transaction[], from: IsoDate, to: IsoDate): Transaction[] {
  const on = (side: MovedSide | null, account: string): boolean => side === null || side.accounts.includes(account);
  return rows
    .filter(
      (t) =>
        t.type === "Transfer" &&
        t.fromWallet.trim() !== "" &&
        t.toWallet.trim() !== "" &&
        t.date >= from &&
        t.date <= to &&
        on(ask.from, t.fromWallet) &&
        on(ask.to, t.toWallet) &&
        (ask.from !== null || !ask.to?.all || !ask.to.accounts.includes(t.fromWallet)) &&
        (ask.to !== null || !ask.from?.all || !ask.from.accounts.includes(t.toWallet)),
    )
    .sort(newestFirst);
}

/** "into Savings Bank", "from Wallet A to Wallet B", "between your own accounts". */
function waySaid(ask: MovedAsk): string {
  if (ask.from && ask.to) return `from ${ask.from.name} to ${ask.to.name}`;
  if (ask.to) return `into ${ask.to.name}`;
  return ask.from ? `out of ${ask.from.name}` : "between your own accounts";
}

/** What each month moved, every month of the stretch, the empty ones too. */
function byMonth(rows: readonly Transaction[], from: IsoDate, to: IsoDate): { readonly key: string; readonly value: Centavos; readonly count: number }[] {
  const out: { key: string; value: Centavos; count: number }[] = [];
  for (let key = from.slice(0, 7); key <= to.slice(0, 7); key = nextMonth(key)) {
    const here = rows.filter((t) => t.date.startsWith(key));
    out.push({ key, value: sum(here), count: here.length });
  }
  return out;
}

function byRoute(rows: readonly Transaction[]): { readonly label: string; readonly value: Centavos; readonly count: number }[] {
  const at = new Map<string, { value: Centavos; count: number }>();
  for (const t of rows) {
    const had = at.get(route(t)) ?? { value: 0, count: 0 };
    at.set(route(t), { value: had.value + t.amount, count: had.count + 1 });
  }
  return [...at].map(([label, v]) => ({ label, ...v })).sort((a, b) => b.value - a.value);
}

const shares = (rows: readonly { readonly label: string; readonly value: Centavos; readonly count: number }[]): ChartRow[] => {
  const top = Math.max(1, ...rows.map((r) => r.value));
  return rows.map((r) => ({ ...r, share: r.value / top }));
};

/** The moves drawn: month by month over a long stretch, or by which account to which. */
export function movedChart(ask: MovedAsk, rows: readonly Transaction[], from: IsoDate, to: IsoDate, period: string): Chart | null {
  if (rows.length === 0) return null;
  const what = ask.to || ask.from ? `Moved ${waySaid(ask)}` : "Transfers";
  const months = byMonth(rows, from, to);
  const over = !ask.byRoute && months.length > 1;
  const list = over ? months.map((m) => ({ label: monthName(m.key), value: m.value, count: m.count })) : byRoute(rows);
  return {
    title: `${what} by ${over ? "month" : "account"}, ${period}`,
    by: over ? "month" : "item",
    kind: over && list.length > 3 ? "line" : "bars",
    rows: shares(over ? list : list.slice(0, 12)),
    total: sum(rows),
    othersCount: over ? 0 : Math.max(0, list.length - 12),
    measure: "moved",
    ...(over && to < lastOfMonth(Number(to.slice(0, 4)), Number(to.slice(5, 7))) ? { running: true } : {}),
  };
}

/** The answer, over the ledger's own rows as the reports read them. */
export function movedAnswer(ask: MovedAsk, transactions: readonly Transaction[], lists: Pick<MovedLists, "savings" | "asOf">): MovedAnswer {
  const { asOf } = lists;
  const live = transactions.filter((t) => t.date <= asOf);
  const first = live.reduce<IsoDate>((d, t) => (t.date < d ? t.date : d), asOf);
  const year = Number(asOf.slice(0, 4));
  // A chart, or a month's usual, needs months to stand on: this year's, when none are named.
  const w: Stretch | null = ask.when ?? (ask.kind === "chart" || ask.monthly ? { from: `${year}-01-01`, to: `${year}-12-31`, name: String(year) } : null);
  const from = !w || w.from < first ? first : w.from;
  const to = !w || w.to > asOf ? asOf : w.to;
  const running = w !== null && w.to >= asOf && w.from <= asOf && !/so far|^this|^today|^since|^the (?:last|past)/i.test(w.name) && w.from !== w.to;
  const when = w ? ` ${inWhen(w)}${running ? " so far" : ""}` : "";
  const rows = movesOf(ask, live, from, to);
  const way = waySaid(ask);
  const total = sum(rows);

  // The other way, and what landed there with no transfer at all.
  const back = ask.from || ask.to ? sum(movesOf({ ...ask, from: ask.to, to: ask.from }, live, from, to)) : 0;
  const saves = ask.to !== null && !ask.from && ask.to.accounts.every((a) => lists.savings.includes(a));
  const landed = saves ? live.filter((t) => t.type === "Revenue" && t.category !== "Opening" && t.date >= from && t.date <= to && ask.to?.accounts.includes(t.toWallet)).reduce((s, t) => s + t.amount, 0) : 0;
  const also = landed > 0 ? `On top of that, ${formatMoney(landed)} came straight into ${ask.to?.name} (interest and the like).` : "";

  if (ask.kind === "last") {
    const [last, ...before] = rows;
    if (!last) return { rows, words: `**No transfer ${way} is in your ledger yet.**${back > 0 ? ` ${formatMoney(back)} went the other way.` : ""}` };
    const ago = daysBetween(last.date, asOf);
    const earlier = before.slice(0, 2).map((t) => `${formatMedium(t.date)} (${formatMoney(t.amount)})`);
    return {
      rows,
      words: [
        `**${formatMedium(last.date)}**, ${ago === 0 ? "today" : ago === 1 ? "yesterday" : `${ago} days ago`}: ${formatMoney(last.amount)} from ${last.fromWallet} to ${last.toWallet}.${earlier.length > 0 ? ` Before that: ${earlier.join(" and ")}.` : ""}`,
        "",
        entryLine(last),
        ...(rows.length > 1 ? ["", `In all, ${many(rows.length)} ${way} since your first entry, ${formatMoney(total)} together.`] : []),
      ].join("\n"),
    };
  }

  if (rows.length === 0) {
    const ever = w ? movesOf(ask, live, first, asOf)[0] : undefined;
    return {
      rows,
      words: [
        `**Nothing moved ${way}${when}.**`,
        back > 0 ? `${formatMoney(back)} went ${ask.to && !ask.from ? "out of it" : ask.from && !ask.to ? "into it" : "the other way"} in the same time.` : "",
        also.replace("On top of that, ", ""),
        ever ? `The last one was ${formatMoney(ever.amount)} on ${formatMedium(ever.date)} (${no(ever)}).` : w ? "" : `To add one, say it here: "transfer 500 ${ask.from ? `from ${ask.from.accounts[0] ?? "one account"} ` : ""}${ask.to ? `to ${ask.to.accounts[0] ?? "another"}` : "to another account"}".`,
      ]
        .filter(Boolean)
        .join(" "),
    };
  }

  const chart = ask.kind === "chart" ? movedChart(ask, rows, from, to, w?.name ?? `${formatMedium(from)} to ${formatMedium(to)}`) ?? undefined : undefined;
  const months = byMonth(rows, from, to);
  const whole = months.filter((m) => (m.key !== asOf.slice(0, 7) || asOf === lastOfMonth(Number(m.key.slice(0, 4)), Number(m.key.slice(5, 7)))) && (m.key !== from.slice(0, 7) || from.endsWith("-01")));
  const [high] = [...whole].sort((a, b) => b.value - a.value);
  const [low] = [...whole].sort((a, b) => a.value - b.value);
  const usual = whole.length > 1 ? Math.round(whole.reduce((s, m) => s + m.value, 0) / whole.length) : 0;
  const each = rows.length > 1 ? `, about ${formatMoney(Math.round(total / rows.length))} each` : "";
  const lead =
    ask.kind === "times"
      ? `**${rows.length === 1 ? "Once" : `${rows.length.toLocaleString()} times`}${when}**: ${formatMoney(total)} ${way}${each}.`
      : ask.monthly && usual > 0
        ? `**About ${formatMoney(usual)} a month ${way}**, over the ${whole.length} whole months${when.replace(/ so far$/, "")}. In all, ${formatMoney(total)} over ${many(rows.length)}.`
        : ask.kind === "list"
          ? `**${many(rows.length)} ${way}${when}**, ${formatMoney(total)} in all.`
          : `**${formatMoney(total)} moved ${way}${when}**, over ${many(rows.length)}${each}.`;

  const fees = rows.reduce((s, t) => s + (t.fee ?? 0), 0);
  const thisMonth = asOf.slice(0, 7);
  const now = w ? 0 : sum(rows.filter((t) => t.date.startsWith(thisMonth)));
  const notes = [
    w ? "" : `That is since your first entry${now > 0 ? `, ${formatMoney(now)} of it in ${monthName(thisMonth)} so far` : `, and none of it in ${monthName(thisMonth)} yet`}.`,
    fees > 0 ? `The fees on ${rows.length === 1 ? "it" : "them"} came to ${formatMoney(fees)}, the only part that is spending.` : "",
    ask.from && ask.to
      ? back > 0
        ? `${formatMoney(back)} went the other way in the same time.`
        : ""
      : ask.to
        ? back > 0
          ? `${formatMoney(back)} was taken back out, so the moves ${total >= back ? `added ${formatMoney(total - back)}` : `took away ${formatMoney(back - total)}`}.`
          : saves
            ? "Nothing was taken back out."
            : ""
        : ask.from && back > 0
          ? `${formatMoney(back)} went into it in the same time.`
          : "",
    also,
    chart?.by === "month" && whole.length > 2 && high && low && high.value > low.value ? `The most in a month was ${monthsAt(whole, high.value)}, ${formatMoney(high.value)}; the least ${monthsAt(whole, low.value)}, ${low.value === 0 ? "nothing" : formatMoney(low.value)}.` : "",
    ask.from || ask.to ? "" : "It is still yours, so none of it is spending or income.",
  ].filter(Boolean);

  // A few are listed. More are said by month, or by which account to which, and the entries stay one question away.
  const routes = byRoute(rows);
  const lines =
    chart || rows.length === 0
      ? []
      : ask.kind === "list" || rows.length <= LISTS_AT_MOST
        ? [...rows.slice(0, ask.kind === "list" ? 12 : LISTS_AT_MOST).map(entryLine), ...(ask.kind === "list" && rows.length > 12 ? [`And ${rows.length - 12} more.`] : [])]
        : months.length > 1 && (routes.length === 1 || ask.monthly || ask.from !== null || ask.to !== null)
          ? months.slice(-12).map((m) => `- ${monthName(m.key)}: ${m.count === 0 ? "nothing" : `${formatMoney(m.value)}, ${many(m.count)}`}`)
          : routes.length > 1
            ? [...routes.slice(0, 8).map((r) => `- ${r.label}: ${formatMoney(r.value)}, ${many(r.count)}`), ...(routes.length > 8 ? [`- ${routes.length - 8} more: ${formatMoney(routes.slice(8).reduce((s, r) => s + r.value, 0))}`] : [])]
            : [...rows.slice(0, LISTS_AT_MOST).map(entryLine), `And ${rows.length - LISTS_AT_MOST} more.`];
  return { rows, chart, words: [lead, ...(lines.length > 0 ? ["", ...lines, ""] : [""]), notes.join(" ")].join("\n").trim() };
}
