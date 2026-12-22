/**
 * Which way money moves when someone else is in the sentence (22 December
 * 2026 sweep). Getting this backwards books money out as money in. Invented.
 */
import { describe, expect, it } from "vitest";

import type { Debt } from "./debt";
import { fillDebt } from "./debtFill";
import { readEntry, splitEntries } from "./readEntry";
import type { ReferenceLists, Transaction } from "./types";

const reference = {
  wallets: ["Cash", "Wallet B"], savings: ["Savings Bank"], bills: [], subscriptions: [], revenueCategories: ["Salary"],
  spendingTypes: [{ name: "Food", remark: "" }, { name: "Unknown", remark: "" }], credits: ["Ben"], onBehalf: [],
} as unknown as ReferenceLists;
const ASOF = "2026-12-21";
const rows: Transaction[] = [];
const read = (s: string) => readEntry(s, rows, reference, ASOF);
const line = (over: Partial<Debt>): Debt =>
  ({ id: "ben", name: "Ben", kind: "payable", form: "informal", counterparty: "Ben", counterpartyType: "person", openedDate: "2026-01-01", wallet: "Cash", interestType: "none", interestRate: 0, notes: "", archived: false, ...over }) as Debt;
const filled = (s: string, debts: Debt[]) => fillDebt(read(s).draft, s, debts, rows, ["Cash", "Wallet B", "Savings Bank"], ASOF);

describe("who acts decides the direction", () => {
  it("reads someone else borrowing as lending, and their giving back as money in", () => {
    expect(read("Ana borrowed 300").draft).toMatchObject({ debtEffect: "lend", amount: 30_000 });
    expect(read("Ana gave back 100 today").draft).toMatchObject({ debtEffect: "collect", amount: 10_000 });
    expect(read("borrowed 1000 from Carl to Wallet B").draft).toMatchObject({ debtEffect: "draw", toWallet: "Wallet B" });
    expect(read("I gave back the 500 I borrowed from Ana").draft.debtEffect).toBe("repay");
    expect(read("yesterday borrowed 300 from Ana").draft.debtEffect).toBe("draw");
  });

  it("does not make a debt of a shop giving money back", () => {
    expect(read("cashier gave back 100").readsAsDebt).toBe(false);
    expect(read("shop returned 100 to cash").readsAsDebt).toBe(false);
  });

  it("keeps the name for a sentence that goes on with she", () => {
    expect(splitEntries("Ana borrowed 300, she gave back 100 today")).toEqual(["Ana borrowed 300", "Ana gave back 100 today"]);
  });

  it("reads a friend paying for the owner as borrowed and spent", () => {
    for (const s of ["Dan paid for my lunch 120, I will pay him later", "I owe Dan 120 for lunch"]) {
      const r = read(s);
      expect(r.draft, s).toMatchObject({ debtEffect: "draw", amount: 12_000 });
      expect(r.boughtWith, s).toMatchObject({ flow: "Spending", amount: 12_000, item: "Food", description: "lunch" });
    }
  });
});

describe("a person already on the other side", () => {
  it("never turns lending into borrowing to fit the line they have", () => {
    const f = filled("lent Ben 700 cash", [line({})]);
    expect(f.draft).toMatchObject({ debtEffect: "lend", fromWallet: "Cash", debtId: undefined });
    expect(f.newPerson).toBe("Ben");
    expect(f.notes.join(" ")).toContain("You already owe **Ben**");
  });
  it("uses their line on the right side when there is one", () => {
    const f = filled("lent Ben 700 cash", [line({}), line({ id: "ben-2", kind: "receivable" })]);
    expect(f.draft).toMatchObject({ debtEffect: "lend", debtId: "ben-2" });
    expect(f.newPerson).toBeUndefined();
  });
});

describe("other entries that read as nothing or as the wrong thing", () => {
  it("reads a swap between two accounts as a transfer", () => {
    expect(read("exchange 500 cash for 500 Wallet B with Dan").draft).toMatchObject({ flow: "Transfer", fromWallet: "Cash", toWallet: "Wallet B", amount: 50_000, fee: 0 });
    expect(read("exchanged 500 cash for 490 Wallet B").draft).toMatchObject({ amount: 49_000, fee: 1_000 });
  });
  it("reads money lost, found and sold", () => {
    expect(read("lost 200 cash somewhere").draft).toMatchObject({ flow: "Spending", item: "Unknown", amount: 20_000 });
    expect(read("found 100 pesos in my old jacket").draft).toMatchObject({ flow: "Revenue", amount: 10_000 });
    expect(read("sold my old phone for 3500, cash").draft).toMatchObject({ flow: "Revenue", amount: 350_000, toWallet: "Cash" });
  });
  it("never books dollars as pesos, or a plan over months as money gone", () => {
    expect(read("bought $20 game from Wallet B").draft.amount).toBeNull();
    expect(read("pay 6000 laptop in 3 months installments").worthOffering).toBe(false);
  });
  it("says when the day is not on the calendar, day first too", () => {
    expect(read("haircut food 150 on 31 november cash").because.join(" ")).toContain('"31 november" is not a day');
  });
  it("never counts part of an income put away as a second income", () => {
    const parts = splitEntries("salary 12k came in Wallet B, 2k to Savings Bank");
    expect(parts).toHaveLength(2);
    expect(read(parts[1] ?? "").draft).toMatchObject({ flow: "Transfer", amount: 200_000, fromWallet: "Wallet B", toWallet: "Savings Bank" });
  });
  it("asks which figure when a range is given", () => {
    for (const s of ["paid 100 to 150 for food", "spent between 80 and 90 on food"]) {
      const r = read(s);
      expect(r.draft.amount, s).toBeNull();
      expect(r.because.join(" "), s).toContain("is a range");
    }
    expect(read("paid 100 for food").draft.amount).toBe(10_000);
    expect(splitEntries("spent 100 and 50 for food")).toHaveLength(2);
  });
  it("still drops a bare number, which answers a question and is no entry", () => {
    expect(splitEntries("4")).toEqual([]);
  });
});
