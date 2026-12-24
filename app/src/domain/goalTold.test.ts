/** How a goal is doing, on invented accounts (24 December 2026). */
import { describe, expect, it } from "vitest";

import type { Account } from "./accounts";
import { asksGoalTold, goalToldWords } from "./goalTold";
import type { Transaction } from "./types";

const goal = (name: string, over: Partial<Account> = {}): Account => ({ id: name, name, kind: "goal", archived: false, target: 1_000_000, ...over }) as Account;
const moved = (to: string, amount: number): Transaction => ({ id: `m-${to}`, recordNumber: 1, date: "2026-08-01", type: "Transfer", fromWallet: "Wallet A", toWallet: to, category: "", item: "", description: "", amount, fee: 0, total: amount, status: "" }) as unknown as Transaction;
const say = (said: string, accounts: readonly Account[], rows: readonly Transaction[]): string => goalToldWords(said, accounts, rows, "2026-08-29", 250_000);

describe("asking how a goal is doing", () => {
  it("hears it, and leaves a goal being made or a sum to save to their own readers", () => {
    for (const said of ["how far am I from my goal", "am I on track with my goals?", "how much more for my goal", "how are my goals", "how close am I to my Camping goal", "when will I reach my goal", "how am I doing on my goal"]) expect(asksGoalTold(said), said).toBe(true);
    expect(asksGoalTold("how far am I from Camping", ["Camping"])).toBe(true);
    for (const said of ["add a goal", "I want to save 50000 by June", "what is my balance", "how much is in Camping", "should I set a goal"]) expect(asksGoalTold(said, ["Camping"]), said).toBe(false);
  });
  it("says what is left, the pace its day needs, and when it is reached", () => {
    expect(say("how far am I from my goal", [goal("Camping")], [moved("Camping", 400_000)])).toBe("**₱6,000.00 to go for Camping**: ₱4,000.00 of ₱10,000.00, 40%. It has no day set, so there is no monthly pace to hold it to.");
    expect(say("how far am I from my goal", [goal("Camping", { deadline: "2026-12-31" })], [moved("Camping", 400_000)])).toMatch(/To make it by December 31, 2026, that is ₱[\d,.]+ a month\. You are on track\.$/);
    expect(say("how far am I", [goal("Camping")], [moved("Camping", 1_000_000)])).toBe("**Camping is reached**: ₱10,000.00 of ₱10,000.00, 100%.");
    expect(say("how are my goals", [goal("Camping"), goal("Bike")], [moved("Bike", 500_000)]).split("\n").map((l) => l.slice(0, 26))).toEqual(["- **₱5,000.00 to go for Bi", "- **₱10,000.00 to go for C"]);
  });
  it("says plainly when none is set", () => {
    expect(say("how far am I from my goal", [], [])).toMatch(/^No savings goal is set.*Your savings hold ₱2,500\.00\./);
  });
});
