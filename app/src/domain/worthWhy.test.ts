/** Why net worth or an account changed: the parts add up to the change (23 December 2026 sweep). */
import { describe, expect, it } from "vitest";

import { carryOn, type CarryLists } from "./carryOn";
import { spreadCovered } from "./covers";
import type { Debt } from "./debt";
import { DEBTS, LISTS, ROWS, TODAY } from "./smallLedger.testkit";
import type { Transaction } from "./types";
import { readWorthWhy, worthChange, worthWhyAnswer, type WorthFacts, type WorthWhy } from "./worthWhy";

const facts = (transactions: readonly Transaction[] = ROWS, debts: readonly Debt[] = DEBTS): WorthFacts => ({ transactions, reportRows: spreadCovered(transactions), reference: LISTS, debts });
const read = (said: string): WorthWhy | null => readWorthWhy(said, LISTS, TODAY);
const words = (said: string, f = facts()): string => {
  const a = read(said);
  return a ? worthWhyAnswer(a, f).words : "";
};

describe("reading the question", () => {
  it("reads net worth, savings, all the wallets and one account, over the days said", () => {
    expect(read("why did my net worth go down in july")).toMatchObject({ of: "worth", from: "2026-07-01", to: "2026-07-31", when: "in July 2026", way: "down" });
    expect(read("why did my net worth change since last month")).toMatchObject({ of: "worth", from: "2026-08-01", to: TODAY, when: "in August 2026 so far", way: null });
    expect(read("why is my net worth lower than last month?")).toMatchObject({ from: "2026-08-01", way: "down" });
    expect(read("what happened to my savings")).toMatchObject({ of: "savings", from: "2026-08-01" });
    expect(read("why is my balance so low")).toMatchObject({ of: "money", way: "down" });
    expect(read("why did wallet b drop in july")).toMatchObject({ of: "account", account: "Wallet B", from: "2026-07-01" });
    expect(read("what made my net worth go up in june")).toMatchObject({ of: "worth", way: "up", when: "in June 2026" });
    expect(read("why did my net worth change since august 10")).toMatchObject({ from: "2026-08-10", to: TODAY, when: "since August 9, 2026" });
  });
  it("leaves other questions alone", () => {
    for (const said of ["why is wallet b negative", "why was food so high", "why did I spend more", "what is my net worth", "why is my savings rate low", "why should my savings grow", "what changed", "why did my net worth drop by 500", "what happened to my food budget", "why is my income low"]) expect(read(said), said).toBeNull();
  });
});

describe("asked after a balance", () => {
  const lists: CarryLists = { asOf: TODAY, reference: LISTS, transactions: ROWS, debts: DEBTS, plans: [], card: false };
  const next = (first: string, said: string): string => {
    const c = carryOn(said, [first], lists);
    return c && "text" in c ? c.text : "";
  };
  it("is why that one changed, over the days asked about", () => {
    expect(next("what is my net worth", "why did it change")).toBe("why did my net worth change");
    expect(next("what was my net worth in june", "why?")).toBe("why did my net worth change in June 2026");
    expect(next("how much was in wallet b on july 10", "why did it go down since then")).toBe("why did my Wallet B change since July 11, 2026");
    expect(next("how much is my savings", "what happened to it")).toBe("why did my savings change");
    for (const [first, said] of [["what is my net worth", "why did it change"], ["what was my net worth in june", "why?"], ["how much was in wallet b on july 10", "why did it go down since then"]] as const) expect(read(next(first, said)), said).not.toBeNull();
  });
});

describe("the parts add up to the change", () => {
  it("for net worth, whole month and running month", () => {
    // July: salary 9,000.00 in; Water 150, Food 150 and 411, Home Internet 999, Transport 300 out.
    expect(words("why did my net worth change in july")).toMatch(/^\*\*Your net worth went up by ₱6,990\.00 in July 2026\*\*, from .*: more came in than was spent\.\n- Came in: ₱9,000\.00\n- Spent: −₱2,010\.00\nThe most was spent on Home Internet \(₱999\.00\), Food \(₱561\.00\) and Transport \(₱300\.00\)\.$/);
    const change = worthChange(read("why did my net worth change since last month")!, facts());
    expect(change.after - change.before).toBe(change.parts.reduce((s, p) => s + p.amount, 0));
  });
  it("says so when it went the other way", () => {
    expect(words("why did my net worth go down in july")).toContain("**Your net worth did not go down: it went up by ₱6,990.00 in July 2026**");
  });
  it("for one account, with money moved out of it", () => {
    const text = words("why did wallet b go down in july");
    expect(text).toContain("- Moved out to your other accounts: −₱400.00");
    const change = worthChange(read("why did wallet b go down in july")!, facts());
    expect(change.after - change.before).toBe(change.parts.reduce((s, p) => s + p.amount, 0));
  });
  it("names what a month's report leaves out instead of leaving a difference", () => {
    const extra = (o: Partial<Transaction>): Transaction => ({ ...ROWS[0]!, id: Math.random().toString(36), recordNumber: 900, notes: "", status: "Paid", fee: 0, item: "", description: "", fromWallet: "", toWallet: "", ...o, total: (o.amount ?? 0) + (o.fee ?? 0) }) as Transaction;
    const rows = [
      ...ROWS,
      extra({ date: "2026-08-05", type: "Spending", category: "", amount: 7_700, fromWallet: "Cash" }),
      extra({ date: "2026-08-06", type: "Revenue", category: "Opening", amount: 20_000, toWallet: "Wallet A" }),
      // Paid in August for ten days, five of them in September.
      extra({ date: "2026-08-27", type: "Spending", category: "Spending", item: "Food", amount: 10_000, fromWallet: "Cash", covers: { from: "2026-08-27", to: "2026-09-05" } } as Partial<Transaction>),
    ];
    const change = worthChange(read("why did my net worth change this month")!, facts(rows));
    expect(change.after - change.before).toBe(change.parts.reduce((s, p) => s + p.amount, 0));
    expect(change.parts.map((p) => p.what)).toEqual(expect.arrayContaining(["Opening balances entered", "Entries with no category, which no spending total counts"]));
    expect(change.parts.some((p) => /what is owed/.test(p.what))).toBe(false);
  });
  it("says when nothing touched it", () => {
    expect(words("what happened to my savings in june")).toMatch(/^\*\*Your savings did not change in June 2026\*\*/);
  });
});
