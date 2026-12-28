import { describe, expect, it } from "vitest";
import { asksTheBasis, asksWhatAMonthTakes, basisWords, debtMadeWords, inAndOutWords, isMuchWords, kindChangeWords, mineWords, monthAheadWords, plansCountedWords, finishPlanWords, readAskedFigure, todayWords, unfinishedWords, type Ahead } from "./askedFigures";
import { positionOf, type DebtPosition } from "./debt";
import type { PlanView } from "./planner";
import { DEBTS, LISTS, ROWS, TODAY } from "./smallLedger.testkit";

const ctx = { asOf: TODAY, kinds: LISTS.spendingTypes.map((k) => k.name), debts: DEBTS };
const kind = (said: string): string | null => readAskedFigure(said, ctx)?.kind ?? null;

describe("the questions with one worked answer", () => {
  it.each([
    ["How much of my money is really mine, not borrowed or held for someone?", "mine"],
    ["how much of my Bank Loan is interest and how much is what I borrowed?", "debtMade"],
    ["Which plans are counted in today's safe to spend and which are not?", "plansCounted"],
    ["show my income and spending this month and last month", "inAndOut"],
    ["compare my food spending this month and last month and explain what changed", "kindChange"],
    ["is 19k on food this month bad?", "isMuch"],
    ["is 500 for pets too much?", "isMuch"],
  ])("%s", (said, is) => expect(kind(said)).toBe(is));

  it.each([
    "I borrowed 500 from the bank with interest",
    "plan 500 for pets",
    "food 500 cash",
    "is my budget ok?",
    "show my income this month",
    "how much did I spend on food this month",
    "compare my food budget this month and last month and explain",
  ])("leaves the rest: %s", (said) => expect(kind(said)).toBeNull());

  it("reads the figure whole", () => {
    expect(readAskedFigure("is 1,250.50 on food a lot?", ctx)).toMatchObject({ item: "Food", amount: 125050 });
    expect(readAskedFigure("is 2k on food a lot?", ctx)).toMatchObject({ amount: 200000 });
  });
});

const position = (id: string, over: Partial<DebtPosition>): DebtPosition => ({ ...positionOf(DEBTS.find((d) => d.id === id)!, [], TODAY), ...over });

describe("what is really theirs", () => {
  it("takes out what is owed and what is held for others", () => {
    const words = mineWords({ wallets: 100000, savings: 50000 }, [
      position("loan", { outstanding: 40000 }),
      { ...position("ben", { outstanding: 10000 }), debt: { ...DEBTS[2]!, form: "pass-through" } },
      position("ana", { outstanding: 20000 }),
    ]);
    expect(words).toContain("₱1,000.00 of the ₱1,500.00");
    expect(words).toContain("−₱400.00 (Bank Loan ₱400.00)");
    expect(words).toContain("hold for others: −₱100.00");
    expect(words).toContain("₱200.00 is also owed to you");
  });
  it("says all of it, or none of it, plainly", () => {
    expect(mineWords({ wallets: 100000, savings: 0 }, [])).toContain("All of it: ₱1,000.00");
    expect(mineWords({ wallets: 10000, savings: 0 }, [position("loan", { outstanding: 40000 })])).toContain("None of it");
  });
});

it("says what a debt is made of", () => {
  const words = debtMadeWords(position("loan", { drawn: 100000, charged: 5000, interestPaid: 2500, repaid: 60000, outstanding: 45000 }));
  expect(words).toContain("borrowed ₱1,000.00, and it has cost ₱75.00");
  expect(words).toContain("7.5%");
  expect(words).toContain("You owe ₱450.00 on it now");
});

it("says which plans are counted, and why the others are not", () => {
  const view = (title: string, over: object, plan: object): PlanView =>
    ({ plan: { title, due: "2026-08-31", dueKind: "day", setAside: true, ...plan }, state: "open", left: 50000, counts: false, words: "Due in 2 days", goal: null, ...over }) as unknown as PlanView;
  const words = plansCountedWords([view("Shoes", { counts: true }, {}), view("Trip", {}, { due: "2026-11-01" }), view("Bike", {}, { due: "", dueKind: "none" }), view("Desk", {}, { setAside: false }), view("Old", { state: "paid" }, {})]);
  expect(words).toContain("1 of your 4 open plans are counted, ₱500.00 held back");
  expect(words).toContain("Shoes: ₱500.00, due in 2 days");
  expect(words).toContain("Trip: ₱500.00. It is for November 2026, so it counts from then.");
  expect(words).toContain("Bike: ₱500.00. It has no date yet.");
  expect(words).toContain("Desk: ₱500.00. It is set to be left out.");
  expect(words).not.toContain("Old");
});

const pair = { now: { from: "2026-08-01", to: "2026-08-29", name: "August 2026" }, before: { from: "2026-07-01", to: "2026-07-31", name: "July 2026" } } as const;

it("puts both sides of the money over two periods", () => {
  const words = inAndOutWords(ROWS, pair);
  expect(words).toContain("₱5,000.00 came in and ₱890.00 was spent");
  expect(words).toContain("| Income | ₱5,000.00 | ₱9,000.00 | −₱4,000.00 |");
  expect(words).toContain("| Spent | ₱890.00 | ₱2,010.00 | −₱1,120.00 |");
  expect(inAndOutWords(ROWS, { ...pair, before: { from: "2025-08-01", to: "2025-08-31", name: "August 2025" } })).toContain("Nothing is recorded for August 2025");
});

it("splits why a kind moved into how often and how much, and the two add up", () => {
  const words = kindChangeWords("Food", ROWS, pair);
  expect(words).toContain("Food is ₱441.00 less");
  expect(words).toContain("once, against 2 times. That alone is ₱280.50 less");
  expect(words).toContain("₱120.00 on average, against ₱280.50. That is ₱160.50 less");
  expect(words).toContain("The main reason is how often");
});

it("judges a figure by their own months", () => {
  expect(isMuchWords("Food", 200000, ROWS, TODAY)).toContain("Yes, that is a lot for you.");
  expect(isMuchWords("Food", 200000, ROWS, TODAY)).toContain("₱120.00 of Food so far in August, not ₱2,000.00");
  expect(isMuchWords("Pets", 5000, ROWS, TODAY)).toContain("no usual month");
});

const ahead: Ahead = { name: "September 2026", spending: 80000, billsSubs: 116000, total: 196000, low: 70000, high: 100000, income: 500000, debtDue: 0, read: ["2026-06", "2026-07"] };

it("lays out a month ahead, its plans on top", () => {
  const words = monthAheadWords(ahead, [{ title: "Shoes", amount: 50000 }]);
  expect(words).toContain("About ₱2,460.00 in September 2026, ₱500.00 of it planned".replace("2026, ₱", "2026**, ₱"));
  expect(words).toContain("leave about ₱2,540.00");
  expect(words).toContain("June 2026 to July 2026");
});

it("shows the months an estimate stands on", () => {
  const words = basisWords(ahead, ROWS);
  expect(words).toContain("| June 2026 | ₱300.00 | ₱999.00 | ₱9,000.00 |");
  expect(words).toContain("| July 2026 | ₱861.00 | ₱1,149.00 | ₱9,000.00 |");
});

it("knows a month asked ahead and an estimate questioned", () => {
  for (const said of ["how much will I spend in January?", "how much will next month cost me", "how much do you think I will spend in December"]) expect(asksWhatAMonthTakes(said), said).toBe(true);
  for (const said of ["how much will I spend on food", "how much can I spend this month", "how much will I spend if I buy a phone", "what do you think of my spending in November 2026?", "I will spend 500 in January"]) expect(asksWhatAMonthTakes(said), said).toBe(false);
  for (const said of ["why that number? show me the months you based it on", "which months did you use?", "how did you get that number"]) expect(asksTheBasis(said), said).toBe(true);
  for (const said of ["how much did I spend in may", "show me my budget"]) expect(asksTheBasis(said), said).toBe(false);
});

describe("today, a month not over, and a plan by a day", () => {
  it("reads each", () => {
    expect(readAskedFigure("Is today higher or lower than a usual day for me?", ctx)).toEqual({ kind: "today" });
    expect(readAskedFigure("compare my income this month vs June, then tell me if August is really worse or just not finished yet", ctx)).toEqual({ kind: "unfinished", before: "2026-06" });
    expect(readAskedFigure("is this month worse or just not over yet?", ctx)).toEqual({ kind: "unfinished", before: "2026-07" });
    expect(readAskedFigure("Can I still finish the Shoes plan before Christmas?", ctx)).toEqual({ kind: "finishPlan", name: "Shoes", by: "2026-12-25" });
    expect(readAskedFigure("can I pay my trip plan before January?", ctx)).toEqual({ kind: "finishPlan", name: "trip", by: "2026-12-31" });
    expect(kind("is today a good day to buy shoes?")).toBeNull();
  });
  it("holds today to a usual day", () => {
    expect(todayWords(ROWS, TODAY, 5000)).toContain("nothing is spent today so far");
    expect(todayWords([...ROWS, { ...ROWS[0]!, id: "x", date: TODAY, item: "Food", type: "Spending", category: "Spending", fromWallet: "Cash", toWallet: "", amount: 9000, fee: 0, total: 9000 }], TODAY, 5000)).toContain("Higher: ₱90.00 today so far, against about ₱50.00 on a usual day**, ₱40.00 more");
  });
  it("tells behind from not finished", () => {
    const words = unfinishedWords(ROWS, TODAY, "2026-07");
    expect(words).toContain("2 days left");
    expect(words).toContain("₱4,000.00 more has to come in");
    expect(unfinishedWords(ROWS, TODAY, "2025-07")).toContain("Nothing is recorded for July 2025");
  });
  it("says whether a plan can be paid by then", () => {
    const view = { plan: { title: "Shoes", due: "2026-12-20", dueKind: "day", setAside: true }, state: "open", left: 60000, paid: 0, counts: false, goal: null, words: "" } as unknown as PlanView;
    const money = { free: 10000, income: 100000, costs: 80000 };
    expect(finishPlanWords("shoes", "2026-12-25", [view], TODAY, money)).toContain("Yes, by December 25, 2026, if the months go as usual");
    expect(finishPlanWords("shoes", "2026-12-25", [view], TODAY, money)).toContain("₱125.00 set aside in each of the 4 months");
    expect(finishPlanWords("shoes", "2026-09-30", [view], TODAY, money)).toContain("It is ₱300.00 short");
    expect(finishPlanWords("shoes", null, [view], TODAY, { ...money, free: 90000 })).toContain("can be paid now**, with ₱300.00 to spare");
    expect(finishPlanWords("camera", null, [view], TODAY, money)).toContain("There is no open camera plan");
  });
});
