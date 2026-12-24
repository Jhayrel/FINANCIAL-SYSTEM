import { describe, expect, it } from "vitest";

import { chartInBrief, comparedPeriods, type Chart } from "./charts";
import { budgetLine, cutChart, cutLines, cutOneWords, cutWords, habitsWorked, kindChart, kindWords, noteFor, readHabitsAsk, trendOneWords, trendWords, worryLead } from "./habitsAsk";
import { formatMoney } from "./money";
import { costOf } from "./totals";
import type { Transaction } from "./types";

/** 23 December 2026 sweep: with no model, "what should I cut" had no answer and a review was the item chart said twice. */

const TODAY = "2026-08-29";
let n = 0;
const row = (date: string, item: string, amount: number, description = "", category = "Spending"): Transaction =>
  ({ id: `t${++n}`, recordNumber: n, date, type: "Spending", category, item, description, amount, fee: 0, total: amount, fromWallet: "Cash", toWallet: "", status: "Paid", remarks: "", notes: "" }) as unknown as Transaction;
const month = (m: string, food: number, games = 0): Transaction[] => [
  ...Array.from({ length: 9 }, (_, i) => row(`2026-${m}-${String(i * 3 + 1).padStart(2, "0")}`, "Food", food)),
  row(`2026-${m}-05`, "Water", 30_000, "", "Bills"),
  ...(games > 0 ? [row(`2026-${m}-12`, "Games", games, "new controller")] : []),
];
const ROWS = [...month("02", 10_000), ...month("03", 10_000), ...month("04", 10_000), ...month("05", 12_000), ...month("06", 12_000), ...month("07", 12_000), ...month("08", 12_500, 180_000), row("2026-08-20", "Medicine", 90_000)];
const span = { from: "2026-08-01", to: TODAY, name: "August 2026" };
const KINDS = { wants: ["Games"], needs: ["Medicine"] };
const kindOf = (q: string) => readHabitsAsk(q, ROWS, TODAY)?.kind ?? null;

describe("an opinion asked for", () => {
  it("is told by what is asked, not by one word", () => {
    for (const q of ["what do you think about my spending habits", "review my spending", "analyze my finances", "how are my spending habits", "am I good with money"]) expect(kindOf(q), q).toBe("review");
    for (const q of ["how am I doing this month", "how is my month going", "how are my finances"]) expect(kindOf(q), q).toBe("month");
    for (const q of ["should I be worried", "am I doing okay with my budget?", "should I slow down", "do I need to slow down", "am I overspending", "am I spending too much"]) expect(kindOf(q), q).toBe("worry");
    for (const q of ["where is my money going", "where did all my money go", "saan napupunta pera ko"]) expect(kindOf(q), q).toBe("where");
    for (const q of ["is my spending getting worse", "are my expenses going up", "am I getting better with money"]) expect(kindOf(q), q).toBe("trend");
    for (const q of ["what should I cut", "where can I save money", "how can I spend less", "give me advice", "any tips on my spending", "what is my worst habit"]) expect(kindOf(q), q).toBe("cut");
  });
  it("is not another question that shares its words", () => {
    for (const q of ["review my spending in food", "should I cut my subscriptions", "how much should I cut from the 5000", "how is my wallet", "give me the total", "give me advice for my exam", "review my spending as pdf", "how am I going to pay the loan", "where is my money", "how do I add an entry", "what should I buy", "compare my spending with july"])
      expect(kindOf(q), q).toBeNull();
  });
  it("keeps the month named, and never one still to come", () => {
    expect(readHabitsAsk("review my spending in june", ROWS, TODAY)?.span).toMatchObject({ from: "2026-06-01", to: "2026-06-30" });
    expect(readHabitsAsk("review my spending in december 2026", ROWS, TODAY)).toBeNull();
  });
});

describe("whether it is getting worse", () => {
  it("sets three whole months against the three before, and names what grew", () => {
    const said = trendWords(ROWS, TODAY, formatMoney)!;
    expect(said).toContain("**Yes, it is going up: 15% more a month.** ₱1,380.00 a month went out in May to July, against ₱1,200.00 in February to April.");
    expect(said).toContain("- Food: ₱1,080.00, was ₱900.00");
  });
  it("is not said from too few months, and the month running is never judged", () => {
    expect(trendWords(ROWS.filter((t) => t.date >= "2026-06-01"), TODAY, formatMoney)).toBeNull();
    expect(trendWords(ROWS, TODAY, formatMoney)).not.toContain("August");
  });
});

describe("where to cut", () => {
  it("starts with what is past its usual, a want first, and leaves bills and needs out", () => {
    expect(cutLines(ROWS, span, KINDS).map((l) => l.name)).toEqual(["Games", "Food"]);
    const said = cutWords(ROWS, span, TODAY, KINDS, formatMoney)!;
    expect(said).toContain("**Start with Games.** It is ₱1,800.00 so far this month, and a usual month has none.");
    expect(said).toContain("- **Games**, a want: ₱1,800.00, not in a usual month. One entry, new controller (#");
    expect(said).toContain("Bills and subscriptions are not in it.");
    expect(said).not.toContain("Medicine");
    expect(said).not.toContain("Water");
  });
  it("says so when nothing is past its usual, and what one fewer a week gives back", () => {
    const said = cutWords(ROWS.filter((t) => t.item !== "Games"), span, TODAY, KINDS, formatMoney)!;
    expect(said).toContain("**Nothing is past its usual.** Food is the easiest to steer: ₱1,125.00 over 9 entries.");
    expect(said).toContain("One Food entry fewer a week is about ₱500.00 a month, at what one costs now.");
  });
  it("draws the same figures the words name", () => {
    const chart = cutChart([...ROWS, row("2026-08-02", "Fun", 40_000)], span, TODAY, KINDS)!;
    const spent = (item: string) => ROWS.filter((t) => t.item === item && t.date >= span.from && t.date <= TODAY).reduce((v, t) => v + costOf(t), 0);
    expect(chart.rows.find((r) => r.label === "Games")?.value).toBe(spent("Games"));
    expect(chart.total).toBe(chart.rows.reduce((v, r) => v + r.value, 0));
    expect(chart.against?.total).toBe(chart.rows.reduce((v, r) => v + (r.previous ?? 0), 0));
  });
  it("has no words for days with nothing spent", () => {
    expect(cutWords([], span, TODAY, KINDS, formatMoney)).toBeNull();
  });
});

describe("the budget in a sentence", () => {
  it("is what is left, what it is past, or nothing when none is set", () => {
    expect(budgetLine(500_000, 200_000, 2, formatMoney)).toBe("**Budget:** ₱2,000.00 of the ₱5,000.00 for spending is used, ₱3,000.00 left for 2 days.");
    expect(budgetLine(500_000, 600_000, 2, formatMoney)).toBe("**Budget:** ₱1,000.00 past the ₱5,000.00 set for spending.");
    expect(budgetLine(0, 600_000, 2, formatMoney)).toBe("");
    expect(habitsWorked("cut", "WORDS")).toMatch(/They asked where to cut[\s\S]*WORDS$/);
  });
});

describe("one kind asked about", () => {
  it("is read with its name, for a cut or for whether it has grown", () => {
    for (const q of ["what can I save on food", "what should I cut from food", "how can I spend less on food"]) expect(readHabitsAsk(q, ROWS, TODAY), q).toMatchObject({ kind: "cut", item: "Food" });
    for (const q of ["is my food getting more expensive", "has food gone up", "is water getting more expensive", "am I spending more and more on food"]) expect(readHabitsAsk(q, ROWS, TODAY), q).toMatchObject({ kind: "trend" });
    expect(readHabitsAsk("is water getting more expensive", ROWS, TODAY)?.item).toBe("Water");
  });
  it("says where it goes and what less of it gives back", () => {
    const said = cutOneWords([...ROWS, row("2026-08-27", "Food", 60_000, "for the party"), row("2026-08-26", "Food", 5_000, "coffee"), row("2026-08-25", "Food", 5_000, "Coffee")], "Food", span, TODAY, formatMoney)!;
    expect(said).toContain("**Food is ₱1,825.00 so far this month**, ₱745.00 more than the same days usually take. It is 12 entries, about ₱152.08 each.");
    expect(said).toContain("- coffee: ₱100.00, 2 times");
    expect(said).toMatch(/The biggest one is ₱600\.00 for the party \(#\d{4}\)\./);
    expect(said).toContain("Back at its usual, ₱745.00 would still be there.");
    expect(cutOneWords(ROWS, "Fun", span, TODAY, formatMoney)).toBeNull();
  });
  it("tells a price that went up from a habit that grew", () => {
    expect(trendOneWords(ROWS, "Food", TODAY, formatMoney)).toContain("**Yes, Food is going up: 20% more a month.**");
    expect(trendOneWords(ROWS, "Food", TODAY, formatMoney)).toContain("It is as often as before, 9 times a month. One costs more, ₱120.00 and was ₱100.00.");
    expect(trendOneWords(ROWS, "Water", TODAY, formatMoney)).toContain("**Water is about level.**");
  });
});

describe("should I slow down", () => {
  const at = (past: number, pace: string, rows: readonly Transaction[] = ROWS) => worryLead({ transactions: rows, asOf: TODAY, past, set: 200_000, pace }, formatMoney);
  const pay = { ...row("2026-08-01", "Salary", 900_000), type: "Revenue", category: "Revenue", fromWallet: "", toWallet: "Cash" } as unknown as Transaction;
  it("is yes or no first, with what says so", () => {
    expect(at(50_000, "**About as usual:** x")).toMatch(/^\*\*Yes, slow down\.\*\* Spending is ₱500\.00 past its ₱2,000\.00 budget and ₱[\d,.]+ more went out than came in this month\. The pace itself is a usual one/);
    expect(at(0, "**About as usual:** x", [...ROWS, pay])).toBe("**No.** It is inside the budget, and more came in than went out.");
    expect(at(0, "**More than usual:** x", [...ROWS, pay])).toBe("**Yes, slow down.** It is running ahead of a usual month.");
  });
});

describe("words around it", () => {
  it("never says for twice", () => {
    expect(noteFor("for the bike")).toBe(" for the bike");
    expect(noteFor("new controller")).toBe(" for new controller");
  });
  it("compares with the one month named", () => {
    expect(comparedPeriods("compare my spending with july", TODAY)).toMatchObject({ now: { from: "2026-08-01", to: TODAY }, before: { from: "2026-07-01", to: "2026-07-29" } });
    expect(comparedPeriods("is my food higher than in june", TODAY)?.before.from).toBe("2026-06-01");
    for (const q of ["chart my spending from july", "compare food and transport in july", "compare my spending with august"]) expect(comparedPeriods(q, TODAY), q).toBeNull();
  });
  it("puts a drawn chart in two sentences, its biggest moves by name", () => {
    const chart = { title: "t", by: "item", kind: "bars", direction: "spending", othersCount: 0, total: 900, rows: [{ label: "Food", value: 600, share: 1, count: 2, previous: 300 }, { label: "Fun", value: 300, share: 0.5, count: 1, previous: 500 }], against: { name: "July", now: "August", total: 800 } } as unknown as Chart;
    expect(chartInBrief(chart)).toBe("**PHP 1.00 more was spent** in August: PHP 9.00, against PHP 8.00 in July. Up the most: Food by PHP 3.00. Down the most: Fun by PHP 2.00.");
    expect(chartInBrief({ ...chart, against: undefined, rows: chart.rows.map((r) => ({ ...r, previous: undefined })) } as unknown as Chart)).toBe("**PHP 9.00 was spent in all.** Food (PHP 6.00) and Fun (PHP 3.00) are all of it.");
  });
});

/** 23 December 2026 sweep: "break down my food this month" was an entry with no amount, "How much was it?", and "should I cut down on food" had no answer of the app's. */
describe("one kind in full, and whether to cut it", () => {
  it.each(["break down my food this month", "give me a breakdown of food this month", "my food in detail", "full breakdown of my Food in July 2026", "analyze my food"])("%s", (q) => {
    expect(readHabitsAsk(q, ROWS, TODAY)).toMatchObject({ kind: "kind", item: "Food" });
  });
  it.each(["break down my food by wallet", "the food entries in detail", "break down my income", "break down my spending", "add details to my food entry"])("not: %s", (q) => expect(kindOf(q)).not.toBe("kind"));

  it("the total, its usual, what it went on, and the parts add up to it", () => {
    const words = kindWords(ROWS, "Food", span, TODAY, formatMoney, 200_000)!;
    const total = ROWS.filter((t) => t.item === "Food" && t.date >= span.from && t.date <= TODAY).reduce((v, t) => v + costOf(t), 0);
    expect(words).toContain(`**Food is ${formatMoney(total)} so far this month**`);
    expect(words).toContain("Its limit is ");
    expect(kindWords(ROWS, "Boats", span, TODAY, formatMoney)).toBeNull();
    const mixed = [...ROWS.map((t) => (t.item === "Food" ? { ...t, description: "rice meal" } : t)), row("2026-08-03", "Food", 5_000, "coffee"), row("2026-08-09", "Food", 7_000, "coffee")];
    const table = kindWords(mixed, "Food", span, TODAY, formatMoney)!;
    expect(table).toContain(`| Coffee | 2 | ${formatMoney(12_000)} |`);
  });

  it("should I: a yes or a no first", () => {
    expect(readHabitsAsk("should I cut down on food?", ROWS, TODAY)).toMatchObject({ kind: "cut", item: "Food", should: true });
    expect(readHabitsAsk("can I limit food to 500", ROWS, TODAY)).toBeNull();
    expect(readHabitsAsk("should I stop buying boats", ROWS, TODAY)).toBeNull();
    const words = cutOneWords(ROWS, "Food", span, TODAY, formatMoney, true)!;
    expect(words).toMatch(/^\*\*(?:Yes\.|A little\.|No need to\.|Only if you want the money for something else\.)\*\*/);
    expect(cutOneWords(ROWS, "Food", span, TODAY, formatMoney)).toMatch(/^\*\*Food is/);
  });
});

describe("what do you think of one kind (23 December 2026)", () => {
  it("opens with how it stands, never with a yes or a no to another question", () => {
    expect(readHabitsAsk("what do you think of my food in August 2026?", ROWS, TODAY)).toMatchObject({ kind: "cut", item: "Food", should: "view" });
    expect(readHabitsAsk("what do you think about my spending", ROWS, TODAY)).toMatchObject({ kind: "review" });
    const month = readHabitsAsk("what do you think of my food?", ROWS, TODAY)!.span;
    expect(cutOneWords(ROWS, "Food", month, TODAY, formatMoney, "view")).toMatch(/^\*\*(?:High|A little high|Normal|Low|New) for you\.\*\* \*\*Food is/);
  });
});

/** 24 December 2026: three purchases asked about were answered with a chart by day and another by month. "the charting is so random". */
describe("one kind, and a picture only where it tells something", () => {
  const few = [row("2026-08-04", "Hobby", 30_000, "a book"), row("2026-08-11", "Hobby", 25_000, "paint"), row("2026-08-15", "Hobby", 3_000, "tape")];
  it("a few entries are listed by number, with no chart", () => {
    const words = kindWords(few, "Hobby", span, TODAY, formatMoney)!;
    for (const t of few) expect(words).toContain(`| #${String(t.recordNumber).padStart(4, "0")} | Aug ${Number(t.date.slice(8))} | ${t.description} | ${formatMoney(t.amount)} |`);
    expect(kindChart(few, "Hobby", span)).toBeNull();
  });

  it("many are drawn by what they went on, and the bars add up", () => {
    const many = [...Array.from({ length: 5 }, (_, i) => row(`2026-08-0${i + 1}`, "Hobby", 10_000, "paint")), ...Array.from({ length: 4 }, (_, i) => row(`2026-08-1${i}`, "Hobby", 20_000, "books")), row("2026-08-20", "Hobby", 5_000, "tape")];
    const chart = kindChart(many, "Hobby", span)!;
    expect(chart.rows.map((r) => [r.label, r.value])).toEqual([["Books", 80_000], ["Paint", 50_000], ["Tape", 5_000]]);
    expect(chart.total).toBe(135_000);
    expect(kindWords(many, "Hobby", span, TODAY, formatMoney, 0, true)).toContain("The largest of them:");
  });

  it("is not drawn when most of it has no description", () => {
    expect(kindChart([...Array.from({ length: 9 }, (_, i) => row(`2026-08-0${i + 1}`, "Hobby", 10_000)), row("2026-08-20", "Hobby", 5_000, "tape"), row("2026-08-21", "Hobby", 5_000, "glue")], "Hobby", span)).toBeNull();
  });

  it.each(["How is this month going?", "how was last month", "how did my month go"])("%s", (q) => expect(kindOf(q)).toBe("month"));
});
