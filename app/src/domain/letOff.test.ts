import { describe, expect, it } from "vitest";
import { letOff, readBehalf } from "./debtSentence";
import { readFeesAsk } from "./feesAsk";
import { DEBTS, LISTS, ROWS, TODAY } from "./smallLedger.testkit";

describe("paid for someone, and let off", () => {
  it("is On behalf when they owe it for something the owner paid", () => {
    for (const said of ["My friend owes me 250, I paid for the lunch.", "Ben owes me 450 for the ticket I bought"]) expect(readBehalf(said), said).toEqual({ side: "owed", effect: "lend" });
    expect(readBehalf("Ben owes me 500")).toBeNull();
  });
  it("names who is let off", () => {
    expect(letOff("Forget the 250 my friend owes me, write it off.")).toBe("friend");
    expect(letOff("Ana owes me 300")).toBeNull();
  });
});

describe("an account's short name", () => {
  // One open account and two closed ones, all "Star Bank (…)", beside a wallet called Star.
  const reference = { ...LISTS, wallets: ["Cash", "Star"], savings: ["Star Bank (Rainy day)"] };
  const moved = ROWS.slice(0, 2).map((t, i) => ({ ...t, id: `old${i}`, fromWallet: i === 0 ? "Star Bank (Shoes)" : "Star Bank (Trip)" }));
  const asked = (said: string): readonly string[] | undefined => readFeesAsk(said, { reference, debts: DEBTS, transactions: [...ROWS, ...moved] }, TODAY)?.pick.accounts;
  it("is the open one's, though closed ones share it", () => {
    expect(asked("this is my star bank balance, see how much interest it gained")).toEqual(["Star Bank (Rainy day)"]);
    expect(asked("how much interest did star earn")).toEqual(["Star"]);
  });
});
