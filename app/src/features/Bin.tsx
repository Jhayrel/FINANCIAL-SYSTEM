/**
 * The Bin: everything removed, in one place (spec 7.8).
 *
 * The owner, 22 December 2026, of a Bin that listed entries and named the
 * plans and allocations at its side: "can you put all things removed or
 * deleted here like sections like planner etc so all bin is here". So
 * entries, plans, allocations, limits and a month's budget are one list here
 * (`domain/binItems.ts`), in sections named by the screens they come from,
 * each row the same: what it is, what it was for, when it was removed, its
 * amount and Restore. Accounts, goals, debts and categories are archived in
 * Settings, never removed, and stay there.
 *
 * ── The rows ──────────────────────────────────────────────────────────────
 *
 * A press on a row opens it, with everything about it (an entry in the sheet
 * it opens in everywhere). Restore asks first, with what it does to each
 * balance and to safe to spend, and the notice after offers Undo (owner,
 * 11 November 2026: "add validation in restoring data ... to avoid
 * accidental clicking"). Several are picked and restored together, whatever
 * they are, as one move.
 *
 * ── The width ─────────────────────────────────────────────────────────────
 *
 * From 1280px the space beside the list says what the list cannot: how much
 * of each kind is here, and what bringing it back would do to each balance.
 * Narrower, the question says it, and the list has the screen.
 */

import { useContext, useEffect, useMemo, useState } from "react";

import { Button, Card, EmptyState, Money, Tabs } from "../components/primitives";
import { EntryPeekContext } from "../components/EntryRefs";
import { FilterChip } from "../components/FilterChip";
import { SearchInput } from "../components/forms";
import {
  allOf,
  BIN_KIND,
  BIN_SECTIONS,
  countWords,
  matchesBin,
  nameOf,
  restoreEffect,
  restoreItems,
  safeNow,
  type BinContext,
  type BinItem,
  type BinSection,
  type BinState,
} from "../domain/binItems";
import { localDay } from "../domain/dates";
import { entryDay } from "../domain/ledgerList";
import { formatMoney, type Centavos } from "../domain/money";
import { parseSearch } from "../domain/search";
import type { TransactionType } from "../domain/types";
import { BinPill } from "./BinParts";

type Tab = "all" | BinSection;

/** A long list reads a screenful at a time. */
const PAGE = 50;
/** How many of each section All shows, when more than one has something. */
const NEWEST = 5;

const TYPES: readonly TransactionType[] = ["Revenue", "Spending", "Transfer", "Debt"];

/** What the one filter narrows by: an entry's type, or which of Budget's things it is. */
const kindOf = (i: BinItem): string => (i.kind === "entry" ? i.entry.type : BIN_KIND[i.kind]);
const PLURAL: Readonly<Record<string, string>> = { Allocation: "Allocations", Limit: "Limits", Budget: "Budgets" };

/** What comes to an empty section, and the screen it comes from. */
const EMPTY: Readonly<Record<BinSection, { readonly words: string; readonly open: string }>> = {
  entries: { words: "No entry is in the bin. One you delete waits here until you restore it.", open: "Open Database" },
  planner: { words: "No plan is in the bin. One you remove on the Planner waits here until you restore it.", open: "Open Planner" },
  budget: { words: "Nothing from Budget is in the bin. An allocation or a limit you remove waits here until you restore it.", open: "Open Budget" },
};

export function Bin({
  items,
  state,
  ctx,
  focus,
  onRestore,
  onOpenScreen,
}: {
  /** Everything in the Bin (`binItems`), worked out once for every place that reads it. */
  items: readonly BinItem[];
  state: BinState;
  ctx: BinContext;
  /** The section, and the thing in it, another screen sent the owner to. */
  focus?: { readonly section: BinSection; readonly key?: string | undefined; readonly at: number } | null | undefined;
  /** Asks first, with what it does, then restores them all in one move. */
  onRestore: (keys: readonly string[]) => void;
  onOpenScreen: (section: BinSection) => void;
}) {
  const peek = useContext(EntryPeekContext);
  const [tab, setTab] = useState<Tab>("all");
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("all");
  const [limit, setLimit] = useState(PAGE);
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set());

  const focusAt = focus?.at ?? 0;
  useEffect(() => {
    if (!focus) return;
    setTab(focus.section);
    setQuery("");
    setKind("all");
    if (focus.key) peek?.openRemoved(focus.key);
    // Once per press: what is in the Bin changing after it must not open it again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusAt]);

  const terms = useMemo(() => parseSearch(query), [query]);
  const found = useMemo(() => items.filter((i) => matchesBin(i, terms)), [items, terms]);
  const inTab = useMemo(() => (tab === "all" ? found : found.filter((i) => i.section === tab)), [found, tab]);
  const kinds = useMemo(() => {
    const counts = new Map<string, number>();
    if (tab !== "all") for (const i of inTab) counts.set(kindOf(i), (counts.get(kindOf(i)) ?? 0) + 1);
    return counts;
  }, [inTab, tab]);
  // A kind that has none left (its last one restored) filters nothing out.
  const by = kinds.has(kind) ? kind : "all";
  const matching = useMemo(() => (by === "all" ? inTab : inTab.filter((i) => kindOf(i) === by)), [inTab, by]);
  const searching = query.trim() !== "";
  const narrowed = searching || by !== "all" || tab !== "all";

  const sections = BIN_SECTIONS.map((s) => ({ ...s, items: matching.filter((i) => i.section === s.id) })).filter((s) => s.items.length > 0);
  /** Under headings only when there is more than one section to tell apart. */
  const grouped = sections.length > 1;

  const chosen = useMemo(() => items.filter((i) => picked.has(i.key)), [items, picked]);
  const allPicked = matching.length > 0 && matching.every((i) => picked.has(i.key));
  const somePicked = matching.some((i) => picked.has(i.key));
  // A sum only of entries: a plan's price and a limit are not money that moved.
  const sum = chosen.length > 0 && chosen.every((i) => i.kind === "entry") ? chosen.reduce((t, i) => t + i.amount, 0) : null;

  const toggle = (key: string): void =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  const show = (next: Tab): void => {
    setTab(next);
    setKind("all");
    setLimit(PAGE);
  };
  const clear = (): void => {
    setQuery("");
    setKind("all");
    setLimit(PAGE);
  };

  const kindOptions = [
    { id: "all", label: tab === "entries" ? `All types (${inTab.length})` : `Everything (${inTab.length})` },
    ...(tab === "entries" ? TYPES.map(String) : ["Allocation", "Limit", "Budget"]).filter((k) => kinds.has(k)).map((k) => ({ id: k, label: `${PLURAL[k] ?? k} (${kinds.get(k)})` })),
  ];

  const row = (i: BinItem): React.ReactNode => {
    const paid = i.kind === "entry" ? state.plans.find((p) => p.entryIds.includes(i.entry.id)) : undefined;
    const meta = [i.about, i.removedWords, i.why, paid ? `paid "${paid.title}"` : ""].filter(Boolean);
    return (
      <li key={i.key} className="fms-binrow">
        <label className="fms-dbpick fms-binrow-pick">
          <input type="checkbox" checked={picked.has(i.key)} onChange={() => toggle(i.key)} aria-label={`Select ${nameOf(i)}`} />
        </label>
        <button type="button" className="fms-binrow-main" onClick={() => peek?.openRemoved(i.key)} aria-label={`${nameOf(i)}: open its details`}>
          <span className="fms-binrow-title">
            <span className="t-body-strong fms-truncate">{i.title}</span>
            <BinPill item={i} debts={ctx.debts} />
          </span>
          {i.detail && <span className="t-caption fms-truncate fms-binrow-desc">{i.detail}</span>}
          <span className="t-micro fms-binrow-meta">
            {meta.map((words, n) => (
              <span key={n}>
                {n > 0 && " · "}
                <span className="fms-binrow-fact">{words}</span>
              </span>
            ))}
          </span>
        </button>
        <span className="fms-binrow-amount">
          <Money value={i.amount} />
        </span>
        <span className="fms-binrow-actions">
          <Button size="sm" onClick={() => onRestore([i.key])} aria-label={`Restore ${nameOf(i)}`}>
            Restore
          </Button>
        </span>
      </li>
    );
  };

  const listed = grouped ? [] : matching.slice(0, limit);

  return (
    <div className="fms-bin">
      <Card page title="Everything removed" subtitle="It waits here until you restore it" padded={false}>
        {items.length === 0 ? (
          <EmptyState message="The bin is empty. An entry, a plan, an allocation or a limit you remove waits here, and Restore puts it back." />
        ) : (
          <>
            <div className="fms-bintabs">
              <Tabs
                tabs={[{ id: "all" as Tab, label: "All", count: found.length }, ...BIN_SECTIONS.map((s) => ({ id: s.id as Tab, label: s.label, count: found.filter((i) => i.section === s.id).length }))]}
                value={tab}
                onChange={show}
              />
            </div>

            <div className="fms-dbtools">
              <SearchInput
                value={query}
                onChange={(v) => {
                  setQuery(v);
                  setLimit(PAGE);
                }}
                placeholder="Search words, #0442, >1000"
              />
              {(kinds.size > 1 || by !== "all") && (
                <div className="fms-dbfilterrow" role="group" aria-label="Filters">
                  <FilterChip
                    label="Type"
                    value={by}
                    on={by !== "all"}
                    options={kindOptions}
                    onChange={(id) => {
                      setKind(id);
                      setLimit(PAGE);
                    }}
                  />
                </div>
              )}
            </div>

            {matching.length > 0 && (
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
                        for (const i of matching) {
                          if (allPicked) next.delete(i.key);
                          else next.add(i.key);
                        }
                        return next;
                      })
                    }
                  />
                  {chosen.length > 0 ? (
                    <span className="t-body-strong">
                      {chosen.length} selected
                      {sum !== null && <span className="t-caption fms-binpicked-sum"> · {formatMoney(sum)}</span>}
                    </span>
                  ) : (
                    <span className="fms-binpicked-sum">Select all {matching.length}</span>
                  )}
                </label>
                {chosen.length > 0 && (
                  <span className="fms-bulkbar-actions">
                    {/* "Clear" read as emptying the bin. It only unticks the rows. */}
                    <Button size="sm" onClick={() => setPicked(new Set())}>
                      Unselect
                    </Button>
                    <Button size="sm" variant="primary" onClick={() => onRestore(chosen.map((i) => i.key))}>
                      Restore {chosen.length}
                    </Button>
                  </span>
                )}
              </div>
            )}

            {matching.length === 0 ? (
              searching || by !== "all" ? (
                <EmptyState
                  message={searching ? `Nothing here matches "${query.trim()}". Check the spelling, or clear the search.` : "Nothing of that type is here."}
                  action={<Button onClick={clear}>{searching ? "Clear the search" : "Show all"}</Button>}
                />
              ) : tab !== "all" ? (
                <EmptyState message={EMPTY[tab].words} action={<Button onClick={() => onOpenScreen(tab)}>{EMPTY[tab].open}</Button>} />
              ) : null
            ) : (
              /* The one part that scrolls on a computer: the tabs, the search and Select all stay put. */
              <div className="fms-binscroll">
                {grouped
                  ? sections.map((s) => {
                      const first = s.items.slice(0, searching ? PAGE : NEWEST);
                      return (
                        <section key={s.id} aria-label={s.label} className="fms-bingroup">
                          <h3 className="t-micro fms-plangroup fms-bingroup-title">
                            <span>
                              {s.label}
                              <span className="fms-plangroup-count"> · {s.items.length}</span>
                            </span>
                          </h3>
                          <ul className="fms-binlist">{first.map(row)}</ul>
                          {s.items.length > first.length && (
                            <div className="fms-binmore">
                              <span className="t-caption">
                                {first.length} of {s.items.length}, the last removed first
                              </span>
                              <Button size="sm" onClick={() => show(s.id)}>
                                Show all {s.items.length}
                              </Button>
                            </div>
                          )}
                        </section>
                      );
                    })
                  : (
                      <>
                        <ul className="fms-binlist">{listed.map(row)}</ul>
                        {matching.length > listed.length && (
                          <div className="fms-binmore">
                            <span className="t-caption">
                              {listed.length} of {matching.length}
                            </span>
                            <Button size="sm" onClick={() => setLimit((n) => n + PAGE)}>
                              Show {Math.min(PAGE, matching.length - listed.length)} more
                            </Button>
                          </div>
                        )}
                      </>
                    )}
                <p className="t-caption fms-binfoot">Accounts, goals and debts are archived with their history, not removed: reopen them in Settings.</p>
              </div>
            )}
          </>
        )}
      </Card>

      {items.length > 0 && (
        <aside className="fms-binrail" aria-label="About the bin">
          <Summary items={items} />
          <IfRestored
            keys={(chosen.length > 0 ? chosen : matching).map((i) => i.key)}
            title={chosen.length > 0 ? `If you restore ${chosen.length === 1 ? "it" : `these ${chosen.length}`}` : narrowed ? `If you restore the ${matching.length} shown` : "If you restore everything"}
            state={state}
            ctx={ctx}
            onRestore={chosen.length > 0 ? () => onRestore(chosen.map((i) => i.key)) : undefined}
          />
        </aside>
      )}
    </div>
  );
}

/** How much of each kind is here. */
function Summary({ items }: { items: readonly BinItem[] }) {
  const last = items.reduce((day, i) => (i.removedAt && localDay(i.removedAt) > day ? localDay(i.removedAt) : day), "");
  const of = (kind: BinItem["kind"]): readonly BinItem[] => items.filter((i) => i.kind === kind);
  const groups = [
    ...TYPES.map((t) => ({ name: t as string, items: items.filter((i) => i.kind === "entry" && i.entry.type === t) })),
    { name: "Plans", items: of("plan") },
    { name: "Allocations", items: of("allocation") },
  ].filter((g) => g.items.length > 0);
  // A limit and a month's budget are a figure for each month, not one amount, so they are counted and never summed.
  const counted = items.filter((i) => i.kind === "limit" || i.kind === "budget");
  return (
    <Card title="In the bin" subtitle={last ? `Last removed ${entryDay(last)}` : "None of it counts until it is restored"}>
      {groups.length > 0 && (
        <ul className="fms-binsum">
          {groups.map((g) => (
            <li key={g.name}>
              <span className="fms-binsum-type">
                <span className="t-body">{g.name}</span>
                <span className="t-caption fms-binsum-count">{g.items.length}</span>
              </span>
              <Money value={g.items.reduce((t, i) => t + i.amount, 0)} size="s" />
            </li>
          ))}
        </ul>
      )}
      {counted.length > 0 && (
        <p className={`t-caption ${groups.length > 0 ? "fms-binrail-foot" : "fms-binrail-none"}`}>
          {groups.length > 0 ? "Also " : ""}
          {countWords(counted)}, {counted.length === 1 ? "which holds" : "which hold"} no money.
        </p>
      )}
    </Card>
  );
}

/** Which ones cannot come back, named while they fit a line or two: a count alone left the owner opening every row to find them. */
function refusedWords(items: readonly BinItem[]): string {
  const said = items.length <= 3 ? allOf(items.map(nameOf)) : `${items.slice(0, 2).map(nameOf).join(", ")} and ${items.length - 2} more`;
  return said.charAt(0).toUpperCase() + said.slice(1);
}

/** What bringing them back does to each balance and to safe to spend. */
function IfRestored({ keys, title, state, ctx, onRestore }: { keys: readonly string[]; title: string; state: BinState; ctx: BinContext; onRestore?: (() => void) | undefined }) {
  const before = useMemo<Centavos | null>(() => safeNow(state, ctx), [state, ctx]);
  const id = keys.join("\n");
  const { done, effect } = useMemo(() => {
    const restored = restoreItems(id ? id.split("\n") : [], state, ctx, "");
    return { done: restored, effect: restoreEffect(restored, state, ctx, before) };
  }, [id, state, ctx, before]);
  return (
    <Card title={title} subtitle="What each balance would change by">
      {effect.wallets.length === 0 && !effect.safe ? (
        <p className="t-caption fms-binrail-none">No balance would change.</p>
      ) : (
        <ul className="fms-binsum">
          {effect.wallets.map((m) => (
            <li key={m.wallet}>
              <span className="t-body fms-truncate">{m.wallet}</span>
              <Money value={m.change} size="s" signed />
            </li>
          ))}
          {effect.safe && (
            <li>
              <span className="t-body-strong">Safe to spend</span>
              <Money value={effect.safe.after - effect.safe.before} size="s" signed />
            </li>
          )}
        </ul>
      )}
      {done.refused.length > 0 && (
        <p className="t-caption fms-binrail-foot">
          {refusedWords(done.refused.map((r) => r.item))} cannot come back as things are. Open {done.refused.length === 1 ? "it" : "each"} to see why.
        </p>
      )}
      {onRestore && done.back.length > 0 ? (
        <div className="fms-binrail-act">
          <Button variant="primary" fullWidth onClick={onRestore}>
            Restore {done.back.length === 1 ? "it" : done.back.length}
          </Button>
        </div>
      ) : (
        !onRestore && <p className="t-caption fms-binrail-foot">Select some to see what they alone would change.</p>
      )}
    </Card>
  );
}
