/**
 * Questions and sentences found with nothing right behind them on 30
 * December 2026 and on the days after it, read ahead: a whole year, two years,
 * net worth then and now, a plan weighed against what comes, an entry that
 * was for someone else. Invented figures throughout.
 */
import { describe, expect, it } from "vitest";
import { everydayVerbs } from "./everydayVerbs";
import { readReview, reviewWords, type ReviewData } from "./ledgerReview";
import { readCheckAsk } from "./ledgerChecks";
import { formatMoney } from "./money";
import { readPlanReach, planReachWords } from "./planReach";
import { splitEntries } from "./readEntry";
import { readRowFix } from "./rowFix";
import { readSavedFor, savedForWords } from "./savedFor";
import type { ReferenceLists, Transaction } from "./types";
import { usualIncome } from "./usualIncome";
import { worthOn } from "./worthThen";
import type { Account } from "./accounts";

let n = 0;
const row = (over: Partial<Transaction>): Transaction => {
  n += 1;
  const amount = over.amount ?? 0;
  return { id: `r${n}`, recordNumber: n, date: "2026-06-10", type: "Spending", category: "Spending", item: "Food", description: "", notes: "", fromWallet: "Wallet A", toWallet: "", amount, fee: 0, total: amount + (over.fee ?? 0), ...over } as unknown as Transaction;
};
const pay = (date: string, amount: number, over: Partial<Transaction> = {}) => row({ date, type: "Revenue", category: "Revenue", item: "Salary", fromWallet: "", toWallet: "Wallet A", amount, ...over });
const reference = {
  wallets: ["Wallet A", "Cash"],
  savings: ["Savings"],
  spendingTypes: [{ name: "Food" }, { name: "Gas" }, { name: "Drinks" }],
  bills: ["Water"],
  subscriptions: ["Netflix"],
  revenueCategories: ["Salary"],
} as unknown as ReferenceLists;
const TODAY = "2026-12-30";
const lists = { kinds: ["Food", "Gas", "Drinks", "Water", "Netflix"], sources: ["Salary"] };
const read = (t: string, asOf = TODAY) => readReview(t, asOf, lists);

const ledger = [
  pay("2025-03-05", 1_000_000),
  row({ date: "2025-03-10", amount: 400_000 }),
  pay("2026-03-05", 2_000_000),
  row({ date: "2026-03-10", amount: 900_000, item: "Gas" }),
  row({ date: "2026-11-10", amount: 300_000 }),
  row({ date: "2026-12-10", amount: 100_000 }),
];
const data = (over: Partial<ReviewData> = {}): ReviewData => ({ rows: ledger, asOf: TODAY, worthOn: () => 0, ownDebt: (id) => id === "card", wants: [{ name: "Gas", amount: 50_000 }], running: [{ name: "Netflix", amount: 20_000, subscription: true }, { name: "Water", amount: 30_000, subscription: false }], ...over });
const say = (t: string, over: Partial<ReviewData> = {}) => reviewWords(read(t)!, data(over), formatMoney);

describe("a stretch of the ledger asked about", () => {
  it("is read by what is asked, and nothing else is taken", () => {
    expect(read("give me a summary of 2026")).toEqual({ kind: "year", year: 2026 });
    expect(read("how did I do this year")).toEqual({ kind: "year", year: 2026 });
    expect(read("compare 2026 and 2025")).toEqual({ kind: "years", late: 2026, early: 2025 });
    expect(read("is this year better than last year")).toEqual({ kind: "years", late: 2026, early: 2025 });
    expect(read("how many days did I not spend anything in december")?.kind).toBe("quiet");
    expect(read("which of my spending can I cut the most")?.kind).toBe("cut");
    expect(read("list my subscriptions and how much per year")).toEqual({ kind: "aYear", of: "Subscriptions" });
    expect(read("what is my net worth now vs last month")).toMatchObject({ kind: "worthThen", day: "2026-11-30" });
    expect(read("how can I get my net worth positive by march")).toEqual({ kind: "worthGoal", target: 0, by: "2027-03-31" });
    for (const t of ["food 200", "why did my net worth change in 2026", "make a budget for 2027", "chart my spending in 2026", "how was december", "export 2026 to pdf", "cancel my subscriptions per year", "how much is my net worth", "how much did I spend on food in 2026", "// summary of 2026", "why did my food spending go up so much in december compared with november? explain it", "why did my spending go up from november"]) expect([t, read(t)]).toEqual([t, null]);
  });

  it("tells a year with what came in, what went out, and the year before to the same day", () => {
    const words = say("give me a summary of 2026", { worthOn: (day) => (day === "2025-12-31" ? 600_000 : 1_300_000) });
    expect(words).toContain("**2026 so far: ₱20,000.00 came in and ₱13,000.00 was spent, so ₱7,000.00 was kept.**");
    expect(words).toContain("Net worth went from ₱6,000.00 to ₱13,000.00, ₱7,000.00 up.");
    expect(words).not.toContain("not income or spending");
    expect(words).toContain("Against the same days of 2025: ₱10,000.00 more came in and ₱9,000.00 more was spent.");
    // Months with nothing entered are not months of a year that is told.
    expect(words).not.toContain("| April |");
  });

  it("says so when a year has nothing, and never compares with nothing", () => {
    expect(reviewWords({ kind: "year", year: 2027 }, data({ asOf: "2027-01-01" }), formatMoney)).toContain("**There are no entries in 2027 yet, so this is 2026.**\n\n**2026: ₱20,000.00 came in");
    expect(reviewWords({ kind: "year", year: 2020 }, data(), formatMoney)).toBe("**There are no entries in 2020.**");
    expect(reviewWords({ kind: "years", late: 2027, early: 2026 }, data({ asOf: "2027-01-01" }), formatMoney)).toContain("nothing to compare");
  });

  it("compares now with the month named, never that month with the one before it", () => {
    const words = say("how much did my spending change from november");
    expect(words).toContain("₱2,000.00 less than November 2026: ₱1,000.00 in December 2026 so far, against ₱3,000.00");
  });

  it("gives each month of one kind", () => {
    const words = say("how much did I spend on gas per month this year");
    expect(words).toContain("| March | 1 | ₱9,000.00 |");
    expect(words).toContain("₱750.00 a month on average");
  });

  it("names the months that kept money, and one kind over a year", () => {
    expect(say("which months did I save money this year")).toContain("**1 of 3 months kept money in 2026: March.** The other 2 spent more than came in.");
    expect(say("how many months did I overspend this year")).toContain("**2 of 3 months spent more than came in in 2026: November, December so far.**");
    expect(read("summary of 2026 food")).toMatchObject({ kind: "perMonth", item: "Food", income: false });
  });

  it("counts what borrowing cost apart from what was borrowed", () => {
    const debt = (effect: string, amount: number) => row({ date: "2026-08-01", type: "Debt", category: "", item: "", debtId: "card", debtEffect: effect as never, amount });
    const rows = [debt("draw", 1_000_000), debt("charge", 30_000), debt("interest", 20_000), debt("repay", 600_000), row({ date: "2026-08-01", type: "Debt", category: "", item: "", debtId: "ana", debtEffect: "draw" as never, amount: 77_700 })];
    const words = say("how much did I borrow this year and how much did it cost me", { rows });
    expect(words).toContain("You borrowed ₱10,000.00 in 2026 so far, once, and it cost ₱500.00.");
    expect(words).toContain("₱5.00 for every ₱100.00 borrowed");
    expect(words).not.toContain("777");
  });

  it("brings the bills or the subscriptions to a year", () => {
    expect(say("how much are my subscriptions per year")).toContain("₱2,400.00 a year, ₱200.00 a month");
    expect(say("how much are my bills per year")).toContain("₱3,600.00 a year");
  });
});

describe("net worth on a day that has been", () => {
  const account = (name: string, archived = false): Account => ({ id: name, name, kind: "savings", parentId: null, archived, channel: "", formerNames: [] }) as unknown as Account;
  const rows = [
    pay("2025-02-01", 900_000),
    row({ date: "2025-02-02", type: "Transfer", category: "", item: "", fromWallet: "Wallet A", toWallet: "Old Bank", amount: 400_000 }),
    row({ date: "2026-02-02", type: "Transfer", category: "", item: "", fromWallet: "Old Bank", toWallet: "Wallet A", amount: 400_000 }),
  ];
  const f = { transactions: rows, reference, debts: [], accounts: [account("Savings"), account("Old Bank", true)] };

  it("counts an account that held money then and was put away since", () => {
    expect(worthOn("2025-12-31", f)).toBe(900_000);
    expect(worthOn("2026-12-30", f)).toBe(900_000);
  });

  it("opens a year with that year's Opening rows, and closes it without the next one's", () => {
    const opened = { ...f, transactions: [...rows, row({ date: "2026-01-01", category: "Opening", amount: 500_000 })] };
    expect(worthOn("2025-12-31", opened)).toBe(900_000);
    expect(worthOn("2025-12-31", opened, true)).toBe(400_000);
  });
});

describe("a plan ahead, weighed", () => {
  const plans = [{ title: "School fees", left: 500_000, due: "2027-02-28", dayKnown: false }];

  it("is read only when a plan is named, with no price or day of its own", () => {
    expect(readPlanReach("will I have enough for school fees", plans, TODAY)?.title).toBe("School fees");
    for (const t of ["will I have enough for school fees 9000", "can I afford food tonight", "school fees 5000", "do I have enough for shoes"]) expect([t, readPlanReach(t, plans, TODAY)]).toEqual([t, null]);
  });

  it("says short, enough later, or covered now, and never counts money to come as held", () => {
    const facts = { asOf: TODAY, wallets: 100_000, before: [{ name: "Store Card", amount: 50_000 }], brings: 800_000, spends: 750_000, gone: null };
    expect(planReachWords(plans[0]!, facts, formatMoney)).toContain("Not at this pace");
    expect(planReachWords(plans[0]!, { ...facts, brings: 1_200_000 }, formatMoney)).toContain("not from what you hold now");
    expect(planReachWords(plans[0]!, { ...facts, wallets: 700_000 }, formatMoney)).toContain("**Yes, if you keep it aside");
    expect(planReachWords(plans[0]!, { ...facts, gone: { what: "Salary", amount: 300_000 } }, formatMoney)).toContain("Salary, which you said is not coming");
  });
});

describe("a saved entry that was for someone else", () => {
  const saved = [row({ recordNumber: 77, date: "2026-12-28", item: "Gas", description: "full tank", amount: 20_000 }), row({ recordNumber: 78, date: "2026-12-28", item: "Food", amount: 15_000 })];
  const find = (t: string) => readSavedFor(t, saved, TODAY, lists.kinds);

  it("is found, never entered again", () => {
    expect(find("the 200 gas on monday was for Dan")).toMatchObject({ row: { recordNumber: 77 }, who: "Dan", paidBy: false, back: false });
    expect(find("the 200 gas on december 28 was paid by my mom not me")).toMatchObject({ row: { recordNumber: 77 }, who: "my mom", paidBy: true });
    expect(find("my food entry on december 28 was for my mom she will pay me back")).toMatchObject({ row: { recordNumber: 78 }, back: true });
    expect(find("#77 was for Ana")).toMatchObject({ row: { recordNumber: 77 }, who: "Ana" });
  });

  it("leaves a new entry, a question and a purpose alone", () => {
    for (const t of ["gas 200 for Dan", "was the 200 gas on monday for Dan?", "the 200 gas on monday was for work", "the 999 gas on monday was for Dan", "food 150 yesterday"]) expect([t, find(t)]).toEqual([t, null]);
  });

  it("says nothing was changed, and what to press", () => {
    const words = savedForWords(find("the 200 gas on monday was for Dan")!, formatMoney);
    expect(words).toContain("#0077 is that entry: ₱200.00 on Gas");
    expect(words).toContain("Nothing is changed yet.");
    expect(words).toContain("On behalf, Paid for them, with Dan");
  });

  it("keeps the name on it when asked to, after what it says already", () => {
    expect(readRowFix("add for Dan to #77", saved, reference, TODAY)).toMatchObject({ rows: [{ recordNumber: 77 }], change: { description: "full tank for Dan" } });
    expect(readRowFix("change the description of #77 to gas for Dan", saved, reference, TODAY)?.change).toEqual({ description: "gas for Dan" });
  });
});

describe("sentences read the wrong way round", () => {
  it("a thing taken back to the shop is money in", () => {
    expect(everydayVerbs("returned the shoes and got 800 back in cash", ["Cash"])).toBe("received refund 800 for the shoes in cash");
  });

  it("cash back beside a buy is its own entry, from the same account", () => {
    const parts = splitEntries("load 100 got 10 cashback wallet a", reference as never);
    expect(parts).toHaveLength(2);
    expect(parts[0]).toMatch(/load 100/i);
    expect(parts[1]).toMatch(/received 10 cashback/i);
    expect(splitEntries("cashback 10 wallet a", reference as never)).toHaveLength(1);
  });

  it("what a wallet holds is never an entry of the other figure", () => {
    const rows = [row({ amount: 19_000, item: "Food" })];
    expect(readRowFix("my cash is actually 150 not 190", rows, reference, TODAY)).toBeNull();
  });

  it("asks for the entries saved twice, however it is put", () => {
    expect(readCheckAsk("what are the duplicate entries", TODAY)?.kind).toBe("twice");
  });
});

describe("usual income, one rule", () => {
  const months = ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11"].map((m, i) => pay(`${m}-05`, (i + 1) * 100_000));

  it("reads the months with entries, and the running one only once most of it has passed", () => {
    expect(usualIncome(months, 2026, 12, "2026-12-01")).toBe(300_000);
    const december = [...months, pay("2026-12-05", 900_000)];
    expect(usualIncome(december, 2027, 1, "2026-12-10")).toBe(300_000);
    expect(usualIncome(december, 2027, 1, "2026-12-30")).toBe(350_000);
    expect(usualIncome([], 2026, 12, "2026-12-01")).toBeNull();
  });
});
