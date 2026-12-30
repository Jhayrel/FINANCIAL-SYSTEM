/** A backup file merged after things changed here. Every name and figure is invented. */
import { describe, expect, it } from "vitest";
import { renameAccount } from "./accounts";
import { walletBalance } from "./balances";
import { reopenedBy } from "./connected";
import type { Debt } from "./debt";
import { mergedWords, planMerge } from "./mergeBackup";
import { defaultSettings, type AppSettings } from "./settings";
import type { DeletedTransaction, Transaction } from "./types";

const row = (n: number, over: Partial<Transaction> = {}): Transaction =>
  ({ id: `t${n}`, recordNumber: n, date: `2026-03-${String((n % 28) + 1).padStart(2, "0")}`, type: "Spending", item: "Drinks", category: "Spending", description: `cup ${n}`, amount: 1000 + n, fee: 0, total: 1000 + n, fromWallet: "Wallet A", toWallet: "", status: "", ...over }) as Transaction;
const account = (id: string, name: string, over = {}) => ({ id, name, kind: "spending", archived: false, ...over }) as never;
const debt = (over: Partial<Debt>): Debt => ({ id: "dan", name: "Dan", kind: "receivable", form: "informal", counterparty: "Dan", counterpartyType: "person", openedDate: "2026-01-01", wallet: "", interestType: "none", interestRate: 0, notes: "", archived: false, ...over }) as Debt;
const settings = (over: Partial<AppSettings> = {}): AppSettings => ({ ...defaultSettings(), accounts: [account("wallet-a", "Wallet A"), account("wallet-b", "Wallet B")], credits: [debt({})], bills: ["Water"], subscriptions: [], revenueCategories: ["Pay"], spendingTypes: [{ name: "Drinks" }, { name: "Pets" }] as never, ...over });
const ledger = Array.from({ length: 40 }, (_, i) => row(i + 1));
const file = { transactions: ledger, deleted: [] as DeletedTransaction[], budgets: {}, settings: settings() };
const totalOf = (rows: readonly Transaction[]) => rows.reduce((s, t) => s + t.total, 0);

describe("merging a backup made before something changed here", () => {
  it("adds nothing and moves no record number when the file has nothing new", () => {
    // Numbers with a gap, as after a row is binned: the database never closes it.
    const here = { ...file, transactions: ledger.filter((t) => t.id !== "t7"), deleted: [{ ...ledger[6]!, deletedAt: "2026-04-01" }] };
    const m = planMerge(file, here, false);
    expect(m.rows).toEqual([]);
    expect(m.transactions).toEqual([...here.transactions].sort((a, b) => a.date.localeCompare(b.date) || a.recordNumber - b.recordNumber));
    expect(m.inBin).toBe(1);
    expect(mergedWords(m)).toBe("0 entries added, 39 already here, 1 left in the Bin.");
  });

  it("keeps an edited entry once, as it was edited", () => {
    const here = { ...file, transactions: ledger.map((t) => (t.id === "t3" ? { ...t, amount: 5000, total: 5000, description: "party" } : t)) };
    const m = planMerge(file, here, false);
    expect([m.rows.length, m.changed, totalOf(m.transactions)]).toEqual([0, 1, totalOf(here.transactions)]);
  });

  it("adds what was missing under the names used now, after an account, a kind and a person were renamed", () => {
    const renamed = renameAccount(ledger, "Wallet A", "Main").map((t) => ({ ...t, item: "Coffee" }));
    const here = {
      ...file,
      transactions: renamed.filter((t) => t.id !== "t9"),
      settings: settings({ accounts: [account("wallet-a", "Main", { formerNames: ["Wallet A"] }), account("wallet-b", "Wallet B")], credits: [debt({ name: "Dan Cruz", counterparty: "Dan Cruz" })], spendingTypes: [{ name: "Coffee" }, { name: "Pets" }] as never }),
    };
    const lent = row(41, { type: "Debt", item: "Dan", category: "" as never, debtId: "dan", debtEffect: "lend", fromWallet: "Wallet A" });
    const m = planMerge({ ...file, transactions: [...ledger, lent] }, here, false);
    expect(m.rows.map((t) => [t.id, t.item, t.fromWallet, t.recordNumber])).toEqual([["t9", "Coffee", "Main", 9], ["t41", "Dan Cruz", "Main", 41]]);
    expect(m.settings.accounts.map((a) => a.name)).toEqual(["Main", "Wallet B"]);
    expect(m.settings.spendingTypes.map((s) => s.name)).toEqual(["Coffee", "Pets"]);
    expect(m.settings.credits.map((d) => d.name)).toEqual(["Dan Cruz"]);
    expect(walletBalance(m.transactions, "Main")).toBe(-totalOf([...ledger, lent]));
  });

  it("matches the same purchase typed on two devices, and keeps two equal ones two", () => {
    const twice = [row(1), { ...row(1), id: "t1b" }];
    expect(planMerge({ ...file, transactions: twice }, { ...file, transactions: [{ ...row(1), id: "other" }] }, false).rows).toHaveLength(1);
    expect(planMerge({ ...file, transactions: twice }, { ...file, transactions: [twice[0]!] }, false).rows.map((t) => t.id)).toEqual(["t1b"]);
  });

  it("never writes over an entry that only shares an id, and stays the same when run again", () => {
    const other = row(1, { date: "2025-01-05", item: "Pets", description: "vet", amount: 90000, total: 90000 });
    const once = planMerge({ ...file, transactions: [other] }, file, false);
    expect(once.rows.map((t) => [t.id, t.recordNumber])).toEqual([["t1-file", 41]]);
    const again = planMerge({ ...file, transactions: [other] }, { ...file, transactions: once.transactions }, false);
    expect(again.rows).toEqual([]);
  });

  it("brings the file's Bin in as binned, and never one that is live here", () => {
    const binned = [{ ...row(50), deletedAt: "2026-04-01" }, { ...row(2), deletedAt: "2026-04-01" }];
    const m = planMerge({ ...file, deleted: binned }, file, false);
    expect(m.binned.map((t) => t.id)).toEqual(["t50"]);
    expect(m.transactions).toHaveLength(40);
  });

  it("does not bring back a kind taken off the list, and fills an empty system whole", () => {
    expect(planMerge(file, { ...file, settings: settings({ bills: ["Rent"], spendingTypes: [{ name: "Drinks" }] as never }) }, false).settings.bills).toEqual(["Rent"]);
    const blank = planMerge(file, { transactions: [], deleted: [], budgets: {}, settings: { ...defaultSettings(), accounts: [], credits: [] } });
    expect([blank.rows.length, blank.settings.bills.includes("Water"), blank.settings.spendingTypes.some((s) => s.name === "Pets")]).toEqual([40, true, true]);
  });
});

describe("an archived line whose entries change", () => {
  it("is open again when what settled it is gone, and stays closed otherwise", () => {
    const lent = row(1, { type: "Debt", debtId: "dan", debtEffect: "lend" });
    const back = row(2, { type: "Debt", debtId: "dan", debtEffect: "collect", amount: lent.amount, total: lent.amount, fromWallet: "", toWallet: "Wallet A" });
    const shut = [debt({ archived: true })];
    expect(reopenedBy(shut, [lent, back], [lent]).map((d) => d.name)).toEqual(["Dan"]);
    expect(reopenedBy(shut, [lent, back], [lent, back, row(3)])).toEqual([]);
    expect(reopenedBy(shut, [lent], [lent, row(3)])).toEqual([]);
  });
});
