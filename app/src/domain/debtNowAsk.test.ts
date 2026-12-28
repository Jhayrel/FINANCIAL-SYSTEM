/** Paying a debt, asked as a decision (28 December 2026). Invented debts and figures. */
import { describe, expect, it } from "vitest";

import type { Debt } from "./debt";
import { debtNowAnswer, readDebtNow, type DebtNowFacts, type OwedLine } from "./debtNowAsk";

const DAY = "2026-12-28";
const later = { id: "later", name: "Pay Later", counterparty: "Pay Later", kind: "payable", form: "revolving", archived: false } as unknown as Debt;
const read = (said: string) => readDebtNow(said, [later])?.kind ?? null;

describe("asking about paying a debt", () => {
  it.each([
    ["if i pay pay later now how much is left", "after"],
    ["how much is left after paying my debt", "after"],
    ["should i pay my debt now or later", "when"],
    ["is it better to pay my loan early", "when"],
    ["will i have enough for my debt on january 6", "enough"],
    ["can i still pay pay later", "enough"],
    ["can i pay pay later now", "after"],
    ["how much is my minimum payment", "least"],
    ["when will i be debt free", "free"],
    ["how long until my loan is paid off", "free"],
  ])("%s", (said, kind) => expect(read(said)).toBe(kind));
  it.each(["what do i owe", "i paid pay later 500", "can i afford a camping trip", "paid my debt", "how much did i borrow this month"])("not this: %s", (said) => expect(read(said)).toBeNull());
});

const line = (over: Partial<OwedLine> = {}): OwedLine => ({ name: "Pay Later", owed: 300_000, due: "2027-01-06", amountDue: 300_000, charged90: 0, borrowed90: 0, paid90: 0, lastPaid: null, ...over });
const facts = (over: Partial<DebtNowFacts> = {}): DebtNowFacts => ({ asOf: DAY, lines: [line()], wallets: 200_000, othersBefore: () => [], usualDay: 0, pay: null, ...over });
const pay = { item: "Acme", amount: 500_000, dates: ["2026-10-02", "2026-11-02", "2026-12-02"], next: "2027-01-02", late: false } as const;
const say = (kind: "after" | "when" | "enough" | "least" | "free", over: Partial<DebtNowFacts> = {}): string => debtNowAnswer({ kind, debt: null }, facts(over));

describe("paying a debt, said", () => {
  it("enough on its day: what is held, less what is due before it, and the pay only as an if", () => {
    const water = [{ name: "Water", amount: 50_000, on: "2027-01-03" }];
    expect(say("enough", { othersBefore: () => water })).toMatch(/^\*\*Not on what you hold now: ₱1,500\.00 short\.\*\* Nothing regular is expected before it\./);
    const comes = say("enough", { othersBefore: () => water, pay });
    expect(comes).toMatch(/^\*\*Only if Acme pays before then\.\*\* On what you hold now you are ₱1,500\.00 short\./);
    expect(comes).toContain("| Left if it comes | ₱3,500.00 |");
    expect(say("enough", { wallets: 400_000 })).toMatch(/^\*\*Yes, on what you hold now\*\*, as long as ₱3,000\.00 of it is kept for it\./);
  });
  it("now or later follows the money, not the wish", () => {
    expect(say("when", { pay })).toMatch(/^\*\*Later, by January 6, 2027: it cannot be paid in full now\.\*\*[\s\S]*₱5,000\.00 from Acme usually comes about January 2, 2027, before it is due: pay it that day\./);
    expect(say("when", { wallets: 900_000, usualDay: 10_000 })).toMatch(/^\*\*Now is fine\.\*\*[\s\S]*Paying today leaves ₱6,000\.00/);
    expect(say("when", { wallets: 310_000, usualDay: 40_000 })).toMatch(/^\*\*Later, by January 6, 2027\.\*\*[\s\S]*only ₱100\.00 would be left/);
    expect(say("when", { lines: [line({ due: "2026-12-20" })], wallets: 900_000 })).toMatch(/^\*\*Now\.\*\* Pay Later was due December 20, 2026/);
  });
  it("what is left after paying it now", () => {
    expect(say("after", { wallets: 400_000 })).toContain("**₱1,000.00 is left** if you pay Pay Later in full now");
    expect(say("after", { pay })).toMatch(/^\*\*It cannot all be paid now\.\*\* Pay Later is ₱3,000\.00 and your wallets hold ₱2,000\.00, ₱1,000\.00 short\./);
  });
  it("never makes up a smallest payment", () => {
    const said = say("least", { lines: [line({ lastPaid: { date: "2026-12-06", amount: 150_000 } })] });
    expect(said).toMatch(/^\*\*The app does not know the smallest payment on Pay Later\.\*\*/);
    expect(said).toContain("You last paid ₱1,500.00, on December 6, 2026.");
  });
  it("debt free: the date if it is paid in full, against what the last three months really did", () => {
    const said = say("free", { lines: [line({ borrowed90: 900_000, charged90: 30_000, paid90: 630_000 })] });
    expect(said).toMatch(/^\*\*January 6, 2027, if you pay what is due in full and borrow nothing more\.\*\*/);
    expect(said).toContain("So the balance grew by ₱3,000.00, and at that rate it never clears.");
    expect(say("free", { lines: [line({ paid90: 300_000 })] })).toContain("it takes about 3 months more");
  });
  it("nothing owed is said, whatever was asked", () => expect(say("when", { lines: [line({ owed: 0 })] })).toMatch(/^\*\*You owe nothing\.\*\*/));
});
