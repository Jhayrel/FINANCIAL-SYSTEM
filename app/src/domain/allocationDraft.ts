/**
 * What the allocation in the form would do, before it is saved (docs/17 A8).
 *
 * The owner, 22 December 2026, on the pop-up it is typed in: "fix the logic
 * etc not just remove the scroll ... sync it properly". It said the amount and
 * nothing else: that some of the kind was spent already, and what the change
 * did to safe to spend, were found out after pressing Add. Both are said as it
 * is typed, worked out by the save itself (`applyAllocationChange`), the list
 * on Budget (`monthAllocations`) and the chat's card (`allocationEffect`), so
 * the four agree to the centavo.
 *
 * Pure: a change in, words out.
 */
import { applyAllocationChange, type ApplyContext } from "./allocationApply";
import { allocationEffect } from "./allocationChange";
import { spreadCovered } from "./covers";
import { formatMoney, type Centavos } from "./money";
import { monthAllocations, monthWords, type AllocationChange, type AllocationLine } from "./monthAllocation";

export interface AllocationDraft {
  /** Why it cannot be saved as it is, in the save's own words; null when it can. */
  readonly why: string | null;
  /** What is spent of it already and what it does to safe to spend. Empty while it cannot be saved. */
  readonly says: string;
  /** More of the kind is spent already than it sets aside: said in the warning colour. */
  readonly over: boolean;
}

export interface DraftContext extends Omit<ApplyContext, "newId"> {
  /** Every allocation, every month, removed ones too. */
  readonly lines: readonly AllocationLine[];
  /** Safe to spend as it stands, for the month that is running. */
  readonly safe?: Centavos | undefined;
}

export function allocationDraft(change: Extract<AllocationChange, { readonly kind: "add" | "edit" }>, ym: string, ctx: DraftContext): AllocationDraft {
  const done = applyAllocationChange(ctx.lines, change, { reference: ctx.reference, transactions: ctx.transactions, asOf: ctx.asOf, newId: () => "draft" });
  if (!done.ok) return { why: done.why, says: "", over: false };
  const month = monthAllocations(done.lines, spreadCovered(ctx.transactions), ym, ctx.asOf);
  if (month.phase !== "running") return { why: null, says: `It holds from the 1st of ${monthWords(ym)}.`, over: false };
  const status = month.lines.find((s) => s.line.id === done.line?.id);
  const over = status !== undefined && status.left < 0;
  const spent = !status || status.spent <= 0 ? "" : over ? `${formatMoney(status.spent)} is spent on it already, ${formatMoney(-status.left)} more than this. ` : `${formatMoney(status.spent)} of it is spent already, ${formatMoney(status.left)} left. `;
  return { why: null, says: `${spent}${allocationEffect(ctx.lines, done.lines, ctx)}`, over };
}
