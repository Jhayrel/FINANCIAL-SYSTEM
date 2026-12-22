/**
 * The activity trail: what happened, when, and who did it.
 *
 * Newest first and grouped by day, filterable by the days, who did it, what
 * kind of change it was and what it mentions, with an edit shown field by
 * field. Nothing on this screen
 * writes: the collection is append only at the database, so there is no
 * button here that could change the record even if one were wanted.
 */

import { RefText } from "../components/EntryRefs";
import { useEffect, useMemo, useState } from "react";

import { Icon, type IconName } from "../components/Icon";
import { Alert, Button, Card, EmptyState } from "../components/primitives";
import { FilterChip } from "../components/FilterChip";
import { LoadingRows } from "../components/LoadingScreen";
import { ACTIVITY_PAGE, activityStore } from "../data/activityStore";
import type { ActivityEvent } from "../domain/activity";
import { factChanges, readRow } from "../domain/activityRead";
import { eventDetails, withPesos } from "../domain/activityExport";
import { dayOptions, periodPicked, periodWords } from "../domain/activityFilter";
import { kindIdOf, narrowsTrail, pickTrail, doerOf, TRAIL_KINDS, TRAIL_WHO, trailCounts, whoCounts, whoWords, WHOLE_TRAIL, type TrailFilter, type TrailKind, type TrailWho } from "../domain/trailFilter";
import { SearchInput } from "../components/forms";
import { TrailDays, TrailExport } from "./TrailExport";
import { wholeTrail } from "./trailFile";

/** Enough to scan in one go. Three hundred rows at once was a wall. */
const PAGE = 50;

/** The live newest page and the whole trail once read, as one list, newest first, each event once. */
function mergeTrail(live: readonly ActivityEvent[] | null, older: readonly ActivityEvent[] | null): ActivityEvent[] | null {
  if (!live) return older ? [...older] : null;
  if (!older) return [...live];
  const seen = new Set(live.map((e) => e.id));
  return [...live, ...older.filter((e) => !seen.has(e.id))].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}

/** A shape for each kind in the glance: the same ones the rows carry. */
const KIND_ICON: Readonly<Record<TrailKind, IconName>> = {
  added: "add",
  changed: "edit",
  binned: "bin",
  restored: "ledger",
  budget: "budget",
  planner: "planner",
  settings: "settings",
  data: "statements",
  cards: "ai",
};

/** The calendar day an event happened on, on this device, as YYYY-MM-DD. */
function dayOf(at: string | Date): string {
  const d = typeof at === "string" ? new Date(at) : at;
  if (Number.isNaN(d.getTime())) return "";
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${month}-${day}`;
}

/**
 * "Today", "Yesterday", or the date written out.
 *
 * Measured against the real clock, not the ledger's as-of date: an event is
 * stamped when it happened, so "today" here means the day you are reading it.
 */
function dayLabel(key: string, now: Date): string {
  if (!key) return "Undated";
  if (key === dayOf(now)) return "Today";
  if (key === dayOf(new Date(now.getTime() - 86_400_000))) return "Yesterday";
  return new Date(`${key}T00:00:00`).toLocaleDateString("en-PH", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** The time of day. The day itself is the heading above. */
function timeOf(at: string): string {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return at;
  return d.toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" });
}

/** "Sep 6, 2026", for the day an entry is for. */
function shortDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" });
}

/**
 * What kind of change, as a shape. Always grey: colour here would mean
 * direction of money (rule D3), and binning an expense is not a gain.
 */
function iconFor(action: string): IconName {
  if (action === "transaction.create") return "add";
  if (action === "transaction.update") return "edit";
  if (action === "transaction.bin") return "bin";
  if (action === "transaction.restore") return "ledger";
  if (action === "transaction.purge") return "bin";
  if (action.startsWith("ai.")) return "ai";
  if (action.startsWith("plan.")) return "planner";
  if (action.startsWith("allocation.") || action === "budget.update") return "budget";
  // A copy saved, sent or brought back: a document, not a setting.
  if (action.startsWith("data.") || action === "backup.restore") return "statements";
  return "settings";
}

/**
 * Where the money was and which day the entry is for, in words.
 *
 * This used to be the stored line itself under every event, "After
 * 2026-09-06 | Spending | Maya | - | Dito Prepaid | PHP 199.00 | Paid", which
 * repeated the item and amount the summary had just said, in pipes.
 */
function factsLine(e: ActivityEvent): string | null {
  const facts = readRow(e.after ?? e.before);
  if (!facts) return null;
  const where = facts.from && facts.to ? `${facts.from} to ${facts.to}` : facts.from || facts.to;
  // A date range is kept as "2026-10-09 to 2026-10-11": each end said as a date.
  const days = facts.date ? facts.date.split(" to ").map((d) => shortDate(d.trim())).join(" to ") : "";
  return [facts.type, where, days && `for ${days}`].filter(Boolean).join(" · ");
}

export function Activity({
  uid,
  reloadKey,
  onAdd,
  ownerName = "",
  onSaid,
}: {
  uid: string | null;
  reloadKey: number;
  /** Where the empty trail sends you: the one thing that fills it. */
  onAdd?: (() => void) | undefined;
  /** Who the PDF is issued to. */
  ownerName?: string;
  /** One line about what was just done, shown the way the app shows every other. */
  onSaid?: ((words: string) => void) | undefined;
}) {
  const [events, setEvents] = useState<ActivityEvent[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  /*
   * Which days, who, what kind and what words: one filter, the same the
   * export sheet and the chat hold (`trailFilter.ts`). The list and any file
   * made from here follow it (owner, 27 October 2026: "the pdf in activity
   * add filter").
   */
  const [filter, setFilter] = useState<TrailFilter>(WHOLE_TRAIL);
  const set = (part: Partial<TrailFilter>): void => setFilter((f) => ({ ...f, ...part }));
  const [limit, setLimit] = useState(PAGE);
  const [attempt, setAttempt] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [olderFailed, setOlderFailed] = useState("");
  /*
   * The whole trail, read once when asked for. The screen is handed the
   * newest 300, and "Any time", "This year" and the PDF quietly stopped there
   * (13 December 2026: hundreds more than the 300 shown). Live events still arrive
   * through the subscription and are merged in.
   */
  const [older, setOlder] = useState<ActivityEvent[] | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);

  useEffect(() => {
    let live = true;
    setFailed(null);
    // Signed in: kept up to date as events happen on any device. In the browser alone: read once.
    const stop = activityStore(uid).subscribe(
      (found) => {
        if (live) setEvents(found);
      },
      (e) => {
        if (live) {
          setEvents((was) => was ?? []);
          setFailed(e.message);
        }
      },
    );
    if (stop) {
      return () => {
        live = false;
        stop();
      };
    }
    activityStore(uid)
      .recent()
      .then((found) => {
        if (live) setEvents(found);
      })
      .catch((e: Error) => {
        if (live) {
          setEvents([]);
          setFailed(e.message);
        }
      });
    return () => {
      live = false;
    };
  }, [uid, reloadKey, attempt]);

  // A new filter starts from the top of its own list.
  useEffect(() => setLimit(PAGE), [filter]);

  const trail = useMemo(() => mergeTrail(events, older), [events, older]);
  const total = trail?.length ?? 0;
  // A full first page and nothing older read yet: there may be more than is shown.
  const mayHaveMore = older === null && (events?.length ?? 0) >= ACTIVITY_PAGE;

  const loadOlder = async (): Promise<void> => {
    setLoadingOlder(true);
    setOlderFailed("");
    try {
      setOlder([...(await wholeTrail(uid, events ?? []))]);
    } catch (e) {
      setOlderFailed(`The older changes could not be read (${(e as Error).message || "no reason given"}). Check the connection and try again.`);
    } finally {
      setLoadingOlder(false);
    }
  };

  /** The moment "today" and "this week" are counted from, moved on when the list or the filter is. */
  const now = useMemo(() => new Date(), [trail, filter]);
  const shown = useMemo(() => pickTrail(trail ?? [], filter, now), [trail, filter, now]);
  /** How many of each kind, for whatever else is picked: the filter says what it holds. */
  const counts = useMemo(() => trailCounts(trail ?? [], filter, now), [trail, filter, now]);
  const byWho = useMemo(() => whoCounts(trail ?? [], filter, now), [trail, filter, now]);
  const ofAnyKind = useMemo(() => pickTrail(trail ?? [], { ...filter, kinds: [] }, now).length, [trail, filter, now]);
  const kind: TrailKind | "all" = filter.kinds[0] ?? "all";

  const visible = shown.slice(0, limit);

  /** Consecutive runs of one day. The store hands them over newest first. */
  const days = useMemo(() => {
    const groups: { key: string; events: ActivityEvent[] }[] = [];
    for (const e of visible) {
      const key = dayOf(e.at);
      const last = groups[groups.length - 1];
      if (last && last.key === key) last.events.push(e);
      else groups.push({ key, events: [e] });
    }
    return groups;
    // `visible` is a fresh slice each render; these are what it is made from.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, limit]);

  /** The whole trail at a glance, whatever the filters are showing. */
  const summary = useMemo(() => {
    const list = trail ?? [];
    const kinds = new Map<TrailKind, number>();
    for (const e of list) {
      const id = kindIdOf(e.action);
      if (id) kinds.set(id, (kinds.get(id) ?? 0) + 1);
    }
    return {
      kinds,
      assistant: list.filter((e) => e.actor === "ai").length,
      days: new Set(list.map((e) => dayOf(e.at))).size,
      since: list[list.length - 1]?.at,
    };
  }, [trail]);

  const filtered = narrowsTrail(filter);
  const listedKinds = TRAIL_KINDS.filter((k) => k.id !== "cards" || (summary.kinds.get("cards") ?? 0) > 0);

  const nothingMatches = `${kind === "all" ? "Nothing was changed" : (TRAIL_KINDS.find((k) => k.id === kind)?.none ?? "Nothing was changed")}${filter.who === "all" ? "" : ` ${whoWords(filter.who)}`}${
    filter.period === "all" ? "" : ` ${periodWords(filter.period, trail ?? []).phrase}`
  }${filter.words.trim() ? `, mentioning "${filter.words.trim()}"` : ""}.`;

  return (
    <div className={uid ? "fms-activity" : "fms-activity fms-activity--note"}>
      {!uid && (
        <Alert status="info" title="Kept for this session only">
          You are not signed in, so this trail is gone when the page closes. Signed in, it is
          written to your own database, where it can be added to and never changed.
        </Alert>
      )}

      <Card page
        title="What happened"
        subtitle="Newest first. Entries here cannot be edited or deleted."
        action={
          total > 0 ? (
            <span className="fms-actactions">
              <span className="t-micro fms-badge fms-badge--count">
                {filtered ? `${shown.length.toLocaleString("en-US")} of ${total.toLocaleString("en-US")}${mayHaveMore ? "+" : ""}` : `${total.toLocaleString("en-US")}${mayHaveMore ? "+" : ""} ${total === 1 ? "change" : "changes"}`}
              </span>
              {!failed && (
                <Button size="sm" onClick={() => setExporting(true)} title="A PDF or a spreadsheet of the trail, with filters of its own">
                  Export
                </Button>
              )}
            </span>
          ) : undefined
        }
        padded={false}
      >
        {total > 0 && !failed && (
          <div className="fms-acttools">
            {/*
              One row of dropdowns, on a phone and on a computer, like the
              Database's (style guide 3.14c). The computer also kept its old
              rows of buttons, so it showed every filter twice (owner, 28
              September 2026: "fix the ui it broke like this").
            */}
            <div className="fms-actsearch">
              <SearchInput value={filter.words} onChange={(words) => set({ words })} placeholder="Words, #0442, amount" />
            </div>
            <div className="fms-dbfilterrow" role="group" aria-label="Filters">
              <FilterChip label="When" value={filter.period} on={filter.period !== "all"} options={dayOptions(filter.period, trail ?? [])} onChange={(id) => set({ period: periodPicked(id, filter.period, now) })} />
              <FilterChip
                label="Who did it"
                value={filter.who}
                on={filter.who !== "all"}
                options={TRAIL_WHO.map((w) => ({ id: w.id, label: `${w.label} (${byWho[w.id].toLocaleString("en-US")})` }))}
                onChange={(id) => set({ who: id as TrailWho })}
              />
              <FilterChip
                label="What kind of change"
                value={kind}
                on={kind !== "all"}
                options={[{ id: "all", label: `All changes (${ofAnyKind.toLocaleString("en-US")})` }, ...listedKinds.map((k) => ({ id: k.id, label: `${k.label} (${counts[k.id].toLocaleString("en-US")})` }))]}
                onChange={(id) => set({ kinds: id === "all" ? [] : [id as TrailKind] })}
              />
              {/* A phone has no card heading to hold it, so it is the fourth of the filters' two by two there. */}
              <span className="fms-actpdf-phone">
                <Button size="sm" fullWidth onClick={() => setExporting(true)}>
                  Export
                </Button>
              </span>
            </div>
            <TrailDays period={filter.period} now={now} onChange={(period) => set({ period })} />
          </div>
        )}

        {olderFailed && (
          <div className="fms-actlist">
            <Alert status="over" title="The older changes were not read">
              {olderFailed}
            </Alert>
          </div>
        )}
        {events === null ? (
          <div className="fms-actlist">
            <LoadingRows count={6} label="Loading the activity trail" />
          </div>
        ) : failed ? (
          <div className="fms-actlist">
            <Alert
              status="over"
              title="The activity trail could not be read"
              action={
                <Button size="sm" onClick={() => setAttempt((n) => n + 1)}>
                  Try again
                </Button>
              }
            >
              {failed}. Everything else still works, and no entry has been lost.
            </Alert>
          </div>
        ) : total === 0 ? (
          <EmptyState
            message="Nothing recorded yet. When you add, edit or delete an entry, it shows here with the time and whether you or the assistant made it."
            action={
              onAdd ? (
                <Button variant="primary" onClick={onAdd}>
                  Add an entry
                </Button>
              ) : undefined
            }
          />
        ) : shown.length === 0 ? (
          <EmptyState
            message={mayHaveMore ? `${nothingMatches} Only your newest ${ACTIVITY_PAGE} changes are read so far.` : nothingMatches}
            action={
              mayHaveMore ? (
                <Button onClick={() => void loadOlder()} loading={loadingOlder}>
                  Look through older changes
                </Button>
              ) : (
                // Every filter, the words and the time too: clearing two of four still showed nothing.
                <Button onClick={() => setFilter(WHOLE_TRAIL)}>Show everything</Button>
              )
            }
          />
        ) : (
          <div className="fms-actlist">
            {days.map((group) => {
              const label = dayLabel(group.key, now);
              return (
                <section key={group.key || "undated"} aria-label={label}>
                  <h3 className="t-label fms-actday-title">
                    <span>{label}</span>
                    <span className="t-micro fms-actday-count">{group.events.length}</span>
                  </h3>
                  <ol className="fms-acts">
                    {group.events.map((e) => (
                      <EventRow key={e.id} event={e} />
                    ))}
                  </ol>
                </section>
              );
            })}

            {shown.length > visible.length && (
              <div className="fms-actmore">
                <span className="t-caption" style={{ color: "var(--ink-3)" }}>
                  Showing {visible.length} of {shown.length}
                </span>
                <Button onClick={() => setLimit((n) => n + PAGE)}>
                  Show {Math.min(PAGE, shown.length - visible.length)} more
                </Button>
              </div>
            )}
            {shown.length <= visible.length && mayHaveMore && (
              <div className="fms-actmore">
                <span className="t-caption" style={{ color: "var(--ink-3)" }}>
                  These are your newest {ACTIVITY_PAGE} changes.
                </span>
                <Button onClick={() => void loadOlder()} loading={loadingOlder}>
                  Load older changes
                </Button>
              </div>
            )}
          </div>
        )}
      </Card>

      {/*
        The trail at a glance, in the width a wide screen left empty. Each
        count is also its filter: one click shows just those.
      */}
      {total > 0 && !failed && (
        <aside className="fms-actrail" aria-label="The trail at a glance">
          <Card
            title="At a glance"
            subtitle={`${summary.days} ${summary.days === 1 ? "day" : "days"} with changes${
              summary.since ? `, since ${shortDate(dayOf(summary.since))}` : ""
            }`}
          >
            <ul className="fms-actsum">
              {listedKinds.map((k) => (
                <li key={k.id}>
                  <button type="button" className="fms-actsum-row" aria-pressed={kind === k.id} onClick={() => set({ kinds: kind === k.id ? [] : [k.id] })}>
                    <span aria-hidden className="fms-acticon">
                      <Icon name={KIND_ICON[k.id]} size={16} />
                    </span>
                    <span className="t-body fms-actsum-label">{k.label}</span>
                    <span className="t-num-s">{(summary.kinds.get(k.id) ?? 0).toLocaleString("en-US")}</span>
                  </button>
                </li>
              ))}
            </ul>

            <div className="fms-actwho" role="group" aria-label="Who did it">
              <div className="fms-actwho-bar" aria-hidden>
                <span style={{ width: `${(summary.assistant / total) * 100}%` }} />
              </div>
              {(["owner", "ai"] as const).map((id) => (
                <button key={id} type="button" className="fms-actsum-row" aria-pressed={filter.who === id} onClick={() => set({ who: filter.who === id ? "all" : id })}>
                  <span aria-hidden className={id === "ai" ? "fms-actwho-dot is-ai" : "fms-actwho-dot"} />
                  <span className="t-body fms-actsum-label">{id === "ai" ? "Read by the assistant" : "Typed by you"}</span>
                  <span className="t-num-s">{(id === "ai" ? summary.assistant : total - summary.assistant).toLocaleString("en-US")}</span>
                </button>
              ))}
            </div>
          </Card>
        </aside>
      )}

      {exporting && (
        <TrailExport
          uid={uid}
          events={trail}
          start={filter}
          ownerName={ownerName}
          from="screen"
          onClose={() => setExporting(false)}
          onSaved={(made) => {
            if (!made.waiting) onSaid?.(`Saved the activity trail as ${made.format === "csv" ? "a spreadsheet" : "a PDF"}: ${made.count.toLocaleString("en-US")} ${made.count === 1 ? "change" : "changes"}.`);
          }}
        />
      )}
    </div>
  );
}

function EventRow({ event: e }: { event: ActivityEvent }) {
  const changes = e.action === "transaction.update" ? factChanges(e.before, e.after) : [];
  const facts = factsLine(e);
  /*
   * Everything the event holds, opened with a tap on the row: when to the
   * second, how it came in, which model, and the entry field by field
   * (26 October 2026: "add more details"). Closed, the row reads as before.
   */
  const [open, setOpen] = useState(false);

  return (
    <li className="fms-act">
      <span aria-hidden className="fms-acticon">
        <Icon name={iconFor(e.action)} size={16} />
      </span>
      <div className="fms-actmain">
        <button type="button" className="fms-actrow" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <span className="fms-acthead">
            <span className="t-body fms-actsummary">{withPesos(e.summary)}</span>
            <time className="t-caption fms-actwhen" dateTime={e.at}>
              {timeOf(e.at)}
            </time>
          </span>
          <span className="t-caption fms-actmeta">
            <span className={e.actor === "ai" ? "t-micro fms-actor fms-actor--ai" : "t-micro fms-actor"}>{doerOf(e)}</span>
            {facts && <span>{facts}</span>}
            {e.model && <span>{e.model}</span>}
            <span aria-hidden className="fms-actchevron">
              <Icon name="chevronDown" size={14} />
            </span>
          </span>
        </button>
        {changes.length > 0 && (
          <dl className="t-caption fms-actchanges">
            {changes.map((c) => (
              <div key={c.key} className="fms-actchange">
                <dt>{c.label}</dt>
                <dd>
                  <span className="fms-actold">{c.before || "blank"}</span>
                  <span aria-hidden className="fms-actarrow">
                    →
                  </span>
                  <span>{c.after || "blank"}</span>
                </dd>
              </div>
            ))}
          </dl>
        )}
        {open && (
          <dl className="t-caption fms-actfacts">
            {eventDetails(e).map((d) => (
              <div key={d.label} className="fms-actfact">
                <dt>{d.label}</dt>
                <dd><RefText text={d.value} /></dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </li>
  );
}

/** The button that opens this screen, for use where an event is mentioned. */
export function ActivityHint({ onOpen }: { onOpen: () => void }) {
  return (
    <Button size="sm" onClick={onOpen}>
      See the activity trail
    </Button>
  );
}
