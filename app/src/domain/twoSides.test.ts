/**
 * One person on both sides: what Ana owes, and what is owed to Ana, on two
 * lines the app keeps apart. And who is paying: "Ana paid me 100" is money
 * coming in (24 December 2026). Names and sums are invented.
 */
import { describe, expect, it } from "vitest";
import { buildOwedChart } from "./chartAsk";
import type { Debt } from "./debt";
import { debtAnswer, readDebtAsk } from "./debtAsk";
import { fillDebt } from "./debtFill";
import { coveredBy, readBehalf, readDebtSentence, whoPaid } from "./debtSentence";
import { debtNamedIn, debtTalkAnswer, readDebtTalk } from "./debtTalk";
import { lineLabel, sideAsked } from "./debtWords";
import { emptyDraft } from "./entry";
import { parseAmount } from "./money";
import type { Transaction } from "./types";

const TODAY = "2026-08-29";
const line = (o: Partial<Debt>): Debt => ({ kind: "payable", form: "informal", counterpartyType: "person", archived: false, openedDate: "2026-01-01", interestRate: 0, notes: "", counterparty: "", ...o }) as unknown as Debt;
const OWES = line({ id: "a1", name: "Ana", counterparty: "Ana", kind: "receivable" });
const OWED = line({ id: "a2", name: "Ana", counterparty: "Ana", kind: "payable", openedDate: "2026-07-01" });
const BEN = line({ id: "b1", name: "Ben", counterparty: "Ben" });
const row = (id: string, date: string, debtId: string, debtEffect: string, amount: number): Transaction =>
  ({ id, recordNumber: 1, date, type: "Debt", fromWallet: "Cash", toWallet: "", category: "", item: "", description: "", amount, fee: 0, total: amount, notes: "", status: "Paid", debtId, debtEffect }) as unknown as Transaction;
const ROWS = [row("1", "2026-06-01", "a1", "lend", 60_000), row("2", "2026-07-10", "a2", "draw", 25_000), row("3", "2026-07-12", "b1", "draw", 40_000)];
const answer = (said: string, debts: readonly Debt[] = [OWES, OWED, BEN]): string => debtAnswer(readDebtAsk(said, debts)!, debts, ROWS, TODAY);
const figure = (t: string): number | null => (/\d[\d,]*(?:\.\d+)?/.exec(t) ? parseAmount(/\d[\d,]*(?:\.\d+)?/.exec(t)![0]) : null);
const effect = (said: string): string | undefined => readDebtSentence(said, figure, parseAmount).effect;

describe("who is paying", () => {
  it("is the one named: money coming in", () => {
    for (const said of ["ana paid me 100 cash", "Ana paid me 100", "Ana already paid us 100", "nagbayad si ana ng 100 cash", "nagbayad na si Ana ng 100", "ana paid me back 100"]) expect(effect(said), said).toBe("collect");
  });
  it("stays the owner when the owner says so", () => {
    for (const said of ["i paid ana 100 cash", "paid ana 100", "nagbayad ako kay ana ng 100", "paid my bank loan 480"]) expect(effect(said), said).toBe("repay");
    expect(effect("Dan paid for my lunch 120, I will pay him later")).toBe("draw");
  });
  it("is read of a sum with nothing it was for", () => {
    expect(whoPaid("ana paid 100 cash")).toBe("ana");
    for (const said of ["i paid 100", "ana paid 100 for lunch", "ana paid 100 to ben", "bank loan paid 480", "ana paid", "just paid 100"]) expect(whoPaid(said), said).toBeNull();
  });
  it("makes the card theirs, and turns the wallet round", () => {
    const draft = { ...emptyDraft(TODAY), flow: "Debt" as const, debtEffect: "repay" as const, amount: 10_000, fromWallet: "Cash" };
    expect(fillDebt(draft, "ana paid 100 cash", [OWES, BEN], ROWS, ["Cash"], TODAY).draft).toMatchObject({ debtEffect: "collect", debtId: "a1", toWallet: "Cash", fromWallet: "" });
    // Ben owes nothing here: what was read stays.
    expect(fillDebt(draft, "ben paid 100 cash", [OWES, BEN], ROWS, ["Cash"], TODAY).draft).toMatchObject({ debtEffect: "repay", debtId: "b1", fromWallet: "Cash" });
  });
});

describe("money handed over by someone who owes nothing", () => {
  const paid = { ...emptyDraft(TODAY), flow: "Debt" as const, debtEffect: "repay" as const, amount: 10_000, fromWallet: "Cash" };
  it("comes in, and what it is stays theirs to say", () => {
    const loan = line({ id: "l1", name: "Bank Loan", counterparty: "Bank", counterpartyType: "institution", form: "term-loan" } as Partial<Debt>);
    for (const [said, id] of [["bank loan paid me 100 cash", "l1"], ["ben paid me 100 cash", "b1"]] as const) {
      const filled = fillDebt(paid, said, [OWES, BEN, loan], ROWS, ["Cash"], TODAY).draft;
      expect(filled, said).toMatchObject({ debtId: id, toWallet: "Cash", fromWallet: "" });
      expect(filled.debtEffect, said).toBeUndefined();
    }
    expect(fillDebt(paid, "ana paid me 100 cash", [OWES, BEN], ROWS, ["Cash"], TODAY).draft).toMatchObject({ debtEffect: "collect", debtId: "a1", toWallet: "Cash" });
  });
});

describe("someone else paying for something of theirs", () => {
  it("is owed to someone on the list, never money out", () => {
    for (const said of ["ana paid for my lunch 120", "ana paid 100 for my lunch", "ana covered my ride 150"]) expect(readDebtSentence(said, figure, parseAmount), said).toMatchObject({ effect: "draw", bought: true });
  });
  it("is nothing to add for anyone else, until they say it is owed", () => {
    const by = (said: string): string | null => coveredBy(said, ["Cash", "Wallet A"]);
    expect(by("my mom paid my tuition 5000")).toBe("Your mom");
    expect(by("dan covered my ride 150")).toBe("Dan");
    expect(by("papa paid for our groceries 800")).toBe("Papa");
    expect(readDebtSentence("my mom paid my tuition 5000, I will pay it back", figure, parseAmount)).toMatchObject({ effect: "draw", bought: true });
  });
  it("is never the On behalf line they have", () => {
    const mom = line({ id: "m1", name: "Mom", counterparty: "Mom", kind: "receivable", form: "pass-through" } as Partial<Debt>);
    const draft = { ...emptyDraft(TODAY), flow: "Debt" as const, debtEffect: "draw" as const, amount: 500_000, toWallet: "Cash" };
    const fill = fillDebt(draft, "my mom paid my tuition 5000, I will pay it back", [OWES, mom], ROWS, ["Cash"], TODAY);
    expect(fill.draft.behalf).toBeUndefined();
    expect(fill.draft).toMatchObject({ debtEffect: "draw" });
    expect(fill.draft.debtId).toBeUndefined();
    expect(fill.newPerson).toBe("Mom");
    expect(readBehalf("my mom paid my tuition 5000, I will pay it back")).toBeNull();
    expect(readBehalf("I paid for mom's load 100, she will pay it back")).toMatchObject({ side: "owed", effect: "lend" });
  });
  it("leaves the owner's own spending alone", () => {
    for (const said of ["i paid my tuition 5000", "finally paid my tuition 5000", "just paid my rent 500", "paid my tuition 5000", "dan paid my lunch 120 cash", "dan paid my lunch 120 and gas 200", "dan paid my lunch 120, I will pay him later", "did dan pay my lunch 120?"]) expect(coveredBy(said, ["Cash", "Wallet A"]), said).toBeNull();
    for (const said of ["finally paid my bank loan 480", "fully paid my maya credit 500"]) expect(effect(said), said).toBe("repay");
  });
});

describe("whether it was paid", () => {
  const ask = (said: string, debts: readonly Debt[] = [OWES, OWED, BEN]): string => {
    const read = readDebtTalk(said, debts, TODAY);
    expect(read, said).not.toBeNull();
    return debtTalkAnswer(read!, { debts, transactions: [...ROWS, row("5", "2026-08-03", "a1", "collect", 5_000)], asOf: TODAY, holds: () => 0, wallets: ["Cash"], safe: 0, until: TODAY }).words;
  };
  it("is what is on record from the side asked about", () => {
    expect(ask("did ana pay me this month?")).toMatch(/^\*\*Ana paid you back ₱50\.00 in August 2026\*\*, over 1 entry\./);
    expect(ask("did i pay ana this month?")).toMatch(/^\*\*Nothing in August 2026:\*\* no payment on Ana is on record/);
    expect(ask("have i paid ben yet")).toMatch(/^\*\*Nothing:\*\* no payment on Ben is on record/);
    expect(ask("did ben pay me this month")).toBe("**Ben owes you nothing**, so there is no payment to look for. You owe Ben ₱400.00.");
  });
});

describe("a line on each side with one person", () => {
  it("is read by the side asked about", () => {
    expect(sideAsked("how much do I owe Ana")).toBe("payable");
    expect(sideAsked("how much does Ana owe me")).toBe("receivable");
    expect(sideAsked("show Ana")).toBeNull();
    expect(debtNamedIn("how much do I owe Ana", [OWES, OWED])?.id).toBe("a2");
    expect(debtNamedIn("how much does Ana owe me", [OWED, OWES])?.id).toBe("a1");
  });
  it("is answered from that side, the other said beside it, never added up", () => {
    expect(answer("how much do I owe Ana?")).toBe("You owe Ana PHP 250.00. No due date is set for it. Ana owes you PHP 600.00. They are two lines, kept apart. Set against each other, Ana owes you PHP 350.00.");
    expect(answer("how much does Ana owe me?")).toMatch(/^Ana owes you PHP 600\.00\. You owe Ana PHP 250\.00\./);
  });
  it("says plainly when there is nothing on the side asked about", () => {
    expect(answer("how much do I owe Ana?", [OWES, BEN])).toBe("**You owe Ana nothing.** It is the other way round: Ana owes you PHP 600.00.");
    expect(answer("how much does Ben owe me?", [OWES, BEN])).toMatch(/^\*\*Ben owes you nothing\.\*\* It is the other way round: you owe Ben PHP 400\.00\./);
    expect(answer("how much does Ana owe me?", [OWES, BEN])).toBe("Ana owes you PHP 600.00.");
  });
  it("adds two lines on the same side", () => {
    const again = line({ id: "a3", name: "Ana", counterparty: "Ana", kind: "receivable" });
    expect(debtAnswer(readDebtAsk("how much does Ana owe me?", [OWES, again])!, [OWES, again], [...ROWS, row("4", "2026-08-01", "a3", "lend", 15_000)], TODAY)).toBe("Ana owes you PHP 600.00. Ana owes you PHP 150.00. That is **PHP 750.00** in all.");
  });

  it("counts every open line, a settled one never standing for them all", () => {
    const behalf = line({ id: "a0", name: "Ana", counterparty: "Ana", kind: "payable", form: "pass-through" } as Partial<Debt>);
    // The On behalf line is empty: what Ana is owed is on the other one.
    expect(debtAnswer({ debt: behalf, said: "how much do I owe Ana?" }, [behalf, OWED], ROWS, TODAY)).toBe("You owe Ana PHP 250.00. No due date is set for it.");
    // Money held for Ana is never set against what Ana owes.
    const held = debtAnswer({ debt: OWES, said: "how much does Ana owe me?" }, [behalf, OWES], [...ROWS, row("6", "2026-08-05", "a0", "draw", 30_000)], TODAY);
    expect(held).toMatch(/^Ana owes you PHP 600\.00\./);
    expect(held).toMatch(/300\.00/);
    expect(held).toMatch(/These are kept apart\.$/);
    expect(held).not.toMatch(/Set against|in all/);
  });
  it("is drawn one side at a time", () => {
    const debts = [OWES, OWED, BEN];
    expect(buildOwedChart("show ana", ROWS, debts, TODAY)).toMatchObject({ title: "What Ana owes you by month, June 2026 to today", total: 60_000 });
    expect(buildOwedChart("chart what I owe ana", ROWS, debts, TODAY)).toMatchObject({ title: "What you owe Ana by day, July 2026 to today", total: 25_000 });
    expect(buildOwedChart("show ben", ROWS, debts, TODAY)).toMatchObject({ title: "Owed on Ben by day, July 2026 to today", total: 40_000 });
  });

  it("is told apart where a line is picked", () => {
    expect([OWES, OWED, BEN].map((d) => lineLabel(d, [OWES, OWED, BEN]))).toEqual(["Ana (owes you)", "Ana (you owe)", "Ben"]);
    const again = line({ id: "a3", name: "Ana", kind: "receivable", openedDate: "2026-08-01" });
    expect([OWES, again].map((d) => lineLabel(d, [OWES, again]))).toEqual(["Ana (owes you, since January 1, 2026)", "Ana (owes you, since August 1, 2026)"]);
  });
});
