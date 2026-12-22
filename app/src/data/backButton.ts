/**
 * The phone's Back button, inside the app.
 *
 * The owner, 27 September 2026: "when I click back button it closes the whole
 * app". Every screen change replaced the page in place, so the browser's
 * history held one entry and Back left the site. Now each screen visited is
 * an entry, and so is each overlay while it is open: Back closes the menu,
 * the list or the picture on top first, then steps back through the screens,
 * and leaves the app only from the first one.
 *
 * One `popstate` listener for the whole app, so an overlay and the screens
 * never both answer the same press.
 */

import { useEffect, useRef } from "react";

/** One thing open over the screen, as the history holds it. */
interface Held {
  readonly token: string;
  /** Null once it closed some other way: its entry is still there to be taken off. */
  close: (() => void) | null;
  /** Its entry is in the history. Not yet, while a step back of ours is on its way. */
  recorded: boolean;
}

/** Newest last: Back closes the last. */
const held: Held[] = [];
/** A step back this module started, whose `popstate` is still to come. */
let stepping = false;
let gaveUp = 0;
/** One tidy a tick: a question and the sheet under it closed by one press are one step of two. */
let tidying = false;
/** What to record once that step has landed, so it is not the entry stepped off. */
const after: (() => void)[] = [];
let onScreen: ((screen: string) => void) | null = null;
let installed = false;

type Entry = { readonly fms?: string; readonly overlay?: string } | null;
const current = (): Entry => (typeof window === "undefined" ? null : (window.history.state as Entry));

function record(run: () => void): void {
  if (stepping || tidying) after.push(run);
  else run();
}

function landed(): void {
  stepping = false;
  window.clearTimeout(gaveUp);
  for (const run of after.splice(0)) run();
  tidy();
}

/**
 * Takes the entries of what has closed off the top of the history.
 *
 * A question over a sheet, both closed by its one button, are two entries:
 * taken off one `back()` each, the second was refused because the first had
 * not happened yet, and the next Back did nothing (22 December 2026). One
 * that closed under something still open waits for it.
 */
function tidy(): void {
  if (tidying || stepping) return;
  if (held.length === 0 || held[held.length - 1]!.close !== null) return;
  tidying = true;
  queueMicrotask(() => {
    tidying = false;
    let steps = 0;
    let top: string | null = null;
    while (held.length > 0 && held[held.length - 1]!.close === null) {
      const gone = held.pop()!;
      if (!gone.recorded) continue;
      top ??= gone.token;
      steps += 1;
    }
    // Only while the history still stands on them: a screen shown since is on top of them now.
    if (steps > 0 && current()?.overlay === top) {
      stepping = true;
      // It always lands. If a browser ever says nothing, Back must not stay deaf.
      gaveUp = window.setTimeout(landed, 2000);
      window.history.go(-steps);
      return;
    }
    for (const run of after.splice(0)) run();
  });
}

function install(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener("popstate", (e) => {
    if (stepping) {
      landed();
      return;
    }
    const top = held.pop();
    if (top) {
      const close = top.close;
      top.close = null;
      close?.();
      tidy();
      return;
    }
    const screen = (e.state as Entry)?.fms;
    if (screen && onScreen) onScreen(screen);
  });
}

function push(screen: string): void {
  record(() => {
    const state = current();
    if (!state?.fms) window.history.replaceState({ fms: screen }, "");
    else if (state.fms !== screen || state.overlay) window.history.pushState({ fms: screen }, "");
  });
}

/** Something opened over the screen. Returns what to call when it closes by itself. */
export function openOverlay(close: () => void): () => void {
  install();
  const entry: Held = { token: Math.random().toString(36).slice(2), close, recorded: false };
  held.push(entry);
  record(() => {
    if (entry.close === null) return; // Closed before it was recorded.
    window.history.pushState({ ...(current() ?? {}), overlay: entry.token }, "");
    entry.recorded = true;
  });
  return () => {
    if (!held.includes(entry)) return; // Back closed it: its entry is already gone.
    entry.close = null;
    tidy();
  };
}

/** Records the screens shown, and answers Back with the one it lands on. */
export function recordScreen(screen: string): void {
  install();
  push(screen);
}

/** Who shows the screen Back lands on. */
export function answerBack(show: ((screen: string) => void) | null): void {
  install();
  onScreen = show;
}

/**
 * Screens as history: record each one shown, and go to the one Back lands on.
 *
 * `show` is how the app changes screen; it is called for Back only, and the
 * screen it shows is not recorded again.
 */
export function useScreenHistory(screen: string, show: (screen: string) => void): void {
  const showRef = useRef(show);
  showRef.current = show;
  const cameBack = useRef(false);

  useEffect(() => {
    answerBack((s) => {
      cameBack.current = true;
      showRef.current(s);
    });
    return () => answerBack(null);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (cameBack.current) {
      cameBack.current = false;
      return;
    }
    recordScreen(screen);
  }, [screen]);
}

/**
 * An overlay Back can close: a menu, a list, a picture, a sheet.
 *
 * While `open`, it holds a history entry; Back takes the entry and calls
 * `close`. Closed any other way (its own X, a tap outside), the entry is
 * taken back off so the next Back does what it looks like it should.
 */
export function useBackToClose(open: boolean, close: () => void): void {
  const closeRef = useRef(close);
  closeRef.current = close;

  useEffect(() => {
    if (!open || typeof window === "undefined") return;
    return openOverlay(() => closeRef.current());
  }, [open]);
}
