import { describe, expect, it } from "vitest";
import { incomingEffectWords, type EffectFacts } from "./incomingEffect";
import { monthNeeds, whereIncomingGoes } from "./monthNeeds";
import { monthBrief } from "./monthPlan";
import { DEBTS, LISTS, ROWS, TODAY } from "./smallLedger.testkit";
import { budgetAdvice } from "./budgetAdvice";
import { monthMoney } from "./monthMoney";
import { isWhatIf } from "./chatMeant";
import { incomeIfWords, skipWords } from "./whatIfAsk";

const facts: EffectFacts = { wallets: 100_000, free: -200_000, days: 20, spentToday: 0, lastsUntil: "2026-09-17" as never, monthName: "August", monthIncome: 500_000, netWorth: 50_000, budget: null, usualWallet: "Wallet B" };
const needs = monthNeeds(monthBrief({ transactions: ROWS, reference: LISTS, budgets: {}, debts: DEBTS, year: 2026, month: 8, asOf: TODAY as never }))!;

describe("what money not in yet would change", () => {
  it("never calls it free while the wallets are short of what is due", () => {
    const inc = whereIncomingGoes(needs, 50_000, TODAY as never);
    const words = incomingEffectWords(inc, facts, null, "the gift");
    expect(words).toContain("Nothing is saved");
    expect(words).toMatch(/Safe to spend \| ₱0\.00 \| ₱0\.00/);
    expect(words).toContain("₱1,500.00");
    expect(words).not.toMatch(/NaN|undefined/);
  });
  it("puts money that comes in a later month in that month's income", () => {
    const input = { transactions: ROWS, reference: LISTS, budgets: {}, debts: DEBTS, asOf: TODAY as never };
    const next = monthMoney(input, 2026, 9, [], budgetAdvice({ transactions: ROWS, year: 2026, month: 9, asOf: TODAY as never, debts: DEBTS, spendingTypes: LISTS.spendingTypes }), 0);
    const inc = whereIncomingGoes(needs, 50_000, TODAY as never);
    expect(incomingEffectWords(inc, facts, next, "it", "", true)).toMatch(/September's income \| ₱0\.00 \| ₱500\.00/);
    expect(incomingEffectWords(inc, facts, next, "it")).toMatch(/August's income \| ₱5,000\.00 \| ₱5,500\.00/);
  });
  it("is a question however it is worded, so no card is made from it", () => {
    for (const q of ["What will happen if I recieved a 400 gift?", "what would change if I got 400 tomorrow", "if I receive 400 next week, how will that help", "what happens when I get my allowance of 400"]) expect(isWhatIf(q), q).toBe(true);
    for (const q of ["I received 400 as a gift", "got 400 from Ana", "how much did I get last month"]) expect(isWhatIf(q), q).toBe(false);
  });
});

describe("a safe figure that stopped at zero", () => {
  const now = { safe: 0, free: -200_000, wallets: 100_000, daysLeft: 20, perDay: 0, perDayAfter: 0, spentToday: 0 };
  it("is never added to: the money covers the shortfall first", () => {
    expect(incomeIfWords(50_000, now, "August")).not.toContain("to ₱500.00");
    expect(incomeIfWords(250_000, now, "August")).toContain("₱500.00");
    expect(incomeIfWords(50_000, { ...now, safe: 100_000, free: 100_000 }, "August")).toContain("₱1,500.00");
  });
  it("is not raised by skipping an allocation either", () => {
    const gas = { name: "Gas", held: 50_000, over: 0, used: 0, amount: 50_000 } as never;
    expect(skipWords(gas, now, "August")).not.toContain("to ₱500.00");
  });
});
