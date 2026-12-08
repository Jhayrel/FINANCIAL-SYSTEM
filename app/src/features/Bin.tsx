/**
 * Recycle bin: spec 7.8.
 *
 * Deletes are soft. A transaction stays here until it is restored or the user
 * explicitly, typed-confirmation destroys it: money records are never
 * silently gone.
 *
 * ── The width ─────────────────────────────────────────────────────────────
 *
 * A list of 136 rows capped at 1080px left a third of a 1920px screen empty,
 * and the owner asked for the space to be used. Stretching the rows would put
 * each Restore button a hand's width from the item it restores, so the space
 * goes to what the list could not say: how much of each kind is binned, and
 * what bringing rows back would do to each wallet before you do it.
 *
 * ── The rows (owner, 27 October 2026: "Fix the bin ui more cleaner") ──────
 *
 * Every row carried a green Restore and a red Delete forever, with the amount
 * on a line of its own and the Restore wandering left and right with it: one
 * main button a row, against the style guide's one a region. Now a row is the
 * entry, its amount in one right-aligned column, and on a computer a quiet
 * Restore and a small Delete forever on the same line, lined up down the list.
 * A tap on the entry opens its sheet with everything about it; on a phone that
 * sheet is where the two actions are, side by side, Restore under the thumb,
 * as a Database row's. Deleting forever is a dialog that wants the record
 * number typed, never a box opening inside the list. The type filter is the
 * Database's dropdown chip on a phone.
 */

import { shortDays } from "../domain/covers";
import { useMemo, useState } from "react";

import {
  Alert,
  Button,
  Card,
  EmptyState,
  FlowBadge,
  Money,
  SegmentedControl,
} from "../components/primitives";
import { FilterChip } from "../components/FilterChip";
import { Field, SearchInput, TextInput } from "../components/forms";
import { Sheet } from "../components/Sheet";
import { useConfirm } from "../components/Confirm";
import type { Plan } from "../domain/planner";
import { useMediaQuery } from "./useMediaQuery";
import { binCounts, binOrder, restoreImpact } from "../domain/binView";
import { restoreCheck } from "../domain/restoreCheck";
import { formatMoney } from "../domain/money";
import { matchesSearch, parseSearch } from "../domain/search";
import type { DeletedTransaction, Transaction, TransactionType } from "../domain/types";
import { formatMedium } from "../domain/dates";
import { lineName, monthWords, removedLines, spanWords, type AllocationLine } from "../domain/monthAllocation";
import type { Flow as FlowTone } from "../components/primitives";

const TONE: Record<TransactionType, FlowTone> = {
  Revenue: "revenue",
  Spending: "spending",
  Transfer: "transfer",
  Debt: "debt",
};

const TYPES: readonly TransactionType[] = ["Revenue", "Spending", "Transfer", "Debt"];

type TypeFilter = "all" | TransactionType;

/** A long bin reads a screenful at a time. */
const PAGE = 50;

function binnedOn(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso.slice(0, 10)
    : d.toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" });
}

export function Bin({
  deleted,
  onRestore,
  onRestoreMany,
  onPurge,
  plans = [],
  transactions,
  allocations = [],
  onRestorePlan,
  onRestoreAllocation,
  onBinAgain,
}: {
  deleted: readonly DeletedTransaction[];
  onRestore: (id: string) => void;
  /** Several at once, as one move with one record of it. */
  onRestoreMany?: ((ids: readonly string[]) => void) | undefined;
  /** Absent when the ledger is in Firestore, where nothing can be destroyed. */
  onPurge?: ((id: string) => void) | undefined;
  /** The Planner's plans, so a binned payment says which plan it paid. */
  plans?: readonly Plan[] | undefined;
  /** The ledger as it is, to say what restoring a row would do (`restoreCheck`). */
  transactions?: readonly Transaction[] | undefined;
  /** Every allocation, removed ones too: those removed are listed here to put back (docs/17 A7). */
  allocations?: readonly AllocationLine[] | undefined;
  /** A removed plan put back on the Planner's list. */
  onRestorePlan?: ((plan: Plan) => void) | undefined;
  /** A removed allocation put back; why it could not be, or null. */
  onRestoreAllocation?: ((id: string) => string | null) | undefined;
  /** Entries just restored, moved back to the bin: the undo of a restore. */
  onBinAgain?: ((ids: readonly string[]) => void) | undefined;
}) {
  const phone = useMediaQuery("(max-width: 639px)");
  const [opened, setOpened] = useState<string | null>(null);
  /** What restoring a row would do: an entry like it already there, an account taken below zero. */
  const checksFor = (t: Transaction): string[] => (transactions ? restoreCheck(t, transactions) : []);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set());
  const [query, setQuery] = useState("");
  const [type, setType] = useState<TypeFilter>("all");
  const [limit, setLimit] = useState(PAGE);
  const [refused, setRefused] = useState("");
  /*
   * Everything removed, in one place (owner, 9 November 2026: "how about
   * deletion too how will it work ... where will it go"). Entries are here
   * already; plans and allocations are kept where they were made, and listed
   * here too, each with Put back.
   */
  const removedPlans = useMemo(() => plans.filter((p) => p.status === "removed").sort((a, b) => (b.closedOn ?? "").localeCompare(a.closedOn ?? "")), [plans]);
  const removedAllocations = useMemo(() => removedLines(allocations), [allocations]);

  const counts = useMemo(() => binCounts(deleted), [deleted]);

  const matching = useMemo(() => {
    const terms = parseSearch(query);
    // The last one binned on top (`binOrder`).
    return binOrder(deleted.filter((t) => (type === "all" || t.type === type) && matchesSearch(t, terms)));
  }, [deleted, query, type]);

  const shown = matching.slice(0, limit);
  const filtered = type !== "all" || query.trim() !== "";

  const toggle = (id: string): void =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const chosen = deleted.filter((t) => picked.has(t.id));
  const chosenTotal = chosen.reduce((sum, t) => sum + t.total, 0);
  const allPicked = matching.length > 0 && matching.every((t) => picked.has(t.id));
  const somePicked = matching.some((t) => picked.has(t.id));

  /** What the side panel describes: the rows ticked, or else the rows shown. */
  const impact = restoreImpact(chosen.length > 0 ? chosen : matching);

  const lastBinned = deleted.reduce((latest, t) => (t.deletedAt && t.deletedAt > latest ? t.deletedAt : latest), "");

  const target = deleted.find((d) => d.id === confirming);
  const expected = target ? String(target.recordNumber).padStart(4, "0") : "";
  const open = opened ? deleted.find((d) => d.id === opened) ?? null : null;
  /** The plan a binned entry paid: restoring it marks the plan paid again (docs/16-PLANNER.md, P4.8). */
  const planOf = (id: string): Plan | undefined => plans.find((p) => p.entryIds.includes(id));
  const no = (n: number): string => `#${String(n).padStart(4, "0")}`;

  const filterOptions: { id: TypeFilter; label: string }[] = [
    { id: "all", label: `All ${counts.all.count}` },
    ...TYPES.filter((k) => counts[k].count > 0).map((k) => ({ id: k as TypeFilter, label: `${k} ${counts[k].count}` })),
  ];

  /*
   * Every restore is asked first, one row or many, with what comes back and
   * what it does to each balance: a row's Restore put it straight back in
   * the ledger on one tap, and the owner, 11 November 2026, restored one and
   * binned it again a moment later ("add validation in restoring data ...
   * to avoid accidental clicking"). The Bin offers to undo it after.
   */
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [undo, setUndo] = useState<{ readonly ids: readonly string[]; readonly words: string } | null>(null);
  const movesWords = (rows: readonly Transaction[]): string => {
    const moves = restoreImpact(rows);
    return moves.length === 0
      ? "No balance changes."
      : `${moves.map((m) => `${m.wallet} ${m.change > 0 ? "goes up" : "goes down"} by ${formatMoney(Math.abs(m.change))}`).join("; ")}.`;
  };
  // A plan or an allocation put back holds money again in safe to spend: asked first, as entries are (8 December 2026 review).
  const putBackPlan = async (p: Plan): Promise<void> => {
    const ok = await confirm({ title: `Put the plan ${p.title} back?`, body: `It is open again on the Planner${p.setAside ? ", set aside in safe to spend" : ""}. Remove takes it off again.`, confirmLabel: "Put it back", tone: "normal" });
    if (ok) onRestorePlan?.(p);
  };
  const putBackAllocation = async (l: AllocationLine): Promise<void> => {
    const ok = await confirm({ title: `Put back the ${lineName(l)} allocation?`, body: "It sets money aside again, so safe to spend falls by what it holds. Remove takes it off again.", confirmLabel: "Put it back", tone: "normal" });
    if (ok) setRefused(onRestoreAllocation?.(l.id) ?? "");
  };
  const askRestore = async (rows: readonly DeletedTransaction[]): Promise<void> => {
    if (rows.length === 0) return;
    const one = rows.length === 1 ? rows[0] : undefined;
    const warnings = [...new Set(rows.flatMap((t) => checksFor(t)))];
    const paid = [...new Set(rows.map((t) => planOf(t.id)?.title).filter((x): x is string => Boolean(x)))];
    const ok = await confirm({
      title: one ? `Put ${no(one.recordNumber)} back in the ledger?` : `Put ${rows.length} entries back in the ledger?`,
      body: [
        one
          ? `${one.item || "Uncategorised"}, ${formatMoney(one.total)}, ${shortDays(one)}${one.description ? ` (${one.description.slice(0, 60)})` : ""}.`
          : `${rows.length} entries, ${formatMoney(rows.reduce((sum, t) => sum + t.total, 0))} in all: ${rows.slice(0, 4).map((t) => no(t.recordNumber)).join(", ")}${rows.length > 4 ? `, and ${rows.length - 4} more` : ""}.`,
        `${one ? "It counts" : "They count"} again from ${one ? "its day" : "their days"}: ${movesWords(rows)}`,
        paid.length > 0 ? `${paid.map((t) => `"${t}"`).join(" and ")} ${paid.length === 1 ? "is" : "are"} marked paid again on the Planner.` : "",
        warnings.length > 0 ? `Check first: ${warnings.join(" ")}` : "",
        "Undo is offered right after, and Move to bin on the entry puts it back here any time.",
      ]
        .filter(Boolean)
        .join(" "),
      confirmLabel: warnings.length > 0 ? "Restore anyway" : one ? "Restore it" : `Restore ${rows.length}`,
    });
    if (!ok) return;
    if (one) onRestore(one.id);
    else onRestoreMany?.(rows.map((t) => t.id));
    setUndo({ ids: rows.map((t) => t.id), words: one ? `${no(one.recordNumber)}, ${one.item || "Uncategorised"}, is back in the ledger.` : `${rows.length} entries are back in the ledger.` });
    setPicked(new Set());
    setOpened(null);
  };
  const restoreChosen = (): void => void askRestore(chosen);

  const clearFilters = (): void => {
    setQuery("");
    setType("all");
    setLimit(PAGE);
  };

  return (
    <div className="fms-bin">
      {confirmDialog}
      {undo && (
        <Alert
          status="ok"
          title={undo.words}
          action={
            <>
              {onBinAgain && (
                <Button
                  size="sm"
                  onClick={() => {
                    onBinAgain(undo.ids);
                    setUndo(null);
                  }}
                >
                  Undo: move {undo.ids.length === 1 ? "it" : "them"} back to the bin
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={() => setUndo(null)}>
                Keep
              </Button>
            </>
          }
        >
          {undo.ids.length === 1 ? "It counts in your balances again." : "They count in your balances again."}
        </Alert>
      )}
      <Card page
        title="Recycle bin"
        subtitle="Deleted transactions stay here until you restore them"
        action={
          deleted.length > 0 ? (
            <span className="t-micro fms-badge fms-badge--count">
              {filtered ? `${matching.length} of ${deleted.length}` : `${deleted.length} rows`}
            </span>
          ) : undefined
        }
        padded={false}
      >
        {deleted.length > 0 && (
          <div className="fms-dbtools">
            <SearchInput
              value={query}
              onChange={(v) => {
                setQuery(v);
                setLimit(PAGE);
              }}
              placeholder="Search words, #0442, >1000, P500"
            />
            {phone ? (
              // One dropdown chip on a phone, as the Database and Activity have (style guide 3.14c).
              <div className="fms-dbfilterrow" role="group" aria-label="Filters">
                <FilterChip
                  label="Type"
                  value={type}
                  on={type !== "all"}
                  options={filterOptions.map((o) => ({ id: o.id, label: o.id === "all" ? `All types (${counts.all.count})` : `${o.id} (${counts[o.id].count})` }))}
                  onChange={(id) => {
                    setType(id as TypeFilter);
                    setLimit(PAGE);
                  }}
                />
              </div>
            ) : (
              <SegmentedControl
                options={filterOptions}
                value={type}
                onChange={(id) => {
                  setType(id);
                  setLimit(PAGE);
                }}
                scroll
                label="Type"
              />
            )}
          </div>
        )}

        {onRestoreMany && matching.length > 0 && (
          /*
           * Restoring in bulk needs no confirmation.
           *
           * It puts money records back where they were, which is the
           * direction of this screen that cannot lose anything. Deleting
           * forever still asks, one row at a time, and still wants the
           * record number typed.
           */
          <div className="fms-bulkbar">
            <label className="fms-dbpick t-caption">
              <input
                type="checkbox"
                checked={allPicked}
                ref={(el) => {
                  if (el) el.indeterminate = somePicked && !allPicked;
                }}
                onChange={() =>
                  setPicked((prev) => {
                    const next = new Set(prev);
                    for (const t of matching) {
                      if (allPicked) next.delete(t.id);
                      else next.add(t.id);
                    }
                    return next;
                  })
                }
                aria-label={allPicked ? "Unselect all" : filtered ? "Select every row shown" : "Select everything in the bin"}
              />
              {chosen.length > 0 ? (
                <span className="t-body-strong">
                  {chosen.length} selected
                  <span className="t-caption" style={{ color: "var(--ink-2)" }}>
                    {" "}
                    · {formatMoney(chosenTotal)}
                  </span>
                </span>
              ) : (
                <span style={{ color: "var(--ink-2)" }}>{filtered ? "Select all shown" : "Select all"}</span>
              )}
            </label>
            {chosen.length > 0 && (
              <span className="fms-bulkbar-actions">
                {/* "Clear" read as emptying the bin. It only unticks the rows. */}
                <Button size="sm" onClick={() => setPicked(new Set())}>
                  Unselect
                </Button>
                <Button size="sm" variant="primary" onClick={restoreChosen}>
                  Restore {chosen.length}
                </Button>
              </span>
            )}
          </div>
        )}

        {deleted.length === 0 ? (
          <EmptyState message="Nothing deleted. Anything you delete waits here and can be restored." />
        ) : matching.length === 0 ? (
          <EmptyState
            message={
              query.trim()
                ? `No binned row matches "${query.trim()}". Check the spelling or clear the filters.`
                : `No ${type} rows in the bin.`
            }
            action={<Button onClick={clearFilters}>Clear filters</Button>}
          />
        ) : (
          /* The one part that scrolls on a desktop: the title, search and Select all stay put. */
          <div className="fms-binscroll">
            <ul className="fms-binlist">
              {shown.map((t) => {
                const paidPlan = planOf(t.id);
                return (
                  <li key={t.id} className="fms-binrow">
                    {onRestoreMany && (
                      <label className="fms-dbpick fms-binrow-pick">
                        <input type="checkbox" checked={picked.has(t.id)} onChange={() => toggle(t.id)} aria-label={`Select record ${t.recordNumber}`} />
                      </label>
                    )}
                    <button type="button" className="fms-binrow-main" onClick={() => setOpened(t.id)} aria-label={`${t.item || "Uncategorised"}, ${no(t.recordNumber)}: open its details`}>
                      <span className="fms-binrow-title">
                        <span className="t-body-strong fms-truncate">{t.item || "Uncategorised"}</span>
                        <FlowBadge flow={TONE[t.type]} />
                      </span>
                      <span className="t-caption fms-truncate fms-binrow-desc">{t.description || "No description"}</span>
                      <span className="t-micro fms-binrow-meta">
                        {no(t.recordNumber)} · {shortDays(t)}
                        {t.deletedAt ? ` · binned ${binnedOn(t.deletedAt)}` : ""}
                        {paidPlan ? ` · paid "${paidPlan.title}"` : ""}
                      </span>
                    </button>
                    <span className="fms-binrow-amount">
                      <Money value={t.total} />
                    </span>
                    <span className="fms-binrow-actions">
                      {/* A row with something to say first opens its details, where it is said; the rest come back in one tap. */}
                      <Button size="sm" onClick={() => void askRestore([t])}>
                        Restore
                      </Button>
                      {onPurge && (
                        <Button
                          size="sm"
                          variant="ghost"
                          tone="danger"
                          onClick={() => {
                            setConfirming(t.id);
                            setTyped("");
                          }}
                        >
                          Delete forever
                        </Button>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>

            {matching.length > shown.length && (
              <div className="fms-binmore">
                <span className="t-caption" style={{ color: "var(--ink-3)" }}>
                  Showing {shown.length} of {matching.length}
                </span>
                <Button size="sm" onClick={() => setLimit((n) => n + PAGE)}>
                  Show {Math.min(PAGE, matching.length - shown.length)} more
                </Button>
              </div>
            )}
          </div>
        )}
      </Card>


      {open && !confirming && (
        <Sheet
          title={open.item || "Uncategorised"}
          subtitle={`${no(open.recordNumber)} · ${shortDays(open)}`}
          dialog={!phone}
          onClose={() => setOpened(null)}
          actions={
            <>
              {onPurge && (
                <Button
                  variant="danger"
                  onClick={() => {
                    setConfirming(open.id);
                    setTyped("");
                  }}
                >
                  Delete forever
                </Button>
              )}
              <Button
                variant="primary"
                onClick={() => void askRestore([open])}
              >
                {checksFor(open).length > 0 ? "Restore anyway" : "Restore"}
              </Button>
            </>
          }
        >
          {checksFor(open).length > 0 && (
            <Alert status="warn" title="Check before restoring">
              {checksFor(open).join(" ")}
            </Alert>
          )}
          <dl className="fms-rowfacts">
            <div>
              <dt>Amount</dt>
              <dd>
                <Money value={open.total} />
              </dd>
            </div>
            {open.fee > 0 && (
              <div>
                <dt>Fee</dt>
                <dd>{formatMoney(open.fee)}</dd>
              </div>
            )}
            <div>
              <dt>Type</dt>
              <dd>
                <FlowBadge flow={TONE[open.type]} />
              </dd>
            </div>
            {(open.fromWallet || open.toWallet) && (
              <div>
                <dt>{open.fromWallet && open.toWallet ? "From, to" : open.toWallet ? "Into" : "From"}</dt>
                <dd>{[open.fromWallet, open.toWallet].filter(Boolean).join(" to ")}</dd>
              </div>
            )}
            {open.description.trim() && (
              <div>
                <dt>Description</dt>
                <dd>{open.description}</dd>
              </div>
            )}
            {open.notes.trim() && (
              <div>
                <dt>Notes</dt>
                <dd>{open.notes}</dd>
              </div>
            )}
            {open.deletedAt && (
              <div>
                <dt>Binned</dt>
                <dd>{binnedOn(open.deletedAt)}</dd>
              </div>
            )}
          </dl>
          <p className="t-caption" style={{ margin: 0, color: "var(--ink-2)" }}>
            {planOf(open.id)
              ? `It paid the plan "${planOf(open.id)?.title}". While it is here the plan reads as open again; restoring it marks the plan paid again.`
              : "It counts toward no balance or total while it is here. Restoring puts it back exactly as it was."}
          </p>
        </Sheet>
      )}

      {target && onPurge && (
        <Sheet
          title={`Delete ${no(target.recordNumber)} forever?`}
          subtitle={`${target.item || "Uncategorised"}, ${formatMoney(target.total)}`}
          dialog={!phone}
          onClose={() => setConfirming(null)}
          actions={
            <>
              <Button onClick={() => setConfirming(null)}>Keep it</Button>
              <Button
                variant="danger"
                disabled={typed.trim() !== expected}
                onClick={() => {
                  onPurge(target.id);
                  setConfirming(null);
                  setOpened(null);
                }}
              >
                Delete forever
              </Button>
            </>
          }
        >
          <Alert status="over" title="This cannot be undone">
            It leaves the bin and the ledger for good. Restore puts it back instead.
          </Alert>
          <Field label={`Type ${expected} to confirm`} htmlFor="bin-confirm">
            <TextInput id="bin-confirm" value={typed} onChange={setTyped} placeholder={expected} ariaLabel={`Type ${expected} to confirm`} />
          </Field>
        </Sheet>
      )}

      {/*
        The side panel, always: what was removed elsewhere is here even with
        an empty bin. It scrolls on its own beside the rows on a computer
        (the list is the screen's one other scrolling region), and sits under
        them on a phone. A wrapper round the list's card stopped its rows
        scrolling on a computer (owner, 9 November 2026: "even in recycle bin
        its not working").
      */}
      <aside className="fms-binrail" aria-label="About the bin">
        {deleted.length > 0 && (
          <>
          <Card title="In the bin" subtitle="None of these count toward a balance or a total until restored">
            <ul className="fms-binsum">
              {TYPES.filter((k) => counts[k].count > 0).map((k) => (
                <li key={k}>
                  <span className="fms-binsum-type">
                    <FlowBadge flow={TONE[k]} />
                    <span className="t-caption" style={{ color: "var(--ink-3)" }}>
                      {counts[k].count} {counts[k].count === 1 ? "row" : "rows"}
                    </span>
                  </span>
                  <Money value={counts[k].total} size="s" />
                </li>
              ))}
            </ul>
            {lastBinned && (
              <p className="t-caption" style={{ margin: "var(--space-3) 0 0", color: "var(--ink-3)" }}>
                Last binned {binnedOn(lastBinned)}
              </p>
            )}
          </Card>

          <Card
            title={
              chosen.length > 0
                ? `Restoring ${chosen.length} selected`
                : filtered
                  ? `Restoring the ${matching.length} shown`
                  : "Restoring everything"
            }
            subtitle="How each wallet's balance would change"
          >
            {impact.length === 0 ? (
              <p className="t-caption" style={{ margin: 0, color: "var(--ink-3)" }}>
                No wallet would move.
              </p>
            ) : (
              <ul className="fms-binsum">
                {impact.map((m) => (
                  <li key={m.wallet}>
                    <span className="t-body fms-truncate">{m.wallet}</span>
                    <Money value={m.change} size="s" signed />
                  </li>
                ))}
              </ul>
            )}
            {chosen.length > 0 && onRestoreMany ? (
              <div style={{ marginTop: "var(--space-4)" }}>
                <Button variant="primary" fullWidth onClick={restoreChosen}>
                  Restore {chosen.length}
                </Button>
              </div>
            ) : (
              <p className="t-caption" style={{ margin: "var(--space-3) 0 0", color: "var(--ink-3)" }}>
                Select rows to see what restoring them would change.
              </p>
            )}
          </Card>
          </>
        )}
          <Card
            title="Removed elsewhere"
            subtitle="Plans and allocations removed are kept where they were made, and listed here to put back"
          >
            {refused && (
              <p className="t-caption fms-note-over" role="alert" style={{ marginTop: 0 }}>
                {refused}
              </p>
            )}
            {removedPlans.length === 0 && removedAllocations.length === 0 ? (
              <p className="t-caption" style={{ margin: 0, color: "var(--ink-2)" }}>
                No plan or allocation is removed. A plan removed on the Planner, or an allocation removed on Budget, shows here and there, with Put back.
              </p>
            ) : (
              <ul className="fms-alloc-removedlist">
                {removedPlans.map((p) => (
                  <li key={p.id} className="fms-alloc-removedrow">
                    <span className="t-caption" style={{ color: "var(--ink-2)" }}>
                      Plan: {p.title}, {formatMoney(p.amount)}
                      {p.closedOn ? `, removed ${formatMedium(p.closedOn)}` : ""}
                      {p.reason ? ` (${p.reason})` : ""}
                    </span>
                    {onRestorePlan && (
                      <button type="button" className="t-caption fms-linkbtn" onClick={() => void putBackPlan(p)} aria-label={`Put the plan ${p.title} back`}>
                        Put back
                      </button>
                    )}
                  </li>
                ))}
                {removedAllocations.map((l) => (
                  <li key={l.id} className="fms-alloc-removedrow">
                    <span className="t-caption" style={{ color: "var(--ink-2)" }}>
                      Allocation: {lineName(l)}, {formatMoney(l.amount)}, {l.repeat ? spanWords({ ...l, stoppedFrom: undefined }) : monthWords(l.month)}
                      {l.removedOn ? `, removed ${formatMedium(l.removedOn)}` : l.stoppedFrom ? `, stopped from ${monthWords(l.stoppedFrom)}` : ""}
                    </span>
                    {onRestoreAllocation && (
                      <button type="button" className="t-caption fms-linkbtn" onClick={() => void putBackAllocation(l)} aria-label={`Put back the ${lineName(l)} allocation`}>
                        Put back
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <p className="t-caption" style={{ margin: "var(--space-3) 0 0", color: "var(--ink-3)" }}>
              Accounts, goals and debts are archived, never removed, with their history: reopen them in Settings. A category taken off a list while entries still use it is under On no list in Settings, to put back. A budget changed by mistake has Undo the last change on Budget.
            </p>
          </Card>
      </aside>
    </div>
  );
}
