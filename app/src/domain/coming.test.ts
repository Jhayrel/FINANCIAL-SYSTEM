import { describe, expect, it } from "vitest";
import { asksWhatIsComing, comingWords, expectedSaid, expectedState, onlySaysComing } from "./expected";
import { formatMoney } from "./money";
import type { Transaction } from "./types";

const TODAY = "2026-12-30";

describe("money only said to be coming", () => {
  it.each([
    ["I expect 50,000 salary in January", 5_000_000, undefined, { year: 2027, month: 1 }],
    ["my salary of 9000 is coming on January 5", 900_000, "2027-01-05", undefined],
    ["Ben will pay me 500 on the 15th", 50_000, "2027-01-15", undefined],
    ["sold my old charger to Ben for 500, he will pay next week", 50_000, "2027-01-06", undefined],
    ["I'm expecting 5000 allowance next week", 500_000, "2027-01-06", undefined],
  ] as const)("%s", (text, amount, on, month) => {
    const e = onlySaysComing(text, TODAY);
    expect(e?.amount).toBe(amount);
    expect(e?.on).toBe(on);
    expect(e?.month).toEqual(month);
  });

  it.each(["got paid 9000 salary today", "I received 5000 allowance", "I expect 5000 allowance, make my budget", "should I expect 5000 salary in January?", "Ben paid me 500", "if Ben will pay me 500 on Friday", "I expect to spend 5000 in January", "sold my charger to Ben for 500 cash", "I expect 5000 allowance on January 5 and my water bill is 800"])("is not: %s", (text) =>
    expect(onlySaysComing(text, TODAY)).toBeNull());

  it("asks what is coming, and nothing else", () => {
    for (const t of ["how much money am I expecting?", "what money is still coming in", "what am I waiting for", "magkano ang darating"]) expect(asksWhatIsComing(t)).toBe(true);
    for (const t of ["what bills are coming", "how much am I expecting to spend", "what is coming up in January", "what plans are coming", "how much money do I have"]) expect(asksWhatIsComing(t)).toBe(false);
  });

  it("holds one said for a month until that month is over, and lists what has not come", () => {
    const said = expectedSaid([{ text: "I expect 5,000 allowance in January", day: "2026-12-10" }, { text: "Ben will pay me 700 on Dec 20", day: "2026-12-12" }], TODAY);
    const came = { id: "a", recordNumber: 9, date: "2027-01-28", type: "Revenue", category: "Revenue", item: "Allowance", toWallet: "Wallet A", fromWallet: "", amount: 500_000, fee: 0, total: 500_000 } as unknown as Transaction;
    expect(expectedState(said, [came], "2027-01-29").find((s) => s.amount === 500_000)?.arrived?.id).toBe("a");
    const words = comingWords(expectedState(said, [], TODAY), [{ name: "Carl", amount: 30_000 }], formatMoney);
    expect(words).toContain("₱5,700.00 is still to come, in 2 sums");
    expect(words).toContain("| ₱5,000.00 | January 2027 |");
    expect(words).toContain("10 days late");
    expect(words).toContain("Carl ₱300.00");
    expect(comingWords([], [], formatMoney)).toContain("You have not told me");
  });
});
