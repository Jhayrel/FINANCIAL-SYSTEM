/**
 * An entry, wherever it is named, as something to press.
 *
 * `App` gives the finder and the sheet through `EntryPeekContext`, so an
 * answer in the chat, one on Insights and a note on a card all open the same
 * entry the same way. Where nothing is given (a test, the style guide), the
 * words are only words.
 */

import { createContext, useContext } from "react";

import { entryDay } from "../domain/ledgerList";
import { refParts } from "../domain/entryRefs";
import { entryNumber, flowSign, rowTitle, toneOf, walletPath } from "../domain/entryWords";
import type { BinContext, BinItem, BinState } from "../domain/binItems";
import type { Debt } from "../domain/debt";
import type { Transaction } from "../domain/types";
import { Figures } from "./Figures";
import { Icon } from "./Icon";
import { Money } from "./primitives";

export interface FoundEntry {
  readonly row: Transaction;
  /** In the bin: it opens, says so, and offers Restore. */
  readonly binned: boolean;
}

export interface EntryPeek {
  /** The entry with this number, or null when there is none, or more than one. */
  readonly find: (record: number) => FoundEntry | null;
  /** Live entries of one total on one day, "2026-12-26" or "12-26": how an answer that gives no number names one. */
  readonly on: (total: number, day: string) => readonly Transaction[];
  readonly open: (id: string) => void;
  readonly debts: readonly Debt[];
  /** Something in the Bin that is not an entry, as it stands now: a plan, an allocation, a limit. Null once it is back. */
  readonly findRemoved: (key: string) => BinItem | null;
  /** Anything in the Bin, opened over the screen: an entry in its own sheet, the rest in the Bin's. */
  readonly openRemoved: (key: string) => void;
  /** All of the Bin and what it is read against, worked out once for every place that asks (`domain/binItems.ts`). */
  readonly bin: { readonly items: readonly BinItem[]; readonly state: BinState; readonly ctx: BinContext };
}

export const EntryPeekContext = createContext<EntryPeek | null>(null);

/** Words with every entry they name made a button. The words themselves are never changed. */
export function RefText({ text }: { text: string }) {
  const peek = useContext(EntryPeekContext);
  if (!peek) return <Figures text={text} />;
  const parts = refParts(text);
  return (
    <>
      {parts.map((p, i) => {
        const found = "record" in p ? peek.find(p.record) : null;
        if (!found) return <Figures key={i} text={p.text} />;
        return (
          <button
            key={i}
            type="button"
            className="fms-ref"
            aria-label={`Open ${entryNumber(found.row)}, ${rowTitle(found.row, peek.debts)}${found.binned ? ", in the bin" : ""}`}
            onClick={() => peek.open(found.row.id)}
          >
            {p.text}
          </button>
        );
      })}
    </>
  );
}

/** One entry as a row to press: what it was on the left, its amount on the right. */
export function EntryRow({ row, debts = [], onOpen, note, about }: { row: Transaction; debts?: readonly Debt[]; onOpen: () => void; note?: string | undefined; /** Why it is listed, in the words of the answer it is in. */ about?: string | undefined }) {
  const title = rowTitle(row, debts);
  const more = [row.item.trim() && row.description.trim() !== title ? row.description.trim() : "", walletPath(row)].filter(Boolean).join(" · ");
  return (
    <button type="button" className="fms-entryrow" onClick={onOpen}>
      <span className="fms-entryrow-what">
        <span className="t-body-strong">{title}</span>
        <span className="t-micro fms-entryrow-more">
          {entryNumber(row)} · {entryDay(row.date)}
          {more ? ` · ${more}` : ""}
        </span>
        {about && (
          <span className="t-micro fms-entryrow-about">
            <Figures text={about} />
          </span>
        )}
        {note && <span className="t-micro fms-entryrow-note">{note}</span>}
      </span>
      <Money value={flowSign(row) === 0 ? row.total : flowSign(row) * row.total} signed={flowSign(row) !== 0} size="s" tone={toneOf(row)} />
      <Icon name="chevronRight" size={16} />
    </button>
  );
}
