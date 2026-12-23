import { useState, type ReactNode } from "react";

import { useMediaQuery } from "../features/useMediaQuery";

/**
 * A part of a card that a phone opens on a tap and a computer shows open.
 *
 * The owner, 13 December 2026: "dont show some part if not needed like
 * expand specially in phone". A phone's Dashboard was six screens of lines;
 * the headline figures stay, and how each was worked out is one tap away.
 * Once opened or closed by hand, it stays as it was left until the page
 * reloads.
 */
/**
 * `still`: shown whole under its name, with nothing to press, where it has a side of the card to itself.
 * `closed`: a detail nobody needs at a glance, closed at first on a computer too.
 */
export function Fold({ summary, children, still = false, closed = false }: { summary: string; children: ReactNode; still?: boolean; closed?: boolean }) {
  const wide = useMediaQuery("(min-width: 1024px)");
  const [chosen, setChosen] = useState<boolean | null>(null);
  const open = chosen ?? (wide && !closed);
  if (still)
    return (
      <div className="fms-still">
        <h3 className="t-label fms-still-name">{summary}</h3>
        {children}
      </div>
    );
  return (
    <details
      className="fms-fold"
      open={open}
      onToggle={(e) => {
        const now = (e.currentTarget as HTMLDetailsElement).open;
        if (now !== open) setChosen(now);
      }}
    >
      <summary className="t-caption fms-fold-summary">
        <span>{summary}</span>
        <span className="fms-fold-mark" aria-hidden />
      </summary>
      {children}
    </details>
  );
}
