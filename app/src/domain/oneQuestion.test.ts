/**
 * One question per card. "spent 99999999 on food cash" asked "This puts
 * Cash at ... Save anyway?" and "Check the zeros" together, and "food" to a
 * card already booked as Food answered "Food instead." (21 December 2026).
 * Invented data.
 */
import { describe, expect, it } from "vitest";

import { amend } from "./capture";
import { checkDraft, emptyDraft } from "./entry";
import type { ReferenceLists, Transaction } from "./types";

const reference = {
  wallets: ["Cash"],
  savings: [],
  bills: [],
  subscriptions: [],
  revenueCategories: ["Allowance"],
  spendingTypes: [{ name: "Food", remark: "" }],
  credits: [],
} as ReferenceLists;

const row = (n: number, over: Partial<Transaction> = {}): Transaction => ({
  id: `t-${n}`,
  recordNumber: n,
  date: "2026-12-0" + String((n % 9) + 1),
  type: "Spending",
  fromWallet: "Cash",
  toWallet: "",
  category: "Spending",
  item: "Food",
  description: "lunch",
  amount: 10000,
  fee: 0,
  total: 10000,
  notes: "",
  status: "Paid",
  ...over,
});

const ledger: Transaction[] = [
  row(1, { type: "Revenue", fromWallet: "", toWallet: "Cash", category: "Revenue", item: "Allowance", amount: 100000, total: 100000 }),
  ...[2, 3, 4, 5, 6].map((n) => row(n)),
];
const base = { ...emptyDraft("2026-12-21"), flow: "Spending" as const, category: "Spending" as const, item: "Food", fromWallet: "Cash" };

describe("one question per card", () => {
  it("says the overdraft inside the zeros question, not as a second one", () => {
    const check = checkDraft({ ...base, amount: 9_999_999_900 }, ledger, reference, [], "2026-12-21");
    const words = check.warnings.map((w) => w.message);
    expect(words.some((w) => w.startsWith("This puts Cash at"))).toBe(false);
    const zeros = words.find((w) => w.includes("Check the zeros"));
    expect(zeros).toContain("999,999 times the largest spending");
    expect(zeros).toContain("and would put Cash at");
    expect(check.unusual).toBeDefined();
  });

  it("still asks about an overdraft on an ordinary amount", () => {
    const words = checkDraft({ ...base, amount: 60000 }, ledger, reference, [], "2026-12-21").warnings.map((w) => w.message);
    expect(words.some((w) => w.startsWith("This puts Cash at"))).toBe(true);
    expect(words.some((w) => w.includes("Check the zeros"))).toBe(false);
  });

  it("says when an answer leaves the card as it was", () => {
    const draft = { ...base, amount: 15000 };
    expect(amend(draft, "food", reference, "2026-12-21")?.what).toBe("The card already says that, so nothing changed.");
    expect(amend({ ...draft, item: "" }, "food", reference, "2026-12-21")?.what).toBe("Food instead.");
  });
});
