/** Removing a kind of spending that an allocation or an open plan still uses (what-if review, 13 December 2026). Invented lines. */
import { describe, expect, it } from "vitest";
import { kindUsedBy } from "./kindRename";
import { makeAllocation } from "./monthAllocation";
import { makePlan, skipPlan } from "./planner";

const line = (month: string, kind: string, extra: object = {}) => ({ ...makeAllocation({ name: "", kind, words: "", amount: 10_000, wallet: "" }, month, `${month}-01`, `${kind}-${month}`), ...extra });
const plan = (item: string, id: string) => makePlan({ title: `Buy ${item}`, amount: 5_000, due: "2026-12-30", dueKind: "day", item, wallet: "Wallet A", need: false, setAside: true, notes: "" }, "2026-12-01", "owner", id);

describe("what still uses a kind", () => {
  it("names a live allocation this month and an open plan, whatever the case", () => {
    expect(kindUsedBy("gas", { allocations: [line("2026-12", "Gas")], plans: [plan("Gas", "p1")] }, "2026-12-13")).toEqual(["the Gas allocation", "the plan “Buy Gas”"]);
  });
  it("leaves out past months, removed lines and closed plans", () => {
    const used = kindUsedBy("Gas", { allocations: [line("2026-10", "Gas"), line("2026-12", "Gas", { removedOn: "2026-12-02" })], plans: [skipPlan(plan("Gas", "p2"), "2026-12-05")] }, "2026-12-13");
    expect(used).toEqual([]);
  });
  it("counts a repeating line from an earlier month that still holds", () => {
    expect(kindUsedBy("Gas", { allocations: [line("2026-10", "Gas", { repeat: true })] }, "2026-12-13")).toEqual(["the Gas allocation"]);
  });
});
