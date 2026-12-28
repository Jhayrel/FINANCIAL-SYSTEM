/**
 * One entry, opened: everything it holds and everything that can be done
 * with it. From the bottom of a phone, in the middle of a computer.
 *
 * It was the Database's own, and the chat had only an Edit button beside a
 * line of text. The owner, 22 December 2026: "when I ask for showing entry
 * or a entry number or any entry i want it to have ui that is clickable
 * too". One sheet for both now, so an entry opened from an answer offers
 * what it offers in the Database, and `EntryPeekProvider` puts it over
 * every screen.
 *
 * Nothing here saves an entry. Edit and Repeat open the form, which saves on
 * Save; Move to bin asks first, and the bin brings it back. A plan, an
 * allocation or a limit in the Bin opens the same way, in the Bin's own sheet
 * (`BinParts.tsx`), so the chat and the Bin show one thing for it.
 */

import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";

import { EntryPeekContext, EntryRow, type EntryPeek, type FoundEntry } from "../components/EntryRefs";
import { useConfirm } from "../components/Confirm";
import { Icon } from "../components/Icon";
import { Button, FlowBadge, Money, type Flow as FlowTone } from "../components/primitives";
import { Sheet } from "../components/Sheet";
import { copiesFor } from "../domain/copyEntry";
import { coverWords } from "../domain/covers";
import { entryDay } from "../domain/ledgerList";
import type { Debt } from "../domain/debt";
import { ON_BEHALF } from "../domain/debtWords";
import { notEditable } from "../domain/entry";
import { besideOthers, planPaidWith, savedWith } from "../domain/entryStory";
import type { BinContext, BinItem, BinState } from "../domain/binItems";
import { localDay } from "../domain/dates";
import { binQuestion, entryNumber, flowSign, rowTitle, toneOf, walletPath } from "../domain/entryWords";
import { checkIntegrity } from "../domain/integrity";
import { formatMoney } from "../domain/money";
import type { Plan } from "../domain/planner";
import { explainFlag, type FlagExplained } from "../domain/reviewExplain";
import { mainOfPair } from "../domain/entryRefs";
import type { DeletedTransaction, ReferenceLists, Transaction, TransactionType } from "../domain/types";
import { BinSheet, type BinPlace } from "./BinParts";
import { useMediaQuery } from "./useMediaQuery";

const TONE: Record<TransactionType, FlowTone> = { Revenue: "revenue", Spending: "spending", Transfer: "transfer", Debt: "debt" };

/** The words that find an entry's others on the Database: its item, quoted so two words stay one name. */
const likeWords = (t: Transaction): string => {
  const item = t.item.trim();
  return item ? (item.includes(" ") ? `"${item}"` : item) : "";
};

function Fact({ label, children, long = false }: { label: string; children: ReactNode; long?: boolean }) {
  return (
    <div className={long ? "fms-rowfacts-long" : undefined}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export function EntrySheet({
  row,
  transactions,
  debts = [],
  plans = [],
  dialog,
  over = false,
  binned = false,
  flagged = null,
  onClose,
  onOpen,
  onEdit,
  onDelete,
  onRestore,
  onPurge,
  onKeep,
  onRepeat,
  onLike,
  onAsk,
  onPick,
}: {
  row: Transaction;
  transactions: readonly Transaction[];
  debts?: readonly Debt[];
  plans?: readonly Plan[];
  /** In the middle of a computer's screen, not along its bottom edge. */
  dialog: boolean;
  /** Above the floating chat, when it was opened from there. */
  over?: boolean;
  binned?: boolean;
  /** What the app's checks found on it, when they found something. */
  flagged?: FlagExplained | null;
  onClose: () => void;
  /** Another entry this one was saved with, opened in its place. */
  onOpen: (row: Transaction) => void;
  onEdit?: ((row: Transaction) => void) | undefined;
  onDelete?: ((row: Transaction) => void) | undefined;
  onRestore?: ((row: Transaction) => void) | undefined;
  /** Destroys one in the Bin for good. Absent when the ledger is in Firestore, where nothing can be destroyed. */
  onPurge?: ((row: Transaction) => void) | undefined;
  onKeep?: ((rows: readonly Transaction[]) => void) | undefined;
  onRepeat?: ((row: Transaction) => void) | undefined;
  onLike?: ((words: string) => void) | undefined;
  onAsk?: ((row: Transaction) => void) | undefined;
  onPick?: ((row: Transaction) => void) | undefined;
}) {
  const behalf = row.type === "Debt" && debts.some((d) => d.id === row.debtId && d.form === "pass-through");
  const locked = notEditable(row);
  const editable = !binned && !locked && onEdit;
  const keepable = !binned && flagged && flagged.kept.length > 0 && onKeep;
  const plan = planPaidWith(row, plans);
  const binnedAt = binned ? ((row as DeletedTransaction).deletedAt ?? "") : "";
  const beside = useMemo(() => savedWith(row, transactions), [row, transactions]);
  const story = useMemo(() => (binned ? "" : besideOthers(row, transactions)), [binned, row, transactions]);
  const like = likeWords(row);
  const repeats = !binned && onRepeat && copiesFor({ of: { record: row.recordNumber }, date: row.date, amount: null }, transactions).drafts.length === 1;

  /** Closed first, then done: what follows (the form, the question before the bin) takes the screen. */
  const then = (run: ((t: Transaction) => void) | undefined) => (): void => {
    onClose();
    run?.(row);
  };
  const edit = editable ? (
    <Button variant={keepable ? "secondary" : "primary"} onClick={then(onEdit)}>
      {flagged ? "Edit to fix it" : "Edit"}
    </Button>
  ) : null;
  const bin = !binned && onDelete ? (
    <Button variant="danger" onClick={then(onDelete)}>
      Move to bin
    </Button>
  ) : null;
  const actions = binned ? (
    (onRestore || onPurge) && (
      <>
        {onPurge && (
          <Button variant="danger" onClick={then(onPurge)}>
            Delete forever
          </Button>
        )}
        {onRestore && (
          <Button variant="primary" onClick={then(onRestore)}>
            Restore
          </Button>
        )}
      </>
    )
  ) : keepable ? (
    // A flagged row: fix it, or keep it as it is, under the thumb (26 October 2026).
    <>
      {edit}
      <Button
        variant="primary"
        onClick={() => {
          onClose();
          onKeep(flagged.kept);
        }}
      >
        {flagged.kept.length > 1 ? `Keep these ${flagged.kept.length}` : "Keep as it is"}
      </Button>
    </>
  ) : (
    (bin || edit) && (
      <>
        {bin}
        {edit}
      </>
    )
  );

  return (
    <Sheet
      dialog={dialog}
      over={over}
      title={rowTitle(row, debts)}
      subtitle={`${entryNumber(row)} · ${entryDay(row.date)}${row.coversTo && row.coversTo > row.date ? ` to ${entryDay(row.coversTo)}` : ""}${binned ? " · in the bin" : ""}`}
      onClose={onClose}
      actions={actions || undefined}
    >
      {flagged && !binned && (
        <div className="fms-review">
          {flagged.problems.map((p) => (
            <section key={p.what} className="fms-review-part">
              <h3 className="t-label">What was noticed</h3>
              <p className="t-body">{p.what}</p>
              <p className="t-caption fms-review-why">Why it matters: {p.why}</p>
            </section>
          ))}
          <section className="fms-review-part">
            <h3 className="t-label">If you fix it</h3>
            <p className="t-caption">
              {flagged.fix}
              {editable ? " Edit opens it in the form, which shows what saving moves before you save." : ""}
            </p>
          </section>
          <section className="fms-review-part fms-review-keep">
            <h3 className="t-label">If you keep it as it is</h3>
            <p className="t-caption">{flagged.keep}</p>
          </section>
        </div>
      )}

      <dl className="fms-rowfacts">
        <Fact label="Amount">
          <Money value={flowSign(row) === 0 ? row.total : flowSign(row) * row.total} signed={flowSign(row) !== 0} tone={toneOf(row)} />
        </Fact>
        {row.fee > 0 && (
          <Fact label="Fee, in the amount above">
            <Money value={row.fee} size="s" />
          </Fact>
        )}
        {row.coversTo && row.coversTo > row.date && <Fact label="Days">{coverWords(row)}</Fact>}
        <Fact label="Type">
          <FlowBadge flow={TONE[row.type]} label={behalf ? ON_BEHALF : undefined} />
        </Fact>
        {walletPath(row) && <Fact label={row.fromWallet && row.toWallet ? "From, to" : row.toWallet ? "Into" : "From"}>{walletPath(row)}</Fact>}
        {row.category.trim() && <Fact label="Category">{row.category}</Fact>}
        {row.description.trim() && <Fact label="Description">{row.description}</Fact>}
        {row.status.trim() && <Fact label="Status">{row.status}</Fact>}
        {plan && <Fact label={binned ? "Paid the plan" : "Pays the plan"}>{plan.title}</Fact>}
        {binnedAt && <Fact label="Removed">{entryDay(localDay(binnedAt))}</Fact>}
        {row.notes.trim() && (
          <Fact label="Notes" long={row.notes.trim().length > 40}>
            {row.notes}
          </Fact>
        )}
      </dl>

      {story && <p className="t-caption fms-entrystory">{story}</p>}
      {locked && !binned && <p className="t-caption fms-entrystory">{locked}</p>}
      {binned && (
        <p className="t-caption fms-entrystory">
          It counts in no balance and no total while it is here{plan ? `, and "${plan.title}" reads as not ${row.type === "Transfer" ? "moved" : "paid"} by it` : ""}.
        </p>
      )}

      {beside.length > 0 && (
        <section className="fms-entrybeside" aria-label="Saved with it">
          <h3 className="t-label">Saved with it</h3>
          {beside.map((t) => (
            <EntryRow key={t.id} row={t} debts={debts} onOpen={() => onOpen(t)} />
          ))}
        </section>
      )}

      {!binned && (repeats || (onLike && like) || onAsk || onPick || (keepable && onDelete)) && (
        <div className="fms-entrymore">
          {repeats && (
            <Button size="sm" iconLeft={<Icon name="add" size={16} />} onClick={then(onRepeat)}>
              Add again today
            </Button>
          )}
          {onLike && like && (
            <Button
              size="sm"
              iconLeft={<Icon name="search" size={16} />}
              onClick={() => {
                onClose();
                onLike(like);
              }}
            >
              Others like it
            </Button>
          )}
          {onAsk && (
            <Button size="sm" iconLeft={<Icon name="ai" size={16} />} onClick={then(onAsk)}>
              Ask about it
            </Button>
          )}
          {onPick && (
            <Button size="sm" onClick={then(onPick)}>
              Pick this and others
            </Button>
          )}
          {keepable && onDelete && (
            <Button size="sm" tone="danger" onClick={then(onDelete)}>
              Move to bin
            </Button>
          )}
        </div>
      )}
    </Sheet>
  );
}

/**
 * The finder and the sheet, for everything inside it.
 *
 * The number is looked up in the ledger as it is now, then in the bin, so an
 * old answer opens the entry as it stands today. A number two entries share
 * opens neither: guessing between them would show the wrong money.
 */
export function EntryPeekProvider({
  children,
  transactions,
  deleted,
  debts,
  plans,
  reference,
  asOf,
  bin,
  onEdit,
  onDelete,
  onRestore,
  onPurge,
  onGo,
  onKeep,
  onRepeat,
  onLike,
  onAsk,
}: {
  children: ReactNode;
  transactions: readonly Transaction[];
  deleted: readonly DeletedTransaction[];
  debts: readonly Debt[];
  plans: readonly Plan[];
  reference: Pick<ReferenceLists, "wallets" | "savings">;
  asOf: string;
  /** Everything in the Bin and what it is read against (`domain/binItems.ts`). */
  bin: { readonly items: readonly BinItem[]; readonly state: BinState; readonly ctx: BinContext };
  onEdit: (row: Transaction) => void;
  onDelete: (id: string) => void;
  /** Asks first, with what restoring does (App, `askRestore`). */
  onRestore: (keys: readonly string[]) => void;
  onPurge?: ((id: string) => void) | undefined;
  /** To where something that cannot come back is put right. */
  onGo: (place: BinPlace) => void;
  onKeep: (rows: readonly Transaction[]) => void;
  onRepeat: (row: Transaction) => void;
  onLike: (words: string) => void;
  onAsk?: ((row: Transaction) => void) | undefined;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const phone = useMediaQuery("(max-width: 639px)");
  const { confirm, dialog } = useConfirm();

  const ledger = useRef({ transactions, deleted });
  ledger.current = { transactions, deleted };
  const byNumber = useMemo(() => {
    const map = new Map<number, FoundEntry | null>();
    // A payment on credit and its fee share a number: the number opens the payment. Two entries that are not one open nothing.
    for (const row of transactions) {
      const was = map.get(row.recordNumber);
      const main = was === undefined ? row : was === null ? null : mainOfPair(was.row, row);
      map.set(row.recordNumber, main ? { row: main, binned: false } : null);
    }
    const binnedHere = new Map<number, FoundEntry | null>();
    for (const row of deleted) if (!map.has(row.recordNumber)) binnedHere.set(row.recordNumber, binnedHere.has(row.recordNumber) ? null : { row, binned: true });
    for (const [n, f] of binnedHere) map.set(n, f);
    return map;
  }, [transactions, deleted]);

  // By total, made the first time an answer asks: most screens never do.
  const byTotal = useMemo(() => {
    let map: Map<number, Transaction[]> | null = null;
    return (total: number): readonly Transaction[] => {
      if (!map) {
        map = new Map();
        for (const t of transactions) map.set(t.total, [...(map.get(t.total) ?? []), t]);
      }
      return map.get(total) ?? [];
    };
  }, [transactions]);
  const on = useCallback(
    (total: number, day: string): readonly Transaction[] => {
      const all = byTotal(total).filter((t) => t.date.endsWith(day));
      const newest = all.reduce((y, t) => (t.date > y ? t.date : y), "");
      return all.filter((t) => t.date === newest).sort((a, b) => a.recordNumber - b.recordNumber);
    },
    [byTotal],
  );

  const open = useCallback((id: string) => setOpenId(id), []);
  const [removedKey, setRemovedKey] = useState<string | null>(null);
  const byKey = useMemo(() => new Map(bin.items.map((i) => [i.key, i] as const)), [bin.items]);
  const openRemoved = useCallback((key: string) => {
    if (key.startsWith("entry:")) setOpenId(key.slice("entry:".length));
    else setRemovedKey(key);
  }, []);
  const peek = useMemo<EntryPeek>(
    () => ({ find: (n) => byNumber.get(n) ?? null, on, open, debts, findRemoved: (key) => byKey.get(key) ?? null, openRemoved, bin: { items: bin.items, state: bin.state, ctx: bin.ctx } }),
    [byNumber, on, open, debts, byKey, openRemoved, bin.items, bin.state, bin.ctx],
  );
  const removed = removedKey ? (byKey.get(removedKey) ?? null) : null;

  const live = openId ? transactions.find((t) => t.id === openId) : undefined;
  const inBin = openId && !live ? deleted.find((t) => t.id === openId) : undefined;
  const row = live ?? inBin;
  // The checks read the whole ledger, so they run for the entry open and never for every number on screen.
  const flagged = useMemo(() => {
    if (!live) return null;
    const lists = { wallets: [...reference.wallets, ...reference.savings] };
    const issues = checkIntegrity(transactions, lists).filter((i) => i.severity !== "info" && i.ids.includes(live.id));
    return issues.length > 0 ? explainFlag(live, issues, transactions, { ...lists, asOf }) : null;
  }, [live, transactions, reference, asOf]);

  const askDelete = async (t: Transaction): Promise<void> => {
    const ok = await confirm({ ...binQuestion(t, ledger.current.transactions, debts), confirmLabel: "Move to bin", tone: "danger" });
    if (ok) onDelete(t.id);
  };
  /** The number typed first: this is the one thing here that cannot be undone. */
  const askPurge = async (t: Transaction): Promise<void> => {
    const ok = await confirm({
      title: `Delete ${entryNumber(t)} forever?`,
      body: `${rowTitle(t, debts)}, ${formatMoney(t.total)}, ${entryDay(t.date)}. It leaves the bin and the ledger for good, and nothing brings it back.`,
      confirmLabel: "Delete forever",
      tone: "danger",
      typeToConfirm: entryNumber(t).slice(1),
    });
    if (ok) onPurge?.(t.id);
  };

  return (
    <EntryPeekContext.Provider value={peek}>
      {children}
      {dialog}
      {row && (
        <EntrySheet
          row={row}
          transactions={transactions}
          debts={debts}
          plans={plans}
          dialog={!phone}
          over
          binned={!live}
          flagged={flagged}
          onClose={() => setOpenId(null)}
          onOpen={(t) => setOpenId(t.id)}
          onEdit={onEdit}
          onDelete={(t) => void askDelete(t)}
          onRestore={(t) => onRestore([`entry:${t.id}`])}
          onPurge={onPurge ? (t) => void askPurge(t) : undefined}
          onKeep={onKeep}
          onRepeat={onRepeat}
          onLike={onLike}
          onAsk={onAsk}
        />
      )}
      {removed && !row && (
        <BinSheet item={removed} state={bin.state} ctx={bin.ctx} dialog={!phone} over onClose={() => setRemovedKey(null)} onRestore={onRestore} onGo={onGo} />
      )}
    </EntryPeekContext.Provider>
  );
}

/** "₱150.00 Water, Aug 2" for the assistant's box, so what is asked about is readable, not only a number. */
export const askingAbout = (t: Transaction, debts: readonly Debt[]): string => `About ${entryNumber(t)} (${rowTitle(t, debts)}, ${formatMoney(t.total)}, ${entryDay(t.date)}): `;
