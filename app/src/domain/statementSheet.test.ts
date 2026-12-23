import { describe, expect, it } from "vitest";

import type { Debt } from "./debt";
import { buildSheet, periodLabel, sheetMode } from "./statementSheet";
import type { ReferenceLists, Transaction } from "./types";

let n = 0;
const row = (over: Partial<Transaction> & Pick<Transaction, "date" | "type" | "amount">): Transaction => {
  n += 1;
  const fee = over.fee ?? 0;
  return {
    id: `t${n}`,
    recordNumber: n,
    fromWallet: "",
    toWallet: "",
    category: over.type === "Revenue" ? "Revenue" : over.type === "Spending" ? "Spending" : "",
    item: "",
    description: "",
    fee,
    total: over.amount + fee,
    notes: "",
    status: "",
    ...over,
  };
};

const reference: ReferenceLists = {
  wallets: ["Cash", "Gcash", "Maya"],
  savings: ["Savings"],
  bills: [],
  subscriptions: [],
  revenueCategories: [],
  spendingTypes: [],
};

// A year that opens the way the owner's does: opening rows on 1 January,
// then spending, income, a withdrawal with a fee, and money sent out.
const opening = [
  row({ date: "2026-01-01", type: "Revenue", category: "Opening", toWallet: "Maya", amount: 245, description: "Transfer of balance 2025" }),
  row({ date: "2026-01-01", type: "Revenue", category: "Opening", toWallet: "Cash", amount: 45000, description: "Transfer of balance 2025" }),
];
const january = [
  row({ date: "2026-01-04", type: "Spending", fromWallet: "Cash", amount: 10000, description: "Lunch" }),
  row({ date: "2026-01-04", type: "Revenue", toWallet: "Gcash", amount: 500000, description: "Pay" }),
  row({ date: "2026-01-04", type: "Transfer", fromWallet: "Gcash", toWallet: "Cash", amount: 200000, fee: 1500, description: "Withdrawal" }),
  row({ date: "2026-01-05", type: "Transfer", fromWallet: "Cash", toWallet: "", amount: 50000, description: "Sent to a friend" }),
];
const march = [row({ date: "2026-03-02", type: "Spending", fromWallet: "Maya", amount: 245, description: "Load" })];
const ledger = [...opening, ...january, ...march];

describe("the account statement", () => {
  const sheet = buildSheet(ledger, { type: "account", year: 2026, fromMonth: 1, toMonth: 12 }, reference);

  it("brings the opening balance forward instead of listing it as money in", () => {
    expect(sheet.broughtForward).toBe(45245);
    expect(sheet.lines.some((l) => l.description.startsWith("Transfer of balance"))).toBe(false);
  });

  it("gives each row the balance the Excel printed beside it", () => {
    expect(sheet.lines.map((l) => l.balance)).toEqual([35245, 535245, 533745, 483745, 483500]);
  });

  it("counts only the fee on a move between two wallets, and all of it when the money left", () => {
    const withdrawal = sheet.lines.find((l) => l.description === "Withdrawal")!;
    expect(withdrawal).toMatchObject({ moneyIn: 0, moneyOut: 1500 });
    const sent = sheet.lines.find((l) => l.description === "Sent to a friend")!;
    expect(sent).toMatchObject({ moneyIn: 0, moneyOut: 50000 });
  });

  it("adds up: brought forward, plus in, less out, is the closing balance", () => {
    expect(sheet.broughtForward! + sheet.totalIn - sheet.totalOut).toBe(sheet.closing);
    expect(sheet.headings).toEqual({ moneyIn: "Money in", moneyOut: "Money out", balance: "Balance" });
  });

  it("starts a later period from everything before it", () => {
    const m = buildSheet(ledger, { type: "account", year: 2026, fromMonth: 3, toMonth: 3 }, reference);
    expect(m.broughtForward).toBe(483745);
    expect(m.lines).toHaveLength(1);
    expect(m.closing).toBe(483500);
    expect(m.period).toBe("March 2026");
  });

  it("folds a year-end handover into the balance brought forward, so imported years add nothing to it", () => {
    const handover = [
      row({ date: "2025-06-01", type: "Revenue", toWallet: "Cash", amount: 30000 }),
      row({ date: "2026-01-01", type: "Spending", category: "Opening", fromWallet: "Cash", amount: 30000, description: "Balance at the end of 2025" }),
    ];
    const s = buildSheet([...handover, ...ledger], { type: "account", year: 2026, fromMonth: 1, toMonth: 12 }, reference);
    expect(s.broughtForward).toBe(45245);
    expect(s.lines).toHaveLength(5);
  });
});

describe("one wallet", () => {
  it("lists only rows touching it, with its own balance", () => {
    const s = buildSheet(ledger, { type: "wallet", year: 2026, fromMonth: 1, toMonth: 12, wallet: "Cash" }, reference);
    expect(s.subject).toBe("Cash");
    expect(s.broughtForward).toBe(45000);
    expect(s.lines.map((l) => [l.description, l.moneyIn, l.moneyOut, l.balance])).toEqual([
      ["Lunch", 0, 10000, 35000],
      ["Withdrawal", 200000, 0, 235000],
      ["Sent to a friend", 0, 50000, 185000],
    ]);
  });
});

describe("the income and expense sheets use the one definition of each", () => {
  it("leaves opening balances off the revenue sheet", () => {
    const s = buildSheet(ledger, { type: "revenue", year: 2026, fromMonth: 1, toMonth: 12 }, reference);
    expect(s.lines.map((l) => l.moneyIn)).toEqual([500000]);
    expect(s.broughtForward).toBeNull();
  });

  it("puts a transfer fee, not the transfer, on the expense sheet, and leaves unclassified rows off", () => {
    const unsure = row({ date: "2026-01-06", type: "Spending", category: "", item: "Not classified", fromWallet: "Gcash", amount: 7000 });
    const s = buildSheet([...ledger, unsure], { type: "expense", year: 2026, fromMonth: 1, toMonth: 12 }, reference);
    expect(s.lines.map((l) => l.moneyOut)).toEqual([10000, 1500, 50000, 245]);
    expect(s.closing).toBe(61745);
  });

  it("lists bills and subscriptions on their own", () => {
    const bill = row({ date: "2026-02-01", type: "Spending", category: "Bills", fromWallet: "Maya", amount: 99900, description: "Internet" });
    const s = buildSheet([...ledger, bill], { type: "bills", year: 2026, fromMonth: 1, toMonth: 12 }, reference);
    expect(s.lines.map((l) => [l.kind, l.moneyOut])).toEqual([["Bill", 99900]]);
  });

  it("shows what each transfer moved and its fee, with money sent to someone else said apart", () => {
    const s = buildSheet(ledger, { type: "transfers", year: 2026, fromMonth: 1, toMonth: 12 }, reference);
    // The owner, 27 September 2026: money sent to a person was added to the fees as one "Cost".
    expect(s.lines.map((l) => [l.kind, l.moneyIn, l.moneyOut])).toEqual([
      ["Transfer", 200000, 1500],
      ["Money Send", 50000, 0],
    ]);
    expect(s.headings).toEqual({ moneyIn: "Moved", moneyOut: "Fees", balance: "Fees so far" });
    expect(s.totalOut).toBe(1500);
    expect(s.notes[0]).toBe("Money Send: ₱500.00 (1), spending in full, not only the fee.");
  });
});

describe("debt statements", () => {
  const card: Debt = {
    id: "card", name: "Maya Credit", kind: "payable", counterparty: "Maya", openedDate: "2026-01-01",
    wallet: "Maya", interestType: "none", interestRate: 0, form: "credit-line", notes: "", archived: false,
  };
  const loan: Debt = { ...card, id: "loan", name: "Bank loan", form: "term-loan" };
  const friend: Debt = { ...card, id: "friend", name: "Loan to a friend", kind: "receivable", form: "informal" };
  const debts = [card, loan, friend];
  const rows = [
    row({ date: "2025-12-01", type: "Debt", debtId: "card", debtEffect: "draw", toWallet: "Maya", amount: 100000 }),
    row({ date: "2026-02-01", type: "Debt", debtId: "card", debtEffect: "repay", fromWallet: "Maya", amount: 40000, description: "Paid the card" }),
    row({ date: "2026-02-01", type: "Debt", debtId: "card", debtEffect: "interest", fromWallet: "Maya", amount: 1879, description: "Interest" }),
    row({ date: "2026-03-01", type: "Debt", debtId: "loan", debtEffect: "draw", toWallet: "Cash", amount: 500000, description: "Loan released" }),
    row({ date: "2026-04-01", type: "Debt", debtId: "friend", debtEffect: "lend", fromWallet: "Cash", amount: 50000, description: "Lent" }),
  ];

  it("adds every loan and credit line together, from what was owed before the period", () => {
    const s = buildSheet(rows, { type: "borrowed", year: 2026, fromMonth: 1, toMonth: 12 }, reference, debts);
    expect(s.broughtForward).toBe(100000);
    expect(s.lines.map((l) => [l.description, l.moneyIn, l.moneyOut, l.balance])).toEqual([
      ["Maya Credit: Paid the card", 0, 40000, 60000],
      ["Maya Credit: Interest", 0, 1879, 60000],
      ["Bank loan: Loan released", 500000, 0, 560000],
    ]);
    expect(s.notes[0]).toContain("₱18.79");
  });

  it("keeps credit lines apart from loans", () => {
    const s = buildSheet(rows, { type: "credit", year: 2026, fromMonth: 1, toMonth: 12 }, reference, debts);
    expect(s.lines.every((l) => l.description.startsWith("Maya Credit"))).toBe(true);
    expect(s.closing).toBe(60000);
  });

  it("says what is owed to you on a statement of money lent", () => {
    const s = buildSheet(rows, { type: "lent", year: 2026, fromMonth: 1, toMonth: 12 }, reference, debts);
    expect(s.headings).toEqual({ moneyIn: "Lent", moneyOut: "Collected", balance: "Owed to you" });
    expect(s.closing).toBe(50000);
  });

  it("follows one debt by name", () => {
    const s = buildSheet(rows, { type: "debt", year: 2026, fromMonth: 1, toMonth: 12, debtId: "card" }, reference, debts);
    expect(s.subject).toBe("Maya Credit");
    expect(s.lines).toHaveLength(2);
    expect(s.lines[0]!.description).toBe("Paid the card");
  });
});

describe("the period", () => {
  it("names one month or a span", () => {
    expect(periodLabel(2026, 1, 9)).toBe("January to September 2026");
    expect(periodLabel(2026, 9, 9)).toBe("September 2026");
    expect(periodLabel(2026, 9, 1)).toBe("January to September 2026");
  });

  it("names a span across years, either way round", () => {
    expect(periodLabel(2024, 6, 5, 2026)).toBe("June 2024 to May 2026");
    expect(periodLabel(2026, 5, 6, 2024)).toBe("June 2024 to May 2026");
    expect(periodLabel(2025, 1, 12, 2026)).toBe("January 2025 to December 2026");
  });
});

describe("a statement across a New Year", () => {
  // December in the old records, then the handover and the new year's opening on 1 January.
  const rows = [
    row({ date: "2025-11-10", type: "Revenue", toWallet: "Cash", amount: 50000, description: "November pay" }),
    row({ date: "2025-12-05", type: "Spending", fromWallet: "Cash", amount: 10000, description: "December lunch" }),
    row({ date: "2026-01-01", type: "Spending", category: "Opening", fromWallet: "Cash", amount: 40000, description: "Balance at the end of 2025" }),
    row({ date: "2026-01-01", type: "Revenue", category: "Opening", toWallet: "Cash", amount: 45000, description: "Transfer of balance 2025" }),
    row({ date: "2026-01-04", type: "Spending", fromWallet: "Cash", amount: 5000, description: "January load" }),
  ];
  const s = buildSheet(rows, { type: "account", year: 2025, fromMonth: 12, toMonth: 1, toYear: 2026 }, reference);

  it("starts from everything before its first month", () => {
    expect(s.period).toBe("December 2025 to January 2026");
    expect(s.from).toBe("2025-12-01");
    expect(s.to).toBe("2026-01-31");
    expect(s.broughtForward).toBe(50000);
  });

  it("keeps December's balances, and shows the New Year's opening rows on their day", () => {
    expect(s.lines.map((l) => [l.date, l.kind, l.balance])).toEqual([
      ["2025-12-05", "Spending", 40000],
      ["2026-01-01", "Opening balance", 0],
      ["2026-01-01", "Opening balance", 45000],
      ["2026-01-04", "Spending", 40000],
    ]);
    expect(s.closing).toBe(40000);
  });
});

describe("every row named for what it is", () => {
  // The owner, 27 September 2026: "it say barrowed to my on behalf like thats wrong ... use proper naming like transaction fee, credit etc.. revenue".
  const credit: Debt = {
    id: "credit", name: "Pay Later", kind: "payable", counterparty: "Lender", counterpartyType: "institution", openedDate: "2026-01-01",
    wallet: "Maya", interestType: "none", interestRate: 0, form: "credit-line", notes: "", archived: false,
  };
  const held: Debt = { ...credit, id: "held", name: "Aunt's money", form: "pass-through", counterparty: "Aunt", counterpartyType: "person" };
  const advanced: Debt = { ...held, id: "advanced", name: "Father", kind: "receivable" };
  const debts = [credit, held, advanced];
  const rows = [
    row({ date: "2026-09-01", type: "Revenue", toWallet: "Gcash", amount: 1500000, description: "Allowance" }),
    row({ date: "2026-09-02", type: "Transfer", fromWallet: "Gcash", toWallet: "Maya", amount: 500000, fee: 1000, description: "To Maya" }),
    row({ date: "2026-09-03", type: "Transfer", fromWallet: "Cash", toWallet: "", amount: 100000, description: "To a classmate" }),
    row({ date: "2026-09-18", type: "Debt", debtId: "credit", debtEffect: "draw", toWallet: "Maya", amount: 200000, description: "Borrowed" }),
    row({ date: "2026-09-18", type: "Debt", debtId: "credit", debtEffect: "charge", amount: 15103, description: "Fees" }),
    row({ date: "2026-09-27", type: "Debt", debtId: "credit", debtEffect: "repay", fromWallet: "Maya", amount: 215103 }),
    row({ date: "2026-09-27", type: "Debt", debtId: "held", debtEffect: "draw", toWallet: "Gcash", amount: 2500000, description: "Kept for a relative" }),
    row({ date: "2026-09-27", type: "Debt", debtId: "held", debtEffect: "repay", fromWallet: "Gcash", amount: 2500000, description: "Passed on" }),
    row({ date: "2026-09-27", type: "Debt", debtId: "advanced", debtEffect: "lend", fromWallet: "Maya", amount: 59800, description: "His phone plan" }),
    row({ date: "2026-09-27", type: "Debt", debtId: "advanced", debtEffect: "collect", toWallet: "Cash", amount: 9400 }),
    row({ date: "2026-09-27", type: "Revenue", fromWallet: "Maya", amount: 76, description: "Cash back" }),
  ];
  const s = buildSheet(rows, { type: "account", year: 2026, fromMonth: 9, toMonth: 9 }, reference, debts);
  const byText = (text: string) => s.lines.find((l) => l.description.startsWith(text));

  it("says money held or paid for someone is on their behalf, never borrowing or lending", () => {
    expect(byText("Kept for a relative")?.kind).toBe("Received for them (on behalf)");
    expect(byText("Passed on")?.kind).toBe("Given to them (on behalf)");
    expect(byText("His phone plan")?.kind).toBe("Paid for them (on behalf)");
    // No description: named after who it is for, not after the movement.
    expect(byText("Father")?.kind).toBe("Paid you back (on behalf)");
  });

  it("calls a credit line's movements credit, and says its fees moved no money", () => {
    expect(byText("Borrowed")?.kind).toBe("Credit drawn");
    expect(byText("Fees")?.kind).toBe("Credit fees added");
    expect(byText("Fees")?.description).toBe("Fees (₱151.03 added to what you owe)");
    expect(byText("Pay Later")?.kind).toBe("Credit payment");
  });

  it("names a line saved before debts had a form as the credit line it is", () => {
    const { form: _f, counterpartyType: _c, ...older } = credit;
    const sheet = buildSheet(rows, { type: "account", year: 2026, fromMonth: 9, toMonth: 9 }, reference, [older as Debt, held, advanced]);
    expect(sheet.lines.find((l) => l.description === "Borrowed")?.kind).toBe("Credit drawn");
  });

  it("calls a fee between your own accounts a Transaction Fee, and money that left a Money Send", () => {
    expect(byText("To Maya")).toMatchObject({ kind: "Transaction Fee", moneyOut: 1000 });
    expect(byText("To a classmate")).toMatchObject({ kind: "Money Send", moneyOut: 100000 });
    // On the wallet it left, the same transfer is a transfer.
    const gcash = buildSheet(rows, { type: "wallet", wallet: "Gcash", year: 2026, fromMonth: 9, toMonth: 9 }, reference, debts);
    expect(gcash.lines.find((l) => l.description === "To Maya")).toMatchObject({ kind: "Transfer", moneyOut: 501000 });
  });

  it("shows income arriving in its wallet, however the wallet was saved", () => {
    expect(byText("Cash back")).toMatchObject({ kind: "Revenue", fromWallet: "", toWallet: "Maya", moneyIn: 76 });
  });

  it("keeps the figures: the names changed, not the money", () => {
    expect(s.closing).toBe(1500000 - 1000 - 100000 + 200000 - 215103 - 59800 + 9400 + 76);
  });
});

/*
 * The owner, 4 October 2026, under an account statement whose withdrawals
 * showed blank columns: "in withdrawal add how muc i spent like
 * transactions fee, how much i withdraw. Be careful like you know how the
 * logic of transferring is."
 */
describe("a withdrawal says what was taken out and its fee", () => {
  const withdrawals = [
    row({ date: "2026-09-02", type: "Transfer", fromWallet: "Maya", toWallet: "Cash", amount: 200000, fee: 1500, status: "Withdrawn", description: "withdraw 2000" }),
    // Saved whole, the way a history list shows it: the machine's fee is inside the figure.
    row({ date: "2026-09-18", type: "Transfer", fromWallet: "Maya", toWallet: "Cash", amount: 101800, status: "Withdrawn", description: "Withdrawal from an ATM" }),
    // Cash between two pockets is no withdrawal.
    row({ date: "2026-09-20", type: "Transfer", fromWallet: "Cash", toWallet: "Gcash", amount: 50000, description: "Moved" }),
    row({ date: "2026-09-21", type: "Transfer", fromWallet: "Maya", toWallet: "", amount: 500000, fee: 1000, description: "To a friend" }),
  ];
  const ledger2 = [row({ date: "2026-09-01", type: "Revenue", toWallet: "Maya", amount: 1000000, description: "Pay" }), ...withdrawals];
  const sheet = buildSheet(ledger2, { type: "account", year: 2026, fromMonth: 9, toMonth: 9 }, reference);
  const line = (d: string) => sheet.lines.find((l) => l.date === d)!;

  it("counts only the fee as money out on the account statement, and says the rest in words", () => {
    expect(line("2026-09-02")).toMatchObject({ moneyIn: 0, moneyOut: 1500, detail: "Withdrew ₱2,000.00, fee ₱15.00" });
    expect(line("2026-09-20").detail).toBe("Moved ₱500.00, no fee");
    // Money sent away is money out in full.
    expect(line("2026-09-21")).toMatchObject({ moneyOut: 501000, detail: "Sent ₱5,000.00, fee ₱10.00" });
  });

  it("says when a fee looks folded into the figure, and changes nothing", () => {
    expect(line("2026-09-18")).toMatchObject({ moneyIn: 0, moneyOut: 0 });
    expect(line("2026-09-18").detail).toBe("Withdrew ₱1,018.00, fee not saved");
    expect(sheet.notes).toContain("No fee saved on 1 withdrawal (Sep 18). Edit it: cash in Amount, the rest in Fee.");
  });

  it("adds up what was withdrawn", () => {
    expect(sheet.notes).toContain("Cash withdrawn: ₱3,000.00 (2), fees ₱15.00. A transfer counts only its fee.");
  });

  it("puts the whole figure out of the wallet it left, and the fee on the expense sheet", () => {
    const maya = buildSheet(ledger2, { type: "wallet", wallet: "Maya", year: 2026, fromMonth: 9, toMonth: 9 }, reference);
    expect(maya.lines.find((l) => l.date === "2026-09-02")).toMatchObject({ moneyOut: 201500 });
    const expense = buildSheet(ledger2, { type: "expense", year: 2026, fromMonth: 9, toMonth: 9 }, reference);
    expect(expense.lines.find((l) => l.date === "2026-09-02")).toMatchObject({ moneyOut: 1500, kind: "Transaction Fee", detail: "Fee on ₱2,000.00 withdrawn" });
  });
});

describe("a date range on the statement", () => {
  it("keeps its last day and says the days it covers, the money on the day it left", () => {
    const rows = [
      row({ date: "2026-10-01", type: "Revenue", toWallet: "Cash", amount: 1000000 }),
      row({ date: "2026-10-09", type: "Spending", fromWallet: "Cash", amount: 933700, coversTo: "2026-10-11", description: "Trip" }),
      row({ date: "2026-10-09", type: "Spending", fromWallet: "Cash", amount: 10000, description: "Food" }),
    ];
    const sheet = buildSheet(rows, { type: "account", year: 2026, fromMonth: 10, toMonth: 10 }, reference);
    const trip = sheet.lines.find((l) => l.description === "Trip");
    expect(trip?.coversTo).toBe("2026-10-11");
    expect(trip?.detail).toContain("Covers October 9, 2026 to October 11, 2026, 3 days");
    expect(trip?.moneyOut).toBe(933700);
    expect(trip?.balance).toBe(1000000 - 933700);
    expect(sheet.lines.find((l) => l.description === "Food")?.coversTo).toBeUndefined();
  });
});

describe("a range across months on a spending sheet (13 October 2026)", () => {
  it("counts the days inside the period, and keeps it whole on the account sheet", () => {
    const rows = [
      row({ date: "2026-09-01", type: "Revenue", toWallet: "Cash", amount: 1000000 }),
      row({ date: "2026-09-29", type: "Spending", fromWallet: "Cash", amount: 400000, coversTo: "2026-10-02", description: "Trip" }),
    ];
    const october = buildSheet(rows, { type: "expense", year: 2026, fromMonth: 10, toMonth: 10 }, reference);
    const trip = october.lines.find((l) => l.description === "Trip");
    expect(trip?.moneyOut).toBe(200000);
    expect(trip?.detail).toContain("₱2,000.00 of ₱4,000.00");
    const september = buildSheet(rows, { type: "expense", year: 2026, fromMonth: 9, toMonth: 9 }, reference);
    expect(september.lines.find((l) => l.description === "Trip")?.moneyOut).toBe(200000);
    const account = buildSheet(rows, { type: "account", year: 2026, fromMonth: 9, toMonth: 9 }, reference);
    expect(account.lines.find((l) => l.description === "Trip")?.moneyOut).toBe(400000);
  });
});

describe("which way the money on a statement goes, for its colours", () => {
  it("money moved between your own accounts and money owed are never income or spending", () => {
    expect(sheetMode("transfers")).toBe("transfers");
    for (const type of ["debt", "borrowed", "credit", "lent", "onbehalf"] as const) expect(sheetMode(type), type).toBe("owed");
    for (const type of ["account", "wallet", "savings"] as const) expect(sheetMode(type), type).toBe("held");
    expect([sheetMode("revenue"), sheetMode("expense"), sheetMode("bills")]).toEqual(["income", "cost", "bills"]);
    // A plan is money that has not moved.
    expect(sheetMode("plans")).toBe("plans");
    // A custom one by what was chosen: only moves between accounts are grey, only debts amber.
    const chosen = (...what: string[]) => sheetMode("custom", { what, accounts: [], debts: [] });
    expect([chosen(), chosen("kind:Food"), chosen("in:Salary", "spending"), chosen("sent")]).toEqual(["held", "held", "held", "held"]);
    expect([chosen("between"), chosen("withdrawals"), chosen("between", "withdrawals")]).toEqual(["transfers", "transfers", "transfers"]);
    expect([chosen("draw", "repay"), chosen("lend"), sheetMode("custom", { what: [], accounts: [], debts: ["card"] })]).toEqual(["owed", "owed", "owed"]);
  });
});
