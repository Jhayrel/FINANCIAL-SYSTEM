/**
 * The sheet that makes a file of the activity trail: which days, who, what
 * kinds of change, which words, how much of each, and then a PDF or a
 * spreadsheet.
 *
 * The owner, 22 December 2026: "the export to pdf like adding filter to
 * export etc. But make sure ai too". Opened from the Activity screen it
 * starts from the filters set there; opened from a card in the chat it
 * starts from what was asked for. The count is worked out as the filters
 * change, from the very list the file will hold.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";

import { FilterChip } from "../components/FilterChip";
import { SearchInput } from "../components/forms";
import { Alert, Button, SegmentedControl } from "../components/primitives";
import { Sheet } from "../components/Sheet";
import { activityStore } from "../data/activityStore";
import type { ActivityEvent } from "../domain/activity";
import { chosenDays, dayOptions, daysPeriod, localDay, periodPicked, type Period } from "../domain/activityFilter";
import { narrowsTrail, pickTrail, reachesPast, TRAIL_KINDS, TRAIL_WHO, trailCounts, trailTally, trailWords, WHOLE_TRAIL, type TrailDetail, type TrailFilter, type TrailKind } from "../domain/trailFilter";
import { mayGoFurther, saveTrail, trailFor } from "./trailFile";
import { useMediaQuery } from "./useMediaQuery";

/** The first and last day, when the days are chosen one by one. */
export function TrailDays({ period, onChange, now }: { period: Period; onChange: (p: Period) => void; now: Date }) {
  const days = chosenDays(period);
  if (!days) return null;
  const today = localDay(now);
  return (
    <div className="fms-traildays">
      <label className="fms-irange-field">
        <span className="t-label">From</span>
        <input type="date" className="t-body fms-control" value={days.from} max={today} onChange={(e) => onChange(daysPeriod(e.target.value, days.to))} />
      </label>
      <label className="fms-irange-field">
        <span className="t-label">To</span>
        <input type="date" className="t-body fms-control" value={days.to} max={today} onChange={(e) => onChange(daysPeriod(days.from, e.target.value))} />
      </label>
    </div>
  );
}

const DETAIL: readonly { id: TrailDetail; label: string }[] = [
  { id: "full", label: "Every detail" },
  { id: "short", label: "One line each" },
];

function Part({ title, aside, wide = false, children }: { title: string; aside?: ReactNode; /** Across both columns, where there are two. */ wide?: boolean; children: ReactNode }) {
  return (
    <section className={wide ? "fms-trailpart fms-trailpart--wide" : "fms-trailpart"} aria-label={title}>
      <div className="fms-trailpart-head">
        <h3 className="t-label">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function TrailExport({
  uid,
  events: given,
  start = WHOLE_TRAIL,
  detail: startDetail = "full",
  ownerName,
  from,
  onClose,
  onSaved,
  over = false,
}: {
  uid: string | null;
  /** What is read already, newest first; left out, it is read here. */
  events?: readonly ActivityEvent[] | null | undefined;
  start?: TrailFilter | undefined;
  detail?: TrailDetail | undefined;
  /** Who the PDF is issued to. */
  ownerName: string;
  from: "screen" | "chat";
  onClose: () => void;
  /** Told what was made, for a line on the screen and for a card in the chat to keep. */
  onSaved?: ((made: { readonly filter: TrailFilter; readonly format: "pdf" | "csv"; readonly detail: TrailDetail; readonly count: number; readonly waiting: boolean }) => void) | undefined;
  /** Above the floating chat. */
  over?: boolean;
}) {
  const phone = useMediaQuery("(max-width: 639px)");
  const [filter, setFilter] = useState<TrailFilter>(start);
  const [detail, setDetail] = useState<TrailDetail>(startDetail);
  const [read, setRead] = useState<readonly ActivityEvent[] | null>(given ?? null);
  const [making, setMaking] = useState<"pdf" | "csv" | null>(null);
  const [failed, setFailed] = useState("");
  const [now] = useState(() => new Date());

  // A change made while the sheet is open belongs in it too.
  useEffect(() => {
    if (given) setRead(given);
  }, [given]);
  useEffect(() => {
    if (given) return undefined;
    let live = true;
    activityStore(uid)
      .recent()
      .then((found) => {
        if (live) setRead(found);
      })
      .catch((e: Error) => {
        if (!live) return;
        setRead([]);
        setFailed(`The activity trail could not be read (${e.message || "no reason given"}). Check the connection, then open this again.`);
      });
    return () => {
      live = false;
    };
    // Read once, when nothing was handed over.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);

  const list = useMemo(() => read ?? [], [read]);
  const chosen = useMemo(() => pickTrail(list, filter, now), [list, filter, now]);
  const counts = useMemo(() => trailCounts(list, filter, now), [list, filter, now]);
  // The newest few hundred are read at first: older ones that fit are read when the file is made.
  const more = mayGoFurther(list) && reachesPast(filter, list, now);
  const set = (part: Partial<TrailFilter>): void => {
    setFailed("");
    setFilter((f) => ({ ...f, ...part }));
  };
  const toggle = (id: TrailKind): void => set({ kinds: filter.kinds.includes(id) ? filter.kinds.filter((k) => k !== id) : [...filter.kinds, id] });

  const make = async (format: "pdf" | "csv"): Promise<void> => {
    setMaking(format);
    setFailed("");
    try {
      const all = await trailFor(uid, filter, read, now);
      const made = await saveTrail({ events: all, filter, format, detail, ownerName, now: new Date(), from });
      if (made.outcome === "empty") {
        setRead(all);
        setFailed("Nothing in the trail fits these filters, so there is no file to make. Pick other days or clear a filter.");
        return;
      }
      onSaved?.({ filter, format, detail, count: made.count, waiting: made.outcome === "waiting" });
      onClose();
    } catch (e) {
      setFailed(`The file could not be made (${(e as Error).message || "no reason given"}). Try again; nothing in the trail is affected.`);
    } finally {
      setMaking(null);
    }
  };

  const nothing = read !== null && chosen.length === 0 && !more;
  const kinds = TRAIL_KINDS.filter((k) => k.id !== "cards" || counts.cards > 0 || filter.kinds.includes("cards"));

  return (
    <Sheet
      title="Export the activity trail"
      subtitle="Pick what goes in the file"
      onClose={onClose}
      dialog={!phone}
      over={over}
      note={
        <div className="fms-trailsum" role="status">
          {read === null ? (
            <p className="t-body">Reading the activity trail.</p>
          ) : (
            <>
              <p className="t-body fms-trailsum-n">{more ? `At least ${trailTally(chosen).toLowerCase()}` : nothing ? "Nothing fits these filters" : trailTally(chosen)}</p>
              <p className="t-caption">
                {trailWords(filter, now)}
                {more ? ". The older ones that fit are read when the file is made" : ""}.{" "}
                {nothing && narrowsTrail(filter) && (
                  <button type="button" className="t-caption fms-linkbtn" onClick={() => setFilter(WHOLE_TRAIL)}>
                    Clear the filters
                  </button>
                )}
              </p>
            </>
          )}
        </div>
      }
      actions={
        <>
          <Button onClick={() => void make("csv")} loading={making === "csv"} disabled={nothing || making !== null || read === null}>
            Spreadsheet
          </Button>
          <Button variant="primary" onClick={() => void make("pdf")} loading={making === "pdf"} disabled={nothing || making !== null || read === null}>
            Save as PDF
          </Button>
        </>
      }
    >
      <div className="fms-trailform">
        <Part title="When">
          <FilterChip label="When" value={filter.period} on={filter.period !== "all"} options={dayOptions(filter.period, list)} onChange={(id) => set({ period: periodPicked(id, filter.period, now) })} />
        </Part>
        <TrailDays period={filter.period} now={now} onChange={(period) => set({ period })} />
        <Part title="Who did it">
          <SegmentedControl options={TRAIL_WHO} value={filter.who} onChange={(who) => set({ who })} label="Who did it" />
        </Part>

        <Part
          title="What kind of change"
          wide
          aside={
            filter.kinds.length > 0 ? (
              <button type="button" className="t-caption fms-linkbtn" onClick={() => set({ kinds: [] })}>
                All kinds
              </button>
            ) : (
              <span className="t-caption fms-trailhint">All kinds</span>
            )
          }
        >
          <div className="fms-pills" role="group" aria-label="What kind of change">
            {kinds.map((k) => {
              const on = filter.kinds.includes(k.id);
              return (
                <button key={k.id} type="button" aria-pressed={on} className={["t-caption fms-pill", on && "fms-pill--on", !on && counts[k.id] === 0 && "is-none"].filter(Boolean).join(" ")} onClick={() => toggle(k.id)}>
                  {k.label}
                  <span className="fms-segcount">{counts[k.id].toLocaleString("en-US")}</span>
                </button>
              );
            })}
          </div>
        </Part>

        <Part title="Mentioning">
          <SearchInput value={filter.words} onChange={(words) => set({ words })} placeholder="Words, #0442, amount" />
        </Part>
        <Part title="How much of each">
          <SegmentedControl options={DETAIL} value={detail} onChange={setDetail} label="How much of each" />
        </Part>

        {failed && (
          <Alert status="over" title="No file was made">
            {failed}
          </Alert>
        )}
      </div>
    </Sheet>
  );
}
