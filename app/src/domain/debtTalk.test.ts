/** Questions about a debt beyond what is owed (23 December 2026 sweep). Names and figures invented. */
import { describe, expect, it } from "vitest";

import { carryOn } from "./carryOn";
import { asAmountAndFees, withFeesPaid, type Debt } from "./debt";
import { debtAnswer, readDebtAsk } from "./debtAsk";
import { debtTalkAgain, debtTalkAnswer, debtTalkQuestion, readDebtTalk } from "./debtTalk";
import { checkDraft, emptyDraft, type Draft } from "./entry";
import { LISTS } from "./smallLedger.testkit";
import type { Transaction } from "./types";

const TODAY = "2026-08-29";
let n = 0;
const row = (o: Partial<Transaction>): Transaction =>
  ({ id: `d${(n += 1)}`, recordNumber: n, date: "2026-01-05", type: "Debt", category: "", item: "", fromWallet: "", toWallet: "", description: "", amount: 0, fee: 0, total: 0, notes: "", status: "", ...(o.amount !== undefined ? { total: o.amount } : {}), ...o }) as Transaction;
const debt = (o: Partial<Debt>): Debt => ({ kind: "payable", form: "credit-line", archived: false, openedDate: "2026-01-01", interestRate: 0, notes: "", counterparty: "", ...o }) as unknown as Debt;
const CARD = debt({ id: "card", name: "Pay Later", counterparty: "Shop", dueDay: 20 } as Partial<Debt>);
const LOAN = debt({ id: "loan", name: "Bank Loan", counterparty: "Bank" });
const DAN = debt({ id: "dan", name: "Dan", counterparty: "Dan", kind: "receivable", form: "informal" });
const DEBTS = [CARD, LOAN, DAN];
const ROWS: readonly Transaction[] = [
  row({ debtId: "card", debtEffect: "draw", toWallet: "Cash", amount: 600_000, date: "2026-05-02" }),
  row({ debtId: "card", debtEffect: "draw", toWallet: "Cash", amount: 300_000, date: "2026-08-04" }),
  row({ debtId: "card", debtEffect: "repay", fromWallet: "Cash", amount: 100_000, date: "2026-06-20" }),
  row({ debtId: "card", debtEffect: "repay", fromWallet: "Cash", amount: 200_000, date: "2026-07-20" }),
  row({ debtId: "card", debtEffect: "interest", fromWallet: "Cash", amount: 4_000, date: "2026-07-20" }),
  // Everything borrowed is paid back, and a late fee came after: only what the lender added is left.
  row({ debtId: "loan", debtEffect: "draw", toWallet: "Cash", amount: 200_000, date: "2026-03-01" }),
  row({ debtId: "loan", debtEffect: "charge", amount: 48_000, date: "2026-04-15" }),
  row({ debtId: "loan", debtEffect: "repay", fromWallet: "Cash", amount: 200_000, date: "2026-04-01" }),
  row({ debtId: "dan", debtEffect: "lend", fromWallet: "Cash", amount: 90_000, date: "2026-02-01" }),
  row({ debtId: "dan", debtEffect: "collect", toWallet: "Cash", amount: 30_000, date: "2026-07-01" }),
];
const HOLDS: Readonly<Record<string, number>> = { Cash: 10_000, "Wallet A": 5_000_000, "Wallet B": 60_000 };
const answer = (said: string): string => {
  const ask = readDebtTalk(said, DEBTS, TODAY);
  expect(ask, said).not.toBeNull();
  return debtTalkAnswer(ask!, { debts: DEBTS, transactions: ROWS, asOf: TODAY, holds: (a) => HOLDS[a] ?? 0, wallets: Object.keys(HOLDS), safe: 1_000_000, until: "2026-09-27" }).words;
};

describe("one debt, asked about", () => {
  it("whether it is late", () => {
    expect(answer("is pay later late?")).toMatch(/^\*\*Yes, 9 days late\.\*\* ₱6,000\.00 was due August 20, 2026\./);
    expect(answer("am I behind on my debts")).toMatch(/^\*\*Yes, (?:one is|2 are) late\.\*\* .*Pay Later: ₱6,000\.00 was due August 20, 2026, 9 days ago\./);
  });
  it("whether it can be cleared now, and from where", () => {
    expect(answer("can I pay off bank loan now")).toMatch(/^\*\*Yes: ₱480\.00 clears Bank Loan\.\*\* Wallet A \(₱50,000\.00\) and Wallet B \(₱600\.00\) each hold enough\./);
    expect(answer("do I have enough to pay off pay later")).toContain("₱6,000.00 clears Pay Later");
  });
  it("what was borrowed and paid, in all or in a month", () => {
    expect(answer("how much did I borrow from pay later")).toMatch(/^\*\*You borrowed ₱9,000\.00 from Pay Later in all\*\*, over 2 entries\. The last was ₱3,000\.00 on August 4, 2026/);
    expect(answer("how much have I paid on pay later")).toContain("You paid ₱3,000.00 back on Pay Later in all**, over 2 entries");
    expect(answer("how much have I paid on pay later")).toContain("Interest on top of that came to ₱40.00. You still owe ₱6,000.00.");
    expect(answer("how much did I borrow from pay later in july")).toMatch(/^\*\*Nothing in July 2026:\*\*/);
    expect(answer("how much has dan paid me back")).toMatch(/^\*\*Dan paid you back ₱300\.00 in all\*\*.*Dan still owes you ₱600\.00\.$/);
  });
  it("how long it still takes, only from payments made", () => {
    expect(answer("when will pay later be paid off")).toMatch(/^\*\*About 4 more payments\*\*, at the ₱1,500\.00 you usually pay \(the last 2\)/);
  });
  it("which is the biggest", () => {
    expect(answer("which debt is the biggest")).toMatch(/^\*\*Pay Later is the biggest: ₱6,000\.00\*\*, 93% of the ₱6,480\.00 you owe\. Then Bank Loan, ₱480\.00\./);
    expect(answer("who owes me the most")).toBe("**Only Dan owes you: ₱600.00.**");
  });
  it("is never a payment, a plan, or a question about something else", () => {
    for (const said of ["pay 500 to bank loan", "can I pay 500 to bank loan", "paid bank loan", "is my rent late", "which one is the biggest", "how much did I pay for food", "when is bank loan due", "who owes me money", "am I late"]) expect(readDebtTalk(said, DEBTS, TODAY), said).toBeNull();
  });
  it("reads the question it writes", () => {
    for (const said of ["is pay later late", "can I pay off bank loan", "how much did I borrow from pay later in july", "how much has dan paid me back", "when will pay later be paid off", "which debt is the smallest", "who owes me the most"]) {
      const ask = readDebtTalk(said, DEBTS, TODAY)!;
      expect(readDebtTalk(debtTalkQuestion(ask), DEBTS, TODAY), said).toEqual(ask);
    }
  });
});

describe("a short word after what is owed", () => {
  const about = (said: string, person: string | null = "Bank Loan", toMe = false): string | null => debtTalkAgain(said, { person, toMe }, DEBTS, TODAY);
  it("keeps the debt spoken of", () => {
    expect(about("when is it due")).toBe("when is Bank Loan due");
    expect(about("is it late?")).toBe("is Bank Loan late");
    expect(about("how much interest have I paid on it")).toBe("how much interest have I paid on Bank Loan");
    expect(about("and the interest")).toBe("how much interest have I paid on Bank Loan");
    expect(about("can I pay it off now")).toBe("can I pay off Bank Loan now");
    expect(about("how much did I borrow")).toBe("how much did I borrow from Bank Loan");
    expect(about("how many more payments")).toBe("when will Bank Loan be paid off");
    expect(about("show its history")).toBe("show the history of Bank Loan");
    expect(about("how much has he paid back", "Dan", true)).toBe("how much has Dan paid me back");
  });
  it("is about all of them when all were asked", () => {
    expect(about("which one is the biggest", null)).toBe("which debt is the biggest");
    expect(about("who owes me the most", null, true)).toBe("who owes me the most");
    expect(about("how much in total", null, true)).toBe("how much do people owe me in all");
    expect(about("and what do I owe", null, true)).toBe("how much do I owe");
    expect(about("is any of them late", null)).toBe("is any debt payment late");
  });
  it("leaves a payment, another debt and another subject alone", () => {
    for (const said of ["pay 500", "from cash", "thanks", "how much is in cash", "is pay later late", "lunch 120", "can I buy a bag"]) expect(about(said), said).toBeNull();
  });
  it("is read in the conversation, and reads as a debt question again", () => {
    const lists = { asOf: TODAY, reference: LISTS, transactions: ROWS, debts: DEBTS, plans: [], card: false };
    const next = (...said: string[]): unknown => carryOn(said.at(-1)!, said.slice(0, -1), lists);
    expect(next("how much do I owe on bank loan", "is it late")).toEqual({ text: "is Bank Loan late" });
    expect(next("which debt is the biggest", "can I pay it off")).toEqual({ text: "can I pay off Pay Later now" });
    expect(next("is bank loan late", "what about pay later")).toEqual({ text: "is Pay Later late" });
    expect(readDebtAsk("and what do I owe", DEBTS)?.debt).toBeNull();
    expect(debtAnswer({ debt: LOAN }, DEBTS, ROWS, TODAY)).toContain("PHP 480.00");
  });
});

describe("a debt with only the lender's interest and fees left on it", () => {
  const draft = (o: Partial<Draft>): Draft => ({ ...emptyDraft(TODAY), flow: "Debt", debtId: "loan", debtEffect: "repay", fromWallet: "Wallet B", ...o }) as Draft;
  it("is paid by its amount, never split into 0 and the rest", () => {
    expect(asAmountAndFees(draft({ amount: 48_000 }), ROWS)).toMatchObject({ amount: 48_000 });
    expect(asAmountAndFees(draft({ amount: null }), ROWS)).toMatchObject({ amount: 48_000 });
    expect(withFeesPaid(draft({ amount: 0, interest: 48_000 }), ROWS)).toMatchObject({ amount: 48_000, interest: null });
    expect(checkDraft(draft({ amount: 48_000 }), ROWS, LISTS, DEBTS, TODAY).errors.map((e) => e.message)).toEqual([]);
  });
  it("still splits one with something borrowed under them", () => {
    const more = [...ROWS, row({ debtId: "loan", debtEffect: "draw", toWallet: "Cash", amount: 100_000, date: "2026-08-01" })];
    expect(asAmountAndFees(draft({ amount: 148_000 }), more)).toMatchObject({ amount: 100_000, interest: 48_000 });
    expect(withFeesPaid(draft({ amount: 100_000, interest: 48_000 }), more)).toMatchObject({ amount: 148_000, interest: null });
  });
});
