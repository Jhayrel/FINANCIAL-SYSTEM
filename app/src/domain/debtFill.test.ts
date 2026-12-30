/**
 * Debt sentences naming a line that is archived, or a person by title alone
 * (20 October 2026). Every name and figure here is invented.
 */
import { describe, expect, it } from "vitest";

import type { Debt } from "./debt";
import { fillDebt, personIn, roleIn, whatForIn } from "./debtFill";
import { debtCardIntro, readBehalf } from "./debtSentence";
import { emptyDraft } from "./entry";

const debt = (over: Partial<Debt>): Debt =>
  ({ id: "d", name: "", kind: "payable", form: "informal", counterparty: "", counterpartyType: "person", openedDate: "2026-01-01", wallet: "", interestType: "none", interestRate: 0, notes: "", archived: false, ...over }) as Debt;
const debts = [
  debt({ id: "bank", name: "Town Bank loan", kind: "payable", form: "credit-line", counterparty: "Town Bank", counterpartyType: "institution", archived: true }),
  debt({ id: "tita", name: "Loan to Tita", kind: "receivable", counterparty: "Tita", archived: true }),
  debt({ id: "card", name: "Shop Credit", kind: "payable", form: "credit-line", counterparty: "Shop", counterpartyType: "institution" }),
];
const accounts = ["Cash", "Wallet"];

describe("a debt sentence naming an archived line", () => {
  it("takes the archived loan named outright, to be reopened on save", () => {
    const draft = { ...emptyDraft("2026-10-20"), flow: "Debt" as const, debtEffect: "repay" as const, amount: 100_000, fromWallet: "Wallet" };
    expect(fillDebt(draft, "I paid 1000 to Town Bank loan from wallet", debts, [], accounts, "2026-10-20").draft.debtId).toBe("bank");
  });

  it("reads a person named by title alone, and finds their archived line", () => {
    const draft = { ...emptyDraft("2026-10-20"), flow: "Debt" as const, debtEffect: "lend" as const, amount: 30_000, fromWallet: "Cash" };
    const fill = fillDebt(draft, "I lent 300 to Tita using cash", debts, [], accounts, "2026-10-20");
    expect(fill.newPerson).toBeUndefined();
    expect(fill.draft.debtId).toBe("tita");
  });
});

describe("someone else's money, in everyday words (23 December 2026)", () => {
  const read = (said: string) => [readBehalf(said)?.side ?? null, readBehalf(said)?.effect ?? null, personIn(said, accounts) ?? roleIn(said), whatForIn(said, personIn(said, accounts), accounts)];

  it.each([
    ["i paid my friend food 1000 and hes gonna pay me later", "owed", "lend", "Friend", "food"],
    ["paid 350 for Ana lunch cash, she'll pay me back", "owed", "lend", "Ana", "lunch"],
    ["Dan's gonna pay me 300 later for the milk tea 300 cash", "owed", "lend", "Dan", "milk tea"],
    ["someone sent me 3000 by mistake, I will return it", "held", "draw", null, ""],
    ["my mom left 2000 cash with me for the water bill", "held", "draw", "Mom", "water bill"],
    ["my boss gave me 5000 to buy office supplies", "held", "draw", "Boss", "office supplies"],
    ["bought office supplies 3200 cash for the office", "owed", "lend", null, "office supplies"],
  ])("%s", (said, side, effect, who, what) => {
    const [s, e, w, f] = read(said);
    expect([s, e]).toEqual([side, effect]);
    if (who) expect(w).toBe(who);
    if (what) expect(String(f)).toContain(String(what).split(" ")[0]);
  });

  it("fills who, what for and the amount, and says it back once", () => {
    const said = "i paid my friend food 1000 and hes gonna pay me later";
    const fill = fillDebt({ ...emptyDraft("2026-10-20"), flow: "Debt", amount: 100_000, behalf: "owed", debtEffect: "lend" }, said, debts, [], accounts, "2026-10-20");
    expect(fill.newPerson).toBe("Friend");
    expect(fill.draft.description).toBe("food");
    const words = debtCardIntro(fill.draft, false, debts, null, undefined, undefined, fill.newPerson);
    expect(words).toContain("you paid **\u20b11,000.00** for **Friend** (food)");
    expect(words.length).toBeLessThan(160);
  });
});

describe("who a loan or a payment is with (30 December 2026)", () => {
  const lines = [debt({ id: "bank", name: "Bank Loan", form: "term-loan", counterpartyType: "institution", counterparty: "Acme" }), debt({ id: "dan", name: "Dan", kind: "receivable", counterparty: "Dan" })];
  const base = { ...emptyDraft("2026-12-30"), flow: "Debt" as const, amount: 200_000 };

  it("puts a loan added from someone on them, never on the only loan there is", () => {
    const fill = fillDebt({ ...base, debtEffect: "draw", toWallet: "Wallet" }, "add a new loan from Ana 2000 to wallet", lines, [], accounts, "2026-12-30");
    expect([fill.newPerson, fill.draft.debtId]).toEqual(["Ana", undefined]);
  });

  it("reads what someone who owes pays as money coming back, with an account named or not", () => {
    for (const said of ["dan paid 2000 in wallet", "dan paid 2000 to wallet", "dan paid 2000"]) {
      const fill = fillDebt({ ...base, debtEffect: undefined }, said, lines, [], accounts, "2026-12-30");
      expect([said, fill.draft.debtEffect, fill.draft.debtId]).toEqual([said, "collect", "dan"]);
    }
    expect(fillDebt({ ...base, debtEffect: "repay" }, "dan paid his debt 2000 wallet", lines, [], accounts, "2026-12-30").draft.debtEffect).toBe("collect");
    // What Dan paid for something is not a payment to Dan.
    const pizza = fillDebt({ ...base, debtEffect: "repay" }, "dan paid 2000 for the pizza", lines, [], accounts, "2026-12-30");
    expect([pizza.newPerson, pizza.draft.debtEffect, pizza.draft.debtId]).toEqual([undefined, undefined, "dan"]);
    expect(fillDebt({ ...base, debtEffect: undefined }, "dan paid 2000 for the pizza", lines, [], accounts, "2026-12-30").draft.debtEffect).toBeUndefined();
  });
});
