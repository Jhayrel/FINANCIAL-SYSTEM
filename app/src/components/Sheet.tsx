/**
 * A sheet that rises from the bottom of a phone (style guide §3.11).
 *
 * ── Why it exists ─────────────────────────────────────────────────────────
 *
 * The owner, 26 September 2026: the phone should not be "a scaled down
 * version of the pc version". Every Database row on a phone carried two text
 * links under it, Correct and Move to bin, which is a desktop table's row
 * actions laid out in a list. A phone list is tapped: the row opens what can
 * be done with it, from the bottom of the screen where the thumb already is.
 *
 * Portalled to the body, because a card is a size container, and a size
 * container is the containing block for anything fixed inside it: a sheet
 * rendered in place would be pinned to the card, not to the screen.
 *
 * Escape and a tap outside close it, focus stays inside while it is open and
 * goes back to whatever opened it afterwards, as the dialog's does.
 */

import { useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";

import { useBackToClose } from "../data/backButton";
import { createPortal } from "react-dom";

import { Icon } from "./Icon";

/**
 * Says on `panel` whether anything in `box` is out of sight above or below
 * (`data-above`, `data-below`), for the lines at its edges: a pop-up whose
 * fields all fit shows neither a bar nor a line, and one that scrolls says
 * which way there is more (owner, 22 December 2026).
 */
export function useScrollEdges(panel: RefObject<HTMLElement | null>, box: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const el = box.current;
    const on = panel.current;
    if (!el || !on) return;
    const read = (): void => {
      on.toggleAttribute("data-above", el.scrollTop > 1);
      on.toggleAttribute("data-below", el.scrollHeight - el.clientHeight - el.scrollTop > 1);
    };
    read();
    el.addEventListener("scroll", read, { passive: true });
    if (typeof ResizeObserver === "undefined") return () => el.removeEventListener("scroll", read);
    // Its own height, and what is in it: a fold opened, a field added by a choice, the window made shorter.
    const watch = new ResizeObserver(read);
    watch.observe(el);
    if (el.firstElementChild) watch.observe(el.firstElementChild);
    return () => {
      el.removeEventListener("scroll", read);
      watch.disconnect();
    };
  }, [panel, box]);
}

/**
 * Whether `el` is the pop-up on top: each is put at the end of the body as it
 * opens. Escape used to reach every one of them, so saying no to "Remove this
 * plan?" closed the plan behind it as well (22 December 2026).
 */
export function isOnTop(el: HTMLElement | null): boolean {
  const open = document.querySelectorAll(".fms-rowsheet, .fms-dialog");
  return open.length === 0 || open[open.length - 1] === el;
}

export function Sheet({
  title,
  subtitle,
  onClose,
  children,
  actions,
  note,
  dialog = false,
  form = false,
  over = false,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  children?: ReactNode;
  /** Along the bottom, the main one last so it sits under the right thumb. */
  actions?: ReactNode;
  /** Above the actions and stuck there with them: what they are about to do, in view while the rest scrolls. */
  note?: ReactNode;
  /**
   * In the middle of a computer's screen, not along its bottom edge: a panel
   * from below is a phone's (26 October 2026, "this isn't the phone").
   */
  dialog?: boolean;
  /** Fields to fill in: on a computer the dialog is wide enough for two to a line (`.fms-sheetform`). */
  form?: boolean;
  /** Above the floating chat, for a sheet opened from inside it. */
  over?: boolean;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useScrollEdges(panel, body);
  const close = useRef(onClose);
  close.current = onClose;
  // Back closes the sheet rather than leaving the app.
  useBackToClose(true, () => close.current());

  useEffect(() => {
    const returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") {
        // A question open over it is answered first, and the sheet stays.
        if (!isOnTop(panel.current)) return;
        e.preventDefault();
        close.current();
        return;
      }
      if (e.key !== "Tab" || !panel.current) return;
      const focusable = panel.current.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKey);
    panel.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      returnTo?.focus();
    };
  }, []);

  return createPortal(
    <>
      <div className={over ? "fms-scrim fms-scrim--sheet fms-scrim--over" : "fms-scrim fms-scrim--sheet"} aria-hidden onClick={() => close.current()} />
      <div ref={panel} className={`fms-rowsheet${dialog ? " fms-rowsheet--dialog" : ""}${dialog && form ? " fms-rowsheet--form" : ""}${over ? " fms-rowsheet--over" : ""}`} role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : undefined} tabIndex={-1}>
        {!dialog && <div className="fms-sheethandle" aria-hidden />}
        <div className="fms-rowsheet-head">
          <div className="fms-rowsheet-titles">
            <h2 className="t-display-m" style={{ margin: 0 }}>
              {title}
            </h2>
            {subtitle && <p className="t-caption fms-rowsheet-sub">{subtitle}</p>}
          </div>
          <button type="button" className="fms-rowsheet-close" aria-label="Close" onClick={() => close.current()}>
            <Icon name="close" size={20} />
          </button>
        </div>
        {children && (
          <div ref={body} className="fms-rowsheet-body">
            <div className="fms-rowsheet-content">{children}</div>
          </div>
        )}
        {actions && (
          <div className="fms-rowsheet-actions">
            {note && <div className="fms-rowsheet-note">{note}</div>}
            {actions}
          </div>
        )}
      </div>
    </>,
    document.body,
  );
}
