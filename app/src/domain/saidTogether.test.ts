/**
 * What the 1 January 2027 sweep found: several things said in one breath,
 * part of something, and a second message about the first. Every name and sum
 * here is invented.
 */
import { describe, expect, it } from "vitest";

import { describedAs } from "./learning";
import { eitherAsked } from "./pickAsk";
import { onlyAChange, takeFee } from "./cardFix";
import { plansBeside } from "./twoPlans";
import { readBehalf } from "./debtSentence";
import { readCardShare, shareSaid } from "./cardShare";
import { readEditAsk } from "./chatChanges";
import { readReviewRowAsk } from "./reviewAsk";
import { saidApart } from "./saidApart";
import { splitNote, splitsCard, SPLIT_NOTE } from "./cardSplit";
import { amountsWritten, feeBeside } from "./shorthand";
import { workedEntry } from "./entrySums";
import { interestFromBalance } from "./interestAsk";
import { readEntry, splitEntries, walletIn } from "./readEntry";
import { LISTS, TODAY } from "./smallLedger.testkit";

const spots = [...LISTS.wallets, ...LISTS.savings];
const named = (w: string): string => walletIn(w, spots);

describe("one sentence with more than one movement", () => {
  it("is put one to a line", () => {
    expect(saidApart("got my salary 15000, 5000 to savings, rest in Wallet B", named)).toBe("got my salary 15000 in Wallet B\ntransferred 5000 from Wallet B to Savings Bank");
    expect(saidApart("sent 1000 to Wallet B from Wallet A by mistake, sent it back", named)).toBe("transferred 1000 from Wallet A to Wallet B\ntransferred 1000 from Wallet B to Wallet A");
  });

  it("stays as it is when it is one", () => {
    for (const s of ["lunch 90 cash", "sent 1000 to Wallet B from Wallet A", "sent 1000 to Ben by mistake, sent it back"]) expect(saidApart(s, named), s).toBe(s);
  });

  it("two plans keep a sum and a day each", () => {
    expect(plansBeside("plan to buy shoes 2000 on feb 14 and a bag 1500 in march")).toEqual(["plan to buy shoes 2000 on feb 14", "plan to buy a bag 1500 in march"]);
    for (const s of ["plan to buy shoes on feb 14 and a bag 1500", "plan to buy a hat and a bag 1500", "can I buy shoes 2000 and a bag 1500?"]) expect(plansBeside(s), s).toBeNull();
  });

  it("two changes to the same entries are both made", () => {
    expect(readEditAsk("change all Food in july to Water and the wallet to Cash", LISTS, TODAY)).toMatchObject({ all: true, change: { item: "Water", wallet: { to: "Cash" } } });
    expect(readEditAsk("change Food entries in july to Water", LISTS, TODAY)).toMatchObject({ all: true, change: { item: "Water" } });
    expect(readEditAsk("#0045 is wrong and the date should be july 5", LISTS, TODAY)).toEqual({ target: "#0045", all: false, change: { date: "2026-07-05" } });
    expect(readReviewRowAsk("#0045 is wrong, it should be 900")).toBeNull();
  });
});

describe("an entry card in parts", () => {
  it("always adds up to the card, the odd centavo with the first", () => {
    expect(splitsCard("split it half Cash half Wallet B", 20_001, named)).toEqual([{ account: "Cash", amount: 10_001 }, { account: "Wallet B", amount: 10_000 }]);
    expect(splitsCard("split it between Cash and Wallet B", 20_001, named)).toEqual([{ account: "Cash", amount: 10_001 }, { account: "Wallet B", amount: 10_000 }]);
    expect(splitsCard("split it in three", 20_000, named)?.map((p) => p.amount)).toEqual([6_668, 6_666, 6_666]);
    expect(splitsCard("100 from Cash and the rest Wallet B", 20_001, named)).toEqual([{ amount: 10_000, account: "Cash" }, { amount: 10_001, account: "Wallet B" }]);
  });

  it("is left alone when nothing was said exactly", () => {
    for (const s of ["what is half of it", "split it", "300 from Cash and the rest Wallet B"]) expect(splitsCard(s, 20_001, named), s).toBeNull();
    expect(SPLIT_NOTE.test(splitNote(20_001))).toBe(true);
  });

  it("part of it is someone else's to pay back", () => {
    const one = readCardShare("one was for ana, she'll pay me back", 19_000, 9_500);
    expect(one).toEqual({ who: "Ana", back: 9_500 });
    expect(shareSaid("milk tea", 19_000, "Wallet B", one!)).toBe("bought milk tea 190 Wallet B, 95 of it was for Ana who will pay me back");
    expect(readCardShare("half was for ben who will pay me back", 19_000, null)).toEqual({ who: "Ben", back: 9_500 });
    expect(readCardShare("80.50 of it was for my mom and she will pay me back", 19_000, null)?.back).toBe(8_050);
  });

  it("and is never made up", () => {
    // No price of one on the card, more than the card, nobody paying back.
    expect(readCardShare("one was for ana, she'll pay me back", 19_000, null)).toBeNull();
    expect(readCardShare("200 of it was for ana, she'll pay me back", 19_000, null)).toBeNull();
    for (const s of ["one was for ana", "she'll pay me back", "one was for ana?"]) expect(readCardShare(s, 19_000, 9_500), s).toBeNull();
  });

  it("a fee and a description said of it", () => {
    expect(takeFee("the fee was 5")?.fee).toBe(500);
    expect(takeFee("no fee pala")?.fee).toBe(0);
    for (const s of ["the fee was 5", "no fee pala", "wrong, it was tea"]) expect(onlyAChange(s, spots), s).toBe(true);
  });
});

describe("the sum that left the wallet", () => {
  const read = (s: string) => readEntry(splitEntries(s, { wallets: LISTS.wallets, savings: LISTS.savings } as never)[0]!, [], LISTS, TODAY).draft;

  it("a fee said beside the amount is the fee", () => {
    expect(feeBeside("load 100 but it was 103 with the fee")).toBe("load 100 + 3 fee");
    expect(feeBeside("withdrew 2000 from Wallet A, the atm charged 18")).toBe("withdrew 2000 from Wallet A + 18 fee");
    expect(feeBeside("yesterday's dinner 180")).toBe("yesterday dinner 180");
    // No other sum, so there is no movement to put it on.
    expect(feeBeside("i was charged 15 by Wallet A for the transfer")).toBe("i was charged 15 by Wallet A for the transfer");
  });

  it("cash withdrawn goes to Cash, and cash given comes out of it", () => {
    expect(read("withdrew 500 cash")).toMatchObject({ flow: "Transfer", amount: 50_000, fromWallet: "", toWallet: "Cash" });
    expect(read("withdrew 500 cash from Wallet A")).toMatchObject({ amount: 50_000, fromWallet: "Wallet A", toWallet: "Cash" });
    expect(read("gave 300 to my sister cash")).toMatchObject({ amount: 30_000, fromWallet: "Cash" });
  });

  it("a price that changed is the new one, and a question about it is left", () => {
    expect(amountsWritten("my electric bill went from 800 to 1200 this month")).toBe("my electric bill 1200 this month");
    for (const s of ["why did my food limit go from 800 to 1200", "my food went from 800 to 1200?"]) expect(amountsWritten(s), s).toBe(s);
    expect(amountsWritten("add 3 entries: jeep 20, lunch 80")).toBe("jeep 20, lunch 80");
  });

  it("is what was kept, paid now or not given back", () => {
    expect(workedEntry("2 shirts at 350 each but returned one").text).toBe("shirts 350");
    expect(workedEntry("3 shirts at 350 each but returned one").notes[0]).toContain("₱700.00: 3 at ₱350.00, less 1 given back.");
    expect(workedEntry("lunch 120 split with a friend who paid me back 60").text).toBe("lunch 60");
    expect(workedEntry("bought a fan 1500, paid 500 down and the rest next month").text).toBe("bought a fan 500 down payment");
    expect(workedEntry("lunch with ana 400, she paid half").notes[0]).toContain("₱200.00 is your half of ₱400.00: Ana paid the other half.");
  });

  it("is described by what it was for", () => {
    expect(describedAs("i paid the gym today but it was 95 cash", LISTS)).toBe("gym");
  });
});

describe("who and what it is between", () => {
  it("lent is a loan, and only paid for them is on their behalf", () => {
    expect(readBehalf("lent ben 300 and he will pay on friday")).toBeNull();
    expect(readBehalf("paid 300 for ben and he will pay me back")).toEqual({ side: "owed", effect: "lend" });
  });

  it("a payment with interest in it is no interest earned", () => {
    expect(interestFromBalance("paid my Pay Later 1000 from Wallet A, 50 is interest", spots, () => 100)).toBeNull();
  });

  it("a bill goes by a word of its own when two are compared", () => {
    expect(eitherAsked("did i spend more on my internet or food", ["Food", "Home Internet", "Water"])).toEqual(["Home Internet", "Food"]);
    expect(eitherAsked("which is higher, home or food", ["Food", "Home Internet", "Home Repairs"])).toBeNull();
  });
});
