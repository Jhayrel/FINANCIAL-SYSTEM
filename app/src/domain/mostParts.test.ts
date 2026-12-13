/**
 * The budget card's column adds up with nothing made up to balance it.
 *
 * With the wallets unable to cover a plan, the card showed the plan as "+"
 * and took it back off as "Kept for savings", which nobody had kept (owner's
 * Budget screen, 14 December 2026). Invented figures.
 */
import { describe, expect, it } from "vitest";

import { mostParts, mostWords } from "./incomeBudget";

const sum = (p: ReturnType<typeof mostParts>) => p.spent + p.held + p.plans + p.safe - p.kept;

describe("mostParts", () => {
  it("a plan the wallets cannot cover is not counted, and is said as short", () => {
    const ib = { spent: 150000, safe: 0, plans: 100000, payable: 0, keptBack: 0, most: 150000 };
    const p = mostParts(ib);
    expect(p).toEqual({ spent: 150000, held: 0, plans: 0, plansShort: 100000, safe: 0, kept: 0 });
    expect(sum(p)).toBe(ib.most);
    expect(mostWords(ib)).toBe("₱1,500.00 spent and ₱0.00 safe to spend");
  });

  it("a plan half covered counts the half", () => {
    const ib = { spent: 150000, safe: 0, plans: 100000, payable: 40000, keptBack: 0, most: 190000 };
    const p = mostParts(ib);
    expect([p.plans, p.plansShort]).toEqual([40000, 60000]);
    expect(sum(p)).toBe(ib.most);
  });

  it("allocations are what is left after safe to spend and the plans", () => {
    const ib = { spent: 150000, safe: 20000, plans: 30000, payable: 80000, keptBack: 0, most: 230000 };
    const p = mostParts(ib);
    expect([p.safe, p.plans, p.held, p.plansShort]).toEqual([20000, 30000, 30000, 0]);
    expect(sum(p)).toBe(ib.most);
  });

  it("a split kept for savings is a real line, taken off", () => {
    const ib = { spent: 150000, safe: 50000, plans: 0, payable: 50000, keptBack: 20000, most: 180000 };
    const p = mostParts(ib);
    expect(p.kept).toBe(20000);
    expect(sum(p)).toBe(ib.most);
    expect(mostWords(ib)).toBe("₱1,500.00 spent and ₱500.00 safe to spend, less ₱200.00 kept for savings");
  });
});
