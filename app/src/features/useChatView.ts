/**
 * The chat's view: what is on screen when something is said, answered,
 * pressed or resized. The rules and their arithmetic are `domain/chatView.ts`;
 * this measures the thread and moves it.
 *
 * It reads the thread's own elements rather than the list of turns: a message
 * still on its way, the line that says "Thinking" and "Not answered" are all
 * things on screen that are not a turn of their own.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

import { atEnd, bottomOf, landAt, moreUnder, pressedAt, questionAt, revealAt, roomUnder, showAt, type Box, type Laid } from "../domain/chatView";

/** What is under the view: nothing, more of it, or something said since they scrolled away. */
export type Under = "none" | "more" | "new";

export interface ChatView {
  readonly thread: RefObject<HTMLDivElement | null>;
  /** The empty room kept under the last exchange, so its question can be at the top. */
  readonly room: RefObject<HTMLDivElement | null>;
  readonly under: Under;
  readonly onScroll: () => void;
  /** Called with a message of theirs, sent here and now, as it goes into the thread. */
  readonly sent: () => void;
  /** Called from a card's button, before anything changes: the card stays where it is on screen. */
  readonly hold: (el: HTMLElement | undefined) => void;
  /** Something brought into view. */
  readonly show: (el: HTMLElement | undefined) => void;
  /** The round arrow: to what is new, from its start, and then to the end. */
  readonly toLatest: () => void;
}

/** A place in the thread, by the thing that is there: it is still right after what is above it changed height. */
interface Mark {
  readonly el: Element;
  /** Where its top is from the top of the view. */
  readonly offset: number;
}

const isYou = (el: Element): boolean => el.classList.contains("fms-turn--you");
const isWaiting = (el: Element): boolean => el.classList.contains("fms-working");
/** A message still on its way, drawn until the kept one takes its place. */
const isOnItsWay = (el: Element): boolean => isYou(el) && el.getAttribute("aria-busy") === "true";

/** Whether they asked for less movement. */
const still = (): boolean => typeof window === "undefined" || (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);

export function useChatView(turns: readonly unknown[], busy: boolean, onItsWay: unknown): ChatView {
  const thread = useRef<HTMLDivElement>(null);
  const room = useRef<HTMLDivElement>(null);
  const [under, setUnder] = useState<Under>("none");

  /** Where the view stands: at their newest message, at the end, or wherever they scrolled to. */
  const at = useRef<"question" | "end" | "away">("end");
  /** Where the view was last put, by the app or by them. */
  const put = useRef(0);
  /** Where it is going, while it is on its way. */
  const target = useRef(0);
  const moving = useRef(0);
  /** The first thing on screen, held on to when what is above it changes. */
  const reading = useRef<Mark | null>(null);
  /** The message the view stands at, while it does. */
  const asked = useRef<(Mark & { readonly words: string; readonly onItsWay: boolean }) | null>(null);
  /** The last thing said at the last look. */
  const tail = useRef<Element | null>(null);
  /** The first thing said since they scrolled away. */
  const unseen = useRef<Element | null>(null);
  const sending = useRef(false);
  /** What has been on screen: only something new comes in gently. */
  const known = useRef(new WeakSet<Element>());
  /** What was pressed, by where it is on the screen: the list of cards above the thread may shrink with it. */
  const pressed = useRef<{ readonly el: Element; readonly page: number; readonly tall: number } | null>(null);
  const landed = useRef(false);
  /** Something was said while the chat was not on screen: another tab, or closed. */
  const late = useRef(false);
  const height = useRef(0);
  /** Where the thread began on the screen, and the window it was in, at the last look. */
  const edge = useRef({ top: 0, w: 0, h: 0 });
  const watch = useRef<ResizeObserver | null>(null);
  const watched = useRef(new Set<Element>());

  const kids = (t: HTMLElement): Element[] => [...t.children].filter((c) => c !== room.current);
  const boxOf = (t: HTMLElement, el: Element): Box => {
    const r = el.getBoundingClientRect();
    const from = t.scrollTop - t.getBoundingClientRect().top;
    return { top: r.top + from, bottom: r.bottom + from };
  };
  const measure = (t: HTMLElement): Laid => {
    const all = kids(t);
    const last = all[all.length - 1];
    return { view: t.clientHeight, end: last ? boxOf(t, last).bottom : 0 };
  };
  /** Where the view is, or is going. */
  const here = (): number => (moving.current ? target.current : put.current);
  const markOf = (t: HTMLElement, el: Element): Mark => ({ el, offset: boxOf(t, el).top - here() });
  /** Where the view has to be for that thing to be where it was. */
  const backTo = (t: HTMLElement, mark: Mark | null): number => (mark?.el.isConnected ? Math.max(0, boxOf(t, mark.el).top - mark.offset) : here());

  const keepRoom = (px: number): void => {
    if (room.current) room.current.style.height = `${px}px`;
  };

  const halt = (): void => {
    if (moving.current) cancelAnimationFrame(moving.current);
    moving.current = 0;
  };

  /** Move the view: gently when something was said, at once when the screen itself changed. */
  const move = (t: HTMLElement, to: number, gently: boolean): void => {
    const goal = Math.max(0, Math.round(to));
    // On its way there already: left to arrive.
    if (gently && moving.current && Math.abs(goal - target.current) < 2) return;
    const now = moving.current ? t.scrollTop : put.current;
    halt();
    target.current = goal;
    if (!gently || still() || Math.abs(goal - now) < 2) {
      t.scrollTop = goal;
      // Held to what there is: where the browser put it is where it is.
      put.current = t.scrollTop;
      return;
    }
    // From one screen away at most: nobody reads a month of chat going past.
    const from = Math.abs(goal - now) > t.clientHeight ? goal - Math.sign(goal - now) * t.clientHeight : now;
    const began = performance.now();
    const step = (time: number): void => {
      const k = Math.min(1, Math.max(0, (time - began) / 220));
      t.scrollTop = from + (goal - from) * (1 - (1 - k) ** 3);
      put.current = t.scrollTop;
      moving.current = k < 1 ? requestAnimationFrame(step) : 0;
    };
    t.scrollTop = from;
    put.current = t.scrollTop;
    moving.current = requestAnimationFrame(step);
  };

  /** Note what is on screen first, and whether there is more under it. */
  const settle = (t: HTMLElement, laid: Laid): void => {
    const now = here();
    edge.current = { top: t.getBoundingClientRect().top, w: window.innerWidth, h: window.innerHeight };
    const all = kids(t);
    let low = 0;
    let high = all.length - 1;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (boxOf(t, all[mid] as Element).bottom > now) high = mid;
      else low = mid + 1;
    }
    const first = all[low];
    reading.current = first ? markOf(t, first) : null;
    if (asked.current?.el.isConnected) asked.current = { ...asked.current, ...markOf(t, asked.current.el) };
    if (atEnd(laid, now)) unseen.current = null;
    setUnder(moreUnder(laid, now) ? (unseen.current?.isConnected ? "new" : "more") : "none");
  };

  /** The view kept where it was while something around it changed: at once, the room for it first or the browser cuts the move short. */
  const keep = (t: HTMLElement, laid: Laid, to: number): void => {
    if (Math.abs(to - here()) < 1) return;
    keepRoom(roomUnder(laid, to));
    move(t, to, false);
  };

  /** The view put somewhere, with the room under it to stay there. */
  const place = (t: HTMLElement, laid: Laid, to: number, gently: boolean): void => {
    keepRoom(roomUnder(laid, to));
    move(t, to, gently);
    settle(t, laid);
  };

  /** The first card after their message with something still to press on it. */
  const cardAfter = (t: HTMLElement, el: Element): Box | null => {
    for (let next = el.nextElementSibling; next && next !== room.current; next = next.nextElementSibling) {
      if (next.classList.contains("fms-proposal") && next.querySelector(".fms-btn--primary")) return boxOf(t, next);
    }
    return null;
  };

  /**
   * Said just now, it comes in from the top down: opacity only, so nothing
   * around it moves and its place is final from the first moment. What was on
   * screen before it, a chart whose words have just come, is left alone.
   */
  const comeIn = (said: readonly Element[], quietly: boolean): void => {
    for (const el of said) {
      const isNew = !known.current.has(el);
      known.current.add(el);
      const words = el.querySelector(":scope > .fms-rich");
      const newWords = words !== null && !known.current.has(words);
      if (words) known.current.add(words);
      if (quietly || isYou(el) || !(isNew || newWords) || still()) continue;
      const all = [...el.children];
      const from = isNew || !words ? 0 : all.indexOf(words);
      const parts = el.classList.contains("fms-turn") ? all.slice(from).flatMap((c) => (c === words ? [...c.children] : [c])) : [el];
      parts.forEach((part, k) => part.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: Math.min(k, 10) * 40, easing: "ease-out", fill: "backwards" }));
    }
  };

  /** Look at the thread after a change, and put the view where the rules say. */
  const look = (t: HTMLElement, gently: boolean): void => {
    const all = kids(t);
    const sentNow = sending.current;
    sending.current = false;
    const card = pressed.current;
    pressed.current = null;
    const before = tail.current;

    if (watch.current) {
      const now = new Set(all);
      for (const el of watched.current) if (!now.has(el)) watch.current.unobserve(el);
      for (const el of now) if (!watched.current.has(el)) watch.current.observe(el);
      watched.current = now;
    }

    if (all.length === 0 || all[0]?.classList.contains("fms-askempty")) {
      asked.current = null;
      tail.current = null;
      unseen.current = null;
      at.current = "end";
      // Cleared: what comes back with Undo is opened as a conversation is, at its newest part.
      landed.current = false;
      keepRoom(0);
      move(t, 0, false);
      reading.current = null;
      setUnder("none");
      return;
    }

    const said = all.filter((el) => !isWaiting(el));
    comeIn(landed.current ? said.slice(-8) : said, !landed.current && !sentNow);
    tail.current = said[said.length - 1] ?? null;
    /** The first thing said since the last look. */
    const added = before?.isConnected ? (said[said.indexOf(before) + 1] ?? null) : before ? tail.current : null;
    const yours = all.filter(isYou);
    const you = yours[yours.length - 1] ?? null;
    const words = you?.textContent ?? "";
    const laid = measure(t);

    // Sent from here: to the top, its answer under it. The one that was on its way taking its place is not a second one.
    if (sentNow && you && !(asked.current?.onItsWay && asked.current.words === words)) {
      landed.current = true;
      at.current = "question";
      unseen.current = null;
      asked.current = { ...markOf(t, you), words, onItsWay: isOnItsWay(you) };
      place(t, laid, questionAt(laid, boxOf(t, you), cardAfter(t, you)), gently);
      return;
    }

    // The conversation as it comes back, opened at its newest part.
    if (!landed.current) {
      landed.current = true;
      asked.current = null;
      keepRoom(0);
      const to = landAt(laid, you ? boxOf(t, you).top : null);
      at.current = atEnd(laid, to) ? "end" : "away";
      place(t, laid, to, false);
      return;
    }

    /*
     * The message the view stands at, drawn again: the kept one in place of
     * the one on its way, or the whole list read back from the cloud.
     */
    if (asked.current) {
      const was = asked.current;
      const held = was.el.isConnected && was.el.textContent === was.words && isYou(was.el);
      const now = held ? was.el : [...yours].reverse().find((el) => el.textContent === was.words);
      asked.current = now ? { ...was, el: now, onItsWay: isOnItsWay(now) } : null;
      if (!now && at.current === "question") at.current = "away";
    }

    // Pressed: the card stays where it is, and what is said straight under it is brought up just enough to be read.
    if (card?.el.isConnected) {
      const box = boxOf(t, card.el);
      const kept = pressedAt(laid, box.top - (card.page - t.getBoundingClientRect().top), box, card.tall);
      const under = added && added === card.el.nextElementSibling;
      const to = under && at.current !== "away" ? revealAt(laid, kept, boxOf(t, added).top) : kept;
      if (added && !under && !atEnd(laid, to) && !unseen.current?.isConnected) unseen.current = added;
      at.current = atEnd(laid, to) ? "end" : "away";
      keep(t, laid, kept);
      place(t, laid, to, gently);
      return;
    }

    if (at.current === "question" && asked.current) {
      const kept = backTo(t, asked.current);
      // Never back up, and never for a change inside what is there already: only for something new.
      const want = added ? questionAt(laid, boxOf(t, asked.current.el), cardAfter(t, asked.current.el)) : kept;
      keep(t, laid, kept);
      place(t, laid, Math.max(kept, want), gently);
      return;
    }

    const kept = backTo(t, reading.current);
    keep(t, laid, kept);
    if (at.current === "end") {
      place(t, laid, added ? revealAt(laid, kept, boxOf(t, added).top) : kept, gently);
      return;
    }
    if (added && !unseen.current?.isConnected) unseen.current = added;
    place(t, laid, kept, false);
  };

  /*
   * The window onto the thread changing: the keyboard, the strip with a
   * question on it, the list of cards above, the browser's own window.
   */
  const resized = (t: HTMLElement): void => {
    const laid = measure(t);
    if (at.current === "question" && asked.current?.el.isConnected) {
      place(t, laid, questionAt(laid, boxOf(t, asked.current.el), cardAfter(t, asked.current.el)), false);
      return;
    }
    if (at.current === "end") {
      const kept = room.current?.offsetHeight ?? 0;
      place(t, laid, kept > 0 ? Math.max(here(), bottomOf(laid)) : bottomOf(laid), false);
      return;
    }
    /*
     * The list of cards above opened or folded: what is being read stays
     * where it is on the screen, and the thread is seen more or less of.
     */
    const was = edge.current;
    const shift = was.w === window.innerWidth && was.h === window.innerHeight ? t.getBoundingClientRect().top - was.top : 0;
    place(t, laid, Math.max(0, backTo(t, reading.current) + shift), false);
  };

  // What the observer and the listeners call: always the newest of each.
  const now = useRef({ look, resized, settle, place, backTo, measure });
  now.current = { look, resized, settle, place, backTo, measure };

  /*
   * One observer for the thread and for everything in it. A card opened or
   * folded, a chart turned from bars to a pie, a font that came late: what is
   * being read stays where it is.
   */
  useEffect(() => {
    const t = thread.current;
    if (!t || typeof ResizeObserver === "undefined") return;
    const seen = new ResizeObserver(() => {
      const before = height.current;
      const tall = t.clientHeight;
      height.current = tall;
      if (tall === 0) return;
      const does = now.current;
      if (before === 0 || late.current) {
        // Shown again: where it was, and whatever was said meanwhile by the same rules.
        if (landed.current) t.scrollTop = put.current;
        const missed = late.current || !landed.current;
        late.current = false;
        if (missed) {
          does.look(t, false);
          return;
        }
      }
      if (!landed.current) return;
      if (before !== tall) {
        does.resized(t);
        return;
      }
      const laid = does.measure(t);
      // What was just said is told of here too: a view still moving to it goes on moving.
      does.place(t, laid, does.backTo(t, at.current === "question" ? asked.current : reading.current), moving.current !== 0);
    });
    watch.current = seen;
    seen.observe(t);
    for (const el of kids(t)) {
      seen.observe(el);
      watched.current.add(el);
    }
    // Their own hand on it while it is still moving: it stops there.
    t.addEventListener("wheel", halt, { passive: true });
    t.addEventListener("touchmove", halt, { passive: true });
    return () => {
      seen.disconnect();
      watch.current = null;
      watched.current.clear();
      t.removeEventListener("wheel", halt);
      t.removeEventListener("touchmove", halt);
      halt();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    const t = thread.current;
    if (!t) return;
    if (t.clientHeight === 0) {
      late.current = true;
      return;
    }
    now.current.look(t, true);
  }, [turns, busy, onItsWay]);

  const onScroll = useCallback((): void => {
    const t = thread.current;
    if (!t || t.clientHeight === 0 || !landed.current) return;
    if (moving.current || Math.abs(t.scrollTop - put.current) <= 2) return;
    // The keyboard or the window did this, not a hand: `resized` puts the view where it belongs.
    if (t.clientHeight !== height.current) return;
    const up = t.scrollTop < put.current;
    put.current = t.scrollTop;
    const laid = now.current.measure(t);
    /*
     * Up is away, even with the last thing said still on screen: they went
     * back to read something, and an answer that comes must not take it from
     * under their eyes. Down to the end is the end again.
     */
    at.current = !up && atEnd(laid, t.scrollTop) ? "end" : "away";
    now.current.settle(t, laid);
  }, []);

  const sent = useCallback((): void => {
    sending.current = true;
  }, []);

  const hold = useCallback((el: HTMLElement | undefined): void => {
    const t = thread.current;
    if (!t || !el) return;
    const r = el.getBoundingClientRect();
    pressed.current = { el, page: r.top, tall: r.height };
  }, []);

  const show = useCallback((el: HTMLElement | undefined): void => {
    const t = thread.current;
    if (!t || !el || t.clientHeight === 0) return;
    const laid = measure(t);
    const from = here();
    const to = showAt(laid, from, boxOf(t, el));
    if (to === from) return;
    at.current = atEnd(laid, to) ? "end" : "away";
    place(t, laid, to, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toLatest = useCallback((): void => {
    const t = thread.current;
    if (!t) return;
    const laid = measure(t);
    const fresh = unseen.current?.isConnected ? unseen.current : null;
    unseen.current = null;
    // What is new is read from what it answers, when that is theirs and just above it.
    const above = fresh?.previousElementSibling;
    const to = fresh ? landAt(laid, boxOf(t, above && isYou(above) ? above : fresh).top) : bottomOf(laid);
    at.current = atEnd(laid, to) ? "end" : "away";
    place(t, laid, Math.max(to, here()), true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { thread, room, under, onScroll, sent, hold, show, toLatest };
}
