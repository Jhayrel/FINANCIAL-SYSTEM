/**
 * The readers added after the 22 December 2026 backup review, each with the
 * shape of a message that went wrong. Invented names, figures and dates.
 */
import { describe, expect, it } from "vitest";

import { acceptsSuggestion } from "./answerCommands";
import { monthAsked } from "./allocationAsk";
import { limitWithoutFigure } from "./budgetAsk";
import { flowChart, type Chart } from "./charts";
import { readExportAsk } from "./exportAsk";
import { readGoAsk } from "./goAsk";
import { incomePlanWords, readIncomeSplit } from "./incomePlan";
import { readLedgerSearch, readRecordsShown, searchLedger } from "./ledgerSearch";
import { withoutDoneClaims } from "./questionList";
import type { ReferenceLists, Transaction } from "./types";
import { readIncomeIf } from "./whatIfAsk";

const row = (n: number, date: string, item: string, description: string, total: number): Transaction =>
  ({ id: `t${n}`, recordNumber: n, date, type: "Spending", item, description, notes: "", category: "Spending", fromWallet: "Cash", toWallet: "", amount: total, fee: 0, total }) as unknown as Transaction;

describe("ledger search", () => {
  const rows = [row(1, "2026-03-01", "Food", "Burger Palace", 25_000), row(2, "2026-04-02", "Snacks", "burger palace fries", 12_000), row(3, "2026-05-02", "Food", "noodles", 9_000)];

  it("searches the name, not the words around it", () => {
    expect(readLedgerSearch("Find a Burger Palace's entry")).toBe("Burger Palace");
    expect(readLedgerSearch("Show all entry that is related to noodles")).toBe("noodles");
    expect(readLedgerSearch("find the difference")).toBeNull();
  });

  it("finds a word spelled a letter or two off, and says so", () => {
    const words = searchLedger("burgr palace", rows);
    expect(words).toMatch(/^\*\*2 entries mention "burgr palace"\*\* \(searched as "burger palace"/);
    expect(words).toContain("PHP 370.00");
  });

  it("lists one entry a line", () => {
    const words = searchLedger("noodles", rows);
    expect(words.split("\n").filter((l) => l.startsWith("- #"))).toEqual(["- #0003 · May 2, 2026 · Spending · Food, noodles · PHP 90.00"]);
  });

  it("reads record numbers to open, never a small count", () => {
    expect(readRecordsShown("Open 0238, 0231 the data")).toEqual([238, 231]);
    expect(readRecordsShown("Open 0012, 0013")).toEqual([12, 13]);
    expect(readRecordsShown("show #12")).toEqual([12]);
    expect(readRecordsShown("show 3")).toBeNull();
    expect(readRecordsShown("open the database")).toBeNull();
  });

  it("opens the Database for the data in it", () => {
    expect(readGoAsk("Show the data in database", "2026-12-21")).toMatchObject({ screen: "database" });
  });
});

describe("files", () => {
  it("reads logs as the Activity record, not a statement", () => {
    expect(readExportAsk("Generate me a pdf of logs this week only", "2026-12-21")).toMatchObject({ kind: "activity", format: "pdf" });
  });
});

describe("months said with a year", () => {
  it("reads next year and a written year", () => {
    expect(monthAsked("January next year, can i add allocation or not?", "2026-12-21")).toBe("2027-01");
    expect(monthAsked("allocations for january 2027", "2026-12-21")).toBe("2027-01");
    expect(monthAsked("allocations for march", "2026-12-21")).toBe("2026-03");
  });
});

describe("a limit with no figure", () => {
  const reference = { spendingTypes: [{ name: "Food" }, { name: "Transport" }] } as unknown as ReferenceLists;
  it("names the kind so one can be recommended", () => {
    expect(limitWithoutFigure("Can you set limit to food", reference)).toBe("Food");
    expect(limitWithoutFigure("recommend a limit for transport", reference)).toBe("Transport");
  });
  it("leaves a figure, a removal and a question to their own readers", () => {
    expect(limitWithoutFigure("set a 3000 limit on food", reference)).toBeNull();
    expect(limitWithoutFigure("remove the food limit", reference)).toBeNull();
    expect(limitWithoutFigure("did I go over my food limit", reference)).toBeNull();
  });
});

describe("a suggestion accepted", () => {
  it("reads ok add it, and not a new entry", () => {
    expect(acceptsSuggestion("Ok add it")).toBe(true);
    expect(acceptsSuggestion("yes apply that")).toBe(true);
    expect(acceptsSuggestion("add 50 for lunch")).toBe(false);
  });

  it("drops a claim that something was added", () => {
    expect(withoutDoneClaims("Added allocation of PHP 300.00 for gas.")).not.toMatch(/Added allocation/);
  });
});

describe("income said by the month", () => {
  it("is never money arriving today", () => {
    expect(readIncomeIf("If I increased my income to 30k per month what will change?")).toBeNull();
    expect(readIncomeIf("what if my allowance of 2k comes in")).toBe(200_000);
  });

  it("is set against the usual month when no parts are said", () => {
    const plan = readIncomeSplit("If my salary rises to 30k per month, what will change?");
    expect(plan).toEqual({ income: 3_000_000, parts: [], goals: [] });
    const words = incomePlanWords(plan!, { spending: 1_000_000, bills: 200_000 });
    expect(words).toContain("Your usual month: ₱12,000.00");
    expect(words).toContain("Left after it: **₱18,000.00** a month (60%)");
  });

  it("lays out the parts and the time to each thing named", () => {
    const plan = readIncomeSplit("If my salary is 40k a month and I have\n10k Groceries\n5k Bills\n15k to set aside\nI want a 60k laptop");
    expect(plan?.parts.map((p) => p.label)).toEqual(["Groceries", "Bills", "Set aside"]);
    const words = incomePlanWords(plan!, null);
    expect(words).toContain("leaving **₱10,000.00** a month not given a job yet");
    // Set aside 15k plus the 10k unassigned: 25k a month, so 60k takes 3 months.
    expect(words).toMatch(/₱60,000\.00: 3 months/);
  });
});

describe("money in and out in one chart", () => {
  const chart = (direction: "revenue" | "spending", rows: [string, number][]): Chart => ({
    title: `${direction === "revenue" ? "Income" : "Spending"} by month, 2026`,
    by: "month",
    kind: "bars",
    rows: rows.map(([label, value]) => ({ label, value, share: 1, count: 1 })),
    total: rows.reduce((s, [, v]) => s + v, 0),
    othersCount: 0,
    direction,
  });

  it("puts each period's in and out side by side, on one scale", () => {
    const flow = flowChart(chart("revenue", [["May 2026", 900_000], ["June 2026", 500_000]]), chart("spending", [["May 2026", 300_000], ["June 2026", 600_000]]));
    expect(flow?.measure).toBe("flow");
    expect(flow?.title).toBe("Money in and out, 2026");
    expect(flow?.rows.map((r) => [r.label, r.value, r.previous])).toEqual([["May 2026", 900_000, 300_000], ["June 2026", 500_000, 600_000]]);
    expect(flow?.rows[0]?.share).toBe(1);
    expect(flow?.against?.total).toBe(900_000);
  });

  it("is not made from a split by item", () => {
    const a = { ...chart("revenue", [["Salary", 100]]), by: "item" as const };
    const b = { ...chart("spending", [["Food", 100]]), by: "item" as const };
    expect(flowChart(a, b)).toBeNull();
  });
});
