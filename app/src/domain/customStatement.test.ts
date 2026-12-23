import { describe, expect, it } from "vitest";

import { DEBTS, LISTS, ROWS } from "./customLedger.testkit";
import {
  accountCounts,
  asksAccount,
  asksDebt,
  customContext,
  customHeadings,
  customName,
  debtChoices,
  EVERYTHING,
  lensOf,
  listed,
  readPick,
  stillThere,
  tickOf,
  togglePick,
  whatChoices,
  whatWords,
  type CustomPick,
} from "./customStatement";
import { buildStatementBetween, statementFilename, statementToCsv } from "./statements";
import { buildSheet, type StatementSheet } from "./statementSheet";
import { costOf, incomeOf } from "./totals";
import type { Transaction } from "./types";

const CTX = customContext(LISTS, DEBTS);
const pick = (what: readonly string[], over: Partial<CustomPick> = {}): CustomPick => ({ what, accounts: [], debts: [], ...over });
const may = (custom: CustomPick): StatementSheet => buildSheet(ROWS, { type: "custom", year: 2026, fromMonth: 5, toMonth: 5, custom }, LISTS, DEBTS);
const other = (type: "account" | "wallet" | "revenue" | "expense" | "bills" | "debt", over: { only?: string; wallet?: string; debtId?: string } = {}): StatementSheet =>
  buildSheet(ROWS, { type, year: 2026, fromMonth: 5, toMonth: 5, ...over }, LISTS, DEBTS);
const dates = (s: StatementSheet): string[] => s.lines.map((l) => l.date.slice(5));

describe("what the owner asked for, 23 December 2026", () => {
  it("Food in cash only, in May", () => {
    const s = may(pick(["kind:Food"], { accounts: ["Cash"] }));
    expect(s.title).toBe("Custom statement");
    expect(s.subject).toBe("Food from Cash");
    expect(dates(s)).toEqual(["05-02", "05-29"]);
    expect(s.totalOut).toBe(42_000);
    expect(s.headings).toEqual({ moneyIn: "", moneyOut: "Expense", balance: "Total so far" });
    expect(s.lines.at(-1)?.balance).toBe(42_000);
    // The expense sheet cut to Food has the same rows, and the ones from elsewhere.
    expect(other("expense", { only: "kind:Food" }).totalOut).toBe(78_500);
    expect(may(pick(["kind:Food"])).totalOut).toBe(78_500);
  });

  it("interest in one account only", () => {
    const s = may(pick(["interest-in"], { accounts: ["Wallet A"] }));
    expect(s.subject).toBe("Interest earned in Wallet A");
    expect(s.totalIn).toBe(350);
    expect(s.headings).toEqual({ moneyIn: "Interest", moneyOut: "", balance: "Total so far" });
  });

  it("interest in savings", () => {
    const s = may(pick(["interest-in"], { accounts: ["Savings Bank", "Goal Jar"] }));
    expect(s.subject).toBe("Interest earned in savings");
    expect(s.totalIn).toBe(1_225);
    expect(may(pick(["interest-in"])).totalIn).toBe(1_575);
  });

  it("transaction fees only: the fee on every row that has one, never what moved", () => {
    const s = may(pick(["fees"]));
    expect(s.totalOut).toBe(6_100);
    expect(s.totalIn).toBe(0);
    expect(s.lines.map((l) => [l.date.slice(5), l.moneyOut, l.detail])).toEqual([
      ["05-03", 500, "Fee on ₱300.00 spent"],
      ["05-08", 1_800, "Fee on ₱1,000.00 withdrawn"],
      ["05-09", 1_500, "Fee on ₱2,000.00 moved"],
      ["05-10", 1_000, "Fee on ₱500.00 sent"],
      ["05-13", 700, ""],
      ["05-16", 600, "Fee on ₱1,000.00 paid"],
    ]);
    expect(s.lines.every((l) => l.kind === "Transaction Fee" || l.date.endsWith("05-10") || l.date.endsWith("05-13") || l.date.endsWith("05-16"))).toBe(true);
    // Every fee saved in the month, counted by hand from the rows.
    expect(ROWS.filter((t) => t.date.startsWith("2026-05")).reduce((a, t) => a + t.fee, 0)).toBe(6_100);
  });

  it("charges in debt", () => {
    const s = may(pick(["charges"]));
    expect(s.subject).toBe("Charges added to debt");
    expect(s.totalOut).toBe(13_500);
    expect(s.headings.moneyOut).toBe("Charges");
    expect(s.lines.map((l) => l.description)).toEqual(["Bank Loan: processing", "Card: annual"]);
    const one = may(pick(["charges"], { debts: ["card"] }));
    expect(one.subject).toBe("Charges added to debt, Card");
    expect(one.totalOut).toBe(4_500);
    expect(one.lines.map((l) => l.description)).toEqual(["annual"]);
  });
});

describe("the same figure as everywhere else", () => {
  it("All spending is the expense sheet, All income the revenue sheet", () => {
    expect(other("expense").totalOut).toBe(286_400);
    const s = may(pick(["spending"]));
    expect(s.totalOut).toBe(286_400);
    expect(dates(s)).toEqual(dates(other("expense")));
    expect(may(pick(["income"])).totalIn).toBe(1_001_575);
    expect(other("revenue").totalIn).toBe(1_001_575);
    expect(may(pick(["bills", "subscriptions"])).totalOut).toBe(other("bills").totalOut);
  });

  it("nothing chosen is the account statement, to the balance on every row", () => {
    const mine = may(EVERYTHING);
    const account = other("account");
    expect(mine.subject).toBe("");
    expect(mine.broughtForward).toBe(account.broughtForward);
    expect(mine.lines.map((l) => l.balance)).toEqual(account.lines.map((l) => l.balance));
    expect(mine.lines.map((l) => l.kind)).toEqual(account.lines.map((l) => l.kind));
  });

  it("only an account chosen is that account's statement, and two of them are both together", () => {
    const cash = other("wallet", { wallet: "Cash" });
    const mine = may(pick([], { accounts: ["Cash"] }));
    expect(mine.subject).toBe("Cash");
    expect(mine.broughtForward).toBe(cash.broughtForward);
    expect(mine.closing).toBe(cash.closing);
    expect(mine.lines.map((l) => [l.moneyIn, l.moneyOut])).toEqual(cash.lines.map((l) => [l.moneyIn, l.moneyOut]));
    const both = may(pick([], { accounts: ["Cash", "Wallet A"] }));
    expect(both.closing).toBe(cash.closing + other("wallet", { wallet: "Wallet A" }).closing);
    // Between the two of them only the fee left.
    expect(both.lines.find((l) => l.date === "2026-05-08")).toMatchObject({ moneyIn: 0, moneyOut: 1_800, kind: "Transaction Fee" });
  });

  it("only a debt chosen is that debt's statement", () => {
    const loan = other("debt", { debtId: "loan" });
    const mine = may(pick([], { debts: ["loan"] }));
    expect(mine.subject).toBe("Bank Loan");
    expect(mine.headings).toEqual(loan.headings);
    expect(mine.lines.map((l) => [l.date, l.moneyIn, l.moneyOut, l.balance])).toEqual(loan.lines.map((l) => [l.date, l.moneyIn, l.moneyOut, l.balance]));
    expect(mine.closing).toBe(209_000);
  });

  it("every part of spending chosen one by one adds up to all of it, no fee twice", () => {
    const s = may(pick(["kind:Food", "kind:Transport", "bills", "subscriptions", "sent", "fees", "interest-out", "charges"]));
    expect(s.totalOut).toBe(286_400);
    expect(dates(s)).toEqual(dates(other("expense")));
  });

  it("income beside spending ends on what was left of it", () => {
    const s = may(pick(["income", "spending"]));
    expect(s.net).toBe(true);
    expect(s.headings).toEqual({ moneyIn: "Income", moneyOut: "Expense", balance: "Net so far" });
    expect(s.closing).toBe(1_001_575 - 286_400);
    const all = ROWS.filter((t) => t.date.startsWith("2026-05") && !t.coversTo);
    expect(s.closing).toBe(all.reduce((a, t) => a + incomeOf(t) - costOf(t), 0) - 30_000);
  });
});

describe("everyday spending", () => {
  it("is what the expense sheet calls Spending only: no bill, no fee of a move, nothing a lender added", () => {
    const s = may(pick(["everyday"]));
    expect(s.subject).toBe("Everyday spending");
    // 785.00 of food, 50.00 of transport, and a fee typed by hand as a kind of spending.
    expect(s.totalOut).toBe(84_200);
    expect(s.totalOut).toBe(other("expense", { only: "cat:Spending" }).totalOut);
    expect(may(pick(["everyday"], { except: ["kind:Food"] })).totalOut).toBe(5_700);
    expect(whatWords(pick(["everyday"], { except: ["kind:Food"] }))).toBe("Everyday spending except Food");
  });

  it("shows what is in it as ticked, and is itself ticked by All spending", () => {
    expect([tickOf(pick(["everyday"]), "kind:Food"), tickOf(pick(["everyday"]), "bill:Water"), tickOf(pick(["spending"]), "everyday")]).toEqual(["within", "off", "within"]);
    const without = togglePick(pick(["spending"]), "everyday");
    expect(without).toEqual(pick(["spending"], { except: ["everyday"] }));
    expect(may(without).totalOut).toBe(286_400 - 84_200);
    // One kind of it can still be asked for beside the rest.
    expect(may(togglePick(without, "kind:Transport")).totalOut).toBe(286_400 - 84_200 + 5_000);
  });
});

describe("one person on both sides", () => {
  const both = [...DEBTS, { ...DEBTS.find((d) => d.id === "dan")!, id: "dan2", kind: "payable" as const }];
  const ctx = customContext(LISTS, both);

  it("is two debts, each offered and named as itself", () => {
    const rows = ROWS.map((t) => (t.debtId === "held" ? { ...t, debtId: "dan2" } : t));
    const offered = debtChoices(rows, pick(["behalf"]), ctx).map((o) => o.label);
    expect(offered).toEqual(["Dan (owed to you)", "Dan (you owe)"]);
    expect(customName(pick([], { debts: ["dan2"] }), ctx)).toBe("Dan (you owe)");
    // The same on that debt's own statement, on screen and in its file.
    const sheet = buildSheet(rows, { type: "debt", year: 2026, fromMonth: 5, toMonth: 5, debtId: "dan2" }, LISTS, both);
    expect(sheet.subject).toBe("Dan (you owe)");
  });

  it("money held for someone that they let you keep is income by its kind", () => {
    const kept: Transaction = { ...ROWS.find((t) => t.debtEffect === "writeoff")!, id: "kept", debtId: "held", category: "Revenue", item: "Salary", amount: 9_000, total: 9_000, toWallet: "" };
    const s = buildSheet([...ROWS, kept], { type: "custom", year: 2026, fromMonth: 5, toMonth: 5, custom: pick(["in:Salary"]) }, LISTS, DEBTS);
    expect(s.totalIn).toBe(1_009_000);
    expect(s.lines.at(-1)?.moneyIn).toBe(9_000);
  });
});

describe("leaving something out", () => {
  it("All spending except Food", () => {
    const p = togglePick(pick(["spending"]), "kind:Food");
    expect(p).toEqual(pick(["spending"], { except: ["kind:Food"] }));
    const s = may(p);
    expect(s.subject).toBe("All spending except Food");
    // The fee on the delivery goes with it: 785.00 of Food in all.
    expect(s.totalOut).toBe(286_400 - 78_500);
  });

  it("All spending except fees keeps what was bought and leaves the fee off", () => {
    const s = may(pick(["spending"], { except: ["fees"] }));
    expect(s.totalOut).toBe(286_400 - 6_100);
    expect(s.lines.find((l) => l.date === "2026-05-03")).toMatchObject({ moneyOut: 30_000, detail: "Fee of ₱5.00 not counted" });
    // A withdrawal costs only its fee, so without fees it is not there at all.
    expect(dates(s)).not.toContain("05-08");
    expect(s.subject).toBe("All spending except transaction fees");
  });

  it("a charge or an interest left out is not listed with nothing beside it", () => {
    // "Everything except charges" kept 18 rows where 8 were asked for, the charges among them with no figure (23 December 2026).
    const none = may(pick(["spending"], { except: ["charges"] }));
    expect(none.totalOut).toBe(286_400 - 13_500);
    expect(none.lines.every((l) => l.moneyOut > 0)).toBe(true);
    const interest = may(pick(["spending"], { except: ["interest-out"] }));
    expect(interest.totalOut).toBe(286_400 - 4_000);
    expect(interest.lines.every((l) => l.moneyOut > 0)).toBe(true);
    // Of everything, a charge leaves no account and is said in words, unless it is the one left out.
    const words = (except: readonly string[]): number => may(pick([], { except })).lines.filter((l) => l.description.includes("added to what you owe")).length;
    expect([words(["kind:Food"]), words(["charges"])]).toEqual([2, 0]);
  });

  it("without bills, but with one of them ticked again", () => {
    const p = togglePick(togglePick(pick(["spending"]), "bills"), "bill:Water");
    expect(tickOf(p, "bills")).toBe("off");
    expect(tickOf(p, "bill:Water")).toBe("on");
    expect(tickOf(p, "bill:Home Internet")).toBe("off");
    expect(may(p).totalOut).toBe(286_400 - 99_900);
  });

  it("everything but Food is money in and out without it", () => {
    const s = may(pick([], { except: ["kind:Food"] }));
    expect(s.subject).toBe("Everything except Food");
    expect(dates(s)).not.toContain("05-02");
    expect(s.net).toBe(true);
  });
});

describe("debt, borrowed and lent", () => {
  it("borrowed and paid are held against each other, interest said and not taken off", () => {
    const s = may(pick(["draw", "repay", "charges", "interest-out"], { debts: ["loan"] }));
    expect(s.headings).toEqual({ moneyIn: "Added", moneyOut: "Paid", balance: "Net so far" });
    expect(s.totalIn).toBe(309_000);
    expect(s.totalOut).toBe(104_000);
    expect(s.closing).toBe(209_000);
    expect(s.notes).toContain("Interest and fees paid: ₱40.00, not part of what is owed.");
  });

  it("payments alone are what was paid, the fee to send one left to the fees", () => {
    const s = may(pick(["repay"]));
    expect(s.headings).toEqual({ moneyIn: "", moneyOut: "Paid", balance: "Total so far" });
    expect(s.totalOut).toBe(100_000);
    expect(may(pick(["lend", "collect"])).closing).toBe(15_000);
  });

  it("a charge leaves no account, so a statement of money in and out says it instead", () => {
    const s = may(pick(["kind:Food", "charges", "between"]));
    expect(lensOf(pick(["kind:Food", "charges", "between"]))).toBe("flow");
    const charge = s.lines.find((l) => l.date === "2026-05-20");
    expect(charge).toMatchObject({ moneyIn: 0, moneyOut: 0 });
    expect(charge?.description).toBe("Card: annual (₱45.00 added to what you owe)");
  });

  it("money held for someone stays apart from what was borrowed", () => {
    expect(dates(may(pick(["draw"])))).toEqual(["05-14"]);
    expect(dates(may(pick(["behalf"])))).toEqual(["05-21", "05-22"]);
  });

  it("a debt chosen narrows what is of a debt and leaves the rest", () => {
    const s = may(pick(["kind:Transport", "charges"], { debts: ["card"] }));
    expect(dates(s)).toEqual(["05-04", "05-20"]);
    // With nothing of a debt chosen it narrows everything: the fee to send that loan's payment.
    expect(may(pick(["fees"], { debts: ["loan"] })).totalOut).toBe(600);
  });
});

describe("money moved between your own accounts", () => {
  it("says what moved and what it cost", () => {
    const s = may(pick(["between", "withdrawals"]));
    expect(s.headings).toEqual({ moneyIn: "Moved", moneyOut: "Fees", balance: "Moved so far" });
    expect([s.totalIn, s.totalOut]).toEqual([300_000, 3_300]);
    expect(s.net).toBe(false);
  });

  it("withdrawals keep the cash and the fee apart, whichever account is asked for", () => {
    const s = may(pick(["withdrawals"], { accounts: ["Wallet A"] }));
    expect(s.subject).toBe("Cash withdrawals from Wallet A");
    expect(s.headings).toEqual({ moneyIn: "Withdrawn", moneyOut: "Fees", balance: "Withdrawn so far" });
    expect([s.totalIn, s.totalOut]).toEqual([100_000, 1_800]);
    expect(may(pick(["withdrawals"], { accounts: ["Savings Bank"] })).lines).toEqual([]);
  });

  it("into one account and out of it are money in and out", () => {
    const s = may(pick(["between"], { accounts: ["Savings Bank"] }));
    expect([s.totalIn, s.totalOut, s.net]).toEqual([200_000, 0, true]);
    expect(may(pick(["between"], { accounts: ["Wallet A"] })).totalOut).toBe(201_500);
  });
});

describe("the columns stay put whatever the period holds", () => {
  it("are decided by the choice", () => {
    const h = (what: readonly string[], over: Partial<CustomPick> = {}): string => Object.values(customHeadings(pick(what, over), CTX)).filter(Boolean).join(" | ");
    expect(h(["in:Salary"])).toBe("Income | Total so far");
    expect(h(["kind:Food", "fees"])).toBe("Expense | Total so far");
    expect(h(["interest-in", "fees"])).toBe("Interest | Fees | Net so far");
    expect(h(["interest-in", "interest-out"])).toBe("Earned | Paid | Net so far");
    expect(h(["sent"])).toBe("Sent | Total so far");
    expect(h(["lend"])).toBe("Lent | Total so far");
    expect(h([], { debts: ["ana"] })).toBe("Lent | Collected | Owed to you");
  });

  it("an empty month keeps them and says nothing under them", () => {
    const s = buildSheet(ROWS, { type: "custom", year: 2026, fromMonth: 7, toMonth: 7, custom: pick(["kind:Food"]) }, LISTS, DEBTS);
    expect(s.lines).toEqual([]);
    expect(s.notes).toEqual([]);
    expect(s.headings.moneyOut).toBe("Expense");
  });
});

describe("the Type column and the line under the total", () => {
  it("names the kind where several can be on it, and what the row is where the description already does", () => {
    const s = may(pick(["kind:Food", "bills"]));
    expect(s.lines.map((l) => [l.description, l.kind])).toEqual([
      ["lunch", "Food"],
      ["delivery", "Food"],
      ["Home Internet", "Bill"],
      ["Water", "Bill"],
      ["Dan: snacks", "Let it go (on behalf)"],
      ["trip", "Food"],
    ]);
  });

  it("says what the total is made of, once", () => {
    expect(may(pick(["kind:Food", "kind:Transport"])).notes).toEqual(["Food ₱785.00 (4), Transport ₱50.00 (1)."]);
    expect(may(pick(["kind:Food"], { accounts: ["Cash"] })).notes).toEqual([]);
    expect(may(pick(["charges"])).notes).toEqual(["Bank Loan ₱90.00 (1), Card ₱45.00 (1)."]);
    expect(may(pick(["fees"])).notes).toEqual(["Withdrawals ₱18.00 (1), Transfers ₱15.00 (1), Spending ₱12.00 (2), Money sent ₱10.00 (1), Debt payments ₱6.00 (1)."]);
    expect(may(pick(["interest-in"])).notes).toEqual(["Savings Bank ₱12.25 (1), Wallet A ₱3.50 (1)."]);
    // A whole part by its kinds, the smallest together.
    expect(may(pick(["spending"])).notes[0]).toBe("Home Internet ₱999.00 (1), Food ₱785.00 (4), Money sent to others ₱510.00 (1), Water ₱150.00 (1), 5 more ₱420.00 (9).");
  });
});

describe("what the pickers offer", () => {
  const rows = ROWS.filter((t) => t.date.startsWith("2026-05"));
  const labels = (p: CustomPick): string[] => whatChoices(rows, p, CTX).map((o) => `${o.label} ${o.count}`);

  it("only what the period holds, by heading, each with its count", () => {
    expect(labels(EVERYTHING)).toEqual([
      "All spending 16",
      "All income 3",
      "Everyday spending 6",
      "All bills 2",
      "All subscriptions 1",
      "Transaction fees 6",
      "Interest earned 2",
      "Interest paid on debt 1",
      "Charges added to debt 2",
      "Food 4",
      "Transport 1",
      "Home Internet 1",
      "Water 1",
      "Disney 1",
      "Salary 1",
      "Between your accounts 1",
      "Cash withdrawals 1",
      "Money sent to others 1",
      "Borrowed 1",
      "Debt payments 1",
      "Lent 1",
      "Paid back to you 1",
      "On behalf of others 2",
    ]);
  });

  it("counts the chosen account only, and still offers what it has none of", () => {
    const there = labels(pick([], { accounts: ["Savings Bank"] }));
    expect(there).toHaveLength(labels(EVERYTHING).length);
    expect(there.filter((l) => !l.endsWith(" 0"))).toEqual(["All income 1", "Interest earned 1", "Between your accounts 1"]);
    expect(there).toContain("Food 0");
    // Ticked, it stays on the list in a month that has none of it.
    expect(whatChoices([], pick(["bill:Water"]), CTX).map((o) => `${o.label} ${o.count}`)).toEqual(["Water 0"]);
  });

  it("the accounts and the debts what is chosen is found in", () => {
    expect([...accountCounts(rows, pick(["kind:Food"]), CTX)]).toEqual([["Wallet A", 1], ["Cash", 2], ["Savings Bank", 0]]);
    expect([...accountCounts(rows, pick(["interest-in"]), CTX)]).toEqual([["Wallet A", 1], ["Cash", 0], ["Savings Bank", 1]]);
    // What a lender adds is in no account, so there is nothing to ask.
    expect([asksAccount(pick(["charges"])), asksAccount(pick(["charges", "fees"])), asksAccount(EVERYTHING)]).toEqual([false, true, true]);
    expect(debtChoices(rows, pick(["charges"]), CTX).map((o) => `${o.label} ${o.count}`)).toEqual(["Bank Loan 1", "Card 1"]);
    expect(debtChoices(rows, pick(["charges"], { debts: ["ana"] }), CTX).map((o) => o.label)).toEqual(["Bank Loan", "Card", "Ana"]);
  });

  it("every count is the rows the choice then holds", () => {
    for (const o of whatChoices(rows, EVERYTHING, CTX)) {
      const lines = may(pick([o.id])).lines.length;
      expect(`${o.label} ${lines}`).toBe(`${o.label} ${o.count}`);
    }
  });
});

describe("ticking", () => {
  it("under a whole part one press takes a thing out and the next puts it back", () => {
    const all = pick(["spending"]);
    expect(tickOf(all, "kind:Food")).toBe("within");
    const without = togglePick(all, "kind:Food");
    expect(tickOf(without, "spending")).toBe("part");
    expect(tickOf(without, "kind:Food")).toBe("off");
    expect(togglePick(without, "kind:Food")).toEqual(all);
  });

  it("ticking a whole part lets go of what it has in it, and unticking it leaves nothing behind", () => {
    const p = togglePick(pick(["kind:Food", "bill:Water", "in:Salary"]), "spending");
    expect(p.what).toEqual(["in:Salary", "spending"]);
    expect(togglePick(togglePick(p, "bills"), "spending")).toEqual(pick(["in:Salary"]));
    expect(togglePick(pick(["bill:Water"]), "bills").what).toEqual(["bills"]);
  });

  it("a debt chosen goes when nothing of a debt is left to narrow", () => {
    const p = pick(["charges"], { debts: ["card"] });
    expect(asksDebt(p)).toBe(true);
    const moved = togglePick(togglePick(p, "kind:Food"), "charges");
    expect(moved).toEqual(pick(["kind:Food"]));
    expect(asksDebt(moved)).toBe(false);
  });

  it("any run of presses leaves something the picker can show and the sheet can build", () => {
    const keys = ["spending", "income", "bills", "fees", "kind:Food", "bill:Water", "charges", "draw", "between", "interest-in", "withdrawals", "behalf"];
    let p: CustomPick = EVERYTHING;
    let seed = 7;
    for (let i = 0; i < 400; i += 1) {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      const key = keys[seed % keys.length]!;
      const was = tickOf(p, key);
      p = togglePick(p, key);
      expect(tickOf(p, key) === "off").toBe(was !== "off");
      const s = may(p);
      expect(s.totalIn).toBeGreaterThanOrEqual(0);
      expect(s.totalOut).toBeGreaterThanOrEqual(0);
      if (s.net) expect(s.closing).toBe(s.totalIn - s.totalOut + (s.notes.some((x) => x.startsWith("Interest and fees paid")) ? s.lines.filter((l) => l.kind === "Loan interest").reduce((a, l) => a + l.moneyOut, 0) : 0));
      expect(s.headings.moneyIn || s.headings.moneyOut).not.toBe("");
    }
  });
});

describe("what it is called", () => {
  it("in words a person would use", () => {
    const name = (what: readonly string[], over: Partial<CustomPick> = {}): string => customName(pick(what, over), CTX);
    expect(name(["in:Salary"], { accounts: ["Wallet A"] })).toBe("Salary into Wallet A");
    expect(name(["kind:Food", "kind:Transport"])).toBe("Food and Transport");
    expect(name(["kind:Food", "kind:Transport", "fees", "charges"])).toBe("Food, Transport and 2 more");
    expect(name(["kind:Food", "fees"], { accounts: ["Cash", "Wallet A"] })).toBe("Food and transaction fees from Cash and Wallet A");
    expect(name(["kind:Food", "in:Salary"], { accounts: ["Cash"] })).toBe("Food and Salary in Cash");
    expect(name(["repay"], { accounts: ["Wallet A"], debts: ["loan"] })).toBe("Debt payments from Wallet A, Bank Loan");
    expect(name([], { accounts: ["Savings Bank", "Goal Jar"] })).toBe("Savings");
    expect(whatWords(EVERYTHING)).toBe("Everything");
    expect(whatWords(pick(["kind:Food", "kind:Transport", "fees"]))).toBe("Food and 2 more");
    expect(listed(["A", "B", "C"])).toBe("A, B and C");
  });
});

describe("the spreadsheet", () => {
  it("has what each row counts beside the entry's own figures", () => {
    const p = pick(["fees"], { accounts: ["Wallet A"] });
    const st = buildStatementBetween(ROWS, "custom", "2026-05-01", "2026-05-31", LISTS, undefined, { debts: DEBTS, custom: p });
    const lines = statementToCsv(st).trim().split(/\r?\n/);
    expect(lines[0]).toMatch(/"?Fees"?,"?Total so far"?$/);
    expect(lines[1]).toMatch(/"?5\.00"?,"?5\.00"?$/);
    expect(lines).toHaveLength(7);
    expect(lines.at(-1)).toMatch(/"?6\.00"?,"?61\.00"?$/);
    expect(statementFilename(st, "csv", "Transaction fees from Wallet A")).toBe("custom-statement-transaction-fees-from-wallet-a-2026-05-to-2026-05.csv");
    const s = may(p);
    expect(st.totalOut).toBe(s.totalOut);
    expect(st.rows.length).toBe(s.lines.length);
  });
});

describe("a choice kept from another day", () => {
  it("reads back only names", () => {
    expect(readPick(JSON.parse(JSON.stringify(pick(["spending"], { except: ["kind:Food"], accounts: ["Cash"] }))))).toEqual(pick(["spending"], { except: ["kind:Food"], accounts: ["Cash"] }));
    expect(readPick({ what: ["fees", 3, "fees", ""], accounts: "Cash" })).toEqual(pick(["fees"]));
    expect(readPick("fees")).toBeNull();
    expect(readPick(null)).toBeNull();
  });

  it("drops a kind, an account or a debt that is gone", () => {
    const old = pick(["kind:Gone", "kind:Food", "fees"], { accounts: ["Cash", "Closed Bank"], debts: ["none", "card"], except: ["kind:Gone"] });
    expect(stillThere(old, ROWS, ["Cash", "Wallet A"], CTX)).toEqual(pick(["kind:Food", "fees"], { accounts: ["Cash"], debts: ["card"] }));
  });
});
