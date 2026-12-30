/**
 * Any lender, any life of a line (owner, 30 December 2026: "run every
 * scenario of those and how can they be used").
 *
 * Invented lines are borrowed on, charged, paid, part paid, waived, renamed
 * and archived in every order, and after each step every part of the app has
 * to say the same figures: what is owed is what was borrowed plus the fees,
 * and what is left to borrow is the limit less what that lender counts.
 */
import { describe, expect, it } from "vitest";
import { debtClosing, renameDebt, renameDebtRows } from "./connected";
import { creditRoom, usedAfterEach, withLimit, type LimitCounts } from "./creditLimit";
import { creditWhatIf } from "./creditWhatIf";
import { debtDue, positionsOf, unpaidCharges, type Debt } from "./debt";
import { creditRoomAnswer } from "./debtDetailAsk";
import { headline } from "./debtForms";
import { formatMoney } from "./money";
import type { Transaction } from "./types";

const line = (id: string, more: Partial<Debt> = {}): Debt =>
  ({ id, name: id, kind: "payable", counterparty: "Acme", counterpartyType: "institution", form: "credit-line", openedDate: "2026-01-01", interestType: "none", interestRate: 0, wallet: "Wallet A", archived: false, notes: "", ...more }) as Debt;
let n = 0;
const row = (debtId: string, debtEffect: Transaction["debtEffect"], amount: number, date: string): Transaction => {
  n += 1;
  return { id: `r${n}`, recordNumber: n, date, type: "Debt", fromWallet: "", toWallet: "", category: "", item: debtId, description: "", amount, fee: 0, total: amount, notes: "", status: "", debtId, debtEffect } as Transaction;
};
/** The same run every time. */
const dice = (seed: number) => (upTo: number): number => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed % upTo;
};
const day = (step: number): string => new Date(Date.UTC(2026, 0, 2 + step * 5)).toISOString().slice(0, 10);

describe("a credit line, whoever the lender", () => {
  it("says the same figures everywhere, after every step of 400 lives", () => {
    for (let life = 1; life <= 400; life += 1) {
      const roll = dice(life * 7919);
      const counts: LimitCounts = roll(2) === 0 ? "borrowed" : "fees";
      let debts: readonly Debt[] = [line("Pay Later", { limitCounts: counts, billingDay: 1 + roll(28), ...(roll(2) ? { dueAfterDays: 1 + roll(30) } : { dueDay: 1 + roll(28) }) }), line("Store Card", { counterparty: "Other Bank" })];
      debts = [withLimit(debts[0]!, 500_000 + roll(10) * 100_000, "2026-01-01"), withLimit(debts[1]!, 300_000, "2026-01-01")];
      let rows: Transaction[] = [];
      let borrowed = 0;
      let fees = 0;
      const charge = (id: string, fee: number, on: string): void => {
        rows.push(row(id, "charge", fee, on));
        const covered = Math.min(Math.max(0, -borrowed), fee);
        borrowed += covered;
        fees += fee - covered;
      };
      for (let step = 0; step < 24; step += 1) {
        const id = debts[0]!.id;
        const on = day(step);
        const what = roll(8);
        if (what <= 1) {
          const amount = 100 * (1 + roll(1500));
          rows.push(row(id, "draw", amount, on));
          borrowed += amount;
          if (roll(2)) {
            const fee = 1 + roll(9000);
            charge(id, fee, on);
          }
        } else if (what === 2) {
          const fee = 1 + roll(5000);
          charge(id, fee, on);
        } else if (what <= 4 && borrowed + fees > 0) {
          const amount = roll(3) === 0 ? borrowed + fees : 1 + roll(borrowed + fees);
          rows.push(row(id, what === 3 ? "repay" : "writeoff", amount, on));
          const toFees = Math.min(fees, amount);
          fees -= toFees;
          borrowed -= amount - toFees;
        } else if (what === 5) {
          debts = [withLimit(debts[0]!, 200_000 + roll(20) * 100_000, on), debts[1]!];
        } else if (what === 7) {
          // Paid past what is owed: the extra waits, and covers the next fee, then the next borrowing.
          const extra = 1 + roll(20_000);
          rows.push(row(id, "repay", Math.max(0, borrowed + fees) + extra, on));
          borrowed = Math.min(0, borrowed + fees) - extra;
          fees = 0;
        } else {
          // A new name moves nothing: every figure below is read after it.
          const to = `Card ${life} ${step}`;
          const was = debts[0]!;
          rows = renameDebtRows(rows, [was], to);
          debts = renameDebt(debts, was, to);
          expect(debts[0]!.id).toBe(id);
        }
        // The other lender's line is its own.
        if (roll(6) === 0) rows.push(row("Store Card", "draw", 1000, on));

        const debt = debts[0]!;
        const at = positionsOf([debt], rows, on)[0]!;
        expect(at.outstanding).toBe(borrowed + fees);
        expect(unpaidCharges(rows, debt.id, on)).toBe(fees);
        const used = Math.max(0, counts === "fees" ? borrowed + fees : borrowed);
        const room = creditRoom(debt, rows, on)!;
        expect([room.used, room.available, room.over]).toEqual([used, Math.max(0, room.limit - used), Math.max(0, used - room.limit)]);
        const mine = rows.filter((t) => t.debtId === id);
        if (mine.length > 0) expect(usedAfterEach(debt, rows).get(mine[mine.length - 1]!.id)).toBe(used);
        expect(headline(at, on, formatMoney, room.used)).toBe(`${formatMoney(used)} used of ${formatMoney(room.limit)}, ${formatMoney(Math.max(0, room.limit - used))} left to borrow`);
        expect(creditRoomAnswer(`how much can i still borrow on my ${debt.name.replace(/\d/g, "")}`, debts, rows, on)).not.toBe("");
        // Borrowing exactly what is left leaves nothing, unless the lender adds fees to what is used.
        if (room.available > 0) {
          const o = creditWhatIf({ debt, amount: room.available, on }, rows, on);
          expect(o.leftAfter).toBe(counts === "fees" ? 0 - o.charge : 0);
          expect(o.repay).toBe(room.available + o.charge);
        }
        // What is asked for is never more than what is owed, and nothing is asked for on a clear line.
        const due = debtDue(at, rows, on);
        expect(due.amountDue).toBeLessThanOrEqual(Math.max(0, at.outstanding));
        if (at.outstanding <= 0) expect([due.amountDue, due.nextDue]).toEqual([0, undefined]);
        expect(debtClosing(debt, rows).ok).toBe(borrowed + fees === 0);
      }
    }
  });
});

describe("a loan paid in parts", () => {
  it("is due on the lender's day, and its last payment clears the last centavo", () => {
    const loan = line("Bank Loan", { form: "term-loan", creditLimit: 1_000_000, termMonths: 3, dueDay: 15, openedDate: "2026-01-31" });
    const rows = [row("Bank Loan", "draw", 1_000_000, "2026-01-31")];
    const due = (asOf: string) => {
      const d = debtDue(positionsOf([loan], rows, asOf)[0]!, rows, asOf);
      return [d.nextDue, d.amountDue];
    };
    expect(due("2026-02-01")).toEqual(["2026-02-15", 333_333]);
    rows.push(row("Bank Loan", "repay", 333_333, "2026-02-15"), row("Bank Loan", "repay", 333_333, "2026-03-15"));
    expect(due("2026-03-20")).toEqual(["2026-04-15", 333_334]);
    rows.push(row("Bank Loan", "repay", 333_334, "2026-04-15"));
    expect(due("2026-04-16")).toEqual([undefined, 0]);
    // With no day set, the day it began, as before.
    expect(debtDue(positionsOf([{ ...loan, dueDay: undefined }], rows.slice(0, 1), "2026-02-01")[0]!, rows.slice(0, 1), "2026-02-01").nextDue).toBe("2026-02-28");
  });
});

describe("asking what is left to borrow", () => {
  const pay = withLimit(line("Pay Later"), 500_000, "2026-01-01");
  const card = withLimit(line("Store Card", { limitCounts: "fees" }), 300_000, "2026-01-01");
  const rows = [row("Pay Later", "draw", 200_000, "2026-02-01"), row("Pay Later", "charge", 10_000, "2026-02-01"), row("Store Card", "draw", 295_000, "2026-02-01"), row("Store Card", "charge", 5_000, "2026-02-01")];
  const ask = (t: string, debts: readonly Debt[] = [pay, card]): string | null => creditRoomAnswer(t, debts, rows, "2026-02-10", ["Food"]);

  it("adds the lines up when none is named", () => {
    for (const t of ["how much credit do i have left in all?", "how much more can i borrow", "how much is left to borrow?"]) {
      const said = ask(t);
      expect([t, said?.split("\n")[0]]).toEqual([t, "**\u20b13,000.00 left to borrow in all**, on 2 credit lines with a limit:"]);
      expect(said).toContain("- Store Card: Limit reached: all \u20b13,000.00 used");
    }
  });

  it("says whether a named line is full, and leaves a budget's limit alone", () => {
    expect(ask("is my store card limit reached?")).toContain("Store Card: Limit reached");
    expect(ask("did i max out my pay later?")).toContain("\u20b13,000.00 of \u20b15,000.00 left to borrow");
    expect(ask("am i near the limit of my pay later")).toContain("left to borrow");
    expect(ask("is my food limit reached?")).toBeNull();
    expect(ask("i paid my store card in full")).toBeNull();
  });
});
