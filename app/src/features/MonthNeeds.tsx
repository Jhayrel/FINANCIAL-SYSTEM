/**
 * What the month needs, and what is left to spend once each part is kept
 * back (`domain/monthNeeds.ts`). Every part has a tick: untick allocations,
 * plans or early next month to see the figure without them. With every tick
 * on, the last line is safe to spend; with only bills, subscriptions and
 * debt, it is Bills only. The owner, 17 December 2026: "how much money I
 * need to cover this month, with my current balance how much can I spend,
 * with allocation, without allocation, with and without planning".
 */
import { useMemo, useState } from "react";

import { Checkbox } from "../components/forms";
import { Money } from "../components/primitives";
import { formatMoney } from "../domain/money";
import type { MonthNeeds as Needs, NeedKey } from "../domain/monthNeeds";
import { needSteps } from "../domain/monthNeeds";

export function MonthNeedsView({ needs, name, compact = false }: { needs: Needs; name: string; compact?: boolean }) {
  const [leftOut, setLeftOut] = useState<ReadonlySet<NeedKey>>(new Set());
  const steps = useMemo(() => needSteps(needs, leftOut), [needs, leftOut]);
  const shown = steps.filter((s) => s.amount > 0);
  const end = steps[steps.length - 1];
  const spare = needs.wallets - needs.monthNeed;
  const toggle = (key: NeedKey, on: boolean) =>
    setLeftOut((was) => {
      const next = new Set(was);
      if (on) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <div className="fms-needs">
      {!compact && (
      <div className="fms-needs-head">
        <div>
          <span className="t-label">Still to pay</span>
          <Money value={needs.monthNeed} size="l" />
          <span className="t-small fms-needs-hint">Bills, subscriptions, debt, allocations and plans</span>
        </div>
        <div>
          <span className="t-label">Wallets hold</span>
          <Money value={needs.wallets} size="l" />
          <span className="t-small fms-needs-hint">Spending wallets, today</span>
        </div>
        <div>
          <span className="t-label">{spare >= 0 ? "To spare" : "Short"}</span>
          <Money value={Math.abs(spare)} size="l" tone={spare >= 0 ? "var(--ok)" : "var(--over)"} />
          <span className="t-small fms-needs-hint">{spare >= 0 ? `After all of ${name}'s needs` : `${name}'s needs are more than the wallets`}</span>
        </div>
      </div>
      )}

      {shown.length === 0 ? (
        <p className="t-body" style={{ margin: 0, color: "var(--ink-2)" }}>
          Nothing is still to pay. Everything in the wallets is free to spend.
        </p>
      ) : (
        <ol className="fms-needs-steps" data-air aria-label="The wallets, less each part kept back">
          <li className="fms-needs-row fms-needs-row--start">
            <span className="t-body">In the wallets</span>
            <span />
            <Money value={needs.wallets} size="s" />
            <span />
          </li>
          {shown.map((s) => (
            <li key={s.key} className={s.kept ? "fms-needs-row" : "fms-needs-row is-out"}>
              <span className="fms-needs-what">
                <Checkbox
                  checked={s.kept}
                  onChange={(on) => toggle(s.key, on)}
                  label={<span className="t-body">{s.label}</span>}
                />
                <span className="t-small fms-needs-names">
                  {s.names
                    .slice(0, 4)
                    .map((n) => `${n.name} ${formatMoney(n.amount)}`)
                    .join(", ")}
                  {s.names.length > 4 ? `, ${s.names.length - 4} more` : ""}
                </span>
              </span>
              <Money value={s.kept ? -s.amount : 0} size="s" tone={s.kept ? "var(--ink-2)" : "var(--ink-3)"} />
              <span className="fms-needs-left">
                <Money value={s.left} size="s" />
                <span className="t-small fms-needs-hint">left</span>
              </span>
              <span className="fms-needs-left">
                <Money value={s.today} size="s" tone={s.left < 0 ? "var(--over)" : undefined} />
                <span className="t-small fms-needs-hint">today</span>
              </span>
            </li>
          ))}
        </ol>
      )}

      {end && shown.length > 0 && (
        <p className="t-body fms-needs-end">
          {end.left < 0
            ? `With these kept back nothing is safe to spend: they need ${formatMoney(-end.left)} more than the wallets hold.`
            : `With these kept back: ${formatMoney(end.today)} today, then ${formatMoney(end.after)} a day for the ${end.days - 1} days after.`}{" "}
          <span style={{ color: "var(--ink-3)" }}>
            {leftOut.size === 0
              ? "Every tick on is safe to spend. Untick a part to see what is left without it."
              : "A part left out still has to be paid: spending its money leaves it waiting for money still to come."}
          </span>
        </p>
      )}
    </div>
  );
}
