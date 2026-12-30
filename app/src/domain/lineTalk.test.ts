/** What is about to be done with a credit line, asked in the chat (owner, 30 December 2026). Invented lines and figures. */
import { describe, expect, it } from "vitest";
import { withLimit } from "./creditLimit";
import type { Debt } from "./debt";
import { lineTalkAnswer, newLineWords, readLineTalk, type LineTalk } from "./lineTalk";
import type { Transaction } from "./types";

const line = (id: string, name: string, more: Partial<Debt> = {}): Debt =>
  ({ id, name, kind: "payable", counterparty: "Acme", counterpartyType: "institution", form: "credit-line", openedDate: "2026-01-01", interestType: "none", interestRate: 0, wallet: "Wallet A", archived: false, notes: "", ...more }) as Debt;
const pay = withLimit(line("pay", "Pay Later", { billingDay: 10, dueAfterDays: 15 }), 500_000, "2026-01-01");
const card = withLimit(line("card", "Store Card", { limitCounts: "fees", billingDay: 20, dueAfterDays: 10 }), 300_000, "2026-01-01");
const loan = line("loan", "Bank Loan", { form: "term-loan" });
const dan = line("dan", "Dan", { form: "pass-through", counterpartyType: "person", counterparty: "Dan" });
const debts = [pay, card, loan, dan];
let n = 0;
const row = (debtId: string, debtEffect: Transaction["debtEffect"], amount: number, date: string): Transaction => {
  n += 1;
  return { id: `r${n}`, recordNumber: n, date, type: "Debt", fromWallet: "", toWallet: "", category: "", item: "", description: "", amount, fee: 0, total: amount, notes: "", status: "", debtId, debtEffect } as Transaction;
};
const rows = [row("pay", "draw", 200_000, "2026-06-02"), row("pay", "charge", 10_000, "2026-06-02"), row("card", "draw", 100_000, "2026-06-03"), row("card", "charge", 2_000, "2026-06-03")];
const facts = { debts, transactions: rows, asOf: "2026-06-15", wallets: 90_000 };
const read = (t: string) => {
  const r = readLineTalk(t, debts);
  if (!r) return null;
  if (r.kind === "borrow") return [r.kind, r.amount, ...r.named.map((d) => d.id)];
  if (r.kind === "swap") return [r.kind, r.from.id, r.to.id, r.amount];
  if (r.kind === "merge") return [r.kind, r.from.id, r.to.id];
  if (r.kind === "open") return [r.kind, r.name, r.limit];
  return r.kind === "part" ? [r.kind, r.debt.id, r.amount] : [r.kind, r.debt.id];
};
const answer = (t: string) => lineTalkAnswer(readLineTalk(t, debts) as Exclude<LineTalk, { kind: "open" }>, facts);

describe("reading what is about to be done with a line", () => {
  it("reads each of them", () => {
    expect(read("can i borrow 6000 on my store card?")).toEqual(["borrow", 600_000, "card"]);
    expect(read("which card should i use for a 1500 borrow?")).toEqual(["borrow", 150_000]);
    expect(read("is it better to use pay later or store card for 1000?")).toEqual(["borrow", 100_000, "pay", "card"]);
    expect(read("store card bill is 1020, i will pay only 500")).toEqual(["part", "card", 50_000]);
    expect(read("what if i pay 500 on my store card")).toEqual(["part", "card", 50_000]);
    expect(read("what happens if i dont pay my store card tomorrow?")).toEqual(["unpaid", "card"]);
    expect(read("what if I skip the pay later payment")).toEqual(["unpaid", "pay"]);
    expect(read("i transferred my store card balance to pay later")).toEqual(["swap", "card", "pay", null]);
    expect(read("i paid my store card 500 with pay later")).toEqual(["swap", "card", "pay", 50_000]);
    expect(read("transfer 300 to pay later from store card")).toEqual(["swap", "card", "pay", 30_000]);
    expect(read("merge store card into pay later")).toEqual(["merge", "card", "pay"]);
    expect(read("open a new credit card with ACME with 20000 limit")).toEqual(["open", "ACME", 2_000_000]);
    expect(read("add a new credit line called travel")).toEqual(["open", "Travel", null]);
    expect(read("i got a new acme card, the limit is 5000")).toEqual(["open", "Acme", 500_000]);
  });

  it("leaves entries, plain questions and people to their own readers", () => {
    for (const t of [
      "i paid my store card 500 from wallet a",
      "i borrowed 2000 on store card",
      "how much do i owe on store card?",
      "when is my pay later due?",
      "dan gave me 500",
      "can i buy a 1500 shirt?",
      "i bought a new sim card 300",
      "add a gift card 500",
      "i have a card payment 500",
      "i paid pay later and store card",
      "i borrowed 1000 from pay later to wallet a, then i paid my store card 1000 from wallet a",
      "I borrowed 1020 from Pay Later to Wallet A and paid my Store Card 1020 from Wallet A",
      "transfer 500 to wallet b",
      "limit food to 3000",
      "how much is left on my store card limit?",
    ])
      expect([t, read(t)]).toEqual([t, null]);
  });
});

describe("answering it from the Debt screen's own figures", () => {
  it("says whether a sum fits, and where it does", () => {
    const no = answer("can i borrow 2500 on my store card?");
    // 3,000.00 less 1,020.00 used is 1,980.00; 2,500.00 with 50.00 of fees is 570.00 more than that.
    expect(no.words).toContain("**No, \u20b12,500.00 does not fit on Store Card:** \u20b11,980.00 is left to borrow there, \u20b1570.00 less than it needs with its fees. It fits on Pay Later.");
    expect(no.makes).toEqual([]);
    const yes = answer("can i borrow 1000 on my pay later?");
    expect(yes.words).toContain("**Yes, \u20b11,000.00 fits on Pay Later.** \u20b12,000.00 would be left to borrow.");
    expect(yes.makes).toEqual([{ label: "Record borrowing on Pay Later", words: "I borrowed 1000 from Pay Later to Wallet A" }]);
  });

  it("compares lines by what each charged and when each is due", () => {
    const both = answer("which card should i use for 1000?");
    expect(both.words).toContain("**Store Card costs less:** about \u20b120.00 in fees on \u20b11,000.00, against \u20b150.00 on Pay Later");
    expect(both.words).toContain("| Pay Later | \u20b13,000.00 | \u20b12,000.00 | \u20b150.00 | July 25, 2026 |");
    expect(answer("which card should i use for 2800?").words).toContain("**Pay Later: it is the only one \u20b12,800.00 fits on.**");
    expect(answer("which card should i use for 9000?").words).toContain("fits on none of them");
  });

  it("says what a part paid covers, and what is still due", () => {
    const part = answer("i will pay only 500 on my store card");
    expect(part.words).toContain("**\u20b1520.00 would still be owed on Store Card** after paying \u20b1500.00. \u20b120.00 of it covers interest and fees first, then \u20b1480.00 of what you borrowed.");
    expect(part.words).toContain("so \u20b1520.00 of that is left to pay by then");
    expect(part.makes[0]?.words).toBe("I paid my Store Card 500 from Wallet A");
    expect(answer("what if i pay 5000 on my store card").words).toContain("Only \u20b11,020.00 is owed on Store Card");
  });

  it("never guesses a penalty, and moves a balance as two entries", () => {
    const skip = answer("what happens if i dont pay my store card?").words;
    expect(skip).toContain("\u20b11,020.00 is due");
    expect(skip).toContain("The app does not hold what the lender charges for that");
    const swap = answer("i transferred my store card balance to pay later");
    expect(swap.words).toContain("\u20b11,020.00 borrowed on Pay Later, then \u20b11,020.00 paid on Store Card");
    expect(swap.makes.map((m) => m.words)).toEqual(["I borrowed 1020 from Pay Later to Wallet A and paid my Store Card 1020 from Wallet A"]);
    expect(answer("merge store card into pay later").words).toContain("stay two lines");
    expect(newLineWords("Acme", 2_000_000)).toContain("its \u20b120,000.00 limit");
  });
});
