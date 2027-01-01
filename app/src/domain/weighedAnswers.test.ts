/**
 * The questions that weigh two things (`weighedAsk.ts` and the files it
 * tries): each one asked once on a small invented ledger, with the figure a
 * person can add up by hand, and the near misses each must leave alone.
 */
import { describe, expect, it } from "vitest";
import { walletBalance } from "./balances";
import { budgetAdvice } from "./budgetAdvice";
import { spreadCovered } from "./covers";
import { monthBrief } from "./monthPlan";
import { monthNeeds } from "./monthNeeds";
import { DEBTS, LISTS, ROWS, TODAY } from "./smallLedger.testkit";
import type { ReferenceLists, Transaction } from "./types";
import { askedAgainWith, fixesReason } from "./weighedAgain";
import { weighedAnswer, type WeighedFacts } from "./weighedAsk";

const WANTS = new Set(["Pets", "Self Care"]);
const reference: ReferenceLists = { ...LISTS, spendingTypes: LISTS.spendingTypes.map((k) => ({ ...k, necessity: WANTS.has(k.name) ? ("discretionary" as const) : ("essential" as const) })) };
const add = (recordNumber: number, over: Partial<Transaction>): Transaction => {
  const amount = over.amount ?? 0;
  return { ...ROWS[1]!, id: `w${recordNumber}`, recordNumber, description: "", fee: 0, ...over, total: amount + (over.fee ?? 0) };
};
const debt = (n: number, date: string, debtEffect: Transaction["debtEffect"], amount: number): Transaction =>
  add(n, { date, type: "Debt", category: "Transfer", item: "Bank Loan", debtId: "loan", debtEffect, amount, fromWallet: debtEffect === "repay" ? "Wallet B" : "", toWallet: debtEffect === "draw" ? "Wallet B" : "", status: "Done" });
const transactions: Transaction[] = [
  ...ROWS,
  add(20, { date: "2026-06-25", item: "Pets", amount: 60_000, description: "dog food" }),
  add(21, { date: "2026-07-25", item: "Pets", amount: 120_000, description: "vet" }),
  add(22, { date: "2026-08-05", type: "Transfer", category: "Transfer", item: "", fromWallet: "Wallet B", toWallet: "Cash", amount: 50_000, fee: 1_800, status: "Withdrawn" }),
  add(23, { date: "2026-07-06", type: "Transfer", category: "Transfer", item: "", fromWallet: "Wallet B", toWallet: "Cash", amount: 200_000, fee: 1_800, status: "Withdrawn" }),
  add(24, { date: "2026-06-06", type: "Transfer", category: "Transfer", item: "", fromWallet: "Wallet B", toWallet: "Cash", amount: 100_000, fee: 1_800, status: "Withdrawn" }),
  debt(30, "2026-07-10", "draw", 100_000),
  debt(31, "2026-08-10", "draw", 50_000),
  debt(32, "2026-08-20", "repay", 30_000),
];
const reportRows = spreadCovered(transactions);
/** July: 1,500.00 to spend and 1,000.00 for bills. */
const budgets: WeighedFacts["budgets"] = { 2026: { spending: [0, 0, 0, 0, 0, 0, 150_000, 0, 0, 0, 0, 0], billsSubs: [0, 0, 0, 0, 0, 0, 100_000, 0, 0, 0, 0, 0] } };
const facts: WeighedFacts = {
  transactions,
  reportRows,
  reference,
  budgets,
  debts: DEBTS,
  asOf: TODAY,
  holds: (n) => walletBalance(transactions, n),
  needs: () => monthNeeds(monthBrief({ transactions: reportRows, reference, budgets, debts: DEBTS, year: 2026, month: 8, asOf: TODAY })),
  usual: () => {
    const u = budgetAdvice({ transactions: reportRows, year: 2026, month: 8, asOf: TODAY, stopped: [], debts: DEBTS, spendingTypes: reference.spendingTypes });
    return { bills: u.bills, subscriptions: u.subscriptions, everyday: u.items.reduce((s, l) => s + l.amount, 0) };
  },
};
const ask = (q: string): string => weighedAnswer(q, facts)?.words ?? "";

describe("a question that weighs two things", () => {
  const cases: readonly (readonly [string, ...string[]])[] = [
    // 12,000 less 1,500, and nothing from the ledger.
    ["if my salary is 12000 and my bills are 1500 how much is left", "₱10,500.00 is left", "₱350.00 a day"],
    // 9,000 came in each of June and July.
    ["how many months to save 9000 if I save 50% of my income", "2 months, by September 2026", "₱4,500.00"],
    ["is it cheaper to withdraw once or many times", "**Once.**", "₱18.00 was the fee 3 times", "₱72.00"],
    // Home Internet 999 twice, Water 150 once, over two months.
    ["how much would I save in a year if I stop home internet and water", "₱1,074.00 a month, ₱12,888.00 a year", "| Water | ₱75.00"],
    ["what's left if I pay home internet and water today", "₱16,988.00 would be left", "₱1,159.00"],
    // 1,500 borrowed, 300 paid back.
    ["when will I be debt free if I pay 400 a month", "3 months, in October 2026", "₱1,200.00"],
    ["when will I be debt free if I pay 500 a month", "3 months", "the last payment being ₱200.00"],
    ["how much interest will I pay if I don't pay bank loan until october", "No exact sum can be given", "not on record"],
    ["was july a good month", "Mixed:** 1 of 3", "₱5,772.00 kept", "₱1,311.00 over", "**Over the budget** of ₱2,500.00 by ₱728.00"],
    ["what's unusual in my july", "2 things stood out in July 2026", "**Pets:** ₱1,200.00, against a usual ₱600.00", "**Transport:** ₱300.00"],
    ["how much did I spend on the day I earned the most", "Nothing was spent on July 1, 2026"],
    ["how much cash did I withdraw and how much did I spend in july", "₱2,400.00 was withdrawn in July 2026, and ₱2,211.00 was paid in cash"],
    ["if I pay half of bank loan how much is left", "₱600.00 would still be owed"],
    ["how many times did I borrow in 2026", "2 times in 2026, ₱1,500.00 in all"],
    ["how many times did I pay bank loan in 2026", "1 time"],
    ["when did I last borrow", "August 10, 2026, 19 days ago", "₱500.00 from Bank Loan"],
    ["when did I last pay bank loan", "August 20, 2026, 9 days ago", "₱300.00 paid to Bank Loan"],
    ["how much do I owe vs how much I have", "₱16,947.00 more than you owe"],
    // 981 of food since June 1, over 90 days.
    ["is 20 a day enough for food", "**Yes", "₱10.90 a day"],
    ["is 5 a day enough for food", "**No", "₱5.90 more"],
    ["which expense can I cut to save 300 a month", "Pets, cut by 33%", "₱600.00"],
    ["which expense can I cut to save 5000 a month", "The wants alone do not reach it"],
    ["how much did my spending drop in percent from july to august", "down by 72%", "₱2,320.00 less"],
    ["give me 3 reasons why I'm broke", "biggest reason", "Pets (₱1,800.00)"],
    ["how long will my money last at 200 per day", "90 days, until November 26", "₱18,147.00 at ₱200.00 a day"],
    ["what if my salary is late on september 15", "You can still pay everything due before September 15", "₱2,158.00"],
    ["if I never bought pets in july how much would I have", "₱19,347.00", "₱1,200.00"],
    ["how do I avoid fees", "₱54.00 in transfer and withdrawal fees"],
    ["can I pay my debt from my savings", "nothing in savings"],
    ["what happens to my net worth if I pay all my debts", "The same as it is now"],
    ["was I over budget in july", "Over it by ₱728.00", "₱3,228.00"],
  ];
  it.each(cases)("%s", (question, ...says) => {
    const words = ask(question);
    for (const part of says) expect(words).toContain(part);
    // Rule W1, and never a raw number.
    for (const code of [0x2013, 0x2014]) expect(words).not.toContain(String.fromCharCode(code));
    expect(words).not.toMatch(/NaN|undefined/);
  });

  it.each([
    "food 120 cash",
    "I paid half of bank loan",
    "is this a good time to buy a phone",
    "is food good this month",
    "how much did I withdraw in july",
    "what should I pay first",
    "can I afford 500 shoes",
    "does Ana still owe me or did I spend my own money on it",
    "if I earn 12000 a month for 6 months how much is left",
    "stop buying pets",
    "show my spending in july",
    "what is different about entry 12",
  ])("leaves alone: %s", (said) => expect(weighedAnswer(said, facts)).toBeNull());
});

describe("the message after one of them", () => {
  const names = [...LISTS.spendingTypes.map((k) => k.name), ...LISTS.bills, "Bank Loan"];
  it.each([
    ["what about june", "was july a good month", "was june a good month"],
    ["and for 500", "which expense can I cut to save 300 a month", "which expense can I cut to save 500 a month"],
    ["and for 2000", "which expense can I cut to save 300 a month", "which expense can I cut to save 2000 a month"],
    ["what about on the 10th", "what if my salary is late on the 15th", "what if my salary is late on the 10th"],
    ["in 2025?", "how many times did I borrow in 2026", "how many times did I borrow in 2025"],
    ["when was the last", "how many times did I borrow in 2026", "when did i last borrow"],
    ["what about gas", "is 200 a day enough for food", "is 200 a day enough for Gas"],
  ])("%s, after %s", (note, before, asked) => expect(askedAgainWith(note, before, names)).toBe(asked));

  it.each(["thanks", "food 120 cash", "ok", "why", "delete that", "what about everything else I said"])("is not one: %s", (note) => expect(askedAgainWith(note, "was july a good month", names)).toBeNull());

  it("asks what answers the reason pointed at", () => {
    const answer = ask("give me 3 reasons why I'm broke");
    expect(fixesReason("how do I fix the last one", answer)).toEqual({ ask: "where can i cut back" });
    expect(fixesReason("how do I fix the first one", answer)).toHaveProperty("say");
    expect(fixesReason("how do I fix the fifth one", answer)).toEqual({ say: "There are only 2 reasons in the list above." });
    expect(fixesReason("how do I fix my motorcycle", "Nothing numbered here.")).toBeNull();
  });
});
