/** A slip measured against its own kind, and a year typed wrong. All entries are made up. */
import { describe, expect, it } from "vitest";
import { financeAlerts } from "./alerts";
import { KEPT_NOTE } from "./integrity";
import type { Transaction } from "./types";
import { slipsInKind, wrongYears } from "./unusual";

const TODAY = "2026-08-29";
let n = 0;
const row = (date: string, item: string, total: number, more: Partial<Transaction> = {}): Transaction =>
  ({ id: `k${(n += 1)}`, recordNumber: n, date, type: "Spending", category: "Spending", item, description: "", amount: total, fee: 0, total, fromWallet: "Cash", toWallet: "", status: "Done", remarks: "", notes: "", ...more }) as unknown as Transaction;

const usual = (): Transaction[] => {
  n = 0;
  const out: Transaction[] = [];
  for (const m of ["05", "06", "07", "08"]) {
    for (const d of ["03", "07", "12"]) out.push(row(`2026-${m}-${d}`, "Transport", 10_000 + Number(d) * 500));
    out.push(row(`2026-${m}-06`, "Water", 31_500, { category: "Bills" } as Partial<Transaction>));
    out.push(row(`2026-${m}-09`, "Repairs", 180_000));
  }
  return out;
};

describe("far past its own kind", () => {
  it("is found under the floor for all spending, with the amount one zero less", () => {
    const [found, ...rest] = slipsInKind([...usual(), row("2026-08-20", "Transport", 120_000)], TODAY);
    expect(rest).toEqual([]);
    expect(found).toMatchObject({ largest: 16_000, times: 7, tenth: 12_000 });
  });
  it("needs fewer of a bill, and more past it", () => {
    expect(slipsInKind([...usual(), row("2026-08-21", "Water", 315_000, { category: "Bills" } as Partial<Transaction>)], TODAY)[0]).toMatchObject({ times: 10, tenth: 31_500 });
    expect(slipsInKind([...usual(), row("2026-08-21", "Water", 95_000, { category: "Bills" } as Partial<Transaction>)], TODAY)).toEqual([]);
  });
  it("leaves a dear one, a small one, a new kind and an old one alone", () => {
    for (const t of [row("2026-08-20", "Transport", 45_000), row("2026-08-20", "Fun", 900_000), row("2026-05-20", "Transport", 120_000)]) expect(slipsInKind([...usual(), t], TODAY), t.item).toEqual([]);
  });
});

describe("a year typed wrong", () => {
  const month = (): Transaction[] => usual().filter((t) => t.date >= "2026-08-01");
  it("is told by the entries saved beside it", () => {
    const book = [...month(), row("2025-08-14", "Transport", 12_000), row("2026-08-15", "Transport", 12_000), row("2026-08-16", "Transport", 12_000)];
    expect(wrongYears(book, TODAY).map((w) => [w.row.date, w.beside])).toEqual([["2025-08-14", "2026-08-12"]]);
  });
  it("is not an entry added late, nor an old ledger brought in together", () => {
    expect(wrongYears([...month(), row("2026-05-14", "Transport", 12_000)], TODAY)).toEqual([]);
    expect(wrongYears(usual().map((t) => ({ ...t, date: t.date.replace("2026", "2024") })), TODAY)).toEqual([]);
  });
});

describe("in the alerts", () => {
  const said = (book: readonly Transaction[]) =>
    financeAlerts({ transactions: book, accounts: [{ name: "Cash", kind: "wallet", active: true }], budgets: {}, debts: [], bills: [], lowBalanceThreshold: 0, asOf: TODAY } as unknown as Parameters<typeof financeAlerts>[0]);
  it("names the entry, and stays quiet about one kept as it is", () => {
    const slip = row("2026-08-20", "Transport", 120_000);
    const found = said([...usual(), slip]).find((a) => a.id === `slip-${slip.id}`)!;
    expect(found.title).toBe("₱1,200.00 is far more than Transport usually takes");
    expect(found.detail).toContain("7 times the largest Transport before it (₱160.00). If a zero slipped in, it was ₱120.00.");
    expect(said([...usual(), { ...slip, notes: KEPT_NOTE }]).some((a) => a.id.startsWith("slip-"))).toBe(false);
  });
});
