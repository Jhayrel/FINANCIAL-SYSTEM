/**
 * A plan's payment, linked for less and then edited up to the whole.
 *
 * The owner, 2 December 2026: a plan to pay a credit line was linked to a
 * payment saved as less than the plan, the rest typed in Fee. The payment was
 * edited to the whole amount, and the plan stayed "Part paid" with nothing
 * left and "Pay the remaining ₱0.00", which offered the whole amount again:
 * "error pay 0 instead of done". The figures here are invented.
 */

import { describe, expect, it } from "vitest";

import { coveredByEdit, linkPayments, makePlan, paidInFull, statusNow, viewOf, type PlanInput } from "./planner";
import type { Transaction } from "./types";

const asOf = "2026-12-02";
const input: PlanInput = { title: "Pay the line", amount: 327_600, due: "2026-12-06", item: "", wallet: "Maya", debtId: "line", need: true, setAside: false, notes: "" };
const payment = (amount: number): Transaction =>
  ({
    id: "pay",
    recordNumber: 50,
    date: asOf,
    type: "Debt",
    fromWallet: "Maya",
    toWallet: "",
    category: "",
    item: "Pay Later",
    description: "",
    amount,
    fee: 0,
    total: amount,
    notes: "",
    status: "Paid",
    debtId: "line",
    debtEffect: "repay",
  }) as Transaction;
const view = (plan: ReturnType<typeof makePlan>, rows: readonly Transaction[]) => viewOf(plan, { transactions: rows, accounts: [], asOf });

describe("a payment edited up to cover its plan", () => {
  const short = [payment(310_000)];
  const whole = [payment(327_600)];
  const linked = linkPayments(makePlan(input, asOf, "owner", "p1"), ["pay"], short, asOf);

  it("linked for less, the plan is open and part paid", () => {
    expect(linked.status).toBe("open");
    expect(view(linked, short)).toMatchObject({ state: "partly", paid: 310_000, left: 17_600 });
    expect(paidInFull(view(linked, short))).toBe(false);
  });

  it("edited to the whole, the plan is marked paid, as linking it would have", () => {
    const [done] = coveredByEdit([linked], ["pay"], whole, asOf);
    expect(done).toMatchObject({ id: "p1", status: "done", closedOn: asOf });
    expect(done?.settled).toBeUndefined();
    expect(view(done!, whole)).toMatchObject({ state: "paid", left: 0 });
    expect(done).toEqual(linkPayments(makePlan(input, asOf, "owner", "p1"), ["pay"], whole, asOf));
  });

  it("is left alone when the edit does not cover it, or is not one of its payments", () => {
    expect(coveredByEdit([linked], ["pay"], [payment(320_000)], asOf)).toEqual([]);
    expect(coveredByEdit([linked], ["other"], whole, asOf)).toEqual([]);
  });

  it("never touches a plan already closed", () => {
    const skipped = { ...linked, status: "skipped" as const };
    expect(coveredByEdit([skipped], ["pay"], whole, asOf)).toEqual([]);
  });

  it("edited back down, the plan it closed opens again by itself", () => {
    const [done] = coveredByEdit([linked], ["pay"], whole, asOf);
    expect(statusNow(done!, short)).toBe("open");
    expect(view(done!, short)).toMatchObject({ left: 17_600 });
  });

  it("already in that state, it says so and is never offered for paying again", () => {
    // The owner's plan as it was left: open, its payment now the whole.
    const v = view(linked, whole);
    expect(paidInFull(v)).toBe(true);
    expect(v.left).toBe(0);
    expect(v.words).toBe("Paid ₱3,276.00, all of it: mark it paid");
    expect(v.words).not.toMatch(/rest due/);
  });
});
