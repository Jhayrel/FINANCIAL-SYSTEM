import { describe, expect, it } from "vitest";

import { walletBalance } from "./balances";
import { owedChange, type Debt } from "./debt";
import { isClearing, readSettleAsk, settleLine } from "./settleLine";
import { incomeOf, costOf } from "./totals";
import type { Transaction } from "./types";

let n = 0;
const row = (o: Partial<Transaction>): Transaction => {
  n += 1;
  return { id: `s${n}`, recordNumber: n, date: "2026-10-05", type: "Debt", fromWallet: "", toWallet: "", category: "", item: "", description: "", amount: 0, fee: 0, total: 0, notes: "", status: "", ...o } as Transaction;
};
const line = (o: Partial<Debt>): Debt =>
  ({ id: "father", name: "Father", kind: "receivable", counterparty: "Father", openedDate: "2026-10-01", wallet: "Maya", interestType: "none", interestRate: 0, form: "pass-through", notes: "", archived: false, ...o }) as Debt;
const ref = { revenueCategories: ["Random", "Allowance"] };
const owed = (rows: Transaction[], id: string) => rows.filter((t) => t.debtId === id).reduce((s, t) => s + owedChange(t), 0);
const apply = (rows: Transaction[], s: NonNullable<ReturnType<typeof settleLine>>): Transaction[] => [
  ...rows.map((t) => (s.update && t.id === s.update.id ? s.update : t)),
  { ...s.add, id: "new", recordNumber: 999 } as Transaction,
];

describe("clearing what is left on a line (owner, 13 October 2026)", () => {
  // Past zero: the extra is already in a wallet, so the clear moves no money and adds no income or spending.
  it("clears the extra peso a relative gave back with no wallet, income or spending moving", () => {
    const dad = line({});
    const rows = [
      row({ debtId: "father", debtEffect: "lend", fromWallet: "Maya", amount: 59900, total: 59900, description: "Phone bill for Dad" }),
      row({ debtId: "father", debtEffect: "collect", toWallet: "Cash", amount: 60000, total: 60000, date: "2026-10-06" }),
    ];
    expect(owed(rows, "father")).toBe(-100);
    const s = settleLine(dad, rows, ref, "2026-10-13")!;
    expect(s.action).toBe("Clear the ₱1.00 extra");
    expect(s.update).toBeUndefined();
    const after = apply(rows, s);
    expect(owed(after, "father")).toBe(0);
    expect(isClearing(after[after.length - 1]!)).toBe(true);
    for (const w of ["Cash", "Maya"]) expect(walletBalance(after, w)).toBe(walletBalance(rows, w));
    expect(after.reduce((sum, t) => sum + incomeOf(t), 0)).toBe(0);
    expect(after.reduce((sum, t) => sum + costOf(t), 0)).toBe(0);
  });

  it("writes off what someone still owes, retains what is held, and forgives a loan", () => {
    const owes = [row({ debtId: "father", debtEffect: "lend", fromWallet: "Maya", amount: 50000, total: 50000 }), row({ debtId: "father", debtEffect: "collect", toWallet: "Maya", amount: 49000, total: 49000 })];
    const w = settleLine(line({}), owes, ref, "2026-10-13")!;
    expect(owed(apply(owes, w), "father")).toBe(0);
    expect(apply(owes, w).reduce((s, t) => s + costOf(t), 0)).toBe(1000);

    const tita = line({ id: "tita", name: "Tita's money", counterparty: "Tita", kind: "payable" });
    const held = [row({ debtId: "tita", debtEffect: "draw", toWallet: "Cash", amount: 2500000, total: 2500000 }), row({ debtId: "tita", debtEffect: "repay", fromWallet: "Cash", amount: 2490000, total: 2490000 })];
    const r = settleLine(tita, held, ref, "2026-10-13")!;
    expect(r.action).toBe("Keep the ₱100.00 as yours");
    expect(owed(apply(held, r), "tita")).toBe(0);
    expect(apply(held, r).reduce((s, t) => s + incomeOf(t), 0)).toBe(10000);

    const gaveMore = [row({ debtId: "tita", debtEffect: "draw", toWallet: "Cash", amount: 100000, total: 100000 }), row({ debtId: "tita", debtEffect: "repay", fromWallet: "Cash", amount: 100500, total: 100500 })];
    const g = settleLine(tita, gaveMore, ref, "2026-10-13")!;
    expect(owed(apply(gaveMore, g), "tita")).toBe(0);
    expect(walletBalance(apply(gaveMore, g), "Cash")).toBe(walletBalance(gaveMore, "Cash"));
    expect(apply(gaveMore, g).reduce((sum, t) => sum + costOf(t), 0)).toBe(0);

    const bank = line({ id: "bank", name: "Bank loan", counterparty: "Bank", kind: "payable", form: "term-loan" });
    const loan = [row({ debtId: "bank", debtEffect: "draw", toWallet: "Cash", amount: 30000, total: 30000 })];
    expect(settleLine(bank, loan, ref, "2026-10-13")?.action).toBe("Mark the ₱300.00 forgiven");
    expect(settleLine(bank, [], ref, "2026-10-13")).toBeNull();
  });
});

describe("clearing a line from the chat", () => {
  const people = [
    { id: "d-dad", name: "Dad", counterparty: "Dad", kind: "receivable", form: "pass-through" },
    { id: "d-boss", name: "Boss", counterparty: "Boss", kind: "payable", form: "pass-through" },
  ] as unknown as Debt[];
  it("reads a name with a word that clears it", () => {
    expect(readSettleAsk("clear Dad", people)?.id).toBe("d-dad");
    expect(readSettleAsk("keep the 1 peso from dad, it's mine", people)?.id).toBe("d-dad");
    expect(readSettleAsk("Boss let me keep the rest, write it off", people)?.id).toBe("d-boss");
  });
  it("leaves questions and bare names alone", () => {
    expect(readSettleAsk("how much does Dad owe me?", people)).toBeNull();
    expect(readSettleAsk("Dad", people)).toBeNull();
    expect(readSettleAsk("clear my cash", people)).toBeNull();
  });
});

describe("part of what is held, or a promise broken (23 December 2026)", () => {
  const mom = line({ id: "mom", name: "Mom", counterparty: "Mom", kind: "payable", form: "pass-through" });
  const dan = line({ id: "dan", name: "Dan", counterparty: "Dan", kind: "receivable", form: "pass-through" });
  const left = (d: Debt): number => (d.id === "mom" ? 200_000 : 60_000);
  it("never offers the whole when a part was said", () => {
    expect(readSettleAsk("Mom said keep the 200", [mom, dan], left)).toBeNull();
    expect(readSettleAsk("Mom said keep the 2000", [mom, dan], left)?.id).toBe("mom");
  });
  it("lets go of what someone will not pay, and not of what is only late", () => {
    expect(readSettleAsk("dan will not pay the rest", [mom, dan], left)?.id).toBe("dan");
    expect(readSettleAsk("dan can't pay yet", [mom, dan], left)).toBeNull();
    expect(readSettleAsk("what if dan won't pay?", [mom, dan], left)).toBeNull();
  });
});
