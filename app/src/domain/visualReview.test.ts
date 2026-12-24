import { describe, expect, it } from "vitest";

import { chartHeading } from "./answerPicture";
import { formatMoney } from "./money";
import type { Transaction } from "./types";
import { readVisualReview, visualReview, visualReviewWorked } from "./visualReview";

/** "Show me a visualization this month with explanation" (owner, 23 December 2026). Every figure here is invented. */

const TODAY = "2026-08-20";
let n = 0;
const row = (date: string, item: string, amount: number, description = "", extra: Partial<Transaction> = {}): Transaction =>
  ({ id: `t${++n}`, recordNumber: n, date, type: "Spending", category: "Spending", item, description, amount, fee: 0, total: amount, fromWallet: "Cash", toWallet: "", status: "Paid", remarks: "", notes: "", ...extra }) as unknown as Transaction;
const pay = (date: string, amount: number): Transaction => row(date, "Salary", amount, "", { type: "Revenue", category: "Revenue", fromWallet: "", toWallet: "Cash" });

const ROWS = [
  ...["2026-04", "2026-05", "2026-06"].flatMap((m) => [pay(`${m}-01`, 1_000_000), row(`${m}-10`, "Food", 700_000)]),
  pay("2026-07-01", 1_000_000), row("2026-07-05", "Food", 300_000), row("2026-07-12", "Pets", 500_000, "vet"), row("2026-07-28", "Fun", 400_000),
  pay("2026-08-01", 1_000_000), row("2026-08-03", "Food", 60_000), row("2026-08-04", "Food", 40_000), row("2026-08-09", "Fun", 50_000), row("2026-08-15", "Water", 90_000), row("2026-08-18", "Pets", 160_000, "cat food"),
];
const read = (text: string, before: string[] = []): string | null => {
  const s = readVisualReview(text, before, ROWS, TODAY);
  return s ? `${s.from} ${s.to}` : null;
};

describe("a review drawn and explained", () => {
  it("knows the request however it is said, and the period in it", () => {
    for (const t of ["Show me a visualization this month with explanation", "visualize my month", "show me charts of my spending and explain them", "I want a visual overview", "a mix of charts and words for this month"])
      expect(read(t), t).toBe("2026-08-01 2026-08-20");
    expect(read("can you give me a visual report of july")).toBe("2026-07-01 2026-07-31");
    expect(read("visualize my year")).toBe("2026-01-01 2026-08-20");
  });

  it("keeps the period of what was just talked about", () => {
    expect(read("i want a mix of charts and trends with words", ["show me my spending in july"])).toBe("2026-07-01 2026-07-31");
    expect(read("i want a mix of charts and trends with words", ["hello"])).toBe("2026-08-01 2026-08-20");
  });

  it("leaves one thing, one kind of picture, another subject and a file to their own answers", () => {
    for (const t of ["visualize food this month with explanation", "pie chart of my spending with explanation", "visualize my budget", "visualize my debts", "export a visual report as pdf", "compare june and july with charts", "chart this month", "what did I spend this month", "visualize buying a 50,000 laptop"])
      expect(read(t), t).toBeNull();
  });

  const august = visualReview(ROWS, readVisualReview("visualize my month", [], ROWS, TODAY)!, TODAY, formatMoney, { safe: { perDay: 12_000, held: 30_000 }, wants: ["Fun"] })!;

  it("opens with what went out and came in, beside the same days of the month before", () => {
    expect(august.words).toContain("**August 2026 so far, to the 20th:** ₱4,000.00 went out and ₱10,000.00 came in, so ₱6,000.00 more came in than went out. That is **₱4,000.00 less** than the same days of July.");
  });

  it("has a heading for every picture, in the same order, and every picture adds up to the words", () => {
    const headings = august.words.split("\n").filter((l) => l.startsWith("## ")).map((l) => l.slice(3));
    expect(headings).toEqual([...august.charts.map(chartHeading), "What it means"]);
    expect(august.charts.length).toBe(4);
    for (const c of august.charts.filter((c) => c.measure !== "flow")) expect(c.total, c.title).toBe(400_000);
  });

  it("explains each one from the entries behind it", () => {
    expect(august.words).toContain("**Pets** is the largest, 40% of it.");
    expect(august.words).toContain("Pets is one entry: cat food, ₱1,600.00");
    expect(august.words).toContain("Food is 2 entries, the biggest ₱600.00");
    expect(august.words).toContain("Money went out on **5 of 20 days**. The biggest was August 18, 2026, with ₱1,600.00, all of it cat food");
    expect(august.words).toContain("The biggest drop is **Pets**, from ₱5,000.00 to ₱1,600.00.");
    expect(august.words).toContain("The biggest rise is **Water**, from ₱0.00 to ₱900.00.");
    // The month running is drawn and not judged.
    expect(august.words).toContain("More came in than went out in **3 of 4 full months**.");
    expect(august.words).toContain("The hardest was July 2026, with ₱2,000.00 more out than in.");
  });

  it("ends with what it means now, and where a cut would start", () => {
    expect(august.words).toContain("- Safe to spend today is ₱120.00: ₱300.00 of what your wallets hold is set aside for what is still to pay.");
    expect(august.words).toContain("- The first place to cut is Fun, a want: ₱500.00 over 1 entry.");
    expect(visualReviewWorked(august)).toContain(august.words);
  });

  it("a day's pace is the everyday spending, as the budget and the alerts count it", () => {
    const bill = { ...row("2026-08-10", "Water", 200_000), category: "Bills" as const };
    const words = visualReview([...ROWS, bill], { from: "2026-08-01", to: TODAY, name: "August 2026" }, TODAY, formatMoney)!.words;
    const everyday = ROWS.filter((t) => t.type === "Spending" && t.date >= "2026-08-01" && t.date <= TODAY).reduce((v, t) => v + t.total, 0);
    expect(words).toContain(`- About ${formatMoney(Math.floor(everyday / 20))} a day went to everyday spending so far, bills and subscriptions apart.`);
  });

  it("has nothing to draw when nothing was spent", () => {
    expect(visualReview(ROWS, { from: "2026-03-01", to: "2026-03-31", name: "March 2026" }, TODAY, formatMoney)).toBeNull();
  });
});
