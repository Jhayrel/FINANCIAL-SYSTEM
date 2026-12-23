import { describe, expect, it } from "vitest";
import { betweenAccounts, movesApart, saidAsTransfer } from "./betweenAccounts";
import { readEntry, readParts, splitEntries } from "./readEntry";
import { LISTS, ROWS, TODAY } from "./smallLedger.testkit";

const ACCOUNTS = [...LISTS.wallets, ...LISTS.savings];

/** Every entry in a message: which way, how much, from, to, fee, day. */
const read = (text: string): string[] => {
  const parts = splitEntries(text, LISTS);
  const reads = parts.length > 1 ? readParts(parts, ROWS, LISTS, TODAY) : [readEntry(text, ROWS, LISTS, TODAY)];
  return reads.map(({ draft: d }) => `${d.flow} ${(d.amount ?? 0) / 100} ${d.fromWallet}>${d.toWallet}${d.item ? ` ${d.item}` : ""}${d.fee ? ` fee ${d.fee / 100}` : ""}${d.date === TODAY ? "" : ` ${d.date.slice(5)}`}`);
};

describe("money between two of their accounts needs no verb (23 December 2026)", () => {
  it("is a transfer, whichever way it is typed", () => {
    for (const s of ["500 from cash to wallet a", "500 cash to wallet a", "cash to wallet a 500", "500 to wallet a from cash", "cash > wallet a 500", "cash -> wallet a 500 pesos", "500 from my cash to my wallet a please", "500 cash to wallet a for the trip"]) {
      expect([s, read(s)]).toEqual([s, ["Transfer 500 Cash>Wallet A"]]);
    }
    expect(read("1000 wallet a to savings bank fee 15")).toEqual(["Transfer 1000 Wallet A>Savings Bank fee 15"]);
    expect(read("wallet a to wallet b 300 with a 15 fee yesterday")).toEqual(["Transfer 300 Wallet A>Wallet B fee 15 08-28"]);
    expect(read("300 wallet a to wallet b on aug 12")).toEqual(["Transfer 300 Wallet A>Wallet B 08-12"]);
    // Put in savings, with where it came from still to say.
    expect(read("500 to savings bank")).toEqual(["Transfer 500 >Savings Bank"]);
  });

  it("and anything else said is not read as one", () => {
    for (const s of ["500 to wallet a", "500 cash to cash", "500 wallet a to ana", "cash to wallet a", "wallet a to wallet b 300?", "500 for lunch from cash", "300 wallet a to wallet b by mistake", "500 cash to wallet a 200"]) {
      expect([s, betweenAccounts(s, ACCOUNTS)]).toEqual([s, null]);
    }
    expect(saidAsTransfer("transfer 500 cash to wallet a", ACCOUNTS)).toBeNull();
    expect(betweenAccounts("500 cash to wallet a", [])).toBeNull();
  });
});

describe("a transfer among other entries keeps its own accounts (23 December 2026)", () => {
  it("beside a purchase, either way round", () => {
    expect(read("lunch 120 cash and 500 wallet a to wallet b")).toEqual(["Spending 120 Cash> Food", "Transfer 500 Wallet A>Wallet B"]);
    expect(read("500 cash to wallet a then lunch 120 from wallet a")).toEqual(["Transfer 500 Cash>Wallet A", "Spending 120 Wallet A> Food"]);
    expect(read("transfer 500 from cash to wallet a and lunch 120 cash")).toEqual(["Transfer 500 Cash>Wallet A", "Spending 120 Cash> Food"]);
    expect(read("cash to wallet a 500\nlunch 120 cash\nwallet a to wallet b 300")).toEqual(["Transfer 500 Cash>Wallet A", "Spending 120 Cash> Food", "Transfer 300 Wallet A>Wallet B"]);
  });

  it("with its fee, and with a day said once for all of them", () => {
    expect(read("withdrew 1000 from wallet a, 15 fee, then lunch 120 cash")).toEqual(["Transfer 1000 Wallet A>Cash fee 15", "Spending 120 Cash> Food"]);
    expect(read("cash to wallet a 500, wallet a to wallet b 400, wallet b to savings bank 300 all yesterday")).toEqual(["Transfer 500 Cash>Wallet A 08-28", "Transfer 400 Wallet A>Wallet B 08-28", "Transfer 300 Wallet B>Savings Bank 08-28"]);
  });

  it("the next one is out of the same account when it says only where to", () => {
    expect(read("500 cash to wallet a and 300 to wallet b")).toEqual(["Transfer 500 Cash>Wallet A", "Transfer 300 Cash>Wallet B"]);
    expect(read("salary 9000 wallet b then 2000 to savings bank")).toEqual(["Revenue 9000 >Wallet B Salary", "Transfer 2000 Wallet B>Savings Bank"]);
    expect(read("withdrew 1000 wallet a and 2000 wallet b")).toEqual(["Transfer 1000 Wallet A>Cash", "Transfer 2000 Wallet B>Cash"]);
  });

  it("a thing bought after a withdrawal is not withdrawn", () => {
    expect(read("withdrew 500 from wallet a and 120 for lunch from cash")).toEqual(["Transfer 500 Wallet A>Cash", "Spending 120 Cash> Food"]);
  });

  it("nothing is cut when there is no transfer, or a part cannot stand alone", () => {
    expect(movesApart("lunch 120 cash and dinner 200 wallet a", ACCOUNTS, () => "")).toBeNull();
    expect(movesApart("500 cash to wallet a and wallet b", ACCOUNTS, () => "")).toBeNull();
    expect(read("paid 300 wallet a and 200 cash for shoes")).toHaveLength(2);
  });
});

describe("the account at the end is not lent to a part that has its own (23 December 2026)", () => {
  it("money that came in stays where it was said to come in", () => {
    expect(read("I earned 2000 in cash and paid 500 for lunch using wallet b")).toEqual(["Revenue 2000 >Cash", "Spending 500 Wallet B> Food"]);
    // Nothing said where it came in, so nothing is made up from how the lunch was paid.
    expect(read("I earned 2000 and paid 500 for lunch using wallet b")).toEqual(["Revenue 2000 >", "Spending 500 Wallet B> Food"]);
    expect(read("paid 100 for food and 200 for gas using wallet a")).toEqual(["Spending 100 Wallet A> Food", "Spending 200 Wallet A> Gas"]);
  });
});

describe("where it was bought is not what was bought (23 December 2026)", () => {
  it("a place with a kind's name in it gives way to the thing", () => {
    expect(read("coffee beside the gas station 95 cash")).toEqual(["Spending 95 Cash> Food"]);
    expect(read("paid 200 at the repairs shop for food from cash")).toEqual(["Spending 200 Cash> Food"]);
    expect(read("120 food near the gas station from cash")).toEqual(["Spending 120 Cash> Food"]);
  });
  it("and says the kind when nothing else does, or when it is what they call it", () => {
    expect(read("paid 500 at the gas station from cash")).toEqual(["Spending 500 Cash> Gas"]);
    expect(read("spent 106 in food from cash")).toEqual(["Spending 106 Cash> Food"]);
    expect(read("gas at the station near food park 300 cash")).toEqual(["Spending 300 Cash> Gas"]);
  });
});
