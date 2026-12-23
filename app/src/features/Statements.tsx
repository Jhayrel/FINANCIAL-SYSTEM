/**
 * Statements: spec 7.8.
 *
 * A statement type × a month range, shown as the sheet it prints as and
 * exported as a PDF laid out the way the owner's Excel printed one, or as
 * CSV for a spreadsheet.
 *
 * ── Asked for on 26 September 2026 ────────────────────────────────────────
 *
 * "Add pdf ... I want a layout", "who issued the statement like name to
 * input", "more option in the statement like credit or loan, all borrowed",
 * "at the end add nothing follows", "add somewhere the logo and the name of
 * the system". The PDF is `pdf/statementPdf.ts`, loaded only when asked for,
 * so the fonts it carries cost nothing until then. What this screen shows is
 * `buildSheet`, the same figures the PDF prints, row for row.
 *
 * ── Asked for on 22 December 2026 ─────────────────────────────────────────
 *
 * "the ui breaks in statemet. also make it cleaner". In a window beside
 * another one the pickers, the names and the exports took five rows and left
 * two of the statement's own. What the statement covers is one row of
 * dropdowns now, as on the Database and Activity; what belongs to the file
 * (who it is issued to and by, what it holds, which kind of file) is in
 * Export; and the rows have the rest of the window.
 */

import { saveFile } from "../data/download";
import { useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { Alert, Button, Card, CountChip, EmptyState, Money, SegmentedControl } from "../components/primitives";
import { FilterChip } from "../components/FilterChip";
import { Select } from "../components/Select";
import { Sheet } from "../components/Sheet";
import { Field, TextInput } from "../components/forms";
import { DataTable, type Column } from "../components/DataTable";
import { EntryPeekContext } from "../components/EntryRefs";
import { formatShort, MONTH_NAMES, today } from "../domain/dates";
import { formatMoney } from "../domain/money";
import { accountGroups, type Account } from "../domain/accounts";
import type { Debt } from "../domain/debt";
import { debtNamesApart } from "../domain/debtForms";
import { buildSheet, periodLabel, sheetMode, type SheetLine, type SheetMode } from "../domain/statementSheet";
import { buildPlanSheet, planSheetCsv, planSheetFilename } from "../domain/planSheet";
import { sheetSavedNote } from "../domain/savedNote";
import { NO_DATE, type Plan } from "../domain/planner";
import { canFilter, filterChoices } from "../domain/statementFilter";
import { customContext, customRows, EVERYTHING, picksNothing, readPick, stillThere, type CustomPick } from "../domain/customStatement";
import { pickFrom } from "../domain/customFrom";
import {
  CHOOSE_MONTHS,
  eachMonth,
  lastMonths,
  monthsIn,
  periodChoices,
  spanId,
  spanWords,
  withFirstMonth,
  withFirstYear,
  withLastYear,
  yearSpan,
  type MonthSpan,
} from "../domain/statementPeriod";
import { cashWallet } from "../domain/withdrawal";
import type { StatementPart } from "../pdf/statementPdf";
import {
  budgetToCsv,
  buildStatementBetween,
  debtInScope,
  rangeOf,
  statementFilename,
  statementToCsv,
  STATEMENT_HINT,
  STATEMENT_LABEL,
  STATEMENT_TYPES,
  type StatementType,
} from "../domain/statements";
import type { Budgets, IsoDate, ReferenceLists, Transaction } from "../domain/types";
import { screenNotes } from "../domain/statementBudget";
import { CustomPickers } from "./CustomPickers";
import { useReportScreen } from "./screenReport";
import { StatementBudget } from "./StatementBudget";
import { useMediaQuery } from "./useMediaQuery";

/*
 * Colour says which way the money went (rule D3), and nothing else does: a move
 * between your own wallets is grey, what is borrowed amber, and a plan has not
 * moved anything yet.
 */
const FLOW: Record<SheetMode, { inTone: string; outTone: string }> = {
  held: { inTone: "var(--flow-revenue-text)", outTone: "var(--flow-spending-text)" },
  income: { inTone: "var(--flow-revenue-text)", outTone: "var(--ink)" },
  cost: { inTone: "var(--ink)", outTone: "var(--flow-spending-text)" },
  bills: { inTone: "var(--ink)", outTone: "var(--flow-spending-text)" },
  transfers: { inTone: "var(--flow-transfer-text)", outTone: "var(--flow-spending-text)" },
  owed: { inTone: "var(--flow-debt-text)", outTone: "var(--ink)" },
  plans: { inTone: "var(--ink)", outTone: "var(--ink)" },
};

/** The last custom statement on this device: "Interest in savings" is asked for again next month. */
const CUSTOM_KEY = "fms.statement.custom";

function readCustom(): CustomPick {
  try {
    return readPick(JSON.parse(localStorage.getItem(CUSTOM_KEY) ?? "null")) ?? EVERYTHING;
  } catch {
    return EVERYTHING;
  }
}

/** Remembered on this device, so the name is typed once. */
const ISSUED_KEY = "fms.statement.issued";

export function readIssued(): { to: string; by: string } {
  try {
    const raw = localStorage.getItem(ISSUED_KEY);
    if (!raw) return { to: "", by: "" };
    const v = JSON.parse(raw) as { to?: unknown; by?: unknown };
    return { to: typeof v.to === "string" ? v.to : "", by: typeof v.by === "string" ? v.by : "" };
  } catch {
    return { to: "", by: "" };
  }
}


export function Statements({
  transactions,
  reference,
  accounts = [],
  debts,
  year: initialYear,
  asOf,
  plans = [],
  ownerName = "",
  budgets,
  onOpenPlan,
  onOpenBudget,
}: {
  transactions: readonly Transaction[];
  reference: ReferenceLists;
  /** Settings' accounts, so the wallet list sits under the same headings as there. */
  accounts?: readonly Account[];
  debts: readonly Debt[];
  /** The year it opens on. Any year the ledger covers can be picked. */
  year: number;
  /** Today: a statement starts at the first entry it covers and ends today at the latest (`fitPeriod`). */
  asOf?: IsoDate;
  /** The Planner's plans, for the Plans statement (`planSheet.ts`). */
  plans?: readonly Plan[];
  /** The name in Settings, Data, You: Issued to, until another is typed here. */
  ownerName?: string;
  /** The budgets, for the budget part of the account, expense and bills statements (`statementBudget.ts`). */
  budgets?: Budgets | undefined;
  /** A plan on the Planner, for a row of the Plans statement. */
  onOpenPlan?: ((planId: string) => void) | undefined;
  /** A month ("2026-08") on the Budget screen, from the budget's table. */
  onOpenBudget?: ((month: string) => void) | undefined;
}) {
  const phone = useMediaQuery("(max-width: 639px)");
  const peek = useContext(EntryPeekContext);
  const [type, setTypeState] = useState<StatementType>("account");
  /*
   * Only the months the ledger has. Every month of every year was offered,
   * so a statement could be asked for a period with nothing in it and came
   * back empty, with its CSV switched off (owner, 27 September 2026: "show
   * onlt the available date, like match it with the database"). Now each
   * year lists the months it has rows in, a later end cannot be put before
   * the start, and it opens on the months this year has so far.
   */
  const ledgerMonths = useMemo(() => {
    const out = new Map<number, Set<number>>();
    for (const t of transactions) {
      const y = Number(t.date.slice(0, 4));
      const m = Number(t.date.slice(5, 7));
      if (!Number.isInteger(y) || m < 1 || m > 12) continue;
      out.set(y, (out.get(y) ?? new Set()).add(m));
    }
    return out;
  }, [transactions]);
  // The Plans statement offers the months plans are due in, ahead ones too, and this month.
  const planMonths = useMemo(() => {
    const out = new Map<number, Set<number>>();
    const add = (d: string): void => {
      const y = Number(d.slice(0, 4));
      const m = Number(d.slice(5, 7));
      if (Number.isInteger(y) && m >= 1 && m <= 12) out.set(y, (out.get(y) ?? new Set()).add(m));
    };
    for (const p of plans) if (p.status !== "removed" && p.due !== NO_DATE) add(p.due);
    if (asOf) add(asOf);
    return out;
  }, [plans, asOf]);
  const kept = type === "plans" ? planMonths : ledgerMonths;
  const now = asOf ?? today();
  /** It opens on the months this year has so far, or the newest year with any. */
  const opening = (months: typeof ledgerMonths): MonthSpan => {
    const newest = [...months.keys()].sort((a, b) => b - a)[0] ?? initialYear;
    return yearSpan(months, months.has(initialYear) ? initialYear : newest) ?? { year: initialYear, from: 1, toYear: initialYear, to: 12 };
  };
  const [span, setSpan] = useState<MonthSpan>(() => opening(ledgerMonths));
  /** Month by month, once "Choose the months" is picked. */
  const [choosing, setChoosing] = useState(false);
  const choicesOfMonths = useMemo(() => periodChoices(kept, now), [kept, now]);
  const months = useMemo(() => eachMonth(kept, choicesOfMonths), [kept, choicesOfMonths]);
  const { year, from, toYear, to } = span;

  /** Newest first. An imported year appears here as soon as its rows do. */
  const years = [...kept.keys()].sort((a, b) => b - a);

  /*
   * Into or out of the Plans statement, the months change: plans are mostly
   * ahead, the ledger's months are behind. Plans open on the first month with
   * an open plan or this month, whichever is earlier, through the last month
   * planned; the ledger as it opens, this year's months.
   */
  const setType = (next: StatementType): void => {
    // Custom starts from what is on the screen, or, from everything, from the last one made here.
    // Only what is ticked is remembered: a wallet carried over does not replace the one made last month.
    if (next === "custom" && type !== "custom") {
      const carried = pickFrom(type, { wallet, debtId, only: shown }, periodRows, ctx);
      setCustomState(carried ?? stillThere(readCustom(), transactions, wallets.options, ctx));
    }
    setTypeState(next);
    if ((next === "plans") === (type === "plans")) return;
    setChoosing(false);
    if (next !== "plans") {
      setSpan(opening(ledgerMonths));
      return;
    }
    const all = [...planMonths.entries()].flatMap(([y, ms]) => [...ms].map((m) => y * 12 + m - 1)).sort((a, b) => a - b);
    const open = plans.filter((p) => p.status === "open" && p.due !== NO_DATE).map((p) => Number(p.due.slice(0, 4)) * 12 + Number(p.due.slice(5, 7)) - 1);
    const first = Math.min(...open, Number(now.slice(0, 4)) * 12 + Number(now.slice(5, 7)) - 1);
    const last = all.at(-1) ?? first;
    setSpan({ year: Math.floor(first / 12), from: (first % 12) + 1, toYear: Math.floor(last / 12), to: (last % 12) + 1 });
  };

  // Every wallet the settings list or the year's rows name, the everyday ones first.
  const wallets = useMemo(() => {
    const named = new Set<string>([...reference.wallets, ...reference.savings]);
    for (const t of transactions) {
      const y = Number(t.date.slice(0, 4));
      if (y < Math.min(year, toYear) || y > Math.max(year, toYear)) continue;
      if (t.fromWallet) named.add(t.fromWallet);
      if (t.toWallet) named.add(t.toWallet);
    }
    return accountGroups([...named], accounts, reference);
  }, [reference, accounts, transactions, year, toYear]);
  const [wallet, setWallet] = useState(reference.wallets[0] ?? "");
  /*
   * The debt with the newest movement first: the first on the list opened a
   * PNB loan with nothing in it, all zeros, beside a Maya Credit in use
   * (4 November 2026).
   */
  const [debtId, setDebtId] = useState(() => {
    const latest = new Map<string, string>();
    for (const t of transactions) if (t.debtId && (latest.get(t.debtId) ?? "") < t.date) latest.set(t.debtId, t.date);
    return [...debts].sort((a, b) => (latest.get(b.id) ?? "").localeCompare(latest.get(a.id) ?? ""))[0]?.id ?? "";
  });

  const [issued, setIssued] = useState(() => {
    const last = readIssued();
    return { ...last, to: last.to || ownerName };
  });
  useEffect(() => {
    try {
      localStorage.setItem(ISSUED_KEY, JSON.stringify(issued));
    } catch {
      /* Private browsing: the name is simply not remembered. */
    }
  }, [issued]);

  const [making, setMaking] = useState(false);
  /*
   * Entries or Budget, in the same space. The budget was put under the rows
   * on 9 November 2026 and, on a computer, where the statement is one screen
   * tall and its rows scroll in what is left, it took that space: the rows
   * went to nothing and the budget could not be scrolled (owner's
   * screenshot). A switch gives each the whole scrolling area in turn.
   */
  const [view, setView] = useState<"entries" | "budget">("entries");
  /*
   * What a download holds: the entries and the budget, the entries only, or
   * the budget only (owner, 10 November 2026: "allow in statement to export
   * budget only and statement only and combine").
   */
  const [part, setPart] = useState<StatementPart>("both");
  const [failed, setFailed] = useState("");
  const [exporting, setExporting] = useState(false);

  /** What a custom statement is made of, and the rows of the period it is chosen from. */
  const [custom, setCustomState] = useState<CustomPick>(EVERYTHING);
  const setCustom = (next: CustomPick): void => {
    setCustomState(next);
    try {
      if (!picksNothing(next)) localStorage.setItem(CUSTOM_KEY, JSON.stringify(next));
    } catch {
      /* Private browsing: it is simply not remembered. */
    }
  };
  const ctx = useMemo(() => customContext(reference, debts), [reference, debts]);
  const debtNames = useMemo(() => debtNamesApart(debts), [debts]);
  const periodRows = useMemo(() => {
    const asked = rangeOf({ year, month: from }, { year: toYear, month: to });
    return customRows(transactions, { ...EVERYTHING, what: ["spending"] }, asked.from, asked.to);
  }, [transactions, year, from, toYear, to]);

  const whole = useMemo(
    () =>
      type === "plans"
        ? buildPlanSheet(plans, { transactions, accounts, asOf: asOf ?? today() }, rangeOf({ year, month: from }, { year: toYear, month: to }), periodLabel(year, from, to, toYear))
        : buildSheet(transactions, { type, year, fromMonth: from, toMonth: to, toYear, wallet, debtId: debtId || undefined, custom, asOf }, reference, debts, budgets),
    [transactions, type, year, from, to, toYear, wallet, debtId, custom, reference, debts, asOf, plans, accounts, budgets],
  );
  /*
   * The Show picker: part of the statement only (owner, 12 October 2026:
   * "bills only, subscription only or a specific only", and the same on the
   * other statements). It offers what the period holds, and a pick the
   * period no longer has falls back to everything.
   */
  const [only, setOnly] = useState("");
  const choices = useMemo(
    () =>
      canFilter(type)
        ? filterChoices(
            type,
            buildStatementBetween(transactions, type, whole.from, whole.to, reference, undefined, { debts }).rows.map((r) => r.transaction),
            new Set(reference.savings),
            cashWallet(reference.wallets),
            debts,
          )
        : null,
    [transactions, type, whole.from, whole.to, reference, debts],
  );
  const shown = choices?.labelOf.has(only) ? only : "";
  const filtered = useMemo(
    () =>
      shown
        ? buildSheet(
            transactions,
            { type, year, fromMonth: from, toMonth: to, toYear, wallet, debtId: debtId || undefined, asOf, only: shown },
            reference,
            debts,
            budgets,
          )
        : null,
    [shown, transactions, type, year, from, to, toYear, wallet, debtId, reference, debts, asOf, budgets],
  );
  const sheet = filtered ?? whole;
  const hasBudgetView = Boolean(sheet.budget && sheet.budget.months.length > 0);
  const showBudget = view === "budget" && hasBudgetView;
  // A period with no budget has only the entries to give.
  const holds: StatementPart = hasBudgetView ? part : "statement";
  const named = (file: string): string => (holds === "budget" ? `budget-${file}` : file);
  /** Something to put in a file: rows, or a budget on its own. */
  const canExport = sheet.lines.length > 0 || hasBudgetView;
  const statementNow = () =>
    buildStatementBetween(transactions, type, sheet.from, sheet.to, reference, debtId || undefined, { wallet, debts, only: shown || undefined, custom });

  // Statements that cover a kind of debt say so when there is none of that kind.
  const noDebtsOfKind =
    (type === "borrowed" || type === "credit" || type === "lent" || type === "onbehalf") &&
    !debts.some((d) => debtInScope(d, type));

  const downloadCsv = (): void => {
    if (type === "plans") {
      saveFile(planSheetFilename(sheet, "csv"), planSheetCsv(sheet), "text/csv;charset=utf-8", sheetSavedNote(sheet, "csv", { plans: true }));
      setExporting(false);
      return;
    }
    const statement = statementNow();
    const csv = holds === "budget" && sheet.budget ? budgetToCsv(sheet.budget) : statementToCsv(statement, holds === "both" ? sheet.budget : null);
    saveFile(named(statementFilename(statement, "csv", sheet.subject)), csv, "text/csv;charset=utf-8", sheetSavedNote(sheet, "csv", { part: holds }));
    setExporting(false);
  };

  const downloadPdf = async (): Promise<void> => {
    setMaking(true);
    setFailed("");
    try {
      const { statementPdf } = await import("../pdf/statementPdf");
      const bytes = await statementPdf({ sheet, issuedTo: issued.to, issuedBy: issued.by, issuedAt: new Date(), part: holds });
      saveFile(
        type === "plans" ? planSheetFilename(sheet, "pdf") : named(statementFilename(statementNow(), "pdf", sheet.subject)),
        bytes as BlobPart,
        "application/pdf",
        type === "plans" ? sheetSavedNote(sheet, "pdf", { plans: true }) : sheetSavedNote(sheet, "pdf", { part: holds }),
      );
      setExporting(false);
    } catch (e) {
      setFailed(
        `The PDF could not be made (${(e as Error).message || "no reason given"}). The spreadsheet has the same rows; try the PDF again after reloading the page.`,
      );
    } finally {
      setMaking(false);
    }
  };

  const mode = sheetMode(type, custom);
  const { inTone, outTone } = FLOW[mode];
  const signedCell = (value: number, tone: string) =>
    value === 0 ? <span className="t-num-s" style={{ color: "var(--ink-3)" }}>-</span> : <Money value={value} size="s" tone={tone} />;

  const pathOf = (l: SheetLine): string => (l.fromWallet && l.toWallet ? `${l.fromWallet} → ${l.toWallet}` : l.toWallet ? `→ ${l.toWallet}` : l.fromWallet);
  /** The entry itself, or the plan, as pressing it does everywhere else. */
  const openLine = (l: SheetLine): void => {
    if (type === "plans") onOpenPlan?.(l.id);
    else peek?.open(l.id);
  };

  const columns: Column<SheetLine>[] = [
    {
      key: "date",
      header: "Date",
      width: "104px",
      render: (l) =>
        l.coversTo ? (
          <span className="fms-dbrange">
            <span className="t-num-s">{(l.date ? formatShort(l.date) : "No date")}</span>
            <span className="t-micro" style={{ color: "var(--ink-3)" }}>to {formatShort(l.coversTo)}</span>
          </span>
        ) : (
          <span className="t-num-s">{(l.date ? formatShort(l.date) : "No date")}</span>
        ),
    },
    {
      key: "desc",
      header: "Description",
      render: (l) => (
        <span className="fms-stmtdesc">
          <button type="button" className="t-body fms-stmtopen" onClick={(e) => { e.stopPropagation(); openLine(l); }}>
            {l.description}
          </button>
          {/* What the Type and Wallet columns say, when the table has no room for them. */}
          <span className="t-micro fms-dt-only-narrow fms-stmtunder">
            <span className="fms-dt-only-md">{l.kind}</span>
            {pathOf(l) && <span>{pathOf(l)}</span>}
          </span>
          {/* What a transfer moved and what it cost, which its columns cannot say. */}
          {l.detail && (
            <span className="t-micro fms-wraptext" style={{ color: "var(--ink-3)" }} title={l.detail}>
              {l.detail}
            </span>
          )}
        </span>
      ),
    },
    {
      key: "type",
      header: "Type",
      width: "156px",
      hideBelow: "md",
      render: (l) => <span className="t-caption fms-truncate" style={{ color: "var(--ink-2)" }}>{l.kind}</span>,
    },
    {
      key: "wallet",
      header: "Wallet",
      width: "180px",
      hideBelow: "lg",
      render: (l) => <span className="t-caption fms-wraptext" style={{ color: "var(--ink-2)" }}>{pathOf(l)}</span>,
    },
    ...(sheet.headings.moneyIn
      ? [{
          key: "in",
          header: sheet.headings.moneyIn,
          align: "right" as const,
          width: "128px",
          render: (l: SheetLine) => signedCell(l.moneyIn, inTone),
        }]
      : []),
    ...(sheet.headings.moneyOut
      ? [{
          key: "out",
          header: sheet.headings.moneyOut,
          align: "right" as const,
          width: "128px",
          render: (l: SheetLine) => signedCell(l.moneyOut, outTone),
        }]
      : []),
    {
      key: "balance",
      header: sheet.headings.balance,
      align: "right",
      width: "136px",
      render: (l) => <Money value={l.balance ?? 0} size="s" />,
    },
  ];

  const typeLabel = STATEMENT_LABEL[type];
  // The two tracks, as the PDF totals them: a limit and an allocation are parts of one.
  const tracks = (sheet.budget?.totals ?? []).filter((p) => p.kind === "spending" || p.kind === "bills");
  const budgeted = tracks.reduce((a, p) => a + p.budget, 0);
  const spent = tracks.reduce((a, p) => a + p.spent, 0);
  const budgetFigures: { label: string; value: number; tone?: string }[] = [
    { label: "Budgeted", value: budgeted },
    { label: "Spent", value: spent },
    ...(budgeted > 0 ? [{ label: spent > budgeted ? "Over" : "Left", value: Math.abs(budgeted - spent), ...(spent > budgeted ? { tone: "var(--over)" } : {}) }] : []),
  ];
  const figures: { label: string; value: number; tone?: string }[] = [
    ...(sheet.broughtForward !== null ? [{ label: "Brought forward", value: sheet.broughtForward }] : []),
    ...(sheet.headings.moneyIn ? [{ label: sheet.headings.moneyIn, value: sheet.totalIn, tone: inTone }] : []),
    ...(sheet.headings.moneyOut ? [{ label: sheet.headings.moneyOut, value: sheet.totalOut, tone: outTone }] : []),
    // "Total so far" ends on the total beside it: only what is held, owed, left to pay or left after both sides says more.
    ...(sheet.broughtForward !== null || mode === "plans" ? [{ label: sheet.headings.balance, value: sheet.closing }] : sheet.net ? [{ label: "Net", value: sheet.closing }] : []),
  ];
  const rowsWords = `${sheet.lines.length.toLocaleString("en-US")} ${sheet.lines.length === 1 ? "row" : "rows"}`;

  /** The budget as it stands on the screen, a line a month, so "which month was the worst here?" is about these figures. */
  const budgetSaid = showBudget && sheet.budget && sheet.budget.months.length > 1
    ? sheet.budget.months.slice(-24).map((m) => {
        const said = m.parts
          .filter((p) => p.kind === "spending" || p.kind === "bills")
          .map((p) => `${p.label.toLowerCase()} ${formatMoney(p.spent)}${p.budget > 0 ? ` of ${formatMoney(p.budget)}` : ", no budget set"}`);
        return `${m.label}${m.partial ? ", to date" : ""}: ${said.join("; ")}.`;
      })
    : [];
  useReportScreen(
    () => ({
      screen: "Statements",
      range: { from: sheet.from, to: sheet.to },
      lines: [
        `${typeLabel}${sheet.subject ? ` for ${sheet.subject}` : ""}, ${sheet.period}: ${rowsWords}. ${type === "custom" && sheet.subject ? "Only what was chosen under What goes in, Which accounts and Which debts" : STATEMENT_HINT[type]}.`,
        figures.map((f) => `${f.label} ${formatMoney(f.value)}`).join(", ") + ".",
        ...sheet.notes,
        ...(sheet.budget?.totals ?? []).map((p) => `${p.label}: ${formatMoney(p.spent)} spent${p.budget > 0 ? ` of a ${formatMoney(p.budget)} budget` : ", no budget set"}.`),
        ...(budgetSaid.length > 0 ? ["The budget is on the screen, month by month:", ...budgetSaid] : []),
      ],
    }),
    [sheet, type, showBudget],
  );

  const exportButton = (wide: boolean): ReactNode => (
    <Button size="sm" fullWidth={wide} onClick={() => setExporting(true)} title="A PDF or a spreadsheet of this statement">
      Export
    </Button>
  );

  return (
    <div className="fms-db">
      <Card
        page
        title="Statements"
        subtitle="Any period, in the same layout as your Excel statements"
        padded={false}
        action={
          canExport ? (
            <span className="fms-actactions">
              <CountChip>{showBudget && sheet.budget ? `${sheet.budget.months.length} ${sheet.budget.months.length === 1 ? "month" : "months"}` : rowsWords}</CountChip>
              {exportButton(false)}
            </span>
          ) : undefined
        }
      >
        <div className="fms-stmttools">
          <div className="fms-dbfilterrow" role="group" aria-label="What the statement covers">
            <FilterChip
              label="Statement"
              value={type}
              on={type !== "account"}
              options={STATEMENT_TYPES.map((t) => ({ id: t, label: STATEMENT_LABEL[t] }))}
              onChange={(id) => {
                setType(id as StatementType);
                setOnly("");
              }}
            />
            {type === "wallet" && wallets.options.length > 0 && (
              <FilterChip label="Which wallet" value={wallet} on options={wallets.options.map((w) => ({ id: w, label: w, group: wallets.groups?.[w] }))} onChange={setWallet} />
            )}
            {type === "custom" && (
              <CustomPickers
                pick={custom}
                onPick={setCustom}
                rows={periodRows}
                reference={reference}
                accounts={accounts}
                debts={debts}
                said={
                  <>
                    <span>{rowsWords}</span>
                    {figures
                      .filter((f) => f.label !== "Brought forward")
                      .slice(-1)
                      .map((f) => (
                        <span key={f.label} className="fms-picksaid-figure">
                          {f.label} <Money value={f.value} size="s" tone={f.tone} />
                        </span>
                      ))}
                  </>
                }
              />
            )}
            {type === "debt" && debts.length > 0 && (
              <FilterChip label="Which debt" value={debtId} on options={debts.map((d) => ({ id: d.id, label: debtNames.get(d.id) ?? d.name }))} onChange={setDebtId} />
            )}
            <FilterChip
              label="Months"
              value={spanId(span)}
              on={spanId(span) !== spanId(opening(kept))}
              options={[
                ...(choicesOfMonths.some((c) => c.id === spanId(span)) || months.some((c) => c.id === spanId(span)) ? [] : [{ id: spanId(span), label: spanWords(span, choicesOfMonths) }]),
                ...choicesOfMonths.map((c) => ({ id: c.id, label: c.label })),
                ...(years.length > 0 ? [{ id: CHOOSE_MONTHS, label: "Choose the months" }] : []),
                ...months.map((c) => ({ id: c.id, label: c.label, group: c.group })),
              ]}
              onChange={(id) => {
                const found = choicesOfMonths.find((c) => c.id === id) ?? months.find((c) => c.id === id);
                setChoosing(id === CHOOSE_MONTHS);
                if (found) setSpan(found.span);
              }}
            />
            {choices && choices.options.length > 2 && (
              <FilterChip
                label="Show"
                value={shown}
                on={shown !== ""}
                options={choices.options.map((o) => ({ id: choices.keyOf.get(o) ?? "", label: o, group: choices.groups[o] }))}
                onChange={setOnly}
              />
            )}
          </div>
          {canExport && (
            <div className="fms-stmtview">
              {hasBudgetView && (
                <SegmentedControl
                  label="Show the entries or the budget"
                  options={[
                    { id: "entries", label: "Entries" },
                    { id: "budget", label: "Budget" },
                  ]}
                  value={view}
                  onChange={setView}
                />
              )}
              {/* A phone has no card heading to hold it. */}
              <span className="fms-actpdf-phone">{exportButton(true)}</span>
            </div>
          )}
          {choosing && (
            <div className="fms-stmtmonths">
              <div role="group" aria-label="From">
                <span className="t-label">From</span>
                <Select
                  value={MONTH_NAMES[from - 1] ?? ""}
                  onChange={(m) => setSpan(withFirstMonth(span, MONTH_NAMES.indexOf(m as (typeof MONTH_NAMES)[number]) + 1, kept))}
                  options={monthsIn(kept, year).map((m) => MONTH_NAMES[m - 1]!)}
                  ariaLabel="From month"
                />
                <Select value={String(year)} onChange={(v) => setSpan(withFirstYear(span, Number(v), kept))} options={years.map(String)} ariaLabel="From year" />
              </div>
              <div role="group" aria-label="To">
                <span className="t-label">To</span>
                <Select
                  value={MONTH_NAMES[to - 1] ?? ""}
                  onChange={(m) => setSpan({ ...span, to: MONTH_NAMES.indexOf(m as (typeof MONTH_NAMES)[number]) + 1 })}
                  options={lastMonths(span, kept).map((m) => MONTH_NAMES[m - 1]!)}
                  ariaLabel="To month"
                />
                <Select value={String(toYear)} onChange={(v) => setSpan(withLastYear(span, Number(v), kept))} options={years.filter((y) => y >= year).map(String)} ariaLabel="To year" />
              </div>
            </div>
          )}
        </div>

        <div className="fms-stmtsummary">
          <div className="fms-stmtabout">
            <span className="t-label">
              {sheet.period}
              {sheet.subject ? ` · ${sheet.subject}` : ""}
            </span>
            {/* Once something is chosen, its name says what is on it. */}
            {!(type === "custom" && sheet.subject) && (
              <span className="t-caption fms-stmthint">{showBudget ? "What was budgeted, and what was spent against it" : STATEMENT_HINT[type]}</span>
            )}
            {/* What the PDF says under its totals: what was withdrawn, and any fee folded into a figure. */}
            {(showBudget && sheet.budget ? screenNotes(sheet.budget) : sheet.notes).map((n) => (
              <span key={n} className="t-caption">
                {n}
              </span>
            ))}
          </div>
          <dl className="fms-stmtfigs">
            {(showBudget ? budgetFigures : figures).map((f) => (
              <div key={f.label}>
                <dt className="t-caption">{f.label}</dt>
                <dd>
                  <Money value={f.value} size="s" tone={f.tone} />
                </dd>
              </div>
            ))}
          </dl>
        </div>

        {showBudget && sheet.budget ? (
          <StatementBudget budget={sheet.budget} onOpenBudget={onOpenBudget} />
        ) : sheet.lines.length === 0 ? (
          <EmptyState
            message={
              noDebtsOfKind
                ? `No debt of this kind is set up. Add one on the Debt screen and its rows will show here.`
                : type === "custom" && sheet.subject
                  ? `${sheet.subject}: nothing for ${sheet.period}. ${custom.accounts.length > 0 ? "Look in every account, or choose other months." : "Choose other months, or something else that goes in."}`
                  : `Nothing in the ${typeLabel.toLowerCase()} for ${sheet.period}. Pick a wider range of months or another year.`
            }
            action={type === "custom" && custom.accounts.length > 0 ? <Button onClick={() => setCustom({ ...custom, accounts: [] })}>Every account</Button> : undefined}
          />
        ) : (
          <>
            <div className="fms-tablewrap">
              <DataTable columns={columns} rows={sheet.lines} getKey={(l) => l.id} onRowClick={openLine} />
            </div>
            <ul className="fms-dblist">
              {sheet.lines.map((l) => (
                <li key={l.id} className="fms-dbrow">
                  <button type="button" className="fms-dbrow-main fms-stmtrow" onClick={() => openLine(l)}>
                    <div className="fms-dbrow-text">
                      <span className="t-body-strong fms-wraptext">{l.description}</span>
                      <div className="t-micro" style={{ color: "var(--ink-3)" }}>
                        {(l.date ? formatShort(l.date) : "No date")}{l.coversTo ? ` to ${formatShort(l.coversTo)}` : ""} · {l.kind}
                        {l.fromWallet || l.toWallet ? ` · ${[l.fromWallet, l.toWallet].filter(Boolean).join(" → ")}` : ""}
                      </div>
                      {l.detail && (
                        <div className="t-micro" style={{ color: "var(--ink-3)" }}>
                          {l.detail}
                        </div>
                      )}
                    </div>
                    <div className="fms-dbrow-figure fms-stmtfigure">
                      {mode === "plans" ? (
                        // A plan: what was planned, and what is left of it; no sign, nothing moved.
                        <>
                          <Money value={l.moneyIn} size="s" />
                          {l.moneyOut > 0 && (
                            <span className="t-micro" style={{ color: "var(--ink-3)" }}>
                              {formatMoney(l.moneyOut)} paid
                            </span>
                          )}
                        </>
                      ) : (
                        <>
                          {/* A move between wallets has no sign: it is neither gained nor lost. */}
                          {l.moneyIn > 0 && <Money value={l.moneyIn} size="s" signed={mode !== "transfers"} tone={inTone} />}
                          {l.moneyOut > 0 && <Money value={-l.moneyOut} size="s" tone={outTone} />}
                        </>
                      )}
                      {/* What is held or owed after the row. A running total is in the band above. */}
                      {l.balance !== null && sheet.broughtForward !== null && (
                        <span className="t-micro" style={{ color: "var(--ink-3)" }}>
                          <Money value={l.balance} size="s" tone="var(--ink-3)" />
                        </span>
                      )}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      {exporting && (
        <Sheet
          title="Export the statement"
          subtitle={`${typeLabel}${sheet.subject ? `, ${sheet.subject}` : ""}`}
          onClose={() => {
            setExporting(false);
            setFailed("");
          }}
          dialog={!phone}
          note={
            <div className="fms-trailsum" role="status">
              <p className="t-body fms-trailsum-n">{holds === "budget" ? "The budget and what was spent against it" : `${rowsWords}${holds === "both" ? ", and the budget" : ""}`}</p>
              <p className="t-caption">{sheet.period}, as on the screen.</p>
            </div>
          }
          actions={
            <>
              <Button onClick={downloadCsv} disabled={making || (holds !== "budget" && sheet.lines.length === 0)}>
                Spreadsheet
              </Button>
              <Button variant="primary" onClick={() => void downloadPdf()} loading={making}>
                Save as PDF
              </Button>
            </>
          }
        >
          <div className="fms-sheetform">
            <Field label="Issued to" optional>
              <TextInput value={issued.to} onChange={(v) => setIssued((p) => ({ ...p, to: v }))} placeholder="Your name" maxLength={80} />
            </Field>
            <Field label="Issued by" optional>
              <TextInput value={issued.by} onChange={(v) => setIssued((p) => ({ ...p, by: v }))} placeholder="Who is issuing it" maxLength={80} />
            </Field>
            {hasBudgetView && (
              <Field label="What goes in the file" whole>
                <SegmentedControl
                  label="What goes in the file"
                  options={[
                    { id: "both", label: "Both" },
                    { id: "statement", label: "Entries only" },
                    { id: "budget", label: "Budget only" },
                  ]}
                  value={part}
                  onChange={setPart}
                />
              </Field>
            )}
            {failed && (
              <div className="is-whole">
                <Alert status="over" title="No file was made">
                  {failed}
                </Alert>
              </div>
            )}
          </div>
        </Sheet>
      )}
    </div>
  );
}
