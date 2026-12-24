/**
 * What the owner's own notes were about, asked again on 24 December 2026.
 *
 * Every message a note of theirs was written under was sent to the app again.
 * Most were answered right by then. These are the ones that were not, in
 * other words and with invented names and figures, held here so they stay
 * right.
 */
import { describe, expect, it } from "vitest";

import { meantAllocation, readAllocationChange, type ChangeContext } from "./allocationChange";
import { readBudgetRecord } from "./budgetRecord";
import { asksIfOne, buildChart, chartNamed, comparedPeriods, monthsListed, wantsChart } from "./charts";
import { asPlainEdit, notWhatItIs, planEdit, readEditAsk } from "./chatChanges";
import { copiesFor, readCopyAsk } from "./copyEntry";
import { sameAsBefore, withoutAside } from "./entryAside";
import { howManyCuts } from "./habitsAsk";
import { aboutThem } from "./learning";
import { readInvestigateAsk, setsBalancesApart } from "./investigateAsk";
import { readMoveToUnknown } from "./kindAdd";
import { readMistakesAsk } from "./moneyMistakes";
import { makeAllocation } from "./monthAllocation";
import { planRateWords, timesIn } from "./planRate";
import { readQuickAsk } from "./quickAsk";
import { readParts, sharesApart, splitEntries } from "./readEntry";
import { DEBTS, LISTS, ROWS, TODAY } from "./smallLedger.testkit";
import type { Transaction } from "./types";

const ACCOUNTS = [...LISTS.wallets, ...LISTS.savings];
const cards = (said: string, rows: readonly Transaction[] = []) => readParts(splitEntries(said, LISTS), rows, LISTS, TODAY).map((r) => r.draft);
const path = (said: string) => cards(said).map((d) => `${d.flow} ${d.fromWallet || "?"} > ${d.toWallet || (d.sentOut ? "someone else" : "?")} ${((d.amount ?? 0) / 100).toString()}`);

describe("one message of several entries is one story", () => {
  it("takes money back the way it came", () => {
    expect(path("transferred 5000 from Wallet A to Savings Bank, then took 1400 back out")).toEqual(["Transfer Wallet A > Savings Bank 5000", "Transfer Savings Bank > Wallet A 1400"]);
  });
  it("pays the next part from the same wallet, and says so", () => {
    const reads = readParts(splitEntries("paid 500 for food from Wallet B, then gave 300 to my mom", LISTS), [], LISTS, TODAY);
    expect(reads[1]!.draft.fromWallet).toBe("Wallet B");
    expect(reads[1]!.because.join(" ")).toContain("From Wallet B, as the part before it");
  });
  it("lends a wallet to what was bought in the same breath, never the last part's", () => {
    expect(path("bought lunch 120 and snacks 45 from Wallet A, then paid jeep fare 26 cash")).toEqual(["Spending Wallet A > ? 120", "Spending Wallet A > ? 45", "Spending Cash > ? 26"]);
  });
  it("leaves a part that names its own wallet, or has nothing before it, alone", () => {
    expect(path("paid 500 for food from Wallet B, then paid 26 fare from Cash")[1]).toBe("Spending Cash > ? 26");
  });
});

describe("money sent over a bank rail", () => {
  it("went to someone else when no account of theirs is said to get it", () => {
    expect(path("I sent 240 via instapay from Wallet A")).toEqual(["Transfer Wallet A > someone else 240"]);
    expect(path("sent 200 via instapay to D** C. (Wallet B) from Wallet A")).toEqual(["Transfer Wallet A > someone else 200"]);
  });
  it("still lands in an account of theirs that is named", () => {
    expect(path("sent 200 via instapay from Wallet A to Wallet B")).toEqual(["Transfer Wallet A > Wallet B 200"]);
    expect(path("sent 200 from Wallet A to my Savings Bank")).toEqual(["Transfer Wallet A > Savings Bank 200"]);
  });
});

describe("a saved entry put right in plain words", () => {
  it("is the change it asks for", () => {
    expect(asPlainEdit("Replace the last entry to pets", LISTS)).toBe("change the last entry to pets");
    expect(asPlainEdit("fix the last entry, its not food its transport", LISTS)).toBe("change the last entry to transport");
    expect(asPlainEdit("The 1400+ is withdrawal not food", LISTS)).toBe("change the 1400 food entry to a transfer to Cash");
    expect(asPlainEdit("change the last food entry to withdrawal", LISTS)).toBe("change the last food entry to a transfer to Cash");
    expect(readEditAsk("fix the last entry, its not food its transport", LISTS, TODAY)?.change).toEqual({ item: "Transport" });
  });
  it("moves a withdrawal out of the account it left, and never from Cash to Cash", () => {
    const food = (over: Partial<Transaction>): Transaction => ({ ...ROWS[1]!, id: "w1", recordNumber: 77, date: TODAY, item: "Food", amount: 140_000, total: 140_000, ...over });
    const ask = readEditAsk("the 1400 is a withdrawal not food", LISTS, TODAY)!;
    const from = planEdit(ask, [food({ fromWallet: "Wallet A" })], LISTS, DEBTS, TODAY);
    expect(from.rows[0]?.after).toMatchObject({ type: "Transfer", fromWallet: "Wallet A", toWallet: "Cash" });
    const cash = planEdit(ask, [food({ fromWallet: "Cash" })], LISTS, DEBTS, TODAY);
    expect(cash.rows).toHaveLength(0);
    expect(cash.refused[0]?.reason).toContain("the account the money came out of");
  });
  it("is asked what it should be when only what it is not is said", () => {
    expect(notWhatItIs("Fix the entry its not subscription fix it")).toBe("subscription");
    expect(notWhatItIs("Fix the food entry its not food")).toBe("food");
    expect(notWhatItIs("fix the last entry, its not food its transport")).toBeNull();
    expect(notWhatItIs("fix my budget its not good")).toBeNull();
  });
  it("is never a new entry, a question or a kind to add", () => {
    for (const t of ["replace my phone screen 1400", "bought 1400 of food not snacks", "is the 1400 a withdrawal not food?"]) expect(asPlainEdit(t, LISTS), t).toBe(t);
    expect(readMoveToUnknown("change the last food entry to withdrawal", ["Food"])).toBeNull();
    expect(readMoveToUnknown("change the last food entry to a transfer to Cash", ["Food"])).toBeNull();
  });
});

describe("an allocation named by its own word", () => {
  const rows = [6, 13, 20].map((d, i): Transaction => ({ ...ROWS[1]!, id: `g${i}`, recordNumber: 200 + i, date: `2026-07-${String(d).padStart(2, "0")}`, item: "Self Care", description: "gym", amount: 5_000, total: 5_000 }));
  const last = makeAllocation({ name: "Gym", kind: "Self Care", words: "gym", amount: 45_000, wallet: "", weekdays: [], per: null, repeat: false } as unknown as Parameters<typeof makeAllocation>[0], "2026-07", "2026-07-01T00:00:00Z", "gym1");
  const ctx = (lines: ChangeContext["lines"]): ChangeContext => ({ lines, reference: LISTS, transactions: rows, asOf: TODAY });
  it("is that one, said as an allocation or as its budget", () => {
    for (const q of ["make the gym allocation higher 500", "add 500 more in gym allocation", "make the gym budget higher 500"]) {
      const read = readAllocationChange(q, ctx([last]));
      expect(read?.kind, q).toBe("change");
      expect(JSON.stringify(read), q).toContain("500");
    }
  });
  it("says so when this month has none, with what the last one was", () => {
    const read = readAllocationChange("change the gym allocation", ctx([last]));
    expect(read?.kind).toBe("ask");
    if (read?.kind !== "ask") return;
    expect(read.text).toContain("August 2026 has no Gym allocation to change. The last one was July 2026: ₱450.00");
    expect(read.choices?.[0]?.words).toBe("allocate 450 for gym");
  });
  it("leaves a kind's own budget, and a word that is no allocation, to the budget", () => {
    expect(readAllocationChange("make the food budget higher 500", ctx([last]))).toBeNull();
    expect(readAllocationChange("make the gym budget higher 500", ctx([]))).toBeNull();
  });
  it("is what was meant, said after it was read as a budget", () => {
    expect(meantAllocation("I mean allocation", "make the gym budget higher 500")).toBe("make the gym allocation higher 500");
    expect(meantAllocation("no, I meant the allocation", "add 500 for gym")).toBe("add 500 for gym allocation");
    expect(meantAllocation("I mean the food one", "make the gym budget higher 500")).toBeNull();
  });
});

describe("two balances set against each other", () => {
  const read = (t: string) => readInvestigateAsk(t, ACCOUNTS, () => 500_000);
  it("knows which one the app holds and which one is real", () => {
    expect(read("my current balance in Cash is 1200 but here in the system its 5000 fix it")).toMatchObject({ account: "Cash", actual: 120_000 });
    expect(read("balance of cash here in the system is 5000 but in my real wallet is 1200")).toMatchObject({ account: "Cash", actual: 120_000 });
  });
});

describe("two balances, and what to do about them", () => {
  it("is never a question about one kind of spending", () => {
    expect(setsBalancesApart("balance of cash here in system is 5000 but in my real wallet is 4100, count how much I spent, add that and make it unknown")).toBe(true);
    for (const q of ["how much did I spend on food", "I have 5000 but spent 4100", "paid 500 for food but the real price is 450"]) expect(setsBalancesApart(q), q).toBe(false);
  });
});

describe("one sum that is partly theirs", () => {
  it("is what is theirs and what is held, to the centavo", () => {
    expect(sharesApart("I recieved 9000 in Wallet B and 4000 there is my allowance and the rest is not mine")).toBe("received 4000 allowance in Wallet B\nreceived 5000 in Wallet B that is not mine");
    expect(sharesApart("got 1000.50 in Cash, 300.25 of it is for Dan and the rest is my allowance")).toBe("received 300.25 in Cash for Dan, not mine\nreceived 700.25 allowance in Cash");
  });
  it("says what it is for, and never whose it is", () => {
    expect(aboutThem("received that mine", "held")).toBe("");
    expect(aboutThem("tickets for the rest", "held")).toBe("tickets");
    expect(aboutThem("received that mine", undefined)).toBe("received that mine");
  });
  it("is left alone when nothing is shared, or the parts do not fit", () => {
    for (const t of ["received 9000 in Wallet B", "received 9000 and 4000 in Wallet B", "I received 500 in Cash and 900 of it is my allowance and the rest is not mine"]) expect(sharesApart(t), t).toBe(t);
  });
});

describe("make it random, at the end of a longer message", () => {
  const KINDS = ["Food", "Random necessities", "Transport"];
  it("is the kind of the entry just before it, and only of that one", () => {
    const said = "I bought lunch 100 from Wallet B, then paid bus fare 20 cash. I also paid fare for my friend because she forgot her wallet, just make it random.";
    expect(withoutAside(said, KINDS)).toEqual({ rest: "I bought lunch 100 from Wallet B, then paid bus fare 20 cash. I also paid fare for my friend because she forgot her wallet.", kind: "Random necessities", last: true });
    expect(withoutAside("lunch 100, bus 20, just make them all random", KINDS)).toMatchObject({ kind: "Random necessities", last: false });
    for (const t of ["lunch 100 and put 500 in Wallet B", "paid the bus, make it 20", "lunch 100, food"]) expect(withoutAside(t, KINDS), t).toEqual({ rest: t, kind: null });
  });
  it("takes the account of the one before as well as its amount", () => {
    expect(sameAsBefore("I also paid fare for my friend", { amount: 2_000, item: "Transport", description: "bus fare", said: "paid bus fare 20 cash", wallet: "Cash" })).toMatchObject({ amount: 2_000, wallet: "Cash" });
  });
});

describe("two accounts named together", () => {
  const out = (n: number, date: string, fromWallet: string, item: string, amount: number): Transaction => ({ ...ROWS.find((r) => r.type === "Spending")!, id: `w${n}`, recordNumber: 400 + n, date, fromWallet, item, description: "", amount, total: amount });
  const rows = [out(1, "2026-08-02", "Wallet A", "Food", 10_000), out(2, "2026-08-03", "Wallet B", "Food", 4_000), out(3, "2026-08-04", "Cash", "Gas", 2_500), out(4, "2026-08-05", "Bank One (Savings)", "Food", 700)];
  it("draws both, each its own bar, and nothing else", () => {
    for (const q of ["compare wallet a and wallet b spending this month", "wallet a vs wallet b spending", "spending from wallet a and wallet b this month"]) {
      const c = buildChart(q, rows, TODAY)!;
      expect(c.by, q).toBe("wallet");
      expect(c.total, q).toBe(14_000);
      expect(c.rows.map((r) => r.label), q).toEqual(["Wallet A", "Wallet B"]);
    }
    expect(buildChart("food from wallet a and wallet b this month by item", rows, TODAY)?.total).toBe(14_000);
  });
  it("knows an account by its name without the brackets, and never takes an ordinary word for a second one", () => {
    expect(buildChart("spending from bank one this month", rows, TODAY)?.total).toBe(700);
    expect(buildChart("chart my wallet a cash out this month", rows, TODAY)?.total).toBe(10_000);
  });
  it("is never answered with what they hold when spending is asked", () => {
    expect(readQuickAsk("compare wallet a and wallet b spending this year", [], ["Cash", "Wallet A", "Wallet B"])).toBeNull();
    expect(readQuickAsk("compare wallet a and wallet b", [], ["Cash", "Wallet A", "Wallet B"])).toMatchObject({ kind: "balance", wallet: "Wallet A" });
  });
});

describe("a saved entry made again by what it was for", () => {
  it("copies the newest one of that kind, dated today", () => {
    for (const q of ["add the last food entry again", "redo the entry of food", "repeat my last food entry"]) {
      const ask = readCopyAsk(q, TODAY)!;
      expect(ask.of, q).toEqual({ named: "food" });
      const copied = copiesFor(ask, ROWS);
      const newest = [...ROWS].filter((t) => t.item === "Food").sort((a, b) => b.recordNumber - a.recordNumber)[0]!;
      expect(copied.drafts[0]?.from.id, q).toBe(newest.id);
      expect(copied.drafts[0]?.draft.date, q).toBe(TODAY);
    }
  });
  it("says so when there is none, and still copies the last one by itself", () => {
    expect(copiesFor(readCopyAsk("redo the entry of karaoke", TODAY)!, ROWS).refused).toContain("No saved entry says karaoke");
    expect(readCopyAsk("repeat the last entry", TODAY)?.of).toBe("last");
    for (const q of ["add a food entry", "redo my budget", "make the last food entry 300"]) expect(readCopyAsk(q, TODAY), q).toBeNull();
  });
});

describe("three months named one by one", () => {
  it("are those months, each a bar, and never the ones between", () => {
    expect(monthsListed("compare my income this month vs June and vs last month", TODAY)).toEqual(["2026-06", "2026-07", "2026-08"]);
    expect(monthsListed("spending in may, june and august", TODAY)).toEqual(["2026-05", "2026-06", "2026-08"]);
    const chart = buildChart("chart my income in march, june and august", ROWS, TODAY)!;
    expect(chart.title).toContain("March, June and August 2026");
    expect(chart.total).toBe(900_000 + 500_000);
    expect(chart.rows).toHaveLength(3);
  });
  it("is not a range, and two stay a comparison", () => {
    for (const q of ["from may to august", "compare may to august fairly, was july just the trip", "june, july and august until now", "compare june and july", "this month vs last month", "every month: june, july, august"]) expect(monthsListed(q, TODAY), q).toBeNull();
    expect(comparedPeriods("compare this month vs last month", TODAY)).not.toBeNull();
    expect(comparedPeriods("compare my income this month vs June and vs last month", TODAY)).toBeNull();
  });
});

describe("charts of what they asked about", () => {
  it("draws two words of the descriptions together", () => {
    const got = (n: number, date: string, description: string, amount: number): Transaction => ({ ...ROWS[0]!, id: `x${n}`, recordNumber: 300 + n, date, item: "Gifts", description, amount, total: amount });
    const rows = [...ROWS, got(1, "2026-07-03", "interest", 1_000), got(2, "2026-08-03", "cashback", 2_000), got(3, "2026-08-04", "interest", 3_000)];
    expect(buildChart("trend of interest and cashback this year", rows, TODAY)?.total).toBe(6_000);
    expect(buildChart("trend of cashback this year", rows, TODAY)?.total).toBe(2_000);
  });
  it("draws money received as received", () => {
    expect(chartNamed("trend of my salary this year", ROWS)).toEqual({ item: "Salary", side: "revenue" });
    expect(buildChart("trend of my salary this year", ROWS, TODAY)?.total).toBe(2_300_000);
  });
  it("is not one when it asks if something is a trend", () => {
    for (const q of ["is it a trend??", "so is that a trend?", "is this a pattern"]) {
      expect(asksIfOne(q), q).toBe(true);
      expect(wantsChart(q), q).toBe(false);
    }
    for (const q of ["show me a trend", "trend of my food", "is there a chart of my food?"]) expect(asksIfOne(q), q).toBe(false);
  });
});

describe("how they have been doing, from the start", () => {
  it("looks at every month, not only this one", () => {
    for (const q of ["what mistakes did I make since I started", "overall since starting why is my spending bad?"]) expect(readMistakesAsk(q, TODAY)?.from, q).toBe("2000-01-01");
    expect(readBudgetRecord("so since starting I didnt have good budgeting?", TODAY)).not.toBeNull();
    expect(readBudgetRecord("look at my budget 2026", TODAY)?.year).toBe(2026);
  });
});

describe("a number of things, and a rate a week", () => {
  it("cuts as many as were asked for", () => {
    expect(howManyCuts("which 2 items should I cut first")).toBe(2);
    expect(howManyCuts("I have 11 days left this month, what should I cut?")).toBeNull();
  });
  it("multiplies a price by its times a week, and says if it fits", () => {
    expect(timesIn("90 per session and 2x per week")).toEqual({ each: 9_000, times: 2, per: "week" });
    const words = planRateWords("90 per session and 2x per week, would that work?", { transactions: ROWS, budgets: {}, asOf: TODAY, safe: { safe: 100_000, spentToday: 0, perDay: 4_000, perDayAfter: 4_000, lastsUntil: "2026-09-22", daysLeft: 25 } } as unknown as Parameters<typeof planRateWords>[1]);
    expect(words).toContain("₱90.00 a time, 2 times a week, is ₱180.00 a week");
  });
});
