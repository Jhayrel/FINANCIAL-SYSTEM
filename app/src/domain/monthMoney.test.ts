import { describe, expect, it } from "vitest";
import { budgetAdvice } from "./budgetAdvice";
import { asksMonthMoney, budgetOf, followsMonthMoney, incomesSaid, monthMoney, monthMoneyChart, monthMoneyWords, monthMoneyWorking, monthTalkFrom } from "./monthMoney";
import { DEBTS, LISTS, ROWS, TODAY } from "./smallLedger.testkit";

const asOf = TODAY as never;
const plans = [{ id: "p1", title: "Course", amount: 200_000, due: "2026-09-20", item: "Repairs", wallet: "", category: "Spending", notes: "", status: "open", setAside: true, entryIds: [], createdAt: "2026-08-01", updatedAt: "2026-08-01" }] as never;
const at = (incomes: { label: string; amount: number }[], reference = LISTS) => {
  const input = { transactions: ROWS, reference, budgets: {}, debts: DEBTS, asOf };
  return monthMoney(input, 2026, 9, incomes, budgetAdvice({ transactions: ROWS, year: 2026, month: 9, asOf, debts: DEBTS, spendingTypes: reference.spendingTypes }), 100_000);
};

describe("a month planned on the money said to be coming", () => {
  it("reads each amount with what it is for", () => {
    expect(incomesSaid("I expect 3k allowance and another for the course").map((i) => [i.label, i.amount])).toEqual([["Allowance", 300_000], ["Course", 300_000]]);
    expect(incomesSaid("no I mean I expect 3k allowance and another for the course")).toHaveLength(2);
    expect(incomesSaid("I dont expect any salary but I expect 4,500 from allowance").map((i) => i.amount)).toEqual([450_000]);
    expect(incomesSaid("I spent 500 on food")).toEqual([]);
    expect(incomesSaid("plan February 2027, I will get 6000 allowance and 2000 from mom").map((i) => i.amount)).toEqual([600_000, 200_000]);
  });
  it("knows a month being planned from what money does to one, and from a budget being set", () => {
    expect(asksMonthMoney("help me budget my september, I only expect 3k on allowance")).toHaveLength(1);
    expect(asksMonthMoney("I expect a 400 gift this week, how will that affect my September budget")).toBeNull();
    expect(asksMonthMoney("set my september budget to 3000")).toBeNull();
    expect(asksMonthMoney("if I earn 20k per month how do I budget it")).toBeNull();
  });
  it("adds up: what is due, what is left, and never a figure twice", () => {
    const m = at([{ label: "Allowance", amount: 300_000 }, { label: "Course", amount: 200_000 }], { ...LISTS, plans });
    const due = m.outs.reduce((s, o) => s + o.amount, 0);
    expect(m.outs.find((o) => o.kind === "plan")).toMatchObject({ amount: 200_000, on: "2026-09-20" });
    // Not paid in August yet: September's own falls on September 11, never shown as August's.
    expect(m.outs.find((o) => o.label === "Home Internet")?.on).toBe("2026-09-11");
    expect(m.inAll).toBe(500_000);
    expect(m.left).toBe(m.inAll - due);
    expect([...m.outs].map((o) => o.on)).toEqual([...m.outs].map((o) => o.on).sort());
    const words = monthMoneyWords(m, { asOf });
    expect(words).toContain("Allowance: ₱3,000.00");
    expect(words).toContain("Not counted: the ₱1,000.00");
    const chart = monthMoneyChart(m);
    expect(chart?.rows.reduce((s, r) => s + r.value, 0)).toBe(Math.max(m.inAll, due));
    const b = budgetOf(m);
    expect(b.spending + b.billsSubs).toBeLessThanOrEqual(m.inAll);
  });
  it("says so when it does not reach", () => {
    const m = at([{ label: "Gift", amount: 10_000 }]);
    if (m.left < 0) expect(monthMoneyWords(m, { asOf })).toMatch(/does not reach/);
    expect(monthMoneyWords(m, { asOf })).not.toMatch(/NaN|undefined/);
  });
  it("asked for again, is the calculation, and its steps add up", () => {
    const short = at([{ label: "Gift", amount: 100_000 }], { ...LISTS, plans });
    const words = monthMoneyWorking(short);
    expect(words).toContain("step by step");
    expect(words).toContain("₱1,000.00");
    expect(words).toMatch(/Course \(₱2,000\.00\) moved to a later month/);
    expect(words).not.toBe(monthMoneyWords(short, { asOf, full: true }));
    expect(monthMoneyWorking(at([{ label: "Allowance", amount: 900_000 }]))).toContain("So September holds");
  });
  it("keeps the month and the incomes over the messages after it", () => {
    const month = (t: string) => (/september/i.test(t) ? { year: 2026, month: 9 } : null);
    const said = ["help me budget september, I expect 3k allowance", "no, I mean I expect 4k allowance and another for the course"];
    const held = monthTalkFrom(said, asOf, month);
    expect(held && [held.month, held.incomes.map((i) => i.amount), held.ago]).toEqual([9, [400_000, 400_000], 0]);
    expect(monthTalkFrom(["how much is my food"], asOf, month)).toBeNull();
    expect(followsMonthMoney("can you break down where that money will go?")).toEqual({ incomes: null, full: true });
    expect(followsMonthMoney("I spent 300 on lunch")).toBeNull();
  });
});
