/**
 * The message box as one slim line, until the words need more.
 *
 * The owner, 23 December 2026, with a picture of another assistant: + at the
 * left, the words in the middle, one round button at the right. Two rows for
 * three words left a phone with its keyboard up a strip to read in. Once the
 * words fill the line they get the whole width, with the buttons under them,
 * as the box has been since 4 October.
 *
 * It opens when they wrap and folds only when they are short enough again:
 * the opened box is wider, so the same words fit its first line, and asked
 * there it would flip back and forth with every letter.
 */

import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from "react";

/** Narrower than this, a phone's + and camera leave the words too little of the line. */
const ROOM_FOR_ONE_LINE = 330;

/** Whether what is written takes more than one line. */
function wraps(box: HTMLElement): boolean {
  const range = document.createRange();
  range.selectNodeContents(box);
  const lines = [...range.getClientRects()].filter((r) => r.height > 0);
  const first = lines[0];
  return first !== undefined && lines.some((r) => r.top > first.top + first.height / 2);
}

export function useSlimBox(draft: string): { readonly field: RefObject<HTMLDivElement | null>; readonly slim: boolean } {
  const field = useRef<HTMLDivElement>(null);
  const [slim, setSlim] = useState(true);
  /** How long the words were when they stopped fitting. */
  const openedAt = useRef(0);

  const fit = useCallback((): void => {
    const el = field.current;
    const box = el?.querySelector<HTMLElement>("[contenteditable]");
    if (!el || !box || el.clientWidth === 0) return;
    const narrow = window.matchMedia?.("(max-width: 1023px)").matches && el.clientWidth < ROOM_FOR_ONE_LINE;
    setSlim((now) => {
      if (narrow || draft.includes("\n")) return false;
      if (now && wraps(box)) {
        openedAt.current = draft.length;
        return false;
      }
      return now || draft.length < openedAt.current || draft === "";
    });
  }, [draft]);

  // Again when it folds: the words may not fit the narrower line after all.
  useLayoutEffect(fit, [fit, slim]);
  useLayoutEffect(() => {
    if (!field.current || typeof ResizeObserver === "undefined") return;
    let width = field.current.clientWidth;
    const watch = new ResizeObserver(() => {
      const now = field.current?.clientWidth ?? 0;
      if (now === width) return;
      width = now;
      fit();
    });
    watch.observe(field.current);
    return () => watch.disconnect();
  }, [fit]);

  return { field, slim };
}
