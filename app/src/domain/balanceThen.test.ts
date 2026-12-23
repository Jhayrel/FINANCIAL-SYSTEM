import { describe, expect, it } from "vitest";
import { balanceThenWords, readBalanceThen } from "./balanceThen";
import { readQuickAsk } from "./quickAsk";
import { readSpendAsk } from "./spendAsk";
import { DEBTS, LISTS, ROWS, TODAY } from "./smallLedger.testkit";
import type { Transaction } from "./types";

const read = (said: string) => readBalanceThen(said, LISTS, TODAY, DEBTS);
const words = (said: string, rows: readonly Transaction[] = ROWS): string => {
  const ask = read(said);
  return ask ? balanceThenWords(ask, rows, LISTS, DEBTS, TODAY) : "";
};

describe("what was held on a day gone by", () => {
  it.each([
    ["how much did I have in Wallet B in july", "wallet", "2026-07-31"],
    ["how much did wallet b have on july 15", "wallet", "2026-07-15"],
    ["how much was in my cash on august 5", "wallet", "2026-08-05"],
    ["cash balance as of august 3", "wallet", "2026-08-03"],
    ["magkano ang laman ng wallet b noong july", "wallet", "2026-07-31"],
    ["what was my balance last month", "all", "2026-07-31"],
    ["last month's balance", "all", "2026-07-31"],
    ["balance at the end of july", "all", "2026-07-31"],
    ["how much did i have yesterday", "all", "2026-08-28"],
    ["how much did i start august with", "all", "2026-07-31"],
    ["how much did i have before august", "all", "2026-07-31"],
    ["how much were my savings last month", "savings", "2026-07-31"],
    ["what was my net worth last month", "worth", "2026-07-31"],
    ["how much did i owe ben last month", "owed", "2026-07-31"],
    ["what was my bank loan balance in july", "owed", "2026-07-31"],
    ["how much did i have in bank loan last month", "owed", "2026-07-31"],
  ])("%s", (said, of, day) => {
    expect(read(said)).toMatchObject({ of, day });
  });

  it.each([
    "how much do i have",
    "how much is in wallet b",
    "how much did i have in cash this month",
    "how much will i have at the end of september",
    "how much did i spend last month",
    "how much did i save last month",
    "how much did i have for food in july",
    "how much was left last month",
    "how much was left in my budget last month",
    "how much did i have to pay last month",
    "what did i have for lunch yesterday",
    "did i have entries in july",
    "compare my balance in july and june",
    "chart my balance in july",
    "why was my balance low last month",
    "my balance yesterday was 500",
    "how much did i pay on my bank loan last month",
    "how much did i borrow last month",
    "how much did ana pay me in july",
  ])("is another reader's: %s", (said) => {
    expect(read(said)).toBeNull();
  });

  it("adds up every entry to the day, and says what moved and what it is now", () => {
    // Wallet B: 9,000 less 999 in June is 8,001; July adds 9,000 and takes 999 and 400.
    expect(words("how much did I have in Wallet B in july")).toBe(
      "**Wallet B held ₱15,602.00 at the end of July 2026.** It began July 2026 with ₱8,001.00: ₱9,000.00 came in and ₱1,399.00 went out. Today it holds ₱19,992.00, ₱4,390.00 more.",
    );
  });

  it("counts nothing twice when money moved between two of the wallets", () => {
    // The 400 moved from Wallet B to Cash is no money in and no money out of the wallets together.
    const said = words("what was my balance last month");
    expect(said).toContain("held ₱14,691.00 at the end of July 2026");
    expect(said).toContain("₱9,000.00 came in and ₱2,010.00 went out");
    expect(said).toContain("- Cash: −₱911.00");
  });

  it("says how far back the entries go, never a zero balance", () => {
    expect(words("how much did i have in january")).toBe("Nothing is recorded that far back: your first entry is on June 1, 2026.");
  });

  it("gives what was owed that day, not today's", () => {
    const debt = (recordNumber: number, date: string, amount: number, effect: "draw" | "repay"): Transaction => ({
      ...ROWS[0]!,
      id: `d${recordNumber}`,
      recordNumber,
      date,
      type: "Debt",
      category: "",
      item: "",
      fromWallet: effect === "repay" ? "Cash" : "",
      toWallet: effect === "draw" ? "Cash" : "",
      amount,
      total: amount,
      debtId: "ben",
      debtEffect: effect,
    });
    const rows = [...ROWS, debt(16, "2026-07-10", 50_000, "draw"), debt(17, "2026-08-10", 20_000, "repay")];
    expect(words("how much did i owe ben last month", rows)).toBe("**You owed ₱500.00 on Ben at the end of July 2026.** Today it is ₱300.00, ₱200.00 less.");
    expect(words("how much did i owe last month", rows)).toContain("**You owed ₱500.00 at the end of July 2026.**");
  });
});

describe("a time gone by is not today's answer", () => {
  const wallets = [...LISTS.wallets, ...LISTS.savings];
  it.each(["how much did I have in Wallet B in july", "how much money went out last month", "how much was in cash last week"])("%s", (said) => {
    expect(readQuickAsk(said, ["Food"], wallets)?.kind).not.toBe("balance");
  });
  it("still answers now", () => {
    expect(readQuickAsk("how much is in wallet b", [], wallets)).toEqual({ kind: "balance", wallet: "Wallet B" });
    expect(readQuickAsk("how much did i have in cash this month", [], wallets)).toEqual({ kind: "balance", wallet: "Cash" });
  });
  it("keeps the month a budget is asked of", () => {
    expect(readQuickAsk("how much was left in my budget last month")).toMatchObject({ kind: "budget", period: expect.stringContaining("last month") });
    expect(readQuickAsk("how much is left in my budget this month")).toEqual({ kind: "budget" });
  });
  it("reads money that went out as money spent", () => {
    expect(readSpendAsk("how much money went out last month", ["Food"], TODAY)).toMatchObject({ item: null, from: "2026-07-01", to: "2026-07-31" });
  });
});
