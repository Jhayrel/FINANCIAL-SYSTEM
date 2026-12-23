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

/** Which fields share a line where the form has height to spare, and where it has not. */
export interface FormLines<K extends string> {
  /** The form as it reads best: the buttons for the day and the fold have lines of their own. */
  readonly roomy: ReadonlySet<K>;
  /** A form in a window that is not tall: those share lines too, before anything has to scroll. */
  readonly close: ReadonlySet<K>;
  /** Which field shares the line of the one asked about, in `close`. */
  readonly beside: (field: K) => K | undefined;
}

/**
 * The two arrangements of one form, for the style sheet to choose between by
 * the height it has (`.fms-field--half` and `.fms-field--close`).
 *
 * `own` are the fields drawn as a row of buttons, or a bar across the form:
 * Today, Yesterday and the date; One day and Date range; More details. The
 * owner asked for those back as they were, the same day a release had made
 * them small links to save the height ("i really want the buttons").
 */
export function formLines<K extends string>(fields: readonly K[], own: readonly K[], alone: "first" | "last" = "last"): FormLines<K> {
  const close = inPairs(fields, alone);
  const order = [...close];
  // A line of its own parts what is before it from what is after, so each side makes its own pairs.
  const runs: K[][] = [[]];
  for (const f of fields) {
    if (own.includes(f)) runs.push([]);
    else runs.at(-1)?.push(f);
  }
  return {
    roomy: new Set(runs.flatMap((run) => [...inPairs(run, alone)])),
    close,
    beside: (field) => {
      const at = order.indexOf(field);
      return at < 0 ? undefined : order[at % 2 === 0 ? at + 1 : at - 1];
    },
  };
}
