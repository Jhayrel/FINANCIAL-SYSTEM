/**
 * The budget in a statement (owner, 9 November 2026: "add budgets too in the
 * statement all parts in the statement"): for each month the statement
 * covers, the two budget tracks against what was spent, the limits set on
 * kinds of spending, and the allocations. The figures are the Budget
 * screen's own (`assessMonth`, `categoryLimits`, `monthAllocations`), so the
 * statement, its PDF and its spreadsheet never disagree with Budget.
 *
 * Only where a budget belongs: the account statement and the expense sheet
 * (both tracks, limits, allocations: the two tracks add up to the expense
 * sheet's total) and bills and subscriptions (that track). A budget measures; it moves no money, so nothing here changes
 * a row, a total or a balance of the statement above it.
 *
 * Pure. Money is integer centavos.
 */
import { assessMonth, budgetForMonth, budgetForYear } from "./budget";
import { categoryLimits } from "./budgetView";
import { spreadCovered } from "./covers";
import { formatMedium, MONTH_NAMES } from "./dates";
import { type Centavos } from "./money";
import { monthAllocations, type AllocationLine } from "./monthAllocation";
import type { StatementType } from "./statements";
import { costOf, monthTotals } from "./totals";
import type { Budgets, IsoDate, Transaction } from "./types";

export interface BudgetFigure {
  /** What was set; 0 when nothing was. */
  readonly budget: Centavos;
  readonly spent: Centavos;
  /** Budget less spent; negative when over. Null when nothing was set. */
  readonly left: Centavos | null;
}

export interface BudgetPart extends BudgetFigure {
  /** "Spending", "Bills and subscriptions", "Limit: Food", "Allocation: Gas". */
  readonly label: string;
  readonly kind: "spending" | "bills" | "limit" | "allocation";
}

export interface BudgetMonth {
  /** "2026-11". */
  readonly month: string;
  /** "November 2026". */
  readonly label: string;
  /** The statement stops before the month ends: spent so far. */
  readonly partial: boolean;
  readonly parts: readonly BudgetPart[];
}

export interface SheetBudget {
  readonly months: readonly BudgetMonth[];
  /** The two tracks over the whole period, as far as the statement covers them. */
  readonly totals: readonly BudgetPart[];
  /** Said under the table. */
  readonly notes: readonly string[];
}

/** The statements a budget belongs in, and which of its parts. */
const PARTS: Partial<Record<StatementType, readonly BudgetPart["kind"][]>> = {
  account: ["spending", "bills", "limit", "allocation"],
  // Its total counts bills and subscriptions too, so both tracks: they add up to it.
  expense: ["spending", "bills", "limit", "allocation"],
  bills: ["bills"],
};

export const hasBudget = (type: StatementType): boolean => PARTS[type] !== undefined;

const figure = (budget: Centavos, spent: Centavos): BudgetFigure => ({ budget, spent, left: budget > 0 ? budget - spent : null });

/** Each month from `from` to `to`, inclusive. */
function monthsBetween(from: IsoDate, to: IsoDate): string[] {
  const out: string[] = [];
  let y = Number(from.slice(0, 4));
  let m = Number(from.slice(5, 7));
  const end = to.slice(0, 7);
  for (let i = 0; i < 600; i += 1) {
    const ym = `${y}-${String(m).padStart(2, "0")}`;
    if (ym > end) break;
    out.push(ym);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

/**
 * The budget section for a statement over `from` to `to`, or null when the
 * statement is of a kind a budget does not belong in. Months are whole: a
 * budget is for a month, and a statement that stops part way says so and
 * counts what was spent up to its last day.
 */
export function statementBudget(
  type: StatementType,
  transactions: readonly Transaction[],
  budgets: Budgets,
  from: IsoDate,
  to: IsoDate,
  allocations: readonly AllocationLine[] = [],
  asOf: IsoDate = to,
): SheetBudget | null {
  const kinds = PARTS[type];
  if (!kinds) return null;
  // As the Budget screen reads them: an entry over several days is a row a day, and nothing after the statement's last day.
  const rows = spreadCovered(transactions).filter((t) => t.date <= to);
  const months: BudgetMonth[] = [];
  let spendingBudget = 0;
  let spendingSpent = 0;
  let billsBudget = 0;
  let billsSpent = 0;
  for (const ym of monthsBetween(from, to)) {
    const y = Number(ym.slice(0, 4));
    const m = Number(ym.slice(5, 7));
    const assessed = assessMonth(monthTotals(rows, y, m), budgetForMonth(budgets, y, m));
    const parts: BudgetPart[] = [];
    if (kinds.includes("spending")) {
      parts.push({ label: "Spending", kind: "spending", ...figure(assessed.spending.budget, assessed.spending.spent) });
      spendingBudget += assessed.spending.budget;
      spendingSpent += assessed.spending.spent;
    }
    if (kinds.includes("bills")) {
      parts.push({ label: "Bills and subscriptions", kind: "bills", ...figure(assessed.billsSubs.budget, assessed.billsSubs.spent) });
      billsBudget += assessed.billsSubs.budget;
      billsSpent += assessed.billsSubs.spent;
    }
    if (kinds.includes("limit")) {
      const limits = categoryLimits(budgetForYear(budgets, y), m);
      for (const [kind, limit] of [...limits].sort((a, b) => a[0].localeCompare(b[0]))) {
        const spent = rows.filter((t) => t.date.slice(0, 7) === ym && t.type === "Spending" && t.item.trim().toLowerCase() === kind.trim().toLowerCase()).reduce((s, t) => s + costOf(t), 0);
        parts.push({ label: `Limit: ${kind}`, kind: "limit", ...figure(limit, spent) });
      }
    }
    if (kinds.includes("allocation")) {
      for (const s of monthAllocations(allocations, rows, ym, asOf).lines) {
        if (s.twinOf) continue;
        parts.push({ label: `Allocation: ${s.name}${s.done ? " (done)" : ""}`, kind: "allocation", ...figure(s.line.amount, s.spent) });
      }
    }
    const last = `${ym}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;
    months.push({ month: ym, label: `${MONTH_NAMES[m - 1]} ${y}`, partial: to < last, parts });
  }
  const totals: BudgetPart[] = [
    ...(kinds.includes("spending") ? [{ label: "Spending", kind: "spending" as const, ...figure(spendingBudget, spendingSpent) }] : []),
    ...(kinds.includes("bills") ? [{ label: "Bills and subscriptions", kind: "bills" as const, ...figure(billsBudget, billsSpent) }] : []),
  ];
  const notes = [
    "A budget measures; it moves no money, so it changes no row, total or balance above.",
    ...(kinds.includes("spending") ? ["Spending counts transfer fees and debt interest, as the Budget screen does; a limit is a ceiling inside the spending budget, and an allocation is money set aside for one kind of spending."] : []),
    ...(months.some((x) => x.partial) ? [`${months.filter((x) => x.partial).map((x) => x.label).join(" and ")} ${months.filter((x) => x.partial).length === 1 ? "is" : "are"} counted up to ${formatMedium(to)}, the statement's last day.`] : []),
    ...(months.every((x) => x.parts.every((p) => p.budget === 0)) ? ["No budget was set for these months. Set one on Budget."] : []),
  ];
  return { months, totals, notes };
}

/** One line of the table on the screen: a month, or a part of one. */
export interface BudgetLine {
  readonly key: string;
  /** "January 2026", "Spending", "Food". */
  readonly label: string;
  /** Said small beside it: "to date", "limit", "allocation, done". */
  readonly note: string;
  /** The month it belongs to, for opening it on Budget; "" for the whole period. */
  readonly month: string;
  /** One for each group of the table, null where the line has nothing in that group. */
  readonly figures: readonly (BudgetFigure | null)[];
  /** The month's limits and allocations, which sit inside its spending budget. */
  readonly inside: readonly BudgetLine[];
}

export interface BudgetTable {
  /** What the first column names. */
  readonly first: "Month" | "Part";
  /** The tracks, side by side, or one group with no name when the lines are the tracks. */
  readonly groups: readonly string[];
  readonly lines: readonly BudgetLine[];
  /** The whole period, under the months. Null for one month, whose totals are over the table. */
  readonly total: BudgetLine | null;
}

/** A limit or an allocation by its own name: which of the two it is goes in the note. */
function insideLine(month: string, p: BudgetPart, i: number, groups: number): BudgetLine {
  const done = / \(done\)$/.test(p.label);
  return {
    key: `${month}:${p.kind}:${i}`,
    label: p.label.replace(/^(?:Limit|Allocation): /, "").replace(/ \(done\)$/, ""),
    note: `${p.kind}${done ? ", done" : ""}`,
    month,
    figures: Array.from({ length: groups }, (_, g) => (g === 0 ? { budget: p.budget, spent: p.spent, left: p.left } : null)),
    inside: [],
  };
}

/**
 * The same figures as one table (owner, 22 December 2026, of a year as
 * thirteen blocks that each said "Spending" and "Bills and subscriptions"
 * again: "this just bad ui in budget"). A line a month, the tracks side by
 * side, so a column reads down the year; the whole period under them. One
 * month alone is a line a track instead, with its limits and allocations.
 */
export function budgetTable(b: SheetBudget): BudgetTable {
  const track = (p: BudgetPart): boolean => p.kind === "spending" || p.kind === "bills";
  const only = b.months.length === 1 ? b.months[0] : undefined;
  if (only) {
    const inside = only.parts.filter((p) => !track(p)).map((p, i) => insideLine(only.month, p, i, 1));
    return {
      first: "Part",
      groups: [""],
      lines: only.parts.filter(track).map((p) => ({
        key: `${only.month}:${p.kind}`,
        label: p.label,
        note: "",
        month: only.month,
        figures: [{ budget: p.budget, spent: p.spent, left: p.left }],
        inside: p.kind === "spending" ? inside : [],
      })),
      total: null,
    };
  }
  const kinds = b.totals.filter(track).map((p) => p.kind);
  const figuresOf = (parts: readonly BudgetPart[]): (BudgetFigure | null)[] =>
    kinds.map((k) => {
      const p = parts.find((x) => x.kind === k);
      return p ? { budget: p.budget, spent: p.spent, left: p.left } : null;
    });
  return {
    first: "Month",
    groups: b.totals.filter(track).map((p) => p.label),
    lines: b.months.map((m) => ({
      key: m.month,
      label: m.label,
      note: m.partial ? "to date" : "",
      month: m.month,
      figures: figuresOf(m.parts),
      inside: m.parts.filter((p) => !track(p)).map((p, i) => insideLine(m.month, p, i, kinds.length)),
    })),
    total: { key: "all", label: "Whole period", note: "", month: "", figures: figuresOf(b.totals), inside: [] },
  };
}

/** "2 limits, 6 allocations", or "" with neither. */
export function insideWords(line: BudgetLine): string {
  const count = (kind: "limit" | "allocation"): string => {
    const n = line.inside.filter((x) => x.note.startsWith(kind)).length;
    return n === 0 ? "" : `${n} ${kind}${n === 1 ? "" : "s"}`;
  };
  return [count("limit"), count("allocation")].filter(Boolean).join(", ");
}

/**
 * How much of a budget was used, on the screen and in the PDF; null with none
 * set. 100% is only ever all of it: PHP 30 left of 15,000 is 99%, and a peso
 * over is 101%, never "100%" beside a figure that says otherwise.
 */
export function usedPercent(f: Pick<BudgetFigure, "budget" | "spent">): number | null {
  if (f.budget <= 0) return null;
  const used = Math.round((f.spent * 100) / f.budget);
  if (f.spent < f.budget) return Math.min(99, used);
  return f.spent > f.budget ? Math.max(101, used) : used;
}

/** The notes a reader of the screen needs: what is counted part way, and that nothing was set. The files carry them all. */
export const screenNotes = (b: SheetBudget): readonly string[] => b.notes.filter((n) => / counted up to |^No budget was set/.test(n));

/** The budget as spreadsheet rows, under the entries: Month, Part, Budget, Spent, Left. */
export function budgetCsvRows(budget: SheetBudget, money: (c: Centavos) => string): string[][] {
  const out: string[][] = [[], ["Budget"], ["Month", "Part", "Budget", "Spent", "Left"]];
  for (const m of budget.months) {
    for (const p of m.parts) out.push([`${m.label}${m.partial ? " (to date)" : ""}`, p.label, p.budget > 0 ? money(p.budget) : "", money(p.spent), p.left === null ? "" : money(p.left)]);
  }
  for (const p of budget.totals) out.push(["Whole period", p.label, p.budget > 0 ? money(p.budget) : "", money(p.spent), p.left === null ? "" : money(p.left)]);
  return out;
}
