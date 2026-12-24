/** Questions no single figure answers, on the small ledger. Every name and figure is invented. */
import { describe, expect, it } from "vitest";

import { plainAnswer, readPlainQuestion, type PlainData } from "./plainQuestion";
import type { SafeToSpend } from "./monthPlan";
import { DEBTS, LISTS, ROWS, TODAY } from "./smallLedger.testkit";
import type { Transaction } from "./types";

const lists = { reference: LISTS, debts: DEBTS, asOf: TODAY };
const kindOf = (q: string, before = ""): string | null => readPlainQuestion(q, lists, before)?.kind ?? null;
const safe = { safe: 100_000, daysLeft: 25, lastsUntil: "2026-09-22", reservedBills: 0, reservedDebt: 0, reservedPlans: 0, reservedAllocations: 0, reservedAhead: 99_900, ahead: [{ kind: "bill", name: "Home Internet", amount: 99_900, dueOn: "2026-09-12" }], allocations: { lines: [] } } as unknown as SafeToSpend;
const data: PlainData = { rows: ROWS, transactions: ROWS, reference: LISTS, debts: DEBTS, asOf: TODAY, safe, budget: 100_000 };
const words = (q: string, before = "", d: PlainData = data): string => plainAnswer(readPlainQuestion(q, lists, before)!, d).words;

describe("which of these a message is", () => {
  it("is read by what it asks, whatever the words", () => {
    expect(kindOf("check my bank loan draw by draw")).toBe("draws");
    expect(kindOf("what are all my draws on Bank Loan")).toBe("draws");
    for (const q of ["how much will I spend in August?", "how much will I spend this month", "what will my spending be by the end of the month"]) expect(kindOf(q), q).toBe("monthEnd");
    for (const q of ["should I put my savings in crypto?", "is it good to bet on lotto?", "is it a good idea to buy stocks"]) expect(kindOf(q), q).toBe("risky");
    for (const q of ["how big should my emergency fund be", "can we make my emergency fund higher?"]) expect(kindOf(q), q).toBe("emergency");
    for (const q of ["If I spend all tomorrow, how will I survive?", "what if I spend everything today"]) expect(kindOf(q), q).toBe("spendAll");
    for (const q of ["how can I budget the 500 I have now", "help me make an allocation to the money I have now, where it will go"]) expect(kindOf(q), q).toBe("splitHeld");
    for (const q of ["how can I budget the 1650.25 I have now", "split the ₱1,650.25 I have", "budget the 1650.25 I currently have"]) expect(readPlainQuestion(q, lists), q).toMatchObject({ kind: "splitHeld", pot: 165_025 });
    expect(kindOf("based on balance not budget", "can I afford gas?")).toBe("byBalance");
    expect(kindOf("I mean my total income +debt")).toBe("incomeAndDebt");
  });
  it("is never an entry, a plan, another month or a chart", () => {
    for (const q of [
      "bought crypto 500 from Cash",
      "lost 200 on lotto",
      "how much did I spend on lotto",
      "transferred 500 to my emergency fund",
      "plan an emergency fund of 5000 by december",
      "how much will I spend in October?",
      "how much will I spend on food this month",
      "how much will I spend next year",
      "if I receive my salary today how can I budget it",
      "I spent all of my food budget",
      "what if I spend all my budget",
      "based on balance not budget",
      "chart my income and debt",
      "can I afford stocks of rice 900",
    ]) expect(kindOf(q), q).toBeNull();
  });
});

describe("what each answers", () => {
  it("lists every draw with its fees, what was paid back and what is owed", () => {
    const draw = (n: number, date: string, amount: number, over: Partial<Transaction> = {}): Transaction => ({ ...ROWS[0]!, id: `d${n}`, recordNumber: n, date, type: "Debt", category: "Debt" as Transaction["category"], item: "Bank Loan", amount, total: amount, fromWallet: "", toWallet: "Wallet B", debtId: "loan", debtEffect: "draw", ...over });
    const told = words("check my bank loan draw by draw", "", { ...data, transactions: [draw(90, "2026-07-02", 200_000), draw(91, "2026-08-02", 100_000), draw(92, "2026-08-20", 50_000, { debtEffect: "repay", fromWallet: "Wallet B", toWallet: "" })] });
    expect(told).toContain("Bank Loan: 2 draws, ₱3,000.00 borrowed");
    expect(told).toContain("₱500.00 has been paid back, so ₱2,500.00 is still owed.");
    expect(told.indexOf("August 2, 2026 (#0091): ₱1,000.00, into Wallet B")).toBeLessThan(told.indexOf("July 2, 2026 (#0090): ₱2,000.00"));
  });
  it("says where the month ends, from its parts, and against the budget", () => {
    const told = words("how much will I spend this month");
    const sums = [...told.matchAll(/₱([\d,]+\.\d\d)/g)].map((m) => Math.round(Number(m[1]!.replace(/,/g, "")) * 100));
    expect(told).toContain("Spent so far: ₱890.00");
    // The first figure is the parts below it, added up.
    expect(sums[0]).toBe(sums[1]! + sums[3]!);
    expect(told).toMatch(/The budget is ₱1,000\.00, so that ends/);
  });
  it("gives a verdict on a risky thing first, then the figures it rests on", () => {
    expect(words("should I put my savings in crypto?")).toMatch(/^\*\*Not yet\.\*\* Crypto can lose half its value in weeks/);
    expect(words("is it good to bet on lotto?")).toMatch(/^\*\*No\.\*\* /);
  });
  it("sizes an emergency fund by their own usual month", () => {
    const told = words("how big should my emergency fund be");
    const m = /^\*\*₱([\d,.]+) to ₱([\d,.]+)\*\*: three to six usual months of yours, at ₱([\d,.]+) each/.exec(told)!;
    const cents = (s: string): number => Math.round(Number(s.replace(/,/g, "")) * 100);
    expect(cents(m[1]!)).toBe(3 * cents(m[3]!));
    expect(cents(m[2]!)).toBe(6 * cents(m[3]!));
  });
  it("says what spending it all leaves, what falls due and what comes in next", () => {
    const told = words("If I spend all tomorrow, how will I survive?");
    expect(told).toMatch(/^\*\*Your wallets would be at ₱0\.00/);
    expect(told).toContain("Home Internet ₱999.00 on September 12");
    expect(told).toContain("leave the ₱999.00 that falls due");
  });
  it("splits a sum in hand: what is due first, then the kinds they buy, to the last centavo", () => {
    const told = plainAnswer({ kind: "splitHeld", pot: 50_000 }, data);
    expect(told.words).toMatch(/what is already due or set aside by September 22, 2026: ₱999\.00/i);
    const shared = [...told.words.matchAll(/^- (?:Food|Transport|Repairs|Pets|Gas|Self Care): ₱([\d,.]+)$/gm)].map((m) => Math.round(Number(m[1]!.replace(/,/g, "")) * 100));
    if (shared.length > 0) expect(shared.reduce((a, b) => a + b, 0)).toBe(50_000);
    for (const s of told.says ?? []) expect(s.words).toMatch(/^allocate [\d,.]+ for /);
  });
  it("answers by balance alone, and says why the budget says less", () => {
    const told = words("based on balance not budget", "can I afford a 500 food trip?");
    expect(told).toMatch(/^\*\*By balance alone, (?:yes|no)\.\*\* At ₱500\.00/);
    expect(told).toContain("₱999.00 of it falls due");
  });
  it("adds income and borrowed money, and keeps them apart", () => {
    const told = words("total income plus debt");
    expect(told).toContain("| August 2026 so far | ₱5,000.00 | ₱0.00 | ₱5,000.00 |");
    expect(told).toContain("Borrowed money is not income");
  });
});
