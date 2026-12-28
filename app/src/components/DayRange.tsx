/**
 * Two dates, From and To, for the filters that take any days.
 *
 * A year typed on a keyboard passes through "0002" and "0020" on its way to
 * 2026. Read at once, those emptied the list and put the two boxes the other
 * way round under the hand that was typing. So a date counts only once its
 * year is whole, and the boxes keep what was put in them: the days between the
 * two are shown whichever came first.
 */

import { useState } from "react";

const whole = (d: string): boolean => d === "" || d >= "1990-01-01";

export function DayRange({
  from,
  to,
  min,
  max,
  onChange,
}: {
  from: string;
  to: string;
  min?: string | undefined;
  max?: string | undefined;
  onChange: (from: string, to: string) => void;
}) {
  const given = `${from}..${to}`;
  const [typed, setTyped] = useState({ from, to, given });
  if (typed.given !== given) setTyped({ from, to, given });

  const put = (next: { from: string; to: string }): void => {
    const ready = whole(next.from) && whole(next.to);
    // What is sent comes back as `from` and `to`: marked as seen, so it is not taken for a change from outside.
    setTyped({ ...next, given: ready ? `${next.from}..${next.to}` : given });
    if (ready) onChange(next.from, next.to);
  };

  const box = (label: string, value: string, set: (v: string) => void) => (
    <label className="fms-irange-field">
      <span className="t-label">{label}</span>
      <input type="date" className="t-body fms-control" value={value} min={min} max={max} onChange={(e) => set(e.target.value)} />
    </label>
  );
  return (
    <div className="fms-traildays">
      {box("From", typed.from, (v) => put({ from: v, to: typed.to }))}
      {box("To", typed.to, (v) => put({ from: typed.from, to: v }))}
    </div>
  );
}
