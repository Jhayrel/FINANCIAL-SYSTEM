import { describe, expect, it } from "vitest";
import { accountIn, gainedWords, interestFromBalance } from "./interestAsk";
import type { Transaction } from "./types";

const accounts = ["Cash", "Gcash", "Maya", "Maya Bank (Personal savings)"];
const balance = (a: string) => (a === "Maya Bank (Personal savings)" ? 350000 : a === "Maya" ? 120000 : 0);

describe("interest worked out from a balance (7 October 2026)", () => {
  it("is the balance less what the ledger holds", () => {
    expect(interestFromBalance("My maya bank is 3500.42 in my account now i earn interest but i scan the images to know", accounts, balance)).toEqual({
      account: "Maya Bank (Personal savings)", told: 350042, ledger: 350000, gap: 42,
    });
  });
  it("reads the account by the words before its brackets", () => {
    expect(accountIn("my maya bank balance", accounts)).toBe("Maya Bank (Personal savings)");
    expect(accountIn("my maya balance", accounts)).toBe("Maya");
  });
  it("leaves alone a sentence that is a credit, not a balance", () => {
    expect(interestFromBalance("I earned 0.42 interest in maya bank", accounts, balance)).toBeNull();
    expect(interestFromBalance("my maya bank is 3500.42", accounts, balance)).toBeNull();
  });
  it("'how much it gain', with three accounts called Maya Bank: the one the figure sits above (3 November 2026)", () => {
    const three = [...accounts, "Maya Bank (Drone)", "Maya Bank (New Phone)"];
    expect(interestFromBalance("my maya bank 2510.40 let me know how much it gain", three, (a) => (a === "Maya Bank (Personal savings)" ? 250744 : balance(a)))).toEqual({
      account: "Maya Bank (Personal savings)", told: 251040, ledger: 250744, gap: 296,
    });
  });
});

describe("earned is income, not interest, unless a balance is told (owner's // note of 5 September 2026)", () => {
  const gcash = (a: string) => (a === "Gcash" ? 27500 : a === "Maya" ? 120000 : 0);
  it("leaves income split between wallets alone", () => {
    expect(interestFromBalance("I earned 12000 from my job on the 2nd, half went to maya and half to gcash, then I moved 2000 into savings", accounts, gcash)).toBeNull();
    expect(interestFromBalance("I earned 6000 today, received in gcash", accounts, gcash)).toBeNull();
  });
  it("still reads a balance told with earned", () => {
    expect(interestFromBalance("my maya is now 1210.50, how much did i earn", accounts, gcash)).toEqual({ account: "Maya", told: 121050, ledger: 120000, gap: 1050 });
  });
});

describe("\"my savings\" names the savings account (8 December 2026)", () => {
  const accounts = ["Wallet", "Cash", "Bank (Personal savings)", "Credit"];
  const held: Record<string, number> = { Wallet: 40_000, Cash: 20_000, "Bank (Personal savings)": 150_000 };
  const balanceOf = (a: string): number => held[a] ?? 0;

  it("checks the savings account, not the cash talked about before", () => {
    const got = interestFromBalance("my savings is now 1503.40 see how much interest it gained", accounts, balanceOf, "Cash");
    expect(got).toEqual({ account: "Bank (Personal savings)", told: 150_340, ledger: 150_000, gap: 340 });
  });

  it("takes the one account the figure sits just above over one it could not be", () => {
    const got = interestFromBalance("its 1503.40 now see how much interest", accounts, balanceOf, "Cash");
    expect(got?.account).toBe("Bank (Personal savings)");
  });

  it("keeps the account talked about when the figure fits it", () => {
    expect(interestFromBalance("its 203.00 now, the interest", accounts, balanceOf, "Cash")?.account).toBe("Cash");
  });

  it("two savings accounts: savings alone names neither", () => {
    const two = [...accounts, "Other savings"];
    expect(interestFromBalance("my savings is now 9999.00 interest", two, balanceOf)).toBeNull();
  });
});

/* From the owner's log, 23 December 2026: asked what a savings account gained, and told only of a difference. */
describe("what an account gained, when it is too much to be interest alone", () => {
  const earned = (recordNumber: number, date: string, amount: number, toWallet = "Maya Bank (Personal savings)"): Transaction =>
    ({ id: String(recordNumber), recordNumber, date, type: "Revenue", category: "Revenue", item: "Bank interest", description: "", amount, fee: 0, total: amount, fromWallet: "", toWallet, status: "Received", notes: "" }) as unknown as Transaction;
  const rows = [earned(41, "2026-09-30", 150), earned(52, "2026-10-31", 320), earned(60, "2026-11-30", 9_000, "Maya")];

  it("says it since the last interest entry, and what the most has been", () => {
    expect(gainedWords("my maya bank is 4000 now see how much interest it gained", "Maya Bank (Personal savings)", 50_000, rows)).toBe(
      "If all of it is interest, it gained ₱500.00 since #0052 on October 31, 2026. The most it has gained at once is ₱3.20, so check first for money put in and not written down.",
    );
    expect(gainedWords("how much did it earn", "Maya Bank (Personal savings)", 400, rows)).toBe("If all of it is interest, it gained ₱4.00 since #0052 on October 31, 2026.");
  });

  it("with none recorded yet, says so", () => {
    expect(gainedWords("how much interest", "Reserve", 50_000, rows)).toContain("No interest is recorded for Reserve yet");
  });

  it("nothing over, or interest not asked about, is no answer of its own", () => {
    expect(gainedWords("how much interest did it gain", "Maya Bank (Personal savings)", 0, rows)).toBe("");
    expect(gainedWords("my maya bank is 4000, find the difference", "Maya Bank (Personal savings)", 50_000, rows)).toBe("");
  });
});
