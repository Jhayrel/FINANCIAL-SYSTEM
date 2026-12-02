/**
 * A request that outlives the app being put away (`onScreen.ts`).
 *
 * The page is a stand-in: a document whose visibility the test sets, with
 * fake timers for the clock. "Away" is the page hidden, as a phone hides it
 * when the browser is left or the screen goes off.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onScreenTimeout, throughAway, whenOnScreen } from "./onScreen";

class Page extends EventTarget {
  visibilityState: "visible" | "hidden" = "visible";
  away(): void {
    this.visibilityState = "hidden";
    this.dispatchEvent(new Event("visibilitychange"));
  }
  back(): void {
    this.visibilityState = "visible";
    this.dispatchEvent(new Event("visibilitychange"));
  }
}

let page: Page;

beforeEach(() => {
  vi.useFakeTimers();
  page = new Page();
  vi.stubGlobal("document", page);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("onScreenTimeout", () => {
  it("fires after the time on screen", () => {
    const fire = vi.fn();
    onScreenTimeout(1000, fire);
    vi.advanceTimersByTime(999);
    expect(fire).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fire).toHaveBeenCalledTimes(1);
  });

  it("does not count time away, so coming back does not end it at once", () => {
    const fire = vi.fn();
    onScreenTimeout(1000, fire);
    vi.advanceTimersByTime(400);
    page.away();
    vi.advanceTimersByTime(60_000);
    page.back();
    expect(fire).not.toHaveBeenCalled();
    vi.advanceTimersByTime(599);
    expect(fire).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fire).toHaveBeenCalledTimes(1);
  });

  it("is called off by the function it returns", () => {
    const fire = vi.fn();
    const cancel = onScreenTimeout(1000, fire);
    cancel();
    vi.advanceTimersByTime(5000);
    page.away();
    page.back();
    vi.advanceTimersByTime(5000);
    expect(fire).not.toHaveBeenCalled();
  });

  it("started while away, waits for the page to be on screen", () => {
    page.away();
    const fire = vi.fn();
    onScreenTimeout(1000, fire);
    vi.advanceTimersByTime(10_000);
    expect(fire).not.toHaveBeenCalled();
    page.back();
    vi.advanceTimersByTime(1000);
    expect(fire).toHaveBeenCalledTimes(1);
  });
});

describe("whenOnScreen", () => {
  it("settles at once on screen, and on return when away", async () => {
    await expect(whenOnScreen()).resolves.toBeUndefined();
    page.away();
    let done = false;
    void whenOnScreen().then(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(done).toBe(false);
    page.back();
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(true);
  });

  it("settles when stopped, so a stop is never left waiting", async () => {
    page.away();
    const stop = new AbortController();
    let done = false;
    void whenOnScreen(stop.signal).then(() => {
      done = true;
    });
    stop.abort();
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(true);
  });
});

describe("throughAway", () => {
  it("gives the answer when nothing goes wrong", async () => {
    const attempt = vi.fn(async () => "answer");
    await expect(throughAway(attempt, 1000)).resolves.toBe("answer");
    expect(attempt).toHaveBeenCalledTimes(1);
  });

  it("sends again on return when the request was lost while away", async () => {
    let calls = 0;
    const attempt = vi.fn(async () => {
      calls += 1;
      if (calls === 1) {
        page.away();
        throw new TypeError("Failed to fetch");
      }
      return "answer";
    });
    const result = throughAway(attempt, 1000);
    await vi.advanceTimersByTimeAsync(0);
    expect(attempt).toHaveBeenCalledTimes(1);
    page.back();
    await expect(result).resolves.toBe("answer");
    expect(attempt).toHaveBeenCalledTimes(2);
  });

  it("does not send again a failure with the page on screen the whole time", async () => {
    const attempt = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    await expect(throughAway(attempt, 1000)).rejects.toThrow("Failed to fetch");
    expect(attempt).toHaveBeenCalledTimes(1);
  });

  it("never sends again what the owner stopped", async () => {
    const stop = new AbortController();
    const attempt = vi.fn(async (signal: AbortSignal) => {
      page.away();
      stop.abort();
      expect(signal.aborted).toBe(true);
      throw new DOMException("aborted", "AbortError");
    });
    await expect(throughAway(attempt, 1000, stop.signal)).rejects.toThrow("aborted");
    page.back();
    await vi.advanceTimersByTimeAsync(0);
    expect(attempt).toHaveBeenCalledTimes(1);
  });

  it("gives up after a few tries, so a request that cannot get through ends", async () => {
    const attempt = vi.fn(async () => {
      page.away();
      throw new TypeError("Failed to fetch");
    });
    const result = throughAway(attempt, 1000);
    const settled = result.catch((e: unknown) => e);
    for (let i = 0; i < 5; i += 1) {
      await vi.advanceTimersByTimeAsync(0);
      page.back();
    }
    expect(await settled).toBeInstanceOf(TypeError);
    expect(attempt).toHaveBeenCalledTimes(3);
  });

  it("times out on screen time only: an answer slower than the limit while away still arrives", async () => {
    const attempt = vi.fn(
      (signal: AbortSignal) =>
        new Promise<string>((resolve, reject) => {
          const t = setTimeout(() => resolve("answer"), 5000);
          signal.addEventListener("abort", () => {
            clearTimeout(t);
            reject(new DOMException("aborted", "AbortError"));
          });
        }),
    );
    const result = throughAway(attempt, 1000);
    page.away();
    await vi.advanceTimersByTimeAsync(5000);
    await expect(result).resolves.toBe("answer");
  });

  it("still times out on screen", async () => {
    const attempt = vi.fn(
      (signal: AbortSignal) =>
        new Promise<string>((_, reject) => {
          signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        }),
    );
    const result = throughAway(attempt, 1000).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await result).toBeInstanceOf(DOMException);
    expect(attempt).toHaveBeenCalledTimes(1);
  });
});
