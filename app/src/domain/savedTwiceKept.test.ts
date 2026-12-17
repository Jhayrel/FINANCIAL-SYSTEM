/**
 * Two entries alike on one day, each real: the owner says so once and the
 * bell stops asking (4 December 2026: the warning said "if each is real,
 * leave them" and then stayed up with nothing to press). Ledger rows are
 * invented.
 */
import { describe, expect, it } from "vitest";

import { apartWhy, financeAlerts, savedTwice } from "./alerts";
import { KEPT_NOTE } from "./integrity";
import { readReviewRowAsk, reviewRowAnswer } from "./reviewAsk";
import type { Transaction } from "./types";

const CARD = { id: "card", name: "Store card", kind: "payable", counterparty: "Store", openedDate: "2026-01-01", interestRate: 0, interestType: "none", wallet: "Wallet A", archived: false } as const;
const draw = (id: string, n: number): Transaction => ({ id, recordNumber: n, date: "2026-11-21", type: "Debt", fromWallet: "", toWallet: "Wallet A", category: "", item: "Store card", description: "Purchase", amount: 120_000, fee: 0, total: 120_000, notes: "", status: "Received", debtId: "card", debtEffect: "draw" });
const repeats = (transactions: readonly Transaction[]) =>
  financeAlerts({ transactions, accounts: [], budgets: {}, debts: [CARD], bills: [], lowBalanceThreshold: 0, asOf: "2026-12-02" } as never).filter((a) => a.id.startsWith("repeat-"));
const ctx = { wallets: ["Wallet A"], asOf: "2026-12-02" };

describe("a pair saved twice, marked real", () => {
  it("tells how to end the warning", () => {
    const found = repeats([draw("a", 10), draw("b", 11)]);
    expect(found).toHaveLength(1);
    expect(found[0]?.detail).toContain('say "keep #0011 as it is"');
    // Both are real, from where the notice opens: the later one is kept (owner, 15 December 2026).
    expect(found[0]?.detail).toContain("press Both are real");
    expect(found[0]?.keepIds).toEqual(["b"]);
    expect(repeats([draw("a", 10), draw("b", 11), draw("c", 12)])[0]?.keepIds).toEqual(["b", "c"]);
  });

  it("explains it in the chat, then offers the keep card", () => {
    const rows = [draw("a", 10), draw("b", 11)];
    const asked = reviewRowAnswer(readReviewRowAsk("what's wrong with #11?")!, rows, ctx);
    expect(asked.words).toContain("#0011 looks saved twice");
    expect(asked.keep).toBeUndefined();
    const kept = reviewRowAnswer(readReviewRowAsk("keep #11 as it is")!, rows, ctx);
    expect(kept.keep?.rows).toHaveLength(1);
    const after = kept.keep!.rows[0]!.after;
    expect(after.notes).toContain(KEPT_NOTE);
    expect(after.amount).toBe(120_000);
    expect(after.debtEffect).toBe("draw");
  });

  it("stops warning once one of them is kept", () => {
    const b = { ...draw("b", 11), notes: KEPT_NOTE };
    expect(savedTwice([draw("a", 10), b], "2026-12-02")).toHaveLength(0);
    expect(repeats([draw("a", 10), b])).toHaveLength(0);
    // Three alike with one kept: the other two are still a pair.
    expect(repeats([draw("a", 10), b, draw("c", 12)])).toHaveLength(1);
  });
});

/*
 * Told apart by the ledger itself (owner, 17 December 2026: "they are legit
 * ... make the system smart to analyze"). Invented rows and times.
 */
describe("alike on one day, but shown apart", () => {
  // 1:00 am on November 21, Manila, as the id of an entry saved then.
  const earlyId = `t-${Date.parse("2026-11-20T17:00:00Z")}-1`;
  const lateId = `t-${Date.parse("2026-11-26T03:00:00Z")}-1`;

  it("one saved before the time the other says it happened: both real, nothing asked", () => {
    const first = { ...draw(earlyId, 10), description: "Purchase" };
    const second = { ...draw(lateId, 11), notes: "at 14:20", description: "via card" };
    expect(apartWhy(first, second)).toBe("#0010 was saved at 1:00 am, before #0011 happened at 2:20 pm.");
    expect(savedTwice([first, second], "2026-12-02")).toHaveLength(0);
    expect(repeats([first, second])).toHaveLength(0);
    // The chat says why it is not asked about.
    const said = reviewRowAnswer(readReviewRowAsk("what's wrong with #11?")!, [first, second], ctx).words;
    expect(said).toContain("matches #0010 in kind, amount and day, but #0010 was saved at 1:00 am, before #0011 happened at 2:20 pm.");
  });

  it("times far apart in the notes, or different accounts: both real", () => {
    expect(repeats([{ ...draw("a", 10), notes: "at 9:05 am" }, { ...draw("b", 11), notes: "at 14:20" }])).toHaveLength(0);
    expect(repeats([draw("a", 10), { ...draw("b", 11), toWallet: "Wallet B" }])).toHaveLength(0);
  });

  it("still asks when nothing tells them apart, and says what it found", () => {
    const same = repeats([{ ...draw("a", 10), notes: "at 14:20" }, { ...draw("b", 11), notes: "at 2:20 pm" }]);
    expect(same).toHaveLength(1);
    expect(same[0]?.detail).toContain("Both say 2:20 pm, so one is most likely the same entry saved again.");
    // Five minutes apart is the same moment, near enough.
    expect(repeats([{ ...draw("a", 10), notes: "at 14:20" }, { ...draw("b", 11), notes: "at 14:25" }])).toHaveLength(1);
    const close = repeats([draw(`t-${Date.parse("2026-11-21T04:00:00Z")}-1`, 10), draw(`t-${Date.parse("2026-11-21T04:03:00Z")}-1`, 11)]);
    expect(close[0]?.detail).toContain("They were saved 3 minutes apart");
    expect(repeats([draw("a", 10), draw("b", 11)])[0]?.detail).toContain("Nothing in them says when each happened, so the app cannot tell.");
  });

  it("splits three alike into the ones that could be the same", () => {
    const a = { ...draw("a", 10), notes: "at 9:00 am" };
    const b = { ...draw("b", 11), notes: "at 9:02 am" };
    const c = { ...draw("c", 12), notes: "at 6:00 pm" };
    const found = savedTwice([a, b, c], "2026-12-02");
    expect(found.map((g) => g.map((r) => r.id))).toEqual([["a", "b"]]);
  });
});

