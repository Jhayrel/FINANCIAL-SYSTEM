import { describe, expect, it } from "vitest";
import { ledgerMark, READY_FOR_MS, readyStanding, staleWords } from "./backupReady";

const tx = (id: string, total: number, item = "Food") => ({ id, date: "2026-01-02", item, total, fromWallet: "Cash", toWallet: "", status: "ok" });
const base = { transactions: [tx("a", 10_000), tx("b", 2_500)], deleted: [], budgets: { "2026": { spending: 1 } }, settings: { theme: "light" } };

describe("ledgerMark", () => {
  it("is the same for the same system", () => {
    expect(ledgerMark(base)).toBe(ledgerMark({ ...base, transactions: [...base.transactions] }));
  });
  it("changes when an entry is added, edited or binned, or a budget or setting changes", () => {
    const m = ledgerMark(base);
    expect(ledgerMark({ ...base, transactions: [...base.transactions, tx("c", 100)] })).not.toBe(m);
    expect(ledgerMark({ ...base, transactions: [tx("a", 10_000, "Travel"), tx("b", 2_500)] })).not.toBe(m);
    expect(ledgerMark({ ...base, deleted: [{ id: "z" }] })).not.toBe(m);
    expect(ledgerMark({ ...base, budgets: { "2026": { spending: 2 } } })).not.toBe(m);
    expect(ledgerMark({ ...base, settings: { theme: "dark" } })).not.toBe(m);
  });
});

describe("readyStanding", () => {
  it("is fresh until the time runs out", () => {
    expect(readyStanding(1_000, "m", 1_000 + READY_FOR_MS - 1, "m")).toEqual({ kind: "fresh", until: 1_000 + READY_FOR_MS });
    expect(readyStanding(1_000, "m", 1_000 + READY_FOR_MS, "m")).toEqual({ kind: "old" });
  });
  it("is let go at once when the system changed, whatever the time", () => {
    expect(readyStanding(1_000, "m", 1_001, "n")).toEqual({ kind: "changed" });
  });
  it("says why it went and what to do", () => {
    expect(staleWords({ kind: "changed" }, "8:31 AM")).toMatch(/changed since.*Press Download backup/);
    expect(staleWords({ kind: "old" }, "8:31 AM")).toMatch(/15 minutes unsaved.*Press Download backup/);
  });
});
