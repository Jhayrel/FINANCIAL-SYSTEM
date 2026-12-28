/**
 * What needs attention, behind a bell in the top bar.
 *
 * ── Why it moved here ─────────────────────────────────────────────────────
 *
 * Every finding was a coloured box stacked down the middle of the Dashboard:
 * seven of them on 2026-09-15, pushing the month's figures below the fold, and
 * visible nowhere else. The owner asked for a notification area at the top
 * right, which is where people look for one. It is on every screen now, so a
 * bill going late is seen from the Budget screen too.
 *
 * The count is of findings not yet looked at, so it goes quiet once the list
 * has been opened and speaks again when something is news: new, or worse than
 * when it was looked at (domain/bellTarget.ts). Which ones were seen is kept
 * in this browser only. Which ones were cleared is kept with the settings, so
 * one cleared on the phone is cleared on the computer too.
 */

import { useEffect, useRef, useState, type ReactNode } from "react";

import { Icon, type IconName } from "./Icon";
import { useBackToClose } from "../data/backButton";
import { worstLevel, type Alert as Finding, type AlertArea, type AlertLevel } from "../domain/alerts";
import { gistOf, isNews, mustStay, newFirst, noteOf, pruned, splitHidden, type Hidden } from "../domain/bellTarget";
import type { SyncNotice } from "../domain/syncState";
import type { IsoDate } from "../domain/types";

const SEEN_KEY = "fms.notify.seen";
const HIDDEN_KEY = "fms.notify.hidden";

function readNotes(key: string): Hidden {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(key) ?? "{}");
    // Kept as a list of ids before 28 December 2026: seen, whatever they said.
    if (Array.isArray(parsed)) return Object.fromEntries(parsed.filter((x): x is string => typeof x === "string").map((id) => [id, ""]));
    if (!parsed || typeof parsed !== "object") return {};
    return Object.fromEntries(Object.entries(parsed as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === "string"));
  } catch {
    return {};
  }
}

function writeNotes(key: string, notes: Hidden): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(notes));
  } catch {
    // A private window: the count simply comes back next time.
  }
}

const same = (a: Hidden, b: Hidden): boolean => {
  const [x, y] = [Object.entries(a), Object.entries(b)];
  return x.length === y.length && x.every(([k, v]) => b[k] === v);
};

const GLYPH: Record<AlertLevel, IconName> = { over: "statusOver", warn: "statusWarn", info: "statusInfo" };

/** What tapping a finding does, said on the finding. */
const GO: Record<AlertArea, string> = {
  budget: "Open Budget",
  wallet: "Open the entries",
  bills: "Record it",
  debt: "Open Debt",
  goals: "Open Settings",
  settings: "Open Settings",
  pattern: "Open Insights",
  review: "Open Needs review",
  planner: "Open the Planner",
};

export function Notifications({
  alerts,
  asOf,
  onOpen,
  footer,
  status = null,
  onOpenChange,
  settled = true,
  cleared,
  onCleared,
}: {
  alerts: readonly Finding[];
  asOf: IsoDate;
  /** Go where the finding can be dealt with. */
  onOpen: (finding: Finding) => void;
  /** Under the list, such as the assistant's summary of it. */
  footer?: ReactNode;
  /**
   * Saving: offline, slow, or refused (domain/syncState.ts).
   *
   * The same notice that floats in the corner. On 26 September 2026 it
   * floated over this list and hid its first line, so while the list is open
   * the corner stays clear and the notice is read here instead. Closing it in
   * the corner does not lose it: it stays here until it is put right.
   */
  status?: SyncNotice | null;
  /** Told when the list opens and closes, so the corner can make way. */
  onOpenChange?: (open: boolean) => void;
  /**
   * False while the ledger is still arriving. The list is empty then, and
   * opening it must not record "nothing seen" over what was seen before.
   */
  settled?: boolean;
  /** What was cleared, as the settings keep it; none yet on settings saved before it was. */
  cleared?: Hidden | undefined;
  onCleared: (next: Hidden) => void;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    onOpenChange?.(open);
  }, [open, onOpenChange]);
  // Back closes the list rather than leaving the app.
  useBackToClose(open, () => setOpen(false));
  const [seen, setSeen] = useState<Hidden>(() => readNotes(SEEN_KEY));
  const box = useRef<HTMLDivElement>(null);
  /*
   * Findings put away (owner, 14 November 2026: "it just show the same thing
   * everytime"). One cleared stays out of the list and the count until it is
   * news; "2 cleared" lists them, each with Bring back. What this browser
   * alone had cleared is where the settings begin.
   */
  const [before] = useState<Hidden>(() => readNotes(HIDDEN_KEY));
  const hidden = cleared ?? before;
  const [showAway, setShowAway] = useState(false);
  const { shown, away } = splitHidden(alerts, hidden, asOf);
  const keep = (next: Hidden): void => {
    if (!same(next, hidden)) onCleared(next);
  };
  const keepSeen = (next: Hidden): void => {
    if (same(next, seen)) return;
    setSeen(next);
    writeNotes(SEEN_KEY, next);
  };

  /*
   * A finding no longer there is forgotten, seen or cleared, as soon as it
   * goes: the same thing happening again is news. It was forgotten only when
   * the list was next opened, so a wallet that ran low, was filled and ran
   * low again said nothing.
   */
  useEffect(() => {
    if (!settled) return;
    keepSeen(pruned(alerts, seen, asOf));
    keep(pruned(alerts, hidden, asOf));
    // When what is found changes, never when a note does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alerts, settled, asOf]);

  // "Clear" and "Clear all", undone with one tap: what was cleared before, and what to say.
  const [undo, setUndo] = useState<{ readonly was: Hidden; readonly words: string } | null>(null);
  const clear = (list: readonly Finding[], words: string): void => {
    if (list.length === 0) return;
    setUndo({ was: hidden, words });
    keep({ ...hidden, ...Object.fromEntries(list.map((a) => [a.id, noteOf(a, asOf)])) });
  };
  const unhide = (a: Finding): void => keep(Object.fromEntries(Object.entries(hidden).filter(([id]) => id !== a.id)));

  /*
   * The count is what the list holds and has not been looked at. A saving
   * notice counts only when a save failed: "Offline, 1 change waiting" came
   * and went with the connection, and the bell said 1 over a list with
   * nothing new in it (owner, 17 November 2026: "the bell icon say 1 but if
   * I click it nothing"). Waiting and slow saves stay in the corner notice.
   */
  const failed = status && status.level === "over" ? status : null;
  const unseen = shown.filter((a) => isNews(a, seen[a.id], asOf));
  const worst = worstLevel(failed ? [...unseen, { level: failed.level }] : unseen);
  const count = unseen.length + (failed ? 1 : 0);
  const clearable = shown.filter((a) => !mustStay(a));

  // Opening the list is looking at it. Read from the list as it opened, so the new ones stay marked while it is open.
  const [openedSeen, setOpenedSeen] = useState<Hidden>(seen);
  /** The findings whose every sentence is shown. */
  const [told, setTold] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (!open || !settled) return;
    setOpenedSeen(seen);
    keepSeen(Object.fromEntries(alerts.map((a) => [a.id, noteOf(a, asOf)])));
    // Once for each opening: what was seen before it is what marks the new ones.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, settled]);
  useEffect(() => {
    if (open) return;
    setUndo(null);
    setTold(new Set());
    setShowAway(false);
  }, [open]);
  const isNew = (a: Finding): boolean => isNews(a, (open ? openedSeen : seen)[a.id], asOf);
  const listed = newFirst(shown, isNew);
  const newCount = listed.filter(isNew).length;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") setOpen(false);
    };
    const onPointer = (e: PointerEvent): void => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  const label =
    shown.length === 0
      ? "Notifications: nothing needs attention"
      : `Notifications: ${shown.length}${count > 0 ? `, ${count} new` : ""}`;
  const goWords = (a: Finding): string =>
    a.actionLabel
      ? a.actionLabel
      : a.id.startsWith("bills-lapsed") || a.id.startsWith("bills-overdue")
        ? "Open Settings"
        : a.id.startsWith("debt-below-zero")
          ? "Open the Dashboard"
          : a.bills && a.bills.length > 1
            ? "See them on the Dashboard"
            : a.bills?.length === 1
              ? `Record ${a.bills[0]!.item}`
              : a.query
                ? "Open the entries"
                : GO[a.area];

  const row = (a: Finding): ReactNode => {
    const { first, rest } = gistOf(a.detail);
    const whole = told.has(a.id);
    const go = (): void => {
      setOpen(false);
      onOpen(a);
    };
    return (
      <li key={a.id} className="fms-notify-row">
        <button type="button" className="fms-notify-item" onClick={go}>
          <span aria-hidden className="fms-notify-glyph" style={{ color: `var(--${a.level})` }}>
            <Icon name={GLYPH[a.level]} size={18} />
          </span>
          <span className="fms-notify-text">
            <span className="t-body-strong">{a.title}</span>
            <span className="t-caption fms-notify-detail">{whole && rest ? `${first} ${rest}` : first}</span>
          </span>
        </button>
        <div className="fms-notify-acts">
          <button type="button" className="t-caption fms-notify-go" onClick={go}>
            {goWords(a)}
          </button>
          <span className="fms-notify-acts-end">
            {rest && (
              <button
                type="button"
                className="t-caption fms-notify-hide"
                aria-expanded={whole}
                aria-label={`${whole ? "Less" : "More"} about "${a.title}"`}
                onClick={() => setTold((was) => new Set(whole ? [...was].filter((id) => id !== a.id) : [...was, a.id]))}
              >
                {whole ? "Less" : "More"}
              </button>
            )}
            {mustStay(a) ? (
              <span className="t-micro fms-notify-stays">Stays until dealt with</span>
            ) : (
              <button type="button" className="t-caption fms-notify-hide" onClick={() => clear([a], `Cleared: ${a.title}.`)} aria-label={`Clear "${a.title}"`}>
                Clear
              </button>
            )}
          </span>
        </div>
      </li>
    );
  };
  // New and Earlier, as a phone lists them, only when there are both.
  const parts = newCount > 0 && newCount < listed.length ? [{ name: "New", list: listed.slice(0, newCount) }, { name: "Earlier", list: listed.slice(newCount) }] : [{ name: "", list: listed }];

  return (
    <div className="fms-notify" ref={box}>
      <button
        type="button"
        className="fms-topbar-action fms-notify-btn"
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="bell" size={22} />
        {count > 0 && worst && (
          <span aria-hidden className="t-micro fms-notify-count" style={{ background: `var(--${worst})` }}>
            {count > 9 ? "9+" : count}
          </span>
        )}
      </button>

      {/* A phone: a press beside the list closes it and goes no further, so nothing under it is pressed by accident. */}
      {open && <div aria-hidden className="fms-notify-scrim" onClick={() => setOpen(false)} />}
      {open && (
        <div className="fms-notify-panel" role="dialog" aria-label="Notifications">
          <div className="fms-notify-head">
            <span className="fms-notify-headtext">
              <span className="t-body-strong">Notifications</span>
              {newCount > 0 && <span className="t-micro fms-notify-newcount">{newCount} new</span>}
            </span>
            <span className="fms-notify-headacts">
              {clearable.length > 1 && (
                <button type="button" className="t-caption fms-notify-close" onClick={() => clear(clearable, `Cleared ${clearable.length}.`)}>
                  Clear all
                </button>
              )}
              <button type="button" className="t-caption fms-notify-close" onClick={() => setOpen(false)} aria-label="Close notifications">
                Close
              </button>
            </span>
          </div>

          {undo && (
            <div className="fms-notify-undo t-caption" role="status">
              <span>{undo.words} Back only if it gets worse.</span>
              <button
                type="button"
                className="t-caption fms-notify-close"
                onClick={() => {
                  keep(undo.was);
                  setUndo(null);
                }}
              >
                Undo
              </button>
            </div>
          )}

          {failed && (
            <div className="fms-notify-status" role="status">
              <span aria-hidden className="fms-notify-glyph" style={{ color: `var(--${failed.level})` }}>
                <Icon name={GLYPH[failed.level]} size={18} />
              </span>
              <span className="fms-notify-text">
                <span className="t-body-strong">{failed.title}</span>
                <span className="t-caption fms-notify-detail">{failed.detail}</span>
              </span>
            </div>
          )}

          {!settled ? (
            <p className="t-caption fms-notify-empty">Your entries are still loading. What needs attention shows here once they are in.</p>
          ) : listed.length === 0 ? (
            <p className="t-caption fms-notify-empty">
              {away.length > 0 ? "All clear. What you cleared comes back only if it gets worse." : "All clear. Bills, budgets, balances and debts are checked each time the ledger changes."}
            </p>
          ) : (
            parts.map((p) => (
              <section key={p.name || "all"} aria-label={p.name || "Notifications"}>
                {p.name && <p className="t-micro fms-notify-part">{p.name}</p>}
                <ul className="fms-notify-list">{p.list.map(row)}</ul>
              </section>
            ))
          )}

          {away.length > 0 && (
            <div className="fms-notify-away">
              <button type="button" className="t-caption fms-notify-awaytoggle" aria-expanded={showAway} onClick={() => setShowAway((v) => !v)}>
                {showAway ? "Hide cleared" : `Show ${away.length} cleared`}
              </button>
              {showAway && (
                <ul className="fms-notify-list">
                  {away.map((a) => (
                    <li key={a.id} className="fms-notify-row">
                      <span className="fms-notify-item fms-notify-item--away">
                        <span className="fms-notify-text">
                          <span className="t-body-strong">{a.title}</span>
                          <span className="t-caption fms-notify-detail">{gistOf(a.detail).first}</span>
                        </span>
                      </span>
                      <div className="fms-notify-acts">
                        <span />
                        <button type="button" className="t-caption fms-notify-hide" onClick={() => unhide(a)} aria-label={`Bring back "${a.title}"`}>
                          Bring back
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {listed.length > 0 && footer}
        </div>
      )}
    </div>
  );
}
