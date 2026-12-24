/** What is on their own lists, asked in any words. The names and sums are invented. */
import { describe, expect, it } from "vitest";
import { byMonthQuestion, haveWords, listQuestion, placesAsNames, readHaveAsk } from "./haveAsk";
import { opensDecision } from "./decision";
import { LISTS, ROWS, TODAY } from "./smallLedger.testkit";

const HOLDS: Record<string, number> = { Cash: 50_000, "Wallet A": 250_000, "Wallet B": 100_000, "Savings Bank": 600_000 };
const input = (over: Record<string, number> = {}) => ({ lists: LISTS, transactions: ROWS, asOf: TODAY, holds: (a: string) => ({ ...HOLDS, ...over })[a] ?? 0 });
const said = (text: string, over: Record<string, number> = {}): string | null => {
  const ask = readHaveAsk(text, LISTS);
  return ask ? haveWords(ask, input(over)) : null;
};

describe("a list asked for in other words", () => {
  it("is put into the words its own reader knows", () => {
    expect(listQuestion("Which wallets do I have?")).toBe("list my wallets");
    expect(listQuestion("what accounts do i have")).toBe("show me all my accounts");
    expect(listQuestion("what categories do i have right now")).toBe("list my categories");
    expect(listQuestion("which bills do i have")).toBe("list my bills");
    expect(listQuestion("what are my subscriptions")).toBe("list my subscriptions");
    expect(listQuestion("which goals do i have")).toBe("show my goals");
    expect(listQuestion("what debts do i still have")).toBe("list my debts");
    expect(listQuestion("do i have any debts")).toBe("list my debts");
    expect(listQuestion("may utang ba ako")).toBe("list my debts");
    expect(listQuestion("what do i have")).toBe("how much money do I have");
  });

  it("leaves a question with more in it to its own reader", () => {
    for (const text of ["which bills do i have this week", "which wallet do i use the most", "what categories do i spend on most", "do i have enough", "what do i have to pay", "do i have unpaid bills", "which bills are late"]) expect(listQuestion(text), text).toBeNull();
  });

  it("is having something, never buying it", () => {
    for (const text of ["which wallets do i have", "what accounts do i have", "do i have a wallet called gcash", "what do i have", "which goals do i have"]) expect(opensDecision(text), text).toBe(false);
    for (const text of ["do i have enough to buy shoes", "can i have a coffee", "do i have to buy a new phone"]) expect(opensDecision(text), text).toBe(true);
  });
});

describe("a kind by month", () => {
  const kinds = ["Food", "Self Care", "Water", "Salary"];
  it("is a chart of it", () => {
    expect(byMonthQuestion("show my food by month", kinds)).toBe("chart my Food by month");
    expect(byMonthQuestion("food per month", kinds)).toBe("chart my Food by month");
    expect(byMonthQuestion("Monthly self care spending", kinds)).toBe("chart my Self Care by month");
    expect(byMonthQuestion("transfers per month this year", kinds)).toBe("chart my transfers by month this year");
    expect(byMonthQuestion("show my water bill by month in 2026", kinds)).toBe("chart my Water by month in 2026");
  });
  it("is left alone with a figure, or about anything else", () => {
    for (const text of ["food per month 3000", "limit food to 3000 per month", "spending by month", "food", "how much is food per month", "shoes per month"]) expect(byMonthQuestion(text, kinds), text).toBeNull();
  });
});

describe("how many, and whether one is there", () => {
  it("counts a list and names it", () => {
    expect(said("how many wallets do i have")).toBe("**3 spending wallets**: Cash, Wallet A and Wallet B. Savings are apart from them: Savings Bank.");
    expect(said("how many accounts do i have?")).toBe("**4 accounts**: 3 spending wallets (Cash, Wallet A and Wallet B) and 1 savings account (Savings Bank).");
    expect(said("how many categories are there")).toBe("**6 spending categories**: Food, Transport, Self Care, Gas, Repairs and Pets. Beside them: 2 bills, 1 subscription and 2 kinds of income.");
    expect(said("list my income categories")).toMatch(/^\*\*2 kinds of income\*\*: Salary and Gifts\./);
    expect(said("what are my savings accounts")).toBe("**1 savings account, ₱6,000.00 in all.**\n- **Savings Bank:** ₱6,000.00");
  });

  it("finds a name on whichever list it is on", () => {
    expect(said("do i have a wallet called wallet a")).toBe("**Yes.** Wallet A is one of your spending wallets, and holds ₱2,500.00 now.");
    expect(said("do i have a wallet called gcash")).toBe("**No.** None of your accounts is called Gcash. You have Cash, Wallet A, Wallet B and Savings Bank. A new one is added on Settings, Accounts.");
    expect(said("do i have a water bill")).toBe("**Yes.** Water is one of your bills: 2 entries, the last on August 2, 2026 for ₱160.00.");
    expect(said("do i have a parking category")).toBe('**No.** Parking is on none of your lists. To add it, say "add a category called Parking", and I make the card to approve.');
    expect(said("do i have a category called water")).toMatch(/^\*\*Not there\.\*\* Water is one of your bills/);
    expect(said("do i have disney")).toMatch(/^\*\*Yes\.\*\* Disney is one of your subscriptions/);
  });

  it("never takes what something is for as its name", () => {
    for (const text of ["do i have a loan for the car", "do i have a wallet for savings", "do i have a savings goal", "do i have unpaid bills", "do i have a budget", "do i have money left", "do i have 500 left", "is there an entry for water"]) expect(readHaveAsk(text, LISTS), text).toBeNull();
  });
});

describe("which account holds the most", () => {
  it("names it, the next one and the rest", () => {
    expect(said("which wallet has the most")).toBe("**Wallet A holds the most: ₱2,500.00**, 63% of the ₱4,000.00 in your wallets. Next is Wallet B, ₱1,000.00.\n- **Wallet A:** ₱2,500.00\n- **Wallet B:** ₱1,000.00\n- **Cash:** ₱500.00");
    expect(said("where is most of my money")).toMatch(/^\*\*Savings Bank holds the most: ₱6,000\.00\*\*, 60% of the ₱10,000\.00 in all of them\./);
    expect(said("which account has the least money")).toMatch(/^\*\*Cash holds the least: ₱500\.00\*\*\. Next is Wallet B, ₱1,000\.00\./);
  });
  it("gives no share with one below zero, and says a tie", () => {
    expect(said("which wallet has the least", { Cash: -5_000 })).toMatch(/^\*\*Cash holds the least: -?[−-]?₱50\.00\*\*\. It is below zero, so an entry is missing or has the wrong wallet\./);
    expect(said("which wallet has the most", { Cash: -5_000 })).toMatch(/^\*\*Wallet A holds the most: ₱2,500\.00\*\*\. Next/);
    expect(said("which wallet has the most", { "Wallet B": 250_000 })).toBe("**Wallet A and Wallet B hold the most, the same ₱2,500.00 each.**");
  });
  it("is not the one used the most, nor the biggest bill", () => {
    expect(readHaveAsk("which wallet do i use the most", LISTS)?.kind).toBe("used");
    expect(readHaveAsk("what is my biggest bill", LISTS)).toBeNull();
  });
});

describe("which account is used the most", () => {
  it.each(["which wallet do I use the most", "what wallet do I use most often?", "which account do I pay with the most", "my most used wallet", "which wallet do I usually use"])("%s", (q) => {
    expect(readHaveAsk(q, LISTS)).toMatchObject({ kind: "used", least: false });
  });
  it("reads the least too, and leaves what it holds to the other reader", () => {
    expect(readHaveAsk("which wallet do I use the least", LISTS)).toMatchObject({ kind: "used", least: true });
    expect(readHaveAsk("which wallet has the most", LISTS)).toMatchObject({ kind: "top" });
    expect(readHaveAsk("which wallet should I use for a 500 dinner", LISTS)).toBeNull();
  });
  it("is never weighed as a purchase", () => {
    for (const q of ["which wallet do I use the most", "what accounts do I have", "which account do I pay with the most"]) expect(opensDecision(q), q).toBe(false);
    expect(opensDecision("should I buy a new bag")).toBe(true);
  });
  it("counts the entries in or out of each, and what was paid from it", () => {
    const words = said("which wallet do I use the most")!;
    const cash = ROWS.filter((t) => (t.fromWallet === "Cash" || t.toWallet === "Cash") && t.date <= TODAY);
    expect(words.startsWith(`**You use Cash the most: ${cash.length} entries so far in 2026.**`)).toBe(true);
    expect(words).toContain(`| Cash | ${cash.length} |`);
  });
});

describe("the first and the second, of the accounts just listed", () => {
  const LISTED = "Your wallets hold ₱4,000.00.\n- **Cash:** ₱500.00\n- **Wallet A:** ₱2,500.00\n- **Wallet B:** ₱1,000.00";
  const names = [...LISTS.wallets, ...LISTS.savings];
  it("are those accounts, in that order", () => {
    expect(placesAsNames("transfer 500 from the first to the second", LISTED, names)).toBe("transfer 500 from Cash to Wallet A");
    expect(placesAsNames("how much is in the last one", LISTED, names)).toBe("how much is in Wallet B");
    expect(placesAsNames("move 200 from the 2nd wallet into the third today", LISTED, names)).toBe("move 200 from Wallet A into Wallet B today");
  });
  it("are left alone with no such list, or when a day or a week is meant", () => {
    expect(placesAsNames("transfer 500 from the first to the second", "Food came to ₱300.00.", names)).toBe("transfer 500 from the first to the second");
    expect(placesAsNames("how much did i spend in the first week", LISTED, names)).toBe("how much did i spend in the first week");
    expect(placesAsNames("paid on the first", LISTED, names)).toBe("paid on the first");
    expect(placesAsNames("transfer 500 from the fifth to the second", LISTED, names)).toBe("transfer 500 from the fifth to Wallet A");
  });
});
