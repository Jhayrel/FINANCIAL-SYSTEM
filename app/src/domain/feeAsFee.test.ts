/**
 * The lender's interest and fees, typed as the fee for sending a payment.
 *
 * The owner, 2 December 2026: a credit line owed what was borrowed plus the
 * interest and fees the lender added, saved as charges. They paid the whole
 * of it and typed a round amount with the rest in Fee. Only the round amount
 * came off, the rest still looked owed, and the fee counted as spending a
 * second time: "look why theres owe but I allready paid etc fix this fix the
 * debt". The figures here are invented, in the same shape.
 */

import { describe, expect, it } from "vitest";

import { financeAlerts } from "./alerts";
import { debtDue, dueIsFeeAsFee, feeFixesFor, feeFixWords, feeReadTwice, feeWasOwed, feesLeftOwed, lenderFeeAsFee, outstandingOf, positionOf, withFeeCounted, withFeesPaid, type Debt } from "./debt";
import { checkDraft, draftToTransactions, emptyDraft, type Draft } from "./entry";
import { REFERENCE } from "./eval/corpus";
import { totalsFor } from "./totals";
import type { Transaction } from "./types";

const line: Debt = {
  id: "line",
  name: "Pay Later",
  kind: "payable",
  form: "credit-line",
  counterparty: "Lender",
  counterpartyType: "institution",
  openedDate: "2026-01-01",
  wallet: "Maya",
  interestType: "none",
  interestRate: 0,
  notes: "",
  archived: false,
};

let n = 0;
const row = (over: Partial<Transaction>): Transaction => {
  n += 1;
  return {
    id: `r${n}`,
    recordNumber: n,
    date: "2026-11-18",
    type: "Debt",
    fromWallet: "",
    toWallet: "",
    category: "",
    item: "Pay Later",
    description: "",
    amount: 0,
    fee: 0,
    total: 0,
    notes: "",
    status: "",
    debtId: "line",
    ...over,
  };
};

// ₱3,000.00 borrowed in two goes, ₱180.40 and ₱95.60 of fees added: ₱3,276.00 owed, ₱276.00 of it fees.
const owed: Transaction[] = [
  row({ date: "2026-11-18", toWallet: "Maya", amount: 200000, total: 200000, debtEffect: "draw" }),
  row({ date: "2026-11-18", amount: 18040, total: 18040, debtEffect: "charge" }),
  row({ date: "2026-11-25", toWallet: "Maya", amount: 100000, total: 100000, debtEffect: "draw" }),
  row({ date: "2026-11-25", amount: 9560, total: 9560, debtEffect: "charge" }),
];

const payment = (over: Partial<Draft>): Draft => ({
  ...emptyDraft("2026-12-01"),
  flow: "Debt",
  debtId: "line",
  debtEffect: "repay",
  fromWallet: "Maya",
  item: "Pay Later",
  ...over,
});

describe("a fee that is the lender's fees", () => {
  // The owner's way: a round ₱3,100.00, and the other ₱176.00 in Fee.
  const typed = payment({ amount: 310000, fee: 17600 });

  it("is found when the amount and the fee make up exactly what was owed", () => {
    expect(outstandingOf(owed, "line")).toBe(327600);
    expect(feeWasOwed(typed, owed)).toEqual({ total: 327600, fee: 17600, borrowed: 300000, fees: 27600 });
  });

  it("put right, is one payment of the whole, and the line is cleared", () => {
    const found = feeWasOwed(typed, owed);
    expect(found).not.toBeNull();
    const fixed = withFeeCounted(typed, found!);
    expect(fixed).toMatchObject({ amount: 300000, interest: 27600, fee: 0 });
    const saved = withFeesPaid(fixed, owed);
    expect(saved).toMatchObject({ amount: 327600, interest: null, fee: 0 });
    const check = checkDraft(saved, owed, REFERENCE, [line], "2026-12-01");
    const rows = [...owed, ...draftToTransactions(saved, 99, "p", check.repaymentSplit)];
    expect(outstandingOf(rows, "line")).toBe(0);
    // The fees stay counted once, when they were added; paying them is not spending again.
    expect(totalsFor(rows).total).toBe(totalsFor(owed).total);
    expect(totalsFor(owed).interest).toBe(27600);
  });

  it("as typed, leaves the fee looking owed and counts it as spending again", () => {
    const check = checkDraft(typed, owed, REFERENCE, [line], "2026-12-01");
    const rows = [...owed, ...draftToTransactions(typed, 99, "p", check.repaymentSplit)];
    expect(outstandingOf(rows, "line")).toBe(17600);
    expect(totalsFor(rows).total).toBe(totalsFor(owed).total + 17600);
  });

  it("is found again when the saved payment is opened to edit", () => {
    const savedRows = [...owed, ...draftToTransactions(typed, 99, "pay")];
    const opened = { ...typed, id: "pay" };
    expect(feeWasOwed(opened, savedRows)?.total).toBe(327600);
  });
});

describe("a real fee for sending it", () => {
  it("is left alone when the payment does not make up what was owed", () => {
    // ₱3,000.00 paid with a ₱15.00 transfer fee: ₱276.00 is still owed, rightly.
    expect(feeWasOwed(payment({ amount: 300000, fee: 1500 }), owed)).toBeNull();
    // The whole balance paid with a fee on top.
    expect(feeWasOwed(payment({ amount: 327600, fee: 1500 }), owed)).toBeNull();
  });

  it("is left alone on a line the lender added nothing to", () => {
    const plain = [row({ date: "2026-11-20", toWallet: "Maya", amount: 101500, total: 101500, debtEffect: "draw" })];
    expect(feeWasOwed(payment({ amount: 100000, fee: 1500 }), plain)).toBeNull();
  });

  it("is left alone when the fee is more than the lender added", () => {
    expect(lenderFeeAsFee(300000, 27700, 327700, 27600)).toBe(false);
    expect(lenderFeeAsFee(310000, 17600, 327600, 27600)).toBe(true);
  });

  it("is left alone with interest stated as well, which reads its own way", () => {
    expect(feeWasOwed(payment({ amount: 300000, interest: 17600, fee: 10000 }), owed)).toBeNull();
  });
});

describe("a payment already saved that way", () => {
  const saved: Transaction[] = [
    ...owed,
    row({ id: "pay", recordNumber: 50, date: "2026-12-01", fromWallet: "Maya", amount: 310000, fee: 17600, total: 327600, debtEffect: "repay" }),
  ];

  it("is found, with what looked owed after it", () => {
    const [found] = feesLeftOwed(saved, "line");
    expect(found?.payment.id).toBe("pay");
    expect(found?.leftShown).toBe(17600);
    expect(found?.paid).toBe(327600);
    expect(found?.followUp).toBeUndefined();
  });

  it("names a later payment of exactly what looked owed", () => {
    const topped = [...saved, row({ id: "topup", recordNumber: 51, date: "2026-12-03", fromWallet: "Maya", amount: 17600, total: 17600, debtEffect: "repay" })];
    expect(feesLeftOwed(topped, "line")[0]?.followUp?.id).toBe("topup");
  });

  it("is not found for a payment with a real transfer fee", () => {
    const real: Transaction[] = [...owed, row({ id: "pay2", recordNumber: 52, date: "2026-12-01", fromWallet: "Gcash", amount: 327600, fee: 1500, total: 329100, debtEffect: "repay" })];
    expect(feesLeftOwed(real, "line")).toEqual([]);
  });
});

describe("one figure read as both the lender's fees and the fee", () => {
  it("is the lender's fees when they cover it, and the fee is cleared", () => {
    const read = payment({ amount: 310000, interest: 17600, fee: 17600 });
    expect(feeReadTwice(read, owed)).toMatchObject({ amount: 310000, interest: 17600, fee: 0 });
    // Saved, the whole of what was owed comes off, and it leaves the wallet once.
    expect(withFeesPaid(feeReadTwice(read, owed), owed)).toMatchObject({ amount: 327600, interest: null, fee: 0 });
  });

  it("is all the lender's fees, paid with part of the balance", () => {
    expect(feeReadTwice(payment({ amount: 100000, interest: 27600, fee: 27600 }), owed)).toMatchObject({ interest: 27600, fee: 0 });
  });

  it("is the fee for sending it otherwise", () => {
    // "paid (the line) 1000 from gcash with 15 fee": a transfer fee, and ₱1,000.00 off the balance.
    expect(feeReadTwice(payment({ amount: 100000, interest: 1500, fee: 1500 }), owed)).toMatchObject({ amount: 100000, interest: null, fee: 1500 });
    const plain = [row({ date: "2026-11-20", toWallet: "Maya", amount: 100000, total: 100000, debtEffect: "draw" })];
    expect(feeReadTwice(payment({ amount: 100000, interest: 1500, fee: 1500 }), plain)).toMatchObject({ interest: null, fee: 1500 });
  });

  it("leaves two different figures alone", () => {
    const read = payment({ amount: 310000, interest: 17600, fee: 1500 });
    expect(feeReadTwice(read, owed)).toBe(read);
  });
});

/*
 * Said where the fee shows as still to pay. The owner, 2 December 2026, on the
 * Dashboard with the fee under "Still to pay" and "Needs attention" asking
 * for it again: "nothing is change". The finding has to be where the figure
 * is, with the payment to open, and the reminder of it as due has to go.
 */
describe("said where the fee shows as still to pay", () => {
  // The bill closes on the 6th and is due that day: on the 2nd, a payment due in 4 days.
  const withDue: Debt = { ...line, billingDay: 6, dueDay: 6 };
  const saved: Transaction[] = [
    ...owed,
    row({ id: "pay", recordNumber: 50, date: "2026-12-01", fromWallet: "Maya", amount: 310000, fee: 17600, total: 327600, debtEffect: "repay" }),
  ];
  const alertsOn = (debt: Debt, rows: Transaction[]) =>
    financeAlerts({ transactions: rows, accounts: [], budgets: {}, debts: [debt], bills: [], lowBalanceThreshold: 0, asOf: "2026-12-02" });

  it("is found for a line the owner owes, and not for one kept on someone's behalf or owed to them", () => {
    expect(feeFixesFor(withDue, saved)).toHaveLength(1);
    expect(feeFixesFor({ ...withDue, form: "pass-through" }, saved)).toEqual([]);
    expect(feeFixesFor({ ...withDue, kind: "receivable" }, saved)).toEqual([]);
  });

  it("covers the payment due when the fee is all that is due", () => {
    const found = feeFixesFor(withDue, saved);
    const due = debtDue(positionOf(withDue, saved, "2026-12-02"), saved, "2026-12-02");
    expect(due).toMatchObject({ nextDue: "2026-12-06", daysToDue: 4, amountDue: 17600 });
    expect(dueIsFeeAsFee(due.amountDue, found)).toBe(true);
    // Something borrowed since is really due, so the reminder stays.
    expect(dueIsFeeAsFee(17600 + 5000, found)).toBe(false);
    expect(dueIsFeeAsFee(0, found)).toBe(false);
  });

  it("goes under the bell with the payment to open, and the reminder asking for the fee again goes", () => {
    const alerts = alertsOn(withDue, saved);
    const fee = alerts.find((a) => a.id === "feeowed-pay");
    expect(fee).toMatchObject({ level: "warn", area: "debt", feeFixId: "pay", actionLabel: "Edit #0050" });
    expect(fee?.title).toBe("Pay Later: ₱176.00 looks owed, but you paid it");
    expect(fee?.detail).toContain("#0050 has it as the fee for sending the payment");
    expect(fee?.detail).toContain("exactly the ₱3,276.00 you owed");
    expect(alerts.some((a) => a.id === "debt-line")).toBe(false);
  });

  it("leaves the reminder of a real payment due", () => {
    // ₱3,100.00 paid with a ₱15.00 transfer fee: the same ₱176.00 is left, really owed, and due.
    const real = [...owed, row({ id: "pay3", recordNumber: 53, date: "2026-12-01", fromWallet: "Maya", amount: 310000, fee: 1500, total: 311500, debtEffect: "repay" })];
    const alerts = alertsOn(withDue, real);
    expect(alerts.some((a) => a.id.startsWith("feeowed-"))).toBe(false);
    expect(alerts.find((a) => a.id === "debt-line")?.detail).toContain("₱176.00 to pay");
  });

  it("is gone once the payment is saved with the fee counted in it", () => {
    const opened = { ...payment({ amount: 310000, fee: 17600 }), id: "pay" };
    const found = feeWasOwed(opened, saved);
    expect(found).not.toBeNull();
    const fixed = withFeesPaid(withFeeCounted(opened, found!), owed);
    const rows = [...owed, ...draftToTransactions(fixed, 50, "pay")];
    expect(outstandingOf(rows, "line")).toBe(0);
    expect(feeFixesFor(withDue, rows)).toEqual([]);
    expect(alertsOn(withDue, rows).some((a) => a.id.startsWith("feeowed-") || a.id === "debt-line")).toBe(false);
  });

  it("names a second payment of the same figure, to bin first if it did not happen", () => {
    const topped = [...saved, row({ id: "topup", recordNumber: 51, date: "2026-12-02", fromWallet: "Maya", amount: 17600, total: 17600, debtEffect: "repay" })];
    const [found] = feeFixesFor(withDue, topped);
    expect(found).toBeDefined();
    const words = feeFixWords(withDue, found!);
    expect(words.detail).toContain("#0051 paid ₱176.00 on it again");
    expect(words.detail).toContain("If #0051 did not really happen, bin it first.");
    expect(words.button).toBe("Edit #0050");
  });
});
