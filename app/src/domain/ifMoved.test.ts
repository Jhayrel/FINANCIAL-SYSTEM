/**
 * A move between their own accounts, only being thought about. 23 December
 * 2026 sweep: "what if I move 5000 from Wallet B to savings" said it fits,
 * from all the wallets together, while Wallet B held 3,917.26.
 */
import { describe, expect, it } from "vitest";

import { ifMovedAgain, ifMovedQuestion, ifMovedWords, readIfMoved } from "./ifMoved";

const lists = { wallets: ["Cash", "Wallet A", "Wallet B"], savings: ["Savings Bank", "Reserve"], kinds: ["Food", "Water", "To savings", "Cash out"], asOf: "2026-08-29" };
const HOLDS: Readonly<Record<string, number>> = { Cash: 20_000, "Wallet A": 9_000_000, "Wallet B": 391_726, "Savings Bank": 3_000_000, Reserve: 0 };
const answer = (said: string, over: Partial<Parameters<typeof ifMovedWords>[1]> = {}): { words: string; make: string | null; makes: readonly { label: string; words: string }[] } => {
  const ask = readIfMoved(said, lists);
  expect(ask, said).not.toBeNull();
  const told = ifMovedWords(ask!, { holds: (a) => HOLDS[a] ?? 0, wallets: lists.wallets, savings: lists.savings, safe: 7_000_000, spare: 5_000_000, until: "2026-09-27", fee: 0, ...over });
  return { ...told, make: told.makes.length === 1 ? told.makes[0]!.words : null };
};

describe("which messages are only thinking about a move", () => {
  it("reads the accounts and the sum, however it is asked", () => {
    expect(readIfMoved("what if I move 5000 from wallet b to savings bank", lists)).toMatchObject({ from: { name: "Wallet B" }, to: { name: "Savings Bank" }, amount: 500_000, asks: "what" });
    expect(readIfMoved("how much will be left in wallet b if I transfer 1k to savings", lists)).toMatchObject({ from: { name: "Wallet B" }, to: { all: "savings" }, amount: 100_000, about: "Wallet B" });
    expect(readIfMoved("if I send 2000 from wallet a to cash how much will cash have", lists)).toMatchObject({ from: { name: "Wallet A" }, to: { name: "Cash" }, about: "Cash" });
    expect(readIfMoved("is it ok to transfer 10,000 to savings bank?", lists)).toMatchObject({ from: null, asks: "whether", amount: 1_000_000 });
  });
  it("is never a move being made, one every month, or money to someone else", () => {
    for (const said of [
      "transfer 500 from wallet b to savings bank",
      "can you transfer 500 from wallet b to savings bank",
      "I moved 500 from wallet b to savings bank",
      "what if I move 5000 from wallet b to savings bank every month",
      "what if I save 2000 a month",
      "should I send 500 to ana",
      "can I add 500 to food",
      "can I move my dentist to friday",
      "how much can I move to savings",
    ])
      expect(readIfMoved(said, lists), said).toBeNull();
  });
});

describe("what it would come to", () => {
  it("goes by the account it leaves, never by all of them together", () => {
    const { words, make } = answer("what if I move 5000 from wallet b to savings bank");
    expect(words).toMatch(/^\*\*Wallet B holds ₱3,917\.26, ₱1,082\.74 short of ₱5,000\.00\.\*\*/);
    expect(words).toContain("Wallet A (₱90,000.00) holds enough.");
    expect(make).toBeNull();
    expect(answer("can I move 5000 from wallet b to cash").words).toMatch(/^\*\*No: Wallet B holds/);
  });
  it("says what each would hold, the one asked about first, and offers to make it", () => {
    const left = answer("how much will be left in wallet b if I transfer 1000 to savings bank", { fee: 1_500 });
    expect(left.words).toMatch(/^\*\*Wallet B would hold ₱2,917\.26\*\*, and Savings Bank ₱31,000\.00\./);
    expect(left.words).toContain("₱15.00 fee");
    expect(left.make).toBe("transfer 1000 from Wallet B to Savings Bank");
    expect(answer("if I send 2000 from wallet a to cash how much will cash have").words).toMatch(/^\*\*Cash would hold ₱2,200\.00\*\*, and Wallet A ₱88,000\.00\./);
  });
  it("weighs savings against the days ahead, and a wallet against nothing", () => {
    expect(answer("should I move 3000 from wallet a to savings bank").words).toMatch(/^\*\*Yes\.\*\* .*can take it.*from ₱70,000\.00 to ₱67,000\.00/);
    expect(answer("should I move 60000 from wallet a to savings bank").words).toMatch(/^\*\*You can, but it is tight\.\*\*/);
    const no = answer("should I move 80000 from wallet a to savings bank");
    expect(no.words).toMatch(/^\*\*Better not\.\*\* .*needs ₱10,000\.00 of it/);
    // Advised against, never refused.
    expect(no.makes).toEqual([{ label: "Make it anyway", words: "transfer 80000 from Wallet A to Savings Bank" }]);
    expect(answer("what if I move 500 from wallet b to cash").words).toContain("what is safe to spend stays the same: ₱70,000.00");
    expect(answer("what if I take 5000 from savings bank to wallet b").words).toContain("from ₱70,000.00 to ₱75,000.00");
  });
  it("names the accounts that could, when none is said", () => {
    expect(answer("can I transfer 3000 to savings bank").makes).toEqual([
      { label: "From Wallet A", words: "transfer 3000 from Wallet A to Savings Bank" },
      { label: "From Wallet B", words: "transfer 3000 from Wallet B to Savings Bank" },
    ]);
    expect(answer("can I transfer 3000 from wallet b to savings").makes.map((b) => b.label)).toEqual(["To Savings Bank", "To Reserve"]);
    // Two accounts to choose from on each side is too many buttons: it is said.
    expect(answer("can I transfer 3000 to savings").makes).toEqual([]);
    expect(answer("can I transfer 3000 to savings").words).toMatch(/^\*\*Yes\.\*\* Wallet A \(₱90,000\.00\) and Wallet B \(₱3,917\.26\) each hold enough/);
    expect(answer("can I transfer 200000 to savings").words).toMatch(/^\*\*No one account holds ₱200,000\.00\.\*\* The most is in Wallet A: ₱90,000\.00\./);
  });
});

describe("the same move, one part of it changed", () => {
  const again = (first: string, said: string): string | null => {
    const next = ifMovedAgain(said, readIfMoved(first, lists)!, lists);
    return next && ifMovedQuestion(next);
  };
  it("takes another account, another sum, or both", () => {
    expect(again("can I transfer 3000 to savings bank", "from wallet b")).toBe("can I transfer 3000 from Wallet B to Savings Bank");
    expect(again("can I transfer 3000 from wallet b to savings bank", "and 5000?")).toBe("can I transfer 5000 from Wallet B to Savings Bank");
    expect(again("what if I move 500 from wallet b to cash", "to savings bank instead")).toBe("what if I transfer 500 from Wallet B to Savings Bank");
    expect(again("what if I move 500 from wallet b to cash", "1,200 from wallet a")).toBe("what if I transfer 1200 from Wallet A to Cash");
  });
  it("reads the question it makes, and nothing else", () => {
    for (const q of ["can I transfer 3000 from Wallet B to Savings Bank", "what if I transfer 1200 from Wallet A to Cash", "can I transfer 3000 to savings"]) expect(readIfMoved(q, lists), q).not.toBeNull();
    for (const said of ["thanks", "how much is in cash", "lunch 120", "from my mom", "to cash", ""]) expect(again("what if I move 500 from wallet b to cash", said), said).toBeNull();
  });
});
