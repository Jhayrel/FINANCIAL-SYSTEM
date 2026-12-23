/**
 * Where the chat's view goes.
 *
 * The owner, 23 December 2026, with a picture of another assistant whose
 * question sits at the top and whose answer runs down from it: "do i need to
 * see the last part of every response ... fix the logic like human behavior
 * in ai chat box ... even in other devices". The chat went to the very end of
 * every answer: a review of the month was shown by its last lines, its first
 * one and the question it answered far above the screen.
 *
 * So, on every device:
 *
 *   What they send goes to the top, and what answers it is read from its
 *   first line, under it. The answer arriving moves nothing.
 *   Scrolled away to read something, the view is theirs until they send the
 *   next message or go back to the end. A round arrow says there is more.
 *   A card to decide on has its buttons in view.
 *   A card they press stays where it is.
 *   Opened again, it opens at the newest question when its answer is long,
 *   and at the end when all of it fits.
 *
 * Only arithmetic here, in pixels down the thread's content, so each rule can
 * be asserted. `features/useChatView.ts` measures and scrolls.
 */

/** The thread as laid out now. */
export interface Laid {
  /** The height of the window onto it. */
  readonly view: number;
  /** Where what was said ends, the room kept under it left out. */
  readonly end: number;
}

/** Something in the thread, by its edges. */
export interface Box {
  readonly top: number;
  readonly bottom: number;
}

/** Between the top edge and what is read first. */
export const LEAD = 8;
/** Under the last thing said: the thread's own padding. */
export const FOOT = 12;
/** This near the end still counts as being at it. */
export const NEAR_END = 60;
/** Less than this under the view is not worth an arrow. */
export const WORTH_AN_ARROW = 32;
/** How much of a long paste stays above its answer: about five lines, the same whether the tab bar is up or not. */
export const TAIL_OF_LONG = 120;

/** The furthest down there is anything to see. */
export const bottomOf = (laid: Laid): number => Math.max(0, laid.end + FOOT - laid.view);

/**
 * Their message at the top, its answer under it.
 *
 * A message taller than half the view (a long paste) shows its last lines
 * instead, so what answers it starts on screen.
 *
 * And a card under a line or two of words, whose buttons would be cut off,
 * comes up just enough to show them, or to its own first line when it is
 * taller than the view. A real answer before it is read first.
 */
export function questionAt(laid: Laid, question: Box, card: Box | null): number {
  const tall = question.bottom - question.top > laid.view / 2;
  const top = Math.max(0, tall ? question.bottom - Math.min(TAIL_OF_LONG, laid.view / 4) : question.top - LEAD);
  if (!card || card.bottom + LEAD <= top + laid.view || card.top - question.bottom > laid.view * 0.4) return top;
  return Math.max(top, Math.min(card.top - LEAD, card.bottom + LEAD - laid.view));
}

/** The room to keep under what was said, so the view can be at `at` with nothing pulling it back. */
export const roomUnder = (laid: Laid, at: number): number => Math.max(0, Math.round(at + laid.view - FOOT - laid.end));

/** Something added under what they see: just enough to see it, from its first line, and never back up. */
export const revealAt = (laid: Laid, now: number, added: number): number => Math.max(now, Math.min(bottomOf(laid), added - LEAD));

/** One thing brought into view: nothing when it is there already, else the smallest move, else from its first line. */
export function showAt(laid: Laid, now: number, box: Box): number {
  if (box.top >= now && box.bottom <= now + laid.view) return now;
  if (box.top < now) return Math.max(0, box.top - LEAD);
  return Math.max(0, Math.min(box.top - LEAD, box.bottom + LEAD - laid.view));
}

/**
 * A card pressed: where it was on the screen (`same`). When the press folded
 * it to one line and its top was above the view, that line would be out of
 * sight, and it is what the press did: it comes to the top with the next card
 * under it, or the end of the chat is shown when nothing follows it.
 */
export function pressedAt(laid: Laid, same: number, box: Box, tallBefore: number): number {
  const at = Math.max(0, same);
  const folded = box.bottom - box.top < tallBefore - 40;
  return folded && box.top < at ? Math.max(0, Math.min(box.top - LEAD, bottomOf(laid))) : at;
}

/** Opened again: the end when the newest exchange fits, its question when it does not. */
export const landAt = (laid: Laid, question: number | null): number => (question === null ? bottomOf(laid) : Math.max(0, Math.min(bottomOf(laid), question - LEAD)));

/** Whether the last thing said is in view, or near enough. */
export const atEnd = (laid: Laid, now: number): boolean => laid.end - (now + laid.view) <= NEAR_END;

/** Whether there is enough under the view to say so. */
export const moreUnder = (laid: Laid, now: number): boolean => laid.end - (now + laid.view) > WORTH_AN_ARROW;
