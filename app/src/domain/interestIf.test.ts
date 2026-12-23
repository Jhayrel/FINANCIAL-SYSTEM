import { describe, expect, it } from "vitest";
import { readInterestIf } from "./interestIf";

const ACCOUNTS = ["Maya", "Cash", "Wallet B"];

describe("a question about what a balance earns", () => {
  it("is read from the money imagined and the account named", () => {
    expect(readInterestIf("if i have 10k in wallet b how much interest", ACCOUNTS)).toEqual({ amount: 1_000_000, account: "Wallet B" });
    expect(readInterestIf("what if I added 5000 to Maya, how much interest", ACCOUNTS)).toEqual({ amount: 500_000, account: "Maya" });
  });

  it("is never a payment, a charge or a loan that happened", () => {
    for (const t of ["paid maya credit 1200 with 60 interest from Maya", "maya credit added 45 interest", "borrowed 500 with 20 interest"]) expect(readInterestIf(t, ACCOUNTS), t).toBeNull();
  });
});
