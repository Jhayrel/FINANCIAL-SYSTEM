/**
 * Confirmation dialog.
 *
 * Settings edits are not free: changing an account's type moves it between
 * sections, renaming rewrites every historical row that mentions it, and
 * removing a spending type unclassifies the rows that used it. A stray click
 * on a dropdown should not do any of that silently.
 *
 * Usage:
 *
 *   const { confirm, dialog } = useConfirm();
 *   ...
 *   if (await confirm({ title: "Rename?", body: "…" })) doIt();
 *   ...
 *   return <>{dialog}{rest}</>;
 *
 * The promise resolves false on cancel, Escape, or a click on the backdrop,
 * every escape hatch means "no".
 *
 * ── Rendered on the body, wherever `dialog` is placed ─────────────────────
 *
 * Call sites put `{dialog}` wherever was convenient, which is often inside a
 * card. A card clips what overflows it and measures its own width, and either
 * one can trap a fixed overlay inside the card instead of over the screen. A
 * portal puts the dialog where it belongs however it was placed.
 */

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { useBackToClose } from "../data/backButton";
import { Button } from "./primitives";
import { isOnTop, useScrollEdges } from "./Sheet";

export interface ConfirmRequest {
  readonly title: string;
  /** What actually happens. Say the consequence, not "this cannot be undone". */
  readonly body?: ReactNode;
  readonly confirmLabel?: string;
  readonly cancelLabel?: string;
  readonly tone?: "normal" | "danger";
  /**
   * A word the owner types before the confirm button works, for a change
   * that cannot be reversed by doing the opposite (Settings, Categories:
   * moving one kind's entries into another). Any case, spaces trimmed.
   */
  readonly typeToConfirm?: string | undefined;
}

interface Pending extends ConfirmRequest {
  /** One per question: the next starts fresh, whatever its words. */
  readonly id: number;
  readonly resolve: (ok: boolean) => void;
  /** Answered, and on its way out: it fades and takes no more presses. */
  readonly closing?: boolean;
}

/** As long as the fade out in `layout.css`. */
const CLOSE_MS = 140;

/**
 * Runs once the screen has drawn what was just set.
 *
 * Saving an entry works out every figure again, on a phone for most of a
 * second. Done in the same breath as the press, the question stayed on
 * screen, stuck, and then everything changed at once (owner, 28 December
 * 2026). The question starts to close first, and the work follows.
 */
export function afterPaint(go: () => void): void {
  let done = false;
  const once = (): void => {
    if (done) return;
    done = true;
    go();
  };
  if (typeof requestAnimationFrame !== "function") {
    once();
    return;
  }
  requestAnimationFrame(() => setTimeout(once, 0));
  // A tab in the background draws nothing, and the answer must not wait for it.
  setTimeout(once, 120);
}

export function useConfirm(): {
  confirm: (req: ConfirmRequest) => Promise<boolean>;
  dialog: ReactNode;
} {
  const [pending, setPending] = useState<Pending | null>(null);
  const count = useRef(0);

  const confirm = useCallback(
    (req: ConfirmRequest) =>
      new Promise<boolean>((resolve) => {
        count.current += 1;
        setPending({ ...req, resolve, id: count.current });
      }),
    [],
  );

  const settled = useRef(0);
  const settle = useCallback(
    (ok: boolean) => {
      // One answer to one question: a second press while it closes is nothing.
      if (!pending || settled.current === pending.id) return;
      const { id, resolve } = pending;
      settled.current = id;
      setPending((p) => (p?.id === id ? { ...p, closing: true } : p));
      afterPaint(() => {
        resolve(ok);
        // A question asked by the answer to this one has taken its place by then.
        setTimeout(() => setPending((p) => (p?.id === id ? null : p)), CLOSE_MS);
      });
    },
    [pending],
  );

  return {
    confirm,
    dialog: pending ? <ConfirmDialog key={pending.id} request={pending} closing={pending.closing === true} onSettle={settle} /> : null,
  };
}

/**
 * A button that asks before it acts.
 *
 *   const { asked, dialog } = useAskFirst();
 *   <Button onClick={asked("apply", { title: "Apply it?" }, onApply)}>
 *
 * What runs is the latest `go` given for that key, not the one from when the
 * question opened: entries can arrive from another device while it is read,
 * and a row must be saved against the ledger as it is now. A card that has
 * gone takes its question with it, and nothing runs.
 */
export function useAskFirst(): {
  asked: (key: string, request: ConfirmRequest, go: () => void) => () => void;
  dialog: ReactNode;
} {
  const { confirm, dialog } = useConfirm();
  const latest = useRef(new Map<string, () => void>());
  const asked = (key: string, request: ConfirmRequest, go: () => void): (() => void) => {
    latest.current.set(key, go);
    return () => {
      void confirm(request).then((ok) => {
        if (ok) latest.current.get(key)?.();
      });
    };
  };
  return { asked, dialog };
}

/** Two quick taps on a button must not answer the question the first one opened. */
const DOUBLE_TAP_MS = 350;

function ConfirmDialog({
  request,
  closing,
  onSettle: answer,
}: {
  request: ConfirmRequest;
  closing: boolean;
  onSettle: (ok: boolean) => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const latest = useRef(answer);
  latest.current = answer;
  const onSettle = useCallback((ok: boolean) => latest.current(ok), []);
  useScrollEdges(panel, box);
  // A phone's Back is a no to the question, not a way out of the sheet behind it.
  useBackToClose(!closing, () => onSettle(false));
  const confirmButton = useRef<HTMLDivElement>(null);
  const typed = useRef<HTMLInputElement>(null);
  const typedId = useId();
  const [word, setWord] = useState("");
  const [openedAt] = useState(() => Date.now());
  const must = request.typeToConfirm?.trim();
  const ready = !must || word.trim().toLowerCase() === must.toLowerCase();

  // Escape always cancels. Tab is kept inside the panel so a keyboard user
  // cannot end up operating the page behind the dialog.
  useEffect(() => {
    // Answered: the keyboard is the page's again at once, not once the fade is over.
    if (closing) return;
    const returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") {
        if (!isOnTop(panel.current)) return;
        e.preventDefault();
        onSettle(false);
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
    if (typed.current) typed.current.focus();
    else confirmButton.current?.querySelector("button")?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      // Style guide §3.11: focus goes back to whatever opened the dialog.
      returnTo?.focus();
    };
  }, [onSettle, closing]);

  return createPortal(
    <div
      className="fms-backdrop"
      data-closing={closing || undefined}
      onClick={(e) => {
        if (e.target === e.currentTarget) onSettle(false);
      }}
    >
      <div
        ref={panel}
        className="fms-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="fms-confirm-title"
      >
        <h2 id="fms-confirm-title" className="t-display-m fms-dialog-title">
          {request.title}
        </h2>

        {(request.body || must) && (
          <div ref={box} className="fms-dialog-body">
            <div className="fms-dialog-content">
              {request.body && (
                <div className="t-body" style={{ color: "var(--ink-2)" }}>
                  {request.body}
                </div>
              )}

              {must && (
                <div className="fms-dialog-type">
                  <label htmlFor={typedId} className="t-label">
                    Type <strong>{must}</strong> to go ahead
                  </label>
                  <input
                    id={typedId}
                    ref={typed}
                    className="fms-input t-body"
                    value={word}
                    autoComplete="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    onChange={(e) => setWord(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && ready) {
                        e.preventDefault();
                        onSettle(true);
                      }
                    }}
                  />
                </div>
              )}
            </div>
          </div>
        )}

        <div className="fms-dialog-actions">
          <Button onClick={() => onSettle(false)}>{request.cancelLabel ?? "Cancel"}</Button>
          <span ref={confirmButton} className="fms-dialog-confirm">
            <Button
              variant={request.tone === "danger" ? "danger" : "primary"}
              disabled={!ready}
              onClick={() => {
                if (Date.now() - openedAt >= DOUBLE_TAP_MS) onSettle(true);
              }}
            >
              {request.confirmLabel ?? "OK"}
            </Button>
          </span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
