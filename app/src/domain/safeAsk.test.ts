/**
 * "How much can I spend today?", in the owner's words from 5 and 6 October
 * 2026, and the answer the device gives when no model does.
 */
import { describe, expect, it } from "vitest";

import { monthBrief, type SafeToSpend } from "./monthPlan";
import { asksSafeToSpend, rateIn, safeWords, untilAsked, untilWords } from "./safeAsk";
import type { ReferenceLists, Transaction } from "./types";

describe("asking what is safe to spend", () => {
  it("is heard however it is put", () => {
    for (const said of [
      "What is my safe spending? Like the actual safe spending based remove the subscription and bills",
      "Actually 200 per day is the safe to spend like look. You need to remove the subscription and bill to the equation then only whats left is use. Check it this works",
      "Make me a breakdown of how much i can spend today",
      "How much i can spend today since i already spend too much yesterday",
      "I'm in based on that balance how much i can spend safely today",
      "So how much can i use to today",
      "magkano pwede ko gastusin",
      "how much is left if I take out the bills",
      "how much can I spend for today",
    ]) {
      expect([said, asksSafeToSpend(said)]).toEqual([said, true]);
    }
  });

  it("is not a change to a bill, an entry, or a sum of what was spent", () => {
    for (const said of ["remove the netflix subscription", "add a bill", "I spent 300 on gas", "how much did I spend on food", "delete the spotify subscription entry", "how much can I spend on food this month"]) {
      expect([said, asksSafeToSpend(said)]).toEqual([said, false]);
    }
  });

  it("reads a figure a day when one is proposed", () => {
    expect(rateIn("Actually 200 per day is the safe to spend")).toBe(20_000);
    expect(rateIn("is ₱150.50 a day ok")).toBe(15_050);
    expect(rateIn("250 daily")).toBe(25_000);
    expect(rateIn("how much can I spend today")).toBeNull();
  });
});

describe("the device's answer", () => {
  const reference: ReferenceLists = { wallets: ["Cash"], savings: [], bills: ["Internet"], subscriptions: [], revenueCategories: ["Allowance"], spendingTypes: [{ name: "Food", remark: "" }] };
  let n = 0;
  const row = (over: Partial<Transaction>): Transaction => {
    n += 1;
    const amount = over.amount ?? 0;
    return { id: `a${n}`, recordNumber: n, date: "2026-09-01", type: "Spending", fromWallet: "Cash", toWallet: "", category: "Spending", item: "Food", description: "", fee: 0, notes: "", status: "", ...over, amount, total: amount };
  };
  const ledger = [
    row({ date: "2026-08-25", type: "Revenue", fromWallet: "", toWallet: "Cash", category: "Revenue", item: "Allowance", amount: 620_000 }),
    row({ date: "2026-08-24", category: "Bills", item: "Internet", amount: 120_000 }),
    row({ date: "2026-09-21", amount: 10_000 }),
  ];
  const brief = monthBrief({ transactions: ledger, reference, budgets: {}, debts: [], year: 2026, month: 9, asOf: "2026-09-21" });

  // It has to last 30 days, to October 20 (2 December 2026); October's internet falls on the 24th, after it.
  it("lays the sum out as the Dashboard does, today first", () => {
    const words = safeWords(brief);
    expect(words.split("\n")[0]).toBe("**Safe to spend today: ₱26.66**");
    expect(words).toContain("- In your wallets: ₱4,900.00");
    expect(words).toContain("- Bills and subscriptions still to pay: −₱1,200.00 (Internet ₱1,200.00)");
    expect(words).toContain("- Safe until October 20: **₱3,700.00**");
    expect(words).toContain("- Today's share: ₱3,800.00 split over the 30 days to October 20, including today: ₱126.66, less ₱100.00 spent today: ₱26.66");
    expect(words).toContain("- From tomorrow: ₱126.66 a day for 29 days");
    expect(words).toContain("Today's share is ₱126.66, and ₱100.00 of it is spent.");
    expect(words).toContain("It is spread over 30 days, not only the 10 days left in September, so the first days of next month are covered even if nothing comes in.");
    expect(words).not.toContain("Due after September ends");
  });

  it("checks a figure a day against it", () => {
    expect(safeWords(brief, 10_000)).toContain("₱100.00 a day for the 30 days to October 20, including today, is ₱3,000.00: it fits, with ₱800.00 to spare.");
    expect(safeWords(brief, 50_000)).toContain("₱11,200.00 more than is safe. ₱126.66 a day fits.");
  });
});

/*
 * 6 October 2026 audit: with PHP 3,219.00 spent today and PHP 80.42 a day
 * left from tomorrow, "150 a day" was said to fit, because today was
 * counted at the rate rather than at what it had already spent.
 */
describe("a rate the owner proposes, on a day already past it", () => {
  const brief = {
    month: 10,
    bills: { bills: [] },
    safe: {
      daysLeft: 26, wallets: 344756, reservedBills: 143700, reservedDebt: 0, free: 201056, budgetLeft: null, budgetPerDay: null,
      safe: 201056, perDay: 0, todayShare: 20113, spentToday: 321900, overToday: 301787, perDayAfter: 8042, limitedBy: "wallets", habits: [],
    },
  } as unknown as Parameters<typeof safeWords>[0];

  it("does not say it fits", () => {
    const text = safeWords(brief, 15000);
    expect(text).not.toContain("it fits");
    expect(text).toContain("Today already spent ₱3,219.00, so ₱150.00 a day from tomorrow for 25 days comes to ₱6,969.00 with today");
    expect(text).toContain("₱80.42 a day from tomorrow fits.");
  });

  it("still says a rate that fits fits", () => {
    expect(safeWords(brief, 8000)).toContain("it fits, with");
  });
});

describe("safe to spend, with borrowed money in the wallets (7 October 2026)", () => {
  const brief = {
    month: 10,
    bills: { bills: [] },
    safe: {
      daysLeft: 25, wallets: 550000, reservedBills: 0, reservedDebt: 0, free: 550000, budgetLeft: null, budgetPerDay: null,
      safe: 550000, perDay: 22000, todayShare: 22000, spentToday: 0, overToday: 0, perDayAfter: 22000, limitedBy: "wallets", habits: [],
    },
  } as unknown as Parameters<typeof safeWords>[0];

  it("says how much of what is safe is their own", () => {
    const text = safeWords(brief, null, { own: 50000, borrowed: 500000, from: "Maya Credit" });
    expect(text).toContain("Of what is safe, ₱500.00 is your own money; ₱5,000.00 of it is borrowed, from Maya Credit, so spending past ₱500.00 spends what you borrowed.");
    expect(safeWords(brief, null, null)).not.toContain("your own money");
  });
});

/* From the owner's log: money expected on a day, and "how much can I spend until then" answered with the month and no word of that day. */
describe("safe to spend until a day", () => {
  const ASOF = "2026-08-26"; // a Wednesday
  const until = (said: string, waiting: { amount: number; on: string } | null = null) => untilAsked(said, ASOF, waiting);

  it("ends the day before the money comes", () => {
    const coming = { amount: 500_000, on: "2026-08-30" };
    expect(until("I expect a 5000 allowance on sunday, how much can I spend until then")).toEqual({ to: "2026-08-29", coming });
    expect(until("how much can I spend until then", coming)).toEqual({ to: "2026-08-29", coming });
    expect(until("I will get 3000 tomorrow, how much can I spend before that")).toEqual({ to: ASOF, coming: { amount: 300_000, on: "2026-08-27" } });
    // How much is not said, and the day is.
    expect(until("my salary comes on the 30th, how much can I spend until it comes")).toEqual({ to: "2026-08-29", coming: null });
  });

  it("or on the day named", () => {
    expect(until("how much can I spend until friday")).toEqual({ to: "2026-08-28", coming: null });
    expect(until("how much can I spend before the 15th")).toEqual({ to: "2026-09-14", coming: null });
    expect(until("how much can I spend until september 5")).toEqual({ to: "2026-09-05", coming: null });
  });

  it("and is no day at all when none is said", () => {
    for (const s of ["how much can I spend", "how much can I spend until then", "how much can I spend until payday", "how much can I spend this month"]) expect([s, until(s)]).toEqual([s, null]);
  });

  it("is heard as the question it is", () => {
    for (const s of ["how much can I spend until friday", "how much can I spend until then", "can I still spend until the 15th"]) expect([s, asksSafeToSpend(s)]).toEqual([s, true]);
  });

  it("says the sum to that day first, and never counts the money before it is in", () => {
    // Thirty days ahead: 200.00 today, 300.00 a day after, 8,900.00 in all.
    const safe = { safe: 890_000, perDay: 20_000, perDayAfter: 30_000, daysLeft: 30, free: 1_000_000, reservedAhead: 110_000 } as unknown as SafeToSpend;
    const coming = { amount: 520_000, on: "2026-08-30" };
    // Four days to Saturday: 200 + 3 x 300. And 5,200.00 over the 26 days after them is 200.00 a day.
    expect(untilWords(safe, ASOF, { to: "2026-08-29", coming })).toBe(
      "**Until the ₱5,200.00 on Sunday, August 30: ₱1,100.00.** That is ₱200.00 today, then ₱300.00 a day for 3 days. The ₱5,200.00 is not counted until it is in: once it is, about ₱200.00 more a day is safe after that.",
    );
    expect(untilWords(safe, ASOF, { to: "2026-08-27", coming: null })).toBe("**Until Thursday, August 27: ₱500.00.** That is ₱200.00 today, then ₱300.00 tomorrow.");
  });

  it("with nothing safe, says what the money would and would not do", () => {
    const short = { safe: 0, perDay: 0, perDayAfter: 0, daysLeft: 30, free: -200_000, reservedAhead: 100_000 } as unknown as SafeToSpend;
    expect(untilWords(short, ASOF, { to: "2026-08-29", coming: { amount: 500_000, on: "2026-08-30" } })).toBe("**Nothing is safe to spend until the ₱5,000.00 on Sunday, August 30.** Once it is in, ₱2,000.00 would be safe.");
    expect(untilWords(short, ASOF, { to: "2026-08-29", coming: { amount: 100_000, on: "2026-08-30" } })).toContain("Even with it, what falls due needs ₱2,000.00 more than you would hold.");
  });
});
