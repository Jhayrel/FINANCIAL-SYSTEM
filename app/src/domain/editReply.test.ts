import { describe, expect, it } from "vitest";
import { amend } from "./capture";
import { changeRow, changeWords, planEdit, readEditAsk } from "./chatChanges";
import { describedReply, editAsks, feeReply, fieldWords, readBareEdit, readCardClear, readCardField, readFieldAsk } from "./editReply";
import { emptyDraft } from "./entry";
import { detectRecall } from "./recall";
import { readRowFix } from "./rowFix";
import { DEBTS, LISTS, ROWS, TODAY } from "./smallLedger.testkit";
import type { Transaction } from "./types";
import { onlyPutsRight } from "./waitingCard";

describe("an edit with nothing said of what it becomes (23 December 2026)", () => {
  it("names the entry and what of it is to change", () => {
    for (const [s, want] of [
      ["change the date of my last entry", { record: null, about: "", field: "date" }],
      ["can i change the date of my last entry?", { record: null, about: "", field: "date" }],
      ["edit my last food entry", { record: null, about: "food", field: null }],
      ["i want to edit the latest entry please", { record: null, about: "", field: null }],
      ["change the amount of my last self care entry", { record: null, about: "self care", field: "amount" }],
      ["can you fix the wallet of the last transaction", { record: null, about: "", field: "account" }],
      ["change the category of #0045", { record: 45, about: "", field: "category" }],
      ["the date on #0045 is wrong", { record: 45, about: "", field: "date" }],
      ["update the notes for entry #45", { record: 45, about: "", field: "description" }],
      ["change the fee of the last transfer entry", { record: null, about: "transfer", field: "fee" }],
    ] as const) expect([s, readBareEdit(s)]).toEqual([s, want]);
  });

  it("anything that says the new value, or is about something else, is not one", () => {
    for (const s of ["change the date of my last entry to yesterday", "change my last entry to 250", "edit #0045", "edit last month's entry", "change my last budget entry", "change my budget", "delete my last entry", "edit the food category", "change the last two entries"]) expect([s, readBareEdit(s)]).toEqual([s, null]);
  });

  it("asks one thing, with what it is now", () => {
    const row = ROWS.find((r) => r.type === "Spending")!;
    expect(editAsks("date", row)).toMatch(/^It is dated .* What should the date be\?/);
    expect(editAsks("amount", row)).toContain("What should the amount be?");
    expect(editAsks("fee", { ...row, fee: 0 })).toMatch(/^It has no fee now\./);
    expect(editAsks("fee", { ...row, type: "Revenue" })).toMatch(/carries a fee/);
    expect(editAsks("category", { ...row, type: "Transfer" })).toBe("It is a transfer, so it has no category to change.");
    for (const f of ["date", "amount", "fee", "account", "category", "description"] as const) expect(editAsks(f, row).match(/\?/g)).toHaveLength(1);
  });

  it("reads a description and a fee said back", () => {
    expect(describedReply("lunch with ana")).toBe("lunch with ana");
    expect(describedReply('it should say "bus to school"')).toBe("bus to school");
    expect(describedReply("change it to bus to school")).toBe("bus to school");
    for (const s of ["show it", "how much is left?", "lunch 120 from cash", "delete #0045"]) expect([s, describedReply(s)]).toEqual([s, null]);
    expect([feeReply("15"), feeReply("₱1,015.50"), feeReply("no fee"), feeReply("15 pesos fee"), feeReply("make it 0"), feeReply("lunch 15")]).toEqual([1500, 101550, 0, 1500, 0, null]);
  });
});

describe("a fee is changed as a fee (23 December 2026)", () => {
  const spent = ROWS.find((r) => r.type === "Spending" && r.fee === 0)!;
  const no = `#${String(spent.recordNumber).padStart(4, "0")}`;
  it("never as the amount", () => {
    for (const s of [`change the fee of ${no} to 15`, `the fee of ${no} should be 15`, `add a 15 fee to ${no}`, `${no} had a 15 fee`, `put a fee of 15 on ${no}`]) {
      const ask = readEditAsk(s, LISTS, TODAY);
      expect([s, ask]).toEqual([s, { target: no, all: false, change: { fee: 1500 } }]);
      const plan = planEdit(ask!, ROWS, LISTS, DEBTS, TODAY);
      expect(plan.rows[0]?.after).toMatchObject({ amount: spent.amount, fee: 1500, total: spent.amount + 1500 });
    }
    expect(readEditAsk(`remove the fee of ${no}`, LISTS, TODAY)?.change).toEqual({ fee: 0 });
    expect(readEditAsk(`change the fee of my last transfer to 15`, LISTS, TODAY)?.change).toEqual({ fee: 1500 });
    // With no saved entry named, it is a new one.
    expect(readEditAsk("transfer 500 from Cash to Wallet B with a 15 fee", LISTS, TODAY)?.change.fee).toBeUndefined();
  });

  it("and taking one off is never taking the entry off", () => {
    for (const s of ["remove the fee of #0045", "delete the note on #0045", "take off the transaction fee from my last transfer", "clear the description of it"]) expect([s, detectRecall(s)]).toEqual([s, null]);
    for (const s of ["delete #0045", "remove the food with a fee", "delete my last transfer"]) expect([s, detectRecall(s)?.action]).toEqual([s, "bin"]);
  });

  it("files a transfer by whether it carries one", () => {
    const moved = { ...spent, id: "tr", type: "Transfer", category: "", item: "", fromWallet: "Cash", toWallet: "Wallet B", description: "" } as Transaction;
    const with15 = changeRow(moved, { fee: 1500 }, [...ROWS, moved], LISTS, DEBTS) as Transaction;
    expect(with15).toMatchObject({ category: "Spending", item: "Transaction Fee", total: moved.amount + 1500 });
    expect(changeWords({ before: moved, after: with15 })).not.toContain("Transaction Fee");
    expect(changeRow(with15, { fee: 0 }, [...ROWS, with15], LISTS, DEBTS)).toMatchObject({ category: "", item: "", total: moved.amount });
    expect(changeRow({ ...spent, type: "Revenue" } as Transaction, { fee: 1500 }, ROWS, LISTS, DEBTS)).toHaveProperty("reason");
  });
});

describe("a day is never read as money (23 December 2026)", () => {
  const card = { ...emptyDraft(TODAY), flow: "Spending" as const, amount: 20_800, fromWallet: "Wallet A", item: "Food" };
  const after = (s: string) => {
    const got = amend(card, s, LISTS, TODAY)?.draft;
    return [got?.date, got?.amount, got?.fromWallet];
  };
  it("on an open card, by month and day, either way round, with its year or without", () => {
    for (const s of ["august 12", "aug 12", "12 august", "make it august 12", "change the date to august 12", "it was on aug 12", "date is august 12", "on the 12th of august", "august 12, 2026"]) expect([s, after(s)]).toEqual([s, ["2026-08-12", 20_800, "Wallet A"]]);
    expect(after("august 12, 2025")).toEqual(["2025-08-12", 20_800, "Wallet A"]);
    expect(after("dec 14")).toEqual(["2025-12-14", 20_800, "Wallet A"]);
    expect(after("the date is august 20 not 22")).toEqual(["2026-08-20", 20_800, "Wallet A"]);
    expect(after("make it may 5")).toEqual(["2026-05-05", 20_800, "Wallet A"]);
  });

  it("and a figure or an account beside the day is taken too", () => {
    expect(after("200 on august 12")).toEqual(["2026-08-12", 20_000, "Wallet A"]);
    expect(after("150 yesterday")).toEqual(["2026-08-28", 15_000, "Wallet A"]);
    expect(after("from cash yesterday")).toEqual(["2026-08-28", 20_800, "Cash"]);
    expect(after("make it 150")).toEqual([TODAY, 15_000, "Wallet A"]);
    expect(after("may 500")).toEqual([TODAY, 50_000, "Wallet A"]);
  });

  it("is a change on its own under a card", () => {
    for (const s of ["august 12", "12 august", "make it august 12", "2026-08-12", "08/12/2026", "the 12th of august", "make it may 5"]) expect([s, onlyPutsRight(s, { wallets: LISTS.wallets, names: ["Food"], asOf: TODAY })]).toEqual([s, true]);
  });

  it("and the entry named between date and to is the one changed", () => {
    expect(readEditAsk("change the date of #0045 to yesterday", LISTS, TODAY)).toEqual({ target: "#0045", all: false, change: { date: "2026-08-28" } });
    expect(readEditAsk("change the date of my last food entry to august 12", LISTS, TODAY)).toEqual({ target: "last food", all: false, change: { date: "2026-08-12" } });
    expect(readEditAsk("change the date to yesterday", LISTS, TODAY)?.target).toBe("that");
    // Said in January, December is last month's.
    expect(readEditAsk("change the date of #0045 to december 14", LISTS, "2027-01-05")?.change).toEqual({ date: "2026-12-14" });
  });
});

describe("one thing of an entry, asked for or taken off (23 December 2026)", () => {
  const spent = { ...ROWS.find((r) => r.type === "Spending")!, recordNumber: 45, item: "Food", amount: 12_000, fee: 0, total: 12_000, date: "2026-08-20", fromWallet: "Cash", description: "" } as Transaction;
  it("is said from the entry", () => {
    expect(readFieldAsk("what is the fee of #0045?")).toEqual({ record: 45, about: "", field: "fee" });
    expect(readFieldAsk("what was the date of my last food entry")).toEqual({ record: null, about: "food", field: "date" });
    for (const s of ["what is the total of food this month", "how much was the fee last month", "what is the date", "what is my last budget"]) expect([s, readFieldAsk(s)]).toEqual([s, null]);
    expect(fieldWords("fee", spent)).toBe("#0045, Food ₱120.00, has **no fee**.");
    expect(fieldWords("fee", { ...spent, fee: 1500 })).toBe("#0045, Food ₱120.00, has a fee of **₱15.00**, so ₱135.00 in all.");
    expect(fieldWords("account", spent)).toBe("#0045, Food ₱120.00, came out of **Cash**.");
    expect(fieldWords("date", { ...spent, coversTo: "2026-08-22" })).toContain("**August 20, 2026** to **August 22, 2026**");
    expect(fieldWords("category", spent)).toBe("#0045, ₱120.00 on August 20, 2026, is under **Food**.");
  });

  it("a description is taken off, never the entry", () => {
    expect(readEditAsk("delete the note on #0045", LISTS, TODAY)).toEqual({ target: "#0045", all: false, change: { description: "" } });
    expect(readEditAsk("clear the description of my last entry", LISTS, TODAY)).toEqual({ target: "last", all: false, change: { description: "" } });
    const noted = { ...spent, description: "snacks" };
    expect(changeWords({ before: noted, after: changeRow(noted, { description: "" }, [noted], LISTS, DEBTS) as Transaction })).toBe('"snacks" taken off');
    expect(changeRow(spent, { description: "" }, [spent], LISTS, DEBTS)).toEqual({ reason: "It has no description to take off." });
    expect(changeRow(spent, { fee: 0 }, [spent], LISTS, DEBTS)).toEqual({ reason: "It has no fee to take off." });
  });

  it("and naming the part with nothing said of it is no change", () => {
    expect(readRowFix("change the description of #0045", [spent], LISTS, TODAY)).toBeNull();
    expect(readRowFix("#0045 description lunch with ana", [spent], LISTS, TODAY)?.change).toEqual({ description: "lunch with ana" });
  });

  it("one that covers several days has its days chosen in the form", () => {
    const long = { ...spent, coversTo: "2026-08-22" };
    expect(changeRow(long, { date: "2026-08-12" }, [long], LISTS, DEBTS)).toEqual({ reason: "It covers August 20, 2026 to August 22, 2026, so choose its days in the form." });
  });
});

describe("an open card asked to change, with nothing said of what it becomes (23 December 2026)", () => {
  it("knows what of it, by verb or by what is wrong with it", () => {
    for (const [s, want] of [
      ["change the date", "date"],
      ["edit the amount please", "amount"],
      ["wrong date", "date"],
      ["that's the wrong amount", "amount"],
      ["the fee is wrong", "fee"],
      ["change the category", "category"],
      ["change its description", "description"],
      ["change the account of it", "account"],
      ["can you change the wallet", "account"],
      ["change the date of the last entry", "date"],
    ] as const) expect([s, readCardField(s)]).toEqual([s, want]);
    for (const s of ["change the date to yesterday", "change it", "change the date of #0045", "change the date of my food entry", "the date", "change the budget", "add a category", "change the category names"]) expect([s, readCardField(s)]).toEqual([s, null]);
  });

  it("and what of it is to be blank", () => {
    expect(readCardClear("remove the fee")).toBe("fee");
    expect(readCardClear("delete the note")).toBe("description");
    for (const s of ["remove the food", "remove the date", "remove the fee of #0045", "delete it"]) expect([s, readCardClear(s)]).toEqual([s, null]);
  });
});

describe("an entry put somewhere else, said any way (23 December 2026)", () => {
  const to = (s: string) => {
    const ask = readEditAsk(s, LISTS, TODAY);
    return ask ? [ask.target, ask.change.item ?? ask.change.wallet?.to] : null;
  };
  it("is the change it says", () => {
    for (const s of ["put it under transport", "file it as transport", "categorize this one as transport", "tag it as transport please", "it belongs to transport", "it should go under transport", "move it to transport", "no, put that under transport"]) expect([s, to(s)]).toEqual([s, ["that", "Transport"]]);
    for (const s of ["put #0045 under food", "#0045 belongs to food", "#0045 is food", "entry #0045 should be under food", "reclassify #0045 as food"]) expect([s, to(s)]).toEqual([s, ["#0045", "Food"]]);
    expect(to("put it on wallet b")).toEqual(["that", "Wallet B"]);
    expect(to("put the last food entry under transport")).toEqual(["last food", "Transport"]);
  });

  it("and money or a place is not a category", () => {
    for (const s of ["put 500 in savings bank", "put it in savings bank", "put it in the bin", "put it in the planner", "put 500 under food", "mark it as paid", "it is food", "#0045 is wrong", "put it under snacks", "it was for transport"]) expect([s, to(s)]).toEqual([s, null]);
  });
});
