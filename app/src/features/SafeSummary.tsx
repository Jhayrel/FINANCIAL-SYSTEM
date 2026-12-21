/**
 * Safe to spend in one list (`domain/safeSummary.ts`), as the Dashboard and
 * Insights both show it, so the two screens never say different figures.
 */
import { Money } from "../components/primitives";
import type { SafeSummary } from "../domain/safeSummary";

/**
 * `compact`: the Dashboard's rows, label and figure only, the same on a
 * phone and a wide screen (owner, 21 December 2026: "more simple and
 * cleaner ... good ui for phone and pc"). Insights keeps what each figure
 * is under it.
 */
export function SafeSummaryView({ summary, skipToday = false, compact = false, hideCheck = false }: { summary: SafeSummary; skipToday?: boolean; compact?: boolean; hideCheck?: boolean }) {
  return (
    <div className={`fms-safe-sum${compact ? " is-compact" : ""}`}>
      <dl>
        {summary.lines
          .filter((l) => !(skipToday && l.key === "today"))
          .map((l) => (
            <div key={l.key} className="fms-safe-sum-row" title={compact ? l.hint : undefined}>
              <dt>
                <span className="t-body">{l.label}</span>
                {!compact && <span className="t-caption">{l.hint}</span>}
              </dt>
              <dd>
                <Money value={l.value} tone={l.short ? "var(--over)" : undefined} />
              </dd>
            </div>
          ))}
      </dl>
      {!hideCheck && (
        <p className={`t-caption fms-safe-sum-check${summary.covered ? "" : " is-short"}`}>
          <span aria-hidden="true">{summary.covered ? "\u2713" : "\u2717"}</span> {summary.coveredWords}
        </p>
      )}
    </div>
  );
}
