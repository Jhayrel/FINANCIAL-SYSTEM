/**
 * An answer, with the structure it was written with.
 *
 * ── Why this is a shared component and not a helper inside one screen ──────
 *
 * It lived inside `AskPanel`, so the chat was the only place a model answer
 * was parsed. Everywhere else printed the text raw, and the owner saw the
 * markers: "**Check for any large Gcash outflows or fees that were not
 * entered**" on the investigation panel, 26 September 2026, asterisks and
 * all. The model writes the same way wherever it is asked; only one screen
 * was reading it.
 *
 * Parsed rather than stripped, then rendered as real elements: no asterisk
 * reaches the screen, which is what the no-Markdown rule was protecting, and
 * a four month comparison gets a line per month instead of one long
 * sentence. Nothing here builds HTML from the model's text: `readRich`
 * returns data and this turns it into React elements.
 */

import { Fragment, useContext, useLayoutEffect, useRef, type ReactNode } from "react";

import { barsOf, figureCell, figureColumn, placeCharts, shownByChart, tableItems, underTop, type AnswerBars, type BarNames } from "../domain/answerPicture";
import type { Chart } from "../domain/charts";
import { formatAmount, withPesoSigns } from "../domain/money";
import { pointsOf, type AnswerPoint } from "../domain/answerPoints";
import { entryLinesApart, layEntries, type LaidItem, type LaidList } from "../domain/entryLayout";
import type { GoPlace } from "../domain/goAsk";
import { readableDates, readRich, type Segment } from "../domain/richText";
import { EntryPeekContext, EntryRow, RefText } from "./EntryRefs";
import { Figures } from "./Figures";
import { Icon } from "./Icon";
import { Money } from "./primitives";

/**
 * "PHP 1,250.40" as the app writes money everywhere else, "₱1,250.40". The
 * model is given figures as PHP and writes them back that way (owner's
 * screenshots, 17 December 2026). Shown only: the words checked against the
 * ledger are left as they came.
 */
export function withPeso(text: string): string {
  return withPesoSigns(text);
}

/** A run of words, bold where it was written bold, with each entry it names a button. */
function Spans({ spans }: { spans: readonly Segment[] }) {
  return (
    <>
      {spans.map((span, k) =>
        span.bold ? (
          <strong key={k}>
            <RefText text={span.text} />
          </strong>
        ) : (
          <RefText key={k} text={span.text} />
        ),
      )}
    </>
  );
}

/** One line of a list: the entry's own row when it is one, its words otherwise. */
function Item({ item, size }: { item: LaidItem; size: string }) {
  const peek = useContext(EntryPeekContext);
  if (peek && "entry" in item) {
    const { row, about, note } = item.entry;
    return (
      <li className="fms-richentry">
        <EntryRow row={row} debts={peek.debts} about={about || undefined} note={note || undefined} onOpen={() => peek.open(row.id)} />
      </li>
    );
  }
  if ("head" in item) return <li className="t-caption fms-richentry-head">{item.head}</li>;
  return (
    <li className={size}>
      <Spans spans={"spans" in item ? item.spans : []} />
    </li>
  );
}

/** A list: numbered as the model numbered it, so a ranking keeps its order and its numbers. */
function ItemList({ list, size }: { list: LaidList; size: string }) {
  const items = list.items.map((item, j) => <Item key={j} item={item} size={size} />);
  if (!list.ordered) return <ul className="fms-richlist">{items}</ul>;
  // The counter starts where the model's numbering did ("3." after a paragraph).
  return (
    <ol className="fms-richlist fms-richlist--ordered" {...(list.start === 1 ? {} : { start: list.start, style: { counterReset: `fms-rich ${list.start - 1}` } })}>
      {items}
    </ol>
  );
}

/** An amount beside a bar: the peso sign muted, the figure in the money face (rule D4). */
function BarMoney({ value, quiet = false }: { value: number; quiet?: boolean }) {
  return (
    <span className={`fms-proposalmoney${quiet ? " fms-richbar-quiet" : ""}`}>
      <span className="fms-richbar-peso">₱</span>
      {formatAmount(value)}
    </span>
  );
}

/**
 * A list of amounts, drawn: the name and the figure on one line, the bar
 * under them, and what was said of it. With two figures a line, a part is
 * drawn inside its whole ("₱600.00 of ₱1,200.00"), and two times or the two
 * directions of money are a bar each, named above.
 */
function BarList({ bars }: { bars: AnswerBars }) {
  const tone = bars.tone === "spending" ? "var(--flow-spending)" : bars.tone === "revenue" ? "var(--flow-revenue)" : "var(--ink-3)";
  const pair = bars.pair;
  // The earlier of two times is the grey a chart's own card uses for it, so a list with no direction of its own takes the darker one.
  const first = pair?.kind === "flow" ? "var(--flow-revenue)" : pair?.kind === "vs" && bars.tone === "plain" ? "var(--ink-2)" : tone;
  const second = pair?.kind === "flow" ? "var(--flow-spending)" : "var(--ink-3)";
  const width = (share: number): string => (share <= 0 ? "0%" : `${Math.max(share * 100, 1.5)}%`);
  return (
    <div className="fms-richbarbox">
      {pair && pair.kind !== "of" && (
        <p className="t-micro fms-richbar-key">
          {[first, second].map((c, k) => (
            <span key={k}>
              <span className="fms-richbar-dot" style={{ background: c }} aria-hidden />
              {pair.names[k]}
            </span>
          ))}
        </p>
      )}
      <ul className="fms-richbars">
        {bars.rows.map((r) => (
          <li key={r.label} className="t-caption">
            <span className="fms-richbar-name">{r.label}</span>
            {pair && pair.kind !== "of" ? (
              <>
                <span className="fms-richbar-pair">
                  <span className="fms-richbar-track" aria-hidden>
                    <span style={{ width: width(r.share), background: first }} />
                  </span>
                  <BarMoney value={r.value} />
                  <span className="fms-richbar-track" aria-hidden>
                    <span style={{ width: width(r.secondShare ?? 0), background: second }} />
                  </span>
                  <BarMoney value={r.second ?? 0} quiet />
                </span>
              </>
            ) : (
              <>
                <span className="fms-richbar-money">
                  <BarMoney value={r.value} />
                  {pair && (
                    <span className="fms-richbar-of">
                      {" of "}
                      <BarMoney value={r.second ?? 0} quiet />
                      {pair.names[0] ? ` ${pair.names[0]}` : ""}
                    </span>
                  )}
                </span>
                <span className="fms-richbar-track" aria-hidden>
                  <span style={{ width: width(r.share), background: first }} />
                </span>
              </>
            )}
            {r.rest.length > 0 && (
              <span className="t-micro fms-richbar-rest">
                <Spans spans={r.rest} />
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The points of an answer, each with its figure beside its name, and pressed to open the screen it is about. */
function PointList({ points, start, go }: { points: readonly AnswerPoint[]; /** The first number, or null for a list with none. */ start: number | null; go: ((place: GoPlace) => void) | undefined }) {
  const List = start === null ? "ul" : "ol";
  return (
    <List className="fms-points">
      {points.map((p, i) => {
        const inside = (
          <>
            {start !== null && (
              <span className="t-caption fms-point-at" aria-hidden>
                {start + i}
              </span>
            )}
            <span className="fms-point-what">
              <span className="fms-point-head">
                <span className="t-body-strong">
                  <Figures text={p.name} />
                </span>
                {p.value !== null && <Money value={p.value} size="s" />}
              </span>
              {p.words && (
                <span className="t-caption fms-point-words">
                  <Figures text={p.words} />
                </span>
              )}
            </span>
          </>
        );
        const place = p.go;
        return (
          <li key={i}>
            {place && go ? (
              <button type="button" className="fms-point" title={`Open ${place.label}`} onClick={() => go({ ...place, about: { title: p.name, detail: p.words } })}>
                {inside}
                <Icon name="chevronRight" size={16} />
              </button>
            ) : (
              <div className="fms-point">{inside}</div>
            )}
          </li>
        );
      })}
    </List>
  );
}

/** What an answer may be drawn with: its charts, and the names and figures its lists are checked against. */
export interface RichPicture {
  readonly names: BarNames;
  /** Amounts the app could not trace, never drawn. */
  readonly loose: readonly number[];
  /** Something said about its figures does not fit the ledger: a list stays words, since a picture of it would look more certain than it is. */
  readonly doubted?: boolean | undefined;
  readonly charts: readonly Chart[];
  /** One of them already drawn above the words. */
  readonly top?: Chart | undefined;
  /** Whether the entries a sentence names get rows under it: not while it is being written, nor where a card with them follows. */
  readonly named?: boolean | undefined;
  readonly draw: (chart: Chart) => ReactNode;
  /** Opens the screen a point is about. Left out where there is none to open. */
  readonly go?: ((place: GoPlace) => void) | undefined;
}

/** One cell: an amount by itself has its peso muted and a real minus, as every amount in the app does. */
function CellWords({ spans }: { spans: readonly Segment[] }) {
  const words = spans.map((s) => s.text).join("").trim();
  const m = /^([+\u2212-]?)\s*₱\s*([\u2212-]?)([\d,]+(?:\.\d+)?)$/.exec(words);
  if (!m) return <Spans spans={spans} />;
  const minus = /[\u2212-]/.test(`${m[1]}${m[2]}`);
  const money = (
    <>
      {minus ? "\u2212" : m[1]}
      <span className="fms-richbar-peso">₱</span>
      {m[3]}
    </>
  );
  return spans.some((s) => s.bold) ? <strong>{money}</strong> : money;
}

/** The words of one cell, for the label it carries once its table is stacked. */
const plain = (spans: readonly Segment[]): string => spans.map((s) => s.text).join("").trim();

/**
 * A table that does not fit its own box becomes one block a row: the row's
 * name, then each column's name with its figure.
 *
 * Its own box, not the screen: the floating chat on a wide monitor is as
 * narrow as a phone. It used to scroll sideways, which cut a figure in half
 * at the edge with nothing to say there was more ("adaptable to any screen
 * like the results etc tables", owner, 28 December 2026). Measured rather
 * than guessed from a number of columns, because three long ones need more
 * room than five short ones.
 */
function useStackedWhenTight() {
  const box = useRef<HTMLDivElement>(null);
  const fit = (): void => {
    const el = box.current;
    if (!el || el.clientWidth === 0) return;
    el.classList.remove("fms-richtable--stacked");
    // Fitting by breaking a few words over four lines in a sliver of a column is not fitting.
    const thin = [...el.querySelectorAll("td")].some((c) => c.clientWidth < 80 && c.clientHeight > 72);
    if (thin || el.scrollWidth > el.clientWidth + 1) el.classList.add("fms-richtable--stacked");
  };
  // After every render: the words of an answer still being written change what fits.
  useLayoutEffect(fit);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let width = el.clientWidth;
    const watch = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      fit();
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return box;
}

/** A small table the model wrote: names on the left, figures on the right, one block a row where that does not fit. */
function RichTable({ head, rows, size }: { head: readonly (readonly Segment[])[]; rows: readonly (readonly (readonly Segment[])[])[]; size: string }) {
  const figures = head.map((_, k) => (k === 0 ? rows.every((r) => (r[k] ?? []).length === 0 || figureCell(r[k] ?? [])) : figureColumn(rows.map((r) => r[k] ?? []))));
  const box = useStackedWhenTight();
  return (
    <div ref={box} className={`fms-richtable${head.length > 3 ? " fms-richtable--many" : ""}`} role="region" aria-label="Table">
      <table className={size}>
        <thead>
          <tr>
            {head.map((h, k) => (
              <th key={k} scope="col" className={figures[k] ? "fms-richtable-figure" : undefined}>
                <Spans spans={h} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, k) => (
                <td key={k} data-label={k === 0 ? undefined : plain(head[k] ?? [])} className={figures[k] ? `fms-richtable-figure${figureCell(c) ? " fms-proposalmoney" : ""}` : undefined}>
                  {/* One piece, so a stacked row puts its name at the left and the whole figure at the right: the peso sign stood alone in the middle of the line. */}
                  {c.length > 0 && (
                    <span className="fms-richtable-cell">
                      <CellWords spans={c} />
                    </span>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Rich({ text: given, size = "t-caption", picture }: { text: string; size?: "t-caption" | "t-body"; picture?: RichPicture | undefined }) {
  const text = entryLinesApart(readableDates(withPeso(given)));
  const read = readRich(text);
  const peek = useContext(EntryPeekContext);
  const blocks = picture?.top ? underTop(read, picture.top) : read;
  const inside = picture ? picture.charts.filter((c) => c !== picture.top) : [];
  const placed = inside.length > 0 ? placeCharts(blocks, inside) : null;

  // Entries first: what is one is drawn as one, whichever way it was written.
  const laid = peek ? layEntries(blocks, peek, picture?.named ?? false) : null;

  const barsFor = (items: readonly (readonly Segment[])[]): AnswerBars | null => {
    if (!picture || picture.doubted) return null;
    const bars = barsOf(items, picture.names, picture.loose);
    return bars && !shownByChart(bars, picture.charts) ? bars : null;
  };

  // Nothing parsed: show it exactly as it came, rather than nothing at all.
  if (blocks.length === 0) {
    return (
      <p className={size} style={{ margin: 0, whiteSpace: "pre-wrap" }}>
        <RefText text={text} />
      </p>
    );
  }

  return (
    <div className="fms-rich">
      {blocks.map((block, i) => {
        const list = laid?.inPlace.get(i);
        if (list === null) return null;
        const asBars = list ? null : block.kind === "table" ? barsFor(tableItems(block) ?? []) : block.kind === "list" && !block.ordered ? barsFor(block.items) : null;
        // A list of entries is drawn as entries, so only one that names none is a list of points.
        const points = !list && !asBars && picture && block.kind === "list" ? pointsOf(block.items, (peek?.debts ?? []).map((d) => d.name)) : null;
        const words = list ? (
          <ItemList key={i} list={list} size={size} />
        ) : asBars ? (
          <BarList key={i} bars={asBars} />
        ) : points && block.kind === "list" ? (
          <PointList key={i} points={points} start={block.ordered ? (block.start ?? 1) : null} go={picture?.go} />
        ) : block.kind === "table" ? (
          <RichTable key={i} head={block.head} rows={block.rows} size={size} />
        ) : block.kind === "paragraph" ? (
          <p key={i} className={block.heading ? `${size} fms-richhead` : size} style={{ margin: 0 }}>
            <Spans spans={block.spans} />
          </p>
        ) : (
          <ItemList key={i} list={{ items: block.items.map((spans) => ({ spans })), ordered: Boolean(block.ordered), start: block.start ?? 1 }} size={size} />
        );
        const named = laid?.under.get(i);
        const shown = named ? (
          <Fragment key={i}>
            {words}
            <ItemList list={named} size={size} />
          </Fragment>
        ) : (
          words
        );
        const here = placed?.get(i);
        return here && picture ? (
          <Fragment key={i}>
            {shown}
            {here.map((c, k) => (
              <Fragment key={`c${k}`}>{picture.draw(c)}</Fragment>
            ))}
          </Fragment>
        ) : (
          shown
        );
      })}
    </div>
  );
}
