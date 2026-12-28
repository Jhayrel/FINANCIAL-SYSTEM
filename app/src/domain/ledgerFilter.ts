/**
 * What the Database is narrowed to: a type, any days, a category, a wallet.
 *
 * ── Why the dates are one choice ───────────────────────────────────────────
 *
 * Date and Year were two filters that knew nothing of each other: This month
 * with 2024 beside it showed nothing at all, and neither could say "the 3rd to
 * the 9th" (owner, 28 December 2026: "i cannot filter a custom date"). They
 * are one list now: the near days, any two dates, a year, or a month, and only
 * those with an entry in them.
 *
 * A category is read the way the custom statement reads it
 * (`customStatement.ts`), so Transaction fees and Interest earned are found
 * where they are, inside other rows too, and the two screens agree. Rows from
 * the years before the ledger, which no total counts, are listed apart.
 */

import { chosenDays, daysPeriod, periodDays, periodWords, type Period } from "./activityFilter";
import { claimsOf, WHAT_GROUPS, whatGroup, whatLabel, type CustomContext } from "./customStatement";
import { addDays, getYear, lastOfMonth, MONTH_NAMES } from "./dates";
import { ON_BEHALF } from "./debtWords";
import type { IsoDate, Transaction, TransactionType } from "./types";

export type LedgerType = "all" | TransactionType | "behalf" | "flagged";

/** The periods the activity trail has, and a whole year. */
export type LedgerDays = Period | `y:${string}`;

export interface LedgerFilter {
  readonly type: LedgerType;
  readonly days: LedgerDays;
  /** A key of `claimsOf`, "old:<item>" for a row no total counts, "item:<a>|<b>" for names the chat listed, or "all". */
  readonly kind: string;
  readonly wallet: string;
}

export const NO_FILTER: LedgerFilter = { type: "all", days: "all", kind: "all", wallet: "all" };

export const narrowed = (f: LedgerFilter): boolean => f.type !== "all" || f.days !== "all" || f.kind !== "all" || f.wallet !== "all";

/*
 * On behalf is its own filter, as it is its own type on the Add form. Its
 * rows are stored as debt movements on a person whose form is `pass-through`,
 * so the Debt filter leaves them out and this one finds them.
 */
export const LEDGER_TYPES: readonly { readonly id: LedgerType; readonly label: string }[] = [
  { id: "all", label: "All types" },
  { id: "Revenue", label: "Revenue" },
  { id: "Spending", label: "Spending" },
  { id: "Transfer", label: "Transfer" },
  { id: "Debt", label: "Debt" },
  { id: "behalf", label: ON_BEHALF },
  { id: "flagged", label: "Needs review" },
];

// ── The days ───────────────────────────────────────────────────────────────

type Span = { readonly from: string; readonly to: string };

/**
 * The first and last day a choice covers, blank where it is open, null for
 * any date. This week, month and year are the whole of it, not up to today: an
 * entry dated ahead, for a bill due later this month, is still this month's.
 */
export function ledgerDays(days: LedgerDays, asOf: IsoDate): Span | null {
  if (days.startsWith("y:")) return { from: `${days.slice(2)}-01-01`, to: `${days.slice(2)}-12-31` };
  const [y = 0, m = 1, d = 1] = asOf.split("-").map(Number);
  const span = periodDays(days as Period, new Date(y, m - 1, d, 12));
  if (!span) return null;
  if (days === "month") return { from: span.from, to: lastOfMonth(y, m) };
  if (days === "year") return { from: span.from, to: `${y}-12-31` };
  if (days === "thisWeek") return { from: span.from, to: addDays(span.from as IsoDate, 6) };
  return span;
}

/** Whether a row is in those days. One over several days is in them when any of its days is. */
export const inDays = (t: Pick<Transaction, "date" | "coversTo">, span: Span | null): boolean => {
  if (!span) return true;
  const last = t.coversTo && t.coversTo > t.date ? t.coversTo : t.date;
  return (!span.from || last >= span.from) && (!span.to || t.date <= span.to);
};

export interface LedgerOption {
  readonly id: string;
  readonly label: string;
  readonly group?: string | undefined;
}

/** Two dates as the choice that says them best: a whole month or year by its name. */
export function daysOf(from: string, to: string): LedgerDays {
  const month = from.slice(0, 7);
  if (from === `${month}-01` && to === lastOfMonth(Number(from.slice(0, 4)), Number(from.slice(5, 7)))) return `m:${month}`;
  if (from === `${from.slice(0, 4)}-01-01` && to === `${from.slice(0, 4)}-12-31`) return `y:${from.slice(0, 4)}`;
  return daysPeriod(from, to);
}

/** Opens the two date boxes. */
export const CUSTOM_DATES = "custom";

const NEAR: readonly { readonly id: LedgerDays; readonly label: string }[] = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "thisWeek", label: "This week" },
  { id: "week", label: "Last 7 days" },
  { id: "month", label: "This month" },
  { id: "lastMonth", label: "Last month" },
  { id: "year", label: "This year" },
];

type Dated = Pick<Transaction, "date" | "coversTo">;

/** "2024", "December 1 to 5, 2026", "This month". */
export function daysLabel(days: LedgerDays): string {
  if (days === "all") return "Any date";
  if (days.startsWith("y:")) return days.slice(2);
  return NEAR.find((n) => n.id === days)?.label ?? periodWords(days as Period).label;
}

/**
 * The dates to pick from, only those with an entry in them (owner, 27
 * September 2026: "show only the available date, like match it with the
 * database"), and any two dates, above the long list of months.
 */
export function dateOptions(days: LedgerDays, rows: readonly Dated[], asOf: IsoDate): LedgerOption[] {
  const months = new Set<string>();
  const years = new Set<number>();
  for (const t of rows) {
    months.add(t.date.slice(0, 7));
    years.add(getYear(t.date));
  }
  const near = NEAR.filter((n) => {
    if (n.id === days) return true;
    const span = ledgerDays(n.id, asOf);
    return rows.some((t) => inDays(t, span));
  });
  const nowYear = getYear(asOf);
  const listed: LedgerOption[] = [
    ...(years.size > 1 ? [...years].sort((a, b) => b - a).filter((y) => y !== nowYear).map((y) => ({ id: `y:${y}`, label: String(y), group: "Whole years" })) : []),
    ...[...months].sort().reverse().map((m) => ({ id: `m:${m}`, label: `${MONTH_NAMES[Number(m.slice(5, 7)) - 1] ?? ""} ${m.slice(0, 4)}`, group: `Months of ${m.slice(0, 4)}` })),
  ];
  const known = days === "all" || near.some((n) => n.id === days) || listed.some((o) => o.id === days);
  return [
    { id: "all", label: daysLabel("all") },
    ...near,
    // While they are on, the two boxes beside it say which.
    { id: known ? CUSTOM_DATES : days, label: "Custom dates" },
    ...listed,
  ];
}

/**
 * What picking one of `dateOptions` sets. Custom dates start from the days
 * already showing, and with none, from this month up to today, or the newest
 * month there is when this one holds nothing.
 */
export function datesPicked(id: string, was: LedgerDays, rows: readonly Dated[], asOf: IsoDate): LedgerDays {
  if (id !== CUSTOM_DATES) return id as LedgerDays;
  const span = ledgerDays(was, asOf);
  if (span) return daysPeriod(span.from, span.to);
  const now: Span = { from: `${asOf.slice(0, 7)}-01`, to: asOf };
  if (rows.length === 0 || rows.some((t) => inDays(t, now))) return daysPeriod(now.from, now.to);
  const newest = rows.reduce((a, t) => (t.date > a ? t.date : a), "");
  return daysPeriod(`${newest.slice(0, 7)}-01`, newest);
}

// ── The category ───────────────────────────────────────────────────────────

/** Said by Type already. */
const BY_TYPE: ReadonlySet<string> = new Set(["spending", "income", "everyday"]);
const OLD = "Old records, not counted";
const OPENING = "opening";

/** Every category a row is found under. */
export function kindsOf(t: Transaction, ctx: CustomContext): readonly string[] {
  if (t.category === "Opening") return [OPENING];
  const all = [...claimsOf(t, ctx).keys()].filter((k) => !BY_TYPE.has(k));
  return all.length > 0 || !t.item.trim() ? all : [`old:${t.item}`];
}

const listNames = (names: readonly string[]): string => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]!}`);

export function kindLabel(kind: string): string {
  if (kind === "all") return "All categories";
  if (kind === OPENING) return "Starting balances";
  if (kind.startsWith("old:")) return `${kind.slice(4)}, old`;
  if (kind.startsWith("item:")) return listNames(kind.slice(5).split("|"));
  return whatLabel(kind);
}

const ASKED = "Asked for in the chat";
const kindGroup = (kind: string): string =>
  kind.startsWith("item:") ? ASKED : kind.startsWith("old:") ? OLD : kind === OPENING ? "Money moved" : whatGroup(kind) || "Money moved";

/**
 * A name asked for in the chat, as the category on the list that holds the
 * same entries. Kept as the name where none does: Food with its old records.
 */
export function asListed(f: LedgerFilter, rows: readonly Transaction[], kindsFor: (t: Transaction) => readonly string[], asOf: IsoDate): LedgerFilter {
  if (!f.kind.startsWith("item:")) return f;
  const span = ledgerDays(f.days, asOf);
  const there = rows.filter((t) => inDays(t, span));
  const named = there.filter((t) => isKind(t, f.kind, kindsFor));
  const first = named[0];
  const same = first && kindsFor(first).find((k) => named.every((t) => kindsFor(t).includes(k)) && there.filter((t) => kindsFor(t).includes(k)).length === named.length);
  return same ? { ...f, kind: same } : f;
}

/** The categories there are to pick from, each with how many entries it brings in. */
export function kindOptions(rows: readonly Transaction[], chosen: string, kindsFor: (t: Transaction) => readonly string[]): LedgerOption[] {
  const count = new Map<string, number>();
  for (const t of rows) for (const k of kindsFor(t)) count.set(k, (count.get(k) ?? 0) + 1);
  if (chosen !== "all" && !count.has(chosen)) count.set(chosen, chosen.startsWith("item:") ? rows.filter((t) => isKind(t, chosen, kindsFor)).length : 0);
  const order: readonly string[] = [ASKED, ...WHAT_GROUPS, OLD];
  const all = [...count.entries()].map(([id, n]) => ({ id, n, label: kindLabel(id), group: kindGroup(id) }));
  const twice = (label: string): boolean => all.filter((o) => o.label === label).length > 1;
  return [
    { id: "all", label: kindLabel("all") },
    ...all
      .sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group) || a.label.localeCompare(b.label, undefined, { sensitivity: "base" }))
      // One name on two lists, a bill and a category: each says which it is.
      .map((o) => ({ id: o.id, label: `${o.label}${twice(o.label) ? (o.group === ASKED ? ", all of it" : `, ${o.group.toLowerCase()}`) : ""} (${o.n.toLocaleString("en-US")})`, group: o.group })),
  ];
}

function isKind(t: Transaction, kind: string, kindsFor: (t: Transaction) => readonly string[]): boolean {
  return kind.startsWith("item:") ? kind.slice(5).split("|").includes(t.item) : kindsFor(t).includes(kind);
}

// ── All of it together ─────────────────────────────────────────────────────

export interface LedgerFacts {
  readonly asOf: IsoDate;
  readonly flagged: { has(id: string): boolean };
  /** Money handled for someone else, which is not a debt. */
  readonly onBehalf: (t: Transaction) => boolean;
  readonly kindsFor: (t: Transaction) => readonly string[];
}

/** Whether a row stays. `without` leaves one filter out, to count what the others leave it. */
export function ledgerPasser(f: LedgerFilter, facts: LedgerFacts, without?: keyof LedgerFilter): (t: Transaction) => boolean {
  const type = without === "type" ? "all" : f.type;
  const kind = without === "kind" ? "all" : f.kind;
  const wallet = without === "wallet" ? "all" : f.wallet;
  const span = without === "days" ? null : ledgerDays(f.days, facts.asOf);
  return (t) => {
    if (type === "flagged" && !facts.flagged.has(t.id)) return false;
    if (type === "behalf" && !facts.onBehalf(t)) return false;
    if (type === "Debt" && facts.onBehalf(t)) return false;
    if (type !== "all" && type !== "flagged" && type !== "behalf" && t.type !== type) return false;
    if (!inDays(t, span)) return false;
    if (wallet !== "all" && t.fromWallet !== wallet && t.toWallet !== wallet) return false;
    return kind === "all" || isKind(t, kind, facts.kindsFor);
  };
}

/** A type picked while a category is on: the category stays only where that type has any of it. */
export function withType(f: LedgerFilter, type: LedgerType, rows: readonly Transaction[], facts: LedgerFacts): LedgerFilter {
  const next = { ...f, type };
  if (f.kind === "all") return next;
  return rows.some(ledgerPasser({ ...NO_FILTER, type, kind: f.kind }, facts)) ? next : { ...next, kind: "all" };
}

/** "Spending", "Food", "Cash", "December 1 to 5, 2026": what is on, for the empty list and the assistant. */
export function filterWords(f: LedgerFilter): string[] {
  return [
    f.type === "all" ? "" : (LEDGER_TYPES.find((t) => t.id === f.type)?.label ?? ""),
    f.kind === "all" ? "" : kindLabel(f.kind),
    f.wallet === "all" ? "" : f.wallet,
    f.days === "all" ? "" : daysLabel(f.days),
  ].filter(Boolean);
}

/** The two dates as typed, whichever is first, for the boxes; null when the days were not chosen one by one. */
export function typedDays(days: LedgerDays): Span | null {
  if (!chosenDays(days as Period)) return null;
  const [from = "", to = ""] = days.slice(2).split("..");
  return { from, to };
}
