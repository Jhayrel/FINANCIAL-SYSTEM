import { describe, expect, it } from "vitest";

import { asksChartColour, buildChart, holdsTheOther, periodsSaid, wholeOverPart, drawsBack, pointsAtScreen, chartLabel, isChartFollowUp, wantsChart, wantsReport } from "./charts";
import { totalsFor } from "./totals";
import type { Transaction } from "./types";

let n = 0;
const row = (over: Partial<Transaction> = {}): Transaction => {
  n += 1;
  return {
    id: `t-${n}`,
    recordNumber: n,
    date: "2026-08-10",
    type: "Spending",
    fromWallet: "Cash",
    toWallet: "",
    category: "Spending",
    item: "Food",
    description: "",
    amount: 10000,
    fee: 0,
    total: 10000,
    notes: "",
    status: "Paid",
    ...over,
  };
};

const ASOF = "2026-08-29";

const ledger: Transaction[] = [
  row({ item: "Food", amount: 50000, total: 50000 }),
  row({ item: "Food", amount: 30000, total: 30000 }),
  row({ item: "Gas", amount: 20000, total: 20000, fromWallet: "Gcash" }),
  row({ item: "School", amount: 100000, total: 100000, category: "Bills" }),
  row({ date: "2026-05-04", item: "Food", amount: 70000, total: 70000 }),
];

describe("wantsChart and wantsReport", () => {
  it("knows when you asked to see something", () => {
    for (const q of ["show me a chart", "pie of this month", "graph my spending"]) {
      expect(wantsChart(q), q).toBe(true);
    }
    // A breakdown may be wanted written: answered in words, the picture offered (13 October 2026).
    expect(wantsChart("breakdown")).toBe(false);
  });

  it("knows when you asked to be told instead", () => {
    expect(wantsReport("give me a report")).toBe(true);
    expect(wantsReport("summarise the month")).toBe(true);
    // Asking to see it wins: a chart is what was asked for.
    expect(wantsReport("chart summary")).toBe(false);
  });

  it("leaves an ordinary question alone", () => {
    expect(wantsChart("how much did I spend on food")).toBe(false);
    expect(wantsReport("I spent 100 on food")).toBe(false);
  });
});

describe("buildChart", () => {
  it("groups this month by item, largest first, in centavos", () => {
    const chart = buildChart("show me a chart", ledger, ASOF);
    expect(chart?.by).toBe("item");
    expect(chart?.title).toContain("August 2026");
    expect(chart?.rows.map((r) => r.label)).toEqual(["School", "Food", "Gas"]);
    expect(chart?.rows[0]?.value).toBe(100000);
    // 500 + 300 food, 200 gas, 1000 school
    expect(chart?.total).toBe(200000);
  });

  it("counts how many rows made each bar", () => {
    const chart = buildChart("chart", ledger, ASOF);
    expect(chart?.rows.find((r) => r.label === "Food")?.count).toBe(2);
  });

  it("scales the bars against the largest, not the total", () => {
    const chart = buildChart("chart", ledger, ASOF);
    expect(chart?.rows[0]?.share).toBe(1);
    expect(chart?.rows[1]?.share).toBeCloseTo(0.8, 5);
  });

  it("reads months in order, not by size", () => {
    const chart = buildChart("chart my spending per month", ledger, ASOF);
    expect(chart?.by).toBe("month");
    // The months between with nothing in them are zeros on the line, not gaps (4 October 2026).
    expect(chart?.rows.map((r) => r.label)).toEqual(["May 2026", "June 2026", "July 2026", "August 2026"]);
    expect(chart?.rows.map((r) => r.value).slice(1, 3)).toEqual([0, 0]);
  });

  it("groups by wallet when asked", () => {
    const chart = buildChart("chart by wallet", ledger, ASOF);
    expect(chart?.by).toBe("wallet");
    expect(chart?.rows.map((r) => r.label).sort()).toEqual(["Cash", "Gcash"]);
  });

  it("takes a month named in the question", () => {
    const chart = buildChart("show me May", ledger, ASOF);
    expect(chart?.title).toContain("May 2026");
    expect(chart?.total).toBe(70000);
  });

  it("takes the year when asked for it", () => {
    expect(buildChart("chart this year", ledger, ASOF)?.total).toBe(270000);
  });

  /** A picture of nothing says nothing while looking like it says something. */
  it("returns nothing when the window is empty", () => {
    expect(buildChart("chart January", ledger, ASOF)).toBeNull();
    expect(buildChart("chart", [], ASOF)).toBeNull();
  });

  it("keeps bars short by folding the smallest into one Other bar, so they still add up to the total", () => {
    const many = Array.from({ length: 20 }, (_, i) =>
      row({ item: `Thing ${i}`, amount: (i + 1) * 1000, total: (i + 1) * 1000 }),
    );
    const chart = buildChart("chart", many, ASOF);
    expect(chart?.rows.length).toBe(12);
    expect(chart?.rows[11]?.label).toBe("Other (9)");
    expect(chart?.othersCount).toBe(0);
    expect(chart?.rows.reduce((s, r) => s + r.value, 0)).toBe(chart?.total);
  });

  it("shows every row up to twelve, with nothing left off (owner, 17 December 2026)", () => {
    const twelve = Array.from({ length: 12 }, (_, i) => row({ item: `Thing ${i}`, amount: (i + 1) * 1000, total: (i + 1) * 1000 }));
    const chart = buildChart("chart", twelve, ASOF);
    expect(chart?.rows.map((r) => r.label)).not.toContain("Other (1)");
    expect(chart?.rows.length).toBe(12);
    expect(chart?.othersCount).toBe(0);
  });

  /** A transfer between your own wallets is not spending; only its fee is. */
  it("counts a transfer to your own wallet as its fee only", () => {
    const moved = [
      row({
        type: "Transfer",
        category: "Transfer",
        item: "",
        fromWallet: "Cash",
        toWallet: "Gcash",
        amount: 100000,
        fee: 1500,
        total: 101500,
      }),
    ];
    expect(buildChart("chart", moved, ASOF)?.total).toBe(1500);
  });

  it("counts a transfer that left your accounts in full", () => {
    const sent = [
      row({
        type: "Transfer",
        category: "Transfer",
        item: "",
        fromWallet: "Cash",
        toWallet: "",
        amount: 100000,
        fee: 1500,
        total: 101500,
      }),
    ];
    expect(buildChart("chart", sent, ASOF)?.total).toBe(101500);
  });

  it("leaves income out of a spending chart", () => {
    const income = [
      row({ type: "Revenue", category: "Revenue", item: "Allowance", fromWallet: "", toWallet: "Maya" }),
    ];
    expect(buildChart("chart", income, ASOF)).toBeNull();
  });
});

describe("chartLabel", () => {
  it("writes centavos as pesos", () => {
    expect(chartLabel(100000)).toBe("PHP 1,000.00");
    expect(chartLabel(1)).toBe("PHP 0.01");
  });
});

describe("a chart never invents its own arithmetic", () => {
  /**
   * The bug these exist to stop.
   *
   * This file had its own definition of spending, and it over-counted 2026 by
   * PHP 13,128.00 by counting Spending rows whose category is blank and
   * ignoring debt interest. Every test above passed throughout, because they
   * all used rows the two definitions happened to agree on. A chart that
   * disagrees with the Insights screen about the year is worse than no chart.
   */
  const awkward: Transaction[] = [
    row({ item: "Food", category: "Spending", amount: 10000, total: 10000 }),
    // Counted by the old definition, ignored by the app's: no category.
    row({ item: "Mystery", category: "", amount: 99900, total: 99900 }),
    // Ignored by the old definition, counted by the app's: debt interest.
    row({
      type: "Debt",
      category: "",
      item: "",
      debtId: "d1",
      debtEffect: "interest",
      amount: 18879,
      total: 18879,
    }),
    // Between the owner's own wallets: the fee, not the thousand.
    row({
      type: "Transfer",
      category: "Transfer",
      item: "",
      fromWallet: "Cash",
      toWallet: "Gcash",
      amount: 100000,
      fee: 1500,
      total: 101500,
    }),
  ];

  it("agrees with totalsFor for the window it drew", () => {
    const chart = buildChart("chart", awkward, ASOF);
    expect(chart?.total).toBe(totalsFor(awkward).total);
  });

  it("leaves out a Spending row with no category, as the app does", () => {
    const chart = buildChart("chart", awkward, ASOF);
    expect(chart?.rows.map((r) => r.label)).not.toContain("Mystery");
  });

  it("counts debt interest, as the app does", () => {
    // 100.00 food + 188.79 interest + 15.00 fee
    expect(buildChart("chart", awkward, ASOF)?.total).toBe(10000 + 18879 + 1500);
  });

  it("agrees with totalsFor for every grouping of the same window", () => {
    for (const q of ["chart", "chart by wallet", "chart by category", "chart per month"]) {
      const chart = buildChart(q, awkward, ASOF);
      expect(chart?.total, q).toBe(totalsFor(awkward).total);
    }
  });
});

describe("isChartFollowUp", () => {
  /** "How about this month?" straight after a chart, answered in prose. */
  it("reads a bare period as another chart when one is on screen", () => {
    expect(isChartFollowUp("How about this month?", true)).toBe(true);
    expect(isChartFollowUp("May", true)).toBe(true);
    expect(isChartFollowUp("per month", true)).toBe(true);
    expect(isChartFollowUp("by wallet", true)).toBe(true);
  });

  it("reads the short windows and a new shape as another chart", () => {
    expect(isChartFollowUp("how about this week", true)).toBe(true);
    expect(isChartFollowUp("today only", true)).toBe(true);
    expect(isChartFollowUp("last 10 days", true)).toBe(true);
    expect(isChartFollowUp("since july", true)).toBe(true);
    expect(isChartFollowUp("as a line", true)).toBe(true);
    expect(isChartFollowUp("make it a donut", true)).toBe(true);
  });

  it("is nothing without a chart to follow", () => {
    expect(isChartFollowUp("How about this month?", false)).toBe(false);
  });

  it("leaves a real question alone", () => {
    expect(isChartFollowUp("how much did I spend in May", true)).toBe(false);
    expect(isChartFollowUp("what happened in May", true)).toBe(false);
  });

  it("leaves a sentence alone, however it mentions a month", () => {
    expect(isChartFollowUp("I spent 500 in May on food and it was too much", true)).toBe(false);
  });

  it("does not match a month name inside a longer word", () => {
    expect(isChartFollowUp("maybe", true)).toBe(false);
  });

  it("is nothing for a message naming no period", () => {
    expect(isChartFollowUp("thanks", true)).toBe(false);
    expect(isChartFollowUp("", true)).toBe(false);
  });
});

describe("asksChartColour", () => {
  it("reads a request to recolour a chart", () => {
    expect(asksChartColour("change the colors")).toBe(true);
    expect(asksChartColour("make it blue")).toBe(true);
    expect(asksChartColour("can you use different colours for the chart")).toBe(true);
    expect(asksChartColour("adapt the colors")).toBe(true);
  });

  it("leaves money and questions about spending alone", () => {
    expect(asksChartColour("chart my spending this week")).toBe(false);
    expect(asksChartColour("spent 200 on a blue shirt")).toBe(false);
    expect(asksChartColour("what does red mean")).toBe(false);
  });
});

describe("pointsAtScreen", () => {
  it("reads a pick on the calendar, chart or no chart", () => {
    expect(pointsAtScreen("chart what I picked", true)).toBe(true);
    expect(pointsAtScreen("chart the selected days", false)).toBe(true);
    expect(pointsAtScreen("graph the range", true)).toBe(true);
  });

  it("takes a bare this to mean the screen only before any chart", () => {
    expect(pointsAtScreen("chart this", false)).toBe(true);
    expect(pointsAtScreen("chart this", true)).toBe(false);
  });

  it("is nothing for a chart that points at nothing", () => {
    expect(pointsAtScreen("chart my spending", false)).toBe(false);
  });
});

describe("the answer just given, drawn (26 October 2026)", () => {
  it("reads 'let see it in trend' and its kin as a picture of it", () => {
    expect(drawsBack("let see it in trend")).toBe("trend");
    expect(drawsBack("show that in a pie")).toBe("pie");
    expect(drawsBack("chart it")).toBe("chart");
    expect(drawsBack("can I see it as bars")).toBe("bars");
    expect(drawsBack("show my food spending as a trend")).toBeNull();
    expect(drawsBack("what is it")).toBeNull();
  });

  it("charts a three-letter subject the entries mention, not all spending", () => {
    const rows: Transaction[] = [
      { id: "g1", recordNumber: 1, date: "2026-07-03", type: "Spending", fromWallet: "Cash", toWallet: "", category: "Spending", item: "Self Care", description: "gym day pass", amount: 7000, fee: 0, total: 7000, notes: "", status: "Paid" },
      { id: "f1", recordNumber: 2, date: "2026-07-04", type: "Spending", fromWallet: "Cash", toWallet: "", category: "Spending", item: "Food", description: "lunch", amount: 20000, fee: 0, total: 20000, notes: "", status: "Paid" },
    ];
    const chart = buildChart("Gym spending trend", rows, "2026-07-31");
    expect(chart?.title).toContain("Gym");
    expect(chart?.total).toBe(7000);
  });
});

describe("a part and the whole that holds it are not two periods (owner, 18 December 2026: \"Wrong\")", () => {
  const pay = (date: string, amount: number) => row({ date, type: "Revenue", category: "Revenue", fromWallet: "", toWallet: "Cash", item: "Salary", amount, total: amount });
  const income = [pay("2026-06-15", 900_000), pay("2026-07-15", 900_000), pay("2026-08-15", 450_000)];

  it("never sets this month against this year", () => {
    expect(periodsSaid("this month", "this year", ASOF)).toBeNull();
    expect(periodsSaid("this year", "this month", ASOF)).toBeNull();
    expect(periodsSaid("this month", "last month", ASOF)).not.toBeNull();
  });

  it("reads 'earnings this month this year' as the year month by month", () => {
    const chart = buildChart("show me the earnings this month this year", income, ASOF);
    expect(chart?.against).toBeUndefined();
    expect(chart?.by).toBe("month");
    expect(chart?.total).toBe(2_250_000);
  });

  it("drops a nested pair handed in by the model, and draws the question alone", () => {
    const nested = periodsSaid("this month", "last month", ASOF);
    if (!nested) throw new Error("expected a pair");
    const whole = { now: nested.now, before: { from: "2026-01-01", to: "2026-12-31", name: "2026" } };
    expect(buildChart("earnings this month", income, ASOF, undefined, whole)?.against).toBeUndefined();
  });

  it("still compares when asked to, and leaves two separate periods alone", () => {
    expect(wholeOverPart("compare this month with this year")).toBe("compare this month with this year");
    expect(holdsTheOther({ from: "2026-08-01", to: "2026-08-31" }, { from: "2026-07-01", to: "2026-07-31" })).toBe(false);
  });
});

describe("grouping, with something left out", () => {
  it("does not take the kinds left out as how to group", () => {
    const row = (n: number, item: string, category: string): Transaction => ({ id: `w${n}`, recordNumber: n, date: "2026-08-0" + n, type: "Spending", fromWallet: "Cash", toWallet: "", category, item, description: "", amount: 100_00 * n, fee: 0, total: 100_00 * n, status: "" }) as unknown as Transaction;
    const rows = [row(1, "Food", "Spending"), row(2, "Gas", "Spending"), row(3, "Water", "Bills"), row(4, "Disney", "Subscriptions")];
    const chart = buildChart("pie chart of my spending this month without bills and subscriptions", rows, "2026-08-29");
    expect(chart?.by).toBe("item");
    expect(chart?.rows.map((r) => r.label).sort()).toEqual(["Food", "Gas"]);
  });
});

