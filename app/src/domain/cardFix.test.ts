import { describe, expect, it } from "vitest";
import { amend } from "./capture";
import { accountDenied, changesSide, onlyAChange } from "./cardFix";
import { emptyDraft, type Draft } from "./entry";
import { LISTS, TODAY } from "./smallLedger.testkit";

const ACCOUNTS = [...LISTS.wallets, ...LISTS.savings];
const lunch: Draft = { ...emptyDraft(TODAY), flow: "Spending", category: "Spending", item: "Food", description: "lunch", amount: 12000, fromWallet: "Cash" };
const moved: Draft = { ...emptyDraft(TODAY), flow: "Transfer", category: "Transfer", amount: 50000, fromWallet: "Cash", toWallet: "Wallet A" };
const pay: Draft = { ...emptyDraft(TODAY), flow: "Revenue", category: "Revenue", item: "Salary", amount: 900000, toWallet: "Wallet B" };

const after = (draft: Draft, said: string) => {
  const got = amend(draft, said, LISTS, TODAY);
  return got ? `${got.draft.flow} ${(got.draft.amount ?? 0) / 100} ${got.draft.fromWallet}>${got.draft.toWallet} ${got.draft.item} ${got.draft.fee / 100} ${got.draft.date.slice(5)}`.replace(/\s+/g, " ") : null;
};

describe("everything a reply says is put on the card, not the first thing alone", () => {
  it("takes the figure, the account and the day together", () => {
    expect(after(lunch, "make it 150 from wallet a yesterday")).toBe("Spending 150 Wallet A> Food 0 08-28");
    expect(after(lunch, "it was 150 on aug 12 from wallet b")).toBe("Spending 150 Wallet B> Food 0 08-12");
    expect(after(lunch, "transport from wallet a yesterday")).toBe("Spending 120 Wallet A> Transport 0 08-28");
    expect(after(lunch, "15 fee and from wallet b")).toBe("Spending 120 Wallet B> Food 15 08-29");
    expect(after(pay, "9500 into cash")).toBe("Revenue 9500 >Cash Salary 0 08-29");
  });

  it("adds to the figure and takes from it, and never takes a count for money", () => {
    expect(after(lunch, "add 20")).toBe("Spending 140 Cash> Food 0 08-29");
    expect(after(lunch, "less 20")).toBe("Spending 100 Cash> Food 0 08-29");
    expect(after(lunch, "50 more")).toBe("Spending 170 Cash> Food 0 08-29");
    expect(after(lunch, "double it")).toBe("Spending 240 Cash> Food 0 08-29");
    expect(after(lunch, "half of it")).toBe("Spending 60 Cash> Food 0 08-29");
    expect(after(lunch, "from 120 to 150")).toBe("Spending 150 Cash> Food 0 08-29");
    expect(after(lunch, "2 of them")).toBeNull();
    expect(after(lunch, "minus 500")).not.toBe("Spending -380 Cash> Food 0 08-29");
  });
});

describe("the sides of a transfer", () => {
  it("puts where it went apart from where it came from", () => {
    expect(after(moved, "to wallet b")).toBe("Transfer 500 Cash>Wallet B 0 08-29");
    expect(after(moved, "from wallet b")).toBe("Transfer 500 Wallet B>Wallet A 0 08-29");
    expect(after(moved, "600 to savings bank")).toBe("Transfer 600 Cash>Savings Bank 0 08-29");
    expect(after(moved, "from wallet a to cash")).toBe("Transfer 500 Wallet A>Cash 0 08-29");
    expect(after(moved, "wallet b not wallet a")).toBe("Transfer 500 Cash>Wallet B 0 08-29");
    expect(after(moved, "it was from wallet b not cash")).toBe("Transfer 500 Wallet B>Wallet A 0 08-29");
  });

  it("turns it around, and never leaves one account on both sides", () => {
    for (const said of ["the other way around", "reverse it", "swap them", "to cash"]) expect(after(moved, said), said).toBe("Transfer 500 Wallet A>Cash 0 08-29");
  });

  it("changes one kind of entry into the other when it is said to be", () => {
    expect(after(lunch, "it was a transfer to wallet b")).toBe("Transfer 120 Cash>Wallet B 0 08-29");
    expect(after(moved, "it was spent on gas")).toBe("Spending 500 Cash> Gas 0 08-29");
    expect(after(moved, "gas")).toBe("Transfer 500 Cash>Wallet A 0 08-29");
    expect(amend(moved, "its for gas", LISTS, TODAY)?.what).toContain('say "it was spent on Gas"');
    expect(changesSide(moved, "its for gas", LISTS)).toBe(true);
    expect(changesSide(lunch, "its for gas", LISTS)).toBe(false);
    expect(after(pay, "it was spent on food")).toBe("Spending 9000 Wallet B> Food 0 08-29");
    expect(after(lunch, "it was income from salary")).toBe("Revenue 120 >Cash Salary 0 08-29");
    expect(amend(pay, "food", LISTS, TODAY)?.what).toMatch(/^Food is for money spent/);
    expect(amend(lunch, "salary", LISTS, TODAY)?.what).toMatch(/^Salary is for money that came in/);
  });

  it("moves a card to the bills by the bill's name", () => {
    expect(amend(lunch, "it was water", LISTS, TODAY)?.draft).toMatchObject({ category: "Bills", item: "Water", amount: 12000 });
  });

  it("puts no fee on money that came in", () => {
    expect(after(pay, "fee 15")).toBe("Revenue 9000 >Wallet B Salary 0 08-29");
    expect(amend(pay, "fee 15", LISTS, TODAY)?.what).toMatch(/^Money that came in has no fee/);
  });
});

describe("words that can only change the card on screen", () => {
  it("knows them from another entry", () => {
    for (const said of ["add 20", "plus 50", "minus 20", "double it", "half", "the other way around", "swap them", "fee 15", "no fee", "not wallet b, cash", "wallet b not cash", "it was a transfer to wallet b"]) {
      expect(onlyAChange(said, ACCOUNTS), said).toBe(true);
    }
    for (const said of ["add 50 load", "150 transport wallet b", "600 to savings bank", "add 20 to my food budget", "lunch 95", "not the coffee, the lunch", "how much is half", "add a note"]) {
      expect(onlyAChange(said, ACCOUNTS), said).toBe(false);
    }
  });

  it("names the account it was not", () => {
    expect(accountDenied("not cash, wallet b", ACCOUNTS)).toBe("Cash");
    expect(accountDenied("wallet b", ACCOUNTS)).toBe("");
  });
});
