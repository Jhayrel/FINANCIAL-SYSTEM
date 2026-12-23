/**
 * Questions about one figure, answered from the ledger by the app: how many
 * times, how much on average, what share, which month, why so high, the last
 * one, what a bill costs, and whether it was paid. Every figure can be added
 * up by hand from `smallLedger.testkit.ts`.
 */
import { describe, expect, it } from "vitest";

import { figureAnswer, readFigureAsk } from "./figureAsk";
import { LISTS, ROWS, TODAY } from "./smallLedger.testkit";
import type { Transaction } from "./types";

const lists = { reference: LISTS, asOf: TODAY };
const said = (question: string, rows: readonly Transaction[] = ROWS): string => {
  const ask = readFigureAsk(question, lists);
  expect(ask, question).not.toBeNull();
  return figureAnswer(ask!, rows, TODAY).words;
};

describe("how many times, and how often", () => {
  it("counts the entries, with what they came to and the month before", () => {
    expect(said("how many times did I buy food in july")).toContain("**2 times in July 2026** for Food, ₱561.00 in all, ₱280.50 each on average. June 2026: 2 times.");
    expect(said("ilang beses ako bumili ng food nung july")).toContain("**2 times in July 2026**");
    expect(said("how many times did I spend this month")).toContain("**3 spending entries in August 2026**, ₱890.00 in all");
  });

  it("says so when there is not one", () => {
    expect(said("how often do I buy gas")).toBe("**Not once.** No Gas entry is on record since your first entry on June 1, 2026.");
  });
});

describe("the average", () => {
  it("a month's is over whole months only, with this one said apart", () => {
    expect(said("average food per month")).toBe(
      "**Food comes to ₱430.50 a month on average**, over June to July 2026 (2 full months). The highest was July 2026, ₱561.00; the lowest June 2026, ₱300.00. This month so far: ₱120.00.",
    );
    expect(said("how much do I earn a month")).toContain("**You receive ₱9,000.00 a month on average**");
  });

  it("a day's is over the days of the period", () => {
    // 2,010.00 over 31 days.
    expect(said("my average daily spending in july")).toContain("**You spend ₱64.84 a day in July 2026**: ₱2,010.00 over 31 days.");
  });
});

describe("the share of something", () => {
  it("of the spending, and of the income", () => {
    expect(said("what percentage of my spending is food in july")).toBe(
      "**Food is 28% of your spending in July 2026**: ₱561.00 of ₱2,010.00, over 2 entries. It is number 2 of 4; the largest is Home Internet, 50%.",
    );
    expect(said("what percent of my income did I save in july")).toContain("**You kept 78% of your income in July 2026**: ₱6,990.00 of ₱9,000.00.");
    expect(said("how much of my income went to food in july")).toContain("**Food took 6% of your income in July 2026**: ₱561.00 of ₱9,000.00.");
  });
});

describe("the most and the least", () => {
  it("names the month, what it was mostly, and the ones after it", () => {
    expect(said("which month did I spend the most")).toContain("**July 2026 is the month you spent the most: ₱2,010.00.** Then June 2026, ₱1,299.00; August 2026, ₱890.00 so far. Most of it was Home Internet (₱999.00) and Food (₱561.00).");
    expect(said("what month did I spend the most on food")).toContain("**July 2026 is the month you spent the most on Food: ₱561.00.**");
  });

  it("the month still running is never the least, and is said to be left out", () => {
    const words = said("which month did I spend the least");
    expect(words).toContain("**June 2026 is the month you spent the least: ₱1,299.00.**");
    expect(words).toContain("August 2026 is not over, so it is left out: ₱890.00 so far.");
  });

  it("inside one month it is the day", () => {
    expect(said("when did I spend the most in july")).toContain("**July 11, 2026 is the day you spent the most: ₱999.00.**");
  });

  it("two the same are said to be the same, never one of them picked", () => {
    const rows = ROWS.map((t) => (t.recordNumber === 10 ? { ...t, amount: 15_000, total: 15_000 } : t));
    expect(said("which month did I spend the most on food", rows)).toContain("**June 2026 and July 2026 are the same: ₱300.00 spent on Food in each.**");
  });
});

describe("why it was high", () => {
  it("against the month before: how many, how much each, and which were the largest", () => {
    const words = said("why was food so high in july");
    expect(words).toContain("**Food in July 2026 came to ₱561.00** over 2 entries. That is ₱261.00 more than June 2026 (₱300.00 over 2): each cost ₱280.50 on average against ₱150.00.");
    expect(words).toContain("#0010");
  });

  it("does not agree that it was high when it was not", () => {
    // August so far, against the first 29 days of July.
    expect(said("why is food so high this month")).toContain("less than the first 29 days of July 2026");
  });

  it("the whole of a month says what changed most", () => {
    expect(said("why did I spend so much in july")).toContain("What changed most: Transport, ₱300.00 more; Food, ₱261.00 more; Water, ₱150.00 more.");
  });
});

describe("one entry, asked for by its place", () => {
  it("answers what was asked first, then shows it", () => {
    expect(said("how much was my last food")).toMatch(/^\*\*₱120\.00\*\*\. Your last Food entry:\n- #0014 /);
    expect(said("when was my last salary")).toMatch(/^\*\*Saturday, August 1\*\*, 28 days ago\. Your last Salary entry:\n- #0012 /);
    expect(said("where did I pay my last food from")).toMatch(/^\*\*From Cash\.\*\*/);
    expect(said("how much was my biggest food in july")).toMatch(/^\*\*₱411\.00\*\*/);
    expect(said("how much was the last lunch")).toContain("#0014");
  });
});

describe("what a bill costs, and whether it was paid", () => {
  it("the last payment, and how it has moved", () => {
    expect(said("how much is my home internet")).toBe("**Home Internet last cost ₱999.00**, on July 11, 2026. It was the same the time before. None is entered for August yet.");
    expect(said("how much is my water bill")).toContain("**Water last cost ₱160.00**, on August 2, 2026. Before that: ₱150.00 on July 3, 2026.");
  });

  it("another month's payment, and a gap never called unpaid", () => {
    expect(said("was the internet paid last month")).toMatch(/^\*\*Yes, Home Internet was paid in July 2026\*\*/);
    const none = said("did I pay water in june");
    expect(none).toContain("**No Water payment is entered in June 2026.**");
    expect(none).toContain("If it was paid and not entered");
  });
});

describe("several things at once", () => {
  it("each with its own sum, and all of them together", () => {
    expect(said("how much did I spend on food and transport in july")).toBe("**₱861.00 on Food and Transport in July 2026**: Food ₱561.00 over 2 entries, Transport ₱300.00 over 1 entry.");
  });
});

describe("left to others", () => {
  it("an entry, a what-if, advice, and a question with no thing in it", () => {
    for (const s of [
      "i spent 500 on average",
      "bought food 3 times 120 each",
      "average 200 a day",
      "what if I spend 500 a day",
      "how much can I spend a day",
      "how much should I spend on food a month",
      "is food too much",
      "how much is my budget",
      "why",
      "why did you say that",
      "how often",
      "which one is the biggest",
      "why is my cash so low",
      "how many times did I buy food for my brother",
    ]) {
      expect(readFigureAsk(s, lists), s).toBeNull();
    }
  });

  it("an empty ledger is said to be empty, never a zero average", () => {
    for (const s of ["average food per month", "which month did I spend the most", "why was food so high in july", "how much was my last food", "how much is my water bill"]) {
      const words = said(s, []);
      expect(words, s).not.toMatch(/NaN|Infinity|undefined|₱0\.00 a month/);
      expect(words.length, s).toBeGreaterThan(10);
    }
  });
});

/* 23 December 2026 sweep: each had no answer without a model, or a chart with no reason. */
describe("one day of all, and the least of all", () => {
  it("finds the day, of everything or of one kind", () => {
    expect(said("what was my biggest food day in july 2026")).toMatch(/^\*\*July 23, 2026 is the day you spent the most on Food: ₱411\.00\.\*\*/);
    expect(said("which day did I spend the most in july 2026")).toMatch(/^\*\*July 11, 2026 .*₱999\.00/);
    expect(said("what was my most expensive day this month")).toMatch(/^\*\*August 9, 2026/);
  });
  it("leaves a day with nothing spent out of the least, and counts them", () => {
    const words = said("what day did I spend the least in july 2026");
    expect(words).toMatch(/^\*\*July 3, 2026 and July 5, 2026 are the same: ₱150\.00/);
    expect(words).toContain("Nothing was spent on 26 other days.");
  });
  it("is one day, never the day of the week they usually spend on", () => {
    for (const q of ["which day of the week do I spend the most", "what day do I usually spend the most", "what day is my salary", "the biggest purchase of the month"]) expect(readFigureAsk(q, lists), q).toBeNull();
  });
  it("names what the least went to", () => {
    expect(said("which kind did I spend the least on in july 2026")).toMatch(/^\*\*Water is what you spent the least on in July 2026: ₱150\.00\*\*.*Then Transport, ₱300\.00.*The most went to Home Internet, ₱999\.00\.$/);
    expect(said("what did I spend the least on this month")).toMatch(/^\*\*Food .*₱120\.00/);
    expect(said("my smallest expense category in july 2026")).toMatch(/^\*\*Water/);
    expect(readFigureAsk("what kind of food did I spend the least on", lists)?.kind).not.toBe("lowest");
  });
});

describe("why, of what came in, and which way it really went", () => {
  it("explains income from income, never from spending", () => {
    const words = said("why was my income low in august 2026");
    expect(words).toMatch(/^\*\*Income in August 2026 came to ₱5,000\.00\*\*/);
    expect(words).toContain("Salary, ₱4,000.00 less");
    expect(said("why is my salary so low this month")).toMatch(/^\*\*Salary in August 2026 came to ₱5,000\.00/);
  });
  it("says first when it went the other way", () => {
    expect(said("why did I spend more this month")).toMatch(/^\*\*It is less, not more\.\*\* Spending in August 2026 came to ₱890\.00/);
    expect(said("why was food higher in july 2026")).toMatch(/^\*\*Food in July 2026 came to ₱561\.00\*\*/);
  });
  it("leaves what a wallet holds alone", () => {
    expect(readFigureAsk("why is my cash so low", lists)).toBeNull();
  });
});
