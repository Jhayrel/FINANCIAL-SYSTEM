import { describe, expect, it } from "vitest";

import { matchedOnIn, readInvestigateAsk } from "./investigateAsk";

const accounts = ["Cash", "Gcash", "Maya", "Maya Bank (Personal savings)"];
const recorded = (account: string): number => ({ Cash: 500_000, Gcash: 450_000, Maya: 5_000_000 })[account] ?? 0;
const read = (text: string) => readInvestigateAsk(text, accounts, recorded);

describe("asking where a difference went", () => {
  it("reads the owner's own example", () => {
    expect(read("my maya balance is 30000 where's the rest")).toEqual({ account: "Maya", actual: 3_000_000, gap: null });
  });

  it("takes the figure that is not the ledger's as what the account holds", () => {
    expect(read("maya app says 30,000 but here it says 50,000")).toEqual({ account: "Maya", actual: 3_000_000, gap: null });
    expect(read("in the system it's 50k but my maya is only 30k, doesn't match")).toEqual({
      account: "Maya",
      actual: 3_000_000,
      gap: null,
    });
  });

  it("reads a counted cash balance", () => {
    expect(read("I counted my cash and I only have 2000")).toEqual({ account: "Cash", actual: 200_000, gap: null });
  });

  it("reads a figure that is missing rather than held", () => {
    expect(read("where did my 20k in maya go")).toEqual({ account: "Maya", actual: null, gap: 2_000_000 });
  });

  it("reads a request with no figure, for the chat to ask", () => {
    expect(read("gcash doesn't match, can you investigate")).toEqual({ account: "Gcash", actual: null, gap: null });
  });

  it("does not take Gcash for Cash, or a savings account for Maya", () => {
    expect(read("my gcash balance is 4000, where is the rest")?.account).toBe("Gcash");
    expect(read("maya bank personal savings balance is 1000 where is the rest")?.account).toBe("Maya Bank (Personal savings)");
  });

  it("leaves ordinary questions and entries alone", () => {
    expect(read("where did I spend the most this month")).toBeNull();
    expect(read("I paid 500 for food from maya")).toBeNull();
    expect(read("how much is in maya")).toBeNull();
  });
});

describe("the day it last matched", () => {
  it("reads yesterday, days ago and a named day, and never takes them for money", () => {
    const asked = readInvestigateAsk("yesterday my maya matched 100% but now the bank has extra money, it says 50,250", accounts, recorded, "2026-09-17");
    expect(asked).toMatchObject({ account: "Maya", actual: 5_025_000, matchedOn: "2026-09-16" });
    expect(matchedOnIn("gcash was correct 3 days ago", "2026-09-17")).toBe("2026-09-14");
    expect(matchedOnIn("it matched on sep 10", "2026-09-17")).toBe("2026-09-10");
    expect(matchedOnIn("where did my 20k go", "2026-09-17")).toBeNull();
  });
});

// Owner's chat, 1 November 2026: "fix my balance" got the month's summary.
describe("asking to fix a balance", () => {
  it("is a request to find the difference, the account and figure asked next", () => {
    const none = (): number => 0;
    expect(readInvestigateAsk("fix my balance", ["Cash", "Gcash", "Maya"], none)).toEqual({ account: "", actual: null, gap: null });
    expect(readInvestigateAsk("I think after I fix the data in the review my balance is now wrong what to do?", ["Cash", "Gcash", "Maya"], none)).toEqual({ account: "", actual: null, gap: null });
    expect(readInvestigateAsk("fix my gcash balance", ["Cash", "Gcash", "Maya"], none)?.account).toBe("Gcash");
  });
});

describe("\"my savings\" names the savings account (8 December 2026)", () => {
  it("is read as the account called savings", () => {
    const accounts = ["Wallet", "Cash", "Bank (Personal savings)"];
    const got = readInvestigateAsk("my savings is now 1503.40", accounts, () => 150_000, "2026-12-08", "Cash");
    expect(got).toMatchObject({ account: "Bank (Personal savings)", actual: 150_340 });
  });
});

/** 23 December 2026: "wallet a is off by 15" was answered with an account holding ₱15.00, and pay told for a wallet with a balance. */
describe("how far out it is, and which way", () => {
  it("is a difference, never what the account holds", () => {
    expect(read("maya is off by 15")).toEqual({ account: "Maya", actual: null, gap: 1_500, either: true });
    for (const q of ["why is my maya short by 15", "maya kulang ng 15", "maya is lacking 15 pesos", "im missing 15 in maya", "15 is missing in maya"]) expect(read(q), q).toEqual({ account: "Maya", actual: null, gap: 1_500 });
    for (const q of ["there is 180 extra in gcash", "why do i have 180 more in gcash", "sobra ng 180 ang gcash ko", "gcash is 180 more than the app"]) expect(read(q), q).toEqual({ account: "Gcash", actual: null, gap: -18_000 });
  });
  it("is not money short for something, money to move, or one time set against another", () => {
    for (const q of ["maya is short by 200 for the rent", "add 500 more to maya", "why did i spend 200 more in cash", "why is my food 200 more than last month in maya", "what if maya has 5000 more"]) expect(read(q)?.gap ?? null, q).toBeNull();
  });
});

describe("a balance told in few words", () => {
  it("is read with the account, one figure and only words that tell a balance", () => {
    for (const q of ["gcash really holds 4300, where is the difference", "gcash 4300 in the app", "the gcash app shows 4300", "gcash should be 4300", "gcash is 4300 only", "my gcash doesnt add up, i have 4300"]) expect(read(q), q).toMatchObject({ account: "Gcash", actual: 430_000 });
  });
  it("takes the figure the ledger does not have when one is said to be wrong", () => {
    expect(read("cash on hand is 4800 not 5000")).toMatchObject({ account: "Cash", actual: 480_000 });
    expect(read("my cash is not 5000 but 4800")).toMatchObject({ account: "Cash", actual: 480_000 });
    expect(read("actual cash 4800, system 5000")).toMatchObject({ account: "Cash", actual: 480_000 });
  });
  it("is not an entry, pay, a price or a question that names the account", () => {
    for (const q of ["my salary is 14500 in maya", "gcash 4300", "food 500 gcash in the app", "is gcash 4300?", "my dinner is 250 cash", "netflix is 549 from gcash now", "gcash has 50 cashback today", "cash 480 load"]) expect(read(q), q).toBeNull();
  });
});
