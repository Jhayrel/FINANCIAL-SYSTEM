/**
 * Questions and orders the 1 January 2027 sweep found unanswered on this
 * device: said in Filipino, by their place in a list, with no sum, as a
 * share, or about the answer before. Every name and sum here is invented.
 */
import { describe, expect, it } from "vitest";

import { askedInFilipino } from "./filipinoAsk";
import { balancesApart } from "./worthWhy";
import { debtDue, positionsOf, withInterestInside, type Debt } from "./debt";
import { dueNames, picksDue } from "./tablePick";
import { emptyDraft } from "./entry";
import { fixesOne, type CardNamed } from "./waitingCard";
import { formatMoney } from "./money";
import { carryOn } from "./carryOn";
import { messageParts } from "./messageParts";
import { readFollowUp } from "./followUps";
import { meantAs } from "./meantAs";
import { paidBackAgain, readReview, reviewWords } from "./ledgerReview";
import { percentWords, readPercentAsk } from "./percentAsk";
import { readPayLine } from "./payLine";
import { readPlanIntent } from "./planIntent";
import { skipsBill } from "./billsAsk";
import { undoesTheLot } from "./activityAsk";
import { withPeriodSpoken } from "./chartTalk";
import { DEBTS, LISTS, ROWS, TODAY } from "./smallLedger.testkit";
import type { Transaction } from "./types";

const spots = [...LISTS.wallets, ...LISTS.savings];
const kinds = [...LISTS.spendingTypes.map((k) => k.name), ...LISTS.bills];

describe("asked in Filipino", () => {
  it.each([
    ["magkano nagastos ko sa food nung july", "how much did i spend on food in july"],
    ["magkano kinita ko last month", "how much did i earn last month"],
    ["ilang beses ako bumili ng food", "how many times did i buy food"],
    ["ano binili ko kahapon", "what did i buy yesterday"],
  ])("%s", (said, asked) => expect(askedInFilipino(said, kinds)).toBe(asked));

  it("an entry told in Filipino is no question", () => expect(askedInFilipino("bumili ako ng kape 90", kinds)).toBeNull());
});

describe("by its place in what is due", () => {
  const table = "**₱300.00 is due**\n\n| Due | Date | Amount |\n|---|---|---|\n| Disney | July 3, 2026 | ₱100.00 |\n| Water | July 9, 2026 | ₱200.00 |";
  it("is the bill on that line", () => {
    expect(dueNames(table)).toEqual(["Disney", "Water"]);
    expect(picksDue("pay the second one", table)).toEqual({ text: "pay Water" });
    expect(picksDue("how much is the first one", table)).toBeNull();
  });
  it("past the last line is said, never guessed", () => expect(picksDue("pay the third one", table)).toMatchObject({ say: expect.stringContaining("only 2 lines") }));
});

describe("a payment on a line they owe, with no sum", () => {
  const read = (s: string) => {
    const r = readPayLine(s, DEBTS, spots);
    return r && [r.debt.name, r.how, r.from];
  };
  it("is what is due, or all of it, or the lender's minimum", () => {
    expect(read("pay my bank loan")).toEqual(["Bank Loan", "due", ""]);
    expect(read("pay bank loan in full from Wallet B")).toEqual(["Bank Loan", "all", " from Wallet B"]);
    expect(read("pay off the bank loan")).toEqual(["Bank Loan", "all", ""]);
    expect(read("pay the minimum on bank loan")).toEqual(["Bank Loan", "minimum", ""]);
  });
  it("is not a question, a sum said, or someone who owes them", () => {
    for (const s of ["should i pay bank loan", "pay bank loan 500", "pay Ana", "i paid bank loan"]) expect(read(s), s).toBeNull();
  });
});

describe("a share of it", () => {
  const lists = { reference: LISTS, asOf: TODAY };
  it("is read with what it is a share of", () => {
    expect(readPercentAsk("how much is 15% of my july spending", lists)).toMatchObject({ pct: 15, of: { kind: "figure", income: false, when: { from: "2026-07-01", to: "2026-07-31" } } });
    expect(readPercentAsk("how much is 10 percent of my income in july", lists)).toMatchObject({ pct: 10, of: { income: true } });
    expect(readPercentAsk("what is 20% of 4,500", lists)).toEqual({ pct: 20, of: { kind: "sum", sum: 450_000 } });
    for (const s of ["save 10% of my income", "what is 20% of my budget this month", "what is 120% of 50"]) expect(readPercentAsk(s, lists), s).toBeNull();
  });
  it("the part and the rest add up", () => {
    expect(percentWords(15, 1_000_000, "was spent in July 2026")).toBe("**15% of ₱10,000.00 is ₱1,500.00.** ₱10,000.00 is what was spent in July 2026. The rest is ₱8,500.00.");
    expect(percentWords(33, 101, "")).toBe("**33% of ₱1.01 is ₱0.33.** The rest is ₱0.68.");
  });
});

describe("the same question, said plainly", () => {
  it.each([
    ["who did i give money to in july", "how much did i send to other people in july"],
    ["how much cash did i use in july", "how much did i spend from Cash in july"],
    ["how is my month going", "am i over budget this month"],
    ["which is cheaper per month, my water or my food", "did i spend more on water or food"],
    ["i was charged 15 twice by Wallet A for the transfer", "paid 15 twice transfer fee from Wallet A"],
    ["had lunch with ana 400, she paid half", "bought lunch with ana 400, she paid half"],
  ])("%s", (said, asked) => expect(meantAs(said, kinds, TODAY, spots)).toBe(asked));

  it("undo everything shows what was done first", () => {
    expect(undoesTheLot("undo everything I did today")).toBe("what did I change today");
    expect(undoesTheLot("undo that")).toBeNull();
  });

  it("skipping a bill names one of theirs", () => {
    expect(skipsBill("skip Water", LISTS.bills)).toMatchObject({ name: "Water" });
    expect(skipsBill("skip lunch", LISTS.bills)).toBeNull();
  });
});

describe("about the answer before", () => {
  it("what changed between two days asked about", () => {
    expect(balancesApart(["what was my balance on july 5", "and on july 9"], spots, TODAY)).toBe("why did my balance change from July 6, 2026 to July 9, 2026");
    expect(balancesApart(["what was my balance on july 5"], spots, TODAY)).toBe("why did my balance change since July 6, 2026");
    expect(balancesApart(["what did i enter yesterday"], spots, TODAY)).toBeNull();
  });

  it("how much of what was borrowed is paid", () => {
    expect(paidBackAgain("how much of it is paid", "how much did i borrow in july", TODAY)).toBe("how much did i pay back on my debts in July 2026");
    expect(paidBackAgain("how much of it is paid", "how much did i spend in july", TODAY)).toBeNull();
    expect(readReview("how much did i pay back on my debts in july", TODAY, { kinds, sources: [] })).toMatchObject({ kind: "borrowed", paid: true });
  });

  it("that week is the one the answer named", () => {
    expect(withPeriodSpoken("what did i buy that week", "**The week of Jul 13 is the highest: ₱500.00.**", TODAY)).toBe("What did i buy from July 13, 2026 to July 19, 2026");
  });
});

describe("two kinds stopped", () => {
  it("are both left out, and each is shown", () => {
    const ask = readReview("if i stop Food and Water how much would i save in a year", TODAY, { kinds, sources: [] });
    expect(ask).toEqual({ kind: "without", item: "Food", share: 100, also: ["Water"] });
    const words = reviewWords(ask!, { rows: ROWS, asOf: TODAY, debts: [], transactions: ROWS, reference: LISTS } as never, formatMoney);
    // June 300.00, July 561.00 and 150.00: 1,011.00 over two months.
    expect(words).toContain("₱1,011.00 in all");
    expect(words).toContain("Of that: Food ₱430.50 a month, Water ₱75.00 a month.");
  });
});

describe("two plans in one sentence", () => {
  it("are two, and a day said once is for both", () => {
    const ctx = { reference: LISTS, transactions: [] as readonly Transaction[], asOf: TODAY, debtNames: [] };
    const got = readPlanIntent("plan to buy shoes 2000 on sep 14 and a bag 1500 in october", ctx);
    expect(got?.kind === "later" && got.plans.map((p) => [p.title, p.amount, p.due, p.dueKind])).toEqual([["Shoes", 200_000, "2026-09-14", "day"], ["Bag", 150_000, "2026-10-31", "month"]]);
    const both = readPlanIntent("plan to buy shoes 2000 and a bag 1500 in october", ctx);
    expect(both?.kind === "later" && both.plans.map((p) => p.due)).toEqual(["2026-10-31", "2026-10-31"]);
  });
});

describe("what is owed on a line", () => {
  const line: Debt = { id: "pl", name: "Pay Later", kind: "payable", counterparty: "Pay Later", openedDate: "2026-01-01", wallet: "Wallet B", interestType: "none", interestRate: 0, notes: "", archived: false, form: "credit-line", billingDay: 6 };
  const row = (over: Partial<Transaction>): Transaction => ({ ...ROWS[1]!, type: "Debt" as never, category: "Debt" as never, debtId: "pl", ...over }) as Transaction;

  it("a bill unpaid for a year is late since then, never since three months ago", () => {
    const rows = [row({ id: "d1", date: "2025-06-20", amount: 50_000, debtEffect: "draw" as never })];
    const [position] = positionsOf([line], rows, TODAY);
    const due = debtDue(position!, rows, TODAY);
    expect(due.nextDue?.slice(0, 7)).toBe("2025-07");
    expect(due.daysToDue!).toBeLessThan(-365);
  });

  it("interest said to be part of a payment is never added on top of it", () => {
    const rows = [row({ id: "d1", date: "2026-06-20", amount: 200_000, debtEffect: "draw" as never }), row({ id: "d2", date: "2026-07-20", amount: 9_000, debtEffect: "charge" as never })];
    const draft = { ...emptyDraft(TODAY), flow: "Debt" as const, debtId: "pl", debtEffect: "repay" as const, amount: 100_000, interest: 5_000 };
    expect(withInterestInside(draft, true, rows)).toMatchObject({ amount: 95_000, interest: 5_000 });
    expect(withInterestInside(draft, false, rows)).toBe(draft);
  });
});

describe("one of those just listed, by a word of it", () => {
  const listed = [ROWS[6]!, ROWS[8]!, ROWS[9]!].map((r) => ({ ...r }));
  const shown = (over = {}) => ({ rows: listed, whole: listed, card: null, fresh: true, ...over }) as never;
  it("is that one, and never another day's", () => {
    expect(readFollowUp("delete the jeep one", shown())).toMatchObject({ text: "delete #0009" });
    expect(readFollowUp("change the groceries one to 400", shown())).toMatchObject({ text: "change #0010 to 400" });
  });
  it("more than one, or none, is asked about", () => {
    expect(readFollowUp("change the food one to 400", shown())).toMatchObject({ say: expect.stringContaining("2 of the 3 listed fit that") });
    expect(readFollowUp("make the cinema one 140", shown())).toMatchObject({ say: expect.stringContaining('None of the 3 listed says "cinema"') });
  });
});

describe("which waiting card", () => {
  const cards: CardNamed[] = [
    { words: "lunch", amount: 9_000, wallets: "Cash" },
    { words: "load", amount: 5_000, wallets: "Wallet B" },
  ];
  it("goes by its account", () => expect(fixesOne("the Wallet B one was 60", cards)?.at).toBe(1));
});

describe("a plan with a second thing beside it", () => {
  it("is one message to the Planner, never a plan and a purchase", () => {
    expect(messageParts("plan to buy shoes 2000 on sep 14 and a bag 1500 in october", { accounts: spots, kinds })).toBeNull();
  });
});

describe("on what mostly", () => {
  it("asks for the biggest of the same days", () => {
    const got = carryOn("on what mostly", ["how much did I spend in july"], { asOf: TODAY, reference: LISTS, transactions: ROWS, debts: DEBTS, plans: [], card: false });
    expect(got && "text" in got ? got.text : "").toMatch(/july 2026/i);
  });
});
