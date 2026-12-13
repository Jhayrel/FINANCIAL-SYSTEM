/**
 * The Planner's closed lists: paid, skipped and removed apart (owner, 13
 * December 2026: "in planner separate too the skipped"), each by month with
 * its total. Invented plans only.
 */
import { describe, expect, it } from "vitest";
import { closedByMonth, closedViews, makePlan, NO_DATE, removePlan, skipPlan, viewOf, type Plan, type PlanView } from "./planner";

const base = (id: string, amount: number, due: string): Plan => makePlan({ title: `Plan ${id}`, amount, due, dueKind: "day", item: "Fun", wallet: "Wallet A", need: false, setAside: true, notes: "" }, "2026-10-01", "owner", id);
const view = (plan: Plan, state: PlanView["state"], paid = 0): PlanView => ({ plan, state, paid, left: Math.max(0, plan.amount - paid), daysTo: 0, words: "", goneNote: "", goal: null, perMonth: 0, counts: false });
const paidOn = (id: string, amount: number, paid: number, on: string): PlanView => view({ ...base(id, amount, on), status: "done", closedOn: on } as Plan, "paid", paid);

describe("closed plans", () => {
  it("keeps paid, skipped and removed apart", () => {
    const skipped = view(skipPlan(base("s", 120_000, "2026-11-20"), "2026-11-09", "changed my mind"), "skipped");
    const removed = view(removePlan(base("r", 100_000, "2026-11-08"), "2026-11-05"), "removed");
    const paid = paidOn("p", 40_000, 39_000, "2026-11-14");
    const open = view(base("o", 50_000, "2026-12-31"), "later");
    const c = closedViews([skipped, removed, paid, open]);
    expect(c.done.map((v) => v.plan.id)).toEqual(["p"]);
    expect(c.skipped.map((v) => v.plan.id)).toEqual(["s"]);
    expect(c.removed.map((v) => v.plan.id)).toEqual(["r"]);
  });

  it("the skipped state, from a real skip, lands under Skipped", () => {
    const p = skipPlan(base("s2", 250_000, "2026-12-28"), "2026-12-03");
    const v = viewOf(p, { transactions: [], accounts: [], asOf: "2026-12-13" });
    expect(closedViews([v]).skipped).toHaveLength(1);
    expect(closedViews([v]).done).toHaveLength(0);
  });

  it("groups by the month closed in, newest first, with paid against planned", () => {
    const months = closedByMonth([paidOn("a", 90_000, 87_500, "2026-12-13"), paidOn("b", 610_000, 609_500, "2026-11-26"), paidOn("c", 40_000, 39_000, "2026-11-14"), paidOn("d", 100_000, 100_000, "2026-11-05")], "done");
    expect(months.map((m) => [m.month, m.views.length, m.total, m.againstPlanned])).toEqual([
      ["2026-12", 1, 87_500, -2_500],
      ["2026-11", 3, 609_500 + 39_000 + 100_000, -500 - 1_000],
    ]);
  });

  it("skipped months total what was not spent", () => {
    const months = closedByMonth([view(skipPlan(base("x", 250_000, "2026-12-28"), "2026-12-03"), "skipped"), view(skipPlan(base("y", 110_000, "2026-11-29"), "2026-11-18"), "skipped")], "skipped");
    expect(months.map((m) => [m.month, m.total])).toEqual([
      ["2026-12", 250_000],
      ["2026-11", 110_000],
    ]);
  });

  it("a closed plan with no date and no closing day never lands in year 9999", () => {
    const odd = view({ ...base("n", 10_000, NO_DATE), status: "skipped", closedOn: undefined } as Plan, "skipped");
    expect(closedByMonth([odd], "skipped")[0]!.month).toBe("2026-10");
  });
});
