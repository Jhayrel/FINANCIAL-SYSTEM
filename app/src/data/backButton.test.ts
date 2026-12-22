/**
 * The phone's Back, with things open over the screen.
 *
 * What went wrong, found 22 December 2026 going through every pop-up: a
 * question open over a sheet had no entry of its own, so Back closed the sheet
 * and left the question; and a question and its sheet closed by one press left
 * an entry behind, so the next Back did nothing.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** A browser's history, as far as this needs it: steps happen later, and say so. */
class FakeHistory {
  entries: unknown[] = [null];
  at = 0;
  listeners: ((e: { state: unknown }) => void)[] = [];
  /** Steps under way: a browser may drop a second one asked for before the first has landed. */
  private moving = false;
  get state(): unknown {
    return this.entries[this.at];
  }
  pushState(state: unknown): void {
    this.entries = [...this.entries.slice(0, this.at + 1), state];
    this.at += 1;
  }
  replaceState(state: unknown): void {
    this.entries[this.at] = state;
  }
  go(n: number): void {
    if (this.moving) return;
    this.moving = true;
    setTimeout(() => {
      this.moving = false;
      this.at = Math.max(0, this.at + n);
      for (const l of this.listeners) l({ state: this.state });
    }, 5);
  }
}

let history: FakeHistory;
let back: () => Promise<void>;
let mod: typeof import("./backButton");
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 25));

beforeEach(async () => {
  vi.resetModules();
  history = new FakeHistory();
  (globalThis as Record<string, unknown>)["window"] = {
    history,
    addEventListener: (name: string, l: (e: { state: unknown }) => void) => {
      if (name === "popstate") history.listeners.push(l);
    },
    setTimeout: (f: () => void, ms: number) => setTimeout(f, ms),
    clearTimeout: (t: ReturnType<typeof setTimeout>) => clearTimeout(t),
  };
  back = async () => {
    history.go(-1);
    await settle();
  };
  mod = await import("./backButton");
});

afterEach(() => {
  delete (globalThis as Record<string, unknown>)["window"];
});

describe("Back, with things open over the screen", () => {
  const shown: string[] = [];
  const open = (name: string, log: string[]): (() => void) => mod.openOverlay(() => log.push(name));

  beforeEach(() => {
    shown.length = 0;
    mod.answerBack((s) => shown.push(s));
    mod.recordScreen("dashboard");
    mod.recordScreen("planner");
  });

  it("closes the question first, then the sheet under it, then goes back a screen", async () => {
    const closed: string[] = [];
    open("sheet", closed);
    open("question", closed);
    await back();
    expect(closed).toEqual(["question"]);
    await back();
    expect(closed).toEqual(["question", "sheet"]);
    expect(shown).toEqual([]);
    await back();
    expect(shown).toEqual(["dashboard"]);
  });

  it("leaves nothing behind when a question and its sheet close on one press", async () => {
    const closed: string[] = [];
    const sheet = open("sheet", closed);
    const question = open("question", closed);
    question();
    sheet();
    await settle();
    expect(history.state).toEqual({ fms: "planner" });
    await back();
    expect(shown).toEqual(["dashboard"]);
  });

  it("whichever of the two closes first", async () => {
    const closed: string[] = [];
    const sheet = open("sheet", closed);
    const question = open("question", closed);
    sheet();
    await settle();
    // The question is still open over it: its entry stays, and so does the sheet's under it.
    await back();
    expect(closed).toEqual(["question"]);
    await settle();
    expect(history.state).toEqual({ fms: "planner" });
    question(); // Closed by Back already: nothing more to do.
    await back();
    expect(shown).toEqual(["dashboard"]);
  });

  it("one sheet opened in place of another: Back closes the new one, and there is no dead press after it", async () => {
    const closed: string[] = [];
    const first = open("plan", closed);
    first();
    open("edit", closed);
    await settle();
    await back();
    expect(closed).toEqual(["edit"]);
    await back();
    expect(shown).toEqual(["dashboard"]);
  });

  it("opened and closed at once is as if it never was", async () => {
    const closed: string[] = [];
    const a = open("a", closed);
    a();
    const b = open("b", closed);
    b();
    await settle();
    expect(history.state).toEqual({ fms: "planner" });
    expect(closed).toEqual([]);
  });

  it("a sheet that closes and shows another screen leaves that screen on top", async () => {
    const closed: string[] = [];
    const sheet = open("sheet", closed);
    sheet();
    mod.recordScreen("budget");
    await settle();
    expect(history.state).toEqual({ fms: "budget" });
    await back();
    expect(shown).toEqual(["planner"]);
  });

  it("does not stay deaf if the browser never says it stepped", async () => {
    vi.useFakeTimers();
    const closed: string[] = [];
    const sheet = open("sheet", closed);
    history.go = () => undefined;
    sheet();
    await vi.advanceTimersByTimeAsync(2100);
    open("next", closed);
    vi.useRealTimers();
    for (const l of history.listeners) l({ state: { fms: "planner" } });
    expect(closed).toEqual(["next"]);
  });
});
