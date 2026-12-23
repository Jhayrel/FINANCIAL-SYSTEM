import { describe, expect, it } from "vitest";
import { pendingWords, readPendingAsk } from "./pendingAsk";
import type { Transaction } from "./types";

const row = (over: Partial<Transaction>): Transaction =>
  ({ id: "a", recordNumber: 45, date: "2026-08-20", type: "Spending", category: "Spending", item: "Food", description: "snacks", amount: 12_050, fee: 0, total: 12_050, fromWallet: "Cash", toWallet: "", status: "Paid", notes: "", ...over }) as unknown as Transaction;

describe("an entry asked to be pending", () => {
  it("is heard, with the words that say which", () => {
    for (const [s, which] of [
      ["mark my last food entry as pending", "my last food entry"],
      ["mark #0045 as pending", "#0045"],
      ["set netflix as unpaid", "netflix"],
      ["can you mark the grab yesterday as not paid yet?", "the grab yesterday"],
      ["put my order on hold", "my order"],
    ] as const) expect([s, readPendingAsk(s)]).toEqual([s, which]);
  });

  it("and other words with pending in them are not", () => {
    for (const s of ["what is pending", "my order is pending", "mark the plan as pending", "put my budget on hold", "mark my last food entry as transport", "pending payment 500 cash"]) expect([s, readPendingAsk(s)]).toEqual([s, null]);
  });

  it("is told what an entry is, with a plan of the same amount to press", () => {
    const said = pendingWords(row({}));
    expect(said.text).toContain("#0045, Food ₱120.50 on August 20, 2026, is money that already moved");
    expect(said.says).toEqual([
      { label: "Plan it instead", words: "plan snacks 120.5" },
      { label: "Move #0045 to the bin", words: "delete #0045" },
    ]);
  });

  it("a bill is still to pay again once its entry is gone", () => {
    const said = pendingWords(row({ category: "Bills", item: "Internet", description: "" }));
    expect(said.text).toBe("Internet counts as paid because of #0045, ₱120.50 on August 20, 2026. If that was not paid, move the entry to the bin and Internet is still to pay again.");
    expect(said.says).toHaveLength(1);
  });

  it("with no such entry, says where what is still to be paid goes", () => {
    expect(pendingWords(null)).toMatchObject({ says: [] });
  });
});
