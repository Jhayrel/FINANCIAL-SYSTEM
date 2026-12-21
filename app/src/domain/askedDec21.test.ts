/**
 * The owner's backup of 21 December 2026, replayed. Each case here failed
 * before its fix. Invented rows and names only.
 */
import { describe, expect, it } from "vitest";

import { asksMonthNeeds } from "./monthNeeds";
import { makePlan, type PlanInput } from "./planner";
import { readPlannerAsk } from "./plannerAsk";
import type { ReferenceLists } from "./types";

const asOf = "2026-12-18";
const reference = {
  wallets: ["Cash", "Wallet A"],
  savings: ["Savings A"],
  bills: [],
  subscriptions: [],
  revenueCategories: ["Allowance"],
  spendingTypes: [{ name: "Repairs", remark: "" }],
  stopped: [],
} as unknown as ReferenceLists;

describe("a plan moved to today", () => {
  const input: PlanInput = { title: "Bike tire change", amount: 180_000, due: "2027-01-31", dueKind: "month", item: "Repairs", wallet: "Cash", need: true, setAside: true, notes: "" };
  const plan = makePlan(input, asOf, "owner", "p1");
  const ask = (said: string) => readPlannerAsk(said, { plans: [plan], reference, transactions: [], asOf });

  it.each(["Change the plan tires this month today", "move the tires plan to today", "make the tires plan today", "change the tire plan to today"])("%s", (said) => {
    expect(ask(said)).toMatchObject({ kind: "move", plan: { id: "p1" }, to: asOf, toKind: "day" });
  });

  it("a day said still reads as that day", () => {
    expect(ask("move the bike tire change plan to december 30")).toMatchObject({ kind: "move", to: "2026-12-30" });
  });

  it("a sum said is a new price, not a move", () => {
    expect(ask("change the tire plan to 2500")).toMatchObject({ kind: "amount", amount: 250_000 });
  });
});

describe("a status question is the month's needs, never a chart", () => {
  it.each(["I need to know all things what is paid and what needs to cover", "what is already paid and what is left", "what still needs to be paid this month"])("%s", (said) => {
    expect(asksMonthNeeds(said)).toBe(true);
  });
  it("an entry is not one", () => {
    expect(asksMonthNeeds("paid 300 for the water bill")).toBe(false);
  });
});
