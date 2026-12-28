/**
 * What the database sends back, held to what the screen already shows.
 *
 * Every save is shown at once, and then the database answers with the whole
 * ledger again: once when this device has it, once when the server does. Each
 * answer arrived as a new list of new rows, so every figure on the screen was
 * worked out again, twice, to come to the same thing. On a phone that was the
 * lag after every "Add to ledger" (owner, 28 December 2026).
 *
 * The answer is still the truth: anything different replaces what is shown.
 * Only what is the same is kept as it is, so nothing is worked out for it.
 */

/** Equal all the way down. A field left out and one set to nothing are the same. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => sameValue(v, b[i]));
  }
  const x = a as Readonly<Record<string, unknown>>;
  const y = b as Readonly<Record<string, unknown>>;
  for (const key in x) if (!sameValue(x[key], y[key])) return false;
  for (const key in y) if (!(key in x) && y[key] !== undefined) return false;
  return true;
}

/** The value sent, or the one held when they say the same. */
export const keepValue = <T>(held: T, sent: T): T => (sameValue(held, sent) ? held : sent);

/** The rows sent, each kept as the object already held when nothing in it changed; the very list held when nothing did. */
export function keepSame<T extends { readonly id: string }>(held: readonly T[], sent: readonly T[]): readonly T[] {
  const byId = new Map(held.map((t) => [t.id, t]));
  let same = held.length === sent.length;
  const next = sent.map((t, i) => {
    const was = byId.get(t.id);
    const row = was && sameValue(was, t) ? was : t;
    if (same && held[i] !== row) same = false;
    return row;
  });
  return same ? held : next;
}
