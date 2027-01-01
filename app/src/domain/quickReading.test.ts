/**
 * What this device reads on its own in a typed entry (1 January 2027): the
 * sums and counts in the words, slips of the keyboard, and when it is sure
 * enough that no model is waited on. All invented.
 */
import { describe, expect, it } from "vitest";
import { fillDebt, personIn } from "./debtFill";
import { certainEntry } from "./entryCertain";
import { incomeKindMeant } from "./filipino";
import { describedAs } from "./learning";
import { withoutDays } from "./money";
import { meantAs } from "./meantAs";
import { readEntry, splitEntries } from "./readEntry";
import { DEBTS, LISTS, ROWS, TODAY } from "./smallLedger.testkit";
import { emptyDraft } from "./entry";

const read = (said: string): string[] =>
  splitEntries(said, LISTS).map((part) => {
    const d = readEntry(part, ROWS, LISTS, TODAY).draft;
    return `${(d.amount ?? 0) / 100}${d.fee ? ` + ${d.fee / 100}` : ""} ${d.item || "?"}`;
  });
const sure = (said: string): boolean => certainEntry(said, ROWS, LISTS, TODAY);

describe("the amount, when the words hold a count or a sum", () => {
  it.each([
    // How many is never how much.
    ["12 eggs 108 cash", ["108 Food"]],
    ["bought 6 snacks 90 cash and 3 pizzas 750 cash", ["90 Food", "750 Food"]],
    ["15 fries 60 burger cash", ["15 Food", "60 Food"]],
    ["bought 3pcs of pen 10 pesos each cash", ["30 ?"]],
    ["bought 3 pcs pen at 10 each cash", ["30 ?"]],
    // The total of two things, and how much one of them was.
    ["spent a total of 300 on gas and food, 200 was gas, cash", ["200 Gas", "100 Food"]],
    ["spent 500 on gas and food, food was 80 cash", ["80 Food", "420 Gas"]],
    // Their own part of it, and what was handed over.
    ["split a 600 dinner with 2 friends, paid my share in cash", ["200 Food"]],
    ["split dinner 600 with 3 friends cash", ["600 Food"]],
    ["lunch 120, paid 200, change 80 cash", ["120 Food"]],
    // A rate is never pesos.
    ["5% discount on 200 pesos lunch cash", ["190 Food"]],
    ["lunch 200 less 5% cash", ["190 Food"]],
    ["lunch 200 less 50 cash", ["150 Food"]],
  ])("%s", (said, rows) => expect(read(said)).toEqual(rows));
});

describe("slips of the keyboard", () => {
  it.each([
    ["bougt food 100 cash", "100 Food"],
    ["pd 999 home internet wallet b", "999 Home Internet"],
    ["spnt 60 on lunch cash yesteday", "60 Food"],
    ["lunch 80 peosos cash", "80 Food"],
  ])("%s", (said, row) => expect(read(said)).toEqual([row]));

  it("leaves the days alone: \"on may 7\" is a day, and \"may 30 pa\" is not", () => {
    expect(withoutDays("gas 200 on may 7")).not.toMatch(/\b7\b/);
    expect(withoutDays("may 30 pa ako")).toContain("30");
  });

  it("keeps the count and the \"no\" of \"no fee\" out of the description", () => {
    expect(describedAs("12 eggs 108 cash", LISTS)).toBe("eggs");
    expect(describedAs("transfer 300 from Wallet A to Wallet B no fee", LISTS)).toBe("");
  });
});

describe("what came in, by the kinds they keep", () => {
  const kinds = ["Salary", "Gifts", "Bank interest", "Random"];
  it.each([
    ["earned 350 from tutoring in cash", "Random"],
    ["sold my old chair for 300 cash", "Random"],
    ["received 100 as a christmas gift", "Gifts"],
    ["got my sahod 9000", "Salary"],
    ["lunch 100 cash", ""],
  ])("%s", (said, kind) => expect(incomeKindMeant(said, kinds)).toBe(kind));
});

describe("sure enough that no model is waited on", () => {
  it.each([
    "I buy food 100 cash",
    "lunch 85 cash yesterday",
    "paid water 150 cash",
    "paid 999 home internet wallet b",
    "50 on food last august 4 cash",
    "transferred 500 from wallet b to cash with 15 fee",
    "I sent 50 to someone from wallet b + 10 fee",
  ])("%s", (said) => expect(sure(said)).toBe(true));

  // Who it was for, a question, a plan, two figures, or an account nobody named: the model reads it, or it is asked.
  it.each([
    "how much is food 100",
    "I will buy food 100 cash tomorrow",
    "food 100 50 cash",
    "paid 300 for ben cash",
    "food 100 returned cash",
    "split food 300 with ana cash",
    "transferred 500 from wallet b to cash",
    "I borrowed 500 from ben cash",
    "food 711",
    "if I buy food 100 cash",
  ])("not: %s", (said) => expect(sure(said)).toBe(false));
});

describe("who was paid back", () => {
  it("is the person named straight after the word, never the only credit line", () => {
    expect(personIn("paid carl 200 i owed him cash", LISTS.wallets)).toBe("Carl");
    expect(personIn("gave carl 300 for the money i borrowed cash", LISTS.wallets)).toBe("Carl");
    const lines = DEBTS.filter((d) => d.id === "loan");
    const draft = { ...emptyDraft(TODAY), flow: "Debt" as const, amount: 20_000, fromWallet: "Cash", debtEffect: "repay" as const };
    const said = fillDebt(draft, "paid carl 200 i owed him cash", lines, ROWS, LISTS.wallets, TODAY);
    expect(said.newPerson).toBe("Carl");
    expect(said.draft.debtId ?? "").toBe("");
    // Ben is on the list, so it is his.
    const people = DEBTS.map((d) => (d.id === "loan" ? d : { ...d, counterpartyType: "person" as const }));
    expect(fillDebt(draft, "paid ben 200 i owed him cash", people, ROWS, LISTS.wallets, TODAY).draft.debtId).toBe("ben");
  });
});

describe("asked in words that already have an answer", () => {
  const kinds = [...LISTS.spendingTypes.map((k) => k.name), ...LISTS.bills, ...LISTS.subscriptions];
  const plain = (said: string): string | null => meantAs(said, kinds, TODAY, [...LISTS.wallets, ...LISTS.savings]);
  it.each([
    ["if I had saved 10% of my income in 2026 how much would I have", "how much is 10% of my income in 2026"],
    ["how much more did I spend in july than june", "compare my spending in july with june"],
    ["did I spend more this july than last july", "compare my spending in july 2026 with july 2025"],
    ["did I earn more this july than last july", "compare my income in july 2026 with july 2025"],
    ["can I pay everything if Acme pays me 12000", "what if i get 12000 more this month"],
    ["what's my biggest mistake in 2026", "what did i do wrong in 2026"],
    ["how much did I lose to interest in 2026", "how much did borrowing cost me in 2026"],
  ])("%s", (said, asked) => expect(plain(said)).toBe(asked));

  it.each(["I paid 200 for lunch", "can I pay ben if I get 500", "delete my biggest entry in july"])("leaves alone: %s", (said) => expect(plain(said)).toBeNull());
});
