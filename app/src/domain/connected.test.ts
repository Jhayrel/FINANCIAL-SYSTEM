/**
 * Renaming and archiving with something connected (29 December 2026): the
 * owner could archive a line with money still owed on it, and nothing said
 * what a rename reaches. Invented accounts, lines and people.
 */
import { describe, expect, it } from "vitest";

import type { Account } from "./accounts";
import { financeAlerts } from "./alerts";
import {
  formChangeSays,
  accountClosing,
  accountConnections,
  accountNameTaken,
  archivedStillOwing,
  debtClosing,
  debtConnections,
  debtNameTaken,
  freeId,
  linesRenamed,
  mendLinks,
  renameDebt,
  renameDebtRows,
  underNamesNow,
  type ConnectedTo,
} from "./connected";
import { EVERYTHING, renamePick } from "./customStatement";
import { positionsOf, type Debt } from "./debt";
import type { Plan } from "./planner";
import type { Transaction } from "./types";

const account = (id: string, name: string, more: Partial<Account> = {}): Account => ({ id, name, kind: "spending", archived: false, ...more }) as Account;
const line = (id: string, name: string, more: Partial<Debt> = {}): Debt =>
  ({ id, name, kind: "payable", counterparty: "Acme", counterpartyType: "institution", form: "credit-line", openedDate: "2026-01-01", interestType: "none", interestRate: 0, wallet: "Wallet A", archived: false, ...more }) as Debt;
const person = (id: string, name: string, more: Partial<Debt> = {}): Debt => line(id, name, { counterparty: name, counterpartyType: "person", form: "pass-through", ...more });

let n = 0;
const row = (debtId: string | undefined, debtEffect: Transaction["debtEffect"], amount: number, more: Partial<Transaction> = {}): Transaction => {
  n += 1;
  return { id: `r${n}`, recordNumber: n, date: "2026-06-01", type: debtId ? "Debt" : "Spending", fromWallet: "", toWallet: "", category: "", item: "", description: "", amount, fee: 0, total: amount, notes: "", status: "Paid", ...(debtId ? { debtId, debtEffect } : {}), ...more } as Transaction;
};

const A = account("wallet-a", "Wallet A");
const B = account("wallet-b", "Wallet B");
const SAVE = account("save", "Savings A", { kind: "savings" });
const GOAL = account("goal", "Savings A (Camping)", { kind: "goal", parentId: "save" });
const CARD = line("card", "Pay Later");
const HELD = person("held-dan", "Dan");
const OWES = person("owed-dan", "Dan", { kind: "receivable" });
const plan = (more: Partial<Plan>): Plan => ({ id: "p", title: "Pay it down", kind: "debt", amount: 1000, status: "open", dueKind: "none", due: "2026-12-31", ...more }) as unknown as Plan;

const all = (more: Partial<ConnectedTo> = {}): ConnectedTo => ({ live: [], binned: [], accounts: [A, B, SAVE, GOAL], credits: [CARD, HELD, OWES], plans: [], allocations: [], asOf: "2026-06-15", ...more });
const lists = { accounts: [A, B, SAVE, GOAL], credits: [CARD, HELD, OWES], bills: ["Water"], subscriptions: ["Netflix"], revenueCategories: ["Salary"], spendingTypes: [] } as unknown as Parameters<typeof accountNameTaken>[2];

describe("what a rename or an archive reaches", () => {
  it("counts an account's entries, the bin's too, and names what else uses it", () => {
    const rows = [row(undefined, undefined, 500, { fromWallet: "Wallet A" }), row(undefined, undefined, 700, { toWallet: "Wallet A" })];
    const got = accountConnections(A, all({ live: rows, binned: [row(undefined, undefined, 5, { fromWallet: "Wallet A" })], plans: [plan({ wallet: "Wallet A", title: "Camping trip" })] }));
    expect(got).toEqual([
      { what: "Entries", says: "2, and 1 in the bin" },
      { what: "Debts and people", says: "Pay Later and Dan" },
      { what: "Plans", says: "Camping trip" },
    ]);
    expect(accountConnections(SAVE, all())).toEqual([{ what: "Goals inside it", says: "Savings A (Camping)" }]);
  });

  it("takes both of a person's lines, held and owed, as one person", () => {
    expect(linesRenamed(HELD, [CARD, HELD, OWES]).map((d) => d.id)).toEqual(["held-dan", "owed-dan"]);
    expect(linesRenamed(CARD, [CARD, HELD, OWES]).map((d) => d.id)).toEqual(["card"]);
    const rows = [row("held-dan", "draw", 100), row("owed-dan", "lend", 100)];
    expect(debtConnections(HELD, all({ live: rows, plans: [plan({ debtId: "owed-dan", title: "Collect it" })] }))).toEqual([
      { what: "Entries", says: "2" },
      { what: "Plans", says: "Collect it" },
    ]);
  });
});

describe("closing", () => {
  it("refuses a debt with money on it either way, and lets a settled one go", () => {
    const owing = [row("card", "draw", 300000), row("card", "repay", 100000)];
    expect(debtClosing(CARD, owing)).toMatchObject({ ok: false, balance: 200000, reason: "₱2,000.00 is still owed on Pay Later." });
    expect(debtClosing(CARD, [...owing, row("card", "repay", 250000)])).toMatchObject({ ok: false, balance: -50000 });
    expect(debtClosing(CARD, [...owing, row("card", "repay", 200000)])).toEqual({ ok: true });
    expect(debtClosing(HELD, [row("held-dan", "draw", 50000)])).toMatchObject({ ok: false, reason: "You still hold ₱500.00 for Dan." });
    expect(debtClosing(OWES, [row("owed-dan", "lend", 50000)])).toMatchObject({ ok: false, reason: "Dan still owes you ₱500.00." });
  });

  it("refuses an account with money, with a goal open inside it, or the last one to spend from", () => {
    expect(accountClosing(A, [A, B], [row(undefined, undefined, 500, { type: "Revenue", toWallet: "Wallet A" })]).ok).toBe(false);
    expect(accountClosing(SAVE, [A, SAVE, GOAL], [])).toMatchObject({ ok: false, reason: "Savings A (Camping) is a goal kept inside Savings A." });
    expect(accountClosing(A, [A, SAVE], [])).toMatchObject({ ok: false, reason: "Wallet A is the only account you spend from." });
    expect(accountClosing(A, [A, B], [])).toEqual({ ok: true });
  });

  it("the bell says a line archived with money still on it, and its button opens it again", () => {
    const shut = { ...CARD, archived: true };
    const rows = [row("card", "draw", 300000)];
    expect(archivedStillOwing([shut], rows)).toEqual([{ debt: shut, left: 300000 }]);
    const found = financeAlerts({ transactions: rows, accounts: [A], budgets: {}, debts: [shut], bills: [], lowBalanceThreshold: 0, asOf: "2026-06-15" } as never).find((f) => f.id === "archived-owed-card");
    expect(found).toMatchObject({ reopenDebt: "card", title: "Acme is archived with money still on it" });
    expect(archivedStillOwing([shut], [...rows, row("card", "repay", 300000)])).toEqual([]);
  });
});

describe("a new name", () => {
  it("is refused when something else has it, whatever the case", () => {
    expect(accountNameTaken("wallet b", A, lists)).toContain("already an account");
    expect(accountNameTaken("Wallet A", A, lists)).toBeNull();
    expect(accountNameTaken("Dan", A, lists)).toContain("someone on your list");
    expect(accountNameTaken("water", A, lists)).toContain("one of your categories");
    expect(debtNameTaken("Dan", CARD, lists)).toContain("already on your list");
    expect(debtNameTaken("Wallet B", CARD, lists)).toContain("one of your accounts");
    expect(debtNameTaken("Ben", HELD, lists)).toBeNull();
    expect(debtNameTaken("  ", HELD, lists)).toBe("Type a name first.");
  });

  it("goes on every line of a person and on their entries, and moves no money", () => {
    const rows = [row("held-dan", "draw", 50000, { item: "Dan" }), row("owed-dan", "lend", 20000, { item: "dan" }), row("card", "draw", 100, { item: "Pay Later" })];
    const credits = [CARD, HELD, OWES];
    const before = positionsOf(credits, rows, "2026-06-15").map((p) => p.outstanding);
    const renamed = renameDebt(credits, HELD, " Ben  Cruz ");
    expect(renamed.map((d) => [d.id, d.name, d.counterparty])).toEqual([
      ["card", "Pay Later", "Acme"],
      ["held-dan", "Ben Cruz", "Ben Cruz"],
      ["owed-dan", "Ben Cruz", "Ben Cruz"],
    ]);
    const after = renameDebtRows(rows, linesRenamed(HELD, credits), "Ben Cruz");
    expect(after.map((t) => t.item)).toEqual(["Ben Cruz", "Ben Cruz", "Pay Later"]);
    expect(positionsOf(renamed, after, "2026-06-15").map((p) => p.outstanding)).toEqual(before);
    // A credit line keeps its lender: only its own name changes.
    expect(renameDebt(credits, CARD, "Store Card")[0]).toMatchObject({ name: "Store Card", counterparty: "Acme" });
  });

  it("an entry or a card from before the rename is saved under the name now", () => {
    const now = [account("wallet-a", "Wallet Z", { formerNames: ["Wallet A"] }), B];
    const old = row(undefined, undefined, 5, { fromWallet: "Wallet A", toWallet: "Wallet B" });
    expect(underNamesNow(old, now)).toMatchObject({ fromWallet: "Wallet Z", toWallet: "Wallet B" });
    expect(underNamesNow(old, [A, B])).toBe(old);
    // Someone else's name now, whoever had it before.
    expect(underNamesNow(old, [...now, account("new", "Wallet A")])).toBe(old);
  });

  it("the remembered custom statement follows it", () => {
    const pick = { ...EVERYTHING, what: ["kind:Drinks", "fees"], except: ["kind:Pets"], accounts: ["Wallet A", "Wallet B"] };
    expect(renamePick(pick, "account", "Wallet A", "Wallet Z").accounts).toEqual(["Wallet Z", "Wallet B"]);
    expect(renamePick(pick, "item", "Drinks", "Coffee").what).toEqual(["kind:Coffee", "fees"]);
    expect(renamePick(pick, "item", "Pets", "Cats").except).toEqual(["kind:Cats"]);
  });
});

describe("links broken by an earlier rename", () => {
  it("puts a goal back in its account, and a person's own name back on their line", () => {
    const slug = (s: string): string => s.toLowerCase().replace(/\s+/g, "-");
    const moved = account("savings-z", "Savings Z", { kind: "savings", formerNames: ["Savings A"] });
    const lost = { ...GOAL, parentId: "savings-a" };
    const wrong = { ...OWES, counterparty: "Wallet A" };
    const got = mendLinks([A, moved, lost], [CARD, wrong], slug);
    expect(got.accounts.find((a) => a.id === "goal")?.parentId).toBe("savings-z");
    expect(got.credits.map((d) => d.counterparty)).toEqual(["Acme", "Dan"]);
    const fine = mendLinks([A, SAVE, GOAL], [CARD, OWES], slug);
    expect(fine.accounts).toEqual([A, SAVE, GOAL]);
    expect(fine.credits).toEqual([CARD, OWES]);
  });

  it("gives a new account an id of its own when a renamed one kept it", () => {
    expect(freeId("wallet-a", [A, B])).toBe("wallet-a-2");
    expect(freeId("wallet-c", [A, B])).toBe("wallet-c");
  });
});

describe("changing what a line is", () => {
  it("says when money written off or kept starts or stops counting", () => {
    const dan = line("dan", "Dan", { form: "informal", counterpartyType: "person" });
    const rows = [row("dan", "draw", 50_000), row("dan", "writeoff", 20_000)];
    expect(formChangeSays(dan, "pass-through", rows)).toBe("Its 2 entries stay as recorded. 1 of them, \u20b1200.00 written off or kept, will start to count as spending or income, so past totals change.");
    expect(formChangeSays({ ...dan, form: "pass-through" }, "informal", rows)).toContain("will stop counting as spending or income");
    expect(formChangeSays(dan, "term-loan", rows)).toBe("Its 2 entries stay as recorded.");
    expect(formChangeSays(dan, "pass-through", rows.slice(0, 1))).toBe("Its entry stays as recorded.");
    expect(formChangeSays(dan, "pass-through", [])).toBe("");
  });
});
