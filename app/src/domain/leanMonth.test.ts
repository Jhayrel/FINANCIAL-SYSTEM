import { describe, expect, it } from "vitest";
import { limitThatHolds } from "./answerCommands";
import { debtStory, readAboutEntry, asksAboutThat } from "./entryAbout";
import { leanMonth, leanWords, readLeanAsk, sourceUsual } from "./leanMonth";
import { formatMoney } from "./money";
import type { Debt } from "./debt";
import { maskPrivate } from "./paperMemory";
import { describedAs } from "./learning";
import { splitEntries } from "./readEntry";
import { amountsWritten, feeBeside } from "./shorthand";
import type { Transaction } from "./types";
import { readYearBudget, readYearChange, yearBudget, yearBudgetWords, yearChangeIn } from "./yearBudget";

const TODAY = "2026-12-30";
let n = 0;
const row = (over: Partial<Transaction>): Transaction =>
  ({ id: `t${(n += 1)}`, recordNumber: n, date: "2026-12-01", type: "Spending", fromWallet: "Wallet A", toWallet: "", category: "Spending", item: "Food", description: "", notes: "", amount: 0, fee: 0, total: 0, ...over, ...(over.total === undefined ? { total: (over.amount ?? 0) + (over.fee ?? 0) } : {}) }) as Transaction;

const months = ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"];
const pay = [0, 400_000, 900_000, 300_000, 800_000, 500_000];
const rows: Transaction[] = months.flatMap((m, i) => [
  row({ date: `${m}-02`, type: "Revenue", fromWallet: "", toWallet: "Wallet A", category: "Revenue", item: "Acme", amount: 1_000_000 }),
  ...(pay[i] ? [row({ date: `${m}-10`, type: "Revenue", fromWallet: "", toWallet: "Wallet A", category: "Revenue", item: "Allowance", amount: pay[i]! })] : []),
  row({ date: `${m}-05`, item: "Food", amount: 300_000 }),
  row({ date: `${m}-06`, item: "Drinks", amount: 200_000 }),
  row({ date: `${m}-20`, category: "Bills", item: "Water", amount: 100_000 }),
]);
const sources = ["Acme", "Allowance", "Random"];
const types = [
  { name: "Food", necessity: "essential" as const },
  { name: "Drinks", necessity: "discretionary" as const },
  { name: "School", necessity: "essential" as const },
];
const given = { transactions: rows, asOf: TODAY, spendingTypes: types };

describe("a month without the salary", () => {
  const said = "Lets run estimated bills and gas etc. Also i dont expect a salary of 9k on January so i will rely on allowance. Lets run some re calculations on the budget";

  it("reads what will not come, the month, and what they go by instead", () => {
    expect(readLeanAsk(said, TODAY, sources)).toMatchObject({ missing: { what: "salary", amount: 900_000 }, month: { year: 2027, month: 1 }, rely: "Allowance", figure: null });
    expect(readLeanAsk("no salary in January, my allowance will be 6000, redo the budget", TODAY, sources)).toMatchObject({ rely: "Allowance", figure: 600_000 });
    // Said before, of a month still ahead: the next budget goes by it.
    const before = { what: "salary", amount: 1_000_000, month: { year: 2027, month: 1 } };
    expect(readLeanAsk("Redo my budget base on my income etc", TODAY, sources, before)).toMatchObject({ missing: before });
    expect(readLeanAsk("Redo my budget, I expect 12000", TODAY, sources, before)).toBeNull();
    expect(readLeanAsk("Redo my budget base on my income etc", TODAY, sources)).toBeNull();
    expect(readLeanAsk("how much did I spend on food", TODAY, sources, before)).toBeNull();
    expect(readLeanAsk("what if I dont get my salary in January?", TODAY, sources)).toMatchObject({ missing: { what: "salary" }, month: { year: 2027, month: 1 } });
    expect(readLeanAsk("what if I get 9000 in January?", TODAY, sources)).toBeNull();
    expect(readLeanAsk("my salary will not come this month, redo the budget", TODAY, sources)).toBeNull();
  });

  it("takes the figure said right under the answer, and leaves everything else alone", () => {
    const just = readLeanAsk(said, TODAY, sources)!;
    for (const t of ["my allowance will be 8000", "what if my allowance is 8000", "what if it is 8k?", "but if I get 8000 allowance"]) expect(readLeanAsk(t, TODAY, sources, null, just)).toEqual({ ...just, figure: 800_000 });
    for (const t of ["what if I spend 8000", "set it", "limit drinks to 8000", "what do you think?", "paid 800 water"]) expect(readLeanAsk(t, TODAY, sources, null, just)).toBeNull();
    const before = just.missing;
    expect(readLeanAsk("what can I spend in January?", TODAY, sources, before)).toMatchObject({ missing: before });
    expect(readLeanAsk("recommend a budget for March", TODAY, sources, before)).toBeNull();
  });

  it("reads a source's usual month from the ledger, the months it did not come included", () => {
    expect(sourceUsual(rows, TODAY, (t) => t.item === "Allowance")).toEqual({ usual: 450_000, low: 300_000, high: 900_000, came: 5, of: 6 });
  });

  it("spends no more than what is left over and what usually comes, wants first", () => {
    const ask = readLeanAsk(said, TODAY, sources)!;
    const l = leanMonth(ask, given, 50_000, sources);
    expect(l.source).toBe("Acme");
    expect(l.has).toBe(50_000 + 450_000);
    expect(l.billsSubs).toBe(100_000);
    expect(l.spending).toBe(400_000);
    expect(l.usualSpending).toBe(500_000);
    expect(l.kinds).toEqual([{ name: "Food", usual: 300_000, to: 300_000 }, { name: "Drinks", usual: 200_000, to: 100_000 }]);
    expect(l.advice.spending).toBe(400_000);
    const words = leanWords(l, { spending: 850_000, billsSubs: 100_000 }, formatMoney);
    expect(words).toContain("the most January can spend is ₱4,000.00");
    expect(words).toContain("| Allowance, a usual month | ₱4,500.00 |");
    expect(words).toContain("is ₱4,500.00 more than January will have.** To keep it, ₱9,000.00 has to come in during the month.");
    expect(words).not.toContain("10,000.00");
  });

  it("says it is short, and by how much, instead of a budget that cannot be met", () => {
    const ask = readLeanAsk("no salary next month, redo my budget with an allowance of 500", TODAY, sources)!;
    const l = leanMonth(ask, given, 0, sources);
    expect(l.short).toBe(50_000);
    expect(leanWords(l, null, formatMoney)).toContain("January is ₱500.00 short before any day to day spending");
  });
});

describe("a budget for a whole year", () => {
  it("is asked for as a year, and not as a month or a look back", () => {
    expect(readYearBudget("Look at my entries and propose a budget for next year, the school fees and trips too", TODAY)).toBe(2027);
    expect(readYearBudget("suggest a yearly budget", TODAY)).toBe(2027);
    expect(readYearBudget("make a budget for 2027", TODAY)).toBe(2027);
    for (const t of ["set next year's budget to 200000", "make a budget for January 2027", "how much did I spend against my budget last year", "how will next year look", "chart my budget this year", "make my budget for next month"]) expect(readYearBudget(t, TODAY)).toBeNull();
  });

  const school = [row({ date: "2026-02-10", item: "School", amount: 1_100_000 }), row({ date: "2026-06-08", item: "School", amount: 900_000 }), row({ date: "2026-05-08", item: "Drinks", amount: 3_000_000 })];
  const y = yearBudget(2027, { ...given, transactions: [...rows, ...school] }, () => []);

  it("puts school fees in the months it came and leaves a one-time want out, by name", () => {
    expect(y.months).toHaveLength(12);
    expect(y.needs).toEqual([{ name: "School", extra: 2_000_000, months: [{ month: 2, amount: 1_100_000 }, { month: 6, amount: 900_000 }] }]);
    expect(y.leftOut.map((k) => k.name)).toEqual(["Drinks"]);
    expect(y.months[1]?.extra).toBe(1_100_000);
    expect(y.months[0]?.extra).toBe(0);
    expect(y.total).toBe(y.months.reduce((s, m) => s + m.usual + m.billsSubs + m.extra + m.planned + m.debt, 0));
    const words = yearBudgetWords(y, formatMoney);
    expect(words).toContain("| February |");
    expect(words).toContain("**School**, ₱20,000.00: Feb ₱11,000.00, Jun ₱9,000.00");
  });

  it("takes a kind out, or puts one back, when they say so right under it", () => {
    const named = (t: string): string | null => (/school/i.test(t) ? "School" : null);
    const none = { out: [], back: [] };
    const without = readYearChange("how about without the school fees", y, none, named)!;
    expect(without).toEqual({ out: ["School"], back: [] });
    expect(readYearChange("include the drinks too", y, without, named)).toEqual({ out: ["School"], back: ["Drinks"] });
    expect(readYearChange("put the school fees back, count it", y, without, named)).toEqual(none.out.length === 0 ? { out: [], back: ["School"] } : null);
    for (const t of ["what do you think?", "add 500 school", "without the gas"]) expect(readYearChange(t, y, none, named)).toBeNull();
    const less = yearBudget(2027, { ...given, transactions: [...rows, ...school] }, () => [], without);
    expect(less.months[1]?.extra).toBe(0);
    expect(less.takenOut.map((k) => k.name)).toEqual(["School"]);
    expect(yearBudgetWords(less, formatMoney)).toContain("Taken out, as you said: School ₱20,000.00.");
  });

  it("reads the kinds named in the asking itself", () => {
    expect(yearChangeIn("propose a yearly budget including school and drinks", ["School", "Drinks", "Food"])).toEqual({ out: [], back: ["School", "Drinks"] });
    expect(yearChangeIn("make a budget for 2027 with drinks but without school", ["School", "Drinks", "Food"])).toEqual({ out: ["School"], back: ["Drinks"] });
  });

  it("counts school fees already on the Planner once", () => {
    const planned = yearBudget(2027, { ...given, transactions: [...rows, ...school] }, (m) => (m === 3 ? [{ name: "School fees", amount: 2_000_000, item: "School" }] : []));
    expect(planned.months.reduce((s, m) => s + m.extra + m.planned, 0)).toBe(2_000_000);
  });
});

describe("one entry on behalf of someone", () => {
  const debts = [{ id: "mom", name: "Mom", kind: "payable", counterparty: "Mom", form: "pass-through" }] as unknown as Debt[];
  const came = row({ type: "Debt", category: "", item: "", fromWallet: "", toWallet: "Wallet B", amount: 50_000, debtId: "mom", debtEffect: "draw", date: "2026-12-29" });
  const passed = row({ type: "Debt", category: "", item: "", fromWallet: "Wallet A", toWallet: "", amount: 50_000, fee: 1_000, debtId: "mom", debtEffect: "repay", date: "2026-12-29" });

  it("says the fee is the only spending, and what the other one was", () => {
    const words = debtStory(passed, [came, passed], debts);
    expect(words).toContain("The ₱10.00 fee is yours, and it is the only spending in it.");
    expect(words).toContain("stayed in Wallet B");
    expect(debtStory(came, [came, passed], debts)).toContain("it is not income");
  });

  it("is what a follow-up about it means", () => {
    for (const t of ["So I only spend 15 pesos?", "how much of it is my spending?", "Like look at it", "is that really mine?", "let me know"]) expect(asksAboutThat(t)).toBe(true);
    for (const t of ["So I only spend 15 pesos today?", "how much did I spend this month", "look at my budget"]) expect(asksAboutThat(t)).toBe(false);
    expect(readAboutEntry("Can check the entry 1000")).toEqual({ kind: "explain", records: [1000], question: "", checked: true });
    expect(readAboutEntry("So I only spend 15 pesos on #0045?")).toMatchObject({ kind: "explain", records: [45] });
    expect(readAboutEntry("change #0045 to only 15 pesos spending?")).toBeNull();
    expect(readAboutEntry("check my budget 1000")).toBeNull();
  });
});

describe("small things that were read wrong", () => {
  it("reads .75 as seventy five centavos", () => {
    expect(amountsWritten("load 50 and the fee is .75 so the total is 50.75")).toBe("load 50 and the fee is 0.75 so the total is 50.75");
    expect(amountsWritten("version 1.60 and etc.. 60")).toBe("version 1.60 and etc.. 60");
  });

  it("keeps a fee said after its amount with that amount", () => {
    const each = (t: string): string[] => splitEntries(t, { wallets: ["Wallet A", "Cash"], savings: [], revenueCategories: [], spendingTypes: ["Food"], bills: [], subscriptions: [] } as never);
    expect(each("I purchase food 90 + 5 fee and buy load 50 and the fee is .75 so the total is 50.75")).toEqual(["I purchase food 90 + 5 fee", "buy load 50 + 0.75 fee"]);
    expect(each("sent 500 to Ben and the fee was 15")).toEqual(["sent 500 to Ben + 15 fee"]);
    expect(describedAs("buy load 50 and the fee is .75 so the total is 50.75", { wallets: ["Cash"], savings: [], revenueCategories: [], spendingTypes: [], bills: [], subscriptions: [] } as never)).not.toMatch(/\b(?:and|so|the|fee)\b/);
    expect(feeBeside("food 100 and the entrance fee is 50")).toBe("food 100 and the entrance fee is 50");
    expect(feeBeside("paid 200 food and parking fee 50")).toBe("paid 200 food and parking fee 50");
    expect(feeBeside("load 30 and the fee is 2 so the total is 35")).toBe("load 30 + 2 fee so the total is 35");
    expect(feeBeside("change #12 to 500 and the fee is 10")).toBe("change #12 to 500 and the fee is 10");
  });

  it("moves a limit already passed to the next month", () => {
    expect(limitThatHolds("limit Drinks to 2000", () => 388_500, TODAY)).toBe("limit Drinks to 2000 in January 2027");
    expect(limitThatHolds("limit Drinks to 2000", () => 88_500, "2026-10-05")).toBe("limit Drinks to 2000");
    expect(limitThatHolds("limit Drinks to 2000 in March", () => 388_500, TODAY)).toBe("limit Drinks to 2000 in March");
  });

  it("keeps no one-time PIN, e-mail or account name off a picture", () => {
    const read = "Your One-Time PIN is 482913. Do not share it.\nHi Ana Cruz, thank you\nana.cruz @ example\n.com\nAccount Name: Ana Cruz\nAmount Paid 250.00\n739104 is your OTP";
    const kept = maskPrivate(read.replace("example\n.com", "example.com"));
    expect(kept).not.toMatch(/482913|739104|Ana|example/);
    expect(kept).toContain("Amount Paid 250.00");
    expect(maskPrivate("Burger Palace\nTotal 1,250.00\nPin code sale 45.00")).toContain("45.00");
  });
});
