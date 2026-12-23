/**
 * Bills said in the chat: several at once, and by their place in a list.
 *
 * Every case is one that was typed in the chat with invented bills and went
 * wrong, or one beside it that must not be taken for a bill.
 */
import { describe, expect, it } from "vitest";

import { billsAnswer, readBillsAsk } from "./billsAsk";
import { allBillsAhead, billBesideEntry, billsAhead, billsExcept, billsListed, billsPaidIn, billsTalk, coversBills, type KnownBill } from "./billsTalk";
import { formatMoney } from "./money";
import { LISTS, ROWS, TODAY } from "./smallLedger.testkit";

const names = ["Netflix", "Water", "Home Internet", "Phone Plan"];
const lists = { names, accounts: ["Cash", "Wallet A", "Wallet B"], asOf: "2026-09-05" };

describe("several bills paid in one message", () => {
  it("reads each of them, in the order said", () => {
    expect(billsPaidIn("paid netflix and water", lists)).toEqual({ items: ["Netflix", "Water"], tail: "" });
    expect(billsPaidIn("Pay Water, Netflix and Home Internet", lists)?.items).toEqual(["Water", "Netflix", "Home Internet"]);
    expect(billsPaidIn("i paid my water bill and paid the internet", lists)?.items).toEqual(["Water", "Home Internet"]);
  });

  it("keeps the account and the day for every card", () => {
    expect(billsPaidIn("paid my netflix and water yesterday from wallet a", lists)).toEqual({ items: ["Netflix", "Water"], tail: "yesterday from wallet a" });
    expect(billsPaidIn("paid netflix and water on september 2", lists)?.tail).toBe("on september 2");
  });

  it("knows one figure for all of them from one for each", () => {
    expect(billsPaidIn("paid netflix and water 564", lists)?.figure).toEqual({ amount: 56_400, each: false });
    expect(billsPaidIn("paid netflix and water 200 each from cash", lists)).toEqual({ items: ["Netflix", "Water"], tail: "from cash", figure: { amount: 20_000, each: true } });
  });

  it("is not one bill, a question, or a bill beside something else", () => {
    for (const said of ["paid netflix", "paid netflix and lunch", "how much did I pay for netflix and water", "did i pay netflix and water?", "netflix and water are expensive", "paid netflix 249 and water 315", "paid ana and netflix"]) expect(billsPaidIn(said, lists)).toBeNull();
  });
});

describe("a bill beside an entry with a figure of its own", () => {
  it("gives the figure to the thing it was said with", () => {
    expect(billBesideEntry("paid netflix and lunch 120", lists)).toEqual(["paid Netflix", "lunch 120"]);
    expect(billBesideEntry("lunch 120 and paid netflix", lists)).toEqual(["lunch 120", "paid Netflix"]);
    expect(billBesideEntry("paid netflix then bought snacks 45 cash", lists)).toEqual(["paid Netflix", "bought snacks 45 cash"]);
  });

  it("leaves two bills with a figure each, and two entries, alone", () => {
    for (const said of ["paid netflix 249 and water 315", "paid netflix and water 564", "lunch 120 and snacks 45", "paid netflix and lunch"]) expect(billBesideEntry(said, lists)).toBeNull();
  });
});

describe("everything but one", () => {
  it("names the ones left out, never the one to pay", () => {
    expect(billsExcept("i paid everything except water", lists)).toEqual({ not: ["Water"], of: "both", tail: "" });
    expect(billsExcept("paid all my bills but not netflix and water yesterday", lists)).toEqual({ not: ["Netflix", "Water"], of: "bills", tail: "yesterday" });
    expect(billsExcept("paid all my subscriptions except netflix from wallet b", lists)?.tail).toBe("from wallet b");
  });

  it("is null with nothing left out, or something that is no bill", () => {
    for (const said of ["paid all my bills", "paid everything but rent", "i spent all my money except 500"]) expect(billsExcept(said, lists)).toBeNull();
  });
});

describe("a day still to come", () => {
  it("is a plan of theirs, never a payment made", () => {
    expect(billsAhead("pay water on friday", names)).toEqual(["Water"]);
    expect(billsAhead("i will pay netflix and water tomorrow", names)).toEqual(["Netflix", "Water"]);
    expect(billsAhead("plan the internet for friday", names)).toEqual(["Home Internet"]);
    expect(allBillsAhead("pay all my bills on friday")).toBe(true);
  });

  it("is not a payment already made, or with no day", () => {
    for (const said of ["paid water on friday", "pay water", "pay water and groceries on friday", "is water due on friday?"]) expect(billsAhead(said, names)).toBeNull();
    expect(allBillsAhead("paid all my bills")).toBe(false);
  });
});

const bill = (item: string, amount: number, dueOn: string, over: Partial<KnownBill> = {}): KnownBill => ({ item, amount, dueOn, late: dueOn < lists.asOf, paid: false, ...over });
const listed = [bill("Netflix", 24_900, "2026-09-03"), bill("Water", 31_500, "2026-09-06"), bill("Home Internet", 99_900, "2026-09-11")];
const talk = (said: string, over: Partial<Parameters<typeof billsTalk>[2]> = {}, from = listed) => billsTalk(said, from, { ...lists, holds: 200_000, ...over });

describe("the bills an answer put on screen", () => {
  const answer = "**Still to pay this month: ₱1,563.00**\n- Water: ₱315.00, due tomorrow\n- Netflix: ₱249.00, late\nPaid this month: Phone Plan ₱599.00.";
  it("keeps the order on screen, and only what was listed", () => {
    expect(billsListed(answer, [...listed, bill("Phone Plan", 59_900, "2026-10-05", { paid: true })], true).map((b) => b.item)).toEqual(["Water", "Netflix"]);
  });
  it("takes bills named in sentences only after a question about bills", () => {
    expect(billsListed("Water comes first, then Netflix.", listed, true).map((b) => b.item)).toEqual(["Water", "Netflix"]);
    expect(billsListed("Water comes first, then Netflix.", listed, false)).toEqual([]);
  });
});

describe("a short message about that list", () => {
  it("pays the one it points at", () => {
    expect(talk("pay the first one")).toEqual({ kind: "pay", items: ["Netflix"], tail: "" });
    expect(talk("i paid the second from cash")).toEqual({ kind: "pay", items: ["Water"], tail: "from cash" });
    expect(talk("the last one is paid too")).toEqual({ kind: "pay", items: ["Home Internet"], tail: "too" });
    expect(talk("mark the first two as paid")).toEqual({ kind: "pay", items: ["Netflix", "Water"], tail: "" });
    expect(talk("pay the late one")).toEqual({ kind: "pay", items: ["Netflix"], tail: "" });
    expect(talk("pay them all yesterday")).toEqual({ kind: "pay", items: ["Netflix", "Water", "Home Internet"], tail: "yesterday" });
  });

  it("means the others by the rest, once a card waits for one", () => {
    expect(talk("pay the rest", { taken: ["Netflix"] })).toEqual({ kind: "pay", items: ["Water", "Home Internet"], tail: "" });
  });

  it("says when, how much, and which", () => {
    expect(talk("when is the second one due")).toEqual({ kind: "say", words: "**Water** is due tomorrow, ₱315.00 going by the last time." });
    expect(talk("and the third?")).toEqual({ kind: "say", words: "**Home Internet** is due Friday, September 11, ₱999.00 going by the last time." });
    expect(talk("how much are the first two")).toEqual({ kind: "say", words: "**₱564.00**: Netflix ₱249.00, Water ₱315.00." });
    expect(talk("how much in total")).toMatchObject({ words: expect.stringContaining("₱1,563.00") as string });
    expect(talk("which one is the biggest")).toMatchObject({ words: expect.stringMatching(/^\*\*Home Internet\*\*, ₱999\.00/) as string });
    expect(talk("which should i pay first")).toMatchObject({ words: expect.stringMatching(/^\*\*Netflix\*\* first/) as string });
    expect(talk("are any of them late")).toMatchObject({ words: expect.stringMatching(/^\*\*Netflix\*\*: ₱249\.00, late since/) as string });
  });

  it("says whether the money held covers them", () => {
    expect(talk("can i pay them all")).toMatchObject({ words: expect.stringMatching(/^\*\*Yes\*\*: the 3 come to ₱1,563\.00 .* ₱437\.00 is left after/) as string });
    const short = coversBills(listed, 60_000, lists.asOf);
    expect(short).toContain("**Not all of them**");
    expect(short).toContain("₱963.00 short");
    expect(short).toContain("Netflix and Water fit, with ₱36.00 left");
  });

  it("leaves everything else to the others", () => {
    for (const said of ["thanks", "add lunch 120", "pay ana 100", "delete the first one", "pay the first 200", "what about food", "show my entries"]) expect(talk(said)).toBeNull();
  });

  it("does not pay twice what is recorded as paid", () => {
    expect(talk("pay the first one", {}, [bill("Netflix", 24_900, "2026-10-03", { paid: true }), listed[1]!])).toMatchObject({ kind: "say", words: expect.stringContaining("already recorded as paid") as string });
  });
});

describe("the day of one bill", () => {
  const owned = [...LISTS.bills, ...LISTS.subscriptions];
  const answer = (said: string): string => billsAnswer(readBillsAsk(said, owned)!, { transactions: ROWS, reference: LISTS, asOf: TODAY }, formatMoney);
  it("is asked in several ways", () => {
    for (const said of ["when is water due", "is water due?", "water due date", "when do I pay water", "when is my next water bill"]) expect(readBillsAsk(said, owned)).toEqual({ name: "Water", week: false, when: true });
  });
  it("says the day first, and says so when this month's is paid", () => {
    expect(answer("when is water due")).toMatch(/^\*\*About Wednesday, September 2\*\*: Water is already paid this month/);
    expect(answer("when is the internet due")).toMatch(/^\*\*Home Internet is late, since Tuesday, August 11\*\* \(18 days\)/);
  });
  it("answers for each when two are named", () => {
    expect(answer("have I paid water and home internet").split("\n")).toHaveLength(2);
  });
  it("leaves what one bill costs to the reader that knows it", () => {
    expect(readBillsAsk("what is my water bill this month", owned)).toBeNull();
    expect(readBillsAsk("when did I last pay water", owned)?.when).toBeUndefined();
  });
});
