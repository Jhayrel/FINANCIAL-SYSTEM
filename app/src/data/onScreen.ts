/**
 * A request that outlives the app being put away.
 *
 * The owner, 2 December 2026: "the ai like if I close it or switch to
 * another tab or something it is failing even in phone". Two things did it.
 *
 *   The clock. Every time limit was a plain timer. A phone that leaves the
 *   browser stops the page, and on return every timer that ran out while it
 *   was away fires at once: an answer on its way was called off as "took
 *   too long" the moment the owner came back.
 *
 *   The connection. A phone can drop a request the page is not on screen
 *   for. It failed as "could not reach the AI endpoint", and nothing tried
 *   again.
 *
 * So a time limit here counts only the time the page is on screen, and a
 * request that failed while the page was away is sent again once it is back
 * (a few times at most). Stop still stops: a request called off by the
 * owner is never sent again.
 */

const page = (): Document | null => (typeof document === "undefined" ? null : document);

/** True while the page is on screen, and always where there is no page (tests, the server). */
export const isOnScreen = (): boolean => page()?.visibilityState !== "hidden";

/**
 * Calls `fire` after `ms` of the page being on screen. Time away does not
 * count. Returns a function that cancels it.
 */
export function onScreenTimeout(ms: number, fire: () => void): () => void {
  const d = page();
  if (!d) {
    const t = setTimeout(fire, ms);
    return () => clearTimeout(t);
  }
  let left = ms;
  let since = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let over = false;
  const run = (): void => {
    since = Date.now();
    timer = setTimeout(() => {
      timer = null;
      cancel();
      fire();
    }, Math.max(0, left));
  };
  const pause = (): void => {
    if (timer === null) return;
    clearTimeout(timer);
    timer = null;
    left -= Date.now() - since;
  };
  const changed = (): void => {
    if (over) return;
    if (isOnScreen()) {
      if (timer === null) run();
    } else pause();
  };
  const cancel = (): void => {
    if (over) return;
    over = true;
    pause();
    d.removeEventListener("visibilitychange", changed);
  };
  d.addEventListener("visibilitychange", changed);
  if (isOnScreen()) run();
  return cancel;
}

/** Settles when the page is on screen (at once if it is), or when `signal` is aborted. */
export function whenOnScreen(signal?: AbortSignal): Promise<void> {
  const d = page();
  if (!d || isOnScreen() || signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const done = (): void => {
      d.removeEventListener("visibilitychange", changed);
      signal?.removeEventListener("abort", done);
      resolve();
    };
    const changed = (): void => {
      if (isOnScreen()) done();
    };
    d.addEventListener("visibilitychange", changed);
    signal?.addEventListener("abort", done, { once: true });
  });
}

/** Whether the page left the screen at any moment since it was made. */
function awayWatch(): { away: () => boolean; stop: () => void } {
  const d = page();
  let away = !isOnScreen();
  const changed = (): void => {
    if (!isOnScreen()) away = true;
  };
  d?.addEventListener("visibilitychange", changed);
  return { away: () => away || !isOnScreen(), stop: () => d?.removeEventListener("visibilitychange", changed) };
}

/** How many times a request lost to the page being away is sent again. */
const AWAY_TRIES = 3;

/**
 * One request, with its time limit counted on screen, sent again when it
 * failed while the page was away.
 *
 * `attempt` is given the signal to send with, and should read the whole
 * answer with it, so a connection dropped halfway through the answer is
 * caught too. A failure with the page on screen the whole time is thrown as
 * it was: only time away is forgiven.
 */
export async function throughAway<T>(attempt: (signal: AbortSignal) => Promise<T>, timeoutMs: number, stop?: AbortSignal): Promise<T> {
  for (let round = 0; ; round += 1) {
    const controller = new AbortController();
    const cancel = onScreenTimeout(timeoutMs, () => controller.abort());
    const forward = (): void => controller.abort();
    if (stop?.aborted) controller.abort();
    stop?.addEventListener("abort", forward, { once: true });
    const watch = awayWatch();
    let failure: unknown;
    try {
      return await attempt(controller.signal);
    } catch (error) {
      failure = error;
    } finally {
      cancel();
      watch.stop();
      stop?.removeEventListener("abort", forward);
    }
    if (stop?.aborted || round + 1 >= AWAY_TRIES || !watch.away()) throw failure;
    await whenOnScreen(stop);
    if (stop?.aborted) throw failure;
  }
}
