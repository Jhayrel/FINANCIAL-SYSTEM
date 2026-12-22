/**
 * Which fields of the Add form share a line on a computer.
 *
 * The whole form is one screen there (owner, 22 December 2026: it "should not
 * be scrollable like its only in 1 screen so all transactions will be done
 * fast"), so its fields go two to a line, in the order they are answered.
 *
 * With an odd number of them one takes a line of its own, so no line is left
 * half empty: the first when that is the field everything else hangs from
 * (whose money it is, which leaves the amount beside its fee), the last
 * otherwise.
 */
export function inPairs<K extends string>(fields: readonly K[], alone: "first" | "last" = "last"): ReadonlySet<K> {
  if (fields.length % 2 === 0) return new Set(fields);
  return new Set(alone === "first" ? fields.slice(1) : fields.slice(0, -1));
}
