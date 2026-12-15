/**
 * Database: the full ledger, style guide §3.4, spec 7.4.
 *
 * Desktop is a real table. Phone stacks into rows, a table never scrolls
 * sideways on a phone.
 */

import { coverWords, shortDays } from "../domain/covers";
import { useMemo, useRef, useState } from "react";

import {
  Alert,
  Button,
  Card,
  CountChip,
  FlowBadge,
  Money,
  StatusPill,
  EmptyState,
  type Flow as FlowTone,
} from "../components/primitives";
import { SearchInput } from "../components/forms";
import { Icon } from "../components/Icon";
import { useConfirm } from "../components/Confirm";
import { Sheet } from "../components/Sheet";
import { FilterChip } from "../components/FilterChip";
import { useMediaQuery } from "./useMediaQuery";
import { formatAmount } from "../domain/money";
import { parentOf, partOf } from "../domain/debt";
import { DataTable, type Column } from "../components/DataTable";
import { formatShort, getYear } from "../domain/dates";
import { inPeriod, matchesSearch, parseSearch, PERIODS, type Period } from "../domain/search";
import { yearsCovered } from "../domain/year";
import { checkIntegrity, type Issue } from "../domain/integrity";
import { explainFlag, firstSentence, flagSummary, keptAsIs } from "../domain/reviewExplain";
import type { ReferenceLists, Transaction, TransactionType } from "../domain/types";
import { accountGroups, type Account } from "../domain/accounts";
import type { Debt } from "../domain/debt";
import { ON_BEHALF, effectInline } from "../domain/debtWords";

type FilterId = "all" | TransactionType | "behalf" | "flagged";

/*
 * On behalf is its own filter, as it is its own type on the Add form. Its
 * rows are stored as debt movements on a person whose form is `pass-through`,
 * so the Debt filter leaves them out and this one finds them.
 */
const FILTERS: { id: FilterId; label: string }[] = [
  { id: "all", label: "All" },
  { id: "Revenue", label: "Revenue" },
  { id: "Spending", label: "Spending" },
  { id: "Transfer", label: "Transfer" },
  { id: "Debt", label: "Debt" },
  { id: "behalf", label: ON_BEHALF },
  { id: "flagged", label: "Needs review" },
];

const TONE: Record<TransactionType, FlowTone> = {
  Revenue: "revenue",
  Spending: "spending",
  Transfer: "transfer",
  Debt: "debt",
};

/**
 * How many rows arrive before you ask for more.
 *
 * Fifty filled several screens of a page that then scrolled as a whole. Now
 * that only the rows move and the footer stays visible, a smaller first page
 * loads faster and puts the count and the button where they can be seen
 * without scrolling to find them.
 */
const PAGE = 25;

export function Database({
  transactions,
  initialFilter = "all",
  initialQuery = "",
  onDelete,
  onDeleteMany,
  onEdit,
  onKeep,
  notice,
  asOf,
  debts = [],
  reference,
  accounts = [],
}: {
  transactions: readonly Transaction[];
  /** The debts and people, to tell an On behalf row from a Debt row. */
  debts?: readonly Debt[];
  /** The wallet and savings lists, and Settings' accounts, for the Wallet filter's headings. */
  reference?: Pick<ReferenceLists, "wallets" | "savings"> | undefined;
  accounts?: readonly Account[];
  initialFilter?: FilterId;
  /** Words to search for on arrival, from a link on another screen. */
  initialQuery?: string | undefined;
  onDelete?: (id: string) => void;
  /** Several at once, as one move with one record of it. */
  onDeleteMany?: ((ids: readonly string[]) => void) | undefined;
  /** Loads the row back into the Add form, the way the Excel arrows did. */
  onEdit?: (row: Transaction) => void;
  /** Saves flagged rows as they are with a note, which moves no money (`reviewExplain.ts`). */
  onKeep?: ((rows: Transaction[]) => void) | undefined;
  /**
   * The notice that opened this search, said in one line above the rows so
   * they read as what it is about, with Both are real when it asks whether
   * entries are repeats (owner, 15 December 2026).
   */
  notice?: { readonly title: string; readonly detail: string; readonly keepIds?: readonly string[] | undefined } | undefined;
  /** Today, for the Today, Yesterday, Last 7 days and This month shortcuts. */
  asOf: string;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [noticeOn, setNoticeOn] = useState(Boolean(notice));
  const toKeep = useMemo(() => (notice?.keepIds ?? []).map((id) => transactions.find((t) => t.id === id)).filter((t): t is Transaction => t !== undefined), [notice, transactions]);
  const behalfIds = useMemo(() => new Set(debts.filter((d) => d.form === "pass-through").map((d) => d.id)), [debts]);
  const onBehalf = (t: Transaction): boolean => t.type === "Debt" && t.debtId !== undefined && behalfIds.has(t.debtId);
  const badge = (t: Transaction) => <FlowBadge flow={TONE[t.type]} label={onBehalf(t) ? ON_BEHALF : undefined} />;
  const [filter, setFilter] = useState<FilterId>(initialFilter);
  const [period, setPeriod] = useState<Period>("all");
  /** A year is a filter on one continuous ledger (docs/08, rule Y1). */
  const [year, setYear] = useState<number | "all">("all");
  const years = useMemo(() => yearsCovered(transactions), [transactions]);
  /** One wallet's rows, money in or out of it. */
  const [wallet, setWallet] = useState<string>("all");
  const walletChoices = useMemo(() => {
    const named: string[] = [...(reference?.wallets ?? []), ...(reference?.savings ?? [])];
    for (const t of transactions) named.push(t.fromWallet, t.toWallet);
    return accountGroups(named, accounts, reference);
  }, [transactions, reference, accounts]);
  const filtered = filter !== "all" || period !== "all" || year !== "all" || wallet !== "all";
  const clearFilters = (): void => {
    setFilter("all");
    setPeriod("all");
    setYear("all");
    setWallet("all");
    setLimit(PAGE);
  };
  /**
   * Newest entry first, by record number rather than by date.
   *
   * The two agree for anything logged as it happens, and disagree for
   * exactly the case that matters: an entry with an older date, added now.
   * A starting balance is dated the day the ledger begins, so under a date
   * sort it went straight to the last page and looked like it had not
   * saved. Record order is also the order the Excel's DATABASE sheet kept,
   * where rows are appended and referred to by number.
   */
  const [sortKey, setSortKey] = useState("record");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [limit, setLimit] = useState(PAGE);
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set());
  /** The row whose sheet is open on a phone. */
  const [opened, setOpened] = useState<Transaction | null>(null);
  /** The flagged row whose "i" was pressed on a computer: what is wrong, and keep it or fix it. */
  const [reviewing, setReviewing] = useState<Transaction | null>(null);
  const phone = useMediaQuery("(max-width: 639px)");
  const { confirm, dialog } = useConfirm();

  /**
   * A long press picks a row, the way every phone list does.
   *
   * "Picking several rows at once is on a bigger screen" was the one thing a
   * phone could not do (owner, 26 September 2026: everything works on the
   * phone). Holding a row for half a second picks it and starts picking;
   * after that a tap adds or removes a row, and the bar at the bottom bins
   * them together. A finger that moves is scrolling, not holding, so it
   * cancels the press.
   */
  const press = useRef<{ timer: number; x: number; y: number; fired: boolean } | null>(null);
  const endPress = (): void => {
    if (press.current) window.clearTimeout(press.current.timer);
  };
  const startPress = (t: Transaction, x: number, y: number): void => {
    endPress();
    const state = { timer: 0, x, y, fired: false };
    state.timer = window.setTimeout(() => {
      state.fired = true;
      toggleRow(t.id);
      try {
        navigator.vibrate?.(12);
      } catch {
        // A phone without vibration still picks the row.
      }
    }, 480);
    press.current = state;
  };
  const movePress = (x: number, y: number): void => {
    const p = press.current;
    if (p && !p.fired && Math.hypot(x - p.x, y - p.y) > 10) endPress();
  };
  /** A tap: the sheet, or while picking, in or out of the pick. A long press has already done its work. */
  const tapRow = (t: Transaction): void => {
    const p = press.current;
    press.current = null;
    if (p?.fired) return;
    if (picked.size > 0 && onDeleteMany) toggleRow(t.id);
    else setOpened(t);
  };

  const toggleRow = (id: string): void =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  /**
   * Deleting asks first, and says what it is about to remove.
   *
   * Delete sits next to Edit on every one of four hundred rows, at the end
   * of a line your eye is already travelling along, so hitting it by
   * accident is a matter of time.
   *
   * The dialog names the record, the item and the amount, because "are you
   * sure" on its own does not help: what makes this safe to answer is
   * seeing which row it means. It also says where the row goes, since a
   * delete here is a move to the bin and nothing is actually destroyed.
   * That is the difference between a warning worth reading and one that
   * gets clicked through.
   */
  const askDelete = async (t: Transaction): Promise<void> => {
    if (!onDelete) return;

    // A debt payment goes to the bin with its interest, and a borrowing with its fees, and it says so.
    const part = partOf(t, transactions);
    const ok = await confirm({
      title: `Delete record #${String(t.recordNumber).padStart(4, "0")}?`,
      // Named as the list names it: "Maya Credit, paid", "To Maya Bank (Personal savings)", never "This entry, no description" (3 November 2026 sweep).
      body: `${[rowTitle(t, debts), t.description.trim() && t.description.trim() !== rowTitle(t, debts) ? t.description.trim() : ""].filter(Boolean).join(", ")}, ₱${formatAmount(t.total)} on ${shortDays(t)}.${
        part
          ? ` Its ₱${formatAmount(part.total)} of ${t.debtEffect === "draw" ? "fees" : "interest"}, #${String(part.recordNumber).padStart(4, "0")}, was part of the same ${
              t.debtEffect === "draw" ? "borrowing" : "payment"
            } and goes with it.`
          : ""
      } It moves to the bin, where you can restore it. Balances and totals update straight away.`,
      confirmLabel: "Move to bin",
      tone: "danger",
    });

    if (ok) onDelete(t.id);
  };

  /**
   * The same question for several rows, with the figure that makes it real.
   *
   * A count on its own is not enough to answer safely: "delete 12 records"
   * could be twelve coffees or twelve months of rent. The total is what tells
   * you which, so it is in the sentence, and so is the fact that the bin
   * still has them afterwards.
   */
  const askDeleteMany = async (rows: readonly Transaction[]): Promise<void> => {
    if (!onDeleteMany || rows.length === 0) return;
    const total = rows.reduce((sum, t) => sum + t.total, 0);

    const ok = await confirm({
      title: `Delete ${rows.length} records?`,
      body: `${rows.length} rows totalling ₱${formatAmount(total)}. They move to the bin, where you can restore them together. Balances and totals update straight away.`,
      confirmLabel: `Move ${rows.length} to bin`,
      tone: "danger",
    });

    if (ok) {
      onDeleteMany(rows.map((t) => t.id));
      setPicked(new Set());
    }
  };

  /** Issues indexed by transaction id so a row can show its own flags. */
  const issuesById = useMemo(() => {
    const map = new Map<string, Issue[]>();
    for (const issue of checkIntegrity(transactions, { wallets: [...(reference?.wallets ?? []), ...(reference?.savings ?? [])] })) {
      if (issue.severity === "info") continue;
      for (const id of issue.ids) {
        const list = map.get(id);
        if (list) list.push(issue);
        else map.set(id, [issue]);
      }
    }
    return map;
  }, [transactions, reference]);

  /*
   * What a flagged row's problem is, why it matters, what fixing it moves and
   * that keeping it moves nothing (26 October 2026: "I am confused what am I
   * reviewing"). Worked out only for the row open, never for every row.
   */
  const explainOf = (t: Transaction) =>
    explainFlag(t, issuesById.get(t.id) ?? [], transactions, { wallets: [...(reference?.wallets ?? []), ...(reference?.savings ?? [])], asOf });
  const explained = useMemo(() => {
    const t = reviewing ?? opened;
    return t && issuesById.has(t.id) ? explainOf(t) : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviewing, opened, issuesById, transactions, reference, asOf]);
  const keep = (rows: readonly Transaction[]): void => {
    setReviewing(null);
    setOpened(null);
    onKeep?.([...rows]);
  };
  const reviewBody = (t: Transaction) =>
    explained && (
      <div className="fms-review">
        {explained.problems.map((p) => (
          <section key={p.what} className="fms-review-part">
            <h3 className="t-label">What was noticed</h3>
            <p className="t-body">{p.what}</p>
            <p className="t-caption fms-review-why">Why it matters: {p.why}</p>
          </section>
        ))}
        <section className="fms-review-part">
          <h3 className="t-label">If you fix it</h3>
          <p className="t-caption">
            {explained.fix}
            {onEdit ? " Edit opens it in the form, which shows what saving moves before you save." : ""}
          </p>
        </section>
        <section className="fms-review-part fms-review-keep">
          <h3 className="t-label">If you keep it as it is</h3>
          <p className="t-caption">{explained.keep}</p>
        </section>
        <p className="t-micro fms-review-row">
          #{String(t.recordNumber).padStart(4, "0")} · {formatShort(t.date)} · {walletPath(t)} · ₱{formatAmount(t.total)}
        </p>
      </div>
    );

  /**
   * Search, read the way the workbook's Smart Search read it.
   *
   * Every word must match, ">1000" and "<100" are amounts over and under,
   * "P500" is that exact amount, "#442" is a record, and a plain number still
   * finds an amount written the way it is shown: 5000, 5,000 and 5000.00 all
   * find PHP 5,000.00. The rules and their tests are in domain/search.ts.
   */
  const rows = useMemo(() => {
    const terms = parseSearch(query);

    const filtered = transactions.filter((t) => {
      if (filter === "flagged" && !issuesById.has(t.id)) return false;
      if (filter === "behalf" && !onBehalf(t)) return false;
      if (filter === "Debt" && onBehalf(t)) return false;
      if (filter !== "all" && filter !== "flagged" && filter !== "behalf" && t.type !== filter) return false;
      if (!inPeriod(t.date, period, asOf, t.coversTo)) return false;
      if (year !== "all" && getYear(t.date) !== year) return false;
      if (wallet !== "all" && t.fromWallet !== wallet && t.toWallet !== wallet) return false;
      return matchesSearch(t, terms);
    });

    const dir = sortDir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (sortKey) {
        case "amount":
          return (a.total - b.total) * dir;
        case "item":
          return a.item.localeCompare(b.item) * dir;
        case "record":
          return (a.recordNumber - b.recordNumber) * dir;
        default:
          return (
            (a.date === b.date ? a.recordNumber - b.recordNumber : a.date.localeCompare(b.date)) * dir
          );
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transactions, query, filter, period, year, wallet, asOf, issuesById, sortKey, sortDir, behalfIds]);

  const shown = rows.slice(0, limit);
  const flaggedCount = issuesById.size;

  /**
   * What is picked, in the order the table shows it.
   *
   * Taken from `rows` rather than from the set, so a row that a filter or a
   * search has since hidden cannot be swept into a delete you can no longer
   * see. Narrowing the search is not a way to lose rows.
   */
  const chosen = rows.filter((t) => picked.has(t.id));
  const chosenTotal = chosen.reduce((sum, t) => sum + t.total, 0);
  const allShownPicked = shown.length > 0 && shown.every((t) => picked.has(t.id));

  const toggleAll = (): void =>
    setPicked(allShownPicked ? new Set() : new Set(shown.map((t) => t.id)));

  const onSort = (key: string): void => {
    if (key === sortKey) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir("desc");
    }
    setLimit(PAGE);
  };

  /*
   * Ten columns, and a 1024px screen has room for about six of them.
   *
   * Record, Type and Status leave below 880px of table, and Fee and
   * Description below 1200px (see `hideBelow` in DataTable). What Type and
   * Description said moves under the item instead, so a narrower window shows
   * fewer columns and never less about a row.
   *
   * Every fixed width is set to hold its widest real value with the cell's
   * padding: a 112px Total column holding ₱222,259.14 had spilled into
   * Status, and "Transferred" was wider than its 84px pill column.
   */
  /**
   * Which rows are halves of one debt payment, said on the row.
   *
   * The owner asked how the database knows that ₱120.00 of interest belongs
   * to the ₱1,000.00 just paid. It is in the data (`partOf`), and here it is
   * on screen: each half names the other by its record number.
   */
  const paymentLinks = useMemo(() => {
    const links = new Map<string, string>();
    const number = (t: Transaction): string => `#${String(t.recordNumber).padStart(4, "0")}`;
    for (const t of transactions) {
      if (t.debtEffect === "interest" || t.debtEffect === "charge") {
        const parent = parentOf(t, transactions);
        if (parent) {
          links.set(t.id, t.debtEffect === "interest" ? `Interest in the payment ${number(parent)}` : `Fees added on the borrowing ${number(parent)}`);
        }
      } else if (t.debtEffect === "repay" || t.debtEffect === "draw") {
        const part = partOf(t, transactions);
        if (part) {
          links.set(
            t.id,
            t.debtEffect === "repay"
              ? `Paid with ₱${formatAmount(part.total)} of interest, ${number(part)}`
              : `With ₱${formatAmount(part.total)} of fees added, ${number(part)}`,
          );
        }
      }
    }
    return links;
  }, [transactions]);

  const columns: Column<Transaction>[] = [
    {
      key: "record",
      header: "Record",
      width: "104px",
      sortable: true,
      hideBelow: "md",
      render: (t) => (
        <span className="t-num-s" style={{ color: "var(--ink-3)" }}>
          {String(t.recordNumber).padStart(4, "0")}
        </span>
      ),
    },
    {
      key: "date",
      header: "Date",
      width: "116px",
      sortable: true,
      // An entry over several days shows them: "10/09/2026 to 10/11/2026".
      // A date range on two lines, so it keeps to the column (owner, 12 October 2026: it ran into Type).
      render: (t) =>
        t.coversTo && t.coversTo > t.date ? (
          <span className="fms-dbrange">
            <span className="t-num-s">{formatShort(t.date)}</span>
            <span className="t-micro" style={{ color: "var(--ink-3)" }}>to {formatShort(t.coversTo)}</span>
          </span>
        ) : (
          <span className="t-num-s">{formatShort(t.date)}</span>
        ),
    },
    {
      key: "flow",
      header: "Type",
      width: "112px",
      hideBelow: "md",
      render: (t) => badge(t),
    },
    {
      key: "wallet",
      header: "Wallet",
      render: (t) => (
        <span
          className="t-caption fms-truncate"
          style={{ color: "var(--ink-2)" }}
          title={walletPath(t)}
        >
          {walletPath(t)}
        </span>
      ),
    },
    {
      key: "item",
      header: "Item",
      sortable: true,
      render: (t) => (
        <>
          <span className="t-body-strong fms-truncate" title={t.item}>
            {t.item}
          </span>
          {/* Shown only while the Type and Description columns are gone. */}
          <span className="fms-dt-sub fms-dt-only-narrow">
            <span className="fms-dt-only-md" style={{ flex: "0 0 auto" }}>
              {badge(t)}
            </span>
            {t.description && (
              <span className="t-caption fms-truncate" style={{ color: "var(--ink-2)" }} title={t.description}>
                {t.description}
              </span>
            )}
          </span>
          {/* At every width, since it is what makes the row make sense. */}
          {paymentLinks.has(t.id) && (
            <span className="t-micro fms-truncate fms-dt-link" title={paymentLinks.get(t.id)}>
              {paymentLinks.get(t.id)}
            </span>
          )}
        </>
      ),
    },
    {
      key: "description",
      header: "Description",
      hideBelow: "lg",
      render: (t) => (
        <span className="t-caption fms-truncate" style={{ color: "var(--ink-2)" }} title={t.description}>
          {t.description}
        </span>
      ),
    },
    {
      key: "fee",
      header: "Fee",
      align: "right",
      width: "112px",
      hideBelow: "lg",
      render: (t) =>
        t.fee ? (
          <Money value={t.fee} size="s" tone="var(--warn)" />
        ) : (
          <span className="t-num-s" style={{ color: "var(--ink-3)" }} />
        ),
    },
    {
      key: "amount",
      header: "Total",
      align: "right",
      width: "144px",
      sortable: true,
      render: (t) => <Money value={t.total} />,
    },
    {
      key: "status",
      header: "Status",
      width: "124px",
      hideBelow: "md",
      render: (t) =>
        t.status ? (
          <StatusPill status={t.status === "Paid" || t.status === "Withdrawn" ? "over" : "ok"}>
            {t.status}
          </StatusPill>
        ) : null,
    },
    ...(onDelete || onEdit
      ? [{
          key: "actions",
          header: "",
          align: "right" as const,
          // Room for the "i" while any flagged row is on screen.
          width: shown.some((t) => issuesById.has(t.id)) ? "148px" : "104px",
          render: (t: Transaction) => (
            /*
             * Not `.fms-rowactions`: that reserves 200px and gives every
             * button a 96px minimum so the Settings tables line up with each
             * other. Applied to 442 ledger rows it pushed the table past its
             * container, and Delete was cut off at the right edge.
             *
             * Icons, as §3.4 asks for row actions, with their words kept in
             * the label for a screen reader and in the tooltip for a mouse.
             * Two worded buttons took 132px of every row, and at 1024px that
             * came straight out of the item and the description.
             */
            <span className="fms-tableactions">
              {/* What is wrong, before the pencil (26 October 2026): hover for one line, press for all of it. */}
              {issuesById.has(t.id) && (
                <Button
                  size="sm"
                  variant="ghost"
                  ariaLabel={`Why record ${t.recordNumber} needs review`}
                  title={flagSummary(issuesById.get(t.id) ?? [])}
                  iconLeft={<Icon name="statusInfo" size={18} />}
                  onClick={() => setReviewing(t)}
                />
              )}
              {onEdit && (
                <Button
                  size="sm"
                  variant="ghost"
                  ariaLabel={`Edit record ${t.recordNumber}`}
                  title="Edit"
                  iconLeft={<Icon name="edit" size={18} />}
                  onClick={() => onEdit(t)}
                />
              )}
              {onDelete && (
                <Button
                  size="sm"
                  variant="ghost"
                  tone="danger"
                  ariaLabel={`Delete record ${t.recordNumber}`}
                  title="Delete"
                  iconLeft={<Icon name="bin" size={18} />}
                  onClick={() => void askDelete(t)}
                />
              )}
            </span>
          ),
        }]
      : []),
  ];

  return (
    <div className="fms-db">
      {dialog}
      <Card
        page
        title="Database"
        subtitle="Every transaction, searchable"
        padded={false}
        action={<CountChip>{transactions.length.toLocaleString()} records</CountChip>}
      >
        {notice && noticeOn && (
          <div className="fms-dbnotice" role="note">
            <div className="fms-dbnotice-text">
              <span className="t-label">{notice.title}</span>
              <span className="t-caption" style={{ color: "var(--ink-3)" }}>
                {notice.detail}
              </span>
            </div>
            <div className="fms-dbnotice-actions">
              {onKeep && toKeep.length > 0 && (
                <Button
                  size="sm"
                  onClick={() => {
                    onKeep(toKeep.map(keptAsIs));
                    setNoticeOn(false);
                  }}
                >
                  {toKeep.length === 1 ? "Both are real" : "All are real"}
                </Button>
              )}
              <Button size="sm" variant="ghost" ariaLabel="Close this note" onClick={() => setNoticeOn(false)}>
                Close
              </Button>
            </div>
          </div>
        )}
        <div className="fms-dbtools">
          <SearchInput
            value={query}
            onChange={(v) => { setQuery(v); setLimit(PAGE); }}
            placeholder={phone ? "Search, #0442, >1000" : "Search words, #0442, >1000, <100, P500"}
          />

          {/*
            The filters: one row of dropdowns, on a phone and on a computer
            alike. A phone had them (owner, 26 September 2026: "the filter I
            dont like it, make it cleaner"); a computer kept a row of pills
            for the type, another for the date and another for every year of
            imported history, until the owner, 27 September 2026: "fix all
            the filters and dropdown in the system". One that is set is
            marked, and Clear filters puts them all back.
          */}
          <div className="fms-dbfilterrow" role="group" aria-label="Filters">
            <FilterChip
              label="Type"
              value={filter}
              on={filter !== "all"}
              options={FILTERS.map((f) => ({
                id: f.id,
                label: f.id === "all" ? "All types" : f.id === "flagged" && flaggedCount > 0 ? `${f.label} (${flaggedCount})` : f.label,
              }))}
              onChange={(id) => { setFilter(id as FilterId); setLimit(PAGE); }}
            />
            <FilterChip
              label="Date"
              value={period}
              on={period !== "all"}
              options={PERIODS}
              onChange={(id) => { setPeriod(id as Period); setLimit(PAGE); }}
            />
            {years.length > 1 && (
              <FilterChip
                label="Year"
                value={String(year)}
                on={year !== "all"}
                options={[
                  { id: "all", label: "All years" },
                  ...[...years].reverse().map((y) => ({ id: String(y), label: String(y) })),
                ]}
                onChange={(id) => { setYear(id === "all" ? "all" : Number(id)); setLimit(PAGE); }}
              />
            )}
            {walletChoices.options.length > 1 && (
              <FilterChip
                label="Wallet"
                value={wallet}
                on={wallet !== "all"}
                options={[
                  { id: "all", label: "All wallets" },
                  ...walletChoices.options.map((w) => ({ id: w, label: w, group: walletChoices.groups[w] })),
                ]}
                onChange={(id) => { setWallet(id); setLimit(PAGE); }}
              />
            )}
            {filtered && !phone && (
              <button type="button" className="t-caption fms-linkbtn fms-filterclear" onClick={clearFilters}>
                Clear filters
              </button>
            )}
          </div>
        </div>

        {/* Shown on a phone only: how many, and how to pick several. */}
        {picked.size === 0 && (
          <div className="t-micro fms-phone-note">
            <span>
              {rows.length.toLocaleString()} {rows.length === 1 ? "entry" : "entries"}
              {rows.length !== transactions.length && ` of ${transactions.length.toLocaleString()}`}
              {onDeleteMany && " · press and hold a row to select several"}
            </span>
            {filtered && (
              <button
                type="button"
                className="t-caption fms-linkbtn fms-filterclear"
                onClick={clearFilters}
              >
                Clear filters
              </button>
            )}
          </div>
        )}

        {onDeleteMany && chosen.length > 0 && (
          /*
           * Sits under the search rather than floating over the rows.
           *
           * A bar that hovers covers the very rows you are deciding about,
           * on a phone especially, where it would sit on top of the last two
           * of them.
           */
          <div className="fms-bulkbar">
            <span className="t-body-strong">
              {chosen.length} selected
              <span className="t-caption" style={{ color: "var(--ink-2)" }}>
                {" "}
                · ₱{formatAmount(chosenTotal)}
              </span>
            </span>
            <span className="fms-bulkbar-actions">
              <Button size="sm" onClick={() => setPicked(new Set())}>
                Unselect
              </Button>
              <Button size="sm" variant="danger" onClick={() => void askDeleteMany(chosen)}>
                Move to bin
              </Button>
            </span>
          </div>
        )}

        {shown.length === 0 ? (
          <EmptyState
            message={
              query
                ? `No results for “${query}”. Check the spelling or clear the filters.`
                : filter === "flagged"
                  ? "Nothing needs review: every check passes. Clear the filters to see every entry."
                  : "Nothing matches these filters."
            }
            action={
              (query || filter !== "all" || period !== "all") && (
                <Button onClick={() => { setQuery(""); setFilter("all"); setPeriod("all"); }}>
                  Clear filters
                </Button>
              )
            }
          />
        ) : (
          <>
            {/* Desktop table */}
            <div className="fms-tablewrap">
              <DataTable
                columns={columns}
                rows={shown}
                getKey={(t) => t.id}
                {...(onDeleteMany
                  ? { selectedKeys: picked, onToggleRow: toggleRow, onToggleAll: toggleAll }
                  : {})}
                sortKey={sortKey}
                sortDir={sortDir}
                onSort={onSort}
                rowTone={(t) => (issuesById.has(t.id) ? "warn" : undefined)}
                footer={
                  <>
                    <span className="t-caption" style={{ color: "var(--ink-3)" }}>
                      Showing {shown.length.toLocaleString()} of {rows.length.toLocaleString()}
                      {rows.length !== transactions.length && ` (filtered from ${transactions.length.toLocaleString()})`}
                    </span>
                    {rows.length > shown.length && (
                      <Button size="sm" onClick={() => setLimit((n) => n + PAGE)}>
                        Show {Math.min(PAGE, rows.length - shown.length)} more
                      </Button>
                    )}
                  </>
                }
              />
            </div>

            {/* Phone list: a row is tapped for what can be done with it, and held to pick it. */}
            <ul className={`fms-dblist${picked.size > 0 ? " fms-dblist--picking" : ""}`}>
              {shown.map((t) => {
                const issues = issuesById.get(t.id);
                const isPicked = picked.has(t.id);
                return (
                  <li key={t.id} className={`fms-dbrow${issues ? " fms-dbrow--warn" : ""}${isPicked ? " fms-dbrow--picked" : ""}`}>
                    <button
                      type="button"
                      className="fms-dbrow-tap"
                      aria-pressed={picked.size > 0 ? isPicked : undefined}
                      aria-label={`Record ${t.recordNumber}, ${t.item || t.type}, ${formatAmount(t.total)} pesos${picked.size > 0 ? "" : ". Opens what can be done with it."}`}
                      onPointerDown={(e) => {
                        if (onDeleteMany && e.pointerType !== "mouse") startPress(t, e.clientX, e.clientY);
                      }}
                      onPointerMove={(e) => movePress(e.clientX, e.clientY)}
                      onPointerUp={endPress}
                      onPointerCancel={() => {
                        endPress();
                        press.current = null;
                      }}
                      onContextMenu={(e) => {
                        // The browser's own long-press menu would cover the row being picked.
                        if (press.current) e.preventDefault();
                      }}
                      onClick={() => tapRow(t)}
                    >
                      <div className="fms-dbrow-main">
                        {picked.size > 0 && (
                          <span className={`fms-dbcheck${isPicked ? " fms-dbcheck--on" : ""}`} aria-hidden>
                            {isPicked && <Icon name="check" size={14} />}
                          </span>
                        )}
                        {/*
                          A title that says what the row is. Every transfer read
                          "Uncategorised", because a transfer has no item, and
                          the description under it repeated what the title should
                          have said. The figure takes its flow's colour, so a
                          transfer is grey (rule D3) rather than red.
                        */}
                        <div className="fms-dbrow-text">
                          <div className="fms-dbrow-title">
                            <span className="t-body-strong fms-truncate">{rowTitle(t, debts)}</span>
                            {badge(t)}
                          </div>
                          {t.item.trim() && t.description.trim() && (
                            <div className="t-caption fms-truncate" style={{ color: "var(--ink-2)" }}>
                              {t.description}
                            </div>
                          )}
                          <div className="t-micro fms-truncate" style={{ color: "var(--ink-3)" }}>
                            #{String(t.recordNumber).padStart(4, "0")} · {formatShort(t.date)}{t.coversTo && t.coversTo > t.date ? ` to ${formatShort(t.coversTo)}` : ""} · {walletPath(t)}
                          </div>
                        </div>
                        <div className="fms-dbrow-figure">
                          <Money value={flowSign(t) === 0 ? t.total : flowSign(t) * t.total} signed={flowSign(t) !== 0} size="s" tone={toneOf(t)} />
                          {t.fee > 0 && (
                            <div className="t-micro" style={{ color: "var(--warn)" }}>
                              incl. {fmtShort(t.fee)} fee
                            </div>
                          )}
                        </div>
                      </div>
                      {/* What is wrong in a line; the sheet says why it matters, and keeps it or fixes it (26 October 2026). */}
                      {issues && issues.length > 0 && (
                        <p className="t-micro fms-dbrow-issue">
                          <Icon name="statusInfo" size={14} /> {firstSentence(issues[0]?.message ?? "")}
                          {issues.length > 1 ? ` (and ${issues.length - 1} more)` : ""} <strong>Tap to see why, and keep it or fix it.</strong>
                        </p>
                      )}
                    </button>
                  </li>
                );
              })}
              {rows.length > shown.length && (
                <li style={{ padding: "var(--space-3)" }}>
                  <Button fullWidth onClick={() => setLimit((n) => n + PAGE)}>
                    Show {Math.min(PAGE, rows.length - shown.length)} more
                  </Button>
                </li>
              )}
            </ul>

            {/*
              What to do with the picked rows, pinned above the phone bar like
              the Save bar, the main action on the right under the thumb.
            */}
            {onDeleteMany && chosen.length > 0 && (
              <div className="fms-selbar" role="region" aria-label="Picked rows">
                <span className="fms-selbar-count">
                  <span className="t-body-strong">{chosen.length} picked</span>
                  <span className="t-caption" style={{ color: "var(--ink-2)" }}>
                    ₱{formatAmount(chosenTotal)}
                  </span>
                </span>
                <Button onClick={() => setPicked(new Set())}>Cancel</Button>
                <Button variant="danger" onClick={() => void askDeleteMany(chosen)}>
                  Move to bin
                </Button>
              </div>
            )}
          </>
        )}
      </Card>

      {reviewing && explained && (
        /*
         * On a computer, the style guide's modal (§3.11): 560px at most, the
         * title in display-m, the actions at the bottom right with the main
         * one rightmost. Each finding is the guide's inline alert (§3.7),
         * where only the icon has colour. A tinted box with a coloured stripe
         * and two cards inside the dialog were built first and the owner
         * called them ugly and generated (26 October 2026).
         */
        <Sheet
          dialog={!phone}
          title={`Why #${String(reviewing.recordNumber).padStart(4, "0")} needs review`}
          subtitle={`${rowTitle(reviewing, debts)} · ${formatShort(reviewing.date)} · ${walletPath(reviewing)} · ₱${formatAmount(reviewing.total)}`}
          onClose={() => setReviewing(null)}
          actions={
            <>
              {onEdit && (
                <Button
                  onClick={() => {
                    const t = reviewing;
                    setReviewing(null);
                    onEdit(t);
                  }}
                >
                  Edit to fix it
                </Button>
              )}
              {onKeep && explained.kept.length > 0 && (
                <Button variant="primary" onClick={() => keep(explained.kept)}>
                  {explained.kept.length > 1 ? `Keep these ${explained.kept.length} as they are` : "Keep as it is"}
                </Button>
              )}
            </>
          }
        >
          {explained.problems.map((p) => (
            <Alert key={p.what} status="warn" title={p.what}>
              {p.why}
            </Alert>
          ))}
          <div className="fms-reviewchoice">
            <p className="t-body-strong">Keep it as it is</p>
            <p className="t-caption">{explained.keep}</p>
          </div>
          <div className="fms-reviewchoice">
            <p className="t-body-strong">Fix it</p>
            <p className="t-caption">{explained.fix}</p>
          </div>
        </Sheet>
      )}

      {opened && (
        <Sheet
          title={rowTitle(opened, debts)}
          subtitle={`#${String(opened.recordNumber).padStart(4, "0")} · ${shortDays(opened)}`}
          onClose={() => setOpened(null)}
          actions={
            issuesById.has(opened.id) && onKeep && explained && explained.kept.length > 0 ? (
              // A flagged row: fix it, or keep it as it is, under the thumb (26 October 2026).
              <>
                {onEdit && (
                  <Button
                    onClick={() => {
                      const t = opened;
                      setOpened(null);
                      onEdit(t);
                    }}
                  >
                    Edit to fix it
                  </Button>
                )}
                <Button variant="primary" onClick={() => keep(explained.kept)}>
                  {explained.kept.length > 1 ? `Keep these ${explained.kept.length}` : "Keep as it is"}
                </Button>
              </>
            ) : (
            <>
              {onDelete && (
                <Button
                  variant="danger"
                  onClick={() => {
                    const t = opened;
                    setOpened(null);
                    void askDelete(t);
                  }}
                >
                  Move to bin
                </Button>
              )}
              {onEdit && (
                <Button
                  variant="primary"
                  onClick={() => {
                    const t = opened;
                    setOpened(null);
                    onEdit(t);
                  }}
                >
                  Edit
                </Button>
              )}
            </>
            )
          }
        >
          {issuesById.has(opened.id) && reviewBody(opened)}
          <dl className="fms-rowfacts">
            <div>
              <dt>Amount</dt>
              <dd>
                <Money value={flowSign(opened) === 0 ? opened.total : flowSign(opened) * opened.total} signed={flowSign(opened) !== 0} tone={toneOf(opened)} />
              </dd>
            </div>
            {opened.fee > 0 && (
              <div>
                <dt>Fee</dt>
                <dd className="fms-proposalmoney">{fmtShort(opened.fee)}</dd>
              </div>
            )}
            {opened.coversTo && opened.coversTo > opened.date && (
              <div>
                <dt>Days</dt>
                <dd>{coverWords(opened)}</dd>
              </div>
            )}
            <div>
              <dt>Type</dt>
              <dd>{badge(opened)}</dd>
            </div>
            {walletPath(opened) && (
              <div>
                <dt>{opened.fromWallet && opened.toWallet ? "From, to" : opened.toWallet ? "Into" : "From"}</dt>
                <dd>{walletPath(opened)}</dd>
              </div>
            )}
            {opened.category.trim() && (
              <div>
                <dt>Category</dt>
                <dd>{opened.category}</dd>
              </div>
            )}
            {opened.description.trim() && (
              <div>
                <dt>Description</dt>
                <dd>{opened.description}</dd>
              </div>
            )}
            {opened.status.trim() && (
              <div>
                <dt>Status</dt>
                <dd>{opened.status}</dd>
              </div>
            )}
            {opened.notes.trim() && (
              <div>
                <dt>Notes</dt>
                <dd>{opened.notes}</dd>
              </div>
            )}
          </dl>
          {/* With Keep and Edit at the bottom of a flagged row, the bin is still here. */}
          {issuesById.has(opened.id) && onKeep && explained && explained.kept.length > 0 && onDelete && (
            <Button
              fullWidth
              variant="ghost"
              tone="danger"
              onClick={() => {
                const t = opened;
                setOpened(null);
                void askDelete(t);
              }}
            >
              Move to bin
            </Button>
          )}
          {onDeleteMany && (
            <Button
              fullWidth
              variant="ghost"
              onClick={() => {
                toggleRow(opened.id);
                setOpened(null);
              }}
            >
              Pick this and others
            </Button>
          )}
        </Sheet>
      )}
    </div>
  );
}

/**
 * What a row is, in its title: its item, else its description, else what
 * kind of row it is. A debt row names its line, as the Debt screen does: the
 * chat and the Debt screen save one with no item, its line kept by id, and
 * #3975, a payment on Maya Credit, read "Debt, no item" (owner, 3 November
 * 2026).
 */
function rowTitle(t: Transaction, debts: readonly Debt[] = []): string {
  const line = t.type === "Debt" ? debts.find((d) => d.id === t.debtId) : undefined;
  return (
    t.item.trim() ||
    t.description.trim() ||
    (line ? [line.name, t.debtEffect ? effectInline(t.debtEffect, line) : ""].filter(Boolean).join(", ") : "") ||
    (t.type === "Transfer" ? (t.toWallet ? `To ${t.toWallet}` : "Sent to someone") : `${t.type}, no item`)
  );
}

/** The figure's colour is its flow's: a transfer is grey, debt amber (rule D3). */
/**
 * Which way a row moved your money: into a wallet (+), out of one (−), or
 * between two of your own, or none at all, with no sign.
 *
 * Every row but income was signed minus, so money borrowed into a wallet
 * read "Shop credit, Borrowed, −₱500.00" and a loan released read
 * −₱10,000.00, the opposite of what happened to the wallet.
 */
function flowSign(t: Transaction): 1 | -1 | 0 {
  if (t.type === "Revenue") return 1;
  const from = t.fromWallet.trim() !== "";
  const to = t.toWallet.trim() !== "";
  if (to && !from) return 1;
  if (from && !to) return -1;
  return 0;
}

function toneOf(t: Transaction): string {
  return t.type === "Revenue"
    ? "var(--flow-revenue-text)"
    : t.type === "Transfer"
      ? "var(--ink-2)"
      : t.type === "Debt"
        ? "var(--flow-debt-text)"
        : "var(--flow-spending-text)";
}

/** "Gcash → Maya", "Maya", "→ Maya". Empty when the row names no wallet. */
/**
 * The wallets a row touches.
 *
 * An arrow only appears when there are two of them, because that is the only
 * case where it says anything. A lone "→ Maya" was repeating what the Type
 * badge in the previous column already says, and it cost fourteen pixels of
 * the one column that runs out: "Maya Bank (Personal savings)" is a real
 * account name and it has to fit.
 */
function walletPath(t: Transaction): string {
  if (t.fromWallet && t.toWallet) return `${t.fromWallet} → ${t.toWallet}`;
  return t.toWallet || t.fromWallet;
}

const fmtShort = (c: number): string =>
  `₱${(c / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
