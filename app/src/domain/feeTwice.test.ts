/**
 * A fee saved inside a transfer and again as spending (owner's backup, 21
 * December 2026, two pairs). Invented rows only.
 */
import { describe, expect, it } from "vitest";

import { checkIntegrity, todoFor } from "./integrity";
import type { Transaction } from "./types";

const row = (n: number, over: Partial<Transaction>): Transaction =>
  ({
    id: `t-${n}`,
    recordNumber: n,
    date: "2026-12-10",
    type: "Spending",
    category: "Spending",
    item: "Unknown",
    description: "",
    amount: 0,
    fee: 0,
    total: 0,
    fromWallet: "Wallet A",
    toWallet: "",
    status: "Paid",
    ...over,
    ...(over.total === undefined ? { total: (over.amount ?? 0) + (over.fee ?? 0) } : {}),
  }) as Transaction;

const transfer = row(1, { type: "Transfer", category: "", item: "Transaction Fee", amount: 70_000, fee: 1_500, toWallet: "Cash" });
const fees = (rows: Transaction[]) => checkIntegrity(rows).filter((i) => i.code === "fee-twice");

describe("a fee saved twice", () => {
  it("same day, same wallet, said to be a fee", () => {
    const found = fees([transfer, row(2, { description: "transfer fee", amount: 1_500 })]);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ severity: "warning", recordNumbers: [1, 2], impact: 1_500 });
    expect(found[0]?.message).toMatch(/#0002 is a ₱15\.00 fee saved as spending, and #0001 already carries a ₱15\.00 fee, from Wallet A both times/);
  });

  it("the next day, or from another wallet, is still said, with where", () => {
    const found = fees([transfer, row(2, { description: "fee", amount: 1_500, fromWallet: "Wallet B", date: "2026-12-11" })]);
    expect(found[0]?.message).toMatch(/once from Wallet A, once from Wallet B/);
  });

  it("each fee is matched once, and never without the word fee, another figure, or days apart", () => {
    expect(fees([transfer, row(2, { description: "transfer fee", amount: 1_500 }), row(3, { description: "transfer fee", amount: 1_500 })])).toHaveLength(1);
    expect(fees([transfer, row(2, { description: "snacks", amount: 1_500 })])).toHaveLength(0);
    expect(fees([transfer, row(2, { description: "transfer fee", amount: 1_000 })])).toHaveLength(0);
    expect(fees([transfer, row(2, { description: "transfer fee", amount: 1_500, date: "2026-12-14" })])).toHaveLength(0);
  });

  it("says what to do, and the bin is offered, never used", () => {
    expect(todoFor("fee-twice")).toMatch(/move the spending row to the bin/);
  });
});
