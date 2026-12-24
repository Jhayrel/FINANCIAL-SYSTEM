/** What a question leaves out (23 December 2026 sweep). */
import { describe, expect, it } from "vitest";

import { carryOn, type CarryLists } from "./carryOn";
import { buildChart } from "./charts";
import { figureAnswer, readFigureAsk } from "./figureAsk";
import { readLeftOut } from "./leaveOut";
import { DEBTS, LISTS, ROWS, TODAY } from "./smallLedger.testkit";

const out = (said: string) => readLeftOut(said, LISTS);
const ask = (said: string) => readFigureAsk(said, { reference: LISTS, asOf: TODAY });
const words = (said: string): string => {
  const a = ask(said);
  return a ? figureAnswer(a, ROWS, TODAY).words : "";
};
const lists: CarryLists = { asOf: TODAY, reference: LISTS, transactions: ROWS, debts: DEBTS, plans: [], card: false };
const next = (...said: string[]): string => {
  const c = carryOn(said[said.length - 1]!, said.slice(0, -1), lists);
  return c && "text" in c ? c.text : "";
};

describe("the names left out, and the question without them", () => {
  it("reads the many ways of saying it, and keeps the month", () => {
    expect(out("how much did I spend in july without bills")).toEqual({ rest: "how much did I spend in july", but: ["Bills"] });
    expect(out("how much did I spend without bills in july?")).toEqual({ rest: "how much did I spend in july?", but: ["Bills"] });
    expect(out("spending in july except food and gas")).toEqual({ rest: "spending in july", but: ["Food", "Gas"] });
    expect(out("not counting my subscriptions, food or transport")?.but).toEqual(["Subscriptions", "Food", "Transport"]);
    expect(out("take the food out")).toEqual({ rest: "", but: ["Food"] });
    expect(out("excluding the internet and transfer fees")?.but).toEqual(["Home Internet", "Transaction Fee"]);
  });
  it("leaves alone what names nothing on the lists", () => {
    for (const said of ["how much can I spend without touching my savings", "transfer 500 minus the fee I paid Dan", "without a budget", "take out 500 from wallet b", "how much did I spend"]) {
      const read = out(said);
      expect(read === null || read.but.every((b) => b === "Transaction Fee"), said).toBe(true);
    }
    expect(out("take out 500 from wallet b")).toBeNull();
  });
});

describe("a sum without them", () => {
  it("says the sum, what they came to, and the month before counted the same way", () => {
    // July: Water 150, Food 150 and 411, Home Internet 999, Transport 300. The rest is Food and Transport.
    expect(words("how much did I spend in july without bills")).toBe("**₱861.00 in July 2026, without bills**, over 3 entries. Bills were ₱1,149.00 of the ₱2,010.00 in all. June 2026 came to ₱300.00 counted the same way.");
    expect(words("how much did I spend on everything except food last month")).toMatch(/^\*\*₱1,449\.00 in July 2026, without Food\*\*, over 3 entries\. Food was ₱561\.00 of the ₱2,010\.00 in all\./);
  });
  it("compares a month still running with the same days", () => {
    expect(words("total spending this month without bills")).toMatch(/^\*\*₱730\.00 (?:so far )?in August 2026(?: so far)?, without bills\*\*.*The same days of July 2026 came to ₱861\.00 counted the same way\.$/);
  });
  it("says so when nothing went to them", () => {
    expect(words("how much did I spend in june without subscriptions")).toContain("Nothing went to subscriptions then, so that is all of it.");
  });
  it("works in an average, a highest month and a share of income", () => {
    expect(ask("how much do I spend a month without bills")).toMatchObject({ kind: "average", per: "month", of: { but: ["Bills"] } });
    expect(words("how much do I spend a month without bills")).toMatch(/^\*\*Without bills, you spend ₱580\.50 a month/);
    expect(words("which month did I spend the most without bills")).toMatch(/^\*\*July 2026 is the month you spent the most without bills: ₱861\.00/);
    expect(ask("what percent of my income did I spend in july without bills")).toMatchObject({ kind: "ofIncome", of: { but: ["Bills"] } });
  });
  it("is not read where it means something else", () => {
    for (const said of ["how much can I spend without bills", "show my entries in july except food", "what percent of my income did I save without bills", "how much is left after bills"]) expect(ask(said), said).toBeNull();
  });
});

describe("said after a sum or a chart", () => {
  it("is the same question without them, and stays so in the next month", () => {
    expect(next("how much did I spend in july", "and without bills")).toBe("how much did I spend without bills in July 2026");
    expect(next("how much did I spend in july", "without bills", "and food?")).toBe("how much did I spend on Food in July 2026");
    expect(next("how much did I spend in july", "without bills", "and in june?")).toBe("how much did I spend without bills in June 2026");
    expect(next("how much did I spend in july", "without bills", "and without food")).toBe("how much did I spend without bills and Food in July 2026");
    expect(next("what is my average spending per month", "not counting bills")).toBe("what is my average spending without bills per month");
  });
  it("is the chart without them", () => {
    expect(next("chart my spending in july 2026", "without bills")).toBe("chart my spending in july 2026 without bills");
    const chart = buildChart("chart my spending in july 2026 without bills", ROWS, TODAY)!;
    expect(chart.total).toBe(86_100);
    expect(chart.title).toBe("Spending without bills by item, July 2026");
    expect(chart.rows.map((r) => r.label)).toEqual(["Food", "Transport"]);
    expect(chart.scope).toContain("Leaves out bills PHP 1,149.00.");
  });
});
