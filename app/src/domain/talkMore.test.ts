/**
 * More ways of saying it, one short message after another.
 *
 * 23 December 2026, the owner's note "ai is forgetting about the topic": two
 * accounts asked together were answered with one, "how much will be left if I
 * pay 500" had no answer, "delete the first" with nothing listed offered the
 * opening balance to the bin, and "pay rent on friday" was booked as paid last
 * Friday. The pieces that read those, each on its own.
 */
import { describe, expect, it } from "vitest";

import { isAffordQuestion } from "./affordAsk";
import { balanceThenWords, readBalanceThen } from "./balanceThen";
import { accountsIn } from "./betweenAccounts";
import { carryOn } from "./carryOn";
import { figureAnswer, readFigureAsk } from "./figureAsk";
import { readFollowUp, type JustShown } from "./followUps";
import { allPaidScope } from "./intent";
import { formatMoney } from "./money";
import { readPlannerAsk } from "./plannerAsk";
import { readPlanIntent } from "./planIntent";
import { quickAnswer, readQuickAsk } from "./quickAsk";
import { asksAfterBills } from "./safeAsk";
import { readSavedAsk, savedAnswer } from "./savedAsk";
import { asksSetAside } from "./setAside";
import { DEBTS, LISTS, ROWS, TODAY } from "./smallLedger.testkit";
import type { Transaction } from "./types";

const kinds = [...LISTS.spendingTypes.map((k) => k.name), ...LISTS.bills, ...LISTS.subscriptions];
const accounts = [...LISTS.wallets, ...LISTS.savings];
const quick = (said: string) => readQuickAsk(said, kinds, accounts);
/** What the wallets hold, as the app hands them over. */
const held = (said: string): string => {
  const facts = { wallets: [{ name: "Cash", holds: 50_000 }, { name: "Wallet A", holds: -2_000 }, { name: "Wallet B", holds: 120_000 }], savings: [{ name: "Savings Bank", holds: 300_000 }], asOf: TODAY, brief: {}, worth: 0, name: "August" };
  return quickAnswer(quick(said)!, facts as unknown as Parameters<typeof quickAnswer>[1], formatMoney);
};

describe("two accounts asked together", () => {
  it("finds every account named, the longest name first", () => {
    expect(accountsIn("cash and wallet b", accounts)).toEqual(["Cash", "Wallet B"]);
    expect(accountsIn("Bank A Savings, then Bank A", ["Bank A", "Bank A Savings"])).toEqual(["Bank A Savings", "Bank A"]);
    expect(accountsIn("cashier fee", accounts)).toEqual([]);
  });
  it("adds them up, with a line for each", () => {
    expect(quick("how much do I have in cash and wallet b")).toEqual({ kind: "balance", wallet: "Cash", also: ["Wallet B"] });
    const words = held("how much do I have in cash and wallet b");
    expect(words).toContain("**Cash and Wallet B hold ₱1,700.00 together**");
    expect(words).toMatch(/Cash: ₱500\.00[\s\S]*Wallet B: ₱1,200\.00/);
  });
  it("says which has more when that is asked", () => {
    expect(held("which has more, cash or wallet b?")).toContain("**Wallet B holds ₱700.00 more**");
  });
  it("adds up a day gone by the same way", () => {
    const ask = readBalanceThen("how much did I have in cash and wallet b at the end of july 2026", LISTS, TODAY, DEBTS);
    expect(ask?.also).toEqual(["Wallet B"]);
    // Wallet B: 18,000.00 in, 999.00 twice and 400.00 out. Cash: 400.00 in, 1,311.00 out.
    expect(balanceThenWords(ask!, ROWS, LISTS, DEBTS, TODAY)).toContain("₱14,691.00 together");
  });
  it("is still one account when one is named, and never the spending of two", () => {
    expect(quick("how much is in cash")).toEqual({ kind: "balance", wallet: "Cash" });
    expect(quick("how much did I spend from cash and wallet b")).toBeNull();
  });
});

describe("accounts asked one after another", () => {
  const lists = { asOf: TODAY, reference: LISTS, transactions: ROWS, debts: DEBTS, plans: [], card: false };
  const after = (...said: string[]): string => JSON.stringify(carryOn(said.at(-1)!, said.slice(0, -1), lists));
  it("keeps both in mind for the next question", () => {
    expect(after("how much is in cash", "and wallet b?")).toMatch(/wallet b/i);
    expect(after("how much is in cash", "and wallet b?", "which has more?")).toMatch(/which has more.*Cash.*Wallet B/i);
    expect(after("how much is in cash", "and wallet b?", "both together?")).toMatch(/Cash and Wallet B/i);
  });
});

describe("what would be left", () => {
  it("is a question about the wallets, never an entry", () => {
    for (const said of ["how much will be left if I pay 500 for water", "how much will be left in wallet b if I pay 500", "how much will I have after I pay 500 for water"]) expect(isAffordQuestion(said), said).toBe(true);
  });
  it("is what is safe to spend, once the bills are out", () => {
    for (const said of ["how much is left after paying my bills", "how much will I have after all my bills", "what is left after bills and debts"]) expect(asksAfterBills(said), said).toBe(true);
    expect(asksAfterBills("how much are my bills")).toBe(false);
    expect(quick("how much is left after paying my bills")).toBeNull();
  });
});

describe("saving, in the month that was asked about", () => {
  const row = (n: number, date: string, amount: number): Transaction => ({ ...ROWS[10]!, id: `v${n}`, recordNumber: n, date, toWallet: "Savings Bank", amount, total: amount });
  it("reads any period, and answers for it", () => {
    const ask = readSavedAsk("how much did I save in july 2026", TODAY);
    expect(ask).not.toBeNull();
    expect(savedAnswer(ask!, [...ROWS, row(20, "2026-07-15", 120_000), row(21, "2026-08-15", 900_000)], LISTS.wallets, LISTS.savings)).toContain("₱1,200.00");
  });
  it("is never a what if: 2000 a month is not the year 2000", () => {
    for (const said of ["what if I save 2000 a month", "how much would I save if I skip lunch"]) expect(readSavedAsk(said, TODAY), said).toBeNull();
  });
  it("is never what could be set aside", () => {
    expect(asksSetAside("how much did I save this month")).toBe(false);
    expect(asksSetAside("how much can I save this month")).toBe(true);
  });
  it("leaves another month to the reader that knows it", () => {
    expect(quick("how much did I save in july 2026")).toBeNull();
  });
});

const JUST: JustShown = { rows: [], whole: [], fresh: true, card: null, chart: null, drawn: false, listAsked: "", asked: "", names: [], ledger: ROWS, reference: LISTS, asOf: TODAY };
const LISTED: JustShown = { ...JUST, rows: [ROWS[6]!, ROWS[9]!, ROWS[8]!], whole: [ROWS[6]!, ROWS[9]!, ROWS[8]!], listAsked: "show my entries in july 2026", asked: "show my entries in july 2026" };
describe("the first of a list", () => {
  it("asks which when nothing is listed, never picking one itself", () => {
    for (const said of ["delete the first", "delete the first one", "edit the first one"]) {
      const f = readFollowUp(said, JUST);
      expect(f && "say" in f ? f.say : "", said).toMatch(/^Which one\?/);
    }
  });
  it("is the one on screen when there is a list", () => {
    expect(JSON.stringify(readFollowUp("delete the first", LISTED))).toMatch(/#0*7\b/);
  });
});

describe("the smallest of a list, after the largest", () => {
  it("carries the question on", () => {
    expect(JSON.stringify(readFollowUp("and the smallest", { ...LISTED, asked: "which is the biggest" }))).toMatch(/#0*7\b/);
  });
});

describe("what a bill costs", () => {
  const cost = (said: string): string => figureAnswer(readFigureAsk(said, { reference: LISTS, asOf: TODAY })!, ROWS, TODAY).words;
  it("is that bill, this month as any other day", () => {
    expect(cost("what is my water bill this month")).toMatch(/^\*\*Water last cost ₱160\.00\*\*/);
  });
  it("is each of them when two are named, with their sum", () => {
    const words = cost("how much is home internet and water in total");
    expect(words).toMatch(/^\*\*Home Internet and Water last cost ₱1,159\.00 together\.\*\*/);
    expect(words).toMatch(/- Home Internet: ₱999\.00[\s\S]*- Water: ₱160\.00/);
  });
  it("is not what was paid in a month, or anything beside a bill", () => {
    expect(readFigureAsk("how much was water in july 2026", { reference: LISTS, asOf: TODAY })?.kind).not.toBe("cost");
    expect(readFigureAsk("how much is water and food", { reference: LISTS, asOf: TODAY })?.kind).not.toBe("cost");
  });
});

describe("every bill paid", () => {
  it("takes the rest of them as every one still open", () => {
    for (const said of ["paid the rest of my bills", "I paid my remaining bills", "paid all the other bills"]) expect(allPaidScope(said), said).not.toBeNull();
  });
});

// August 29, 2026 is a Saturday, so the coming Friday is September 4.
describe("an order with a day to come", () => {
  const ctx = { transactions: ROWS, reference: LISTS, asOf: TODAY, plans: [], budgets: {}, debts: [] } as unknown as Parameters<typeof readPlanIntent>[1];
  const intent = (said: string) => readPlanIntent(said, ctx);
  it("is the coming day, and a bill is answered as a bill", () => {
    expect(intent("pay water on friday")).toMatchObject({ kind: "bill", name: "Water", due: "2026-09-04" });
    expect(intent("pay water and the internet on friday")).toMatchObject({ kind: "bill", name: "Water", also: ["Home Internet"] });
    expect(intent("pay all my bills on friday")).toMatchObject({ kind: "bill", name: "Home Internet" });
    expect(JSON.stringify(intent("buy shoes 1500 on friday"))).toContain("2026-09-04");
  });
  it("is never what was already paid", () => {
    expect(intent("paid water on friday")).toBeNull();
    expect(intent("bought shoes 1500 on friday")).toBeNull();
  });
});

describe("a plan typed as an order", () => {
  const read = (said: string) => {
    const ask = readPlannerAsk(said, { plans: [], reference: LISTS, asOf: TODAY, transactions: ROWS } as unknown as Parameters<typeof readPlannerAsk>[1]);
    return ask?.kind === "add" ? { title: ask.input.title, amount: ask.input.amount, due: ask.input.due } : ask;
  };
  it("keeps the day out of its name", () => {
    expect(read("plan shoes 1500 on friday")).toEqual({ title: "Shoes", amount: 150_000, due: "2026-09-04" });
    expect(read("plan dinner 800 tonight")).toMatchObject({ title: "Dinner" });
  });
  it("keeps its price before the word this: 800 this friday is not 800th", () => {
    expect(read("plan dinner 800 this friday")).toEqual({ title: "Dinner", amount: 80_000, due: "2026-09-04" });
    expect(read("plan shoes 1500 this month")).toMatchObject({ title: "Shoes", amount: 150_000 });
  });
});

describe("the least of all, then a word about it", () => {
  const lists = { asOf: TODAY, reference: LISTS, transactions: ROWS, debts: DEBTS, plans: [], card: false };
  const after = (...said: string[]): string => JSON.stringify(carryOn(said.at(-1)!, said.slice(0, -1), lists));
  const first = "which kind did I spend the least on in july 2026";
  it("is about the kind it named", () => {
    expect(after(first, "why")).toContain("why was my Water so low in July 2026");
    expect(after(first, "show its entries")).toContain("show my Water entries in July 2026");
    expect(after(first, "and the most?")).toContain("what did I spend the most on in July 2026");
  });
  it("keeps income as income", () => {
    expect(after("why was my income low in june 2026", "and in july?")).toContain("why was my income so low in July 2026");
    expect(after("how much did I earn in july 2026", "why")).toContain("why was my income like that in July 2026");
  });
});
