/**
 * What is in the bin, by date. The owner's own sentences of 29 September
 * 2026, on invented rows: "I think i deleted a wrong entry", then "last
 * month?", then "it should know all the deleted by date".
 */
import { describe, expect, it } from "vitest";

import { binFollowUp } from "./binAsk";
import { asksAboutDeleted, binListed, binForModel, deletedRows, deletedWindowIn, deletedWords } from "./deletedAsk";
import type { DeletedTransaction } from "./types";

const TODAY = "2026-09-29";

let n = 100;
const binned = (date: string, deletedAt: string, item: string, total: number): DeletedTransaction => {
  n += 1;
  return {
    id: `d${n}`,
    recordNumber: n,
    date,
    type: "Spending",
    fromWallet: "Cash",
    toWallet: "",
    category: "Spending",
    item,
    description: "",
    amount: total,
    fee: 0,
    total,
    notes: "",
    status: "Paid",
    deletedAt,
  };
};

const bin = [
  binned("2026-09-29", "2026-09-29T06:20:00Z", "Food", 9500),
  binned("2026-09-20", "2026-09-28T03:00:00Z", "Gas", 25000),
  binned("2026-08-14", "2026-08-15T09:00:00Z", "School", 30000),
  binned("2026-08-02", "2026-09-27T01:00:00Z", "Treat", 12000),
];

describe("a sentence about having deleted something", () => {
  it("is about the bin", () => {
    for (const s of [
      "I think i deleted a wrong entry",
      "what did I delete last week?",
      "show me what I deleted",
      "I deleted something by accident",
      "ano yung nadelete ko kahapon?",
      "what's in the bin",
    ]) {
      expect(asksAboutDeleted(s), s).toBe(true);
    }
  });

  it("is not an order to delete, or a restore of one named row", () => {
    for (const s of ["delete the gas yesterday", "remove that", "restore the gas I deleted", "that last entry is wrong", "I spent 150 on food"]) {
      expect(asksAboutDeleted(s), s).toBe(false);
    }
  });
});

describe("the bin by date", () => {
  it("lists every deleted row newest deletion first, with when", () => {
    const rows = deletedRows(bin, null);
    expect(rows.map((r) => r.row.item)).toEqual(["Food", "Gas", "Treat", "School"]);
    expect(rows[1]?.why).toEqual(["Deleted September 28, 2026, for September 20, 2026."]);
    expect(rows[0]?.why).toEqual(["Deleted September 29, 2026."]);
  });

  it("narrows to a period by the day deleted or the day it was for", () => {
    const lastMonth = deletedWindowIn("last month?", TODAY);
    expect(lastMonth).toEqual({ from: "2026-08-01", to: "2026-08-31", name: "last month" });
    // School was deleted in August; Treat was for August and deleted in September.
    expect(deletedRows(bin, lastMonth).map((r) => r.row.item)).toEqual(["Treat", "School"]);
    expect(deletedRows(bin, deletedWindowIn("yesterday", TODAY)).map((r) => r.row.item)).toEqual(["Gas"]);
  });

  it("reads a period said on its own as a follow-up, and nothing else", () => {
    const after = (text: string) => binFollowUp(text, { kinds: null, window: null }, TODAY);
    expect(after("last month?")?.window?.name).toBe("last month");
    expect(after("september")?.window?.from).toBe("2026-09-01");
    expect(after("food 150 cash")).toBeNull();
    expect(after("how much did I spend on food last month")).toBeNull();
  });

  it("lists every row when all are asked for, and says so when it lists fewer", () => {
    const many = Array.from({ length: 14 }, (_, i) => ({ ...bin[0]!, id: `m${i}`, recordNumber: 100 + i }));
    expect(deletedRows(many, null, binListed("restore everything", null))).toHaveLength(14);
    const newest = deletedRows(many, null, binListed("what is in the bin", null));
    expect(newest).toHaveLength(12);
    expect(deletedWords(newest, many.length, null)).toMatch(/2 older ones are in the bin too/);
  });
  it("says what it found, and what is there when nothing matches", () => {
    expect(deletedWords(deletedRows(bin, null), bin.length, null)).toMatch(/These 4 are in the bin, deleted most recently/);
    expect(deletedWords([], bin.length, deletedWindowIn("this week", "2026-10-20"))).toMatch(/Nothing in the bin was deleted this week.*4 entries/);
    expect(deletedWords([], 0, null)).toMatch(/The bin is empty/);
  });

  it("tells the model what is in the bin, by the day each was deleted", () => {
    const lines = binForModel(bin);
    expect(lines[0]).toMatch(/## The bin/);
    expect(lines[2]).toMatch(/^deleted 2026-09-29: #0101 2026-09-29 Spending Food PHP 95\.00|^deleted 2026-09-29: #0101 2026-09-29 Spending Food ₱95\.00/);
    expect(binForModel([])[1]).toMatch(/Empty/);
  });
});

describe("the model is told the bin", () => {
  it("as its own section of the chat's figures, when there is one", async () => {
    const { buildContext } = await import("./aiContext");
    const { buildChatContext } = await import("./aiChatContext");
    const reference = { wallets: ["Cash"], savings: [], bills: [], subscriptions: [], revenueCategories: [], spendingTypes: [{ name: "Food", remark: "" }] };
    const snapshot = buildContext({
      transactions: [],
      accounts: [{ id: "cash", name: "Cash", kind: "spending", archived: false }],
      budgets: {} as never,
      credits: [],
      reference,
      lowBalanceThreshold: 0,
      asOf: TODAY,
    });
    const withBin = buildChatContext({ snapshot, transactions: [], asOf: TODAY, question: "what did I delete last week?", deleted: bin }).text;
    expect(withBin).toMatch(/## The bin \(deleted entries, restorable, not counted in any total\)/);
    expect(withBin).toMatch(/deleted 2026-09-28: #0102 2026-09-20 Spending Gas/);
    const without = buildChatContext({ snapshot, transactions: [], asOf: TODAY, question: "hello" }).text;
    expect(without).not.toMatch(/## The bin/);
  });
});

// 27 October 2026 sweep: "restore everything in the bin" was answered "nothing in the bin matches that".
describe("restore everything", () => {
  it("is the bin's list, which has Restore all", () => {
    expect(asksAboutDeleted("restore everything in the bin")).toBe(true);
    expect(asksAboutDeleted("restore all from the bin")).toBe(true);
    expect(asksAboutDeleted("restore the gas entry")).toBe(false);
  });
});

// 22 December 2026 sweep: "I removed 500 from savings by mistake" was answered with a review of the bin.
describe("money taken out of a wallet", () => {
  it("is not something in the bin", () => {
    for (const said of ["I removed 500 from savings by mistake", "did I remove \u20b11,000 from my savings?", "I took 200 out of cash by accident"]) expect(asksAboutDeleted(said), said).toBe(false);
    for (const said of ["which entry did I delete by mistake?", "I removed 3 entries by mistake, show me", "what did I delete from the planner?"]) expect(asksAboutDeleted(said), said).toBe(true);
  });
});

// 22 December 2026 sweep: "on Aug 12" listed the whole of August, and "in may" nothing.
describe("a day by its name", () => {
  const on = (said: string): unknown => {
    const w = deletedWindowIn(said, "2026-08-29");
    return w && [w.from, w.to, w.name];
  };
  it("is that one day", () => {
    expect(on("what did I delete on august 12?")).toEqual(["2026-08-12", "2026-08-12", "on August 12, 2026"]);
    expect(on("deleted 12 aug 2025")).toEqual(["2025-08-12", "2025-08-12", "on August 12, 2025"]);
    expect(on("deleted on aug 5th, 2026")).toEqual(["2026-08-05", "2026-08-05", "on August 5, 2026"]);
    // Not come yet this year: last year's.
    expect(on("deleted on dec 3")).toEqual(["2025-12-03", "2025-12-03", "on December 3, 2025"]);
    // The 29th was a Saturday.
    expect(on("what did I delete last friday")).toEqual(["2026-08-28", "2026-08-28", "on August 28, 2026"]);
    expect(on("deleted 3 days ago")).toEqual(["2026-08-26", "2026-08-26", "on August 26, 2026"]);
  });
  it("a month stays a month, and an amount is not a day", () => {
    expect(on("deleted in august 2026")).toEqual(["2026-08-01", "2026-08-31", "in August 2026"]);
    expect(on("what did I delete in may?")).toEqual(["2026-05-01", "2026-05-31", "in May 2026"]);
    expect(on("may binura ba ako")).toBeNull();
    expect(on("deleted the aug 1,500 one")).toEqual(["2026-08-01", "2026-08-31", "in August 2026"]);
    expect(on("feb 31")).toEqual(["2026-02-01", "2026-02-28", "in February 2026"]);
  });
});
