/** The ledger listed in the chat, on invented data. */
import { describe, expect, it } from "vitest";
import { lastCount, listAnswer, pickedRows, readListAsk, readPick, readWholeSet, recordNumbersIn, rowsIn, saysNewest, sumsOf } from "./ledgerList";
import { readRecordsShown } from "./ledgerSearch";
import { readSizeAsk, sizeEntry } from "./sizeAsk";
import type { ReferenceLists, Transaction } from "./types";

const lists: ReferenceLists = {
  wallets: ["Cash", "Wallet B"],
  savings: ["Rainy Day"],
  bills: ["Water"],
  subscriptions: ["Netflix"],
  revenueCategories: ["Salary"],
  spendingTypes: [{ name: "Food" }, { name: "Transport" }, { name: "Pets" }] as unknown as ReferenceLists["spendingTypes"],
};
const asOf = "2026-08-29";
let n = 0;
const row = (over: Partial<Transaction>): Transaction => {
  n += 1;
  const amount = over.amount ?? 10000;
  return { id: `t${n}`, recordNumber: n, date: "2026-08-01", type: "Spending", fromWallet: "Cash", toWallet: "", category: "Spending", item: "Food", description: "", amount, fee: 0, total: amount, notes: "", status: "Paid", ...over };
};
const rows: Transaction[] = [
  row({ date: "2026-07-10", item: "Transport", description: "bus", amount: 5000 }),
  row({ date: "2026-07-20", description: "noodles", amount: 25000 }),
  row({ date: "2026-08-02", description: "rice", amount: 12000 }),
  row({ date: "2026-08-04", type: "Transfer", fromWallet: "Cash", toWallet: "Rainy Day", item: "", category: "", amount: 50000 }),
  row({ date: "2026-08-15", type: "Revenue", fromWallet: "", toWallet: "Wallet B", item: "Salary", category: "Revenue", amount: 900000 }),
  row({ date: "2026-08-16", item: "Pets", amount: 30000 }),
];
const list = (said: string): string => {
  const ask = readListAsk(said, lists, asOf);
  return ask ? listAnswer(ask, rows).words : "not read";
};
const numbers = (said: string): number[] => [...list(said).matchAll(/^- #(\d{4})/gm)].map((m) => Number(m[1]));

describe("one entry named by its size, to be changed", () => {
  it.each([
    ["delete my biggest expense this month", "delete", 6],
    ["show my biggest expense this month and delete it", "delete", 6],
    ["show me my cheapest purchase this month, then edit it", "edit", 3],
    ["remove the largest transaction in august", "delete", 5],
    ["edit my biggest expense last month", "edit", 2],
  ])("%s", (said, act, number) => {
    const ask = readSizeAsk(said);
    expect([ask?.act, ask ? sizeEntry(ask, rows, lists, asOf)?.recordNumber : null]).toEqual([act, number]);
  });

  it("is a question without a word that changes it", () => {
    for (const said of ["show my biggest expense this month", "what is my biggest expense", "delete my biggest food entries", "cut my biggest expense"]) expect([said, readSizeAsk(said)]).toEqual([said, null]);
  });
});

describe("entries listed as asked", () => {
  it.each([
    ["show me my last 3 entries", [6, 5, 4]],
    ["my last two entries", [6, 5]],
    ["list all transfers this month", [4]],
    ["show food entries this month", [3]],
    ["show the transport entries in July", [1]],
    ["show everything over 200", [6, 5, 4, 2]],
    ["show entries between aug 10 and aug 20", [6, 5]],
    ["show entries between 100 and 300", [6, 3, 2]],
    ["show my cheapest food", [3]],
    ["show entries with no description", [6, 5, 4]],
    ["show the 2 biggest purchases", [6, 2]],
    ["top 2 purchases", [6, 2]],
    ["show me my biggest food", [2]],
    ["show me food and pets this month", [6, 3]],
    ["ano yung mga huling entry ko", [6, 5, 4, 3, 2]],
  ])("%s", (said, want) => expect(numbers(said)).toEqual(want));

  it("counts, with each kind apart", () => {
    const words = list("how many entries do I have this month");
    expect(words).toMatch(/\*\*4 entries in August 2026/);
    expect(words).toMatch(/Spending: 2/);
  });

  it("says when there are none, and shows the nearest", () => {
    expect(list("show pets entries in July")).toMatch(/There are no Pets entries in July 2026\.[^]*#0006/);
  });

  it.each([
    "show my spending this month",
    "chart my food this month",
    "show entries about noodles",
    "show my budget",
    "show me everything",
    "list my unpaid bills",
    "food 150 cash",
    "delete all entries in July",
    "why did I spend more this month",
    "compare my food entries this month to last month",
  ])("leaves alone: %s", (said) => expect(readListAsk(said, lists, asOf)).toBeNull());
});

describe("how many of the newest", () => {
  it.each([["delete the last 3 entries", 3], ["my two latest", 2], ["yung huling dalawang entry", 2], ["the last 3 days", null], ["the last entry", null]])("%s", (said, want) => expect(lastCount(said)).toBe(want));
  it.each([["delete the last one", true], ["my latest food", true], ["delete all food entries last month", false], ["delete the food last friday", false], ["what I spent last weekend", false]])("%s", (said, want) => expect(saysNewest(said)).toBe(want));
});

describe("a whole set to delete", () => {
  it("is every entry of it", () => {
    const set = readWholeSet("delete all entries in July", lists, asOf);
    expect(set && rowsIn(set, rows).map((t) => t.recordNumber)).toEqual([1, 2]);
  });
  it("is read the same to restore one", () => expect(readWholeSet("restore all july entries", lists, asOf)).toMatchObject({ from: "2026-07-01", to: "2026-07-31" }));
  it.each(["delete everything", "restore everything", "delete all", "delete the last 3 entries", "delete #0045", "delete all food about noodles"])("is not: %s", (said) => expect(readWholeSet(said, lists, asOf)).toBeNull());
});

describe("one picked by its size or its age", () => {
  const pick = (said: string): number[] | null => {
    const ask = readPick(said, lists, asOf);
    return ask && pickedRows(ask, rows).map((t) => t.recordNumber);
  };
  it.each([
    ["delete the cheapest food", [3]],
    ["edit the biggest expense in July", [2]],
    ["remove my first entry", [1]],
    ["delete the 2 smallest entries", [1, 3]],
    ["delete my last entry", null],
    ["delete the food", null],
    ["show the cheapest food", null],
  ])("%s", (said, want) => expect(pick(said)).toEqual(want));
});

describe("record numbers", () => {
  it.each([
    ["remove entry 40 and 41", [40, 41]],
    ["delete #0045, #0046", [45, 46]],
    ["show entries 40, 41 and 42", [40, 41, 42]],
    ["delete the 150 food", []],
    ["delete entry 150 food yesterday", []],
  ])("%s", (said, want) => expect(recordNumbersIn(said)).toEqual(want));
  it.each([["show me entry 40", [40]], ["what was #0045", [45]], ["how much did I spend on #0045", [45]], ["open 0238, 0231 the data", [238, 231]], ["show 3", null], ["what was #0045 for in my budget", null]])("shown: %s", (said, want) => expect(readRecordsShown(said)).toEqual(want));
});

/** Said the short way: the period as an owner, no verb, or only what is wrong with them (23 December 2026 sweep). */
describe("a list with its period said as an owner, or with no verb", () => {
  it.each(["show last month's food entries", "last month's food entries", "food entries last month", "last months food entries", "my food entries in july", "july\u2019s food entries"])("lists July's food for: %s", (said) => expect(numbers(said)).toEqual([2]));
  it("lists a kind of movement in a period, and an account's", () => {
    expect(numbers("this month's transfers")).toEqual([4]);
    expect(numbers("transfers from Cash")).toEqual([4]);
    expect(list("yesterday's entries")).toContain("no entries yesterday");
  });
  it("lists the entries said to be wrong, so the one can be pressed", () => expect(numbers("my food entries are wrong")).toEqual([3, 2]));
  it.each(["add food entries", "i made 3 entries", "no entries today", "new entries", "my entries", "that entry is wrong", "transfers"])("lists nothing for: %s", (said) => expect(readListAsk(said, lists, asOf)).toBeNull());
  it("gives the newest of one kind of movement", () => {
    expect(numbers("my last purchase")).toEqual([6]);
    expect(numbers("last food entry")).toEqual([3]);
    expect(numbers("show my last transfers")).toEqual([4]);
  });
});

describe("may I see my entries (23 December 2026)", () => {
  it("is the same list as show me my entries", () => {
    const list = readListAsk("show my food entries", lists, asOf);
    expect(list).not.toBeNull();
    for (const said of ["can i see my food entries", "could I view my food entries?", "let me see my food entries", "i want to see my food entries", "can you please show my food entries"]) expect([said, readListAsk(said, lists, asOf)]).toEqual([said, list]);
  });

  it("and other things asked to be seen are not lists", () => {
    for (const said of ["can i see how much i spent on food", "can i see my budget", "let me see"]) expect([said, readListAsk(said, lists, asOf)]).toEqual([said, null]);
  });
});

describe("what a list comes to", () => {
  it("says which entries its total leaves out", () => {
    const old = { category: "" as never, item: "Food", description: "Out of Cash, not recorded what for" };
    const some = [row({ item: "Food", category: "Spending" }), row(old), row(old)];
    expect(sumsOf(some)).toContain("over 1 of them, with 2 left out");
    expect(sumsOf([row(old)])).toContain("nothing counted as spent: 1 is an old record");
    expect(sumsOf([row({ item: "Food", category: "Spending" })])).not.toContain("left out");
  });
});
