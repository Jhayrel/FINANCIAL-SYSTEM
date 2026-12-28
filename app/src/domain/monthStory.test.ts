import { describe, expect, it } from "vitest";
import { monthBrief } from "./monthPlan";
import { asksMonthStory, meansThisMonth, monthInstead, monthStory, monthStoryChart, monthStoryWords } from "./monthStory";
import { DEBTS, LISTS, ROWS, TODAY } from "./smallLedger.testkit";
import { totalWalletBalance } from "./balances";

const asOf = TODAY as never;
const story = (month: number, rows = ROWS) => {
  const brief = monthBrief({ transactions: rows, reference: LISTS, budgets: {}, debts: DEBTS, year: 2026, month, asOf });
  return { brief, s: monthStory({ transactions: rows, reference: LISTS, debts: DEBTS, brief, asOf }) };
};
const extra = [
  ...ROWS,
  { ...ROWS[1]!, id: "x1", recordNumber: 90, date: "2026-08-10", type: "Debt", category: "Debt", item: "Bank Loan", fromWallet: "", toWallet: "Wallet B", amount: 200_000, total: 200_000, debtId: "loan", debtEffect: "draw" },
  { ...ROWS[1]!, id: "x2", recordNumber: 91, date: "2026-08-12", type: "Debt", category: "Debt", item: "Bank Loan", fromWallet: "Wallet B", toWallet: "", amount: 50_000, total: 50_000, debtId: "loan", debtEffect: "repay" },
  { ...ROWS[1]!, id: "x3", recordNumber: 92, date: "2026-08-13", type: "Transfer", category: "Transfer", item: "", fromWallet: "Wallet B", toWallet: "Savings Bank", amount: 30_000, fee: 1_500, total: 31_500 },
] as never as typeof ROWS;

describe("a month told whole", () => {
  it("meets itself: what the wallets held, what moved, and what they hold", () => {
    for (const rows of [ROWS, extra]) {
      const { s } = story(8, rows);
      expect(s.began + s.cameIn + s.borrowed - s.spent - s.paidOnDebt - s.toSavings).toBe(s.now);
      expect(s.now).toBe(totalWalletBalance(rows, LISTS.wallets));
      expect(story(7, rows).s.now).toBe(s.began);
    }
    const { s } = story(8, extra);
    expect([s.borrowed, s.paidOnDebt, s.toSavings, s.spent]).toEqual([200_000, 50_000, 30_000, 89_000 + 1_500]);
    expect(s.debts.find((d) => d.name === "Bank Loan")).toMatchObject({ began: 0, borrowed: 200_000, paid: 50_000, now: 150_000 });
  });
  it("says it in words and one picture, with nothing missing", () => {
    const { s, brief } = story(8, extra);
    const words = monthStoryWords(s, brief, { netWorth: 100_000, savings: 30_000 });
    expect(words).toContain("August 2026 so far");
    expect(words).toContain("How the wallets got here");
    expect(words).toContain("Bank Loan");
    expect(words).not.toMatch(/NaN|undefined/);
    const chart = monthStoryChart(s);
    expect(chart?.total).toBe(s.kinds.reduce((v, k) => v + k.amount, 0) + s.paidOnDebt);
  });
  it("says why two of its totals differ", () => {
    const rows = [
      ...extra,
      { ...ROWS[1]!, id: "x4", recordNumber: 93, date: "2026-08-14", type: "Revenue", category: "Revenue", item: "Gifts", fromWallet: "", toWallet: "Savings Bank", amount: 700, total: 700 },
      { ...ROWS[1]!, id: "x5", recordNumber: 94, date: "2026-08-15", type: "Debt", category: "Debt", item: "Bank Loan", fromWallet: "", toWallet: "", amount: 9_000, total: 9_000, debtId: "loan", debtEffect: "charge" },
    ] as never as typeof ROWS;
    const { s, brief } = story(8, rows);
    const words = monthStoryWords(s, brief, { netWorth: 100_000, savings: 30_700 });
    expect(words).toContain("₱7.00 of this went straight to savings");
    expect(words).toMatch(/₱90\.00 of this did not leave your wallets: it is fees or interest added/);
    expect(s.now).toBe(totalWalletBalance(rows, LISTS.wallets));
  });
  it("is asked by its scope, never by one word", () => {
    for (const q of ["summary of all my revenue, my spending and my debt", "give me an overview of my finances", "summarize everything this month", "how did my July go?"]) expect(asksMonthStory(q), q).toBe(true);
    for (const q of ["summary of my food spending", "summary of my food this month", "give me an overview of my pets for July", "summary of my spending this week", "export a summary of my income and spending", "how did you know", "summarize my income and spending since 2022"]) expect(asksMonthStory(q), q).toBe(false);
    expect(meansThisMonth("I'm talking about recently this month maybe")).toBe(true);
    expect(meansThisMonth("how much is my food this month")).toBe(false);
    expect(monthInstead("and what about november?")).toBe("november");
    expect(monthInstead("how about last month")).toBe("last month");
    expect(monthInstead("may I ask about food")).toBeNull();
  });
});
