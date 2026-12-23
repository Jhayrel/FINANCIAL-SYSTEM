import { describe, expect, it } from "vitest";

import { calendarColourWords, dayColour, dayColourWords, dayColourWorked, heatOf, readDayColour } from "./dayColour";
import { formatMoney } from "./money";
import type { Transaction } from "./types";

/** "Why is 18 so red?" with Insights open (owner, 23 December 2026). Every figure here is invented. */

const TODAY = "2026-08-29";
const row = (n: number, date: string, item: string, amount: number, extra: Partial<Transaction> = {}): Transaction =>
  ({ id: `t${n}`, recordNumber: n, date, type: "Spending", category: "Spending", item, description: "", amount, fee: 0, total: amount, fromWallet: "Cash", toWallet: "", status: "Paid", remarks: "", notes: "", ...extra }) as unknown as Transaction;

const ROWS = [
  row(1, "2026-08-18", "Repairs", 180_000, { description: "bike chain" }),
  row(2, "2026-08-18", "Food", 40_000),
  row(3, "2026-08-18", "Side Work", 400_000, { type: "Revenue", category: "Revenue", fromWallet: "", toWallet: "Cash" }),
  row(4, "2026-08-05", "Food", 50_000),
  row(5, "2026-08-07", "Transport", 5_000),
  row(6, "2026-07-18", "Food", 90_000),
];

const day = (text: string, before: string[] = [], shown = {}): string | null | undefined => {
  const got = readDayColour(text, before, shown, TODAY);
  return got === null ? undefined : got.day;
};

describe("a day's colour asked about", () => {
  it("knows the day however it is said", () => {
    for (const t of ["why 18 is red?", "why 18 is so red?", "look at my screen the 18 is so red", "look at the image why the august 18 is red", "why is the 18th so dark", "bakit pula ang 18?", "why is aug 18 highlighted", "why is the 18th lighter?", "why is 18 blank"]) {
      expect(day(t), t).toBe("2026-08-18");
    }
  });

  it("takes the month on the screen, and a month that is named", () => {
    expect(day("why is 18 red", [], { month: "2026-07" })).toBe("2026-07-18");
    expect(day("why is july 18 red", [], { month: "2026-08" })).toBe("2026-07-18");
    expect(day("why is december 18 red")).toBe("2025-12-18");
    expect(day("why is 31 red", [], { month: "2026-06" })).toBeUndefined();
  });

  it("goes on with the same question when only a day follows", () => {
    expect(day("means august 18", ["why 18 is so red?"])).toBe("2026-08-18");
    expect(day("i mean the 5th", ["why is 18 red?"])).toBe("2026-08-05");
    expect(day("what about august 7?", ["why is 18 red?"])).toBe("2026-08-07");
    // A price, and a question of its own, are not a day.
    expect(day("what about 500?", ["why is 18 red?"])).toBeUndefined();
    expect(day("what did I buy on the 18th", ["why is 18 red?"])).toBeUndefined();
    expect(day("means august 18", ["how much did I spend"])).toBeUndefined();
  });

  it("takes the day that is picked, and the colours themselves", () => {
    expect(day("why is this day so red?", [], { month: "2026-08", day: "2026-08-05" })).toBe("2026-08-05");
    expect(day("what do the colors mean?")).toBeNull();
    expect(day("what does the red mean in the calendar")).toBeNull();
    expect(day("what is the green dot on the calendar")).toBeNull();
  });

  it("leaves other things that have a colour, and entries, alone", () => {
    for (const t of ["why is my balance red", "bought red shoes 18", "why is food red in the budget", "red horse 18", "how much is a red shirt", "why did I spend 18 pesos", "what happened on the 18th", "is the price of the red bag 18?", "delete #18"]) {
      expect(day(t), t).toBeUndefined();
    }
  });
});

describe("the answer", () => {
  it("says it is the biggest day, what the money went to, and that income does not change it", () => {
    const words = dayColourWords(dayColour(ROWS, "2026-08-18", TODAY), formatMoney);
    expect(words).toContain("is the reddest day because more went out on it than on any other: **₱2,200.00**, the most of any day in August");
    expect(words).toContain("- Repairs, bike chain: ₱1,800.00 (#0001)");
    expect(words).toContain("**₱4,000.00** that came in that day does not change the shade");
  });

  it("places a lighter day against the biggest one", () => {
    const c = dayColour(ROWS, "2026-08-05", TODAY);
    expect(c).toMatchObject({ heat: 1, place: 2, days: 3, spent: 50_000 });
    expect(dayColourWords(c, formatMoney)).toContain("a light shade of red because **₱500.00** went out on it, the 2nd biggest of the 3 days in August with money out. The reddest is Aug");
  });

  it("says when a day has none, or is still ahead", () => {
    expect(dayColourWords(dayColour(ROWS, "2026-08-10", TODAY), formatMoney)).toContain("has no red on it: nothing went out that day");
    expect(dayColourWords(dayColour(ROWS, "2026-08-30", TODAY), formatMoney)).toContain("is still ahead");
  });

  it("tells the model it is a day and never a record number", () => {
    expect(dayColourWorked(dayColour(ROWS, "2026-08-18", TODAY), formatMoney)).toContain("not about a record number");
    expect(calendarColourWords(ROWS, "2026-08", formatMoney)).toContain("**the redder, the more**");
  });

  it("shades from nothing to the biggest day", () => {
    expect([heatOf(0, 100), heatOf(1, 100), heatOf(26, 100), heatOf(60, 100), heatOf(100, 100)]).toEqual([0, 1, 2, 3, 4]);
  });
});
