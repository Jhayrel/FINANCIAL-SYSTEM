/**
 * What was asked on the first day of a year and answered beside the question
 * (1 January 2027): halves and quarters, a kind stopped, a year ago as that
 * very day, weekends in one month, what to pay first, money needed by a day,
 * a balance told in any words. Invented figures throughout.
 */
import { describe, expect, it } from "vitest";
import { plainBalance } from "./balanceSaid";
import { comingDayIn } from "./comingDay";
import { withFeastsDated } from "./dayWords";
import type { Debt } from "./debt";
import { debtNowAnswer, readDebtNow } from "./debtNowAsk";
import { readDueAsk } from "./dueAsk";
import { feesAnswer, readFeesAsk } from "./feesAsk";
import { figureAnswer, readFigureAsk } from "./figureAsk";
import { habitFactWords, readHabitFact } from "./habitFact";
import { isQuestion } from "./intent";
import { readReview, reviewWords, type ReviewData } from "./ledgerReview";
import { readLeanAsk } from "./leanMonth";
import { meantAs } from "./meantAs";
import { messageParts } from "./messageParts";
import { formatMoney } from "./money";
import { asksWhereIncomingGoes, earlyWords, whereIncomingGoes, type MonthNeeds } from "./monthNeeds";
import { dailyWords, dues, needByWords, payOrderWords, readDailyAsk, readNeedBy, readPayOrder } from "./payOrder";
import { asksDearest, asksLeast, dearestWords } from "./pickAsk";
import { asksRunway, runwayWords } from "./runwayAsk";
import type { ReferenceLists, Transaction } from "./types";

let n = 0;
const row = (over: Partial<Transaction>): Transaction => {
  n += 1;
  const amount = over.amount ?? 0;
  return { id: `r${n}`, recordNumber: n, date: "2026-06-10", type: "Spending", category: "Spending", item: "Drinks", description: "", notes: "", fromWallet: "Wallet A", toWallet: "", amount, fee: 0, total: amount + (over.fee ?? 0), status: "Paid", ...over } as unknown as Transaction;
};
const TODAY = "2027-01-01";
const reference = {
  wallets: ["Wallet A", "Cash"],
  savings: ["Savings"],
  spendingTypes: [{ name: "Drinks" }, { name: "Camping" }, { name: "Gas" }],
  bills: ["Water"],
  subscriptions: ["Netflix"],
  revenueCategories: ["Side Work"],
} as unknown as ReferenceLists;
const kinds = ["Drinks", "Camping", "Gas", "Water", "Netflix"];
const read = (t: string, asOf = TODAY) => readReview(t, asOf, { kinds, sources: ["Side Work"] });

/** Camping: PHP 1,000.00 a month the first half, PHP 2,000.00 the second; Drinks PHP 100.00 a month; PHP 5,000.00 comes in. */
const ledger = Array.from({ length: 12 }, (_, i) => {
  const m = `2026-${String(i + 1).padStart(2, "0")}`;
  return [
    row({ date: `${m}-01`, type: "Revenue", category: "Revenue", item: "Side Work", fromWallet: "", toWallet: "Wallet A", amount: 500_000 }),
    row({ date: `${m}-10`, item: "Camping", amount: i < 6 ? 100_000 : 200_000 }),
    row({ date: `${m}-11`, item: "Drinks", amount: 10_000 }),
  ];
}).flat();
const data = { rows: ledger, transactions: ledger, asOf: TODAY, reference, debts: [], accounts: [], budgets: [] } as unknown as ReviewData;
const said = (t: string): string => {
  const ask = read(t);
  return ask ? reviewWords(ask, data, formatMoney) : "";
};

describe("parts of a year, a kind stopped, two years", () => {
  it("sets the halves side by side", () => {
    const words = said("compare the first half and second half of 2026");
    expect(read("compare the first half and second half of 2026")?.kind).toBe("parts");
    expect(words).toContain("₱12,600.00");
    expect(words).toContain("₱6,600.00");
  });
  it("sets two quarters side by side, one kind alone when named", () => {
    const words = said("camping in q1 vs q4 of 2026");
    expect(words).toContain("₱6,000.00");
    expect(words).toContain("₱3,000.00");
    expect(words).not.toContain("₱6,300.00");
  });
  it("says what a month keeps when a kind stops, from the last six full months", () => {
    const words = said("how much would i save if i stop camping");
    expect(words).toContain("₱2,000.00 a month");
    expect(words).toContain("₱24,000.00 a year");
  });
  it("holds the kinds named to the two years named", () => {
    const ask = read("how much did i spend on camping and drinks last year compared to 2025");
    expect(ask).toEqual({ kind: "itemYears", items: ["Camping", "Drinks"], late: 2026, early: 2025 });
    expect(said("how much did i spend on camping and drinks last year compared to 2025")).toContain("**Camping and Drinks took ₱19,200.00 in 2026, ₱19,200.00 more than in 2025 (₱0.00).**");
  });
});

describe("habits", () => {
  const weekends = [
    row({ date: "2026-12-05", item: "Drinks", amount: 30_000 }), // Saturday
    row({ date: "2026-12-07", item: "Drinks", amount: 20_000 }), // Monday
    row({ date: "2026-11-07", item: "Drinks", amount: 90_000 }), // Saturday, another month
  ];
  const lists = { wallets: reference.wallets, savings: reference.savings, bills: reference.bills, subscriptions: reference.subscriptions };
  it("keeps weekends to the month named", () => {
    const fact = readHabitFact("how much do i spend on weekends in december", lists, TODAY)!;
    const words = habitFactWords(fact, { rows: weekends, transactions: weekends, asOf: TODAY } as never);
    expect(words).toContain("₱300.00");
    expect(words).not.toContain("₱900.00");
  });
  it("says how often from the last ninety days, and not from a month one day old", () => {
    const gas = ["2026-10-20", "2026-11-10", "2026-12-01", "2026-12-20"].map((date) => row({ date, item: "Gas", amount: 20_000 }));
    const ask = readFigureAsk("how often do i buy gas", { asOf: TODAY, reference, accounts: [] } as never)!;
    expect(ask).toMatchObject({ kind: "times", often: true });
    const words = figureAnswer(ask, [row({ date: "2026-06-01", item: "Gas", amount: 20_000 }), ...gas], TODAY).words;
    expect(words).toContain("on 4 days of the last 90");
    expect(words).toContain("12 days ago");
    expect(words).not.toMatch(/Not once/);
  });
});

describe("the dearest and the cheapest", () => {
  const rows = [row({ date: "2026-12-04", item: "Drinks", amount: 2_500 }), row({ date: "2026-12-09", item: "Camping", amount: 90_000 })];
  const w = { from: "2026-12-01", to: "2026-12-31", name: "December 2026" };
  it("reads both, however they are put", () => {
    expect(asksDearest("what was the biggest single thing i bought last year")).toBe(true);
    expect(asksLeast("cheapest purchase last month")).toBe(true);
    expect(isQuestion("biggest single thing i bought last year")).toBe(true);
    expect(dearestWords(rows, w)).toMatch(/^\*\*The most expensive.*Camping/);
    expect(dearestWords(rows, w, true)).toMatch(/^\*\*The cheapest.*Drinks/);
  });
});

describe("cash withdrawn", () => {
  it("is what came out and the machine's fee kept inside, never read as the account Cash", () => {
    const out = [row({ date: "2026-12-04", type: "Transfer", category: "", item: "Transfer", toWallet: "Cash", amount: 100_000, fee: 1_800 } as Partial<Transaction>)];
    const lists = { transactions: out, reference, debts: [] } as never;
    const ask = readFeesAsk("how much cash did i withdraw last month", lists, TODAY);
    expect(ask).not.toBeNull();
    expect(feesAnswer(ask!, lists).words).toContain("₱1,000.00");
  });
});

describe("the day money is expected", () => {
  it("is a date, a day of the month, a number of days or a weekday", () => {
    expect(comingDayIn("if i get 10000 on january 15", TODAY)).toBe("2027-01-15");
    expect(comingDayIn("my pay comes on the 10th", TODAY)).toBe("2027-01-10");
    expect(comingDayIn("5000 in 5 days", TODAY)).toBe("2027-01-06");
    expect(comingDayIn("pay on 3 feb", TODAY)).toBe("2027-02-03");
    expect(comingDayIn("by the 1st", "2027-01-05")).toBe("2027-02-01");
    expect(comingDayIn("next monday", TODAY)).toBe("2027-01-04");
    expect(comingDayIn("5000 tomorrow", TODAY)).toBe("2027-01-02");
    expect(comingDayIn("5000 for february 30", TODAY)).toBeNull();
    expect(comingDayIn("where does it go", TODAY)).toBeNull();
  });
  it("is never counted as the amount", () => {
    expect(asksWhereIncomingGoes("my pay is 5000 on the 10th, where will it go", TODAY)).toEqual({ amount: 500_000, on: "2027-01-10" });
    expect(asksWhereIncomingGoes("my pay was 5000 on the 10th", TODAY)).toBeNull();
  });
});

const needs: MonthNeeds = {
  asOf: TODAY, lastsUntil: "2027-01-31", monthDaysLeft: 31, windowDays: 31, wallets: 100_000, free: -450_000, pot: 0, freePerDay: 0, short: 450_000, monthNeed: 550_000,
  parts: [
    { key: "bills", label: "Bills", amount: 90_000, names: [{ name: "Water", amount: 90_000, due: "2027-01-20" }] },
    { key: "subscriptions", label: "Subscriptions", amount: 10_000, names: [{ name: "Netflix", amount: 10_000, due: "2027-01-03" }] },
    { key: "debt", label: "Debt", amount: 150_000, names: [{ name: "Pay Later", amount: 150_000, due: "2027-01-06" }] },
    { key: "plans", label: "Plans", amount: 300_000, names: [{ name: "School fees", amount: 300_000, due: "2027-01-31" }] },
  ],
} as unknown as MonthNeeds;
const day = (d: string): string => d;

describe("what is paid first", () => {
  it("goes by the day each falls due, whatever kind it is", () => {
    expect(dues(needs).map((d) => d.name)).toEqual(["Netflix", "Pay Later", "Water", "School fees"]);
    const inc = whereIncomingGoes(needs, 200_000, "2027-01-15");
    expect(inc.pays.map((p) => [p.name, p.amount])).toEqual([["Pay Later", 60_000], ["Water", 90_000], ["School fees", 50_000]]);
  });
  it("says what falls due before the money comes and cannot be paid in time", () => {
    const inc = whereIncomingGoes(needs, 200_000, "2027-01-15");
    expect(inc.early).toEqual([{ part: "debt", name: "Pay Later", amount: 60_000, due: "2027-01-06" }]);
    expect(earlyWords(inc, formatMoney, day)).toContain("Due before it comes on 2027-01-15");
    expect(whereIncomingGoes(needs, 200_000, "2027-01-05").early).toEqual([]);
  });
  it("weighs the two named, by any word of theirs", () => {
    expect(readPayOrder("should i pay the later thing first or the school fees", needs)?.named).toEqual(["Pay Later", "School fees"]);
    expect(readPayOrder("should i pay the loan first or the school fees", needs)?.named).toEqual(["Pay Later", "School fees"]);
    const words = payOrderWords({ named: ["Pay Later", "School fees"] }, needs, TODAY, formatMoney);
    expect(words).toMatch(/^\*\*Pay Later first: ₱1,500\.00, due January 6\.\*\*/);
    expect(words).toContain("Netflix (₱100.00, due January 3) comes before either.");
  });
  it("holds one alone to everything due before it", () => {
    expect(readPayOrder("pay the water first", needs)?.named).toEqual(["Water"]);
    expect(payOrderWords({ named: ["Water"] }, needs, TODAY, formatMoney)).toMatch(/^\*\*It can go first, but it is not the nearest: Water/);
    expect(payOrderWords({ named: ["Netflix"] }, needs, TODAY, formatMoney)).toMatch(/^\*\*Yes: Netflix/);
  });
  it("leaves a payment told, a past one and a budget alone", () => {
    for (const t of ["paid water 900 first", "which bill did i pay first last month", "set the budget first before i pay", "if i get 5000 what should i pay first"]) expect(readPayOrder(t, needs)).toBeNull();
  });
  it("keeps one payment with its amount from being read as what is due", () => {
    expect(readDueAsk("i need to pay 300 for a book tomorrow", TODAY, [])).toBeNull();
    expect(readDueAsk("which bill is the most expensive", TODAY, [])).toEqual({ kind: "biggest", only: "bills" });
  });
});

describe("money needed by a day", () => {
  it("reads the amount and the day apart", () => {
    expect(readNeedBy("i need 2000 by january 10 how do i get it", TODAY)).toEqual({ amount: 200_000, by: "2027-01-10" });
    expect(readNeedBy("i need to buy a tent for 2000 by january 10", TODAY)).toBeNull();
    expect(readNeedBy("i need 2000, how", TODAY)).toBeNull();
  });
  it("takes out what falls due first, and names what could make it up", () => {
    const words = needByWords({ amount: 200_000, by: "2027-01-10" }, { needs, savings: 50_000, usualDay: 10_000, pay: null }, TODAY, formatMoney);
    // 1,000.00 less 100.00 and 1,500.00 is 600.00 under: 2,600.00 short.
    expect(words).toMatch(/^\*\*You are ₱2,600\.00 short of it by January 10\*\*/);
    expect(words).toContain("all of that leaves ₱2,100.00 still to find");
    const enough = needByWords({ amount: 50_000, by: "2027-01-04" }, { needs, savings: 0, usualDay: 0, pay: null }, TODAY, formatMoney);
    expect(enough).toMatch(/^\*\*You have it/);
  });
});

describe("the first days of a year", () => {
  it("reads the share of income from the last full months while nothing has come in", () => {
    const ask = readFigureAsk("what percent of my income goes to camping", { asOf: TODAY, reference, accounts: [] } as never)!;
    expect(figureAnswer(ask, ledger, TODAY).words).toMatch(/^\*\*Camping took 30% of your income from January 1, 2026 to December 31, 2026\*\*/);
  });
  it("names the month that kept the most, in the year before when this one is empty", () => {
    expect(said("which month did i save the most")).toMatch(/2026 kept the most: ₱3,900\.00\*\*/);
  });
  it("counts the days left with nothing coming in, and draws up no budget", () => {
    expect(asksRunway("how many days can i survive with no income")).toBe(true);
    expect(readLeanAsk("how many days can i survive with no income", TODAY, ["Side Work"])).toBeNull();
    const broke = runwayWords({ wallets: 100_000, reservedBills: 150_000, reservedDebt: 0, reservedPlans: 0, safe: 0, perDay: 0, daysLeft: 31 }, 25_000, TODAY);
    expect(broke).toMatch(/^\*\*Nothing is left for day to day once what is due is paid\.\*\*/);
    expect(broke).toContain("lasts about 4 days");
    expect(broke).not.toContain("about 0 days");
  });
  it("reads a day everyone names as its date, and a gift for it as no date", () => {
    expect(withFeastsDated("what did i buy on christmas", TODAY)).toBe("what did i buy on December 25, 2026");
    expect(withFeastsDated("how much did i spend on new year's eve", TODAY)).toBe("how much did i spend on December 31, 2026");
    for (const t of ["christmas gift for dan 500", "spent 500 on christmas gifts", "save 5000 by christmas", "what will i spend on christmas"]) expect(withFeastsDated(t, TODAY), t).toBe(t);
  });
});

describe("the same question in other words", () => {
  const as = (t: string) => meantAs(t, ["Drinks"], TODAY, ["Cash"]);
  it("is asked in the form that has an answer", () => {
    expect(as("how much did my old car cost me so far")).toBe("how much have i spent on old car since the beginning");
    expect(as("what was my worst week last year")).toBe("which week did i spend the most last year");
    expect(as("where can i save money")).toBe("where can i cut my spending");
    expect(as("show what i bought on December 25, 2026")).toBe("what did i buy on December 25, 2026");
    expect(as("how much did my loan cost me") ?? "").not.toMatch(/since the beginning/);
  });
  it("reads three things to cut, and one month in two", () => {
    expect(read("what are the 3 things i should cut")).toEqual({ kind: "cut" });
    const ask = read("compare how much i spent before and after the 15th in december");
    expect(ask).toMatchObject({ kind: "parts", before: { from: "2026-12-01", to: "2026-12-15" }, now: { from: "2026-12-16", to: "2026-12-31" } });
    expect(said("compare how much i spent before and after the 15th in december")).toContain("Spent a day, on average");
  });
  it("weighs paying the debt against saving by what each costs and earns", () => {
    const debt = { id: "d1", name: "Pay Later", kind: "payable", form: "credit-line", counterparty: "Acme" } as unknown as Debt;
    const ask = readDebtNow("is it better to pay my credit or save the money", [debt])!;
    expect(ask.kind).toBe("orSave");
    const line = { name: "Pay Later", owed: 150_000, due: "2027-01-06", amountDue: 150_000, charged90: 9_000 };
    const facts = { asOf: TODAY, lines: [line], wallets: 100_000, othersBefore: () => [], usualDay: 0, pay: null, earned90: 200 } as never;
    expect(debtNowAnswer(ask, facts)).toMatch(/^\*\*Pay it first\.\*\* Pay Later added ₱90\.00 .* earned ₱2\.00/);
    const free = { asOf: TODAY, lines: [{ ...line, charged90: 0 }], wallets: 200_000, othersBefore: () => [], usualDay: 0, pay: null, earned90: 200 } as never;
    expect(debtNowAnswer(ask, free)).toMatch(/^\*\*Paying by the due date is enough/);
  });
});

describe("so much a day against what is due", () => {
  it("says yes or no for the one named, on its own day", () => {
    const ask = readDailyAsk("if i spend 50 a day until january 15 will i still be able to pay netflix", needs, TODAY)!;
    expect(ask).toEqual({ day: 5_000, until: "2027-01-15", named: ["Netflix"] });
    // 1,000.00 less 100.00 and three days at 50.00.
    expect(dailyWords(ask, needs, TODAY, formatMoney)).toMatch(/^\*\*Yes: .*₱750\.00 left/);
    const loan = readDailyAsk("if i spend 50 a day will i still be able to pay the loan", needs, TODAY)!;
    expect(dailyWords(loan, needs, TODAY, formatMoney)).toMatch(/^\*\*No: .*₱900\.00 short/);
  });
  it("leaves another sum and a plain entry alone", () => {
    expect(readDailyAsk("spent 300 a day on food", needs, TODAY)).toBeNull();
    expect(readDailyAsk("if i pay 500 for water can i spend 200 a day", needs, TODAY)).toBeNull();
  });
});

describe("a balance told in any words", () => {
  const accounts = ["Wallet A", "Cash"];
  const heard = (t: string) => plainBalance(t, accounts, () => 20_000);
  it("is turned into words the reader knows", () => {
    for (const t of ["i only have 90 cash left", "correct my cash to 90", "check my cash its 90"]) expect(heard(t), t).not.toBe(t);
  });
  it("leaves a limit, a goal, a loan and an entry alone", () => {
    for (const t of ["my cash limit is 90", "my credit is 90", "paid 90 cash", "my savings goal is 900"]) expect(heard(t), t).toBe(t);
  });
  it("keeps a trailing why with its sentence", () => {
    expect(messageParts("my cash is only 1,812.40, why", { accounts })).toBeNull();
  });
});
