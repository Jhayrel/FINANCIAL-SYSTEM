import { describe, expect, it } from "vitest";

import { barsOf, chartHeading, figureCell, figureColumn, placeCharts, shownByChart, tableItems, type BarNames } from "./answerPicture";
import type { Chart } from "./charts";
import { readRich, type Segment } from "./richText";

const names: BarNames = { spending: ["Food", "Transport", "Repairs", "Water"], income: ["Salary", "Gift"], accounts: ["Cash", "Wallet A"] };
const list = (...lines: string[]): (readonly Segment[])[] => {
  const b = readRich(lines.map((l) => `- ${l}`).join("\n"))[0];
  return b?.kind === "list" ? [...b.items] : [];
};
const chart = (over: Partial<Chart>): Chart => ({ title: "Spending by item, August 2026", by: "item", kind: "bars", rows: [], total: 0, othersCount: 0, direction: "spending", ...over });

describe("a list of amounts in an answer, drawn as bars", () => {
  it("draws kinds of spending, with what each line said of them kept", () => {
    const bars = barsOf(list("Transport: ₱5,220.00", "**Food**: ₱4,296.00, across 13 entries", "Repairs: **₱610.00** (64%), for the bike chain #0048."), names, []);
    expect(bars?.tone).toBe("spending");
    expect(bars?.rows.map((r) => [r.label, r.value])).toEqual([["Transport", 522000], ["Food", 429600], ["Repairs", 61000]]);
    expect(bars?.rows[0]?.share).toBe(1);
    expect(bars?.rows[1]?.rest.map((s) => s.text).join("")).toBe("across 13 entries");
    expect(bars?.rows[2]?.rest.map((s) => s.text).join("")).toContain("#0048");
  });

  it("leaves the list as text when one amount was not traced to the ledger", () => {
    expect(barsOf(list("Transport: ₱5,220.00", "Food: ₱4,000.00"), names, [400000])).toBeNull();
  });

  it("draws months and accounts, never two sorts of thing together", () => {
    expect(barsOf(list("June 2026: ₱100.00", "July 2026: ₱200.00"), names, [])?.tone).toBe("plain");
    expect(barsOf(list("Cash: ₱100.00", "Wallet A: ₱200.00"), names, [])?.tone).toBe("plain");
    expect(barsOf(list("Salary: ₱100.00", "Gift: ₱200.00"), names, [])?.tone).toBe("revenue");
    expect(barsOf(list("Salary: ₱100.00", "Food: ₱200.00"), names, [])).toBeNull();
    expect(barsOf(list("Cash: ₱100.00", "Food: ₱200.00"), names, [])).toBeNull();
  });

  it("reads the amount first, and a name with nothing between", () => {
    expect(barsOf(list("₱120.00 for Food, up from July", "₱150.00 on Water"), names, [])?.rows.map((r) => [r.label, r.value, r.rest.map((s) => s.text).join("")])).toEqual([["Food", 12000, "up from July"], ["Water", 15000, ""]]);
    expect(barsOf(list("₱51.70 in November, from 5 entries", "₱31.22 in October"), names, [])?.rows.map((r) => r.label)).toEqual(["November", "October"]);
    expect(barsOf(list("Food ₱120.00", "Water ₱150.00"), names, [])?.rows).toHaveLength(2);
    expect(barsOf(list("Fooding ₱120.00", "Water ₱150.00"), names, [])).toBeNull();
  });

  it("lets one name it does not know sit among kinds, never a total or what is left", () => {
    expect(barsOf(list("Food: ₱500.00", "Water: ₱300.00", "Buffer: ₱148.00"), names, [])?.rows).toHaveLength(3);
    expect(barsOf(list("Food: ₱500.00", "Water: ₱300.00", "Total: ₱800.00"), names, [])).toBeNull();
    expect(barsOf(list("Food: ₱500.00", "Water: ₱300.00", "Left over: ₱800.00"), names, [])).toBeNull();
    expect(barsOf(list("Food: ₱500.00", "Laptop: ₱300.00", "Shoes: ₱800.00"), names, [])).toBeNull();
    expect(barsOf(list("Cash: ₱500.00", "Wallet A: ₱300.00", "Jar: ₱800.00"), names, [])).toBeNull();
  });

  it("draws nothing when every bar would be the same", () => {
    expect(barsOf(list("Week 1: ₱170.00", "Week 2: ₱170.00", "Week 3: ₱170.00"), names, [])).toBeNull();
    expect(barsOf(list("Week 1: ₱170.00", "Week 2: ₱70.00", "Week 3: ₱170.00"), names, [])?.rows).toHaveLength(3);
  });

  it("pairs a part with its whole", () => {
    const bars = barsOf(list("Food: ₱600.00 spent of ₱1,200.00 allocated. It covers 2 weeks.", "Transport: ₱170.00 spent of ₱560.00 allocated"), names, []);
    expect(bars?.pair).toEqual({ kind: "of", names: ["spent", "allocated"] });
    expect(bars?.rows.map((r) => [r.value, r.second, r.share])).toEqual([[60000, 120000, 0.5], [17000, 56000, 17000 / 56000]]);
    expect(bars?.rows[0]?.rest.map((s) => s.text).join("")).toBe("It covers 2 weeks");
    // Past its whole: a full bar, never one wider than its box.
    expect(barsOf(list("Food: ₱900.00 of ₱300.00", "Water: ₱100.00 of ₱300.00"), names, [])?.rows[0]?.share).toBe(1);
  });

  it("pairs two times, named in the answer's own words, and money in with money out", () => {
    const vs = barsOf(list("Food: ₱120.00 in November vs ₱300.00 in May", "Water: ₱0 in November vs ₱150.00 in May"), names, []);
    expect(vs?.pair).toEqual({ kind: "vs", names: ["November", "May"] });
    expect(vs?.rows.map((r) => [r.value, r.second])).toEqual([[12000, 30000], [0, 15000]]);
    const flow = barsOf(list("2026: ₱900.00 earned vs ₱400.00 spent", "2025: ₱700.00 earned vs ₱800.00 spent (from May)"), names, []);
    expect(flow?.pair?.kind).toBe("flow");
    expect(flow?.rows[1]?.rest.map((s) => s.text).join("")).toBe("(from May)");
    expect(barsOf(list("June: ₱900.00 in, ₱400.00 out", "July: ₱700.00 in, ₱800.00 out"), names, [])?.rows.map((r) => [r.value, r.second])).toEqual([[90000, 40000], [70000, 80000]]);
  });

  it("never pairs lines that are not alike, and keeps both words of each", () => {
    const bars = barsOf(list("Food: ₱120.00 in November vs ₱300.00 in May", "Water: ₱150.00"), names, []);
    expect(bars?.pair).toBeUndefined();
    expect(bars?.rows[0]?.rest.map((s) => s.text).join("")).toBe("in November vs ₱300.00 in May");
    expect(barsOf(list("Food: ₱120.00 of ₱300.00", "Water: ₱150.00 of ₱200.00"), names, [30000])?.pair).toBeUndefined();
  });

  it("leaves words, steps and names it does not know as they are", () => {
    expect(barsOf(list("Safe to spend: ₱100.00", "Food: ₱200.00"), names, [])).toBeNull();
    expect(barsOf(list("Food: ₱100.00"), names, [])).toBeNull();
    expect(barsOf(list("Food: ₱100.00", "Food: ₱200.00"), names, [])).toBeNull();
    expect(barsOf(list("Food: keep it near ₱100.00", "Water: ₱200.00"), names, [])).toBeNull();
  });

  it("does not draw the rows a chart in the same answer already shows", () => {
    const bars = barsOf(list("Food: ₱120.00", "Water: ₱150.00"), names, [])!;
    const rows = [{ label: "Food", value: 12000, share: 0.8, count: 1 }, { label: "Water", value: 15000, share: 1, count: 1 }];
    expect(shownByChart(bars, [chart({ rows })])).toBe(true);
    expect(shownByChart(bars, [chart({ rows: rows.map((r) => ({ ...r, value: r.value * 5 })) })])).toBe(false);
  });
});

describe("where a chart goes in the answer", () => {
  const flow = chart({ measure: "flow", by: "month", title: "Money in and out, 2026", direction: "revenue" });
  const went = chart({});

  it("puts each under its own heading, after the words there", () => {
    const blocks = readRich(`Opening.\n\n## ${chartHeading(flow)}\nWords.\n\n## ${chartHeading(went)}\nMore words.\n\n## What to do\n1. Pay it.`);
    const at = placeCharts(blocks, [flow, went]);
    expect([...at.keys()]).toEqual([2, 4]);
    expect(at.get(4)?.[0]?.title).toBe(went.title);
  });

  it("finds the part that speaks of it when the headings are the model's own", () => {
    const blocks = readRich("Opening.\n\n**Earning and Income Breakdown**\nSalary.\n\n**Spending Habit and Patterns**\nFood.");
    expect([...placeCharts(blocks, [went]).keys()]).toEqual([4]);
  });

  it("drops none: with nothing that speaks of it, after the opening", () => {
    const at = placeCharts(readRich("Just one line."), [flow, went]);
    expect(at.get(0)?.length).toBe(2);
  });
});

describe("a heading on a line of its own", () => {
  it("is never run into the words under it", () => {
    const [a, b] = readRich("Earning and Income Breakdown\nYour income this month totals ₱5,000.00.");
    expect(a).toMatchObject({ kind: "paragraph", heading: true });
    expect(b).toMatchObject({ kind: "paragraph", spans: [{ text: "Your income this month totals ₱5,000.00." }] });
  });

  it("is not made of a wrapped sentence", () => {
    expect(readRich("You spent more on food\nthan last month.")).toHaveLength(1);
    expect(readRich("**Spend less on food.**")).toMatchObject([{ kind: "paragraph" }]);
  });
});

describe("a table of amounts", () => {
  const table = (md: string) => {
    const b = readRich(md)[0];
    if (b?.kind !== "table") throw new Error("not a table");
    return b;
  };
  it("with one amount a row is drawn as a list of amounts is", () => {
    const items = tableItems(table("| Kind | Spent |\n|---|---|\n| Food | PHP 120.00 |\n| **Water** | PHP 150.00 |"));
    expect(barsOf(items ?? [], names, [])?.rows.map((r) => [r.label, r.value])).toEqual([["Food", 12000], ["Water", 15000]]);
  });
  it("with two amounts a row stays a table, figures to the right", () => {
    const t = table("| Month | In | Out |\n|---|---|---|\n| July | ₱9,000.00 | ₱4,351.00 |");
    expect(tableItems(t)).toBeNull();
    expect(t.rows[0]?.map(figureCell)).toEqual([false, true, true]);
    expect(["12%", "-₱5.00", "₱1,000", "3"].map((x) => figureCell([{ text: x, bold: false }]))).toEqual([true, true, true, true]);
    expect(["Food", "₱5.00 more", "Aug 9"].map((x) => figureCell([{ text: x, bold: false }]))).toEqual([false, false, false]);
    // One cell in words does not send a column of amounts to the left.
    const column = (...cells: string[]) => figureColumn(cells.map((x) => [{ text: x, bold: false }]));
    expect([column("₱5.00", "Never", "6 months"), column("Same", "Never"), column("₱5.00", "a whole sentence about it"), column("₱5.00", "")]).toEqual([true, false, false, true]);
  });
});
