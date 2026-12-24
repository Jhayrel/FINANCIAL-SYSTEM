import { describe, expect, it } from "vitest";

import { withWholeTable } from "./answerWhole";
import { budgetRecord, budgetRecordWords, noRecordWords, readBudgetRecord, recordFollow } from "./budgetRecord";
import { kindInFull } from "./habitsAsk";
import { formatMoney } from "./money";
import type { BudgetRevision, Budgets, MonthlyAmounts, Transaction } from "./types";

const TODAY = "2026-08-29";
let at = 0;
const row = (date: string, item: string, pesos: number, over: Partial<Transaction> = {}): Transaction => {
  at += 1;
  const amount = pesos * 100;
  return { id: `r${at}`, recordNumber: at, date, type: "Spending", fromWallet: "Cash", toWallet: "", category: "Spending", item, description: "", amount, fee: 0, total: amount, notes: "", status: "Paid", ...over };
};
const pay = (date: string, pesos: number): Transaction => row(date, "Salary", pesos, { type: "Revenue", fromWallet: "", toWallet: "Cash", category: "Revenue", status: "Received" });
const twelve = (pesos: Record<number, number>): MonthlyAmounts => Array.from({ length: 12 }, (_, i) => (pesos[i + 1] ?? 0) * 100) as unknown as MonthlyAmounts;
const budgets = (spending: Record<number, number>, revisions?: Record<string, BudgetRevision[]>): Budgets => ({ "2026": { spending: twelve(spending), billsSubs: twelve({}), ...(revisions ? { revisions } : {}) } });

/** Food at 1,000 to 1,100 a month, a tent in May, June creeping up, August under way. */
const rows = (): Transaction[] => {
  at = 0;
  return [
    ...["01", "02", "03", "04", "05", "06", "07"].map((m) => pay(`2026-${m}-01`, 1500)),
    row("2026-01-10", "Food", 1000),
    row("2026-02-10", "Food", 1050),
    row("2026-03-10", "Food", 1100),
    row("2026-04-10", "Food", 1000),
    row("2026-05-10", "Food", 1000),
    row("2026-05-12", "Camping", 2500, { description: "tent" }),
    row("2026-06-10", "Food", 1200),
    row("2026-06-11", "Food", 1200),
    row("2026-06-12", "Food", 1200),
    row("2026-07-10", "Food", 900),
    row("2026-08-10", "Food", 700),
  ];
};
const ALL = { 1: 1000, 2: 1100, 3: 900, 4: 900, 5: 1200, 6: 2300, 7: 1000, 8: 1000 };
const record = (b: Budgets = budgets(ALL), year: number | null = null) => budgetRecord({ rows: rows(), budgets: b, asOf: TODAY, year })!;
const said = (depth: "verdict" | "short" | "each" | "full" = "each", drawn = false, b?: Budgets): string => budgetRecordWords(record(b), rows(), formatMoney, depth, drawn);

describe("how they have kept to their budgets, asked in any words", () => {
  it.each([
    "Since I began tracking I always go over my budget? Is something wrong with my discipline? Give me a breakdown and your verdict",
    "why do I keep going over budget",
    "have I ever stayed within my budget?",
    "how many months did I exceed my budget",
    "which months did I overspend my budget?",
    "am I bad at budgeting?",
    "is my spending discipline okay?",
    "how often do I stick to my budget",
    "did I go over my budget this year?",
    "how well have I done with my budget this year",
    "I always exceed my budget",
    "lagi ba akong lampas sa budget",
    "is there something wrong with how I handle money?",
  ])("%s", (q) => expect(readBudgetRecord(q, TODAY)).not.toBeNull());

  it.each([
    "am I over budget this month?",
    "set my budget to 5000 every month",
    "what if I always exceed my budget",
    "should I raise my budget since I always exceed it",
    "I always exceed my budget so set it to 5000",
    "remind me every month when I go over budget",
    "how much is left of my budget",
    "what is my budget every month",
    "//I always exceed my budget",
    "break down my spending every month",
    "is something wrong with my habits this month?",
  ])("not %s", (q) => expect(readBudgetRecord(q, TODAY)).toBeNull());

  it("leaves one category's limit to its own reader", () => {
    expect(readBudgetRecord("do I always go over my food budget?", TODAY, ["Food"])).toBeNull();
  });
  it("holds to the year they name", () => {
    expect(readBudgetRecord("how often did I exceed my budget in 2025", TODAY)?.year).toBe(2025);
    expect(readBudgetRecord("did I always exceed my budget last year?", TODAY)?.year).toBe(2025);
    expect(readBudgetRecord("do I always exceed my budget?", TODAY)?.year).toBeNull();
  });
});

describe("every full month held to its budget", () => {
  it("counts the full months, and says the running one apart", () => {
    const r = record();
    expect(r.full.map((m) => m.ym)).toEqual(["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07"]);
    expect(r.full.filter((m) => m.spent > m.budget).map((m) => [m.ym, (m.spent - m.budget) / 100])).toEqual([["2026-03", 200], ["2026-04", 100], ["2026-05", 2300], ["2026-06", 1300]]);
    expect(r.running?.ym).toBe("2026-08");
    expect(r.daysLeft).toBe(3);
  });

  it("gives each month over one reason: a budget under a usual month, one payment, or everyday spending", () => {
    const why = Object.fromEntries(record().full.map((m) => [m.ym.slice(5), m.why]));
    expect(why).toEqual({ "01": null, "02": null, "03": "low", "04": "low", "05": "one", "06": "daily", "07": null });
  });

  it("adds a payment spread over its days back together", () => {
    const trip = [1, 2, 3].map((d) => row(`2026-05-1${d}`, "Camping", 500, { recordNumber: 90, description: `trip, day ${d} of 3` }));
    const r = budgetRecord({ rows: [...rows().filter((t) => t.item !== "Camping"), ...trip], budgets: budgets({ ...ALL, 5: 1000 }), asOf: TODAY })!;
    const may = r.full.find((m) => m.ym === "2026-05")!;
    expect(may.biggest?.cost).toBe(150_000);
    expect(budgetRecordWords(r, rows(), formatMoney, "each", true)).toContain("One payment of ₱1,500.00 on Camping, trip, #0090");
  });

  it("has nothing to say without a full month that had a budget", () => {
    expect(budgetRecord({ rows: rows(), budgets: budgets({ 8: 1000 }), asOf: TODAY })).toBeNull();
    expect(budgetRecord({ rows: rows(), budgets: budgets(ALL), asOf: TODAY, year: 2025 })).toBeNull();
    expect(noRecordWords(2025)).toContain("No full month of 2025 has had a budget");
  });
});

describe("the answer", () => {
  it("opens with the yes or no and its count, then the verdict", () => {
    const w = said();
    expect(w.startsWith("**Yes, often: 4 of 7 full months of 2026 went over the budget, typically by ₱200.00.** August is still running: ₱300.00 left, with 3 days to go.")).toBe(true);
    expect(w).toContain("**My verdict: mostly not discipline. 3 of the 4 come from a budget set too low or one big payment, and only 1 from everyday spending.**");
  });

  it("lists every month over, never only some", () => {
    for (const depth of ["each", "full"] as const)
      for (const drawn of [true, false]) {
        const rowsSaid = said(depth, drawn).split("\n").filter((l) => /^\| (?:March|April|May|June) \|/.test(l));
        expect(rowsSaid.length, `${depth} ${String(drawn)}`).toBeGreaterThanOrEqual(4);
      }
  });

  it("does not write the budgets again when they are on the chart", () => {
    expect(said("each", true)).toContain("| Month | What pushed it over | Over by |");
    expect(said("each", false)).toContain("| Month | Budget | Spent | Over by |\n|---|---:|---:|---:|\n| March | ₱900.00 | ₱1,100.00 | ₱200.00 |");
  });

  it("says where more went out than came in", () => {
    expect(said()).toContain("in 2 of the 4, more went out than came in (May and June)");
  });

  it("gives a longer answer new parts: the categories, the money in, and which way it goes", () => {
    const w = said("full");
    expect(w.length).toBeGreaterThan(said("each").length + 400);
    expect(w).toContain("| Food | ₱6,700.00 | 73% |");
    expect(w).toContain("| May | ₱1,500.00 | ₱3,500.00 | −₱2,000.00 |");
    expect(w).toContain("**Which way it is going**");
  });

  it("asks for a budget by what comes in when more goes out", () => {
    // May, June and July: 8,000.00 out, 4,500.00 in.
    expect(said()).toContain("your last 3 full months took **₱2,666.67** on average and brought in **₱1,500.00**. A budget above that is not paid for, so ₱1,166.67 a month has to go.");
  });

  it("says no when every month was kept, and names no fault", () => {
    const w = budgetRecordWords(record(budgets({ 1: 9000, 2: 9000, 3: 9000 })), rows(), formatMoney);
    expect(w).toContain("**No. All 3 full months of 2026 stayed within the budget.**");
    expect(w).toContain("The closest was March: it ended with ₱7,900.00 left.");
  });

  it("names a budget raised when it was nearly used up", () => {
    const raise: BudgetRevision = { at: "2026-06-20T04:00:00.000Z", when: "open", what: "tracks", wasSpending: 100_000, wasBillsSubs: 0, spending: 230_000, billsSubs: 0 };
    const poor = rows().map((t) => (t.type === "Revenue" && t.date === "2026-06-01" ? { ...t, amount: 1000, total: 1000 } : t));
    const r = budgetRecord({ rows: poor, budgets: budgets(ALL, { "6": [raise] }), asOf: TODAY })!;
    expect(r.full.find((m) => m.ym === "2026-06")!.raised).toBe(true);
    expect(budgetRecordWords(r, poor, formatMoney)).toContain("in June, the budget was raised when it was nearly used up");
  });

  it("keeps the verdict alone when only that is asked for", () => {
    expect(said("verdict")).not.toContain("|");
  });

  it("never calls them careless", () => {
    for (const d of ["verdict", "short", "each", "full"] as const) expect(said(d)).not.toMatch(/undisciplined|careless|irresponsible|bad with money|!/i);
  });
});

describe("a short message under that answer", () => {
  const part = (said: string): string | null => {
    const asked = recordFollow(said);
    return asked === null ? null : (readBudgetRecord(asked, TODAY)?.part ?? "whole");
  };
  it.each([
    ["why", "why"],
    ["but why is that", "why"],
    ["what pushed them over?", "why"],
    ["which was the worst?", "worst"],
    ["when was it the worst", "worst"],
    ["which month was closest?", "best"],
    ["am I getting better?", "trend"],
    ["how do I fix that?", "step"],
    ["so what should I do", "step"],
    ["and in 2025?", "whole"],
    ["how about last year", "whole"],
  ])("%s is %s", (q, is) => expect(part(q)).toBe(is));
  it.each(["100 food cash", "how much is in cash", "which entry was the biggest", "what did I buy", "why is #0012 so high", "thanks"])("leaves %s", (q) => expect(recordFollow(q)).toBeNull());

  const told = (p: "worst" | "best" | "trend" | "step"): string => budgetRecordWords(record(), rows(), formatMoney, "short", false, p);
  it("answers only that part, from the same months", () => {
    expect(told("worst")).toBe("**May was the furthest over, by ₱2,300.00.** ₱3,500.00 went out on a budget of ₱1,200.00. One payment of ₱2,500.00 on Camping, tent, #0013. After it are June (₱1,300.00 over) and March (₱200.00 over).");
    expect(told("best")).toBe("**July was the best: ₱100.00 left.** ₱900.00 went out on a budget of ₱1,000.00.");
    expect(told("trend")).toContain("**You are getting further from your budget.** January to March came out 5% over the budget, and the last three full months 78% over the budget.");
    expect(told("step").startsWith("**What would change it**")).toBe(true);
  });
  it("does not call a direction from a few months", () => {
    const w = budgetRecordWords(record(budgets({ 6: 2000, 7: 1000 })), rows(), formatMoney, "short", false, "trend");
    expect(w).toBe("There are only 2 full months with a budget, too few to tell which way it goes: June came out 80% over the budget and July came out 10% under the budget.");
  });
});

describe("a longer answer about one category", () => {
  it("adds every entry of it when only the largest were shown, and its months", () => {
    at = 0;
    const many = Array.from({ length: 12 }, (_, i) => row(`2026-08-${String(i + 1).padStart(2, "0")}`, "Food", 100 + i, { description: `lunch ${i + 1}` }));
    const w = kindInFull([...rows(), ...many], "Food", { from: "2026-08-01", to: TODAY, name: "August 2026" } as Parameters<typeof kindInFull>[2], TODAY, formatMoney);
    expect(w.split("\n").filter((l) => /^\| #\d{4} \|/.test(l))).toHaveLength(13);
    expect(w).toContain("**Month by month**");
  });
});

describe("a table the answer left rows out of", () => {
  const own = said("each", true);
  const month = (l: string): boolean => /^\| (?:March|April|May|June) \|/.test(l);
  it("puts the whole table in place of a short copy", () => {
    const w = withWholeTable("Yes, often.\n\n| Month | Over by |\n|---|---:|\n| May | ₱2,300.00 |\n\nWhat would change it: a higher budget.", own);
    expect(w.split("\n").filter(month)).toHaveLength(4);
    expect(w).not.toContain("| Month | Over by |");
    expect(w.trim().endsWith("a higher budget.")).toBe(true);
  });
  it("puts it above the closing advice when there was none", () => {
    const w = withWholeTable("Yes. May and June were the furthest over.\n\n**What would change it:** a higher budget.", own);
    expect(w.indexOf("| June |")).toBeGreaterThan(0);
    expect(w.indexOf("| June |")).toBeLessThan(w.indexOf("What would change it"));
  });
  it("leaves an answer that has every row, as a table or as a list", () => {
    const list = "Yes.\n- **March**: ₱200.00 over\n- **April**: ₱100.00 over\n- **May**: ₱2,300.00 over\n- **June**: ₱1,300.00 over";
    expect(withWholeTable(list, own)).toBe(list);
    expect(withWholeTable(own, own)).toBe(own);
  });
  it("adds nothing when there is no table to keep", () => {
    expect(withWholeTable("Yes.", "Yes.")).toBe("Yes.");
    expect(withWholeTable("", own)).toBe("");
  });
});
