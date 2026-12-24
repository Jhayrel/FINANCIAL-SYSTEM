import { describe, expect, it } from "vitest";

import { isAffordQuestion } from "./affordAsk";
import { opensDecision } from "./decision";
import { habitFactWords, habitQuestion, looksBack, readHabitFact } from "./habitFact";
import { readHaveAsk } from "./haveAsk";
import { LISTS, ROWS, TODAY } from "./smallLedger.testkit";
import type { Transaction } from "./types";

const lists = { ...LISTS, wallets: ["Cash", "Wallet A", "Wallet B"], savings: ["Savings Bank"] };
const said = (q: string, rows: readonly Transaction[] = ROWS): string | null => {
  const fact = readHabitFact(q, lists);
  return fact ? habitFactWords(fact, { rows, transactions: rows, asOf: TODAY }) : null;
};

describe("what they usually do is never weighed as a purchase", () => {
  it.each(["when do I usually get paid", "where do I eat the most", "what do I usually buy on weekends", "who do I give money to the most", "do I pay too many fees", "do I use wallet b at all", "do I eat out too much", "did I ever pay late"])("%s", (q) => {
    expect(looksBack(q)).toBe(true);
    expect(isAffordQuestion(q)).toBe(false);
    expect(opensDecision(q)).toBe(false);
  });
  it.each(["should I eat out", "can I afford to go out every weekend", "do I buy it or not", "do I have enough to eat out every week", "do I buy the 500 one, I always do"])("a decision stays one: %s", (q) => expect(looksBack(q)).toBe(false));
});

describe("a question in the words its own reader knows", () => {
  it.each([
    ["do I eat out too much", "am I spending too much on food"],
    ["do I spend too much on transport?", "am I spending too much on transport"],
    ["do I pay too many fees", "how much do I pay in fees every month"],
    ["where do I eat the most", "break down my food"],
    ["which bill do I pay the most for", "what is my biggest bill"],
    ["do I have enough money for my bills", "can I pay my bills this month"],
  ])("%s", (q, is) => expect(habitQuestion(q, LISTS)).toBe(is));
  it.each(["100 food cash", "do I have enough", "which bill is due next", "do I need a new bag"])("leaves %s", (q) => expect(habitQuestion(q, LISTS)).toBeNull());
  it("never takes a sum they may lack for a name on a list", () => {
    expect(readHaveAsk("do I have enough for my bills", LISTS)).toBeNull();
  });
});

describe("when the pay comes", () => {
  it.each(["when do I usually get paid", "when is my payday?", "when is my next salary", "when does my pay come in", "what day do I get paid"])("%s", (q) => expect(readHabitFact(q, lists)).toEqual({ kind: "payday" }));
  it("says the day, the months it was seen in, and about when it is next", () => {
    const steady = ROWS.map((t) => (t.type === "Revenue" ? { ...t, amount: 900_000, total: 900_000 } : t));
    expect(said("when do I usually get paid", steady)).toBe("**Salary usually comes around the 1st.** It came on June 1, July 1 and August 1, ₱9,000.00 the last time. The next is about September 1, in 3 days.");
  });
  it("says so when no income is regular", () => {
    const none = ROWS.filter((t) => t.type !== "Revenue" || t.date > "2026-07-31");
    expect(said("when is my payday", none)).toContain("No income comes on a regular day yet");
    expect(said("when is my payday", none)).toContain("The last that came in was ₱5,000.00, Salary, on August 1, 2026");
  });
});

describe("weekends against weekdays", () => {
  const row = (n: number, date: string, item: string, pesos: number): Transaction => ({ ...ROWS.find((t) => t.item === "Food")!, id: `w${n}`, recordNumber: n, date, item, amount: pesos * 100, total: pesos * 100, description: "" });
  // August 2026: the 1st is a Saturday. 29 days, 9 of them on a weekend.
  const rows = [row(1, "2026-08-01", "Food", 600), row(2, "2026-08-09", "Fun", 300), row(3, "2026-08-04", "Food", 1000), row(4, "2026-08-15", "Food", 0)];
  it("holds a day of one to a day of the other", () => {
    expect(said("do I spend more on weekends", rows)).toContain("Yes: **₱100.00 a day on weekends, against ₱50.00 on weekdays**, over the last 29 days.");
  });
  it("names what it goes to, and a single entry that makes most of it", () => {
    const w = said("what do I usually buy on weekends", rows)!;
    expect(w.startsWith("On weekends it goes mostly to **Food and Fun**.")).toBe(true);
    expect(w).toContain("One entry is a large part of it: ₱600.00 on Food on August 1 (#0001).");
    expect(w).toContain("| Food | ₱600.00 | 67% |");
  });
  it("leaves one weekend, and too few days, alone", () => {
    expect(readHabitFact("what did I buy last weekend", lists)).toBeNull();
    expect(said("do I spend more on weekends", [row(1, "2026-08-25", "Food", 100)])).toContain("too few days");
  });
});

describe("whether an account is used", () => {
  it("counts its entries and names the last", () => {
    const own = ROWS.filter((t) => t.fromWallet === "Wallet B" || t.toWallet === "Wallet B");
    expect(said("do I use wallet b at all")).toContain(`**Yes: ${own.length} entries so far in 2026 moved money in or out of Wallet B.**`);
    expect(said("do I still use wallet a", ROWS.filter((t) => t.fromWallet !== "Wallet A" && t.toWallet !== "Wallet A"))).toBe("No: no entry has moved money in or out of Wallet A.");
  });
  it("leaves which to use for something to the decision", () => {
    expect(readHabitFact("do I use wallet b for this 500 dinner", lists)).toBeNull();
    expect(readHabitFact("should I use wallet b", lists)).toBeNull();
  });
});
