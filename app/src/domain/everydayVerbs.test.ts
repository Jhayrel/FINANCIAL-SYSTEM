/**
 * Everyday verbs that mean several things, read by what follows them
 * (`everydayVerbs.ts`), and what a list says once for all of it
 * (`entryShared.ts`, `entryRuns.ts`). Every name and figure here is invented.
 */
import { describe, expect, it } from "vitest";
import { certainEntry } from "./entryCertain";
import { emptyDraft } from "./entry";
import { paidTwoWays, splitRun } from "./entryRuns";
import { isJustName } from "./entryShared";
import { everydayVerbs, paidBackSomeone } from "./everydayVerbs";
import { kindForHint, waterToDrink, weakHintIn } from "./filipino";
import { detectIntent, isQuestion, plainlyDone } from "./intent";
import { notTheBill } from "./notTheBill";
import { describedAs } from "./learning";
import { readEntry, readParts, splitEntries } from "./readEntry";
import { readSpendAsk } from "./spendAsk";
import type { IsoDate, ReferenceLists, Transaction } from "./types";

const TODAY = "2026-08-29" as IsoDate;
const kinds = (names: readonly string[]): ReferenceLists["spendingTypes"] => names.map((name) => ({ name, necessity: "Need", remark: "" })) as unknown as ReferenceLists["spendingTypes"];
const lists = (names: readonly string[]): ReferenceLists =>
  ({
    wallets: ["Cash", "Gcash", "Maya"],
    savings: ["Savings Bank", "Reserved Fund"],
    spendingTypes: kinds(names),
    bills: ["Water", "Home Internet", "Electricity"],
    subscriptions: ["Netflix", "Disney"],
    revenueCategories: ["Salary", "Allowance"],
    credits: ["Bank Loan"],
    onBehalf: [],
  }) as unknown as ReferenceLists;
const FULL = lists(["Food", "Travel", "Gas", "School", "Health", "Self Care", "Home Needs", "Fun", "Clothes", "Pets", "Load", "Unknown"]);
const PLAIN = lists(["Food", "Transport", "Self Care", "Gas", "Repairs", "Fun"]);
const NONE: readonly Transaction[] = [];

/** One sentence, as "Flow amount item from>to". */
const read = (said: string, reference = FULL): string => {
  const d = readEntry(said, NONE, reference, TODAY).draft;
  return `${d.flow || "none"} ${(d.amount ?? 0) / 100} ${d.item || "?"} ${d.fromWallet || "."}>${d.toWallet || "."}`;
};
const many = (said: string, reference = FULL): string[] =>
  readParts(splitEntries(said, reference), NONE, reference, TODAY).map((r) => {
    const d = r.draft;
    return `${d.flow || "none"} ${(d.amount ?? 0) / 100} ${d.item || "?"} ${d.fromWallet || d.toWallet || "."}${d.date === TODAY ? "" : ` ${d.date}`}`;
  });

describe("took, got and had, by what follows them", () => {
  it.each([
    ["took a jeep 15 cash", "Spending 15 Travel Cash>."],
    ["i just rode the bus 25 cash", "Spending 25 Travel Cash>."],
    ["got groceries 800 gcash", "Spending 800 Home Needs Gcash>."],
    ["got lunch 120 cash", "Spending 120 Food Cash>."],
    ["had lunch 120 cash", "Spending 120 Food Cash>."],
    ["got some shoes 2000 gcash", "Spending 2000 Clothes Gcash>."],
    ["had a haircut 150 cash", "Spending 150 Self Care Cash>."],
    ["took my mom to lunch 500 cash", "Spending 500 Food Cash>."],
    ["got my mom flowers 300 gcash", "Spending 300"],
  ])("%s is money out", (said, expected) => {
    expect(read(said)).toContain(expected);
  });

  it.each([
    ["got 500 from mom cash", "Revenue 500 ? .>Cash"],
    ["got my allowance 5000 gcash", "Revenue 5000 Allowance .>Gcash"],
    ["got a refund 200 gcash", "Revenue 200 ? .>Gcash"],
    ["got food allowance 500 cash", "Revenue 500"],
    ["mom sent 500 to my gcash", "Revenue 500 ? .>Gcash"],
    ["the client paid 3000 gcash", "Revenue 3000 ? .>Gcash"],
    ["won 500 in the raffle cash", "Revenue 500 ? .>Cash"],
  ])("%s is money in", (said, expected) => {
    expect(read(said)).toContain(expected);
  });

  it.each([
    ["topped up my gcash 500 cash", "Transfer 500 ? Cash>Gcash"],
    ["cash in 500 gcash", "Transfer 500 ? .>Gcash"],
    ["topped up 500 to gcash from maya", "Transfer 500 ? Maya>Gcash"],
    ["set aside 500 to savings bank from gcash", "Transfer 500 ? Gcash>Savings Bank"],
  ])("%s moves between accounts", (said, expected) => {
    expect(read(said)).toBe(expected);
  });

  it("leaves a sentence it is not sure of as it was", () => {
    for (const said of [
      "got 500 from mom",
      "took 500 from gcash",
      "I moved 2000 to reserved fund from cash",
      "got only 200 left in cash",
      "i have 500 cash",
      "had 500 cash this morning now 200",
      "took 20 minutes to get home",
      "won't pay the 500",
      "ana took 200 from my cash",
      "set aside 500 in gcash for shoes",
      "how much did i spend on food",
    ]) {
      expect(everydayVerbs(said, ["Cash", "Gcash", "Maya", "Reserved Fund"]), said).toBe(said);
    }
  });

  it("asks of nobody whose money it was: a person took it", () => {
    expect(everydayVerbs("ana took 200 from my cash", ["Cash"])).toBe("ana took 200 from my cash");
    expect(read("shopee took 350 from gcash")).toContain("Spending 350");
  });
});

describe("a statement that opens with a word that also asks", () => {
  it("had and have with a thing and its price are done, not asked", () => {
    for (const said of ["had lunch 120 cash", "had a haircut 150 cash", "had the usual lunch 95 cash"]) {
      expect(isQuestion(said), said).toBe(false);
      expect(detectIntent(said), said).toBe("log");
      expect(plainlyDone(said), said).toBe(true);
    }
  });
  it("and still asks when it asks", () => {
    for (const said of ["had i paid the internet 1500", "have i paid netflix 149", "has netflix been paid 149", "have you added 120 lunch", "had lunch 120 cash?", "have the bills been paid 1500"]) {
      expect(isQuestion(said), said).toBe(true);
    }
  });
  it("takes a ride or a meal without waiting on the model", () => {
    expect(certainEntry("took a jeep 15 cash", NONE, FULL, TODAY)).toBe(true);
    expect(certainEntry("had lunch 120 cash", NONE, FULL, TODAY)).toBe(true);
    // A word it cannot place still goes to the model: who it was with may be part of the entry.
    expect(certainEntry("had lunch with ana 120 cash", NONE, FULL, TODAY)).toBe(false);
    expect(certainEntry("took 500 from gcash", NONE, FULL, TODAY)).toBe(false);
  });
});

describe("a kind called something else on their list", () => {
  it("files a jeep under Transport when that is what the list calls it", () => {
    expect(read("jeep 15 cash", PLAIN)).toBe("Spending 15 Transport Cash>.");
    expect(read("took a jeep 15 cash", PLAIN)).toBe("Spending 15 Transport Cash>.");
    expect(kindForHint("travel", PLAIN.spendingTypes, "jeep 15")).toBe("Transport");
    expect(kindForHint("travel", FULL.spendingTypes, "jeep 15")).toBe("Travel");
    expect(kindForHint("", FULL.spendingTypes)).toBe("");
  });
  it("answers how much went to it by the same name", () => {
    const ask = readSpendAsk("how much did i spend on jeep last month", PLAIN.spendingTypes.map((k) => k.name), TODAY);
    expect(ask && "item" in ask ? ask.item : null).toBe("Transport");
  });
  it("takes the nearest kind only when nothing named one", () => {
    expect(weakHintIn("fixed my bike 200")).not.toBe("");
    expect(weakHintIn("something 200")).toBe("");
  });
});

describe("water to drink is not the water bill", () => {
  it.each(["bought water 25 cash", "refilled water 35 cash", "bili ng tubig 25 cash"])("%s", (said) => {
    expect(read(said)).not.toContain("Water");
  });
  it("the bill is still the bill", () => {
    expect(read("paid water bill 350 gcash")).toContain("Spending 350 Water");
    expect(waterToDrink("water bill 350")).toBe(false);
  });
});

describe("things and prices with nothing between them", () => {
  it.each<[string, string[]]>([
    ["lunch 60 jeep 15 water 20 cash", ["Spending 60 Food Cash", "Spending 15 Travel Cash", "Spending 20 Water Cash"]],
    ["100 food 50 drinks cash", ["Spending 100 Food Cash", "Spending 50 Food Cash"]],
    ["food 100 + drinks 50 cash", ["Spending 100 Food Cash", "Spending 50 Food Cash"]],
    ["netflix 149 disney 199 gcash", ["Spending 149 Netflix Gcash", "Spending 199 Disney Gcash"]],
    ["jeep 15 papunta 15 pauwi cash", ["Spending 15 Travel Cash", "Spending 15 Travel Cash"]],
    ["breakfast 50 lunch 80 dinner 100 all cash", ["Spending 50 Food Cash", "Spending 80 Food Cash", "Spending 100 Food Cash"]],
    ["lunch 120 cash dinner 150 gcash", ["Spending 120 Food Cash", "Spending 150 Food Gcash"]],
    ["salary 9000 allowance 500 gcash", ["Revenue 9000 Salary Gcash", "Revenue 500 Allowance Gcash"]],
    ["500 cash: 200 food 300 gas", ["Spending 200 Food Cash", "Spending 300 Gas Cash"]],
  ])("%s", (said, expected) => {
    expect(many(said)).toEqual(expected);
  });

  it("leaves one purchase whole when a figure is not a price", () => {
    for (const said of [
      "room 204 rent 3000",
      "grade 10 books 500",
      "paid 1000 downpayment 5000 balance",
      "sent 500 with 10 fee",
      "lunch 60 for 12 people",
      "food 100",
      "transferred 500 from cash to gcash 15 fee",
      "aug 5 food 120",
    ]) {
      expect(splitRun(said), said).toEqual([said]);
    }
    expect(splitEntries("iphone 18 case 500 gcash", FULL)).toEqual(["iphone 18 case 500 gcash"]);
    expect(splitEntries("bought food 711, 100 pesos cash", FULL)).toHaveLength(1);
  });
});

describe("a day and an account said once", () => {
  it.each<[string, string[]]>([
    ["yesterday lunch 60, jeep 15 cash", ["Spending 60 Food Cash 2026-08-28", "Spending 15 Travel Cash 2026-08-28"]],
    ["on aug 5 i paid 500 for food then 300 for gas cash", ["Spending 500 Food Cash 2026-08-05", "Spending 300 Gas Cash 2026-08-05"]],
    ["food 120 and gas 300 on aug 5 cash", ["Spending 120 Food Cash 2026-08-05", "Spending 300 Gas Cash 2026-08-05"]],
    ["aug 3 lunch 60, aug 4 dinner 80 cash", ["Spending 60 Food Cash 2026-08-03", "Spending 80 Food Cash 2026-08-04"]],
    ["gcash: lunch 60, jeep 15", ["Spending 60 Food Gcash", "Spending 15 Travel Gcash"]],
    ["using gcash i paid lunch 60 and jeep 15", ["Spending 60 Food Gcash", "Spending 15 Travel Gcash"]],
    ["bought shoes 2000 and socks 100 gcash", ["Spending 2000 Clothes Gcash", "Spending 100 Clothes Gcash"]],
    ["paid 149 netflix and 1500 home internet both gcash", ["Spending 149 Netflix Gcash", "Spending 1500 Home Internet Gcash"]],
  ])("%s", (said, expected) => {
    expect(many(said)).toEqual(expected);
  });

  it("a heading over a list is for every line under it", () => {
    expect(many("Aug 5:\nlunch 60\njeep 15\nAug 6:\ndinner 80")).toEqual(["Spending 60 Food . 2026-08-05", "Spending 15 Travel . 2026-08-05", "Spending 80 Food . 2026-08-06"]);
    expect(many("gcash:\nlunch 60\njeep 15\ncash:\ndinner 80")).toEqual(["Spending 60 Food Gcash", "Spending 15 Travel Gcash", "Spending 80 Food Cash"]);
    expect(many("Aug 5 cash\nlunch 60\njeep 15, dinner 80")).toEqual(["Spending 60 Food Cash 2026-08-05", "Spending 15 Travel Cash 2026-08-05", "Spending 80 Food Cash 2026-08-05"]);
  });

  it("never lends across money in and money out, or over a day of its own", () => {
    expect(many("got 500 from mom then bought lunch 120 cash")).toEqual(["Revenue 500 ? .", "Spending 120 Food Cash"]);
    expect(many("i spent 100 on lunch and i paid 300 for gas yesterday cash")).toEqual(["Spending 100 Food Cash", "Spending 300 Gas Cash 2026-08-28"]);
  });

  it("does not take the front of a date for a verb", () => {
    expect(splitEntries("on aug 5 i paid 500 for food then 300 for gas")[1]).toMatch(/^i paid 300 for gas/);
  });
});

describe("one purchase out of two accounts", () => {
  it.each(["paid 300 gcash and 200 cash for shoes", "paid 300 gcash 200 cash for shoes", "shoes 500: 300 gcash 200 cash", "bought shoes 500, 300 gcash and 200 cash", "shoes 300 from gcash + 200 from cash"])("%s", (said) => {
    expect(many(said)).toEqual(["Spending 300 Clothes Gcash", "Spending 200 Clothes Cash"]);
  });
  it("is not two purchases, a total that does not add up, or a balance", () => {
    const named = (w: string): string => (/\bgcash\b/i.test(w) ? "Gcash" : /\bcash\b/i.test(w) ? "Cash" : /\bmaya\b/i.test(w) ? "Maya" : "");
    expect(paidTwoWays("lunch 120 cash dinner 150 gcash", named)).toBeNull();
    expect(paidTwoWays("shoes 600: 300 gcash 200 cash", named)).toBeNull();
    expect(paidTwoWays("i have 300 gcash and 200 cash", named)).toBeNull();
    expect(paidTwoWays("transferred 300 gcash and 200 cash", named)).toBeNull();
    expect(paidTwoWays("withdrew 1000 maya 1000 cash", named, "Cash")).toBeNull();
  });
});

describe("somebody named right before an account", () => {
  it.each([
    ["sent 500 to ana gcash", "Transfer 500 ? Gcash>."],
    ["gave 300 to carl cash", "Transfer 300 ? Cash>."],
    ["sent 500 to ana gcash from maya", "Transfer 500 ? Maya>."],
    ["sent 500 to my gcash", "Transfer 500 ? .>Gcash"],
    ["transfer 500 to savings bank from maya", "Transfer 500 ? Maya>Savings Bank"],
    ["moved 500 to new gcash", "Transfer 500 ? .>Gcash"],
  ])("%s", (said, expected) => {
    expect(read(said)).toBe(expected);
  });
});

describe("the parts of one price", () => {
  it("adds shipping and a tip, whichever way round they are said", () => {
    expect(read("shoes 500 shipping 50 gcash")).toBe("Spending 550 Clothes Gcash>.");
    expect(read("shoes 500 plus 50 shipping gcash")).toBe("Spending 550 Clothes Gcash>.");
    expect(read("lunch 200 tip 20 cash")).toBe("Spending 220 Food Cash>.");
    expect(read("paid the delivery 50 cash")).toContain("Spending 50");
  });
  it("a bill split with friends keeps what was paid and says the share", () => {
    const r = readEntry("split dinner 600 with 3 friends cash", NONE, FULL, TODAY);
    expect(r.draft.amount).toBe(60000);
    expect(r.because.join(" ")).toContain("your share is ₱150.00");
  });
});

describe("a bill named at a fraction of what it costs", () => {
  const water = { ...emptyDraft(TODAY), flow: "Spending" as const, category: "Bills", item: "Water", amount: 2000 } as unknown as Parameters<typeof notTheBill>[0];
  it("is the bottle of water, not the water bill", () => {
    const off = notTheBill(water, 15000 as never, "water 20 cash", FULL.spendingTypes);
    expect(off?.draft.item).toBe("Food");
    expect(off?.draft.category).toBe("Spending");
    expect(off?.note).toBe("₱20.00 is far below what Water costs (usually ₱150.00), so it is filed as Food, not as that bill. Change it if it was the bill.");
  });
  it("asks when nothing says what it was, and leaves a figure near the bill's alone", () => {
    const net = { ...water, item: "Home Internet", amount: 5000 } as typeof water;
    expect(notTheBill(net, 150000 as never, "home internet 50", FULL.spendingTypes)?.draft.item).toBe("");
    expect(notTheBill(net, 150000 as never, "home internet 50", FULL.spendingTypes)?.note).toMatch(/Say what it was for\.$/);
    expect(notTheBill(water, 4000 as never, "water 20", FULL.spendingTypes)).toBeNull();
    expect(notTheBill(water, null, "water 20", FULL.spendingTypes)).toBeNull();
    // Called the bill, it is not filed as something else without asking.
    expect(notTheBill(water, 15000 as never, "water bill 20", FULL.spendingTypes)?.draft.item).toBe("");
  });
});

describe("money paid back to a person", () => {
  it.each(["paid back dan 200 cash", "i paid dan back 200 cash", "paid 200 back to dan cash"])("%s is money sent to them, and says how to file it as a debt", (said) => {
    const r = readEntry(said, NONE, FULL, TODAY);
    expect(r.draft.flow).toBe("Transfer");
    expect(r.draft.fromWallet).toBe("Cash");
    expect(r.draft.toWallet).toBe("");
    expect(r.because.join(" ")).toContain("Dan is not one of your debts");
  });
  it("is a payment on the debt when the name is one of their debts", () => {
    const withDan = { ...FULL, credits: ["Bank Loan", "Dan"] } as ReferenceLists;
    expect(readEntry("paid back dan 200 cash", NONE, withDan, TODAY).readsAsDebt).toBe(true);
  });
  it("needs a name", () => {
    for (const said of ["paid back 200", "paid back half 200", "paid me back 200", "bought back my phone 2000", "paid the money back 200"]) expect(paidBackSomeone(said), said).toBeNull();
  });
});

describe("whose food it is", () => {
  it("files dog food under a kind for pets when there is one", () => {
    expect(read("bought dog food 300 cash")).toBe("Spending 300 Pets Cash>.");
    expect(read("bought dog food 300 cash", PLAIN)).toBe("Spending 300 Food Cash>.");
  });
});

describe("a list with one thing to a line", () => {
  const TWO = { wallets: ["Cash", "Wallet A", "Wallet B"], savings: ["Savings Bank"], revenueCategories: ["Salary"] };
  it("keeps a wallet on the line it was typed on", () => {
    expect(splitEntries("Aug 5:\nlunch 60\njeep 15\nAug 6:\ngroceries 800 wallet b", TWO)).toEqual(["Aug 5 lunch 60", "Aug 5 jeep 15", "Aug 6 groceries 800 wallet b"]);
    expect(splitEntries("lunch 60\njeep 15 cash", TWO)).toEqual(["lunch 60", "jeep 15 cash"]);
    // On one line, said once, it is still for them all.
    expect(splitEntries("lunch 60, jeep 15 cash\ngroceries 800 wallet b", TWO)).toEqual(["lunch 60 from cash", "jeep 15 cash", "groceries 800 wallet b"]);
  });
  it.each(["cash", "all cash", "from cash", "paid in cash"])("takes a last line of only %j for every line above it", (last) => {
    expect(splitEntries(`lunch 60\njeep 15\n${last}`, TWO)).toEqual(["lunch 60 from cash", "jeep 15 from cash"]);
  });
  it("splits a price paid from two accounts, with no verb said", () => {
    expect(splitEntries("shoes 500: 300 wallet b 200 cash", TWO)).toEqual(["paid for shoes 300 from wallet b", "paid for shoes 200 from cash"]);
  });
});

describe("an account's own words", () => {
  it("are its name and nothing after it", () => {
    expect(isJustName("cash", "Cash")).toBe(true);
    expect(isJustName("savings", "Savings Bank")).toBe(true);
    expect(isJustName("mayabank", "Maya Bank (Personal savings)")).toBe(true);
    expect(isJustName("cash for shoes", "Cash")).toBe(false);
  });
});

describe("what a card is called", () => {
  it("is the thing, not how it was got", () => {
    expect(describedAs("took a jeep 15 cash", FULL)).toBe("jeep");
    expect(describedAs("bought coffee 120 both cash", FULL)).toBe("coffee");
    expect(describedAs("topped up my gcash 500 from cash", FULL)).toBe("");
    expect(describedAs("paid back dan 200 cash", FULL)).toBe("dan");
  });
});
