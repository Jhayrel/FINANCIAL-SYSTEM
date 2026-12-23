import { describe, expect, it } from "vitest";
import { atEnd, bottomOf, FOOT, landAt, LEAD, moreUnder, pressedAt, questionAt, revealAt, roomUnder, showAt, TAIL_OF_LONG } from "./chatView";

/** A thread by where things are in it: the view's height, and where what was said ends. */
const laid = (view: number, end: number): { view: number; end: number } => ({ view, end });

describe("a message just sent", () => {
  it("goes to the top of the view, however long the chat above it", () => {
    expect(questionAt(laid(650, 4100), { top: 4000, bottom: 4036 }, null)).toBe(4000 - LEAD);
    expect(questionAt(laid(650, 60), { top: 8, bottom: 44 }, null)).toBe(0);
  });

  it("stays there while a long answer comes under it: the first line is read first, never the last", () => {
    const before = questionAt(laid(650, 4100), { top: 4000, bottom: 4036 }, null);
    const after = questionAt(laid(650, 7000), { top: 4000, bottom: 4036 }, null);
    expect(after).toBe(before);
  });

  it("has room kept under it, so a short answer does not pull it back down", () => {
    const at = questionAt(laid(650, 4100), { top: 4000, bottom: 4036 }, null);
    // The thread can be scrolled exactly as far as the view stands, and no further.
    expect(roomUnder(laid(650, 4100), at)).toBe(at + 650 - FOOT - 4100);
    expect(roomUnder(laid(650, 7000), at)).toBe(0);
  });

  it("shows only its last lines when it is a long paste, so the answer is on screen", () => {
    const at = questionAt(laid(700, 5000), { top: 3000, bottom: 4000 }, null);
    expect(4000 - at).toBe(TAIL_OF_LONG);
    // The tab bar coming back takes 52 of the view: nothing on screen moves for it.
    expect(questionAt(laid(648, 5000), { top: 3000, bottom: 4000 }, null)).toBe(at);
    // With the keyboard up there is less room, so less of it is kept.
    expect(4000 - questionAt(laid(240, 5000), { top: 3000, bottom: 4000 }, null)).toBe(60);
  });
});

describe("a card under the message", () => {
  it("is left alone when its buttons are in view", () => {
    expect(questionAt(laid(650, 1300), { top: 1000, bottom: 1036 }, { top: 1044, bottom: 1300 })).toBe(1000 - LEAD);
  });

  it("comes up just enough for its buttons to be seen", () => {
    const at = questionAt(laid(300, 1330), { top: 1000, bottom: 1036 }, { top: 1044, bottom: 1320 });
    expect(at + 300).toBe(1320 + LEAD);
    expect(at).toBeLessThanOrEqual(1044 - LEAD);
  });

  it("taller than the view, it is read from its own first line", () => {
    expect(questionAt(laid(250, 1500), { top: 1000, bottom: 1036 }, { top: 1044, bottom: 1480 })).toBe(1044 - LEAD);
  });

  it("does not skip a real answer written before it", () => {
    expect(questionAt(laid(600, 2000), { top: 1000, bottom: 1036 }, { top: 1400, bottom: 1700 })).toBe(1000 - LEAD);
  });
});

describe("what comes later", () => {
  it("is brought up from its first line, and never moves the view back up", () => {
    expect(revealAt(laid(600, 2000), 1300, 1950)).toBe(bottomOf(laid(600, 2000)));
    expect(revealAt(laid(600, 3000), 1300, 1950)).toBe(1950 - LEAD);
    expect(revealAt(laid(600, 2000), 1900, 1950)).toBe(1900);
  });

  it("is told of with an arrow only when it is worth one", () => {
    expect(moreUnder(laid(600, 1000), 380)).toBe(false);
    expect(moreUnder(laid(600, 1000), 300)).toBe(true);
    expect(atEnd(laid(600, 1000), 345)).toBe(true);
    expect(atEnd(laid(600, 1000), 300)).toBe(false);
  });
});

describe("a card pressed", () => {
  it("stays where it is on the screen, folded or not", () => {
    // Its top 200 down the view: folded from 240 to 44, it is still 200 down.
    expect(pressedAt(laid(650, 2000), 1300, { top: 1500, bottom: 1544 }, 240)).toBe(1300);
    // A press that changes something on it, its top above the view: nothing moves.
    expect(pressedAt(laid(300, 2000), 1300, { top: 1200, bottom: 1620 }, 420)).toBe(1300);
  });

  it("folded above the view, its line is brought in, with the next card under it", () => {
    expect(pressedAt(laid(300, 2000), 1300, { top: 1200, bottom: 1244 }, 420)).toBe(1200 - LEAD);
  });

  it("folded above the view with nothing after it, the end of the chat is shown, not a blank under the line", () => {
    expect(pressedAt(laid(300, 1244), 1300, { top: 1200, bottom: 1244 }, 420)).toBe(bottomOf(laid(300, 1244)));
  });
});

describe("one thing gone to", () => {
  it("moves nothing when it is in view already", () => {
    expect(showAt(laid(600, 3000), 1000, { top: 1100, bottom: 1500 })).toBe(1000);
  });

  it("is brought in from above or below by its nearest edge, or from its first line when it is tall", () => {
    expect(showAt(laid(600, 3000), 1000, { top: 700, bottom: 900 })).toBe(700 - LEAD);
    expect(showAt(laid(600, 3000), 1000, { top: 1500, bottom: 1800 })).toBe(1800 + LEAD - 600);
    expect(showAt(laid(600, 3000), 1000, { top: 1500, bottom: 2600 })).toBe(1500 - LEAD);
  });
});

describe("the conversation opened again", () => {
  it("is at its end when the newest exchange fits, else at its question", () => {
    expect(landAt(laid(600, 2000), 1800)).toBe(bottomOf(laid(600, 2000)));
    expect(landAt(laid(600, 3000), 1800)).toBe(1800 - LEAD);
    expect(landAt(laid(600, 2000), null)).toBe(bottomOf(laid(600, 2000)));
    expect(landAt(laid(600, 200), 8)).toBe(0);
  });
});
