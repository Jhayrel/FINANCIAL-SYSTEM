import { describe, expect, it } from "vitest";
import { isWhatIf } from "./chatMeant";
import { formatMoney } from "./money";
import { moneyImagined, readScenario, scenarioWords } from "./scenarioCost";
import { imaginedWords } from "./setAside";

const FACTS = { wallets: 300_000, walletCount: 3, savings: 150_000, usualIncome: 1_500_000, usualOut: 1_300_000 };

describe("a what-if with a price and what it costs to keep", () => {
  const car = "Example i want 2million pesos worth of car then gas is like 4k per week and maintenance it per 3 or 6 months is 40k or 80k what will you say?";

  it("reads each figure with its own period, and millions as millions", () => {
    const s = readScenario(car)!;
    expect(s.once).toEqual([{ label: "car", low: 200_000_000, high: 200_000_000 }]);
    expect(s.running.map((l) => [l.label, l.low, l.high, l.per])).toEqual([
      ["gas", 400_000, 400_000, "a week"],
      ["maintenance", 4_000_000, 8_000_000, "every 3 to 6 months"],
    ]);
    // A week's 4k is 4k x 365 / 12 / 7 a month; 40k over 6 months to 80k over 3.
    expect(s.running[0]!.monthLow).toBe(1_738_095);
    expect(s.running[1]!.monthLow).toBe(666_667);
    expect(s.running[1]!.monthHigh).toBe(2_666_667);
  });

  it("never cuts a figure at its thousands comma, and names the monthly part after the thing", () => {
    const s = readScenario("what if i buy a 90,000 laptop and pay 4,000 monthly for it")!;
    expect(s.once).toEqual([{ label: "laptop", low: 9_000_000, high: 9_000_000 }]);
    expect(s.running).toEqual([{ label: "laptop", low: 400_000, high: 400_000, per: "a month", monthLow: 400_000, monthHigh: 400_000 }]);
  });

  it("carries money imagined earlier while the owner says it is the same scenario", () => {
    const before = ["I want you to run the numbers", "Lets run a scenario. If my wallets have 4 million each how will the system allow me to budget?"];
    expect(readScenario(`${car} Based on the scenario were running`, before)!.eachWallet).toBe(400_000_000);
    expect(readScenario(car, before)!.eachWallet).toBeNull();
  });

  it("says the price against the money, the upkeep against a usual month, and a verdict", () => {
    const words = scenarioWords(readScenario(car)!, FACTS, formatMoney);
    expect(words).toContain("Nothing is added or planned.");
    expect(words).toContain("The car, once: ₱2,000,000.00.");
    expect(words).toContain("₱1,997,000.00 more than your spending wallets hold");
    expect(words).toContain("To keep, together: about ₱24,047.62 to ₱44,047.62 a month");
    expect(words).toContain("Verdict: not yet.");
    const rich = scenarioWords(readScenario(`${car} same scenario`, ["If my wallets have 4 million each"])!, FACTS, formatMoney);
    expect(rich).toContain("₱12,000,000.00 in all");
    expect(rich).toContain("Paid from that, ₱10,000,000.00 is left.");
    expect(rich).toContain("Verdict: it can be bought, but keeping it costs more than a usual month leaves");
  });

  it("a price and a monthly plan, split on 'and'", () => {
    const s = readScenario("what if I buy a 20k phone and 499 a month plan")!;
    expect(s.once.map((l) => [l.label, l.low])).toEqual([["phone", 2_000_000]]);
    expect(s.running.map((l) => [l.label, l.monthLow, l.per])).toEqual([["plan", 49_900, "a month"]]);
    expect(scenarioWords(s, FACTS, formatMoney)).toContain("the price takes about 12 months to reach");
  });

  it("money imagined, with no price: what safe to spend would be, and the rest set aside", () => {
    expect(moneyImagined("If my wallets have 4 million each")).toEqual({ each: 400_000_000, all: null });
    expect(moneyImagined("if I had 500k")).toEqual({ each: null, all: 50_000_000 });
    const words = imaginedWords({ total: 1_200_000_000, each: 400_000_000, count: 3 }, { wallets: 300_000, free: 150_000, daysLeft: 30, lastsUntil: "2027-01-19" }, 40_000, formatMoney, (d) => d);
    expect(words).toContain("stays as it is, ₱1,500.00, so safe to spend would be ₱11,998,500.00");
    expect(words).toContain("not a pace to spend at");
    expect(words).toContain("suggest setting aside ₱11,986,500.00");
    expect(words).toContain("it does not pick investments");
  });
});

describe("a what-if is never an entry", () => {
  it("knows one", () => {
    for (const q of [
      "Example i want a car then gas is like 4k per week what will you say?",
      "Lets run a scenario. If my wallets have 4 million each",
      "what if I buy a 20k phone",
      "suppose I spend 300 a day",
      "if I had 500k what would you recommend",
      "How will the system say to that if I have that balance?",
    ])
      expect(isWhatIf(q), q).toBe(true);
    for (const q of ["I spent 120 food cash", "I transfer 500 wallet b to cash", "paid the internet bill 999", "show my spending this month"]) expect(isWhatIf(q), q).toBe(false);
  });
});
