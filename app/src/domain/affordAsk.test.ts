/**
 * "Can I afford it?", from the owner's own sentences of 27 September 2026,
 * on invented figures. Each was sent to the entry reader and answered "How
 * much was it?", or answered from the budget, a yes and a no a minute apart.
 */

import { describe, expect, it } from "vitest";

import { affordAnswer, followsUpDecision, goesByBalance, isAffordQuestion, readAffordAsk, usualCost } from "./affordAsk";
import { detectIntent, isQuestion } from "./intent";
import type { Budgets, ReferenceLists, Transaction } from "./types";
import { monthBrief } from "./monthPlan";
import { formatMoney } from "./money";

const TODAY = "2026-09-27";
let n = 0;
const row = (over: Partial<Transaction>): Transaction => {
  n += 1;
  return {
    id: `r${n}`,
    recordNumber: n,
    date: "2026-09-10",
    type: "Spending",
    fromWallet: "",
    toWallet: "",
    category: "Spending",
    item: "",
    description: "",
    amount: 0,
    fee: 0,
    total: 0,
    notes: "",
    status: "",
    ...over,
  };
};

const reference: ReferenceLists = {
  wallets: ["Cash", "Maya", "Gcash"],
  savings: ["Savings"],
  bills: [],
  subscriptions: [],
  revenueCategories: [],
  spendingTypes: [{ name: "Gas", remark: "" }, { name: "Food", remark: "" }, { name: "School", remark: "" }],
};

const rows: Transaction[] = [
  row({ date: "2026-09-01", type: "Revenue", category: "Revenue", item: "Allowance", toWallet: "Maya", amount: 400000, total: 400000 }),
  row({ date: "2026-09-01", type: "Revenue", category: "Revenue", item: "Allowance", toWallet: "Cash", amount: 107500, total: 107500 }),
  row({ date: "2026-09-05", item: "Gas", fromWallet: "Cash", amount: 20000, total: 20000 }),
  row({ date: "2026-09-12", item: "Gas", fromWallet: "Cash", amount: 20000, total: 20000 }),
  row({ date: "2026-09-19", item: "Gas", fromWallet: "Cash", amount: 30000, total: 30000 }),
  row({ date: "2026-09-20", item: "Food", fromWallet: "Maya", amount: 15000, total: 15000 }),
  row({ date: "2026-09-21", item: "Food", fromWallet: "Maya", amount: 10000, total: 10000 }),
];
// Cash 1,075.00 - 700.00 = 375.00. Maya 4,000.00 - 250.00 = 3,750.00.

// A spending budget of 500.00 for September, already ₱450.00 over.
const budgets: Budgets = {
  "2026": { spending: [0, 0, 0, 0, 0, 0, 0, 0, 50000, 0, 0, 0], billsSubs: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
} as unknown as Budgets;

const input = { transactions: rows, reference, budgets, debts: [], asOf: TODAY };

describe("the owner's sentences are questions, never entries", () => {
  const said = [
    "how much I can spare tommorrow for my school? can I afford gas and food?",
    "so with my current balance, what can I afford",
    "so with my current balance, what can I afford. like what can i buy or need tommorrow i need amout",
    "I am asking not adding ledger",
    "I need gas for tommorrow can I affored it? with my current balance not with the budget. I cannot travel if I dont have gas",
    "i spend 100 cash can i?",
    "based on balance not budget",
  ];

  it.each(said)("%s", (s) => {
    expect(isQuestion(s)).toBe(true);
    expect(detectIntent(s)).toBe("ask");
  });

  it("while an entry is still an entry", () => {
    expect(isQuestion("I paid 200 for gas using cash")).toBe(false);
    expect(detectIntent("I paid 200 for gas using cash")).toBe("log");
  });
});

describe("recognising it", () => {
  it("asks about affording, wherever the words are", () => {
    expect(isAffordQuestion("so with my current balance, what can I afford")).toBe(true);
    expect(isAffordQuestion("I need gas for tommorrow can I affored it?")).toBe(true);
    expect(isAffordQuestion("i spend 100 cash can i?")).toBe(true);
    expect(isAffordQuestion("how much did I spend on gas")).toBe(false);
  });

  it("knows a follow-up that says which figure to go by", () => {
    expect(goesByBalance("based on balance not budget")).toBe(true);
    expect(goesByBalance("I am asking not adding ledger")).toBe(true);
    expect(goesByBalance("gas only")).toBe(false);
  });

  it("reads the things, the figure, the wallet and the day", () => {
    const ask = readAffordAsk("i spend 100 cash can i?", rows, reference, TODAY);
    expect(ask).toMatchObject({ amount: 10000, wallet: "Cash", items: [] });
    const gas = readAffordAsk("I need gas for tommorrow can I affored it?", rows, reference, TODAY);
    expect(gas).toMatchObject({ items: ["Gas"], amount: null, when: "tomorrow" });
  });

  it("goes by what a thing usually costs, the middle of the last ninety days", () => {
    expect(usualCost(rows, "Gas", TODAY)).toBe(20000);
    expect(usualCost(rows, "Food", TODAY)).toBe(12500);
  });
});

describe("the answer goes by what is held, and says the budget apart", () => {
  /*
   * The money has to last 30 days, to October 26 (2 December 2026), so
   * tomorrow's figure is ₱4,125.00 over 30 days: ₱137.50. Gas is more than
   * that, and what is held still covers it.
   */
  it("says the wallets cover gas, however far over the budget is", () => {
    const text = affordAnswer(readAffordAsk("can I afford gas tomorrow", rows, reference, TODAY), input);
    expect(text.startsWith("Not within tomorrow's figure of ₱137.50: ₱200.00 is ₱62.50 more. What you hold can cover it, after what is due.")).toBe(true);
    expect(text).toContain("Your spending wallets hold ₱4,125.00 (Cash ₱375.00, Maya ₱3,750.00)");
    expect(text).toContain("Gas usually costs you ₱200.00");
    expect(text).toContain("which leaves ₱3,925.00 free");
    // The budget, as the budget, in the same answer.
    expect(text).toContain("On the budget it is a different answer: September's spending is already ₱450.00 over its budget, so this adds to that.");
    expect(text).toContain("The balance says whether you can pay; the budget says whether you planned to.");
  });

  it("answers from the one wallet named", () => {
    const text = affordAnswer(readAffordAsk("i spend 100 cash can i?", rows, reference, TODAY), input);
    expect(text).toContain("Cash holds ₱375.00.");
    expect(text).toContain("After ₱100.00 you would have ₱275.00 left in Cash.");
  });

  it("says no when the wallet cannot cover it", () => {
    const text = affordAnswer(readAffordAsk("can I afford 500 from cash", rows, reference, TODAY), input);
    expect(text.startsWith("No. Cash holds ₱375.00.")).toBe(true);
    expect(text).toContain("₱125.00 more than that");
  });

  it("says how much is free, and per day, when nothing is named", () => {
    const text = affordAnswer(readAffordAsk("so with my current balance, what can I afford", rows, reference, TODAY), input);
    expect(text).toContain("So you can spend up to ₱4,125.00 until October 26 and still cover what is due.");
    // The Dashboard's day figures, not an even split of its own (6 October 2026 audit).
    const safe = monthBrief({ ...input, year: 2026, month: 9 }).safe!;
    expect(text).toContain(`That is ${formatMoney(safe.perDay)} today, then ${formatMoney(safe.perDayAfter)} a day for the 29 days after.`);
  });

  it("adds up two things named together", () => {
    const text = affordAnswer(readAffordAsk("can I afford gas and food?", rows, reference, TODAY), input);
    expect(text).toContain("Gas usually costs you ₱200.00, and Food usually costs you ₱125.00: together ₱325.00, which leaves");
  });
});

/*
 * 28 September 2026: the device said yes from the wallets, then "but I'm
 * over budget right?" and "so is it an option or not?" went to the model,
 * which answered "No, it is not an option". The same decision is the
 * device's to make again.
 */
describe("asking the same decision again", () => {
  it.each(["so is it an option or not?", "yes or no?", "but I'm over budget right?", "so can I", "is that a yes?", "but based on my current budget and give me realistic costing"])("is a follow-up: %s", (q) => {
    expect(followsUpDecision(q)).toBe(true);
  });

  it.each(["what budget do you recommend for October?", "how much did I spend on food", "is it raining"])("is not: %s", (q) => {
    expect(followsUpDecision(q)).toBe(false);
  });
});

/*
 * 7 October 2026: a PHP 95.00 meal was called within PHP 80.64 a day. The
 * month can cover something today's figure does not, so both are said.
 */
describe("a purchase against today's figure", () => {
  it("says when it is more than today's figure, and what that leaves from tomorrow", () => {
    const safe = monthBrief({ ...input, year: 2026, month: 9 }).safe!;
    const over = safe.perDay + 1_000;
    const text = affordAnswer(readAffordAsk(`can I spend ${over / 100} on food today`, rows, reference, TODAY), input);
    expect(text).toContain(`It is ₱10.00 more than today's figure of ${formatMoney(safe.perDay)}`);
    const under = affordAnswer(readAffordAsk("can I spend 1 on food today", rows, reference, TODAY), input);
    expect(under).toContain(`It fits today's figure of ${formatMoney(safe.perDay)}, so from tomorrow stays ${formatMoney(safe.perDayAfter)} a day.`);
  });
});

/**
 * "CAN I SPEND 100 TODAY FOR GYM?" with today's share already spent was
 * answered "Yes, going by what you hold today", then "It is PHP 100.00 more
 * than today's figure of PHP 0.00" (backup of 7 October 2026). One question,
 * one call: the day decides the first words, the month's money comes second.
 */
describe("an amount past today's figure is never a yes", () => {
  const spentToday = [...rows, row({ date: TODAY, item: "Food", fromWallet: "Maya", amount: 200000, total: 200000 })];
  const today = { ...input, transactions: spentToday };

  it("opens with the day, then says the month can cover it", () => {
    const text = affordAnswer(readAffordAsk("CAN I SPEND 100 TODAY FOR GYM?", spentToday, reference, TODAY), today);
    expect(text.startsWith("Not within today's figure of ₱0.00: ₱100.00 is ₱100.00 more. What you hold can cover it, after what is due.")).toBe(true);
    expect(text).not.toMatch(/^Yes/);
  });

  it("still says yes to an amount within today's figure", () => {
    const text = affordAnswer(readAffordAsk("can I spend 100 today", rows, reference, TODAY), input);
    expect(text.startsWith("Yes, going by what you hold today.")).toBe(true);
  });
});

describe("a thing their descriptions name, not an item", () => {
  const row = (date: string, total: number, description: string): Transaction =>
    ({ id: `${date}-${total}`, recordNumber: 1, date, type: "Spending", fromWallet: "Cash", toWallet: "", category: "Spending", item: "Self Care", description, amount: total, fee: 0, total, notes: "", status: "Paid" }) as Transaction;
  const rows = [row("2026-01-13", 5_000, "Went to the gym"), row("2026-07-30", 21_000, "Gym session"), row("2026-09-10", 7_000, "Gym")];

  it("finds the gym in the descriptions, and its usual cost", () => {
    const ask = readAffordAsk("Can I go to gym? look at my usual gym expense", rows, { wallets: ["Cash"], savings: [], spendingTypes: [{ name: "Self Care" }] as never }, "2026-10-12");
    expect(ask.items).toEqual(["Gym"]);
    expect(usualCost(rows, "Gym", "2026-10-12")).toBe(7_000);
  });
});

/*
 * 27 October 2026 limits audit: "can I buy food for 500?" said nothing of
 * Food being PHP 5,570.00 past its limit. A limit on the kind asked about is
 * said after the budget, with the Budget screen's figures.
 */
describe("a limit on the kind asked about", () => {
  const limited: Budgets = {
    "2026": { ...budgets["2026"]!, categories: { Food: [0, 0, 0, 0, 0, 0, 0, 0, 30000, 0, 0, 0], Gas: [0, 0, 0, 0, 0, 0, 0, 0, 50000, 0, 0, 0] } },
  } as unknown as Budgets;
  const withLimits = { ...input, budgets: limited };

  it("says what is left, and when this takes it over", () => {
    const text = affordAnswer(readAffordAsk("can I spend 100 on food today", rows, reference, TODAY), withLimits);
    expect(text).toContain("Food has ₱50.00 left of its ₱300.00 limit for September; this would take it ₱50.00 over.");
    const fits = affordAnswer(readAffordAsk("can I spend 20 on food today", rows, reference, TODAY), withLimits);
    expect(fits).toContain("Food has ₱50.00 left of its ₱300.00 limit for September, ₱30.00 after this.");
  });

  it("says a kind already over, and says nothing for a kind with no limit", () => {
    const text = affordAnswer(readAffordAsk("can I spend 100 on gas today", rows, reference, TODAY), withLimits);
    expect(text).toContain("Gas is already ₱200.00 over its ₱500.00 limit for September; this would make it ₱300.00 over.");
    expect(affordAnswer(readAffordAsk("can I spend 100 on food today", rows, reference, TODAY), input)).not.toContain("limit");
  });
});

// What-ifs, "too much for me" and Taglish, each the month's summary with the AI off (27 October 2026 sweep).
describe("asked another way", () => {
  it("knows them", () => {
    for (const q of ["what if I spend 3000 on shoes this week", "if I buy shoes for 2500 today can I still eat this week?", "is 45k for a laptop too much for me?", "how about a 1500 dinner on saturday?", "kaya ko bang bumili ng 3000 na sapatos?", "can I still eat this week?"]) expect(isAffordQuestion(q), q).toBe(true);
    for (const q of ["what if I spend less on food", "how about last month", "I bought shoes 2500"]) expect(isAffordQuestion(q), q).toBe(false);
  });
  it("never takes a model number for the price", () => {
    expect(readAffordAsk("should I buy a ps5 next month for 30000?", rows, reference, TODAY).amount).toBe(3_000_000);
  });
});

describe("a thing with an allocation is paid from it first (9 November 2026)", async () => {
  const { affordAnswer, readAffordAsk } = await import("./affordAsk");
  const { makeAllocation } = await import("./monthAllocation");
  const asOf = "2026-11-09";
  let k = 0;
  const row = (date: string, item: string, amount: number, over: Record<string, unknown> = {}) =>
    ({ id: `w${(k += 1)}`, recordNumber: k, date, type: "Spending", fromWallet: "Cash", toWallet: "", category: "Spending", item, description: "", amount, fee: 0, total: amount, notes: "", status: "Paid", ...over }) as never;
  const income = { id: "in", recordNumber: 0, date: "2026-11-01", type: "Revenue", fromWallet: "", toWallet: "Cash", category: "Revenue", item: "Allowance", description: "", amount: 300_000, fee: 0, total: 300_000, notes: "", status: "Received" } as never;
  const transactions = [income, row("2026-11-03", "Gas", 30_000), row("2026-11-05", "Food", 20_000)];
  const gas = makeAllocation({ kind: "Gas", amount: 120_000 }, "2026-11", "2026-11-01", "g");
  const reference = { wallets: ["Cash"], savings: [], bills: [], subscriptions: [], revenueCategories: ["Allowance"], spendingTypes: [{ name: "Gas", remark: "" }, { name: "Food", remark: "" }], allocations: [gas] } as never;
  const input = { transactions, reference, budgets: {}, debts: [], asOf };
  const ask = (q: string) => affordAnswer(readAffordAsk(q, transactions, reference, asOf), input);

  it("inside it: yes, and nothing moves", () => {
    const a = ask("can I afford gas 250 today");
    expect(a.startsWith("Yes: it is inside your Gas allocation, ₱900.00 left of ₱1,200.00.")).toBe(true);
    expect(a).toContain("safe to spend stays");
    expect(a).not.toContain("nothing in the last ninety days");
    expect(a).not.toMatch(/Not within today's figure/);
  });

  it("past it: only the part past it is judged against what is free", () => {
    const a = ask("what if I spend 1000 on gas");
    expect(a).toContain("₱900.00 of it comes out of your Gas allocation, which has ₱900.00 left; the other ₱100.00 goes past it");
  });

  it("a thing with no allocation is as before", () => {
    const a = ask("can I buy food for 150 today");
    expect(a).not.toContain("comes out of your");
    expect(a).toContain("₱900.00 of allocations is set aside before November ends, which leaves ₱1,600.00 free.");
  });

  it("money coming in is never an afford question", async () => {
    const { isAffordQuestion } = await import("./affordAsk");
    expect(isAffordQuestion("what if I get 5000 allowance")).toBe(false);
    expect(isAffordQuestion("if I pay 50 for the gym is it ok")).toBe(true);
    expect(isAffordQuestion("if I spend 1000 tomorrow how much is left")).toBe(true);
  });
});
