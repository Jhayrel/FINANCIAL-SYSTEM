/** Money in, money kept, and what is bought most (28 December 2026). Invented entries. */
import { describe, expect, it } from "vitest";

import { moneyNowAnswer, readMoneyNow, type MoneyNowFacts } from "./moneyNowAsk";
import type { Transaction } from "./types";

const DAY = "2026-12-28";
const lists = { sources: ["Acme", "Allowance"], kinds: ["Food", "Pets", "Camping"] };
const read = (said: string) => readMoneyNow(said, DAY, lists);

describe("asking about money in and kept", () => {
  it.each([
    ["when is my next income", "nextIncome"],
    ["when do i get paid", "nextIncome"],
    ["kailan sahod ko", "nextIncome"],
    ["who pays me the most", "payers"],
    ["what is my biggest source of income", "payers"],
    ["did acme pay me this month", "didPay"],
    ["how much did i spend since i got paid", "sincePaid"],
    ["how much can i spend per day until payday", "perDay"],
    ["how much more did i earn than spend", "kept"],
    ["did i earn more than i spent this month", "kept"],
    ["how much did i keep this year", "kept"],
    ["what did i buy the most this year", "oftenest"],
    ["what was my worst month", "bestMonth"],
    ["are my savings growing", "savings"],
    ["when did i last get paid", "lastPaid"],
    ["how much is my allowance usually", "usualFrom"],
    ["what's my average allowance", "usualFrom"],
  ])("%s", (said, kind) => expect(read(said)?.kind).toBe(kind));
  it("stopping one kind, or eating out, which is Food here", () => {
    expect(read("how much would i save if i stopped camping")).toEqual({ kind: "stopKind", item: "Camping", eating: false });
    expect(read("how much would i save if i stopped eating out")).toEqual({ kind: "stopKind", item: "Food", eating: true });
  });
  it.each(["did i pay acme this month", "how much did i spend on food this month", "how much will i earn more than spend next month", "acme paid me 500", "how much would i save if i cancel netflix", "what did i buy yesterday", "how much did i keep this month"])("not this: %s", (said) => expect(read(said)).toBeNull());
});

let n = 0;
const row = (over: Partial<Transaction>): Transaction => {
  n += 1;
  const amount = over.amount ?? 0;
  return { id: `t${n}`, recordNumber: n, date: "2026-12-10", type: "Spending", category: "Spending", item: "Food", description: "", notes: "", amount, fee: 0, total: amount, fromWallet: "Wallet A", toWallet: "", ...over } as Transaction;
};
const income = (date: string, item: string, amount: number): Transaction => row({ type: "Revenue", category: "Revenue", item, date, amount, fromWallet: "", toWallet: "Wallet A" });
const rows = [
  income("2026-10-02", "Acme", 500_000),
  income("2026-11-02", "Acme", 500_000),
  income("2026-12-02", "Acme", 500_000),
  income("2026-12-15", "Allowance", 100_000),
  row({ date: "2026-10-10", amount: 90_000 }),
  row({ date: "2026-11-10", amount: 120_000 }),
  row({ date: "2026-12-01", amount: 30_000 }),
  row({ date: "2026-12-10", amount: 60_000 }),
  row({ date: "2026-12-11", amount: 60_000 }),
  row({ date: "2026-12-12", item: "Camping", amount: 250_000 }),
];
const pay = { item: "Acme", amount: 500_000, dates: ["2026-10-02", "2026-11-02", "2026-12-02"], next: "2027-01-02", late: false } as const;
const facts = (over: Partial<MoneyNowFacts> = {}): MoneyNowFacts => ({ asOf: DAY, rows, pay, wallets: 200_000, held: 50_000, dueBefore: () => [], usualDay: 40_000, savings: [], ...over });
const say = (said: string, over: Partial<MoneyNowFacts> = {}): string => {
  const ask = read(said);
  if (!ask) throw new Error(said);
  return moneyNowAnswer(ask, facts(over));
};

describe("money in and kept, said", () => {
  it("the next pay as when it usually comes, never a promise; none is said when none is regular", () => {
    const said = say("when is my next income");
    expect(said).toMatch(/^\*\*About Saturday, January 2, in 5 days: ₱5,000\.00 from Acme\.\*\*/);
    expect(said).toContain("Allowance ₱1,000.00, once");
    const usual = { item: "Side Work", amount: 900_000, dates: ["2026-06-02", "2026-07-02", "2026-08-02"], next: "2026-09-02", late: false } as const;
    const off = { pay: usual, gone: { what: "salary", month: { year: 2026, month: 9 } } };
    expect(say("when is my next income", { pay: null, off })).toMatch(/^\*\*None that is sure\.\*\* Side Work usually comes about .*but you said the salary is not coming in September\./);
    expect(say("when is my next income", { pay: null })).toMatch(/^\*\*No pay comes on a regular day\*\*/);
  });
  it("who pays most, and whether someone paid yet", () => {
    expect(say("who pays me the most")).toMatch(/^\*\*Acme, ₱15,000\.00 this year\*\*: 94% of the ₱16,000\.00/);
    expect(say("did acme pay me this month")).toMatch(/^\*\*Yes: ₱5,000\.00 from Acme/);
    expect(say("did acme pay me this month", { rows: rows.slice(0, 2) })).toMatch(/^\*\*Not yet: nothing from Acme[\s\S]*It last came on Monday, November 2, ₱5,000\.00\./);
  });
  it("since the last pay: from its day, not the whole month", () => {
    const said = say("how much did i spend since i got paid");
    expect(said).toMatch(/^\*\*₱3,700\.00 since Wednesday, December 2\*\*, when ₱5,000\.00 came from Acme\./);
    expect(said).toContain("₱1,300.00 of that pay is not spent yet, and ₱1,000.00 more came in after it.");
  });
  it("one kind since the last pay is that kind alone", () => {
    const said = say("how much did i spend on camping since payday");
    expect(said).toMatch(/^\*\*₱2,500\.00 on Camping since Wednesday, December 2\*\*/);
    expect(say("how much did i spend on pets since payday")).toMatch(/^\*\*Nothing on Pets since/);
  });
  it("the last pay is the regular one, with what came in after it", () => {
    const said = say("when did i last get paid");
    expect(said).toMatch(/^\*\*Wednesday, December 2, 26 days ago: ₱5,000\.00 from Acme\*\*/);
    expect(said).toContain("₱1,000.00 from Allowance on December 15, 2026");
  });
  it("what one source usually gives", () => expect(moneyNowAnswer({ kind: "usualFrom", who: "Acme" }, facts())).toMatch(/^\*\*About ₱5,000\.00 each time, ₱1,666\.67 a month on average\*\*: twice/));
  it("a day until the next pay: what is held, less what is set aside and due before it", () => {
    const said = say("how much can i spend per day until payday", { dueBefore: (day) => (day >= "2027-01-05" ? [{ name: "Water", amount: 50_000, on: "2027-01-05" }] : []) });
    expect(said).toMatch(/^\*\*₱300\.00 a day until Saturday, January 2\*\*/);
    expect(said).toContain("Water ₱500.00 on January 5, 2027");
  });
  it("earned against spent, either way round", () => {
    expect(say("how much more did i earn than spend")).toMatch(/^\*\*You earned ₱2,000\.00 more than you spent/);
    expect(say("how much more did i earn than spend", { rows: rows.slice(4) })).toMatch(/^\*\*You spent ₱4,000\.00 more than you earned/);
  });
  it("bought most: by times and by money, when they differ", () => expect(say("what did i buy the most this year")).toMatch(/^\*\*Most often: Food, 5 times \(₱3,600\.00\)\. Most money: Camping, ₱2,500\.00|^\*\*Food, by both counts/));
  it("the worst month leaves out the one still running", () => expect(say("what was my worst month")).toMatch(/^\*\*November 2026\*\*: ₱3,800\.00 was kept/));
  it("savings growing: from the first month end to now", () => {
    const savings = [{ name: "Oct 2026", amount: 100_000 }, { name: "Nov 2026", amount: 300_000 }, { name: "today", amount: 150_000 }];
    const said = say("are my savings growing", { savings });
    expect(said).toMatch(/^\*\*Yes, by ₱500\.00\*\* since the end of Oct 2026/);
    expect(said).toContain("Highest at the end of Nov 2026, ₱3,000.00; lowest at the end of Oct 2026, ₱1,000.00.");
  });
  it("stopping eating out is a ceiling, since Food holds every meal", () => {
    const said = say("how much would i save if i stopped eating out", { asOf: DAY });
    expect(said).toContain("**About ₱700.00 a month** at the very most");
    expect(said).toContain("Food holds every meal and grocery in one kind");
  });
});
