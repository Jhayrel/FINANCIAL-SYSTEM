/**
 * The budget of a statement, as one table (Statements, Budget).
 *
 * The owner, 22 December 2026, of the year as thirteen blocks in three
 * columns, each one saying "Spending" and "Bills and subscriptions" again:
 * "this just bad ui in budget". A month is a line now and the two tracks
 * stand side by side, with the columns of the PDF: used, budget, spent, left.
 * A column reads down the year, so the month that went over is found by
 * looking and not by reading.
 *
 * The figures are `statementBudget`'s, which are the Budget screen's. The
 * month's name opens that month on Budget, and its limits and allocations
 * open under it. A statement of one month has a line for each track instead,
 * with its limits and allocations already open.
 *
 * The columns leave by the width of the card: the bars first, then the
 * budget, which goes under what was spent. A phone has a list, each track
 * with its bar across the screen.
 */
import { Fragment, useMemo, useState } from "react";

import { Money, ProgressBar } from "../components/primitives";
import { formatMoney } from "../domain/money";
import { budgetTable, insideWords, usedPercent, type BudgetFigure, type BudgetLine, type SheetBudget } from "../domain/statementBudget";

const Chevron = ({ open }: { open: boolean }) => (
  <svg className={open ? "fms-btchevron is-open" : "fms-btchevron"} width="12" height="12" viewBox="0 0 12 12" aria-hidden>
    <path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** How much of it is used, drawn and said. */
function Used({ figure, name }: { figure: BudgetFigure; name: string }) {
  const used = usedPercent(figure);
  if (used === null) return null;
  return (
    <span className="fms-btused">
      <ProgressBar value={figure.spent} max={figure.budget} label={`of the ${name} budget used`} />
      <span className="t-caption t-tabular" style={{ color: figure.spent > figure.budget ? "var(--over)" : "var(--ink-3)" }}>
        {used}%
      </span>
    </span>
  );
}

/** A track's four columns, or its room left empty where the line has none. */
function Cells({ figure, name }: { figure: BudgetFigure | null; name: string }) {
  if (!figure) return <div role="cell" className="fms-btblank" aria-label={`${name}: does not apply`} />;
  return (
    <>
      <div role="cell" className="fms-btcell fms-btcell--used">
        <Used figure={figure} name={name} />
      </div>
      <div role="cell" className="fms-btcell fms-btcell--set">
        {figure.budget > 0 ? <Money value={figure.budget} size="s" /> : <span className="t-caption fms-btnone">Not set</span>}
      </div>
      <div role="cell" className="fms-btcell">
        <Money value={figure.spent} size="s" tone={figure.spent === 0 ? "var(--ink-3)" : undefined} />
        <span className="t-micro fms-btof">{figure.budget > 0 ? `of ${formatMoney(figure.budget)}` : "no budget set"}</span>
      </div>
      <div role="cell" className="fms-btcell">{figure.left === null ? <span className="fms-btnone">-</span> : <Money value={figure.left} size="s" />}</div>
    </>
  );
}

/** One track on a phone: what was spent of what was set, its bar, and what is left. */
function Track({ label, note, figure }: { label: string; note?: string; figure: BudgetFigure }) {
  const over = figure.left !== null && figure.left < 0;
  return (
    <div className="fms-bttrack">
      <span className="t-body fms-bttrack-name">
        {label}
        {note && <span className="t-micro"> {note}</span>}
      </span>
      <span className="fms-bttrack-figs">
        <Money value={figure.spent} size="s" />
        {figure.budget > 0 && (
          <span className="t-caption">
            {" of "}
            {formatMoney(figure.budget)}
          </span>
        )}
      </span>
      {figure.budget > 0 && <ProgressBar value={figure.spent} max={figure.budget} label={`of the ${label} budget used`} />}
      <span className="t-caption fms-bttrack-left" style={over ? { color: "var(--over)" } : undefined}>
        {figure.left === null ? "No budget set" : over ? `${formatMoney(-figure.left)} over, ${usedPercent(figure)}% used` : `${formatMoney(figure.left)} left, ${usedPercent(figure)}% used`}
      </span>
    </div>
  );
}

export function StatementBudget({ budget, onOpenBudget }: { budget: SheetBudget; onOpenBudget?: ((month: string) => void) | undefined }) {
  const table = useMemo(() => budgetTable(budget), [budget]);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const flip = (key: string): void =>
    setOpen((was) => {
      const next = new Set(was);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  const byMonth = table.first === "Month";
  /** One month alone has its parts open: there is nothing else on the screen to make room for. */
  const isOpen = (l: BudgetLine): boolean => l.inside.length > 0 && (!byMonth || open.has(l.key));

  const name = (l: BudgetLine) =>
    byMonth && l.month && onOpenBudget ? (
      <button type="button" className="fms-monthlink" title={`Open ${l.label} on Budget`} onClick={() => onOpenBudget(l.month)}>
        {l.label}
      </button>
    ) : (
      <span>{l.label}</span>
    );
  const more = (l: BudgetLine) =>
    byMonth && l.inside.length > 0 ? (
      <button type="button" className="t-micro fms-btmore" aria-expanded={open.has(l.key)} onClick={() => flip(l.key)}>
        {insideWords(l)}
        <Chevron open={open.has(l.key)} />
      </button>
    ) : null;
  const groupName = (i: number, l?: BudgetLine): string => table.groups[i] || l?.label || "";

  const row = (l: BudgetLine, kind: "line" | "inside" | "total") => (
    <div role="row" className={`fms-btrow${kind === "line" ? "" : ` is-${kind}`}`}>
      <div role="rowheader" className="fms-btname">
        <span className={kind === "inside" ? "t-body" : "t-body-strong"}>{kind === "line" ? name(l) : l.label}</span>
        {l.note && <span className="t-micro fms-btnote">{l.note}</span>}
        {kind === "line" && more(l)}
      </div>
      {l.figures.map((f, i) => (
        <Cells key={table.groups[i] || i} figure={f} name={groupName(i, l)} />
      ))}
    </div>
  );

  return (
    <div className="fms-btscroll">
      <div role="table" aria-label="Budget for the period" className="fms-bt" data-groups={table.groups.length}>
        <div role="rowgroup" className="fms-bthead">
          {table.groups.length > 1 && (
            <div className="fms-btrow fms-btgroups" aria-hidden>
              <span />
              {table.groups.map((g) => (
                <span key={g} className="t-label fms-btgroup">
                  {g}
                </span>
              ))}
            </div>
          )}
          <div role="row" className="fms-btrow">
            <div role="columnheader" className="t-th">
              {table.first}
            </div>
            {table.groups.map((g, i) => (
              <Fragment key={g || i}>
                {["Used", "Budget", "Spent", "Left"].map((c) => (
                  <div key={c} role="columnheader" className={`t-th fms-btcell${c === "Used" ? " fms-btcell--used" : c === "Budget" ? " fms-btcell--set" : ""}`}>
                    {g && <span className="sr-only">{g}: </span>}
                    {c}
                  </div>
                ))}
              </Fragment>
            ))}
          </div>
        </div>
        <div role="rowgroup">
          {table.lines.map((l) => (
            <Fragment key={l.key}>
              {row(l, "line")}
              {isOpen(l) && l.inside.map((x) => <Fragment key={x.key}>{row(x, "inside")}</Fragment>)}
            </Fragment>
          ))}
        </div>
        {table.total && (
          <div role="rowgroup" className="fms-btfoot">
            {row(table.total, "total")}
          </div>
        )}
      </div>

      <ul className="fms-btlist">
        {[...(table.total ? [table.total] : []), ...table.lines].map((l) => (
          <li key={l.key}>
            {byMonth && (
              <div className="fms-btlist-head">
                <span className="t-body-strong">
                  {name(l)}
                  {l.note && <span className="t-micro fms-btnote"> {l.note}</span>}
                </span>
                {more(l)}
              </div>
            )}
            {l.figures.map((f, i) => f && <Track key={table.groups[i] || i} label={groupName(i, l)} figure={f} />)}
            {isOpen(l) && (
              <div className="fms-btlist-inside">
                {l.inside.map((x) => x.figures[0] && <Track key={x.key} label={x.label} note={x.note} figure={x.figures[0]} />)}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
